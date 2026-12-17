import type {
  Category,
  ClosetItem,
  WearRecord,
  WifeNgPair,
} from '../types/closet';
import {
  GARMENT_COLOR_PALETTE,
  GARMENT_COLOR_ANCHOR_GUIDE,
  formatGarmentMeasurements,
} from './garmentColors';
import { getNextSequentialId } from './garmentRegistration';
import {
  checkIsNgPair,
  getTodayDateString,
  isSameCategoryShirtNgPair,
  WIFE_NG_REASON_DEFAULT,
} from './recommendations';
import { computeWearCountMap } from './wardrobeStats';

// ============================================================================
// 共通ペルソナ・スタイリング原則・A4実寸・羽織り分類定数（全プロンプトの単一正本）
// ============================================================================

export const STYLIST_PERSONA_HEADER =
  'あなたは40代後半男性（オフィス出社・リモートワーク併用）専属のプロスタイリストAIです。';

/**
 * 全5プロンプト共通のスタイリング核心原則（docs/STYLING_RULES.md 準拠）
 * 初期24着の固定IDハードコードを含めず、色・柄・淡色境界ルールを全プロンプトで統一する。
 */
export const SHARED_STYLING_CORE_RULES = `1. **同系色・濃紺同士の禁止**: 濃紺・インディゴ同士は絶対NG。他の同系色・近似トーンも原則として避ける（個別NGに従う）。上下ともに濃紺・インディゴになる組み合わせ（例: 濃紺シャツ × 濃紺系パンツ）は作業着・パジャマに見えるため絶対NG。
2. **淡青×青デニムの禁止**: サックス（淡青）にブルーデニム（ブルー）を合わせると全身が水色で繋がり休日のおじさん感が出るため絶対NG。
3. **淡色×淡色の膨張禁止**: 生成り・ベージュ・白・淡青・ライトグレー等の淡色トップスに、淡いグレージュ・ライトグレー・白・生成り・ベージュ等の淡色パンツを合わせると輪郭がぼやけて膨張して見えるため絶対NG（ベージュ×ベージュの同系色も禁止。淡色トップスには濃紺・黒・チャコール・オリーブ・ミディアムグレー等の濃色ボトムスを合わせる）。
4. **柄×柄の完全禁止**: チェック・ストライプ・小紋柄シャツと柄パンツは絶対NG。柄パンツは白無地シャツで消化すること。`;

export const A4_MEASUREMENTS_FIELDS_GUIDE = `   - シャツ（shirt）の場合:
     - bodyLength: 着丈（衿リブ下〜裾）
     - chestWidth: 身幅（両脇下の直線距離）
     - shoulderWidth: 肩幅（両肩先の直線距離）
     - sleeveLength: 袖丈（肩先〜袖口）
   - パンツ（pants）の場合:
     - waist: ウエスト内周目安（平置き×2）
     - inseam: 股下（股の十字縫い目〜裾）
     - totalLength: 総丈（ウエスト上端〜裾）
     - hemWidth: 裾幅（裾の直線距離）`;

export const A4_MEASUREMENTS_STANDARD_NOTICE =
  '写真内に置かれたA4白用紙（210×297mm）を物差しとして、各服の主要寸法（実寸目安）を cm 単位（10〜200cm、0.5cm刻み）で推定し、"measurements" に出力してください。写真にA4白用紙が写っていない場合は無理に推測せず、"measurements": null（または省略）としてください（推定値は買い物比較用の目安です）。';

export const OUTERWEAR_CLASSIFICATION_GUIDE =
  'シャツ（shirt）の場合、カーディガン・ジップアップ・ジップパーカー・ニットジャケット等の羽織り系なら "isOuterwear": true、Tシャツ・シャツ・スウェット等の1枚ものなら "isOuterwear": false を指定してください（パンツの場合は出力不要／省略または false）。';

type StylingPromptVariant = 'single' | 'batch' | 'consultation' | 'rebuild';

