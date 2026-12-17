import type {
  CalculateRecommendationsForOutfitParams,
  Category,
  ClosetData,
  ClosetItem,
  NgOuterwearCandidate,
  NgPantsCandidateResult,
  NgTopCandidate,
  OuterwearPickerRecommendationsResult,
  RecommendationResult,
  RecommendedOuterwearForOutfitItem,
  RecommendedOuterwearScoredItem,
  RecommendedShirtScoredItem,
  RecommendedShirtsResult,
  ResolveTodayOuterwearSelectionParams,
  ResolveTodayTopSelectionParams,
  SceneMode,
  SelectRecommendedShirtsParams,
  SelectRecommendedTopsForOuterwearParams,
  ShouldAutoOpenOuterwearPickerParams,
  SleeveCategory,
  TodayOuterwearSelectionResult,
  TodayTopSelectionResult,
  TopsForOuterwearResult,
  WearRecord,
  WearRotationMetrics,
  WifeNgPair,
} from '../types/closet';
import { inferGarmentColor } from './garmentColors';

export const WIFE_NG_REASON_DEFAULT = '奥様NG指定';
export const SELF_NG_REASON_DEFAULT = '実績NG（自分で違和感）';

export function isSelfExperienceNgReason(reason?: string): boolean {
  return Boolean(reason && (reason.includes('実績NG') || reason.includes('自分で')));
}

function isPantsLikeId(id: string): boolean {
  return /^P\d+/i.test(id.trim());
}

/**
 * 奥様NG・実績NGペアの2IDを正規化する純粋関数。
 * - shirt × pants は常に (shirt, pants) の順
 * - 羽織り × トップス（シャツ同士）は常に自然昇順 (例: S2, S10) にしてキー割れ・LWW重複を防ぐ
 */
export function getCanonicalNgPairIds(
  idA: string,
  idB: string,
  itemMap?: Map<string, ClosetItem>
): { shirtId: string; pantsId: string } {
  const cleanA = idA.trim();
  const cleanB = idB.trim();
  const catA = itemMap?.get(cleanA)?.category;
  const catB = itemMap?.get(cleanB)?.category;

  if (catA && catB) {
    if (catA === 'shirt' && catB === 'pants') return { shirtId: cleanA, pantsId: cleanB };
    if (catA === 'pants' && catB === 'shirt') return { shirtId: cleanB, pantsId: cleanA };
    return cleanA.localeCompare(cleanB, undefined, { numeric: true }) <= 0
      ? { shirtId: cleanA, pantsId: cleanB }
      : { shirtId: cleanB, pantsId: cleanA };
  }

  const aIsPants = catA ? catA === 'pants' : isPantsLikeId(cleanA);
  const bIsPants = catB ? catB === 'pants' : isPantsLikeId(cleanB);

  if (!aIsPants && bIsPants) return { shirtId: cleanA, pantsId: cleanB };
  if (aIsPants && !bIsPants) return { shirtId: cleanB, pantsId: cleanA };

  return cleanA.localeCompare(cleanB, undefined, { numeric: true }) <= 0
    ? { shirtId: cleanA, pantsId: cleanB }
    : { shirtId: cleanB, pantsId: cleanA };
}

export function getWifeNgPairKey(
  idA: string,
  idB: string,
  itemMap?: Map<string, ClosetItem>
): string {
  const { shirtId, pantsId } = getCanonicalNgPairIds(idA, idB, itemMap);
  return `${shirtId}_${pantsId}`;
}

export function isSameCategoryShirtNgPair(
  pair: WifeNgPair,
  itemMap: Map<string, ClosetItem>
): boolean {
  const itemA = itemMap.get(pair.shirtId);
  const itemB = itemMap.get(pair.pantsId);
  if (itemA && itemB) {
    return itemA.category === 'shirt' && itemB.category === 'shirt';
  }
  return !isPantsLikeId(pair.shirtId) && !isPantsLikeId(pair.pantsId);
}

/**
 * 奥様NGペアをマージした ClosetData を生成する。
 * スキーマ整合性（シャツの ngIds はパンツIDのみ等）を保つため、シャツ×パンツの組のみ items[].ngIds へ反映し、
 * 羽織り×トップス（シャツ同士）は wifeNgPairs 直接参照のみで扱う。
 */
