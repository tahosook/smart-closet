import type {
  BatchGarmentDraftItem,
  Category,
  ClosetBackupData,
  ClosetData,
  ClosetItem,
  GarmentColor,
  WearRecord,
  WifeNgPair,
} from '../types/closet';
import {
  isValidGarmentColor,
  normalizeCropBox,
  validateGarmentMeasurements,
} from './garmentColors';
import { getCanonicalNgPairIds } from './recommendations';

/**
 * ランタイムで ClosetData のスキーマ・型・参照整合性を厳密に検証する。
 * 不正な JSON の適用によるアプリクラッシュ（文鎮化）を防止する。
 */
export function validateClosetDataSchema(data: unknown): {
  valid: boolean;
  data?: ClosetData;
  error?: string;
} {
  if (!data || typeof data !== 'object') {
    return { valid: false, error: 'データがオブジェクトではありません。' };
  }

  const candidate = data as Partial<ClosetData>;
  if (!Array.isArray(candidate.items)) {
    return { valid: false, error: 'JSONには "items" 配列が必要です。' };
  }

  if (candidate.items.length === 0) {
    return { valid: false, error: '"items" 配列が空です。最低1点以上の服が必要です。' };
  }

  // updatedAt が存在する場合は数値（タイムスタンプ）であることを確認
  if (candidate.updatedAt !== undefined && typeof candidate.updatedAt !== 'number') {
    return { valid: false, error: 'updatedAt は数値（タイムスタンプ）である必要があります。' };
  }

  const idSet = new Set<string>();
  const shirtIds = new Set<string>();
  const pantsIds = new Set<string>();
  const sanitizedItems: ClosetItem[] = [];

  // 1. 各アイテムの基本プロパティ・型検査
  for (let i = 0; i < candidate.items.length; i++) {
    const item = candidate.items[i];
    if (!item || typeof item !== 'object') {
      return { valid: false, error: `アイテム[${i}]の形式が不正です。` };
    }

    if (!item.id || typeof item.id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(item.id)) {
      return {
        valid: false,
        error: `アイテム[${i}]のID "${item.id}" が不正です（英数字、ハイフン、アンダースコアのみ）。`,
      };
    }

    if (idSet.has(item.id)) {
      return { valid: false, error: `アイテムID "${item.id}" が重複しています。` };
    }
    idSet.add(item.id);

    if (item.category === 'shirt') {
      shirtIds.add(item.id);
    } else if (item.category === 'pants') {
      pantsIds.add(item.id);
    } else {
      return {
        valid: false,
        error: `[${item.id}] のカテゴリ "${item.category}" が不正です（"shirt" または "pants"）。`,
      };
    }

    if (!item.name || typeof item.name !== 'string') {
      return { valid: false, error: `[${item.id}] のアイテム名 (name) が未設定です。` };
    }

    if (typeof item.imageUrl !== 'string') {
      return { valid: false, error: `[${item.id}] の imageUrl は文字列である必要があります。` };
    }

    if (typeof item.notes !== 'string') {
      return { valid: false, error: `[${item.id}] の notes は文字列である必要があります。` };
    }

    if (typeof item.dressScore !== 'number' || item.dressScore < 1 || item.dressScore > 5) {
      return {
        valid: false,
        error: `[${item.id}] の dressScore は 1.0 〜 5.0 の数値である必要があります（現在: ${item.dressScore}）。`,
      };
    }

    if (typeof item.comfortScore !== 'number' || item.comfortScore < 1 || item.comfortScore > 5) {
      return {
        valid: false,
        error: `[${item.id}] の comfortScore は 1.0 〜 5.0 の数値である必要があります（現在: ${item.comfortScore}）。`,
      };
    }

    if (typeof item.seasonSleeve !== 'string') {
      return { valid: false, error: `[${item.id}] の seasonSleeve は文字列である必要があります。` };
    }

    if (typeof item.ngReason !== 'string') {
      return { valid: false, error: `[${item.id}] の ngReason は文字列である必要があります。` };
    }

    if (!Array.isArray(item.officeRecommendIds) || !item.officeRecommendIds.every((id) => typeof id === 'string')) {
      return { valid: false, error: `[${item.id}] の officeRecommendIds は文字列配列である必要があります。` };
    }

    if (!Array.isArray(item.remoteRecommendIds) || !item.remoteRecommendIds.every((id) => typeof id === 'string')) {
      return { valid: false, error: `[${item.id}] の remoteRecommendIds は文字列配列である必要があります。` };
    }

    if (!Array.isArray(item.ngIds) || !item.ngIds.every((id) => typeof id === 'string')) {
      return { valid: false, error: `[${item.id}] の ngIds は文字列配列である必要があります。` };
    }

    if (item.archived !== undefined && typeof item.archived !== 'boolean') {
      return { valid: false, error: `[${item.id}] の archived は真偽値である必要があります。` };
    }

    if (item.isOuterwear !== undefined && typeof item.isOuterwear !== 'boolean') {
      return { valid: false, error: `[${item.id}] の isOuterwear は真偽値である必要があります。` };
    }

    // color の正規化・検証（未設定やパレット外値でも読み込みを失敗させず、undefined として安全に保持）
    const rawColor = item.color as unknown;
    let itemColor: GarmentColor | undefined = undefined;
    if (typeof rawColor === 'string' && rawColor.trim() !== '') {
      if (isValidGarmentColor(rawColor)) {
        itemColor = rawColor;
      }
    }

    // measurements の正規化（不正なフィールドは除去し、有効な測定値のみ保持）
    const itemMeasurements = item.measurements
      ? validateGarmentMeasurements(item.measurements, item.category as Category)
      : undefined;

    sanitizedItems.push({
      id: item.id,
      category: item.category,
      name: item.name,
      imageUrl: item.imageUrl,
      seasonSleeve: item.seasonSleeve,
      dressScore: item.dressScore,
      comfortScore: item.comfortScore,
      officeRecommendIds: item.officeRecommendIds,
      remoteRecommendIds: item.remoteRecommendIds,
      ngIds: item.ngIds,
      ngReason: item.ngReason,
      notes: item.notes,
      color: itemColor,
      ...(itemMeasurements ? { measurements: itemMeasurements } : {}),
      ...(item.category === 'shirt' && item.isOuterwear === true ? { isOuterwear: true } : {}),
      ...(item.archived === true ? { archived: true } : {}),
    });
  }

  // 2. 参照関係の整合性検査 (相互カテゴリ整合 & 存在チェック & 推薦とNGの非重複)
  for (const item of sanitizedItems) {
    const isShirt = item.category === 'shirt';
    const targetCategory = isShirt ? 'pants' : 'shirt';
    const validTargetIds = isShirt ? pantsIds : shirtIds;

    const checkList = (list: string[], fieldName: string) => {
      for (const refId of list) {
        if (!idSet.has(refId)) {
          return `[${item.id}] の ${fieldName} が存在しないID "${refId}" を参照しています。`;
        }
        if (!validTargetIds.has(refId)) {
          return `[${item.id}] の ${fieldName} が ${targetCategory} 以外のID "${refId}" を参照しています。`;
        }
      }
      return null;
    };

    const errOffice = checkList(item.officeRecommendIds, 'officeRecommendIds');
    if (errOffice) return { valid: false, error: errOffice };

    const errRemote = checkList(item.remoteRecommendIds, 'remoteRecommendIds');
    if (errRemote) return { valid: false, error: errRemote };

    const errNg = checkList(item.ngIds, 'ngIds');
    if (errNg) return { valid: false, error: errNg };

    const recSet = new Set([...item.officeRecommendIds, ...item.remoteRecommendIds]);
    for (const ngId of item.ngIds) {
      if (recSet.has(ngId)) {
        return {
          valid: false,
          error: `[${item.id}] のID "${ngId}" が推薦リストと ngIds の両方に含まれており矛盾しています。`,
        };
      }
    }
  }

  return {
    valid: true,
    data: {
      items: sanitizedItems,
      ...(candidate.updatedAt !== undefined ? { updatedAt: candidate.updatedAt } : {}),
    },
  };
}