export function buildStylingPrinciplesSection(variant: StylingPromptVariant): string {
  if (variant === 'consultation') {
    return `### スタイリング絶対原則（奥様ダメ出し回避ルール）
${SHARED_STYLING_CORE_RULES}
5. **TPO分離と出社スウェット除外（ドレス度基準）**:
   - 出社時（手持ちの扱い）: パンツは「ドレス度3.5以上＝優先」「3.0以上3.5未満＝出社可の次点」「3.0未満（スウェット・ジョガー系）＝出社除外」。トップスは「ドレス度3.0以上」を対象。
   - 出社時（買い足し候補の基準）: 新規に買い足す出社向け候補は、パンツ・トップスともにドレス度3.5以上を狙う。
   - リモート時: 快適度4.0以上を優先。
6. **NG判定の位置づけ**:
   - 奥様NGペアおよび個別NG（ルールNG）は、通常の提案では推薦しない（その組み合わせを除外する）対象です。ただし、それぞれの服自体の着用や他アイテムとの活用を禁止するものではありません。買い足し提案では、手持ち服とNG衝突を起こしにくく、相棒が不足している服を救済できるアイテムを優先してください。`;
  }

  const baseTpoSection = `5. **TPO分離と出社スウェット除外**:
   - 出社時（officeRecommendIds）: パンツのドレス度3.5以上を優先（3.0以上3.5未満は出社可の次点、スウェット・ジョガー系等のドレス度3.0未満は出社候補から除外）。トップスはドレス度3.0以上を対象。
   - リモート時（remoteRecommendIds）: 快適度4.0以上を優先。`;

  if (variant === 'rebuild') {
    return `### スタイリング絶対原則（奥様ダメ出し回避ルール）
${SHARED_STYLING_CORE_RULES}
${baseTpoSection}`;
  }

  const hubRule =
    '6. **買い足しハブ（黒スラックス等）の優遇**: もし黒の綺麗めテーパードスラックスが追加された場合は、出社相手に困っていたシャツの出社第1〜第2候補ハブとして積極的に組み込んでください。';

  if (variant === 'batch') {
    return `### 判定・スタイリング絶対原則（奥様からのダメ出しを完全回避すること）
${SHARED_STYLING_CORE_RULES}
${baseTpoSection}
${hubRule}
7. **排他制約と相性の対象範囲（重要）**:
   - officeRecommendIds / remoteRecommendIds と ngIds に同一のIDを重複して含めないでください。
   - **バッチ内の服同士の相性は含めず、現存する相手カテゴリの服（現有シャツ一覧／現有パンツ一覧）のIDのみを指定してください。**`;
  }

  return `### 判定・スタイリング絶対原則（奥様からのダメ出しを完全回避すること）
${SHARED_STYLING_CORE_RULES}
${baseTpoSection}
${hubRule}
7. **排他制約**: officeRecommendIds / remoteRecommendIds と ngIds に同一のIDを重複して含めないでください。相手カテゴリの現存IDのみを指定してください。`;
}

// ============================================================================
// 登録系プロンプト共通コンテキスト（通常単一登録・まとめ撮り一括登録）
// ============================================================================

function buildRegistrationWardrobeContext(
  items: ClosetItem[],
  wifeNgPairs: WifeNgPair[]
): { shirtsSummary: string; pantsSummary: string; wifeNgSummary: string } {
  const activeShirts = items.filter((item) => item.category === 'shirt' && !item.archived);
  const activePants = items.filter((item) => item.category === 'pants' && !item.archived);

  const shirtsSummary = activeShirts
    .map(
      (s) =>
        `- [${s.id}] ${s.name}（区分: ${s.isOuterwear ? '羽織り' : '1枚もの'}、色: ${s.color ?? '未確定'}、${s.seasonSleeve}、ドレス度${s.dressScore}、快適度${s.comfortScore}）: ${s.notes}`
    )
    .join('\n');

  const pantsSummary = activePants
    .map(
      (p) =>
        `- [${p.id}] ${p.name}（色: ${p.color ?? '未確定'}、${p.seasonSleeve}、ドレス度${p.dressScore}、快適度${p.comfortScore}）: ${p.notes}`
    )
    .join('\n');

  const activeShirtIdSet = new Set(activeShirts.map((s) => s.id));
  const activePantsIdSet = new Set(activePants.map((p) => p.id));
  const activeWifeNgPairs = wifeNgPairs.filter(
    (ng) => activeShirtIdSet.has(ng.shirtId) && activePantsIdSet.has(ng.pantsId)
  );

  const wifeNgSummary =
    activeWifeNgPairs.length > 0
      ? activeWifeNgPairs.map((ng) => `- ${ng.shirtId} × ${ng.pantsId}: ${ng.reason}`).join('\n')
      : 'なし';

  return { shirtsSummary, pantsSummary, wifeNgSummary };
}

