import type {
  BatchGarmentDraftItem,
  BatchGarmentItemResult,
  BatchGarmentsMergeResult,
  BatchGarmentsPayload,
  Category,
  ClosetData,
  ClosetItem,
  GarmentColor,
} from '../types/closet';
import {
  appendUnconfirmedColorNote,
  isValidGarmentColor,
  validateGarmentMeasurements,
} from './garmentColors';

/**
 * まとめ撮り一括登録の最大着数（推奨2〜3着、ハード上限3着）
 */
export const MAX_BATCH_GARMENTS = 3;

/**
 * 既存アイテム群から指定カテゴリの次の連番IDを算出する (最大値 + 1)
 */
export function getNextSequentialId(items: ClosetItem[], category: Category): string {
  const prefix = category === 'shirt' ? 'S' : 'P';
  const regex = new RegExp(`^${prefix}(\\d+)$`, 'i');
  let maxNum = 0;

  for (const item of items) {
    if (item.category === category) {
      const match = item.id.match(regex);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    }
  }

  return `${prefix}${maxNum + 1}`;
}

/**
 * Gemini 等から出力された単一アイテム JSON のスキーマ・型・参照整合性を検証する。
 * 色（color）がパレット外または未指定の場合は警告（color=undefined）として登録を通し、
 * パレット外色名は notes 末尾に目安を決定論的に追記する（色以外の検証は従来どおり厳密にエラーとする）。
 */