interface ClosetBackupValidationResult {
  valid: boolean;
  data?: ClosetData;
  wearHistory?: WearRecord[];
  wifeNgPairs?: WifeNgPair[];
  error?: string;
}

/**
 * バックアップ JSON 用のデータオブジェクトを生成する純粋関数
 * 本来の相性データ（未マージの items）と独立した奥様NG一覧（wifeNgPairs）・着用履歴（wearHistory）を分離保持し、
 * 二重保持による復元後の奥様NG解除不能を防ぐ。
 */
export function buildClosetBackupData(params: {
  closetData: ClosetData;
  wearHistory: WearRecord[];
  wifeNgPairs: WifeNgPair[];
}): ClosetBackupData {
  const { closetData, wearHistory, wifeNgPairs } = params;
  return {
    items: closetData.items,
    ...(closetData.updatedAt !== undefined ? { updatedAt: closetData.updatedAt } : {}),
    wearHistory: [...wearHistory],
    wifeNgPairs: [...wifeNgPairs],
  };
}

function validateBackupWearHistory(raw: unknown): {
  valid: boolean;
  wearHistory?: WearRecord[];
  error?: string;
} {
  if (!Array.isArray(raw)) {
    return { valid: false, error: '"wearHistory" は配列である必要があります。' };
  }

  const recordMap = new Map<string, WearRecord>();
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { valid: false, error: `wearHistory[${i}] の形式が不正です。` };
    }
    const r = entry as Record<string, unknown>;
    if (typeof r.id !== 'string' || r.id.trim() === '') {
      return { valid: false, error: `wearHistory[${i}] の id が不正です。` };
    }
    if (typeof r.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) {
      return { valid: false, error: `wearHistory[${i}] の date ("${String(r.date)}") は YYYY-MM-DD 形式である必要があります。` };
    }
    if (typeof r.shirtId !== 'string' || r.shirtId.trim() === '') {
      return { valid: false, error: `wearHistory[${i}] の shirtId が不正です。` };
    }
    if (typeof r.pantsId !== 'string' || r.pantsId.trim() === '') {
      return { valid: false, error: `wearHistory[${i}] の pantsId が不正です。` };
    }
    if (r.scene !== 'office' && r.scene !== 'remote') {
      return { valid: false, error: `wearHistory[${i}] の scene ("${String(r.scene)}") が不正です（"office" または "remote"）。` };
    }
    if (typeof r.timestamp !== 'number' || !Number.isFinite(r.timestamp)) {
      return { valid: false, error: `wearHistory[${i}] の timestamp は数値である必要があります。` };
    }
    if (r.outerwearId !== undefined && typeof r.outerwearId !== 'string') {
      return { valid: false, error: `wearHistory[${i}] の outerwearId は文字列である必要があります。` };
    }

    const shirtId = r.shirtId.trim();
    const pantsId = r.pantsId.trim();
    const rawOuterwear = typeof r.outerwearId === 'string' ? r.outerwearId.trim() : '';
    const outerwearId = rawOuterwear && rawOuterwear !== shirtId ? rawOuterwear : undefined;

    const sanitized: WearRecord = {
      id: r.id.trim(),
      date: r.date,
      shirtId,
      pantsId,
      ...(outerwearId ? { outerwearId } : {}),
      scene: r.scene,
      timestamp: r.timestamp,
    };
    const existing = recordMap.get(sanitized.date);
    if (!existing || sanitized.timestamp >= existing.timestamp) {
      recordMap.set(sanitized.date, sanitized);
    }
  }

  const sorted = Array.from(recordMap.values()).sort((a, b) => b.date.localeCompare(a.date));
  return { valid: true, wearHistory: sorted };
}

