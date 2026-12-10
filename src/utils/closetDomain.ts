import type {
  Category,
  ClosetBackupData,
  ClosetData,
  ClosetItem,
  SceneMode,
  WearRecord,
  WifeNgPair,
  RecommendationResult,
  ItemCompatibilityStats,
  WardrobeAnalysisResult,
  GarmentColor,
  GarmentMeasurements,
  GarmentCropBox,
  BatchGarmentDraftItem,
  BatchGarmentsPayload,
  BatchGarmentItemResult,
  BatchGarmentsMergeResult,
  SyncTombstones,
  DuplicateGroupCandidate,
  DuplicateMergeSelection,
  DuplicateMergePreview,
  DuplicateMergeExecutionResult,
  RebuildMode,
  RebuildCandidateItem,
  RebuildFieldKey,
  RebuildFieldSelection,
  RebuildItemDiff,
  RebuildApplyResult,
  RebuildValidationResult,
} from '../types/closet';

/**
 * 標準色パレット（全13色、青の濃淡3段：濃紺（ネイビー含む）／ブルー／淡青、淡色：白／生成り／ベージュ／グレージュ等）
 * 奥様NG判定3類型（濃紺×濃紺、淡青×ブルー/淡青、生成り・ベージュ×淡色）を再現する語彙
 */
export const GARMENT_COLOR_PALETTE = [
  '白',
  '生成り',
  'ベージュ',
  '黒',
  'チャコール',
  'ミディアムグレー',
  'ライトグレー',
  'グレージュ',
  '濃紺',
  'ブルー',
  '淡青',
  'オリーブ',
  'ブラウン',
] as const;

/**
 * 登録相談プロンプトおよび全体見直しプロンプト共通の色判定アンカー
 * A4用紙を基準とした隣接色の境界基準を定義
 */
export const GARMENT_COLOR_ANCHOR_GUIDE = `【13色パレットの判定アンカーと基準】
選択肢（全13色）: 白, 生成り, ベージュ, 黒, チャコール, ミディアムグレー, ライトグレー, グレージュ, 濃紺, ブルー, 淡青, オリーブ, ブラウン
※「ネイビー」「インディゴ」「サックス」「キャメル」等は単独の色名として出力せず、必ず上記13色のいずれかに分類してください。

1. 白・生成り・ベージュの境界:
   - 白: A4用紙と同等の混じりけのない純白（白ベースの細ストライプや小紋柄を含む）。
   - 生成り: 白に近いが、ごくわずかに黄み・温かみ・綿本来の柔らかさがある極薄色（オフホワイト・エクリュ）。白の代用となる高明度。
   - ベージュ: 白や生成りより一段濃く、明確に色づいた淡い黄褐色・サンド色・小麦色。白の代用にはならない。
2. 生成り・ベージュ・グレージュ・ブラウンの境界:
   - グレージュ: グレーとベージュの中間。灰み（くすみ感・スモーキー感）が強く、黄みが抜けて都会的な中間色（トープ等）。
   - ブラウン: ベージュよりも明確に暗く濃い茶色・キャメル・ダークブラウン。
3. 淡青・ブルー・濃紺の境界（青の濃淡3段）:
   - 白に近い明るい青（サックスブルー・水色・ライトブルー等）は「淡青」。
   - 一般的な色落ちデニム程度の標準的〜中間の青は「ブルー」。
   - 標準的なネイビーから黒に近い深い紺・濃インディゴ（ワンウォッシュ／リジッドデニム、紺ストライプ等）はすべて「濃紺」。※ネイビーは濃紺に統合。
4. 濃紺と黒の境界:
   - 暗い色調でもわずかにでも青み（ネイビー／インディゴ感）が読み取れれば「濃紺」。
   - 青みが一切読み取れない純粋な暗さ（ブラック）は「黒」。
5. グレー各色（チャコール／ミディアムグレー／ライトグレー／グレージュ）の境界:
   - A4白用紙と黒の間の明度を基準に、黒に近い濃灰は「チャコール」、標準的な中間調の灰は「ミディアムグレー」、白に近い明るい薄灰（杢グレー・アイスグレー等）は「ライトグレー」。
   - グレーに明確なベージュみ・茶み・黄みが混じる中間色は「グレージュ」。
6. 配色物・柄物・杢（メランジ）の主色決定ルール:
   - 2色以上で構成される服（ボーダー、バイカラー、柄物、メランジなど）は、面積の70%以上を占める地色（ベースカラー）を color とする。
   - 70%を超える単一の地色がない場合は、全体の印象を最も支配しているベーストーンを採用する。
   - 配色・柄などの特徴は name や notes に明記する。`;

/**
 * まとめ撮り一括登録の最大着数（推奨2〜3着、ハード上限3着）
 */
export const MAX_BATCH_GARMENTS = 3;

/**
 * 13色パレット外の色名が指定された場合に、情報欠損を防ぐため notes の末尾に目安を決定論的に追記する純粋関数
 * 既に同一の追記が含まれる場合は二重追記しない。
 */
export function appendUnconfirmedColorNote(notes: string, unconfirmedColor: string): string {
  const trimmedColor = (unconfirmedColor || '').trim();
  if (!trimmedColor) return notes;
  const noteSnippet = `（色の目安：${trimmedColor} ※13色パレット外のため未確定）`;
  if (notes.includes(noteSnippet)) {
    return notes;
  }
  const trimmedNotes = notes.trim();
  if (!trimmedNotes) {
    return noteSnippet;
  }
  return `${trimmedNotes} ${noteSnippet}`;
}

/**
 * 指定された値が13色パレットに含まれる有効な色であるかを判定する
 */
export function isValidGarmentColor(val: unknown): val is GarmentColor {
  return typeof val === 'string' && (GARMENT_COLOR_PALETTE as readonly string[]).includes(val);
}

/**
 * アイテム名やメモから表示用の色を推定する純粋関数（表示・SVGフォールバック専用）
 * 重要: この関数が返す値は「表示専用の暫定値」であり、ClosetItem.color として
 * localStorage や Google スプレッドシートへ永続化・同期してはならない。
 */
export function inferGarmentColor(
  name: string,
  notes?: string,
  category?: Category
): GarmentColor {
  const text = `${name || ''} ${notes || ''}`.toLowerCase();

  // 1. 生成り
  if (
    text.includes('生成り') ||
    text.includes('エクリュ') ||
    text.includes('キナリ') ||
    text.includes('アイボリー') ||
    text.includes('クリーム')
  ) {
    return '生成り';
  }

  // 2. 白
  if (text.includes('白') || text.includes('ホワイト') || text.includes('white')) {
    return '白';
  }

  // 3. 黒
  if (text.includes('黒') || text.includes('ブラック') || text.includes('black')) {
    return '黒';
  }

  // 4. チャコール / グレー系
  if (text.includes('チャコール') || text.includes('charcoal')) {
    return 'チャコール';
  }
  if (
    text.includes('グレージュ') ||
    text.includes('トープ') ||
    text.includes('greige') ||
    text.includes('taupe')
  ) {
    return 'グレージュ';
  }
  if (
    text.includes('ライトグレー') ||
    text.includes('薄灰') ||
    text.includes('アイスグレー') ||
    text.includes('杢グレー')
  ) {
    return 'ライトグレー';
  }
  if (
    text.includes('ミディアムグレー') ||
    text.includes('グレー') ||
    text.includes('灰') ||
    text.includes('gray') ||
    text.includes('grey')
  ) {
    return 'ミディアムグレー';
  }

  // 5. 青系（青の濃淡3段：濃紺 / ブルー / 淡青）
  // 濃紺（ネイビー、濃インディゴ、ヒッコリー、ピンストライプ含む）
  if (
    text.includes('濃紺') ||
    text.includes('濃インディゴ') ||
    text.includes('ネイビー') ||
    text.includes('navy') ||
    text.includes('ダークネイビー') ||
    text.includes('ワンウォッシュ') ||
    text.includes('リジッド') ||
    text.includes('ヒッコリー') ||
    text.includes('ピンストライプ')
  ) {
    return '濃紺';
  }

  // 淡青（サックスブルー、水色、ライトブルー）
  if (
    text.includes('サックス') ||
    text.includes('淡青') ||
    text.includes('水色') ||
    text.includes('ライトブルー')
  ) {
    return '淡青';
  }

  // ブルー（標準的な青、デニム、インディゴ柄）
  if (
    text.includes('ブルー') ||
    text.includes('インディゴ') ||
    text.includes('青') ||
    text.includes('デニム') ||
    text.includes('blue')
  ) {
    return 'ブルー';
  }

  // 6. アースカラー・ベージュ・ブラウン
  if (
    text.includes('ベージュ') ||
    text.includes('beige') ||
    text.includes('サンド') ||
    text.includes('sand') ||
    text.includes('小麦')
  ) {
    return 'ベージュ';
  }
  if (
    text.includes('オリーブ') ||
    text.includes('カーキ') ||
    text.includes('グリーン') ||
    text.includes('緑') ||
    text.includes('olive')
  ) {
    return 'オリーブ';
  }
  if (
    text.includes('ブラウン') ||
    text.includes('モカ') ||
    text.includes('キャメル') ||
    text.includes('茶') ||
    text.includes('brown')
  ) {
    return 'ブラウン';
  }

  // デフォルト（シャツは白、パンツは濃紺、その他はミディアムグレー）
  if (category === 'shirt') return '白';
  if (category === 'pants') return '濃紺';
  return 'ミディアムグレー';
}

/**
 * 服の寸法オブジェクトを検証・正規化する純粋関数
 * 10cm〜200cmの範囲の有限数値を0.5cm刻みに丸めて格納する。
 * 有効な数値が1つも含まれない場合は undefined を返す。
 */