export function validateSingleClosetItem(
  item: unknown,
  existingData: ClosetData
): {
  valid: boolean;
  item?: ClosetItem;
  error?: string;
  warning?: string;
  unconfirmedColorHint?: string;
} {
  if (!item || typeof item !== 'object') {
    return { valid: false, error: 'アイテムがオブジェクト形式ではありません。' };
  }

  let candidate = item as Partial<ClosetItem>;

  if (!candidate.id || typeof candidate.id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(candidate.id)) {
    return {
      valid: false,
      error: `アイテムID "${candidate.id}" が不正です（英数字、ハイフン、アンダースコアのみ）。`,
    };
  }

  const normalizedId = candidate.id.trim().toUpperCase();
  candidate = { ...candidate, id: normalizedId };

  if (candidate.category !== 'shirt' && candidate.category !== 'pants') {
    return {
      valid: false,
      error: `カテゴリ "${candidate.category}" が不正です（"shirt" または "pants"）。`,
    };
  }

  const existingSameId = existingData.items.find((i) => i.id === normalizedId);
  if (existingSameId && existingSameId.category !== candidate.category) {
    return {
      valid: false,
      error: `ID "${normalizedId}" は既にカテゴリ "${existingSameId.category}" として存在するため、カテゴリ "${candidate.category}" での上書きはできません。`,
    };
  }

  const expectedPrefix = candidate.category === 'shirt' ? 'S' : 'P';
  const idPattern = new RegExp(`^${expectedPrefix}[1-9]\\d*$`);
  if (!idPattern.test(normalizedId)) {
    return {
      valid: false,
      error: `カテゴリ "${candidate.category}" に対してアイテムID "${normalizedId}" の形式が一致しません（"${expectedPrefix}" + 正の整数、例: ${expectedPrefix}10 である必要があります）。`,
    };
  }

  if (!candidate.name || typeof candidate.name !== 'string' || candidate.name.trim() === '') {
    return { valid: false, error: `[${candidate.id}] のアイテム名 (name) が未設定です。` };
  }

  if (typeof candidate.imageUrl !== 'string') {
    return { valid: false, error: `[${candidate.id}] の imageUrl は文字列である必要があります。` };
  }

  candidate = { ...candidate, imageUrl: `/images/${normalizedId}.jpg` };

  if (typeof candidate.notes !== 'string') {
    return { valid: false, error: `[${candidate.id}] の notes は文字列である必要があります。` };
  }

  if (typeof candidate.seasonSleeve !== 'string') {
    return { valid: false, error: `[${candidate.id}] の seasonSleeve は文字列である必要があります。` };
  }

  if (typeof candidate.dressScore !== 'number' || candidate.dressScore < 1 || candidate.dressScore > 5) {
    return {
      valid: false,
      error: `[${candidate.id}] の dressScore は 1.0 〜 5.0 の数値である必要があります（現在: ${candidate.dressScore}）。`,
    };
  }

  if (typeof candidate.comfortScore !== 'number' || candidate.comfortScore < 1 || candidate.comfortScore > 5) {
    return {
      valid: false,
      error: `[${candidate.id}] の comfortScore は 1.0 〜 5.0 の数値である必要があります（現在: ${candidate.comfortScore}）。`,
    };
  }

  if (typeof candidate.ngReason !== 'string') {
    return { valid: false, error: `[${candidate.id}] の ngReason は文字列である必要があります。` };
  }

  if (
    !Array.isArray(candidate.officeRecommendIds) ||
    !candidate.officeRecommendIds.every((id) => typeof id === 'string')
  ) {
    return { valid: false, error: `[${candidate.id}] の officeRecommendIds は文字列配列である必要があります。` };
  }

  if (
    !Array.isArray(candidate.remoteRecommendIds) ||
    !candidate.remoteRecommendIds.every((id) => typeof id === 'string')
  ) {
    return { valid: false, error: `[${candidate.id}] の remoteRecommendIds は文字列配列である必要があります。` };
  }

  if (!Array.isArray(candidate.ngIds) || !candidate.ngIds.every((id) => typeof id === 'string')) {
    return { valid: false, error: `[${candidate.id}] の ngIds は文字列配列である必要があります。` };
  }

  if (candidate.archived !== undefined && typeof candidate.archived !== 'boolean') {
    return { valid: false, error: `[${candidate.id}] の archived は真偽値である必要があります。` };
  }

  if (candidate.isOuterwear !== undefined && typeof candidate.isOuterwear !== 'boolean') {
    return { valid: false, error: `[${candidate.id}] の isOuterwear は真偽値である必要があります。` };
  }

  const targetCategory = candidate.category === 'shirt' ? 'pants' : 'shirt';
  const validTargetIds = new Set(
    existingData.items.filter((i) => i.category === targetCategory).map((i) => i.id)
  );

  const checkList = (list: string[], fieldName: string) => {
    for (const refId of list) {
      if (!validTargetIds.has(refId)) {
        return `[${candidate.id}] の ${fieldName} に指定されたID "${refId}" は、現存する有効な ${targetCategory} ではありません。`;
      }
    }
    return null;
  };

  const errOffice = checkList(candidate.officeRecommendIds, 'officeRecommendIds');
  if (errOffice) return { valid: false, error: errOffice };

  const errRemote = checkList(candidate.remoteRecommendIds, 'remoteRecommendIds');
  if (errRemote) return { valid: false, error: errRemote };

  const errNg = checkList(candidate.ngIds, 'ngIds');
  if (errNg) return { valid: false, error: errNg };

  const recSet = new Set([...candidate.officeRecommendIds, ...candidate.remoteRecommendIds]);
  for (const ngId of candidate.ngIds) {
    if (recSet.has(ngId)) {
      return {
        valid: false,
        error: `[${candidate.id}] のID "${ngId}" が推薦リストと ngIds の両方に含まれており矛盾しています。`,
      };
    }
  }

  if (candidate.measurements && typeof candidate.measurements === 'object') {
    const m = candidate.measurements as Record<string, unknown>;
    const targetKeys = candidate.category === 'shirt'
      ? ['bodyLength', 'chestWidth', 'shoulderWidth', 'sleeveLength']
      : ['waist', 'inseam', 'totalLength', 'hemWidth'];
    for (const k of targetKeys) {
      const val = m[k];
      if (val !== undefined && val !== null) {
        if (typeof val !== 'number' || !Number.isFinite(val) || val < 10 || val > 200) {
          return {
            valid: false,
            error: `[${candidate.id}] の寸法 "${k}" (${val}) は 10〜200cm の範囲である必要があります。`,
          };
        }
      }
    }
  }

  const validatedMeasurements = candidate.measurements
    ? validateGarmentMeasurements(candidate.measurements, candidate.category)
    : undefined;

  const rawColor = candidate.color as unknown;
  let finalColor: GarmentColor | undefined = undefined;
  let warning: string | undefined = undefined;
  let unconfirmedColorHint: string | undefined = undefined;
  let updatedNotes = candidate.notes;

  if (typeof rawColor === 'string' && rawColor.trim() !== '') {
    const trimmedColor = rawColor.trim();
    if (isValidGarmentColor(trimmedColor)) {
      finalColor = trimmedColor;
    } else {
      finalColor = undefined;
      unconfirmedColorHint = trimmedColor;
      updatedNotes = appendUnconfirmedColorNote(updatedNotes, trimmedColor);
      warning = `色「${trimmedColor}」は13色パレット外のため未確定として登録します（メモに目安を記録済み）。`;
    }
  } else {
    finalColor = undefined;
    warning = '色が未設定のため「未確定」として扱います（後から写真からのフル見直しで確定可能）。';
  }

  const candidateItem = candidate as ClosetItem;
  const finalItem: ClosetItem = {
    id: candidateItem.id,
    category: candidateItem.category,
    name: candidateItem.name,
    imageUrl: candidateItem.imageUrl,
    seasonSleeve: candidateItem.seasonSleeve,
    dressScore: candidateItem.dressScore,
    comfortScore: candidateItem.comfortScore,
    officeRecommendIds: candidateItem.officeRecommendIds,
    remoteRecommendIds: candidateItem.remoteRecommendIds,
    ngIds: candidateItem.ngIds,
    ngReason: candidateItem.ngReason,
    notes: updatedNotes,
    ...(finalColor !== undefined ? { color: finalColor } : {}),
    ...(validatedMeasurements ? { measurements: validatedMeasurements } : {}),
    ...(candidateItem.category === 'shirt' && candidateItem.isOuterwear === true ? { isOuterwear: true } : {}),
    ...(candidateItem.archived === true ? { archived: true } : {}),
  };

  return {
    valid: true,
    item: finalItem,
    ...(warning ? { warning } : {}),
    ...(unconfirmedColorHint ? { unconfirmedColorHint } : {}),
  };
}