export function mergeClosetDataWithWifeNg(
  closetData: ClosetData,
  wifeNgPairs: WifeNgPair[]
): ClosetData {
  if (wifeNgPairs.length === 0) return closetData;

  const itemCategoryMap = new Map<string, Category>();
  closetData.items.forEach((it) => itemCategoryMap.set(it.id, it.category));

  const crossCategoryNgPairs = wifeNgPairs.filter((pair) => {
    const catA = itemCategoryMap.get(pair.shirtId);
    const catB = itemCategoryMap.get(pair.pantsId);
    return (catA === 'shirt' && catB === 'pants') || (catA === 'pants' && catB === 'shirt');
  });
  if (crossCategoryNgPairs.length === 0) return closetData;

  return {
    items: closetData.items.map((item) => {
      const relatedNgs = crossCategoryNgPairs.filter(
        (pair) => pair.shirtId === item.id || pair.pantsId === item.id
      );
      if (relatedNgs.length === 0) return item;

      const additionalIds = relatedNgs.map((pair) =>
        pair.shirtId === item.id ? pair.pantsId : pair.shirtId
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
 * ペアがNGかどうかを判定する（シャツ×パンツ、および正規化されたシャツ同士の両方向を参照）
 */
export function checkIsNgPair(
  shirtId: string,
  pantsId: string,
  itemMap: Map<string, ClosetItem>,
  wifeNgPairs: WifeNgPair[]
): { isNg: boolean; reason: string; isWifeNg: boolean } {
  const wifeNg = wifeNgPairs.find(
    (p) =>
      (p.shirtId === shirtId && p.pantsId === pantsId) ||
      (p.shirtId === pantsId && p.pantsId === shirtId)
  );
  if (wifeNg) {
    return { isNg: true, reason: wifeNg.reason || WIFE_NG_REASON_DEFAULT, isWifeNg: true };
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
 * シャツ・羽織り同士（トップス × 羽織り）の相性NGが既存データ（ngIds または wifeNgPairs）に存在するか判定する。
 */
export function checkIsShirtPairNg(
  itemIdA: string,
  itemIdB: string,
  itemMap: Map<string, ClosetItem>,
  wifeNgPairs: WifeNgPair[]
): { isNg: boolean; reason: string; isWifeNg: boolean } {
  const forward = checkIsNgPair(itemIdA, itemIdB, itemMap, wifeNgPairs);
  if (forward.isNg) return forward;
  return checkIsNgPair(itemIdB, itemIdA, itemMap, wifeNgPairs);
}

function hasValidPantsForShirtItem(
  itemId: string,
  scene: SceneMode,
  itemMap: Map<string, ClosetItem>,
  activePants: ClosetItem[],
  wifeNgPairs: WifeNgPair[]
): boolean {
  return activePants.some(
    (p) =>
      (scene !== 'office' || p.dressScore >= 3.0) &&
      !checkIsNgPair(itemId, p.id, itemMap, wifeNgPairs).isNg
  );
}

/**
 * コーディネートの相性理由テキストを色・ドレス度・快適度の属性ベースで生成する
 */
export function getAffinityReason(
  shirt: ClosetItem,
  pantsItem: ClosetItem,
  scene: SceneMode
): string {
  const shirtColor = shirt.color ?? inferGarmentColor(shirt.name, shirt.notes, shirt.category);
  const pantsColor = pantsItem.color ?? inferGarmentColor(pantsItem.name, pantsItem.notes, pantsItem.category);

  if (scene === 'office') {
    if (shirtColor === '白' && shirt.dressScore >= 3.0) {
      return `${pantsItem.name} の質感を清潔な白シャツが最大限に引き立てる王道オフィススタイル。`;
    }
    if (pantsColor === '濃紺' && pantsItem.dressScore >= 3.5) {
      return `濃紺スラックスの端正なシルエットが、${shirt.name} を上品に引き締めます。`;
    }
    if (pantsColor === 'ミディアムグレー' && pantsItem.dressScore >= 3.5) {
      return `ミディアムグレーの万能性が発揮され、誠実さとこなれ感を両立する組み合わせ。`;
    }
    if (pantsColor === 'グレージュ') {
      if (shirtColor === '淡青' || shirtColor === 'ブルー' || shirtColor === '濃紺') {
        return `グレージュの柔らかなトーンが寒色シャツと美しく調和し、好印象を与えます。`;
      }
      return `グレージュの柔らかなトーンが ${shirt.name} と調和し、品よく好印象を与えます。`;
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
 * 選択されたシャツ（および任意の羽織り）に対するおすすめパンツ、その他のパンツ、NGパンツを算出する
 */
export function calculateRecommendationsForOutfit(
  params: CalculateRecommendationsForOutfitParams
): {
  recommended: RecommendationResult[];
  otherOk: RecommendationResult[];
  ngList: NgPantsCandidateResult[];
} {
  const {
    shirtId,
    outerwearId,
    scene,
    itemMap,
    pants,
    wifeNgPairs,
    yesterdayWornPantsIds,
    wearHistory = [],
    todayStr = getTodayDateString(),
  } = params;

  const shirt = itemMap.get(shirtId);
  if (!shirt || shirt.archived) {
    return { recommended: [], otherOk: [], ngList: [] };
  }

  let outerwear: ClosetItem | undefined;
  if (outerwearId) {
    const candidate = itemMap.get(outerwearId);
    if (!candidate || candidate.archived) {
      return { recommended: [], otherOk: [], ngList: [] };
    }
    if (candidate.id !== shirt.id) {
      outerwear = candidate;
    }
  }

  const recommended: (RecommendationResult & { _compatTier: number })[] = [];
  const otherOk: (RecommendationResult & { _compatTier: number })[] = [];
  const ngList: NgPantsCandidateResult[] = [];

  pants.forEach((p) => {
    if (p.archived) return;
    const shirtNg = checkIsNgPair(shirt.id, p.id, itemMap, wifeNgPairs);
    const outerNg = outerwear
      ? checkIsNgPair(outerwear.id, p.id, itemMap, wifeNgPairs)
      : { isNg: false, reason: '', isWifeNg: false };

    if (shirtNg.isNg || outerNg.isNg) {
      let ngSource: 'shirt' | 'outerwear' | 'both' = 'shirt';
      let combinedReason = shirtNg.reason;
      if (shirtNg.isNg && outerNg.isNg) {
        ngSource = 'both';
        combinedReason =
          shirtNg.reason === outerNg.reason
            ? shirtNg.reason
            : `トップス: ${shirtNg.reason} / 羽織り: ${outerNg.reason}`;
      } else if (outerNg.isNg) {
        ngSource = 'outerwear';
        combinedReason = outerwear
          ? `羽織り（${outerwear.name}）とNG: ${outerNg.reason}`
          : outerNg.reason;
      }
      ngList.push({
        pants: p,
        reason: combinedReason,
        isWifeNg: shirtNg.isWifeNg || outerNg.isWifeNg,
        ngSource,
        shirtIsWifeNg: shirtNg.isWifeNg,
        outerwearIsWifeNg: outerNg.isWifeNg,
      });
      return;
    }

    // オフィス出社モード時は、ドレス度 3.0 未満（スウェット・ジョガー系）を出社候補から除外
    if (scene === 'office' && p.dressScore < 3.0) {
      ngList.push({
        pants: p,
        reason: `オフィス出社不適合（ドレス度 ${p.dressScore}：スウェット・ジョガー系）`,
        isWifeNg: false,
        ngSource: 'dress',
      });
      return;
    }

    const rotation = computeWearRotationMetrics({
      itemId: p.id,
      category: 'pants',
      wearHistory,
      todayStr,
      yesterdayIds: yesterdayWornPantsIds,
    });
    const isYesterdayWorn = rotation.coolingTier === 2;

    const isShirtOfficeRec = shirt.officeRecommendIds.includes(p.id);
    const isShirtRemoteRec = shirt.remoteRecommendIds.includes(p.id);
    const isShirtPrimaryRec = scene === 'office' ? isShirtOfficeRec : isShirtRemoteRec;
    const isShirtSecondaryRec =
      scene === 'office'
        ? p.officeRecommendIds.includes(shirt.id)
        : p.remoteRecommendIds.includes(shirt.id);
    const isShirtRec = isShirtPrimaryRec || isShirtSecondaryRec;

    const isOuterOfficeRec = outerwear ? outerwear.officeRecommendIds.includes(p.id) : false;
    const isOuterRemoteRec = outerwear ? outerwear.remoteRecommendIds.includes(p.id) : false;
    const isOuterPrimaryRec = outerwear
      ? scene === 'office'
        ? isOuterOfficeRec
        : isOuterRemoteRec
      : false;
    const isOuterSecondaryRec = outerwear
      ? scene === 'office'
        ? p.officeRecommendIds.includes(outerwear.id)
        : p.remoteRecommendIds.includes(outerwear.id)
      : false;
    const isOuterRec = isOuterPrimaryRec || isOuterSecondaryRec;

    const compatTier = outerwear
      ? isShirtRec && isOuterRec
        ? 2
        : isShirtRec || isOuterRec
          ? 1
          : 0
      : isShirtRec
        ? 2
        : 0;

    const shirtMult = isShirtPrimaryRec ? 1.5 : isShirtSecondaryRec ? 1.2 : 1.0;
    const outerMult = outerwear
      ? isOuterPrimaryRec
        ? 1.5
        : isOuterSecondaryRec
          ? 1.2
          : 1.0
      : 1.0;
    const effectiveMult = outerwear ? (shirtMult + outerMult) / 2 : shirtMult;

    const baseScore =
      scene === 'office'
        ? p.dressScore * 1.5 + p.comfortScore
        : p.comfortScore * 1.5 + p.dressScore;
    const score = baseScore * effectiveMult + rotation.rotationScore;

    const baseReason = getAffinityReason(shirt, p, scene);
    const reason =
      outerwear && isOuterRec
        ? `${baseReason} 羽織り「${outerwear.name}」とも好相性。`
        : baseReason;

    const result: RecommendationResult & { _compatTier: number } = {
      pants: p,
      rank: 0,
      isYesterdayWorn,
      coolingTier: rotation.coolingTier,
      score,
      affinityReason: reason,
      dressScore: p.dressScore,
      comfortScore: p.comfortScore,
      isOfficeRecommend: isShirtOfficeRec,
      isRemoteRecommend: isShirtRemoteRec,
      ...(outerwear
        ? {
            isOuterwearOfficeRecommend: isOuterOfficeRec,
            isOuterwearRemoteRecommend: isOuterRemoteRec,
          }
        : {}),
      _compatTier: compatTier,
    };

    if (compatTier > 0) {
      recommended.push(result);
    } else {
      otherOk.push(result);
    }
  });

  const sortFn = (
    a: RecommendationResult & { _compatTier: number },
    b: RecommendationResult & { _compatTier: number }
  ) => {
    if (a.isYesterdayWorn !== b.isYesterdayWorn) {
      return a.isYesterdayWorn ? 1 : -1;
    }
    if (a._compatTier !== b._compatTier) {
      return b._compatTier - a._compatTier;
    }
    const coolingA = a.coolingTier ?? 0;
    const coolingB = b.coolingTier ?? 0;
    if (coolingA !== coolingB) {
      return coolingA - coolingB;
    }
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return a.pants.id.localeCompare(b.pants.id, undefined, { numeric: true });
  };

  recommended.sort(sortFn);
  otherOk.sort(sortFn);

  const stripInternal = ({ _compatTier, ...rest }: RecommendationResult & { _compatTier: number }): RecommendationResult =>
    rest;

  const finalRecommended = recommended.map((rec, idx) => {
    const clean = stripInternal(rec);
    clean.rank = idx + 1;
    return clean;
  });

  return {
    recommended: finalRecommended,
    otherOk: otherOk.map(stripInternal),
    ngList,
  };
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
  yesterdayWornPantsIds: Set<string>,
  wearHistory: WearRecord[] = [],
  todayStr: string = getTodayDateString()
): {
  recommended: RecommendationResult[];
  otherOk: RecommendationResult[];
  ngList: NgPantsCandidateResult[];
} {
  return calculateRecommendationsForOutfit({
    shirtId,
    scene,
    itemMap,
    pants,
    wifeNgPairs,
    yesterdayWornPantsIds,
    wearHistory,
    todayStr,
  });
}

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

export function getTodayDateString(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * トップス・羽織り・パンツ共通の着用履歴ローテーション指標（冷却ティア・経過日数・着用回数・スコア）を算出する純粋関数。
 */
export function computeWearRotationMetrics(params: {
  itemId: string;
  category: Category;
  wearHistory: WearRecord[];
  todayStr?: string;
  yesterdayIds?: Set<string>;
}): WearRotationMetrics {
  const { itemId, category, wearHistory, todayStr = getTodayDateString(), yesterdayIds } = params;
  const yesterdayStr = getDayOffsetDateString(todayStr, -1);
  const thirtyDaysAgoStr = getDayOffsetDateString(todayStr, -30);

  const pastRecords = wearHistory
    .filter((r) => r.date < todayStr)
    .sort((a, b) => b.date.localeCompare(a.date));
  const latestRecordDate = pastRecords[0]?.date;

  const itemWears = pastRecords.filter((r) =>
    category === 'shirt' ? r.shirtId === itemId || r.outerwearId === itemId : r.pantsId === itemId
  );
  const lastWornDate = itemWears[0]?.date;

  let coolingTier = 0;
  let daysSinceLastWorn = 30;

  if (lastWornDate) {
    daysSinceLastWorn = Math.max(1, getDaysDifference(todayStr, lastWornDate));
    const isYesterday = lastWornDate === yesterdayStr;
    const isLatestPast =
      !wearHistory.some((r) => r.date === yesterdayStr) && lastWornDate === latestRecordDate;
    if (isYesterday || isLatestPast || daysSinceLastWorn <= 1 || yesterdayIds?.has(itemId)) {
      coolingTier = 2;
    } else if (daysSinceLastWorn <= 3) {
      coolingTier = 1;
    } else {
      coolingTier = 0;
    }
  } else if (yesterdayIds?.has(itemId)) {
    coolingTier = 2;
    daysSinceLastWorn = 1;
  }

  const recentWearCount = itemWears.filter((r) => r.date >= thirtyDaysAgoStr).length;
  const totalWearCount = itemWears.length;

  const daysBonus = 2.0 * Math.min(30, daysSinceLastWorn);
  const wearPenalty = 8.0 * recentWearCount + 1.5 * Math.min(10, totalWearCount);
  const rotationScore = daysBonus - wearPenalty;

  return {
    coolingTier,
    daysSinceLastWorn,
    recentWearCount,
    totalWearCount,
    rotationScore,
  };
}

const PATTERN_GARMENT_REGEX = /柄|ストライプ|ボーダー|チェック|小紋|ドット|カモ|パッチワーク|ヒッコリー/;

/**
 * 羽織り × 1枚ものトップスの重ね着調和を docs/STYLING_RULES.md の13色パレット・柄基準でソフトに評価する純粋関数。
 * データ形式を変更せず、ハードNGは作らない補助補正値（-6〜+3）を返す。
 */
export function getLayeringHarmonyAdjustment(outerwear: ClosetItem, top: ClosetItem): number {
  let adjustment = 0;
  const outerColor =
    outerwear.color ?? inferGarmentColor(outerwear.name, outerwear.notes, outerwear.category);
  const topColor = top.color ?? inferGarmentColor(top.name, top.notes, top.category);

  if (PATTERN_GARMENT_REGEX.test(outerwear.name || '') && PATTERN_GARMENT_REGEX.test(top.name || '')) {
    adjustment -= 6;
  }

  if (outerColor === topColor) {
    adjustment -= outerColor === '濃紺' ? 5 : 4;
  } else if (
    (outerColor === '淡青' && topColor === 'ブルー') ||
    (outerColor === 'ブルー' && topColor === '淡青')
  ) {
    adjustment -= 4;
  } else {
    const lightConflictColors = new Set(['生成り', 'ベージュ', 'ライトグレー', 'グレージュ']);
    if (
      (outerColor === '生成り' || outerColor === 'ベージュ') &&
      lightConflictColors.has(topColor)
    ) {
      adjustment -= 4;
    } else if (
      (topColor === '白' || topColor === '生成り') &&
      ['濃紺', 'チャコール', '黒', 'ブラウン', 'オリーブ', 'ミディアムグレー'].includes(outerColor)
    ) {
      adjustment += 3;
    }
  }

  if (Math.abs(outerwear.dressScore - top.dressScore) >= 2.0) {
    adjustment -= 2;
  }

  return adjustment;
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
    pants,
    wifeNgPairs = [],
    itemMap: providedItemMap,
  } = params;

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

  // 2. 気温適合のうち「1枚もの（!isOuterwear）」かつ「シーン適合種別（オフィス＝シャツ / 外出＝非シャツ）」のみを母集団として選定
  const candidates = matchingShirts.filter(
    (s) => !s.isOuterwear && isTopMatchingScene(s, scene)
  );

  const scoredCandidates: RecommendedShirtScoredItem[] = candidates.map((shirt) => {
    const rotation = computeWearRotationMetrics({
      itemId: shirt.id,
      category: 'shirt',
      wearHistory,
      todayStr,
    });
    const sceneScore = (scene === 'office' ? shirt.dressScore : shirt.comfortScore) * 1.5;
    const priorityScore = sceneScore + rotation.rotationScore;

    return {
      shirt,
      coolingTier: rotation.coolingTier,
      daysSinceLastWorn: rotation.daysSinceLastWorn,
      recentWearCount: rotation.recentWearCount,
      totalWearCount: rotation.totalWearCount,
      priorityScore,
    };
  });

  const sortScoredItems = (a: RecommendedShirtScoredItem, b: RecommendedShirtScoredItem) => {
    if (a.coolingTier !== b.coolingTier) {
      return a.coolingTier - b.coolingTier;
    }
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
    return a.shirt.id.localeCompare(b.shirt.id, undefined, { numeric: true });
  };

  const ordered = scoredCandidates.sort(sortScoredItems);

  let recommendableCandidates = ordered;
  if (pants !== undefined) {
    const activePants = pants.filter((p) => p.category === 'pants' && !p.archived);
    const localItemMap = providedItemMap ?? new Map<string, ClosetItem>();
    if (!providedItemMap) {
      shirts.forEach((s) => localItemMap.set(s.id, s));
      activePants.forEach((p) => localItemMap.set(p.id, p));
    }
    recommendableCandidates = ordered.filter((c) =>
      hasValidPantsForShirtItem(c.shirt.id, scene, localItemMap, activePants, wifeNgPairs)
    );
  }

  const recommendedShirts = recommendableCandidates.slice(0, limit).map((item) => item.shirt);

  return {
    recommendedShirts,
    matchingShirts,
    hiddenShirts,
    scoredCandidates: ordered,
  };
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

/**
 * パンツ決定直後に Step 3 羽織りピッカーを自動オープンすべきか判定する純粋関数。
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

/**
 * 朝モード Step 1 のトップス候補（1枚ものおすすめ・気温適合・気温外・羽織り主役ルート）と
 * 条件変更時の選択維持・フォールバックを決定論的に解決する純粋関数。
 */
export function resolveTodayTopSelection(
  params: ResolveTodayTopSelectionParams
): TodayTopSelectionResult {
  const {
    shirts,
    scene,
    sleeveCategory,
    wearHistory,
    currentSelectedId,
    todayStr,
    pants,
    wifeNgPairs = [],
  } = params;
  const recs = selectRecommendedShirtsForToday({
    shirts,
    sleeveCategory,
    scene,
    wearHistory,
    todayStr,
    limit: 3,
    pants,
    wifeNgPairs,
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

  let validMatchingOuterwearShirts = matchingOuterwearShirts;
  let validMatchingSingleIds: Set<string> | null = null;
  if (pants !== undefined) {
    const activePants = pants.filter((p) => p.category === 'pants' && !p.archived);
    const localItemMap = new Map<string, ClosetItem>();
    shirts.forEach((s) => localItemMap.set(s.id, s));
    activePants.forEach((p) => localItemMap.set(p.id, p));

    validMatchingSingleIds = new Set(
      matchingSingleShirts
        .filter((s) => hasValidPantsForShirtItem(s.id, scene, localItemMap, activePants, wifeNgPairs))
        .map((s) => s.id)
    );
    validMatchingOuterwearShirts = matchingOuterwearShirts.filter((s) =>
      hasValidPantsForShirtItem(s.id, scene, localItemMap, activePants, wifeNgPairs)
    );
  }

  const validPopulation = [
    ...(validMatchingSingleIds
      ? matchingSingleShirts.filter((s) => validMatchingSingleIds!.has(s.id))
      : matchingSingleShirts),
    ...validMatchingOuterwearShirts,
  ];
  const isStillInPopulation = Boolean(
    currentSelectedId && validPopulation.some((s) => s.id === currentSelectedId)
  );

  const nextSelectedShirtId = isStillInPopulation
    ? currentSelectedId
    : recs.recommendedShirts[0]?.id ??
      validMatchingOuterwearShirts[0]?.id ??
      (pants === undefined ? matchingSingleShirts[0]?.id ?? shirts[0]?.id : undefined);

  return {
    recommendedShirts: recs.recommendedShirts,
    matchingSingleShirts,
    matchingOuterwearShirts,
    hiddenSingleShirts,
    hiddenOuterwearShirts,
    nextSelectedShirtId,
  };
}

/**
 * 羽織り起点モード Step 1: 気温適合・有効パンツ有無・シーン適性・着用履歴ローテーションからおすすめ羽織り（最大3着）を選定する純粋関数。
 * 合うパンツ（および1枚ものトップスが存在する場合は共通の有効パンツ）がない羽織りはおすすめ枠・初期選択に残さない。
 */
export function resolveTodayOuterwearSelection(
  params: ResolveTodayOuterwearSelectionParams
): TodayOuterwearSelectionResult {
  const {
    shirts,
    pants,
    scene,
    sleeveCategory,
    wearHistory,
    wifeNgPairs,
    currentSelectedOuterwearId,
    todayStr = getTodayDateString(),
    limit = 3,
  } = params;

  const activeOuterwears = shirts.filter(
    (s) => s.category === 'shirt' && !s.archived && Boolean(s.isOuterwear)
  );
  const activePants = pants.filter((p) => p.category === 'pants' && !p.archived);
  const itemMap = new Map<string, ClosetItem>();
  shirts.forEach((s) => itemMap.set(s.id, s));
  activePants.forEach((p) => itemMap.set(p.id, p));

  const activeSceneSingleTops = shirts.filter(
    (s) => s.category === 'shirt' && !s.archived && !s.isOuterwear && isTopMatchingScene(s, scene)
  );
  const matchingSceneSingleTops = activeSceneSingleTops.filter((t) =>
    isShirtMatchingSleeveCategory(t, sleeveCategory)
  );
  const candidateTopsForViability =
    matchingSceneSingleTops.length > 0 ? matchingSceneSingleTops : activeSceneSingleTops;

  const scoreOuterwear = (outer: ClosetItem): RecommendedOuterwearScoredItem => {
    const validPants = activePants.filter(
      (p) =>
        !checkIsNgPair(outer.id, p.id, itemMap, wifeNgPairs).isNg &&
        (scene !== 'office' || p.dressScore >= 3.0)
    );
    const hasValidPants =
      candidateTopsForViability.length === 0
        ? validPants.length > 0
        : validPants.some((p) =>
            candidateTopsForViability.some(
              (t) =>
                t.id !== outer.id &&
                !checkIsShirtPairNg(outer.id, t.id, itemMap, wifeNgPairs).isNg &&
                !checkIsNgPair(t.id, p.id, itemMap, wifeNgPairs).isNg
            )
          );
    const hasSceneRecPants = validPants.some((p) => {
      const isPrimary =
        scene === 'office'
          ? outer.officeRecommendIds.includes(p.id)
          : outer.remoteRecommendIds.includes(p.id);
      const isSecondary =
        scene === 'office'
          ? p.officeRecommendIds.includes(outer.id)
          : p.remoteRecommendIds.includes(outer.id);
      return isPrimary || isSecondary;
    });

    const rotation = computeWearRotationMetrics({
      itemId: outer.id,
      category: 'shirt',
      wearHistory,
      todayStr,
    });
    const sceneScore = (scene === 'office' ? outer.dressScore : outer.comfortScore) * 1.5;
    const priorityScore = sceneScore + rotation.rotationScore + (hasSceneRecPants ? 4.0 : 0);

    return {
      outerwear: outer,
      coolingTier: rotation.coolingTier,
      daysSinceLastWorn: rotation.daysSinceLastWorn,
      recentWearCount: rotation.recentWearCount,
      totalWearCount: rotation.totalWearCount,
      priorityScore,
      hasValidPants,
      hasSceneRecPants,
    };
  };

  const sortOuterwears = (a: RecommendedOuterwearScoredItem, b: RecommendedOuterwearScoredItem) => {
    if (a.hasValidPants !== b.hasValidPants) {
      return a.hasValidPants ? -1 : 1;
    }
    const aFit = scene === 'office' ? a.outerwear.dressScore >= 3.0 || a.hasSceneRecPants : true;
    const bFit = scene === 'office' ? b.outerwear.dressScore >= 3.0 || b.hasSceneRecPants : true;
    if (aFit !== bFit) {
      return aFit ? -1 : 1;
    }
    if (a.coolingTier !== b.coolingTier) {
      return a.coolingTier - b.coolingTier;
    }
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
    return a.outerwear.id.localeCompare(b.outerwear.id, undefined, { numeric: true });
  };

  const matchingScored = activeOuterwears
    .filter((o) => isShirtMatchingSleeveCategory(o, sleeveCategory))
    .map(scoreOuterwear)
    .sort(sortOuterwears);

  const hiddenScored = activeOuterwears
    .filter((o) => !isShirtMatchingSleeveCategory(o, sleeveCategory))
    .map(scoreOuterwear)
    .sort(sortOuterwears);

  const matchingOuterwears = matchingScored.map((c) => c.outerwear);
  const hiddenOuterwears = hiddenScored.map((c) => c.outerwear);

  const validMatchingOuterwears = matchingScored
    .filter((c) => c.hasValidPants)
    .map((c) => c.outerwear);
  const validHiddenOuterwears = hiddenScored
    .filter((c) => c.hasValidPants)
    .map((c) => c.outerwear);

  const recommendedOuterwears = validMatchingOuterwears.slice(0, limit);

  const isInValidMatching = Boolean(
    currentSelectedOuterwearId &&
      validMatchingOuterwears.some((o) => o.id === currentSelectedOuterwearId)
  );
  const isInValidHiddenFallback = Boolean(
    validMatchingOuterwears.length === 0 &&
      currentSelectedOuterwearId &&
      validHiddenOuterwears.some((o) => o.id === currentSelectedOuterwearId)
  );

  const nextSelectedOuterwearId =
    isInValidMatching || isInValidHiddenFallback
      ? currentSelectedOuterwearId
      : recommendedOuterwears[0]?.id ?? validHiddenOuterwears[0]?.id;

  return {
    recommendedOuterwears,
    matchingOuterwears,
    hiddenOuterwears,
    scoredCandidates: matchingScored,
    nextSelectedOuterwearId,
  };
}

/**
 * 羽織り起点モード Step 2a: 選択された羽織りに合う1枚ものトップス（最大3着）を選定する純粋関数。
 * 羽織りとの相性NGは除外し、共通の有効パンツがないトップスはおすすめ枠・初期選択に残さない。
 */
export function selectRecommendedTopsForOuterwear(
  params: SelectRecommendedTopsForOuterwearParams
): TopsForOuterwearResult {
  const {
    outerwear,
    shirts,
    pants,
    scene,
    sleeveCategory,
    wearHistory,
    wifeNgPairs,
    currentSelectedTopId,
    todayStr = getTodayDateString(),
    limit = 3,
  } = params;

  const activePants = pants.filter((p) => p.category === 'pants' && !p.archived);
  const itemMap = new Map<string, ClosetItem>();
  shirts.forEach((s) => itemMap.set(s.id, s));
  activePants.forEach((p) => itemMap.set(p.id, p));

  const sceneSingleTops = shirts.filter(
    (s) =>
      s.category === 'shirt' &&
      !s.archived &&
      !s.isOuterwear &&
      s.id !== outerwear.id &&
      isTopMatchingScene(s, scene)
  );

  const evaluateTop = (top: ClosetItem) => {
    const outerTopNg = checkIsShirtPairNg(outerwear.id, top.id, itemMap, wifeNgPairs);
    const isOuterTopNg = outerTopNg.isNg;
    let commonValidPantsCount = 0;
    let commonRecCount = 0;
    let eitherRecCount = 0;

    if (!isOuterTopNg) {
      for (const p of activePants) {
        if (scene === 'office' && p.dressScore < 3.0) continue;
        if (checkIsNgPair(top.id, p.id, itemMap, wifeNgPairs).isNg) continue;
        if (checkIsNgPair(outerwear.id, p.id, itemMap, wifeNgPairs).isNg) continue;

        commonValidPantsCount++;
        const topRec =
          scene === 'office'
            ? top.officeRecommendIds.includes(p.id) || p.officeRecommendIds.includes(top.id)
            : top.remoteRecommendIds.includes(p.id) || p.remoteRecommendIds.includes(top.id);
        const outerRec =
          scene === 'office'
            ? outerwear.officeRecommendIds.includes(p.id) ||
              p.officeRecommendIds.includes(outerwear.id)
            : outerwear.remoteRecommendIds.includes(p.id) ||
              p.remoteRecommendIds.includes(outerwear.id);

        if (topRec && outerRec) commonRecCount++;
        else if (topRec || outerRec) eitherRecCount++;
      }
    }

    const rotation = computeWearRotationMetrics({
      itemId: top.id,
      category: 'shirt',
      wearHistory,
      todayStr,
    });
    const sceneScore = (scene === 'office' ? top.dressScore : top.comfortScore) * 1.5;
    const harmony = getLayeringHarmonyAdjustment(outerwear, top);
    const compatBonus = commonRecCount > 0 ? 6 : eitherRecCount > 0 ? 3 : 0;
    const priorityScore = sceneScore + rotation.rotationScore + harmony + compatBonus;

    return {
      scored: {
        shirt: top,
        coolingTier: rotation.coolingTier,
        daysSinceLastWorn: rotation.daysSinceLastWorn,
        recentWearCount: rotation.recentWearCount,
        totalWearCount: rotation.totalWearCount,
        priorityScore,
      } satisfies RecommendedShirtScoredItem,
      isOuterTopNg,
      outerTopNgReason: outerTopNg.reason,
      outerTopIsWifeNg: outerTopNg.isWifeNg,
      hasCommonValidPants: commonValidPantsCount > 0,
      hasCommonRec: commonRecCount > 0,
    };
  };

  type EvaluatedTop = ReturnType<typeof evaluateTop>;
  const sortTops = (a: EvaluatedTop, b: EvaluatedTop) => {
    if (a.hasCommonValidPants !== b.hasCommonValidPants) {
      return a.hasCommonValidPants ? -1 : 1;
    }
    if (a.hasCommonRec !== b.hasCommonRec) {
      return a.hasCommonRec ? -1 : 1;
    }
    if (a.scored.coolingTier !== b.scored.coolingTier) {
      return a.scored.coolingTier - b.scored.coolingTier;
    }
    if (b.scored.priorityScore !== a.scored.priorityScore) {
      return b.scored.priorityScore - a.scored.priorityScore;
    }
    return a.scored.shirt.id.localeCompare(b.scored.shirt.id, undefined, { numeric: true });
  };

  const allEvaluated = sceneSingleTops.map(evaluateTop);
  const ngTops: NgTopCandidate[] = allEvaluated
    .filter((e) => e.isOuterTopNg)
    .map((e) => ({
      top: e.scored.shirt,
      reason: e.outerTopNgReason,
      isWifeNg: e.outerTopIsWifeNg,
    }))
    .sort((a, b) => a.top.id.localeCompare(b.top.id, undefined, { numeric: true }));

  const matchingEvaluated = sceneSingleTops
    .filter((s) => isShirtMatchingSleeveCategory(s, sleeveCategory))
    .map(evaluateTop)
    .filter((e) => !e.isOuterTopNg)
    .sort(sortTops);

  const hiddenEvaluated = sceneSingleTops
    .filter((s) => !isShirtMatchingSleeveCategory(s, sleeveCategory))
    .map(evaluateTop)
    .filter((e) => !e.isOuterTopNg)
    .sort(sortTops);

  const scoredCandidates = matchingEvaluated.map((e) => e.scored);
  const matchingTops = scoredCandidates.map((c) => c.shirt);
  const hiddenTops = hiddenEvaluated.map((e) => e.scored.shirt);

  const validMatchingTops = matchingEvaluated
    .filter((e) => e.hasCommonValidPants)
    .map((e) => e.scored.shirt);
  const validHiddenTops = hiddenEvaluated
    .filter((e) => e.hasCommonValidPants)
    .map((e) => e.scored.shirt);

  const recommendedTops = validMatchingTops.slice(0, limit);

  const isInValidMatching = Boolean(
    currentSelectedTopId && validMatchingTops.some((t) => t.id === currentSelectedTopId)
  );
  const isInValidHiddenFallback = Boolean(
    validMatchingTops.length === 0 &&
      currentSelectedTopId &&
      validHiddenTops.some((t) => t.id === currentSelectedTopId)
  );

  const nextSelectedTopId =
    isInValidMatching || isInValidHiddenFallback
      ? currentSelectedTopId
      : recommendedTops[0]?.id ?? validHiddenTops[0]?.id;

  return {
    recommendedTops,
    matchingTops,
    hiddenTops,
    ngTops,
    scoredCandidates,
    nextSelectedTopId,
  };
}

/**
 * Step 3 羽織りピッカー用: 決定済みトップス＋パンツに合う羽織りのおすすめ（最大3着）・その他・NG羽織りを算出する純粋関数。
 * パンツとのNGだけでなく、トップス×羽織り間のNG（ngIds / wifeNgPairs）もNGリストへ隔離しおすすめから除外する。
 */
export function recommendOuterwearsForOutfit(params: {
  baseShirt: ClosetItem;
  basePants: ClosetItem;
  scene: SceneMode;
  sleeveCategory: SleeveCategory;
  availableOuterwears: ClosetItem[];
  itemMap: Map<string, ClosetItem>;
  wifeNgPairs: WifeNgPair[];
  wearHistory: WearRecord[];
  todayStr?: string;
  limit?: number;
}): OuterwearPickerRecommendationsResult {
  const {
    baseShirt,
    basePants,
    scene,
    sleeveCategory,
    availableOuterwears,
    itemMap,
    wifeNgPairs,
    wearHistory,
    todayStr = getTodayDateString(),
    limit = 3,
  } = params;

  const matchingScored: (RecommendedOuterwearForOutfitItem & { _sceneFit: boolean })[] = [];
  const hiddenScored: (RecommendedOuterwearForOutfitItem & { _sceneFit: boolean })[] = [];
  const ngList: NgOuterwearCandidate[] = [];

  for (const outer of availableOuterwears) {
    if (outer.archived || !outer.isOuterwear || outer.id === baseShirt.id) continue;

    const pantsNg = checkIsNgPair(outer.id, basePants.id, itemMap, wifeNgPairs);
    const shirtNg = checkIsShirtPairNg(outer.id, baseShirt.id, itemMap, wifeNgPairs);
    if (pantsNg.isNg || shirtNg.isNg) {
      let reason = pantsNg.reason;
      if (pantsNg.isNg && shirtNg.isNg) {
        reason =
          pantsNg.reason === shirtNg.reason
            ? pantsNg.reason
            : `トップス: ${shirtNg.reason} / パンツ: ${pantsNg.reason}`;
      } else if (shirtNg.isNg) {
        reason = `トップス（${baseShirt.name}）とNG: ${shirtNg.reason}`;
      }
      ngList.push({
        outerwear: outer,
        reason,
        isWifeNg: pantsNg.isWifeNg || shirtNg.isWifeNg,
        pantsIsWifeNg: pantsNg.isWifeNg,
        shirtIsWifeNg: shirtNg.isWifeNg,
      });
      continue;
    }

    const isPrimaryRec = (
      scene === 'office' ? outer.officeRecommendIds : outer.remoteRecommendIds
    ).includes(basePants.id);
    const isSecondaryRec = (
      scene === 'office' ? basePants.officeRecommendIds : basePants.remoteRecommendIds
    ).includes(outer.id);

    const compatTier = isPrimaryRec ? 2 : isSecondaryRec ? 1 : 0;
    const isSceneDressFit = scene === 'office' ? outer.dressScore >= 3.0 || compatTier > 0 : true;

    const rotation = computeWearRotationMetrics({
      itemId: outer.id,
      category: 'shirt',
      wearHistory,
      todayStr,
    });
    const isYesterdayWorn = rotation.coolingTier === 2;
    const compatBonus = isPrimaryRec ? 8 : isSecondaryRec ? 5 : 0;
    const sceneScore = (scene === 'office' ? outer.dressScore : outer.comfortScore) * 1.5;
    const harmony = getLayeringHarmonyAdjustment(outer, baseShirt);
    const score = compatBonus + sceneScore + harmony + rotation.rotationScore;

    let reasonLabel = '△ 着用可';
    if (isPrimaryRec) {
      reasonLabel = scene === 'office' ? '◎ 出社相性' : '○ 外出相性';
    } else if (isSecondaryRec) {
      reasonLabel = '○ 相性良好';
    } else if (rotation.daysSinceLastWorn >= 14) {
      reasonLabel = '✨ 久々の着用';
    }

    const item: RecommendedOuterwearForOutfitItem & { _sceneFit: boolean } = {
      outerwear: outer,
      isYesterdayWorn,
      coolingTier: rotation.coolingTier,
      compatTier,
      score,
      reasonLabel,
      _sceneFit: isSceneDressFit,
    };

    if (isShirtMatchingSleeveCategory(outer, sleeveCategory)) {
      matchingScored.push(item);
    } else {
      hiddenScored.push(item);
    }
  }

  const sortFn = (
    a: RecommendedOuterwearForOutfitItem & { _sceneFit: boolean },
    b: RecommendedOuterwearForOutfitItem & { _sceneFit: boolean }
  ) => {
    if (a.isYesterdayWorn !== b.isYesterdayWorn) {
      return a.isYesterdayWorn ? 1 : -1;
    }
    if (a.compatTier !== b.compatTier) {
      return b.compatTier - a.compatTier;
    }
    if (a._sceneFit !== b._sceneFit) {
      return a._sceneFit ? -1 : 1;
    }
    if (a.coolingTier !== b.coolingTier) {
      return a.coolingTier - b.coolingTier;
    }
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return a.outerwear.id.localeCompare(b.outerwear.id, undefined, { numeric: true });
  };

  matchingScored.sort(sortFn);
  hiddenScored.sort(sortFn);

  const stripInternal = ({
    _sceneFit,
    ...rest
  }: RecommendedOuterwearForOutfitItem & { _sceneFit: boolean }): RecommendedOuterwearForOutfitItem =>
    rest;

  if (matchingScored.length > 0) {
    return {
      recommended: matchingScored.slice(0, limit).map(stripInternal),
      otherMatching: matchingScored.slice(limit).map(stripInternal),
      hiddenOk: hiddenScored.map(stripInternal),
      ngList,
      isUsingTempFallback: false,
    };
  }

  return {
    recommended: hiddenScored.slice(0, limit).map(stripInternal),
    otherMatching: [],
    hiddenOk: hiddenScored.slice(limit).map(stripInternal),
    ngList,
    isUsingTempFallback: hiddenScored.length > 0,
  };
}
