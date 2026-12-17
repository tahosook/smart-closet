import type {
  Category,
  ClosetData,
  ClosetItem,
  DuplicateGroupCandidate,
  DuplicateMergeExecutionResult,
  DuplicateMergePreview,
  DuplicateMergeSelection,
  SyncTombstones,
  WearRecord,
  WifeNgPair,
} from '../types/closet';
import { getCanonicalNgPairIds } from './recommendations';

/**
 * 64-bit 16進数文字列 (16文字) のハミング距離（異なるビット数）を計算する純粋関数
 */
export function computeHammingDistance(hexA: string, hexB: string): number {
  if (!hexA || !hexB) return 64;
  const a = hexA.trim().toLowerCase();
  const b = hexB.trim().toLowerCase();
  if (a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    const vA = parseInt(a[i], 16);
    const vB = parseInt(b[i], 16);
    if (isNaN(vA) || isNaN(vB)) return 64;
    let xor = vA ^ vB;
    while (xor > 0) {
      dist += xor & 1;
      xor >>= 1;
    }
  }
  return dist;
}

/**
 * ID番号を数値として抽出するヘルパー（S36 -> 36, P2 -> 2）
 */
function extractIdNumber(id: string): number {
  const match = id.match(/\d+/);
  return match ? parseInt(match[0], 10) : Number.MAX_SAFE_INTEGER;
}

/**
 * ワードローブ内の重複登録候補グループを検出する純粋関数
 */
export function detectDuplicateGarmentGroups(params: {
  items: ClosetItem[];
  imageHashes?: Record<string, { sha256?: string; dhash?: string }>;
  dhashThreshold?: number;
}): DuplicateGroupCandidate[] {
  const { items, imageHashes = {}, dhashThreshold = 5 } = params;
  if (!items || items.length < 2) return [];

  // カテゴリごとにグループ化して比較
  const categories: Category[] = ['shirt', 'pants'];
  const candidates: DuplicateGroupCandidate[] = [];

  for (const cat of categories) {
    const catItems = items.filter((it) => it.category === cat);
    if (catItems.length < 2) continue;

    // 隣接関係を保持するグラフ
    const adj = new Map<
      string,
      Array<{ id: string; reason: 'exact_photo' | 'similar_photo' | 'identical_details'; detail: string }>
    >();
    for (const it of catItems) {
      adj.set(it.id, []);
    }

    for (let i = 0; i < catItems.length; i++) {
      for (let j = i + 1; j < catItems.length; j++) {
        const itemA = catItems[i];
        const itemB = catItems[j];
        const hashA = imageHashes[itemA.id];
        const hashB = imageHashes[itemB.id];

        let matched = false;
        let reason: 'exact_photo' | 'similar_photo' | 'identical_details' = 'identical_details';
        let detail = '';

        // 1. 画像のハッシュ比較
        if (hashA && hashB) {
          if (hashA.sha256 && hashB.sha256 && hashA.sha256 === hashB.sha256) {
            matched = true;
            reason = 'exact_photo';
            detail = `画像SHA256完全一致 (${itemA.id}, ${itemB.id})`;
          } else if (hashA.dhash && hashB.dhash) {
            const dist = computeHammingDistance(hashA.dhash, hashB.dhash);
            if (dist <= dhashThreshold) {
              matched = true;
              reason = 'similar_photo';
              detail = `画像dHash距離 ${dist} (閾値${dhashThreshold})`;
            }
          }
        }

        // 2. 詳細属性の完全一致比較（画像がない場合やすべて一致している場合）
        if (!matched) {
          const isIdentical =
            itemA.name.trim() === itemB.name.trim() &&
            itemA.color === itemB.color &&
            itemA.seasonSleeve === itemB.seasonSleeve &&
            itemA.dressScore === itemB.dressScore &&
            itemA.comfortScore === itemB.comfortScore &&
            (itemA.notes || '').trim() === (itemB.notes || '').trim();
          if (isIdentical) {
            matched = true;
            reason = 'identical_details';
            detail = `詳細属性が完全一致 (${itemA.id}, ${itemB.id})`;
          }
        }

        if (matched) {
          adj.get(itemA.id)!.push({ id: itemB.id, reason, detail });
          adj.get(itemB.id)!.push({ id: itemA.id, reason, detail });
        }
      }
    }

    // 連結成分（グループ）の探索
    const visited = new Set<string>();
    for (const it of catItems) {
      if (visited.has(it.id)) continue;
      const neighbors = adj.get(it.id) || [];
      if (neighbors.length === 0) continue;

      const groupIds: string[] = [];
      const queue: string[] = [it.id];
      visited.add(it.id);
      let bestReason: 'exact_photo' | 'similar_photo' | 'identical_details' = 'identical_details';
      const details: string[] = [];

      while (queue.length > 0) {
        const curr = queue.shift()!;
        groupIds.push(curr);
        for (const edge of adj.get(curr) || []) {
          if (edge.reason === 'exact_photo') {
            bestReason = 'exact_photo';
          } else if (edge.reason === 'similar_photo' && bestReason !== 'exact_photo') {
            bestReason = 'similar_photo';
          }
          if (!details.includes(edge.detail)) {
            details.push(edge.detail);
          }
          if (!visited.has(edge.id)) {
            visited.add(edge.id);
            queue.push(edge.id);
          }
        }
      }

      if (groupIds.length > 1) {
        // IDの数値昇順でソート（S36, S41 など）
        groupIds.sort((a, b) => {
          const numA = extractIdNumber(a);
          const numB = extractIdNumber(b);
          if (numA !== numB) return numA - numB;
          return a.localeCompare(b);
        });

        const defaultSurvivorId = groupIds[0];
        candidates.push({
          groupId: `dup_${cat}_${groupIds.join('_')}`,
          category: cat,
          itemIds: groupIds,
          defaultSurvivorId,
          reason: bestReason,
          similarityDetail: details.join(', '),
        });
      }
    }
  }

  return candidates;
}

