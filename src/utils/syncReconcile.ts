import type {
  ClosetData,
  ClosetItem,
  GasSyncResponse,
  SyncTombstones,
  WearRecord,
  WifeNgPair,
} from '../types/closet';
import { getCanonicalNgPairIds } from './recommendations';

function pruneTimestampMap(
  currentMap: Record<string, number> | undefined,
  sentMap: Record<string, number> | undefined
): Record<string, number> {
  const nextMap: Record<string, number> = {};
  for (const [key, currentTs] of Object.entries(currentMap || {})) {
    const sentTs = sentMap ? sentMap[key] : undefined;
    // 送信対象に含まれていなかったか、送信開始後にさらに新しいタイムスタンプで更新された場合は保持
    if (sentTs === undefined || currentTs > sentTs) {
      nextMap[key] = currentTs;
    }
  }
  return nextMap;
}

function pruneTimestampValue(currentTs: number | undefined, sentTs: number | undefined): number | undefined {
  if (currentTs === undefined) return undefined;
  if (sentTs === undefined || currentTs > sentTs) return currentTs;
  return undefined;
}

/**
 * 送信済み Tombstones のタイムスタンプと比較し、通信完了後に残すべき未送信 Tombstones のみを抽出する
 */
export function pruneCompletedTombstones(
  current: SyncTombstones,
  sent: SyncTombstones,
  hasInFlightCustomDataChange = false
): SyncTombstones {
  const nextDeletedWearMap = pruneTimestampMap(current.deletedWearMap, sent.deletedWearMap);
  const nextDeletedWifeNgMap = pruneTimestampMap(current.deletedWifeNgMap, sent.deletedWifeNgMap);
  const nextRestoredWearMap = pruneTimestampMap(current.restoredWearMap, sent.restoredWearMap);
  const nextRestoredWifeNgMap = pruneTimestampMap(current.restoredWifeNgMap, sent.restoredWifeNgMap);

  const nextWearHistoryClearedAt = pruneTimestampValue(
    current.wearHistoryClearedAt,
    sent.wearHistoryClearedAt
  );
  const nextWearHistoryRestoredAt = pruneTimestampValue(
    current.wearHistoryRestoredAt,
    sent.wearHistoryRestoredAt
  );

  let nextCustomClosetDataClearedAt: number | undefined = undefined;
  if (current.clearCustomClosetData || current.customClosetDataClearedAt !== undefined) {
    const currentTs = current.customClosetDataClearedAt;
    const sentTs = sent.customClosetDataClearedAt;
    if (
      hasInFlightCustomDataChange ||
      !sent.clearCustomClosetData ||
      (currentTs !== undefined && (sentTs === undefined || currentTs > sentTs))
    ) {
      nextCustomClosetDataClearedAt = currentTs ?? current.customClosetDataClearedAt;
    }
  }
  const nextClearCustomClosetData =
    nextCustomClosetDataClearedAt !== undefined ? true : undefined;

  return {
    deletedWearMap: nextDeletedWearMap,
    wearHistoryClearedAt: nextWearHistoryClearedAt,
    deletedWifeNgMap: nextDeletedWifeNgMap,
    ...(Object.keys(nextRestoredWearMap).length > 0 ? { restoredWearMap: nextRestoredWearMap } : {}),
    ...(nextWearHistoryRestoredAt !== undefined ? { wearHistoryRestoredAt: nextWearHistoryRestoredAt } : {}),
    ...(Object.keys(nextRestoredWifeNgMap).length > 0 ? { restoredWifeNgMap: nextRestoredWifeNgMap } : {}),
    clearCustomClosetData: nextClearCustomClosetData,
    customClosetDataClearedAt: nextCustomClosetDataClearedAt,
  };
}

/**
 * 未送信の Tombstone が存在するか判定
 */