export function validateGarmentMeasurements(
  val: unknown,
  category?: Category
): GarmentMeasurements | undefined {
  if (!val || typeof val !== 'object') return undefined;
  const candidate = val as Record<string, unknown>;
  const result: GarmentMeasurements = {};

  const sanitizeNumber = (num: unknown): number | undefined => {
    if (typeof num === 'number' && Number.isFinite(num) && num >= 10 && num <= 200) {
      return Math.round(num * 2) / 2;
    }
    return undefined;
  };

  if (!category || category === 'shirt') {
    const bodyLength = sanitizeNumber(candidate.bodyLength);
    const chestWidth = sanitizeNumber(candidate.chestWidth);
    const shoulderWidth = sanitizeNumber(candidate.shoulderWidth);
    const sleeveLength = sanitizeNumber(candidate.sleeveLength);
    if (bodyLength !== undefined) result.bodyLength = bodyLength;
    if (chestWidth !== undefined) result.chestWidth = chestWidth;
    if (shoulderWidth !== undefined) result.shoulderWidth = shoulderWidth;
    if (sleeveLength !== undefined) result.sleeveLength = sleeveLength;
  }

  if (!category || category === 'pants') {
    const waist = sanitizeNumber(candidate.waist);
    const inseam = sanitizeNumber(candidate.inseam);
    const totalLength = sanitizeNumber(candidate.totalLength);
    const hemWidth = sanitizeNumber(candidate.hemWidth);
    if (waist !== undefined) result.waist = waist;
    if (inseam !== undefined) result.inseam = inseam;
    if (totalLength !== undefined) result.totalLength = totalLength;
    if (hemWidth !== undefined) result.hemWidth = hemWidth;
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * 2つの寸法オブジェクトが同値かどうかをキー順序に依存せず判定する純粋関数
 */
export function areMeasurementsEqual(
  a?: GarmentMeasurements,
  b?: GarmentMeasurements
): boolean {
  const hasA = Boolean(a && Object.keys(a).length > 0);
  const hasB = Boolean(b && Object.keys(b).length > 0);
  if (!hasA && !hasB) return true;
  if (!hasA || !hasB) return false;

  const keys: (keyof GarmentMeasurements)[] = [
    'bodyLength',
    'chestWidth',
    'shoulderWidth',
    'sleeveLength',
    'waist',
    'inseam',
    'totalLength',
    'hemWidth',
  ];

  return keys.every((k) => a?.[k] === b?.[k]);
}

/**
 * 実寸目安オブジェクトを表示用の文字列にフォーマットする純粋関数
 */
export function formatGarmentMeasurements(
  measurements?: GarmentMeasurements,
  category?: Category
): string {
  if (!measurements || Object.keys(measurements).length === 0) {
    return '未設定';
  }
  const m = measurements;
  const parts: string[] = [];

  if (!category || category === 'shirt') {
    if (m.bodyLength !== undefined) parts.push(`着丈${m.bodyLength}cm`);
    if (m.chestWidth !== undefined) parts.push(`身幅${m.chestWidth}cm`);
    if (m.shoulderWidth !== undefined) parts.push(`肩幅${m.shoulderWidth}cm`);
    if (m.sleeveLength !== undefined) parts.push(`袖丈${m.sleeveLength}cm`);
  }

  if (!category || category === 'pants') {
    if (m.waist !== undefined) parts.push(`ウエスト${m.waist}cm`);
    if (m.inseam !== undefined) parts.push(`股下${m.inseam}cm`);
    if (m.totalLength !== undefined) parts.push(`総丈${m.totalLength}cm`);
    if (m.hemWidth !== undefined) parts.push(`裾幅${m.hemWidth}cm`);
  }

  return parts.length > 0 ? parts.join(' / ') : '未設定';
}

/**
 * 服領域の正規化座標 (0〜1000) を検証・クランプする純粋関数
 * 不正値や極小領域の場合は undefined を返す。
 */
export function normalizeCropBox(val: unknown): GarmentCropBox | undefined {
  if (!val || typeof val !== 'object') return undefined;
  const box = val as Partial<GarmentCropBox>;
  const { ymin, xmin, ymax, xmax } = box;

  if (
    typeof ymin !== 'number' ||
    typeof xmin !== 'number' ||
    typeof ymax !== 'number' ||
    typeof xmax !== 'number' ||
    !Number.isFinite(ymin) ||
    !Number.isFinite(xmin) ||
    !Number.isFinite(ymax) ||
    !Number.isFinite(xmax)
  ) {
    return undefined;
  }

  const clampedYmin = Math.max(0, Math.min(1000, Math.round(ymin)));
  const clampedXmin = Math.max(0, Math.min(1000, Math.round(xmin)));
  const clampedYmax = Math.max(0, Math.min(1000, Math.round(ymax)));
  const clampedXmax = Math.max(0, Math.min(1000, Math.round(xmax)));

  const width = clampedXmax - clampedXmin;
  const height = clampedYmax - clampedYmin;

  // 面積が極小（幅・高さが50未満、または面積が全体の2.5%未満）なら無効
  if (width < 50 || height < 50 || width * height < 25000) {
    return undefined;
  }

  return {
    ymin: clampedYmin,
    xmin: clampedXmin,
    ymax: clampedYmax,
    xmax: clampedXmax,
  };
}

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
    // 注意: 表示用の inferGarmentColor はここでは呼ばず、データ上は未確定 (undefined) のまま維持する
    const rawColor = item.color as unknown;
    let itemColor: GarmentColor | undefined = undefined;
    if (typeof rawColor === 'string' && rawColor.trim() !== '') {
      if (isValidGarmentColor(rawColor)) {
        itemColor = rawColor;
      }
      // 不正値（'ネイビー' や古い独自文字列等）の場合は undefined にサニタイズ（全体の読み込みは失敗させない）
    }

    // measurements の正規化（不正なフィールドは除去し、有効な測定値のみ保持）
    const itemMeasurements = item.measurements
      ? validateGarmentMeasurements(item.measurements, item.category as Category)
      : undefined;

    // 一時プロパティ (cropBox, garmentBox 等) を除外したクリーンな ClosetItem を作成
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

export interface ClosetBackupValidationResult {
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

    const shirtId = p.shirtId.trim();
    const pantsId = p.pantsId.trim();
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
 * - wearHistory / wifeNgPairs が未定義の場合は undefined のまま返し、旧形式バックアップとして後方互換で受理する
 * - 返却される data (ClosetData) には items と updatedAt のみを含め、wearHistory / wifeNgPairs を混入させない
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

/**
 * 奥様NGペアをマージした ClosetData を生成する
 */
export function mergeClosetDataWithWifeNg(
  closetData: ClosetData,
  wifeNgPairs: WifeNgPair[]
): ClosetData {
  if (wifeNgPairs.length === 0) return closetData;

  return {
    items: closetData.items.map((item) => {
      const relatedNgs = wifeNgPairs.filter((pair) =>
        item.category === 'shirt' ? pair.shirtId === item.id : pair.pantsId === item.id
      );
      if (relatedNgs.length === 0) return item;

      const additionalIds = relatedNgs.map((pair) =>
        item.category === 'shirt' ? pair.pantsId : pair.shirtId
      );
      const additionalSet = new Set(additionalIds);
      const mergedNgIds = Array.from(new Set([...item.ngIds, ...additionalIds]));
      const filteredOfficeRecommendIds = item.officeRecommendIds.filter(
        (id) => !additionalSet.has(id)
      );
      const filteredRemoteRecommendIds = item.remoteRecommendIds.filter(
        (id) => !additionalSet.has(id)
      );
      const hasNoNgText = item.ngReason.startsWith('なし');
      const mergedReason = hasNoNgText
        ? `奥様NG指定（${additionalIds.join(', ')}）`
        : item.ngReason.includes('奥様NG')
        ? item.ngReason
        : `${item.ngReason} / 奥様NG指定（${additionalIds.join(', ')}）`;

      return {
        ...item,
        officeRecommendIds: filteredOfficeRecommendIds,
        remoteRecommendIds: filteredRemoteRecommendIds,
        ngIds: mergedNgIds,
        ngReason: mergedReason,
      };
    }),
  };
}

/**
 * シャツとパンツのペアがNGかどうかを判定する
 */
export function checkIsNgPair(
  shirtId: string,
  pantsId: string,
  itemMap: Map<string, ClosetItem>,
  wifeNgPairs: WifeNgPair[]
): { isNg: boolean; reason: string; isWifeNg: boolean } {
  const wifeNg = wifeNgPairs.find(
    (p) => p.shirtId === shirtId && p.pantsId === pantsId
  );
  if (wifeNg) {
    return { isNg: true, reason: wifeNg.reason || '奥様NG指定', isWifeNg: true };
  }

  const shirt = itemMap.get(shirtId);
  if (shirt && shirt.ngIds.includes(pantsId)) {
    return { isNg: true, reason: shirt.ngReason || '相性NG', isWifeNg: false };
  }

  const p = itemMap.get(pantsId);
  if (p && p.ngIds.includes(shirtId)) {
    return { isNg: true, reason: p.ngReason || '相性NG', isWifeNg: false };
  }

  return { isNg: false, reason: '', isWifeNg: false };
}

/**
 * コーディネートの相性理由テキストを生成する
 */
export function getAffinityReason(
  shirt: ClosetItem,
  pantsItem: ClosetItem,
  scene: SceneMode
): string {
  if (scene === 'office') {
    if (shirt.id === 'S2' || shirt.id === 'S4' || shirt.id === 'S7') {
      return `${pantsItem.name} の質感を清潔な白シャツが最大限に引き立てる王道オフィススタイル。`;
    }
    if (pantsItem.id === 'P8') {
      return `濃紺スラックスの端正なシルエットが、${shirt.name} を上品に引き締めます。`;
    }
    if (pantsItem.id === 'P9') {
      return `ミディアムグレーの万能性が発揮され、誠実さとこなれ感を両立する組み合わせ。`;
    }
    if (pantsItem.id === 'P3') {
      return `グレージュの柔らかなトーンが寒色シャツと美しく調和し、好印象を与えます。`;
    }
    return `ドレス度 ${((shirt.dressScore + pantsItem.dressScore) / 2).toFixed(1)}。出社・対面業務に最適な清潔感ある配色です。`;
  } else {
    if (pantsItem.comfortScore >= 4.5) {
      return `快適度 ${pantsItem.comfortScore.toFixed(1)}。長時間のデスクワークやリモートでもストレスフリーです。`;
    }
    return `リラックス感と画面越しの清潔感を両立できるスマートカジュアル。`;
  }
}

/**
 * 選択されたシャツに対するおすすめパンツ、その他のパンツ、NGパンツを算出する
 */
export function calculateRecommendationsForShirt(
  shirtId: string,
  scene: SceneMode,
  itemMap: Map<string, ClosetItem>,
  pants: ClosetItem[],
  wifeNgPairs: WifeNgPair[],
  yesterdayWornPantsIds: Set<string>
): {
  recommended: RecommendationResult[];
  otherOk: RecommendationResult[];
  ngList: { pants: ClosetItem; reason: string; isWifeNg: boolean }[];
} {
  const shirt = itemMap.get(shirtId);
  if (!shirt || shirt.archived) {
    return { recommended: [], otherOk: [], ngList: [] };
  }

  const recommended: RecommendationResult[] = [];
  const otherOk: RecommendationResult[] = [];
  const ngList: { pants: ClosetItem; reason: string; isWifeNg: boolean }[] = [];

  pants.forEach((p) => {
    if (p.archived) return;
    const ngCheck = checkIsNgPair(shirt.id, p.id, itemMap, wifeNgPairs);
    if (ngCheck.isNg) {
      ngList.push({
        pants: p,
        reason: ngCheck.reason,
        isWifeNg: ngCheck.isWifeNg,
      });
      return;
    }

    // オフィス出社モード時は、ドレス度 3.0 未満（スウェット・ジョガー系）を出社候補から除外
    if (scene === 'office' && p.dressScore < 3.0) {
      ngList.push({
        pants: p,
        reason: `オフィス出社不適合（ドレス度 ${p.dressScore}：スウェット・ジョガー系）`,
        isWifeNg: false,
      });
      return;
    }

    const isYesterdayWorn = yesterdayWornPantsIds.has(p.id);
    const isOfficeRec = shirt.officeRecommendIds.includes(p.id);
    const isRemoteRec = shirt.remoteRecommendIds.includes(p.id);
    const isPrimaryRec = scene === 'office' ? isOfficeRec : isRemoteRec;
    const isSecondaryRec =
      scene === 'office'
        ? p.officeRecommendIds.includes(shirt.id)
        : p.remoteRecommendIds.includes(shirt.id);

    const score =
      scene === 'office'
        ? (p.dressScore * 1.5 + p.comfortScore) * (isPrimaryRec ? 1.5 : isSecondaryRec ? 1.2 : 1.0)
        : (p.comfortScore * 1.5 + p.dressScore) * (isPrimaryRec ? 1.5 : isSecondaryRec ? 1.2 : 1.0);

    const reason = getAffinityReason(shirt, p, scene);

    const result: RecommendationResult = {
      pants: p,
      rank: 0,
      isYesterdayWorn,
      score,
      affinityReason: reason,
      dressScore: p.dressScore,
      comfortScore: p.comfortScore,
      isOfficeRecommend: isOfficeRec,
      isRemoteRecommend: isRemoteRec,
    };

    if (isPrimaryRec || isSecondaryRec) {
      recommended.push(result);
    } else {
      otherOk.push(result);
    }
  });

  const sortFn = (a: RecommendationResult, b: RecommendationResult) => {
    if (a.isYesterdayWorn !== b.isYesterdayWorn) {
      return a.isYesterdayWorn ? 1 : -1;
    }
    return b.score - a.score;
  };

  recommended.sort(sortFn);
  otherOk.sort(sortFn);

  recommended.forEach((rec, idx) => {
    rec.rank = idx + 1;
  });

  return {
    recommended,
    otherOk,
    ngList,
  };
}

/**
 * 気象連動の推奨袖丈区分
 */
export type SleeveCategory = 'short' | 'seven' | 'long';

/**
 * シャツが指定の袖丈区分（気温目安）に合致するか判定する純粋関数
 */
export function isShirtMatchingSleeveCategory(
  shirt: ClosetItem,
  category: SleeveCategory
): boolean {
  const sleeve = shirt.seasonSleeve || '';
  if (category === 'long') {
    return sleeve.includes('長袖');
  }
  if (category === 'seven') {
    return sleeve.includes('七分袖') || sleeve.includes('長袖');
  }
  return sleeve.includes('半袖') || sleeve.includes('七分袖');
}

/**
 * 非シャツ系（カットソー・Tシャツ・ニット・スウェット等）キーワードの正規表現
 * （「Tシャツ」「スウェットシャツ」のように文字列中に「シャツ」が含まれていても優先して非シャツと判定する）
 */
const NON_SHIRT_TOP_KEYWORD_REGEX =
  /tシャツ|ティーシャツ|ロンt|カットソー|スウェット|トレーナー|プルオーバー|ニット|セーター|パーカー|フーディ|モックネック|タートルネック|ヘンリーネック|タンクトップ|ベスト|フリース/;

/**
 * シャツ系（襟付きシャツ・ブラウス等）キーワードの正規表現
 */
const COLLARED_SHIRT_TOP_KEYWORD_REGEX =
  /シャツ|ブラウス|bd|オックスフォード|シャンブレー|ブロード/;

/**
 * 1枚ものトップスが「シャツ（オフィス出社向き）」か「シャツ以外（カットソー・ニット等、外出向き）」かを
 * アイテム名（name）から決定論的に判定する純粋関数。
 *
 * 判定ルール:
 * 1. 名前を正規化（全角英数は半角化、小文字化）
 * 2. 非シャツ系キーワード（Tシャツ、ロンT、カットソー、スウェット、ニット、セーター等）を含む場合 -> false（非シャツ）
 * 3. 上記に該当せず、シャツ系キーワード（シャツ、ブラウス、BD、オックスフォード等）を含む場合 -> true（シャツ）
 * 4. それ以外（例: 「白クルーネック」等） -> false（非シャツ）
 */
export function isCollaredShirtTop(item: ClosetItem): boolean {
  const normalized = (item.name || '').normalize('NFKC').toLowerCase();

  // 1. 非シャツ系キーワードの優先除外
  if (NON_SHIRT_TOP_KEYWORD_REGEX.test(normalized)) {
    return false;
  }

  // 2. シャツ系キーワードの判定
  if (COLLARED_SHIRT_TOP_KEYWORD_REGEX.test(normalized)) {
    return true;
  }

  // 3. デフォルトは非シャツ（カジュアル・外出向き）
  return false;
}

/**
 * 1枚ものトップスが指定シーン（オフィス出社 / 外出）に合致するか判定する純粋関数。
 * - office (オフィス出社): シャツ（isCollaredShirtTop === true）
 * - remote (外出): シャツじゃないもの（isCollaredShirtTop === false）
 * ※ 重なりなく排他的に二分される。
 */
export function isTopMatchingScene(item: ClosetItem, scene: SceneMode): boolean {
  const isShirt = isCollaredShirtTop(item);
  return scene === 'office' ? isShirt : !isShirt;
}

/**
 * YYYY-MM-DD 文字列の日付オフセット計算（純粋関数）
 */
function getDayOffsetDateString(baseDateStr: string, offsetDays: number): string {
  const [year, month, day] = baseDateStr.split('-').map(Number);
  const d = new Date(year, month - 1, day);
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dt = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dt}`;
}

/**
 * 2つの YYYY-MM-DD 文字列の日数差 (dateStrA - dateStrB)
 */
function getDaysDifference(dateStrA: string, dateStrB: string): number {
  const [yA, mA, dA] = dateStrA.split('-').map(Number);
  const [yB, mB, dB] = dateStrB.split('-').map(Number);
  const utcA = Date.UTC(yA, mA - 1, dA);
  const utcB = Date.UTC(yB, mB - 1, dB);
  return Math.round((utcA - utcB) / (24 * 60 * 60 * 1000));
}

function getTodayDateString(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * おすすめシャツ選定用の入力パラメータ
 */
export interface SelectRecommendedShirtsParams {
  shirts: ClosetItem[];
  sleeveCategory: SleeveCategory;
  scene: SceneMode;
  wearHistory: WearRecord[];
  todayStr?: string;
  limit?: number;
  // 後方互換性用（内部ではパンツ相性に依存しない）
  itemMap?: Map<string, ClosetItem>;
  pants?: ClosetItem[];
  wifeNgPairs?: WifeNgPair[];
  yesterdayWornPantsIds?: Set<string>;
}

/**
 * おすすめシャツのスコアリング詳細
 */
export interface RecommendedShirtScoredItem {
  shirt: ClosetItem;
  coolingTier: number; // 0: 4日以上前または未着用, 1: 2〜3日前, 2: 昨日（または直近記録日）
  daysSinceLastWorn: number;
  recentWearCount: number;
  totalWearCount: number;
  priorityScore: number;
}

/**
 * おすすめシャツ選定結果
 */
export interface RecommendedShirtsResult {
  recommendedShirts: ClosetItem[];
  matchingShirts: ClosetItem[];
  hiddenShirts: ClosetItem[];
  scoredCandidates: RecommendedShirtScoredItem[];
}

/**
 * 天気（気温適合）・シーン（排他二分：出社＝シャツ／外出＝シャツ以外）・着用履歴から朝モード用のおすすめトップス（上位最大3着）を選定する純粋関数
 * トップス自身の属性のみで選定し、パンツ推奨の有無には依存しない。
 */
export function selectRecommendedShirtsForToday(
  params: SelectRecommendedShirtsParams
): RecommendedShirtsResult {
  const {
    shirts,
    sleeveCategory,
    scene,
    wearHistory,
    todayStr = getTodayDateString(),
    limit = 3,
  } = params;

  const yesterdayStr = getDayOffsetDateString(todayStr, -1);
  const thirtyDaysAgoStr = getDayOffsetDateString(todayStr, -30);

  // 1. 全シャツを気温適合・非適合に分割（片付けた服は除外）
  const activeShirts = shirts.filter((s) => !s.archived);
  const matchingShirts: ClosetItem[] = [];
  const hiddenShirts: ClosetItem[] = [];

  for (const s of activeShirts) {
    if (isShirtMatchingSleeveCategory(s, sleeveCategory)) {
      matchingShirts.push(s);
    } else {
      hiddenShirts.push(s);
    }
  }

  // 過去の着用履歴から直近記録日（yesterdayStrが存在しない場合のフォールバック）を特定
  const pastRecords = wearHistory
    .filter((r) => r.date < todayStr)
    .sort((a, b) => b.date.localeCompare(a.date));
  const latestRecordDate = pastRecords[0]?.date;

  // 2. 気温適合のうち「1枚もの（!isOuterwear）」かつ「シーン適合種別（オフィス＝シャツ / 外出＝非シャツ）」のみを母集団として選定
  const candidates = matchingShirts.filter(
    (s) => !s.isOuterwear && isTopMatchingScene(s, scene)
  );

  const scoredCandidates: RecommendedShirtScoredItem[] = candidates.map((shirt) => {
    // このシャツが着用された履歴（shirtId または outerwearId として）
    const shirtWears = wearHistory.filter(
      (r) => r.date < todayStr && (r.shirtId === shirt.id || r.outerwearId === shirt.id)
    );
    const sortedWears = shirtWears.sort((a, b) => b.date.localeCompare(a.date));
    const lastWornDate = sortedWears[0]?.date;

    // 冷却階層 (coolingTier):
    // 2: 昨日（または直近記録日）に着用
    // 1: 2〜3日前に着用
    // 0: 4日以上前または未着用
    let coolingTier = 0;
    let daysSinceLastWorn = 30;

    if (lastWornDate) {
      daysSinceLastWorn = Math.max(1, getDaysDifference(todayStr, lastWornDate));
      const isYesterday = lastWornDate === yesterdayStr;
      const isLatestPast =
        !wearHistory.some((r) => r.date === yesterdayStr) && lastWornDate === latestRecordDate;
      if (isYesterday || isLatestPast || daysSinceLastWorn <= 1) {
        coolingTier = 2;
      } else if (daysSinceLastWorn <= 3) {
        coolingTier = 1;
      } else {
        coolingTier = 0;
      }
    }

    // 着用回数
    const recentWearCount = shirtWears.filter((r) => r.date >= thirtyDaysAgoStr).length;
    const totalWearCount = shirtWears.length;

    // トップス自身のシーン適性スコア微調整（オフィス: dressScore * 1.5、外出: comfortScore * 1.5）
    const sceneScore = (scene === 'office' ? shirt.dressScore : shirt.comfortScore) * 1.5;
    const daysBonus = 2.0 * Math.min(30, daysSinceLastWorn);
    const wearPenalty = 8.0 * recentWearCount + 1.5 * Math.min(10, totalWearCount);

    const priorityScore = sceneScore + daysBonus - wearPenalty;

    return {
      shirt,
      coolingTier,
      daysSinceLastWorn,
      recentWearCount,
      totalWearCount,
      priorityScore,
    };
  });

  const sortScoredItems = (a: RecommendedShirtScoredItem, b: RecommendedShirtScoredItem) => {
    // 1. 冷却階層（0が最優先、2が末尾）
    if (a.coolingTier !== b.coolingTier) {
      return a.coolingTier - b.coolingTier;
    }
    // 2. 優先度スコア（高い順）
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
    // 3. ID昇順（決定論的タイブレーク）
    return a.shirt.id.localeCompare(b.shirt.id, undefined, { numeric: true });
  };

  const ordered = scoredCandidates.sort(sortScoredItems);
  const recommendedShirts = ordered.slice(0, limit).map((item) => item.shirt);

  return {
    recommendedShirts,
    matchingShirts,
    hiddenShirts,
    scoredCandidates: ordered,
  };
}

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

  // 大文字に正規化 (例: s10 -> S10, p16 -> P16)
  const normalizedId = candidate.id.trim().toUpperCase();
  candidate = { ...candidate, id: normalizedId };

  if (candidate.category !== 'shirt' && candidate.category !== 'pants') {
    return {
      valid: false,
      error: `カテゴリ "${candidate.category}" が不正です（"shirt" または "pants"）。`,
    };
  }

  // 同一IDの既存アイテムが存在する場合、カテゴリの一致を必須とする（異カテゴリ上書きによるデータ破壊防止）
  const existingSameId = existingData.items.find((i) => i.id === normalizedId);
  if (existingSameId && existingSameId.category !== candidate.category) {
    return {
      valid: false,
      error: `ID "${normalizedId}" は既にカテゴリ "${existingSameId.category}" として存在するため、カテゴリ "${candidate.category}" での上書きはできません。`,
    };
  }

  // カテゴリとID接頭辞の一致チェック (shirt なら S + 正の整数、pants なら P + 正の整数)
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

  // imageUrl を確定した ID（大文字正規化後の ID）に基づく標準パス (/images/${normalizedId}.jpg) へ正規化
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

  // 参照先 ID の整合性検査（反対カテゴリのみを参照しているか、かつ既存データに存在するか）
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

  // 推薦と NG の重複矛盾検査
  const recSet = new Set([...candidate.officeRecommendIds, ...candidate.remoteRecommendIds]);
  for (const ngId of candidate.ngIds) {
    if (recSet.has(ngId)) {
      return {
        valid: false,
        error: `[${candidate.id}] のID "${ngId}" が推薦リストと ngIds の両方に含まれており矛盾しています。`,
      };
    }
  }

  // 寸法（measurements）の範囲チェック（指定された対象カテゴリ寸法は 10〜200cm の有限数値であること）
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

  // measurements の検証・正規化 (0.5cm刻み)
  const validatedMeasurements = candidate.measurements
    ? validateGarmentMeasurements(candidate.measurements, candidate.category)
    : undefined;

  // 色の検証（非ブロッキング化: パレット外・欠落でも登録を止めず警告扱い、notes に目安追記）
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

  // 一時プロパティ (cropBox, garmentBox 等) を除外したクリーンな ClosetItem を返却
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
    // 1. 同一IDのアイテムが存在する場合は、新アイテムで置き換える
    if (existingItem.id === newId) {
      itemReplaced = true;
      return newItem;
    }

    // 2. 同一カテゴリの別アイテムの場合：既存ペアの相性配列は一切変更しない（不変性保証）
    if (existingItem.category === newItem.category) {
      return existingItem;
    }

    // 3. 相手カテゴリのアイテムの場合：newItem との双方向リンクのみを決定論的に反映
    const peer = existingItem;
    const peerId = peer.id;

    // 一旦 newId を除いた配列を作成（再インポート時などの重複防止）
    const baseOffice = peer.officeRecommendIds.filter((id) => id !== newId);
    const baseRemote = peer.remoteRecommendIds.filter((id) => id !== newId);
    const baseNg = peer.ngIds.filter((id) => id !== newId);

    if (ngSet.has(peerId)) {
      // newItem が peer を NG に指定している場合：peer 側の ngIds にも newId を追加
      return {
        ...peer,
        officeRecommendIds: baseOffice,
        remoteRecommendIds: baseRemote,
        ngIds: [...baseNg, newId],
      };
    }

    // NG でない場合：推薦指定があれば peer 側にも newId を追加
    const nextOffice = officeRecSet.has(peerId) ? [...baseOffice, newId] : baseOffice;
    const nextRemote = remoteRecSet.has(peerId) ? [...baseRemote, newId] : baseRemote;

    return {
      ...peer,
      officeRecommendIds: nextOffice,
      remoteRecommendIds: nextRemote,
      ngIds: baseNg,
    };
  });

  // 既存データ内に同一IDが存在しなかった場合は、新規アイテムを追加
  if (!itemReplaced) {
    updatedItems.push(newItem);
  }

  return {
    items: updatedItems,
    updatedAt: existingData.updatedAt,
  };
}

/**
 * 全シャツ・全パンツの相性を走査し、ボトルネックアイテムを動的に集計する
 */
export function analyzeWardrobeStats(
  shirts: ClosetItem[],
  pants: ClosetItem[],
  itemMap: Map<string, ClosetItem>,
  wifeNgPairs: WifeNgPair[]
): WardrobeAnalysisResult {
  const shirtStats: ItemCompatibilityStats[] = [];
  const pantsStats: ItemCompatibilityStats[] = [];
  const bottleneckShirts: ItemCompatibilityStats[] = [];
  const bottleneckPants: ItemCompatibilityStats[] = [];

  // 1. シャツごとの分析
  for (const shirt of shirts) {
    const officeRecommendIds: string[] = [];
    const remoteRecommendIds: string[] = [];
    const acceptableIds: string[] = [];
    const ngIds: string[] = [];
    const wifeNgIds: string[] = [];

    for (const p of pants) {
      const ngCheck = checkIsNgPair(shirt.id, p.id, itemMap, wifeNgPairs);
      if (ngCheck.isNg) {
        ngIds.push(p.id);
        if (ngCheck.isWifeNg) {
          wifeNgIds.push(p.id);
        }
        continue;
      }

      // 出社適合（ドレス度3.0以上）かつ推薦に含まれるか
      const isOfficeRec =
        (shirt.officeRecommendIds.includes(p.id) || p.officeRecommendIds.includes(shirt.id)) &&
        p.dressScore >= 3.0;
      const isRemoteRec =
        shirt.remoteRecommendIds.includes(p.id) || p.remoteRecommendIds.includes(shirt.id);

      if (isOfficeRec) {
        officeRecommendIds.push(p.id);
      }
      if (isRemoteRec) {
        remoteRecommendIds.push(p.id);
      }
      if (!isOfficeRec && !isRemoteRec) {
        acceptableIds.push(p.id);
      }
    }

    // 出社推奨が2本以下、またはNGが過半数のシャツをボトルネックと判定
    const isBottleneck =
      officeRecommendIds.length <= 2 || ngIds.length > pants.length / 2;
    let bottleneckReason: string | undefined;
    if (officeRecommendIds.length <= 2) {
      bottleneckReason = `出社可能な相棒が${officeRecommendIds.length}本と不足しています`;
    } else if (ngIds.length > pants.length / 2) {
      bottleneckReason = `NG判定が${ngIds.length}本（過半数）と多く着回しが制限されています`;
    }

    const stat: ItemCompatibilityStats = {
      item: shirt,
      officeRecommendIds,
      remoteRecommendIds,
      acceptableIds,
      ngIds,
      wifeNgIds,
      isBottleneck,
      bottleneckReason,
    };

    shirtStats.push(stat);
    if (isBottleneck) {
      bottleneckShirts.push(stat);
    }
  }

  // 2. パンツごとの分析
  for (const p of pants) {
    const officeRecommendIds: string[] = [];
    const remoteRecommendIds: string[] = [];
    const acceptableIds: string[] = [];
    const ngIds: string[] = [];
    const wifeNgIds: string[] = [];

    for (const shirt of shirts) {
      const ngCheck = checkIsNgPair(shirt.id, p.id, itemMap, wifeNgPairs);
      if (ngCheck.isNg) {
        ngIds.push(shirt.id);
        if (ngCheck.isWifeNg) {
          wifeNgIds.push(shirt.id);
        }
        continue;
      }

      const isOfficeRec =
        (shirt.officeRecommendIds.includes(p.id) || p.officeRecommendIds.includes(shirt.id)) &&
        p.dressScore >= 3.0;
      const isRemoteRec =
        shirt.remoteRecommendIds.includes(p.id) || p.remoteRecommendIds.includes(shirt.id);

      if (isOfficeRec) {
        officeRecommendIds.push(shirt.id);
      }
      if (isRemoteRec) {
        remoteRecommendIds.push(shirt.id);
      }
      if (!isOfficeRec && !isRemoteRec) {
        acceptableIds.push(shirt.id);
      }
    }

    // 合わせられるシャツ（NG以外）が3着以下、またはNGが過半数のパンツをボトルネックと判定
    const availableShirtCount = shirts.length - ngIds.length;
    const isBottleneck =
      availableShirtCount <= 3 || ngIds.length > shirts.length / 2;
    let bottleneckReason: string | undefined;
    if (availableShirtCount <= 3) {
      bottleneckReason = `合わせられるシャツが${availableShirtCount}着のみで孤立気味です`;
    } else if (ngIds.length > shirts.length / 2) {
      bottleneckReason = `NG指定シャツが${ngIds.length}着と多く、合わせる相手を選びます`;
    }

    const stat: ItemCompatibilityStats = {
      item: p,
      officeRecommendIds,
      remoteRecommendIds,
      acceptableIds,
      ngIds,
      wifeNgIds,
      isBottleneck,
      bottleneckReason,
    };

    pantsStats.push(stat);
    if (isBottleneck) {
      bottleneckPants.push(stat);
    }
  }

  const officeAcePants = pants.filter((p) => p.dressScore >= 3.5);

  return {
    shirtStats,
    pantsStats,
    bottleneckShirts,
    bottleneckPants,
    officeAcePants,
  };
}

/**
 * 下書きアイテムの種別 (shirt ↔ pants) を切り替える純粋関数 (条件2)
 * - category を targetCategory に更新
 * - id を targetCategory の次連番 (getNextSequentialId) に更新
 * - imageUrl を `/images/${newId}.jpg` に更新
 * - 3つの相性リスト (officeRecommendIds, remoteRecommendIds, ngIds) を [] に自動クリア
 * - measurements を undefined に自動クリア
 * - ngReason を 'なし' に初期化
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
 * 対象アイテム以外のプロパティや相性配列、他アイテムのデータは1ビットも変更せず不変性を保証する。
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
 * 対象アイテム以外のプロパティや相性配列、他アイテムのデータは1ビットも変更せず不変性を保証する。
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
    // パンツは羽織り対象外（不変でそのまま返す）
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
 * includedFlags[i] === false のアイテムは除外（ID繰り上げの消費を行わない）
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
 * - 色パレット外・欠落は警告通過とし、パレット外色名は notes 末尾に目安を追記する
 * - 色以外のエラーは拒否し、部分適用時は成功着のみマージして失敗着は remainingDrafts に格納する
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

    // 既存アイテムIDとの重複防止チェック（修正4）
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

    // 決定論的連番IDの採番（前の着が失敗しても歯抜けにならないよう現在の workingData.items から採番）
    const assignedId = getNextSequentialId(workingData.items, draft.category);
    const candidate: BatchGarmentDraftItem = {
      ...draft,
      id: assignedId,
      imageUrl: `/images/${assignedId}.jpg`,
    };

    // 案B確定: バッチ開始時点の確定済み既存データ (existingData) を基準に未確定IDを安全にストリップ
    const sanitized = sanitizeDraftPeerReferences(candidate, existingData);

    // 単一アイテムバリデータで検証（色の未確定は警告通過、色以外のエラーは拒否）
    const validation = validateSingleClosetItem(sanitized, workingData);

    if (validation.valid && validation.item) {
      workingData = mergeSingleItemIntoClosetData(workingData, validation.item);
      appliedCount++;

      // 双方向リンクで更新された相手着数を算出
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

export interface ParsedSyncInput {
  kind: 'single' | 'batch_garments' | 'invalid';
  item?: Partial<ClosetItem>;
  cropBox?: GarmentCropBox | null;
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
        // 正系フロー: { "garments": [...] }
        batchCandidates = (parsed as any).garments;
      } else if (isRawArray && parsed.length > 0) {
        // 修正4: 服ドラフト配列ショートカットの場合、「要素に id が無いこと」を必須とする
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
        // 修正4: 要素の id が既存ワードローブに存在する場合は警告して登録に進ませない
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

export const FAILED_DRIVE_UPLOADS_STORAGE_KEY = 'smart_closet_failed_drive_uploads';

export interface FailedDriveUploadItem {
  itemId: string;
  label: string;
  failedAt?: number;
  /** 単一登録で IndexedDB 本保存（saveImageBlob）自体が失敗した場合の復旧フラグ */
  needsLocalSave?: boolean;
  /** アイテム固有の退避領域（PENDING_RETRY_<ID>）の参照キー（共有下書きとは分離） */
  pendingImageKey?: string;
  /** 単一登録の本保存リトライ用 cropBox メタデータ（画像本体は localStorage に保存しない） */
  cropBox?: GarmentCropBox;
}

const PENDING_RETRY_KEY_PREFIX = 'PENDING_RETRY_';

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
          const validCropBox = normalizeCropBox(item.cropBox);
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

export interface RetryUploadResult {
  succeededItemIds: string[];
  failedItemIds: string[];
  missingImageItemIds: string[];
  readErrorItemIds: string[];
  locallySavedItemIds: string[];
}

export interface ProcessDriveRetryOptions {
  recoverLocalImageFn?: (
    item: FailedDriveUploadItem
  ) => Promise<{ blob: Blob; dataUrl: string } | null>;
  saveImageBlobFn?: (id: string, blob: Blob, updatedAt: number) => Promise<void>;
  cleanupRecoveredImageFn?: (item: FailedDriveUploadItem) => Promise<void>;
  hasDriveConfig?: boolean;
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

/**
 * 買い足し相談プロンプト生成の入力型
 */
export interface ShoppingConsultationPromptInput {
  items: ClosetItem[];
  wifeNgPairs: WifeNgPair[];
  wearHistory?: WearRecord[];
  userMemo?: string;
  todayStr?: string; // YYYY-MM-DD（省略時は生成日のローカル日付）
}

function getConsultationSeasonContext(todayStr: string): {
  currentSeason: string;
  targetSeasonGuidance: string;
} {
  const month = Number(todayStr.split('-')[1]);
  if (month >= 3 && month <= 5) {
    return {
      currentSeason: '春',
      targetSeasonGuidance: '春〜初夏（長袖・七分袖中心、5月は半袖準備も視野）',
    };
  }
  if (month >= 6 && month <= 8) {
    return {
      currentSeason: '夏',
      targetSeasonGuidance: '夏〜初秋（半袖・七分袖中心、8月は秋向け長袖の先取りも視野）',
    };
  }
  if (month >= 9 && month <= 11) {
    return {
      currentSeason: '秋',
      targetSeasonGuidance: '秋〜冬（長袖・七分袖・羽織り中心、11月は冬本番向けを重視）',
    };
  }
  return {
    currentSeason: '冬',
    targetSeasonGuidance: '冬〜初春（長袖・羽織り中心、2月は春向け長袖の先取りも視野）',
  };
}

function summarizeWearHistoryPeriod(wearHistory: WearRecord[]): string {
  const total = wearHistory.length;
  if (total === 0) {
    return '記録なし（0件）';
  }

  let officeCount = 0;
  let remoteCount = 0;
  let minDate = '';
  let maxDate = '';

  for (const record of wearHistory) {
    if (record.scene === 'office') {
      officeCount++;
    } else {
      remoteCount++;
    }
    if (typeof record.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.date)) {
      if (!minDate || record.date < minDate) minDate = record.date;
      if (!maxDate || record.date > maxDate) maxDate = record.date;
    }
  }

  const breakdown = `記録${total}件：出社${officeCount}件 / リモート・外出${remoteCount}件`;
  if (!minDate || !maxDate) {
    return `日付不明（${breakdown}）`;
  }
  if (minDate === maxDate) {
    return `${minDate}（${breakdown}）`;
  }
  return `${minDate} 〜 ${maxDate}（${breakdown}）`;
}

function formatColorDistribution(list: ClosetItem[], unit: '着' | '本'): string {
  if (list.length === 0) return 'なし';

  const countMap = new Map<string, number>();
  for (const item of list) {
    const label = item.color ?? '未確定';
    countMap.set(label, (countMap.get(label) || 0) + 1);
  }

  const paletteOrder = new Map<string, number>(
    GARMENT_COLOR_PALETTE.map((color, idx) => [color, idx])
  );

  return Array.from(countMap.entries())
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      const idxA = paletteOrder.get(a[0]) ?? Number.MAX_SAFE_INTEGER;
      const idxB = paletteOrder.get(b[0]) ?? Number.MAX_SAFE_INTEGER;
      return idxA - idxB;
    })
    .map(([color, count]) => `${color}: ${count}${unit}`)
    .join('、');
}

function formatSleeveDistribution(shirts: ClosetItem[]): string {
  if (shirts.length === 0) return 'なし';

  let longCount = 0;
  let sevenCount = 0;
  let shortCount = 0;
  let otherCount = 0;

  for (const shirt of shirts) {
    const sleeve = shirt.seasonSleeve || '';
    if (sleeve.includes('長袖')) {
      longCount++;
    } else if (sleeve.includes('七分袖')) {
      sevenCount++;
    } else if (sleeve.includes('半袖')) {
      shortCount++;
    } else {
      otherCount++;
    }
  }

  const parts = [`長袖系 ${longCount}着`, `七分袖系 ${sevenCount}着`, `半袖系 ${shortCount}着`];
  if (otherCount > 0) {
    parts.push(`その他 ${otherCount}着`);
  }
  return parts.join(' / ');
}

function buildConsultationSummarySection(params: {
  activeShirts: ClosetItem[];
  activeSingleShirts: ClosetItem[];
  activeOuterwearShirts: ClosetItem[];
  activePants: ClosetItem[];
  activeWifeNgPairs: WifeNgPair[];
  wearHistoryPeriodSummary: string;
}): string {
  const {
    activeShirts,
    activeSingleShirts,
    activeOuterwearShirts,
    activePants,
    activeWifeNgPairs,
    wearHistoryPeriodSummary,
  } = params;

  const activeTopsDress3PlusCount = activeShirts.filter((s) => s.dressScore >= 3.0).length;
  const officePriorityPants = activePants.filter((p) => p.dressScore >= 3.5);
  const officeSecondaryPants = activePants.filter((p) => p.dressScore >= 3.0 && p.dressScore < 3.5);
  const officeExcludedPants = activePants.filter((p) => p.dressScore < 3.0);
  const officeEligiblePants = activePants.filter((p) => p.dressScore >= 3.0);

  const activeItemMap = new Map<string, ClosetItem>();
  for (const s of activeShirts) activeItemMap.set(s.id, s);
  for (const p of activePants) activeItemMap.set(p.id, p);

  const bottleneckSingleShirts = activeSingleShirts
    .map((shirt) => {
      let officeRecCount = 0;
      let officeNonNgCount = 0;
      let ngCount = 0;

      for (const p of activePants) {
        const ngCheck = checkIsNgPair(shirt.id, p.id, activeItemMap, activeWifeNgPairs);
        if (ngCheck.isNg) {
          ngCount++;
          continue;
        }
        if (p.dressScore >= 3.0) {
          officeNonNgCount++;
          if (shirt.officeRecommendIds.includes(p.id) || p.officeRecommendIds.includes(shirt.id)) {
            officeRecCount++;
          }
        }
      }

      return { shirt, officeRecCount, officeNonNgCount, ngCount };
    })
    .filter(
      (entry) =>
        entry.officeRecCount <= 3 ||
        (activePants.length > 0 && entry.ngCount / activePants.length >= 0.4)
    )
    .sort((a, b) => {
      if (a.officeRecCount !== b.officeRecCount) return a.officeRecCount - b.officeRecCount;
      if (b.ngCount !== a.ngCount) return b.ngCount - a.ngCount;
      return a.shirt.id.localeCompare(b.shirt.id);
    });

  const bottleneckSingleShirtsText =
    bottleneckSingleShirts.length > 0
      ? bottleneckSingleShirts
          .map(
            ({ shirt, officeRecCount, officeNonNgCount, ngCount }) =>
              `[${shirt.id}] ${shirt.name}（出社推奨${officeRecCount}本 / 出社可非NG${officeNonNgCount}本 / 全NG${ngCount}本）`
          )
          .join('、')
      : 'なし';

  const activeOfficeSingleShirts = activeSingleShirts.filter((s) => s.dressScore >= 3.0);

  const bottleneckOfficePants = officeEligiblePants
    .map((pantsItem) => {
      let officeRecCount = 0;
      let nonNgCount = 0;
      let ngCount = 0;

      for (const shirt of activeOfficeSingleShirts) {
        const ngCheck = checkIsNgPair(shirt.id, pantsItem.id, activeItemMap, activeWifeNgPairs);
        if (ngCheck.isNg) {
          ngCount++;
          continue;
        }
        nonNgCount++;
        if (
          shirt.officeRecommendIds.includes(pantsItem.id) ||
          pantsItem.officeRecommendIds.includes(shirt.id)
        ) {
          officeRecCount++;
        }
      }

      return { pantsItem, officeRecCount, nonNgCount, ngCount };
    })
    .filter(
      (entry) =>
        entry.officeRecCount <= 3 ||
        (activeOfficeSingleShirts.length > 0 &&
          entry.ngCount / activeOfficeSingleShirts.length >= 0.4)
    )
    .sort((a, b) => {
      if (a.officeRecCount !== b.officeRecCount) return a.officeRecCount - b.officeRecCount;
      if (b.ngCount !== a.ngCount) return b.ngCount - a.ngCount;
      return a.pantsItem.id.localeCompare(b.pantsItem.id);
    });

  const bottleneckOfficePantsText =
    bottleneckOfficePants.length > 0
      ? bottleneckOfficePants
          .map(
            ({ pantsItem, officeRecCount, nonNgCount, ngCount }) =>
              `[${pantsItem.id}] ${pantsItem.name}（ドレス度${pantsItem.dressScore} / 出社推奨1枚もの${officeRecCount}着 / 非NG${nonNgCount}着 / NG${ngCount}着）`
          )
          .join('、')
      : 'なし';

  return `### 【事前集計サマリ】現在のワードローブ傾向（アプリ自動集計）
- **構成 ＆ ドレス度区分**:
  - 現役トップス: 全${activeShirts.length}着（1枚もの ${activeSingleShirts.length}着 / 羽織り ${activeOuterwearShirts.length}着、うちドレス度3.0以上 ${activeTopsDress3PlusCount}着）
  - 現役パンツ: 全${activePants.length}本（出社優先[ドレス度3.5以上] ${officePriorityPants.length}本 / 出社可・次点[3.0以上3.5未満] ${officeSecondaryPants.length}本 / 出社除外[3.0未満] ${officeExcludedPants.length}本）
  - 登録済み奥様NG（現役同士）: ${activeWifeNgPairs.length}件
  - 着用履歴の集計期間: ${wearHistoryPeriodSummary}
    ※着用回数は上記集計期間内の記録のみです。「着用回数が少ない＝不要・相性が悪い」とは判断せず、季節外れや新規登録などの要因を考慮してください。
- **色分布（現役・13色パレット別）**:
  - トップス: ${formatColorDistribution(activeShirts, '着')}
  - パンツ全体: ${formatColorDistribution(activePants, '本')}
  - 出社可能パンツ（ドレス度3.0以上）: ${formatColorDistribution(officeEligiblePants, '本')}
- **現役トップスの袖丈・季節分布**: ${formatSleeveDistribution(activeShirts)}
- **出社用パンツの相棒が少ない1枚ものトップス ＆ NG集中トップス（出社推奨3本以下 または NG率40%以上）**: ${bottleneckSingleShirtsText}
- **相棒が少ない出社可能パンツ（1枚ものの出社推奨3着以下 または NG率40%以上）**: ${bottleneckOfficePantsText}`;
}

/**
 * Gemini 買い足し相談用の対話プロンプトを生成する純粋関数
 * - 生成日の日付から相談時期・対象季節を自動挿入する
 * - 着用履歴の集計期間を算出し、「少ない＝不要」と誤認しない注意喚起を含める
 * - 現役ワードローブの事前集計サマリ（構成・色分布・袖丈分布・相棒不足/NG集中アイテム）を冒頭側に差し込む
 * - 着用中アイテム（!archived）を主データとして属性・相性・着用回数・実寸を埋め込む（相性IDは両方向維持）
 * - 片付けた服（archived）は相談対象外として一覧・集計サマリ・相性行・奥様NGのいずれにも含めない
 * - 奥様NG・個別NGは着用禁止ではなく「通常の提案では推薦しない対象」として、判断の優先順位とともに明示する
 * - 人間が読みやすい対話形式（自然言語・初回2〜3案＋逆質問・買い足し不要の許容・ID幻覚対策）での回答を指示する
 */
export function buildShoppingConsultationPrompt(
  input: ShoppingConsultationPromptInput
): string {
  const { items, wifeNgPairs, wearHistory = [], userMemo = '', todayStr } = input;

  const trimmedToday = typeof todayStr === 'string' ? todayStr.trim() : '';
  const isValidToday =
    /^\d{4}-\d{2}-\d{2}$/.test(trimmedToday) &&
    (() => {
      const m = Number(trimmedToday.split('-')[1]);
      return m >= 1 && m <= 12;
    })();
  const effectiveTodayStr = isValidToday ? trimmedToday : getTodayDateString();
  const seasonContext = getConsultationSeasonContext(effectiveTodayStr);
  const wearHistoryPeriodSummary = summarizeWearHistoryPeriod(wearHistory);

  // 1. 各アイテムの着用回数を集計（既存の wearHistory から単純カウント、羽織り追加着用も加算）
  const wearCountMap = new Map<string, number>();
  for (const record of wearHistory) {
    if (record.shirtId) {
      wearCountMap.set(record.shirtId, (wearCountMap.get(record.shirtId) || 0) + 1);
    }
    if (record.pantsId) {
      wearCountMap.set(record.pantsId, (wearCountMap.get(record.pantsId) || 0) + 1);
    }
    if (record.outerwearId && record.outerwearId !== record.shirtId) {
      wearCountMap.set(record.outerwearId, (wearCountMap.get(record.outerwearId) || 0) + 1);
    }
  }

  // 2. 現役アイテムのみ抽出（片付けた服 archived: true は対象外として除外）
  const activeShirts = items.filter((item) => item.category === 'shirt' && !item.archived);
  const activePants = items.filter((item) => item.category === 'pants' && !item.archived);

  const activeOuterwearShirts = activeShirts.filter((s) => Boolean(s.isOuterwear));
  const activeSingleShirts = activeShirts.filter((s) => !s.isOuterwear);

  const activeShirtIdSet = new Set(activeShirts.map((s) => s.id));
  const activePantsIdSet = new Set(activePants.map((p) => p.id));

  const formatMeasurementsSummary = (item: ClosetItem): string => {
    if (!item.measurements) return '';
    const m = item.measurements;
    if (item.category === 'shirt') {
      const parts: string[] = [];
      if (m.bodyLength !== undefined) parts.push(`着丈${m.bodyLength}cm`);
      if (m.chestWidth !== undefined) parts.push(`身幅${m.chestWidth}cm`);
      if (m.shoulderWidth !== undefined) parts.push(`肩幅${m.shoulderWidth}cm`);
      if (m.sleeveLength !== undefined) parts.push(`袖丈${m.sleeveLength}cm`);
      return parts.length > 0 ? `、実寸: [${parts.join(', ')}]` : '';
    } else {
      const parts: string[] = [];
      if (m.waist !== undefined) parts.push(`ウエスト${m.waist}cm`);
      if (m.inseam !== undefined) parts.push(`股下${m.inseam}cm`);
      if (m.totalLength !== undefined) parts.push(`総丈${m.totalLength}cm`);
      if (m.hemWidth !== undefined) parts.push(`裾幅${m.hemWidth}cm`);
      return parts.length > 0 ? `、実寸: [${parts.join(', ')}]` : '';
    }
  };

  const formatActiveItem = (item: ClosetItem): string => {
    const wearCount = wearCountMap.get(item.id) || 0;
    const measurementsStr = formatMeasurementsSummary(item);

    // 片付けた服（archived）のIDを相性行から除外
    const validPeerSet = item.category === 'shirt' ? activePantsIdSet : activeShirtIdSet;
    const filteredOffice = item.officeRecommendIds.filter((id) => validPeerSet.has(id));
    const filteredRemote = item.remoteRecommendIds.filter((id) => validPeerSet.has(id));
    const filteredNg = item.ngIds.filter((id) => validPeerSet.has(id));

    const officeStr = filteredOffice.length > 0 ? filteredOffice.join(', ') : 'なし';
    const remoteStr = filteredRemote.length > 0 ? filteredRemote.join(', ') : 'なし';
    const ngStr = filteredNg.length > 0 ? `${filteredNg.join(', ')}（${item.ngReason || '相性NG'}）` : 'なし';
    const categoryTypeStr = item.category === 'shirt' ? `、区分: ${item.isOuterwear ? '羽織り' : '1枚もの'}` : '';

    return `- [${item.id}] ${item.name}（色: ${item.color ?? '未確定'}${categoryTypeStr}、${item.seasonSleeve}、ドレス度${item.dressScore}、快適度${item.comfortScore}、着用回数: ${wearCount}回${measurementsStr}）
  - 出社推奨: ${officeStr}
  - リモート推奨: ${remoteStr}
  - NG相手: ${ngStr}
  - メモ: ${item.notes || 'なし'}`;
  };

  const activeShirtsList =
    activeShirts.length > 0
      ? activeShirts.map(formatActiveItem).join('\n')
      : '（現在登録されているシャツはありません）';

  const activePantsList =
    activePants.length > 0
      ? activePants.map(formatActiveItem).join('\n')
      : '（現在登録されているパンツはありません）';

  // 3. 片付けていない服同士の登録済み奥様NGペア
  const activeWifeNgPairs = wifeNgPairs.filter(
    (ng) => activeShirtIdSet.has(ng.shirtId) && activePantsIdSet.has(ng.pantsId)
  );

  const wifeNgList =
    activeWifeNgPairs.length > 0
      ? activeWifeNgPairs
          .map((ng) => `- ${ng.shirtId} × ${ng.pantsId}: ${ng.reason || '奥様NG指定'}`)
          .join('\n')
      : 'なし';

  const userMemoSection = userMemo.trim()
    ? userMemo.trim()
    : '特になし（現在のワードローブの相性・着用状況から、おすすめの買い足し候補を提案してください）';

  const summarySection = buildConsultationSummarySection({
    activeShirts,
    activeSingleShirts,
    activeOuterwearShirts,
    activePants,
    activeWifeNgPairs,
    wearHistoryPeriodSummary,
  });

  return `あなたは40代後半男性（オフィス出社・リモートワーク併用）専属のプロスタイリストAIです。
以下は現在の私のクローゼット（スマートクローゼット）に登録されている服の全データです。
私のワードローブの組み合わせ相性・着用回数・奥様NG情報を把握したうえで、新しく買い足すべき服について【対話形式】で相談に乗ってください。
※JSONコードではなく、人間が読みやすい自然言語の対話形式でアドバイスしてください。

### 相談者のプロフィール＆利用環境
- 相談日・時期: ${effectiveTodayStr}（現在季節: ${seasonContext.currentSeason}）／ 対象季節の目安: ${seasonContext.targetSeasonGuidance}（※ユーザーメモで別季節の指定があればそちらを優先してください）
- 40代後半男性、ハイブリッド勤務（週2〜3日出社、残りはリモートワーク）。
- 目標: 「奥様からのファッションダメ出し（奥様NG）」を100%回避し、毎朝ストレスなく清潔感ある着こなしができること。
- 出社時のドレス度基準: 手持ち服はパンツのドレス度3.5以上を優先、3.0以上3.5未満は出社可の次点、3.0未満は出社除外とし、トップスは3.0以上を対象とします。新規の出社向け買い足し候補は、パンツ・トップスともにドレス度3.5以上を狙ってください。
- リモートワーク時は快適さ・リラックス感（快適度4.0以上）を重視。

### 相談したい条件・悩み（ユーザーメモ）
${userMemoSection}

${summarySection}

### 【主データ】現在着用しているワードローブ一覧
※相性の相手ID、着用実績（集計期間: ${wearHistoryPeriodSummary} 内の着用回数）、NG相手が記載されています。
※着用回数が少ない服でも、季節外れや新規登録等の理由による可能性があるため、「着用回数が少ない＝不要」と判断しないでください。

【シャツ（1枚もの・羽織り）（全${activeShirts.length}着：1枚もの${activeSingleShirts.length}着 / 羽織り${activeOuterwearShirts.length}着）】
${activeShirtsList}

【パンツ・ボトムス（全${activePants.length}着）】
${activePantsList}

### 【注意喚起】登録済みの奥様NGペア（全${activeWifeNgPairs.length}件）
※過去に奥様から実際にダメ出しされた組み合わせです。通常の提案ではこのペアを推薦しないでください（ただし、それぞれの服自体の着用や別アイテムとの組み合わせを禁止するものではありません）。
${wifeNgList}

### スタイリング絶対原則（奥様ダメ出し回避ルール）
1. **同系色・近似トーンの禁止**: 濃紺・インディゴ同士は絶対NG。他の同系色・近似トーンも原則として避ける（個別NGに従う）。
2. **淡青×青デニムの禁止**: サックス（淡青）にブルーデニム（ブルー）を合わせると全身が水色で繋がり休日のおじさん感が出るためNG。
3. **淡色×淡色の膨張禁止**: 生成り・ベージュシャツに淡いグレージュやライトグレー、白、ベージュのパンツを合わせると輪郭がぼやけて膨張して見えるためNG。
4. **柄×柄の完全禁止**: チェック・ストライプ・小紋柄シャツと柄パンツはNG。柄パンツは白無地シャツで消化すること。
5. **TPO分離とドレス度基準**:
   - 出社時（手持ちの扱い）: パンツは「ドレス度3.5以上＝優先」「3.0以上3.5未満＝出社可の次点」「3.0未満（スウェット・ジョガー系）＝出社除外」。トップスは「ドレス度3.0以上」を対象。
   - 出社時（買い足し候補の基準）: 新規に買い足す出社向け候補は、パンツ・トップスともにドレス度3.5以上を狙う。
   - リモート時: 快適度4.0以上を優先。
6. **NG判定の位置づけ**:
   - 奥様NGペアおよび個別NG（ルールNG）は、通常の提案では推薦しない（その組み合わせを除外する）対象です。ただし、それぞれの服自体の着用や他アイテムとの活用を禁止するものではありません。買い足し提案では、手持ち服とNG衝突を起こしにくく、相棒が不足している服を救済できるアイテムを優先してください。

### 判断の優先順位（矛盾や迷いが生じたときの適用順）
1. **奥様NG**（最優先：通常の提案では推薦しない）
2. **スタイリング原則**（上記1〜5の配色・柄・TPO基準）
3. **個別NG**（各アイテムの \`NG相手\`）
4. **推奨相手**（各アイテムの \`出社推奨\` / \`リモート推奨\`）
5. **AI判断**（上記1〜4に抵触しない範囲での季節感・実寸バランス・着回し拡張性の提案）
※ユーザーメモに具体的な希望条件がある場合は相談テーマとして最優先で扱いますが、奥様NGやスタイリング原則に抵触する場合はその旨と代替案を添えてください。

### AIへの回答・相談指示
1. **買い足し候補の提案**:
   - 優先して買い足すべきアイテムのカテゴリ、色、素材感、シルエット、仕様の目安（出社用途はドレス度3.5以上を狙うこと）。
   - それを導入することで、手持ちのどの服と新しくコーデが組めるようになるか（特に相棒が不足している服の救済）。
   - 逆に避けるべきアイテム（手持ち服とNG衝突しやすい色・柄・素材など）。
   - **買い足し不要の許容**: 現在の現役の手持ち服だけで十分に回せると判断した場合は、無理に購入を勧めず「今は買い足し不要」という結論を出しても構いません。
2. **対話の進め方**:
   - **ユーザーメモ最優先**: 「相談したい条件・悩み（ユーザーメモ）」に具体的な要望がある場合は、最優先でそのテーマに沿って回答してください。
   - **初回は2〜3案に絞る**: 初回の提案では優先度の高い2〜3案（買い足し不要の結論を含む）に絞り、要点を簡潔に伝えてください。
   - **逆質問を添える**: 初回回答の末尾に、次の対話で条件を詰めるための逆質問を2〜3点（予算感、重視する季節やシーン、シルエットや手入れの好みなど）添えてください。
3. **正確性・ハルシネーション防止ルール**:
   - **実在IDのみ使用**: 言及する手持ち服は、このプロンプト内に記載されているIDと情報のみを使ってください。存在しないIDや未記載の属性を推測・捏造しないでください。
   - **不確かな情報の明示**: データから読み取れない点（生地の厚み・未設定の実寸・未確定色・実際の着用感など）は断定せず、不明または要確認である旨を明記してください。
   - **ブランド名・価格の抑制**: ユーザーから明示的に求められるまで、特定のブランド名・商品名・価格帯は提示しないでください。`;
}

/**
 * クリップボードコピー結果のフィードバック状態
 */
export type CopyFeedbackStatus = 'idle' | 'success' | 'error';

/**
 * クリップボードへのテキスト書き込みと成否判定を行う純粋非同期ヘルパー関数
 * navigator.clipboard.writeText が成功した場合のみ true を返し、
 * 権限拒否、非対応環境、例外発生時は false を返す（呼び出し元へ例外を漏らさない）。
 */
export async function copyTextToClipboard(
  text: string,
  clipboard: { writeText?: (data: string) => Promise<void> } | undefined =
    typeof navigator !== 'undefined' ? navigator.clipboard : undefined
): Promise<boolean> {
  if (!clipboard || typeof clipboard.writeText !== 'function') {
    return false;
  }
  try {
    await clipboard.writeText(text);
    return true;
  } catch (err) {
    console.error('Clipboard copy failed:', err);
    return false;
  }
}

// ----------------------------------------------------
// 重複検出・統合ロジック
// ----------------------------------------------------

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
    const adj = new Map<string, Array<{ id: string; reason: 'exact_photo' | 'similar_photo' | 'identical_details'; detail: string }>>();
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
 * 3. 旧レコードIDは tombstones.deletedWearMap に登録して旧レコードの復活を防止。
 * 4. 削除された服IDは tombstones.deletedGarmentIds に登録。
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

  // 2. wifeNgPairs のID差し替えと重複除去
  const newDeletedWifeNgMap: Record<string, number> = {
    ...(currentTombstones?.deletedWifeNgMap || {}),
  };
  const seenPairKeys = new Set<string>();
  const updatedWifeNgPairs: WifeNgPair[] = [];

  for (const pair of wifeNgPairs) {
    const shirtNeedsReplace = replacementMap.has(pair.shirtId);
    const pantsNeedsReplace = replacementMap.has(pair.pantsId);
    const newShirtId = replacementMap.get(pair.shirtId) || pair.shirtId;
    const newPantsId = replacementMap.get(pair.pantsId) || pair.pantsId;
    const key = `${newShirtId}_${newPantsId}`;

    if (shirtNeedsReplace || pantsNeedsReplace) {
      const oldKey = `${pair.shirtId}_${pair.pantsId}`;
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
  // 削除対象アイテムの相性情報を survivor にマージするためのマップを準備
  const removedItemsMap = new Map<string, ClosetItem>();
  for (const it of closetData.items) {
    if (removedSet.has(it.id)) {
      removedItemsMap.set(it.id, it);
    }
  }

  const updatedItems: ClosetItem[] = [];

  for (const it of closetData.items) {
    if (removedSet.has(it.id)) {
      continue; // 削除対象
    }

    // 他アイテム参照IDの差し替え関数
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

    // もしこのアイテムが survivor の場合、対応する removedItems の相性も安全に統合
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

    // 排他性：ngIds にあるものは recommend から除外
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

// ----------------------------------------------------
// 全体見直し・差分比較・選択適用ロジック
// ----------------------------------------------------

export interface QuickRebuildPromptInput {
  items: ClosetItem[];
  wifeNgPairs?: WifeNgPair[];
}

/**
 * 写真を使わず、文字情報とスタイリングルールから相性と羽織り分類のみを再判定するクイック見直し用プロンプトを生成する純粋関数
 */
export function buildQuickRebuildPrompt(params: QuickRebuildPromptInput): string {
  const { items, wifeNgPairs = [] } = params;

  const shirts = items.filter((it) => it.category === 'shirt');
  const pants = items.filter((it) => it.category === 'pants');

  const shirtsList = shirts
    .map(
      (s) =>
        `- [${s.id}] ${s.name} (色: ${s.color || '未確定'}, 現在区分: ${s.isOuterwear ? '羽織り' : '1枚もの'}, 季節袖丈: ${s.seasonSleeve || '通年'}, ドレス度${s.dressScore}, 快適度${s.comfortScore}${s.notes ? `, メモ: ${s.notes}` : ''}${s.archived ? ', ※現在片付け中' : ''})`
    )
    .join('\n');

  const pantsList = pants
    .map(
      (p) =>
        `- [${p.id}] ${p.name} (色: ${p.color || '未確定'}, 季節袖丈: ${p.seasonSleeve || '通年'}, ドレス度${p.dressScore}, 快適度${p.comfortScore}${p.notes ? `, メモ: ${p.notes}` : ''}${p.archived ? ', ※現在片付け中' : ''})`
    )
    .join('\n');

  const wifeNgSection =
    wifeNgPairs.length > 0
      ? `### 【注意喚起】登録済みの奥様NGペア（全${wifeNgPairs.length}件）\n※奥様から実際にダメ出しされた組み合わせです。絶対におすすめに含めず、NGとして扱ってください。\n` +
        wifeNgPairs.map((ng) => `- ${ng.shirtId} × ${ng.pantsId}: ${ng.reason || '奥様NG指定'}`).join('\n') +
        '\n\n'
      : '';

  return `あなたは40代男性（ハイブリッド勤務：出社＋リモート）専任のプロスタイリストAIです。
登録済みの服の属性情報をもとに、写真を使わずテキスト情報から【組み合わせ相性】およびシャツの【羽織り分類】のみを再判定してください。
※服の名前、色、スコア、寸法などの基本属性は変更せず、相性リスト（出社おすすめ／リモートおすすめ／NG）およびシャツの羽織りフラグ（isOuterwear）のみを出力してください。

### スタイリング絶対原則（奥様ダメ出し回避ルール）
1. 同系色・濃紺同士の禁止: 上下ともに濃紺・インディゴになる組み合わせ（例: 濃紺シャツ × 濃紺パンツ）は作業着・パジャマに見えるためNG。
2. 淡青×青デニムの禁止: サックス（淡青）にブルーデニム（ブルー）を合わせると全身が水色で繋がり休日のおじさん感が出るためNG。
3. 淡色×淡色の膨張禁止: 生成り・ベージュシャツに淡いグレージュやライトグレー、白、ベージュのパンツを合わせると輪郭がぼやけて膨張して見えるためNG。
4. 柄×柄の完全禁止: チェック・ストライプ・小紋柄シャツと柄パンツはNG。柄パンツは白無地シャツで消化すること。
5. TPO分離と出社スウェット除外:
   - 出社時: パンツのドレス度3.5以上を優先。スウェット・ジョガー系（ドレス度3.0未満）は出社候補から除外。
   - リモート時: 快適度4.0以上を優先。

${wifeNgSection}### 対象アイテム一覧
【シャツ（1枚もの・羽織り）（全${shirts.length}着）】
${shirtsList}

【パンツ・ボトムス（全${pants.length}着）】
${pantsList}

### 出力フォーマット指示
必ず以下のJSON形式のみを出力してください。Markdownの説明文や前置きは不要です。
全アイテム（全${items.length}着）のIDを網羅してください。
\`\`\`json
{
  "rebuildItems": [
    {
      "id": "S1",
      "isOuterwear": false,
      "officeRecommendIds": ["P3", "P8"],
      "remoteRecommendIds": ["P1", "P2"],
      "ngIds": ["P5"],
      "ngReason": "上下同系色の濃紺になり作業着見えするため"
    },
    {
      "id": "P1",
      "officeRecommendIds": ["S2"],
      "remoteRecommendIds": ["S1"],
      "ngIds": ["S1"],
      "ngReason": "上下同系色の濃紺のため"
    }
  ]
}
\`\`\`

※注意事項:
- isOuterwear はシャツのうち、カーディガン・ジップアップ・ジップパーカー・ニットジャケット等の羽織り系なら true、1枚着なら false を指定してください（パンツは省略または false）。
- officeRecommendIds, remoteRecommendIds, ngIds に指定する相手IDは実在する相手カテゴリのIDのみ（シャツにはパンツのID、パンツにはシャツのID）。
- 同一のIDが recommendIds と ngIds の双方に重複して存在しないようにしてください。`;
}

export interface RebuildPromptInput {
  items: ClosetItem[];
  contactSheetsCount: number;
  wifeNgPairs?: WifeNgPair[];
}

/**
 * Geminiに提出するフル見直し用の分析プロンプトを生成する純粋関数
 */
export function buildWardrobeRebuildPrompt(params: RebuildPromptInput): string {
  const { items, contactSheetsCount, wifeNgPairs = [] } = params;

  const shirts = items.filter((it) => it.category === 'shirt');
  const pants = items.filter((it) => it.category === 'pants');

  const shirtsList = shirts
    .map((s) => {
      const mStr =
        s.measurements && Object.keys(s.measurements).length > 0
          ? `, 実寸目安: ${formatGarmentMeasurements(s.measurements, 'shirt')}`
          : '';
      return `- [${s.id}] ${s.name} (現在区分: ${s.isOuterwear ? '羽織り' : '1枚もの'}, 現在色: ${s.color || '未確定'}, 季節袖丈: ${s.seasonSleeve || '通年'}${mStr}, メモ: ${s.notes || 'なし'}${s.archived ? ', ※現在片付け中' : ''})`;
    })
    .join('\n');

  const pantsList = pants
    .map((p) => {
      const mStr =
        p.measurements && Object.keys(p.measurements).length > 0
          ? `, 実寸目安: ${formatGarmentMeasurements(p.measurements, 'pants')}`
          : '';
      return `- [${p.id}] ${p.name} (現在色: ${p.color || '未確定'}, 季節袖丈: ${p.seasonSleeve || '通年'}${mStr}, メモ: ${p.notes || 'なし'}${p.archived ? ', ※現在片付け中' : ''})`;
    })
    .join('\n');

  const wifeNgSection =
    wifeNgPairs.length > 0
      ? `### 【注意喚起】登録済みの奥様NGペア（全${wifeNgPairs.length}件）\n※奥様から実際にダメ出しされた組み合わせです。絶対におすすめに含めず、NGとして扱ってください。\n` +
        wifeNgPairs.map((ng) => `- ${ng.shirtId} × ${ng.pantsId}: ${ng.reason || '奥様NG指定'}`).join('\n') +
        '\n\n'
      : '';

  return `あなたは40代男性（ハイブリッド勤務：出社＋リモート）専任の骨格・カラープロスタイリストです。
添付された ${contactSheetsCount} 枚のコンタクトシート（全${items.length}着の写真一覧、各服にIDバッジ明記）および以下の現行ワードローブ一覧を正本として、全着の属性（名前、色、実寸目安、季節・袖丈、ドレス度・快適度、メモ、羽織り分類、相性・NG）を再分析し、最新のJSONデータとして丸ごと見直し（フル見直し）してください。

${GARMENT_COLOR_ANCHOR_GUIDE}

### 実寸目安（measurements）の再導出指示
- 写真内に置かれたA4白用紙（210×297mm）を物差しとして、各服の主要寸法（実寸目安）を cm 単位（10〜200cm、0.5cm刻み）で推定し、"measurements" に出力してください（既存の実寸情報がある服は整合性を考慮して再確認してください）。
  - シャツ（shirt）の場合: bodyLength（着丈）、chestWidth（身幅）、shoulderWidth（肩幅）、sleeveLength（袖丈）
  - パンツ（pants）の場合: waist（ウエスト内周目安）、inseam（股下）、totalLength（総丈）、hemWidth（裾幅）
- 写真にA4白用紙が写っていない場合や寸法が判別できない場合は、無理に推測せず実寸を省略（または null）としてください。

### スタイリング絶対原則（奥様ダメ出し回避ルール）
1. 同系色・濃紺同士の禁止: 上下ともに濃紺・インディゴになる組み合わせ（例: 濃紺シャツ × 濃紺パンツ）は作業着・パジャマに見えるためNG。
2. 淡青×青デニムの禁止: サックス（淡青）にブルーデニム（ブルー）を合わせると全身が水色で繋がり休日のおじさん感が出るためNG。
3. 淡色×淡色の膨張禁止: 生成り・ベージュシャツに淡いグレージュやライトグレー、白、ベージュのパンツを合わせると輪郭がぼやけて膨張して見えるためNG。
4. 柄×柄の完全禁止: チェック・ストライプ・小紋柄シャツと柄パンツはNG。柄パンツは白無地シャツで消化すること。
5. TPO分離と出社スウェット除外:
   - 出社時: パンツのドレス度3.5以上を優先。スウェット・ジョガー系（ドレス度3.0未満）は出社候補から除外。
   - リモート時: 快適度4.0以上を優先。

${wifeNgSection}### 対象アイテム一覧
【シャツ（1枚もの・羽織り）（全${shirts.length}着）】
${shirtsList}

【パンツ・ボトムス（全${pants.length}着）】
${pantsList}

### 出力フォーマット指示
必ず以下のJSON形式のみを出力してください。Markdownの説明文や前置きは不要です。
全アイテム（全${items.length}着）のIDを網羅してください。
\`\`\`json
{
  "rebuildItems": [
    {
      "id": "S1",
      "category": "shirt",
      "name": "アイテム名（色・柄・特徴を端的に表現）",
      "color": "確定13色パレットから厳選した1色",
      "isOuterwear": false,
      "seasonSleeve": "長袖・通年 または 春夏・半袖 または 秋冬 など",
      "dressScore": 3.5,
      "comfortScore": 4.0,
      "measurements": {
        "bodyLength": 72.0,
        "chestWidth": 54.0,
        "shoulderWidth": 46.0,
        "sleeveLength": 60.0
      },
      "notes": "着用シーンや素材・シルエットの特徴",
      "officeRecommendIds": ["P3", "P8"],
      "remoteRecommendIds": ["P1", "P2"],
      "ngIds": ["P5"],
      "ngReason": "NGの理由（同系色衝突、柄×柄など）"
    },
    {
      "id": "P1",
      "category": "pants",
      "name": "アイテム名（色・柄・特徴を端的に表現）",
      "color": "確定13色パレットから厳選した1色",
      "seasonSleeve": "通年 または 春夏 または 秋冬 など",
      "dressScore": 3.5,
      "comfortScore": 4.0,
      "measurements": {
        "waist": 82.0,
        "inseam": 72.0,
        "totalLength": 98.0,
        "hemWidth": 18.0
      },
      "notes": "着用シーンや素材・シルエットの特徴",
      "officeRecommendIds": ["S2"],
      "remoteRecommendIds": ["S1"],
      "ngIds": ["S1"],
      "ngReason": "NGの理由（同系色衝突、柄×柄など）"
    }
  ]
}
\`\`\`

※注意事項:
- isOuterwear はシャツのうち、カーディガン・ジップアップ・ジップパーカー・ニットジャケット等の羽織り系なら true、1枚着なら false を指定してください（パンツは false または省略）。
- measurements はA4白用紙（210×297mm）をもとに、シャツ4項目（bodyLength, chestWidth, shoulderWidth, sleeveLength）またはパンツ4項目（waist, inseam, totalLength, hemWidth）を cm 単位（10〜200cm、0.5cm刻み）で指定してください。写真にA4白用紙が写っていない場合は省略または null としてください。
- officeRecommendIds, remoteRecommendIds, ngIds に指定する相手IDは実在する相手カテゴリのIDのみ（シャツにはパンツのID、パンツにはシャツのID）。
- 同一のIDが recommendIds と ngIds の双方に重複して存在しないようにしてください。`;
}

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

  // Markdownのコードフェンス（```json ... ```）を除去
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

  // 反対カテゴリの有効なID集合（existingItems が渡されている場合）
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

    // 羽織り分類（シャツのみ有効）
    const isOuterwear =
      category === 'shirt'
        ? typeof raw.isOuterwear === 'boolean'
          ? raw.isOuterwear
          : mode === 'quick' && existing?.category === 'shirt'
          ? existing.isOuterwear
          : undefined
        : undefined;

    // 色の検証（ネイビーは濃紺へ自動補正）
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

    // dressScore / comfortScore:
    let dressScore: number;
    let comfortScore: number;

    if (mode === 'quick') {
      // クイックモードでは既存スコアを優先（省略または無効時は既存値を使用）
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
      // フルモードでは 1.0〜5.0 の有限数を厳格検証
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

    // measurements:
    const measurements =
      raw.measurements !== undefined
        ? validateGarmentMeasurements(raw.measurements, category)
        : mode === 'quick' && existing
        ? existing.measurements
        : undefined;

    // 相性配列の検証と正規化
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

    // 推薦とNGに同じIDが含まれる場合は、NGを優先して推薦側から除外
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
      // クイック見直し: 差分・適用対象は compatibility と isOuterwear (シャツのみ) に厳格制限
      // 1. isOuterwear (シャツのみ)
      if (
        current.category === 'shirt' &&
        rebuild.isOuterwear !== undefined &&
        Boolean(current.isOuterwear) !== Boolean(rebuild.isOuterwear)
      ) {
        changedFields.push('isOuterwear');
      }

      // 2. compatibility (office, remote, ng, ngReason)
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

      // 仮想的な after アイテム: クイックでは compatibility と isOuterwear 以外は必ず current を完全保持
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
      // フル見直し: 全項目を対象に差分検出・保護判定
      // 1. name
      if (current.name.trim() !== rebuild.name.trim()) {
        changedFields.push('name');
      }

      // 2. color
      if (rebuild.color && current.color !== rebuild.color) {
        changedFields.push('color');
      }

      // 2.5 isOuterwear (シャツのみ)
      if (
        current.category === 'shirt' &&
        rebuild.isOuterwear !== undefined &&
        Boolean(current.isOuterwear) !== Boolean(rebuild.isOuterwear)
      ) {
        changedFields.push('isOuterwear');
      }

      // 3. seasonSleeve
      if (current.seasonSleeve !== rebuild.seasonSleeve) {
        changedFields.push('seasonSleeve');
      }

      // 4. scores
      if (current.dressScore !== rebuild.dressScore || current.comfortScore !== rebuild.comfortScore) {
        changedFields.push('scores');
      }

      // 5. measurements
      if (rebuild.measurements && !areMeasurementsEqual(current.measurements, rebuild.measurements)) {
        changedFields.push('measurements');
      }

      // 6. notes
      if ((current.notes || '').trim() !== (rebuild.notes || '').trim()) {
        changedFields.push('notes');
      }

      // 7. compatibility (office, remote, ng, ngReason)
      const hasNgReasonDiff = (current.ngReason || '').trim() !== (rebuild.ngReason || '').trim();

      if (
        !arrayEqual(current.officeRecommendIds, rebuild.officeRecommendIds) ||
        !arrayEqual(current.remoteRecommendIds, rebuild.remoteRecommendIds) ||
        !arrayEqual(current.ngIds, rebuild.ngIds) ||
        hasNgReasonDiff
      ) {
        changedFields.push('compatibility');
      }

      // 保護判定
      const isColorProtected = Boolean(current.color && isValidGarmentColor(current.color));
      const isMeasurementsProtected = Boolean(current.measurements && Object.keys(current.measurements).length > 0);

      // デフォルト選択状態（確定色や既存実寸はデフォルトで保護＝OFF）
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

      // 仮想的な after アイテム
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
 * テキスト貼り付け・ファイル取り込み共通の検証パイプラインとして機能する。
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

  // 全件の完全性チェック: Gemini 回答のID集合がリビルド対象のID集合と完全一致するか（不足・余分・重複なし）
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

// ----------------------------------------------------
// 画面共通フィルター定義（単一の正本）
// ----------------------------------------------------

export interface FilterOption<T extends string = string> {
  id: T;
  label: string;
}

/**
 * 朝画面のトップス分類フィルター（1枚もの／羽織り）
 */
export type TodayTopCategoryFilter = 'single' | 'outerwear';

export const TODAY_TOP_CATEGORY_FILTER_OPTIONS: readonly FilterOption<TodayTopCategoryFilter>[] = [
  { id: 'single', label: '👔 1枚もの' },
  { id: 'outerwear', label: '🧥 羽織り' },
] as const;

/**
 * シャツ分類フィルター（ワードローブ整理）
 */
export type ShirtCategoryFilter = 'all' | 'single' | 'outerwear';

export const SHIRT_CATEGORY_FILTER_OPTIONS: readonly FilterOption<ShirtCategoryFilter>[] = [
  { id: 'all', label: 'すべて' },
  { id: 'single', label: '👔 1枚もの' },
  { id: 'outerwear', label: '🧥 羽織り' },
] as const;

/**
 * ギャラリー分類フィルター（写真一覧）
 * 並び順: すべて / 1枚もの / 羽織り / パンツ
 */
export type GalleryCategoryFilter = 'all' | 'shirt' | 'outerwear' | 'pants';

export const GALLERY_CATEGORY_FILTER_OPTIONS: readonly FilterOption<GalleryCategoryFilter>[] = [
  { id: 'all', label: 'すべて' },
  { id: 'shirt', label: '👔 1枚もの' },
  { id: 'outerwear', label: '🧥 羽織り' },
  { id: 'pants', label: '👖 パンツ' },
] as const;

/**
 * 相性マトリクス表示フィルター
 * 分類軸（すべて / 1枚もの / 羽織り）と分析・季節条件軸（要注意 / 出社 / 長袖 / 七分袖・半袖）に分離
 */
export type MatrixCategoryFilter = 'all' | 'single_shirt' | 'outerwear';

export const MATRIX_CATEGORY_FILTER_OPTIONS: readonly FilterOption<MatrixCategoryFilter>[] = [
  { id: 'all', label: 'すべて' },
  { id: 'single_shirt', label: '👔 1枚もの' },
  { id: 'outerwear', label: '🧥 羽織り' },
] as const;

export type MatrixAnalysisFilter = 'warning' | 'office' | 'long' | 'short';

export const MATRIX_ANALYSIS_FILTER_OPTIONS: readonly FilterOption<MatrixAnalysisFilter>[] = [
  { id: 'warning', label: '⚠️ 要注意のみ' },
  { id: 'office', label: '🏢 出社対応のみ' },
  { id: 'long', label: '長袖のみ' },
  { id: 'short', label: '☀️ 七分袖・半袖のみ' },
] as const;

export type MatrixFilter = MatrixCategoryFilter | MatrixAnalysisFilter;
export type MatrixFilterOption = FilterOption<MatrixFilter>;

// ----------------------------------------------------
// クローゼット写真一覧（ギャラリー）関連のドメインロジック
// ----------------------------------------------------

/**
 * クローゼット写真一覧（ギャラリー）用の絞り込みとソートを行う純粋関数
 * - includeArchived === false の場合、archived: true の服を除外
 * - filter === 'all': すべて
 * - filter === 'shirt': 1枚ものシャツのみ（category === 'shirt' && !Boolean(isOuterwear)）
 * - filter === 'pants': パンツのみ（category === 'pants'）
 * - filter === 'outerwear': 羽織りシャツのみ（category === 'shirt' && Boolean(isOuterwear)）
 * - ソート順: カテゴリ順（shirt -> pants）、同一カテゴリ内は ID 昇順（自然順数値比較）
 */
export function filterAndSortGalleryItems(
  items: ClosetItem[],
  filter: GalleryCategoryFilter = 'all',
  includeArchived = false
): ClosetItem[] {
  const filtered = items.filter((item) => {
    if (!includeArchived && item.archived) {
      return false;
    }
    switch (filter) {
      case 'shirt':
        return item.category === 'shirt' && !Boolean(item.isOuterwear);
      case 'pants':
        return item.category === 'pants';
      case 'outerwear':
        return item.category === 'shirt' && Boolean(item.isOuterwear);
      case 'all':
      default:
        return true;
    }
  });

  return filtered.sort((a, b) => {
    if (a.category !== b.category) {
      return a.category === 'shirt' ? -1 : 1;
    }
    return a.id.localeCompare(b.id, undefined, { numeric: true });
  });
}

/**
 * 着用履歴から各アイテムIDの着用回数を集計する純粋関数
 * （shirtId, pantsId, および outerwearId !== shirtId の outerwearId をカウント）
 */
export function computeWearCountMap(wearHistory: WearRecord[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const record of wearHistory) {
    if (record.shirtId) {
      map.set(record.shirtId, (map.get(record.shirtId) || 0) + 1);
    }
    if (record.pantsId) {
      map.set(record.pantsId, (map.get(record.pantsId) || 0) + 1);
    }
    if (record.outerwearId && record.outerwearId !== record.shirtId) {
      map.set(record.outerwearId, (map.get(record.outerwearId) || 0) + 1);
    }
  }
  return map;
}

/**
 * ビューア表示中に服の「片付け」や「羽織り切り替え」等によって表示アイテムが絞り込み結果から除外された場合、
 * 次に表示すべきアイテムIDを決定論的に解決する純粋関数。
 * - 新しいリストが空なら null
 * - 現在のアイテムIDが新しいリストに残っていればそのID
 * - 外れた場合、旧インデックス位置（または新しい末尾）のアイテムIDを返す
 */
export function resolveNextGalleryViewerItemId(
  currentItemId: string,
  previousItems: ClosetItem[],
  nextItems: ClosetItem[]
): string | null {
  if (nextItems.length === 0) {
    return null;
  }
  if (nextItems.some((it) => it.id === currentItemId)) {
    return currentItemId;
  }
  const prevIndex = previousItems.findIndex((it) => it.id === currentItemId);
  if (prevIndex === -1) {
    return nextItems[0].id;
  }
  const nextIndex = Math.min(prevIndex, nextItems.length - 1);
  return nextItems[nextIndex].id;
}

/**
 * 選択中トップス（主役）の上に重ね着できる現役羽織り一覧を ID 昇順で返す純粋関数。
 * 自動推薦・順位付けは行わず、常に固定順（ID昇順）を返す。
 */
export function getAvailableOuterwearsForTop(
  shirts: ClosetItem[],
  selectedTopId?: string
): ClosetItem[] {
  return shirts
    .filter(
      (item) =>
        item.category === 'shirt' &&
        !item.archived &&
        Boolean(item.isOuterwear) &&
        item.id !== selectedTopId
    )
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
}

/**
 * 直近着用日（昨日、または昨日記録がない場合は直近過去日）に着用された羽織りID集合を返す純粋関数。
 * 主役または羽織り枠のどちらで着用された場合も対象とする。
 */
export function getYesterdayWornOuterwearIds(
  wearHistory: WearRecord[],
  todayStr: string = getTodayDateString()
): Set<string> {
  const yesterdayStr = getDayOffsetDateString(todayStr, -1);
  const pastRecords = wearHistory
    .filter((r) => r.date < todayStr)
    .sort((a, b) => b.date.localeCompare(a.date));

  const ids = new Set<string>();
  if (pastRecords.length === 0) {
    return ids;
  }

  const hasYesterdayRecord = pastRecords.some((r) => r.date === yesterdayStr);
  const targetDate = hasYesterdayRecord ? yesterdayStr : pastRecords[0].date;

  for (const record of pastRecords) {
    if (record.date === targetDate) {
      if (record.outerwearId) {
        ids.add(record.outerwearId);
      }
      if (record.shirtId) {
        ids.add(record.shirtId);
      }
    }
  }
  return ids;
}

export interface ShouldAutoOpenOuterwearPickerParams {
  sleeveCategory: SleeveCategory;
  selectedShirt?: ClosetItem;
  currentOuterwearId?: string;
  availableOuterwearCount: number;
  isSameShirtAsToday: boolean;
}

/**
 * パンツ決定直後に Step 3 羽織りピッカーを自動オープンすべきか判定する純粋関数。
 * 1. 既存の最高気温20℃未満判定（sleeveCategory === 'long'）のみを使用
 * 2. 主役トップスが1枚もの（!isOuterwear）であること
 * 3. 当日羽織りが未選択かつ選択可能な現役羽織りが1着以上あること
 * 4. 同一トップスでのパンツ再選択ではないこと（再決定時は自動再表示しない）
 */
export function shouldAutoOpenOuterwearPicker(
  params: ShouldAutoOpenOuterwearPickerParams
): boolean {
  if (params.sleeveCategory !== 'long') return false;
  if (!params.selectedShirt || params.selectedShirt.isOuterwear) return false;
  if (params.currentOuterwearId) return false;
  if (params.availableOuterwearCount <= 0) return false;
  if (params.isSameShirtAsToday) return false;
  return true;
}

export interface ResolveTodayTopSelectionParams {
  shirts: ClosetItem[];
  scene: SceneMode;
  sleeveCategory: SleeveCategory;
  wearHistory: WearRecord[];
  currentSelectedId?: string;
  todayStr?: string;
}

export interface TodayTopSelectionResult {
  recommendedShirts: ClosetItem[];
  matchingSingleShirts: ClosetItem[];
  matchingOuterwearShirts: ClosetItem[];
  hiddenSingleShirts: ClosetItem[];
  hiddenOuterwearShirts: ClosetItem[];
  nextSelectedShirtId?: string;
}

/**
 * 朝モード Step 1 のトップス候補（1枚ものおすすめ・気温適合・気温外・羽織り主役ルート）と
 * 条件変更時の選択維持・フォールバックを決定論的に解決する純粋関数。
 * - 羽織りを主役トップスとして選択中にシーン（出社⇔外出）を切り替えても、気温条件を満たしていれば選択を維持する。
 */
export function resolveTodayTopSelection(
  params: ResolveTodayTopSelectionParams
): TodayTopSelectionResult {
  const { shirts, scene, sleeveCategory, wearHistory, currentSelectedId, todayStr } = params;
  const recs = selectRecommendedShirtsForToday({
    shirts,
    sleeveCategory,
    scene,
    wearHistory,
    todayStr,
    limit: 3,
  });

  const matchingSingleShirts = recs.scoredCandidates.map((c) => c.shirt);
  const matchingOuterwearShirts = recs.matchingShirts
    .filter((s) => Boolean(s.isOuterwear))
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));

  const hiddenSingleShirts = recs.hiddenShirts.filter(
    (s) => !s.isOuterwear && isTopMatchingScene(s, scene)
  );
  const hiddenOuterwearShirts = recs.hiddenShirts
    .filter((s) => Boolean(s.isOuterwear))
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));

  const population = [...matchingSingleShirts, ...matchingOuterwearShirts];
  const isStillInPopulation = Boolean(
    currentSelectedId && population.some((s) => s.id === currentSelectedId)
  );

  const nextSelectedShirtId = isStillInPopulation
    ? currentSelectedId
    : matchingSingleShirts[0]?.id ?? matchingOuterwearShirts[0]?.id ?? shirts[0]?.id;

  return {
    recommendedShirts: recs.recommendedShirts,
    matchingSingleShirts,
    matchingOuterwearShirts,
    hiddenSingleShirts,
    hiddenOuterwearShirts,
    nextSelectedShirtId,
  };
}



