import type { FailedDriveUploadItem, GarmentCropBox } from '../types/closet';
import { normalizeCropBox } from './garmentColors';

export const FAILED_DRIVE_UPLOADS_STORAGE_KEY = 'smart_closet_failed_drive_uploads';

const PENDING_RETRY_KEY_PREFIX = 'PENDING_RETRY_';

interface RetryUploadResult {
  succeededItemIds: string[];
  failedItemIds: string[];
  missingImageItemIds: string[];
  readErrorItemIds: string[];
  locallySavedItemIds: string[];
}

interface ProcessDriveRetryOptions {
  recoverLocalImageFn?: (
    item: FailedDriveUploadItem
  ) => Promise<{ blob: Blob; dataUrl: string } | null>;
  saveImageBlobFn?: (id: string, blob: Blob, updatedAt: number) => Promise<void>;
  cleanupRecoveredImageFn?: (item: FailedDriveUploadItem) => Promise<void>;
  hasDriveConfig?: boolean;
}

/**
 * 失敗したドライブ画像アップロードリストを安全にパース・検証するヘルパー
 */
export function parseFailedDriveUploads(rawJson: string | null): FailedDriveUploadItem[] {
  if (!rawJson) return [];
  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed)) return [];
    const validList: FailedDriveUploadItem[] = [];
    const seenIds = new Set<string>();
    for (const item of parsed) {
      if (item && typeof item.itemId === 'string' && item.itemId.trim()) {
        const normId = item.itemId.trim().toUpperCase();
        if (!seenIds.has(normId)) {
          seenIds.add(normId);
          const validCropBox: GarmentCropBox | undefined = normalizeCropBox(item.cropBox);
          const expectedKey = `${PENDING_RETRY_KEY_PREFIX}${normId}`;
          const validPendingKey =
            typeof item.pendingImageKey === 'string' &&
            item.pendingImageKey.trim().toUpperCase() === expectedKey
              ? expectedKey
              : undefined;
          validList.push({
            itemId: normId,
            label: typeof item.label === 'string' && item.label.trim() ? item.label.trim() : '3:4正規化版',
            ...(typeof item.failedAt === 'number' ? { failedAt: item.failedAt } : {}),
            ...(item.needsLocalSave === true ? { needsLocalSave: true } : {}),
            ...(validPendingKey ? { pendingImageKey: validPendingKey } : {}),
            ...(validCropBox ? { cropBox: validCropBox } : {}),
          });
        }
      }
    }
    return validList;
  } catch {
    return [];
  }
}

/**
 * 既存の失敗リストと新規失敗項目を itemId（大文字正規化）基準でマージする純粋関数
 */
export function mergeFailedDriveUploads(
  existing: FailedDriveUploadItem[],
  incoming: FailedDriveUploadItem[]
): FailedDriveUploadItem[] {
  const mergedMap = new Map<string, FailedDriveUploadItem>();
  for (const item of existing || []) {
    if (!item || typeof item.itemId !== 'string' || !item.itemId.trim()) continue;
    const normId = item.itemId.trim().toUpperCase();
    mergedMap.set(normId, { ...item, itemId: normId });
  }
  for (const item of incoming || []) {
    if (!item || typeof item.itemId !== 'string' || !item.itemId.trim()) continue;
    const normId = item.itemId.trim().toUpperCase();
    mergedMap.set(normId, { ...item, itemId: normId });
  }
  return Array.from(mergedMap.values());
}

/**
 * localStorage または ストレージ互換オブジェクトへ失敗リストを永続化（空ならキーを削除）
 */
export function saveFailedDriveUploadsToStorage(
  storage: { setItem: (k: string, v: string) => void; removeItem: (k: string) => void },
  items: FailedDriveUploadItem[]
): void {
  if (!storage) return;
  if (!items || items.length === 0) {
    storage.removeItem(FAILED_DRIVE_UPLOADS_STORAGE_KEY);
  } else {
    storage.setItem(FAILED_DRIVE_UPLOADS_STORAGE_KEY, JSON.stringify(items));
  }
}

/**
 * localStorage または ストレージ互換オブジェクトから失敗リストを復元
 */
export function loadFailedDriveUploadsFromStorage(
  storage: { getItem: (k: string) => string | null }
): FailedDriveUploadItem[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(FAILED_DRIVE_UPLOADS_STORAGE_KEY);
    return parseFailedDriveUploads(raw);
  } catch {
    return [];
  }
}

/**
 * Google ドライブ画像アップロード再試行の直列処理
 * - 通常（needsLocalSave !== true）の各アイテムの画像は必ず IndexedDB（STORE_IMAGES）から取得する
 * - IndexedDB に個別画像が存在しない場合、needsLocalSave === true（単一登録の本保存失敗）のときに限り
 *   recoverLocalImageFn + saveImageBlobFn で本保存を完了させてから Drive 送信へ進む
 * - まとめ撮り等 needsLocalSave !== true のアイテムでは元写真（previewDataUrl）へのフォールバックを
 *   厳格に禁止し、画像取り違え（他人の服や複数着写真の誤アップロード）を防止する
 * - IndexedDB 読み出しや保存・送信が reject した場合もアイテム単位で例外を捕捉し、
 *   後続アイテムの処理や UI 状態復元を中断させない
 */
