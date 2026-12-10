import type {
  DriveImageFileInfo,
  FetchImagesResponse,
  GetImageSyncPlanResponse,
} from '../types/closet';
import {
  clearAllImages,
  dataUrlToBlob,
  getAllImageKeys,
  getLocalImageMeta,
  getSyncedFolderId,
  pruneImages,
  saveImageBlobs,
  setSyncedFolderId,
  type PruneResult,
} from './imageStore';

export const VALID_PHOTO_IDS_STORAGE_KEY = 'smart_closet_valid_photo_ids';
export const IMAGE_SYNC_CHUNK_SIZE = 6;

export interface ImageSyncStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export interface ImageSyncDeps {
  fetchFn?: typeof fetch;
  getAllImageKeysFn?: () => Promise<string[]>;
  getLocalImageMetaFn?: () => Promise<Record<string, number>>;
  getSyncedFolderIdFn?: () => string | null;
  setSyncedFolderIdFn?: (folderId: string) => void;
  clearAllImagesFn?: () => Promise<void>;
  dataUrlToBlobFn?: (dataUrl: string) => Promise<Blob>;
  saveImageBlobsFn?: (
    blobsMap: Record<string, Blob>,
    timestamps: Record<string, number>
  ) => Promise<void>;
  pruneImagesFn?: (validIds: string[], force?: boolean) => Promise<PruneResult>;
  storage?: ImageSyncStorageLike | null;
}

export interface LocalPhotoStatusResult {
  localImageCount: number;
  hasPhotoUpdate: boolean;
}

export interface SyncDriveImagesParams {
  webAppUrl: string;
  secretToken?: string;
  folderId: string;
  onProgress?: (progressText: string) => void;
  confirmPrune?: (
    message: string,
    reason: NonNullable<PruneResult['reason']>
  ) => boolean | Promise<boolean>;
}

export interface SyncDriveImagesResult {
  ok: boolean;
  imageFolderId?: string;
  imagesLastUpdatedAt?: number;
  totalLocalCount?: number;
  updatedCount?: number;
  prunedCount?: number;
  summary?: string;
  warnings?: string[];
  error?: string;
}

export interface UnifiedSyncFlowResult {
  ok: boolean;
  tone: 'success' | 'warning' | 'error';
  stage: 'data' | 'images' | 'done';
  message: string;
}

function getDefaultStorage(): ImageSyncStorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore storage access errors
  }
  return null;
}

function readValidPhotoIds(storage: ImageSyncStorageLike | null): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(VALID_PHOTO_IDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string');
  } catch {
    return [];
  }
}

function writeValidPhotoIds(storage: ImageSyncStorageLike | null, validIds: string[]): void {
  if (!storage) return;
  try {
    storage.setItem(VALID_PHOTO_IDS_STORAGE_KEY, JSON.stringify(validIds));
  } catch {
    // quota ignore
  }
}

/**
 * 端末内の保存済み写真数と未反映更新の有無を通信なし (0ms) で判定するサービス関数。
 */
export async function inspectLocalPhotoStatus(
  params: {
    imageFolderId?: string;
    imagesLastUpdatedAt?: number;
  },
  deps: ImageSyncDeps = {}
): Promise<LocalPhotoStatusResult> {
  const getAllImageKeysFn = deps.getAllImageKeysFn ?? getAllImageKeys;
  const getLocalImageMetaFn = deps.getLocalImageMetaFn ?? getLocalImageMeta;
  const getSyncedFolderIdFn = deps.getSyncedFolderIdFn ?? getSyncedFolderId;
  const storage = deps.storage !== undefined ? deps.storage : getDefaultStorage();

  const keys = await getAllImageKeysFn();
  const targetFolder = params.imageFolderId;
  if (!targetFolder) {
    return {
      localImageCount: keys.length,
      hasPhotoUpdate: false,
    };
  }

  const localMeta = await getLocalImageMetaFn();
  const syncedFolder = getSyncedFolderIdFn();
  const timestamps = Object.values(localMeta);
  const maxLocalTs = timestamps.length > 0 ? Math.max(...timestamps) : 0;
  const remoteTs = params.imagesLastUpdatedAt || 0;
  const isFolderDifferent = Boolean(syncedFolder && syncedFolder !== targetFolder);

  // GAS 同期プランで確認済みの有効写真ID一覧と照合（写真なしシルエットアイテムは対象外）
  const validIds = readValidPhotoIds(storage);
  const hasMissingValidItems = validIds.length > 0 && validIds.some((id) => !keys.includes(id));

  const hasPhotoUpdate =
    isFolderDifferent ||
    hasMissingValidItems ||
    (remoteTs > 0 && (keys.length === 0 || remoteTs > maxLocalTs));

  return {
    localImageCount: keys.length,
    hasPhotoUpdate,
  };
}