function buildStandardizationGuide(mode: 'single' | 'batch'): string {
  const subjectPrefix = mode === 'batch' ? '各服' : '服';
  const namePrefix = mode === 'batch' ? '各服の' : '新規アイテムの';
  const cropTarget =
    mode === 'batch'
      ? '写真からA4用紙や周囲の床・背景、および【隣の服】を除いた「その服本体のみの外接矩形」を、画像全体の幅・高さを 0〜1000 とした正規化整数座標で "cropBox" として各着ごとに出力してください'
      : '写真からA4用紙や周囲の床・背景を除いた「服本体のみの外接矩形」を、画像全体の幅・高さを 0〜1000 とした正規化整数座標で "cropBox" として出力してください';
  const wbNote =
    mode === 'batch'
      ? '写真内に置かれたA4白用紙（210×297mm、白）を全着共通のホワイトバランス基準とし、照明の色かぶりを差し引いたうえで各服の色（color）を判定してください。'
      : '写真内に置かれたA4白用紙（210×297mm、白）をホワイトバランスの基準とし、照明の色かぶりを差し引いたうえで服の色（color）を判定してください。';

  return `### 登録写真の基準化指示（色・寸法・切り抜き）
1. **ホワイトバランスと13色パレット判定**:
   - ${wbNote}
   - ${subjectPrefix}の色は必ず次の【13色パレット】から1つ選択してください:
     ${GARMENT_COLOR_PALETTE.join('／')}
   - 色の境界判定アンカー:
${GARMENT_COLOR_ANCHOR_GUIDE}
   - ${namePrefix}アイテム名（name）の色表記も、13色パレットの語彙に寄せて命名してください（例: 「ネイビー」ではなく「濃紺」）。

2. **A4用紙を基準とした実寸（cm）推定**:
   - ${A4_MEASUREMENTS_STANDARD_NOTICE}
${A4_MEASUREMENTS_FIELDS_GUIDE}

3. **${mode === 'batch' ? '着ごとの服領域座標（cropBox）の出力' : '服の領域座標（cropBox）の出力'}**:
   - ${cropTarget}:
     {"ymin": 上端0..1000, "xmin": 左端0..1000, "ymax": 下端0..1000, "xmax": 右端0..1000}
   - 服領域が判別できない場合は "cropBox": null としてください。`;
}

// ============================================================================
// 1. 単一登録プロンプト
// ============================================================================

export interface SingleRegistrationPromptInput {
  items: ClosetItem[];
  wifeNgPairs?: WifeNgPair[];
  nextShirtId?: string;
  nextPantsId?: string;
  optionalNote?: string;
  manualCategory?: 'auto' | Category;
  manualIsOuterwear?: 'auto' | 'single' | 'outerwear';
  manualItemName?: string;
  manualSleeve?: string;
}

/**
 * 新規1着登録用の Gemini 解析プロンプトを生成する純粋関数
 */
