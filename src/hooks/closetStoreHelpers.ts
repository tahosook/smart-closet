import type { ClosetData, ClosetItem, SyncTombstones } from '../types/closet';
import { hasRemainingTombstones } from '../utils/syncReconcile';

export const STORE_STORAGE_KEYS = {
  CUSTOM_DATA: 'smart_closet_custom_data',
  WEAR_HISTORY: 'smart_closet_wear_history',
  WIFE_NG: 'smart_closet_wife_ng',
  GAS_CONFIG: 'smart_closet_gas_config',
  SYNC_DIRTY: 'smart_closet_sync_dirty',
  SYNC_TOMBSTONES: 'smart_closet_sync_tombstones',
} as const;

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

/**
 * Push 送信時に closetData.items から最新の ID -> 商品名マップを都度構築する純粋関数。
 * useMemo 経由で pushToGas の依存配列に載せないことで、closetData 更新時のコールバック再生成と
 * 自動同期 useEffect のリスナー再登録を防止する。
 */
export function buildItemNamesMap(items: ClosetItem[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const item of items) {
    map[item.id] = item.name;
  }
  return map;
}

/**
 * カスタム服データの単調増加タイムスタンプを算出する純粋関数。
 * 直前の closetData.updatedAt および customClosetDataClearedAt の双方より必ず厳密に大きい値を返す。
 */
export function buildMonotonicCustomDataTimestamp(
  prevUpdatedAt: number | undefined,
  clearedAt: number | undefined,
  nowMs: number = Date.now()
): number {
  return Math.max(nowMs, (prevUpdatedAt || 0) + 1, (clearedAt || 0) + 1);
}

/**
 * カスタム服データ更新時の次状態（単調増加 updatedAt 付与 ＋ カスタムデータ削除墓標の解除）を計算する純粋関数。
 */
export function prepareCustomClosetCommit(params: {
  nextData: ClosetData;
  prevUpdatedAt: number | undefined;
  currentTombstones: SyncTombstones;
  extraTombstoneUpdates?:
    | Partial<SyncTombstones>
    | ((baseTombstones: SyncTombstones, now: number) => Partial<SyncTombstones>);
  nowMs?: number;
}): {
  timestamp: number;
  closetData: ClosetData;
  tombstones: SyncTombstones;
} {
  const {
    nextData,
    prevUpdatedAt,
    currentTombstones,
    extraTombstoneUpdates,
    nowMs = Date.now(),
  } = params;

  const timestamp = buildMonotonicCustomDataTimestamp(
    prevUpdatedAt,
    currentTombstones.customClosetDataClearedAt,
    nowMs
  );

  const closetData: ClosetData = {
    ...nextData,
    updatedAt: timestamp,
  };

  const extraUpdates =
    typeof extraTombstoneUpdates === 'function'
      ? extraTombstoneUpdates(currentTombstones, timestamp)
      : extraTombstoneUpdates;

  const tombstones: SyncTombstones = {
    ...currentTombstones,
    ...(extraUpdates || {}),
    clearCustomClosetData: false,
    customClosetDataClearedAt: undefined,
  };

  return { timestamp, closetData, tombstones };
}

/**
 * カスタム服データ更新コミット時の同期フラグ永続化と Push スケジュール要否を決定する純粋ヘルパー。
 * skipPush: true（画像処理待ち等）の場合でも localStorage の SYNC_DIRTY を必ず立て、
 * アプリ再起動や並行 pull 時に未送信変更が欠落しないことを保証する。
 */
export function resolveCustomClosetCommitSyncPlan(
  storage: Pick<StorageLike, 'setItem'>,
  options?: { skipPush?: boolean }
): { isDirty: true; shouldSchedulePush: boolean } {
  storage.setItem(STORE_STORAGE_KEYS.SYNC_DIRTY, 'true');
  return {
    isDirty: true,
    shouldSchedulePush: !options?.skipPush,
  };
}

/**
 * Tombstones を localStorage へ整合的に永続化する純粋ストレージヘルパー。
 * 未送信 Tombstone が空の場合は removeItem でキーを削除し、値に変化がない場合は二重書き込みを行わない。
 */
export function persistTombstonesToStorage(
  storage: StorageLike,
  tombstones: SyncTombstones
): void {
  if (!hasRemainingTombstones(tombstones)) {
    if (storage.getItem(STORE_STORAGE_KEYS.SYNC_TOMBSTONES) !== null) {
      storage.removeItem(STORE_STORAGE_KEYS.SYNC_TOMBSTONES);
    }
    return;
  }

  const serialized = JSON.stringify(tombstones);
  if (storage.getItem(STORE_STORAGE_KEYS.SYNC_TOMBSTONES) !== serialized) {
    storage.setItem(STORE_STORAGE_KEYS.SYNC_TOMBSTONES, serialized);
  }
}