/**
 * 端末に保存されている服の写真キャッシュと有効写真IDキャッシュを全消去する。
 */
export async function clearLocalPhotoCache(deps: ImageSyncDeps = {}): Promise<void> {
  const clearAllImagesFn = deps.clearAllImagesFn ?? clearAllImages;
  const storage = deps.storage !== undefined ? deps.storage : getDefaultStorage();

  await clearAllImagesFn();
  if (storage) {
    storage.removeItem(VALID_PHOTO_IDS_STORAGE_KEY);
  }
}

/**
 * Google ドライブ画像同期エンジン（フォルダ切替検出・getImageSyncPlan・6件分割 fetchImages・
 * Blob 変換保存・安全弁付き pruneImages）を実行する。
 */
export async function syncDriveImages(
  params: SyncDriveImagesParams,
  deps: ImageSyncDeps = {}
): Promise<SyncDriveImagesResult> {
  const webAppUrl = (params.webAppUrl || '').trim();
  if (!webAppUrl) {
    return {
      ok: false,
      error: '先に Web アプリ URL を設定してください。',
    };
  }

  const folderId = (params.folderId || '').trim();
  if (!folderId) {
    return {
      ok: false,
      error:
        'Google ドライブの画像フォルダ ID が未設定です。スプレッドシートの meta_config シートで設定してください。',
    };
  }

  const fetchFn = deps.fetchFn ?? fetch;
  const getSyncedFolderIdFn = deps.getSyncedFolderIdFn ?? getSyncedFolderId;
  const setSyncedFolderIdFn = deps.setSyncedFolderIdFn ?? setSyncedFolderId;
  const getLocalImageMetaFn = deps.getLocalImageMetaFn ?? getLocalImageMeta;
  const clearAllImagesFn = deps.clearAllImagesFn ?? clearAllImages;
  const dataUrlToBlobFn = deps.dataUrlToBlobFn ?? dataUrlToBlob;
  const saveImageBlobsFn = deps.saveImageBlobsFn ?? saveImageBlobs;
  const pruneImagesFn = deps.pruneImagesFn ?? pruneImages;
  const getAllImageKeysFn = deps.getAllImageKeysFn ?? getAllImageKeys;
  const storage = deps.storage !== undefined ? deps.storage : getDefaultStorage();

  params.onProgress?.('同期プランを策定中...');

  try {
    // 1. 端末の同期元フォルダ ID と現在のフォルダ ID を比較
    const lastSyncedFolderId = getSyncedFolderIdFn();
    const isDifferentFolder = Boolean(lastSyncedFolderId && lastSyncedFolderId !== folderId);
    const localMeta = isDifferentFolder ? {} : await getLocalImageMetaFn();

    const planRes = await fetchFn(webAppUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'getImageSyncPlan',
        token: params.secretToken,
        imageFolderId: folderId,
        localMeta,
      }),
    });

    if (!planRes.ok) {
      throw new Error(`HTTPエラー ${planRes.status}`);
    }
    const planData = (await planRes.json()) as GetImageSyncPlanResponse;
    if (!planData.ok) {
      throw new Error(planData.error || 'プラン策定エラー');
    }

    const {
      validItemIds,
      neededItemIds,
      imagesLastUpdatedAt,
      warnings: planWarnings,
      files: planFiles,
    } = planData;

    const allWarnings: string[] = [];
    if (planWarnings && planWarnings.length > 0) {
      allWarnings.push(...planWarnings);
    }

    // フォルダ切替時かつ新フォルダに有効な画像が存在する場合のみ旧キャッシュを先にクリア
    if (isDifferentFolder && validItemIds.length > 0) {
      params.onProgress?.('旧フォルダのキャッシュをクリア中...');
      await clearAllImagesFn();
    }

    // 2. チャンク取得 (6件ずつ)
    let fetchedCount = 0;
    for (let i = 0; i < neededItemIds.length; i += IMAGE_SYNC_CHUNK_SIZE) {
      const chunk = neededItemIds.slice(i, i + IMAGE_SYNC_CHUNK_SIZE);
      params.onProgress?.(`写真を取得中... (${fetchedCount}/${neededItemIds.length}枚)`);

      let chunkFiles: Record<string, DriveImageFileInfo> | undefined = undefined;
      if (planFiles) {
        chunkFiles = {};
        for (const id of chunk) {
          const fileInfo = planFiles[id] || planFiles[id.toUpperCase()];
          if (fileInfo) {
            chunkFiles[id.toUpperCase()] = fileInfo;
          }
        }
      }

      const fetchRes = await fetchFn(webAppUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'fetchImages',
          token: params.secretToken,
          imageFolderId: folderId,
          itemIds: chunk,
          ...(chunkFiles ? { files: chunkFiles } : {}),
        }),
      });

      if (!fetchRes.ok) {
        throw new Error(`HTTPエラー ${fetchRes.status}`);
      }
      const fetchData = (await fetchRes.json()) as FetchImagesResponse;
      if (!fetchData.ok) {
        throw new Error(fetchData.error || '写真取得エラー');
      }

      if (fetchData.warnings && fetchData.warnings.length > 0) {
        allWarnings.push(...fetchData.warnings);
      }

      const blobsMap: Record<string, Blob> = {};
      for (const [id, dataUrl] of Object.entries(fetchData.images)) {
        blobsMap[id] = await dataUrlToBlobFn(dataUrl);
      }
      await saveImageBlobsFn(blobsMap, fetchData.timestamps);

      fetchedCount += chunk.length;
      params.onProgress?.(
        `写真を取得中... (${Math.min(fetchedCount, neededItemIds.length)}/${neededItemIds.length}枚)`
      );
    }

    // 3. 安全弁付き Prune (削除伝播)
    params.onProgress?.('ローカル画像の整合性を確認中...');
    let pruneRes = await pruneImagesFn(validItemIds);

    if (pruneRes.skipped && pruneRes.reason) {
      const confirmMsg =
        pruneRes.reason === 'empty_valid_ids'
          ? 'Google ドライブ上に写真が見つかりません。端末に保存されている写真をすべて削除して初期状態（SVG）に戻しますか？'
          : 'ドライブ上の写真が端末保持数より大幅に減少しています。端末側の写真を一括削除して同期しますか？';

      const shouldForce = params.confirmPrune
        ? await params.confirmPrune(confirmMsg, pruneRes.reason)
        : typeof window !== 'undefined' && window.confirm(confirmMsg);

      if (shouldForce) {
        pruneRes = await pruneImagesFn(validItemIds, true);
      }
    }

    // 4. 同期成功後に同期元フォルダ ID と有効写真 ID 一覧を保存
    setSyncedFolderIdFn(folderId);
    writeValidPhotoIds(storage, validItemIds);

    const totalLocalCount = (await getAllImageKeysFn()).length;
    let summary =
      neededItemIds.length > 0
        ? `写真同期完了: ${neededItemIds.length}枚の写真を更新しました（現在${totalLocalCount}着分保持）`
        : `写真データはすべて最新です（全${totalLocalCount}着分保持）`;
    if (pruneRes.prunedIds.length > 0) {
      summary += `、${pruneRes.prunedIds.length}枚の不要な写真を整理しました`;
    }

    return {
      ok: true,
      imageFolderId: folderId,
      imagesLastUpdatedAt,
      totalLocalCount,
      updatedCount: neededItemIds.length,
      prunedCount: pruneRes.prunedIds.length,
      warnings: allWarnings,
      summary,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '写真同期中にエラーが発生しました';
    return {
      ok: false,
      error: message || '写真同期中にエラーが発生しました',
    };
  }
}