export function buildSingleRegistrationPrompt(
  input: SingleRegistrationPromptInput
): string {
  const {
    items,
    wifeNgPairs = [],
    nextShirtId = getNextSequentialId(items, 'shirt'),
    nextPantsId = getNextSequentialId(items, 'pants'),
    optionalNote = '',
    manualCategory = 'auto',
    manualIsOuterwear = 'auto',
    manualItemName = '',
    manualSleeve = '',
  } = input;

  const { shirtsSummary, pantsSummary, wifeNgSummary } =
    buildRegistrationWardrobeContext(items, wifeNgPairs);

  const categoryInstruction =
    manualCategory !== 'auto'
      ? `- カテゴリ指定: 必ず "${manualCategory}"（${manualCategory === 'shirt' ? 'シャツ' : 'パンツ'}）として判定してください。`
      : '- カテゴリ判定: 添付の写真を見て、シャツ（shirt）かパンツ（pants）かを自動判定してください。';

  const nameInstruction = manualItemName.trim()
    ? `- アイテム名指定: "${manualItemName.trim()}"`
    : '- アイテム名判定: 写真の視覚的特徴（色・トーン・柄・素材感・シルエット等）から適切な日本語アイテム名を命名してください。';

  const sleeveInstruction = manualSleeve
    ? `- 季節・袖丈指定: "${manualSleeve}"`
    : '- 季節・袖丈判定: 写真から季節・袖丈（シャツなら「長袖・通年」「春夏秋・七分袖」「春夏・半袖」「秋冬・長袖」、パンツなら「通年」「春夏秋」「春夏」「秋冬」のいずれか）を判定してください。';

  let outerwearInstruction = `- 羽織り分類（isOuterwear）: ${OUTERWEAR_CLASSIFICATION_GUIDE}`;
  if (manualCategory !== 'pants' && manualIsOuterwear === 'outerwear') {
    outerwearInstruction =
      '- 羽織り分類指定: シャツの場合は必ず "isOuterwear": true（カーディガン／ジップアップ／パーカー等の羽織り）として出力してください。';
  } else if (manualCategory !== 'pants' && manualIsOuterwear === 'single') {
    outerwearInstruction =
      '- 羽織り分類指定: シャツの場合は必ず "isOuterwear": false（1枚ものトップス）として出力してください。';
  }

  return `${STYLIST_PERSONA_HEADER}
添付された服の写真を解析し、以下の指示および現在のワードローブ一覧と照らし合わせ、相性・NGを判定した【新規1着分のみのJSONオブジェクト】を出力してください。
（※全体データではなく、新規追加する1着分のみを単一JSONオブジェクトとして出力してください。双方向のリンク更新はアプリ側で自動マージされます）

${buildStandardizationGuide('single')}

### 新規追加する服の判定指示
${categoryInstruction}
- IDと画像パスの決定順序:
  - シャツ（shirt）と判定した場合: "id": "${nextShirtId}", "imageUrl": "/images/${nextShirtId}.jpg"
  - パンツ（pants）と判定した場合: "id": "${nextPantsId}", "imageUrl": "/images/${nextPantsId}.jpg"
${nameInstruction}
${sleeveInstruction}
${outerwearInstruction}
- スコア判定: 40代男性のTPO（出社・リモート）に応じたドレス度（dressScore: 1.0〜5.0）、快適度（comfortScore: 1.0〜5.0）を写真の生地感やシルエットから付与してください。
- ユーザー補足メモ: ${optionalNote.trim() || '特になし（写真からすべて判定してください）'}

### 組み合わせる相手の現有ワードローブ一覧
【現有シャツ一覧】
${shirtsSummary}

【現有パンツ一覧】
${pantsSummary}

【登録済み 奥様NGペア（これらは絶対に推薦せずNGとして扱うこと）】
${wifeNgSummary}

${buildStylingPrinciplesSection('single')}

### 出力スキーマ厳密制約（新規1着分の単一JSONオブジェクトのみを出力すること）
\`\`\`json
{
  "id": "写真からシャツと判定した場合は \\"${nextShirtId}\\"、パンツと判定した場合は \\"${nextPantsId}\\"",
  "category": "写真から判定した種別（\\"shirt\\" または \\"pants\\"）",
  "name": "13色パレットの語彙に寄せた適切な日本語名称",
  "color": "13色パレット（白／生成り／ベージュ／黒／チャコール／ミディアムグレー／ライトグレー／グレージュ／濃紺／ブルー／淡青／オリーブ／ブラウン）から1つ選択",
  "isOuterwear": false,
  "imageUrl": "写真からシャツと判定した場合は \\"/images/${nextShirtId}.jpg\\"、パンツと判定した場合は \\"/images/${nextPantsId}.jpg\\"",
  "seasonSleeve": "写真から判定した季節・袖丈（シャツ: 長袖・通年 / 春夏秋・七分袖 / 春夏・半袖 / 秋冬・長袖、パンツ: 通年 / 春夏秋 / 春夏 / 秋冬）",
  "dressScore": 4.0,
  "comfortScore": 4.0,
  "measurements": {
    "bodyLength": 72.0,
    "chestWidth": 54.0,
    "shoulderWidth": 46.0,
    "sleeveLength": 60.0
  },
  "cropBox": {
    "ymin": 120,
    "xmin": 180,
    "ymax": 890,
    "xmax": 820
  },
  "officeRecommendIds": ["相手カテゴリの現存ID"],
  "remoteRecommendIds": ["相手カテゴリの現存ID"],
  "ngIds": ["相手カテゴリの現存ID"],
  "ngReason": "なし（またはNG理由）",
  "notes": "写真から読み取った素材感・シルエット・役割の簡潔なメモ"
}
\`\`\`

※重要制約（アプリの自動検証必須条件）:
- シャツ（shirt）と判定した場合は、必ず id: "${nextShirtId}"、imageUrl: "/images/${nextShirtId}.jpg" としてください。
- パンツ（pants）と判定した場合は、必ず id: "${nextPantsId}"、imageUrl: "/images/${nextPantsId}.jpg" としてください。
- category と id の接頭辞（S / P）の不一致は、アプリのデータ保護検証によって自動で拒否されます。
- isOuterwear: ${OUTERWEAR_CLASSIFICATION_GUIDE}
- A4用紙が確認できない場合、measurements は null としてください。
- 出力形式: 説明文や前置きは一切含めず、上記スキーマを満たす単一の有効なJSONコードブロック（\`\`\`json ... \`\`\`）のみを出力してください。`;
}