/**
 * 重複マージ実行前の影響範囲を算出する純粋関数
 */
export function previewDuplicateMerge(params: {
  closetData: ClosetData;
  wearHistory: WearRecord[];
  wifeNgPairs: WifeNgPair[];
  selections: DuplicateMergeSelection[];
}): DuplicateMergePreview {
  const { closetData, wearHistory, wifeNgPairs, selections } = params;
  const activeSelections = selections.filter((s) => s.included && s.removedIds.length > 0);

  const removedSet = new Set<string>();
  for (const sel of activeSelections) {
    for (const id of sel.removedIds) {
      removedSet.add(id);
    }
  }

  const totalRemovedCount = removedSet.size;

  let affectedWearRecordsCount = 0;
  for (const rec of wearHistory) {
    if (
      removedSet.has(rec.shirtId) ||
      removedSet.has(rec.pantsId) ||
      (rec.outerwearId && removedSet.has(rec.outerwearId))
    ) {
      affectedWearRecordsCount++;
    }
  }

  let affectedWifeNgCount = 0;
  for (const pair of wifeNgPairs) {
    if (removedSet.has(pair.shirtId) || removedSet.has(pair.pantsId)) {
      affectedWifeNgCount++;
    }
  }

  let affectedPeerItemsCount = 0;
  for (const it of closetData.items) {
    if (removedSet.has(it.id)) continue;
    const hasRef =
      (it.officeRecommendIds || []).some((id) => removedSet.has(id)) ||
      (it.remoteRecommendIds || []).some((id) => removedSet.has(id)) ||
      (it.ngIds || []).some((id) => removedSet.has(id));
    if (hasRef) {
      affectedPeerItemsCount++;
    }
  }

  return {
    totalRemovedCount,
    affectedWearRecordsCount,
    affectedWifeNgCount,
    affectedPeerItemsCount,
    itemsAfterCount: Math.max(0, closetData.items.length - totalRemovedCount),
  };
}