/**
 * 既存アイテム間の相性配列を一切破壊せず、単一アイテムとその相手アイテムの双方向リンクのみを決定論的にマージする
 */
export function mergeSingleItemIntoClosetData(
  existingData: ClosetData,
  newItem: ClosetItem
): ClosetData {
  const newId = newItem.id;
  const officeRecSet = new Set(newItem.officeRecommendIds);
  const remoteRecSet = new Set(newItem.remoteRecommendIds);
  const ngSet = new Set(newItem.ngIds);

  let itemReplaced = false;

  const updatedItems = existingData.items.map((existingItem) => {
    if (existingItem.id === newId) {
      itemReplaced = true;
      return newItem;
    }

    if (existingItem.category === newItem.category) {
      return existingItem;
    }

    const peer = existingItem;
    const peerId = peer.id;

    const baseOffice = peer.officeRecommendIds.filter((id) => id !== newId);
    const baseRemote = peer.remoteRecommendIds.filter((id) => id !== newId);
    const baseNg = peer.ngIds.filter((id) => id !== newId);

    if (ngSet.has(peerId)) {
      return {
        ...peer,
        officeRecommendIds: baseOffice,
        remoteRecommendIds: baseRemote,
        ngIds: [...baseNg, newId],
      };
    }

    const nextOffice = officeRecSet.has(peerId) ? [...baseOffice, newId] : baseOffice;
    const nextRemote = remoteRecSet.has(peerId) ? [...baseRemote, newId] : baseRemote;

    return {
      ...peer,
      officeRecommendIds: nextOffice,
      remoteRecommendIds: nextRemote,
      ngIds: baseNg,
    };
  });

  if (!itemReplaced) {
    updatedItems.push(newItem);
  }

  return {
    items: updatedItems,
    updatedAt: existingData.updatedAt,
  };
}