function validateBackupWifeNgPairs(raw: unknown): {
  valid: boolean;
  wifeNgPairs?: WifeNgPair[];
  error?: string;
} {
  if (!Array.isArray(raw)) {
    return { valid: false, error: '"wifeNgPairs" は配列である必要があります。' };
  }

  const pairMap = new Map<string, WifeNgPair>();
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { valid: false, error: `wifeNgPairs[${i}] の形式が不正です。` };
    }
    const p = entry as Record<string, unknown>;
    if (typeof p.shirtId !== 'string' || p.shirtId.trim() === '') {
      return { valid: false, error: `wifeNgPairs[${i}] の shirtId が不正です。` };
    }
    if (typeof p.pantsId !== 'string' || p.pantsId.trim() === '') {
      return { valid: false, error: `wifeNgPairs[${i}] の pantsId が不正です。` };
    }
    if (typeof p.reason !== 'string') {
      return { valid: false, error: `wifeNgPairs[${i}] の reason は文字列である必要があります。` };
    }
    if (typeof p.createdAt !== 'string' || p.createdAt.trim() === '') {
      return { valid: false, error: `wifeNgPairs[${i}] の createdAt が不正です。` };
    }
    const createdAtTs = new Date(p.createdAt.trim()).getTime();
    if (!Number.isFinite(createdAtTs) || createdAtTs <= 0) {
      return {
        valid: false,
        error: `wifeNgPairs[${i}] の createdAt ("${p.createdAt}") は有効な日時文字列である必要があります。`,
      };
    }

    const rawShirtId = p.shirtId.trim();
    const rawPantsId = p.pantsId.trim();
    if (rawShirtId === rawPantsId) {
      return {
        valid: false,
        error: `wifeNgPairs[${i}] の shirtId と pantsId が同一ID ("${rawShirtId}") です。`,
      };
    }
    const { shirtId, pantsId } = getCanonicalNgPairIds(rawShirtId, rawPantsId);
    const key = `${shirtId}_${pantsId}`;
    const sanitized: WifeNgPair = {
      shirtId,
      pantsId,
      reason: p.reason,
      createdAt: p.createdAt,
    };

    const existing = pairMap.get(key);
    if (!existing) {
      pairMap.set(key, sanitized);
    } else {
      const nextTs = new Date(sanitized.createdAt).getTime();
      const prevTs = new Date(existing.createdAt).getTime();
      if (Number.isFinite(nextTs) && (!Number.isFinite(prevTs) || nextTs > prevTs)) {
        pairMap.set(key, sanitized);
      }
    }
  }

  return { valid: true, wifeNgPairs: Array.from(pairMap.values()) };
}