export async function processDriveRetryUploads(
  items: FailedDriveUploadItem[],
  getImageDataUrlFn: (id: string) => Promise<string | null>,
  uploadFn: (payload: { itemId: string; dataUrl: string }) => Promise<{ ok: boolean; error?: string }>,
  options?: ProcessDriveRetryOptions
): Promise<RetryUploadResult> {
  const succeededItemIds: string[] = [];
  const failedItemIds: string[] = [];
  const missingImageItemIds: string[] = [];
  const readErrorItemIds: string[] = [];
  const locallySavedItemIds: string[] = [];

  for (const item of items) {
    let targetDataUrl: string | null = null;
    let readErrored = false;
    try {
      targetDataUrl = await getImageDataUrlFn(item.itemId);
    } catch {
      readErrored = true;
    }

    if (readErrored) {
      readErrorItemIds.push(item.itemId);
      failedItemIds.push(item.itemId);
      continue;
    }

    if (!targetDataUrl) {
      if (item.needsLocalSave === true && options?.recoverLocalImageFn && options?.saveImageBlobFn) {
        let recovered: { blob: Blob; dataUrl: string } | null = null;
        try {
          recovered = await options.recoverLocalImageFn(item);
        } catch {
          readErrorItemIds.push(item.itemId);
          failedItemIds.push(item.itemId);
          continue;
        }

        if (!recovered) {
          missingImageItemIds.push(item.itemId);
          failedItemIds.push(item.itemId);
          continue;
        }

        try {
          await options.saveImageBlobFn(item.itemId, recovered.blob, Date.now());
          locallySavedItemIds.push(item.itemId);
          targetDataUrl = recovered.dataUrl;
          try {
            await options.cleanupRecoveredImageFn?.(item);
          } catch {
            // 退避領域の後処理失敗は本保存済み・送信可否に影響させない
          }
        } catch {
          failedItemIds.push(item.itemId);
          continue;
        }

        if (options.hasDriveConfig === false) {
          succeededItemIds.push(item.itemId);
          continue;
        }
      } else {
        missingImageItemIds.push(item.itemId);
        failedItemIds.push(item.itemId);
        continue;
      }
    }

    try {
      const res = await uploadFn({ itemId: item.itemId, dataUrl: targetDataUrl });
      if (res && res.ok) {
        succeededItemIds.push(item.itemId);
      } else {
        failedItemIds.push(item.itemId);
      }
    } catch {
      failedItemIds.push(item.itemId);
    }
  }

  return {
    succeededItemIds,
    failedItemIds,
    missingImageItemIds,
    readErrorItemIds,
    locallySavedItemIds,
  };
}

export interface PersistAndUploadGarmentImageResult {
  localSaveOk: boolean;
  stagedForRetry: boolean;
  driveOutcome: 'uploaded' | 'failed' | 'skipped';
  driveError?: string;
  failedItem?: FailedDriveUploadItem;
}