/**
 * 下書きアイテムの種別 (shirt ↔ pants) を切り替える純粋関数 (条件2)
 */
export function switchDraftItemCategory(
  draftItem: Partial<ClosetItem>,
  targetCategory: Category,
  existingItems: ClosetItem[]
): Partial<ClosetItem> {
  const newId = getNextSequentialId(existingItems, targetCategory);
  return {
    ...draftItem,
    category: targetCategory,
    id: newId,
    imageUrl: `/images/${newId}.jpg`,
    officeRecommendIds: [],
    remoteRecommendIds: [],
    ngIds: [],
    ngReason: 'なし',
    measurements: undefined,
    ...(targetCategory === 'pants' ? { isOuterwear: undefined } : {}),
  };
}

/**
 * 指定アイテムがアクティブ（片付けていない）かどうかを判定する純粋関数
 */
export function isGarmentActive(item: ClosetItem): boolean {
  return !item.archived;
}

/**
 * 指定されたアイテムの「片付ける（archived: true）」「出す（archived: undefined）」を切り替える純粋関数
 */
export function setGarmentArchived(
  data: ClosetData,
  itemId: string,
  archived: boolean,
  updatedAt?: number
): ClosetData {
  const normId = itemId.trim().toUpperCase();
  let itemFound = false;

  const updatedItems = data.items.map((item) => {
    if (item.id.trim().toUpperCase() !== normId) {
      return item;
    }
    itemFound = true;
    if (archived) {
      return { ...item, archived: true };
    } else {
      const { archived: _archived, ...rest } = item;
      return rest;
    }
  });

  if (!itemFound) {
    return data;
  }

  return {
    ...data,
    items: updatedItems,
    updatedAt: updatedAt !== undefined ? updatedAt : Date.now(),
  };
}

/**
 * 指定されたシャツの「羽織り（isOuterwear: true）」「1枚もの（isOuterwear: undefined）」を切り替える純粋関数
 */
export function setShirtOuterwear(
  data: ClosetData,
  itemId: string,
  isOuterwear: boolean,
  updatedAt?: number
): ClosetData {
  const normId = itemId.trim().toUpperCase();
  let itemFound = false;

  const updatedItems = data.items.map((item) => {
    if (item.id.trim().toUpperCase() !== normId) {
      return item;
    }
    if (item.category !== 'shirt') {
      return item;
    }
    itemFound = true;
    if (isOuterwear) {
      return { ...item, isOuterwear: true };
    } else {
      const { isOuterwear: _isOuterwear, ...rest } = item;
      return rest;
    }
  });

  if (!itemFound) {
    return data;
  }

  return {
    ...data,
    items: updatedItems,
    updatedAt: updatedAt !== undefined ? updatedAt : Date.now(),
  };
}

/**
 * バッチ内の仮IDや未確定IDなど、現有ワードローブに存在しない相手IDを相性配列から安全に除外する純粋関数（案B確定）
 */