/**
 * 重複マージを実行する純粋関数
 * 【重要不変条件】
 * 1. 着用履歴の record.date は絶対に書き換えない！
 * 2. 参照IDを survivorId に差し替えたレコードは、他端末へLWWで伝播させるため timestamp: record.timestamp + 1 とし、新ID `${record.date}_${record.timestamp + 1}` を付与。
 * 3. 旧レコードIDは tombstones.deletedWearMap に登録し、奥様NG旧ペアキーは tombstones.deletedWifeNgMap に登録して復活を防止。
 * 4. 削除された服本体は closetData.items から除外し、updatedAt を更新してカスタム服データ側のLWWで同期する。
 */
export function executeDuplicateMerge(params: {
  closetData: ClosetData;
  wearHistory: WearRecord[];
  wifeNgPairs: WifeNgPair[];
  selections: DuplicateMergeSelection[];
  currentTombstones?: SyncTombstones;
}): DuplicateMergeExecutionResult {
  const { closetData, wearHistory, wifeNgPairs, selections, currentTombstones } = params;
  const activeSelections = selections.filter((s) => s.included && s.removedIds.length > 0);

  if (activeSelections.length === 0) {
    return {
      ok: false,
      closetData,
      wearHistory,
      wifeNgPairs,
      tombstones: currentTombstones || { deletedWearMap: {}, deletedWifeNgMap: {} },
      mergedCount: 0,
      removedItemIds: [],
      error: 'マージ対象として選択されたグループがありません。',
    };
  }

  const replacementMap = new Map<string, string>();
  const removedSet = new Set<string>();

  for (const sel of activeSelections) {
    for (const remId of sel.removedIds) {
      replacementMap.set(remId, sel.survivorId);
      removedSet.add(remId);
    }
  }

  const removedItemIds = Array.from(removedSet);

  // 1. WearRecord のID差し替え（dateは不変、timestamp+1、新ID付与、旧IDはdeletedWearMapへ）
  const newDeletedWearMap: Record<string, number> = {
    ...(currentTombstones?.deletedWearMap || {}),
  };

  const updatedWearHistory: WearRecord[] = wearHistory.map((rec) => {
    const shirtNeedsReplace = replacementMap.has(rec.shirtId);
    const pantsNeedsReplace = replacementMap.has(rec.pantsId);
    const outerwearNeedsReplace = Boolean(rec.outerwearId && replacementMap.has(rec.outerwearId));

    if (!shirtNeedsReplace && !pantsNeedsReplace && !outerwearNeedsReplace) {
      return rec;
    }

    const newShirtId = replacementMap.get(rec.shirtId) || rec.shirtId;
    const newPantsId = replacementMap.get(rec.pantsId) || rec.pantsId;
    let newOuterwearId = rec.outerwearId ? (replacementMap.get(rec.outerwearId) || rec.outerwearId) : undefined;
    if (newOuterwearId === newShirtId) {
      newOuterwearId = undefined;
    }
    const newTimestamp = (rec.timestamp || 0) + 1;
    const newId = `${rec.date}_${newTimestamp}`;

    // 旧レコードIDの墓標を立てる
    if (rec.id) {
      newDeletedWearMap[rec.id] = newTimestamp;
    }

    return {
      ...rec,
      id: newId,
      shirtId: newShirtId,
      pantsId: newPantsId,
      ...(newOuterwearId ? { outerwearId: newOuterwearId } : (rec.outerwearId ? { outerwearId: undefined } : {})),
      timestamp: newTimestamp,
      // rec.date は絶対に維持！
    };
  });

  // 2. wifeNgPairs のID差し替えと重複除去（自己ペア除去・正規化）
  const itemMapAfterMerge = new Map<string, ClosetItem>();
  closetData.items.forEach((it) => {
    if (!removedSet.has(it.id)) {
      itemMapAfterMerge.set(it.id, it);
    }
  });
  const newDeletedWifeNgMap: Record<string, number> = {
    ...(currentTombstones?.deletedWifeNgMap || {}),
  };
  const seenPairKeys = new Set<string>();
  const updatedWifeNgPairs: WifeNgPair[] = [];

  for (const pair of wifeNgPairs) {
    const shirtNeedsReplace = replacementMap.has(pair.shirtId);
    const pantsNeedsReplace = replacementMap.has(pair.pantsId);
    const mappedShirtId = replacementMap.get(pair.shirtId) || pair.shirtId;
    const mappedPantsId = replacementMap.get(pair.pantsId) || pair.pantsId;
    const oldKey = `${pair.shirtId}_${pair.pantsId}`;

    if (mappedShirtId === mappedPantsId) {
      newDeletedWifeNgMap[oldKey] = Date.now();
      continue;
    }

    const { shirtId: newShirtId, pantsId: newPantsId } = getCanonicalNgPairIds(
      mappedShirtId,
      mappedPantsId,
      itemMapAfterMerge
    );
    const key = `${newShirtId}_${newPantsId}`;

    if (shirtNeedsReplace || pantsNeedsReplace || oldKey !== key) {
      newDeletedWifeNgMap[oldKey] = Date.now();
    }

    if (!seenPairKeys.has(key)) {
      seenPairKeys.add(key);
      updatedWifeNgPairs.push({
        shirtId: newShirtId,
        pantsId: newPantsId,
        reason: pair.reason || '重複統合による更新',
        createdAt: pair.createdAt || new Date().toISOString(),
      });
    }
  }

  // 3. closetData.items の更新
  const removedItemsMap = new Map<string, ClosetItem>();
  for (const it of closetData.items) {
    if (removedSet.has(it.id)) {
      removedItemsMap.set(it.id, it);
    }
  }

  const updatedItems: ClosetItem[] = [];

  for (const it of closetData.items) {
    if (removedSet.has(it.id)) {
      continue;
    }

    const replaceAndFilterIds = (ids: string[] | undefined, selfId: string): string[] => {
      if (!ids) return [];
      const res = new Set<string>();
      for (const id of ids) {
        const mapped = replacementMap.get(id) || id;
        if (mapped !== selfId && !removedSet.has(mapped)) {
          res.add(mapped);
        }
      }
      return Array.from(res);
    };

    let officeRecs = replaceAndFilterIds(it.officeRecommendIds, it.id);
    let remoteRecs = replaceAndFilterIds(it.remoteRecommendIds, it.id);
    let ngs = replaceAndFilterIds(it.ngIds, it.id);

    const matchedSelections = activeSelections.filter((s) => s.survivorId === it.id);
    for (const sel of matchedSelections) {
      for (const remId of sel.removedIds) {
        const remItem = removedItemsMap.get(remId);
        if (remItem) {
          const remOffice = replaceAndFilterIds(remItem.officeRecommendIds, it.id);
          const remRemote = replaceAndFilterIds(remItem.remoteRecommendIds, it.id);
          const remNg = replaceAndFilterIds(remItem.ngIds, it.id);

          for (const id of remNg) {
            if (!ngs.includes(id)) ngs.push(id);
          }
          for (const id of remOffice) {
            if (!ngs.includes(id) && !officeRecs.includes(id)) officeRecs.push(id);
          }
          for (const id of remRemote) {
            if (!ngs.includes(id) && !remoteRecs.includes(id)) remoteRecs.push(id);
          }
        }
      }
    }

    officeRecs = officeRecs.filter((id) => !ngs.includes(id));
    remoteRecs = remoteRecs.filter((id) => !ngs.includes(id));

    updatedItems.push({
      ...it,
      officeRecommendIds: officeRecs,
      remoteRecommendIds: remoteRecs,
      ngIds: ngs,
    });
  }

  // 4. tombstones の更新
  const updatedTombstones: SyncTombstones = {
    ...(currentTombstones || { deletedWearMap: {}, deletedWifeNgMap: {} }),
    deletedWearMap: newDeletedWearMap,
    deletedWifeNgMap: newDeletedWifeNgMap,
  };

  const updatedClosetData: ClosetData = {
    ...closetData,
    items: updatedItems,
    updatedAt: Date.now(),
  };

  return {
    ok: true,
    closetData: updatedClosetData,
    wearHistory: updatedWearHistory,
    wifeNgPairs: updatedWifeNgPairs,
    tombstones: updatedTombstones,
    mergedCount: activeSelections.length,
    removedItemIds,
  };
}
