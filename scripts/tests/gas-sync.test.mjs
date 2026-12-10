import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pruneCompletedTombstones,
  hasRemainingTombstones,
  reconcileSyncResponse,
} from '../../src/utils/syncReconcile.ts';
import {
  STORE_STORAGE_KEYS,
  buildItemNamesMap,
  prepareCustomClosetCommit,
  persistTombstonesToStorage,
  resolveCustomClosetCommitSyncPlan,
} from '../../src/hooks/closetStoreHelpers.ts';
import { setShirtOuterwear } from '../../src/utils/garmentRegistration.ts';
import { executeDuplicateMerge } from '../../src/utils/duplicateMerge.ts';
import { computeRebuildDiffs, applyRebuildDiffs } from '../../src/utils/wardrobeRebuild.ts';
import {
  projectRoot,
  getCodeGsPath,
  getCodeGsContent,
  MockSpreadsheet,
  createGasEnvironment,
} from './helpers/gas-test-helpers.mjs';

describe('GAS Backend SSOT, Sync, LWW & Tombstones', () => {
  test('Code.gs Single Source of Truth, clasp sample & appsscript.json', () => {
    const codeGsPath = getCodeGsPath();
    const obsoleteTemplatePath = path.join(projectRoot, 'src/data/gasScriptTemplate.ts');

    assert.ok(fs.existsSync(codeGsPath), 'gas/Code.gs must exist');
    assert.equal(
      fs.existsSync(obsoleteTemplatePath),
      false,
      'gasScriptTemplate.ts must be eliminated in favor of ?raw import'
    );

    const appsscriptJsonPath = path.join(projectRoot, 'gas/appsscript.json');
    const claspSamplePath = path.join(projectRoot, '.clasp.json.sample');

    assert.ok(fs.existsSync(appsscriptJsonPath), 'gas/appsscript.json must exist');
    assert.ok(fs.existsSync(claspSamplePath), '.clasp.json.sample must exist');

    const appsscriptConfig = JSON.parse(fs.readFileSync(appsscriptJsonPath, 'utf-8'));
    assert.equal(appsscriptConfig.runtimeVersion, 'V8', 'appsscript.json runtimeVersion must be V8');
    assert.equal(appsscriptConfig.timeZone, 'Asia/Tokyo', 'appsscript.json timeZone must be Asia/Tokyo');
    assert.equal(
      appsscriptConfig.webapp?.access,
      'ANYONE_ANONYMOUS',
      'appsscript.json webapp.access must be ANYONE_ANONYMOUS'
    );
    assert.equal(
      appsscriptConfig.webapp?.executeAs,
      'USER_DEPLOYING',
      'appsscript.json webapp.executeAs must be USER_DEPLOYING'
    );

    const claspSampleConfig = JSON.parse(fs.readFileSync(claspSamplePath, 'utf-8'));
    assert.equal(claspSampleConfig.rootDir, './gas', '.clasp.json.sample rootDir must be ./gas');
    assert.ok(claspSampleConfig.scriptId, '.clasp.json.sample must have a scriptId placeholder');
  });

  test('TC 1: setupSpreadsheet initialization and idempotent data preservation', () => {
    const { ss, context } = createGasEnvironment('token-abc-999');

    vm.runInContext('setupSpreadsheet()', context);

    assert.ok(ss.getSheetByName('wear_history'), 'wear_history sheet must be created');
    assert.ok(ss.getSheetByName('wife_ng'), 'wife_ng sheet must be created');
    assert.ok(ss.getSheetByName('analytics'), 'analytics sheet must be created');
    assert.ok(ss.getSheetByName('meta_config'), 'meta_config sheet must be created');

    const tokenVal = vm.runInContext(
      'readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "secretToken")',
      context
    );
    assert.equal(tokenVal, 'token-abc-999', 'secretToken must be stored in meta_config');

    const wearSheet = ss.getSheetByName('wear_history');
    wearSheet.appendRow(['w1', '2026-10-18', 'office', 'S1', '白シャツ', 'P1', '黒パンツ', 1000]);
    assert.equal(wearSheet.getLastRow(), 2, 'wear_history should have 2 rows (header + 1 record)');

    vm.runInContext('setupSpreadsheet()', context);
    assert.equal(
      wearSheet.getLastRow(),
      2,
      'Existing data must NOT be cleared on re-running setupSpreadsheet'
    );
    const values = wearSheet.getRange(2, 1, 1, 8).getValues()[0];
    assert.equal(values[0], 'w1', 'Saved record ID must remain unchanged');
  });

  test('TC 2: Fail-Closed authentication (doGet & doPost)', () => {
    const { context } = createGasEnvironment('correct-token-555');
    vm.runInContext('setupSpreadsheet()', context);

    const getNoTokenRes = JSON.parse(
      vm.runInContext('doGet({ parameter: {} })', context).getContent()
    );
    assert.equal(getNoTokenRes.ok, false);
    assert.match(getNoTokenRes.error, /認証エラー/);

    const getWrongTokenRes = JSON.parse(
      vm.runInContext('doGet({ parameter: { token: "wrong" } })', context).getContent()
    );
    assert.equal(getWrongTokenRes.ok, false);

    const getSuccessRes = JSON.parse(
      vm.runInContext('doGet({ parameter: { token: "correct-token-555" } })', context).getContent()
    );
    assert.equal(getSuccessRes.ok, true);

    const postNoTokenRes = JSON.parse(
      vm.runInContext(
        'doPost({ postData: { contents: JSON.stringify({ action: "push" }) } })',
        context
      ).getContent()
    );
    assert.equal(postNoTokenRes.ok, false);

    const postSuccessRes = JSON.parse(
      vm.runInContext(
        'doPost({ postData: { contents: JSON.stringify({ action: "push", token: "correct-token-555" }) } })',
        context
      ).getContent()
    );
    assert.equal(postSuccessRes.ok, true);
  });

  test('TC 2-B: raw Code.gs (clasp push) fail-closed & meta_config manual token registration', () => {
    const ss = new MockSpreadsheet();
    const sandbox = {
      SpreadsheetApp: { getActiveSpreadsheet: () => ss },
      LockService: {
        getScriptLock: () => ({
          tryLock: () => true,
          releaseLock: () => {},
        }),
      },
      Logger: { log: () => {} },
      ContentService: {
        MimeType: { JSON: 'application/json' },
        createTextOutput: (str) => ({
          setMimeType: () => ({ getContent: () => str }),
        }),
      },
      Date,
      Math,
      String,
      Number,
      Array,
      Object,
      Set,
      Map,
      JSON,
      console,
    };
    const context = vm.createContext(sandbox);

    vm.runInContext(getCodeGsContent(), context);
    vm.runInContext('setupSpreadsheet()', context);

    const unconfiguredRes = JSON.parse(
      vm.runInContext('doGet({ parameter: { token: "my-clasp-token" } })', context).getContent()
    );
    assert.equal(unconfiguredRes.ok, false);
    assert.match(unconfiguredRes.error, /認証エラー/);

    const metaSheet = ss.getSheetByName('meta_config');
    assert.ok(metaSheet, 'meta_config sheet must exist after setupSpreadsheet');
    metaSheet.appendRow(['secretToken', 'my-clasp-token', new Date().toISOString()]);

    const wrongTokenRes = JSON.parse(
      vm.runInContext('doGet({ parameter: { token: "wrong-token" } })', context).getContent()
    );
    assert.equal(wrongTokenRes.ok, false);
    assert.match(wrongTokenRes.error, /認証エラー/);

    const successGetRes = JSON.parse(
      vm.runInContext('doGet({ parameter: { token: "my-clasp-token" } })', context).getContent()
    );
    assert.equal(successGetRes.ok, true);

    const successPostRes = JSON.parse(
      vm.runInContext(
        'doPost({ postData: { contents: JSON.stringify({ action: "push", token: "my-clasp-token" }) } })',
        context
      ).getContent()
    );
    assert.equal(successPostRes.ok, true);
  });

  test('TC 3: two-device bidirectional merge without data loss', () => {
    const { context } = createGasEnvironment('sync-token-111');
    vm.runInContext('setupSpreadsheet()', context);

    const pixelPayload = {
      action: 'push',
      token: 'sync-token-111',
      wearHistory: [
        {
          id: 'rec_today',
          date: '2026-10-18',
          scene: 'office',
          shirtId: 'S2',
          pantsId: 'P8',
          timestamp: 1000,
        },
        {
          id: 'rec_yesterday',
          date: '2026-10-17',
          scene: 'remote',
          shirtId: 'S1',
          pantsId: 'P2',
          timestamp: 500,
        },
      ],
      wifeNgPairs: [
        { shirtId: 'S1', pantsId: 'P5', reason: '色被り', createdAt: '2026-10-18T08:00:00Z' },
      ],
      itemNamesMap: { S1: 'S1シャツ', S2: 'S2シャツ', P2: 'P2パンツ', P8: 'P8スラックス' },
    };
    const res1 = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(pixelPayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(res1.ok, true);
    assert.equal(res1.wearHistory.length, 2);

    const macPayload = {
      action: 'push',
      token: 'sync-token-111',
      wearHistory: [
        {
          id: 'rec_yesterday',
          date: '2026-10-17',
          scene: 'remote',
          shirtId: 'S1',
          pantsId: 'P2',
          timestamp: 500,
        },
      ],
      wifeNgPairs: [
        { shirtId: 'S3', pantsId: 'P4', reason: 'デニム重複', createdAt: '2026-10-18T20:00:00Z' },
      ],
      itemNamesMap: { S1: 'S1シャツ', S3: 'S3シャツ', P4: 'P4パンツ' },
    };
    const res2 = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(macPayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(res2.ok, true);
    assert.equal(res2.wearHistory.length, 2, 'Pixel record for 10/18 must NOT be lost');
    assert.equal(res2.wifeNgPairs.length, 2, 'Both wife NG pairs must be merged');
  });

  test('TC 4: persistent tombstones prevent resurrection and allow valid re-registration', () => {
    const { context } = createGasEnvironment('sync-token-111');
    vm.runInContext('setupSpreadsheet()', context);

    const baseTime = Date.now() - 30000;
    const t1 = baseTime;
    const t1Iso = new Date(t1).toISOString();
    const t2 = baseTime + 10000;
    const t3 = baseTime + 20000;
    const t3Iso = new Date(t3).toISOString();
    const t4 = baseTime + 25000;

    const initPayload = {
      action: 'push',
      token: 'sync-token-111',
      wearHistory: [
        { id: 'rec_old_1', date: '2026-10-10', scene: 'office', shirtId: 'S1', pantsId: 'P1', timestamp: t1 },
        { id: 'rec_keep_2', date: '2026-10-11', scene: 'office', shirtId: 'S2', pantsId: 'P2', timestamp: t1 },
      ],
      wifeNgPairs: [
        { shirtId: 'S1', pantsId: 'P1', reason: 'NG1', createdAt: t1Iso },
        { shirtId: 'S2', pantsId: 'P2', reason: 'NG2', createdAt: t1Iso },
      ],
    };
    vm.runInContext(
      `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(initPayload))} } })`,
      context
    );

    const deletePayload = {
      action: 'push',
      token: 'sync-token-111',
      wearHistory: [
        { id: 'rec_keep_2', date: '2026-10-11', scene: 'office', shirtId: 'S2', pantsId: 'P2', timestamp: t1 },
      ],
      deletedWearMap: { rec_old_1: t2 },
      deletedWifeNgMap: { S1_P1: t2 },
    };
    const deleteRes = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(deletePayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(deleteRes.ok, true);
    assert.equal(deleteRes.wearHistory.length, 1);
    assert.equal(deleteRes.wifeNgPairs.length, 1);

    const savedTombstones = JSON.parse(
      vm.runInContext(
        'readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "syncTombstones")',
        context
      )
    );
    assert.equal(savedTombstones.deletedWearMap.rec_old_1, t2, 'Tombstone for rec_old_1 must be persisted');
    assert.equal(savedTombstones.deletedWifeNgMap.S1_P1, t2, 'Tombstone for S1_P1 must be persisted');

    const staleMacPayload = {
      action: 'push',
      token: 'sync-token-111',
      wearHistory: [
        { id: 'rec_old_1', date: '2026-10-10', scene: 'office', shirtId: 'S1', pantsId: 'P1', timestamp: t1 },
        { id: 'rec_keep_2', date: '2026-10-11', scene: 'office', shirtId: 'S2', pantsId: 'P2', timestamp: t1 },
      ],
      wifeNgPairs: [
        { shirtId: 'S1', pantsId: 'P1', reason: 'NG1', createdAt: t1Iso },
        { shirtId: 'S2', pantsId: 'P2', reason: 'NG2', createdAt: t1Iso },
      ],
    };
    const staleRes = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(staleMacPayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(staleRes.ok, true);
    assert.equal(staleRes.wearHistory.length, 1, 'Deleted wear record must NOT resurrect from stale device push');
    assert.equal(staleRes.wearHistory[0].id, 'rec_keep_2');
    assert.equal(staleRes.wifeNgPairs.length, 1, 'Deleted wife NG pair must NOT resurrect from stale device push');
    assert.equal(staleRes.wifeNgPairs[0].shirtId, 'S2');

    const reregisterPayload = {
      action: 'push',
      token: 'sync-token-111',
      wifeNgPairs: [
        { shirtId: 'S1', pantsId: 'P1', reason: 'やっぱりダメ出しされた', createdAt: t3Iso },
      ],
    };
    const reregisterRes = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(reregisterPayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(reregisterRes.ok, true);
    assert.equal(reregisterRes.wifeNgPairs.length, 2, 'Re-registered wife NG pair must be accepted');
    const s1p1 = reregisterRes.wifeNgPairs.find((p) => p.shirtId === 'S1' && p.pantsId === 'P1');
    assert.ok(s1p1);
    assert.equal(s1p1.reason, 'やっぱりダメ出しされた');

    const clearPayload = {
      action: 'push',
      token: 'sync-token-111',
      wearHistoryClearedAt: t4,
    };
    vm.runInContext(
      `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(clearPayload))} } })`,
      context
    );

    const staleAfterClearRes = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(staleMacPayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(
      staleAfterClearRes.wearHistory.length,
      0,
      'Old records must NOT resurrect after wearHistoryClearedAt'
    );
  });

  test('TC 5: LockService concurrency control and lock lifecycle (doGet & doPost)', () => {
    const { context, getLockStatus } = createGasEnvironment('sync-token-111', {
      shouldAcquire: true,
    });
    vm.runInContext('setupSpreadsheet()', context);

    const res = JSON.parse(
      vm.runInContext(
        'doPost({ postData: { contents: JSON.stringify({ action: "push", token: "sync-token-111" }) } })',
        context
      ).getContent()
    );
    assert.equal(res.ok, true);

    const lockStatus = getLockStatus();
    assert.equal(lockStatus.lockTryCount, 1, 'Lock must be requested');
    assert.equal(lockStatus.lockReleaseCount, 1, 'Lock must be released');
    assert.equal(lockStatus.lockAcquired, false, 'Lock must not remain held after doPost');

    const { context: lockedContext } = createGasEnvironment('sync-token-111', {
      shouldAcquire: false,
    });
    const conflictRes = JSON.parse(
      vm.runInContext(
        'doPost({ postData: { contents: JSON.stringify({ action: "push", token: "sync-token-111" }) } })',
        lockedContext
      ).getContent()
    );
    assert.equal(conflictRes.ok, false);
    assert.match(conflictRes.error, /他端末と同期処理中です/);

    const getSuccess = JSON.parse(
      vm.runInContext('doGet({ parameter: { token: "sync-token-111" } })', context).getContent()
    );
    assert.equal(getSuccess.ok, true);
    const getLockStat = getLockStatus();
    assert.equal(getLockStat.lockTryCount, 2, 'Lock must be requested for doGet');
    assert.equal(getLockStat.lockReleaseCount, 2, 'Lock must be released after doGet');
    assert.equal(getLockStat.lockAcquired, false, 'Lock must not remain held after doGet');

    const getConflictRes = JSON.parse(
      vm.runInContext('doGet({ parameter: { token: "sync-token-111" } })', lockedContext).getContent()
    );
    assert.equal(getConflictRes.ok, false);
    assert.match(getConflictRes.error, /他端末と同期処理中です/);
  });

  test('TC 6: custom closet data protection, rejection of timestamp-less reset & explicit reset', () => {
    const { context } = createGasEnvironment('sync-token-111');
    vm.runInContext('setupSpreadsheet()', context);

    const customDataPayload = {
      action: 'push',
      token: 'sync-token-111',
      customClosetData: {
        items: [{ id: 'P16', name: '黒スラックス', category: 'pants', dressScore: 4.5, comfortScore: 4.0 }],
        updatedAt: 1000,
      },
      customClosetDataUpdatedAt: 1000,
    };
    const res1 = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(customDataPayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(res1.ok, true);
    assert.ok(res1.customClosetData && res1.customClosetData.items.length === 1);

    const normalPushPayload = {
      action: 'push',
      token: 'sync-token-111',
      wearHistory: [
        { id: 'r1', date: '2026-10-18', scene: 'office', shirtId: 'S1', pantsId: 'P16', timestamp: 500 },
      ],
    };
    const res2 = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(normalPushPayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(res2.ok, true);
    assert.ok(
      res2.customClosetData && res2.customClosetData.items.length === 1,
      'Custom closet data must NOT be cleared by undefined push'
    );

    const staleNoTsResetPayload = {
      action: 'push',
      token: 'sync-token-111',
      clearCustomClosetData: true,
    };
    const staleNoTsRes = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(staleNoTsResetPayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(staleNoTsRes.ok, true);
    assert.ok(
      staleNoTsRes.customClosetData && staleNoTsRes.customClosetData.items.length === 1,
      'Custom closet data must NOT be cleared by timestamp-less reset'
    );

    const resetPayload = {
      action: 'push',
      token: 'sync-token-111',
      clearCustomClosetData: true,
      customClosetDataClearedAt: 2000,
    };
    const res3 = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(resetPayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(res3.ok, true);
    assert.equal(
      res3.customClosetData,
      null,
      'Custom closet data must be cleared when valid timestamped clearCustomClosetData is sent'
    );
  });

  test('TC 7: in-flight mutation reconciliation, selective tombstone pruning & concurrent locking', () => {
    const { ss, context } = createGasEnvironment('sync-token-111');
    vm.runInContext('setupSpreadsheet()', context);

    const defaultClosetMock = { items: [] };

    const sentTombstones = {
      deletedWearMap: { rec_sent: 1000 },
      deletedWifeNgMap: { S1_P1: 1000 },
      wearHistoryClearedAt: 1000,
      clearCustomClosetData: true,
      customClosetDataClearedAt: 1000,
    };
    const currentTombstones = {
      deletedWearMap: { rec_sent: 1000, rec_inflight: 1500 },
      deletedWifeNgMap: { S1_P1: 1000, S2_P2: 1600 },
      wearHistoryClearedAt: 1000,
      clearCustomClosetData: true,
      customClosetDataClearedAt: 1500,
    };

    const pruned = pruneCompletedTombstones(currentTombstones, sentTombstones, true);
    assert.equal(pruned.deletedWearMap.rec_sent, undefined, 'Sent wear tombstone must be pruned');
    assert.equal(pruned.deletedWearMap.rec_inflight, 1500, 'In-flight wear tombstone must be preserved');
    assert.equal(pruned.deletedWifeNgMap.S1_P1, undefined, 'Sent wife NG tombstone must be pruned');
    assert.equal(pruned.deletedWifeNgMap.S2_P2, 1600, 'In-flight wife NG tombstone must be preserved');
    assert.equal(pruned.wearHistoryClearedAt, undefined, 'Sent clearedAt must be pruned');
    assert.equal(pruned.clearCustomClosetData, true, 'In-flight clearCustomClosetData must be preserved');
    assert.equal(pruned.customClosetDataClearedAt, 1500, 'In-flight customClosetDataClearedAt must be preserved');
    assert.equal(hasRemainingTombstones(pruned), true, 'Remaining tombstones must be detected');

    const baseTime = Date.now() - 10000;
    const t_init = baseTime;
    const t_inflight_del = baseTime + 1000;
    const t_inflight_add = baseTime + 2000;

    const initPayload = {
      action: 'push',
      token: 'sync-token-111',
      wearHistory: [
        { id: 'rec_keep', date: '2026-10-17', scene: 'office', shirtId: 'S2', pantsId: 'P2', timestamp: t_init },
        { id: 'rec_to_delete', date: '2026-10-18', scene: 'office', shirtId: 'S1', pantsId: 'P1', timestamp: t_init },
      ],
      wifeNgPairs: [],
    };
    vm.runInContext(
      `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(initPayload))} } })`,
      context
    );

    const push1SentTombstones = { deletedWearMap: {}, deletedWifeNgMap: {} };
    const localStateDuringPush1 = {
      wearHistory: [
        { id: 'rec_keep', date: '2026-10-17', scene: 'office', shirtId: 'S2', pantsId: 'P2', timestamp: t_init },
        { id: 'rec_new', date: '2026-10-18', scene: 'remote', shirtId: 'S3', pantsId: 'P3', timestamp: t_inflight_add },
      ],
      wifeNgPairs: [
        { shirtId: 'S1', pantsId: 'P9', reason: '通信中NG', createdAt: new Date(t_inflight_add).toISOString() },
      ],
      closetData: defaultClosetMock,
      hasCustomData: false,
      tombstones: {
        deletedWearMap: { rec_to_delete: t_inflight_del },
        deletedWifeNgMap: {},
      },
    };

    const serverPush1Response = {
      ok: true,
      wearHistory: [
        { id: 'rec_keep', date: '2026-10-17', scene: 'office', shirtId: 'S2', pantsId: 'P2', timestamp: t_init },
        { id: 'rec_to_delete', date: '2026-10-18', scene: 'office', shirtId: 'S1', pantsId: 'P1', timestamp: t_init },
      ],
      wifeNgPairs: [],
    };

    const reconcile1 = reconcileSyncResponse({
      serverResponse: serverPush1Response,
      currentLocal: localStateDuringPush1,
      sentTombstones: push1SentTombstones,
      hasInFlightMutations: true,
      defaultClosetData: defaultClosetMock,
    });

    assert.equal(
      reconcile1.remainingTombstones.deletedWearMap.rec_to_delete,
      t_inflight_del,
      'In-flight tombstone must NOT be cleared by older response'
    );
    assert.equal(
      reconcile1.wearHistory.some((r) => r.id === 'rec_to_delete'),
      false,
      'Deleted record must NOT resurrect from older response'
    );
    assert.equal(
      reconcile1.wearHistory.some((r) => r.id === 'rec_new'),
      true,
      'In-flight added wear record must NOT be lost'
    );
    assert.equal(
      reconcile1.wifeNgPairs.some((p) => p.shirtId === 'S1' && p.pantsId === 'P9'),
      true,
      'In-flight added wife NG pair must NOT be lost'
    );
    assert.equal(reconcile1.stillDirty, true, 'stillDirty must remain true for follow-up push');

    const push2Payload = {
      action: 'push',
      token: 'sync-token-111',
      wearHistory: reconcile1.wearHistory,
      wifeNgPairs: reconcile1.wifeNgPairs,
      deletedWearMap: reconcile1.remainingTombstones.deletedWearMap,
      deletedWifeNgMap: reconcile1.remainingTombstones.deletedWifeNgMap,
    };
    const push2Res = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(push2Payload))} } })`,
        context
      ).getContent()
    );
    assert.equal(push2Res.ok, true);
    assert.equal(push2Res.wearHistory.some((r) => r.id === 'rec_to_delete'), false);
    assert.equal(push2Res.wearHistory.some((r) => r.id === 'rec_new'), true);
    assert.equal(push2Res.wifeNgPairs.some((p) => p.shirtId === 'S1' && p.pantsId === 'P9'), true);

    const reconcile2 = reconcileSyncResponse({
      serverResponse: push2Res,
      currentLocal: {
        ...localStateDuringPush1,
        wearHistory: reconcile1.wearHistory,
        wifeNgPairs: reconcile1.wifeNgPairs,
        tombstones: reconcile1.remainingTombstones,
      },
      sentTombstones: reconcile1.remainingTombstones,
      hasInFlightMutations: false,
      defaultClosetData: defaultClosetMock,
    });
    assert.equal(hasRemainingTombstones(reconcile2.remainingTombstones), false);
    assert.equal(reconcile2.stillDirty, false);

    const pullStartTombstones = { deletedWearMap: {}, deletedWifeNgMap: {} };
    const localStateDuringPull = {
      wearHistory: [
        {
          id: 'rec_local_newer',
          date: '2026-10-18',
          scene: 'office',
          shirtId: 'S4',
          pantsId: 'P4',
          timestamp: t_inflight_add + 1000,
        },
      ],
      wifeNgPairs: [],
      closetData: defaultClosetMock,
      hasCustomData: false,
      tombstones: {
        deletedWearMap: { rec_keep: t_inflight_add + 1000 },
        deletedWifeNgMap: {},
      },
    };
    const stalePullResponse = {
      ok: true,
      wearHistory: [
        { id: 'rec_keep', date: '2026-10-17', scene: 'office', shirtId: 'S2', pantsId: 'P2', timestamp: t_init },
      ],
      wifeNgPairs: [],
    };

    const reconcilePull = reconcileSyncResponse({
      serverResponse: stalePullResponse,
      currentLocal: localStateDuringPull,
      sentTombstones: pullStartTombstones,
      hasInFlightMutations: true,
      defaultClosetData: defaultClosetMock,
    });

    assert.equal(
      reconcilePull.wearHistory.some((r) => r.id === 'rec_keep'),
      false,
      'Pull must NOT resurrect deleted record'
    );
    assert.equal(
      reconcilePull.wearHistory.some((r) => r.id === 'rec_local_newer'),
      true,
      'Pull must NOT overwrite in-flight record'
    );
    assert.equal(reconcilePull.stillDirty, true, 'Pull with in-flight mutations must remain dirty');

    let activeLocks = 0;
    const concurrentSandbox = {
      SpreadsheetApp: { getActiveSpreadsheet: () => ss },
      LockService: {
        getScriptLock: () => ({
          tryLock: () => {
            if (activeLocks > 0) return false;
            activeLocks++;
            return true;
          },
          releaseLock: () => {
            if (activeLocks > 0) activeLocks--;
          },
        }),
      },
      Logger: { log: () => {} },
      ContentService: {
        MimeType: { JSON: 'application/json' },
        createTextOutput: (str) => ({ setMimeType: () => ({ getContent: () => str }) }),
      },
      Date,
      Math,
      String,
      Number,
      Array,
      Object,
      Set,
      Map,
      JSON,
      console,
    };
    const concurrentContext = vm.createContext(concurrentSandbox);
    vm.runInContext(
      getCodeGsContent().replace('__SMART_CLOSET_SECRET_TOKEN__', 'sync-token-111'),
      concurrentContext
    );

    activeLocks = 1;
    const conflictPayload = { action: 'push', token: 'sync-token-111', wearHistory: [] };
    const conflictResult = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(conflictPayload))} } })`,
        concurrentContext
      ).getContent()
    );
    assert.equal(conflictResult.ok, false);
    assert.match(conflictResult.error, /他端末と同期処理中です/);

    activeLocks = 0;
    const retryResult = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(conflictPayload))} } })`,
        concurrentContext
      ).getContent()
    );
    assert.equal(retryResult.ok, true);

    const t_custom_reset1 = baseTime + 5000;
    const t_custom_reset2 = baseTime + 6000;

    const customInitPayload = {
      action: 'push',
      token: 'sync-token-111',
      customClosetData: {
        items: [{ id: 'P99', name: '特注パンツ', category: 'pants', dressScore: 4.0, comfortScore: 4.0 }],
      },
    };
    const customInitRes = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(customInitPayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(customInitRes.ok, true);
    assert.equal(customInitRes.customClosetData.items.length, 1);

    const pushCustom1SentTombstones = {
      deletedWearMap: {},
      deletedWifeNgMap: {},
      clearCustomClosetData: true,
      customClosetDataClearedAt: t_custom_reset1,
    };

    const localStateDuringPushCustom1 = {
      wearHistory: [],
      wifeNgPairs: [],
      closetData: defaultClosetMock,
      hasCustomData: false,
      tombstones: {
        deletedWearMap: {},
        deletedWifeNgMap: {},
        clearCustomClosetData: true,
        customClosetDataClearedAt: t_custom_reset2,
      },
    };

    const serverPushCustom1Response = {
      ok: true,
      customClosetData: null,
    };

    const reconcileCustom = reconcileSyncResponse({
      serverResponse: serverPushCustom1Response,
      currentLocal: localStateDuringPushCustom1,
      sentTombstones: pushCustom1SentTombstones,
      hasInFlightMutations: true,
      hasInFlightCustomDataChange: true,
      defaultClosetData: defaultClosetMock,
    });

    assert.equal(
      reconcileCustom.remainingTombstones.clearCustomClosetData,
      true,
      'In-flight reset instruction must NOT be pruned'
    );
    assert.equal(reconcileCustom.remainingTombstones.customClosetDataClearedAt, t_custom_reset2);
    assert.equal(reconcileCustom.stillDirty, true, 'stillDirty must remain true for follow-up push');

    const pushCustom2Payload = {
      action: 'push',
      token: 'sync-token-111',
      clearCustomClosetData: true,
      customClosetDataClearedAt: reconcileCustom.remainingTombstones.customClosetDataClearedAt,
    };
    const pushCustom2Res = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(pushCustom2Payload))} } })`,
        context
      ).getContent()
    );
    assert.equal(pushCustom2Res.ok, true);
    assert.equal(pushCustom2Res.customClosetData, null);

    const reconcileCustom2 = reconcileSyncResponse({
      serverResponse: pushCustom2Res,
      currentLocal: {
        ...localStateDuringPushCustom1,
        tombstones: reconcileCustom.remainingTombstones,
      },
      sentTombstones: reconcileCustom.remainingTombstones,
      hasInFlightMutations: false,
      hasInFlightCustomDataChange: false,
      defaultClosetData: defaultClosetMock,
    });
    assert.equal(hasRemainingTombstones(reconcileCustom2.remainingTombstones), false);
    assert.equal(reconcileCustom2.stillDirty, false);
  });

  test('TC 8: stale custom closet data resurrection prevention, valid re-import & stale deletion rejection', () => {
    const { context } = createGasEnvironment('sync-token-111');
    vm.runInContext('setupSpreadsheet()', context);

    const defaultClosetMock = { items: [] };
    const baseTime = Date.now() - 20000;
    const t0_imported = baseTime;
    const t1_deleted = baseTime + 10000;
    const t2_reimported = baseTime + 20000;

    const initCustomPayload = {
      action: 'push',
      token: 'sync-token-111',
      customClosetData: {
        items: [{ id: 'P88', name: '旧カスタムパンツ', category: 'pants', dressScore: 4.0, comfortScore: 4.0 }],
        updatedAt: t0_imported,
      },
      customClosetDataUpdatedAt: t0_imported,
    };
    const initRes = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(initCustomPayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(initRes.ok, true);
    assert.equal(initRes.customClosetData.items.length, 1);

    const resetPayloadA = {
      action: 'push',
      token: 'sync-token-111',
      clearCustomClosetData: true,
      customClosetDataClearedAt: t1_deleted,
    };
    const resetResA = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(resetPayloadA))} } })`,
        context
      ).getContent()
    );
    assert.equal(resetResA.ok, true);
    assert.equal(resetResA.customClosetData, null, 'Custom closet data must be cleared on server');

    const savedTombstones = JSON.parse(
      vm.runInContext(
        'readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "syncTombstones")',
        context
      )
    );
    assert.equal(
      savedTombstones.customClosetDataClearedAt,
      t1_deleted,
      'customClosetDataClearedAt must be persisted in server tombstones'
    );

    const stalePushPayloadB = {
      action: 'push',
      token: 'sync-token-111',
      wearHistory: [
        {
          id: 'rec_b',
          date: '2026-10-18',
          scene: 'office',
          shirtId: 'S1',
          pantsId: 'P1',
          timestamp: t1_deleted + 100,
        },
      ],
      customClosetData: {
        items: [{ id: 'P88', name: '旧カスタムパンツ', category: 'pants', dressScore: 4.0, comfortScore: 4.0 }],
        updatedAt: t0_imported,
      },
      customClosetDataUpdatedAt: t0_imported,
    };
    const staleResB = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(stalePushPayloadB))} } })`,
        context
      ).getContent()
    );
    assert.equal(staleResB.ok, true);
    assert.equal(staleResB.customClosetData, null, 'Stale custom closet data must NOT resurrect on server!');
    assert.equal(
      staleResB.customClosetDataClearedAt,
      t1_deleted,
      'Server must return customClosetDataClearedAt to stale client'
    );

    const localStateB = {
      wearHistory: stalePushPayloadB.wearHistory,
      wifeNgPairs: [],
      closetData: stalePushPayloadB.customClosetData,
      hasCustomData: true,
      tombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
    };
    const reconcileB = reconcileSyncResponse({
      serverResponse: staleResB,
      currentLocal: localStateB,
      sentTombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
      hasInFlightMutations: false,
      defaultClosetData: defaultClosetMock,
    });
    assert.equal(reconcileB.isCustomDataPresent, false, 'Client B must synchronize deletion from server');
    assert.deepEqual(reconcileB.closetData, defaultClosetMock);

    const reimportPayload = {
      action: 'push',
      token: 'sync-token-111',
      customClosetData: {
        items: [{ id: 'P100', name: '新カスタムスラックス', category: 'pants', dressScore: 4.8, comfortScore: 4.5 }],
        updatedAt: t2_reimported,
      },
      customClosetDataUpdatedAt: t2_reimported,
    };
    const reimportRes = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(reimportPayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(reimportRes.ok, true);
    assert.ok(
      reimportRes.customClosetData && reimportRes.customClosetData.items.length === 1,
      'New custom closet data must be accepted'
    );
    assert.equal(reimportRes.customClosetData.items[0].id, 'P100');

    const tombstonesAfterReimport = JSON.parse(
      vm.runInContext(
        'readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "syncTombstones")',
        context
      )
    );
    assert.equal(tombstonesAfterReimport.customClosetDataClearedAt, 0, 'Tombstone must be cleared after newer reimport');

    const noTsResetPayloadB = {
      action: 'push',
      token: 'sync-token-111',
      clearCustomClosetData: true,
    };
    const noTsResetResB = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(noTsResetPayloadB))} } })`,
        context
      ).getContent()
    );
    assert.equal(noTsResetResB.ok, true);
    assert.ok(
      noTsResetResB.customClosetData && noTsResetResB.customClosetData.items.length === 1,
      'Timestamp-less deletion must NOT wipe out reimported custom data!'
    );
    assert.equal(noTsResetResB.customClosetData.items[0].id, 'P100');

    const staleResetPayloadB = {
      action: 'push',
      token: 'sync-token-111',
      wearHistory: [
        {
          id: 'rec_b2',
          date: '2026-10-18',
          scene: 'remote',
          shirtId: 'S2',
          pantsId: 'P2',
          timestamp: t1_deleted + 200,
        },
      ],
      clearCustomClosetData: true,
      customClosetDataClearedAt: t1_deleted,
    };
    const staleResetResB = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(staleResetPayloadB))} } })`,
        context
      ).getContent()
    );
    assert.equal(staleResetResB.ok, true);
    assert.ok(
      staleResetResB.customClosetData && staleResetResB.customClosetData.items.length === 1,
      'Stale reset instruction must NOT wipe out newer reimported custom data!'
    );
    assert.equal(staleResetResB.customClosetData.items[0].id, 'P100');
    const tombstonesAfterStaleReset = JSON.parse(
      vm.runInContext(
        'readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "syncTombstones")',
        context
      )
    );
    assert.equal(
      tombstonesAfterStaleReset.customClosetDataClearedAt,
      0,
      'Server tombstone must remain 0 after ignoring stale deletion'
    );

    const t3_newer_delete = t2_reimported + 10000;
    const newerResetPayloadB = {
      action: 'push',
      token: 'sync-token-111',
      clearCustomClosetData: true,
      customClosetDataClearedAt: t3_newer_delete,
    };
    const newerResetResB = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(newerResetPayloadB))} } })`,
        context
      ).getContent()
    );
    assert.equal(newerResetResB.ok, true);
    assert.equal(newerResetResB.customClosetData, null, 'Newer deletion instruction must wipe custom data');
    assert.equal(
      newerResetResB.customClosetDataClearedAt,
      t3_newer_delete,
      'Server must return newer deletion timestamp'
    );
    const tombstonesAfterNewerReset = JSON.parse(
      vm.runInContext(
        'readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "syncTombstones")',
        context
      )
    );
    assert.equal(tombstonesAfterNewerReset.customClosetDataClearedAt, t3_newer_delete);
  });

  test('TC 9: array fallback timestamp preservation and superseded wear record safety', () => {
    const { ss, context } = createGasEnvironment('sync-token-222');
    vm.runInContext('setupSpreadsheet()', context);

    const baseTime = Date.now() - 30000;
    const t1_deleted = baseTime;
    const t2_readded = baseTime + 10000;

    const readdPayloadA = {
      action: 'push',
      token: 'sync-token-222',
      wifeNgPairs: [
        { shirtId: 'S1', pantsId: 'P2', reason: '再登録NG', createdAt: new Date(t2_readded).toISOString() },
      ],
    };
    const readdResA = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(readdPayloadA))} } })`,
        context
      ).getContent()
    );
    assert.equal(readdResA.ok, true);
    assert.equal(readdResA.wifeNgPairs.length, 1);

    const stalePushPayloadB = {
      action: 'push',
      token: 'sync-token-222',
      deletedWifeNgMap: { S1_P2: t1_deleted },
      deletedWifeNgKeys: ['S1_P2'],
    };
    const staleResB = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(stalePushPayloadB))} } })`,
        context
      ).getContent()
    );
    assert.equal(staleResB.ok, true);
    assert.equal(
      staleResB.wifeNgPairs.length,
      1,
      'Re-added wifeNg pair must NOT be deleted by stale tombstone with array fallback'
    );
    assert.equal(staleResB.wifeNgPairs[0].shirtId, 'S1');
    assert.equal(staleResB.wifeNgPairs[0].pantsId, 'P2');

    const noTsPushPayload = {
      action: 'push',
      token: 'sync-token-222',
      deletedWifeNgKeys: ['S1_P2'],
    };
    const noTsRes = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(noTsPushPayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(noTsRes.ok, true);
    assert.equal(
      noTsRes.wifeNgPairs.length,
      1,
      'Re-added wifeNg pair must NOT be deleted by timestamp-less deletedWifeNgKeys'
    );

    const ngSheet = ss.getSheetByName('wife_ng');
    ngSheet.appendRow(['S5', '柄シャツ', 'P10', 'チェックパンツ', '手動追加NG', '']);
    const pullResManual = JSON.parse(
      vm.runInContext('doGet({ parameter: { token: "sync-token-222" } })', context).getContent()
    );
    assert.equal(pullResManual.ok, true);
    const manualPair = pullResManual.wifeNgPairs.find((p) => p.shirtId === 'S5' && p.pantsId === 'P10');
    assert.ok(manualPair, 'Manual pair without createdAt must be read');
    assert.equal(manualPair.createdAt, '', 'Empty createdAt must remain empty, NOT synthesized to Date.now');

    const deleteManualPayload = {
      action: 'push',
      token: 'sync-token-222',
      deletedWifeNgMap: { S5_P10: Date.now() },
    };
    const deleteManualRes = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(deleteManualPayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(deleteManualRes.ok, true);
    assert.equal(
      deleteManualRes.wifeNgPairs.some((p) => p.shirtId === 'S5' && p.pantsId === 'P10'),
      false,
      'Manual pair must be successfully deleted'
    );

    const t0_wear = baseTime - 5000;
    const t1_wear_replace = baseTime;
    const t2_wear_delete = baseTime + 5000;

    const initWearPayload = {
      action: 'push',
      token: 'sync-token-222',
      wearHistory: [
        { id: '2026-10-18_old', date: '2026-10-18', scene: 'office', shirtId: 'S1', pantsId: 'P1', timestamp: t0_wear },
      ],
    };
    vm.runInContext(
      `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(initWearPayload))} } })`,
      context
    );

    const wearReplacePayload = {
      action: 'push',
      token: 'sync-token-222',
      wearHistory: [
        { id: '2026-10-18_new', date: '2026-10-18', scene: 'office', shirtId: 'S2', pantsId: 'P2', timestamp: t1_wear_replace },
      ],
    };
    const wearReplaceRes = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(wearReplacePayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(wearReplaceRes.ok, true);
    assert.equal(wearReplaceRes.wearHistory[0].id, '2026-10-18_new');

    const tombstonesAfterReplace = JSON.parse(
      vm.runInContext(
        'readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "syncTombstones")',
        context
      )
    );
    assert.ok(tombstonesAfterReplace.deletedWearMap['2026-10-18_old'] >= t1_wear_replace);

    const wearDeletePayload = {
      action: 'push',
      token: 'sync-token-222',
      deletedWearMap: { '2026-10-18_new': t2_wear_delete },
      deletedWearIds: ['2026-10-18_new'],
    };
    const wearDeleteRes = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(wearDeletePayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(wearDeleteRes.ok, true);
    assert.equal(wearDeleteRes.wearHistory.length, 0);

    const staleOldWearPayload = {
      action: 'push',
      token: 'sync-token-222',
      wearHistory: [
        { id: '2026-10-18_old', date: '2026-10-18', scene: 'office', shirtId: 'S1', pantsId: 'P1', timestamp: t0_wear },
      ],
    };
    const staleOldRes = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(staleOldWearPayload))} } })`,
        context
      ).getContent()
    );
    assert.equal(staleOldRes.ok, true);
    assert.equal(
      staleOldRes.wearHistory.length,
      0,
      'Replaced old wear record must NOT resurrect after newer record is deleted'
    );
  });

  test('TC 10: client reconcileSyncResponse LWW resolution', () => {
    const defaultClosetMock = { items: [] };
    const baseTime = Date.now() - 10000;

    const t1_local_del = baseTime;
    const t2_server_upd = baseTime + 5000;

    const localWithStaleDelete = {
      wearHistory: [],
      wifeNgPairs: [],
      closetData: defaultClosetMock,
      hasCustomData: false,
      tombstones: {
        deletedWearMap: {},
        deletedWifeNgMap: {},
        clearCustomClosetData: true,
        customClosetDataClearedAt: t1_local_del,
      },
    };

    const serverResponseWithNewCustom = {
      ok: true,
      wearHistory: [],
      wifeNgPairs: [],
      customClosetData: {
        items: [{ id: 'P99', name: '新カスタム', category: 'pants', dressScore: 4.0, comfortScore: 4.0 }],
        updatedAt: t2_server_upd,
      },
      tombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
    };

    const reconciled = reconcileSyncResponse({
      serverResponse: serverResponseWithNewCustom,
      currentLocal: localWithStaleDelete,
      sentTombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
      hasInFlightMutations: true,
      hasInFlightCustomDataChange: false,
      defaultClosetData: defaultClosetMock,
    });

    assert.equal(reconciled.isCustomDataPresent, true, 'Server newer custom data must win over local stale delete');
    assert.equal(reconciled.closetData.items[0].id, 'P99');
    assert.equal(
      reconciled.remainingTombstones.clearCustomClosetData,
      undefined,
      'Stale local delete tombstone must be pruned'
    );

    const t3_local_upd = t2_server_upd + 5000;
    const localWithNewCustom = {
      wearHistory: [],
      wifeNgPairs: [],
      closetData: {
        items: [{ id: 'P101', name: 'ローカル最新カスタム', category: 'pants', dressScore: 5.0, comfortScore: 5.0 }],
        updatedAt: t3_local_upd,
      },
      hasCustomData: true,
      tombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
    };

    const reconciledLocalWins = reconcileSyncResponse({
      serverResponse: serverResponseWithNewCustom,
      currentLocal: localWithNewCustom,
      sentTombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
      hasInFlightMutations: true,
      hasInFlightCustomDataChange: false,
      defaultClosetData: defaultClosetMock,
    });

    assert.equal(reconciledLocalWins.isCustomDataPresent, true);
    assert.equal(
      reconciledLocalWins.closetData.items[0].id,
      'P101',
      'Local newer custom data must NOT be overwritten by older server data'
    );
  });

  test('TC 45: store commit helpers clear customClosetDataClearedAt, enforce monotonic updatedAt, and keep tombstones storage consistent across toggleShirtOuterwear / applyWardrobeRebuild / mergeDuplicateGarments', () => {
    const baseItems = [
      {
        id: 'S1',
        category: 'shirt',
        name: '紺カーディガン',
        imageUrl: '/images/S1.jpg',
        seasonSleeve: '長袖・秋冬',
        dressScore: 3.5,
        comfortScore: 4.5,
        officeRecommendIds: ['P1'],
        remoteRecommendIds: ['P1'],
        ngIds: [],
        ngReason: 'なし',
        notes: 'A',
      },
      {
        id: 'S2',
        category: 'shirt',
        name: '紺カーディガン複製',
        imageUrl: '/images/S2.jpg',
        seasonSleeve: '長袖・秋冬',
        dressScore: 3.5,
        comfortScore: 4.5,
        officeRecommendIds: ['P1'],
        remoteRecommendIds: ['P1'],
        ngIds: [],
        ngReason: 'なし',
        notes: 'B',
      },
      {
        id: 'P1',
        category: 'pants',
        name: 'グレースラックス',
        imageUrl: '/images/P1.jpg',
        seasonSleeve: '通年',
        dressScore: 4.0,
        comfortScore: 4.0,
        officeRecommendIds: ['S1', 'S2'],
        remoteRecommendIds: ['S1', 'S2'],
        ngIds: [],
        ngReason: 'なし',
        notes: '',
      },
    ];

    const futureClearedAt = Date.now() + 60_000;
    const staleClockNow = futureClearedAt - 30_000;
    const tombstonesWithCustomReset = {
      deletedWearMap: {},
      deletedWifeNgMap: {},
      clearCustomClosetData: true,
      customClosetDataClearedAt: futureClearedAt,
    };

    // 1. toggleShirtOuterwear 経路: 羽織り切替で customClosetDataClearedAt 解除 ＋ 単調増加 updatedAt
    const toggledRaw = setShirtOuterwear(
      { items: baseItems, updatedAt: futureClearedAt - 500 },
      'S1',
      true
    );
    const toggledCommit = prepareCustomClosetCommit({
      nextData: toggledRaw,
      prevUpdatedAt: futureClearedAt - 500,
      currentTombstones: tombstonesWithCustomReset,
      nowMs: staleClockNow,
    });
    assert.equal(toggledCommit.closetData.items[0].isOuterwear, true);
    assert.equal(
      toggledCommit.closetData.updatedAt,
      futureClearedAt + 1,
      'toggleShirtOuterwear commit must exceed future customClosetDataClearedAt monotonically'
    );
    assert.equal(toggledCommit.tombstones.clearCustomClosetData, false);
    assert.equal(toggledCommit.tombstones.customClosetDataClearedAt, undefined);

    // GAS 同期調停でもサーバー側リセットに上書きされず生き残ること
    const afterToggleSync = reconcileSyncResponse({
      serverResponse: {
        ok: true,
        wearHistory: [],
        wifeNgPairs: [],
        customClosetData: null,
        customClosetDataClearedAt: futureClearedAt,
        tombstones: {
          deletedWearMap: {},
          deletedWifeNgMap: {},
          clearCustomClosetData: true,
          customClosetDataClearedAt: futureClearedAt,
        },
      },
      currentLocal: {
        wearHistory: [],
        wifeNgPairs: [],
        closetData: toggledCommit.closetData,
        hasCustomData: true,
        tombstones: toggledCommit.tombstones,
      },
      sentTombstones: { deletedWearMap: {}, deletedWifeNgMap: {} },
      hasInFlightMutations: false,
      hasInFlightCustomDataChange: false,
      defaultClosetData: { items: baseItems },
    });
    assert.equal(afterToggleSync.isCustomDataPresent, true);
    assert.equal(afterToggleSync.closetData.items[0].isOuterwear, true);

    // 2. applyWardrobeRebuild 経路: リビルド適用で customClosetDataClearedAt 解除 ＋ 単調増加 updatedAt
    const diffs = computeRebuildDiffs({
      currentItems: baseItems,
      rebuildItems: [
        {
          ...baseItems[0],
          isOuterwear: true,
        },
      ],
      mode: 'quick',
    });
    const rebuildResult = applyRebuildDiffs({
      closetData: { items: baseItems, updatedAt: futureClearedAt + 20 },
      diffs,
      fieldSelections: { S1: diffs[0].defaultSelection },
    });
    assert.equal(rebuildResult.valid, true);
    const rebuildCommit = prepareCustomClosetCommit({
      nextData: rebuildResult.data,
      prevUpdatedAt: futureClearedAt + 20,
      currentTombstones: {
        ...tombstonesWithCustomReset,
        customClosetDataClearedAt: futureClearedAt + 10,
      },
      nowMs: staleClockNow,
    });
    assert.equal(
      rebuildCommit.closetData.updatedAt,
      futureClearedAt + 21,
      'applyWardrobeRebuild commit must exceed prevUpdatedAt even if raw Date.now() is behind'
    );
    assert.equal(rebuildCommit.tombstones.clearCustomClosetData, false);
    assert.equal(rebuildCommit.tombstones.customClosetDataClearedAt, undefined);

    // 3. mergeDuplicateGarments 経路: 重複統合で deletedWearMap は残しつつ customClosetDataClearedAt を解除
    const mergeResult = executeDuplicateMerge({
      closetData: { items: baseItems, updatedAt: futureClearedAt - 10 },
      wearHistory: [
        { id: '2026-12-01_1000', date: '2026-12-01', shirtId: 'S2', pantsId: 'P1', scene: 'office', timestamp: 1000 },
      ],
      wifeNgPairs: [],
      selections: [{ survivorId: 'S1', removedIds: ['S2'], included: true }],
      currentTombstones: tombstonesWithCustomReset,
    });
    assert.equal(mergeResult.ok, true);
    const mergeCommit = prepareCustomClosetCommit({
      nextData: mergeResult.closetData,
      prevUpdatedAt: futureClearedAt - 10,
      currentTombstones: tombstonesWithCustomReset,
      extraTombstoneUpdates: mergeResult.tombstones,
      nowMs: staleClockNow,
    });
    assert.equal(
      mergeCommit.closetData.updatedAt,
      futureClearedAt + 1,
      'mergeDuplicateGarments commit must exceed customClosetDataClearedAt monotonically'
    );
    assert.equal(mergeCommit.tombstones.clearCustomClosetData, false);
    assert.equal(mergeCommit.tombstones.customClosetDataClearedAt, undefined);
    assert.ok(
      mergeCommit.tombstones.deletedWearMap['2026-12-01_1000'],
      'deletedWearMap tombstone from mergeDuplicateGarments must be preserved'
    );

    // 4. persistTombstonesToStorage: 空墓標は removeItem、同値時は二重 setItem を行わない
    const ops = [];
    const storeMap = new Map([[STORE_STORAGE_KEYS.SYNC_TOMBSTONES, '{"deletedWearMap":{"w1":10}}']]);
    const mockStorage = {
      getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
      setItem: (k, v) => {
        ops.push(`set:${k}`);
        storeMap.set(k, v);
      },
      removeItem: (k) => {
        ops.push(`remove:${k}`);
        storeMap.delete(k);
      },
    };
    persistTombstonesToStorage(mockStorage, {
      deletedWearMap: {},
      deletedWifeNgMap: {},
      clearCustomClosetData: false,
      customClosetDataClearedAt: undefined,
    });
    assert.deepEqual(ops, [`remove:${STORE_STORAGE_KEYS.SYNC_TOMBSTONES}`]);
    assert.equal(mockStorage.getItem(STORE_STORAGE_KEYS.SYNC_TOMBSTONES), null);

    // 2回目以降の空墓標保存は不要な removeItem を再発行しない
    persistTombstonesToStorage(mockStorage, { deletedWearMap: {}, deletedWifeNgMap: {} });
    assert.equal(ops.length, 1);

    // 墓標あり保存は1度だけ setItem、同値再実行はスキップ
    const nonEmptyTombstone = { deletedWearMap: { w2: 99 }, deletedWifeNgMap: {} };
    persistTombstonesToStorage(mockStorage, nonEmptyTombstone);
    persistTombstonesToStorage(mockStorage, nonEmptyTombstone);
    assert.deepEqual(ops, [
      `remove:${STORE_STORAGE_KEYS.SYNC_TOMBSTONES}`,
      `set:${STORE_STORAGE_KEYS.SYNC_TOMBSTONES}`,
    ]);

    // 5. buildItemNamesMap: closetData.items から動的構築できること
    assert.deepEqual(buildItemNamesMap(baseItems), {
      S1: '紺カーディガン',
      S2: '紺カーディガン複製',
      P1: 'グレースラックス',
    });

    // 6. resolveCustomClosetCommitSyncPlan: skipPush: true でも SYNC_DIRTY を必ず永続化し、Push スケジュールのみ抑止
    const dirtyStore = new Map();
    const dirtyStorageMock = {
      setItem: (k, v) => dirtyStore.set(k, v),
    };
    const skipPushPlan = resolveCustomClosetCommitSyncPlan(dirtyStorageMock, { skipPush: true });
    assert.deepEqual(skipPushPlan, { isDirty: true, shouldSchedulePush: false });
    assert.equal(
      dirtyStore.get(STORE_STORAGE_KEYS.SYNC_DIRTY),
      'true',
      'skipPush: true must still persist SYNC_DIRTY immediately to prevent sync stagnation'
    );

    dirtyStore.clear();
    const normalPushPlan = resolveCustomClosetCommitSyncPlan(dirtyStorageMock);
    assert.deepEqual(normalPushPlan, { isDirty: true, shouldSchedulePush: true });
    assert.equal(dirtyStore.get(STORE_STORAGE_KEYS.SYNC_DIRTY), 'true');
  });
});