export interface PersistAndUploadGarmentImageDeps {
  saveImageBlobFn: (id: string, blob: Blob, updatedAt: number) => Promise<void>;
  savePendingRetryImageFn: (id: string, blob: Blob, dataUrl: string) => Promise<string>;
  uploadImageToGasFn: (payload: {
    webAppUrl: string;
    secretToken?: string;
    itemId: string;
    dataUrl: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  nowFn?: () => number;
}

/**
 * 1着分の画像を IndexedDB（STORE_IMAGES）へ本保存し、成功時のみ Google ドライブへ送信する。
 * IndexedDB 本保存が失敗した場合は PENDING_RETRY_<ID> へ退避し、needsLocalSave 付きの再試行項目を返す。
 * すべての保存・通信エラーを内部で捕捉し、呼び出し元の後続処理（他アイテムや sync フラグ更新）を中断させない。
 */
export async function persistAndUploadGarmentImage(
  itemId: string,
  blob: Blob | null | undefined,
  dataUrl: string | null | undefined,
  label: string,
  gasConfig: { webAppUrl?: string; secretToken?: string },
  deps: PersistAndUploadGarmentImageDeps
): Promise<PersistAndUploadGarmentImageResult> {
  const now = deps.nowFn ? deps.nowFn() : Date.now();
  if (!blob) {
    return {
      localSaveOk: false,
      stagedForRetry: false,
      driveOutcome: 'skipped',
    };
  }

  try {
    await deps.saveImageBlobFn(itemId, blob, now);
  } catch (saveErr) {
    console.error(`Failed to save image blob to IndexedDB [${itemId}]:`, saveErr);
    if (dataUrl) {
      try {
        const stagedKey = await deps.savePendingRetryImageFn(itemId, blob, dataUrl);
        return {
          localSaveOk: false,
          stagedForRetry: true,
          driveOutcome: 'skipped',
          failedItem: {
            itemId,
            label,
            failedAt: now,
            needsLocalSave: true,
            pendingImageKey: stagedKey,
          },
        };
      } catch (stageErr) {
        console.error(`Failed to stage pending retry image [${itemId}]:`, stageErr);
      }
    }
    return {
      localSaveOk: false,
      stagedForRetry: false,
      driveOutcome: 'skipped',
    };
  }

  if (gasConfig.webAppUrl && dataUrl) {
    try {
      const uploadRes = await deps.uploadImageToGasFn({
        webAppUrl: gasConfig.webAppUrl,
        secretToken: gasConfig.secretToken,
        itemId,
        dataUrl,
      });
      if (uploadRes.ok) {
        return {
          localSaveOk: true,
          stagedForRetry: false,
          driveOutcome: 'uploaded',
        };
      }
      return {
        localSaveOk: true,
        stagedForRetry: false,
        driveOutcome: 'failed',
        driveError: uploadRes.error || '通信エラー',
        failedItem: {
          itemId,
          label,
          failedAt: now,
        },
      };
    } catch (uploadErr) {
      return {
        localSaveOk: true,
        stagedForRetry: false,
        driveOutcome: 'failed',
        driveError: uploadErr instanceof Error ? uploadErr.message : '通信エラー',
        failedItem: {
          itemId,
          label,
          failedAt: now,
        },
      };
    }
  }

  return {
    localSaveOk: true,
    stagedForRetry: false,
    driveOutcome: 'skipped',
  };
}

export interface BatchGarmentImageTarget {
  assignedId: string;
  cropBox: GarmentCropBox | null;
}

export interface BatchGarmentImagesSummary {
  failedUploads: FailedDriveUploadItem[];
  uploadSuccessCount: number;
  driveFailureCount: number;
  localSaveSuccessCount: number;
  stagedLocalSaveCount: number;
  unstagedLocalSaveCount: number;
}

export interface ProcessBatchGarmentImagesDeps extends PersistAndUploadGarmentImageDeps {
  cropAndNormalizeFn: (
    dataUrl: string,
    cropBox: GarmentCropBox | null,
    paddingRatio: number,
    quality: number
  ) => Promise<{ blob: Blob; dataUrl: string }>;
  onUploadProgress?: (info: { itemId: string; label: string; index: number; total: number }) => void;
}

/**
 * まとめ撮り登録された複数着の画像を順に切り抜き・本保存・Drive送信し、
 * いずれかの着で IndexedDB 保存失敗や通信例外が起きてもループを中断せず全着の復旧情報を集約する。
 */
export async function processBatchGarmentImages(
  targets: BatchGarmentImageTarget[],
  previewDataUrl: string,
  fallbackBlob: Blob | null,
  gasConfig: { webAppUrl?: string; secretToken?: string },
  deps: ProcessBatchGarmentImagesDeps
): Promise<BatchGarmentImagesSummary> {
  const failedUploads: FailedDriveUploadItem[] = [];
  let uploadSuccessCount = 0;
  let driveFailureCount = 0;
  let localSaveSuccessCount = 0;
  let stagedLocalSaveCount = 0;
  let unstagedLocalSaveCount = 0;

  for (let i = 0; i < targets.length; i++) {
    const target = targets[i];
    let finalBlob = fallbackBlob;
    let finalDataUrl = previewDataUrl;
    let isNormalized = false;

    try {
      const normalized = await deps.cropAndNormalizeFn(
        previewDataUrl,
        target.cropBox,
        0.06,
        0.85
      );
      finalBlob = normalized.blob;
      finalDataUrl = normalized.dataUrl;
      isNormalized = true;
    } catch (cropErr) {
      console.warn(`Smart crop failed for ${target.assignedId}, fallback to original blob:`, cropErr);
    }

    const label = isNormalized ? '3:4正規化版' : '元画像フォールバック';

    const itemResult = await persistAndUploadGarmentImage(
      target.assignedId,
      finalBlob,
      finalDataUrl,
      label,
      gasConfig,
      {
        saveImageBlobFn: deps.saveImageBlobFn,
        savePendingRetryImageFn: deps.savePendingRetryImageFn,
        uploadImageToGasFn: async (payload) => {
          deps.onUploadProgress?.({
            itemId: target.assignedId,
            label,
            index: uploadSuccessCount + driveFailureCount + 1,
            total: targets.length,
          });
          return deps.uploadImageToGasFn(payload);
        },
        nowFn: deps.nowFn,
      }
    );

    if (itemResult.localSaveOk) {
      localSaveSuccessCount++;
    } else if (itemResult.stagedForRetry) {
      stagedLocalSaveCount++;
    } else {
      unstagedLocalSaveCount++;
    }

    if (itemResult.driveOutcome === 'uploaded') {
      uploadSuccessCount++;
    } else if (itemResult.driveOutcome === 'failed') {
      driveFailureCount++;
    }

    if (itemResult.failedItem) {
      failedUploads.push(itemResult.failedItem);
    }
  }

  return {
    failedUploads,
    uploadSuccessCount,
    driveFailureCount,
    localSaveSuccessCount,
    stagedLocalSaveCount,
    unstagedLocalSaveCount,
  };
}
