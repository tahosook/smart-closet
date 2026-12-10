import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { validateClosetDataSchema } from '../../src/utils/closetValidation.ts';
import {
  formatGarmentMeasurements,
  areMeasurementsEqual,
} from '../../src/utils/garmentColors.ts';
import {
  buildBatchRebuildFieldSelections,
  parseRebuildInputJson,
  computeRebuildDiffs,
  validateAndBuildRebuildDiffs,
  applyRebuildDiffs,
} from '../../src/utils/wardrobeRebuild.ts';
import {
  buildWardrobeRebuildPrompt,
  buildQuickRebuildPrompt,
} from '../../src/utils/prompts.ts';

describe('Wardrobe Rebuild Domain Logic (Full, Quick & Sanctuary Protection)', () => {
  test('TC 33: full rebuild parse, confirmed color/measurements protection lock & selective apply', () => {
    const currentItems = [
      {
        id: 'S1',
        category: 'shirt',
        name: '旧シャツ名',
        color: '濃紺',
        imageUrl: '/images/S1.jpg',
        seasonSleeve: '長袖・通年',
        dressScore: 3.0,
        comfortScore: 4.0,
        measurements: { bodyLength: 72, chestWidth: 54, shoulderWidth: 46, sleeveLength: 61 },
        officeRecommendIds: ['P1'],
        remoteRecommendIds: ['P2'],
        ngIds: [],
        ngReason: '',
        notes: '旧メモ',
      },
      {
        id: 'P1',
        category: 'pants',
        name: '旧パンツ名',
        color: undefined,
        imageUrl: '/images/P1.jpg',
        seasonSleeve: '通年',
        dressScore: 3.5,
        comfortScore: 4.0,
        officeRecommendIds: ['S1'],
        remoteRecommendIds: [],
        ngIds: [],
        ngReason: '',
        notes: '',
      },
    ];

    const jsonWithFence = `\`\`\`json
{
  "rebuildItems": [
    {
      "id": "S1",
      "name": "新濃インディゴ無地長袖シャツ",
      "color": "ネイビー",
      "seasonSleeve": "長袖・通年",
      "dressScore": 3.5,
      "comfortScore": 4.5,
      "measurements": {
        "bodyLength": 72.3,
        "chestWidth": 54.2,
        "shoulderWidth": 46.0,
        "sleeveLength": 61.0,
        "invalidKey": "ignored"
      },
      "notes": "新メモ",
      "officeRecommendIds": ["P1", "P99", "S2"],
      "remoteRecommendIds": ["P1"],
      "ngIds": ["P1"],
      "ngReason": "更新されたNG理由"
    },
    {
      "id": "P1",
      "name": "新濃紺スリムパンツ",
      "color": "ベージュ",
      "seasonSleeve": "通年",
      "dressScore": 4.0,
      "comfortScore": 4.0,
      "measurements": { "invalidField": -10 },
      "notes": "新メモ",
      "officeRecommendIds": ["S1"],
      "remoteRecommendIds": [],
      "ngIds": []
    }
  ]
}
\`\`\``;

    const parsed = parseRebuildInputJson(jsonWithFence, currentItems);
    assert.equal(parsed.valid, true);
    assert.equal(parsed.items.length, 2);
    assert.equal(parsed.items[0].color, '濃紺');
    assert.equal(parsed.items[1].color, 'ベージュ');
    assert.deepEqual(parsed.items[0].measurements, {
      bodyLength: 72.5,
      chestWidth: 54.0,
      shoulderWidth: 46.0,
      sleeveLength: 61.0,
    });
    assert.equal(parsed.items[1].measurements, undefined);
    assert.deepEqual(parsed.items[0].ngIds, ['P1']);
    assert.deepEqual(parsed.items[0].officeRecommendIds, []);
    assert.deepEqual(parsed.items[0].remoteRecommendIds, []);

    const invalidScoreParsed = parseRebuildInputJson(
      JSON.stringify({ rebuildItems: [{ id: 'S1', dressScore: 0.5, comfortScore: 4.0 }] }),
      currentItems
    );
    assert.equal(invalidScoreParsed.valid, false);
    assert.ok(invalidScoreParsed.error.includes('dressScore'));

    const invalidComfortParsed = parseRebuildInputJson(
      JSON.stringify({ rebuildItems: [{ id: 'S1', dressScore: 3.0, comfortScore: 5.5 }] }),
      currentItems
    );
    assert.equal(invalidComfortParsed.valid, false);
    assert.ok(invalidComfortParsed.error.includes('comfortScore'));

    const diffs = computeRebuildDiffs({ currentItems, rebuildItems: parsed.items });
    assert.equal(diffs.length, 2);

    const s1Diff = diffs.find((d) => d.id === 'S1');
    assert.ok(s1Diff);
    assert.equal(s1Diff.isColorProtected, true);
    assert.equal(s1Diff.isMeasurementsProtected, true);
    assert.equal(s1Diff.defaultSelection.color, false);
    assert.equal(s1Diff.defaultSelection.name, true);
    assert.equal(s1Diff.changedFields.includes('compatibility'), true);

    const diffReasonOnly = computeRebuildDiffs({
      currentItems: [{ ...currentItems[0], ngReason: '旧理由' }],
      rebuildItems: [
        {
          ...parsed.items[0],
          officeRecommendIds: currentItems[0].officeRecommendIds,
          remoteRecommendIds: currentItems[0].remoteRecommendIds,
          ngIds: currentItems[0].ngIds,
          ngReason: '新理由のみ変更',
        },
      ],
    });
    assert.ok(diffReasonOnly[0].changedFields.includes('compatibility'));

    const currentWithNgReason = { ...currentItems[0], ngReason: '旧NG理由（要解除）' };
    const diffsReasonClear = computeRebuildDiffs({
      currentItems: [currentWithNgReason],
      rebuildItems: [
        {
          ...parsed.items[0],
          officeRecommendIds: currentWithNgReason.officeRecommendIds,
          remoteRecommendIds: currentWithNgReason.remoteRecommendIds,
          ngIds: [],
          ngReason: '',
        },
      ],
    });
    assert.equal(diffsReasonClear[0].after.ngReason, '');
    assert.ok(diffsReasonClear[0].changedFields.includes('compatibility'));

    const applyClearRes = applyRebuildDiffs({
      closetData: { updatedAt: 1000, items: [currentWithNgReason] },
      diffs: diffsReasonClear,
      fieldSelections: { S1: { ...diffsReasonClear[0].defaultSelection, compatibility: true } },
    });
    assert.equal(applyClearRes.valid, true);
    assert.equal(applyClearRes.data.items.find((it) => it.id === 'S1').ngReason, '');

    const p1Diff = diffs.find((d) => d.id === 'P1');
    assert.ok(p1Diff);
    assert.equal(p1Diff.isColorProtected, false);
    assert.equal(p1Diff.defaultSelection.color, true);

    const applyRes = applyRebuildDiffs({
      closetData: { updatedAt: 1000, items: currentItems },
      diffs,
      fieldSelections: {
        S1: { ...s1Diff.defaultSelection },
        P1: { ...p1Diff.defaultSelection },
      },
    });
    assert.equal(applyRes.valid, true);
    assert.equal(applyRes.appliedItemsCount, 2);

    const appliedS1 = applyRes.data.items.find((it) => it.id === 'S1');
    assert.equal(appliedS1.name, '新濃インディゴ無地長袖シャツ');
    assert.equal(appliedS1.color, '濃紺');
    assert.deepEqual(appliedS1.measurements, currentItems[0].measurements);
    assert.equal(applyRes.data.items.find((it) => it.id === 'P1').color, 'ベージュ');

    assert.equal(validateClosetDataSchema(applyRes.data).valid, true);
    assert.equal(
      validateClosetDataSchema({ ...applyRes.data, items: [{ ...appliedS1, dressScore: 99 }] }).valid,
      false
    );

    const emptyRes = validateAndBuildRebuildDiffs('', currentItems);
    assert.equal(emptyRes.valid, false);
    assert.ok(emptyRes.error.includes('空です'));

    const malformedRes = validateAndBuildRebuildDiffs('not a json', currentItems);
    assert.equal(malformedRes.valid, false);
    assert.ok(malformedRes.error);

    const missingRes = validateAndBuildRebuildDiffs(
      JSON.stringify({
        rebuildItems: [
          {
            id: 'S1',
            name: 'シャツ1',
            seasonSleeve: '通年',
            dressScore: 3,
            comfortScore: 3,
            officeRecommendIds: [],
            remoteRecommendIds: [],
            ngIds: [],
          },
        ],
      }),
      currentItems
    );
    assert.equal(missingRes.valid, false);
    assert.ok(missingRes.error.includes('不足しているアイテムID'));
    assert.ok(missingRes.error.includes('P1'));

    const extraRes = validateAndBuildRebuildDiffs(
      JSON.stringify({
        rebuildItems: [
          { id: 'S1', name: 'シャツ1', seasonSleeve: '通年', dressScore: 3, comfortScore: 3, officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
          { id: 'P1', name: 'パンツ1', seasonSleeve: '通年', dressScore: 3, comfortScore: 3, officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
          { id: 'P99', name: '余分パンツ', seasonSleeve: '通年', dressScore: 3, comfortScore: 3, officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
        ],
      }),
      currentItems
    );
    assert.equal(extraRes.valid, false);
    assert.ok(extraRes.error.includes('対象外の余分なアイテムID'));
    assert.ok(extraRes.error.includes('P99'));

    const validFullRes = validateAndBuildRebuildDiffs(jsonWithFence, currentItems);
    assert.equal(validFullRes.valid, true);
    assert.equal(validFullRes.diffs.length, 2);
    const s1FullDiff = validFullRes.diffs.find((d) => d.id === 'S1');
    assert.equal(s1FullDiff.isColorProtected, true);
    assert.equal(s1FullDiff.after.name, '新濃インディゴ無地長袖シャツ');

    const rebuildPrompt = buildWardrobeRebuildPrompt({
      items: currentItems,
      contactSheetsCount: 1,
      wifeNgPairs: [
        { shirtId: 'S1', pantsId: 'P1', reason: '上下同系色の濃紺になり作業着見えするため', createdAt: '2026-11-01' },
      ],
    });
    assert.ok(rebuildPrompt.includes('実寸目安（measurements）の再導出指示'));
    assert.ok(rebuildPrompt.includes('A4白用紙（210×297mm）'));
    assert.ok(rebuildPrompt.includes('写真にA4白用紙が写っていない場合'));
    assert.ok(rebuildPrompt.includes('bodyLength'));
    assert.ok(rebuildPrompt.includes('waist'));
    assert.ok(rebuildPrompt.includes('"measurements": {'));
    assert.ok(rebuildPrompt.includes('【注意喚起】登録済みの奥様NGペア'));
    assert.ok(rebuildPrompt.includes('S1 × P1: 上下同系色の濃紺になり作業着見えするため'));
    assert.ok(rebuildPrompt.includes('絶対におすすめに含めず、NGとして扱ってください'));
    assert.ok(rebuildPrompt.includes('実寸目安: 着丈72cm / 身幅54cm / 肩幅46cm / 袖丈61cm'));

    assert.equal(formatGarmentMeasurements({ bodyLength: 72, chestWidth: 54 }, 'shirt'), '着丈72cm / 身幅54cm');
    assert.equal(formatGarmentMeasurements({ waist: 82, inseam: 72 }, 'pants'), 'ウエスト82cm / 股下72cm');
    assert.equal(formatGarmentMeasurements(undefined), '未設定');
    assert.equal(formatGarmentMeasurements({}), '未設定');

    assert.equal(
      areMeasurementsEqual({ bodyLength: 72, chestWidth: 54 }, { chestWidth: 54, bodyLength: 72 }),
      true
    );
    assert.equal(
      areMeasurementsEqual({ bodyLength: 72, chestWidth: 54 }, { bodyLength: 74, chestWidth: 54 }),
      false
    );
    assert.equal(areMeasurementsEqual(undefined, undefined), true);
    assert.equal(areMeasurementsEqual({ bodyLength: 72 }, undefined), false);

    const diffsWithMeasurements = computeRebuildDiffs({
      currentItems,
      rebuildItems: [
        {
          id: 'S1',
          category: 'shirt',
          name: '新シャツ名',
          color: '濃紺',
          seasonSleeve: '長袖・通年',
          dressScore: 3.5,
          comfortScore: 4.0,
          measurements: { bodyLength: 75, chestWidth: 56, shoulderWidth: 48, sleeveLength: 63 },
          officeRecommendIds: ['P1'],
          remoteRecommendIds: [],
          ngIds: [],
          ngReason: '',
          notes: '',
        },
        {
          id: 'P1',
          category: 'pants',
          name: '新パンツ名',
          color: '黒',
          seasonSleeve: '通年',
          dressScore: 3.5,
          comfortScore: 4.0,
          measurements: { waist: 82, inseam: 72, totalLength: 98, hemWidth: 18 },
          officeRecommendIds: ['S1'],
          remoteRecommendIds: [],
          ngIds: [],
          ngReason: '',
          notes: '',
        },
      ],
    });

    const s1MeasDiff = diffsWithMeasurements.find((d) => d.id === 'S1');
    const p1MeasDiff = diffsWithMeasurements.find((d) => d.id === 'P1');
    assert.ok(s1MeasDiff.changedFields.includes('measurements'));
    assert.equal(s1MeasDiff.isMeasurementsProtected, true);
    assert.equal(s1MeasDiff.defaultSelection.measurements, false);
    assert.ok(p1MeasDiff.changedFields.includes('measurements'));
    assert.equal(p1MeasDiff.isMeasurementsProtected, false);
    assert.equal(p1MeasDiff.defaultSelection.measurements, true);

    const allDeselected = buildBatchRebuildFieldSelections(diffsWithMeasurements, false);
    assert.equal(allDeselected.S1.measurements, false);
    assert.equal(allDeselected.P1.measurements, false);

    const safeDefault = buildBatchRebuildFieldSelections(diffsWithMeasurements, true, true);
    assert.equal(safeDefault.S1.measurements, false);
    assert.equal(safeDefault.P1.measurements, true);

    const allSelected = buildBatchRebuildFieldSelections(diffsWithMeasurements, true, false);
    assert.equal(allSelected.S1.measurements, false);
    assert.equal(allSelected.P1.measurements, true);

    const batchApplyRes = applyRebuildDiffs({
      closetData: { updatedAt: 1000, items: currentItems },
      diffs: diffsWithMeasurements,
      fieldSelections: allSelected,
    });
    assert.equal(batchApplyRes.valid, true);
    assert.deepEqual(batchApplyRes.data.items.find((it) => it.id === 'S1').measurements, currentItems[0].measurements);
    assert.deepEqual(batchApplyRes.data.items.find((it) => it.id === 'P1').measurements, {
      waist: 82,
      inseam: 72,
      totalLength: 98,
      hemWidth: 18,
    });

    const individualApplyRes = applyRebuildDiffs({
      closetData: { updatedAt: 1000, items: currentItems },
      diffs: diffsWithMeasurements,
      fieldSelections: {
        ...safeDefault,
        S1: { ...safeDefault.S1, measurements: true },
      },
    });
    assert.equal(individualApplyRes.valid, true);
    assert.deepEqual(individualApplyRes.data.items.find((it) => it.id === 'S1').measurements, {
      bodyLength: 75,
      chestWidth: 56,
      shoulderWidth: 48,
      sleeveLength: 63,
    });
  });

  test('TC 37: quick rebuild (prompt, parse fallback, strict diff bounds & sanctuary protection)', () => {
    const mockCurrentItems = [
      {
        id: 'S1',
        category: 'shirt',
        name: '濃インディゴ無地長袖シャツ',
        color: '濃紺',
        imageUrl: '/images/S1.jpg',
        seasonSleeve: '長袖・通年',
        dressScore: 3.5,
        comfortScore: 3.5,
        measurements: { bodyLength: 72, chestWidth: 54 },
        isOuterwear: false,
        officeRecommendIds: ['P1'],
        remoteRecommendIds: ['P2'],
        ngIds: [],
        ngReason: '',
        notes: '定番シャツ',
        archived: false,
      },
      {
        id: 'S2',
        category: 'shirt',
        name: '白無地長袖シャツ',
        color: '白',
        imageUrl: '/images/S2.jpg',
        seasonSleeve: '長袖・通年',
        dressScore: 4.0,
        comfortScore: 4.0,
        measurements: { bodyLength: 74, chestWidth: 56 },
        isOuterwear: true,
        officeRecommendIds: ['P1', 'P2'],
        remoteRecommendIds: [],
        ngIds: [],
        ngReason: '',
        notes: '白シャツ羽織り',
        archived: true,
      },
      {
        id: 'P1',
        category: 'pants',
        name: '濃紺ベイカーパンツ',
        color: '濃紺',
        imageUrl: '/images/P1.jpg',
        seasonSleeve: '通年',
        dressScore: 3.5,
        comfortScore: 4.0,
        measurements: { waist: 82, inseam: 72 },
        officeRecommendIds: ['S1'],
        remoteRecommendIds: [],
        ngIds: [],
        ngReason: '',
        notes: '万能ベイカー',
        archived: false,
      },
      {
        id: 'P2',
        category: 'pants',
        name: '黒イージーパンツ',
        color: '黒',
        imageUrl: '/images/P2.jpg',
        seasonSleeve: '通年',
        dressScore: 2.5,
        comfortScore: 5.0,
        measurements: { waist: 80, inseam: 70 },
        officeRecommendIds: [],
        remoteRecommendIds: ['S1'],
        ngIds: [],
        ngReason: '',
        notes: '快適イージー',
        archived: false,
      },
    ];

    const quickPrompt = buildQuickRebuildPrompt({
      items: mockCurrentItems,
      wifeNgPairs: [
        { shirtId: 'S1', pantsId: 'P1', reason: '上下濃紺で作業着見え', createdAt: '2026-11-01' },
      ],
    });

    assert.ok(quickPrompt.includes('写真を使わずテキスト情報から【組み合わせ相性】およびシャツの【羽織り分類】のみを再判定'));
    assert.ok(quickPrompt.includes('服の名前、色、スコア、寸法などの基本属性は変更せず'));
    assert.ok(quickPrompt.includes('同系色・濃紺同士の禁止'));
    assert.ok(quickPrompt.includes('淡青×青デニムの禁止'));
    assert.ok(quickPrompt.includes('淡色×淡色の膨張禁止'));
    assert.ok(quickPrompt.includes('柄×柄の完全禁止'));
    assert.ok(quickPrompt.includes('TPO分離と出社スウェット除外'));
    assert.ok(quickPrompt.includes('【注意喚起】登録済みの奥様NGペア'));
    assert.ok(quickPrompt.includes('S1 × P1: 上下濃紺で作業着見え'));
    assert.ok(quickPrompt.includes('[S1] 濃インディゴ無地長袖シャツ'));
    assert.ok(quickPrompt.includes('現在区分: 1枚もの'));
    assert.ok(quickPrompt.includes('[S2] 白無地長袖シャツ'));
    assert.ok(quickPrompt.includes('現在区分: 羽織り'));
    assert.ok(quickPrompt.includes('※現在片付け中'));
    assert.ok(quickPrompt.includes('[P1] 濃紺ベイカーパンツ'));
    assert.ok(quickPrompt.includes('[P2] 黒イージーパンツ'));

    const minimalQuickJson = JSON.stringify({
      rebuildItems: [
        {
          id: 'S1',
          isOuterwear: true,
          officeRecommendIds: ['P1'],
          remoteRecommendIds: ['P2'],
          ngIds: ['P1'],
          ngReason: '上下濃紺衝突',
        },
        {
          id: 'S2',
          isOuterwear: false,
          officeRecommendIds: ['P1'],
          remoteRecommendIds: ['P2'],
          ngIds: [],
          ngReason: '',
        },
        {
          id: 'P1',
          officeRecommendIds: ['S2'],
          remoteRecommendIds: [],
          ngIds: ['S1'],
          ngReason: '上下濃紺衝突',
        },
        {
          id: 'P2',
          officeRecommendIds: [],
          remoteRecommendIds: ['S1', 'S2'],
          ngIds: [],
          ngReason: '',
        },
      ],
    });

    const parsedQuick = parseRebuildInputJson(minimalQuickJson, mockCurrentItems, 'quick');
    assert.equal(parsedQuick.valid, true);
    assert.equal(parsedQuick.items.length, 4);

    const parsedS1 = parsedQuick.items.find((it) => it.id === 'S1');
    assert.equal(parsedS1.name, '濃インディゴ無地長袖シャツ');
    assert.equal(parsedS1.color, '濃紺');
    assert.equal(parsedS1.dressScore, 3.5);
    assert.equal(parsedS1.comfortScore, 3.5);
    assert.deepEqual(parsedS1.measurements, { bodyLength: 72, chestWidth: 54 });
    assert.equal(parsedS1.notes, '定番シャツ');
    assert.equal(parsedS1.isOuterwear, true);
    assert.deepEqual(parsedS1.ngIds, ['P1']);
    assert.deepEqual(parsedS1.officeRecommendIds, []);

    const parsedFullReject = parseRebuildInputJson(minimalQuickJson, mockCurrentItems, 'full');
    assert.equal(parsedFullReject.valid, false);
    assert.ok(parsedFullReject.error.includes('dressScore'));

    const parsedBloated = parseRebuildInputJson(
      JSON.stringify({
        rebuildItems: [
          {
            id: 'S1',
            name: 'AIが勝手に変えたシャツ名',
            color: 'ベージュ',
            seasonSleeve: '秋冬・長袖',
            dressScore: 5.0,
            comfortScore: 1.0,
            measurements: { bodyLength: 80, chestWidth: 60 },
            notes: 'AIが勝手に書いたメモ',
            isOuterwear: true,
            officeRecommendIds: [],
            remoteRecommendIds: ['P2'],
            ngIds: ['P1'],
            ngReason: '濃紺衝突',
          },
          {
            id: 'S2',
            isOuterwear: false,
            officeRecommendIds: ['P1'],
            remoteRecommendIds: [],
            ngIds: [],
            ngReason: '',
          },
          {
            id: 'P1',
            name: 'AIが勝手に変えたパンツ名',
            color: 'オリーブ',
            officeRecommendIds: ['S2'],
            remoteRecommendIds: [],
            ngIds: ['S1'],
            ngReason: '濃紺衝突',
          },
          {
            id: 'P2',
            officeRecommendIds: [],
            remoteRecommendIds: ['S1'],
            ngIds: [],
            ngReason: '',
          },
        ],
      }),
      mockCurrentItems,
      'quick'
    );
    assert.equal(parsedBloated.valid, true);

    const diffsQuick = computeRebuildDiffs({
      currentItems: mockCurrentItems,
      rebuildItems: parsedBloated.items,
      mode: 'quick',
    });
    assert.equal(diffsQuick.length, 4);

    const s1Diff = diffsQuick.find((d) => d.id === 'S1');
    assert.equal(s1Diff.changedFields.includes('name'), false);
    assert.equal(s1Diff.changedFields.includes('color'), false);
    assert.equal(s1Diff.changedFields.includes('scores'), false);
    assert.equal(s1Diff.changedFields.includes('measurements'), false);
    assert.equal(s1Diff.changedFields.includes('seasonSleeve'), false);
    assert.equal(s1Diff.changedFields.includes('notes'), false);
    assert.deepEqual(s1Diff.changedFields.sort(), ['compatibility', 'isOuterwear'].sort());

    assert.equal(s1Diff.defaultSelection.name, false);
    assert.equal(s1Diff.defaultSelection.color, false);
    assert.equal(s1Diff.defaultSelection.scores, false);
    assert.equal(s1Diff.defaultSelection.measurements, false);
    assert.equal(s1Diff.defaultSelection.isOuterwear, true);
    assert.equal(s1Diff.defaultSelection.compatibility, true);

    assert.equal(s1Diff.after.name, '濃インディゴ無地長袖シャツ');
    assert.equal(s1Diff.after.color, '濃紺');
    assert.equal(s1Diff.after.dressScore, 3.5);
    assert.deepEqual(s1Diff.after.measurements, { bodyLength: 72, chestWidth: 54 });
    assert.equal(s1Diff.after.isOuterwear, true);
    assert.deepEqual(s1Diff.after.ngIds, ['P1']);

    const p1Diff = diffsQuick.find((d) => d.id === 'P1');
    assert.deepEqual(p1Diff.changedFields, ['compatibility']);
    assert.equal(p1Diff.after.name, '濃紺ベイカーパンツ');
    assert.equal(p1Diff.after.color, '濃紺');

    const missingQuickRes = validateAndBuildRebuildDiffs(
      JSON.stringify({
        rebuildItems: [
          { id: 'S1', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
          { id: 'S2', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
          { id: 'P1', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
        ],
      }),
      mockCurrentItems,
      'quick'
    );
    assert.equal(missingQuickRes.valid, false);
    assert.ok(missingQuickRes.error.includes('不足しているアイテムID'));
    assert.ok(missingQuickRes.error.includes('P2'));

    const extraQuickRes = validateAndBuildRebuildDiffs(
      JSON.stringify({
        rebuildItems: [
          { id: 'S1', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
          { id: 'S2', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
          { id: 'P1', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
          { id: 'P2', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
          { id: 'P99', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
        ],
      }),
      mockCurrentItems,
      'quick'
    );
    assert.equal(extraQuickRes.valid, false);
    assert.ok(extraQuickRes.error.includes('対象外の余分なアイテムID'));
    assert.ok(extraQuickRes.error.includes('P99'));

    const applyRes = applyRebuildDiffs({
      closetData: { updatedAt: 1000, items: mockCurrentItems },
      diffs: diffsQuick,
      fieldSelections: {
        S1: { ...s1Diff.defaultSelection },
        S2: { ...diffsQuick.find((d) => d.id === 'S2').defaultSelection },
        P1: { ...p1Diff.defaultSelection },
        P2: { ...diffsQuick.find((d) => d.id === 'P2').defaultSelection },
      },
    });
    assert.equal(applyRes.valid, true);
    assert.ok(applyRes.appliedItemsCount > 0);

    const appliedS1 = applyRes.data.items.find((it) => it.id === 'S1');
    const appliedS2 = applyRes.data.items.find((it) => it.id === 'S2');
    const appliedP1 = applyRes.data.items.find((it) => it.id === 'P1');

    assert.equal(appliedS1.isOuterwear, true);
    assert.deepEqual(appliedS1.ngIds, ['P1']);
    assert.equal(appliedS2.isOuterwear, undefined);
    assert.deepEqual(appliedP1.ngIds, ['S1']);

    assert.equal(appliedS1.name, '濃インディゴ無地長袖シャツ');
    assert.equal(appliedS1.color, '濃紺');
    assert.equal(appliedS1.dressScore, 3.5);
    assert.equal(appliedS1.comfortScore, 3.5);
    assert.deepEqual(appliedS1.measurements, { bodyLength: 72, chestWidth: 54 });
    assert.equal(appliedS1.notes, '定番シャツ');
    assert.equal(appliedS1.archived, false);

    assert.equal(appliedS2.name, '白無地長袖シャツ');
    assert.equal(appliedS2.archived, true);

    assert.equal(appliedP1.name, '濃紺ベイカーパンツ');
    assert.equal(appliedP1.color, '濃紺');
    assert.deepEqual(appliedP1.measurements, { waist: 82, inseam: 72 });

    assert.equal(validateClosetDataSchema(applyRes.data).valid, true);
  });

  test('TC 42: full rebuild "Select All" confirmed color protection lock regression', () => {
    const itemsWithAndWithoutConfirmedColor = [
      {
        id: 'S1',
        category: 'shirt',
        name: '濃紺長袖シャツ',
        color: '濃紺',
        imageUrl: '/images/S1.jpg',
        seasonSleeve: '長袖・通年',
        dressScore: 3.5,
        comfortScore: 4.0,
        officeRecommendIds: ['P1'],
        remoteRecommendIds: ['P1'],
        ngIds: [],
        ngReason: '',
        notes: '',
        measurements: { bodyLength: 72, chestWidth: 54, shoulderWidth: 46, sleeveLength: 60 },
      },
      {
        id: 'S2',
        category: 'shirt',
        name: '未確定色シャツ',
        color: undefined,
        imageUrl: '/images/S2.jpg',
        seasonSleeve: '長袖・通年',
        dressScore: 3.5,
        comfortScore: 4.0,
        officeRecommendIds: ['P1'],
        remoteRecommendIds: ['P1'],
        ngIds: [],
        ngReason: '',
        notes: '',
      },
      {
        id: 'P1',
        category: 'pants',
        name: 'チャコールスラックス',
        color: 'チャコール',
        imageUrl: '/images/P1.jpg',
        seasonSleeve: '通年',
        dressScore: 4.0,
        comfortScore: 4.0,
        officeRecommendIds: ['S1', 'S2'],
        remoteRecommendIds: ['S1', 'S2'],
        ngIds: [],
        ngReason: '',
        notes: '',
      },
    ];

    const rebuildCandidates = [
      {
        id: 'S1',
        category: 'shirt',
        name: '黒に近いシャツ',
        color: '黒',
        seasonSleeve: '長袖・通年',
        dressScore: 3.5,
        comfortScore: 4.0,
        measurements: { bodyLength: 74, chestWidth: 55, shoulderWidth: 47, sleeveLength: 61 },
        officeRecommendIds: ['P1'],
        remoteRecommendIds: ['P1'],
        ngIds: [],
        ngReason: '',
        notes: '',
      },
      {
        id: 'S2',
        category: 'shirt',
        name: 'ミディアムグレーシャツ',
        color: 'ミディアムグレー',
        seasonSleeve: '長袖・通年',
        dressScore: 3.5,
        comfortScore: 4.0,
        measurements: { bodyLength: 71, chestWidth: 52, shoulderWidth: 45, sleeveLength: 59 },
        officeRecommendIds: ['P1'],
        remoteRecommendIds: ['P1'],
        ngIds: [],
        ngReason: '',
        notes: '',
      },
      {
        id: 'P1',
        category: 'pants',
        name: 'チャコールスラックス',
        color: 'チャコール',
        seasonSleeve: '通年',
        dressScore: 4.0,
        comfortScore: 4.0,
        officeRecommendIds: ['S1', 'S2'],
        remoteRecommendIds: ['S1', 'S2'],
        ngIds: [],
        ngReason: '',
        notes: '',
      },
    ];

    const diffs = computeRebuildDiffs({
      currentItems: itemsWithAndWithoutConfirmedColor,
      rebuildItems: rebuildCandidates,
    });

    const s1Diff = diffs.find((d) => d.id === 'S1');
    const s2Diff = diffs.find((d) => d.id === 'S2');
    assert.equal(s1Diff.isColorProtected, true);
    assert.equal(s1Diff.defaultSelection.color, false);
    assert.equal(s2Diff.isColorProtected, false);
    assert.equal(s2Diff.defaultSelection.color, true);

    const safeSelections = buildBatchRebuildFieldSelections(diffs, true, true);
    assert.equal(safeSelections.S1.color, false);
    assert.equal(safeSelections.S2.color, true);

    const allSelections = buildBatchRebuildFieldSelections(diffs, true, false);
    assert.equal(allSelections.S1.color, false);
    assert.equal(allSelections.S1.measurements, false);
    assert.equal(allSelections.S1.name, true);
    assert.equal(allSelections.S2.color, true);

    const batchApplied = applyRebuildDiffs({
      closetData: { updatedAt: 1000, items: itemsWithAndWithoutConfirmedColor },
      diffs,
      fieldSelections: allSelections,
    });
    assert.equal(batchApplied.valid, true);
    assert.equal(batchApplied.data.items.find((it) => it.id === 'S1').color, '濃紺');
    assert.equal(batchApplied.data.items.find((it) => it.id === 'S2').color, 'ミディアムグレー');

    const manualApplied = applyRebuildDiffs({
      closetData: { updatedAt: 1000, items: itemsWithAndWithoutConfirmedColor },
      diffs,
      fieldSelections: {
        ...allSelections,
        S1: { ...allSelections.S1, color: true },
      },
    });
    assert.equal(manualApplied.valid, true);
    assert.equal(manualApplied.data.items.find((it) => it.id === 'S1').color, '黒');
  });
});