export function sanitizeDraftPeerReferences(
  draft: Partial<ClosetItem>,
  existingData: ClosetData
): Partial<ClosetItem> {
  if (!draft || typeof draft !== 'object') return draft;
  const targetCategory = draft.category === 'shirt' ? 'pants' : 'shirt';
  const validTargetIds = new Set(
    existingData.items.filter((i) => i.category === targetCategory).map((i) => i.id)
  );

  const filterList = (list: unknown): string[] => {
    if (!Array.isArray(list)) return [];
    return list.filter((id): id is string => typeof id === 'string' && validTargetIds.has(id));
  };

  return {
    ...draft,
    officeRecommendIds: filterList(draft.officeRecommendIds),
    remoteRecommendIds: filterList(draft.remoteRecommendIds),
    ngIds: filterList(draft.ngIds),
  };
}

/**
 * 確認パネル表示・プレビュー用に、対象着に対してカテゴリ別の次連番IDとimageUrlを決定論的に割り当てる純粋関数
 */
export function assignSequentialIdsForBatch(
  existingItems: ClosetItem[],
  drafts: BatchGarmentDraftItem[],
  includedFlags?: boolean[]
): BatchGarmentDraftItem[] {
  let currentShirts = existingItems.filter((i) => i.category === 'shirt');
  let currentPants = existingItems.filter((i) => i.category === 'pants');

  return drafts.map((draft, idx) => {
    const isIncluded = includedFlags ? includedFlags[idx] !== false : true;
    if (!isIncluded) {
      return { ...draft };
    }
    if (draft.category === 'shirt') {
      const nextId = getNextSequentialId(currentShirts, 'shirt');
      currentShirts = [...currentShirts, { id: nextId, category: 'shirt' } as ClosetItem];
      return {
        ...draft,
        id: nextId,
        category: 'shirt',
        imageUrl: `/images/${nextId}.jpg`,
      };
    } else if (draft.category === 'pants') {
      const nextId = getNextSequentialId(currentPants, 'pants');
      currentPants = [...currentPants, { id: nextId, category: 'pants' } as ClosetItem];
      return {
        ...draft,
        id: nextId,
        category: 'pants',
        imageUrl: `/images/${nextId}.jpg`,
      };
    }
    return { ...draft };
  });
}

/**
 * まとめ撮り（1〜3着）の服配列を検証し、既存データへ決定論的連番IDで順次マージする純粋関数
 */