/**
 * バックアップ JSON（旧形式の items のみ、および新形式の wearHistory / wifeNgPairs 付き）を検証する純粋関数
 */
export function validateClosetBackupData(data: unknown): ClosetBackupValidationResult {
  const schemaResult = validateClosetDataSchema(data);
  if (!schemaResult.valid || !schemaResult.data) {
    return { valid: false, error: schemaResult.error };
  }

  const raw = data as Record<string, unknown>;
  let validatedWearHistory: WearRecord[] | undefined = undefined;
  let validatedWifeNgPairs: WifeNgPair[] | undefined = undefined;

  if (raw.wearHistory !== undefined) {
    const wearResult = validateBackupWearHistory(raw.wearHistory);
    if (!wearResult.valid) {
      return { valid: false, error: wearResult.error };
    }
    validatedWearHistory = wearResult.wearHistory;
  }

  if (raw.wifeNgPairs !== undefined) {
    const ngResult = validateBackupWifeNgPairs(raw.wifeNgPairs);
    if (!ngResult.valid) {
      return { valid: false, error: ngResult.error };
    }
    validatedWifeNgPairs = ngResult.wifeNgPairs;
  }

  return {
    valid: true,
    data: schemaResult.data,
    ...(validatedWearHistory !== undefined ? { wearHistory: validatedWearHistory } : {}),
    ...(validatedWifeNgPairs !== undefined ? { wifeNgPairs: validatedWifeNgPairs } : {}),
  };
}