/**
 * 「今すぐ同期」の実行順序（dirty 時 Push → Pull → 写真差分同期）を保証するオーケストレーター。
 */
export async function runUnifiedSyncFlow(params: {
  isDirty: boolean;
  pushToGas: () => Promise<boolean>;
  pullFromGas: () => Promise<boolean>;
  getLatestFolderId: () => string | undefined;
  syncImagesFn: (folderId: string) => Promise<boolean>;
}): Promise<UnifiedSyncFlowResult> {
  const { isDirty, pushToGas, pullFromGas, getLatestFolderId, syncImagesFn } = params;

  let dataSyncOk = false;
  if (isDirty) {
    const pushOk = await pushToGas();
    if (pushOk) {
      dataSyncOk = await pullFromGas();
    } else {
      dataSyncOk = false;
    }
  } else {
    dataSyncOk = await pullFromGas();
  }

  if (!dataSyncOk) {
    return {
      ok: false,
      stage: 'data',
      tone: 'error',
      message: '同期できませんでした。URLまたは通信環境を確認してください。',
    };
  }

  const latestFolderId = getLatestFolderId();
  if (latestFolderId) {
    const photoSyncOk = await syncImagesFn(latestFolderId);
    if (!photoSyncOk) {
      return {
        ok: false,
        stage: 'images',
        tone: 'warning',
        message: '服データは同期完了しましたが、写真の取得に失敗しました。下の詳細から再試行できます。',
      };
    }
  }

  return {
    ok: true,
    stage: 'done',
    tone: 'success',
    message: '同期完了しました（服データと写真が最新です）',
  };
}
