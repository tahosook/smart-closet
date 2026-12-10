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
