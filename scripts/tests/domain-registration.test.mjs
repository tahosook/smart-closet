import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateClosetDataSchema,
  parseSyncInputJson,
} from '../../src/utils/closetValidation.ts';
import {
  GARMENT_COLOR_ANCHOR_GUIDE,
  isValidGarmentColor,
  inferGarmentColor,
  validateGarmentMeasurements,
  normalizeCropBox,
  appendUnconfirmedColorNote,
} from '../../src/utils/garmentColors.ts';
import {
  getNextSequentialId,
  validateSingleClosetItem,
  mergeSingleItemIntoClosetData,
  switchDraftItemCategory,
  MAX_BATCH_GARMENTS,
  sanitizeDraftPeerReferences,
  assignSequentialIdsForBatch,
  validateAndMergeBatchGarments,
} from '../../src/utils/garmentRegistration.ts';
import { analyzeWardrobeStats } from '../../src/utils/wardrobeStats.ts';
import {
  FAILED_DRIVE_UPLOADS_STORAGE_KEY,
  parseFailedDriveUploads,
  saveFailedDriveUploadsToStorage,
  loadFailedDriveUploadsFromStorage,
  mergeFailedDriveUploads,
  processDriveRetryUploads,
  persistAndUploadGarmentImage,
  processBatchGarmentImages,
} from '../../src/utils/driveRetry.ts';
import {
  computeHammingDistance,
  previewDuplicateMerge,
  executeDuplicateMerge,
} from '../../src/utils/duplicateMerge.ts';
import {
  calculateCropAndPlacement,
  cropAndNormalizeGarmentImage,
} from '../../src/utils/imageProcessor.ts';
import { getClosetFixture } from './helpers/gas-test-helpers.mjs';

