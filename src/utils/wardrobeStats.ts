import type {
  ClosetItem,
  FilterOption,
  GalleryCategoryFilter,
  ItemCompatibilityStats,
  MatrixAnalysisFilter,
  MatrixCategoryFilter,
  ShirtCategoryFilter,
  WardrobeAnalysisResult,
  WearRecord,
  WifeNgPair,
} from '../types/closet';
import { checkIsNgPair } from './recommendations';

// ----------------------------------------------------
// 画面共通フィルター定義（定数オプション配列）
// ----------------------------------------------------

/**
 * シャツ分類フィルター（ワードローブ整理）
 */
export const SHIRT_CATEGORY_FILTER_OPTIONS: readonly FilterOption<ShirtCategoryFilter>[] = [
  { id: 'all', label: 'すべて' },
  { id: 'single', label: '👔 1枚もの' },
  { id: 'outerwear', label: '🧥 羽織り' },
] as const;

/**
 * ギャラリー分類フィルター（写真一覧）
 * 並び順: すべて / 1枚もの / 羽織り / パンツ
 */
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
export const MATRIX_CATEGORY_FILTER_OPTIONS: readonly FilterOption<MatrixCategoryFilter>[] = [
  { id: 'all', label: 'すべて' },
  { id: 'single_shirt', label: '👔 1枚もの' },
  { id: 'outerwear', label: '🧥 羽織り' },
] as const;

export const MATRIX_ANALYSIS_FILTER_OPTIONS: readonly FilterOption<MatrixAnalysisFilter>[] = [
  { id: 'warning', label: '⚠️ 要注意のみ' },
  { id: 'office', label: '🏢 出社対応のみ' },
  { id: 'long', label: '長袖のみ' },
  { id: 'short', label: '☀️ 七分袖・半袖のみ' },
] as const;

// ----------------------------------------------------
// ワードローブ統計・ボトルネック分析
// ----------------------------------------------------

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

// ----------------------------------------------------
// クローゼット写真一覧（ギャラリー）・着用回数集計
// ----------------------------------------------------

/**
 * クローゼット写真一覧（ギャラリー）用の絞り込みとソートを行う純粋関数
 * - includeArchived === false の場合、archived: true の服を除外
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