// ============================================================================
// 2. まとめ撮り一括登録プロンプト
// ============================================================================

export interface BatchRegistrationPromptInput {
  items: ClosetItem[];
  wifeNgPairs?: WifeNgPair[];
  optionalNote?: string;
}

/**
 * まとめ撮り一括登録（最大3着）用の Gemini 解析プロンプトを生成する純粋関数
 */
export function buildBatchRegistrationPrompt(
  input: BatchRegistrationPromptInput
): string {
  const { items, wifeNgPairs = [], optionalNote = '' } = input;
  const { shirtsSummary, pantsSummary, wifeNgSummary } =
    buildRegistrationWardrobeContext(items, wifeNgPairs);

  return `${STYLIST_PERSONA_HEADER}
添付された【複数着（推奨2〜3着・最大3着）が写った写真】を解析し、それぞれの服について相性・NG・寸法・切り抜き領域を判定した【まとめ撮り一括登録用JSON】を出力してください。
（※各服のID採番および双方向リンク更新はアプリ側で決定論的に自動マージされます）

${buildStandardizationGuide('batch')}

### 服の検出と判定指示
- 写真内のすべての服（1〜3着、最大3着）を検出し、左から順（または上から順）に配列 "garments" として出力してください。
- 各服のカテゴリ: シャツ（shirt）かパンツ（pants）かを写真から自動判定してください。
- 各服のスコア判定: 40代男性のTPO（出社・リモート）に応じたドレス度（dressScore: 1.0〜5.0）、快適度（comfortScore: 1.0〜5.0）を写真の生地感やシルエットから付与してください。
- 各服の羽織り分類（isOuterwear）: ${OUTERWEAR_CLASSIFICATION_GUIDE}
- 各服の季節・袖丈（seasonSleeve）: 写真からシャツなら「長袖・通年 / 春夏秋・七分袖 / 春夏・半袖 / 秋冬・長袖」、パンツなら「通年 / 春夏秋 / 春夏 / 秋冬」を判定してください。
- ユーザー補足メモ: ${optionalNote.trim() || '特になし（写真からすべて判定してください）'}

### 組み合わせる相手の現有ワードローブ一覧
【現有シャツ一覧】
${shirtsSummary}

【現有パンツ一覧】
${pantsSummary}

【登録済み 奥様NGペア（これらは絶対に推薦せずNGとして扱うこと）】
${wifeNgSummary}

${buildStylingPrinciplesSection('batch')}

### 出力スキーマ厳密制約（まとめ撮り一括登録用JSON）
\`\`\`json
{
  "garments": [
    {
      "category": "shirt または pants",
      "name": "13色パレットの語彙に寄せた適切な日本語名称",
      "color": "13色パレット（白／生成り／ベージュ／黒／チャコール／ミディアムグレー／ライトグレー／グレージュ／濃紺／ブルー／淡青／オリーブ／ブラウン）から1つ選択",
      "isOuterwear": false,
      "seasonSleeve": "写真から判定した季節・袖丈（シャツ: 長袖・通年 / 春夏秋・七分袖 / 春夏・半袖 / 秋冬・長袖、パンツ: 通年 / 春夏秋 / 春夏 / 秋冬）",
      "dressScore": 4.0,
      "comfortScore": 4.0,
      "measurements": {
        "bodyLength": 72.0,
        "chestWidth": 54.0,
        "shoulderWidth": 46.0,
        "sleeveLength": 60.0
      },
      "cropBox": {
        "ymin": 120,
        "xmin": 180,
        "ymax": 890,
        "xmax": 450
      },
      "officeRecommendIds": ["相手カテゴリの現存ID"],
      "remoteRecommendIds": ["相手カテゴリの現存ID"],
      "ngIds": ["相手カテゴリの現存ID"],
      "ngReason": "なし（またはNG理由）",
      "notes": "写真から読み取った素材感・シルエットの簡潔なメモ"
    }
  ]
}
\`\`\`

※重要制約:
- 検出する服は写真内の最大3着までとしてください（1〜3着）。
- ID（id）および画像パス（imageUrl）はアプリ側で決定論的に連番採番・割り当てを行うため、Gemini側での出力は不要です（出力されていてもアプリ側で安全に再採番されます）。
- isOuterwear: ${OUTERWEAR_CLASSIFICATION_GUIDE}
- A4用紙が確認できない場合、measurements は null としてください。
- 出力形式: 説明文や前置きは一切含めず、上記スキーマを満たす単一の有効なJSONコードブロック（\`\`\`json ... \`\`\`）のみを出力してください。`;
}