export function validateAndMergeBatchGarments(
  existingData: ClosetData,
  payload: BatchGarmentsPayload | BatchGarmentDraftItem[] | unknown,
  includedFlags?: boolean[]
): BatchGarmentsMergeResult {
  if (!payload || typeof payload !== 'object') {
    return {
      valid: false,
      results: [],
      appliedCount: 0,
      failedCount: 0,
      skippedCount: 0,
      remainingDrafts: [],
      error: 'まとめ撮り一括登録のペイロードが不正です。',
    };
  }

  const rawList = Array.isArray(payload)
    ? payload
    : Array.isArray((payload as any).garments)
    ? (payload as any).garments
    : null;

  if (!rawList) {
    return {
      valid: false,
      results: [],
      appliedCount: 0,
      failedCount: 0,
      skippedCount: 0,
      remainingDrafts: [],
      error: 'ペイロードに "garments" 配列または服アイテム配列が含まれていません。',
    };
  }

  if (rawList.length === 0) {
    return {
      valid: false,
      results: [],
      appliedCount: 0,
      failedCount: 0,
      skippedCount: 0,
      remainingDrafts: [],
      error: '登録するアイテムがありません。1〜3着のアイテムを指定してください。',
    };
  }

  if (rawList.length > MAX_BATCH_GARMENTS) {
    return {
      valid: false,
      results: [],
      appliedCount: 0,
      failedCount: 0,
      skippedCount: 0,
      remainingDrafts: rawList as BatchGarmentDraftItem[],
      error: `一度に登録できるのは最大${MAX_BATCH_GARMENTS}着までです（現在: ${rawList.length}着）。`,
    };
  }

  let workingData: ClosetData = {
    items: [...existingData.items],
    updatedAt: existingData.updatedAt,
  };

  const results: BatchGarmentItemResult[] = [];
  const remainingDrafts: BatchGarmentDraftItem[] = [];
  let appliedCount = 0;
  let failedCount = 0;
  let skippedCount = 0;

  for (let i = 0; i < rawList.length; i++) {
    const draft = rawList[i] as BatchGarmentDraftItem;
    const isIncluded = includedFlags ? includedFlags[i] !== false : true;

    if (!isIncluded) {
      skippedCount++;
      results.push({
        index: i,
        status: 'skipped',
        name: draft?.name,
        category: draft?.category,
        cropBox: draft?.cropBox,
      });
      continue;
    }

    if (!draft || typeof draft !== 'object') {
      failedCount++;
      remainingDrafts.push(draft);
      results.push({
        index: i,
        status: 'failed',
        error: `アイテム[${i}] の形式が不正です。`,
      });
      continue;
    }

    if (typeof (draft as any).id === 'string' && (draft as any).id.trim() !== '') {
      const explicitId = String((draft as any).id).trim().toUpperCase();
      if (existingData.items.some((it) => it.id.trim().toUpperCase() === explicitId)) {
        failedCount++;
        remainingDrafts.push(draft);
        results.push({
          index: i,
          status: 'failed',
          name: draft.name,
          category: draft.category,
          cropBox: draft.cropBox,
          error: `既存アイテム（ID: ${explicitId}）と重複しています。まとめ撮り一括登録は新規服の追加専用です。`,
        });
        continue;
      }
    }

    if (draft.category !== 'shirt' && draft.category !== 'pants') {
      failedCount++;
      remainingDrafts.push(draft);
      results.push({
        index: i,
        status: 'failed',
        name: draft.name,
        category: draft.category,
        cropBox: draft.cropBox,
        error: `カテゴリ "${draft.category}" が不正です（"shirt" または "pants"）。`,
      });
      continue;
    }

    const assignedId = getNextSequentialId(workingData.items, draft.category);
    const candidate: BatchGarmentDraftItem = {
      ...draft,
      id: assignedId,
      imageUrl: `/images/${assignedId}.jpg`,
    };

    const sanitized = sanitizeDraftPeerReferences(candidate, existingData);
    const validation = validateSingleClosetItem(sanitized, workingData);

    if (validation.valid && validation.item) {
      workingData = mergeSingleItemIntoClosetData(workingData, validation.item);
      appliedCount++;

      const targetCat = validation.item.category === 'shirt' ? 'pants' : 'shirt';
      const updatedPeersCount = workingData.items.filter(
        (it) =>
          it.category === targetCat &&
          (it.officeRecommendIds.includes(validation.item!.id) ||
            it.remoteRecommendIds.includes(validation.item!.id) ||
            it.ngIds.includes(validation.item!.id))
      ).length;

      results.push({
        index: i,
        status: 'applied',
        assignedId,
        name: validation.item.name,
        category: validation.item.category,
        item: validation.item,
        cropBox: draft.cropBox,
        updatedPeersCount,
        warning: validation.warning,
        unconfirmedColorHint: validation.unconfirmedColorHint,
      });
    } else {
      failedCount++;
      remainingDrafts.push(draft);
      results.push({
        index: i,
        status: 'failed',
        name: draft.name,
        category: draft.category,
        cropBox: draft.cropBox,
        error: validation.error || 'バリデーションエラー',
      });
    }
  }

  const valid = appliedCount > 0;
  let overallError: string | undefined = undefined;
  if (appliedCount === 0) {
    if (skippedCount === rawList.length) {
      overallError = '登録対象として選択されたアイテムがありません。';
    } else {
      overallError = 'すべてのアイテムの検証に失敗しました。';
    }
  }

  return {
    valid,
    data: valid ? { ...workingData, updatedAt: Date.now() } : undefined,
    results,
    appliedCount,
    failedCount,
    skippedCount,
    remainingDrafts,
    ...(overallError ? { error: overallError } : {}),
  };
}
