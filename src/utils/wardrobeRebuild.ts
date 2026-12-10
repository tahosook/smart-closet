import type {
  Category,
  ClosetData,
  ClosetItem,
  GarmentColor,
  RebuildApplyResult,
  RebuildCandidateItem,
  RebuildFieldKey,
  RebuildFieldSelection,
  RebuildItemDiff,
  RebuildMode,
  RebuildValidationResult,
} from '../types/closet';
import {
  areMeasurementsEqual,
  isValidGarmentColor,
  validateGarmentMeasurements,
} from './garmentColors';

/**
 * ユーザーが貼り付けたリビルドJSONを検証・パースする純粋関数
 */
export function parseRebuildInputJson(
  jsonStr: string,
  existingItems?: ClosetItem[],
  mode: RebuildMode = 'full'
): {
  valid: boolean;
  items?: RebuildCandidateItem[];
  error?: string;
} {
  if (!jsonStr || typeof jsonStr !== 'string') {
    return { valid: false, error: '入力データが空です。' };
  }

  let cleaned = jsonStr.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```$/, '').trim();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    return { valid: false, error: `JSONパースエラー: ${(err as Error).message}` };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, error: 'JSONのルートがオブジェクトまたは配列ではありません。' };
  }

  const rawItems = Array.isArray(parsed)
    ? parsed
    : Array.isArray((parsed as any).rebuildItems)
    ? (parsed as any).rebuildItems
    : Array.isArray((parsed as any).items)
    ? (parsed as any).items
    : null;

  if (!rawItems) {
    return { valid: false, error: 'JSONに "rebuildItems" 配列が見つかりません。' };
  }

  if (rawItems.length === 0) {
    return { valid: false, error: 'リビルド対象アイテムの配列が空です。' };
  }

  const existingMap = new Map((existingItems || []).map((it) => [it.id, it]));

  const validOppositePantsIds = existingItems
    ? new Set(existingItems.filter((it) => it.category === 'pants').map((it) => it.id))
    : null;
  const validOppositeShirtIds = existingItems
    ? new Set(existingItems.filter((it) => it.category === 'shirt').map((it) => it.id))
    : null;

  const validatedItems: RebuildCandidateItem[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i];
    if (!raw || typeof raw !== 'object') {
      return { valid: false, error: `rebuildItems[${i}] の形式がオブジェクトではありません。` };
    }

    const id = typeof raw.id === 'string' ? raw.id.trim().toUpperCase() : '';
    if (!id || (!id.startsWith('S') && !id.startsWith('P'))) {
      return { valid: false, error: `rebuildItems[${i}] の ID "${raw.id}" が不正です (Sxx または Pxx)。` };
    }

    if (seenIds.has(id)) {
      return { valid: false, error: `ID "${id}" が重複して指定されています。` };
    }
    seenIds.add(id);

    const existing = existingMap.get(id);
    const category: Category = id.startsWith('S') ? 'shirt' : 'pants';
    const name =
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim()
        : existing?.name || id;

    const isOuterwear =
      category === 'shirt'
        ? typeof raw.isOuterwear === 'boolean'
          ? raw.isOuterwear
          : mode === 'quick' && existing?.category === 'shirt'
          ? existing.isOuterwear
          : undefined
        : undefined;

    let color: GarmentColor | undefined = undefined;
    if (typeof raw.color === 'string') {
      let trimmedColor = raw.color.trim();
      if (trimmedColor === 'ネイビー') {
        trimmedColor = '濃紺';
      }
      if (isValidGarmentColor(trimmedColor)) {
        color = trimmedColor;
      }
    } else if (mode === 'quick' && existing) {
      color = existing.color;
    }

    const seasonSleeve =
      typeof raw.seasonSleeve === 'string' && raw.seasonSleeve.trim()
        ? raw.seasonSleeve.trim()
        : existing?.seasonSleeve || '通年';

    let dressScore: number;
    let comfortScore: number;

    if (mode === 'quick') {
      dressScore =
        typeof raw.dressScore === 'number' &&
        Number.isFinite(raw.dressScore) &&
        raw.dressScore >= 1.0 &&
        raw.dressScore <= 5.0
          ? raw.dressScore
          : existing?.dressScore ?? 3.5;
      comfortScore =
        typeof raw.comfortScore === 'number' &&
        Number.isFinite(raw.comfortScore) &&
        raw.comfortScore >= 1.0 &&
        raw.comfortScore <= 5.0
          ? raw.comfortScore
          : existing?.comfortScore ?? 3.5;
    } else {
      if (
        typeof raw.dressScore !== 'number' ||
        !Number.isFinite(raw.dressScore) ||
        raw.dressScore < 1.0 ||
        raw.dressScore > 5.0
      ) {
        return {
          valid: false,
          error: `アイテム [${id}] の dressScore (${raw.dressScore}) が不正です。1.0〜5.0 の数値を指定してください。`,
        };
      }

      if (
        typeof raw.comfortScore !== 'number' ||
        !Number.isFinite(raw.comfortScore) ||
        raw.comfortScore < 1.0 ||
        raw.comfortScore > 5.0
      ) {
        return {
          valid: false,
          error: `アイテム [${id}] の comfortScore (${raw.comfortScore}) が不正です。1.0〜5.0 の数値を指定してください。`,
        };
      }

      dressScore = raw.dressScore;
      comfortScore = raw.comfortScore;
    }

    const measurements =
      raw.measurements !== undefined
        ? validateGarmentMeasurements(raw.measurements, category)
        : mode === 'quick' && existing
        ? existing.measurements
        : undefined;

    const toStringArray = (arr: unknown): string[] => {
      if (!Array.isArray(arr)) return [];
      return arr.map((x) => String(x).trim().toUpperCase()).filter((x) => x.length > 0);
    };

    const targetOppositeIds = category === 'shirt' ? validOppositePantsIds : validOppositeShirtIds;
    const filterOppositeIds = (ids: string[]): string[] => {
      const res: string[] = [];
      const seen = new Set<string>();
      for (const tid of ids) {
        if (seen.has(tid)) continue;
        seen.add(tid);
        const isOpposite = targetOppositeIds
          ? targetOppositeIds.has(tid)
          : category === 'shirt'
          ? tid.startsWith('P')
          : tid.startsWith('S');
        if (isOpposite) {
          res.push(tid);
        }
      }
      return res;
    };

    const rawNg = toStringArray(raw.ngIds);
    const ngIds = filterOppositeIds(rawNg);
    const ngSet = new Set(ngIds);

    const rawOffice = toStringArray(raw.officeRecommendIds);
    const officeRecommendIds = filterOppositeIds(rawOffice).filter((tid) => !ngSet.has(tid));

    const rawRemote = toStringArray(raw.remoteRecommendIds);
    const remoteRecommendIds = filterOppositeIds(rawRemote).filter((tid) => !ngSet.has(tid));

    const ngReason = typeof raw.ngReason === 'string' ? raw.ngReason.trim() : '';
    const notes =
      typeof raw.notes === 'string'
        ? raw.notes.trim()
        : mode === 'quick' && existing
        ? existing.notes || ''
        : '';

    validatedItems.push({
      id,
      category,
      name,
      color,
      isOuterwear,
      seasonSleeve,
      dressScore,
      comfortScore,
      measurements,
      officeRecommendIds,
      remoteRecommendIds,
      ngIds,
      ngReason,
      notes,
    });
  }

  return {
    valid: true,
    items: validatedItems,
  };
}

/**
 * 現行アイテムとリビルド候補アイテムの差分を算出し、保護フラグとデフォルト選択状態を決定する純粋関数
 */
export function computeRebuildDiffs(params: {
  currentItems: ClosetItem[];
  rebuildItems: RebuildCandidateItem[];
  mode?: RebuildMode;
}): RebuildItemDiff[] {
  const { currentItems, rebuildItems, mode = 'full' } = params;
  const currentMap = new Map(currentItems.map((it) => [it.id, it]));
  const diffs: RebuildItemDiff[] = [];

  const arrayEqual = (a: string[] = [], b: string[] = []) => {
    if (a.length !== b.length) return false;
    const sortedA = [...a].sort();
    const sortedB = [...b].sort();
    return sortedA.every((v, i) => v === sortedB[i]);
  };

  for (const rebuild of rebuildItems) {
    const current = currentMap.get(rebuild.id);
    if (!current) continue;

    const changedFields: RebuildFieldKey[] = [];

    if (mode === 'quick') {
      if (
        current.category === 'shirt' &&
        rebuild.isOuterwear !== undefined &&
        Boolean(current.isOuterwear) !== Boolean(rebuild.isOuterwear)
      ) {
        changedFields.push('isOuterwear');
      }

      const hasNgReasonDiff = (current.ngReason || '').trim() !== (rebuild.ngReason || '').trim();

      if (
        !arrayEqual(current.officeRecommendIds, rebuild.officeRecommendIds) ||
        !arrayEqual(current.remoteRecommendIds, rebuild.remoteRecommendIds) ||
        !arrayEqual(current.ngIds, rebuild.ngIds) ||
        hasNgReasonDiff
      ) {
        changedFields.push('compatibility');
      }

      const defaultSelection: RebuildFieldSelection = {
        name: false,
        color: false,
        isOuterwear: changedFields.includes('isOuterwear'),
        seasonSleeve: false,
        scores: false,
        measurements: false,
        notes: false,
        compatibility: changedFields.includes('compatibility'),
      };

      const afterItem: ClosetItem = {
        ...current,
        isOuterwear:
          current.category === 'shirt' && rebuild.isOuterwear !== undefined
            ? rebuild.isOuterwear
            : current.isOuterwear,
        officeRecommendIds: rebuild.officeRecommendIds,
        remoteRecommendIds: rebuild.remoteRecommendIds,
        ngIds: rebuild.ngIds,
        ngReason: rebuild.ngReason,
      };

      diffs.push({
        id: current.id,
        category: current.category,
        before: current,
        after: afterItem,
        changedFields,
        isColorProtected: true,
        isMeasurementsProtected: true,
        defaultSelection,
      });
    } else {
      if (current.name.trim() !== rebuild.name.trim()) {
        changedFields.push('name');
      }

      if (rebuild.color && current.color !== rebuild.color) {
        changedFields.push('color');
      }

      if (
        current.category === 'shirt' &&
        rebuild.isOuterwear !== undefined &&
        Boolean(current.isOuterwear) !== Boolean(rebuild.isOuterwear)
      ) {
        changedFields.push('isOuterwear');
      }

      if (current.seasonSleeve !== rebuild.seasonSleeve) {
        changedFields.push('seasonSleeve');
      }

      if (current.dressScore !== rebuild.dressScore || current.comfortScore !== rebuild.comfortScore) {
        changedFields.push('scores');
      }

      if (rebuild.measurements && !areMeasurementsEqual(current.measurements, rebuild.measurements)) {
        changedFields.push('measurements');
      }

      if ((current.notes || '').trim() !== (rebuild.notes || '').trim()) {
        changedFields.push('notes');
      }

      const hasNgReasonDiff = (current.ngReason || '').trim() !== (rebuild.ngReason || '').trim();

      if (
        !arrayEqual(current.officeRecommendIds, rebuild.officeRecommendIds) ||
        !arrayEqual(current.remoteRecommendIds, rebuild.remoteRecommendIds) ||
        !arrayEqual(current.ngIds, rebuild.ngIds) ||
        hasNgReasonDiff
      ) {
        changedFields.push('compatibility');
      }

      const isColorProtected = Boolean(current.color && isValidGarmentColor(current.color));
      const isMeasurementsProtected = Boolean(current.measurements && Object.keys(current.measurements).length > 0);

      const defaultSelection: RebuildFieldSelection = {
        name: changedFields.includes('name'),
        color: changedFields.includes('color') && !isColorProtected,
        isOuterwear: changedFields.includes('isOuterwear'),
        seasonSleeve: changedFields.includes('seasonSleeve'),
        scores: changedFields.includes('scores'),
        measurements: changedFields.includes('measurements') && !isMeasurementsProtected,
        notes: changedFields.includes('notes'),
        compatibility: changedFields.includes('compatibility'),
      };

      const afterItem: ClosetItem = {
        ...current,
        name: rebuild.name,
        color: rebuild.color || current.color,
        isOuterwear:
          current.category === 'shirt' && rebuild.isOuterwear !== undefined ? rebuild.isOuterwear : current.isOuterwear,
        seasonSleeve: rebuild.seasonSleeve,
        dressScore: rebuild.dressScore,
        comfortScore: rebuild.comfortScore,
        notes: rebuild.notes,
        officeRecommendIds: rebuild.officeRecommendIds,
        remoteRecommendIds: rebuild.remoteRecommendIds,
        ngIds: rebuild.ngIds,
        ngReason: rebuild.ngReason,
        measurements: rebuild.measurements || current.measurements,
      };

      diffs.push({
        id: current.id,
        category: current.category,
        before: current,
        after: afterItem,
        changedFields,
        isColorProtected,
        isMeasurementsProtected,
        defaultSelection,
      });
    }
  }

  return diffs;
}

/**
 * リビルド差分に対する一括選択（安全デフォルト／全項目を選択／全解除）の状態を生成する純粋関数
 * 確定済みの色（isColorProtected）および実寸（isMeasurementsProtected）は、初期選択でも「全項目を選択」（filterProtected = false）でも
 * 決してオンにせず、ユーザーが個別にチェックした場合にのみ適用される設計（案B）を担保する。
 */
export function buildBatchRebuildFieldSelections(
  diffs: RebuildItemDiff[],
  select: boolean,
  filterProtected = false
): Record<string, RebuildFieldSelection> {
  const next: Record<string, RebuildFieldSelection> = {};
  for (const d of diffs) {
    if (!select) {
      next[d.id] = {
        name: false,
        color: false,
        seasonSleeve: false,
        scores: false,
        measurements: false,
        notes: false,
        compatibility: false,
        isOuterwear: false,
      };
    } else if (filterProtected) {
      next[d.id] = { ...d.defaultSelection };
    } else {
      next[d.id] = {
        name: d.changedFields.includes('name'),
        color: d.changedFields.includes('color') && !d.isColorProtected,
        seasonSleeve: d.changedFields.includes('seasonSleeve'),
        scores: d.changedFields.includes('scores'),
        measurements: d.changedFields.includes('measurements') && !d.isMeasurementsProtected,
        notes: d.changedFields.includes('notes'),
        compatibility: d.changedFields.includes('compatibility'),
        isOuterwear: d.changedFields.includes('isOuterwear'),
      };
    }
  }
  return next;
}

/**
 * ユーザーが選択したフィールド差分を ClosetData に適用する純粋関数
 */
export function applyRebuildDiffs(params: {
  closetData: ClosetData;
  diffs: RebuildItemDiff[];
  fieldSelections: Record<string, RebuildFieldSelection>;
}): RebuildApplyResult {
  const { closetData, diffs, fieldSelections } = params;
  if (!diffs || diffs.length === 0) {
    return { valid: false, error: '差分データが空です。', appliedItemsCount: 0 };
  }

  const diffMap = new Map(diffs.map((d) => [d.id, d]));
  let appliedItemsCount = 0;

  const updatedItems: ClosetItem[] = closetData.items.map((it) => {
    const diff = diffMap.get(it.id);
    if (!diff) return it;

    const selection = fieldSelections[it.id] || diff.defaultSelection;
    let modified = false;

    const newItem: ClosetItem = { ...it };

    if (selection.name && diff.after.name !== it.name) {
      newItem.name = diff.after.name;
      modified = true;
    }

    if (selection.color && diff.after.color && diff.after.color !== it.color) {
      newItem.color = diff.after.color;
      modified = true;
    }

    if (selection.isOuterwear && diff.after.isOuterwear !== it.isOuterwear) {
      if (it.category === 'shirt') {
        newItem.isOuterwear = diff.after.isOuterwear ? true : undefined;
        modified = true;
      }
    }

    if (selection.seasonSleeve && diff.after.seasonSleeve !== it.seasonSleeve) {
      newItem.seasonSleeve = diff.after.seasonSleeve;
      modified = true;
    }

    if (selection.scores) {
      if (diff.after.dressScore !== it.dressScore || diff.after.comfortScore !== it.comfortScore) {
        newItem.dressScore = diff.after.dressScore;
        newItem.comfortScore = diff.after.comfortScore;
        modified = true;
      }
    }

    if (
      selection.measurements &&
      diff.after.measurements &&
      !areMeasurementsEqual(it.measurements, diff.after.measurements)
    ) {
      newItem.measurements = diff.after.measurements;
      modified = true;
    }

    if (selection.notes && diff.after.notes !== it.notes) {
      newItem.notes = diff.after.notes;
      modified = true;
    }

    if (selection.compatibility) {
      newItem.officeRecommendIds = diff.after.officeRecommendIds;
      newItem.remoteRecommendIds = diff.after.remoteRecommendIds;
      newItem.ngIds = diff.after.ngIds;
      newItem.ngReason = diff.after.ngReason;
      modified = true;
    }

    if (modified) {
      appliedItemsCount++;
    }

    return newItem;
  });

  return {
    valid: true,
    data: {
      ...closetData,
      items: updatedItems,
      updatedAt: Date.now(),
    },
    appliedItemsCount,
  };
}

/**
 * リビルド回答文字列（JSONまたはMarkdownコードフェンス付き）を検証し、
 * 全件完全性チェック（全アイテムの不足・余分なし）と差分計算を行う純粋関数。
 */
export function validateAndBuildRebuildDiffs(
  rawText: string,
  currentItems: ClosetItem[],
  mode: RebuildMode = 'full'
): RebuildValidationResult {
  if (!rawText || !rawText.trim()) {
    return {
      valid: false,
      error: '入力内容が空です。Geminiの回答JSONを指定してください。',
    };
  }

  const parsed = parseRebuildInputJson(rawText, currentItems, mode);
  if (!parsed.valid || !parsed.items) {
    return {
      valid: false,
      error: parsed.error || 'JSONの解析に失敗しました。',
    };
  }

  const targetItemIds = currentItems.map((it) => it.id);
  const targetIdSet = new Set(targetItemIds);
  const parsedItemIds = parsed.items.map((it) => it.id);
  const parsedIdSet = new Set(parsedItemIds);

  const missingIds = targetItemIds.filter((id) => !parsedIdSet.has(id));
  const extraIds = parsedItemIds.filter((id) => !targetIdSet.has(id));

  if (missingIds.length > 0 || extraIds.length > 0) {
    const errorParts: string[] = [];
    if (missingIds.length > 0) {
      errorParts.push(`不足しているアイテムID (${missingIds.length}着): ${missingIds.join(', ')}`);
    }
    if (extraIds.length > 0) {
      errorParts.push(`対象外の余分なアイテムID (${extraIds.length}着): ${extraIds.join(', ')}`);
    }
    return {
      valid: false,
      error: `リビルド対象（全${targetItemIds.length}着）と回答内容が完全一致しません。\n${errorParts.join('\n')}`,
    };
  }

  const diffs = computeRebuildDiffs({
    currentItems,
    rebuildItems: parsed.items,
    mode,
  });

  return {
    valid: true,
    diffs,
    items: parsed.items,
  };
}