export function hasRemainingTombstones(tombstones: SyncTombstones): boolean {
  if (tombstones.deletedWearMap && Object.keys(tombstones.deletedWearMap).length > 0) return true;
  if (tombstones.deletedWifeNgMap && Object.keys(tombstones.deletedWifeNgMap).length > 0) return true;
  if (tombstones.wearHistoryClearedAt !== undefined) return true;
  if (tombstones.restoredWearMap && Object.keys(tombstones.restoredWearMap).length > 0) return true;
  if (tombstones.restoredWifeNgMap && Object.keys(tombstones.restoredWifeNgMap).length > 0) return true;
  if (tombstones.wearHistoryRestoredAt !== undefined) return true;
  if (Boolean(tombstones.clearCustomClosetData) || tombstones.customClosetDataClearedAt !== undefined) return true;
  return false;
}

export interface ReconcileParams {
  serverResponse: GasSyncResponse;
  currentLocal: {
    wearHistory: WearRecord[];
    wifeNgPairs: WifeNgPair[];
    closetData: ClosetData;
    hasCustomData: boolean;
    tombstones: SyncTombstones;
  };
  sentTombstones: SyncTombstones;
  hasInFlightMutations: boolean;
  hasInFlightCustomDataChange?: boolean;
  defaultClosetData: ClosetData;
}

export interface ReconcileResult {
  wearHistory: WearRecord[];
  wifeNgPairs: WifeNgPair[];
  closetData: ClosetData;
  isCustomDataPresent: boolean;
  remainingTombstones: SyncTombstones;
  stillDirty: boolean;
}

/**
 * サーバーレスポンスと現在のローカル状態（通信中に発生した変更・Tombstone）を調停する純粋関数
 */