interface ParsedSyncInput {
  kind: 'single' | 'batch_garments' | 'invalid';
  item?: Partial<ClosetItem>;
  cropBox?: ReturnType<typeof normalizeCropBox> | null;
  batchGarments?: BatchGarmentDraftItem[];
  error?: string;
  existingIdConflict?: string;
}

/**
 * 貼り付けられた JSON テキストから単一アイテム、またはまとめ撮り一括服オブジェクトを安全に解析するヘルパー
 * - まとめ撮り配列（Array.isArray）判定では要素に id が無いことを必須とする（既存アイテム配列の誤登録を防止）
 * - 要素に既存アイテムと重複する id が含まれる場合は警告して登録に進ませない
 */
export function parseSyncInputJson(
  rawText: string,
  existingItems?: ClosetItem[]
): ParsedSyncInput {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { kind: 'invalid', error: 'JSONテキストを貼り付けてください。' };
  }

  let clean = trimmed;
  if (clean.startsWith('```json')) {
    clean = clean.replace(/^```json\s*/, '').replace(/\s*```$/, '');
  } else if (clean.startsWith('```')) {
    clean = clean.replace(/^```\s*/, '').replace(/\s*```$/, '');
  }

  try {
    const parsed = JSON.parse(clean);

    // 1. まとめ撮り服形式: { "garments": [...] } または 服ドラフト配列
    if (parsed && typeof parsed === 'object') {
      const hasGarmentsProp = Array.isArray((parsed as any).garments);
      const isRawArray = Array.isArray(parsed);

      let batchCandidates: any[] | null = null;

      if (hasGarmentsProp) {
        batchCandidates = (parsed as any).garments;
      } else if (isRawArray && parsed.length > 0) {
        const hasAnyId = parsed.some(
          (item: any) => item && typeof item.id === 'string' && item.id.trim() !== ''
        );
        if (hasAnyId) {
          return {
            kind: 'invalid',
            error:
              'ID付きの服配列はまとめ撮り一括登録できません。まとめ撮りは新規服の追加用です。IDを含めない形式（{ "garments": [...] }）で入力してください。',
          };
        }

        const isDraftArray =
          (parsed[0] as any)?.category === 'shirt' ||
          (parsed[0] as any)?.category === 'pants' ||
          (parsed[0] as any)?.name !== undefined;

        if (isDraftArray) {
          batchCandidates = parsed;
        }
      }

      if (batchCandidates && batchCandidates.length > 0) {
        if (existingItems && existingItems.length > 0) {
          const existingIdSet = new Set(existingItems.map((it) => it.id.trim().toUpperCase()));
          for (const item of batchCandidates) {
            if (item && typeof item.id === 'string' && item.id.trim() !== '') {
              const upperId = item.id.trim().toUpperCase();
              if (existingIdSet.has(upperId)) {
                return {
                  kind: 'invalid',
                  error: `既存アイテム（ID: ${upperId}）が含まれています。まとめ撮り一括登録は新規服の追加用です。既存アイテムの再登録・上書きはできません。`,
                  existingIdConflict: upperId,
                };
              }
            }
          }
        }

        return {
          kind: 'batch_garments',
          batchGarments: batchCandidates as BatchGarmentDraftItem[],
        };
      }
    }

    // 2. 単一アイテム形式
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      typeof parsed.id === 'string' &&
      (parsed.category === 'shirt' || parsed.category === 'pants')
    ) {
      const cropBox = normalizeCropBox(parsed.cropBox) ?? null;
      return { kind: 'single', item: parsed, cropBox };
    }

    return {
      kind: 'invalid',
      error:
        '単一アイテム形式（id と category）またはまとめ撮り形式（garments 配列）を満たしていません。',
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '構文エラー';
    return { kind: 'invalid', error: `JSON構文が不正または不完全です: ${msg}` };
  }
}