// ============================================================================
// 3. 買い足し相談プロンプト
// ============================================================================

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

  const wearCountMap = computeWearCountMap(wearHistory);

  const activeShirts = items.filter((item) => item.category === 'shirt' && !item.archived);
  const activePants = items.filter((item) => item.category === 'pants' && !item.archived);

  const activeOuterwearShirts = activeShirts.filter((s) => Boolean(s.isOuterwear));
  const activeSingleShirts = activeShirts.filter((s) => !s.isOuterwear);

  const activeShirtIdSet = new Set(activeShirts.map((s) => s.id));
  const activePantsIdSet = new Set(activePants.map((p) => p.id));

  const formatMeasurementsSummary = (item: ClosetItem): string => {
    const formatted = formatGarmentMeasurements(item.measurements, item.category, ', ', '');
    return formatted ? `、実寸: [${formatted}]` : '';
  };

  const formatActiveItem = (item: ClosetItem): string => {
    const wearCount = wearCountMap.get(item.id) || 0;
    const measurementsStr = formatMeasurementsSummary(item);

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

  const activeWifeNgPairs = wifeNgPairs.filter(
    (ng) => activeShirtIdSet.has(ng.shirtId) && activePantsIdSet.has(ng.pantsId)
  );
  const activeLayeringNgPairs = wifeNgPairs.filter(
    (ng) =>
      activeShirtIdSet.has(ng.shirtId) &&
      activeShirtIdSet.has(ng.pantsId) &&
      ng.shirtId !== ng.pantsId
  );

  const wifeNgList =
    activeWifeNgPairs.length > 0
      ? activeWifeNgPairs
          .map((ng) => `- ${ng.shirtId} × ${ng.pantsId}: ${ng.reason || WIFE_NG_REASON_DEFAULT}`)
          .join('\n')
      : 'なし';
  const layeringNgSection =
    activeLayeringNgPairs.length > 0
      ? `\n\n### 登録済みの重ね着実績NG（羽織り×トップス：全${activeLayeringNgPairs.length}件）\n` +
        activeLayeringNgPairs
          .map((ng) => `- ${ng.shirtId} × ${ng.pantsId}: ${ng.reason || WIFE_NG_REASON_DEFAULT}`)
          .join('\n')
      : '';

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

  return `${STYLIST_PERSONA_HEADER}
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
${wifeNgList}${layeringNgSection}

${buildStylingPrinciplesSection('consultation')}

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

// ============================================================================
// 4. クイック見直しプロンプト / 5. フル見直しプロンプト
// ============================================================================

function buildRebuildWifeNgSection(items: ClosetItem[], wifeNgPairs: WifeNgPair[]): string {
  if (wifeNgPairs.length === 0) return '';
  const itemMap = new Map<string, ClosetItem>();
  items.forEach((it) => itemMap.set(it.id, it));

  const crossCategoryNgs = wifeNgPairs.filter((ng) => {
    const a = itemMap.get(ng.shirtId);
    const b = itemMap.get(ng.pantsId);
    if (!a || !b) return !isSameCategoryShirtNgPair(ng, itemMap);
    return a.category !== b.category;
  });

  const layeringNgs = wifeNgPairs.filter((ng) => isSameCategoryShirtNgPair(ng, itemMap));

  let section = '';
  if (crossCategoryNgs.length > 0) {
    section +=
      `### 【注意喚起】登録済みの奥様NGペア（シャツ×パンツ：全${crossCategoryNgs.length}件／実績NG含む）\n` +
      `※実際にダメ出し・不適合となった組み合わせです。絶対におすすめに含めず、NGとして扱ってください。\n` +
      crossCategoryNgs
        .map((ng) => `- ${ng.shirtId} × ${ng.pantsId}: ${ng.reason || WIFE_NG_REASON_DEFAULT}`)
        .join('\n') +
      '\n\n';
  }
  if (layeringNgs.length > 0) {
    section +=
      `### 【参考・保護対象】登録済みの重ね着実績NG（羽織り×トップス：全${layeringNgs.length}件）\n` +
      `※アプリ側で別途保護される重ね着NGです。出力JSONの ngIds には相手カテゴリ（パンツ）のIDのみを出力し、シャツID同士を ngIds に含めないでください。\n` +
      layeringNgs
        .map((ng) => `- ${ng.shirtId} × ${ng.pantsId}: ${ng.reason || WIFE_NG_REASON_DEFAULT}`)
        .join('\n') +
      '\n\n';
  }
  return section;
}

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

  const wifeNgSection = buildRebuildWifeNgSection(items, wifeNgPairs);

  return `${STYLIST_PERSONA_HEADER}
登録済みの服の属性情報をもとに、写真を使わずテキスト情報から【組み合わせ相性】およびシャツの【羽織り分類】のみを再判定してください。
※服の名前、色、スコア、寸法などの基本属性は変更せず、相性リスト（出社おすすめ／リモートおすすめ／NG）およびシャツの羽織りフラグ（isOuterwear）のみを出力してください。

${buildStylingPrinciplesSection('rebuild')}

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
      "officeRecommendIds": ["相手パンツID"],
      "remoteRecommendIds": ["相手パンツID"],
      "ngIds": ["相手パンツID"],
      "ngReason": "上下同系色の濃紺になり作業着見えするため"
    },
    {
      "id": "P1",
      "officeRecommendIds": ["相手シャツID"],
      "remoteRecommendIds": ["相手シャツID"],
      "ngIds": ["相手シャツID"],
      "ngReason": "上下同系色の濃紺のため"
    }
  ]
}
\`\`\`

※注意事項:
- isOuterwear: ${OUTERWEAR_CLASSIFICATION_GUIDE}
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

  const wifeNgSection = buildRebuildWifeNgSection(items, wifeNgPairs);

  return `${STYLIST_PERSONA_HEADER}
