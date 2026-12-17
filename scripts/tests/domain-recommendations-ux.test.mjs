import vm from 'node:vm';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { validateClosetDataSchema } from '../../src/utils/closetValidation.ts';
import {
  isGarmentActive,
  setGarmentArchived,
  validateSingleClosetItem,
  getNextSequentialId,
  setShirtOuterwear,
} from '../../src/utils/garmentRegistration.ts';
import {
  calculateRecommendationsForShirt,
  calculateRecommendationsForOutfit,
  getAffinityReason,
  isShirtMatchingSleeveCategory,
  isCollaredShirtTop,
  isTopMatchingScene,
  computeWearRotationMetrics,
  getLayeringHarmonyAdjustment,
  selectRecommendedShirtsForToday,
  getAvailableOuterwearsForTop,
  getYesterdayWornOuterwearIds,
  shouldAutoOpenOuterwearPicker,
  resolveTodayTopSelection,
  resolveTodayOuterwearSelection,
  selectRecommendedTopsForOuterwear,
  recommendOuterwearsForOutfit,
  WIFE_NG_REASON_DEFAULT,
  SELF_NG_REASON_DEFAULT,
  isSelfExperienceNgReason,
  getCanonicalNgPairIds,
  getWifeNgPairKey,
  isSameCategoryShirtNgPair,
  mergeClosetDataWithWifeNg,
  checkIsNgPair,
} from '../../src/utils/recommendations.ts';
import {
  analyzeWardrobeStats,
  SHIRT_CATEGORY_FILTER_OPTIONS,
  GALLERY_CATEGORY_FILTER_OPTIONS,
  MATRIX_CATEGORY_FILTER_OPTIONS,
  MATRIX_ANALYSIS_FILTER_OPTIONS,
  filterAndSortGalleryItems,
  computeWearCountMap,
  resolveNextGalleryViewerItemId,
} from '../../src/utils/wardrobeStats.ts';
import { executeDuplicateMerge } from '../../src/utils/duplicateMerge.ts';
import {
  computeRebuildDiffs,
  applyRebuildDiffs,
} from '../../src/utils/wardrobeRebuild.ts';
import { buildShoppingConsultationPrompt } from '../../src/utils/prompts.ts';
import { reconcileSyncResponse } from '../../src/utils/syncReconcile.ts';
import {
  getClosetFixture,
  getCodeGsContent,
  MockSpreadsheet,
  createGasEnvironment,
} from './helpers/gas-test-helpers.mjs';

