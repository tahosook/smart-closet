import type {
  ClosetData,
  ClosetItem,
  RecommendationResult,
  RecommendedShirtScoredItem,
  RecommendedShirtsResult,
  ResolveTodayTopSelectionParams,
  SceneMode,
  SelectRecommendedShirtsParams,
  ShouldAutoOpenOuterwearPickerParams,
  SleeveCategory,
  TodayTopSelectionResult,
  WearRecord,
  WifeNgPair,
} from '../types/closet';
import { inferGarmentColor } from './garmentColors';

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
    const shirtWears = wearHistory.filter(
      (r) => r.date < todayStr && (r.shirtId === shirt.id || r.outerwearId === shirt.id)
    );
    const sortedWears = shirtWears.sort((a, b) => b.date.localeCompare(a.date));
    const lastWornDate = sortedWears[0]?.date;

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

    const recentWearCount = shirtWears.filter((r) => r.date >= thirtyDaysAgoStr).length;
    const totalWearCount = shirtWears.length;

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
    if (a.coolingTier !== b.coolingTier) {
      return a.coolingTier - b.coolingTier;
    }
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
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