export function reconcileSyncResponse({
  serverResponse,
  currentLocal,
  sentTombstones,
  hasInFlightMutations,
  hasInFlightCustomDataChange = false,
  defaultClosetData,
}: ReconcileParams): ReconcileResult {
  const remainingTombstones = pruneCompletedTombstones(
    currentLocal.tombstones,
    sentTombstones,
    hasInFlightCustomDataChange
  );
  const remainingTombstonesPresent = hasRemainingTombstones(remainingTombstones);

  const itemCategoryMap = new Map<string, ClosetItem>();
  currentLocal.closetData.items.forEach((it) => itemCategoryMap.set(it.id, it));
  if (serverResponse.customClosetData && Array.isArray(serverResponse.customClosetData.items)) {
    serverResponse.customClosetData.items.forEach((it) => itemCategoryMap.set(it.id, it));
  }

  const parseCreatedAtTs = (createdAt?: string): number => {
    if (!createdAt) return 0;
    const rawTs = new Date(createdAt).getTime();
    return Number.isFinite(rawTs) ? rawTs : 0;
  };

  const getPairLookupKeys = (
    pair: WifeNgPair
  ): { canonicalKey: string; rawKey: string; shirtId: string; pantsId: string } => {
    const canon = getCanonicalNgPairIds(pair.shirtId, pair.pantsId, itemCategoryMap);
    return {
      canonicalKey: `${canon.shirtId}_${canon.pantsId}`,
      rawKey: `${pair.shirtId}_${pair.pantsId}`,
      shirtId: canon.shirtId,
      pantsId: canon.pantsId,
    };
  };

  const normalizeAndDedupeWifeNgPairs = (
    pairs: WifeNgPair[],
    predicate?: (pair: WifeNgPair) => boolean
  ): WifeNgPair[] => {
    const ngMap = new Map<string, WifeNgPair>();
    for (const pair of pairs) {
      if (!pair || !pair.shirtId || !pair.pantsId || pair.shirtId === pair.pantsId) continue;
      if (predicate && !predicate(pair)) continue;
      const { canonicalKey, shirtId, pantsId } = getPairLookupKeys(pair);
      const normalizedPair: WifeNgPair =
        pair.shirtId === shirtId && pair.pantsId === pantsId
          ? pair
          : { ...pair, shirtId, pantsId };
      const existing = ngMap.get(canonicalKey);
      const pairTs = parseCreatedAtTs(normalizedPair.createdAt);
      const existingTs = existing ? parseCreatedAtTs(existing.createdAt) : 0;
      if (!existing || pairTs >= existingTs) {
        ngMap.set(canonicalKey, normalizedPair);
      }
    }
    return Array.from(ngMap.values()).sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  };

  // 通信中にローカル操作がなく、未送信 Tombstone も残っていない場合はサーバーレスポンスをそのまま採用
  if (!hasInFlightMutations && !remainingTombstonesPresent) {
    let closetData = currentLocal.closetData;
    let isCustomDataPresent = currentLocal.hasCustomData;

    if (serverResponse.customClosetData && Array.isArray(serverResponse.customClosetData.items)) {
      closetData = serverResponse.customClosetData;
      isCustomDataPresent = true;
    } else if (sentTombstones.clearCustomClosetData || sentTombstones.customClosetDataClearedAt !== undefined) {
      closetData = defaultClosetData;
      isCustomDataPresent = false;
    } else if (
      (serverResponse.customClosetData === null || !serverResponse.customClosetData) &&
      serverResponse.customClosetDataClearedAt !== undefined &&
      serverResponse.customClosetDataClearedAt >= (currentLocal.closetData.updatedAt || 0)
    ) {
      closetData = defaultClosetData;
      isCustomDataPresent = false;
    }

    const rawPairs = Array.isArray(serverResponse.wifeNgPairs)
      ? serverResponse.wifeNgPairs
      : currentLocal.wifeNgPairs;

    return {
      wearHistory: Array.isArray(serverResponse.wearHistory)
        ? serverResponse.wearHistory
        : currentLocal.wearHistory,
      wifeNgPairs: normalizeAndDedupeWifeNgPairs(rawPairs),
      closetData,
      isCustomDataPresent,
      remainingTombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
      stillDirty: false,
    };
  }

  // 通信中に変更または未送信 Tombstone がある場合:
  const serverTombstones = serverResponse.tombstones;

  // 1. WearHistory の調停 (LWW + Tombstone フィルタ)
  const isWearRecordValid = (rec: WearRecord): boolean => {
    if (!rec || !rec.date) return false;
    const ts = rec.timestamp || 0;
    if (
      remainingTombstones.wearHistoryClearedAt !== undefined &&
      ts <= remainingTombstones.wearHistoryClearedAt
    ) {
      return false;
    }
    if (
      serverTombstones &&
      serverTombstones.wearHistoryClearedAt !== undefined &&
      ts <= serverTombstones.wearHistoryClearedAt &&
      !(
        remainingTombstones.wearHistoryRestoredAt !== undefined &&
        remainingTombstones.wearHistoryRestoredAt >= serverTombstones.wearHistoryClearedAt
      )
    ) {
      return false;
    }
    if (
      remainingTombstones.deletedWearMap &&
      remainingTombstones.deletedWearMap[rec.id] !== undefined &&
      ts <= remainingTombstones.deletedWearMap[rec.id]
    ) {
      return false;
    }
    if (
      serverTombstones &&
      serverTombstones.deletedWearMap &&
      serverTombstones.deletedWearMap[rec.id] !== undefined &&
      ts <= serverTombstones.deletedWearMap[rec.id] &&
      !(
        remainingTombstones.restoredWearMap &&
        remainingTombstones.restoredWearMap[rec.id] !== undefined &&
        remainingTombstones.restoredWearMap[rec.id] >= serverTombstones.deletedWearMap[rec.id]
      )
    ) {
      return false;
    }
    return true;
  };

  const rawWearList: WearRecord[] = [
    ...(Array.isArray(serverResponse.wearHistory) ? serverResponse.wearHistory : []),
    ...currentLocal.wearHistory,
  ];

  const dateMap = new Map<string, WearRecord>();
  for (const rec of rawWearList) {
    if (!isWearRecordValid(rec)) continue;
    const existing = dateMap.get(rec.date);
    if (!existing || (rec.timestamp || 0) >= (existing.timestamp || 0)) {
      dateMap.set(rec.date, rec);
    }
  }

  const mergedWearHistory = Array.from(dateMap.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  // 2. WifeNgPairs の調停 (LWW + Tombstone フィルタ)
  const isKeyTombstoned = (key: string, createdTs: number): boolean => {
    if (
      remainingTombstones.deletedWifeNgMap &&
      remainingTombstones.deletedWifeNgMap[key] !== undefined &&
      createdTs <= remainingTombstones.deletedWifeNgMap[key]
    ) {
      return true;
    }
    if (
      serverTombstones &&
      serverTombstones.deletedWifeNgMap &&
      serverTombstones.deletedWifeNgMap[key] !== undefined &&
      createdTs <= serverTombstones.deletedWifeNgMap[key] &&
      !(
        remainingTombstones.restoredWifeNgMap &&
        remainingTombstones.restoredWifeNgMap[key] !== undefined &&
        remainingTombstones.restoredWifeNgMap[key] >= serverTombstones.deletedWifeNgMap[key]
      )
    ) {
      return true;
    }
    return false;
  };

  const isWifeNgValid = (pair: WifeNgPair): boolean => {
    if (!pair || !pair.shirtId || !pair.pantsId || pair.shirtId === pair.pantsId) return false;
    const { canonicalKey, rawKey } = getPairLookupKeys(pair);
    const createdTs = parseCreatedAtTs(pair.createdAt);
    if (isKeyTombstoned(canonicalKey, createdTs)) return false;
    if (rawKey !== canonicalKey && isKeyTombstoned(rawKey, createdTs)) return false;
    return true;
  };

  const rawWifeNgList: WifeNgPair[] = [
    ...(Array.isArray(serverResponse.wifeNgPairs) ? serverResponse.wifeNgPairs : []),
    ...currentLocal.wifeNgPairs,
  ];

  const mergedWifeNgPairs = normalizeAndDedupeWifeNgPairs(rawWifeNgList, isWifeNgValid);

  // 3. ClosetData の調停 (LWW セマンティクス)
  let closetData = currentLocal.closetData;
  let isCustomDataPresent = currentLocal.hasCustomData;

  const serverCustom =
    serverResponse.customClosetData && Array.isArray(serverResponse.customClosetData.items)
      ? serverResponse.customClosetData
      : null;
  const serverUpd = serverCustom ? Number(serverCustom.updatedAt || 0) : 0;
  const serverDel = Number(serverResponse.customClosetDataClearedAt || 0);

  const localCustom = currentLocal.hasCustomData ? currentLocal.closetData : null;
  const localUpd = localCustom ? Number(localCustom.updatedAt || 0) : 0;
  const localDel = Number(remainingTombstones.customClosetDataClearedAt || 0);
  const isLocalDeletionRequested = Boolean(
    remainingTombstones.clearCustomClosetData || remainingTombstones.customClosetDataClearedAt !== undefined
  );

  if (hasInFlightCustomDataChange) {
    // 通信中にローカルでカスタムデータ操作があった場合はローカルを最優先
    closetData = currentLocal.closetData;
    isCustomDataPresent = currentLocal.hasCustomData;
  } else if (serverCustom && serverUpd >= localDel && serverUpd >= localUpd) {
    // サーバーのカスタムデータがローカルの削除・データより新しい場合はサーバーを採用
    closetData = serverCustom;
    isCustomDataPresent = true;
    if (remainingTombstones.customClosetDataClearedAt !== undefined && serverUpd > localDel) {
      delete remainingTombstones.customClosetDataClearedAt;
      delete remainingTombstones.clearCustomClosetData;
    }
  } else if (
    localCustom &&
    localUpd > serverUpd &&
    localUpd > serverDel &&
    (!isLocalDeletionRequested || localUpd > localDel)
  ) {
    // ローカルのカスタムデータがサーバーより新しい場合はローカルを保持
    closetData = localCustom;
    isCustomDataPresent = true;
  } else if (isLocalDeletionRequested && localDel >= serverUpd) {
    // ローカルの削除指示がサーバーデータより新しい場合は削除を採用
    closetData = defaultClosetData;
    isCustomDataPresent = false;
  } else if (
    !serverCustom &&
    (serverDel >= localUpd ||
      sentTombstones.clearCustomClosetData ||
      sentTombstones.customClosetDataClearedAt !== undefined)
  ) {
    // サーバー側で削除されている場合
    closetData = defaultClosetData;
    isCustomDataPresent = false;
  }

  return {
    wearHistory: mergedWearHistory,
    wifeNgPairs: mergedWifeNgPairs,
    closetData,
    isCustomDataPresent,
    remainingTombstones,
    stillDirty: true,
  };
}