describe('Domain Registration, Color/Crop Normalization, Duplicate Merge & Drive Retry', () => {
  test('TC 18: single-item merge, sequential ID, validation & wardrobe analysis', () => {
    const rawCloset = getClosetFixture();

    assert.equal(getNextSequentialId(rawCloset.items, 'shirt'), 'S10');
    assert.equal(getNextSequentialId(rawCloset.items, 'pants'), 'P16');

    const disorderedItems = [
      { id: 'S1', category: 'shirt' },
      { id: 'S15', category: 'shirt' },
      { id: 'S3', category: 'shirt' },
    ];
    assert.equal(getNextSequentialId(disorderedItems, 'shirt'), 'S16');
    assert.equal(getNextSequentialId([], 'shirt'), 'S1');
    assert.equal(getNextSequentialId([], 'pants'), 'P1');

    const validP16 = {
      id: 'P16',
      category: 'pants',
      name: '黒テーパードスラックス',
      color: '黒',
      imageUrl: '/images/P16.jpg',
      seasonSleeve: '通年',
      dressScore: 4.5,
      comfortScore: 4.0,
      officeRecommendIds: ['S1', 'S2', 'S3'],
      remoteRecommendIds: ['S4', 'S5'],
      ngIds: ['S8'],
      ngReason: '生成りワークシャツと黒スラックスはテイストが合わないため',
      notes: '万能黒スラックス',
    };

    const validRes = validateSingleClosetItem(validP16, rawCloset);
    assert.equal(validRes.valid, true);
    assert.ok(validRes.item && validRes.item.id === 'P16');

    assert.equal(validateSingleClosetItem(null, rawCloset).valid, false);
    assert.equal(validateSingleClosetItem({ ...validP16, id: 'P 16' }, rawCloset).valid, false);
    assert.equal(validateSingleClosetItem({ ...validP16, category: 'jacket' }, rawCloset).valid, false);
    assert.equal(validateSingleClosetItem({ ...validP16, name: '' }, rawCloset).valid, false);
    assert.equal(validateSingleClosetItem({ ...validP16, dressScore: 0.5 }, rawCloset).valid, false);
    assert.equal(validateSingleClosetItem({ ...validP16, dressScore: 5.5 }, rawCloset).valid, false);

    const crossCategoryRes = validateSingleClosetItem({ ...validP16, id: 'S1', category: 'pants' }, rawCloset);
    assert.equal(crossCategoryRes.valid, false);
    assert.ok(crossCategoryRes.error && crossCategoryRes.error.includes('既にカテゴリ "shirt" として存在'));

    assert.equal(validateSingleClosetItem({ ...validP16, officeRecommendIds: ['S999'] }, rawCloset).valid, false);
    assert.equal(validateSingleClosetItem({ ...validP16, officeRecommendIds: ['P1'] }, rawCloset).valid, false);
    assert.equal(
      validateSingleClosetItem({ ...validP16, officeRecommendIds: ['S1'], ngIds: ['S1'] }, rawCloset).valid,
      false
    );
    assert.equal(
      validateSingleClosetItem({ ...validP16, remoteRecommendIds: ['S2'], ngIds: ['S2'] }, rawCloset).valid,
      false
    );

    const snapshotBefore = new Map();
    for (const item of rawCloset.items) {
      snapshotBefore.set(item.id, {
        office: [...item.officeRecommendIds],
        remote: [...item.remoteRecommendIds],
        ng: [...item.ngIds],
      });
    }

    const mergedCloset = mergeSingleItemIntoClosetData(rawCloset, validP16);
    assert.equal(mergedCloset.items.length, rawCloset.items.length + 1);
    assert.ok(mergedCloset.items.some((i) => i.id === 'P16'));

    for (const item of mergedCloset.items) {
      if (item.id === 'P16') continue;
      const prev = snapshotBefore.get(item.id);
      assert.ok(prev);

      if (item.category === 'pants') {
        assert.deepEqual(item.officeRecommendIds, prev.office);
        assert.deepEqual(item.remoteRecommendIds, prev.remote);
        assert.deepEqual(item.ngIds, prev.ng);
      } else {
        assert.deepEqual(item.officeRecommendIds.filter((id) => id !== 'P16'), prev.office);
        assert.deepEqual(item.remoteRecommendIds.filter((id) => id !== 'P16'), prev.remote);
        assert.deepEqual(item.ngIds.filter((id) => id !== 'P16'), prev.ng);

        assert.equal(item.officeRecommendIds.includes('P16'), validP16.officeRecommendIds.includes(item.id));
        assert.equal(item.remoteRecommendIds.includes('P16'), validP16.remoteRecommendIds.includes(item.id));
        assert.equal(item.ngIds.includes('P16'), validP16.ngIds.includes(item.id));
      }
    }

    assert.equal(validateClosetDataSchema(mergedCloset).valid, true);

    const updatedP16 = {
      ...validP16,
      name: '黒テーパードスラックス（更新版）',
      officeRecommendIds: ['S1'],
      ngIds: ['S4'],
    };
    const reMerged = mergeSingleItemIntoClosetData(mergedCloset, updatedP16);
    assert.equal(reMerged.items.length, mergedCloset.items.length);
    assert.equal(reMerged.items.find((i) => i.id === 'P16').name, '黒テーパードスラックス（更新版）');
    assert.equal(reMerged.items.find((i) => i.id === 'S2').officeRecommendIds.includes('P16'), false);
    assert.ok(reMerged.items.find((i) => i.id === 'S4').ngIds.includes('P16'));
    assert.equal(reMerged.items.find((i) => i.id === 'S8').ngIds.includes('P16'), false);

    const itemMap = new Map();
    rawCloset.items.forEach((item) => itemMap.set(item.id, item));
    const shirts = rawCloset.items.filter((item) => item.category === 'shirt');
    const pants = rawCloset.items.filter((item) => item.category === 'pants');

    const stats = analyzeWardrobeStats(shirts, pants, itemMap, []);
    assert.equal(stats.shirtStats.length, shirts.length);
    assert.equal(stats.pantsStats.length, pants.length);

    const s1Stat = stats.bottleneckShirts.find((s) => s.item.id === 'S1');
    assert.ok(s1Stat);
    assert.ok(s1Stat.bottleneckReason && s1Stat.bottleneckReason.length > 0);
    assert.ok(stats.officeAcePants.some((p) => p.id === 'P8'));
    assert.ok(stats.officeAcePants.some((p) => p.id === 'P3'));
  });

  test('TC 20: ID prefix validation & switchDraftItemCategory', () => {
    const rawCloset = getClosetFixture();

    const baseItem = {
      name: 'テストアイテム',
      color: '白',
      imageUrl: '/images/S10.jpg',
      seasonSleeve: '長袖・通年',
      dressScore: 4.0,
      comfortScore: 4.0,
      officeRecommendIds: [],
      remoteRecommendIds: [],
      ngIds: [],
      ngReason: 'なし',
      notes: 'テスト',
    };

    const wrongPrefixShirt = validateSingleClosetItem({ ...baseItem, id: 'P16', category: 'shirt' }, rawCloset);
    assert.equal(wrongPrefixShirt.valid, false);
    assert.ok(wrongPrefixShirt.error.includes('形式が一致しません'));

    const wrongPrefixPants = validateSingleClosetItem(
      { ...baseItem, id: 'S10', category: 'pants', imageUrl: '/images/P16.jpg' },
      rawCloset
    );
    assert.equal(wrongPrefixPants.valid, false);
    assert.ok(wrongPrefixPants.error.includes('形式が一致しません'));

    assert.equal(validateSingleClosetItem({ ...baseItem, id: 'S0', category: 'shirt' }, rawCloset).valid, false);
    assert.equal(validateSingleClosetItem({ ...baseItem, id: 'Sabc', category: 'shirt' }, rawCloset).valid, false);
    assert.equal(validateSingleClosetItem({ ...baseItem, id: 'P_1', category: 'pants' }, rawCloset).valid, false);

    const validShirt = validateSingleClosetItem({ ...baseItem, id: 'S10', category: 'shirt' }, rawCloset);
    assert.equal(validShirt.valid, true);
    assert.equal(validShirt.item?.id, 'S10');
    assert.equal(validShirt.item?.imageUrl, '/images/S10.jpg');

    const validShirtLower = validateSingleClosetItem(
      { ...baseItem, id: 's10', category: 'shirt', imageUrl: '/images/s10.png' },
      rawCloset
    );
    assert.equal(validShirtLower.valid, true);
    assert.equal(validShirtLower.item?.id, 'S10');
    assert.equal(validShirtLower.item?.imageUrl, '/images/S10.jpg');

    const validPants = validateSingleClosetItem(
      { ...baseItem, id: 'P16', category: 'pants', imageUrl: '/images/P16.jpg' },
      rawCloset
    );
    assert.equal(validPants.valid, true);
    assert.equal(validPants.item?.id, 'P16');
    assert.equal(validPants.item?.imageUrl, '/images/P16.jpg');

    const validPantsLower = validateSingleClosetItem(
      { ...baseItem, id: 'p16', category: 'pants', imageUrl: '/images/p16.jpg' },
      rawCloset
    );
    assert.equal(validPantsLower.valid, true);
    assert.equal(validPantsLower.item?.id, 'P16');
    assert.equal(validPantsLower.item?.imageUrl, '/images/P16.jpg');

    const validPantsMismatched = validateSingleClosetItem(
      { ...baseItem, id: 'P16', category: 'pants', imageUrl: '/images/mismatched_photo.jpg' },
      rawCloset
    );
    assert.equal(validPantsMismatched.valid, true);
    assert.equal(validPantsMismatched.item?.imageUrl, '/images/P16.jpg');

    const shirtDraft = {
      id: 'S10',
      category: 'shirt',
      name: 'ネイビーシャツ',
      color: '濃紺',
      imageUrl: '/images/S10.jpg',
      seasonSleeve: '長袖・通年',
      dressScore: 3.5,
      comfortScore: 4.0,
      officeRecommendIds: ['P3', 'P8'],
      remoteRecommendIds: ['P1'],
      ngIds: ['P5'],
      ngReason: '同系色濃紺による作業着見え',
      notes: 'テストシャツ',
      measurements: { bodyLength: 72, chestWidth: 54 },
    };

    const switchedToPants = switchDraftItemCategory(shirtDraft, 'pants', rawCloset.items);
    assert.equal(switchedToPants.category, 'pants');
    assert.equal(switchedToPants.id, 'P16');
    assert.equal(switchedToPants.imageUrl, '/images/P16.jpg');
    assert.deepEqual(switchedToPants.officeRecommendIds, []);
    assert.deepEqual(switchedToPants.remoteRecommendIds, []);
    assert.deepEqual(switchedToPants.ngIds, []);
    assert.equal(switchedToPants.ngReason, 'なし');
    assert.equal(switchedToPants.measurements, undefined);
    assert.equal(validateSingleClosetItem(switchedToPants, rawCloset).valid, true);
  });

  test('TC 23: garment standardization (13-color palette, anchors, measurements, crop & resilience)', async () => {
    const rawCloset = getClosetFixture();

    const expectedPalette = [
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
    ];
    for (const color of expectedPalette) {
      assert.equal(isValidGarmentColor(color), true, `${color} must be a valid garment color`);
    }
    assert.equal(isValidGarmentColor('ネイビー'), false);
    assert.equal(isValidGarmentColor('水色'), false);
    assert.equal(isValidGarmentColor('インディゴ'), false);
    assert.equal(isValidGarmentColor(''), false);
    assert.equal(isValidGarmentColor(null), false);
    assert.equal(isValidGarmentColor(undefined), false);

    assert.ok(GARMENT_COLOR_ANCHOR_GUIDE.includes('白・生成り・ベージュの境界'));
    assert.ok(GARMENT_COLOR_ANCHOR_GUIDE.includes('生成り・ベージュ・グレージュ・ブラウンの境界'));
    assert.ok(GARMENT_COLOR_ANCHOR_GUIDE.includes('淡青・ブルー・濃紺の境界'));
    assert.ok(GARMENT_COLOR_ANCHOR_GUIDE.includes('濃紺と黒の境界'));
    assert.ok(GARMENT_COLOR_ANCHOR_GUIDE.includes('グレー各色'));
    assert.ok(GARMENT_COLOR_ANCHOR_GUIDE.includes('配色物・柄物・杢（メランジ）の主色決定ルール'));

    assert.equal(inferGarmentColor('白無地長袖シャツ', '清潔感'), '白');
    assert.equal(inferGarmentColor('生成りワーク長袖シャツ', 'エクリュ'), '生成り');
    assert.equal(inferGarmentColor('ベージュコットンチノパン', 'サンドベージュ'), 'ベージュ');
    assert.equal(inferGarmentColor('黒スウェットイージーパンツ'), '黒');
    assert.equal(inferGarmentColor('チャコールグレージョガーパンツ'), 'チャコール');
    assert.equal(inferGarmentColor('ライトグレースウェットジョガー'), 'ライトグレー');
    assert.equal(inferGarmentColor('グレージュチノトラウザー'), 'グレージュ');
    assert.equal(inferGarmentColor('ミディアムグレーイージースラックス'), 'ミディアムグレー');
    assert.equal(inferGarmentColor('濃インディゴ無地長袖シャツ'), '濃紺');
    assert.equal(inferGarmentColor('ネイビーピンストライプパンツ'), '濃紺');
    assert.equal(inferGarmentColor('ヒッコリー細ストライプパンツ'), '濃紺');
    assert.equal(inferGarmentColor('サックスシャンブレー長袖シャツ'), '淡青');
    assert.equal(inferGarmentColor('ブルーウォッシュデニム'), 'ブルー');
    assert.equal(inferGarmentColor('インディゴパッチワーク柄パンツ'), 'ブルー');
    assert.equal(inferGarmentColor('オリーブグリーンチノパン'), 'オリーブ');
    assert.equal(inferGarmentColor('モカブラウンシャツ'), 'ブラウン');

    const validShirtMeasurements = validateGarmentMeasurements(
      { bodyLength: 72.3, chestWidth: 54.8, shoulderWidth: 46.1, sleeveLength: 61.4, invalidField: 999 },
      'shirt'
    );
    assert.deepEqual(validShirtMeasurements, {
      bodyLength: 72.5,
      chestWidth: 55.0,
      shoulderWidth: 46.0,
      sleeveLength: 61.5,
    });

    const validPantsMeasurements = validateGarmentMeasurements(
      { waist: 82.2, inseam: 71.8, totalLength: 98.4, hemWidth: 18.2, bodyLength: 70 },
      'pants'
    );
    assert.deepEqual(validPantsMeasurements, {
      waist: 82.0,
      inseam: 72.0,
      totalLength: 98.5,
      hemWidth: 18.0,
    });

    assert.equal(validateGarmentMeasurements(null), undefined);
    assert.equal(validateGarmentMeasurements({ bodyLength: 5 }), undefined);
    assert.equal(validateGarmentMeasurements({ bodyLength: 300 }), undefined);
    assert.equal(validateGarmentMeasurements({ bodyLength: NaN }), undefined);

    const validBox = normalizeCropBox({ ymin: 80, xmin: 150, ymax: 920, xmax: 850 });
    assert.deepEqual(validBox, { ymin: 80, xmin: 150, ymax: 920, xmax: 850 });
    assert.equal(normalizeCropBox(null), undefined);
    assert.equal(normalizeCropBox({ ymin: 80, xmin: 80, ymax: 90, xmax: 90 }), undefined);
    assert.equal(normalizeCropBox({ ymin: '80', xmin: 100, ymax: 900, xmax: 800 }), undefined);

    const cropPlacement = calculateCropAndPlacement(1000, 1000, validBox, 0.06);
    assert.equal(cropPlacement.isCropped, true);
    assert.equal(cropPlacement.canvasWidth, 900);
    assert.equal(cropPlacement.canvasHeight, 1200);
    assert.ok(cropPlacement.destW <= 900 && cropPlacement.destH <= 1200);
    assert.ok(cropPlacement.destX >= 0 && cropPlacement.destY >= 0);

    const fallbackPlacement = calculateCropAndPlacement(1600, 1200, null);
    assert.equal(fallbackPlacement.isCropped, false);
    assert.equal(fallbackPlacement.srcX, 0);
    assert.equal(fallbackPlacement.srcY, 0);
    assert.equal(fallbackPlacement.srcW, 1600);
    assert.equal(fallbackPlacement.srcH, 1200);
    assert.equal(fallbackPlacement.destW, 900);
    assert.equal(fallbackPlacement.destH, 675);
    assert.equal(fallbackPlacement.destX, 0);
    assert.equal(fallbackPlacement.destY, Math.round((1200 - 675) / 2));

    await assert.rejects(
      async () => {
        await cropAndNormalizeGarmentImage('data:image/jpeg;base64,1234');
      },
      {
        name: 'Error',
        message: '画像の正規化にはブラウザ環境（Canvas）が必要です',
      }
    );

    const testP16Candidate = {
      id: 'P16',
      category: 'pants',
      name: '黒テーパードスラックス',
      color: '黒',
      imageUrl: '/images/P16.jpg',
      seasonSleeve: '通年',
      dressScore: 4.5,
      comfortScore: 4.0,
      officeRecommendIds: ['S1', 'S2', 'S3'],
      remoteRecommendIds: ['S4', 'S5'],
      ngIds: ['S8'],
      ngReason: 'なし',
      notes: '万能黒スラックス',
      measurements: { waist: 82, inseam: 72 },
      cropBox: { ymin: 100, xmin: 100, ymax: 900, xmax: 900 },
      garmentBox: { ymin: 100, xmin: 100, ymax: 900, xmax: 900 },
    };

    const p16ValidRes = validateSingleClosetItem(testP16Candidate, rawCloset);
    assert.equal(p16ValidRes.valid, true);
    assert.equal(p16ValidRes.item.color, '黒');
    assert.deepEqual(p16ValidRes.item.measurements, { waist: 82, inseam: 72 });
    assert.equal('cropBox' in p16ValidRes.item, false);
    assert.equal('garmentBox' in p16ValidRes.item, false);

    const noColorRes = validateSingleClosetItem({ ...testP16Candidate, color: undefined }, rawCloset);
    assert.equal(noColorRes.valid, true);
    assert.equal(noColorRes.item.color, undefined);
    assert.ok(noColorRes.warning.includes('未設定'));
    assert.equal(noColorRes.item.notes, testP16Candidate.notes);

    const navyRes = validateSingleClosetItem({ ...testP16Candidate, color: 'ネイビー' }, rawCloset);
    assert.equal(navyRes.valid, true);
    assert.equal(navyRes.item.color, undefined);
    assert.equal(navyRes.unconfirmedColorHint, 'ネイビー');
    assert.ok(navyRes.item.notes.includes('（色の目安：ネイビー ※13色パレット外のため未確定）'));

    const beigeRes = validateSingleClosetItem({ ...testP16Candidate, color: 'ベージュ' }, rawCloset);
    assert.equal(beigeRes.valid, true);
    assert.equal(beigeRes.item.color, 'ベージュ');

    const lavenderRes = validateSingleClosetItem({ ...testP16Candidate, color: 'ラベンダー' }, rawCloset);
    assert.equal(lavenderRes.valid, true);
    assert.equal(lavenderRes.item.color, undefined);
    assert.equal(lavenderRes.unconfirmedColorHint, 'ラベンダー');
    assert.ok(lavenderRes.item.notes.includes('（色の目安：ラベンダー ※13色パレット外のため未確定）'));

    const legacyDataWithoutColor = {
      items: rawCloset.items.map((item) => {
        const { color: _c, ...rest } = item;
        return rest;
      }),
    };
    const legacyLoadRes = validateClosetDataSchema(legacyDataWithoutColor);
    assert.equal(legacyLoadRes.valid, true);
    assert.equal(legacyLoadRes.data.items[0].color, undefined);

    const legacyDataWithOldColor = {
      items: [{ ...rawCloset.items[0], color: 'ネイビー' }, ...rawCloset.items.slice(1)],
    };
    const oldColorLoadRes = validateClosetDataSchema(legacyDataWithOldColor);
    assert.equal(oldColorLoadRes.valid, true);
    assert.equal(oldColorLoadRes.data.items[0].color, undefined);

    const confirmedLoadRes = validateClosetDataSchema(rawCloset);
    assert.equal(confirmedLoadRes.valid, true);
    assert.equal(confirmedLoadRes.data.items[0].color, '濃紺');
    assert.equal(confirmedLoadRes.data.items[1].color, '白');
  });

  test('TC 25: batch garment registration (deterministic IDs, non-blocking color, partial merge & bounds)', () => {
    const rawCloset = getClosetFixture();

    assert.equal(MAX_BATCH_GARMENTS, 3, 'MAX_BATCH_GARMENTS must be 3');

    assert.equal(
      appendUnconfirmedColorNote('', 'ラベンダー'),
      '（色の目安：ラベンダー ※13色パレット外のため未確定）'
    );
    assert.equal(
      appendUnconfirmedColorNote('白オックスフォードシャツ', 'ラベンダー'),
      '白オックスフォードシャツ （色の目安：ラベンダー ※13色パレット外のため未確定）'
    );
    const withHint = '白オックスフォードシャツ （色の目安：ラベンダー ※13色パレット外のため未確定）';
    assert.equal(appendUnconfirmedColorNote(withHint, 'ラベンダー'), withHint);
    assert.equal(appendUnconfirmedColorNote('メモ', ''), 'メモ');
    assert.equal(appendUnconfirmedColorNote('メモ', '   '), 'メモ');

    const baseShirtCandidate = {
      id: 'S10',
      category: 'shirt',
      name: 'テストシャツ',
      imageUrl: '/images/S10.jpg',
      seasonSleeve: '長袖・通年',
      dressScore: 3.5,
      comfortScore: 4.0,
      officeRecommendIds: ['P1', 'P2'],
      remoteRecommendIds: ['P3'],
      ngIds: ['P5'],
      ngReason: '同系色',
      notes: 'テストシャツメモ',
    };

    const lavenderShirtRes = validateSingleClosetItem(
      { ...baseShirtCandidate, color: 'ラベンダー' },
      rawCloset
    );
    assert.equal(lavenderShirtRes.valid, true);
    assert.equal(lavenderShirtRes.item.color, undefined);
    assert.equal(lavenderShirtRes.unconfirmedColorHint, 'ラベンダー');
    assert.ok(lavenderShirtRes.item.notes.includes('（色の目安：ラベンダー ※13色パレット外のため未確定）'));
    assert.ok(lavenderShirtRes.warning.includes('13色パレット外'));

    const noColorShirtRes = validateSingleClosetItem(
      { ...baseShirtCandidate, color: undefined },
      rawCloset
    );
    assert.equal(noColorShirtRes.valid, true);
    assert.equal(noColorShirtRes.item.color, undefined);
    assert.equal(noColorShirtRes.unconfirmedColorHint, undefined);
    assert.equal(noColorShirtRes.item.notes, baseShirtCandidate.notes);
    assert.ok(noColorShirtRes.warning.includes('未設定'));

    const invalidScoreRes1 = validateSingleClosetItem({ ...baseShirtCandidate, color: '白', dressScore: 0.5 }, rawCloset);
    assert.equal(invalidScoreRes1.valid, false);
    assert.ok(invalidScoreRes1.error.includes('dressScore'));

    assert.equal(
      validateSingleClosetItem({ ...baseShirtCandidate, color: '白', dressScore: 9.0 }, rawCloset).valid,
      false
    );
    assert.equal(
      validateSingleClosetItem({ ...baseShirtCandidate, color: '白', comfortScore: 6.0 }, rawCloset).valid,
      false
    );
    assert.equal(
      validateSingleClosetItem({ ...baseShirtCandidate, id: 'P16', color: '白' }, rawCloset).valid,
      false
    );

    const invalidMeasurementRes = validateSingleClosetItem(
      { ...baseShirtCandidate, color: '白', measurements: { bodyLength: 300 } },
      rawCloset
    );
    assert.equal(invalidMeasurementRes.valid, false);
    assert.ok(invalidMeasurementRes.error.includes('10〜200cm'));

    const sanitizedDraft = sanitizeDraftPeerReferences(
      {
        category: 'shirt',
        officeRecommendIds: ['P1', 'P999', 'S1', 'P16'],
        remoteRecommendIds: ['P2', 'P17'],
        ngIds: ['P3', 'INVALID'],
      },
      rawCloset
    );
    assert.deepEqual(sanitizedDraft.officeRecommendIds, ['P1']);
    assert.deepEqual(sanitizedDraft.remoteRecommendIds, ['P2']);
    assert.deepEqual(sanitizedDraft.ngIds, ['P3']);

    const testDrafts = [
      { category: 'shirt', name: 'シャツ1' },
      { category: 'pants', name: 'パンツ1' },
      { category: 'shirt', name: 'シャツ2' },
    ];
    const assignedAll = assignSequentialIdsForBatch(rawCloset.items, testDrafts);
    assert.equal(assignedAll[0].id, 'S10');
    assert.equal(assignedAll[0].imageUrl, '/images/S10.jpg');
    assert.equal(assignedAll[1].id, 'P16');
    assert.equal(assignedAll[1].imageUrl, '/images/P16.jpg');
    assert.equal(assignedAll[2].id, 'S11');
    assert.equal(assignedAll[2].imageUrl, '/images/S11.jpg');

    const assignedWithSkip = assignSequentialIdsForBatch(rawCloset.items, testDrafts, [false, true, true]);
    assert.equal(assignedWithSkip[0].id, undefined);
    assert.equal(assignedWithSkip[1].id, 'P16');
    assert.equal(assignedWithSkip[2].id, 'S10');

    assert.equal(
      assignSequentialIdsForBatch(rawCloset.items, [{ category: 'shirt', name: '単独シャツ' }])[0].id,
      'S10'
    );
    const assignedPair = assignSequentialIdsForBatch(rawCloset.items, [
      { category: 'shirt', name: 'シャツ' },
      { category: 'pants', name: 'パンツ' },
    ]);
    assert.equal(assignedPair[0].id, 'S10');
    assert.equal(assignedPair[1].id, 'P16');

    const mergeRes = validateAndMergeBatchGarments(rawCloset, {
      garments: [
        {
          category: 'shirt',
          name: 'ベージュリネンシャツ',
          color: 'ラベンダー',
          seasonSleeve: '春夏・長袖',
          dressScore: 3.5,
          comfortScore: 4.5,
          officeRecommendIds: ['P1'],
          remoteRecommendIds: ['P2'],
          ngIds: ['P3'],
          ngReason: '同系色',
          notes: '軽快なリネン',
        },
        {
          category: 'pants',
          name: 'ライトグレーイージーパンツ',
          color: 'ライトグレー',
          seasonSleeve: '通年',
          dressScore: 4.0,
          comfortScore: 4.0,
          officeRecommendIds: ['S1'],
          remoteRecommendIds: ['S2'],
          ngIds: ['S3'],
          ngReason: 'なし',
          notes: '快適スラックス',
        },
        {
          category: 'shirt',
          name: '生成りバンドカラーシャツ',
          color: '生成り',
          seasonSleeve: '通年',
          dressScore: 3.5,
          comfortScore: 4.0,
          officeRecommendIds: ['P4'],
          remoteRecommendIds: ['P5'],
          ngIds: [],
          ngReason: 'なし',
          notes: '柔らかい風合い',
        },
      ],
    });
    assert.equal(mergeRes.valid, true);
    assert.equal(mergeRes.appliedCount, 3);
    assert.equal(mergeRes.failedCount, 0);
    assert.equal(mergeRes.skippedCount, 0);
    assert.equal(mergeRes.remainingDrafts.length, 0);
    assert.equal(mergeRes.results.length, 3);

    const mergedS10 = mergeRes.data.items.find((i) => i.id === 'S10');
    assert.ok(mergedS10);
    assert.equal(mergedS10.color, undefined);
    assert.ok(mergedS10.notes.includes('（色の目安：ラベンダー ※13色パレット外のため未確定）'));
    assert.equal(mergeRes.data.items.find((i) => i.id === 'P16').color, 'ライトグレー');
    assert.equal(mergeRes.data.items.find((i) => i.id === 'S11').color, '生成り');
    assert.ok(mergeRes.data.items.find((i) => i.id === 'P1').officeRecommendIds.includes('S10'));

    const intraRes = validateAndMergeBatchGarments(rawCloset, {
      garments: [
        {
          category: 'shirt',
          name: 'シャツS10候補',
          color: '白',
          seasonSleeve: '通年',
          dressScore: 4.0,
          comfortScore: 4.0,
          officeRecommendIds: ['P1'],
          remoteRecommendIds: [],
          ngIds: [],
          ngReason: 'なし',
          notes: '1着目',
        },
        {
          category: 'pants',
          name: 'パンツP16候補',
          color: '黒',
          seasonSleeve: '通年',
          dressScore: 4.0,
          comfortScore: 4.0,
          officeRecommendIds: ['S10', 'S1'],
          remoteRecommendIds: [],
          ngIds: [],
          ngReason: 'なし',
          notes: '2着目',
        },
      ],
    });
    assert.equal(intraRes.valid, true);
    assert.equal(intraRes.appliedCount, 2);
    const registeredP16 = intraRes.data.items.find((i) => i.id === 'P16');
    const registeredS10 = intraRes.data.items.find((i) => i.id === 'S10');
    assert.equal(registeredP16.officeRecommendIds.includes('S10'), false);
    assert.ok(registeredP16.officeRecommendIds.includes('S1'));
    assert.equal(registeredS10.officeRecommendIds.includes('P16'), false);

    const partialRes = validateAndMergeBatchGarments(rawCloset, [
      {
        category: 'shirt',
        name: '白ブロードシャツ',
        color: '白',
        seasonSleeve: '長袖・通年',
        dressScore: 4.0,
        comfortScore: 3.5,
        officeRecommendIds: ['P1'],
        remoteRecommendIds: [],
        ngIds: [],
        ngReason: 'なし',
        notes: '定番白シャツ',
      },
      {
        category: 'pants',
        name: '不正スコアパンツ',
        color: '黒',
        seasonSleeve: '通年',
        dressScore: 9.0,
        comfortScore: 4.0,
        officeRecommendIds: ['S1'],
        remoteRecommendIds: [],
        ngIds: [],
        ngReason: 'なし',
        notes: '不正アイテム',
      },
      {
        category: 'shirt',
        name: '濃紺オックスフォードシャツ',
        color: '濃紺',
        seasonSleeve: '長袖・通年',
        dressScore: 4.0,
        comfortScore: 4.0,
        officeRecommendIds: ['P2'],
        remoteRecommendIds: [],
        ngIds: [],
        ngReason: 'なし',
        notes: '定番紺シャツ',
      },
    ]);
    assert.equal(partialRes.valid, true);
    assert.equal(partialRes.appliedCount, 2);
    assert.equal(partialRes.failedCount, 1);
    assert.equal(partialRes.remainingDrafts.length, 1);
    assert.equal(partialRes.remainingDrafts[0].name, '不正スコアパンツ');
    assert.equal(partialRes.results[0].status, 'applied');
    assert.equal(partialRes.results[0].assignedId, 'S10');
    assert.equal(partialRes.results[1].status, 'failed');
    assert.equal(partialRes.results[1].assignedId, undefined);
    assert.ok(partialRes.results[1].error.includes('dressScore'));
    assert.equal(partialRes.results[2].status, 'applied');
    assert.equal(partialRes.results[2].assignedId, 'S11');
    assert.equal(partialRes.data.items.some((i) => i.id === 'P16'), false);
    assert.equal(partialRes.data.items.find((i) => i.id === 'S1').officeRecommendIds.includes('P16'), false);

    const failThenSuccessRes = validateAndMergeBatchGarments(rawCloset, [
      {
        category: 'shirt',
        name: '失敗シャツ',
        color: '白',
        seasonSleeve: '通年',
        dressScore: 9.0,
        comfortScore: 4.0,
        officeRecommendIds: ['P1'],
        remoteRecommendIds: [],
        ngIds: [],
        ngReason: 'なし',
        notes: '1着目失敗',
      },
      {
        category: 'shirt',
        name: '後続成功シャツ',
        color: '白',
        seasonSleeve: '通年',
        dressScore: 4.0,
        comfortScore: 4.0,
        officeRecommendIds: ['P1'],
        remoteRecommendIds: [],
        ngIds: [],
        ngReason: 'なし',
        notes: '2着目成功',
      },
    ]);
    assert.equal(failThenSuccessRes.valid, true);
    assert.equal(failThenSuccessRes.appliedCount, 1);
    assert.equal(failThenSuccessRes.failedCount, 1);
    assert.equal(failThenSuccessRes.results[0].status, 'failed');
    assert.equal(failThenSuccessRes.results[0].assignedId, undefined);
    assert.equal(failThenSuccessRes.results[1].status, 'applied');
    assert.equal(failThenSuccessRes.results[1].assignedId, 'S10');
    assert.equal(failThenSuccessRes.data.items.find((i) => i.id === 'S10').name, '後続成功シャツ');

    const fixedDrafts = partialRes.remainingDrafts.map((d) => ({ ...d, dressScore: 4.0 }));
    const retryRes = validateAndMergeBatchGarments(partialRes.data, fixedDrafts);
    assert.equal(retryRes.valid, true);
    assert.equal(retryRes.appliedCount, 1);
    assert.equal(retryRes.results[0].assignedId, 'P16');
    assert.ok(retryRes.data.items.find((i) => i.id === 'P16'));

    const emptyRes = validateAndMergeBatchGarments(rawCloset, { garments: [] });
    assert.equal(emptyRes.valid, false);
    assert.ok(emptyRes.error.includes('1〜3着'));
    assert.equal(validateAndMergeBatchGarments(rawCloset, []).valid, false);

    const fourItems = Array.from({ length: 4 }, (_, idx) => ({
      category: 'shirt',
      name: `S${idx + 1}`,
      color: '白',
      seasonSleeve: '通年',
      dressScore: 3,
      comfortScore: 3,
      officeRecommendIds: [],
      remoteRecommendIds: [],
      ngIds: [],
      ngReason: '',
      notes: '',
    }));
    const fourItemsRes = validateAndMergeBatchGarments(rawCloset, fourItems);
    assert.equal(fourItemsRes.valid, false);
    assert.ok(fourItemsRes.error.includes('最大3着'));

    const oneItemRes = validateAndMergeBatchGarments(rawCloset, [fourItems[0]]);
    assert.equal(oneItemRes.valid, true);
    assert.equal(oneItemRes.appliedCount, 1);

    const twoItemsRes = validateAndMergeBatchGarments(rawCloset, [fourItems[0], fourItems[1]]);
    assert.equal(twoItemsRes.valid, true);
    assert.equal(twoItemsRes.appliedCount, 2);
  });

  test('TC 26: batch parse guards, duplicate ID rejection & Drive retry queue persistence', async () => {
    const rawCloset = getClosetFixture();

    const parsedRawWithIds = parseSyncInputJson(
      JSON.stringify([
        { id: 'S1', category: 'shirt', name: '既存シャツ' },
        { id: 'S2', category: 'shirt', name: '既存シャツ2' },
      ]),
      rawCloset.items
    );
    assert.equal(parsedRawWithIds.kind, 'invalid');
    assert.ok(parsedRawWithIds.error.includes('ID付きの服配列はまとめ撮り一括登録できません'));

    const parsedRawWithoutIds = parseSyncInputJson(
      JSON.stringify([
        { category: 'shirt', name: '新規シャツ1' },
        { category: 'pants', name: '新規パンツ1' },
      ]),
      rawCloset.items
    );
    assert.equal(parsedRawWithoutIds.kind, 'batch_garments');
    assert.equal(parsedRawWithoutIds.batchGarments.length, 2);

    const parsedExistingId = parseSyncInputJson(
      JSON.stringify({ garments: [{ id: 'S1', category: 'shirt', name: 'S1重複シャツ' }] }),
      rawCloset.items
    );
    assert.equal(parsedExistingId.kind, 'invalid');
    assert.equal(parsedExistingId.existingIdConflict, 'S1');
    assert.ok(parsedExistingId.error.includes('既存アイテム（ID: S1）が含まれています'));

    const parsedValidBatch = parseSyncInputJson(
      JSON.stringify({ garments: [{ category: 'shirt', name: '新規シャツA', color: '白' }] }),
      rawCloset.items
    );
    assert.equal(parsedValidBatch.kind, 'batch_garments');
    assert.equal(parsedValidBatch.batchGarments.length, 1);

    const mergeDupRes = validateAndMergeBatchGarments(rawCloset, [
      {
        id: 'S1',
        category: 'shirt',
        name: 'S1上書き試行',
        color: '白',
        seasonSleeve: '通年',
        dressScore: 4.0,
        comfortScore: 4.0,
        officeRecommendIds: [],
        remoteRecommendIds: [],
        ngIds: [],
        ngReason: '',
        notes: '上書き試行',
      },
      {
        category: 'pants',
        name: '正常パンツ',
        color: '黒',
        seasonSleeve: '通年',
        dressScore: 4.0,
        comfortScore: 4.0,
        officeRecommendIds: [],
        remoteRecommendIds: [],
        ngIds: [],
        ngReason: '',
        notes: '2着目は正常',
      },
    ]);
    assert.equal(mergeDupRes.valid, true);
    assert.equal(mergeDupRes.appliedCount, 1);
    assert.equal(mergeDupRes.failedCount, 1);
    assert.equal(mergeDupRes.results[0].status, 'failed');
    assert.ok(mergeDupRes.results[0].error.includes('既存アイテム（ID: S1）と重複しています'));
    assert.equal(
      mergeDupRes.data.items.find((i) => i.id === 'S1').name,
      rawCloset.items.find((i) => i.id === 'S1').name
    );

    assert.deepEqual(parseFailedDriveUploads(null), []);
    assert.deepEqual(parseFailedDriveUploads('invalid json {'), []);
    assert.deepEqual(parseFailedDriveUploads('{"not": "array"}'), []);
    const normalizedParsed = parseFailedDriveUploads(
      JSON.stringify([
        { itemId: '  s10  ', label: '3:4正規化版' },
        { itemId: 'S10', label: '重複アイテム' },
        { itemId: 'p16' },
      ])
    );
    assert.equal(normalizedParsed.length, 2);
    assert.equal(normalizedParsed[0].itemId, 'S10');
    assert.equal(normalizedParsed[0].label, '3:4正規化版');
    assert.equal(normalizedParsed[1].itemId, 'P16');
    assert.equal(normalizedParsed[1].label, '3:4正規化版');

    const mockStorageMap = new Map();
    const mockStorage = {
      getItem: (k) => mockStorageMap.get(k) ?? null,
      setItem: (k, v) => mockStorageMap.set(k, String(v)),
      removeItem: (k) => mockStorageMap.delete(k),
    };

    saveFailedDriveUploadsToStorage(mockStorage, [
      { itemId: 'S10', label: '3:4正規化版', failedAt: 1700000000000 },
      { itemId: 'P16', label: '元画像フォールバック', failedAt: 1700000000001 },
    ]);
    assert.ok(mockStorageMap.has(FAILED_DRIVE_UPLOADS_STORAGE_KEY));
    const rawSavedJson = mockStorageMap.get(FAILED_DRIVE_UPLOADS_STORAGE_KEY);
    assert.equal(rawSavedJson.includes('dataUrl'), false);
    assert.ok(rawSavedJson.includes('S10') && rawSavedJson.includes('P16'));

    const reloadedFailed = loadFailedDriveUploadsFromStorage(mockStorage);
    assert.equal(reloadedFailed.length, 2);
    assert.equal(reloadedFailed[0].itemId, 'S10');
    assert.equal(reloadedFailed[1].itemId, 'P16');

    saveFailedDriveUploadsToStorage(mockStorage, [reloadedFailed[1]]);
    const partialRemaining = loadFailedDriveUploadsFromStorage(mockStorage);
    assert.equal(partialRemaining.length, 1);
    assert.equal(partialRemaining[0].itemId, 'P16');

    saveFailedDriveUploadsToStorage(mockStorage, []);
    assert.equal(mockStorageMap.has(FAILED_DRIVE_UPLOADS_STORAGE_KEY), false);
    assert.deepEqual(loadFailedDriveUploadsFromStorage(mockStorage), []);

    const uploadedPayloads = [];
    const mockIndexedDBImages = {
      S10: 'data:image/jpeg;base64,s10_cropped_normalized_3x4_data',
    };
    const retryProcessResult = await processDriveRetryUploads(
      [
        { itemId: 'S10', label: '3:4正規化版' },
        { itemId: 'P16', label: '3:4正規化版' },
      ],
      async (id) => mockIndexedDBImages[id] ?? null,
      async (payload) => {
        uploadedPayloads.push(payload);
        return { ok: true };
      }
    );
    assert.deepEqual(retryProcessResult.succeededItemIds, ['S10']);
    assert.equal(uploadedPayloads.length, 1);
    assert.equal(uploadedPayloads[0].itemId, 'S10');
    assert.equal(uploadedPayloads[0].dataUrl, 'data:image/jpeg;base64,s10_cropped_normalized_3x4_data');
    assert.deepEqual(retryProcessResult.failedItemIds, ['P16']);
    assert.deepEqual(retryProcessResult.missingImageItemIds, ['P16']);
    assert.equal(uploadedPayloads.some((p) => p.itemId === 'P16'), false);

    const uploadedWithRejection = [];
    const rejectionResult = await processDriveRetryUploads(
      [
        { itemId: 'P17', label: '3:4正規化版' },
        { itemId: 'S11', label: '3:4正規化版' },
      ],
      async (id) => {
        if (id === 'P17') {
          throw new Error('Simulated IndexedDB / FileReader read rejection');
        }
        if (id === 'S11') {
          return 'data:image/jpeg;base64,s11_valid_data';
        }
        return null;
      },
      async (payload) => {
        uploadedWithRejection.push(payload);
        return { ok: true };
      }
    );
    assert.deepEqual(rejectionResult.succeededItemIds, ['S11']);
    assert.deepEqual(rejectionResult.failedItemIds, ['P17']);
    assert.deepEqual(rejectionResult.readErrorItemIds, ['P17']);
    assert.equal(uploadedWithRejection.length, 1);
    assert.equal(uploadedWithRejection[0].itemId, 'S11');
  });

  test('TC 31: duplicate detection and merge (date preservation & tombstone safety)', () => {
    const mockClosetData = {
      updatedAt: 1000,
      items: [
        {
          id: 'S36',
          category: 'shirt',
          name: 'ライトグレーロゴパーカー',
          color: 'ライトグレー',
          imageUrl: '/images/S36.jpg',
          seasonSleeve: '秋冬・長袖',
          dressScore: 2.0,
          comfortScore: 5.0,
          officeRecommendIds: [],
          remoteRecommendIds: ['P1', 'P2'],
          ngIds: ['P3'],
          ngReason: '部屋着専用',
          notes: '裏起毛プルオーバー',
        },
        {
          id: 'S41',
          category: 'shirt',
          name: 'ライトグレーロゴパーカー（重複）',
          color: 'ライトグレー',
          imageUrl: '/images/S41.jpg',
          seasonSleeve: '秋冬・長袖',
          dressScore: 2.0,
          comfortScore: 5.0,
          officeRecommendIds: [],
          remoteRecommendIds: ['P2', 'P4'],
          ngIds: ['P5'],
          ngReason: '同系色',
          notes: '裏起毛プルオーバー重複',
        },
        {
          id: 'P1',
          category: 'pants',
          name: '濃紺パンツ',
          color: '濃紺',
          imageUrl: '/images/P1.jpg',
          seasonSleeve: '通年',
          dressScore: 3.5,
          comfortScore: 4.0,
          officeRecommendIds: [],
          remoteRecommendIds: ['S36', 'S41'],
          ngIds: [],
          ngReason: '',
          notes: '',
        },
      ],
    };

    const mockWearHistory = [
      { id: '2026-11-01_100', date: '2026-11-01', shirtId: 'S41', pantsId: 'P1', scene: 'remote', timestamp: 100 },
      { id: '2026-11-02_200', date: '2026-11-02', shirtId: 'S36', pantsId: 'P1', scene: 'remote', timestamp: 200 },
    ];

    const mockWifeNgPairs = [
      { shirtId: 'S41', pantsId: 'P1', reason: 'フードがだらしない', createdAt: '2026-11-01T12:00:00Z' },
    ];

    const selections = [{ survivorId: 'S36', removedIds: ['S41'], included: true }];

    const preview = previewDuplicateMerge({
      closetData: mockClosetData,
      wearHistory: mockWearHistory,
      wifeNgPairs: mockWifeNgPairs,
      selections,
    });
    assert.equal(preview.totalRemovedCount, 1);
    assert.equal(preview.affectedWearRecordsCount, 1);
    assert.equal(preview.affectedWifeNgCount, 1);
    assert.equal(preview.affectedPeerItemsCount, 1);
    assert.equal(preview.itemsAfterCount, 2);

    const res = executeDuplicateMerge({
      closetData: mockClosetData,
      wearHistory: mockWearHistory,
      wifeNgPairs: mockWifeNgPairs,
      selections,
    });

    assert.equal(res.ok, true);
    assert.equal(res.mergedCount, 1);
    assert.deepEqual(res.removedItemIds, ['S41']);
    assert.equal(res.closetData.items.length, 2);

    const survivorItem = res.closetData.items.find((it) => it.id === 'S36');
    assert.ok(survivorItem);
    assert.ok(!res.closetData.items.some((it) => it.id === 'S41'));
    assert.ok(survivorItem.remoteRecommendIds.includes('P4'));
    assert.ok(survivorItem.ngIds.includes('P5'));

    const peerP1 = res.closetData.items.find((it) => it.id === 'P1');
    assert.ok(!peerP1.remoteRecommendIds.includes('S41'));
    assert.equal(peerP1.remoteRecommendIds.filter((id) => id === 'S36').length, 1);

    const updatedRec = res.wearHistory.find((r) => r.date === '2026-11-01');
    assert.ok(updatedRec);
    assert.equal(updatedRec.date, '2026-11-01');
    assert.equal(updatedRec.shirtId, 'S36');
    assert.equal(updatedRec.timestamp, 101);
    assert.equal(updatedRec.id, '2026-11-01_101');
    assert.equal(res.tombstones.deletedWearMap['2026-11-01_100'], 101);

    assert.equal(res.wifeNgPairs.length, 1);
    assert.equal(res.wifeNgPairs[0].shirtId, 'S36');
    assert.equal(res.wifeNgPairs[0].pantsId, 'P1');
    assert.ok(res.tombstones.deletedWifeNgMap['S41_P1'] > 0);

    assert.equal(computeHammingDistance('ffffffffffffffff', 'ffffffffffffffff'), 0);
    assert.equal(computeHammingDistance('ffffffffffffffff', '0000000000000000'), 64);
    assert.equal(computeHammingDistance('1234567890abcdef', '1234567890abcdee'), 1);
  });

  test('TC 43: single-item Drive failure merge & isolated pending retry recovery', async () => {
    const storageMap = new Map();
    const mockStorage = {
      getItem: (k) => storageMap.get(k) ?? null,
      setItem: (k, v) => storageMap.set(k, String(v)),
      removeItem: (k) => mockStorageMapDelete(k),
    };
    function mockStorageMapDelete(k) {
      storageMap.delete(k);
    }

    const merged1 = mergeFailedDriveUploads([], [
      { itemId: 's10', label: '3:4正規化版', failedAt: 1700000001000 },
    ]);
    assert.equal(merged1.length, 1);
    assert.equal(merged1[0].itemId, 'S10');
    saveFailedDriveUploadsToStorage(mockStorage, merged1);

    const restored = loadFailedDriveUploadsFromStorage(mockStorage);
    const merged2 = mergeFailedDriveUploads(restored, [
      { itemId: 'S10', label: '元画像フォールバック', failedAt: 1700000002000 },
      { itemId: 'p16', label: '3:4正規化版', failedAt: 1700000003000 },
    ]);
    assert.equal(merged2.length, 2);
    assert.equal(merged2[0].label, '元画像フォールバック');
    assert.equal(merged2[1].itemId, 'P16');
    saveFailedDriveUploadsToStorage(mockStorage, merged2);

    const storeImages = {
      S10: 'data:image/jpeg;base64,s10_img',
      P16: 'data:image/jpeg;base64,p16_img',
    };
    const uploadedIds = [];
    const retryRes = await processDriveRetryUploads(
      loadFailedDriveUploadsFromStorage(mockStorage),
      async (id) => storeImages[id] ?? null,
      async (payload) => {
        uploadedIds.push(payload.itemId);
        return { ok: true };
      }
    );
    assert.deepEqual(retryRes.succeededItemIds, ['S10', 'P16']);
    assert.deepEqual(retryRes.failedItemIds, []);
    assert.deepEqual(uploadedIds, ['S10', 'P16']);

    const stillFailed = merged2.filter((item) => retryRes.failedItemIds.includes(item.itemId));
    saveFailedDriveUploadsToStorage(mockStorage, stillFailed);
    assert.equal(storageMap.has(FAILED_DRIVE_UPLOADS_STORAGE_KEY), false);

    const localSaveFailureEntry = {
      itemId: 'S12',
      label: '3:4正規化版',
      failedAt: 1700000004000,
      needsLocalSave: true,
      pendingImageKey: 'PENDING_RETRY_S12',
    };
    saveFailedDriveUploadsToStorage(mockStorage, [localSaveFailureEntry]);
    const rawLocalFailJson = storageMap.get(FAILED_DRIVE_UPLOADS_STORAGE_KEY);
    assert.equal(rawLocalFailJson.includes('dataUrl'), false);
    const restoredLocalFail = loadFailedDriveUploadsFromStorage(mockStorage);
    assert.equal(restoredLocalFail.length, 1);
    assert.equal(restoredLocalFail[0].needsLocalSave, true);
    assert.equal(restoredLocalFail[0].pendingImageKey, 'PENDING_RETRY_S12');

    const tamperedParsed = parseFailedDriveUploads(
      JSON.stringify([
        { itemId: 'S12', label: '3:4正規化版', needsLocalSave: true, pendingImageKey: 'PENDING_RETRY_S99' },
      ])
    );
    assert.equal(tamperedParsed[0].pendingImageKey, undefined);

    let uploadCalledDuringSaveFail = false;
    let cleanupCalledDuringSaveFail = false;
    const saveFailRes = await processDriveRetryUploads(
      restoredLocalFail,
      async () => null,
      async () => {
        uploadCalledDuringSaveFail = true;
        return { ok: true };
      },
      {
        hasDriveConfig: true,
        recoverLocalImageFn: async () => ({
          blob: { size: 123 },
          dataUrl: 'data:image/jpeg;base64,s12_recovered',
        }),
        saveImageBlobFn: async () => {
          throw new Error('IndexedDB quota exceeded');
        },
        cleanupRecoveredImageFn: async () => {
          cleanupCalledDuringSaveFail = true;
        },
      }
    );
    assert.equal(uploadCalledDuringSaveFail, false);
    assert.equal(cleanupCalledDuringSaveFail, false);
    assert.deepEqual(saveFailRes.locallySavedItemIds, []);
    assert.deepEqual(saveFailRes.failedItemIds, ['S12']);

    const savedStoreImages = {};
    const stagedStore = {
      PENDING_RETRY_S12: { blob: { size: 456 }, dataUrl: 'data:image/jpeg;base64,s12_photo_A' },
    };
    const saveOkDriveFailRes = await processDriveRetryUploads(
      restoredLocalFail,
      async (id) => savedStoreImages[id] ?? null,
      async () => ({ ok: false, error: 'Network offline' }),
      {
        hasDriveConfig: true,
        recoverLocalImageFn: async (item) =>
          stagedStore[item.pendingImageKey || `PENDING_RETRY_${item.itemId}`] ?? null,
        saveImageBlobFn: async (id) => {
          savedStoreImages[id] = 'data:image/jpeg;base64,s12_photo_A';
        },
        cleanupRecoveredImageFn: async (item) => {
          delete stagedStore[item.pendingImageKey || `PENDING_RETRY_${item.itemId}`];
        },
      }
    );
    assert.deepEqual(saveOkDriveFailRes.locallySavedItemIds, ['S12']);
    assert.deepEqual(saveOkDriveFailRes.failedItemIds, ['S12']);
    assert.equal(savedStoreImages.S12, 'data:image/jpeg;base64,s12_photo_A');
    assert.equal(stagedStore.PENDING_RETRY_S12, undefined);

    const locallySavedSet = new Set(saveOkDriveFailRes.locallySavedItemIds);
    const nextFailedQueue = restoredLocalFail
      .filter((it) => saveOkDriveFailRes.failedItemIds.includes(it.itemId))
      .map((it) => {
        if (!locallySavedSet.has(it.itemId)) return it;
        const { needsLocalSave: _f, pendingImageKey: _k, cropBox: _c, ...rest } = it;
        return rest;
      });
    assert.equal(nextFailedQueue[0].needsLocalSave, undefined);
    assert.equal(nextFailedQueue[0].pendingImageKey, undefined);

    let recoverCalledAfterLocalSave = false;
    const uploadedAfterLocalSave = [];
    const driveRetryAfterSaveRes = await processDriveRetryUploads(
      nextFailedQueue,
      async (id) => savedStoreImages[id] ?? null,
      async (payload) => {
        uploadedAfterLocalSave.push(payload);
        return { ok: true };
      },
      {
        hasDriveConfig: true,
        recoverLocalImageFn: async () => {
          recoverCalledAfterLocalSave = true;
          return null;
        },
        saveImageBlobFn: async () => {},
      }
    );
    assert.equal(recoverCalledAfterLocalSave, false);
    assert.deepEqual(driveRetryAfterSaveRes.succeededItemIds, ['S12']);
    assert.equal(uploadedAfterLocalSave[0].dataUrl, 'data:image/jpeg;base64,s12_photo_A');

    const savedLocalOnlyImages = {};
    let uploadCalledWithoutGas = false;
    const localOnlyRetryRes = await processDriveRetryUploads(
      restoredLocalFail,
      async (id) => savedLocalOnlyImages[id] ?? null,
      async () => {
        uploadCalledWithoutGas = true;
        return { ok: true };
      },
      {
        hasDriveConfig: false,
        recoverLocalImageFn: async () => ({
          blob: { size: 789 },
          dataUrl: 'data:image/jpeg;base64,s12_local_only',
        }),
        saveImageBlobFn: async (id) => {
          savedLocalOnlyImages[id] = 'data:image/jpeg;base64,s12_local_only';
        },
      }
    );
    assert.equal(uploadCalledWithoutGas, false);
    assert.deepEqual(localOnlyRetryRes.locallySavedItemIds, ['S12']);
    assert.deepEqual(localOnlyRetryRes.succeededItemIds, ['S12']);
    assert.deepEqual(localOnlyRetryRes.failedItemIds, []);

    let recoverCalledForBatch = false;
    const batchGuardRes = await processDriveRetryUploads(
      [{ itemId: 'P18', label: '3:4正規化版' }],
      async () => null,
      async () => ({ ok: true }),
      {
        hasDriveConfig: true,
        recoverLocalImageFn: async () => {
          recoverCalledForBatch = true;
          return { blob: { size: 1 }, dataUrl: 'data:image/jpeg;base64,wrong' };
        },
        saveImageBlobFn: async () => {},
      }
    );
    assert.equal(recoverCalledForBatch, false);
    assert.deepEqual(batchGuardRes.missingImageItemIds, ['P18']);
    assert.deepEqual(batchGuardRes.failedItemIds, ['P18']);

    const currentSharedDraft = {
      blob: { size: 999 },
      dataUrl: 'data:image/jpeg;base64,s13_newer_draft_photo_B',
    };
    const isolatedStagedDb = {
      PENDING_RETRY_S12: {
        blob: { size: 111 },
        dataUrl: 'data:image/jpeg;base64,s12_original_photo_A',
      },
    };
    const isolatedStoreImages = {};
    const isolatedUploadedPayloads = [];
    const isolationRetryRes = await processDriveRetryUploads(
      [
        {
          itemId: 'S12',
          label: '3:4正規化版',
          failedAt: 1700000005000,
          needsLocalSave: true,
          pendingImageKey: 'PENDING_RETRY_S12',
        },
      ],
      async (id) => isolatedStoreImages[id] ?? null,
      async (payload) => {
        isolatedUploadedPayloads.push(payload);
        return { ok: true };
      },
      {
        hasDriveConfig: true,
        recoverLocalImageFn: async (item) =>
          isolatedStagedDb[item.pendingImageKey || `PENDING_RETRY_${item.itemId}`] ?? null,
        saveImageBlobFn: async (id, blob) => {
          isolatedStoreImages[id] = isolatedStagedDb[`PENDING_RETRY_${id}`]?.dataUrl ?? null;
          assert.equal(blob.size, 111);
        },
        cleanupRecoveredImageFn: async (item) => {
          delete isolatedStagedDb[item.pendingImageKey || `PENDING_RETRY_${item.itemId}`];
        },
      }
    );
    assert.deepEqual(isolationRetryRes.succeededItemIds, ['S12']);
    assert.equal(isolatedStoreImages.S12, 'data:image/jpeg;base64,s12_original_photo_A');
    assert.equal(isolatedUploadedPayloads[0].dataUrl, 'data:image/jpeg;base64,s12_original_photo_A');
    assert.equal(isolatedStagedDb.PENDING_RETRY_S12, undefined);
    assert.equal(currentSharedDraft.dataUrl, 'data:image/jpeg;base64,s13_newer_draft_photo_B');
  });

  test('TC 48: batch garment image persistence isolates local save failures into PENDING_RETRY and completes remaining items without aborting', async () => {
    const storeImages = {};
    const stagedImages = {};
    const uploadedDriveImages = {};
    const progressCalls = [];
    const gasUploadedAttemptIds = [];

    const targets = [
      { assignedId: 'S10', cropBox: { ymin: 0, xmin: 0, ymax: 500, xmax: 500 } },
      { assignedId: 'S11', cropBox: { ymin: 100, xmin: 100, ymax: 800, xmax: 800 } },
      { assignedId: 'P16', cropBox: null },
    ];

    // S10: local + Drive success
    // S11: local IndexedDB save rejects -> staged into PENDING_RETRY_S11 (must NOT call Drive upload)
    // P16: local IndexedDB save succeeds -> Drive upload rejects -> queued without needsLocalSave
    const summary = await processBatchGarmentImages(
      targets,
      'data:image/jpeg;base64,batch_original_photo',
      { size: 999 },
      { webAppUrl: 'https://script.google.com/macros/s/mock/exec', secretToken: 'tok' },
      {
        nowFn: () => 1700000010000,
        cropAndNormalizeFn: async (_dataUrl, cropBox) => ({
          blob: { size: cropBox ? 300 : 400 },
          dataUrl: `data:image/jpeg;base64,crop_${cropBox ? cropBox.ymin : 'full'}`,
        }),
        saveImageBlobFn: async (id, blob) => {
          if (id === 'S11') {
            throw new Error('QuotaExceededError on S11');
          }
          storeImages[id] = {
            blob,
            dataUrl: id === 'S10' ? 'data:image/jpeg;base64,crop_0' : 'data:image/jpeg;base64,crop_full',
          };
        },
        savePendingRetryImageFn: async (id, blob, dataUrl) => {
          const key = `PENDING_RETRY_${id}`;
          stagedImages[key] = { blob, dataUrl };
          return key;
        },
        uploadImageToGasFn: async (payload) => {
          gasUploadedAttemptIds.push(payload.itemId);
          if (payload.itemId === 'P16') {
            return { ok: false, error: 'GAS timeout on P16' };
          }
          uploadedDriveImages[payload.itemId] = payload.dataUrl;
          return { ok: true };
        },
        onUploadProgress: (info) => {
          progressCalls.push(info.itemId);
        },
      }
    );

    assert.equal(summary.localSaveSuccessCount, 2);
    assert.equal(summary.stagedLocalSaveCount, 1);
    assert.equal(summary.unstagedLocalSaveCount, 0);
    assert.equal(summary.uploadSuccessCount, 1);
    assert.equal(summary.driveFailureCount, 1);
    assert.deepEqual(
      gasUploadedAttemptIds,
      ['S10', 'P16'],
      'Drive upload must be skipped for S11 whose local save failed, while P16 still runs'
    );
    assert.deepEqual(progressCalls, ['S10', 'P16']);
    assert.equal(uploadedDriveImages.S10, 'data:image/jpeg;base64,crop_0');
    assert.ok(stagedImages.PENDING_RETRY_S11, 'S11 cropped image must be staged in PENDING_RETRY_S11');

    assert.equal(summary.failedUploads.length, 2);
    assert.deepEqual(summary.failedUploads[0], {
      itemId: 'S11',
      label: '3:4正規化版',
      failedAt: 1700000010000,
      needsLocalSave: true,
      pendingImageKey: 'PENDING_RETRY_S11',
    });
    assert.deepEqual(summary.failedUploads[1], {
      itemId: 'P16',
      label: '3:4正規化版',
      failedAt: 1700000010000,
    });

    // Retry queue produced by batch failure must fully recover both S11 (staged) and P16 (local-saved)
    const retryRes = await processDriveRetryUploads(
      summary.failedUploads,
      async (id) => storeImages[id]?.dataUrl ?? null,
      async (payload) => {
        uploadedDriveImages[payload.itemId] = payload.dataUrl;
        return { ok: true };
      },
      {
        hasDriveConfig: true,
        recoverLocalImageFn: async (item) =>
          stagedImages[item.pendingImageKey || `PENDING_RETRY_${item.itemId}`] ?? null,
        saveImageBlobFn: async (id, blob) => {
          storeImages[id] = { blob, dataUrl: stagedImages[`PENDING_RETRY_${id}`].dataUrl };
        },
        cleanupRecoveredImageFn: async (item) => {
          delete stagedImages[item.pendingImageKey || `PENDING_RETRY_${item.itemId}`];
        },
      }
    );

    assert.deepEqual(retryRes.locallySavedItemIds, ['S11']);
    assert.deepEqual(retryRes.succeededItemIds, ['S11', 'P16']);
    assert.deepEqual(retryRes.failedItemIds, []);
    assert.equal(stagedImages.PENDING_RETRY_S11, undefined);
    assert.equal(uploadedDriveImages.S11, 'data:image/jpeg;base64,crop_100');
    assert.equal(uploadedDriveImages.P16, 'data:image/jpeg;base64,crop_full');

    // Extreme case: both local save and staging fail -> counts unstagedLocalSaveCount without throwing
    const bothFailRes = await persistAndUploadGarmentImage(
      'S12',
      { size: 123 },
      'data:image/jpeg;base64,s12',
      '3:4正規化版',
      { webAppUrl: 'https://example.com/exec' },
      {
        saveImageBlobFn: async () => {
          throw new Error('IDB closed');
        },
        savePendingRetryImageFn: async () => {
          throw new Error('Draft IDB closed');
        },
        uploadImageToGasFn: async () => {
          throw new Error('Should not be called');
        },
      }
    );
    assert.equal(bothFailRes.localSaveOk, false);
    assert.equal(bothFailRes.stagedForRetry, false);
    assert.equal(bothFailRes.failedItem, undefined);

    const extremeSummary = await processBatchGarmentImages(
      [{ assignedId: 'S12', cropBox: null }],
      'data:image/jpeg;base64,s12',
      { size: 123 },
      { webAppUrl: 'https://example.com/exec' },
      {
        cropAndNormalizeFn: async () => {
          throw new Error('Canvas failure');
        },
        saveImageBlobFn: async () => {
          throw new Error('IDB closed');
        },
        savePendingRetryImageFn: async () => {
          throw new Error('Draft IDB closed');
        },
        uploadImageToGasFn: async () => ({ ok: true }),
      }
    );
    assert.equal(extremeSummary.unstagedLocalSaveCount, 1);
    assert.equal(extremeSummary.stagedLocalSaveCount, 0);
    assert.equal(extremeSummary.localSaveSuccessCount, 0);
  });
});
