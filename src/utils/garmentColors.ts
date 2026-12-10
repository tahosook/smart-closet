import type { Category, GarmentColor, GarmentCropBox, GarmentMeasurements } from '../types/closet';

/**
 * 標準色パレット（全13色、青の濃淡3段：濃紺（ネイビー含む）／ブルー／淡青、淡色：白／生成り／ベージュ／グレージュ等）
 * 奥様NG判定3類型（濃紺×濃紺、淡青×ブルー/淡青、生成り・ベージュ×淡色）を再現する語彙の唯一のランタイム正本。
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
] as const satisfies readonly GarmentColor[];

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
  category?: Category,
  separator = ' / ',
  emptyFallback = '未設定'
): string {
  if (!measurements || Object.keys(measurements).length === 0) {
    return emptyFallback;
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

  return parts.length > 0 ? parts.join(separator) : emptyFallback;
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
