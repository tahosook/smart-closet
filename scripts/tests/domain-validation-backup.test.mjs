import vm from 'node:vm';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateClosetDataSchema,
  buildClosetBackupData,
  validateClosetBackupData,
} from '../../src/utils/closetValidation.ts';
import {
  mergeClosetDataWithWifeNg,
  checkIsNgPair,
  calculateRecommendationsForShirt,
} from '../../src/utils/recommendations.ts';
import {
  pruneCompletedTombstones,
  hasRemainingTombstones,
  reconcileSyncResponse,
} from '../../src/utils/syncReconcile.ts';
import { getClosetFixture, createGasEnvironment } from './helpers/gas-test-helpers.mjs';

describe('Domain Schema Validation, Cooling & Backup Restoration', () => {
  test('TC 17: closet schema validation, office dressCode, cooling & wife NG filtering', () => {
    const rawCloset = getClosetFixture();

    const validRes = validateClosetDataSchema(rawCloset);
    assert.equal(validRes.valid, true, 'Original closet.json must pass validateClosetDataSchema');
    assert.ok(validRes.data && validRes.data.items.length === 24, 'Validated items must match 24');

    assert.equal(validateClosetDataSchema({ items: 'not-array' }).valid, false);
    assert.equal(validateClosetDataSchema({ items: [] }).valid, false);
    assert.equal(validateClosetDataSchema({ items: rawCloset.items, updatedAt: 'not-a-number' }).valid, false);

    const missingImageUrl = JSON.parse(JSON.stringify(rawCloset));
    delete missingImageUrl.items[0].imageUrl;
    assert.equal(validateClosetDataSchema(missingImageUrl).valid, false);
    missingImageUrl.items[0].imageUrl = {};
    assert.equal(validateClosetDataSchema(missingImageUrl).valid, false);

    const missingNotes = JSON.parse(JSON.stringify(rawCloset));
    delete missingNotes.items[0].notes;
    assert.equal(validateClosetDataSchema(missingNotes).valid, false);
    missingNotes.items[0].notes = null;
    assert.equal(validateClosetDataSchema(missingNotes).valid, false);

    const invalidScore = JSON.parse(JSON.stringify(rawCloset));
    invalidScore.items[0].dressScore = 6.0;
    assert.equal(validateClosetDataSchema(invalidScore).valid, false);
    invalidScore.items[0].dressScore = '4.5';
    assert.equal(validateClosetDataSchema(invalidScore).valid, false);

    const invalidArrayEl = JSON.parse(JSON.stringify(rawCloset));
    invalidArrayEl.items[0].ngIds = [123];
    assert.equal(validateClosetDataSchema(invalidArrayEl).valid, false);

    const nonExistentRef = JSON.parse(JSON.stringify(rawCloset));
    nonExistentRef.items[0].officeRecommendIds.push('P999');
    assert.equal(validateClosetDataSchema(nonExistentRef).valid, false);

    const conflictItem = JSON.parse(JSON.stringify(rawCloset));
    conflictItem.items[0].ngIds.push(conflictItem.items[0].officeRecommendIds[0]);
    assert.equal(validateClosetDataSchema(conflictItem).valid, false);

    const itemMap = new Map();
    rawCloset.items.forEach((item) => itemMap.set(item.id, item));
    const pants = rawCloset.items.filter((item) => item.category === 'pants');

    const officeRecs = calculateRecommendationsForShirt('S2', 'office', itemMap, pants, [], new Set());
    const sweatPantsIds = ['P2', 'P4', 'P13', 'P14', 'P15'];
    for (const sweatId of sweatPantsIds) {
      assert.equal(
        officeRecs.recommended.some((r) => r.pants.id === sweatId),
        false,
        `Sweatpants ${sweatId} must NOT be in recommended for office`
      );
      assert.equal(
        officeRecs.otherOk.some((r) => r.pants.id === sweatId),
        false,
        `Sweatpants ${sweatId} must NOT be in otherOk for office`
      );
      assert.ok(
        officeRecs.ngList.some((n) => n.pants.id === sweatId),
        `Sweatpants ${sweatId} must be in ngList for office`
      );
    }

    const yesterdayWorn = new Set(['P8']);
    const coolingRecs = calculateRecommendationsForShirt('S2', 'office', itemMap, pants, [], yesterdayWorn);
    const p8Rec = coolingRecs.recommended.find((r) => r.pants.id === 'P8');
    assert.ok(p8Rec, 'P8 must still be in recommended list');
    assert.equal(p8Rec.isYesterdayWorn, true, 'P8 must be marked as isYesterdayWorn');
    const topRec = coolingRecs.recommended[0];
    assert.equal(topRec.isYesterdayWorn, false, 'Top recommendation must not be yesterday worn pants');
    assert.ok(p8Rec.rank > topRec.rank, 'Yesterday worn pants must be demoted in rank');

    const wifeNgPairs = [
      { shirtId: 'S2', pantsId: 'P8', reason: '🚨 奥様ダメ出し', createdAt: new Date().toISOString() },
    ];
    const wifeNgRecs = calculateRecommendationsForShirt('S2', 'office', itemMap, pants, wifeNgPairs, new Set());
    assert.equal(
      wifeNgRecs.recommended.some((r) => r.pants.id === 'P8'),
      false,
      'Wife NG pair must be completely removed from recommended'
    );
    assert.equal(
      wifeNgRecs.otherOk.some((r) => r.pants.id === 'P8'),
      false,
      'Wife NG pair must be completely removed from otherOk'
    );
    const p8WifeNg = wifeNgRecs.ngList.find((n) => n.pants.id === 'P8');
    assert.ok(p8WifeNg, 'P8 must be in ngList');
    assert.equal(p8WifeNg.isWifeNg, true, 'isWifeNg flag must be true');
  });

  test('TC 38: backup JSON export, restore, backward compatibility, sync tombstone clearance & validation', () => {
    const rawCloset = getClosetFixture();

    const sampleWearHistory = [
      {
        id: '2026-11-15_1731628800000',
        date: '2026-11-15',
        shirtId: 'S2',
        pantsId: 'P8',
        scene: 'office',
        timestamp: 1731628800000,
      },
      {
        id: '2026-11-17_1731801600000',
        date: '2026-11-17',
        shirtId: 'S3',
        pantsId: 'P9',
        outerwearId: 'S5',
        scene: 'remote',
        timestamp: 1731801600000,
      },
    ];

    const sampleWifeNgPairs = [
      {
        shirtId: 'S2',
        pantsId: 'P8',
        reason: '奥様NG指定（色味が重い）',
        createdAt: '2026-11-10T08:30:00.000Z',
      },
      {
        shirtId: 'S1',
        pantsId: 'P3',
        reason: '奥様NG指定',
        createdAt: '2026-11-12T09:15:00.000Z',
      },
    ];

    const backupObj = buildClosetBackupData({
      closetData: rawCloset,
      wearHistory: sampleWearHistory,
      wifeNgPairs: sampleWifeNgPairs,
    });

    assert.equal(Array.isArray(backupObj.items), true);
    assert.equal(backupObj.items.length, rawCloset.items.length);
    assert.deepEqual(backupObj.wearHistory, sampleWearHistory);
    assert.deepEqual(backupObj.wifeNgPairs, sampleWifeNgPairs);

    const exportedS2 = backupObj.items.find((it) => it.id === 'S2');
    assert.equal(exportedS2.ngIds.includes('P8'), false, 'Backup items must NOT double-hold wife NG on item');
    assert.ok(exportedS2.officeRecommendIds.includes('P8'), 'Backup items must preserve original officeRecommendIds');

    const roundTripJson = JSON.stringify(backupObj);
    const parsedRoundTrip = JSON.parse(roundTripJson);
    const restored = validateClosetBackupData(parsedRoundTrip);

    assert.equal(restored.valid, true, 'Round-trip backup JSON must pass validateClosetBackupData');
    assert.equal(restored.data.items.length, rawCloset.items.length);
    assert.equal(restored.wearHistory.length, 2);
    assert.equal(restored.wearHistory[0].date, '2026-11-17');
    assert.equal(restored.wearHistory[0].outerwearId, 'S5', 'outerwearId must be preserved');
    assert.equal(restored.wearHistory[1].date, '2026-11-15');
    assert.deepEqual(restored.wifeNgPairs, sampleWifeNgPairs, 'wifeNgPairs with createdAt must be preserved');

    assert.equal('wearHistory' in restored.data, false, 'ClosetData must NOT contain wearHistory');
    assert.equal('wifeNgPairs' in restored.data, false, 'ClosetData must NOT contain wifeNgPairs');
    const schemaOnly = validateClosetDataSchema(parsedRoundTrip);
    assert.equal(schemaOnly.valid, true);
    assert.equal('wearHistory' in schemaOnly.data, false, 'validateClosetDataSchema must strip wearHistory');
    assert.equal('wifeNgPairs' in schemaOnly.data, false, 'validateClosetDataSchema must strip wifeNgPairs');

    const legacyRes = validateClosetBackupData(rawCloset);
    assert.equal(legacyRes.valid, true, 'Legacy backup without wearHistory/wifeNgPairs must be valid');
    assert.equal(legacyRes.data.items.length, rawCloset.items.length);
    assert.equal(legacyRes.wearHistory, undefined);
    assert.equal(legacyRes.wifeNgPairs, undefined);

    const partialRes = validateClosetBackupData({
      items: rawCloset.items,
      wifeNgPairs: sampleWifeNgPairs,
    });
    assert.equal(partialRes.valid, true);
    assert.equal(partialRes.wearHistory, undefined);
    assert.deepEqual(partialRes.wifeNgPairs, sampleWifeNgPairs);

    const emptyArraysRes = validateClosetBackupData({
      items: rawCloset.items,
      wearHistory: [],
      wifeNgPairs: [],
    });
    assert.equal(emptyArraysRes.valid, true);
    assert.deepEqual(emptyArraysRes.wearHistory, []);
    assert.deepEqual(emptyArraysRes.wifeNgPairs, []);

    const dupNgRes = validateClosetBackupData({
      items: rawCloset.items,
      wifeNgPairs: [
        { shirtId: 'S2', pantsId: 'P8', reason: '古い理由', createdAt: '2026-11-01T00:00:00.000Z' },
        { shirtId: 'S2', pantsId: 'P8', reason: '新しい理由', createdAt: '2026-11-18T00:00:00.000Z' },
      ],
    });
    assert.equal(dupNgRes.valid, true);
    assert.equal(dupNgRes.wifeNgPairs.length, 1);
    assert.equal(dupNgRes.wifeNgPairs[0].reason, '新しい理由');
    assert.equal(dupNgRes.wifeNgPairs[0].createdAt, '2026-11-18T00:00:00.000Z');

    assert.equal(validateClosetBackupData({ items: rawCloset.items, wearHistory: 'not-array' }).valid, false);
    assert.equal(
      validateClosetBackupData({
        items: rawCloset.items,
        wearHistory: [{ id: 'w1', date: '2026/11/18', shirtId: 'S1', pantsId: 'P1', scene: 'office', timestamp: 100 }],
      }).valid,
      false
    );
    assert.equal(
      validateClosetBackupData({
        items: rawCloset.items,
        wearHistory: [{ id: 'w1', date: '2026-11-18', shirtId: 'S1', pantsId: 'P1', scene: 'casual', timestamp: 100 }],
      }).valid,
      false
    );
    assert.equal(
      validateClosetBackupData({
        items: rawCloset.items,
        wearHistory: [{ id: 'w1', date: '2026-11-18', shirtId: 'S1', pantsId: 'P1', scene: 'office', timestamp: '100' }],
      }).valid,
      false
    );
    assert.equal(validateClosetBackupData({ items: rawCloset.items, wifeNgPairs: {} }).valid, false);
    assert.equal(
      validateClosetBackupData({
        items: rawCloset.items,
        wifeNgPairs: [{ shirtId: 'S1', pantsId: 'P1', reason: 'NG' }],
      }).valid,
      false
    );
    assert.equal(
      validateClosetBackupData({
        items: rawCloset.items,
        wifeNgPairs: [{ shirtId: '', pantsId: 'P1', reason: 'NG', createdAt: '2026-11-18T00:00:00.000Z' }],
      }).valid,
      false
    );
    assert.equal(
      validateClosetBackupData({
        items: rawCloset.items,
        wifeNgPairs: [{ shirtId: 'S1', pantsId: 'P1', reason: 'NG', createdAt: 'not-a-date' }],
      }).valid,
      false
    );
    assert.equal(
      validateClosetBackupData({
        items: rawCloset.items,
        wifeNgPairs: [{ shirtId: 'S1', pantsId: 'P1', reason: 'NG', createdAt: '1970-01-01T00:00:00.000Z' }],
      }).valid,
      false
    );

    // GAS mergeWifeNg & client reconcile NaN createdAt protection
    {
      const { context: ngNanContext } = createGasEnvironment('sync-token-nan');
      vm.runInContext('setupSpreadsheet()', ngNanContext);

      const tInitNg = 1700000000000;
      const tDeleteNg = 1700010000000;

      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(
          JSON.stringify({
            action: 'push',
            token: 'sync-token-nan',
            wifeNgPairs: [
              { shirtId: 'S1', pantsId: 'P1', reason: 'NG', createdAt: new Date(tInitNg).toISOString() },
            ],
          })
        )} } })`,
        ngNanContext
      );
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(
          JSON.stringify({
            action: 'push',
            token: 'sync-token-nan',
            wifeNgPairs: [],
            deletedWifeNgMap: { S1_P1: tDeleteNg },
          })
        )} } })`,
        ngNanContext
      );

      const nanPushRes = JSON.parse(
        vm.runInContext(
          `doPost({ postData: { contents: ${JSON.stringify(
            JSON.stringify({
              action: 'push',
              token: 'sync-token-nan',
              wifeNgPairs: [{ shirtId: 'S1', pantsId: 'P1', reason: '不正日付NG', createdAt: 'not-a-date' }],
            })
          )} } })`,
          ngNanContext
        ).getContent()
      );
      assert.equal(nanPushRes.ok, true);
      assert.equal(
        nanPushRes.wifeNgPairs.length,
        0,
        'GAS mergeWifeNg must NOT allow invalid createdAt (NaN) to bypass deletedWifeNgMap'
      );

      const nanReconcile = reconcileSyncResponse({
        serverResponse: {
          ok: true,
          wearHistory: [],
          wifeNgPairs: [],
          tombstones: { deletedWearMap: {}, deletedWifeNgMap: { S1_P1: tDeleteNg } },
        },
        currentLocal: {
          wearHistory: [],
          wifeNgPairs: [{ shirtId: 'S1', pantsId: 'P1', reason: '不正日付', createdAt: 'invalid-date' }],
          closetData: rawCloset,
          hasCustomData: false,
          tombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
        },
        sentTombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
        hasInFlightMutations: true,
        defaultClosetData: rawCloset,
      });
      assert.equal(
        nanReconcile.wifeNgPairs.length,
        0,
        'Client reconcileSyncResponse must block NaN createdAt against deletedWifeNgMap'
      );
    }

    // Scenario (a): Full clear -> sync -> backup restore -> sync
    {
      const { context } = createGasEnvironment('sync-token-restore-a');
      vm.runInContext('setupSpreadsheet()', context);

      const tOrig1 = 1700000001000;
      const tOrig2 = 1700000002000;
      const tClear = 1700050000000;
      const tRestore = 1700100000000;
      const tLaterDelete = 1700200000000;

      const backupWear = [
        {
          id: '2026-11-15_1700000001000',
          date: '2026-11-15',
          shirtId: 'S1',
          pantsId: 'P3',
          scene: 'office',
          timestamp: tOrig1,
        },
        {
          id: '2026-11-16_1700000002000',
          date: '2026-11-16',
          shirtId: 'S2',
          pantsId: 'P8',
          outerwearId: 'S5',
          scene: 'remote',
          timestamp: tOrig2,
        },
      ];

      const initRes = JSON.parse(
        vm.runInContext(
          `doPost({ postData: { contents: ${JSON.stringify(
            JSON.stringify({
              action: 'push',
              token: 'sync-token-restore-a',
              wearHistory: backupWear,
            })
          )} } })`,
          context
        ).getContent()
      );
      assert.equal(initRes.ok, true);
      assert.equal(initRes.wearHistory.length, 2);

      const clearRes = JSON.parse(
        vm.runInContext(
          `doPost({ postData: { contents: ${JSON.stringify(
            JSON.stringify({
              action: 'push',
              token: 'sync-token-restore-a',
              wearHistory: [],
              wearHistoryClearedAt: tClear,
            })
          )} } })`,
          context
        ).getContent()
      );
      assert.equal(clearRes.ok, true);
      assert.equal(clearRes.wearHistory.length, 0);
      assert.equal(clearRes.tombstones.wearHistoryClearedAt, tClear);

      const normalStaleRes = JSON.parse(
        vm.runInContext(
          `doPost({ postData: { contents: ${JSON.stringify(
            JSON.stringify({
              action: 'push',
              token: 'sync-token-restore-a',
              wearHistory: backupWear,
            })
          )} } })`,
          context
        ).getContent()
      );
      assert.equal(normalStaleRes.wearHistory.length, 0);

      const restoredWearMap = {
        '2026-11-15_1700000001000': tRestore,
        '2026-11-16_1700000002000': tRestore,
      };
      const restorePushRes = JSON.parse(
        vm.runInContext(
          `doPost({ postData: { contents: ${JSON.stringify(
            JSON.stringify({
              action: 'push',
              token: 'sync-token-restore-a',
              wearHistory: backupWear,
              wearHistoryRestoredAt: tRestore,
              restoredWearMap,
            })
          )} } })`,
          context
        ).getContent()
      );
      assert.equal(restorePushRes.ok, true);
      assert.equal(restorePushRes.wearHistory.length, 2);
      assert.equal(restorePushRes.tombstones.wearHistoryClearedAt, 0);
      assert.equal(restorePushRes.wearHistory[0].id, '2026-11-16_1700000002000');
      assert.equal(restorePushRes.wearHistory[0].timestamp, tOrig2);
      assert.equal(restorePushRes.wearHistory[0].outerwearId, 'S5');

      const staleClearFromOfflineRes = JSON.parse(
        vm.runInContext(
          `doPost({ postData: { contents: ${JSON.stringify(
            JSON.stringify({
              action: 'push',
              token: 'sync-token-restore-a',
              wearHistory: [],
              wearHistoryClearedAt: tClear,
            })
          )} } })`,
          context
        ).getContent()
      );
      assert.equal(staleClearFromOfflineRes.wearHistory.length, 2);

      const pullAfterRestore = JSON.parse(
        vm.runInContext(
          'doGet({ parameter: { token: "sync-token-restore-a", action: "pull" } })',
          context
        ).getContent()
      );
      assert.equal(pullAfterRestore.ok, true);
      assert.equal(pullAfterRestore.wearHistory.length, 2);

      const laterClearRes = JSON.parse(
        vm.runInContext(
          `doPost({ postData: { contents: ${JSON.stringify(
            JSON.stringify({
              action: 'push',
              token: 'sync-token-restore-a',
              wearHistory: [],
              wearHistoryClearedAt: tLaterDelete,
            })
          )} } })`,
          context
        ).getContent()
      );
      assert.equal(laterClearRes.ok, true);
      assert.equal(laterClearRes.wearHistory.length, 0);
    }

    // Scenario (b): Individual delete -> sync -> backup restore -> sync
    {
      const { context } = createGasEnvironment('sync-token-restore-b');
      vm.runInContext('setupSpreadsheet()', context);

      const tWearOrig = 1700000010000;
      const tWearOtherDeleted = 1700000020000;
      const tNgOrig = 1700000030000;
      const tNgOtherDeleted = 1700000040000;
      const tDel = 1700050000000;
      const tRestore = 1700100000000;

      const wearToKeepInBackup = {
        id: '2026-11-10_1700000010000',
        date: '2026-11-10',
        shirtId: 'S1',
        pantsId: 'P3',
        scene: 'office',
        timestamp: tWearOrig,
      };
      const wearNotInBackup = {
        id: '2026-11-11_1700000020000',
        date: '2026-11-11',
        shirtId: 'S2',
        pantsId: 'P9',
        scene: 'office',
        timestamp: tWearOtherDeleted,
      };
      const ngToKeepInBackup = {
        shirtId: 'S1',
        pantsId: 'P8',
        reason: '奥様NG指定（色重め）',
        createdAt: new Date(tNgOrig).toISOString(),
      };
      const ngNotInBackup = {
        shirtId: 'S3',
        pantsId: 'P4',
        reason: '奥様NG（水色被り）',
        createdAt: new Date(tNgOtherDeleted).toISOString(),
      };

      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(
          JSON.stringify({
            action: 'push',
            token: 'sync-token-restore-b',
            wearHistory: [wearToKeepInBackup, wearNotInBackup],
            wifeNgPairs: [ngToKeepInBackup, ngNotInBackup],
          })
        )} } })`,
        context
      );

      const delRes = JSON.parse(
        vm.runInContext(
          `doPost({ postData: { contents: ${JSON.stringify(
            JSON.stringify({
              action: 'push',
              token: 'sync-token-restore-b',
              wearHistory: [],
              wifeNgPairs: [],
              deletedWearMap: {
                [wearToKeepInBackup.id]: tDel,
                [wearNotInBackup.id]: tDel,
              },
              deletedWifeNgMap: {
                S1_P8: tDel,
                S3_P4: tDel,
              },
            })
          )} } })`,
          context
        ).getContent()
      );
      assert.equal(delRes.wearHistory.length, 0);
      assert.equal(delRes.wifeNgPairs.length, 0);

      const restoreRes = JSON.parse(
        vm.runInContext(
          `doPost({ postData: { contents: ${JSON.stringify(
            JSON.stringify({
              action: 'push',
              token: 'sync-token-restore-b',
              wearHistory: [wearToKeepInBackup],
              wifeNgPairs: [ngToKeepInBackup],
              wearHistoryRestoredAt: tRestore,
              restoredWearMap: { [wearToKeepInBackup.id]: tRestore },
              restoredWifeNgMap: { S1_P8: tRestore },
            })
          )} } })`,
          context
        ).getContent()
      );
      assert.equal(restoreRes.ok, true);
      assert.equal(restoreRes.wearHistory.length, 1);
      assert.equal(restoreRes.wearHistory[0].id, wearToKeepInBackup.id);
      assert.equal(restoreRes.wearHistory[0].timestamp, tWearOrig);
      assert.equal(restoreRes.wifeNgPairs.length, 1);
      assert.equal(restoreRes.wifeNgPairs[0].shirtId, 'S1');
      assert.equal(restoreRes.wifeNgPairs[0].pantsId, 'P8');
      assert.equal(restoreRes.wifeNgPairs[0].createdAt, ngToKeepInBackup.createdAt);

      const savedTombstonesAfterRestore = JSON.parse(
        vm.runInContext(
          'readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "syncTombstones")',
          context
        )
      );
      assert.equal(savedTombstonesAfterRestore.restoredWearMap[wearToKeepInBackup.id], tRestore);
      assert.equal(savedTombstonesAfterRestore.restoredWifeNgMap.S1_P8, tRestore);

      const staleOfflineTombstonesPush = JSON.parse(
        vm.runInContext(
          `doPost({ postData: { contents: ${JSON.stringify(
            JSON.stringify({
              action: 'push',
              token: 'sync-token-restore-b',
              wearHistory: [],
              wifeNgPairs: [],
              deletedWearMap: { [wearToKeepInBackup.id]: tDel },
              deletedWifeNgMap: { S1_P8: tDel },
            })
          )} } })`,
          context
        ).getContent()
      );
      assert.equal(staleOfflineTombstonesPush.ok, true);
      assert.equal(staleOfflineTombstonesPush.wearHistory.length, 1);
      assert.equal(staleOfflineTombstonesPush.wearHistory[0].id, wearToKeepInBackup.id);
      assert.equal(staleOfflineTombstonesPush.wifeNgPairs.length, 1);
      assert.equal(staleOfflineTombstonesPush.wifeNgPairs[0].pantsId, 'P8');
      assert.equal(staleOfflineTombstonesPush.tombstones.deletedWearMap[wearToKeepInBackup.id], undefined);
      assert.equal(staleOfflineTombstonesPush.tombstones.deletedWifeNgMap.S1_P8, undefined);

      const nonBackupResurrectionTest = JSON.parse(
        vm.runInContext(
          `doPost({ postData: { contents: ${JSON.stringify(
            JSON.stringify({
              action: 'push',
              token: 'sync-token-restore-b',
              wearHistory: [wearNotInBackup],
              wifeNgPairs: [ngNotInBackup],
            })
          )} } })`,
          context
        ).getContent()
      );
      assert.equal(nonBackupResurrectionTest.wearHistory.length, 1);
      assert.equal(nonBackupResurrectionTest.wearHistory[0].id, wearToKeepInBackup.id);
      assert.equal(nonBackupResurrectionTest.wifeNgPairs.length, 1);
      assert.equal(nonBackupResurrectionTest.wifeNgPairs[0].pantsId, 'P8');

      const pullRes = JSON.parse(
        vm.runInContext(
          'doGet({ parameter: { token: "sync-token-restore-b", action: "pull" } })',
          context
        ).getContent()
      );
      assert.equal(pullRes.wearHistory.length, 1);
      assert.equal(pullRes.wifeNgPairs.length, 1);

      const tLaterDel = tRestore + 50000;
      const newerDeleteAfterRestore = JSON.parse(
        vm.runInContext(
          `doPost({ postData: { contents: ${JSON.stringify(
            JSON.stringify({
              action: 'push',
              token: 'sync-token-restore-b',
              wearHistory: [],
              wifeNgPairs: [],
              deletedWearMap: { [wearToKeepInBackup.id]: tLaterDel },
              deletedWifeNgMap: { S1_P8: tLaterDel },
            })
          )} } })`,
          context
        ).getContent()
      );
      assert.equal(newerDeleteAfterRestore.ok, true);
      assert.equal(newerDeleteAfterRestore.wearHistory.length, 0);
      assert.equal(newerDeleteAfterRestore.wifeNgPairs.length, 0);
      assert.equal(newerDeleteAfterRestore.tombstones.deletedWearMap[wearToKeepInBackup.id], tLaterDel);
      assert.equal(newerDeleteAfterRestore.tombstones.deletedWifeNgMap.S1_P8, tLaterDel);
      assert.equal(newerDeleteAfterRestore.tombstones.restoredWearMap[wearToKeepInBackup.id], undefined);
      assert.equal(newerDeleteAfterRestore.tombstones.restoredWifeNgMap.S1_P8, undefined);
    }

    // 9. Client reconcileSyncResponse / pruneCompletedTombstones restore markers
    {
      const tRestore = 1700100000000;
      const tServerClear = 1700050000000;
      const restoredRec = {
        id: '2026-11-10_1700000010000',
        date: '2026-11-10',
        shirtId: 'S1',
        pantsId: 'P3',
        scene: 'office',
        timestamp: 1700000010000,
      };
      const restoredNg = {
        shirtId: 'S1',
        pantsId: 'P8',
        reason: '復元NG',
        createdAt: '2026-11-10T00:00:00.000Z',
      };

      const localTombstonesWithRestore = {
        deletedWearMap: {},
        deletedWifeNgMap: {},
        restoredWearMap: { [restoredRec.id]: tRestore },
        wearHistoryRestoredAt: tRestore,
        restoredWifeNgMap: { S1_P8: tRestore },
      };

      assert.equal(hasRemainingTombstones(localTombstonesWithRestore), true);

      const inFlightReconcile = reconcileSyncResponse({
        serverResponse: {
          ok: true,
          wearHistory: [],
          wifeNgPairs: [],
          tombstones: {
            deletedWearMap: { [restoredRec.id]: tServerClear },
            deletedWifeNgMap: { S1_P8: tServerClear },
            wearHistoryClearedAt: tServerClear,
          },
        },
        currentLocal: {
          wearHistory: [restoredRec],
          wifeNgPairs: [restoredNg],
          closetData: rawCloset,
          hasCustomData: false,
          tombstones: localTombstonesWithRestore,
        },
        sentTombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
        hasInFlightMutations: true,
        defaultClosetData: rawCloset,
      });
      assert.equal(inFlightReconcile.wearHistory.length, 1);
      assert.equal(inFlightReconcile.wifeNgPairs.length, 1);

      const prunedAfterSend = pruneCompletedTombstones(
        localTombstonesWithRestore,
        localTombstonesWithRestore,
        false
      );
      assert.equal(hasRemainingTombstones(prunedAfterSend), false);
    }

    // 10. Wife NG separation vs compatibility NG vs legacy items-only backup
    {
      const dualNgWifePairs = [
        {
          shirtId: 'S2',
          pantsId: 'P8',
          reason: '奥様NG指定（色味が重い）',
          createdAt: '2026-11-10T08:30:00.000Z',
        },
        {
          shirtId: 'S1',
          pantsId: 'P1',
          reason: '奥様NG指定（重複登録）',
          createdAt: '2026-11-11T09:00:00.000Z',
        },
      ];

      const newFormatBackup = buildClosetBackupData({
        closetData: rawCloset,
        wearHistory: sampleWearHistory,
        wifeNgPairs: dualNgWifePairs,
      });
      const restoredNew = validateClosetBackupData(JSON.parse(JSON.stringify(newFormatBackup)));
      assert.equal(restoredNew.valid, true);
      const restoredItemMap = new Map(restoredNew.data.items.map((it) => [it.id, it]));

      const beforeRemoveWifeOnly = checkIsNgPair('S2', 'P8', restoredItemMap, restoredNew.wifeNgPairs);
      assert.equal(beforeRemoveWifeOnly.isNg, true);
      assert.equal(beforeRemoveWifeOnly.isWifeNg, true);

      const beforeRemoveDualNg = checkIsNgPair('S1', 'P1', restoredItemMap, restoredNew.wifeNgPairs);
      assert.equal(beforeRemoveDualNg.isNg, true);
      assert.equal(beforeRemoveDualNg.isWifeNg, true);

      const afterRemoveAllWifeNg = [];

      const afterRemoveWifeOnly = checkIsNgPair('S2', 'P8', restoredItemMap, afterRemoveAllWifeNg);
      assert.equal(afterRemoveWifeOnly.isNg, false);
      assert.equal(afterRemoveWifeOnly.isWifeNg, false);
      assert.ok(restoredItemMap.get('S2').officeRecommendIds.includes('P8'));

      const afterRemoveDualNg = checkIsNgPair('S1', 'P1', restoredItemMap, afterRemoveAllWifeNg);
      assert.equal(afterRemoveDualNg.isNg, true);
      assert.equal(afterRemoveDualNg.isWifeNg, false);

      const legacyMergedCloset = mergeClosetDataWithWifeNg(rawCloset, dualNgWifePairs);
      const restoredLegacy = validateClosetBackupData(
        JSON.parse(JSON.stringify({ items: legacyMergedCloset.items, updatedAt: legacyMergedCloset.updatedAt }))
      );
      assert.equal(restoredLegacy.valid, true);
      assert.equal(restoredLegacy.wifeNgPairs, undefined);
      const legacyItemMap = new Map(restoredLegacy.data.items.map((it) => [it.id, it]));
      const legacyWifeOnlyNg = checkIsNgPair('S2', 'P8', legacyItemMap, []);
      assert.equal(legacyWifeOnlyNg.isNg, true);
    }
  });

  test('TC 44: backup wearHistory date-keyed deduplication parity with GAS sync & reconcileSyncResponse', () => {
    const rawCloset = getClosetFixture();

    const dedupNewFirst = validateClosetBackupData({
      items: rawCloset.items,
      wearHistory: [
        {
          id: 'w-new',
          date: '2026-12-09',
          shirtId: 'S2',
          pantsId: 'P8',
          scene: 'office',
          timestamp: 1700002000000,
        },
        {
          id: 'w-old',
          date: '2026-12-09',
          shirtId: 'S1',
          pantsId: 'P3',
          scene: 'remote',
          timestamp: 1700001000000,
        },
        {
          id: 'w-other-day',
          date: '2026-12-08',
          shirtId: 'S3',
          pantsId: 'P9',
          scene: 'office',
          timestamp: 1700000500000,
        },
      ],
    });
    assert.equal(dedupNewFirst.valid, true);
    assert.equal(dedupNewFirst.wearHistory.length, 2);
    assert.equal(dedupNewFirst.wearHistory[0].date, '2026-12-09');
    assert.equal(dedupNewFirst.wearHistory[0].id, 'w-new');
    assert.equal(dedupNewFirst.wearHistory[1].date, '2026-12-08');

    const dedupOldFirst = validateClosetBackupData({
      items: rawCloset.items,
      wearHistory: [
        {
          id: 'w-old',
          date: '2026-12-09',
          shirtId: 'S1',
          pantsId: 'P3',
          scene: 'remote',
          timestamp: 1700001000000,
        },
        {
          id: 'w-new',
          date: '2026-12-09',
          shirtId: 'S2',
          pantsId: 'P8',
          outerwearId: 'S5',
          scene: 'office',
          timestamp: 1700002000000,
        },
      ],
    });
    assert.equal(dedupOldFirst.valid, true);
    assert.equal(dedupOldFirst.wearHistory.length, 1);
    assert.equal(dedupOldFirst.wearHistory[0].id, 'w-new');
    assert.equal(dedupOldFirst.wearHistory[0].outerwearId, 'S5');

    const dedupTie = validateClosetBackupData({
      items: rawCloset.items,
      wearHistory: [
        {
          id: 'w-first',
          date: '2026-12-09',
          shirtId: 'S1',
          pantsId: 'P3',
          scene: 'office',
          timestamp: 1700001000000,
        },
        {
          id: 'w-second',
          date: '2026-12-09',
          shirtId: 'S2',
          pantsId: 'P8',
          scene: 'office',
          timestamp: 1700001000000,
        },
      ],
    });
    assert.equal(dedupTie.valid, true);
    assert.equal(dedupTie.wearHistory.length, 1);
    assert.equal(dedupTie.wearHistory[0].id, 'w-second');

    const token = 'token-backup-dedup-test';
    const { context } = createGasEnvironment(token);
    vm.runInContext('setupSpreadsheet()', context);
    context.mockPush = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'push',
          wearHistory: dedupNewFirst.wearHistory,
        }),
      },
    };
    const syncRes = JSON.parse(vm.runInContext('doPost(mockPush).getContent()', context));
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.wearHistory.length, dedupNewFirst.wearHistory.length);
    assert.equal(syncRes.wearHistory[0].id, 'w-new');

    const tieTs = 1700005000000;
    const serverTieRec = {
      id: 'w-server-tie',
      date: '2026-12-10',
      shirtId: 'S1',
      pantsId: 'P3',
      scene: 'office',
      timestamp: tieTs,
    };
    const localTieRec = {
      id: 'w-local-tie',
      date: '2026-12-10',
      shirtId: 'S2',
      pantsId: 'P8',
      outerwearId: 'S5',
      scene: 'office',
      timestamp: tieTs,
    };

    const reconcileTie = reconcileSyncResponse({
      serverResponse: {
        ok: true,
        wearHistory: [serverTieRec],
        wifeNgPairs: [],
        tombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
      },
      currentLocal: {
        wearHistory: [localTieRec],
        wifeNgPairs: [],
        closetData: { items: [] },
        hasCustomData: false,
        tombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
      },
      sentTombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
      hasInFlightMutations: true,
      defaultClosetData: { items: [] },
    });
    assert.equal(reconcileTie.wearHistory.length, 1);
    assert.equal(reconcileTie.wearHistory[0].id, 'w-local-tie');

    context.mockPushTie = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'push',
          wearHistory: [serverTieRec],
        }),
      },
    };
    vm.runInContext('doPost(mockPushTie)', context);
    context.mockPushTieIncoming = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'push',
          wearHistory: [localTieRec],
        }),
      },
    };
    const gasTieRes = JSON.parse(vm.runInContext('doPost(mockPushTieIncoming).getContent()', context));
    assert.equal(gasTieRes.ok, true);
    assert.equal(gasTieRes.wearHistory.find((r) => r.date === '2026-12-10')?.id, 'w-local-tie');
  });

  test('TC 42: layering NG (shirt x shirt) backup normalization, dedup & sync tombstones', () => {
    const rawCloset = getClosetFixture();
    const shirts = rawCloset.items.filter((i) => i.category === 'shirt');
    const shirtA = shirts[0];
    const shirtB = shirts[1];

    // Backup normalizes reversed (S10, S2) -> (S2, S10) and deduplicates reverse duplicates
    const backupRes = validateClosetBackupData({
      items: rawCloset.items,
      wearHistory: [],
      wifeNgPairs: [
        { shirtId: shirtB.id, pantsId: shirtA.id, reason: '実績NG（自分で違和感）', createdAt: '2026-12-16' },
        { shirtId: shirtA.id, pantsId: shirtB.id, reason: '奥様NG指定', createdAt: '2026-12-17' },
      ],
    });
    assert.equal(backupRes.valid, true);
    assert.equal(backupRes.wifeNgPairs.length, 1);
    assert.equal(backupRes.wifeNgPairs[0].shirtId, shirtA.id);
    assert.equal(backupRes.wifeNgPairs[0].pantsId, shirtB.id);
    assert.equal(backupRes.wifeNgPairs[0].reason, '奥様NG指定');

    // Self-pair in backup must be rejected
    const selfPairRes = validateClosetBackupData({
      items: rawCloset.items,
      wearHistory: [],
      wifeNgPairs: [
        { shirtId: shirtA.id, pantsId: shirtA.id, reason: '不正自己ペア', createdAt: '2026-12-17' },
      ],
    });
    assert.equal(selfPairRes.valid, false);

    // Sync reconcile honors legacy reverse tombstone when server returns (S10, S2)
    const legacyKey = `${shirtB.id}_${shirtA.id}`;
    const canonicalKey = `${shirtA.id}_${shirtB.id}`;
    const dec16Ms = new Date('2026-12-16').getTime();
    const reconcileTombstoneRes = reconcileSyncResponse({
      serverResponse: {
        ok: true,
        wearHistory: [],
        wifeNgPairs: [
          { shirtId: shirtB.id, pantsId: shirtA.id, reason: '実績NG（自分で違和感）', createdAt: '2026-12-16' },
          { shirtId: shirtA.id, pantsId: shirtA.id, reason: 'self', createdAt: '2026-12-16' },
        ],
        tombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
      },
      currentLocal: {
        wearHistory: [],
        wifeNgPairs: [],
        closetData: rawCloset,
        hasCustomData: false,
        tombstones: { deletedWearMap: {}, deletedWifeNgMap: { [legacyKey]: dec16Ms + 1000 } },
      },
      sentTombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
      hasInFlightMutations: true,
      defaultClosetData: rawCloset,
    });
    assert.equal(reconcileTombstoneRes.wifeNgPairs.length, 0);

    // Sync reconcile normalizes newer server layering pair (and rejects self-pair) even on fast-path
    const reconcileNormalizedRes = reconcileSyncResponse({
      serverResponse: {
        ok: true,
        wearHistory: [],
        wifeNgPairs: [
          { shirtId: shirtB.id, pantsId: shirtA.id, reason: '実績NG（自分で違和感）', createdAt: '2026-12-17' },
          { shirtId: shirtA.id, pantsId: shirtA.id, reason: 'self', createdAt: '2026-12-17' },
        ],
        tombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
      },
      currentLocal: {
        wearHistory: [],
        wifeNgPairs: [],
        closetData: rawCloset,
        hasCustomData: false,
        tombstones: { deletedWearMap: {}, deletedWifeNgMap: { [canonicalKey]: dec16Ms } },
      },
      sentTombstones: { deletedWearMap: {}, deletedWifeNgMap: { [canonicalKey]: dec16Ms } },
      hasInFlightMutations: false,
      defaultClosetData: rawCloset,
    });
    assert.equal(reconcileNormalizedRes.wifeNgPairs.length, 1);
    assert.equal(reconcileNormalizedRes.wifeNgPairs[0].shirtId, shirtA.id);
    assert.equal(reconcileNormalizedRes.wifeNgPairs[0].pantsId, shirtB.id);
  });
});
