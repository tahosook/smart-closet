import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { classifySingleRegistrationApiText } from '../../src/utils/geminiRegistration.ts';
import { getClosetFixture } from './helpers/gas-test-helpers.mjs';

describe('Single Registration Gemini API helper (geminiRegistration.ts)', () => {
  test('classifies valid single garment JSON as ready for Step 3 confirmation', () => {
    const closet = getClosetFixture();
    const validResponse = JSON.stringify({
      id: 'S10',
      category: 'shirt',
      name: '白オックスフォードBDシャツ',
      color: '白',
      isOuterwear: false,
      imageUrl: '/images/S10.jpg',
      seasonSleeve: '長袖・通年',
      dressScore: 4.0,
      comfortScore: 4.0,
      officeRecommendIds: ['P8'],
      remoteRecommendIds: ['P3'],
      ngIds: [],
      ngReason: 'なし',
      notes: 'テスト',
    });

    const outcome = classifySingleRegistrationApiText(validResponse, closet.items);
    assert.equal(outcome.kind, 'ready');
    assert.equal(outcome.rawText, validResponse);
    assert.ok(outcome.message.includes('Step 3'));
  });

  test('classifies malformed or invalid schema JSON as validation_failed while preserving rawText', () => {
    const closet = getClosetFixture();

    const malformed = classifySingleRegistrationApiText('not valid json {', closet.items);
    assert.equal(malformed.kind, 'validation_failed');
    assert.equal(malformed.rawText, 'not valid json {');
    assert.ok(malformed.message.includes('一部不備'));

    const batchJson = JSON.stringify({ garments: [{ category: 'shirt', name: 'A' }] });
    const wrongKind = classifySingleRegistrationApiText(batchJson, closet.items);
    assert.equal(wrongKind.kind, 'validation_failed');
    assert.equal(wrongKind.rawText, batchJson);

    const badPrefix = JSON.stringify({
      id: 'P16',
      category: 'shirt',
      name: '接頭辞不一致',
      color: '白',
      imageUrl: '/images/P16.jpg',
      seasonSleeve: '長袖・通年',
      dressScore: 4.0,
      comfortScore: 4.0,
      officeRecommendIds: [],
      remoteRecommendIds: [],
      ngIds: [],
      ngReason: 'なし',
      notes: '',
    });
    const prefixOutcome = classifySingleRegistrationApiText(badPrefix, closet.items);
    assert.equal(prefixOutcome.kind, 'validation_failed');
    assert.equal(prefixOutcome.rawText, badPrefix);
  });
});