describe('Domain Recommendations, Outerwear UX, Gallery & Wardrobe Archive', () => {
  test('Wardrobe Archive ("片付ける" & "出す") domain logic, backward compatibility & sync safety', () => {
    const rawClosetJson = getClosetFixture();

    assert.equal(rawClosetJson.items.length, 24, 'Master closet.json has 24 items (S1-S9, P1-P15)');
    for (const item of rawClosetJson.items) {
      assert.ok(!item.archived, `Existing item ${item.id} must not be archived in master data`);
      assert.equal(isGarmentActive(item), true, `Existing item ${item.id} must be active by default`);
    }

    const validatedMaster = validateClosetDataSchema(rawClosetJson);
    assert.equal(validatedMaster.valid, true);
    assert.equal(validatedMaster.data.items.length, 24);

    const itemWithArchived = { ...rawClosetJson.items[0], archived: true };
    const singleValidated = validateSingleClosetItem(itemWithArchived, rawClosetJson);
    assert.equal(singleValidated.valid, true);
    assert.equal(singleValidated.item.archived, true);

    const singleInvalid = validateSingleClosetItem({ ...rawClosetJson.items[0], archived: 'yes' }, rawClosetJson);
    assert.equal(singleInvalid.valid, false);
    assert.match(singleInvalid.error, /archived は真偽値である必要があります/);

    const schemaInvalid = validateClosetDataSchema({
      ...rawClosetJson,
      items: rawClosetJson.items.map((item, idx) => (idx === 0 ? { ...item, archived: 123 } : item)),
    });
    assert.equal(schemaInvalid.valid, false);
    assert.match(schemaInvalid.error, /archived は真偽値である必要があります/);

    const archivedState = setGarmentArchived(rawClosetJson, 'S1', true);
    const archivedS1 = archivedState.items.find((i) => i.id === 'S1');
    const unchangedP1 = archivedState.items.find((i) => i.id === 'P1');

    assert.equal(archivedS1.archived, true);
    assert.equal(isGarmentActive(archivedS1), false);
    assert.equal(isGarmentActive(unchangedP1), true);
    assert.ok(archivedState.updatedAt);
    assert.equal(archivedS1.name, rawClosetJson.items[0].name);
    assert.deepEqual(archivedS1.officeRecommendIds, rawClosetJson.items[0].officeRecommendIds);
    assert.deepEqual(archivedS1.ngIds, rawClosetJson.items[0].ngIds);

    const restoredState = setGarmentArchived(archivedState, 'S1', false);
    const restoredS1 = restoredState.items.find((i) => i.id === 'S1');
    assert.equal(restoredS1.archived, undefined);
    assert.equal(isGarmentActive(restoredS1), true);
    assert.deepEqual(restoredS1, rawClosetJson.items[0]);

    const activePants = rawClosetJson.items.filter((i) => i.category === 'pants');
    const itemMapArchivedS1 = new Map();
    archivedState.items.forEach((item) => itemMapArchivedS1.set(item.id, item));
    const recsForArchivedShirt = calculateRecommendationsForShirt('S1', 'office', itemMapArchivedS1, activePants, [], new Set());
    assert.equal(recsForArchivedShirt.recommended.length, 0);
    assert.equal(recsForArchivedShirt.otherOk.length, 0);
    assert.equal(recsForArchivedShirt.ngList.length, 0);

    const stateWithArchivedP1 = setGarmentArchived(rawClosetJson, 'P1', true);
    const itemMapWithArchivedP1 = new Map();
    stateWithArchivedP1.items.forEach((item) => itemMapWithArchivedP1.set(item.id, item));
    const activeShirt = rawClosetJson.items.find((i) => i.id === 'S2');
    const allPantsIncludingArchived = stateWithArchivedP1.items.filter((i) => i.category === 'pants');
    const recsWithArchivedPants = calculateRecommendationsForShirt(
      activeShirt.id,
      'office',
      itemMapWithArchivedP1,
      allPantsIncludingArchived,
      [],
      new Set()
    );
    const allRecommendedPantsIds = [
      ...recsWithArchivedPants.recommended.map((r) => r.pants.id),
      ...recsWithArchivedPants.otherOk.map((r) => r.pants.id),
      ...recsWithArchivedPants.ngList.map((r) => r.pants.id),
    ];
    assert.ok(!allRecommendedPantsIds.includes('P1'));

    const rawShirts = rawClosetJson.items.filter((i) => i.category === 'shirt');
    const rawPants = rawClosetJson.items.filter((i) => i.category === 'pants');
    const rawItemMap = new Map();
    rawClosetJson.items.forEach((i) => rawItemMap.set(i.id, i));
    const statsOriginal = analyzeWardrobeStats(rawShirts, rawPants, rawItemMap, []);

    const stateWithArchivedS1andP1 = setGarmentArchived(stateWithArchivedP1, 'S1', true);
    const activeShirtsFiltered = stateWithArchivedS1andP1.items.filter((i) => i.category === 'shirt' && isGarmentActive(i));
    const activePantsFiltered = stateWithArchivedS1andP1.items.filter((i) => i.category === 'pants' && isGarmentActive(i));
    const activeItemMap = new Map();
    stateWithArchivedS1andP1.items.forEach((i) => activeItemMap.set(i.id, i));
    const statsArchived = analyzeWardrobeStats(activeShirtsFiltered, activePantsFiltered, activeItemMap, []);

    assert.equal(statsOriginal.shirtStats.length, 9);
    assert.equal(statsOriginal.pantsStats.length, 15);
    assert.equal(statsArchived.shirtStats.length, 8);
    assert.equal(statsArchived.pantsStats.length, 14);

    const stateWithArchivedS9 = setGarmentArchived(rawClosetJson, 'S9', true);
    const nextShirtId = getNextSequentialId(stateWithArchivedS9.items, 'shirt');
    assert.equal(nextShirtId, 'S10');

    const clientData = {
      items: archivedState.items,
      updatedAt: 20000,
    };
    const serverOlderResponse = {
      ok: true,
      wearHistory: [],
      wifeNgPairs: [],
      customClosetData: {
        items: rawClosetJson.items,
        updatedAt: 10000,
      },
    };
    const reconciledLocalWins = reconcileSyncResponse({
      serverResponse: serverOlderResponse,
      currentLocal: {
        wearHistory: [],
        wifeNgPairs: [],
        closetData: clientData,
        hasCustomData: true,
        tombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
      },
      sentTombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
      hasInFlightMutations: true,
      hasInFlightCustomDataChange: false,
      defaultClosetData: rawClosetJson,
    });
    assert.equal(reconciledLocalWins.closetData.items.find((i) => i.id === 'S1').archived, true);
  });

  test('TC 35: shirt outerwear classification, GAS 10-column history & rebuild integration', () => {
    const baseShirt1 = {
      id: 'S1',
      category: 'shirt',
      name: 'インディゴ無地長袖シャツ',
      color: '濃紺',
      imageUrl: '/images/S1.jpg',
      seasonSleeve: '長袖・通年',
      dressScore: 3.5,
      comfortScore: 3.5,
      officeRecommendIds: ['P1'],
      remoteRecommendIds: ['P1'],
      ngIds: [],
      ngReason: 'なし',
      notes: 'テストシャツ1',
    };

    const baseShirt2 = {
      id: 'S2',
      category: 'shirt',
      name: 'ウール混ジップアップカーディガン',
      color: 'チャコール',
      imageUrl: '/images/S2.jpg',
      seasonSleeve: '秋冬・長袖',
      dressScore: 4.0,
      comfortScore: 4.5,
      isOuterwear: true,
      officeRecommendIds: ['P1'],
      remoteRecommendIds: ['P1'],
      ngIds: [],
      ngReason: 'なし',
      notes: 'テスト羽織りカーディガン',
    };

    const basePants1 = {
      id: 'P1',
      category: 'pants',
      name: '黒テーパードスラックス',
      color: '黒',
      imageUrl: '/images/P1.jpg',
      seasonSleeve: '通年',
      dressScore: 4.5,
      comfortScore: 3.5,
      officeRecommendIds: ['S1', 'S2'],
      remoteRecommendIds: ['S1', 'S2'],
      ngIds: [],
      ngReason: 'なし',
      notes: 'テストスラックス',
    };

    const baseClosetData = {
      lastUpdated: '2026-11-04T00:00:00.000Z',
      items: [baseShirt1, baseShirt2, basePants1],
    };

    const updatedData1 = setShirtOuterwear(baseClosetData, 'S1', true);
    assert.equal(updatedData1.items.find((it) => it.id === 'S1').isOuterwear, true);

    const updatedData2 = setShirtOuterwear(updatedData1, 'S1', false);
    assert.equal(Boolean(updatedData2.items.find((it) => it.id === 'S1').isOuterwear), false);

    assert.equal(setShirtOuterwear(baseClosetData, 'P1', true), baseClosetData);
    assert.equal(setShirtOuterwear(baseClosetData, 'S999', true), baseClosetData);

    const invalidPantsRes = validateClosetDataSchema({
      lastUpdated: '2026-11-04T00:00:00.000Z',
      items: [{ ...basePants1, isOuterwear: true }],
    });
    assert.equal(invalidPantsRes.valid, false);

    const singlePantsRes = validateSingleClosetItem({ ...basePants1, isOuterwear: true }, baseClosetData);
    assert.equal(singlePantsRes.valid, true);
    assert.equal(singlePantsRes.item?.isOuterwear, undefined);

    const { context } = createGasEnvironment('test-token-outerwear');
    vm.runInContext('setupSpreadsheet()', context);

    const wearWithOuterwear = [
      {
        id: 'w_test_1',
        date: '2026-11-04',
        scene: 'office',
        shirtId: 'S1',
        pantsId: 'P1',
        timestamp: 1730678400000,
        outerwearId: 'S2',
      },
      {
        id: 'w_test_2',
        date: '2026-11-03',
        scene: 'remote',
        shirtId: 'S1',
        pantsId: 'P1',
        timestamp: 1730592000000,
      },
    ];

    const pushRes = JSON.parse(
      vm.runInContext(
        `doPost({
          postData: {
            contents: JSON.stringify({
              action: "push",
              token: "test-token-outerwear",
              wearHistory: ${JSON.stringify(wearWithOuterwear)},
              itemNamesMap: { S1: "シャツ1", S2: "羽織り2", P1: "パンツ1" }
            })
          }
        })`,
        context
      ).getContent()
    );
    assert.equal(pushRes.ok, true);

    const getRes = JSON.parse(
      vm.runInContext('doGet({ parameter: { token: "test-token-outerwear" } })', context).getContent()
    );
    assert.equal(getRes.ok, true);
    assert.equal(getRes.wearHistory.find((r) => r.id === 'w_test_1').outerwearId, 'S2');
    assert.equal(getRes.wearHistory.find((r) => r.id === 'w_test_2').outerwearId, undefined);

    const analyticsSheet = context.SpreadsheetApp.getActiveSpreadsheet().getSheetByName('analytics');
    assert.ok(analyticsSheet);
    const analyticsValues = analyticsSheet.getRange(2, 1, analyticsSheet.getLastRow() - 1, 7).getValues();
    const s2Row = analyticsValues.find((r) => r[0] === 'S2');
    assert.ok(s2Row);
    assert.equal(Number(s2Row[3]), 1);

    const legacySs = new MockSpreadsheet();
    const legacySheet = legacySs.insertSheet('wear_history');
    legacySheet.getRange(1, 1, 1, 8).setValues([
      ['ID', '日付', 'シーン', 'シャツID', 'シャツ名', 'パンツID', 'パンツ名', 'タイムスタンプ'],
    ]);
    legacySheet.getRange(2, 1, 1, 8).setValues([
      ['w_legacy_1', '2026-11-01', 'office', 'S1', 'シャツ1', 'P1', 'パンツ1', 1730419200000],
    ]);

    const legacyContext = vm.createContext({
      SpreadsheetApp: { getActiveSpreadsheet: () => legacySs },
      SHEET_NAMES: { WEAR_HISTORY: 'wear_history' },
      formatDateString: (d) => String(d),
    });
    vm.runInContext(getCodeGsContent(), legacyContext);
    const legacyHistory = vm.runInContext('readWearHistory(SpreadsheetApp.getActiveSpreadsheet())', legacyContext);
    assert.equal(legacyHistory.length, 1);
    assert.equal(legacyHistory[0].id, 'w_legacy_1');
    assert.equal(legacyHistory[0].shirtId, 'S1');
    assert.equal(legacyHistory[0].pantsId, 'P1');
    assert.equal(legacyHistory[0].outerwearId, undefined);

    const consultPrompt = buildShoppingConsultationPrompt({
      items: baseClosetData.items,
      wifeNgPairs: [],
      wearHistory: wearWithOuterwear,
      userMemo: 'テスト相談',
    });
    assert.ok(consultPrompt.includes('1枚もの1着 / 羽織り1着'));
    assert.ok(consultPrompt.includes('区分: 羽織り'));
    assert.ok(consultPrompt.includes('区分: 1枚もの'));

    const dupMergeData = {
      lastUpdated: '2026-11-04T00:00:00.000Z',
      items: [
        baseShirt1,
        baseShirt2,
        { ...baseShirt2, id: 'S3', name: '重複カーディガン' },
        basePants1,
      ],
    };
    const mergeExecRes = executeDuplicateMerge({
      closetData: dupMergeData,
      wearHistory: [
        {
          id: 'w_dup_1',
          date: '2026-11-04',
          scene: 'office',
          shirtId: 'S1',
          pantsId: 'P1',
          outerwearId: 'S3',
        },
      ],
      wifeNgPairs: [],
      selections: [
        {
          groupId: 'dup_shirt_S2_S3',
          category: 'shirt',
          survivorId: 'S2',
          removedIds: ['S3'],
          included: true,
        },
      ],
    });
    assert.equal(mergeExecRes.ok, true);
    assert.equal(mergeExecRes.wearHistory[0].outerwearId, 'S2');

    const rebuildDiffs = computeRebuildDiffs({
      currentItems: [baseShirt1],
      rebuildItems: [
        {
          id: 'S1',
          name: baseShirt1.name,
          color: baseShirt1.color,
          seasonSleeve: baseShirt1.seasonSleeve,
          dressScore: baseShirt1.dressScore,
          comfortScore: baseShirt1.comfortScore,
          isOuterwear: true,
          officeRecommendIds: baseShirt1.officeRecommendIds,
          remoteRecommendIds: baseShirt1.remoteRecommendIds,
          ngIds: baseShirt1.ngIds,
          ngReason: baseShirt1.ngReason,
          notes: baseShirt1.notes,
        },
      ],
    });
    assert.equal(rebuildDiffs.length, 1);
    assert.ok(rebuildDiffs[0].changedFields.includes('isOuterwear'));
    assert.equal(rebuildDiffs[0].defaultSelection.isOuterwear, true);

    const rebuildApplyRes = applyRebuildDiffs({
      closetData: { lastUpdated: '2026-11-04T00:00:00.000Z', items: [baseShirt1] },
      diffs: rebuildDiffs,
      fieldSelections: { S1: { ...rebuildDiffs[0].defaultSelection, isOuterwear: true } },
    });
    assert.equal(rebuildApplyRes.valid, true);
    assert.equal(rebuildApplyRes.data.items[0].isOuterwear, true);
  });

  test('TC 36: closet gallery domain logic & centralized filter definitions', () => {
    const testItems = [
      { id: 'S10', category: 'shirt', name: '白オックスフォードシャツ', isOuterwear: false, archived: false },
      { id: 'S2', category: 'shirt', name: 'ジップアップニットカーディガン', isOuterwear: true, archived: false },
      { id: 'S1', category: 'shirt', name: 'ブルー半袖Tシャツ', isOuterwear: false, archived: true },
      { id: 'P15', category: 'pants', name: 'ベージュチノパン', archived: false },
      { id: 'P2', category: 'pants', name: '黒イージーパンツ', archived: true },
      { id: 'P1', category: 'pants', name: '濃紺スラックス', archived: false },
    ];

    assert.deepEqual(
      filterAndSortGalleryItems(testItems, 'all', false).map((it) => it.id),
      ['S2', 'S10', 'P1', 'P15']
    );
    assert.deepEqual(
      filterAndSortGalleryItems(testItems, 'all', true).map((it) => it.id),
      ['S1', 'S2', 'S10', 'P1', 'P2', 'P15']
    );
    assert.deepEqual(
      filterAndSortGalleryItems(testItems, 'shirt', false).map((it) => it.id),
      ['S10']
    );
    assert.deepEqual(
      filterAndSortGalleryItems(testItems, 'shirt', true).map((it) => it.id),
      ['S1', 'S10']
    );
    assert.deepEqual(
      filterAndSortGalleryItems(testItems, 'outerwear', false).map((it) => it.id),
      ['S2']
    );
    assert.deepEqual(
      filterAndSortGalleryItems(testItems, 'pants', false).map((it) => it.id),
      ['P1', 'P15']
    );
    assert.deepEqual(
      filterAndSortGalleryItems(testItems, 'pants', true).map((it) => it.id),
      ['P1', 'P2', 'P15']
    );

    const wearMap = computeWearCountMap([
      { shirtId: 'S10', pantsId: 'P1', outerwearId: 'S2' },
      { shirtId: 'S10', pantsId: 'P1' },
      { shirtId: 'S2', pantsId: 'P15', outerwearId: 'S2' },
      { shirtId: 'S1', pantsId: 'P1', outerwearId: 'S2' },
    ]);
    assert.equal(wearMap.get('S10'), 2);
    assert.equal(wearMap.get('S1'), 1);
    assert.equal(wearMap.get('S2'), 3);
    assert.equal(wearMap.get('P1'), 3);
    assert.equal(wearMap.get('P15'), 1);
    assert.equal(wearMap.get('P99'), undefined);

    const prevItems = [{ id: 'S1' }, { id: 'S2' }, { id: 'S10' }];
    assert.equal(resolveNextGalleryViewerItemId('S2', prevItems, prevItems), 'S2');
    assert.equal(resolveNextGalleryViewerItemId('S2', prevItems, [{ id: 'S1' }, { id: 'S10' }]), 'S10');
    assert.equal(resolveNextGalleryViewerItemId('S10', prevItems, [{ id: 'S1' }, { id: 'S2' }]), 'S2');
    assert.equal(resolveNextGalleryViewerItemId('S1', [{ id: 'S1' }], []), null);

    assert.deepEqual(SHIRT_CATEGORY_FILTER_OPTIONS, [
      { id: 'all', label: 'すべて' },
      { id: 'single', label: '👔 1枚もの' },
      { id: 'outerwear', label: '🧥 羽織り' },
    ]);
    assert.deepEqual(GALLERY_CATEGORY_FILTER_OPTIONS, [
      { id: 'all', label: 'すべて' },
      { id: 'shirt', label: '👔 1枚もの' },
      { id: 'outerwear', label: '🧥 羽織り' },
      { id: 'pants', label: '👖 パンツ' },
    ]);
    assert.deepEqual(MATRIX_CATEGORY_FILTER_OPTIONS, [
      { id: 'all', label: 'すべて' },
      { id: 'single_shirt', label: '👔 1枚もの' },
      { id: 'outerwear', label: '🧥 羽織り' },
    ]);
    assert.deepEqual(MATRIX_ANALYSIS_FILTER_OPTIONS, [
      { id: 'warning', label: '⚠️ 要注意のみ' },
      { id: 'office', label: '🏢 出社対応のみ' },
      { id: 'long', label: '長袖のみ' },
      { id: 'short', label: '☀️ 七分袖・半袖のみ' },
    ]);
  });

  test('Today top recommendation, scene binary partitioning & sleeve filtering', () => {
    const testShirts = [
      {
        id: 'S1',
        category: 'shirt',
        name: '濃インディゴ無地長袖シャツ',
        seasonSleeve: '長袖・通年',
        dressScore: 3.5,
        comfortScore: 4.0,
        officeRecommendIds: ['P3'],
        remoteRecommendIds: ['P3'],
        ngIds: [],
        ngReason: '',
        notes: '',
      },
      {
        id: 'S2',
        category: 'shirt',
        name: '白無地長袖シャツ',
        seasonSleeve: '長袖・通年',
        dressScore: 4.5,
        comfortScore: 5.0,
        officeRecommendIds: ['P3', 'P8'],
        remoteRecommendIds: ['P3'],
        ngIds: [],
        ngReason: '',
        notes: '',
      },
      {
        id: 'S3',
        category: 'shirt',
        name: 'サックスシャンブレー長袖シャツ',
        seasonSleeve: '長袖・通年',
        dressScore: 3.0,
        comfortScore: 4.0,
        officeRecommendIds: ['P3'],
        remoteRecommendIds: ['P3'],
        ngIds: [],
        ngReason: '',
        notes: '',
      },
      {
        id: 'S4',
        category: 'shirt',
        name: '白無地半袖シャツ',
        seasonSleeve: '春夏・半袖',
        dressScore: 4.0,
        comfortScore: 5.0,
        officeRecommendIds: ['P3'],
        remoteRecommendIds: ['P3'],
        ngIds: [],
        ngReason: '',
        notes: '',
      },
      {
        id: 'S5',
        category: 'shirt',
        name: 'ネイビージップカーディガン',
        seasonSleeve: '長袖・通年',
        isOuterwear: true,
        dressScore: 3.5,
        comfortScore: 4.5,
        officeRecommendIds: ['P3'],
        remoteRecommendIds: ['P3'],
        ngIds: [],
        ngReason: '',
        notes: '',
      },
      {
        id: 'S6',
        category: 'shirt',
        name: '休眠長袖シャツ',
        seasonSleeve: '長袖・通年',
        archived: true,
        dressScore: 3.0,
        comfortScore: 3.0,
        officeRecommendIds: ['P3'],
        remoteRecommendIds: ['P3'],
        ngIds: [],
        ngReason: '',
        notes: '',
      },
      {
        id: 'S7',
        category: 'shirt',
        name: '黒クルーネック長袖Tシャツ',
        seasonSleeve: '長袖・通年',
        dressScore: 2.5,
        comfortScore: 4.5,
        officeRecommendIds: [],
        remoteRecommendIds: ['P3'],
        ngIds: [],
        ngReason: '',
        notes: '',
      },
      {
        id: 'S8',
        category: 'shirt',
        name: 'グレースウェットプルオーバー',
        seasonSleeve: '長袖・通年',
        dressScore: 2.0,
        comfortScore: 5.0,
        officeRecommendIds: [],
        remoteRecommendIds: ['P3'],
        ngIds: [],
        ngReason: '',
        notes: '',
      },
    ];

    assert.equal(isShirtMatchingSleeveCategory(testShirts[0], 'long'), true);
    assert.equal(isShirtMatchingSleeveCategory(testShirts[0], 'seven'), true);
    assert.equal(isShirtMatchingSleeveCategory(testShirts[0], 'short'), false);

    assert.equal(isShirtMatchingSleeveCategory(testShirts[3], 'short'), true);
    assert.equal(isShirtMatchingSleeveCategory(testShirts[3], 'seven'), false);
    assert.equal(isShirtMatchingSleeveCategory(testShirts[3], 'long'), false);

    const collaredShirtNames = [
      'サックスブルー ロンドンストライプシャツ',
      'ホワイト オックスフォードBDシャツ',
      '鹿の子ポロシャツ',
      'リネンブラウス',
      'シャンブレーBD',
      'ブロード無地シャツ',
    ];
    for (const name of collaredShirtNames) {
      const item = { id: 'T_test', category: 'shirt', name };
      assert.equal(isCollaredShirtTop(item), true);
      assert.equal(isTopMatchingScene(item, 'office'), true);
      assert.equal(isTopMatchingScene(item, 'remote'), false);
    }

    const nonShirtNames = [
      '白 クルーネック Tシャツ',
      '白無地 Ｔシャツ',
      'ヘビーウェイト ロンT',
      '黒 カットソー',
      'グレー クルーネック スウェット',
      'スウェットシャツ',
      'ミラノリブ ニット',
      'タートルネック セーター',
      'ジップパーカー',
      'フリース プルオーバー',
      'ヘンリーネック長袖',
      '黒 クルーネック',
    ];
    for (const name of nonShirtNames) {
      const item = { id: 'T_test', category: 'shirt', name };
      assert.equal(isCollaredShirtTop(item), false);
      assert.equal(isTopMatchingScene(item, 'office'), false);
      assert.equal(isTopMatchingScene(item, 'remote'), true);
    }

    const resOffice = selectRecommendedShirtsForToday({
      shirts: testShirts,
      sleeveCategory: 'long',
      scene: 'office',
      wearHistory: [],
      todayStr: '2026-11-07',
    });

    assert.ok(!resOffice.matchingShirts.some((s) => s.id === 'S6'));
    assert.ok(!resOffice.recommendedShirts.some((s) => s.id === 'S6'));
    assert.ok(!resOffice.recommendedShirts.some((s) => s.id === 'S4'));
    assert.ok(resOffice.matchingShirts.some((s) => s.id === 'S5'));
    assert.ok(!resOffice.recommendedShirts.some((s) => s.id === 'S5'));
    assert.ok(resOffice.recommendedShirts.every((s) => isCollaredShirtTop(s)));
    assert.ok(!resOffice.recommendedShirts.some((s) => s.id === 'S7' || s.id === 'S8'));
    assert.ok(!resOffice.scoredCandidates.some((c) => c.shirt.id === 'S7' || c.shirt.id === 'S8'));
    assert.ok(resOffice.recommendedShirts.length <= 3);

    const resRemote = selectRecommendedShirtsForToday({
      shirts: testShirts,
      sleeveCategory: 'long',
      scene: 'remote',
      wearHistory: [],
      todayStr: '2026-11-07',
    });

    assert.ok(resRemote.recommendedShirts.every((s) => !isCollaredShirtTop(s)));
    assert.ok(resRemote.recommendedShirts.some((s) => s.id === 'S7'));
    assert.ok(resRemote.recommendedShirts.some((s) => s.id === 'S8'));
    assert.ok(!resRemote.recommendedShirts.some((s) => s.id === 'S1' || s.id === 'S2' || s.id === 'S3'));

    const lonelyShirt = [
      {
        id: 'S20',
        category: 'shirt',
        name: '推奨パンツなし長袖シャツ',
        seasonSleeve: '長袖・通年',
        dressScore: 4.0,
        comfortScore: 4.0,
        officeRecommendIds: [],
        remoteRecommendIds: [],
        ngIds: [],
        ngReason: '',
        notes: '',
      },
    ];
    const resLonely = selectRecommendedShirtsForToday({
      shirts: lonelyShirt,
      sleeveCategory: 'long',
      scene: 'office',
      wearHistory: [],
      todayStr: '2026-11-07',
    });
    assert.equal(resLonely.recommendedShirts.length, 1);
    assert.equal(resLonely.recommendedShirts[0].id, 'S20');

    const wearHistory = [
      { id: 'w1', date: '2026-11-06', shirtId: 'S2', pantsId: 'P3', scene: 'office', timestamp: 1 },
      { id: 'w2', date: '2026-11-04', shirtId: 'S1', pantsId: 'P3', scene: 'office', timestamp: 2 },
    ];
    const resHistory = selectRecommendedShirtsForToday({
      shirts: testShirts,
      sleeveCategory: 'long',
      scene: 'office',
      wearHistory,
      todayStr: '2026-11-07',
    });

    const scoredS1 = resHistory.scoredCandidates.find((c) => c.shirt.id === 'S1');
    const scoredS2 = resHistory.scoredCandidates.find((c) => c.shirt.id === 'S2');
    const scoredS3 = resHistory.scoredCandidates.find((c) => c.shirt.id === 'S3');

    assert.equal(scoredS2.coolingTier, 2);
    assert.equal(scoredS1.coolingTier, 1);
    assert.equal(scoredS3.coolingTier, 0);

    const recIds = resHistory.recommendedShirts.map((s) => s.id);
    assert.equal(recIds[0], 'S3');
    assert.equal(recIds[recIds.length - 1], 'S2');
  });

  test('TC 40: TodayView outerwear UX domain helpers', () => {
    const singleOffice = {
      id: 'S1',
      category: 'shirt',
      name: '濃紺長袖シャツ',
      imageUrl: '/images/S1.jpg',
      seasonSleeve: '長袖・通年',
      dressScore: 4.0,
      comfortScore: 3.5,
      officeRecommendIds: ['P3'],
      remoteRecommendIds: ['P3'],
      ngIds: [],
      ngReason: '',
      notes: '',
      isOuterwear: false,
    };
    const singleRemote = {
      id: 'S2',
      category: 'shirt',
      name: '白無地長袖Tシャツ',
      imageUrl: '/images/S2.jpg',
      seasonSleeve: '長袖・通年',
      dressScore: 2.5,
      comfortScore: 4.5,
      officeRecommendIds: [],
      remoteRecommendIds: ['P2'],
      ngIds: [],
      ngReason: '',
      notes: '',
      isOuterwear: false,
    };
    const outerS12 = {
      id: 'S12',
      category: 'shirt',
      name: 'グレーパーカー',
      imageUrl: '/images/S12.jpg',
      seasonSleeve: '長袖・春秋',
      dressScore: 2.5,
      comfortScore: 4.5,
      officeRecommendIds: [],
      remoteRecommendIds: ['P2'],
      ngIds: [],
      ngReason: '',
      notes: '',
      isOuterwear: true,
    };
    const outerS10 = {
      id: 'S10',
      category: 'shirt',
      name: '濃紺カーディガン',
      imageUrl: '/images/S10.jpg',
      seasonSleeve: '長袖・秋冬',
      dressScore: 3.5,
      comfortScore: 4.0,
      officeRecommendIds: ['P3'],
      remoteRecommendIds: ['P2'],
      ngIds: [],
      ngReason: '',
      notes: '',
      isOuterwear: true,
    };
    const outerS11Archived = {
      id: 'S11',
      category: 'shirt',
      name: '片付けた羽織り',
      imageUrl: '/images/S11.jpg',
      seasonSleeve: '長袖・冬',
      dressScore: 3.0,
      comfortScore: 4.0,
      officeRecommendIds: [],
      remoteRecommendIds: [],
      ngIds: [],
      ngReason: '',
      notes: '',
      isOuterwear: true,
      archived: true,
    };
    const outerShort = {
      id: 'S13',
      category: 'shirt',
      name: '薄手半袖カーデ',
      imageUrl: '/images/S13.jpg',
      seasonSleeve: '春夏・半袖',
      dressScore: 3.0,
      comfortScore: 4.0,
      officeRecommendIds: [],
      remoteRecommendIds: [],
      ngIds: [],
      ngReason: '',
      notes: '',
      isOuterwear: true,
    };

    const testShirts = [singleOffice, singleRemote, outerS12, outerS10, outerS11Archived, outerShort];

    assert.deepEqual(
      getAvailableOuterwearsForTop(testShirts, 'S1').map((s) => s.id),
      ['S10', 'S12', 'S13']
    );
    assert.deepEqual(
      getAvailableOuterwearsForTop(testShirts, 'S10').map((s) => s.id),
      ['S12', 'S13']
    );

    const historyWithYesterday = [
      { id: 'w1', date: '2026-12-08', shirtId: 'S1', pantsId: 'P3', outerwearId: 'S10', scene: 'office', timestamp: 100 },
      { id: 'w2', date: '2026-12-06', shirtId: 'S2', pantsId: 'P2', outerwearId: 'S12', scene: 'remote', timestamp: 90 },
    ];
    const yestIds = getYesterdayWornOuterwearIds(historyWithYesterday, '2026-12-09');
    assert.equal(yestIds.has('S10'), true);
    assert.equal(yestIds.has('S12'), false);

    const fallbackIds = getYesterdayWornOuterwearIds(
      [{ id: 'w3', date: '2026-12-07', shirtId: 'S12', pantsId: 'P2', scene: 'remote', timestamp: 80 }],
      '2026-12-09'
    );
    assert.equal(fallbackIds.has('S12'), true);

    assert.equal(
      shouldAutoOpenOuterwearPicker({
        sleeveCategory: 'long',
        selectedShirt: singleOffice,
        currentOuterwearId: undefined,
        availableOuterwearCount: 2,
        isSameShirtAsToday: false,
      }),
      true
    );
    assert.equal(
      shouldAutoOpenOuterwearPicker({
        sleeveCategory: 'seven',
        selectedShirt: singleOffice,
        currentOuterwearId: undefined,
        availableOuterwearCount: 2,
        isSameShirtAsToday: false,
      }),
      false
    );
    assert.equal(
      shouldAutoOpenOuterwearPicker({
        sleeveCategory: 'long',
        selectedShirt: outerS10,
        currentOuterwearId: undefined,
        availableOuterwearCount: 2,
        isSameShirtAsToday: false,
      }),
      false
    );
    assert.equal(
      shouldAutoOpenOuterwearPicker({
        sleeveCategory: 'long',
        selectedShirt: singleOffice,
        currentOuterwearId: undefined,
        availableOuterwearCount: 2,
        isSameShirtAsToday: true,
      }),
      false
    );
    assert.equal(
      shouldAutoOpenOuterwearPicker({
        sleeveCategory: 'long',
        selectedShirt: singleOffice,
        currentOuterwearId: 'S10',
        availableOuterwearCount: 2,
        isSameShirtAsToday: false,
      }),
      false
    );
    assert.equal(
      shouldAutoOpenOuterwearPicker({
        sleeveCategory: 'long',
        selectedShirt: singleOffice,
        currentOuterwearId: undefined,
        availableOuterwearCount: 0,
        isSameShirtAsToday: false,
      }),
      false
    );

    const resOfficeLong = resolveTodayTopSelection({
      shirts: testShirts,
      scene: 'office',
      sleeveCategory: 'long',
      wearHistory: [],
      currentSelectedId: 'S10',
      todayStr: '2026-12-09',
    });
    assert.deepEqual(resOfficeLong.recommendedShirts.map((s) => s.id), ['S1']);
    assert.deepEqual(resOfficeLong.matchingOuterwearShirts.map((s) => s.id), ['S10', 'S12']);
    assert.deepEqual(resOfficeLong.hiddenOuterwearShirts.map((s) => s.id), ['S13']);
    assert.equal(resOfficeLong.nextSelectedShirtId, 'S10');

    const resRemoteLong = resolveTodayTopSelection({
      shirts: testShirts,
      scene: 'remote',
      sleeveCategory: 'long',
      wearHistory: [],
      currentSelectedId: 'S10',
      todayStr: '2026-12-09',
    });
    assert.equal(resRemoteLong.nextSelectedShirtId, 'S10');

    const resRemoteShort = resolveTodayTopSelection({
      shirts: testShirts,
      scene: 'remote',
      sleeveCategory: 'short',
      wearHistory: [],
      currentSelectedId: 'S10',
      todayStr: '2026-12-09',
    });
    assert.equal(resRemoteShort.nextSelectedShirtId, 'S13');
  });

  test('getAffinityReason generalizes by garment color and scores without hardcoded IDs', () => {
    const newWhiteShirt = {
      id: 'S99',
      category: 'shirt',
      name: '新規白ブロードシャツ',
      imageUrl: '/images/S99.jpg',
      seasonSleeve: '長袖・通年',
      dressScore: 4.0,
      comfortScore: 4.0,
      officeRecommendIds: [],
      remoteRecommendIds: [],
      ngIds: [],
      ngReason: 'なし',
      notes: '',
      color: '白',
    };
    const newNavySlacks = {
      id: 'P99',
      category: 'pants',
      name: '新規濃紺ウールスラックス',
      imageUrl: '/images/P99.jpg',
      seasonSleeve: '通年',
      dressScore: 4.0,
      comfortScore: 3.5,
      officeRecommendIds: [],
      remoteRecommendIds: [],
      ngIds: [],
      ngReason: 'なし',
      notes: '',
      color: '濃紺',
    };
    const newSaxShirt = {
      ...newWhiteShirt,
      id: 'S98',
      name: '新規サックスシャツ',
      color: '淡青',
    };
    const newGreigeChino = {
      ...newNavySlacks,
      id: 'P98',
      name: '新規グレージュチノ',
      dressScore: 3.5,
      comfortScore: 4.5,
      color: 'グレージュ',
    };

    assert.ok(getAffinityReason(newWhiteShirt, newNavySlacks, 'office').includes('清潔な白シャツ'));
    assert.ok(getAffinityReason(newSaxShirt, newNavySlacks, 'office').includes('濃紺スラックス'));
    assert.ok(getAffinityReason(newSaxShirt, newGreigeChino, 'office').includes('寒色シャツと美しく調和'));
    assert.ok(getAffinityReason(newSaxShirt, newGreigeChino, 'remote').includes('快適度 4.5'));
  });

  test('Shared wear rotation scoring across pants, outerwear-first flow, and Step 3 outerwear picker', () => {
    const shirtWhite = {
      id: 'S1',
      category: 'shirt',
      name: '白無地長袖シャツ',
      color: '白',
      imageUrl: '/images/S1.jpg',
      seasonSleeve: '長袖・通年',
      dressScore: 4.0,
      comfortScore: 4.5,
      officeRecommendIds: ['P1', 'P2'],
      remoteRecommendIds: ['P1'],
      ngIds: [],
      ngReason: 'なし',
      notes: '',
      isOuterwear: false,
    };
    const shirtNavy = {
      id: 'S2',
      category: 'shirt',
      name: '濃紺無地長袖シャツ',
      color: '濃紺',
      imageUrl: '/images/S2.jpg',
      seasonSleeve: '長袖・通年',
      dressScore: 4.0,
      comfortScore: 4.0,
      officeRecommendIds: ['P2'],
      remoteRecommendIds: ['P2'],
      ngIds: ['P1'],
      ngReason: '上下濃紺で作業着見えするため',
      notes: '',
      isOuterwear: false,
    };
    const teeRemote = {
      id: 'S3',
      category: 'shirt',
      name: '白無地長袖Tシャツ',
      color: '白',
      imageUrl: '/images/S3.jpg',
      seasonSleeve: '長袖・通年',
      dressScore: 2.5,
      comfortScore: 5.0,
      officeRecommendIds: [],
      remoteRecommendIds: ['P3'],
      ngIds: [],
      ngReason: 'なし',
      notes: '',
      isOuterwear: false,
    };

    const outerNavy = {
      id: 'S10',
      category: 'shirt',
      name: '濃紺ウールカーディガン',
      color: '濃紺',
      imageUrl: '/images/S10.jpg',
      seasonSleeve: '長袖・秋冬',
      dressScore: 4.0,
      comfortScore: 4.0,
      officeRecommendIds: ['P2'],
      remoteRecommendIds: ['P2', 'P3'],
      ngIds: ['P1'],
      ngReason: '上下濃紺のためNG',
      notes: '',
      isOuterwear: true,
    };
    const outerCharcoal = {
      id: 'S11',
      category: 'shirt',
      name: 'チャコールジップカーディガン',
      color: 'チャコール',
      imageUrl: '/images/S11.jpg',
      seasonSleeve: '長袖・秋冬',
      dressScore: 3.5,
      comfortScore: 4.5,
      officeRecommendIds: ['P1', 'P2'],
      remoteRecommendIds: ['P1', 'P3'],
      ngIds: [],
      ngReason: 'なし',
      notes: '',
      isOuterwear: true,
    };
    const outerHoodie = {
      id: 'S12',
      category: 'shirt',
      name: 'グレー裏毛ジップパーカー',
      color: 'ライトグレー',
      imageUrl: '/images/S12.jpg',
      seasonSleeve: '長袖・春秋',
      dressScore: 2.0,
      comfortScore: 5.0,
      officeRecommendIds: [],
      remoteRecommendIds: ['P3'],
      ngIds: [],
      ngReason: 'なし',
      notes: '',
      isOuterwear: true,
    };
    const outerSummer = {
      id: 'S13',
      category: 'shirt',
      name: '薄手半袖リネンカーディガン',
      color: 'ベージュ',
      imageUrl: '/images/S13.jpg',
      seasonSleeve: '春夏・半袖',
      dressScore: 3.0,
      comfortScore: 4.5,
      officeRecommendIds: ['P1'],
      remoteRecommendIds: ['P1'],
      ngIds: [],
      ngReason: 'なし',
      notes: '',
      isOuterwear: true,
    };

    const pantsNavy = {
      id: 'P1',
      category: 'pants',
      name: '濃紺テーパードスラックス',
      color: '濃紺',
      imageUrl: '/images/P1.jpg',
      seasonSleeve: '通年',
      dressScore: 4.5,
      comfortScore: 3.5,
      officeRecommendIds: ['S1', 'S11'],
      remoteRecommendIds: ['S1', 'S11'],
      ngIds: ['S2', 'S10'],
      ngReason: '上下濃紺のためNG',
      notes: '',
    };
    const pantsGreige = {
      id: 'P2',
      category: 'pants',
      name: 'グレージュチノトラウザー',
      color: 'グレージュ',
      imageUrl: '/images/P2.jpg',
      seasonSleeve: '通年',
      dressScore: 4.0,
      comfortScore: 4.0,
      officeRecommendIds: ['S1', 'S2', 'S10', 'S11'],
      remoteRecommendIds: ['S1', 'S2', 'S10', 'S11'],
      ngIds: [],
      ngReason: 'なし',
      notes: '',
    };
    const pantsSweat = {
      id: 'P3',
      category: 'pants',
      name: '黒スウェットパンツ',
      color: '黒',
      imageUrl: '/images/P3.jpg',
      seasonSleeve: '通年',
      dressScore: 2.0,
      comfortScore: 5.0,
      officeRecommendIds: [],
      remoteRecommendIds: ['S3', 'S10', 'S12'],
      ngIds: [],
      ngReason: 'なし',
      notes: '',
    };

    const allShirts = [shirtWhite, shirtNavy, teeRemote, outerNavy, outerCharcoal, outerHoodie, outerSummer];
    const allPants = [pantsNavy, pantsGreige, pantsSweat];
    const itemMap = new Map([...allShirts, ...allPants].map((i) => [i.id, i]));

    // 1. Shared rotation metrics (shirt & outerwear count both shirtId and outerwearId; pants counts pantsId)
    const todayStr = '2026-12-16';
    const sampleHistory = [
      { id: 'w1', date: '2026-12-15', shirtId: 'S1', pantsId: 'P1', outerwearId: 'S10', scene: 'office', timestamp: 10 },
      { id: 'w2', date: '2026-12-13', shirtId: 'S2', pantsId: 'P2', outerwearId: 'S11', scene: 'office', timestamp: 9 },
      { id: 'w3', date: '2026-12-10', shirtId: 'S1', pantsId: 'P1', scene: 'office', timestamp: 8 },
    ];
    const p1Rot = computeWearRotationMetrics({ itemId: 'P1', category: 'pants', wearHistory: sampleHistory, todayStr });
    const p2Rot = computeWearRotationMetrics({ itemId: 'P2', category: 'pants', wearHistory: sampleHistory, todayStr });
    const p3Rot = computeWearRotationMetrics({ itemId: 'P3', category: 'pants', wearHistory: sampleHistory, todayStr });
    assert.equal(p1Rot.coolingTier, 2);
    assert.equal(p2Rot.coolingTier, 1);
    assert.equal(p3Rot.coolingTier, 0);
    assert.ok(p3Rot.rotationScore > p2Rot.rotationScore);

    const s10Rot = computeWearRotationMetrics({ itemId: 'S10', category: 'shirt', wearHistory: sampleHistory, todayStr });
    assert.equal(s10Rot.coolingTier, 2);
    assert.equal(s10Rot.totalWearCount, 1);

    // 2. Normal top->pants recommendation applies wear rotation within same compatibility tier
    // S1 recommends both P1 (dress 4.5) and P2 (dress 4.0). Without history P1 beats P2; if P1 was worn twice recently (3+ days ago, so not coolingTier 2) and P2 never worn, P2 ranks #1!
    const rotationHistory = [
      { id: 'r1', date: '2026-12-10', shirtId: 'S2', pantsId: 'P1', scene: 'office', timestamp: 1 },
      { id: 'r2', date: '2026-12-06', shirtId: 'S2', pantsId: 'P1', scene: 'office', timestamp: 2 },
    ];
    const s1RecsWithRotation = calculateRecommendationsForShirt(
      'S1',
      'office',
      itemMap,
      allPants,
      [],
      new Set(),
      rotationHistory,
      todayStr
    );
    assert.equal(s1RecsWithRotation.recommended[0].pants.id, 'P2');
    assert.equal(s1RecsWithRotation.recommended[1].pants.id, 'P1');
    assert.ok(s1RecsWithRotation.ngList.some((n) => n.pants.id === 'P3')); // office dressScore < 3.0 still excluded

    // 3. 3-piece outfit pants recommendations: excludes NG from either top or outerwear, keeps both-recommended above single-recommended
    const outfitRecs = calculateRecommendationsForOutfit({
      shirtId: 'S1',
      outerwearId: 'S10', // S10 has ngIds: ['P1']
      scene: 'office',
      itemMap,
      pants: allPants,
      wifeNgPairs: [],
      yesterdayWornPantsIds: new Set(),
      wearHistory: [],
      todayStr,
    });
    assert.deepEqual(outfitRecs.recommended.map((r) => r.pants.id), ['P2']);
    const p1NgEntry = outfitRecs.ngList.find((n) => n.pants.id === 'P1');
    assert.ok(p1NgEntry);
    assert.equal(p1NgEntry.ngSource, 'outerwear');

    // Wife NG on outerwear excludes P2 as well
    const outfitWithWifeNg = calculateRecommendationsForOutfit({
      shirtId: 'S1',
      outerwearId: 'S10',
      scene: 'office',
      itemMap,
      pants: allPants,
      wifeNgPairs: [{ shirtId: 'S10', pantsId: 'P2', reason: '奥様NG指定', createdAt: '2026-12-16' }],
      yesterdayWornPantsIds: new Set(),
      wearHistory: [],
      todayStr,
    });
    const p2WifeNg = outfitWithWifeNg.ngList.find((n) => n.pants.id === 'P2');
    assert.ok(p2WifeNg);
    assert.equal(p2WifeNg.isWifeNg, true);
    assert.equal(p2WifeNg.outerwearIsWifeNg, true);
    assert.equal(p2WifeNg.shirtIsWifeNg, false);

    // 4. Outerwear-first Step 1: prioritizes scene-fit & unworn outerwear, excludes summer short-sleeve from long
    const outerStep1Office = resolveTodayOuterwearSelection({
      shirts: allShirts,
      pants: allPants,
      scene: 'office',
      sleeveCategory: 'long',
      wearHistory: [
        { id: 'oh1', date: '2026-12-15', shirtId: 'S1', pantsId: 'P2', outerwearId: 'S10', scene: 'office', timestamp: 1 },
      ],
      wifeNgPairs: [],
      todayStr,
    });
    assert.ok(!outerStep1Office.matchingOuterwears.some((o) => o.id === 'S13'));
    assert.ok(outerStep1Office.hiddenOuterwears.some((o) => o.id === 'S13'));
    assert.deepEqual(
      outerStep1Office.recommendedOuterwears.map((o) => o.id),
      ['S11', 'S10', 'S12']
    ); // S11 (office-fit, unworn) > S10 (office-fit, worn yesterday) > S12 (dressScore 2.0 < 3.0)

    // 5. Outerwear-first Step 2a: avoids dead-end top+outerwear pairs and applies layering harmony + rotation
    // If S10 (only valid office pants = P2) is chosen, and S2 is worn with P2 Wife NG? Wait: if P2 is Wife NG with S2, S2 has NO common valid office pants with S10 (because P1 is NG with S10 & S2, P3 is sweat)!
    const topsForS10 = selectRecommendedTopsForOuterwear({
      outerwear: outerNavy,
      shirts: allShirts,
      pants: allPants,
      scene: 'office',
      sleeveCategory: 'long',
      wearHistory: [],
      wifeNgPairs: [{ shirtId: 'S2', pantsId: 'P2', reason: '奥様NG指定', createdAt: '2026-12-16' }],
      todayStr,
    });
    assert.deepEqual(topsForS10.recommendedTops.map((t) => t.id), ['S1']); // S2 has 0 common valid pants, excluded from recommendedTops
    assert.ok(!topsForS10.recommendedTops.some((t) => t.id === 'S3')); // remote-only tee excluded in office
    assert.ok(getLayeringHarmonyAdjustment(outerNavy, shirtWhite) > getLayeringHarmonyAdjustment(outerNavy, shirtNavy));

    // 5b. Review fix #1: Top × Outerwear NG (ngIds / wifeNgPairs) is excluded from recommendations & isolated in Step 3 picker
    const shirtWithOuterNg = { ...shirtWhite, ngIds: ['S11'], ngReason: '白シャツ×チャコール羽織りの重ね着NG' };
    const outerMapWithShirtNg = new Map([
      ...allShirts.map((s) => [s.id, s.id === 'S1' ? shirtWithOuterNg : s]),
      ...allPants.map((p) => [p.id, p]),
    ]);
    const topsForS11WithNg = selectRecommendedTopsForOuterwear({
      outerwear: outerCharcoal,
      shirts: [shirtWithOuterNg, shirtNavy, teeRemote],
      pants: allPants,
      scene: 'office',
      sleeveCategory: 'long',
      wearHistory: [],
      wifeNgPairs: [],
      todayStr,
    });
    assert.ok(!topsForS11WithNg.recommendedTops.some((t) => t.id === 'S1'));
    assert.ok(!topsForS11WithNg.matchingTops.some((t) => t.id === 'S1'));
    assert.equal(topsForS11WithNg.nextSelectedTopId, 'S2');

    // Also test Wife NG between top & outerwear
    const topsForS11WifeNg = selectRecommendedTopsForOuterwear({
      outerwear: outerCharcoal,
      shirts: allShirts,
      pants: allPants,
      scene: 'office',
      sleeveCategory: 'long',
      wearHistory: [],
      wifeNgPairs: [{ shirtId: 'S1', pantsId: 'S11', reason: '奥様NG指定', createdAt: '2026-12-16' }],
      todayStr,
    });
    assert.ok(!topsForS11WifeNg.recommendedTops.some((t) => t.id === 'S1'));
    assert.equal(topsForS11WifeNg.nextSelectedTopId, 'S2');

    // Step 3 picker isolates outerwear that is NG with baseShirt
    const pickerShirtNg = recommendOuterwearsForOutfit({
      baseShirt: shirtWithOuterNg,
      basePants: pantsGreige, // P2 is valid with both S10 and S11, but S11 is NG with S1
      scene: 'office',
      sleeveCategory: 'long',
      availableOuterwears: [outerNavy, outerCharcoal],
      itemMap: outerMapWithShirtNg,
      wifeNgPairs: [],
      wearHistory: [],
      todayStr,
    });
    assert.deepEqual(pickerShirtNg.recommended.map((r) => r.outerwear.id), ['S10']);
    assert.deepEqual(pickerShirtNg.ngList.map((n) => n.outerwear.id), ['S11']);
    assert.ok(pickerShirtNg.ngList[0].reason.includes('トップス'));

    // 5c. Review fix #2: Tops & outerwears with zero valid pants are excluded from recommended & initial selection
    const deadEndOfficeTopRes = resolveTodayTopSelection({
      shirts: [shirtNavy, shirtWhite],
      pants: allPants,
      scene: 'office',
      sleeveCategory: 'long',
      wearHistory: [],
      wifeNgPairs: [{ shirtId: 'S2', pantsId: 'P2', reason: '奥様NG指定', createdAt: '2026-12-16' }],
      currentSelectedId: 'S2',
      todayStr,
    });
    // S2 has ngIds: ['P1'], WifeNG on P2, and P3 is sweat (< 3.0) => 0 valid office pants!
    assert.deepEqual(deadEndOfficeTopRes.recommendedShirts.map((s) => s.id), ['S1']);
    assert.equal(deadEndOfficeTopRes.nextSelectedShirtId, 'S1');

    const deadEndOuterRes = resolveTodayOuterwearSelection({
      shirts: [shirtWhite, outerNavy, outerCharcoal],
      pants: allPants,
      scene: 'office',
      sleeveCategory: 'long',
      wearHistory: [],
      wifeNgPairs: [{ shirtId: 'S10', pantsId: 'P2', reason: '奥様NG指定', createdAt: '2026-12-16' }],
      currentSelectedOuterwearId: 'S10',
      todayStr,
    });
    // S10 has ngIds: ['P1'], WifeNG on P2, and P3 is sweat (< 3.0) => 0 valid office pants!
    assert.deepEqual(deadEndOuterRes.recommendedOuterwears.map((o) => o.id), ['S11']);
    assert.equal(deadEndOuterRes.nextSelectedOuterwearId, 'S11');

    // When ALL outerwears lack valid pants, recommendedOuterwears is [] and nextSelectedOuterwearId is undefined
    const allDeadEndOuterRes = resolveTodayOuterwearSelection({
      shirts: [shirtWhite, outerNavy],
      pants: allPants,
      scene: 'office',
      sleeveCategory: 'long',
      wearHistory: [],
      wifeNgPairs: [{ shirtId: 'S10', pantsId: 'P2', reason: '奥様NG指定', createdAt: '2026-12-16' }],
      todayStr,
    });
    assert.deepEqual(allDeadEndOuterRes.recommendedOuterwears, []);
    assert.equal(allDeadEndOuterRes.nextSelectedOuterwearId, undefined);

    // When ALL tops lack common valid pants with chosen outerwear, recommendedTops is [] and nextSelectedTopId is undefined
    const allDeadEndTopsForOuter = selectRecommendedTopsForOuterwear({
      outerwear: outerNavy,
      shirts: [shirtNavy],
      pants: allPants,
      scene: 'office',
      sleeveCategory: 'long',
      wearHistory: [],
      wifeNgPairs: [{ shirtId: 'S2', pantsId: 'P2', reason: '奥様NG指定', createdAt: '2026-12-16' }],
      todayStr,
    });
    assert.deepEqual(allDeadEndTopsForOuter.recommendedTops, []);
    assert.equal(allDeadEndTopsForOuter.nextSelectedTopId, undefined);

    // 6. Step 3 Outerwear Picker recommendations: isolates NG outerwear, ranks compatible & unworn outerwear first
    const pickerResOffice = recommendOuterwearsForOutfit({
      baseShirt: shirtWhite,
      basePants: pantsNavy, // S10 is NG with P1
      scene: 'office',
      sleeveCategory: 'long',
      availableOuterwears: [outerNavy, outerCharcoal, outerHoodie, outerSummer],
      itemMap,
      wifeNgPairs: [],
      wearHistory: [],
      todayStr,
    });
    assert.equal(pickerResOffice.ngList.length, 1);
    assert.equal(pickerResOffice.ngList[0].outerwear.id, 'S10');
    assert.equal(pickerResOffice.recommended[0].outerwear.id, 'S11');
    assert.equal(pickerResOffice.isUsingTempFallback, false);

    // Fallback to hidden outerwear when matching sleeve has no non-NG outerwear (e.g. summer short sleeve)
    const pickerResShortFallback = recommendOuterwearsForOutfit({
      baseShirt: shirtWhite,
      basePants: pantsNavy,
      scene: 'office',
      sleeveCategory: 'short',
      availableOuterwears: [outerNavy, outerCharcoal],
      itemMap,
      wifeNgPairs: [],
      wearHistory: [],
      todayStr,
    });
    assert.equal(pickerResShortFallback.isUsingTempFallback, true);
    assert.deepEqual(pickerResShortFallback.recommended.map((r) => r.outerwear.id), ['S11']);
    assert.deepEqual(pickerResShortFallback.ngList.map((n) => n.outerwear.id), ['S10']);

    // 7. Layering NG (羽織り×トップス) normalization, schema isolation, Step 2a & Step 3 filtering, and duplicate merge
    assert.deepEqual(getCanonicalNgPairIds('P8', 'S10'), { shirtId: 'S10', pantsId: 'P8' });
    assert.deepEqual(getCanonicalNgPairIds('S10', 'S2', itemMap), { shirtId: 'S2', pantsId: 'S10' });
    assert.equal(getWifeNgPairKey('S10', 'S2', itemMap), 'S2_S10');
    assert.equal(getWifeNgPairKey('S2', 'S10', itemMap), 'S2_S10');
    assert.equal(isSelfExperienceNgReason(SELF_NG_REASON_DEFAULT), true);
    assert.equal(isSelfExperienceNgReason(WIFE_NG_REASON_DEFAULT), false);

    const layeringNgPair = {
      shirtId: 'S2',
      pantsId: 'S10',
      reason: SELF_NG_REASON_DEFAULT,
      createdAt: '2026-12-17',
    };
    assert.equal(isSameCategoryShirtNgPair(layeringNgPair, itemMap), true);
    assert.equal(
      isSameCategoryShirtNgPair(
        { shirtId: 'S2', pantsId: 'P1', reason: WIFE_NG_REASON_DEFAULT, createdAt: '2026-12-17' },
        itemMap
      ),
      false
    );

    // mergeClosetDataWithWifeNg must NOT push same-category shirt IDs into ClosetItem.ngIds
    const mergedForSchema = mergeClosetDataWithWifeNg(
      { updatedAt: 1, items: [...allShirts, ...allPants] },
      [layeringNgPair]
    );
    const mergedShirtNavy = mergedForSchema.items.find((i) => i.id === 'S2');
    const mergedOuterNavy = mergedForSchema.items.find((i) => i.id === 'S10');
    assert.ok(!mergedShirtNavy.ngIds.includes('S10'));
    assert.ok(!mergedOuterNavy.ngIds.includes('S2'));
    assert.equal(validateClosetDataSchema(mergedForSchema).valid, true);

    // checkIsNgPair detects both orders for layering NG
    assert.equal(checkIsNgPair('S10', 'S2', mergedForSchema.items, [layeringNgPair]).isWifeNg, true);
    assert.equal(checkIsNgPair('S2', 'S10', mergedForSchema.items, [layeringNgPair]).reason, SELF_NG_REASON_DEFAULT);

    // Step 2a: selectRecommendedTopsForOuterwear isolates S2 into ngTops when (S2, S10) is registered
    const topsWithLayeringNg = selectRecommendedTopsForOuterwear({
      outerwear: outerNavy,
      shirts: [shirtWhite, shirtNavy],
      pants: allPants,
      scene: 'office',
      sleeveCategory: 'long',
      wearHistory: [],
      wifeNgPairs: [layeringNgPair],
      todayStr,
    });
    assert.deepEqual(topsWithLayeringNg.recommendedTops.map((t) => t.id), ['S1']);
    assert.deepEqual(topsWithLayeringNg.ngTops.map((n) => n.top.id), ['S2']);
    assert.equal(topsWithLayeringNg.ngTops[0].reason, SELF_NG_REASON_DEFAULT);
    assert.equal(topsWithLayeringNg.nextSelectedTopId, 'S1');

    // Step 3: recommendOuterwearsForOutfit isolates outerNavy when (S2, S10) is registered with shirtIsWifeNg=true
    const pickerWithLayeringNg = recommendOuterwearsForOutfit({
      baseShirt: shirtNavy,
      basePants: pantsGreige,
      scene: 'office',
      sleeveCategory: 'long',
      availableOuterwears: [outerNavy, outerCharcoal],
      itemMap,
      wifeNgPairs: [layeringNgPair],
      wearHistory: [],
      todayStr,
    });
    assert.deepEqual(pickerWithLayeringNg.recommended.map((r) => r.outerwear.id), ['S11']);
    assert.equal(pickerWithLayeringNg.ngList.length, 1);
    assert.equal(pickerWithLayeringNg.ngList[0].outerwear.id, 'S10');
    assert.equal(pickerWithLayeringNg.ngList[0].shirtIsWifeNg, true);
    assert.equal(pickerWithLayeringNg.ngList[0].pantsIsWifeNg, false);
    assert.ok(pickerWithLayeringNg.ngList[0].reason.includes('トップス'));

    // duplicateMerge: merging S10 into S2 removes self-pair (S2, S2) and tombstones old canonical key S2_S10
    const dupMergeRes = executeDuplicateMerge({
      closetData: { updatedAt: 100, items: [...allShirts, ...allPants] },
      wearHistory: [],
      wifeNgPairs: [
        layeringNgPair,
        { shirtId: 'S10', pantsId: 'P2', reason: WIFE_NG_REASON_DEFAULT, createdAt: '2026-12-16' },
      ],
      selections: [
        {
          groupKey: 'dup-s2-s10',
          survivorId: 'S2',
          removedIds: ['S10'],
          included: true,
        },
      ],
    });
    assert.equal(dupMergeRes.ok, true);
    assert.equal(
      dupMergeRes.wifeNgPairs.some((p) => p.shirtId === p.pantsId),
      false,
      'Self-pair created by duplicate merge must be removed'
    );
    assert.notEqual(dupMergeRes.tombstones.deletedWifeNgMap['S2_S10'], undefined);
    assert.ok(
      dupMergeRes.wifeNgPairs.some((p) => p.shirtId === 'S2' && p.pantsId === 'P2')
    );
    assert.notEqual(dupMergeRes.tombstones.deletedWifeNgMap['S10_P2'], undefined);
  });
});