添付された ${contactSheetsCount} 枚のコンタクトシート（全${items.length}着の写真一覧、各服にIDバッジ明記）および以下の現行ワードローブ一覧を正本として、全着の属性（名前、色、実寸目安、季節・袖丈、ドレス度・快適度、メモ、羽織り分類、相性・NG）を骨格・カラー・TPOの観点から再分析し、最新のJSONデータとして丸ごと見直し（フル見直し）してください。

${GARMENT_COLOR_ANCHOR_GUIDE}

### 実寸目安（measurements）の再導出指示
- ${A4_MEASUREMENTS_STANDARD_NOTICE}（既存の実寸情報がある服は整合性を考慮して再確認してください）。
${A4_MEASUREMENTS_FIELDS_GUIDE}

${buildStylingPrinciplesSection('rebuild')}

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
      "officeRecommendIds": ["相手パンツID"],
      "remoteRecommendIds": ["相手パンツID"],
      "ngIds": ["相手パンツID"],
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
      "officeRecommendIds": ["相手シャツID"],
      "remoteRecommendIds": ["相手シャツID"],
      "ngIds": ["相手シャツID"],
      "ngReason": "NGの理由（同系色衝突、柄×柄など）"
    }
  ]
}
\`\`\`

※注意事項:
- isOuterwear: ${OUTERWEAR_CLASSIFICATION_GUIDE}
- measurements はA4白用紙（210×297mm）をもとに、シャツ4項目（bodyLength, chestWidth, shoulderWidth, sleeveLength）またはパンツ4項目（waist, inseam, totalLength, hemWidth）を cm 単位（10〜200cm、0.5cm刻み）で指定してください。写真にA4白用紙が写っていない場合は省略または null としてください。
- officeRecommendIds, remoteRecommendIds, ngIds に指定する相手IDは実在する相手カテゴリのIDのみ（シャツにはパンツのID、パンツにはシャツのID）。
- 同一のIDが recommendIds と ngIds の双方に重複して存在しないようにしてください。`;
}
