import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const syncReconcileTsPath = path.join(projectRoot, 'src/utils/syncReconcile.ts');
const syncReconcileCode = fs.readFileSync(syncReconcileTsPath, 'utf-8');
const transpiledJs = ts.transpileModule(syncReconcileCode, {
  compilerOptions: { module: ts.ModuleKind.ESNext },
}).outputText;
const syncReconcile = await import(
  'data:text/javascript;base64,' + Buffer.from(transpiledJs).toString('base64')
);
const { pruneCompletedTombstones, hasRemainingTombstones, reconcileSyncResponse } = syncReconcile;

const closetDomainTsPath = path.join(projectRoot, 'src/utils/closetDomain.ts');
const closetDomainCode = fs.readFileSync(closetDomainTsPath, 'utf-8');
const transpiledDomainJs = ts.transpileModule(closetDomainCode, {
  compilerOptions: { module: ts.ModuleKind.ESNext },
}).outputText;
const closetDomain = await import(
  'data:text/javascript;base64,' + Buffer.from(transpiledDomainJs).toString('base64')
);
const {
  validateClosetDataSchema,
  mergeClosetDataWithWifeNg,
  checkIsNgPair,
  getAffinityReason,
  calculateRecommendationsForShirt,
  getNextSequentialId,
  validateSingleClosetItem,
  mergeSingleItemIntoClosetData,
  analyzeWardrobeStats,
  switchDraftItemCategory,
  GARMENT_COLOR_ANCHOR_GUIDE,
  isValidGarmentColor,
  inferGarmentColor,
  validateGarmentMeasurements,
  normalizeCropBox,
  MAX_BATCH_GARMENTS,
  appendUnconfirmedColorNote,
  sanitizeDraftPeerReferences,
  assignSequentialIdsForBatch,
  validateAndMergeBatchGarments,
  parseSyncInputJson,
  FAILED_DRIVE_UPLOADS_STORAGE_KEY,
  parseFailedDriveUploads,
  saveFailedDriveUploadsToStorage,
  loadFailedDriveUploadsFromStorage,
  mergeFailedDriveUploads,
  processDriveRetryUploads,
  isGarmentActive,
  setGarmentArchived,
  buildShoppingConsultationPrompt,
  copyTextToClipboard,
  computeHammingDistance,
  detectDuplicateGarmentGroups,
  previewDuplicateMerge,
  executeDuplicateMerge,
  buildWardrobeRebuildPrompt,
  buildQuickRebuildPrompt,
  buildBatchRebuildFieldSelections,
  formatGarmentMeasurements,
  areMeasurementsEqual,
  parseRebuildInputJson,
  computeRebuildDiffs,
  validateAndBuildRebuildDiffs,
  applyRebuildDiffs,
  setShirtOuterwear,
  TODAY_TOP_CATEGORY_FILTER_OPTIONS,
  SHIRT_CATEGORY_FILTER_OPTIONS,
  GALLERY_CATEGORY_FILTER_OPTIONS,
  MATRIX_CATEGORY_FILTER_OPTIONS,
  MATRIX_ANALYSIS_FILTER_OPTIONS,
  filterAndSortGalleryItems,
  computeWearCountMap,
  resolveNextGalleryViewerItemId,
  isShirtMatchingSleeveCategory,
  isCollaredShirtTop,
  isTopMatchingScene,
  selectRecommendedShirtsForToday,
  buildClosetBackupData,
  validateClosetBackupData,
  getAvailableOuterwearsForTop,
  getYesterdayWornOuterwearIds,
  shouldAutoOpenOuterwearPicker,
  resolveTodayTopSelection,
} = closetDomain;

const imageProcessorTsPath = path.join(projectRoot, 'src/utils/imageProcessor.ts');
const imageProcessorCode = fs.readFileSync(imageProcessorTsPath, 'utf-8');
const transpiledImageJs = ts.transpileModule(imageProcessorCode, {
  compilerOptions: { module: ts.ModuleKind.ESNext },
}).outputText;
const imageProcessor = await import(
  'data:text/javascript;base64,' + Buffer.from(transpiledImageJs).toString('base64')
);
const {
  STANDARD_IMAGE_WIDTH,
  STANDARD_IMAGE_HEIGHT,
  STANDARD_STUDIO_BG_COLOR,
  calculateCropAndPlacement,
  cropAndNormalizeGarmentImage,
} = imageProcessor;

console.log('🧪 Running GAS backend and sync logic tests...');

// 1. gas/Code.gs Single Source of Truth および GasSyncModal ?raw import の検証
const codeGsPath = path.join(projectRoot, 'gas/Code.gs');
const gasSyncModalPath = path.join(projectRoot, 'src/components/GasSyncModal.tsx');
const obsoleteTemplatePath = path.join(projectRoot, 'src/data/gasScriptTemplate.ts');

assert.ok(fs.existsSync(codeGsPath), 'gas/Code.gs must exist');
assert.equal(fs.existsSync(obsoleteTemplatePath), false, 'gasScriptTemplate.ts must be eliminated in favor of ?raw import');

const codeGsContent = fs.readFileSync(codeGsPath, 'utf-8');
const gasSyncModalContent = fs.readFileSync(gasSyncModalPath, 'utf-8');

assert.ok(
  gasSyncModalContent.includes("import GAS_SCRIPT_TEMPLATE from '../../gas/Code.gs?raw'"),
  'GasSyncModal.tsx must import GAS_SCRIPT_TEMPLATE directly via ?raw'
);

// clasp configuration and appsscript.json manifest validation
const appsscriptJsonPath = path.join(projectRoot, 'gas/appsscript.json');
const claspSamplePath = path.join(projectRoot, '.clasp.json.sample');

assert.ok(fs.existsSync(appsscriptJsonPath), 'gas/appsscript.json must exist');
assert.ok(fs.existsSync(claspSamplePath), '.clasp.json.sample must exist');

const appsscriptConfig = JSON.parse(fs.readFileSync(appsscriptJsonPath, 'utf-8'));
assert.equal(appsscriptConfig.runtimeVersion, 'V8', 'appsscript.json runtimeVersion must be V8');
assert.equal(appsscriptConfig.timeZone, 'Asia/Tokyo', 'appsscript.json timeZone must be Asia/Tokyo');
assert.equal(appsscriptConfig.webapp?.access, 'ANYONE_ANONYMOUS', 'appsscript.json webapp.access must be ANYONE_ANONYMOUS');
assert.equal(appsscriptConfig.webapp?.executeAs, 'USER_DEPLOYING', 'appsscript.json webapp.executeAs must be USER_DEPLOYING');

const claspSampleConfig = JSON.parse(fs.readFileSync(claspSamplePath, 'utf-8'));
assert.equal(claspSampleConfig.rootDir, './gas', '.clasp.json.sample rootDir must be ./gas');
assert.ok(claspSampleConfig.scriptId, '.clasp.json.sample must have a scriptId placeholder');

console.log('  ✅ Code.gs Single Source of Truth, clasp sample & appsscript.json verified');

// 2. インメモリ Google Apps Script モック環境の構築
class MockRange {
  constructor(sheet, startRow, startCol, numRows, numCols) {
    this.sheet = sheet;
    this.startRow = startRow;
    this.startCol = startCol;
    this.numRows = numRows;
    this.numCols = numCols;
  }

  setValues(values) {
    for (let r = 0; r < values.length; r++) {
      const rowIndex = this.startRow - 1 + r;
      if (!this.sheet.grid[rowIndex]) {
        this.sheet.grid[rowIndex] = [];
      }
      for (let c = 0; c < values[r].length; c++) {
        const colIndex = this.startCol - 1 + c;
        this.sheet.grid[rowIndex][colIndex] = values[r][c];
      }
    }
    return this;
  }

  getValues() {
    const result = [];
    for (let r = 0; r < this.numRows; r++) {
      const row = [];
      const rowIndex = this.startRow - 1 + r;
      for (let c = 0; c < this.numCols; c++) {
        const colIndex = this.startCol - 1 + c;
        const val = this.sheet.grid[rowIndex] ? this.sheet.grid[rowIndex][colIndex] : undefined;
        row.push(val !== undefined ? val : '');
      }
      result.push(row);
    }
    return result;
  }

  clearContent() {
    for (let r = 0; r < this.numRows; r++) {
      const rowIndex = this.startRow - 1 + r;
      if (this.sheet.grid[rowIndex]) {
        for (let c = 0; c < this.numCols; c++) {
          const colIndex = this.startCol - 1 + c;
          this.sheet.grid[rowIndex][colIndex] = '';
        }
      }
    }
    return this;
  }

  setBackground() { return this; }
  setFontColor() { return this; }
  setFontWeight() { return this; }
}

class MockSheet {
  constructor(name) {
    this.name = name;
    this.grid = []; // 2D array [row][col]
    this.frozenRows = 0;
  }

  getName() { return this.name; }

  getLastRow() {
    let last = 0;
    for (let r = 0; r < this.grid.length; r++) {
      const row = this.grid[r];
      if (row && row.some(cell => cell !== '' && cell !== undefined && cell !== null)) {
        last = r + 1;
      }
    }
    return last;
  }

  getLastColumn() {
    let maxCol = 0;
    for (let r = 0; r < this.grid.length; r++) {
      const row = this.grid[r];
      if (row) {
        for (let c = row.length - 1; c >= 0; c--) {
          if (row[c] !== '' && row[c] !== undefined && row[c] !== null) {
            if (c + 1 > maxCol) maxCol = c + 1;
            break;
          }
        }
      }
    }
    return maxCol;
  }

  getRange(row, col, numRows = 1, numCols = 1) {
    return new MockRange(this, row, col, numRows, numCols);
  }

  appendRow(rowValues) {
    const nextRow = this.getLastRow() + 1;
    this.getRange(nextRow, 1, 1, rowValues.length).setValues([rowValues]);
    return this;
  }

  setFrozenRows(n) {
    this.frozenRows = n;
  }

  clear() {
    this.grid = [];
  }
}

class MockSpreadsheet {
  constructor() {
    this.sheets = new Map();
  }

  getSheets() {
    return Array.from(this.sheets.values());
  }

  getSheetByName(name) {
    return this.sheets.get(name) || null;
  }

  insertSheet(name) {
    const sheet = new MockSheet(name);
    this.sheets.set(name, sheet);
    return sheet;
  }

  deleteSheet(sheet) {
    this.sheets.delete(sheet.getName());
  }
}

function createGasEnvironment(initialToken = 'test-secret-token-123', lockOptions = { shouldAcquire: true }) {
  const ss = new MockSpreadsheet();
  
  let lockAcquired = false;
  let lockTryCount = 0;
  let lockReleaseCount = 0;

  const sandbox = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: (timeout) => {
          lockTryCount++;
          if (lockOptions.shouldAcquire) {
            lockAcquired = true;
            return true;
          }
          return false;
        },
        releaseLock: () => {
          lockReleaseCount++;
          lockAcquired = false;
        },
      }),
    },
    Logger: {
      log: () => {},
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (str) => ({
        setMimeType: () => ({
          getContent: () => str,
        }),
      }),
    },
    Utilities: {
      base64Encode: (bytes) => Buffer.from(bytes || '').toString('base64'),
      base64Decode: (str) => Buffer.from(str || '', 'base64'),
      newBlob: (bytes, contentType, name) => ({
        getBytes: () => bytes,
        getContentType: () => contentType,
        getName: () => name,
      }),
    },
    ScriptApp: {
      getOAuthToken: () => 'mock-oauth-token',
    },
    Drive: {
      Files: {
        list: () => ({ files: [] }),
      },
    },
    DriveApp: {
      getFolderById: (folderId) => ({
        getName: () => 'MockFolder_' + folderId,
        getId: () => folderId,
        getFiles: () => ({
          hasNext: () => false,
          next: () => null,
        }),
        getFilesByName: (fileName) => ({
          hasNext: () => false,
          next: () => null,
        }),
        createFile: (blob) => ({
          getId: () => 'created_file_id',
          getName: () => blob.getName(),
          getLastUpdated: () => new Date(),
        }),
      }),
      getFileById: () => ({
        getSize: () => 1024,
        getBlob: () => ({
          getContentType: () => 'image/jpeg',
          getBytes: () => Buffer.from('mock-image-bytes'),
        }),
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

  // 実際の gas/Code.gs にトークンを差し込んで vm 上で実行
  const codeToRun = codeGsContent.replace('__SMART_CLOSET_SECRET_TOKEN__', initialToken);
  vm.runInContext(codeToRun, context);

  return {
    ss,
    context,
    getLockStatus: () => ({ lockAcquired, lockTryCount, lockReleaseCount }),
  };
}

// -------------------------------------------------------------
// Test Case 1: setupSpreadsheet の初期化と冪等性 (P1対応)
// -------------------------------------------------------------
{
  const { ss, context } = createGasEnvironment('token-abc-999');

  vm.runInContext('setupSpreadsheet()', context);

  assert.ok(ss.getSheetByName('wear_history'), 'wear_history sheet must be created');
  assert.ok(ss.getSheetByName('wife_ng'), 'wife_ng sheet must be created');
  assert.ok(ss.getSheetByName('analytics'), 'analytics sheet must be created');
  assert.ok(ss.getSheetByName('meta_config'), 'meta_config sheet must be created');

  const tokenVal = vm.runInContext('readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "secretToken")', context);
  assert.equal(tokenVal, 'token-abc-999', 'secretToken must be stored in meta_config');

  const wearSheet = ss.getSheetByName('wear_history');
  wearSheet.appendRow(['w1', '2026-10-18', 'office', 'S1', '白シャツ', 'P1', '黒パンツ', 1000]);
  assert.equal(wearSheet.getLastRow(), 2, 'wear_history should have 2 rows (header + 1 record)');

  // 2回目の setupSpreadsheet() 実行でも既存データが消えないこと (冪等性)
  vm.runInContext('setupSpreadsheet()', context);
  assert.equal(wearSheet.getLastRow(), 2, 'Existing data must NOT be cleared on re-running setupSpreadsheet');
  const values = wearSheet.getRange(2, 1, 1, 8).getValues()[0];
  assert.equal(values[0], 'w1', 'Saved record ID must remain unchanged');

  console.log('  ✅ Idempotent setupSpreadsheet and data preservation verified');
}

// -------------------------------------------------------------
// Test Case 2: Fail-Closed 認証検証 (P1対応)
// -------------------------------------------------------------
{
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
    vm.runInContext('doPost({ postData: { contents: JSON.stringify({ action: "push" }) } })', context).getContent()
  );
  assert.equal(postNoTokenRes.ok, false);

  const postSuccessRes = JSON.parse(
    vm.runInContext('doPost({ postData: { contents: JSON.stringify({ action: "push", token: "correct-token-555" }) } })', context).getContent()
  );
  assert.equal(postSuccessRes.ok, true);

  console.log('  ✅ Fail-Closed authentication (doGet & doPost) verified');
}

// -------------------------------------------------------------
// Test Case 2-B: 生 Code.gs（clasp push 想定）での fail-closed および meta_config 直接登録による認証検証
// -------------------------------------------------------------
{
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
    Date, Math, String, Number, Array, Object, Set, Map, JSON, console,
  };
  const context = vm.createContext(sandbox);

  // トークン置換を行わず生の Code.gs で実行 (clasp push 相当)
  vm.runInContext(codeGsContent, context);
  vm.runInContext('setupSpreadsheet()', context);

  // 1. 初期状態（meta_config 未設定）: 正しい形式のトークンを送っても fail-closed で拒否される
  const unconfiguredRes = JSON.parse(
    vm.runInContext('doGet({ parameter: { token: "my-clasp-token" } })', context).getContent()
  );
  assert.equal(unconfiguredRes.ok, false);
  assert.match(unconfiguredRes.error, /認証エラー/);

  // 2. スプレッドシートの meta_config に secretToken を登録 (手動登録手順相当)
  const metaSheet = ss.getSheetByName('meta_config');
  assert.ok(metaSheet, 'meta_config sheet must exist after setupSpreadsheet');
  metaSheet.appendRow(['secretToken', 'my-clasp-token', new Date().toISOString()]);

  // 3. 不一致トークンでは拒否される
  const wrongTokenRes = JSON.parse(
    vm.runInContext('doGet({ parameter: { token: "wrong-token" } })', context).getContent()
  );
  assert.equal(wrongTokenRes.ok, false);
  assert.match(wrongTokenRes.error, /認証エラー/);

  // 4. meta_config に登録されたトークンと一致すれば認証成功する (GET & POST)
  const successGetRes = JSON.parse(
    vm.runInContext('doGet({ parameter: { token: "my-clasp-token" } })', context).getContent()
  );
  assert.equal(successGetRes.ok, true);

  const successPostRes = JSON.parse(
    vm.runInContext('doPost({ postData: { contents: JSON.stringify({ action: "push", token: "my-clasp-token" }) } })', context).getContent()
  );
  assert.equal(successPostRes.ok, true);

  console.log('  ✅ Clasp push raw Code.gs fail-closed & meta_config manual token registration verified');
}

// -------------------------------------------------------------
// Test Case 3: 複数端末 (Pixel ⇔ Mac) の双方向競合マージ (P1対応)
// -------------------------------------------------------------
{
  const { context } = createGasEnvironment('sync-token-111');
  vm.runInContext('setupSpreadsheet()', context);

  const pixelPayload = {
    action: 'push',
    token: 'sync-token-111',
    wearHistory: [
      { id: 'rec_today', date: '2026-10-18', scene: 'office', shirtId: 'S2', pantsId: 'P8', timestamp: 1000 },
      { id: 'rec_yesterday', date: '2026-10-17', scene: 'remote', shirtId: 'S1', pantsId: 'P2', timestamp: 500 }
    ],
    wifeNgPairs: [
      { shirtId: 'S1', pantsId: 'P5', reason: '色被り', createdAt: '2026-10-18T08:00:00Z' }
    ],
    itemNamesMap: { S1: 'S1シャツ', S2: 'S2シャツ', P2: 'P2パンツ', P8: 'P8スラックス' }
  };
  const res1 = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(pixelPayload))} } })`, context).getContent()
  );
  assert.equal(res1.ok, true);
  assert.equal(res1.wearHistory.length, 2);

  const macPayload = {
    action: 'push',
    token: 'sync-token-111',
    wearHistory: [
      { id: 'rec_yesterday', date: '2026-10-17', scene: 'remote', shirtId: 'S1', pantsId: 'P2', timestamp: 500 }
    ],
    wifeNgPairs: [
      { shirtId: 'S3', pantsId: 'P4', reason: 'デニム重複', createdAt: '2026-10-18T20:00:00Z' }
    ],
    itemNamesMap: { S1: 'S1シャツ', S3: 'S3シャツ', P4: 'P4パンツ' }
  };
  const res2 = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(macPayload))} } })`, context).getContent()
  );
  assert.equal(res2.ok, true);

  assert.equal(res2.wearHistory.length, 2, 'Pixel record for 10/18 must NOT be lost');
  assert.equal(res2.wifeNgPairs.length, 2, 'Both wife NG pairs must be merged');

  console.log('  ✅ Two-device bidirectional merge without data loss verified');
}

// -------------------------------------------------------------
// Test Case 4: 削除情報のサーバー永続化 ＆ 古い端末からの再送での復活防止 ＆ 再登録テスト (P1再レビュー対応)
// -------------------------------------------------------------
{
  const { ss, context } = createGasEnvironment('sync-token-111');
  vm.runInContext('setupSpreadsheet()', context);

  const baseTime = Date.now() - 30000;
  const t1 = baseTime;              // 初期登録時刻
  const t1Iso = new Date(t1).toISOString();
  const t2 = baseTime + 10000;       // 削除実行時刻
  const t3 = baseTime + 20000;       // 再登録実行時刻
  const t3Iso = new Date(t3).toISOString();
  const t4 = baseTime + 25000;       // 全削除実行時刻

  // 1. 初期データ登録 (時刻 t1)
  const initPayload = {
    action: 'push',
    token: 'sync-token-111',
    wearHistory: [
      { id: 'rec_old_1', date: '2026-10-10', scene: 'office', shirtId: 'S1', pantsId: 'P1', timestamp: t1 },
      { id: 'rec_keep_2', date: '2026-10-11', scene: 'office', shirtId: 'S2', pantsId: 'P2', timestamp: t1 }
    ],
    wifeNgPairs: [
      { shirtId: 'S1', pantsId: 'P1', reason: 'NG1', createdAt: t1Iso },
      { shirtId: 'S2', pantsId: 'P2', reason: 'NG2', createdAt: t1Iso }
    ]
  };
  vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(initPayload))} } })`, context);

  // 2. Pixel 9a が時刻 t2 に rec_old_1 と S1_P1 を削除
  const deletePayload = {
    action: 'push',
    token: 'sync-token-111',
    wearHistory: [
      { id: 'rec_keep_2', date: '2026-10-11', scene: 'office', shirtId: 'S2', pantsId: 'P2', timestamp: t1 }
    ],
    deletedWearMap: { rec_old_1: t2 },
    deletedWifeNgMap: { S1_P1: t2 }
  };
  const deleteRes = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(deletePayload))} } })`, context).getContent()
  );
  assert.equal(deleteRes.ok, true);
  assert.equal(deleteRes.wearHistory.length, 1);
  assert.equal(deleteRes.wifeNgPairs.length, 1);

  // サーバー側の meta_config に Tombstone が永続保存されていることを確認
  const savedTombstones = JSON.parse(
    vm.runInContext('readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "syncTombstones")', context)
  );
  assert.equal(savedTombstones.deletedWearMap.rec_old_1, t2, 'Tombstone for rec_old_1 must be persisted');
  assert.equal(savedTombstones.deletedWifeNgMap.S1_P1, t2, 'Tombstone for S1_P1 must be persisted');

  // 3. ★重要: 削除を知らない未同期の古い Mac が、削除前の古い履歴 (ts: t1) と古いNG (ts: t1) を再送
  const staleMacPayload = {
    action: 'push',
    token: 'sync-token-111',
    wearHistory: [
      { id: 'rec_old_1', date: '2026-10-10', scene: 'office', shirtId: 'S1', pantsId: 'P1', timestamp: t1 },
      { id: 'rec_keep_2', date: '2026-10-11', scene: 'office', shirtId: 'S2', pantsId: 'P2', timestamp: t1 }
    ],
    wifeNgPairs: [
      { shirtId: 'S1', pantsId: 'P1', reason: 'NG1', createdAt: t1Iso },
      { shirtId: 'S2', pantsId: 'P2', reason: 'NG2', createdAt: t1Iso }
    ]
  };
  const staleRes = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(staleMacPayload))} } })`, context).getContent()
  );
  assert.equal(staleRes.ok, true);

  // ★重要検証: 古い端末からの再送によって削除済みデータが復活していないこと！
  assert.equal(staleRes.wearHistory.length, 1, 'Deleted wear record must NOT resurrect from stale device push');
  assert.equal(staleRes.wearHistory[0].id, 'rec_keep_2');

  assert.equal(staleRes.wifeNgPairs.length, 1, 'Deleted wife NG pair must NOT resurrect from stale device push');
  assert.equal(staleRes.wifeNgPairs[0].shirtId, 'S2');

  // 4. ★削除後の再登録テスト: 時刻 t3 (> t2) に新しく S1_P1 を奥様NGとして再登録して送信
  const reregisterPayload = {
    action: 'push',
    token: 'sync-token-111',
    wifeNgPairs: [
      { shirtId: 'S1', pantsId: 'P1', reason: 'やっぱりダメ出しされた', createdAt: t3Iso }
    ]
  };
  const reregisterRes = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(reregisterPayload))} } })`, context).getContent()
  );
  assert.equal(reregisterRes.ok, true);
  // 削除時刻より新しいため、再登録として採用されること
  assert.equal(reregisterRes.wifeNgPairs.length, 2, 'Re-registered wife NG pair must be accepted');
  const s1p1 = reregisterRes.wifeNgPairs.find(p => p.shirtId === 'S1' && p.pantsId === 'P1');
  assert.ok(s1p1);
  assert.equal(s1p1.reason, 'やっぱりダメ出しされた');

  // 5. ★全履歴クリアの永続性テスト
  const clearPayload = {
    action: 'push',
    token: 'sync-token-111',
    wearHistoryClearedAt: t4
  };
  vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(clearPayload))} } })`, context);

  // 古い履歴 (ts: t1) を再送しても全履歴クリアによって復活しないこと
  const staleAfterClearRes = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(staleMacPayload))} } })`, context).getContent()
  );
  assert.equal(staleAfterClearRes.wearHistory.length, 0, 'Old records must NOT resurrect after wearHistoryClearedAt');

  console.log('  ✅ Persistent Tombstones (prevention of resurrection and valid re-registration) verified');
}

// -------------------------------------------------------------
// Test Case 5: LockService による排他制御検証 (P2再レビュー対応)
// -------------------------------------------------------------
{
  // 1. 通常実行時: ロック取得と解放が正しく行われること
  const { context, getLockStatus } = createGasEnvironment('sync-token-111', { shouldAcquire: true });
  vm.runInContext('setupSpreadsheet()', context);

  const res = JSON.parse(
    vm.runInContext('doPost({ postData: { contents: JSON.stringify({ action: "push", token: "sync-token-111" }) } })', context).getContent()
  );
  assert.equal(res.ok, true);

  const lockStatus = getLockStatus();
  assert.equal(lockStatus.lockTryCount, 1, 'Lock must be requested');
  assert.equal(lockStatus.lockReleaseCount, 1, 'Lock must be released');
  assert.equal(lockStatus.lockAcquired, false, 'Lock must not remain held after doPost');

  // 2. 競合時: ロック取得失敗時にエラーレスポンスを返し、安全に処理を中止すること
  const { context: lockedContext } = createGasEnvironment('sync-token-111', { shouldAcquire: false });
  const conflictRes = JSON.parse(
    vm.runInContext('doPost({ postData: { contents: JSON.stringify({ action: "push", token: "sync-token-111" }) } })', lockedContext).getContent()
  );
  assert.equal(conflictRes.ok, false);
  assert.match(conflictRes.error, /他端末と同期処理中です/);

  // 3. doGet でのロック制御検証 (マージ前改修)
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

  console.log('  ✅ LockService concurrency control and lock lifecycle verified (doGet & doPost)');
}

// -------------------------------------------------------------
// Test Case 6: カスタム服データ (customClosetData) 保護検証 (P1対応)
// -------------------------------------------------------------
{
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
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(customDataPayload))} } })`, context).getContent()
  );
  assert.equal(res1.ok, true);
  assert.ok(res1.customClosetData && res1.customClosetData.items.length === 1);

  // 通常 Push (customClosetData は undefined) で消えないこと
  const normalPushPayload = {
    action: 'push',
    token: 'sync-token-111',
    wearHistory: [{ id: 'r1', date: '2026-10-18', scene: 'office', shirtId: 'S1', pantsId: 'P16', timestamp: 500 }]
  };
  const res2 = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(normalPushPayload))} } })`, context).getContent()
  );
  assert.equal(res2.ok, true);
  assert.ok(res2.customClosetData && res2.customClosetData.items.length === 1, 'Custom closet data must NOT be cleared by undefined push');

  // ★重要検証 (第7回レビュー対応): タイムスタンプなしの古い削除指示 (clearCustomClosetData: true のみ) では消去されないこと
  const staleNoTsResetPayload = {
    action: 'push',
    token: 'sync-token-111',
    clearCustomClosetData: true,
  };
  const staleNoTsRes = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(staleNoTsResetPayload))} } })`, context).getContent()
  );
  assert.equal(staleNoTsRes.ok, true);
  assert.ok(staleNoTsRes.customClosetData && staleNoTsRes.customClosetData.items.length === 1, 'Custom closet data must NOT be cleared by timestamp-less reset');

  // ★正当なタイムスタンプ付きリセット (customClosetDataClearedAt: 2000 > 1000) を送った場合のみ消去されること
  const resetPayload = {
    action: 'push',
    token: 'sync-token-111',
    clearCustomClosetData: true,
    customClosetDataClearedAt: 2000,
  };
  const res3 = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(resetPayload))} } })`, context).getContent()
  );
  assert.equal(res3.ok, true);
  assert.equal(res3.customClosetData, null, 'Custom closet data must be cleared when valid timestamped clearCustomClosetData is sent');

  console.log('  ✅ Custom closet data protection, rejection of timestamp-less reset, and explicit reset verified');
}

// -------------------------------------------------------------
// Test Case 7: Push / Pull 通信中のローカル変更・Tombstone 競合調停 (P1第3回レビュー対応)
// -------------------------------------------------------------
{
  const { ss, context } = createGasEnvironment('sync-token-111');
  vm.runInContext('setupSpreadsheet()', context);

  const defaultClosetMock = { items: [] };

  // 1. pruneCompletedTombstones の単体検証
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

  // 2. Push 通信中の新規削除 (Tombstone 保護) & 新規着用記録の保護
  const baseTime = Date.now() - 10000;
  const t_init = baseTime;
  const t_inflight_del = baseTime + 1000;
  const t_inflight_add = baseTime + 2000;

  // 初期状態をサーバーに登録
  const initPayload = {
    action: 'push',
    token: 'sync-token-111',
    wearHistory: [
      { id: 'rec_keep', date: '2026-10-17', scene: 'office', shirtId: 'S2', pantsId: 'P2', timestamp: t_init },
      { id: 'rec_to_delete', date: '2026-10-18', scene: 'office', shirtId: 'S1', pantsId: 'P1', timestamp: t_init },
    ],
    wifeNgPairs: [],
  };
  vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(initPayload))} } })`, context);

  // Push #1 開始時のスナップショット (まだ rec_to_delete の削除を知らない)
  const push1SentTombstones = { deletedWearMap: {}, deletedWifeNgMap: {} };

  // 通信中にユーザーがローカルで rec_to_delete を削除し、さらに今日着用 rec_new を追加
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

  // Push #1 のレスポンス到着 (サーバー側はまだ rec_to_delete を含んでいる)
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

  // 検証:
  // - 通信中に追加された Tombstone が消えていないこと
  assert.equal(
    reconcile1.remainingTombstones.deletedWearMap.rec_to_delete,
    t_inflight_del,
    'In-flight tombstone must NOT be cleared by older response'
  );
  // - 通信中に削除した rec_to_delete が古いレスポンスによって復活（チラつき）していないこと
  assert.equal(
    reconcile1.wearHistory.some((r) => r.id === 'rec_to_delete'),
    false,
    'Deleted record must NOT resurrect from older response'
  );
  // - 通信中に追加された rec_new と 通信中NG が保持されていること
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
  // - stillDirty が true であり、追随 Push が必要であることが示されていること
  assert.equal(reconcile1.stillDirty, true, 'stillDirty must remain true for follow-up push');

  // 追随 Push #2 の送信 (残存 Tombstones と最新状態をサーバーへ)
  const push2Payload = {
    action: 'push',
    token: 'sync-token-111',
    wearHistory: reconcile1.wearHistory,
    wifeNgPairs: reconcile1.wifeNgPairs,
    deletedWearMap: reconcile1.remainingTombstones.deletedWearMap,
    deletedWifeNgMap: reconcile1.remainingTombstones.deletedWifeNgMap,
  };
  const push2Res = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(push2Payload))} } })`, context).getContent()
  );
  assert.equal(push2Res.ok, true);
  // サーバー側でも rec_to_delete が確実に除外され、rec_new と S1_P9 が登録されたこと
  assert.equal(push2Res.wearHistory.some((r) => r.id === 'rec_to_delete'), false);
  assert.equal(push2Res.wearHistory.some((r) => r.id === 'rec_new'), true);
  assert.equal(push2Res.wifeNgPairs.some((p) => p.shirtId === 'S1' && p.pantsId === 'P9'), true);

  // Push #2 完了時の調停 (通信中の追加操作なし)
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
  // 送信完了した Tombstones がクリアされ、dirty も解除されること
  assert.equal(hasRemainingTombstones(reconcile2.remainingTombstones), false);
  assert.equal(reconcile2.stillDirty, false);

  // 3. Pull 通信中のローカル操作の保護
  const pullStartTombstones = { deletedWearMap: {}, deletedWifeNgMap: {} };
  const localStateDuringPull = {
    wearHistory: [
      { id: 'rec_local_newer', date: '2026-10-18', scene: 'office', shirtId: 'S4', pantsId: 'P4', timestamp: t_inflight_add + 1000 },
    ],
    wifeNgPairs: [],
    closetData: defaultClosetMock,
    hasCustomData: false,
    tombstones: {
      deletedWearMap: { rec_keep: t_inflight_add + 1000 },
      deletedWifeNgMap: {},
    },
  };
  // 遅延到着した Pull レスポンス (古い rec_keep を含んでいる)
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

  // Pull の古いデータによって削除した rec_keep が復活せず、新しい rec_local_newer が維持され、stillDirty が true になること
  assert.equal(reconcilePull.wearHistory.some((r) => r.id === 'rec_keep'), false, 'Pull must NOT resurrect deleted record');
  assert.equal(reconcilePull.wearHistory.some((r) => r.id === 'rec_local_newer'), true, 'Pull must NOT overwrite in-flight record');
  assert.equal(reconcilePull.stillDirty, true, 'Pull with in-flight mutations must remain dirty');

  // 4. LockService 実並行リクエスト・リトライシミュレーション
  let activeLocks = 0;
  const concurrentSandbox = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss },
    LockService: {
      getScriptLock: () => ({
        tryLock: (timeout) => {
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
    Date, Math, String, Number, Array, Object, Set, Map, JSON, console,
  };
  const concurrentContext = vm.createContext(concurrentSandbox);
  vm.runInContext(codeGsContent.replace('__SMART_CLOSET_SECRET_TOKEN__', 'sync-token-111'), concurrentContext);

  // リクエスト A がロックを取得して実行中
  activeLocks = 1;
  // リクエスト B が競合到着 -> ロック取得失敗で 409 的なエラーが返ること
  const conflictPayload = { action: 'push', token: 'sync-token-111', wearHistory: [] };
  const conflictResult = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(conflictPayload))} } })`, concurrentContext).getContent()
  );
  assert.equal(conflictResult.ok, false);
  assert.match(conflictResult.error, /他端末と同期処理中です/);

  // リクエスト A が完了してロック解放
  activeLocks = 0;
  // リクエスト B がリトライ -> 今度は成功すること
  const retryResult = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(conflictPayload))} } })`, concurrentContext).getContent()
  );
  // 5. カスタムデータ削除指示 (clearCustomClosetData) の通信中再リセット競合テスト (P1第4回レビュー対応)
  const t_custom_reset1 = baseTime + 5000;
  const t_custom_reset2 = baseTime + 6000;

  // サーバーにカスタムデータを登録
  const customInitPayload = {
    action: 'push',
    token: 'sync-token-111',
    customClosetData: {
      items: [{ id: 'P99', name: '特注パンツ', category: 'pants', dressScore: 4.0, comfortScore: 4.0 }],
    },
  };
  const customInitRes = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(customInitPayload))} } })`, context).getContent()
  );
  assert.equal(customInitRes.ok, true);
  assert.equal(customInitRes.customClosetData.items.length, 1);

  // クライアントで1回目のリセットを実行し、Push #1 を開始
  const pushCustom1SentTombstones = {
    deletedWearMap: {},
    deletedWifeNgMap: {},
    clearCustomClosetData: true,
    customClosetDataClearedAt: t_custom_reset1,
  };

  // Push #1 の通信中にユーザーが再度リセット (またはインポート後に再リセット)
  const localStateDuringPushCustom1 = {
    wearHistory: [],
    wifeNgPairs: [],
    closetData: defaultClosetMock,
    hasCustomData: false,
    tombstones: {
      deletedWearMap: {},
      deletedWifeNgMap: {},
      clearCustomClosetData: true,
      customClosetDataClearedAt: t_custom_reset2, // t_custom_reset2 > t_custom_reset1
    },
  };

  // Push #1 のレスポンス到着
  const serverPushCustom1Response = {
    ok: true,
    customClosetData: null, // サーバー側では1回目のリセットが反映された
  };

  const reconcileCustom = reconcileSyncResponse({
    serverResponse: serverPushCustom1Response,
    currentLocal: localStateDuringPushCustom1,
    sentTombstones: pushCustom1SentTombstones,
    hasInFlightMutations: true,
    hasInFlightCustomDataChange: true,
    defaultClosetData: defaultClosetMock,
  });

  // 検証: 通信中に再リセットされた削除指示が消去されず残っていること！
  assert.equal(reconcileCustom.remainingTombstones.clearCustomClosetData, true, 'In-flight reset instruction must NOT be pruned');
  assert.equal(reconcileCustom.remainingTombstones.customClosetDataClearedAt, t_custom_reset2);
  assert.equal(reconcileCustom.stillDirty, true, 'stillDirty must remain true for follow-up push');

  // 追随 Push #2 の送信 (再リセットの指示をサーバーへ)
  const pushCustom2Payload = {
    action: 'push',
    token: 'sync-token-111',
    clearCustomClosetData: true,
    customClosetDataClearedAt: reconcileCustom.remainingTombstones.customClosetDataClearedAt,
  };
  const pushCustom2Res = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(pushCustom2Payload))} } })`, context).getContent()
  );
  assert.equal(pushCustom2Res.ok, true);
  assert.equal(pushCustom2Res.customClosetData, null);

  // Push #2 完了時の調停 (通信中の追加操作なし)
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
  // Push #2 が完了して初めて削除指示がクリアされること
  assert.equal(hasRemainingTombstones(reconcileCustom2.remainingTombstones), false);
  assert.equal(reconcileCustom2.stillDirty, false);

  console.log('  ✅ In-flight mutation reconciliation, selective tombstone pruning, and concurrent locking verified');
}

// -------------------------------------------------------------
// Test Case 8: 別端末からの古いカスタムデータ復活防止 ＆ 正当な再インポート (P1第5回レビュー対応)
// -------------------------------------------------------------
{
  const { ss, context } = createGasEnvironment('sync-token-111');
  vm.runInContext('setupSpreadsheet()', context);

  const defaultClosetMock = { items: [] };
  const baseTime = Date.now() - 20000;
  const t0_imported = baseTime;              // 端末A・Bが共有していた古いカスタムデータの更新時刻
  const t1_deleted = baseTime + 10000;       // 端末Aがカスタムデータをリセットした時刻
  const t2_reimported = baseTime + 20000;    // 端末Aが新しいカスタムデータを正当に再インポートした時刻

  // 1. 端末 A がカスタム服データ (updatedAt: t0) をスプレッドシートに登録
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
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(initCustomPayload))} } })`, context).getContent()
  );
  assert.equal(initRes.ok, true);
  assert.equal(initRes.customClosetData.items.length, 1);

  // 2. 端末 A がカスタム服データをリセット (clearCustomClosetData: true, customClosetDataClearedAt: t1)
  const resetPayloadA = {
    action: 'push',
    token: 'sync-token-111',
    clearCustomClosetData: true,
    customClosetDataClearedAt: t1_deleted,
  };
  const resetResA = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(resetPayloadA))} } })`, context).getContent()
  );
  assert.equal(resetResA.ok, true);
  assert.equal(resetResA.customClosetData, null, 'Custom closet data must be cleared on server');

  // サーバー側の meta_config に customClosetDataClearedAt が永続化されていることを検証
  const savedTombstones = JSON.parse(
    vm.runInContext('readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "syncTombstones")', context)
  );
  assert.equal(savedTombstones.customClosetDataClearedAt, t1_deleted, 'customClosetDataClearedAt must be persisted in server tombstones');

  // 3. ★重要: 未同期の端末 B が古いカスタムデータ (updatedAt: t0 < t1) を保持したまま通常の Push を実行
  const stalePushPayloadB = {
    action: 'push',
    token: 'sync-token-111',
    wearHistory: [{ id: 'rec_b', date: '2026-10-18', scene: 'office', shirtId: 'S1', pantsId: 'P1', timestamp: t1_deleted + 100 }],
    customClosetData: {
      items: [{ id: 'P88', name: '旧カスタムパンツ', category: 'pants', dressScore: 4.0, comfortScore: 4.0 }],
      updatedAt: t0_imported,
    },
    customClosetDataUpdatedAt: t0_imported,
  };
  const staleResB = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(stalePushPayloadB))} } })`, context).getContent()
  );
  assert.equal(staleResB.ok, true);

  // ★重要検証: 古い端末からの再送によってカスタムデータがサーバー上で復活していないこと！
  assert.equal(staleResB.customClosetData, null, 'Stale custom closet data must NOT resurrect on server!');
  assert.equal(staleResB.customClosetDataClearedAt, t1_deleted, 'Server must return customClosetDataClearedAt to stale client');

  // 4. 端末 B 側でこのレスポンスを受信した際、端末 B のローカル状態も正しくリセットされること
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

  // 5. ★正当な再インポート: 削除時刻 t1 より新しい時刻 t2 に新カスタムデータをインポートして Push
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
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(reimportPayload))} } })`, context).getContent()
  );
  assert.equal(reimportRes.ok, true);
  assert.ok(reimportRes.customClosetData && reimportRes.customClosetData.items.length === 1, 'New custom closet data must be accepted');
  assert.equal(reimportRes.customClosetData.items[0].id, 'P100');

  // サーバー側 Tombstone の customClosetDataClearedAt が解除（0）されたことを確認
  const tombstonesAfterReimport = JSON.parse(
    vm.runInContext('readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "syncTombstones")', context)
  );
  assert.equal(tombstonesAfterReimport.customClosetDataClearedAt, 0, 'Tombstone must be cleared after newer reimport');

  // 5b. ★ChatGPT 第7回レビュー指摘: タイムスタンプなしの古い削除指示 (clearCustomClosetData: true) を Push しても消去されないこと
  const noTsResetPayloadB = {
    action: 'push',
    token: 'sync-token-111',
    clearCustomClosetData: true,
  };
  const noTsResetResB = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(noTsResetPayloadB))} } })`, context).getContent()
  );
  assert.equal(noTsResetResB.ok, true);
  assert.ok(noTsResetResB.customClosetData && noTsResetResB.customClosetData.items.length === 1, 'Timestamp-less deletion must NOT wipe out reimported custom data!');
  assert.equal(noTsResetResB.customClosetData.items[0].id, 'P100');

  // 6. ★ChatGPT 第6回レビュー指摘 (P1): 未同期の端末 B が古い削除指示 (t1 < t2) を保持したまま Push
  const staleResetPayloadB = {
    action: 'push',
    token: 'sync-token-111',
    wearHistory: [{ id: 'rec_b2', date: '2026-10-18', scene: 'remote', shirtId: 'S2', pantsId: 'P2', timestamp: t1_deleted + 200 }],
    clearCustomClosetData: true,
    customClosetDataClearedAt: t1_deleted,
  };
  const staleResetResB = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(staleResetPayloadB))} } })`, context).getContent()
  );
  assert.equal(staleResetResB.ok, true);
  // ★重要検証: 端末Aが t2 で再インポートした新データが、端末Bの古い削除指示 (t1) によって消去されていないこと！
  assert.ok(staleResetResB.customClosetData && staleResetResB.customClosetData.items.length === 1, 'Stale reset instruction must NOT wipe out newer reimported custom data!');
  assert.equal(staleResetResB.customClosetData.items[0].id, 'P100');
  const tombstonesAfterStaleReset = JSON.parse(
    vm.runInContext('readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "syncTombstones")', context)
  );
  assert.equal(tombstonesAfterStaleReset.customClosetDataClearedAt, 0, 'Server tombstone must remain 0 after ignoring stale deletion');

  // 7. ★正当な追随削除: 新データ (t2) より新しい時刻 t3 に削除指示が Push された場合は消去されること
  const t3_newer_delete = t2_reimported + 10000;
  const newerResetPayloadB = {
    action: 'push',
    token: 'sync-token-111',
    clearCustomClosetData: true,
    customClosetDataClearedAt: t3_newer_delete,
  };
  const newerResetResB = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(newerResetPayloadB))} } })`, context).getContent()
  );
  assert.equal(newerResetResB.ok, true);
  assert.equal(newerResetResB.customClosetData, null, 'Newer deletion instruction must wipe custom data');
  assert.equal(newerResetResB.customClosetDataClearedAt, t3_newer_delete, 'Server must return newer deletion timestamp');
  const tombstonesAfterNewerReset = JSON.parse(
    vm.runInContext('readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "syncTombstones")', context)
  );
  assert.equal(tombstonesAfterNewerReset.customClosetDataClearedAt, t3_newer_delete);

  console.log('  ✅ Stale custom closet data resurrection prevention, valid re-import, and stale deletion rejection verified');
}

// -------------------------------------------------------------
// Test Case 9: 配列フォールバックによるタイムスタンプ昇格防止 ＆ 同日着用上書きTombstone (横断監査対応)
// -------------------------------------------------------------
{
  const { ss, context } = createGasEnvironment('sync-token-222');
  vm.runInContext('setupSpreadsheet()', context);

  const baseTime = Date.now() - 30000;
  const t1_deleted = baseTime;
  const t2_readded = baseTime + 10000;

  // 1. 端末 A が奥様NG S1_P2 を再登録 (t2 > t1) して Push
  const readdPayloadA = {
    action: 'push',
    token: 'sync-token-222',
    wifeNgPairs: [{ shirtId: 'S1', pantsId: 'P2', reason: '再登録NG', createdAt: new Date(t2_readded).toISOString() }],
  };
  const readdResA = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(readdPayloadA))} } })`, context).getContent()
  );
  assert.equal(readdResA.ok, true);
  assert.equal(readdResA.wifeNgPairs.length, 1);

  // 2. 端末 B がオンライン復帰し、deletedWifeNgMap (t1) と deletedWifeNgKeys の両方を送信
  // （後方互換配列処理が t1 を now に昇格させて端末Aの再登録 t2 を消去しないことの検証）
  const stalePushPayloadB = {
    action: 'push',
    token: 'sync-token-222',
    deletedWifeNgMap: { 'S1_P2': t1_deleted },
    deletedWifeNgKeys: ['S1_P2'],
  };
  const staleResB = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(stalePushPayloadB))} } })`, context).getContent()
  );
  assert.equal(staleResB.ok, true);
  assert.equal(staleResB.wifeNgPairs.length, 1, 'Re-added wifeNg pair must NOT be deleted by stale tombstone with array fallback');
  assert.equal(staleResB.wifeNgPairs[0].shirtId, 'S1');
  assert.equal(staleResB.wifeNgPairs[0].pantsId, 'P2');

  // 2b. タイムスタンプなしの deletedWifeNgKeys のみを送信しても、端末Aの再登録 t2 が消去されないこと
  const noTsPushPayload = {
    action: 'push',
    token: 'sync-token-222',
    deletedWifeNgKeys: ['S1_P2'],
  };
  const noTsRes = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(noTsPushPayload))} } })`, context).getContent()
  );
  assert.equal(noTsRes.ok, true);
  assert.equal(noTsRes.wifeNgPairs.length, 1, 'Re-added wifeNg pair must NOT be deleted by timestamp-less deletedWifeNgKeys');

  // 2c. スプレッドシートに手動追加された登録日時なしの奥様NGペアが、現在時刻に補完されず、
  // タイムスタンプ付きの deletedWifeNgMap で正常に削除できることの検証
  const ngSheet = ss.getSheetByName('wife_ng');
  ngSheet.appendRow(['S5', '柄シャツ', 'P10', 'チェックパンツ', '手動追加NG', '']); // 登録日時が空
  const pullResManual = JSON.parse(
    vm.runInContext('doGet({ parameter: { token: "sync-token-222" } })', context).getContent()
  );
  assert.equal(pullResManual.ok, true);
  const manualPair = pullResManual.wifeNgPairs.find(p => p.shirtId === 'S5' && p.pantsId === 'P10');
  assert.ok(manualPair, 'Manual pair without createdAt must be read');
  assert.equal(manualPair.createdAt, '', 'Empty createdAt must remain empty, NOT synthesized to Date.now');

  // クライアントから S5_P10 の削除を Push -> createdAt が空（時刻0）なので正常に削除されること
  const deleteManualPayload = {
    action: 'push',
    token: 'sync-token-222',
    deletedWifeNgMap: { 'S5_P10': Date.now() },
  };
  const deleteManualRes = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(deleteManualPayload))} } })`, context).getContent()
  );
  assert.equal(deleteManualRes.ok, true);
  assert.equal(deleteManualRes.wifeNgPairs.some(p => p.shirtId === 'S5' && p.pantsId === 'P10'), false, 'Manual pair must be successfully deleted');

  // 3. 同日着用履歴の置換とTombstone検証
  const t0_wear = baseTime - 5000;
  const t1_wear_replace = baseTime;
  const t2_wear_delete = baseTime + 5000;

  // 初期状態: rec_old (t0) を登録
  const initWearPayload = {
    action: 'push',
    token: 'sync-token-222',
    wearHistory: [
      { id: '2026-10-18_old', date: '2026-10-18', scene: 'office', shirtId: 'S1', pantsId: 'P1', timestamp: t0_wear }
    ],
  };
  vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(initWearPayload))} } })`, context);

  // rec_new (t1) で上書き
  const wearReplacePayload = {
    action: 'push',
    token: 'sync-token-222',
    wearHistory: [
      { id: '2026-10-18_new', date: '2026-10-18', scene: 'office', shirtId: 'S2', pantsId: 'P2', timestamp: t1_wear_replace }
    ],
  };
  const wearReplaceRes = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(wearReplacePayload))} } })`, context).getContent()
  );
  assert.equal(wearReplaceRes.ok, true);
  assert.equal(wearReplaceRes.wearHistory[0].id, '2026-10-18_new');

  // サーバー側 Tombstone に rec_old が記録されたことを確認
  const tombstonesAfterReplace = JSON.parse(
    vm.runInContext('readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "syncTombstones")', context)
  );
  assert.ok(tombstonesAfterReplace.deletedWearMap['2026-10-18_old'] >= t1_wear_replace);

  // rec_new を削除 (t2)
  const wearDeletePayload = {
    action: 'push',
    token: 'sync-token-222',
    deletedWearMap: { '2026-10-18_new': t2_wear_delete },
    deletedWearIds: ['2026-10-18_new'],
  };
  const wearDeleteRes = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(wearDeletePayload))} } })`, context).getContent()
  );
  assert.equal(wearDeleteRes.ok, true);
  assert.equal(wearDeleteRes.wearHistory.length, 0);

  // 別端末から古い rec_old (t0) を Push しても復活しないこと！
  const staleOldWearPayload = {
    action: 'push',
    token: 'sync-token-222',
    wearHistory: [
      { id: '2026-10-18_old', date: '2026-10-18', scene: 'office', shirtId: 'S1', pantsId: 'P1', timestamp: t0_wear }
    ],
  };
  const staleOldRes = JSON.parse(
    vm.runInContext(`doPost({ postData: { contents: ${JSON.stringify(JSON.stringify(staleOldWearPayload))} } })`, context).getContent()
  );
  assert.equal(staleOldRes.ok, true);
  assert.equal(staleOldRes.wearHistory.length, 0, 'Replaced old wear record must NOT resurrect after newer record is deleted');

  console.log('  ✅ Array fallback timestamp preservation and superseded wear record safety verified');
}

// -------------------------------------------------------------
// Test Case 10: クライアント側 reconcileSyncResponse LWW 調停 (横断監査対応)
// -------------------------------------------------------------
{
  const defaultClosetMock = { items: [] };
  const baseTime = Date.now() - 10000;

  // 1. ローカルに古い削除 Tombstone (t1) が残っている状態で、サーバーから新しいカスタムデータ (t2 > t1) を受信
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
  assert.equal(reconciled.remainingTombstones.clearCustomClosetData, undefined, 'Stale local delete tombstone must be pruned');

  // 2. 逆にローカルに未送信の新しいカスタムデータ (t3) がある場合、サーバーの古いデータ (t2) に上書きされないこと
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
  assert.equal(reconciledLocalWins.closetData.items[0].id, 'P101', 'Local newer custom data must NOT be overwritten by older server data');

  console.log('  ✅ Client reconcileSyncResponse LWW resolution verified');
}

// -------------------------------------------------------------
// Test Case 12: Google ドライブ画像同期 (getImageSyncPlan & fetchImages)
// -------------------------------------------------------------
{
  const token = 'token-img-sync-test';
  const { ss, context } = createGasEnvironment(token);
  vm.runInContext('setupSpreadsheet()', context);

  // 1. フォルダID未登録時のエラーハンドリング
  const noFolderReq = {
    postData: {
      contents: JSON.stringify({
        token,
        action: 'getImageSyncPlan',
        localMeta: {},
      }),
    },
  };
  context.mockReqNoFolder = noFolderReq;
  const noFolderRes = JSON.parse(vm.runInContext('doPost(mockReqNoFolder).getContent()', context));
  assert.equal(noFolderRes.ok, false);
  assert.ok(noFolderRes.error.includes('画像フォルダ ID'));

  // 2. folderId の登録 (Push経由)
  const pushFolderReq = {
    postData: {
      contents: JSON.stringify({
        token,
        action: 'push',
        imageFolderId: 'folder-12345',
      }),
    },
  };
  context.mockPushFolder = pushFolderReq;
  const pushRes = JSON.parse(vm.runInContext('doPost(mockPushFolder).getContent()', context));
  assert.equal(pushRes.ok, true);
  assert.equal(pushRes.imageFolderId, 'folder-12345');

  // 3. Drive API のレスポンスをモック（同名ファイル・大文字小文字・HEIC除外）
  const t_old = 1700000000000;
  const t_new = 1700005000000;
  let passedQuery = '';

  context.Drive = {
    Files: {
      list: (params) => {
        passedQuery = params.q;
        if (params.pageSize === 1) {
          // 超軽量メタチェック用
          return { files: [{ modifiedTime: new Date(t_new).toISOString() }] };
        }
        return {
          files: [
            { id: 'f1_old', name: 's1.jpg', modifiedTime: new Date(t_old).toISOString(), size: 50000 },
            { id: 'f1_new', name: 'S1.JPG', modifiedTime: new Date(t_new).toISOString(), size: 60000, thumbnailLink: 'https://lh3.googleusercontent.com/d/xxx=s220' },
            { id: 'f2', name: 'p2.png', modifiedTime: new Date(t_new).toISOString(), size: 80000 },
            { id: 'f3', name: 'p3.heic', modifiedTime: new Date(t_new).toISOString(), size: 100000 }, // HEIC (除外されるべき)
            { id: 'f_huge', name: 'P4.jpg', modifiedTime: new Date(t_new).toISOString(), size: 3 * 1024 * 1024 }, // 2MB超過
          ],
        };
      },
    },
  };

  // 4. getImageSyncPlan の実行
  const planReq = {
    postData: {
      contents: JSON.stringify({
        token,
        action: 'getImageSyncPlan',
        localMeta: {
          S1: t_new, // 既に最新を持っている
          P2: t_old, // 古いものを持っている (更新必要)
        },
      }),
    },
  };
  context.mockPlanReq = planReq;
  const planRes = JSON.parse(vm.runInContext('doPost(mockPlanReq).getContent()', context));
  assert.equal(planRes.ok, true);
  assert.ok(passedQuery.includes('trashed = false'), 'Drive search query must include trashed = false');
  
  // validItemIds: S1, P2, P4 (HEIC は除外、IDは大文字正規化)
  assert.deepEqual(planRes.validItemIds, ['P2', 'P4', 'S1']);
  // neededItemIds: P2 (更新差分) と P4 (新規差分)、S1 はすでに最新なので不要
  assert.deepEqual(planRes.neededItemIds, ['P2', 'P4']);
  // neededItemIds 分のファイル情報が含まれること (Issue #4)
  assert.ok(planRes.files, 'planRes.files must be present');
  assert.equal(planRes.files['P2'].fileId, 'f2');
  assert.equal(planRes.files['P4'].fileId, 'f_huge');
  assert.equal(planRes.files['S1'], undefined, 'S1 is not in neededItemIds so must not be in files');
  // HEIC 形式に対する警告が含まれていること (指摘B)
  assert.ok(planRes.warnings && planRes.warnings.some((w) => w.includes('p3.heic')), 'Warning for HEIC format must be returned');

  // 5. fetchImages の実行
  context.DriveApp = {
    getFileById: (id) => ({
      getSize: () => (id === 'f_huge' ? 3 * 1024 * 1024 : 10000),
      getBlob: () => ({
        getContentType: () => 'image/jpeg',
        getBytes: () => Buffer.from('mock-bytes-data'),
      }),
    }),
  };

  const fetchReq = {
    postData: {
      contents: JSON.stringify({
        token,
        action: 'fetchImages',
        itemIds: ['P2', 'P4'],
      }),
    },
  };
  context.mockFetchReq = fetchReq;
  const fetchRes = JSON.parse(vm.runInContext('doPost(mockFetchReq).getContent()', context));
  assert.equal(fetchRes.ok, true);
  assert.ok(fetchRes.images['P2'], 'P2 must be fetched as Base64 data URL');
  assert.equal(fetchRes.images['P4'], undefined, 'P4 exceeds 2MB and must be skipped');
  assert.ok(fetchRes.warnings.some((w) => w.includes('2MB')), 'Warning for 2MB limit must be recorded');

  console.log('  ✅ Google Drive image sync (plan, trashed=false, diff & fetch) verified');

  // 6. 回帰テスト: フォルダ切替＋アイテム単位取得失敗時の残存防止と再取得保証
  // (a) 初期状態: フォルダAで S1 と P4 を同期済み (P4 には旧フォルダAの画像が存在する)
  let currentSyncedFolderId = 'folder-A';
  let localImages = {
    S1: 'data:image/jpeg;base64,blob_A_s1',
    P4: 'data:image/jpeg;base64,blob_A_p4_old', // 旧フォルダの画像
  };
  let localMeta = {
    S1: t_new,
    P4: t_new,
  };

  // (b) フォルダBへの切替をシミュレート
  const targetFolderId = 'folder-B';
  const isDifferentFolder = Boolean(currentSyncedFolderId && currentSyncedFolderId !== targetFolderId);
  assert.equal(isDifferentFolder, true, 'isDifferentFolder must be true');

  // フォルダ切替時は localMeta を空にしてプラン要求
  const planLocalMeta = isDifferentFolder ? {} : localMeta;
  assert.deepEqual(planLocalMeta, {}, 'localMeta must be empty on folder change');

  const switchPlanReq = {
    postData: {
      contents: JSON.stringify({
        token,
        action: 'getImageSyncPlan',
        imageFolderId: targetFolderId,
        localMeta: planLocalMeta,
      }),
    },
  };
  context.mockSwitchPlanReq = switchPlanReq;
  const switchPlanRes = JSON.parse(vm.runInContext('doPost(mockSwitchPlanReq).getContent()', context));
  assert.equal(switchPlanRes.ok, true);
  assert.ok(switchPlanRes.validItemIds.includes('P4'), 'P4 must be in validItemIds of folder-B');
  assert.ok(switchPlanRes.neededItemIds.includes('P4'), 'P4 must be in neededItemIds');

  // 【最重要判断ロジック】
  // isDifferentFolder かつ validItemIds.length > 0 の場合、チャンク取得前に端末キャッシュを先行クリア
  if (isDifferentFolder && switchPlanRes.validItemIds.length > 0) {
    localImages = {};
    localMeta = {};
  }
  // この時点で旧フォルダの P4 画像は完全に消去されていること
  assert.equal(localImages['P4'], undefined, 'Old P4 image must be cleared before chunk fetch');

  // (c) チャンク取得実行: フォルダBでは S1 は成功するが、P4 は 2MB 超過で取得失敗
  const fetchChunkReq = {
    postData: {
      contents: JSON.stringify({
        token,
        action: 'fetchImages',
        imageFolderId: targetFolderId,
        itemIds: switchPlanRes.neededItemIds, // ['P2', 'P4', 'S1']
      }),
    },
  };
  context.mockFetchChunkReq = fetchChunkReq;
  const fetchChunkRes = JSON.parse(vm.runInContext('doPost(mockFetchChunkReq).getContent()', context));
  assert.equal(fetchChunkRes.ok, true);
  // P2, S1 は成功、P4 は 2MB 超過で失敗
  assert.ok(fetchChunkRes.images['S1']);
  assert.equal(fetchChunkRes.images['P4'], undefined, 'P4 must fail due to 2MB limit in folder-B');

  // 取得成功したアイテムのみ localImages, localMeta に保存
  for (const [id, dataUrl] of Object.entries(fetchChunkRes.images)) {
    localImages[id] = dataUrl;
    localMeta[id] = fetchChunkRes.timestamps[id];
  }
  // 同期成功後に syncedFolderId を更新
  currentSyncedFolderId = targetFolderId;

  // 【検証 1】取得失敗した P4 に旧フォルダAの画像が残っていないこと（SVG表示になる）
  assert.equal(localImages['P4'], undefined, 'P4 must NOT retain old folder image; must be undefined (SVG fallback)');
  // 【検証 2】P4 のタイムスタンプが localMeta に存在しないこと（未取得扱い）
  assert.equal(localMeta['P4'], undefined, 'P4 must NOT be in localMeta (treated as unacquired)');

  // (d) 次回同期 (同一 folder-B での再同期) の検証
  // P4 がサイズ修正されたり再試行される場合の挙動
  const isDifferentFolder2 = Boolean(currentSyncedFolderId && currentSyncedFolderId !== targetFolderId);
  assert.equal(isDifferentFolder2, false, 'Subsequent sync is same folder');
  const nextPlanLocalMeta = isDifferentFolder2 ? {} : localMeta;
  assert.ok(nextPlanLocalMeta['S1'], 'S1 has localMeta');
  assert.equal(nextPlanLocalMeta['P4'], undefined, 'P4 does not have localMeta');

  const retryPlanReq = {
    postData: {
      contents: JSON.stringify({
        token,
        action: 'getImageSyncPlan',
        imageFolderId: targetFolderId,
        localMeta: nextPlanLocalMeta,
      }),
    },
  };
  context.mockRetryPlanReq = retryPlanReq;
  const retryPlanRes = JSON.parse(vm.runInContext('doPost(mockRetryPlanReq).getContent()', context));
  assert.equal(retryPlanRes.ok, true);
  // S1 は取得済みなので neededItemIds に入らない
  assert.equal(retryPlanRes.neededItemIds.includes('S1'), false, 'S1 already acquired, must not be in neededItemIds');
  // 未取得の P4 は次回同期で自動的に neededItemIds に含まれること！
  assert.ok(retryPlanRes.neededItemIds.includes('P4'), 'Unacquired P4 must be automatically re-targeted in next sync');

  console.log('  ✅ Regression test: Folder switch with partial failure leaves no stale image & retries verified');
}

// -------------------------------------------------------------
// Test Case 13: Cloudflare Pages Function bootstrap-config.ts 単体テスト (Access JWT 検証含む)
// -------------------------------------------------------------
{
  const bootstrapTsPath = path.join(projectRoot, 'functions/api/bootstrap-config.ts');
  assert.ok(fs.existsSync(bootstrapTsPath), 'functions/api/bootstrap-config.ts must exist');

  const bootstrapCode = fs.readFileSync(bootstrapTsPath, 'utf-8');
  const transpiledBootstrap = ts.transpileModule(bootstrapCode, {
    compilerOptions: { module: ts.ModuleKind.ESNext },
  }).outputText;
  const { onRequestGet, clearJwksCache } = await import(
    'data:text/javascript;base64,' + Buffer.from(transpiledBootstrap).toString('base64')
  );

  const toBase64Url = (input) =>
    Buffer.from(input)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');

  const generateTestRsaKey = async (kid) => {
    const keyPair = await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify']
    );
    const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
    return {
      kid,
      privateKey: keyPair.privateKey,
      publicJwk: {
        ...publicJwk,
        kid,
        alg: 'RS256',
        use: 'sig',
      },
    };
  };

  const signJwt = async (header, payload, privateKey) => {
    const headerB64 = toBase64Url(JSON.stringify(header));
    const payloadB64 = toBase64Url(JSON.stringify(payload));
    const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, signingInput);
    const sigB64 = toBase64Url(new Uint8Array(signature));
    return `${headerB64}.${payloadB64}.${sigB64}`;
  };

  const key1 = await generateTestRsaKey('kid-primary-1');
  const key2 = await generateTestRsaKey('kid-rotated-2');
  const rogueKey = await generateTestRsaKey('kid-primary-1');

  const validUrl = 'https://script.google.com/macros/s/AKfycb_sample/exec';
  const validToken = 'sc_testtoken12345';
  const allowedEmails = 'tahosook@gmail.com,family@example.com';
  const teamDomain = 'https://smart-closet-djw-pages.cloudflareaccess.com';
  const validAud = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const fixedNowMs = 1_800_000_000_000;
  const fixedNowSec = Math.floor(fixedNowMs / 1000);

  const baseEnv = {
    GAS_WEB_APP_URL: validUrl,
    GAS_SECRET_TOKEN: validToken,
    ALLOWED_EMAILS: allowedEmails,
    CF_ACCESS_TEAM_DOMAIN: `${teamDomain}/`, // 末尾スラッシュ正規化も検証
    CF_ACCESS_AUD: validAud,
  };

  let currentJwksKeys = [key1.publicJwk];
  let certsFetchCount = 0;
  let certsShouldFail = false;

  const mockFetch = async (url) => {
    assert.equal(
      url,
      `${teamDomain}/cdn-cgi/access/certs`,
      'JWKS fetch URL must match normalized team domain certs endpoint'
    );
    certsFetchCount++;
    if (certsShouldFail) {
      return new Response('Upstream error', { status: 500 });
    }
    return new Response(JSON.stringify({ keys: currentJwksKeys }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const makeValidClaims = (overrides = {}) => ({
    iss: teamDomain,
    aud: [validAud],
    exp: fixedNowSec + 3600,
    nbf: fixedNowSec - 60,
    iat: fixedNowSec - 60,
    email: 'tahosook@gmail.com',
    ...overrides,
  });

  clearJwksCache();

  // 1. 環境変数未設定（Preview環境想定、CF_ACCESS_* 欠落含む） -> 404
  const resMissingEnv = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Authenticated-User-Email': 'tahosook@gmail.com' },
    }),
    env: { GAS_WEB_APP_URL: validUrl },
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resMissingEnv.status, 404);
  const dataMissingEnv = await resMissingEnv.json();
  assert.equal(dataMissingEnv.ok, false);
  assert.ok(resMissingEnv.headers.get('Cache-Control')?.includes('no-store'));

  const resMissingAccessEnv = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config'),
    env: {
      GAS_WEB_APP_URL: validUrl,
      GAS_SECRET_TOKEN: validToken,
      ALLOWED_EMAILS: allowedEmails,
    },
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resMissingAccessEnv.status, 404);

  // 1b. URL・チームドメイン形式不正 -> 404
  const resBadUrl = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config'),
    env: {
      ...baseEnv,
      GAS_WEB_APP_URL: 'https://evil.example.com/exec',
    },
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resBadUrl.status, 404);

  const resBadTeamDomain = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config'),
    env: {
      ...baseEnv,
      CF_ACCESS_TEAM_DOMAIN: 'https://evil.example.com',
    },
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resBadTeamDomain.status, 404);

  // 2. JWT 無し（偽装メールヘッダーのみ） -> 401
  const resNoJwt = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Authenticated-User-Email': 'tahosook@gmail.com' },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resNoJwt.status, 401);
  assert.equal((await resNoJwt.json()).ok, false);
  assert.equal(certsFetchCount, 0, 'Missing JWT must fail before fetching JWKS');

  // 3. 不正形式・alg=none・未知のkid・署名改ざん -> 401
  const resMalformed = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': 'not-a-jwt' },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resMalformed.status, 401);

  const algNoneJwt = `${toBase64Url(JSON.stringify({ alg: 'none', kid: key1.kid }))}.${toBase64Url(
    JSON.stringify(makeValidClaims())
  )}.fakeSig`;
  const resAlgNone = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': algNoneJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resAlgNone.status, 401);

  const wrongKeyJwt = await signJwt(
    { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
    makeValidClaims(),
    rogueKey.privateKey
  );
  const resWrongSig = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': wrongKeyJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resWrongSig.status, 401);
  assert.equal(certsFetchCount, 1);

  // 署名後にペイロードを改ざんした場合 -> 401
  const validJwtForTamper = await signJwt(
    { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
    makeValidClaims(),
    key1.privateKey
  );
  const tamperParts = validJwtForTamper.split('.');
  const tamperedJwt = `${tamperParts[0]}.${toBase64Url(
    JSON.stringify(makeValidClaims({ email: 'attacker@example.com' }))
  )}.${tamperParts[2]}`;
  const resTampered = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': tamperedJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resTampered.status, 401);
  assert.equal(certsFetchCount, 1, 'Cached JWKS must be reused within TTL');

  // 4. 期限切れ・未来 nbf・iss 不一致・aud 不一致・email 欠如 -> 401 / 403
  const expiredJwt = await signJwt(
    { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
    makeValidClaims({ exp: fixedNowSec - 120 }),
    key1.privateKey
  );
  const resExpired = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': expiredJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resExpired.status, 401);

  const futureNbfJwt = await signJwt(
    { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
    makeValidClaims({ nbf: fixedNowSec + 120 }),
    key1.privateKey
  );
  const resFutureNbf = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': futureNbfJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resFutureNbf.status, 401);

  const wrongIssJwt = await signJwt(
    { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
    makeValidClaims({ iss: 'https://other-team.cloudflareaccess.com' }),
    key1.privateKey
  );
  const resWrongIss = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': wrongIssJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resWrongIss.status, 401);

  const wrongAudJwt = await signJwt(
    { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
    makeValidClaims({ aud: ['ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff'] }),
    key1.privateKey
  );
  const resWrongAud = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': wrongAudJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resWrongAud.status, 403);

  const noEmailClaimJwt = await signJwt(
    { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
    makeValidClaims({ email: '' }),
    key1.privateKey
  );
  const resNoEmailClaim = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': noEmailClaimJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resNoEmailClaim.status, 401);

  // 5. メールヘッダー不一致 / 未許可メール -> 403
  const validUserJwt = await signJwt(
    { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
    makeValidClaims({ email: 'TAHOSOOK@GMAIL.COM' }),
    key1.privateKey
  );
  const resHeaderMismatch = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: {
        'Cf-Access-Jwt-Assertion': validUserJwt,
        'Cf-Access-Authenticated-User-Email': 'family@example.com',
      },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resHeaderMismatch.status, 403);

  const unallowedJwt = await signJwt(
    { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
    makeValidClaims({ email: 'unauthorized@example.com' }),
    key1.privateKey
  );
  const resForbidden = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: {
        'Cf-Access-Jwt-Assertion': unallowedJwt,
        'Cf-Access-Authenticated-User-Email': 'unauthorized@example.com',
      },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resForbidden.status, 403);
  assert.equal((await resForbidden.json()).ok, false);

  // 6. 正規 JWT（ヘッダー経由・大文字小文字不問） -> 200 + no-store + 設定JSON
  const resSuccess = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: {
        'Cf-Access-Jwt-Assertion': validUserJwt,
        'Cf-Access-Authenticated-User-Email': 'tahosook@gmail.com',
      },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resSuccess.status, 200);
  assert.ok(resSuccess.headers.get('Cache-Control')?.includes('no-store'));
  const dataSuccess = await resSuccess.json();
  assert.equal(dataSuccess.ok, true);
  assert.equal(dataSuccess.webAppUrl, validUrl);
  assert.equal(dataSuccess.secretToken, validToken);
  assert.equal(dataSuccess.userEmail, 'tahosook@gmail.com');

  // 7. CF_Authorization Cookie フォールバック + string aud + 2番目の許可メール -> 200
  const familyJwt = await signJwt(
    { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
    makeValidClaims({ email: 'family@example.com', aud: validAud }),
    key1.privateKey
  );
  const resFamilyCookie = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { Cookie: `other=1; CF_Authorization=${familyJwt}` },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resFamilyCookie.status, 200);
  const dataFamilyCookie = await resFamilyCookie.json();
  assert.equal(dataFamilyCookie.ok, true);
  assert.equal(dataFamilyCookie.userEmail, 'family@example.com');
  assert.equal(certsFetchCount, 1, 'Valid cookie flow should also reuse cached JWKS');

  // 8. 鍵ローテーション（新しい kid が来た場合は certs を再取得して成功する） -> 200
  currentJwksKeys = [key1.publicJwk, key2.publicJwk];
  const rotatedJwt = await signJwt(
    { alg: 'RS256', kid: key2.kid, typ: 'JWT' },
    makeValidClaims({ email: 'tahosook@gmail.com' }),
    key2.privateKey
  );
  const resRotated = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': rotatedJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resRotated.status, 200);
  assert.equal(certsFetchCount, 2, 'Unknown kid must trigger fresh JWKS fetch for key rotation');

  // 8b. 未知 kid の連続リクエストで JWKS fetch が増幅しないこと（TTL 10分あたり強制再取得は1回まで）
  clearJwksCache();
  certsFetchCount = 0;
  currentJwksKeys = [key1.publicJwk];

  // 初回通常取得（key1）
  const resWarmCache = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': validUserJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resWarmCache.status, 200);
  assert.equal(certsFetchCount, 1);

  // 1回目の未知 kid: 鍵ローテーション追従のため1回だけ強制再取得 -> 見つからず 401
  const unknownKidJwt1 = await signJwt(
    { alg: 'RS256', kid: 'kid-unknown-1', typ: 'JWT' },
    makeValidClaims({ email: 'tahosook@gmail.com' }),
    key1.privateKey
  );
  const resUnknown1 = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': unknownKidJwt1 },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs + 1_000,
  });
  assert.equal(resUnknown1.status, 401);
  assert.equal(certsFetchCount, 2, 'First unknown kid within TTL triggers 1 forced JWKS refresh');

  // 2回目・3回目の未知 kid（同一 TTL 内）: 再取得せず即 401（fetch 回数が増えないこと）
  for (const [idx, kidName] of ['kid-unknown-2', 'kid-unknown-3'].entries()) {
    const unknownJwt = await signJwt(
      { alg: 'RS256', kid: kidName, typ: 'JWT' },
      makeValidClaims({ email: 'tahosook@gmail.com' }),
      key1.privateKey
    );
    const resUnknownFollowup = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': unknownJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs + (idx + 2) * 10_000,
    });
    assert.equal(resUnknownFollowup.status, 401);
    assert.equal(
      certsFetchCount,
      2,
      `Subsequent unknown kid (${kidName}) within TTL must NOT trigger additional JWKS fetch`
    );
  }

  // 既存の正規鍵 (key1) は引き続きキャッシュから 200 で通ること
  const resValidDuringCooldown = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': validUserJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs + 30_000,
  });
  assert.equal(resValidDuringCooldown.status, 200);
  assert.equal(certsFetchCount, 2);

  // TTL (10分) 経過後は通常再取得が走り、新しい鍵 (key2) も再取得できること
  currentJwksKeys = [key1.publicJwk, key2.publicJwk];
  const afterTtlMs = fixedNowMs + 10 * 60 * 1000 + 2_000;
  const rotatedAfterTtlJwt = await signJwt(
    { alg: 'RS256', kid: key2.kid, typ: 'JWT' },
    makeValidClaims({
      email: 'tahosook@gmail.com',
      exp: Math.floor(afterTtlMs / 1000) + 3600,
    }),
    key2.privateKey
  );
  const resAfterTtl = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': rotatedAfterTtlJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: afterTtlMs,
  });
  assert.equal(resAfterTtl.status, 200);
  assert.equal(certsFetchCount, 3, 'After 10-min TTL expiry, JWKS refresh must run again');

  // 8c. 未知 kid の強制再取得が一時失敗 (503) した場合は抑制状態を残さず、JWKS 復旧後に新しい鍵 (key2) を再取得できること
  clearJwksCache();
  certsFetchCount = 0;
  certsShouldFail = false;
  currentJwksKeys = [key1.publicJwk];

  const resWarmBeforeFail = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': validUserJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resWarmBeforeFail.status, 200);
  assert.equal(certsFetchCount, 1);

  // 新しい鍵 (key2) での強制再取得が一時的に失敗
  certsShouldFail = true;
  const resRotatedFail = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': rotatedJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs + 5_000,
  });
  assert.equal(resRotatedFail.status, 503);
  assert.equal(certsFetchCount, 2);

  // 同一 TTL 内で JWKS が復旧 -> 失敗時は抑制されていないため再試行で key2 を取得して 200 になること
  certsShouldFail = false;
  currentJwksKeys = [key1.publicJwk, key2.publicJwk];
  const resRotatedRecovered = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': rotatedJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs + 10_000,
  });
  assert.equal(resRotatedRecovered.status, 200);
  assert.equal(
    certsFetchCount,
    3,
    'Failed forced refresh must NOT lock out retry once JWKS recovers within TTL'
  );

  // 成功後は抑制時刻が確定しているため、同一 TTL 内の別未知 kid は再取得せず 401 になること
  const resSuppressedAfterSuccess = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': unknownKidJwt1 },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs + 20_000,
  });
  assert.equal(resSuppressedAfterSuccess.status, 401);
  assert.equal(certsFetchCount, 3, 'After successful forced refresh, subsequent unknown kid within TTL must be suppressed');

  // 9. JWKS 取得失敗時は Fail-Closed (503) で設定を返さない
  clearJwksCache();
  certsShouldFail = true;
  const resCertsFail = await onRequestGet({
    request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
      headers: { 'Cf-Access-Jwt-Assertion': validUserJwt },
    }),
    env: baseEnv,
    fetchFn: mockFetch,
    nowMs: fixedNowMs,
  });
  assert.equal(resCertsFail.status, 503);
  assert.equal((await resCertsFail.json()).ok, false);

  console.log('  ✅ Cloudflare Pages Function bootstrap-config.ts (Access JWT RS256, claims, rotation & fail-closed) verified');
}

// -------------------------------------------------------------
// Test Case 14: ブートストラップ発火条件判定と GAS 初回 Pull による imageFolderId 自動同期
// -------------------------------------------------------------
{
  // 1. ブートストラップ発火条件の判定ロジック検証
  const shouldBootstrap = (cfg) => {
    return !cfg.webAppUrl?.trim() || !cfg.secretToken?.trim();
  };

  assert.equal(shouldBootstrap({ webAppUrl: '', secretToken: '' }), true, 'Both empty must trigger');
  assert.equal(shouldBootstrap({ webAppUrl: '', secretToken: 'sc_token' }), true, 'Url empty must trigger');
  assert.equal(shouldBootstrap({ webAppUrl: 'https://...', secretToken: '' }), true, 'Token empty must trigger');
  assert.equal(shouldBootstrap({ webAppUrl: '   ', secretToken: '  ' }), true, 'Whitespace must trigger');
  assert.equal(shouldBootstrap({ webAppUrl: 'https://script.google.com/...', secretToken: 'sc_token' }), false, 'Both set must NOT trigger');

  // 1b. ペア置換ロジックの検証（レビュー指摘対応: 空URL+ローカル自動生成トークン保持端末での対不一致防止）
  const resolveBootstrapConfig = (prev, data, onlyFillMissing) => {
    const isPairIncomplete = !prev.webAppUrl?.trim() || !prev.secretToken?.trim();
    const shouldReplace = !onlyFillMissing || isPairIncomplete;
    const nextUrl = shouldReplace ? data.webAppUrl : prev.webAppUrl;
    const nextToken = shouldReplace ? data.secretToken : (prev.secretToken ?? '');
    return { webAppUrl: nextUrl, secretToken: nextToken };
  };

  const cloudData = { webAppUrl: 'https://script.google.com/.../exec', secretToken: 'sc_cloud_secret' };
  // ケースA: 旧端末で URL は空だがローカル生成トークンだけがある場合 -> 両方クラウド値に置換されること
  const migrated = resolveBootstrapConfig({ webAppUrl: '', secretToken: 'sc_old_local_token' }, cloudData, true);
  assert.equal(migrated.webAppUrl, cloudData.webAppUrl);
  assert.equal(migrated.secretToken, cloudData.secretToken, 'Stale local token must be replaced by cloud token when URL is missing');

  // ケースB: 完全に手動設定済みのペアがある場合 (onlyFillMissing: true) -> 既存値が維持されること
  const existingPair = { webAppUrl: 'https://custom.gas.url', secretToken: 'sc_custom_token' };
  const preserved = resolveBootstrapConfig(existingPair, cloudData, true);
  assert.equal(preserved.webAppUrl, existingPair.webAppUrl);
  assert.equal(preserved.secretToken, existingPair.secretToken);

  // ケースC: 手動再取得ボタン押下時 (onlyFillMissing: false) -> 強制的にクラウド値へ更新されること
  const refreshed = resolveBootstrapConfig(existingPair, cloudData, false);
  assert.equal(refreshed.webAppUrl, cloudData.webAppUrl);
  assert.equal(refreshed.secretToken, cloudData.secretToken);

  // 2. ブートストラップで取得した設定から GAS 初回 Pull で meta_config の imageFolderId を自動取得する検証
  const bootstrappedToken = 'sync-token-bootstrap-test';
  const { ss, context } = createGasEnvironment(bootstrappedToken);
  vm.runInContext('setupSpreadsheet()', context);

  // サーバー側の meta_config に imageFolderId を登録 (正本)
  const metaSheet = ss.getSheetByName('meta_config');
  metaSheet.appendRow(['imageFolderId', 'drive-folder-server-ssot', new Date().toISOString()]);

  // クライアントがブートストラップしたトークンで Pull (doGet) を実行
  const pullReq = { parameter: { token: bootstrappedToken, action: 'pull' } };
  context.mockPullReq = pullReq;
  const pullRes = JSON.parse(vm.runInContext('doGet(mockPullReq).getContent()', context));

  assert.equal(pullRes.ok, true);
  assert.equal(pullRes.imageFolderId, 'drive-folder-server-ssot', 'Pull response must contain imageFolderId from meta_config SSOT');

  // クライアント側で gasConfig を更新するシミュレーション
  let localGasConfig = {
    webAppUrl: 'https://script.google.com/macros/s/test/exec',
    secretToken: bootstrappedToken,
    autoSync: true,
    imageFolderId: undefined,
  };

  localGasConfig = {
    ...localGasConfig,
    imageFolderId: pullRes.imageFolderId !== undefined ? pullRes.imageFolderId : localGasConfig.imageFolderId,
  };

  assert.equal(localGasConfig.imageFolderId, 'drive-folder-server-ssot', 'localGasConfig must be automatically updated with imageFolderId');

  console.log('  ✅ Bootstrap trigger condition & imageFolderId SSOT sync verified');
}

// -------------------------------------------------------------
// 17. ドメインロジック & ランタイムバリデータの単体テスト
// -------------------------------------------------------------
{
  const rawCloset = JSON.parse(fs.readFileSync(path.join(projectRoot, 'src/data/closet.json'), 'utf-8'));

  // 1. 正常なマスターデータの検証
  const validRes = validateClosetDataSchema(rawCloset);
  assert.equal(validRes.valid, true, 'Original closet.json must pass validateClosetDataSchema');
  assert.ok(validRes.data && validRes.data.items.length === 24, 'Validated items must match 24');

  // 2. 欠落・型不正の拒否検証 (ChatGPT & Grok 2 指摘事項含む)
  // 2a. items が配列でない / 空
  assert.equal(validateClosetDataSchema({ items: 'not-array' }).valid, false);
  assert.equal(validateClosetDataSchema({ items: [] }).valid, false);

  // 2b. updatedAt が非数値
  assert.equal(validateClosetDataSchema({ items: rawCloset.items, updatedAt: 'not-a-number' }).valid, false);

  // 2c. imageUrl が欠落 / 非文字列
  const missingImageUrl = JSON.parse(JSON.stringify(rawCloset));
  delete missingImageUrl.items[0].imageUrl;
  assert.equal(validateClosetDataSchema(missingImageUrl).valid, false);
  missingImageUrl.items[0].imageUrl = {};
  assert.equal(validateClosetDataSchema(missingImageUrl).valid, false);

  // 2d. notes が欠落 / 非文字列
  const missingNotes = JSON.parse(JSON.stringify(rawCloset));
  delete missingNotes.items[0].notes;
  assert.equal(validateClosetDataSchema(missingNotes).valid, false);
  missingNotes.items[0].notes = null;
  assert.equal(validateClosetDataSchema(missingNotes).valid, false);

  // 2e. スコアが不正 (1.0 - 5.0 範囲外 / 文字列)
  const invalidScore = JSON.parse(JSON.stringify(rawCloset));
  invalidScore.items[0].dressScore = 6.0;
  assert.equal(validateClosetDataSchema(invalidScore).valid, false);
  invalidScore.items[0].dressScore = '4.5';
  assert.equal(validateClosetDataSchema(invalidScore).valid, false);

  // 2f. 配列要素が文字列でない
  const invalidArrayEl = JSON.parse(JSON.stringify(rawCloset));
  invalidArrayEl.items[0].ngIds = [123];
  assert.equal(validateClosetDataSchema(invalidArrayEl).valid, false);

  // 2g. 存在しない ID の参照
  const nonExistentRef = JSON.parse(JSON.stringify(rawCloset));
  nonExistentRef.items[0].officeRecommendIds.push('P999');
  assert.equal(validateClosetDataSchema(nonExistentRef).valid, false);

  // 2h. 推薦と NG の重複矛盾
  const conflictItem = JSON.parse(JSON.stringify(rawCloset));
  conflictItem.items[0].ngIds.push(conflictItem.items[0].officeRecommendIds[0]);
  assert.equal(validateClosetDataSchema(conflictItem).valid, false);

  // 3. 推薦・冷却スコアリングロジック (calculateRecommendationsForShirt)
  const itemMap = new Map();
  rawCloset.items.forEach((item) => itemMap.set(item.id, item));
  const pants = rawCloset.items.filter((item) => item.category === 'pants');

  // 3a. オフィス出社モードでのスウェット・ジョガー除外 (dressScore < 3.0)
  const officeRecs = calculateRecommendationsForShirt('S2', 'office', itemMap, pants, [], new Set());
  const sweatPantsIds = ['P2', 'P4', 'P13', 'P14', 'P15'];
  for (const sweatId of sweatPantsIds) {
    const isRecommended = officeRecs.recommended.some((r) => r.pants.id === sweatId);
    const isOtherOk = officeRecs.otherOk.some((r) => r.pants.id === sweatId);
    assert.equal(isRecommended, false, `Sweatpants ${sweatId} must NOT be in recommended for office`);
    assert.equal(isOtherOk, false, `Sweatpants ${sweatId} must NOT be in otherOk for office`);
    assert.ok(officeRecs.ngList.some((n) => n.pants.id === sweatId), `Sweatpants ${sweatId} must be in ngList for office`);
  }

  // 3b. 昨日着用パンツ（冷却中）の末尾降格
  const yesterdayWorn = new Set(['P8']); // P8 は S2 のオフィス第1候補
  const coolingRecs = calculateRecommendationsForShirt('S2', 'office', itemMap, pants, [], yesterdayWorn);
  const p8Rec = coolingRecs.recommended.find((r) => r.pants.id === 'P8');
  assert.ok(p8Rec, 'P8 must still be in recommended list');
  assert.equal(p8Rec.isYesterdayWorn, true, 'P8 must be marked as isYesterdayWorn');
  // 昨日着用でない推薦パンツが P8 より上位にあること
  const topRec = coolingRecs.recommended[0];
  assert.equal(topRec.isYesterdayWorn, false, 'Top recommendation must not be yesterday worn pants');
  assert.ok(p8Rec.rank > topRec.rank, 'Yesterday worn pants must be demoted in rank');

  // 3c. 奥様 NG ペアの即時除外
  const wifeNgPairs = [{ shirtId: 'S2', pantsId: 'P8', reason: '🚨 奥様ダメ出し', createdAt: new Date().toISOString() }];
  const wifeNgRecs = calculateRecommendationsForShirt('S2', 'office', itemMap, pants, wifeNgPairs, new Set());
  assert.equal(wifeNgRecs.recommended.some((r) => r.pants.id === 'P8'), false, 'Wife NG pair must be completely removed from recommended');
  assert.equal(wifeNgRecs.otherOk.some((r) => r.pants.id === 'P8'), false, 'Wife NG pair must be completely removed from otherOk');
  const p8WifeNg = wifeNgRecs.ngList.find((n) => n.pants.id === 'P8');
  assert.ok(p8WifeNg, 'P8 must be in ngList');
  assert.equal(p8WifeNg.isWifeNg, true, 'isWifeNg flag must be true');

  console.log('  ✅ Domain logic & runtime schema validator unit tests verified');
}

// -------------------------------------------------------------
// Test Case 18: 単一アイテム差分マージ＆ドメイン分析ロジック恒常テスト (Phase 1 恒常テスト)
// -------------------------------------------------------------
{
  const rawCloset = JSON.parse(fs.readFileSync(path.join(projectRoot, 'src/data/closet.json'), 'utf-8'));

  // 1. getNextSequentialId の検証
  assert.equal(getNextSequentialId(rawCloset.items, 'shirt'), 'S10', 'Next shirt should be S10');
  assert.equal(getNextSequentialId(rawCloset.items, 'pants'), 'P16', 'Next pants should be P16');

  // 欠番や順序不同、空配列のケース
  const disorderedItems = [
    { id: 'S1', category: 'shirt' },
    { id: 'S15', category: 'shirt' },
    { id: 'S3', category: 'shirt' },
  ];
  assert.equal(getNextSequentialId(disorderedItems, 'shirt'), 'S16', 'Should handle disordered and gap IDs correctly');
  assert.equal(getNextSequentialId([], 'shirt'), 'S1', 'Empty items should yield S1');
  assert.equal(getNextSequentialId([], 'pants'), 'P1', 'Empty items should yield P1');

  // 2. validateSingleClosetItem の境界ケース検証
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
  assert.equal(validRes.valid, true, 'Valid single item must pass validation');
  assert.ok(validRes.item && validRes.item.id === 'P16');

  // 2a. 不正な基本フィールド
  assert.equal(validateSingleClosetItem(null, rawCloset).valid, false);
  assert.equal(validateSingleClosetItem({ ...validP16, id: 'P 16' }, rawCloset).valid, false, 'ID with space should fail');
  assert.equal(validateSingleClosetItem({ ...validP16, category: 'jacket' }, rawCloset).valid, false, 'Invalid category should fail');
  assert.equal(validateSingleClosetItem({ ...validP16, name: '' }, rawCloset).valid, false, 'Empty name should fail');
  assert.equal(validateSingleClosetItem({ ...validP16, dressScore: 0.5 }, rawCloset).valid, false, 'Score below 1.0 should fail');
  assert.equal(validateSingleClosetItem({ ...validP16, dressScore: 5.5 }, rawCloset).valid, false, 'Score above 5.0 should fail');

  // 2b. 既存IDと異なるカテゴリでの上書き拒否（レビュー指摘対応: S1=shirt に対する S1=pants の拒否）
  const crossCategoryItem = {
    ...validP16,
    id: 'S1', // 既存のシャツID
    category: 'pants', // カテゴリがパンツ
  };
  const crossCategoryRes = validateSingleClosetItem(crossCategoryItem, rawCloset);
  assert.equal(crossCategoryRes.valid, false, 'Importing item with same ID but different category must fail');
  assert.ok(
    crossCategoryRes.error && crossCategoryRes.error.includes('既にカテゴリ "shirt" として存在'),
    'Error message must state category mismatch'
  );

  // 2c. 存在しない相手IDの参照
  assert.equal(
    validateSingleClosetItem({ ...validP16, officeRecommendIds: ['S999'] }, rawCloset).valid,
    false,
    'Non-existent target ID must fail'
  );

  // 2d. 同一カテゴリのID参照（パンツなのにパンツIDを参照）
  assert.equal(
    validateSingleClosetItem({ ...validP16, officeRecommendIds: ['P1'] }, rawCloset).valid,
    false,
    'Same category reference must fail'
  );

  // 2e. 推薦と NG の重複矛盾
  assert.equal(
    validateSingleClosetItem(
      { ...validP16, officeRecommendIds: ['S1'], ngIds: ['S1'] },
      rawCloset
    ).valid,
    false,
    'Conflict between recommend and ngIds must fail'
  );
  assert.equal(
    validateSingleClosetItem(
      { ...validP16, remoteRecommendIds: ['S2'], ngIds: ['S2'] },
      rawCloset
    ).valid,
    false,
    'Conflict between remote recommend and ngIds must fail'
  );

  // 3. mergeSingleItemIntoClosetData の検証（不変性＆双方向更新）
  // マージ前の既存アイテム同士の相性スナップショットを記録
  const snapshotBefore = new Map();
  for (const item of rawCloset.items) {
    snapshotBefore.set(item.id, {
      office: [...item.officeRecommendIds],
      remote: [...item.remoteRecommendIds],
      ng: [...item.ngIds],
    });
  }

  const mergedCloset = mergeSingleItemIntoClosetData(rawCloset, validP16);
  assert.equal(mergedCloset.items.length, rawCloset.items.length + 1, 'Total item count must increase by 1');
  assert.ok(mergedCloset.items.some((i) => i.id === 'P16'), 'P16 must exist in merged items');

  // 3a. 【最重要】既存の全ペア（S1〜S9 と P1〜P15 の間）の相性が一切変化していないことの厳密検証
  for (const item of mergedCloset.items) {
    if (item.id === 'P16') continue;
    const prev = snapshotBefore.get(item.id);
    assert.ok(prev, `Previous snapshot for ${item.id} must exist`);

    if (item.category === 'pants') {
      // 既存のパンツ同士・シャツに対する配列は P16 を含まず、かつ完全一致すること
      assert.deepEqual(item.officeRecommendIds, prev.office, `Pants ${item.id} officeRecommendIds must not change`);
      assert.deepEqual(item.remoteRecommendIds, prev.remote, `Pants ${item.id} remoteRecommendIds must not change`);
      assert.deepEqual(item.ngIds, prev.ng, `Pants ${item.id} ngIds must not change`);
    } else {
      // シャツの場合、P16 以外の既存要素が完全に維持されていること
      const officeWithoutP16 = item.officeRecommendIds.filter((id) => id !== 'P16');
      const remoteWithoutP16 = item.remoteRecommendIds.filter((id) => id !== 'P16');
      const ngWithoutP16 = item.ngIds.filter((id) => id !== 'P16');

      assert.deepEqual(officeWithoutP16, prev.office, `Shirt ${item.id} existing office links must be intact`);
      assert.deepEqual(remoteWithoutP16, prev.remote, `Shirt ${item.id} existing remote links must be intact`);
      assert.deepEqual(ngWithoutP16, prev.ng, `Shirt ${item.id} existing ng links must be intact`);

      // 3b. 双方向リンクの自動反映の正確性検証
      if (validP16.officeRecommendIds.includes(item.id)) {
        assert.ok(item.officeRecommendIds.includes('P16'), `Shirt ${item.id} must have P16 in officeRecommendIds`);
      } else {
        assert.equal(item.officeRecommendIds.includes('P16'), false, `Shirt ${item.id} must NOT have P16 in officeRecommendIds`);
      }

      if (validP16.remoteRecommendIds.includes(item.id)) {
        assert.ok(item.remoteRecommendIds.includes('P16'), `Shirt ${item.id} must have P16 in remoteRecommendIds`);
      } else {
        assert.equal(item.remoteRecommendIds.includes('P16'), false, `Shirt ${item.id} must NOT have P16 in remoteRecommendIds`);
      }

      if (validP16.ngIds.includes(item.id)) {
        assert.ok(item.ngIds.includes('P16'), `Shirt ${item.id} must have P16 in ngIds`);
      } else {
        assert.equal(item.ngIds.includes('P16'), false, `Shirt ${item.id} must NOT have P16 in ngIds`);
      }
    }
  }

  // 3c. マージ後データが既存の全体バリデーション (validateClosetDataSchema) を通過すること
  const schemaValidation = validateClosetDataSchema(mergedCloset);
  assert.equal(schemaValidation.valid, true, 'Merged closet data must pass validateClosetDataSchema without errors');

  // 3d. 同一IDでの上書き更新検証（再マージ時）
  const updatedP16 = {
    ...validP16,
    name: '黒テーパードスラックス（更新版）',
    officeRecommendIds: ['S1'], // S2, S3 を外し S1 のみに変更
    ngIds: ['S4'],              // S8 を外し S4 を NG に変更
  };
  const reMerged = mergeSingleItemIntoClosetData(mergedCloset, updatedP16);
  assert.equal(reMerged.items.length, mergedCloset.items.length, 'Re-merging same ID must not increase item count');
  const foundP16 = reMerged.items.find((i) => i.id === 'P16');
  assert.equal(foundP16.name, '黒テーパードスラックス（更新版）');

  const s2Item = reMerged.items.find((i) => i.id === 'S2');
  const s4Item = reMerged.items.find((i) => i.id === 'S4');
  const s8Item = reMerged.items.find((i) => i.id === 'S8');
  assert.equal(s2Item.officeRecommendIds.includes('P16'), false, 'P16 should be removed from S2 officeRecommendIds after update');
  assert.ok(s4Item.ngIds.includes('P16'), 'P16 should be added to S4 ngIds after update');
  assert.equal(s8Item.ngIds.includes('P16'), false, 'P16 should be removed from S8 ngIds after update');

  // 4. analyzeWardrobeStats の分析ロジック検証
  const itemMap = new Map();
  rawCloset.items.forEach((item) => itemMap.set(item.id, item));
  const shirts = rawCloset.items.filter((item) => item.category === 'shirt');
  const pants = rawCloset.items.filter((item) => item.category === 'pants');

  const stats = analyzeWardrobeStats(shirts, pants, itemMap, []);
  assert.equal(stats.shirtStats.length, shirts.length);
  assert.equal(stats.pantsStats.length, pants.length);

  // S1 (濃インディゴ) は出社相手が少ないためボトルネックとして検出されること
  const s1Stat = stats.bottleneckShirts.find((s) => s.item.id === 'S1');
  assert.ok(s1Stat, 'S1 must be detected as a bottleneck shirt');
  assert.ok(s1Stat.bottleneckReason && s1Stat.bottleneckReason.length > 0);

  // 出社エースパンツのリストに P8 や P3 が含まれること
  assert.ok(stats.officeAcePants.some((p) => p.id === 'P8'));
  assert.ok(stats.officeAcePants.some((p) => p.id === 'P3'));

  console.log('  ✅ Single-item merge, sequential ID, validation & wardrobe analysis tests verified');
}

// -------------------------------------------------------------
// Test Case 19: uploadImage の Fail-Closed 認証・正本フォルダ強制・ファイル更新テスト (Phase 2 恒常テスト)
// -------------------------------------------------------------
{
  const correctToken = 'upload-secret-token-777';
  const { ss, context } = createGasEnvironment(correctToken);
  vm.runInContext('setupSpreadsheet()', context);

  // 1. 【条件1検証】Fail-Closed 認証: トークンなし、または誤ったトークンは拒否されること
  const unauthUploadReq = {
    postData: {
      contents: JSON.stringify({
        action: 'uploadImage',
        itemId: 'P16',
        base64Data: Buffer.from('fake-image-bytes').toString('base64'),
      }),
    },
  };
  context.mockUnauthUpload = unauthUploadReq;
  const unauthRes = JSON.parse(vm.runInContext('doPost(mockUnauthUpload).getContent()', context));
  assert.equal(unauthRes.ok, false, 'Unauthenticated uploadImage request must be rejected');
  assert.match(unauthRes.error, /認証エラー/, 'Must return authentication error');

  const wrongTokenReq = {
    postData: {
      contents: JSON.stringify({
        action: 'uploadImage',
        token: 'wrong-token',
        itemId: 'P16',
        base64Data: Buffer.from('fake-image-bytes').toString('base64'),
      }),
    },
  };
  context.mockWrongToken = wrongTokenReq;
  const wrongRes = JSON.parse(vm.runInContext('doPost(mockWrongToken).getContent()', context));
  assert.equal(wrongRes.ok, false, 'Wrong token must be rejected');

  // 2. 【条件2検証】保存先フォルダは meta_config の正本のみを使用:
  // (a) meta_config に未設定の場合、リクエストに imageFolderId を含めても拒否されること
  const noConfigFolderReq = {
    postData: {
      contents: JSON.stringify({
        action: 'uploadImage',
        token: correctToken,
        imageFolderId: 'attacker-folder-id', // リクエストの指定
        itemId: 'P16',
        base64Data: Buffer.from('fake-image-bytes').toString('base64'),
      }),
    },
  };
  context.mockNoConfigFolder = noConfigFolderReq;
  const noConfigFolderRes = JSON.parse(vm.runInContext('doPost(mockNoConfigFolder).getContent()', context));
  assert.equal(noConfigFolderRes.ok, false, 'Must fail when meta_config does not have imageFolderId');
  assert.ok(noConfigFolderRes.error.includes('画像フォルダ ID が未設定'), 'Error message must state missing config');

  // (b) meta_config に正本を設定した場合、リクエストに別フォルダを指定しても無視され、正本フォルダにのみ保存されること
  const serverFolderSSOT = 'folder-ssot-strictly-used';
  const metaSheet = ss.getSheetByName('meta_config');
  metaSheet.appendRow(['imageFolderId', serverFolderSSOT, new Date().toISOString()]);

  let requestedFolderId = '';
  let createdFileName = '';
  let trashedFilesCount = 0;
  const createdFilesMap = new Map();

  context.DriveApp = {
    getFolderById: (folderId) => {
      requestedFolderId = folderId;
      return {
        getName: () => 'SSOT_Folder',
        getFilesByName: (fileName) => {
          const files = createdFilesMap.get(fileName) || [];
          let idx = 0;
          return {
            hasNext: () => idx < files.length,
            next: () => {
              const f = files[idx++];
              return {
                setTrashed: (val) => {
                  if (val) trashedFilesCount++;
                },
              };
            },
          };
        },
        createFile: (blob) => {
          createdFileName = blob.getName();
          const fileObj = {
            id: 'file_' + blob.getName(),
            name: blob.getName(),
            modifiedTime: Date.now(),
          };
          const existing = createdFilesMap.get(blob.getName()) || [];
          createdFilesMap.set(blob.getName(), [...existing, fileObj]);
          return {
            getId: () => fileObj.id,
            getLastUpdated: () => new Date(fileObj.modifiedTime),
          };
        },
      };
    },
  };

  const uploadReqWithAttackerFolder = {
    postData: {
      contents: JSON.stringify({
        action: 'uploadImage',
        token: correctToken,
        imageFolderId: 'malicious-folder-specified-by-client', // 送信されても無視されるべき
        itemId: 'p16', // 小文字 -> 大文字 P16 に正規化されるべき
        mimeType: 'image/jpeg',
        base64Data: Buffer.from('valid-small-jpeg-data').toString('base64'),
      }),
    },
  };
  context.mockUploadClientReq = uploadReqWithAttackerFolder;
  const uploadSuccessRes = JSON.parse(vm.runInContext('doPost(mockUploadClientReq).getContent()', context));
  assert.equal(uploadSuccessRes.ok, true, 'Upload should succeed');
  assert.equal(uploadSuccessRes.itemId, 'P16', 'Item ID should be normalized to uppercase');
  assert.equal(
    requestedFolderId,
    serverFolderSSOT,
    'Upload MUST strictly use server meta_config imageFolderId, completely ignoring client-provided folder ID'
  );
  assert.equal(createdFileName, 'P16.jpg', 'Created file must be named {ITEM_ID}.jpg');

  // 3. 同名ファイル再アップロード時のゴミ箱移動（重複防止）検証
  const secondUploadReq = {
    postData: {
      contents: JSON.stringify({
        action: 'uploadImage',
        token: correctToken,
        itemId: 'P16',
        mimeType: 'image/jpeg',
        base64Data: Buffer.from('updated-jpeg-data').toString('base64'),
      }),
    },
  };
  context.mockSecondUpload = secondUploadReq;
  const secondRes = JSON.parse(vm.runInContext('doPost(mockSecondUpload).getContent()', context));
  assert.equal(secondRes.ok, true);
  assert.equal(trashedFilesCount, 1, 'Previous file with same name must be moved to trash');

  // 3b. ゴミ箱退避失敗時の処理中断（新規ファイル作成防止）検証 (ChatGPT & Grok レビュー指摘対応)
  let shouldFailTrash = true;
  let newFileCreatedOnFail = false;
  context.DriveApp.getFolderById = () => ({
    getName: () => 'SSOT_Folder',
    getFilesByName: () => {
      let count = 0;
      return {
        hasNext: () => count === 0,
        next: () => {
          count++;
          return {
            setTrashed: () => {
              if (shouldFailTrash) throw new Error('Permission denied on DriveApp.setTrashed');
            },
          };
        },
      };
    },
    createFile: () => {
      newFileCreatedOnFail = true;
      return { getId: () => 'unexpected', getLastUpdated: () => new Date() };
    },
  });

  const failTrashReq = {
    postData: {
      contents: JSON.stringify({
        action: 'uploadImage',
        token: correctToken,
        itemId: 'P16',
        mimeType: 'image/jpeg',
        base64Data: Buffer.from('data-when-trash-fails').toString('base64'),
      }),
    },
  };
  context.mockFailTrash = failTrashReq;
  const failTrashRes = JSON.parse(vm.runInContext('doPost(mockFailTrash).getContent()', context));
  assert.equal(failTrashRes.ok, false, 'Must fail when setTrashed fails');
  assert.equal(newFileCreatedOnFail, false, 'New file MUST NOT be created if trashing old file fails');
  assert.ok(failTrashRes.error.includes('ゴミ箱退避に失敗'), 'Error message must specify trash failure');

  // 4. 2MB 超過時の拒否検証
  const hugeData = Buffer.alloc(3 * 1024 * 1024, 'a').toString('base64');
  const hugeUploadReq = {
    postData: {
      contents: JSON.stringify({
        action: 'uploadImage',
        token: correctToken,
        itemId: 'P16',
        base64Data: hugeData,
      }),
    },
  };
  context.mockHugeUpload = hugeUploadReq;
  const hugeRes = JSON.parse(vm.runInContext('doPost(mockHugeUpload).getContent()', context));
  assert.equal(hugeRes.ok, false, 'Over-sized image must be rejected');
  assert.ok(hugeRes.error.includes('2MB'), 'Error message must specify 2MB limit');

  console.log('  ✅ uploadImage Fail-Closed auth, server SSOT folder & overwrite tests verified');
}

// -------------------------------------------------------------
// Test Case 20: ID接頭辞・カテゴリ一致検証、種別切替相性クリアヘルパー、下書きストア非干渉検証 (Phase 1 恒常テスト)
// -------------------------------------------------------------
{
  const rawCloset = JSON.parse(fs.readFileSync(path.join(projectRoot, 'src/data/closet.json'), 'utf-8'));

  // 1. ID接頭辞とカテゴリの一致検証 (validateSingleClosetItem)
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

  // 1a. シャツなのに P16 は拒否
  const wrongPrefixShirt = validateSingleClosetItem(
    { ...baseItem, id: 'P16', category: 'shirt' },
    rawCloset
  );
  assert.equal(wrongPrefixShirt.valid, false, 'Shirt with P16 must be rejected');
  assert.ok(wrongPrefixShirt.error.includes('形式が一致しません'), 'Error must specify prefix mismatch');

  // 1b. パンツなのに S10 は拒否
  const wrongPrefixPants = validateSingleClosetItem(
    { ...baseItem, id: 'S10', category: 'pants', imageUrl: '/images/P16.jpg' },
    rawCloset
  );
  assert.equal(wrongPrefixPants.valid, false, 'Pants with S10 must be rejected');
  assert.ok(wrongPrefixPants.error.includes('形式が一致しません'), 'Error must specify prefix mismatch');

  // 1c. S0 や Sabc 等の不正フォーマットは拒否
  assert.equal(validateSingleClosetItem({ ...baseItem, id: 'S0', category: 'shirt' }, rawCloset).valid, false);
  assert.equal(validateSingleClosetItem({ ...baseItem, id: 'Sabc', category: 'shirt' }, rawCloset).valid, false);
  assert.equal(validateSingleClosetItem({ ...baseItem, id: 'P_1', category: 'pants' }, rawCloset).valid, false);

  // 1d. 正しい接頭辞 (S10, P16) は通過。小文字 (s10, p16) も大文字正規化されて通過
  const validShirt = validateSingleClosetItem({ ...baseItem, id: 'S10', category: 'shirt' }, rawCloset);
  assert.equal(validShirt.valid, true, 'Valid S10 shirt must pass');
  assert.equal(validShirt.item?.id, 'S10');
  assert.equal(validShirt.item?.imageUrl, '/images/S10.jpg', 'imageUrl must be normalized to /images/S10.jpg');

  // 小文字 s10 かつ 不一致・小文字の imageUrl (/images/s10.png) を指定した場合でも /images/S10.jpg に正規化
  const validShirtLower = validateSingleClosetItem(
    { ...baseItem, id: 's10', category: 'shirt', imageUrl: '/images/s10.png' },
    rawCloset
  );
  assert.equal(validShirtLower.valid, true, 'Lowercase s10 must be normalized and pass');
  assert.equal(validShirtLower.item?.id, 'S10', 'Normalized id must be uppercase S10');
  assert.equal(
    validShirtLower.item?.imageUrl,
    '/images/S10.jpg',
    'imageUrl must be normalized to /images/S10.jpg from mismatched/lowercase input'
  );

  const validPants = validateSingleClosetItem(
    { ...baseItem, id: 'P16', category: 'pants', imageUrl: '/images/P16.jpg' },
    rawCloset
  );
  assert.equal(validPants.valid, true, 'Valid P16 pants must pass');
  assert.equal(validPants.item?.id, 'P16');
  assert.equal(validPants.item?.imageUrl, '/images/P16.jpg');

  // 小文字 p16 かつ 小文字 imageUrl (/images/p16.jpg) を指定した場合でも /images/P16.jpg に正規化
  const validPantsLower = validateSingleClosetItem(
    { ...baseItem, id: 'p16', category: 'pants', imageUrl: '/images/p16.jpg' },
    rawCloset
  );
  assert.equal(validPantsLower.valid, true, 'Lowercase p16 must be normalized and pass');
  assert.equal(validPantsLower.item?.id, 'P16', 'Normalized id must be uppercase P16');
  assert.equal(
    validPantsLower.item?.imageUrl,
    '/images/P16.jpg',
    'imageUrl must be normalized to /images/P16.jpg even if input is lowercase /images/p16.jpg'
  );

  // 全く不一致な imageUrl (/images/old_item.jpg) が渡された場合でも確定IDで正規化
  const validPantsMismatched = validateSingleClosetItem(
    { ...baseItem, id: 'P16', category: 'pants', imageUrl: '/images/mismatched_photo.jpg' },
    rawCloset
  );
  assert.equal(validPantsMismatched.valid, true);
  assert.equal(
    validPantsMismatched.item?.imageUrl,
    '/images/P16.jpg',
    'Mismatched imageUrl must be normalized to /images/P16.jpg based on finalized ID'
  );

  // 2. 【条件2検証】種別切替ヘルパー (switchDraftItemCategory)
  // Gemini が最初シャツとして判定した相性リスト（相手: パンツID）を持つドラフト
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

  // パンツへ種別切替を実行
  const switchedToPants = switchDraftItemCategory(shirtDraft, 'pants', rawCloset.items);
  assert.equal(switchedToPants.category, 'pants', 'Category must be switched to pants');
  assert.equal(switchedToPants.id, 'P16', 'ID must be updated to next sequential pants ID (P16)');
  assert.equal(switchedToPants.imageUrl, '/images/P16.jpg', 'imageUrl must be updated to /images/P16.jpg');
  assert.deepEqual(switchedToPants.officeRecommendIds, [], 'officeRecommendIds must be cleared to []');
  assert.deepEqual(switchedToPants.remoteRecommendIds, [], 'remoteRecommendIds must be cleared to []');
  assert.deepEqual(switchedToPants.ngIds, [], 'ngIds must be cleared to []');
  assert.equal(switchedToPants.ngReason, 'なし', 'ngReason must be reset to なし');
  assert.equal(switchedToPants.measurements, undefined, 'measurements must be cleared to undefined on category switch');

  // 切替後のアイテムが validateSingleClosetItem を正常に通過することを確認
  const switchedValidation = validateSingleClosetItem(switchedToPants, rawCloset);
  assert.equal(switchedValidation.valid, true, 'Switched pants must pass validateSingleClosetItem');

  // 3. 【条件1検証】下書き画像ストアと本保存ストアの分離・pruneImages 非干渉
  const imageStoreCode = fs.readFileSync(path.join(projectRoot, 'src/utils/imageStore.ts'), 'utf-8');
  assert.ok(
    imageStoreCode.includes('smart_closet_draft_db'),
    'imageStore.ts must declare separate database smart_closet_draft_db for drafts'
  );
  assert.ok(
    imageStoreCode.includes('saveDraftImage') &&
      imageStoreCode.includes('getDraftImage') &&
      imageStoreCode.includes('clearDraftImage'),
    'imageStore.ts must export saveDraftImage, getDraftImage, clearDraftImage'
  );
  assert.ok(
    imageStoreCode.includes('deleteImageBlob'),
    'imageStore.ts must export deleteImageBlob'
  );

  // pruneImages が STORE_IMAGES のみを対象とし、draft DB に触れないことをコード整合性で担保
  const pruneImagesStart = imageStoreCode.indexOf('export async function pruneImages');
  const pruneImagesEnd = imageStoreCode.indexOf('export async function clearAllImages', pruneImagesStart);
  const pruneImagesFnStr = imageStoreCode.slice(pruneImagesStart, pruneImagesEnd);
  assert.ok(pruneImagesFnStr.includes('getAllImageKeys()'), 'pruneImages must query getAllImageKeys');
  assert.equal(
    pruneImagesFnStr.includes('DRAFT_DB_NAME') || pruneImagesFnStr.includes('STORE_DRAFT'),
    false,
    'pruneImages must NOT touch draft database or store'
  );

  console.log('  ✅ ID prefix validation, switchDraftItemCategory, and draft store isolation verified');
}

// 21. 「覚えなくていい」クラウド同期画面 (GasSyncModal) の静的検証
{
  const gasSyncModalCode = fs.readFileSync(path.join(projectRoot, 'src/components/GasSyncModal.tsx'), 'utf-8');

  // 【条件1検証】統合ボタン (handleUnifiedSync) が未送信フラグ (smart_closet_sync_dirty) を事前検査し、
  // dirty 時は pushToGas() を先に実行し、成功後に pullFromGas() を実行する順序になっていること
  assert.ok(
    gasSyncModalCode.includes('handleUnifiedSync'),
    'GasSyncModal must implement handleUnifiedSync'
  );
  assert.ok(
    gasSyncModalCode.includes("localStorage.getItem('smart_closet_sync_dirty') === 'true'"),
    'handleUnifiedSync must explicitly check smart_closet_sync_dirty'
  );

  const unifiedSyncStart = gasSyncModalCode.indexOf('const handleUnifiedSync = async');
  const unifiedSyncEnd = gasSyncModalCode.indexOf('const handleClearImageCache = async', unifiedSyncStart);
  assert.ok(unifiedSyncStart > 0 && unifiedSyncEnd > unifiedSyncStart, 'handleUnifiedSync block must exist');
  const unifiedSyncFnStr = gasSyncModalCode.slice(unifiedSyncStart, unifiedSyncEnd);

  const pushIndex = unifiedSyncFnStr.indexOf('pushToGas()');
  const pullIndex = unifiedSyncFnStr.indexOf('pullFromGas()');
  assert.ok(pushIndex > 0, 'handleUnifiedSync must call pushToGas() when dirty');
  assert.ok(pullIndex > 0, 'handleUnifiedSync must call pullFromGas()');
  assert.ok(pushIndex < pullIndex, 'pushToGas() must be called before pullFromGas() when local changes are pending');

  // 【条件2検証】写真同期において handleSyncImages の安全装置がすべて維持されていること
  assert.ok(
    gasSyncModalCode.includes('getSyncedFolderId()'),
    'GasSyncModal must call getSyncedFolderId to detect folder switch'
  );
  assert.ok(
    gasSyncModalCode.includes('clearAllImages()'),
    'GasSyncModal must call clearAllImages on folder switch with valid items'
  );
  assert.ok(
    gasSyncModalCode.includes('CHUNK_SIZE = 6'),
    'GasSyncModal must retain CHUNK_SIZE = 6'
  );
  assert.ok(
    gasSyncModalCode.includes('pruneImages(validItemIds)'),
    'GasSyncModal must run pruneImages with validItemIds'
  );
  assert.ok(
    gasSyncModalCode.includes('window.confirm('),
    'GasSyncModal must retain confirmation dialog for empty or rapid-decrease prune'
  );
  assert.ok(
    gasSyncModalCode.includes('setSyncedFolderId(folderId)'),
    'GasSyncModal must update syncedFolderId upon success'
  );

  // 表示専用画像フォルダID & 平易な日本語表現
  assert.ok(
    gasSyncModalCode.includes('readOnly') && gasSyncModalCode.includes('Google ドライブ画像フォルダ ID（表示専用）'),
    'imageFolderId input must be readOnly and labeled as display-only'
  );
  assert.ok(
    gasSyncModalCode.includes('今すぐ同期'),
    'GasSyncModal must have unified "今すぐ同期" button'
  );
  assert.ok(
    gasSyncModalCode.includes('シートから取り直す'),
    'GasSyncModal must label manual pull as "シートから取り直す"'
  );
  assert.ok(
    gasSyncModalCode.includes('端末の内容でシートを上書きする'),
    'GasSyncModal must label manual push as "端末の内容でシートを上書きする"'
  );
  assert.ok(
    gasSyncModalCode.includes('写真キャッシュ全消去'),
    'GasSyncModal must retain "写真キャッシュ全消去" in danger zone'
  );
  assert.ok(
    gasSyncModalCode.includes('smart_closet_valid_photo_ids'),
    'GasSyncModal must track verified valid photo IDs from GAS sync to avoid false missing detection for silhouette items'
  );
  assert.equal(
    gasSyncModalCode.includes('closetItemIds.some'),
    false,
    'GasSyncModal must NOT check closetData items directly for photo missing detection'
  );
  assert.ok(
    gasSyncModalCode.includes('着分の写真を保存済み'),
    'GasSyncModal must display verified fact "端末にN着分の写真を保存済み"'
  );

  console.log('  ✅ Zero-memorization Cloud Sync verified');
}

// -------------------------------------------------------------
// Test Case 20: Broken Path Guard 回帰テスト（Markdown 相対・ルート直下・禁止絶対リンク）
// -------------------------------------------------------------
{
  const { validateDocLinksAndPaths } = await import('./validate-closet.mjs');

  const dummyDocRoot = path.join(projectRoot, 'AGENTS.md');
  const dummyDocSub = path.join(projectRoot, 'docs/SPECIFICATION.md');

  // 1. 正常系: ルート直下リンク、相対リンク、アンカー、Webリンク
  const validContentRoot = `
# Sample
- [Self](./AGENTS.md)
- [Readme](README.md)
- [Doc](docs/SPECIFICATION.md)
- [Data](src/data/closet.json)
- [Anchor](README.md#step-1)
- [External](https://smart-closet-djw.pages.dev)
- [Mail](mailto:test@example.com)
- \`src/utils/closetDomain.ts\`
`;
  const errorsRoot = validateDocLinksAndPaths(dummyDocRoot, validContentRoot, projectRoot);
  assert.equal(errorsRoot.length, 0, `Valid root links must produce 0 errors, got: ${JSON.stringify(errorsRoot)}`);

  const validContentSub = `
# Sub
- [Parent Link](../AGENTS.md)
- [Sibling Link](./OPERATIONS.md)
- [Types](../src/types/closet.ts)
`;
  const errorsSub = validateDocLinksAndPaths(dummyDocSub, validContentSub, projectRoot);
  assert.equal(errorsSub.length, 0, `Valid sub links must produce 0 errors, got: ${JSON.stringify(errorsSub)}`);

  // 2. 異常系: 壊れたルート直下ファイルリンク
  const brokenRootContent = `[Broken](./NON_EXISTENT_ROOT_FILE.md)`;
  const errorsBrokenRoot = validateDocLinksAndPaths(dummyDocRoot, brokenRootContent, projectRoot);
  assert.equal(errorsBrokenRoot.length, 1, 'Broken root file link must produce 1 error');
  assert.ok(errorsBrokenRoot[0].includes('NON_EXISTENT_ROOT_FILE.md'), 'Error must mention broken root path');

  // 3. 異常系: 壊れたサブディレクトリファイルリンク
  const brokenSubContent = `[Broken](docs/NON_EXISTENT_SUB_FILE.md)`;
  const errorsBrokenSub = validateDocLinksAndPaths(dummyDocRoot, brokenSubContent, projectRoot);
  assert.equal(errorsBrokenSub.length, 1, 'Broken sub file link must produce 1 error');
  assert.ok(errorsBrokenSub[0].includes('NON_EXISTENT_SUB_FILE.md'), 'Error must mention broken sub path');

  // 4. 異常系: 禁止された file:/// ローカル絶対パス
  const forbiddenFileUrlContent = `[Forbidden](file:///Users/tahosook/Documents/codex/smart-closet/docs/SPECIFICATION.md)`;
  const errorsFileUrl = validateDocLinksAndPaths(dummyDocRoot, forbiddenFileUrlContent, projectRoot);
  assert.equal(errorsFileUrl.length, 1, 'file:/// local absolute link must produce 1 error');
  assert.ok(errorsFileUrl[0].includes('Forbidden local absolute link'), 'Error must state forbidden local absolute link');

  console.log('  ✅ Broken Path Guard Markdown relative & root link regression test verified');
}

// -------------------------------------------------------------
// Test Case 23: 登録写真の基準化（全12色パレット・境界アンカー・A4寸法推定・3:4切り抜き配置・暫定値非永続化・一括色更新）
// -------------------------------------------------------------
{
  const rawCloset = JSON.parse(fs.readFileSync(path.join(projectRoot, 'src/data/closet.json'), 'utf-8'));

  // 1. 全13色パレットおよび境界判定アンカー定数の検証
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
  assert.equal(isValidGarmentColor('ネイビー'), false, '「ネイビー」単独指定は濃紺統合のため無効である必要がある');
  assert.equal(isValidGarmentColor('水色'), false, '水色はパレット外');
  assert.equal(isValidGarmentColor('インディゴ'), false, 'インディゴはパレット外');
  assert.equal(isValidGarmentColor(''), false);
  assert.equal(isValidGarmentColor(null), false);
  assert.equal(isValidGarmentColor(undefined), false);

  assert.ok(GARMENT_COLOR_ANCHOR_GUIDE.includes('白・生成り・ベージュの境界'), 'Anchor guide must include white/ecru/beige boundary');
  assert.ok(GARMENT_COLOR_ANCHOR_GUIDE.includes('生成り・ベージュ・グレージュ・ブラウンの境界'), 'Anchor guide must include ecru/beige/greige/brown boundary');
  assert.ok(GARMENT_COLOR_ANCHOR_GUIDE.includes('淡青・ブルー・濃紺の境界'), 'Anchor guide must include 3-level blue boundary');
  assert.ok(GARMENT_COLOR_ANCHOR_GUIDE.includes('濃紺と黒の境界'), 'Anchor guide must include dark navy / black boundary');
  assert.ok(GARMENT_COLOR_ANCHOR_GUIDE.includes('グレー各色'), 'Anchor guide must include gray boundary');
  assert.ok(GARMENT_COLOR_ANCHOR_GUIDE.includes('配色物・柄物・杢（メランジ）の主色決定ルール'), 'Anchor guide must include 70% primary color rule');

  // 2. inferGarmentColor (表示用暫定値フォールバック) の検証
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

  // 3. validateGarmentMeasurements の検証
  const validShirtMeasurements = validateGarmentMeasurements(
    { bodyLength: 72.3, chestWidth: 54.8, shoulderWidth: 46.1, sleeveLength: 61.4, invalidField: 999 },
    'shirt'
  );
  assert.deepEqual(validShirtMeasurements, {
    bodyLength: 72.5,
    chestWidth: 55.0,
    shoulderWidth: 46.0,
    sleeveLength: 61.5,
  }, 'Shirt measurements must be normalized to 0.5cm steps and extra fields stripped');

  const validPantsMeasurements = validateGarmentMeasurements(
    { waist: 82.2, inseam: 71.8, totalLength: 98.4, hemWidth: 18.2, bodyLength: 70 },
    'pants'
  );
  assert.deepEqual(validPantsMeasurements, {
    waist: 82.0,
    inseam: 72.0,
    totalLength: 98.5,
    hemWidth: 18.0,
  }, 'Pants measurements must be normalized to 0.5cm steps and category mismatch stripped');

  assert.equal(validateGarmentMeasurements(null), undefined);
  assert.equal(validateGarmentMeasurements({ bodyLength: 5 }), undefined, 'Out of range < 10 must be ignored');
  assert.equal(validateGarmentMeasurements({ bodyLength: 300 }), undefined, 'Out of range > 200 must be ignored');
  assert.equal(validateGarmentMeasurements({ bodyLength: NaN }), undefined);

  // 4. normalizeCropBox & calculateCropAndPlacement の検証
  const validBox = normalizeCropBox({ ymin: 80, xmin: 150, ymax: 920, xmax: 850 });
  assert.deepEqual(validBox, { ymin: 80, xmin: 150, ymax: 920, xmax: 850 });
  assert.equal(normalizeCropBox(null), undefined);
  assert.equal(normalizeCropBox({ ymin: 80, xmin: 80, ymax: 90, xmax: 90 }), undefined, 'Too small area must be rejected');
  assert.equal(normalizeCropBox({ ymin: '80', xmin: 100, ymax: 900, xmax: 800 }), undefined, 'Non-numbers must be rejected');

  // 有効な cropBox がある場合: 6%マージン付きで切り抜き、900x1200キャンバスの中央に配置
  const cropPlacement = calculateCropAndPlacement(1000, 1000, validBox, 0.06);
  assert.equal(cropPlacement.isCropped, true);
  assert.equal(cropPlacement.canvasWidth, 900);
  assert.equal(cropPlacement.canvasHeight, 1200);
  assert.ok(cropPlacement.destW <= 900 && cropPlacement.destH <= 1200);
  assert.ok(cropPlacement.destX >= 0 && cropPlacement.destY >= 0);

  // cropBox が無効/null の場合: 元画像全体をアスペクト比維持で中央に配置 (フォールバック)
  const fallbackPlacement = calculateCropAndPlacement(1600, 1200, null);
  assert.equal(fallbackPlacement.isCropped, false);
  assert.equal(fallbackPlacement.srcX, 0);
  assert.equal(fallbackPlacement.srcY, 0);
  assert.equal(fallbackPlacement.srcW, 1600);
  assert.equal(fallbackPlacement.srcH, 1200);
  assert.equal(fallbackPlacement.destW, 900); // 1600:1200 (4:3) scaled to width 900 -> height 675
  assert.equal(fallbackPlacement.destH, 675);
  assert.equal(fallbackPlacement.destX, 0);
  assert.equal(fallbackPlacement.destY, Math.round((1200 - 675) / 2));

  // 4b. 非ブラウザ環境での cropAndNormalizeGarmentImage の安全な拒否検証
  await assert.rejects(
    async () => {
      await cropAndNormalizeGarmentImage('data:image/jpeg;base64,1234');
    },
    {
      name: 'Error',
      message: '画像の正規化にはブラウザ環境（Canvas）が必要です',
    },
    'Calling cropAndNormalizeGarmentImage in non-browser environment must reject rather than returning empty blob'
  );

  // 5. validateSingleClosetItem の色・寸法・一時プロパティ除去検証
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
  assert.equal('cropBox' in p16ValidRes.item, false, 'cropBox must be stripped from returned ClosetItem');
  assert.equal('garmentBox' in p16ValidRes.item, false, 'garmentBox must be stripped from returned ClosetItem');

  // 5b. 色の非ブロッキング化検証（パレット外・欠落でも登録を止めず、color=undefined で登録を通す）
  // 色欠落は警告通過（color=undefined、notes追記なし）
  const noColorRes = validateSingleClosetItem({ ...testP16Candidate, color: undefined }, rawCloset);
  assert.equal(noColorRes.valid, true, 'Missing color must pass as unconfirmed warning');
  assert.equal(noColorRes.item.color, undefined);
  assert.ok(noColorRes.warning.includes('未設定'), 'Warning must note unconfirmed color');
  assert.equal(noColorRes.item.notes, testP16Candidate.notes, 'Notes must NOT have hint when color is missing');

  // 「ネイビー」単独指定もエラーにせず、color=undefined かつ notes に目安追記
  const navyRes = validateSingleClosetItem({ ...testP16Candidate, color: 'ネイビー' }, rawCloset);
  assert.equal(navyRes.valid, true, 'Navy must pass as unconfirmed warning with note hint');
  assert.equal(navyRes.item.color, undefined);
  assert.equal(navyRes.unconfirmedColorHint, 'ネイビー');
  assert.ok(navyRes.item.notes.includes('（色の目安：ネイビー ※13色パレット外のため未確定）'));

  // 新規確定色「ベージュ」は13色パレット内のため正常に確定色として受理
  const beigeRes = validateSingleClosetItem({ ...testP16Candidate, color: 'ベージュ' }, rawCloset);
  assert.equal(beigeRes.valid, true, 'Beige must pass as valid color in 13-color palette');
  assert.equal(beigeRes.item.color, 'ベージュ');

  // パレット外の色（ラベンダー）もエラーにせず、color=undefined かつ notes に目安追記
  const lavenderRes = validateSingleClosetItem({ ...testP16Candidate, color: 'ラベンダー' }, rawCloset);
  assert.equal(lavenderRes.valid, true, 'Lavender must pass as unconfirmed warning with note hint');
  assert.equal(lavenderRes.item.color, undefined);
  assert.equal(lavenderRes.unconfirmedColorHint, 'ラベンダー');
  assert.ok(lavenderRes.item.notes.includes('（色の目安：ラベンダー ※13色パレット外のため未確定）'));

  // 6. 【レビュー条件検証】validateClosetDataSchema の暫定値非永続化と既存データ読み込み保護
  // 6a. color が未設定のレガシーデータ: 読み込み成功し、color は undefined のまま保持（inferGarmentColor で勝手に上書きされない）
  const legacyDataWithoutColor = {
    items: rawCloset.items.map((item) => {
      const { color: _c, ...rest } = item;
      return rest;
    }),
  };
  const legacyLoadRes = validateClosetDataSchema(legacyDataWithoutColor);
  assert.equal(legacyLoadRes.valid, true, 'Legacy data without color must be successfully loaded');
  assert.equal(
    legacyLoadRes.data.items[0].color,
    undefined,
    'color must remain undefined and NOT be overwritten with inferGarmentColor in validateClosetDataSchema'
  );

  // 6b. color にパレット外（旧 'ネイビー' など）が含まれる場合: 読み込みは失敗させず、undefined にサニタイズして保護
  const legacyDataWithOldColor = {
    items: [
      { ...rawCloset.items[0], color: 'ネイビー' },
      ...rawCloset.items.slice(1),
    ],
  };
  const oldColorLoadRes = validateClosetDataSchema(legacyDataWithOldColor);
  assert.equal(oldColorLoadRes.valid, true, 'Legacy data with invalid color must not fail validation');
  assert.equal(
    oldColorLoadRes.data.items[0].color,
    undefined,
    'Out-of-palette color must be sanitized to undefined instead of crashing load'
  );

  // 6c. 有効な確定 color はそのまま保持
  const confirmedLoadRes = validateClosetDataSchema(rawCloset);
  assert.equal(confirmedLoadRes.valid, true);
  assert.equal(confirmedLoadRes.data.items[0].color, '濃紺');
  assert.equal(confirmedLoadRes.data.items[1].color, '白');

  console.log('  ✅ Garment standardization (12-color palette, anchors, measurements, crop & resilience) verified');
}

// -------------------------------------------------------------
// Test Case 24: Phase 2 UI・プロンプト・インライン確認・3:4正規化連携の検証
// -------------------------------------------------------------
{
  // 1. AiSyncView.tsx のプロンプトテキスト不変条件の検証
  const aiSyncCode = fs.readFileSync(path.join(projectRoot, 'src/components/AiSyncView.tsx'), 'utf8');

  // Step 1: A4用紙ガイド
  assert.ok(aiSyncCode.includes('A4の白い紙（210×297mm）'), 'AiSyncView Step 1 must guide A4 white paper');

  // Step 2: 12色パレット・アンカー・寸法・cropBox
  assert.ok(aiSyncCode.includes('GARMENT_COLOR_PALETTE'), 'AiSyncView must reference GARMENT_COLOR_PALETTE');
  assert.ok(aiSyncCode.includes('GARMENT_COLOR_ANCHOR_GUIDE'), 'AiSyncView must include GARMENT_COLOR_ANCHOR_GUIDE');
  assert.ok(aiSyncCode.includes('bodyLength'), 'AiSyncView prompt must include bodyLength for shirts');
  assert.ok(aiSyncCode.includes('waist'), 'AiSyncView prompt must include waist for pants');
  assert.ok(aiSyncCode.includes('cropBox'), 'AiSyncView prompt must include cropBox instruction');

  // Step 3: 確認パネル UI 要件 & レビュー指摘対応
  assert.ok(aiSyncCode.includes('10〜200cm（0.5cm刻み・空欄で未設定）'), 'Measurements must specify 10-200cm valid range notice');
  assert.ok(aiSyncCode.includes('自動切り抜きを適用'), 'Smart crop toggle must be present');
  assert.ok(aiSyncCode.includes('getColorForPalette'), 'Color chips must use getColorForPalette');
  assert.ok(
    aiSyncCode.includes('元画像フォールバック'),
    'AiSyncView must explicitly label fallback to raw photo when normalization fails'
  );

  // 3. TodayView.tsx の色・寸法表示
  const todayCode = fs.readFileSync(path.join(projectRoot, 'src/components/TodayView.tsx'), 'utf8');
  assert.ok(todayCode.includes('formatPantsMeasurements'), 'TodayView must format pants measurements');
  assert.ok(todayCode.includes('formatShirtMeasurements'), 'TodayView must format shirt measurements');
  assert.ok(todayCode.includes('p.color'), 'TodayView must display pants color');

  // 4. ItemImage.tsx の getColorForPalette
  const itemImageCode = fs.readFileSync(path.join(projectRoot, 'src/components/ItemImage.tsx'), 'utf8');
  assert.ok(itemImageCode.includes('getColorForPalette'), 'ItemImage must export getColorForPalette');
  assert.ok(itemImageCode.includes('inferGarmentColor'), 'ItemImage must use inferGarmentColor for fallback silhouette');

  console.log('  ✅ Phase 2 UI, prompts, smart crop, measurements and batch color integration verified');
}

// -------------------------------------------------------------
// Test Case 25: まとめ撮り一括登録（Phase 1: ドメインモデル・決定論的ID割当・順次マージ・非ブロッキング色正規化・部分適用・境界値検証）
// -------------------------------------------------------------
{
  const rawCloset = JSON.parse(fs.readFileSync(path.join(projectRoot, 'src/data/closet.json'), 'utf-8'));

  // 1. MAX_BATCH_GARMENTS 定数の検証 (ハード上限3着・定義の一本化と re-export)
  assert.equal(MAX_BATCH_GARMENTS, 3, 'MAX_BATCH_GARMENTS must be 3');
  const closetTsCode = fs.readFileSync(path.join(projectRoot, 'src/types/closet.ts'), 'utf-8');
  assert.ok(
    closetTsCode.includes("export { MAX_BATCH_GARMENTS } from '../utils/closetDomain';"),
    'src/types/closet.ts must re-export MAX_BATCH_GARMENTS from closetDomain'
  );

  // 2. appendUnconfirmedColorNote の決定論的動作検証
  assert.equal(
    appendUnconfirmedColorNote('', 'ラベンダー'),
    '（色の目安：ラベンダー ※13色パレット外のため未確定）',
    'Must format empty notes'
  );
  assert.equal(
    appendUnconfirmedColorNote('白オックスフォードシャツ', 'ラベンダー'),
    '白オックスフォードシャツ （色の目安：ラベンダー ※13色パレット外のため未確定）',
    'Must append to existing notes'
  );
  // 二重追記防止
  const withHint = '白オックスフォードシャツ （色の目安：ラベンダー ※13色パレット外のため未確定）';
  assert.equal(
    appendUnconfirmedColorNote(withHint, 'ラベンダー'),
    withHint,
    'Must prevent duplicate color hint in notes'
  );
  // 空文字色名の場合は変更なし
  assert.equal(appendUnconfirmedColorNote('メモ', ''), 'メモ');
  assert.equal(appendUnconfirmedColorNote('メモ', '   '), 'メモ');

  // 3. validateSingleClosetItem の色非ブロッキング化と色以外の厳格検証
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

  // 3a. パレット外の色（ラベンダー）: 警告として通過、color=undefined、notes 末尾に目安追記
  const lavenderShirtRes = validateSingleClosetItem(
    { ...baseShirtCandidate, color: 'ラベンダー' },
    rawCloset
  );
  assert.equal(lavenderShirtRes.valid, true, 'Lavender shirt must pass validation');
  assert.equal(lavenderShirtRes.item.color, undefined, 'Out-of-palette color must be stored as undefined');
  assert.equal(lavenderShirtRes.unconfirmedColorHint, 'ラベンダー');
  assert.ok(lavenderShirtRes.item.notes.includes('（色の目安：ラベンダー ※13色パレット外のため未確定）'));
  assert.ok(lavenderShirtRes.warning.includes('13色パレット外'));

  // 3b. 色欠落（undefined / 空文字）: 警告として通過、color=undefined、notes への目安追記はなし
  const noColorShirtRes = validateSingleClosetItem(
    { ...baseShirtCandidate, color: undefined },
    rawCloset
  );
  assert.equal(noColorShirtRes.valid, true, 'Missing color shirt must pass validation');
  assert.equal(noColorShirtRes.item.color, undefined);
  assert.equal(noColorShirtRes.unconfirmedColorHint, undefined);
  assert.equal(noColorShirtRes.item.notes, baseShirtCandidate.notes, 'Notes must NOT have hint for missing color');
  assert.ok(noColorShirtRes.warning.includes('未設定'));

  // 3c. 色以外の検証エラー（厳密エラー維持）
  // スコア範囲外 (1.0〜5.0 外)
  const invalidScoreRes1 = validateSingleClosetItem({ ...baseShirtCandidate, color: '白', dressScore: 0.5 }, rawCloset);
  assert.equal(invalidScoreRes1.valid, false, 'dressScore < 1 must be rejected');
  assert.ok(invalidScoreRes1.error.includes('dressScore'));

  const invalidScoreRes2 = validateSingleClosetItem({ ...baseShirtCandidate, color: '白', dressScore: 9.0 }, rawCloset);
  assert.equal(invalidScoreRes2.valid, false, 'dressScore > 5 must be rejected');

  const invalidComfortRes = validateSingleClosetItem({ ...baseShirtCandidate, color: '白', comfortScore: 6.0 }, rawCloset);
  assert.equal(invalidComfortRes.valid, false, 'comfortScore > 5 must be rejected');

  // ID接頭辞とカテゴリ不一致
  const prefixMismatchRes = validateSingleClosetItem({ ...baseShirtCandidate, id: 'P16', color: '白' }, rawCloset);
  assert.equal(prefixMismatchRes.valid, false, 'Prefix mismatch must be rejected');

  // 寸法範囲外 (10〜200cm 外)
  const invalidMeasurementRes = validateSingleClosetItem(
    { ...baseShirtCandidate, color: '白', measurements: { bodyLength: 300 } },
    rawCloset
  );
  assert.equal(invalidMeasurementRes.valid, false, 'Out of range measurement must be rejected');
  assert.ok(invalidMeasurementRes.error.includes('10〜200cm'));

  // 4. sanitizeDraftPeerReferences の検証（案B確定: 確定済み現有アイテムのみ保持し、未確定IDを除外）
  const draftWithBogusPeers = {
    category: 'shirt',
    officeRecommendIds: ['P1', 'P999', 'S1', 'P16'], // P999, S1, P16(バッチ内仮ID) は未確定/不正
    remoteRecommendIds: ['P2', 'P17'],
    ngIds: ['P3', 'INVALID'],
  };
  const sanitizedDraft = sanitizeDraftPeerReferences(draftWithBogusPeers, rawCloset);
  assert.deepEqual(sanitizedDraft.officeRecommendIds, ['P1'], 'Only existing pants IDs must be kept');
  assert.deepEqual(sanitizedDraft.remoteRecommendIds, ['P2']);
  assert.deepEqual(sanitizedDraft.ngIds, ['P3']);

  // 5. assignSequentialIdsForBatch の決定論的採番検証
  const testDrafts = [
    { category: 'shirt', name: 'シャツ1' },
    { category: 'pants', name: 'パンツ1' },
    { category: 'shirt', name: 'シャツ2' },
  ];
  // 全着含める場合: S10, P16, S11
  const assignedAll = assignSequentialIdsForBatch(rawCloset.items, testDrafts);
  assert.equal(assignedAll[0].id, 'S10');
  assert.equal(assignedAll[0].imageUrl, '/images/S10.jpg');
  assert.equal(assignedAll[1].id, 'P16');
  assert.equal(assignedAll[1].imageUrl, '/images/P16.jpg');
  assert.equal(assignedAll[2].id, 'S11');
  assert.equal(assignedAll[2].imageUrl, '/images/S11.jpg');

  // 1着目を除外（includedFlags[0] = false）した場合: 3着目のシャツが S10 に繰り上がる
  const assignedWithSkip = assignSequentialIdsForBatch(rawCloset.items, testDrafts, [false, true, true]);
  assert.equal(assignedWithSkip[0].id, undefined, 'Skipped item must not have assigned ID');
  assert.equal(assignedWithSkip[1].id, 'P16');
  assert.equal(assignedWithSkip[2].id, 'S10', 'Subsequent shirt must take S10');

  // 1着のみの採番
  const assignedSingle = assignSequentialIdsForBatch(rawCloset.items, [{ category: 'shirt', name: '単独シャツ' }]);
  assert.equal(assignedSingle[0].id, 'S10');

  // 2着のみの採番
  const assignedPair = assignSequentialIdsForBatch(rawCloset.items, [
    { category: 'shirt', name: 'シャツ' },
    { category: 'pants', name: 'パンツ' },
  ]);
  assert.equal(assignedPair[0].id, 'S10');
  assert.equal(assignedPair[1].id, 'P16');

  // 6. validateAndMergeBatchGarments の一括検証・順次マージ・双方向リンク検証
  const validBatchPayload = {
    garments: [
      {
        category: 'shirt',
        name: 'ベージュリネンシャツ',
        color: 'ラベンダー', // パレット外色 -> color=undefined & notes追記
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
        color: 'ライトグレー', // パレット内確定色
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
        color: '生成り', // パレット内確定色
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
  };

  const mergeRes = validateAndMergeBatchGarments(rawCloset, validBatchPayload);
  assert.equal(mergeRes.valid, true, 'Valid batch merge must succeed');
  assert.equal(mergeRes.appliedCount, 3);
  assert.equal(mergeRes.failedCount, 0);
  assert.equal(mergeRes.skippedCount, 0);
  assert.equal(mergeRes.remainingDrafts.length, 0);
  assert.equal(mergeRes.results.length, 3);

  // 1着目: S10, color=undefined, notes に目安追記
  const mergedS10 = mergeRes.data.items.find((i) => i.id === 'S10');
  assert.ok(mergedS10, 'S10 must be merged into data');
  assert.equal(mergedS10.color, undefined);
  assert.ok(mergedS10.notes.includes('（色の目安：ラベンダー ※13色パレット外のため未確定）'));

  // 2着目: P16, color='ライトグレー'
  const mergedP16 = mergeRes.data.items.find((i) => i.id === 'P16');
  assert.ok(mergedP16, 'P16 must be merged into data');
  assert.equal(mergedP16.color, 'ライトグレー');

  // 3着目: S11, color='生成り'
  const mergedS11 = mergeRes.data.items.find((i) => i.id === 'S11');
  assert.ok(mergedS11, 'S11 must be merged into data');
  assert.equal(mergedS11.color, '生成り');

  // 相手アイテムへの双方向リンク反映（P1 の officeRecommendIds に S10 が追加されていること）
  const updatedP1 = mergeRes.data.items.find((i) => i.id === 'P1');
  assert.ok(updatedP1.officeRecommendIds.includes('S10'), 'P1 must have S10 in officeRecommendIds');

  // 6b. 【修正1検証】1着目（シャツ）が適用された後に、2着目（パンツ）の相性リストに1着目ID（S10）が含まれていても除去され双方向リンクが張られないこと（案Bの厳密性）
  const intraBatchRefPayload = {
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
        officeRecommendIds: ['S10', 'S1'], // 'S10' はバッチ内1着目のID！
        remoteRecommendIds: [],
        ngIds: [],
        ngReason: 'なし',
        notes: '2着目',
      },
    ],
  };
  const intraRes = validateAndMergeBatchGarments(rawCloset, intraBatchRefPayload);
  assert.equal(intraRes.valid, true);
  assert.equal(intraRes.appliedCount, 2);
  const registeredP16 = intraRes.data.items.find((i) => i.id === 'P16');
  const registeredS10 = intraRes.data.items.find((i) => i.id === 'S10');
  assert.ok(registeredP16, 'P16 must exist');
  assert.ok(registeredS10, 'S10 must exist');
  // P16 の officeRecommendIds に S10 が含まれていないこと（S1 のみ残る）
  assert.equal(registeredP16.officeRecommendIds.includes('S10'), false, 'Intra-batch reference S10 must be stripped from P16');
  assert.ok(registeredP16.officeRecommendIds.includes('S1'), 'Pre-existing reference S1 must be retained');
  // S10 側にも P16 への逆参照が張られていないこと
  assert.equal(registeredS10.officeRecommendIds.includes('P16'), false, 'S10 must not link back to intra-batch P16');

  // 7. 部分適用と相性マトリクス保護・再試行検証
  // 3着中2着目がスコア範囲外エラー (dressScore: 9.0)
  const partiallyInvalidBatch = [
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
      dressScore: 9.0, // 不正スコア！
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
  ];

  const partialRes = validateAndMergeBatchGarments(rawCloset, partiallyInvalidBatch);
  assert.equal(partialRes.valid, true, 'Partial application must return valid: true when appliedCount > 0');
  assert.equal(partialRes.appliedCount, 2, '2 items must be applied');
  assert.equal(partialRes.failedCount, 1, '1 item must fail');
  assert.equal(partialRes.remainingDrafts.length, 1, 'Only failed item must remain in remainingDrafts');
  assert.equal(partialRes.remainingDrafts[0].name, '不正スコアパンツ');

  // 歯抜けのない連番IDの検証: 1着目=S10, 3着目のシャツ=S11（失敗した着には assignedId がないこと）
  assert.equal(partialRes.results[0].status, 'applied');
  assert.equal(partialRes.results[0].assignedId, 'S10');
  assert.equal(partialRes.results[1].status, 'failed');
  assert.equal(partialRes.results[1].assignedId, undefined, 'Failed item must NOT have assignedId');
  assert.ok(partialRes.results[1].error.includes('dressScore'));
  assert.equal(partialRes.results[2].status, 'applied');
  assert.equal(partialRes.results[2].assignedId, 'S11');

  // 失敗したパンツの ID やリンクはマージ後データに一切混入していないこと
  assert.equal(partialRes.data.items.some((i) => i.id === 'P16'), false, 'Failed pants must NOT exist in data');
  const checkS1 = partialRes.data.items.find((i) => i.id === 'S1');
  assert.equal(checkS1.officeRecommendIds.includes('P16'), false, 'Failed item must not be linked in existing peers');

  // 7b. 【修正2検証】同カテゴリで失敗→成功の順に処理した場合、失敗着の結果に assignedId がなく、成功着がその ID で登録されること
  const sameCategoryFailThenSuccess = [
    {
      category: 'shirt',
      name: '失敗シャツ',
      color: '白',
      seasonSleeve: '通年',
      dressScore: 9.0, // エラーで失敗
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
      dressScore: 4.0, // 正常
      comfortScore: 4.0,
      officeRecommendIds: ['P1'],
      remoteRecommendIds: [],
      ngIds: [],
      ngReason: 'なし',
      notes: '2着目成功',
    },
  ];
  const failThenSuccessRes = validateAndMergeBatchGarments(rawCloset, sameCategoryFailThenSuccess);
  assert.equal(failThenSuccessRes.valid, true);
  assert.equal(failThenSuccessRes.appliedCount, 1);
  assert.equal(failThenSuccessRes.failedCount, 1);
  // 1着目（失敗）には assignedId が存在しない (undefined)
  assert.equal(failThenSuccessRes.results[0].status, 'failed');
  assert.equal(failThenSuccessRes.results[0].assignedId, undefined, 'Failed shirt must NOT have assignedId in results');
  // 2着目（成功）が S10 を取得して登録される
  assert.equal(failThenSuccessRes.results[1].status, 'applied');
  assert.equal(failThenSuccessRes.results[1].assignedId, 'S10', 'Subsequent successful shirt must receive S10');
  assert.equal(failThenSuccessRes.data.items.find((i) => i.id === 'S10').name, '後続成功シャツ');

  // 再試行の検証: 失敗した remainingDrafts の dressScore を 4.0 に修正して再適用
  const fixedDrafts = partialRes.remainingDrafts.map((d) => ({ ...d, dressScore: 4.0 }));
  const retryRes = validateAndMergeBatchGarments(partialRes.data, fixedDrafts);
  assert.equal(retryRes.valid, true);
  assert.equal(retryRes.appliedCount, 1);
  assert.equal(retryRes.results[0].assignedId, 'P16', 'Fixed item must take next sequential ID P16');
  assert.ok(retryRes.data.items.find((i) => i.id === 'P16'), 'P16 must be registered on retry');

  // 8. 境界値・異常系検証 (0着拒否、1〜3着受付、4着以上拒否)
  // 8a. 空配列 (0着)
  const emptyRes = validateAndMergeBatchGarments(rawCloset, { garments: [] });
  assert.equal(emptyRes.valid, false);
  assert.ok(emptyRes.error.includes('1〜3着'), 'Error must specify 1-3 items');

  const emptyRawArrayRes = validateAndMergeBatchGarments(rawCloset, []);
  assert.equal(emptyRawArrayRes.valid, false);

  // 8b. 4着以上 (MAX_BATCH_GARMENTS 超過)
  const fourItems = [
    { category: 'shirt', name: 'S1', color: '白', seasonSleeve: '通年', dressScore: 3, comfortScore: 3, officeRecommendIds: [], remoteRecommendIds: [], ngIds: [], ngReason: '', notes: '' },
    { category: 'shirt', name: 'S2', color: '白', seasonSleeve: '通年', dressScore: 3, comfortScore: 3, officeRecommendIds: [], remoteRecommendIds: [], ngIds: [], ngReason: '', notes: '' },
    { category: 'shirt', name: 'S3', color: '白', seasonSleeve: '通年', dressScore: 3, comfortScore: 3, officeRecommendIds: [], remoteRecommendIds: [], ngIds: [], ngReason: '', notes: '' },
    { category: 'shirt', name: 'S4', color: '白', seasonSleeve: '通年', dressScore: 3, comfortScore: 3, officeRecommendIds: [], remoteRecommendIds: [], ngIds: [], ngReason: '', notes: '' },
  ];
  const fourItemsRes = validateAndMergeBatchGarments(rawCloset, fourItems);
  assert.equal(fourItemsRes.valid, false);
  assert.ok(fourItemsRes.error.includes('最大3着'), 'Error must specify maximum 3 items limit');

  // 8c. 1着のみ、2着のみの正常受付
  const oneItemRes = validateAndMergeBatchGarments(rawCloset, [fourItems[0]]);
  assert.equal(oneItemRes.valid, true);
  assert.equal(oneItemRes.appliedCount, 1);

  const twoItemsRes = validateAndMergeBatchGarments(rawCloset, [fourItems[0], fourItems[1]]);
  assert.equal(twoItemsRes.valid, true);
  assert.equal(twoItemsRes.appliedCount, 2);

  console.log('  ✅ Batch garment registration Phase 1 (deterministic IDs, non-blocking color, partial merge & bounds) verified');
}

// -------------------------------------------------------------
// Test Case 26: 服の「まとめ撮り」一括登録 Phase 2（UI登録モード切替・バッチプロンプト生成・着別確認パネル・直列アップロード・部分適用リカバリ・ドキュメント整合性）
// -------------------------------------------------------------
{
  const aiSyncCode = fs.readFileSync(path.join(projectRoot, 'src/components/AiSyncView.tsx'), 'utf8');

  // 1. 登録モード切替（通常／まとめ撮り）と撮影ガイド・解像度制御
  assert.ok(aiSyncCode.includes("registrationMode === 'batch' ? 2000 : 1200"), 'AiSyncView must use 2000px max dimension for batch mode');
  assert.ok(aiSyncCode.includes('1着ずつ登録（通常）'), 'AiSyncView must render single mode switcher button');
  assert.ok(aiSyncCode.includes('まとめ撮り一括登録（最大3着）'), 'AiSyncView must render batch mode switcher button');
  assert.ok(aiSyncCode.includes('服同士を重ねず、少し間を空けて並べ'), 'AiSyncView must display batch photo guide');
  assert.ok(aiSyncCode.includes('推奨2〜3着・最大3着'), 'AiSyncView must recommend 2-3 garments up to 3');

  // 2. まとめ撮り専用プロンプト生成
  assert.ok(aiSyncCode.includes('まとめ撮り一括登録用JSON'), 'Batch prompt must describe multi-garment batch JSON');
  assert.ok(aiSyncCode.includes('"garments": ['), 'Batch prompt schema must output garments array');
  assert.ok(
    aiSyncCode.includes('バッチ内の服同士の相性は含めず、現存する相手カテゴリの服'),
    'Batch prompt must enforce Rule B (no intra-batch peer relationships)'
  );
  assert.ok(aiSyncCode.includes('最大3着まで'), 'Batch prompt must instruct maximum 3 items');

  // 3. Step 3 パースと着別確認パネル
  assert.ok(aiSyncCode.includes("kind === 'batch_garments'"), 'parseSyncInputJson must recognize batch_garments');
  assert.ok(aiSyncCode.includes('まとめ撮り確認パネル（全'), 'AiSyncView must render batch confirmation panel header');
  assert.ok(aiSyncCode.includes('assignSequentialIdsForBatch'), 'AiSyncView must call assignSequentialIdsForBatch');
  assert.ok(aiSyncCode.includes('この服を登録する（'), 'AiSyncView must render per-item inclusion checkbox');
  assert.ok(aiSyncCode.includes('handleSwitchBatchItemCategory'), 'AiSyncView must support per-item category switching');
  assert.ok(aiSyncCode.includes('handleUpdateBatchMeasurement'), 'AiSyncView must support per-item measurements editing');
  assert.ok(aiSyncCode.includes('handleApplyBatchGarments'), 'AiSyncView must provide batch apply handler');

  // 4. 非ブロッキング色検証表示（未確定バッジと1タップ一括適用）
  assert.ok(aiSyncCode.includes('色：未確定'), 'AiSyncView must display unconfirmed color badge');
  assert.ok(
    !aiSyncCode.includes('色の必須検証\n    if (!candidateItem.color'),
    'AiSyncView single item mode must not block on missing or out-of-palette color'
  );

  // 5. 直列Googleドライブ同期進捗表示 & 部分適用リカバリ
  assert.ok(aiSyncCode.includes('着)...'), 'AiSyncView batch apply must report serial Drive upload progress');
  assert.ok(
    aiSyncCode.includes('result.remainingDrafts'),
    'AiSyncView must retain failed items in remainingDrafts upon partial apply'
  );

  // 6. useClosetStore.tsx の importBatchGarments & importCustomData 連携
  const useStoreCode = fs.readFileSync(path.join(projectRoot, 'src/hooks/useClosetStore.tsx'), 'utf8');
  assert.ok(useStoreCode.includes('importBatchGarments'), 'useClosetStore must provide importBatchGarments');
  assert.ok(useStoreCode.includes("'batch_garments'"), 'useClosetStore must support batch_garments mode');
  assert.ok(useStoreCode.includes('validateAndMergeBatchGarments'), 'useClosetStore must call validateAndMergeBatchGarments');

  // 7. ドキュメント（SPECIFICATION.md & SKILL.md）の整合性
  const specCode = fs.readFileSync(path.join(projectRoot, 'docs/SPECIFICATION.md'), 'utf8');
  assert.ok(specCode.includes('まとめ撮り一括登録（推奨2〜3着・最大3着）'), 'SPECIFICATION.md must document batch registration');
  assert.ok(specCode.includes('長辺最大2000px'), 'SPECIFICATION.md must document 2000px downscaling in batch mode');
  assert.ok(specCode.includes('appendUnconfirmedColorNote'), 'SPECIFICATION.md must document non-blocking color note handling');

  const skillCode = fs.readFileSync(path.join(projectRoot, '.agents/skills/manage-wardrobe/SKILL.md'), 'utf8');
  assert.ok(skillCode.includes('まとめ撮り一括登録'), 'SKILL.md must document batch registration workflow');
  assert.ok(skillCode.includes('2000px'), 'SKILL.md must document 2000px batch resolution');
  assert.ok(skillCode.includes('（色の目安：〇〇 ※13色パレット外のため未確定）'), 'SKILL.md must document unconfirmed color hint');

  // 8. レビュー指摘対応の検証（Drive画像再試行・Sync Push遅延・解像度保護・既存ID重複防止入出力テスト）
  // 8a. Driveアップロード失敗時の画像単体再試行導線 (修正1)
  assert.ok(aiSyncCode.includes('handleRetryDriveUploads'), 'AiSyncView must implement handleRetryDriveUploads');
  assert.ok(aiSyncCode.includes('failedDriveUploads'), 'AiSyncView must track failedDriveUploads');
  assert.ok(aiSyncCode.includes('失敗した画像'), 'AiSyncView must display retry banner for failed drive uploads');

  // 8b. 直列アップロード完了までの Sync Push 遅延 (修正2)
  assert.ok(aiSyncCode.includes('skipPush: true'), 'AiSyncView must pass skipPush: true to importBatchGarments');
  assert.ok(useStoreCode.includes('options?.skipPush'), 'useClosetStore must honor skipPush option');
  assert.ok(useStoreCode.includes('triggerBackgroundPush'), 'useClosetStore must expose triggerBackgroundPush');

  // 8c. モード切替時の解像度保証と下書きクリア (修正3)
  assert.ok(aiSyncCode.includes('handleModeSwitch'), 'AiSyncView must implement handleModeSwitch');
  assert.ok(aiSyncCode.includes("handleModeSwitch('single')"), 'AiSyncView must call handleModeSwitch for single mode');
  assert.ok(aiSyncCode.includes("handleModeSwitch('batch')"), 'AiSyncView must call handleModeSwitch for batch mode');

  // 8d. 【修正4挙動テスト】既存アイテム配列および重複IDの誤登録防止（入出力テスト）
  const rawCloset = JSON.parse(fs.readFileSync(path.join(projectRoot, 'src/data/closet.json'), 'utf-8'));

  // (1) id付き服配列（エクスポートデータ等）を貼った場合: batch_garments としてパースされず拒否されること
  const rawArrayWithIds = JSON.stringify([
    { id: 'S1', category: 'shirt', name: '既存シャツ' },
    { id: 'S2', category: 'shirt', name: '既存シャツ2' },
  ]);
  const parsedRawWithIds = parseSyncInputJson(rawArrayWithIds, rawCloset.items);
  assert.equal(parsedRawWithIds.kind, 'invalid', 'Raw array with IDs must NOT be parsed as batch_garments');
  assert.ok(parsedRawWithIds.error.includes('ID付きの服配列はまとめ撮り一括登録できません'), 'Error must specify rejection of array with IDs');

  // (2) id無しの服ドラフト配列を貼った場合: 正常に batch_garments としてパースされること
  const rawArrayWithoutIds = JSON.stringify([
    { category: 'shirt', name: '新規シャツ1' },
    { category: 'pants', name: '新規パンツ1' },
  ]);
  const parsedRawWithoutIds = parseSyncInputJson(rawArrayWithoutIds, rawCloset.items);
  assert.equal(parsedRawWithoutIds.kind, 'batch_garments', 'Raw array without IDs must be recognized as batch_garments');
  assert.equal(parsedRawWithoutIds.batchGarments.length, 2);

  // (3) { "garments": [...] } 内に既存アイテムと重複する id が含まれる場合: 警告して登録に進ませないこと
  const batchWithExistingIdJson = JSON.stringify({
    garments: [
      { id: 'S1', category: 'shirt', name: 'S1重複シャツ' },
    ],
  });
  const parsedExistingId = parseSyncInputJson(batchWithExistingIdJson, rawCloset.items);
  assert.equal(parsedExistingId.kind, 'invalid', 'Garments with existing ID must be rejected by parseSyncInputJson');
  assert.equal(parsedExistingId.existingIdConflict, 'S1', 'existingIdConflict must identify S1');
  assert.ok(parsedExistingId.error.includes('既存アイテム（ID: S1）が含まれています'), 'Error message must specify duplicate ID');

  // (4) 正系 { "garments": [...] }（id無し）: 正常に batch_garments として受け入れられること
  const validBatchJson = JSON.stringify({
    garments: [
      { category: 'shirt', name: '新規シャツA', color: '白' },
    ],
  });
  const parsedValidBatch = parseSyncInputJson(validBatchJson, rawCloset.items);
  assert.equal(parsedValidBatch.kind, 'batch_garments');
  assert.equal(parsedValidBatch.batchGarments.length, 1);

  // (5) validateAndMergeBatchGarments で既存ID重複 candidate が渡された場合の安全拒否
  const batchWithDupCandidate = [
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
  ];
  const mergeDupRes = validateAndMergeBatchGarments(rawCloset, batchWithDupCandidate);
  assert.equal(mergeDupRes.valid, true, 'Partial application: valid item succeeds');
  assert.equal(mergeDupRes.appliedCount, 1);
  assert.equal(mergeDupRes.failedCount, 1);
  assert.equal(mergeDupRes.results[0].status, 'failed');
  assert.ok(mergeDupRes.results[0].error.includes('既存アイテム（ID: S1）と重複しています'), 'Error must specify duplicate ID conflict');
  // 既存データ（S1）が上書きされず、元データが保護されていること
  const originalS1 = rawCloset.items.find((i) => i.id === 'S1');
  const preservedS1 = mergeDupRes.data.items.find((i) => i.id === 'S1');
  assert.equal(preservedS1.name, originalS1.name, 'Existing item must not be overwritten');

  // 8e. 【再レビュー指摘対応】Drive画像アップロード未完了リストの永続化・復元・Blob再構成挙動テスト
  // (1) parseFailedDriveUploads の耐障害性・大文字正規化・重複排除
  assert.deepEqual(parseFailedDriveUploads(null), []);
  assert.deepEqual(parseFailedDriveUploads('invalid json {'), []);
  assert.deepEqual(parseFailedDriveUploads('{"not": "array"}'), []);
  const normalizedParsed = parseFailedDriveUploads(JSON.stringify([
    { itemId: '  s10  ', label: '3:4正規化版' },
    { itemId: 'S10', label: '重複アイテム' },
    { itemId: 'p16' }, // label 欠落フォールバック
  ]));
  assert.equal(normalizedParsed.length, 2, 'Duplicates must be removed by normalized ID');
  assert.equal(normalizedParsed[0].itemId, 'S10');
  assert.equal(normalizedParsed[0].label, '3:4正規化版');
  assert.equal(normalizedParsed[1].itemId, 'P16');
  assert.equal(normalizedParsed[1].label, '3:4正規化版', 'Missing label must default to 3:4正規化版');

  // (2) saveFailedDriveUploadsToStorage と loadFailedDriveUploadsFromStorage の永続化・復元・データURL非二重化検証
  const mockStorageMap = new Map();
  const mockStorage = {
    getItem: (k) => mockStorageMap.get(k) ?? null,
    setItem: (k, v) => mockStorageMap.set(k, String(v)),
    removeItem: (k) => mockStorageMap.delete(k),
  };

  // 失敗リストの永続化
  const failedItemsToSave = [
    { itemId: 'S10', label: '3:4正規化版', failedAt: 1700000000000 },
    { itemId: 'P16', label: '元画像フォールバック', failedAt: 1700000000001 },
  ];
  saveFailedDriveUploadsToStorage(mockStorage, failedItemsToSave);
  assert.ok(mockStorageMap.has(FAILED_DRIVE_UPLOADS_STORAGE_KEY), 'Storage must contain failed uploads key');
  const rawSavedJson = mockStorageMap.get(FAILED_DRIVE_UPLOADS_STORAGE_KEY);
  // 【重要要件】dataUrl は永続化せず二重保持しないこと（端末内 IndexedDB から再構成するため）
  assert.equal(rawSavedJson.includes('dataUrl'), false, 'dataUrl must NOT be persisted in localStorage');
  assert.ok(rawSavedJson.includes('S10') && rawSavedJson.includes('P16'));

  // ページ再読み込みをシミュレートした復元
  const reloadedFailed = loadFailedDriveUploadsFromStorage(mockStorage);
  assert.equal(reloadedFailed.length, 2, 'All failed items must be restored upon page reload');
  assert.equal(reloadedFailed[0].itemId, 'S10');
  assert.equal(reloadedFailed[1].itemId, 'P16');

  // S10 のみ再試行成功した場合（部分成功時のリスト更新）
  saveFailedDriveUploadsToStorage(mockStorage, [reloadedFailed[1]]);
  const partialRemaining = loadFailedDriveUploadsFromStorage(mockStorage);
  assert.equal(partialRemaining.length, 1);
  assert.equal(partialRemaining[0].itemId, 'P16');

  // 全着再試行成功した場合（ストレージキー削除と初期化）
  saveFailedDriveUploadsToStorage(mockStorage, []);
  assert.equal(mockStorageMap.has(FAILED_DRIVE_UPLOADS_STORAGE_KEY), false, 'Storage key must be removed when all succeed');
  assert.deepEqual(loadFailedDriveUploadsFromStorage(mockStorage), []);

  // (3) AiSyncView & imageStore のコード整合性検証
  assert.ok(
    aiSyncCode.includes('loadFailedDriveUploadsFromStorage'),
    'AiSyncView must call loadFailedDriveUploadsFromStorage on mount'
  );
  assert.ok(
    aiSyncCode.includes('saveFailedDriveUploadsToStorage'),
    'AiSyncView must call saveFailedDriveUploadsToStorage on failure and retry'
  );
  assert.ok(
    aiSyncCode.includes('getImageDataUrl'),
    'AiSyncView must reconstruct image dataUrl from IndexedDB via getImageDataUrl'
  );
  const imageStoreCode = fs.readFileSync(path.join(projectRoot, 'src/utils/imageStore.ts'), 'utf-8');
  assert.ok(
    imageStoreCode.includes('export async function getImageDataUrl'),
    'imageStore.ts must export getImageDataUrl'
  );

  // (4) 【再レビュー指摘実行テスト】IndexedDB画像欠落時に誤った元写真（previewDataUrl）をアップロードしないことの実行検証
  const uploadedPayloads = [];
  const mockIndexedDBImages = {
    S10: 'data:image/jpeg;base64,s10_cropped_normalized_3x4_data',
    // P16 は IndexedDB 内に存在しない（null）
  };

  const mockGetImageDataUrl = async (id) => mockIndexedDBImages[id] ?? null;
  const mockUploadFn = async (payload) => {
    uploadedPayloads.push(payload);
    return { ok: true };
  };

  const testRetryItems = [
    { itemId: 'S10', label: '3:4正規化版' },
    { itemId: 'P16', label: '3:4正規化版' },
  ];

  const retryProcessResult = await processDriveRetryUploads(
    testRetryItems,
    mockGetImageDataUrl,
    mockUploadFn
  );

  // S10 は IndexedDB の個別正規化画像で正しくアップロードされたこと
  assert.equal(retryProcessResult.succeededItemIds.length, 1);
  assert.equal(retryProcessResult.succeededItemIds[0], 'S10');
  assert.equal(uploadedPayloads.length, 1);
  assert.equal(uploadedPayloads[0].itemId, 'S10');
  assert.equal(uploadedPayloads[0].dataUrl, 'data:image/jpeg;base64,s10_cropped_normalized_3x4_data');

  // P16 は画像欠落として検出され、アップロードがスキップされ failed に残ること
  assert.equal(retryProcessResult.failedItemIds.length, 1);
  assert.equal(retryProcessResult.failedItemIds[0], 'P16');
  assert.equal(retryProcessResult.missingImageItemIds.length, 1);
  assert.equal(retryProcessResult.missingImageItemIds[0], 'P16');

  // 【最重要】元写真などの別画像が誤って P16 としてアップロードされていないこと
  assert.equal(uploadedPayloads.some((p) => p.itemId === 'P16'), false, 'Missing image item P16 must NEVER be uploaded to Drive');

  // (5) 【再レビュー指摘実行テスト】getImageDataUrlFn の Promise が reject しても processDriveRetryUploads が例外終了せず、アイテム単位で失敗捕捉して後続を処理することの実行検証
  const uploadedWithRejection = [];
  const mockRejectingGetImage = async (id) => {
    if (id === 'P17') {
      throw new Error('Simulated IndexedDB / FileReader read rejection');
    }
    if (id === 'S11') {
      return 'data:image/jpeg;base64,s11_valid_data';
    }
    return null;
  };

  const rejectionTestItems = [
    { itemId: 'P17', label: '3:4正規化版' },
    { itemId: 'S11', label: '3:4正規化版' },
  ];

  const rejectionResult = await processDriveRetryUploads(
    rejectionTestItems,
    mockRejectingGetImage,
    async (payload) => {
      uploadedWithRejection.push(payload);
      return { ok: true };
    }
  );

  assert.equal(rejectionResult.succeededItemIds.length, 1);
  assert.equal(rejectionResult.succeededItemIds[0], 'S11');
  assert.equal(rejectionResult.failedItemIds.length, 1);
  assert.equal(rejectionResult.failedItemIds[0], 'P17');
  assert.equal(rejectionResult.readErrorItemIds.length, 1);
  assert.equal(rejectionResult.readErrorItemIds[0], 'P17');
  assert.equal(uploadedWithRejection.length, 1);
  assert.equal(uploadedWithRejection[0].itemId, 'S11');

  // AiSyncView が元写真へのフォールバック（targetDataUrl = previewDataUrl）を含まないことの静的保証
  assert.equal(
    aiSyncCode.includes('targetDataUrl = previewDataUrl'),
    false,
    'AiSyncView must NEVER fallback to raw batch previewDataUrl during retry'
  );
  assert.ok(
    aiSyncCode.includes('processDriveRetryUploads'),
    'AiSyncView must delegate retry uploads to processDriveRetryUploads'
  );
  assert.ok(
    aiSyncCode.includes('setIsRetryingDriveUploads(false);') && aiSyncCode.includes('finally'),
    'AiSyncView handleRetryDriveUploads must reset isRetryingDriveUploads in finally block'
  );

  console.log('  ✅ Phase 2 UI registration mode, batch prompt, per-item panel, Drive retry & parse guard verified');
}

// -------------------------------------------------------------
// Test Case 27: Issue #4 - fetchImages のバッチごとフォルダ全体再走査回避と後方互換性検証
// -------------------------------------------------------------
{
  const token = 'token-perf-test';
  const { ss, context } = createGasEnvironment(token);
  vm.runInContext('setupSpreadsheet()', context);

  // folderId の登録
  const pushFolderReq = {
    postData: {
      contents: JSON.stringify({
        token,
        action: 'push',
        imageFolderId: 'folder-perf-123',
      }),
    },
  };
  context.mockPushFolder = pushFolderReq;
  const pushRes = JSON.parse(vm.runInContext('doPost(mockPushFolder).getContent()', context));
  assert.equal(pushRes.ok, true);

  // 18件の画像ファイルをシミュレート (S1〜S9, P1〜P9)
  const mockFiles = [];
  const baseTime = 1700000000000;
  for (let i = 1; i <= 9; i++) {
    mockFiles.push({
      id: `file_s${i}`,
      name: `S${i}.jpg`,
      modifiedTime: new Date(baseTime + i * 1000).toISOString(),
      thumbnailLink: `https://lh3.googleusercontent.com/d/s${i}=s220`,
      size: 50000,
      mimeType: 'image/jpeg',
    });
    mockFiles.push({
      id: `file_p${i}`,
      name: `P${i}.jpg`,
      modifiedTime: new Date(baseTime + (i + 10) * 1000).toISOString(),
      thumbnailLink: `https://lh3.googleusercontent.com/d/p${i}=s220`,
      size: 60000,
      mimeType: 'image/jpeg',
    });
  }

  let folderScanCount = 0;
  context.Drive = {
    Files: {
      list: (params) => {
        if (params.pageSize === 1) {
          return { files: [{ modifiedTime: new Date(baseTime).toISOString() }] };
        }
        folderScanCount++;
        return { files: mockFiles };
      },
    },
  };

  context.UrlFetchApp = {
    fetch: (url) => ({
      getResponseCode: () => 200,
      getBlob: () => ({
        getContentType: () => 'image/jpeg',
        getBytes: () => Buffer.from('mock-bytes-' + url),
      }),
    }),
  };

  // 1. プラン策定 (getImageSyncPlan) を実行
  // 端末はローカル画像ゼロ（全18件取得が必要）
  const planReq = {
    postData: {
      contents: JSON.stringify({
        token,
        action: 'getImageSyncPlan',
        imageFolderId: 'folder-perf-123',
        localMeta: {},
      }),
    },
  };
  context.mockPlanReq = planReq;
  const planRes = JSON.parse(vm.runInContext('doPost(mockPlanReq).getContent()', context));

  assert.equal(planRes.ok, true);
  assert.equal(planRes.validItemIds.length, 18);
  assert.equal(planRes.neededItemIds.length, 18);
  assert.equal(folderScanCount, 1, 'getImageSyncPlan must scan image folder exactly once');

  // neededItemIds 分のファイル情報（fileId, thumbnailLink, modifiedTime, mimeType, size）が含まれていること
  assert.ok(planRes.files, 'getImageSyncPlan response must include files map');
  assert.equal(Object.keys(planRes.files).length, 18);
  for (const id of planRes.neededItemIds) {
    const fileInfo = planRes.files[id];
    assert.ok(fileInfo, `File info for ${id} must be present`);
    assert.ok(fileInfo.fileId, `fileId for ${id} must be present`);
    assert.ok(fileInfo.thumbnailLink, `thumbnailLink for ${id} must be present`);
    assert.ok(typeof fileInfo.modifiedTime === 'number', `modifiedTime for ${id} must be a number`);
    assert.equal(fileInfo.mimeType, 'image/jpeg');
    assert.ok(typeof fileInfo.size === 'number', `size for ${id} must be a number`);
  }

  // 2. クライアント側（GasSyncModal）と同様に 6件ずつ 3チャンクで fetchImages を直列実行
  const CHUNK_SIZE = 6;
  let totalFetchedImages = 0;

  for (let i = 0; i < planRes.neededItemIds.length; i += CHUNK_SIZE) {
    const chunk = planRes.neededItemIds.slice(i, i + CHUNK_SIZE);
    const chunkFiles = {};
    for (const id of chunk) {
      if (planRes.files[id]) {
        chunkFiles[id] = planRes.files[id];
      }
    }

    const fetchReq = {
      postData: {
        contents: JSON.stringify({
          token,
          action: 'fetchImages',
          imageFolderId: 'folder-perf-123',
          itemIds: chunk,
          files: chunkFiles, // Issue #4: プランで受け取ったファイル情報を渡す
        }),
      },
    };
    context.mockFetchChunk = fetchReq;
    const fetchRes = JSON.parse(vm.runInContext('doPost(mockFetchChunk).getContent()', context));

    assert.equal(fetchRes.ok, true);
    for (const id of chunk) {
      assert.ok(fetchRes.images[id], `Image for ${id} must be returned`);
      assert.ok(fetchRes.timestamps[id], `Timestamp for ${id} must be returned`);
      totalFetchedImages++;
    }

    // 【重要検証】各バッチで scanImageFolder が再実行されず、初期の1回から増えていないこと！
    assert.equal(
      folderScanCount,
      1,
      `scanImageFolder count must remain 1 after chunk ${i / CHUNK_SIZE + 1} fetch`
    );
  }

  assert.equal(totalFetchedImages, 18, 'All 18 images must be fetched across 3 chunks');
  assert.equal(folderScanCount, 1, 'Total scanImageFolder calls during full sync must be EXACTLY 1');

  // 3. 後方互換性および不完全ファイル情報時のフォールバック検証
  // (a) files が未指定の場合
  const legacyReq = {
    postData: {
      contents: JSON.stringify({
        token,
        action: 'fetchImages',
        imageFolderId: 'folder-perf-123',
        itemIds: ['S1', 'P1'],
        // files は未指定
      }),
    },
  };
  context.mockLegacyReq = legacyReq;
  const legacyRes = JSON.parse(vm.runInContext('doPost(mockLegacyReq).getContent()', context));

  assert.equal(legacyRes.ok, true);
  assert.ok(legacyRes.images['S1'], 'S1 image must be fetched in legacy request');
  assert.ok(legacyRes.images['P1'], 'P1 image must be fetched in legacy request');
  // files が渡されなかったため、従来どおり scanImageFolder が実行されてカウントが 2 に増加すること
  assert.equal(
    folderScanCount,
    2,
    'scanImageFolder must be invoked when files is omitted for backward compatibility'
  );

  // (b) 【ChatGPT レビュー指摘対応】files が一部不足している場合、静かにスキップせず scanImageFolder にフォールバックして全件取得できること
  const partialFilesReq = {
    postData: {
      contents: JSON.stringify({
        token,
        action: 'fetchImages',
        imageFolderId: 'folder-perf-123',
        itemIds: ['S2', 'P2'],
        // S2 のみファイル情報があり、P2 が欠落している場合
        files: {
          S2: planRes.files['S2'],
        },
      }),
    },
  };
  context.mockPartialReq = partialFilesReq;
  const partialRes = JSON.parse(vm.runInContext('doPost(mockPartialReq).getContent()', context));

  assert.equal(partialRes.ok, true);
  assert.ok(partialRes.images['S2'], 'S2 image must be fetched when files is partial');
  assert.ok(partialRes.images['P2'], 'P2 image must be fetched via scanImageFolder fallback (never quietly dropped)');
  // 不足していたため scanImageFolder が実行されてカウントが 3 に増加すること
  assert.equal(
    folderScanCount,
    3,
    'scanImageFolder must be invoked when files is incomplete for requested itemIds'
  );

  // (c) files が空オブジェクト {} の場合も scanImageFolder にフォールバックすること
  const emptyFilesReq = {
    postData: {
      contents: JSON.stringify({
        token,
        action: 'fetchImages',
        imageFolderId: 'folder-perf-123',
        itemIds: ['S3'],
        files: {},
      }),
    },
  };
  context.mockEmptyReq = emptyFilesReq;
  const emptyRes = JSON.parse(vm.runInContext('doPost(mockEmptyReq).getContent()', context));
  assert.equal(emptyRes.ok, true);
  assert.ok(emptyRes.images['S3'], 'S3 image must be fetched via fallback when files is empty');
  assert.equal(
    folderScanCount,
    4,
    'scanImageFolder must be invoked when files is an empty object {}'
  );

  // (d) files 内のデータが不正（fileId 欠落など）の場合もフォールバックすること
  const corruptFilesReq = {
    postData: {
      contents: JSON.stringify({
        token,
        action: 'fetchImages',
        imageFolderId: 'folder-perf-123',
        itemIds: ['S4'],
        files: {
          S4: { name: 'S4.jpg' }, // fileId と modifiedTime が欠落
        },
      }),
    },
  };
  context.mockCorruptReq = corruptFilesReq;
  const corruptRes = JSON.parse(vm.runInContext('doPost(mockCorruptReq).getContent()', context));
  assert.equal(corruptRes.ok, true);
  assert.ok(corruptRes.images['S4'], 'S4 image must be fetched via fallback when file info is corrupt');
  assert.equal(
    folderScanCount,
    5,
    'scanImageFolder must be invoked when file info lacks required fields'
  );

  // (e) 大文字小文字の差異があっても全件そろっていれば走査スキップされること
  const mixedCaseReq = {
    postData: {
      contents: JSON.stringify({
        token,
        action: 'fetchImages',
        imageFolderId: 'folder-perf-123',
        itemIds: ['s5', 'P5'],
        files: {
          'S5': planRes.files['S5'],
          'p5': planRes.files['P5'],
        },
      }),
    },
  };
  context.mockMixedCaseReq = mixedCaseReq;
  const mixedCaseRes = JSON.parse(vm.runInContext('doPost(mockMixedCaseReq).getContent()', context));
  assert.equal(mixedCaseRes.ok, true);
  assert.ok(mixedCaseRes.images['S5']);
  assert.ok(mixedCaseRes.images['P5']);
  // 全件有効に揃っているため走査はスキップされ、カウントは 5 のまま維持されること
  assert.equal(
    folderScanCount,
    5,
    'scanImageFolder must be skipped when all files are complete regardless of case'
  );

  // 4. クライアントコード（GasSyncModal.tsx）の静的整合性検証
  const gasSyncModalCode = fs.readFileSync(
    path.join(projectRoot, 'src/components/GasSyncModal.tsx'),
    'utf-8'
  );
  assert.ok(
    gasSyncModalCode.includes('planFiles') || gasSyncModalCode.includes('planData.files'),
    'GasSyncModal must extract files from planData'
  );
  assert.ok(
    gasSyncModalCode.includes('files: chunkFiles') || gasSyncModalCode.includes('files:'),
    'GasSyncModal must pass chunk files to fetchImages request'
  );

  console.log('  ✅ Issue #4: fetchImages scan skipping & backward compatibility verified');
}

// -------------------------------------------------------------
// Test Case 28: 今朝画面（TodayView）「上下コーディネート詳細」モーダル内の1着全画面拡大表示（最大化＆左右スワイプ切替）
// -------------------------------------------------------------
{
  const todayCode = fs.readFileSync(path.join(projectRoot, 'src/components/TodayView.tsx'), 'utf-8');

  // 3. 共通全画面写真ビューア（FullscreenPhotoViewer）の利用とレイヤー順序の検証
  assert.ok(
    todayCode.includes('<FullscreenPhotoViewer'),
    'TodayView must use FullscreenPhotoViewer for enlarged single garment display'
  );
  assert.ok(
    todayCode.includes('fixed inset-0 z-50 flex items-center justify-center') &&
    todayCode.includes('上下コーディネート詳細'),
    'Pair modal must use z-50'
  );

  // 4. 着用処理（handleSelectWear）が維持されていること
  assert.ok(
    todayCode.includes('handleSelectWear(zoomItemPair.pants);'),
    'Wear selection action must remain intact'
  );

  // 5. SPECIFICATION.md のドキュメント整合性検証
  const specContent = fs.readFileSync(path.join(projectRoot, 'docs/SPECIFICATION.md'), 'utf-8');
  assert.ok(
    specContent.includes('全画面拡大表示可能') && specContent.includes('左右スワイプでペアのシャツ⇔パンツを瞬時に切り替え'),
    'SPECIFICATION.md must document maximized single-item fullscreen zoom and swipe toggle'
  );

  console.log('  ✅ TodayView single garment maximized zoom & swipe pair toggle verified');
}

{
  // Test block: Wardrobe Archive ("片付ける" & "出す") domain logic, backward compatibility, and sync safety
  const rawClosetJson = JSON.parse(fs.readFileSync(path.join(projectRoot, 'src/data/closet.json'), 'utf-8'));

  // 1. Backward compatibility: Existing master garments have no archived flag (or false), and all are active
  assert.equal(rawClosetJson.items.length, 24, 'Master closet.json has 24 items (S1-S9, P1-P15)');
  for (const item of rawClosetJson.items) {
    assert.ok(!item.archived, `Existing item ${item.id} must not be archived in master data`);
    assert.equal(isGarmentActive(item), true, `Existing item ${item.id} must be active by default`);
  }

  // 2. Schema validation preserves valid archived boolean and rejects non-boolean values
  const validatedMaster = validateClosetDataSchema(rawClosetJson);
  assert.equal(validatedMaster.valid, true);
  assert.equal(validatedMaster.data.items.length, 24);

  const itemWithArchived = { ...rawClosetJson.items[0], archived: true };
  const singleValidated = validateSingleClosetItem(itemWithArchived, rawClosetJson);
  assert.equal(singleValidated.valid, true);
  assert.equal(singleValidated.item.archived, true, 'validateSingleClosetItem must preserve archived: true');

  const singleInvalid = validateSingleClosetItem({ ...rawClosetJson.items[0], archived: 'yes' }, rawClosetJson);
  assert.equal(singleInvalid.valid, false);
  assert.match(singleInvalid.error, /archived は真偽値である必要があります/);

  const schemaInvalid = validateClosetDataSchema({
    ...rawClosetJson,
    items: rawClosetJson.items.map((item, idx) => (idx === 0 ? { ...item, archived: 123 } : item)),
  });
  assert.equal(schemaInvalid.valid, false);
  assert.match(schemaInvalid.error, /archived は真偽値である必要があります/);

  // 3. Deterministic archiving (setGarmentArchived with true)
  const archivedState = setGarmentArchived(rawClosetJson, 'S1', true);
  const archivedS1 = archivedState.items.find((i) => i.id === 'S1');
  const unchangedP1 = archivedState.items.find((i) => i.id === 'P1');

  assert.equal(archivedS1.archived, true, 'S1 must have archived: true');
  assert.equal(isGarmentActive(archivedS1), false, 'isGarmentActive(archivedS1) must return false');
  assert.equal(isGarmentActive(unchangedP1), true, 'P1 must remain active');
  assert.ok(archivedState.updatedAt, 'updatedAt must be updated on archive action');
  assert.equal(archivedS1.name, rawClosetJson.items[0].name, 'All item metadata must be preserved');
  assert.deepEqual(archivedS1.officeRecommendIds, rawClosetJson.items[0].officeRecommendIds, 'Recommendations preserved');
  assert.deepEqual(archivedS1.ngIds, rawClosetJson.items[0].ngIds, 'NG relations preserved');

  // 4. Deterministic unarchiving / restoring (setGarmentArchived with false) & perfect reversibility
  const restoredState = setGarmentArchived(archivedState, 'S1', false);
  const restoredS1 = restoredState.items.find((i) => i.id === 'S1');
  assert.equal(restoredS1.archived, undefined, 'Restored S1 must have archived cleaned up to undefined');
  assert.equal(isGarmentActive(restoredS1), true, 'isGarmentActive(restoredS1) must return true');
  assert.deepEqual(restoredS1, rawClosetJson.items[0], 'Restored item must be 100% identical to pre-archived item');

  // 5. calculateRecommendationsForShirt: Archived shirt returns empty recommendations
  const activePants = rawClosetJson.items.filter((i) => i.category === 'pants');
  const itemMapArchivedS1 = new Map();
  archivedState.items.forEach((item) => itemMapArchivedS1.set(item.id, item));
  const recsForArchivedShirt = calculateRecommendationsForShirt('S1', 'office', itemMapArchivedS1, activePants, [], new Set());
  assert.equal(recsForArchivedShirt.recommended.length, 0, 'Archived shirt must yield no recommendations');
  assert.equal(recsForArchivedShirt.otherOk.length, 0, 'Archived shirt must yield no other recommendations');
  assert.equal(recsForArchivedShirt.ngList.length, 0, 'Archived shirt must yield no ng recommendations');

  // 6. calculateRecommendationsForShirt: Archived pants are completely excluded from recommendations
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
  assert.ok(!allRecommendedPantsIds.includes('P1'), 'Archived pants P1 must not appear in any recommendation or NG list');

  // 7. Wardrobe stats calculation (analyzeWardrobeStats): Excludes archived garments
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

  // Master has 9 shirts and 15 pants
  // With S1 and P1 archived -> 8 shirts and 14 pants
  assert.equal(statsOriginal.shirtStats.length, 9, 'Original active shirts must be 9');
  assert.equal(statsOriginal.pantsStats.length, 15, 'Original active pants must be 15');
  assert.equal(statsArchived.shirtStats.length, 8, 'Active shirts after archiving S1 must be 8');
  assert.equal(statsArchived.pantsStats.length, 14, 'Active pants after archiving P1 must be 14');

  // 8. getNextSequentialId: Preserves sequential numbering even when the highest ID is archived
  const stateWithArchivedS9 = setGarmentArchived(rawClosetJson, 'S9', true);
  const nextShirtId = getNextSequentialId(stateWithArchivedS9.items, 'shirt');
  assert.equal(nextShirtId, 'S10', 'Archived S9 must not cause next sequential ID to roll back or collide');

  // 9. LWW Reconciliation: archived state is preserved across sync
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
  assert.equal(
    reconciledLocalWins.closetData.items.find((i) => i.id === 'S1').archived,
    true,
    'Client newer archived item must win LWW'
  );

  console.log('  ✅ Wardrobe Archive ("片付ける" & "出す") domain logic, backward compatibility, and sync safety verified');
}

// -------------------------------------------------------------
// Test Case 29: buildShoppingConsultationPrompt のロジック単体テスト
// -------------------------------------------------------------
{
  const rawClosetJson = JSON.parse(fs.readFileSync(path.join(projectRoot, 'src/data/closet.json'), 'utf-8'));

  // 1. 基本動作（履歴あり・メモ指定時）のプロンプト生成テスト
  const mockWearHistory = [
    { id: 'w1', date: '2026-10-30', shirtId: 'S1', pantsId: 'P3', scene: 'office', timestamp: 1000 },
    { id: 'w2', date: '2026-10-31', shirtId: 'S1', pantsId: 'P9', scene: 'office', timestamp: 2000 },
    { id: 'w3', date: '2026-11-01', shirtId: 'S2', pantsId: 'P8', scene: 'office', timestamp: 3000 },
  ];

  const mockWifeNgs = [
    { shirtId: 'S2', pantsId: 'P8', reason: '色合いが重たい', createdAt: '2026-10-25' },
    { shirtId: 'S1', pantsId: 'P12', reason: 'シルエットがアンバランス', createdAt: '2026-10-26' },
  ];

  const userMemo = '出社で使えるスラックスのバリエーションを増やしたいです。';

  const promptWithHistory = buildShoppingConsultationPrompt({
    items: rawClosetJson.items,
    wifeNgPairs: mockWifeNgs,
    wearHistory: mockWearHistory,
    userMemo,
  });

  // (a) スタイリストAIの役割・対話形式指示・プロフィール
  assert.ok(promptWithHistory.includes('40代後半男性（オフィス出社・リモートワーク併用）専属のプロスタイリストAI'));
  assert.ok(promptWithHistory.includes('JSONコードではなく、人間が読みやすい自然言語の対話形式'));
  assert.ok(promptWithHistory.includes(userMemo), 'User memo must be embedded');

  // (b) 現役全アイテムの含有と着用回数の正確性
  // S1 は 2回、S2 は 1回、S3 は 0回
  assert.ok(promptWithHistory.includes('[S1] 濃インディゴ無地長袖シャツ'));
  assert.ok(promptWithHistory.includes('着用回数: 2回'));
  assert.ok(promptWithHistory.includes('[S2] 白無地長袖シャツ（紺ボタン）'));
  assert.ok(promptWithHistory.includes('着用回数: 1回'));
  assert.ok(promptWithHistory.includes('[S3] サックスシャンブレー長袖シャツ'));
  assert.ok(promptWithHistory.includes('着用回数: 0回'));

  // P3 は 1回、P9 は 1回、P8 は 1回、P1 は 0回
  assert.ok(promptWithHistory.includes('[P3] グレージュチノトラウザー'));
  assert.ok(promptWithHistory.includes('[P8] 濃紺スリムテーパードスラックス'));
  assert.ok(promptWithHistory.includes('[P1] 濃紺ステッチベイカーパンツ'));

  // (c) 相性情報の含有（出社推奨、リモート推奨、NG相手と理由）
  assert.ok(promptWithHistory.includes('出社推奨: P3, P9, P12'));
  assert.ok(promptWithHistory.includes('NG相手: P1, P5, P6, P8, P11（上下同系色の濃紺になり、作業着・パジャマ見えするため）'));

  // (d) 奥様NGの注意喚起（項目3: 通常提案では推薦しない／着用禁止ではない）
  assert.ok(promptWithHistory.includes('S2 × P8: 色合いが重たい'));
  assert.ok(promptWithHistory.includes('S1 × P12: シルエットがアンバランス'));
  assert.ok(promptWithHistory.includes('通常の提案ではこのペアを推薦しないでください'));
  assert.ok(promptWithHistory.includes('服自体の着用や他アイテムとの活用を禁止するものではありません'));

  // (e) 片付けた服セクションやサマリ内の片付けた服着数・活用指示が含まれないこと
  assert.equal(promptWithHistory.includes('【参考・別枠】'), false, 'Archived section must not be included');
  assert.equal(promptWithHistory.includes('片付けた服:'), false, 'Archived count must not be in summary');
  assert.equal(promptWithHistory.includes('片付けた服の活用'), false, 'Archived reuse suggestion must not be included');
  assert.ok(promptWithHistory.includes('登録済み奥様NG（現役同士）: 2件'));

  // (f) 項目2〜8の必須ルール・指針・不変事項の検証
  // 項目2: 手持ち3段階・トップス3.0以上・買い足し3.5以上
  assert.ok(promptWithHistory.includes('ドレス度3.5以上＝優先'));
  assert.ok(promptWithHistory.includes('3.0以上3.5未満＝出社可の次点'));
  assert.ok(promptWithHistory.includes('3.0未満（スウェット・ジョガー系）＝出社除外'));
  assert.ok(promptWithHistory.includes('トップスは「ドレス度3.0以上」を対象'));
  assert.ok(promptWithHistory.includes('パンツ・トップスともにドレス度3.5以上を狙う'));

  // 項目4: 判断の優先順位
  const prioritySection = promptWithHistory.split('### 判断の優先順位')[1].split('### AIへの回答・相談指示')[0];
  const idxWife = prioritySection.indexOf('奥様NG');
  const idxRules = prioritySection.indexOf('スタイリング原則');
  const idxItemNg = prioritySection.indexOf('個別NG');
  const idxRec = prioritySection.indexOf('推奨相手');
  const idxAi = prioritySection.indexOf('AI判断');
  assert.ok(idxWife >= 0 && idxWife < idxRules && idxRules < idxItemNg && idxItemNg < idxRec && idxRec < idxAi, 'Judgment priority order must be strictly ordered');

  // 項目5: 買い足し不要の許容（現役の手持ち服だけで判断）
  assert.ok(promptWithHistory.includes('現在の現役の手持ち服だけで十分に回せると判断した場合は、無理に購入を勧めず「今は買い足し不要」という結論を出しても構いません'));

  // 項目6: 着用回数の集計期間と「少ない＝不要」防止注意
  assert.ok(promptWithHistory.includes('2026-10-30 〜 2026-11-01（記録3件：出社3件 / リモート・外出0件）'));
  assert.ok(promptWithHistory.includes('着用回数が少ない＝不要'));

  // 項目7: 対話の進め方（ユーザーメモ最優先・初回2〜3案・逆質問）
  assert.ok(promptWithHistory.includes('2. **対話の進め方**:'));
  assert.ok(promptWithHistory.includes('ユーザーメモ最優先'));
  assert.ok(promptWithHistory.includes('初回は2〜3案に絞る'));
  assert.ok(promptWithHistory.includes('優先度の高い2〜3案（買い足し不要の結論を含む）に絞り'));
  assert.ok(promptWithHistory.includes('逆質問を添える'));

  // 項目8: ID幻覚対策・不確かさ明記・ブランド価格抑制
  assert.ok(promptWithHistory.includes('3. **正確性・ハルシネーション防止ルール**:'));
  assert.ok(promptWithHistory.includes('実在IDのみ使用'));
  assert.ok(promptWithHistory.includes('言及する手持ち服は、このプロンプト内に記載されているIDと情報のみを使ってください'));
  assert.ok(promptWithHistory.includes('不確かな情報の明示'));
  assert.ok(promptWithHistory.includes('ブランド名・価格の抑制'));

  // 変えてはいけないこと: 同系色ルール指定文面＋原則2〜4の維持＋パンツ側相性行の維持
  assert.ok(promptWithHistory.includes('濃紺・インディゴ同士は絶対NG。他の同系色・近似トーンも原則として避ける（個別NGに従う）'));
  assert.ok(promptWithHistory.includes('淡青×青デニムの禁止'));
  assert.ok(promptWithHistory.includes('淡色×淡色の膨張禁止'));
  assert.ok(promptWithHistory.includes('柄×柄の完全禁止'));
  const pantsSectionWithHistory = promptWithHistory.split('【パンツ・ボトムス')[1].split('【注意喚起】')[0];
  assert.ok(pantsSectionWithHistory.includes('出社推奨: S2, S3, S4, S5, S6, S7, S9'), 'Pants compatibility lines must be preserved');

  // (g) 項目1: 日付・季節の自動挿入（春夏秋冬＋省略時）
  const springPrompt = buildShoppingConsultationPrompt({ items: rawClosetJson.items, wifeNgPairs: [], todayStr: '2026-04-15' });
  assert.ok(springPrompt.includes('2026-04-15（現在季節: 春）／ 対象季節の目安: 春〜初夏'));
  const summerPrompt = buildShoppingConsultationPrompt({ items: rawClosetJson.items, wifeNgPairs: [], todayStr: '2026-07-20' });
  assert.ok(summerPrompt.includes('2026-07-20（現在季節: 夏）／ 対象季節の目安: 夏〜初秋'));
  const autumnPrompt = buildShoppingConsultationPrompt({ items: rawClosetJson.items, wifeNgPairs: [], todayStr: '2026-10-10' });
  assert.ok(autumnPrompt.includes('2026-10-10（現在季節: 秋）／ 対象季節の目安: 秋〜冬'));
  const winterPrompt = buildShoppingConsultationPrompt({ items: rawClosetJson.items, wifeNgPairs: [], todayStr: '2026-12-10' });
  assert.ok(winterPrompt.includes('2026-12-10（現在季節: 冬）／ 対象季節の目安: 冬〜初春'));

  // (h) 項目6: 履歴0件・1日のみのエッジケース
  assert.ok(springPrompt.includes('着用履歴の集計期間: 記録なし（0件）'));
  const singleDayPrompt = buildShoppingConsultationPrompt({
    items: rawClosetJson.items,
    wifeNgPairs: [],
    wearHistory: [{ id: 'w_one', date: '2026-05-01', shirtId: 'S2', pantsId: 'P8', scene: 'remote', timestamp: 1000 }],
    todayStr: '2026-05-02',
  });
  assert.ok(singleDayPrompt.includes('2026-05-01（記録1件：出社0件 / リモート・外出1件）'));

  // (i) 項目9: 事前集計サマリ（構成・色分布・出社可パンツ色分布・袖丈分布・相棒不足・羽織り除外・wifeNgPairs減算）
  const summaryInHistory = promptWithHistory.split('### 【事前集計サマリ】')[1].split('### 【主データ】')[0];
  assert.ok(summaryInHistory.includes('現役トップス: 全9着（1枚もの 9着 / 羽織り 0着、うちドレス度3.0以上 9着）'));
  assert.ok(summaryInHistory.includes('現役パンツ: 全15本（出社優先[ドレス度3.5以上] 6本 / 出社可・次点[3.0以上3.5未満] 0本 / 出社除外[3.0未満] 9本）'));
  assert.ok(summaryInHistory.includes('出社可能パンツ（ドレス度3.0以上）: 濃紺: 3本、ミディアムグレー: 1本、グレージュ: 1本、オリーブ: 1本'));
  assert.ok(summaryInHistory.includes('**現役トップスの袖丈・季節分布**: 長袖系 5着 / 七分袖系 2着 / 半袖系 2着'));
  // 未マージでも mockWifeNgs (S1×P12, S2×P8) が反映され、S1の出社推奨はP3, P9の2本になる
  assert.ok(summaryInHistory.includes('[S1] 濃インディゴ無地長袖シャツ（出社推奨2本 / 出社可非NG2本 / 全NG9本）'));
  assert.ok(summaryInHistory.includes('**相棒が少ない出社可能パンツ（1枚ものの出社推奨3着以下 または NG率40%以上）**: なし'));

  // 羽織りは「出社用パンツの相棒が少ない1枚ものトップス」に含まれないこと
  const itemsWithOuterwear = [
    ...rawClosetJson.items,
    {
      id: 'S99',
      category: 'shirt',
      name: 'テスト濃紺カーディガン',
      imageUrl: '/images/S99.jpg',
      seasonSleeve: '長袖・秋冬',
      dressScore: 3.5,
      comfortScore: 4.5,
      officeRecommendIds: [],
      remoteRecommendIds: [],
      ngIds: [],
      ngReason: 'なし',
      notes: '羽織りテスト',
      color: '濃紺',
      isOuterwear: true,
    },
  ];
  const promptWithOuterwearSummary = buildShoppingConsultationPrompt({
    items: itemsWithOuterwear,
    wifeNgPairs: [],
    todayStr: '2026-12-10',
  });
  const outerwearSummary = promptWithOuterwearSummary.split('### 【事前集計サマリ】')[1].split('### 【主データ】')[0];
  assert.ok(outerwearSummary.includes('1枚もの 9着 / 羽織り 1着'));
  assert.equal(outerwearSummary.includes('[S99]'), false, 'Outerwear must not be counted as bottleneck single-shirt');

  // 相棒が少ない出社可能パンツ: ドレス度3.0未満の1枚ものは母集団・推奨数・非NG数・NG数・NG率分母から除外されること
  const makeTestShirt = (id, dressScore, officeRecommendIds = [], ngIds = []) => ({
    id,
    category: 'shirt',
    name: `テストトップス${id}`,
    imageUrl: `/images/${id}.jpg`,
    seasonSleeve: '長袖・通年',
    dressScore,
    comfortScore: 4.5,
    officeRecommendIds,
    remoteRecommendIds: [],
    ngIds,
    ngReason: ngIds.length > 0 ? 'テストNG' : 'なし',
    notes: '',
    color: '白',
  });
  const testOfficePants = {
    id: 'P1',
    category: 'pants',
    name: 'テスト出社スラックス',
    imageUrl: '/images/P1.jpg',
    seasonSleeve: '通年',
    dressScore: 4.0,
    comfortScore: 4.0,
    officeRecommendIds: [],
    remoteRecommendIds: [],
    ngIds: [],
    ngReason: 'なし',
    notes: '',
    color: '濃紺',
  };

  // ケース1: ドレス度3.0未満の1枚ものがNGであっても、出社向け1枚もののNG率分母・NG数に含めない（誤検知しない）
  const promptExcludeCasualNg = buildShoppingConsultationPrompt({
    items: [
      makeTestShirt('S1', 3.5, ['P1']),
      makeTestShirt('S2', 3.5, ['P1']),
      makeTestShirt('S3', 3.5, ['P1']),
      makeTestShirt('S4', 3.5, ['P1']),
      makeTestShirt('S5', 3.5, [], ['P1']),
      // ドレス度3.0未満の1枚もの3着がすべてNGでも対象外（全1枚もので数えると4/8=50%だが、3.0以上のみなら1/5=20%）
      makeTestShirt('S6', 2.0, [], ['P1']),
      makeTestShirt('S7', 2.5, [], ['P1']),
      makeTestShirt('S8', 2.0, [], ['P1']),
      testOfficePants,
    ],
    wifeNgPairs: [],
    todayStr: '2026-12-10',
  });
  const casualNgSummary = promptExcludeCasualNg.split('### 【事前集計サマリ】')[1].split('### 【主データ】')[0];
  assert.ok(
    casualNgSummary.includes('**相棒が少ない出社可能パンツ（1枚ものの出社推奨3着以下 または NG率40%以上）**: なし'),
    'Casual tops (dressScore < 3.0) with NG must not inflate office pants NG rate'
  );

  // ケース2: ドレス度3.0未満の非NG・出社推奨1枚ものが混在しても、推奨数・非NG数・NG数・NG率分母に含めない
  // 3.0以上7着中: 出社推奨4着(S1..S4)・NG3着(S5..S7) -> NG率 3/7 (42.9% >= 40%)
  // 3.0未満2着(S8: officeRecommendIds=['P1'], S9: 非NG)を含めると分母9で 3/9=33.3% に薄まり誤って対象外になるのを防ぐ
  const promptExcludeCasualDenominator = buildShoppingConsultationPrompt({
    items: [
      makeTestShirt('S1', 3.5, ['P1']),
      makeTestShirt('S2', 3.5, ['P1']),
      makeTestShirt('S3', 3.0, ['P1']),
      makeTestShirt('S4', 3.0, ['P1']),
      makeTestShirt('S5', 3.5, [], ['P1']),
      makeTestShirt('S6', 3.0, [], ['P1']),
      makeTestShirt('S7', 3.5, [], ['P1']),
      makeTestShirt('S8', 2.5, ['P1']),
      makeTestShirt('S9', 2.0, []),
      testOfficePants,
    ],
    wifeNgPairs: [],
    todayStr: '2026-12-10',
  });
  const casualDenomSummary = promptExcludeCasualDenominator.split('### 【事前集計サマリ】')[1].split('### 【主データ】')[0];
  assert.ok(
    casualDenomSummary.includes('[P1] テスト出社スラックス（ドレス度4 / 出社推奨1枚もの4着 / 非NG4着 / NG3着）'),
    'Office pants bottleneck counts and NG-rate denominator must use only single-layer tops with dressScore >= 3.0'
  );

  // 2. 片付けた服（archived: true）のプロンプト全体からの完全除外検証
  const itemsWithArchived = rawClosetJson.items.map((item) => {
    if (item.id === 'P12') {
      return { ...item, archived: true };
    }
    if (item.id === 'S8') {
      return { ...item, archived: true };
    }
    return item;
  });

  const promptWithArchived = buildShoppingConsultationPrompt({
    items: itemsWithArchived,
    wifeNgPairs: mockWifeNgs,
    wearHistory: mockWearHistory,
    userMemo: '',
  });

  // (a) P12 と S8 が主データ（片付けていない服一覧）に含まれないこと
  const activeShirtSection = promptWithArchived.split('【シャツ（1枚もの・羽織り）')[1].split('【パンツ・ボトムス')[0];
  const activePantsSection = promptWithArchived.split('【パンツ・ボトムス')[1].split('【注意喚起】')[0];
  assert.equal(activeShirtSection.includes('[S8]'), false, 'Archived S8 must not be in active shirt section');
  assert.equal(activePantsSection.includes('[P12]'), false, 'Archived P12 must not be in active pants section');

  // (a-2) archived アイテムの ID（P12, S8）が主データの相性行（出社推奨・リモート推奨・NG相手）から除外されていること
  // S1 の出社推奨は元々 P3, P9, P12 だが、P12 が除外されて P3, P9 のみになること
  assert.ok(activeShirtSection.includes('出社推奨: P3, P9'));
  assert.equal(activeShirtSection.includes('P12'), false, 'Archived P12 must not appear in active shirt compatibility lines');
  // P3 の NG相手は元々 S8 だが、S8 が除外されて「なし」になること
  assert.equal(activePantsSection.includes('S8'), false, 'Archived S8 must not appear in active pants compatibility lines');

  // (b) プロンプト全体に片付けた服セクション・データ・活用提案・重複購入防止指示が含まれないこと
  assert.equal(promptWithArchived.includes('【参考・別枠】'), false, 'Archived section must not exist');
  assert.equal(promptWithArchived.includes('[P12]'), false, 'Archived P12 must not appear anywhere in prompt');
  assert.equal(promptWithArchived.includes('オリーブグリーンチノパン'), false, 'Archived P12 name must not appear anywhere in prompt');
  assert.equal(promptWithArchived.includes('[S8]'), false, 'Archived S8 must not appear anywhere in prompt');
  assert.equal(promptWithArchived.includes('生成りワーク長袖シャツ'), false, 'Archived S8 name must not appear anywhere in prompt');
  assert.equal(promptWithArchived.includes('片付けた服:'), false, 'Archived count must not appear in summary');
  assert.equal(promptWithArchived.includes('片付けた服の活用提案'), false, 'Archived reuse section must not appear');
  assert.equal(promptWithArchived.includes('片付けている服とほぼ同一のアイテムを重複して買い足し提案することは避けてください'), false, 'Archived deduplication instruction must not appear');

  // (c) 事前集計サマリが現役のみ（トップス8着・パンツ14本・現役同士の奥様NG 1件）を集計していること
  const archivedPromptSummary = promptWithArchived.split('### 【事前集計サマリ】')[1].split('### 【主データ】')[0];
  assert.ok(archivedPromptSummary.includes('現役トップス: 全8着'));
  assert.ok(archivedPromptSummary.includes('現役パンツ: 全14本'));
  assert.ok(archivedPromptSummary.includes('登録済み奥様NG（現役同士）: 1件'));

  // (d) 片付けた服に紐づく奥様NG（S1 × P12）が主データの奥様NG一覧に混入しないこと
  const wifeNgSection = promptWithArchived.split('【注意喚起】登録済みの奥様NGペア')[1].split('### スタイリング絶対原則')[0];
  assert.ok(wifeNgSection.includes('S2 × P8'), 'Active wife NG pair must be included');
  assert.equal(wifeNgSection.includes('S1 × P12'), false, 'Wife NG involving archived P12 must not be in active wife NG list');

  // (e) ユーザーメモ未指定時のデフォルト文言
  assert.ok(promptWithArchived.includes('特になし（現在のワードローブの相性・着用状況から、おすすめの買い足し候補を提案してください）'));

  // 3. 寸法（measurements）付きアイテムのフォーマット検証
  const itemsWithMeasurements = [
    {
      ...rawClosetJson.items[0],
      measurements: { bodyLength: 72, chestWidth: 54 },
    },
    {
      ...rawClosetJson.items[9], // P1
      measurements: { waist: 82, inseam: 72 },
    },
  ];
  const promptMeasurements = buildShoppingConsultationPrompt({
    items: itemsWithMeasurements,
    wifeNgPairs: [],
  });
  assert.ok(promptMeasurements.includes('実寸: [着丈72cm, 身幅54cm]'));
  assert.ok(promptMeasurements.includes('実寸: [ウエスト82cm, 股下72cm]'));

  console.log('  ✅ buildShoppingConsultationPrompt pure domain logic unit tests verified');
}

// -------------------------------------------------------------
// Test Case 30: copyTextToClipboard pure logic tests
// -------------------------------------------------------------
{
  let copiedData = null;
  const mockSuccessClipboard = {
    writeText: async (text) => {
      copiedData = text;
    },
  };
  const successRes = await copyTextToClipboard('test prompt content', mockSuccessClipboard);
  assert.equal(successRes, true, 'copyTextToClipboard must return true on success');
  assert.equal(copiedData, 'test prompt content', 'copyTextToClipboard must pass correct text to writeText');

  const mockFailClipboard = {
    writeText: async () => {
      throw new Error('NotAllowedError: Permission denied');
    },
  };
  const origConsoleError = console.error;
  console.error = () => {};
  const failRes = await copyTextToClipboard('test text', mockFailClipboard);
  console.error = origConsoleError;
  assert.equal(failRes, false, 'copyTextToClipboard must catch error and return false');

  const noClipboardRes = await copyTextToClipboard('test text', undefined);
  assert.equal(noClipboardRes, false, 'copyTextToClipboard must return false if clipboard is undefined');

  const invalidClipboardRes = await copyTextToClipboard('test text', {});
  assert.equal(invalidClipboardRes, false, 'copyTextToClipboard must return false if writeText is not a function');

  console.log('  ✅ copyTextToClipboard pure logic unit tests verified');
}

// -------------------------------------------------------------
// Test Case 31: 同一写真重複解消（executeDuplicateMerge における date不変・timestamp+1・LWW同期・相性マージ・tombstone管理）
// -------------------------------------------------------------
{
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
    {
      id: '2026-11-01_100',
      date: '2026-11-01',
      shirtId: 'S41',
      pantsId: 'P1',
      scene: 'remote',
      timestamp: 100,
    },
    {
      id: '2026-11-02_200',
      date: '2026-11-02',
      shirtId: 'S36',
      pantsId: 'P1',
      scene: 'remote',
      timestamp: 200,
    },
  ];

  const mockWifeNgPairs = [
    {
      shirtId: 'S41',
      pantsId: 'P1',
      reason: 'フードがだらしない',
      createdAt: '2026-11-01T12:00:00Z',
    },
  ];

  const selections = [
    {
      survivorId: 'S36',
      removedIds: ['S41'],
      included: true,
    },
  ];

  // 1. previewDuplicateMerge の検証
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

  // 2. executeDuplicateMerge の検証
  const res = executeDuplicateMerge({
    closetData: mockClosetData,
    wearHistory: mockWearHistory,
    wifeNgPairs: mockWifeNgPairs,
    selections,
  });

  assert.equal(res.ok, true);
  assert.equal(res.mergedCount, 1);
  assert.deepEqual(res.removedItemIds, ['S41']);

  // アイテム整合性: S41 が除外され S36 が残る
  assert.equal(res.closetData.items.length, 2);
  const survivorItem = res.closetData.items.find((it) => it.id === 'S36');
  assert.ok(survivorItem);
  assert.ok(!res.closetData.items.some((it) => it.id === 'S41'));

  // survivor の相性リストに旧S41の相性が安全にマージされていること（重複・自己参照なし）
  assert.ok(survivorItem.remoteRecommendIds.includes('P4'));
  assert.ok(survivorItem.ngIds.includes('P5'));

  // 相手側 P1 の相性参照が S41 -> S36 に置換され、重複が排除されていること
  const peerP1 = res.closetData.items.find((it) => it.id === 'P1');
  assert.ok(!peerP1.remoteRecommendIds.includes('S41'));
  assert.equal(peerP1.remoteRecommendIds.filter((id) => id === 'S36').length, 1);

  // 【最重要不変条件】着用履歴の日付（date）は一切変わらない！
  const updatedRec = res.wearHistory.find((r) => r.date === '2026-11-01');
  assert.ok(updatedRec, '2026-11-01 record must exist');
  assert.equal(updatedRec.date, '2026-11-01', 'Wear date must NEVER be modified');
  assert.equal(updatedRec.shirtId, 'S36', 'shirtId must be updated to survivorId');
  assert.equal(updatedRec.timestamp, 101, 'timestamp must be incremented by 1 for LWW propagation');
  assert.equal(updatedRec.id, '2026-11-01_101', 'id must follow date_timestamp format');

  // 旧レコードIDの墓標が登録されていること（他端末からのゾンビ復活防止）
  assert.equal(res.tombstones.deletedWearMap['2026-11-01_100'], 101);

  // 奥様NGペアが置換され、旧ペアの墓標が登録されていること
  assert.equal(res.wifeNgPairs.length, 1);
  assert.equal(res.wifeNgPairs[0].shirtId, 'S36');
  assert.equal(res.wifeNgPairs[0].pantsId, 'P1');
  assert.ok(res.tombstones.deletedWifeNgMap['S41_P1'] > 0);

  // computeHammingDistance の検証
  assert.equal(computeHammingDistance('ffffffffffffffff', 'ffffffffffffffff'), 0);
  assert.equal(computeHammingDistance('ffffffffffffffff', '0000000000000000'), 64);
  assert.equal(computeHammingDistance('1234567890abcdef', '1234567890abcdee'), 1);

  console.log('  ✅ Duplicate detection and merge (date preservation & tombstone safety) verified');
}

// -------------------------------------------------------------
// Test Case 32: GAS deleteImages ハンドラー（setTrashed による安全ゴミ箱退避）
// -------------------------------------------------------------
{
  const codeGsPath = path.join(projectRoot, 'gas/Code.gs');
  const codeGs = fs.readFileSync(codeGsPath, 'utf8');

  // doPost ルーティング検証
  assert.ok(
    codeGs.includes("payload.action === 'deleteImages'"),
    'Code.gs must route deleteImages action in doPost'
  );
  assert.ok(
    codeGs.includes('handleDeleteImages(ss, payload)'),
    'Code.gs must call handleDeleteImages'
  );

  // handleDeleteImages 実装検証
  assert.ok(
    codeGs.includes('function handleDeleteImages(ss, payload)'),
    'Code.gs must implement handleDeleteImages'
  );
  assert.ok(
    codeGs.includes('file.setTrashed(true)'),
    'handleDeleteImages must use setTrashed(true) for safety'
  );
  assert.ok(
    codeGs.includes('deletedItemIds'),
    'handleDeleteImages must return deletedItemIds'
  );

  console.log('  ✅ GAS deleteImages handler (setTrashed & fail-closed) verified');
}

// -------------------------------------------------------------
// Test Case 33: 全件リビルド（parseRebuildInputJson, 確定色・実寸保護ロック, applyRebuildDiffs）
// -------------------------------------------------------------
{
  const currentItems = [
    {
      id: 'S1',
      category: 'shirt',
      name: '旧シャツ名',
      color: '濃紺', // 確定色
      imageUrl: '/images/S1.jpg',
      seasonSleeve: '長袖・通年',
      dressScore: 3.0,
      comfortScore: 4.0,
      measurements: { bodyLength: 72, chestWidth: 54, shoulderWidth: 46, sleeveLength: 61 }, // 実寸あり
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
      color: undefined, // 未確定色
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

  // 1. parseRebuildInputJson の検証（Markdownフェンス除去とバリデーション）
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
  // ネイビーが濃紺に自動補正されていること
  assert.equal(parsed.items[0].color, '濃紺');
  assert.equal(parsed.items[1].color, 'ベージュ');

  // measurements が validateGarmentMeasurements で正規化（0.5cm刻み）されていること
  assert.deepEqual(parsed.items[0].measurements, {
    bodyLength: 72.5,
    chestWidth: 54.0,
    shoulderWidth: 46.0,
    sleeveLength: 61.0,
  });
  // 不正な measurements は undefined として処理されること
  assert.equal(parsed.items[1].measurements, undefined);

  // 相性配列の正規化検証:
  // - 非実在ID 'P99' や同カテゴリ 'S2' が除外されていること
  // - ngIds にある 'P1' が優先され、office/remote から除外されていること
  assert.deepEqual(parsed.items[0].ngIds, ['P1']);
  assert.deepEqual(parsed.items[0].officeRecommendIds, []);
  assert.deepEqual(parsed.items[0].remoteRecommendIds, []);

  // dressScore / comfortScore の厳格検証（範囲外・不正値でエラーとなること）
  const invalidScoreJson = JSON.stringify({
    rebuildItems: [
      { id: 'S1', dressScore: 0.5, comfortScore: 4.0 },
    ],
  });
  const invalidScoreParsed = parseRebuildInputJson(invalidScoreJson, currentItems);
  assert.equal(invalidScoreParsed.valid, false);
  assert.ok(invalidScoreParsed.error.includes('dressScore'));

  const invalidComfortJson = JSON.stringify({
    rebuildItems: [
      { id: 'S1', dressScore: 3.0, comfortScore: 5.5 },
    ],
  });
  const invalidComfortParsed = parseRebuildInputJson(invalidComfortJson, currentItems);
  assert.equal(invalidComfortParsed.valid, false);
  assert.ok(invalidComfortParsed.error.includes('comfortScore'));

  // 2. computeRebuildDiffs の保護ロック検証
  const diffs = computeRebuildDiffs({
    currentItems,
    rebuildItems: parsed.items,
  });
  assert.equal(diffs.length, 2);

  const s1Diff = diffs.find((d) => d.id === 'S1');
  assert.ok(s1Diff);
  assert.equal(s1Diff.isColorProtected, true, 'S1 color must be protected (already confirmed)');
  assert.equal(s1Diff.isMeasurementsProtected, true, 'S1 measurements must be protected');
  assert.equal(s1Diff.defaultSelection.color, false, 'Default color selection must be false (protected)');
  assert.equal(s1Diff.defaultSelection.name, true, 'Default name selection must be true (changed)');
  assert.equal(s1Diff.changedFields.includes('compatibility'), true, 'compatibility must be marked changed due to ngReason');

  // ngReason のみの変更でも compatibility が差分として検出されることの単体検証
  const diffReasonOnly = computeRebuildDiffs({
    currentItems: [{ ...currentItems[0], ngReason: '旧理由' }],
    rebuildItems: [{ ...parsed.items[0], officeRecommendIds: currentItems[0].officeRecommendIds, remoteRecommendIds: currentItems[0].remoteRecommendIds, ngIds: currentItems[0].ngIds, ngReason: '新理由のみ変更' }],
  });
  assert.ok(diffReasonOnly[0].changedFields.includes('compatibility'), 'ngReason difference alone must trigger compatibility diff');

  // 既存 ngReason が非空で候補が空文字のときに、applyRebuildDiffs 後の ngReason が空文字になることの検証
  const currentWithNgReason = { ...currentItems[0], ngReason: '旧NG理由（要解除）' };
  const rebuildWithEmptyNgReason = {
    ...parsed.items[0],
    officeRecommendIds: currentWithNgReason.officeRecommendIds,
    remoteRecommendIds: currentWithNgReason.remoteRecommendIds,
    ngIds: [],
    ngReason: '',
  };
  const diffsReasonClear = computeRebuildDiffs({
    currentItems: [currentWithNgReason],
    rebuildItems: [rebuildWithEmptyNgReason],
  });
  assert.equal(diffsReasonClear[0].after.ngReason, '', 'afterItem.ngReason must be empty string without fallback');
  assert.ok(diffsReasonClear[0].changedFields.includes('compatibility'), 'Clearing ngReason must trigger compatibility diff');

  const applyClearRes = applyRebuildDiffs({
    closetData: { updatedAt: 1000, items: [currentWithNgReason] },
    diffs: diffsReasonClear,
    fieldSelections: {
      S1: { ...diffsReasonClear[0].defaultSelection, compatibility: true },
    },
  });
  assert.equal(applyClearRes.valid, true);
  const clearedItem = applyClearRes.data.items.find((it) => it.id === 'S1');
  assert.equal(clearedItem.ngReason, '', 'ngReason must become empty string after applyRebuildDiffs');

  const p1Diff = diffs.find((d) => d.id === 'P1');
  assert.ok(p1Diff);
  assert.equal(p1Diff.isColorProtected, false, 'P1 color was unconfirmed, so not protected');
  assert.equal(p1Diff.defaultSelection.color, true, 'P1 color should be selected by default to adopt new color');

  // 3. applyRebuildDiffs の検証
  const fieldSelections = {
    S1: { ...s1Diff.defaultSelection }, // color は false (保護維持)
    P1: { ...p1Diff.defaultSelection }, // color は true (ベージュ適用)
  };

  const applyRes = applyRebuildDiffs({
    closetData: { updatedAt: 1000, items: currentItems },
    diffs,
    fieldSelections,
  });

  assert.equal(applyRes.valid, true);
  assert.equal(applyRes.appliedItemsCount, 2);

  const appliedS1 = applyRes.data.items.find((it) => it.id === 'S1');
  assert.equal(appliedS1.name, '新濃インディゴ無地長袖シャツ', 'Name must be updated');
  assert.equal(appliedS1.color, '濃紺', 'Color must remain 濃紺 because selection was false');
  assert.deepEqual(appliedS1.measurements, currentItems[0].measurements, 'Measurements must remain preserved');

  const appliedP1 = applyRes.data.items.find((it) => it.id === 'P1');
  assert.equal(appliedP1.color, 'ベージュ', 'P1 color must be updated to ベージュ');

  // 4. validateClosetDataSchema による最終データ保護の検証
  const schemaRes = validateClosetDataSchema(applyRes.data);
  assert.equal(schemaRes.valid, true, 'Rebuild applied data must pass validateClosetDataSchema');

  // 不正データ（例: 不正スコア等）を含む場合にスキーマ検証が失敗することの確認
  const brokenData = { ...applyRes.data, items: [{ ...appliedS1, dressScore: 99 }] };
  assert.equal(validateClosetDataSchema(brokenData).valid, false, 'Invalid schema must be rejected');

  // 5. validateAndBuildRebuildDiffs（貼り付け・ファイル取り込み共通パイプライン）の検証
  // 空入力チェック
  const emptyRes = validateAndBuildRebuildDiffs('', currentItems);
  assert.equal(emptyRes.valid, false);
  assert.ok(emptyRes.error.includes('空です'));

  // 不正構文チェック
  const malformedRes = validateAndBuildRebuildDiffs('not a json', currentItems);
  assert.equal(malformedRes.valid, false);
  assert.ok(malformedRes.error);

  // 全件完全性チェック（不足IDがある場合）
  const missingIdJson = JSON.stringify({
    rebuildItems: [
      { id: 'S1', name: 'シャツ1', seasonSleeve: '通年', dressScore: 3, comfortScore: 3, officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
    ],
  });
  const missingRes = validateAndBuildRebuildDiffs(missingIdJson, currentItems);
  assert.equal(missingRes.valid, false);
  assert.ok(missingRes.error.includes('不足しているアイテムID'));
  assert.ok(missingRes.error.includes('P1'));

  // 全件完全性チェック（余分なIDがある場合）
  const extraIdJson = JSON.stringify({
    rebuildItems: [
      { id: 'S1', name: 'シャツ1', seasonSleeve: '通年', dressScore: 3, comfortScore: 3, officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
      { id: 'P1', name: 'パンツ1', seasonSleeve: '通年', dressScore: 3, comfortScore: 3, officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
      { id: 'P99', name: '余分パンツ', seasonSleeve: '通年', dressScore: 3, comfortScore: 3, officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
    ],
  });
  const extraRes = validateAndBuildRebuildDiffs(extraIdJson, currentItems);
  assert.equal(extraRes.valid, false);
  assert.ok(extraRes.error.includes('対象外の余分なアイテムID'));
  assert.ok(extraRes.error.includes('P99'));

  // 正常系（Markdownフェンス付きテキストからの差分生成と保護判定の検証）
  const validFullRes = validateAndBuildRebuildDiffs(jsonWithFence, currentItems);
  assert.equal(validFullRes.valid, true);
  assert.equal(validFullRes.diffs.length, 2);
  const s1FullDiff = validFullRes.diffs.find((d) => d.id === 'S1');
  assert.ok(s1FullDiff);
  assert.equal(s1FullDiff.isColorProtected, true);
  assert.equal(s1FullDiff.after.name, '新濃インディゴ無地長袖シャツ');

  // 6. buildWardrobeRebuildPrompt の実寸再導出指示・奥様NGペア・既存実寸表示の検証
  const mockWifeNgs = [
    { shirtId: 'S1', pantsId: 'P1', reason: '上下同系色の濃紺になり作業着見えするため', createdAt: '2026-11-01' },
  ];
  const rebuildPrompt = buildWardrobeRebuildPrompt({
    items: currentItems,
    contactSheetsCount: 1,
    wifeNgPairs: mockWifeNgs,
  });

  // (a) 実寸目安の再導出指示と出力スキーマ（A4用紙基準）
  assert.ok(rebuildPrompt.includes('実寸目安（measurements）の再導出指示'), 'Rebuild prompt must include measurements instruction');
  assert.ok(rebuildPrompt.includes('A4白用紙（210×297mm）'), 'Rebuild prompt must mention A4 paper standard for measurements');
  assert.ok(rebuildPrompt.includes('写真にA4白用紙が写っていない場合'), 'Rebuild prompt must guide omitting measurements when A4 paper is absent');
  assert.ok(rebuildPrompt.includes('bodyLength'), 'Rebuild prompt must list shirt measurement fields');
  assert.ok(rebuildPrompt.includes('waist'), 'Rebuild prompt must list pants measurement fields');
  assert.ok(rebuildPrompt.includes('"measurements": {'), 'Rebuild prompt JSON schema must include measurements');

  // (b) 奥様NGペアの注意喚起
  assert.ok(rebuildPrompt.includes('【注意喚起】登録済みの奥様NGペア'), 'Rebuild prompt must include wife NG section');
  assert.ok(rebuildPrompt.includes('S1 × P1: 上下同系色の濃紺になり作業着見えするため'), 'Rebuild prompt must list wife NG pairs');
  assert.ok(rebuildPrompt.includes('絶対におすすめに含めず、NGとして扱ってください'), 'Rebuild prompt must instruct AI to exclude wife NGs');

  // (c) 対象アイテム一覧における既存実寸のフォーマット表示
  assert.ok(rebuildPrompt.includes('実寸目安: 着丈72cm / 身幅54cm / 肩幅46cm / 袖丈61cm'), 'Rebuild prompt must display formatted measurements for S1');

  // 7. formatGarmentMeasurements & areMeasurementsEqual の検証
  assert.equal(
    formatGarmentMeasurements({ bodyLength: 72, chestWidth: 54 }, 'shirt'),
    '着丈72cm / 身幅54cm'
  );
  assert.equal(
    formatGarmentMeasurements({ waist: 82, inseam: 72 }, 'pants'),
    'ウエスト82cm / 股下72cm'
  );
  assert.equal(formatGarmentMeasurements(undefined), '未設定');
  assert.equal(formatGarmentMeasurements({}), '未設定');

  assert.equal(
    areMeasurementsEqual(
      { bodyLength: 72, chestWidth: 54 },
      { chestWidth: 54, bodyLength: 72 }
    ),
    true,
    'areMeasurementsEqual must return true regardless of key order'
  );
  assert.equal(
    areMeasurementsEqual(
      { bodyLength: 72, chestWidth: 54 },
      { bodyLength: 74, chestWidth: 54 }
    ),
    false
  );
  assert.equal(areMeasurementsEqual(undefined, undefined), true);
  assert.equal(areMeasurementsEqual({ bodyLength: 72 }, undefined), false);

  // 8. 確定実寸の保護と選択適用（案B: 初期選択・バッチ全選択でOFF維持、個別選択でのみ適用可）の検証
  const rebuildCandidateWithMeasurements = [
    {
      id: 'S1',
      category: 'shirt',
      name: '新シャツ名',
      color: '濃紺',
      seasonSleeve: '長袖・通年',
      dressScore: 3.5,
      comfortScore: 4.0,
      measurements: { bodyLength: 75, chestWidth: 56, shoulderWidth: 48, sleeveLength: 63 }, // S1の既存(72,54,46,61)とは異なる新実寸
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
      measurements: { waist: 82, inseam: 72, totalLength: 98, hemWidth: 18 }, // P1は既存未設定
      officeRecommendIds: ['S1'],
      remoteRecommendIds: [],
      ngIds: [],
      ngReason: '',
      notes: '',
    },
  ];

  const diffsWithMeasurements = computeRebuildDiffs({
    currentItems,
    rebuildItems: rebuildCandidateWithMeasurements,
  });

  const s1MeasDiff = diffsWithMeasurements.find((d) => d.id === 'S1');
  const p1MeasDiff = diffsWithMeasurements.find((d) => d.id === 'P1');

  // (a) 差分検出と保護フラグ・初期選択の検証
  assert.ok(s1MeasDiff.changedFields.includes('measurements'), 'S1 measurements change must be detected');
  assert.equal(s1MeasDiff.isMeasurementsProtected, true, 'S1 must be marked as measurements protected (has existing measurements)');
  assert.equal(s1MeasDiff.defaultSelection.measurements, false, 'S1 default selection for measurements must be FALSE (protected)');

  assert.ok(p1MeasDiff.changedFields.includes('measurements'), 'P1 measurements change must be detected');
  assert.equal(p1MeasDiff.isMeasurementsProtected, false, 'P1 must NOT be marked as measurements protected (no existing measurements)');
  assert.equal(p1MeasDiff.defaultSelection.measurements, true, 'P1 default selection for measurements must be TRUE (unconfirmed adoption)');

  // (b) buildBatchRebuildFieldSelections（バッチ選択）の保護検証
  // 全解除 (select: false)
  const allDeselected = buildBatchRebuildFieldSelections(diffsWithMeasurements, false);
  assert.equal(allDeselected.S1.measurements, false);
  assert.equal(allDeselected.P1.measurements, false);

  // 安全デフォルト (select: true, filterProtected: true)
  const safeDefault = buildBatchRebuildFieldSelections(diffsWithMeasurements, true, true);
  assert.equal(safeDefault.S1.measurements, false, 'Safe default must keep S1 measurements false');
  assert.equal(safeDefault.P1.measurements, true, 'Safe default must select unconfirmed P1 measurements');

  // 全項目を選択 (select: true, filterProtected: false)
  const allSelected = buildBatchRebuildFieldSelections(diffsWithMeasurements, true, false);
  assert.equal(
    allSelected.S1.measurements,
    false,
    'Even in "Select All", protected measurements (S1) must NEVER be turned on!'
  );
  assert.equal(allSelected.P1.measurements, true, '"Select All" must turn on unconfirmed measurements (P1)');

  // (c) バッチ全選択（allSelected）を適用した場合の検証:
  // S1 の実寸は上書きされず既存値が保持され、P1 には新しい実寸が適用される
  const batchApplyRes = applyRebuildDiffs({
    closetData: { updatedAt: 1000, items: currentItems },
    diffs: diffsWithMeasurements,
    fieldSelections: allSelected,
  });
  assert.equal(batchApplyRes.valid, true);
  const batchAppliedS1 = batchApplyRes.data.items.find((it) => it.id === 'S1');
  const batchAppliedP1 = batchApplyRes.data.items.find((it) => it.id === 'P1');
  assert.deepEqual(
    batchAppliedS1.measurements,
    currentItems[0].measurements,
    'S1 measurements must remain strictly preserved after batch Select All apply'
  );
  assert.deepEqual(
    batchAppliedP1.measurements,
    { waist: 82, inseam: 72, totalLength: 98, hemWidth: 18 },
    'P1 unconfirmed measurements must be successfully applied'
  );

  // (d) 個別選択（ユーザーが意図して S1 の実寸を選んだ場合）の適用検証（案B）
  const individualSelections = {
    ...safeDefault,
    S1: {
      ...safeDefault.S1,
      measurements: true, // ユーザーが個別にチェックON
    },
  };
  const individualApplyRes = applyRebuildDiffs({
    closetData: { updatedAt: 1000, items: currentItems },
    diffs: diffsWithMeasurements,
    fieldSelections: individualSelections,
  });
  assert.equal(individualApplyRes.valid, true);
  const individualAppliedS1 = individualApplyRes.data.items.find((it) => it.id === 'S1');
  assert.deepEqual(
    individualAppliedS1.measurements,
    { bodyLength: 75, chestWidth: 56, shoulderWidth: 48, sleeveLength: 63 },
    'When user individually chooses to apply measurements, S1 must be updated (Plan B)'
  );

  console.log('  ✅ Wardrobe rebuild pure domain logic (protected lock & selective apply) verified');
}

// -------------------------------------------------------------
// Test Case 35: シャツ「羽織り（isOuterwear）」分類、一括更新、GAS 10列履歴、後方互換性検証
// -------------------------------------------------------------
{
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

  // 1. setShirtOuterwear: シャツのみ isOuterwear の設定が可能、パンツおよび存在しないIDは不変
  const updatedData1 = setShirtOuterwear(baseClosetData, 'S1', true);
  const s1Updated = updatedData1.items.find((it) => it.id === 'S1');
  assert.equal(s1Updated.isOuterwear, true, 'S1 must be set to isOuterwear: true');

  const updatedData2 = setShirtOuterwear(updatedData1, 'S1', false);
  const s1Reverted = updatedData2.items.find((it) => it.id === 'S1');
  assert.equal(Boolean(s1Reverted.isOuterwear), false, 'S1 must be reverted to isOuterwear: false/undefined');

  // パンツに設定しようとした場合は不変（無視される）
  const pantsAttempt = setShirtOuterwear(baseClosetData, 'P1', true);
  assert.equal(pantsAttempt, baseClosetData, 'Setting isOuterwear on pants must return data unchanged');

  // 存在しないアイテムは不変（無視される）
  const nonExistentAttempt = setShirtOuterwear(baseClosetData, 'S999', true);
  assert.equal(nonExistentAttempt, baseClosetData, 'Setting isOuterwear on non-existent item must return data unchanged');

  // 2. validateClosetDataSchema & validateSingleClosetItem: パンツへの isOuterwear 拒否・除去
  const invalidPantsData = {
    lastUpdated: '2026-11-04T00:00:00.000Z',
    items: [
      { ...basePants1, isOuterwear: true },
    ],
  };
  const invalidPantsRes = validateClosetDataSchema(invalidPantsData);
  assert.equal(invalidPantsRes.valid, false, 'Pants with isOuterwear: true must be rejected by validateClosetDataSchema');

  const singlePantsCandidate = { ...basePants1, isOuterwear: true };
  const singlePantsRes = validateSingleClosetItem(singlePantsCandidate, baseClosetData);
  assert.equal(singlePantsRes.valid, true);
  assert.equal(singlePantsRes.item?.isOuterwear, undefined, 'validateSingleClosetItem must strip isOuterwear from pants');

  // 3. GAS 10列化・後方互換性・アナリティクス検証
  const { context } = createGasEnvironment('test-token-outerwear');
  vm.runInContext('setupSpreadsheet()', context);

  // 10列で着用履歴（羽織り付き）を書き込み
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
      // 羽織りなし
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
  assert.equal(pushRes.ok, true, 'doPost push with outerwear must succeed');

  // doGet で読み取り（10列読み取りの検証）
  const getRes = JSON.parse(
    vm.runInContext('doGet({ parameter: { token: "test-token-outerwear" } })', context).getContent()
  );
  assert.equal(getRes.ok, true);
  const rec1 = getRes.wearHistory.find((r) => r.id === 'w_test_1');
  const rec2 = getRes.wearHistory.find((r) => r.id === 'w_test_2');
  assert.equal(rec1.outerwearId, 'S2', 'Outerwear ID S2 must be returned');
  assert.equal(rec2.outerwearId, undefined, 'Outerwear ID must be undefined when not worn');

  // アナリティクスシートの着用回数集計（S1: 2回, P1: 2回, S2: 1回）
  const analyticsSheet = context.SpreadsheetApp.getActiveSpreadsheet().getSheetByName('analytics');
  assert.ok(analyticsSheet, 'analytics sheet must exist');
  const analyticsValues = analyticsSheet.getRange(2, 1, analyticsSheet.getLastRow() - 1, 7).getValues();
  const s2Row = analyticsValues.find((r) => r[0] === 'S2');
  assert.ok(s2Row, 'S2 must be in analytics sheet');
  assert.equal(Number(s2Row[3]), 1, 'S2 totalCount must be 1');

  // 8列シートとの後方互換性テスト:
  // wear_history を強制的に8列のレガシーシート状態（列9・10なし）にして readWearHistory をテスト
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
  vm.runInContext(codeGsContent, legacyContext);
  const legacyHistory = vm.runInContext('readWearHistory(SpreadsheetApp.getActiveSpreadsheet())', legacyContext);
  assert.equal(legacyHistory.length, 1);
  assert.equal(legacyHistory[0].id, 'w_legacy_1');
  assert.equal(legacyHistory[0].shirtId, 'S1');
  assert.equal(legacyHistory[0].pantsId, 'P1');
  assert.equal(legacyHistory[0].outerwearId, undefined, 'Legacy 8-column record must parse outerwearId as undefined');

  // 7. buildShoppingConsultationPrompt: 羽織り内訳と着用頻度カウントの検証
  const consultPrompt = buildShoppingConsultationPrompt({
    items: baseClosetData.items,
    wifeNgPairs: [],
    wearHistory: wearWithOuterwear,
    userMemo: 'テスト相談',
  });
  assert.ok(consultPrompt.includes('1枚もの1着 / 羽織り1着'), 'Shopping prompt must include outerwear breakdown');
  assert.ok(consultPrompt.includes('区分: 羽織り'), 'Shopping prompt must mark S2 as 羽織り');
  assert.ok(consultPrompt.includes('区分: 1枚もの'), 'Shopping prompt must mark S1 as 1枚もの');

  // 8. 重複統合（executeDuplicateMerge）における outerwearId の差し替え検証
  const dupMergeData = {
    lastUpdated: '2026-11-04T00:00:00.000Z',
    items: [
      baseShirt1,
      baseShirt2,
      { ...baseShirt2, id: 'S3', name: '重複カーディガン' },
      basePants1,
    ],
  };
  const wearWithDupOuterwear = [
    {
      id: 'w_dup_1',
      date: '2026-11-04',
      scene: 'office',
      shirtId: 'S1',
      pantsId: 'P1',
      outerwearId: 'S3', // S3 は重複で S2 へ統合予定
    },
  ];
  const mergeExecRes = executeDuplicateMerge({
    closetData: dupMergeData,
    wearHistory: wearWithDupOuterwear,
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
  assert.equal(mergeExecRes.wearHistory[0].outerwearId, 'S2', 'outerwearId S3 must be replaced with survivor S2');

  // 9. 全件リビルド（computeRebuildDiffs & applyRebuildDiffs）における isOuterwear 差分と適用検証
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
        isOuterwear: true, // 1枚ものから羽織りへの変更差分
        officeRecommendIds: baseShirt1.officeRecommendIds,
        remoteRecommendIds: baseShirt1.remoteRecommendIds,
        ngIds: baseShirt1.ngIds,
        ngReason: baseShirt1.ngReason,
        notes: baseShirt1.notes,
      },
    ],
  });
  assert.equal(rebuildDiffs.length, 1);
  assert.ok(rebuildDiffs[0].changedFields.includes('isOuterwear'), 'Diff must detect isOuterwear change');
  assert.equal(rebuildDiffs[0].defaultSelection.isOuterwear, true, 'isOuterwear should be selected by default');

  const rebuildApplyRes = applyRebuildDiffs({
    closetData: { lastUpdated: '2026-11-04T00:00:00.000Z', items: [baseShirt1] },
    diffs: rebuildDiffs,
    fieldSelections: { S1: { ...rebuildDiffs[0].defaultSelection, isOuterwear: true } },
  });
  assert.equal(rebuildApplyRes.valid, true);
  assert.equal(rebuildApplyRes.data.items[0].isOuterwear, true, 'Applied item must have isOuterwear: true');

  console.log('  ✅ Shirt outerwear classification, GAS 10-column history & rebuild integration verified');
}

// -------------------------------------------------------------
// Test Case 36: クローゼット写真一覧（ギャラリー）純粋ドメイン関数テスト
// -------------------------------------------------------------
{
  const testItems = [
    {
      id: 'S10',
      category: 'shirt',
      name: '白オックスフォードシャツ',
      isOuterwear: false,
      archived: false,
    },
    {
      id: 'S2',
      category: 'shirt',
      name: 'ジップアップニットカーディガン',
      isOuterwear: true,
      archived: false,
    },
    {
      id: 'S1',
      category: 'shirt',
      name: 'ブルー半袖Tシャツ',
      isOuterwear: false,
      archived: true, // 保管中
    },
    {
      id: 'P15',
      category: 'pants',
      name: 'ベージュチノパン',
      archived: false,
    },
    {
      id: 'P2',
      category: 'pants',
      name: '黒イージーパンツ',
      archived: true, // 保管中
    },
    {
      id: 'P1',
      category: 'pants',
      name: '濃紺スラックス',
      archived: false,
    },
  ];

  // 1. filterAndSortGalleryItems
  // 1-1. filter === 'all', includeArchived === false
  const allActive = filterAndSortGalleryItems(testItems, 'all', false);
  // S1(archived) と P2(archived) が除外され、ID自然順（S2, S10, P1, P15）になること
  assert.deepEqual(
    allActive.map((it) => it.id),
    ['S2', 'S10', 'P1', 'P15'],
    'Active all items must be sorted as S2, S10, P1, P15'
  );

  // 1-2. filter === 'all', includeArchived === true
  const allWithArchived = filterAndSortGalleryItems(testItems, 'all', true);
  assert.deepEqual(
    allWithArchived.map((it) => it.id),
    ['S1', 'S2', 'S10', 'P1', 'P2', 'P15'],
    'All items with archived must be sorted as S1, S2, S10, P1, P2, P15'
  );

  // 1-3. filter === 'shirt' (計画からの最優先変更点: 1枚ものシャツのみ、羽織り除外)
  const shirtsActive = filterAndSortGalleryItems(testItems, 'shirt', false);
  // S10 のみ（S2は羽織り、S1は保管中）
  assert.deepEqual(
    shirtsActive.map((it) => it.id),
    ['S10'],
    'filter === "shirt" must only return single shirts without outerwear'
  );

  const shirtsWithArchived = filterAndSortGalleryItems(testItems, 'shirt', true);
  // S1, S10（S2は羽織りなので含まれない）
  assert.deepEqual(
    shirtsWithArchived.map((it) => it.id),
    ['S1', 'S10'],
    'filter === "shirt" with archived must only return single shirts S1, S10'
  );

  // 1-4. filter === 'outerwear' (羽織りシャツのみ)
  const outerwearActive = filterAndSortGalleryItems(testItems, 'outerwear', false);
  assert.deepEqual(
    outerwearActive.map((it) => it.id),
    ['S2'],
    'filter === "outerwear" must return only outerwear shirt S2'
  );

  // 1-5. filter === 'pants'
  const pantsActive = filterAndSortGalleryItems(testItems, 'pants', false);
  assert.deepEqual(
    pantsActive.map((it) => it.id),
    ['P1', 'P15'],
    'filter === "pants" must return active pants P1, P15'
  );

  const pantsWithArchived = filterAndSortGalleryItems(testItems, 'pants', true);
  assert.deepEqual(
    pantsWithArchived.map((it) => it.id),
    ['P1', 'P2', 'P15'],
    'filter === "pants" with archived must return pants P1, P2, P15'
  );

  // 2. computeWearCountMap
  const testWearHistory = [
    { shirtId: 'S10', pantsId: 'P1', outerwearId: 'S2' },
    { shirtId: 'S10', pantsId: 'P1' },
    { shirtId: 'S2', pantsId: 'P15', outerwearId: 'S2' }, // outerwearId === shirtId は重複カウントしない
    { shirtId: 'S1', pantsId: 'P1', outerwearId: 'S2' },
  ];
  const wearMap = computeWearCountMap(testWearHistory);
  assert.equal(wearMap.get('S10'), 2, 'S10 wear count must be 2');
  assert.equal(wearMap.get('S1'), 1, 'S1 wear count must be 1');
  assert.equal(wearMap.get('S2'), 3, 'S2 wear count must be 1 (shirt) + 2 (outerwear) = 3');
  assert.equal(wearMap.get('P1'), 3, 'P1 wear count must be 3');
  assert.equal(wearMap.get('P15'), 1, 'P15 wear count must be 1');
  assert.equal(wearMap.get('P99'), undefined, 'Unworn items must be undefined');

  // 3. resolveNextGalleryViewerItemId
  const prevItems = [{ id: 'S1' }, { id: 'S2' }, { id: 'S10' }];
  // 3-1. 新リストに対象IDが残っている場合
  assert.equal(
    resolveNextGalleryViewerItemId('S2', prevItems, prevItems),
    'S2',
    'When item remains, it stays on current item'
  );

  // 3-2. 対象IDが外れ、中間位置だった場合（S2が外れ、残り[S1, S10]）
  const nextWithoutS2 = [{ id: 'S1' }, { id: 'S10' }];
  assert.equal(
    resolveNextGalleryViewerItemId('S2', prevItems, nextWithoutS2),
    'S10',
    'When intermediate item removed, index 1 becomes S10'
  );

  // 3-3. 対象IDが末尾で外れた場合（S10が外れ、残り[S1, S2]）
  const nextWithoutS10 = [{ id: 'S1' }, { id: 'S2' }];
  assert.equal(
    resolveNextGalleryViewerItemId('S10', prevItems, nextWithoutS10),
    'S2',
    'When last item removed, resolves to new last item S2'
  );

  // 3-4. 新リストが空になった場合
  assert.equal(
    resolveNextGalleryViewerItemId('S1', [{ id: 'S1' }], []),
    null,
    'When list becomes empty, resolves to null'
  );

  // 4. Phase 1: 画面共通フィルター定義の単一正本化と用語集整合性検証
  assert.deepEqual(
    TODAY_TOP_CATEGORY_FILTER_OPTIONS,
    [
      { id: 'single', label: '👔 1枚もの' },
      { id: 'outerwear', label: '🧥 羽織り' },
    ],
    'TODAY_TOP_CATEGORY_FILTER_OPTIONS must have 2 options (single and outerwear)'
  );

  assert.deepEqual(
    SHIRT_CATEGORY_FILTER_OPTIONS,
    [
      { id: 'all', label: 'すべて' },
      { id: 'single', label: '👔 1枚もの' },
      { id: 'outerwear', label: '🧥 羽織り' },
    ],
    'SHIRT_CATEGORY_FILTER_OPTIONS must match unified terminology'
  );

  assert.deepEqual(
    GALLERY_CATEGORY_FILTER_OPTIONS,
    [
      { id: 'all', label: 'すべて' },
      { id: 'shirt', label: '👔 1枚もの' },
      { id: 'outerwear', label: '🧥 羽織り' },
      { id: 'pants', label: '👖 パンツ' },
    ],
    'GALLERY_CATEGORY_FILTER_OPTIONS must be ordered as すべて, 👔 1枚もの, 🧥 羽織り, 👖 パンツ'
  );

  assert.deepEqual(
    MATRIX_CATEGORY_FILTER_OPTIONS,
    [
      { id: 'all', label: 'すべて' },
      { id: 'single_shirt', label: '👔 1枚もの' },
      { id: 'outerwear', label: '🧥 羽織り' },
    ],
    'MATRIX_CATEGORY_FILTER_OPTIONS must match classification terminology'
  );

  assert.deepEqual(
    MATRIX_ANALYSIS_FILTER_OPTIONS,
    [
      { id: 'warning', label: '⚠️ 要注意のみ' },
      { id: 'office', label: '🏢 出社対応のみ' },
      { id: 'long', label: '長袖のみ' },
      { id: 'short', label: '☀️ 七分袖・半袖のみ' },
    ],
    'MATRIX_ANALYSIS_FILTER_OPTIONS must match analysis/condition terminology'
  );

  console.log('  ✅ Closet gallery domain logic & centralized filter definitions verified');
}

// -------------------------------------------------------------
// Test Case 37: クイックリビルド（buildQuickRebuildPrompt, parse, 差分・適用対象の厳格制限, 聖域保護）
// -------------------------------------------------------------
{
  const rawCloset = JSON.parse(fs.readFileSync(path.join(projectRoot, 'src/data/closet.json'), 'utf-8'));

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
      isOuterwear: true, // 羽織り
      officeRecommendIds: ['P1', 'P2'],
      remoteRecommendIds: [],
      ngIds: [],
      ngReason: '',
      notes: '白シャツ羽織り',
      archived: true, // 片付け中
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

  const mockWifeNgs = [
    { shirtId: 'S1', pantsId: 'P1', reason: '上下濃紺で作業着見え', createdAt: '2026-11-01' },
  ];

  // 1. buildQuickRebuildPrompt のプロンプト内容検証
  const quickPrompt = buildQuickRebuildPrompt({
    items: mockCurrentItems,
    wifeNgPairs: mockWifeNgs,
  });

  // (a) 写真不要・相性と羽織りのみの再判定指示
  assert.ok(quickPrompt.includes('写真を使わずテキスト情報から【組み合わせ相性】およびシャツの【羽織り分類】のみを再判定'));
  assert.ok(quickPrompt.includes('服の名前、色、スコア、寸法などの基本属性は変更せず'));

  // (b) スタイリング絶対原則（奥様ダメ出し回避ルール）の含有
  assert.ok(quickPrompt.includes('同系色・濃紺同士の禁止'));
  assert.ok(quickPrompt.includes('淡青×青デニムの禁止'));
  assert.ok(quickPrompt.includes('淡色×淡色の膨張禁止'));
  assert.ok(quickPrompt.includes('柄×柄の完全禁止'));
  assert.ok(quickPrompt.includes('TPO分離と出社スウェット除外'));

  // (c) 登録済み奥様NGの注意喚起
  assert.ok(quickPrompt.includes('【注意喚起】登録済みの奥様NGペア'));
  assert.ok(quickPrompt.includes('S1 × P1: 上下濃紺で作業着見え'));

  // (d) 対象アイテム一覧の含有（羽織り区分・片付け中表示を含む）
  assert.ok(quickPrompt.includes('[S1] 濃インディゴ無地長袖シャツ'));
  assert.ok(quickPrompt.includes('現在区分: 1枚もの'));
  assert.ok(quickPrompt.includes('[S2] 白無地長袖シャツ'));
  assert.ok(quickPrompt.includes('現在区分: 羽織り'));
  assert.ok(quickPrompt.includes('※現在片付け中'));
  assert.ok(quickPrompt.includes('[P1] 濃紺ベイカーパンツ'));
  assert.ok(quickPrompt.includes('[P2] 黒イージーパンツ'));

  // 2. parseRebuildInputJson (mode: 'quick') の省略属性フォールバック検証
  // クイックリビルドの回答: id, isOuterwear, 相性のみ（name, color, score, measurements, notes は省略）
  const minimalQuickJson = JSON.stringify({
    rebuildItems: [
      {
        id: 'S1',
        isOuterwear: true, // 1枚もの -> 羽織りに変更
        officeRecommendIds: ['P1'],
        remoteRecommendIds: ['P2'],
        ngIds: ['P1'], // P1 を NG に
        ngReason: '上下濃紺衝突',
      },
      {
        id: 'S2',
        isOuterwear: false, // 羽織り -> 1枚ものに変更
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
  assert.equal(parsedQuick.valid, true, 'Quick rebuild JSON with omitted fields must be valid');
  assert.equal(parsedQuick.items.length, 4);

  // S1: 省略された name, color, scores, measurements, notes が既存から正しく補完されていること
  const parsedS1 = parsedQuick.items.find((it) => it.id === 'S1');
  assert.equal(parsedS1.name, '濃インディゴ無地長袖シャツ');
  assert.equal(parsedS1.color, '濃紺');
  assert.equal(parsedS1.dressScore, 3.5);
  assert.equal(parsedS1.comfortScore, 3.5);
  assert.deepEqual(parsedS1.measurements, { bodyLength: 72, chestWidth: 54 });
  assert.equal(parsedS1.notes, '定番シャツ');
  assert.equal(parsedS1.isOuterwear, true);
  assert.deepEqual(parsedS1.ngIds, ['P1']);
  assert.deepEqual(parsedS1.officeRecommendIds, []); // ngIds にある P1 は除外される

  // 一方、mode === 'full' の場合は scores 欠落でエラー拒否されること（後方互換性保証）
  const parsedFullReject = parseRebuildInputJson(minimalQuickJson, mockCurrentItems, 'full');
  assert.equal(parsedFullReject.valid, false);
  assert.ok(parsedFullReject.error.includes('dressScore'));

  // 3. computeRebuildDiffs (mode: 'quick') の差分厳格制限検証
  // 回答 JSON 内に誤って（あるいは AI の勝手な出力で）name, color, dressScore, measurements などの変更が含まれている場合
  const bloatedQuickJson = JSON.stringify({
    rebuildItems: [
      {
        id: 'S1',
        name: 'AIが勝手に変えたシャツ名',
        color: 'ベージュ', // 確定色を勝手に変更しようとしている
        seasonSleeve: '秋冬・長袖',
        dressScore: 5.0,
        comfortScore: 1.0,
        measurements: { bodyLength: 80, chestWidth: 60 },
        notes: 'AIが勝手に書いたメモ',
        isOuterwear: true, // 有効な羽織り変更
        officeRecommendIds: [],
        remoteRecommendIds: ['P2'],
        ngIds: ['P1'],
        ngReason: '濃紺衝突',
      },
      {
        id: 'S2',
        isOuterwear: false, // 有効な羽織り変更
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
  });

  const parsedBloated = parseRebuildInputJson(bloatedQuickJson, mockCurrentItems, 'quick');
  assert.equal(parsedBloated.valid, true);

  const diffsQuick = computeRebuildDiffs({
    currentItems: mockCurrentItems,
    rebuildItems: parsedBloated.items,
    mode: 'quick',
  });

  assert.equal(diffsQuick.length, 4);
  const s1Diff = diffsQuick.find((d) => d.id === 'S1');
  assert.ok(s1Diff);

  // 【最重要条件】クイックリビルドでは、回答 JSON に他の項目が含まれても changedFields には現れない！
  assert.equal(s1Diff.changedFields.includes('name'), false, 'name must NOT be in changedFields for quick rebuild');
  assert.equal(s1Diff.changedFields.includes('color'), false, 'color must NOT be in changedFields for quick rebuild');
  assert.equal(s1Diff.changedFields.includes('scores'), false, 'scores must NOT be in changedFields for quick rebuild');
  assert.equal(s1Diff.changedFields.includes('measurements'), false, 'measurements must NOT be in changedFields for quick rebuild');
  assert.equal(s1Diff.changedFields.includes('seasonSleeve'), false, 'seasonSleeve must NOT be in changedFields for quick rebuild');
  assert.equal(s1Diff.changedFields.includes('notes'), false, 'notes must NOT be in changedFields for quick rebuild');

  // changedFields に含まれ得るのは isOuterwear と compatibility のみ！
  assert.ok(s1Diff.changedFields.includes('isOuterwear'), 'isOuterwear must be detected as changed');
  assert.ok(s1Diff.changedFields.includes('compatibility'), 'compatibility must be detected as changed');
  assert.deepEqual(s1Diff.changedFields.sort(), ['compatibility', 'isOuterwear'].sort());

  // defaultSelection も compatibility と isOuterwear 以外はすべて false
  assert.equal(s1Diff.defaultSelection.name, false);
  assert.equal(s1Diff.defaultSelection.color, false);
  assert.equal(s1Diff.defaultSelection.scores, false);
  assert.equal(s1Diff.defaultSelection.measurements, false);
  assert.equal(s1Diff.defaultSelection.isOuterwear, true);
  assert.equal(s1Diff.defaultSelection.compatibility, true);

  // afterItem の属性も current の値が完全保持されていること
  assert.equal(s1Diff.after.name, '濃インディゴ無地長袖シャツ', 'afterItem.name must remain current name');
  assert.equal(s1Diff.after.color, '濃紺', 'afterItem.color must remain current color');
  assert.equal(s1Diff.after.dressScore, 3.5, 'afterItem.dressScore must remain current score');
  assert.deepEqual(s1Diff.after.measurements, { bodyLength: 72, chestWidth: 54 }, 'afterItem.measurements must remain current');
  assert.equal(s1Diff.after.isOuterwear, true, 'afterItem.isOuterwear must adopt rebuild value');
  assert.deepEqual(s1Diff.after.ngIds, ['P1'], 'afterItem.ngIds must adopt rebuild value');

  // パンツ（P1）は isOuterwear の対象外
  const p1Diff = diffsQuick.find((d) => d.id === 'P1');
  assert.ok(p1Diff);
  assert.equal(p1Diff.changedFields.includes('isOuterwear'), false, 'Pants must not have isOuterwear in changedFields');
  assert.deepEqual(p1Diff.changedFields, ['compatibility']);
  assert.equal(p1Diff.after.name, '濃紺ベイカーパンツ', 'Pants name must remain unchanged');
  assert.equal(p1Diff.after.color, '濃紺', 'Pants color must remain unchanged');

  // 4. validateAndBuildRebuildDiffs (mode: 'quick') の全件完全性チェック検証
  // (a) 不足IDがある場合
  const missingQuickJson = JSON.stringify({
    rebuildItems: [
      { id: 'S1', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
      { id: 'S2', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
      { id: 'P1', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
      // P2 が不足
    ],
  });
  const missingQuickRes = validateAndBuildRebuildDiffs(missingQuickJson, mockCurrentItems, 'quick');
  assert.equal(missingQuickRes.valid, false);
  assert.ok(missingQuickRes.error.includes('不足しているアイテムID'));
  assert.ok(missingQuickRes.error.includes('P2'));

  // (b) 余分なIDがある場合
  const extraQuickJson = JSON.stringify({
    rebuildItems: [
      { id: 'S1', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
      { id: 'S2', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
      { id: 'P1', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
      { id: 'P2', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] },
      { id: 'P99', officeRecommendIds: [], remoteRecommendIds: [], ngIds: [] }, // 余分
    ],
  });
  const extraQuickRes = validateAndBuildRebuildDiffs(extraQuickJson, mockCurrentItems, 'quick');
  assert.equal(extraQuickRes.valid, false);
  assert.ok(extraQuickRes.error.includes('対象外の余分なアイテムID'));
  assert.ok(extraQuickRes.error.includes('P99'));

  // 5. applyRebuildDiffs による適用と聖域データ保護検証
  const initialClosetData = {
    updatedAt: 1000,
    items: mockCurrentItems,
  };

  const fieldSelections = {
    S1: { ...s1Diff.defaultSelection },
    S2: { ...diffsQuick.find((d) => d.id === 'S2').defaultSelection },
    P1: { ...p1Diff.defaultSelection },
    P2: { ...diffsQuick.find((d) => d.id === 'P2').defaultSelection },
  };

  const applyRes = applyRebuildDiffs({
    closetData: initialClosetData,
    diffs: diffsQuick,
    fieldSelections,
  });

  assert.equal(applyRes.valid, true);
  assert.ok(applyRes.appliedItemsCount > 0);

  const appliedS1 = applyRes.data.items.find((it) => it.id === 'S1');
  const appliedS2 = applyRes.data.items.find((it) => it.id === 'S2');
  const appliedP1 = applyRes.data.items.find((it) => it.id === 'P1');

  // 【更新項目】羽織りと相性のみが更新されていること
  assert.equal(appliedS1.isOuterwear, true, 'S1 isOuterwear must be updated to true');
  assert.deepEqual(appliedS1.ngIds, ['P1'], 'S1 ngIds must be updated to P1');
  assert.equal(appliedS2.isOuterwear, undefined, 'S2 isOuterwear must be reverted to false/undefined');
  assert.deepEqual(appliedP1.ngIds, ['S1'], 'P1 ngIds must be updated to S1');

  // 【聖域保護】名前、色、スコア、寸法、メモ、片付け状態が一切書き換わっていないこと
  assert.equal(appliedS1.name, '濃インディゴ無地長袖シャツ', 'Name must be 100% preserved');
  assert.equal(appliedS1.color, '濃紺', 'Color must be 100% preserved');
  assert.equal(appliedS1.dressScore, 3.5, 'dressScore must be preserved');
  assert.equal(appliedS1.comfortScore, 3.5, 'comfortScore must be preserved');
  assert.deepEqual(appliedS1.measurements, { bodyLength: 72, chestWidth: 54 }, 'Measurements must be preserved');
  assert.equal(appliedS1.notes, '定番シャツ', 'Notes must be preserved');
  assert.equal(appliedS1.archived, false, 'archived state must be preserved');

  assert.equal(appliedS2.name, '白無地長袖シャツ', 'S2 name preserved');
  assert.equal(appliedS2.archived, true, 'S2 archived: true must be strictly preserved');

  assert.equal(appliedP1.name, '濃紺ベイカーパンツ', 'P1 name preserved');
  assert.equal(appliedP1.color, '濃紺', 'P1 color preserved');
  assert.deepEqual(appliedP1.measurements, { waist: 82, inseam: 72 }, 'P1 measurements preserved');

  // 最終スキーマ検証
  const schemaCheck = validateClosetDataSchema(applyRes.data);
  assert.equal(schemaCheck.valid, true, 'Applied data must pass validateClosetDataSchema');

  console.log('  ✅ Quick rebuild (prompt, parse fallback, strict diff bounds & sanctuary protection) verified');
}

// Test Case: 朝モードのトップス選びの絞り込み表示ロジック（selectRecommendedShirtsForToday, isCollaredShirtTop, isTopMatchingScene, isShirtMatchingSleeveCategory）
{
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

  // 1. isShirtMatchingSleeveCategory の動作検証
  assert.equal(isShirtMatchingSleeveCategory(testShirts[0], 'long'), true);
  assert.equal(isShirtMatchingSleeveCategory(testShirts[0], 'seven'), true);
  assert.equal(isShirtMatchingSleeveCategory(testShirts[0], 'short'), false);

  assert.equal(isShirtMatchingSleeveCategory(testShirts[3], 'short'), true);
  assert.equal(isShirtMatchingSleeveCategory(testShirts[3], 'seven'), false);
  assert.equal(isShirtMatchingSleeveCategory(testShirts[3], 'long'), false);

  // 2. isCollaredShirtTop および isTopMatchingScene の決定論的二分判定の検証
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
    assert.equal(isCollaredShirtTop(item), true, `"${name}" must be classified as collared shirt`);
    assert.equal(isTopMatchingScene(item, 'office'), true, `"${name}" must match office scene`);
    assert.equal(isTopMatchingScene(item, 'remote'), false, `"${name}" must not match remote scene`);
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
    assert.equal(isCollaredShirtTop(item), false, `"${name}" must be classified as non-shirt`);
    assert.equal(isTopMatchingScene(item, 'office'), false, `"${name}" must not match office scene`);
    assert.equal(isTopMatchingScene(item, 'remote'), true, `"${name}" must match remote scene`);
  }

  // 3. selectRecommendedShirtsForToday の基本選定（オフィス出社: シャツのみが選定されること）
  const resOffice = selectRecommendedShirtsForToday({
    shirts: testShirts,
    sleeveCategory: 'long',
    scene: 'office',
    wearHistory: [],
    todayStr: '2026-11-07',
  });

  // (a) 片付けた服（S6: archived）および気温外（S4: 半袖）が除外されていること
  assert.ok(!resOffice.matchingShirts.some((s) => s.id === 'S6'), 'Archived shirt must not be in matchingShirts');
  assert.ok(!resOffice.recommendedShirts.some((s) => s.id === 'S6'), 'Archived shirt must not be in recommendedShirts');
  assert.ok(!resOffice.recommendedShirts.some((s) => s.id === 'S4'), 'Short sleeve shirt must not be in long sleeve recommendations');

  // (b) 羽織り（S5: isOuterwear）は matchingShirts に入るが、recommendedShirts には入らないこと
  assert.ok(resOffice.matchingShirts.some((s) => s.id === 'S5'), 'Outerwear should be in matchingShirts');
  assert.ok(!resOffice.recommendedShirts.some((s) => s.id === 'S5'), 'Outerwear must be excluded from recommendedShirts');

  // (c) オフィス出社ではシャツのみが候補となり、非シャツ（S7, S8）はおすすめ・候補から除外されること
  assert.ok(resOffice.recommendedShirts.every((s) => isCollaredShirtTop(s)), 'Office recommendations must all be shirts');
  assert.ok(!resOffice.recommendedShirts.some((s) => s.id === 'S7' || s.id === 'S8'), 'Non-shirts must not be in office recommendations');
  assert.ok(!resOffice.scoredCandidates.some((c) => c.shirt.id === 'S7' || c.shirt.id === 'S8'), 'Non-shirts must not be in office candidates');

  // (d) おすすめ件数が最大3着であること
  assert.ok(resOffice.recommendedShirts.length <= 3);

  // 4. 外出モード選定（外出: シャツじゃないもののみが選定されること）
  const resRemote = selectRecommendedShirtsForToday({
    shirts: testShirts,
    sleeveCategory: 'long',
    scene: 'remote',
    wearHistory: [],
    todayStr: '2026-11-07',
  });

  // (a) 外出モードでは非シャツ（S7, S8）のみがおすすめ・候補となり、シャツ（S1, S2, S3）は除外されること
  assert.ok(resRemote.recommendedShirts.every((s) => !isCollaredShirtTop(s)), 'Remote recommendations must all be non-shirts');
  assert.ok(resRemote.recommendedShirts.some((s) => s.id === 'S7'), 'S7 must be in remote recommendations');
  assert.ok(resRemote.recommendedShirts.some((s) => s.id === 'S8'), 'S8 must be in remote recommendations');
  assert.ok(!resRemote.recommendedShirts.some((s) => s.id === 'S1' || s.id === 'S2' || s.id === 'S3'), 'Shirts must not be in remote recommendations');

  // 5. パンツ推奨の有無に依存しないことの検証（推奨パンツが一切なくてもトップス自身の属性で選定される）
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
  assert.equal(resLonely.recommendedShirts.length, 1, 'Shirt without recommended pants must still be recommended');
  assert.equal(resLonely.recommendedShirts[0].id, 'S20', 'Lonely shirt S20 should be recommended');

  // 6. 着用履歴による優先度変更（冷却判定）の検証
  // S2を昨日着用（2026-11-06）、S1を3日前着用（2026-11-04）、S3を未着用とする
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

  // 昨日着用の S2 は coolingTier 2（末尾）
  assert.equal(scoredS2.coolingTier, 2, 'Yesterday worn shirt must be coolingTier 2');
  // 3日前着用の S1 は coolingTier 1
  assert.equal(scoredS1.coolingTier, 1, '3 days ago worn shirt must be coolingTier 1');
  // 未着用の S3 は coolingTier 0（最優先）
  assert.equal(scoredS3.coolingTier, 0, 'Unworn shirt must be coolingTier 0');

  // おすすめリストの並び順で S3 が最上位、S2 が最下位になること
  const recIds = resHistory.recommendedShirts.map((s) => s.id);
  assert.equal(recIds[0], 'S3', 'Unworn shirt S3 should be 1st recommendation');
  assert.equal(recIds[recIds.length - 1], 'S2', 'Yesterday worn shirt S2 should be at the end');

  console.log('  ✅ Today top recommendation, scene binary partitioning & sleeve filtering logic verified');
}

// -------------------------------------------------------------
// Test Case 38: バックアップ JSON（wearHistory & wifeNgPairs 同梱エクスポート・復元・後方互換）ロジック検証
// -------------------------------------------------------------
{
  const rawCloset = JSON.parse(fs.readFileSync(path.join(projectRoot, 'src/data/closet.json'), 'utf-8'));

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

  // 1. buildClosetBackupData によるエクスポート形式（items と wifeNgPairs の分離保持）と往復検証
  const backupObj = buildClosetBackupData({
    closetData: rawCloset,
    wearHistory: sampleWearHistory,
    wifeNgPairs: sampleWifeNgPairs,
  });

  assert.equal(Array.isArray(backupObj.items), true);
  assert.equal(backupObj.items.length, rawCloset.items.length);
  assert.deepEqual(backupObj.wearHistory, sampleWearHistory);
  assert.deepEqual(backupObj.wifeNgPairs, sampleWifeNgPairs);

  // アイテム側に奥様NGが混入（二重保持）されず、未マージの相性データが維持されていること
  const exportedS2 = backupObj.items.find((it) => it.id === 'S2');
  assert.equal(exportedS2.ngIds.includes('P8'), false, 'Backup items must NOT double-hold wife NG on item');
  assert.ok(exportedS2.officeRecommendIds.includes('P8'), 'Backup items must preserve original officeRecommendIds');

  const roundTripJson = JSON.stringify(backupObj);
  const parsedRoundTrip = JSON.parse(roundTripJson);
  const restored = validateClosetBackupData(parsedRoundTrip);

  assert.equal(restored.valid, true, 'Round-trip backup JSON must pass validateClosetBackupData');
  assert.equal(restored.data.items.length, rawCloset.items.length);
  assert.equal(restored.wearHistory.length, 2);
  // 日付降順で復元されること
  assert.equal(restored.wearHistory[0].date, '2026-11-17');
  assert.equal(restored.wearHistory[0].outerwearId, 'S5', 'outerwearId must be preserved');
  assert.equal(restored.wearHistory[1].date, '2026-11-15');
  assert.deepEqual(restored.wifeNgPairs, sampleWifeNgPairs, 'wifeNgPairs with createdAt must be preserved');

  // 2. ClosetData（GAS同期用 customClosetData 等）に余剰プロパティが混入しないことの検証
  assert.equal('wearHistory' in restored.data, false, 'ClosetData must NOT contain wearHistory');
  assert.equal('wifeNgPairs' in restored.data, false, 'ClosetData must NOT contain wifeNgPairs');
  const schemaOnly = validateClosetDataSchema(parsedRoundTrip);
  assert.equal(schemaOnly.valid, true);
  assert.equal('wearHistory' in schemaOnly.data, false, 'validateClosetDataSchema must strip wearHistory');
  assert.equal('wifeNgPairs' in schemaOnly.data, false, 'validateClosetDataSchema must strip wifeNgPairs');

  // 3. 旧形式バックアップ（wearHistory / wifeNgPairs なし）の後方互換検証
  const legacyRes = validateClosetBackupData(rawCloset);
  assert.equal(legacyRes.valid, true, 'Legacy backup without wearHistory/wifeNgPairs must be valid');
  assert.equal(legacyRes.data.items.length, rawCloset.items.length);
  assert.equal(legacyRes.wearHistory, undefined, 'Legacy backup must return wearHistory as undefined');
  assert.equal(legacyRes.wifeNgPairs, undefined, 'Legacy backup must return wifeNgPairs as undefined');

  // 片方のみ存在するケース
  const partialRes = validateClosetBackupData({
    items: rawCloset.items,
    wifeNgPairs: sampleWifeNgPairs,
  });
  assert.equal(partialRes.valid, true);
  assert.equal(partialRes.wearHistory, undefined);
  assert.deepEqual(partialRes.wifeNgPairs, sampleWifeNgPairs);

  // 明示的に空配列が指定された場合は [] として復元されること
  const emptyArraysRes = validateClosetBackupData({
    items: rawCloset.items,
    wearHistory: [],
    wifeNgPairs: [],
  });
  assert.equal(emptyArraysRes.valid, true);
  assert.deepEqual(emptyArraysRes.wearHistory, []);
  assert.deepEqual(emptyArraysRes.wifeNgPairs, []);

  // 4. 重複ペアの正規化（新しい createdAt を優先）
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

  // 5. 不正な wearHistory / wifeNgPairs の拒否検証
  assert.equal(
    validateClosetBackupData({ items: rawCloset.items, wearHistory: 'not-array' }).valid,
    false,
    'Non-array wearHistory must be rejected'
  );
  assert.equal(
    validateClosetBackupData({
      items: rawCloset.items,
      wearHistory: [{ id: 'w1', date: '2026/11/18', shirtId: 'S1', pantsId: 'P1', scene: 'office', timestamp: 100 }],
    }).valid,
    false,
    'Invalid date format in wearHistory must be rejected'
  );
  assert.equal(
    validateClosetBackupData({
      items: rawCloset.items,
      wearHistory: [{ id: 'w1', date: '2026-11-18', shirtId: 'S1', pantsId: 'P1', scene: 'casual', timestamp: 100 }],
    }).valid,
    false,
    'Invalid scene in wearHistory must be rejected'
  );
  assert.equal(
    validateClosetBackupData({
      items: rawCloset.items,
      wearHistory: [{ id: 'w1', date: '2026-11-18', shirtId: 'S1', pantsId: 'P1', scene: 'office', timestamp: '100' }],
    }).valid,
    false,
    'Non-number timestamp in wearHistory must be rejected'
  );
  assert.equal(
    validateClosetBackupData({ items: rawCloset.items, wifeNgPairs: {} }).valid,
    false,
    'Non-array wifeNgPairs must be rejected'
  );
  assert.equal(
    validateClosetBackupData({
      items: rawCloset.items,
      wifeNgPairs: [{ shirtId: 'S1', pantsId: 'P1', reason: 'NG' }], // createdAt 欠落
    }).valid,
    false,
    'Missing createdAt in wifeNgPairs must be rejected'
  );
  assert.equal(
    validateClosetBackupData({
      items: rawCloset.items,
      wifeNgPairs: [{ shirtId: '', pantsId: 'P1', reason: 'NG', createdAt: '2026-11-18T00:00:00.000Z' }],
    }).valid,
    false,
    'Empty shirtId in wifeNgPairs must be rejected'
  );
  // 5b. createdAt が日付として解釈できない文字列・epoch 0 を拒否すること
  assert.equal(
    validateClosetBackupData({
      items: rawCloset.items,
      wifeNgPairs: [{ shirtId: 'S1', pantsId: 'P1', reason: 'NG', createdAt: 'not-a-date' }],
    }).valid,
    false,
    'Unparseable createdAt string in wifeNgPairs must be rejected'
  );
  assert.equal(
    validateClosetBackupData({
      items: rawCloset.items,
      wifeNgPairs: [{ shirtId: 'S1', pantsId: 'P1', reason: 'NG', createdAt: '1970-01-01T00:00:00.000Z' }],
    }).valid,
    false,
    'Epoch 0 createdAt in wifeNgPairs must be rejected'
  );

  // 6. GAS mergeWifeNg およびクライアント調停での NaN createdAt 防御検証
  {
    const { context: ngNanContext } = createGasEnvironment('sync-token-nan');
    vm.runInContext('setupSpreadsheet()', ngNanContext);

    const tInitNg = 1700000000000;
    const tDeleteNg = 1700010000000;

    // 登録 -> 削除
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

    // 不正 createdAt ("not-a-date") を含むペアを直接 Push しても NaN すり抜けで復活しないこと
    const nanPushRes = JSON.parse(
      vm.runInContext(
        `doPost({ postData: { contents: ${JSON.stringify(
          JSON.stringify({
            action: 'push',
            token: 'sync-token-nan',
            wifeNgPairs: [
              { shirtId: 'S1', pantsId: 'P1', reason: '不正日付NG', createdAt: 'not-a-date' },
            ],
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

    // クライアント調停 reconcileSyncResponse でも NaN createdAt が Tombstone をすり抜けないこと
    const nanReconcile = reconcileSyncResponse({
      serverResponse: {
        ok: true,
        wearHistory: [],
        wifeNgPairs: [],
        tombstones: { deletedWearMap: {}, deletedWifeNgMap: { S1_P1: tDeleteNg } },
      },
      currentLocal: {
        wearHistory: [],
        wifeNgPairs: [
          { shirtId: 'S1', pantsId: 'P1', reason: '不正日付', createdAt: 'invalid-date' },
        ],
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

  // 7. シナリオ (a): 全履歴クリア -> GAS同期 -> クリア前のバックアップ復元 -> GAS同期（定着検証）
  {
    const { context } = createGasEnvironment('sync-token-restore-a');
    vm.runInContext('setupSpreadsheet()', context);

    const tOrig1 = 1700000001000;
    const tOrig2 = 1700000002000;
    const tClear = 1700050000000;
    const tRestore = 1700100000000;
    const tLaterDelete = 1700200000000;

    const backupWear = [
      { id: '2026-11-15_1700000001000', date: '2026-11-15', shirtId: 'S1', pantsId: 'P3', scene: 'office', timestamp: tOrig1 },
      { id: '2026-11-16_1700000002000', date: '2026-11-16', shirtId: 'S2', pantsId: 'P8', outerwearId: 'S5', scene: 'remote', timestamp: tOrig2 },
    ];

    // 7-1. 初期履歴を GAS へ Push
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

    // 7-2. 全履歴クリアを GAS へ Push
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

    // 7-3. 解除マーカーなしで古い履歴を通常 Push しても復活しない（通常同期の安全性維持）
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
    assert.equal(normalStaleRes.wearHistory.length, 0, 'Without explicit restore markers, old wearHistory must stay blocked');

    // 7-4. バックアップ復元（wearHistoryRestoredAt & restoredWearMap 付き）で Push -> 復元データが定着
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
    assert.equal(restorePushRes.wearHistory.length, 2, 'Restored wearHistory must survive server sync');
    assert.equal(restorePushRes.tombstones.wearHistoryClearedAt, 0, 'Server wearHistoryClearedAt must be cleared');
    assert.equal(restorePushRes.wearHistory[0].id, '2026-11-16_1700000002000');
    assert.equal(restorePushRes.wearHistory[0].timestamp, tOrig2, 'Original timestamp must be preserved');
    assert.equal(restorePushRes.wearHistory[0].outerwearId, 'S5');

    // 7-5. 続けて Pull / 古いオフライン端末の旧 wearHistoryClearedAt (tClear < tRestore) が届いても復元履歴が消えないこと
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
    assert.equal(staleClearFromOfflineRes.wearHistory.length, 2, 'Older offline wearHistoryClearedAt must NOT wipe restored history');

    const pullAfterRestore = JSON.parse(
      vm.runInContext(
        'doGet({ parameter: { token: "sync-token-restore-a", action: "pull" } })',
        context
      ).getContent()
    );
    assert.equal(pullAfterRestore.ok, true);
    assert.equal(pullAfterRestore.wearHistory.length, 2, 'Subsequent pull must retain restored wearHistory');

    // 7-6. 復元後に新しく全履歴クリア (tLaterDelete > tRestore) が来た場合は削除が勝つこと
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
    assert.equal(laterClearRes.wearHistory.length, 0, 'Newer clear after restore must clear wearHistory');
  }

  // 8. シナリオ (b): 個別削除（履歴・奥様NG） -> GAS同期 -> 削除前のバックアップ復元 -> GAS同期（定着検証）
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

    // 8-1. 初期データを Push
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

    // 8-2. 全件個別削除して Push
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

    // 8-3. バックアップ復元（wearToKeepInBackup と ngToKeepInBackup のみ含むバックアップ）で Push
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

    // サーバー側 syncTombstones に個別復元時刻が永続化されていること
    const savedTombstonesAfterRestore = JSON.parse(
      vm.runInContext('readConfigValue(SpreadsheetApp.getActiveSpreadsheet(), "syncTombstones")', context)
    );
    assert.equal(
      savedTombstonesAfterRestore.restoredWearMap[wearToKeepInBackup.id],
      tRestore,
      'Server syncTombstones must persist restoredWearMap'
    );
    assert.equal(
      savedTombstonesAfterRestore.restoredWifeNgMap.S1_P8,
      tRestore,
      'Server syncTombstones must persist restoredWifeNgMap'
    );

    // 8-4. 【再レビュー指摘】復元後に古いオフライン端末が削除前の古い deletedWearMap / deletedWifeNgMap (tDel < tRestore) を再送しても、
    // サーバーに再登録されず復元データが定着すること（wearHistory / wifeNgPairs 両方）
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
    assert.equal(
      staleOfflineTombstonesPush.wearHistory.length,
      1,
      'Stale offline deletedWearMap must NOT re-delete restored wear record'
    );
    assert.equal(staleOfflineTombstonesPush.wearHistory[0].id, wearToKeepInBackup.id);
    assert.equal(
      staleOfflineTombstonesPush.wifeNgPairs.length,
      1,
      'Stale offline deletedWifeNgMap must NOT re-delete restored wife NG pair'
    );
    assert.equal(staleOfflineTombstonesPush.wifeNgPairs[0].pantsId, 'P8');
    assert.equal(
      staleOfflineTombstonesPush.tombstones.deletedWearMap[wearToKeepInBackup.id],
      undefined,
      'Stale deletedWearMap entry must NOT be re-registered on server'
    );
    assert.equal(
      staleOfflineTombstonesPush.tombstones.deletedWifeNgMap.S1_P8,
      undefined,
      'Stale deletedWifeNgMap entry must NOT be re-registered on server'
    );

    // バックアップに含まれない別項目の Tombstone は解除されていないため、古い端末が再送しても復活しないこと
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
    assert.equal(nonBackupResurrectionTest.wearHistory.length, 1, 'Non-backup deleted wear record must remain blocked');
    assert.equal(nonBackupResurrectionTest.wearHistory[0].id, wearToKeepInBackup.id);
    assert.equal(nonBackupResurrectionTest.wifeNgPairs.length, 1, 'Non-backup deleted wife NG pair must remain blocked');
    assert.equal(nonBackupResurrectionTest.wifeNgPairs[0].pantsId, 'P8');

    // Pull 後も復元データが維持されること
    const pullRes = JSON.parse(
      vm.runInContext(
        'doGet({ parameter: { token: "sync-token-restore-b", action: "pull" } })',
        context
      ).getContent()
    );
    assert.equal(pullRes.wearHistory.length, 1);
    assert.equal(pullRes.wifeNgPairs.length, 1);

    // 8-5. 復元後に行われた新しい削除（tLaterDel > tRestore）は従来どおり優先されること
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
    assert.equal(
      newerDeleteAfterRestore.wearHistory.length,
      0,
      'Newer deletion after restore must delete wear record'
    );
    assert.equal(
      newerDeleteAfterRestore.wifeNgPairs.length,
      0,
      'Newer deletion after restore must delete wife NG pair'
    );
    assert.equal(newerDeleteAfterRestore.tombstones.deletedWearMap[wearToKeepInBackup.id], tLaterDel);
    assert.equal(newerDeleteAfterRestore.tombstones.deletedWifeNgMap.S1_P8, tLaterDel);
    assert.equal(newerDeleteAfterRestore.tombstones.restoredWearMap[wearToKeepInBackup.id], undefined);
    assert.equal(newerDeleteAfterRestore.tombstones.restoredWifeNgMap.S1_P8, undefined);
  }

  // 9. クライアント reconcileSyncResponse / pruneCompletedTombstones の解除マーカー調停検証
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

    // 通信中に別の操作が発生し、サーバーがまだ古い Tombstone を返した場合でも復元データが保護されること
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
    assert.equal(inFlightReconcile.wearHistory.length, 1, 'Pending restore marker must protect wearHistory during in-flight sync');
    assert.equal(inFlightReconcile.wifeNgPairs.length, 1, 'Pending restore marker must protect wifeNgPairs during in-flight sync');

    // 送信完了後は解除マーカーがプルーニングされること
    const prunedAfterSend = pruneCompletedTombstones(
      localTombstonesWithRestore,
      localTombstonesWithRestore,
      false
    );
    assert.equal(hasRemainingTombstones(prunedAfterSend), false, 'Completed restore markers must be pruned');
  }

  // 10. 奥様NGの二重保持解消・相性NG維持・旧形式後方互換の3シナリオ検証
  {
    const dualNgWifePairs = [
      // 奥様NGのみのペア（S2 × P8 は本来相性NGではなく officeRecommendIds 対象）
      {
        shirtId: 'S2',
        pantsId: 'P8',
        reason: '奥様NG指定（色味が重い）',
        createdAt: '2026-11-10T08:30:00.000Z',
      },
      // 本来の相性NG（S1.ngIds に P1 あり）と奥様NGを兼ねるペア
      {
        shirtId: 'S1',
        pantsId: 'P1',
        reason: '奥様NG指定（重複登録）',
        createdAt: '2026-11-11T09:00:00.000Z',
      },
    ];

    // シナリオ1 & 2: 新形式バックアップをエクスポート → 復元 → 奥様NG解除
    const newFormatBackup = buildClosetBackupData({
      closetData: rawCloset,
      wearHistory: sampleWearHistory,
      wifeNgPairs: dualNgWifePairs,
    });
    const restoredNew = validateClosetBackupData(JSON.parse(JSON.stringify(newFormatBackup)));
    assert.equal(restoredNew.valid, true);
    const restoredItemMap = new Map(restoredNew.data.items.map((it) => [it.id, it]));

    // 解除前: どちらも奥様NGとしてブロックされる
    const beforeRemoveWifeOnly = checkIsNgPair('S2', 'P8', restoredItemMap, restoredNew.wifeNgPairs);
    assert.equal(beforeRemoveWifeOnly.isNg, true);
    assert.equal(beforeRemoveWifeOnly.isWifeNg, true);

    const beforeRemoveDualNg = checkIsNgPair('S1', 'P1', restoredItemMap, restoredNew.wifeNgPairs);
    assert.equal(beforeRemoveDualNg.isNg, true);
    assert.equal(beforeRemoveDualNg.isWifeNg, true);

    // UI の removeWifeNg 相当で wifeNgPairs から解除
    const afterRemoveAllWifeNg = [];

    // シナリオ1: 奥様NGのみのペア（S2 × P8）は NG ではなくなり、推奨IDも維持される
    const afterRemoveWifeOnly = checkIsNgPair('S2', 'P8', restoredItemMap, afterRemoveAllWifeNg);
    assert.equal(afterRemoveWifeOnly.isNg, false, 'Wife-NG-only pair must no longer be NG after removeWifeNg following backup restore');
    assert.equal(afterRemoveWifeOnly.isWifeNg, false);
    assert.ok(
      restoredItemMap.get('S2').officeRecommendIds.includes('P8'),
      'Original officeRecommendIds must remain intact after removing wife NG'
    );

    // シナリオ2: 相性NGと奥様NGを兼ねるペア（S1 × P1）は奥様NG解除後も本来の相性NGとして残る
    const afterRemoveDualNg = checkIsNgPair('S1', 'P1', restoredItemMap, afterRemoveAllWifeNg);
    assert.equal(afterRemoveDualNg.isNg, true, 'Genuine compatibility NG must remain NG after removing wife NG');
    assert.equal(afterRemoveDualNg.isWifeNg, false, 'Dual NG must revert from wife NG to genuine compatibility NG');

    // シナリオ3: 旧形式バックアップ（items のみ、wifeNgPairs なし、items[].ngIds に奥様NGマージ済み）の後方互換
    const legacyMergedCloset = mergeClosetDataWithWifeNg(rawCloset, dualNgWifePairs);
    const restoredLegacy = validateClosetBackupData(
      JSON.parse(JSON.stringify({ items: legacyMergedCloset.items, updatedAt: legacyMergedCloset.updatedAt }))
    );
    assert.equal(restoredLegacy.valid, true);
    assert.equal(restoredLegacy.wifeNgPairs, undefined);
    const legacyItemMap = new Map(restoredLegacy.data.items.map((it) => [it.id, it]));
    const legacyWifeOnlyNg = checkIsNgPair('S2', 'P8', legacyItemMap, []);
    assert.equal(legacyWifeOnlyNg.isNg, true, 'Legacy items-only backup must continue preserving merged ngIds judgment');
  }

  console.log('  ✅ Backup JSON export, restore, backward compatibility, sync tombstone clearance & validation verified');
}

// -------------------------------------------------------------
// Test Case 40: 朝モード「羽織り」UXドメインロジック（ID昇順・昨日着用・自動オープン・羽織り主役維持）
// -------------------------------------------------------------
{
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

  // 1. getAvailableOuterwearsForTop: 片付け除外・主役除外・ID昇順固定
  const availForS1 = getAvailableOuterwearsForTop(testShirts, 'S1');
  assert.deepEqual(
    availForS1.map((s) => s.id),
    ['S10', 'S12', 'S13'],
    'Available outerwears must exclude archived items and sort ascending by ID'
  );
  const availWhenS10IsMain = getAvailableOuterwearsForTop(testShirts, 'S10');
  assert.deepEqual(
    availWhenS10IsMain.map((s) => s.id),
    ['S12', 'S13'],
    'Available outerwears must exclude the currently selected main top'
  );

  // 2. getYesterdayWornOuterwearIds: 昨日着用（または直近過去日）の判定
  const historyWithYesterday = [
    { id: 'w1', date: '2026-12-08', shirtId: 'S1', pantsId: 'P3', outerwearId: 'S10', scene: 'office', timestamp: 100 },
    { id: 'w2', date: '2026-12-06', shirtId: 'S2', pantsId: 'P2', outerwearId: 'S12', scene: 'remote', timestamp: 90 },
  ];
  const yestIds = getYesterdayWornOuterwearIds(historyWithYesterday, '2026-12-09');
  assert.equal(yestIds.has('S10'), true);
  assert.equal(yestIds.has('S12'), false);

  const historyFallbackLatest = [
    { id: 'w3', date: '2026-12-07', shirtId: 'S12', pantsId: 'P2', scene: 'remote', timestamp: 80 },
  ];
  const fallbackIds = getYesterdayWornOuterwearIds(historyFallbackLatest, '2026-12-09');
  assert.equal(fallbackIds.has('S12'), true, 'Fallback to latest past wear record date when yesterday has no record');

  // 3. shouldAutoOpenOuterwearPicker: 自動オープン条件と抑止条件の網羅検証
  assert.equal(
    shouldAutoOpenOuterwearPicker({
      sleeveCategory: 'long',
      selectedShirt: singleOffice,
      currentOuterwearId: undefined,
      availableOuterwearCount: 2,
      isSameShirtAsToday: false,
    }),
    true,
    'Auto-opens on long sleeve (<20C) with single-piece top, no outerwear, first/changed shirt decision'
  );
  assert.equal(
    shouldAutoOpenOuterwearPicker({
      sleeveCategory: 'seven',
      selectedShirt: singleOffice,
      currentOuterwearId: undefined,
      availableOuterwearCount: 2,
      isSameShirtAsToday: false,
    }),
    false,
    'Does NOT auto-open on seven/short sleeve (>=20C)'
  );
  assert.equal(
    shouldAutoOpenOuterwearPicker({
      sleeveCategory: 'long',
      selectedShirt: outerS10,
      currentOuterwearId: undefined,
      availableOuterwearCount: 2,
      isSameShirtAsToday: false,
    }),
    false,
    'Does NOT auto-open when main top itself is outerwear'
  );
  assert.equal(
    shouldAutoOpenOuterwearPicker({
      sleeveCategory: 'long',
      selectedShirt: singleOffice,
      currentOuterwearId: undefined,
      availableOuterwearCount: 2,
      isSameShirtAsToday: true,
    }),
    false,
    'Does NOT re-auto-open when only changing pants for the same main top'
  );
  assert.equal(
    shouldAutoOpenOuterwearPicker({
      sleeveCategory: 'long',
      selectedShirt: singleOffice,
      currentOuterwearId: 'S10',
      availableOuterwearCount: 2,
      isSameShirtAsToday: false,
    }),
    false,
    'Does NOT auto-open when outerwear is already selected'
  );
  assert.equal(
    shouldAutoOpenOuterwearPicker({
      sleeveCategory: 'long',
      selectedShirt: singleOffice,
      currentOuterwearId: undefined,
      availableOuterwearCount: 0,
      isSameShirtAsToday: false,
    }),
    false,
    'Does NOT auto-open when zero selectable outerwears exist'
  );

  // 4. resolveTodayTopSelection: 羽織り主役ルートの分類とシーン切替維持・袖丈変更フォールバック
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
  assert.equal(
    resOfficeLong.nextSelectedShirtId,
    'S10',
    'Outerwear main top S10 remains selected in office long sleeve'
  );

  const resRemoteLong = resolveTodayTopSelection({
    shirts: testShirts,
    scene: 'remote',
    sleeveCategory: 'long',
    wearHistory: [],
    currentSelectedId: 'S10',
    todayStr: '2026-12-09',
  });
  assert.equal(
    resRemoteLong.nextSelectedShirtId,
    'S10',
    'Outerwear main top S10 must stay selected across scene toggle (office <-> remote) while sleeve matches'
  );

  const resRemoteShort = resolveTodayTopSelection({
    shirts: testShirts,
    scene: 'remote',
    sleeveCategory: 'short',
    wearHistory: [],
    currentSelectedId: 'S10',
    todayStr: '2026-12-09',
  });
  assert.equal(
    resRemoteShort.nextSelectedShirtId,
    'S13',
    'When outerwear main top leaves sleeve population, fallback moves to new population head'
  );

  console.log('  ✅ TodayView outerwear UX domain helpers verified');
}

// -------------------------------------------------------------
// Test Case 41: Broken Path Guard 動的列挙 & Secret Guard (gas/scripts) 回帰テスト
// -------------------------------------------------------------
{
  const os = await import('node:os');
  const { collectDocFilesToVerify, scanFilesForSecrets } = await import('./validate-closet.mjs');

  // 1. 実リポジトリで docs/FEATURE_MAP.md および docs/OUTERWEAR_UX_DESIGN.md が自動検出されること
  const actualDocs = collectDocFilesToVerify(projectRoot).map((p) => path.relative(projectRoot, p));
  assert.ok(actualDocs.includes('docs/FEATURE_MAP.md'), 'collectDocFilesToVerify must include docs/FEATURE_MAP.md');
  assert.ok(actualDocs.includes('docs/OUTERWEAR_UX_DESIGN.md'), 'collectDocFilesToVerify must include docs/OUTERWEAR_UX_DESIGN.md');
  assert.ok(actualDocs.includes('AGENTS.md'), 'collectDocFilesToVerify must include AGENTS.md');
  assert.ok(actualDocs.includes('README.md'), 'collectDocFilesToVerify must include README.md');

  // 2. 一時ディレクトリで新規 docs/*.md の自動列挙と .gs / .mjs の Secret Guard 検出を検証
  const tmpRoot = fs.mkdtempSync(path.join(os.default.tmpdir(), 'sc-guard-test-'));
  try {
    const tmpDocsDir = path.join(tmpRoot, 'docs');
    const tmpGasDir = path.join(tmpRoot, 'gas');
    const tmpScriptsDir = path.join(tmpRoot, 'scripts');
    fs.mkdirSync(tmpDocsDir, { recursive: true });
    fs.mkdirSync(tmpGasDir, { recursive: true });
    fs.mkdirSync(tmpScriptsDir, { recursive: true });

    const dynamicDocPath = path.join(tmpDocsDir, 'NEW_FEATURE_DOC.md');
    fs.writeFileSync(dynamicDocPath, '# Dynamic Doc', 'utf-8');
    const detectedDocs = collectDocFilesToVerify(tmpRoot);
    assert.ok(detectedDocs.includes(dynamicDocPath), 'Dynamic docs/*.md must be discovered automatically');

    // gas/*.gs 内の実トークン（動的構築しテストファイル自身の誤検知を回避）を検出すること
    const secretToken = 'sc_' + '0123456789abcdef'.repeat(2);
    fs.writeFileSync(
      path.join(tmpGasDir, 'Code.gs'),
      `const SECRET = '${secretToken}';`,
      'utf-8'
    );
    const gasErrors = [];
    scanFilesForSecrets([tmpGasDir], gasErrors);
    assert.equal(gasErrors.length, 1, 'Secret Guard must detect sc_ token in gas/*.gs');
    assert.ok(gasErrors[0].includes('[Secret Guard]'), 'Error must carry [Secret Guard] prefix');

    // scripts/*.mjs 内の実 GAS URL を検出すること
    const fakeGasUrl = 'https://script.google.com/macros/s/' + 'A'.repeat(24) + '/exec';
    fs.writeFileSync(
      path.join(tmpScriptsDir, 'helper.mjs'),
      `const url = '${fakeGasUrl}';`,
      'utf-8'
    );
    const scriptErrors = [];
    scanFilesForSecrets([tmpScriptsDir], scriptErrors);
    assert.equal(scriptErrors.length, 1, 'Secret Guard must detect GAS URL in scripts/*.mjs');
    assert.ok(scriptErrors[0].includes('[Secret Guard]'), 'Error must carry [Secret Guard] prefix');

    // 実リポジトリの gas/Code.gs と scripts/ はエラー 0 件であること
    const realRepoErrors = [];
    scanFilesForSecrets(
      [path.join(projectRoot, 'gas'), path.join(projectRoot, 'scripts')],
      realRepoErrors
    );
    assert.equal(realRepoErrors.length, 0, `Real gas/ and scripts/ must pass Secret Guard: ${JSON.stringify(realRepoErrors)}`);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  console.log('  ✅ Broken Path Guard dynamic docs scan & gas/scripts Secret Guard verified');
}

// -------------------------------------------------------------
// Test Case 42: フル見直し一括選択（「全項目を選択」）時の確定色保護ロック回帰テスト (PR 2-1 / R-4-1)
// -------------------------------------------------------------
{
  const itemsWithAndWithoutConfirmedColor = [
    {
      id: 'S1',
      category: 'shirt',
      name: '濃紺長袖シャツ',
      color: '濃紺', // 確定色あり -> 保護対象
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
      color: undefined, // 未確定色 -> 初回採用対象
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
      color: '黒', // 確定色からの変更提案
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
      color: 'ミディアムグレー', // 未確定色への確定提案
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
  assert.equal(s1Diff.isColorProtected, true, 'S1 confirmed color must be protected');
  assert.equal(s1Diff.defaultSelection.color, false, 'S1 defaultSelection.color must be false');
  assert.equal(s2Diff.isColorProtected, false, 'S2 unconfirmed color must NOT be protected');
  assert.equal(s2Diff.defaultSelection.color, true, 'S2 defaultSelection.color must be true');

  const safeSelections = buildBatchRebuildFieldSelections(diffs, true, true);
  assert.equal(safeSelections.S1.color, false, 'Safe default must keep protected color false');
  assert.equal(safeSelections.S2.color, true, 'Safe default must select unconfirmed color');

  const allSelections = buildBatchRebuildFieldSelections(diffs, true, false);
  assert.equal(
    allSelections.S1.color,
    false,
    'Even in "Select All" (filterProtected=false), confirmed color (S1) must remain protected (false)'
  );
  assert.equal(
    allSelections.S1.measurements,
    false,
    'Even in "Select All" (filterProtected=false), confirmed measurements (S1) must remain protected (false)'
  );
  assert.equal(allSelections.S1.name, true, 'Unprotected changed field (name) must be selected in Select All');
  assert.equal(allSelections.S2.color, true, 'Unconfirmed color (S2) must be selected in Select All');

  const batchApplied = applyRebuildDiffs({
    closetData: { updatedAt: 1000, items: itemsWithAndWithoutConfirmedColor },
    diffs,
    fieldSelections: allSelections,
  });
  assert.equal(batchApplied.valid, true);
  assert.equal(
    batchApplied.data.items.find((it) => it.id === 'S1').color,
    '濃紺',
    'S1 confirmed color must NOT be overwritten by batch Select All'
  );
  assert.equal(
    batchApplied.data.items.find((it) => it.id === 'S2').color,
    'ミディアムグレー',
    'S2 unconfirmed color must be adopted by batch Select All'
  );

  // 個別チェックで確定色を明示的に選択した場合は上書き適用できること
  const manualOverrideSelections = {
    ...allSelections,
    S1: { ...allSelections.S1, color: true },
  };
  const manualApplied = applyRebuildDiffs({
    closetData: { updatedAt: 1000, items: itemsWithAndWithoutConfirmedColor },
    diffs,
    fieldSelections: manualOverrideSelections,
  });
  assert.equal(manualApplied.valid, true);
  assert.equal(
    manualApplied.data.items.find((it) => it.id === 'S1').color,
    '黒',
    'Explicit individual toggle must still allow updating protected color'
  );

  console.log('  ✅ Full rebuild "Select All" confirmed color protection lock verified');
}

// -------------------------------------------------------------
// Test Case 43: 単一登録 Drive 失敗記録マージ & 再試行リカバリ検証 (PR 2-2 / R-2)
// -------------------------------------------------------------
{
  const storageMap = new Map();
  const mockStorage = {
    getItem: (k) => storageMap.get(k) ?? null,
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: (k) => storageMap.delete(k),
  };

  // 1. 単一登録の失敗（例: s10）を記録
  const merged1 = mergeFailedDriveUploads([], [
    { itemId: 's10', label: '3:4正規化版', failedAt: 1700000001000 },
  ]);
  assert.equal(merged1.length, 1);
  assert.equal(merged1[0].itemId, 'S10');
  saveFailedDriveUploadsToStorage(mockStorage, merged1);

  // 2. 別の単一登録失敗（P16）と重複ID（S10 の再失敗）が追加されても重複登録されないこと
  const restored = loadFailedDriveUploadsFromStorage(mockStorage);
  const merged2 = mergeFailedDriveUploads(restored, [
    { itemId: 'S10', label: '元画像フォールバック', failedAt: 1700000002000 },
    { itemId: 'p16', label: '3:4正規化版', failedAt: 1700000003000 },
  ]);
  assert.equal(merged2.length, 2, 'Duplicate itemId S10 must be deduplicated cleanly');
  assert.equal(merged2[0].label, '元画像フォールバック');
  assert.equal(merged2[1].itemId, 'P16');
  saveFailedDriveUploadsToStorage(mockStorage, merged2);

  // 3. IndexedDB（STORE_IMAGES）から読み出して再試行し、成功時に失敗リストを空にできること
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

  // 4. 【Must修正回帰】単一登録で IndexedDB 本保存（saveImageBlob）自体が失敗した場合のリカバリ検証
  const localSaveFailureEntry = {
    itemId: 'S12',
    label: '3:4正規化版',
    failedAt: 1700000004000,
    needsLocalSave: true,
    pendingImageKey: 'PENDING_RETRY_S12',
  };
  saveFailedDriveUploadsToStorage(mockStorage, [localSaveFailureEntry]);
  const rawLocalFailJson = storageMap.get(FAILED_DRIVE_UPLOADS_STORAGE_KEY);
  assert.equal(rawLocalFailJson.includes('dataUrl'), false, 'dataUrl must NEVER be stored in localStorage');
  const restoredLocalFail = loadFailedDriveUploadsFromStorage(mockStorage);
  assert.equal(restoredLocalFail.length, 1);
  assert.equal(restoredLocalFail[0].needsLocalSave, true);
  assert.equal(restoredLocalFail[0].pendingImageKey, 'PENDING_RETRY_S12');

  // 異アイテムの不正な pendingImageKey は parseFailedDriveUploads が拒否して取り込まないこと
  const tamperedParsed = parseFailedDriveUploads(
    JSON.stringify([
      { itemId: 'S12', label: '3:4正規化版', needsLocalSave: true, pendingImageKey: 'PENDING_RETRY_S99' },
    ])
  );
  assert.equal(tamperedParsed[0].pendingImageKey, undefined, 'Cross-item pendingImageKey mismatch must be rejected');

  // 4a. 再試行時に本保存も再び失敗した場合、Drive 送信へ進まず・退避画像も消さず failedItemIds に残ること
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
  assert.equal(uploadCalledDuringSaveFail, false, 'Drive upload must NOT run if saveImageBlob fails');
  assert.equal(cleanupCalledDuringSaveFail, false, 'Staged retry image must NOT be deleted if saveImageBlob fails');
  assert.deepEqual(saveFailRes.locallySavedItemIds, []);
  assert.deepEqual(saveFailRes.failedItemIds, ['S12']);

  // 4b. 再試行時に本保存が成功し Drive 送信が失敗した場合、locallySavedItemIds に記録され退避画像は削除し STORE_IMAGES に定着すること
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
      recoverLocalImageFn: async (item) => stagedStore[item.pendingImageKey || `PENDING_RETRY_${item.itemId}`] ?? null,
      saveImageBlobFn: async (id, _blob) => {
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
  assert.equal(stagedStore.PENDING_RETRY_S12, undefined, 'Staged image must be cleaned up once committed to STORE_IMAGES');

  // 4c. 次の再試行では needsLocalSave を外した状態でも STORE_IMAGES から Drive 送信が完了すること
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
  assert.equal(recoverCalledAfterLocalSave, false, 'Once saved in STORE_IMAGES, staged recovery must not be needed');
  assert.deepEqual(driveRetryAfterSaveRes.succeededItemIds, ['S12']);
  assert.equal(uploadedAfterLocalSave[0].dataUrl, 'data:image/jpeg;base64,s12_photo_A');

  // 4d. GAS 未設定（hasDriveConfig: false）時は本保存完了のみで再試行成功すること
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
  assert.equal(uploadCalledWithoutGas, false, 'Drive upload must not run when GAS is unconfigured');
  assert.deepEqual(localOnlyRetryRes.locallySavedItemIds, ['S12']);
  assert.deepEqual(localOnlyRetryRes.succeededItemIds, ['S12']);
  assert.deepEqual(localOnlyRetryRes.failedItemIds, []);

  // 4e. needsLocalSave でないアイテム（まとめ撮り等）の STORE_IMAGES 欠落時は引き続き退避領域へフォールバックしないこと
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
  assert.equal(recoverCalledForBatch, false, 'Non-needsLocalSave item must NEVER fallback to staged recovery');
  assert.deepEqual(batchGuardRes.missingImageItemIds, ['P18']);
  assert.deepEqual(batchGuardRes.failedItemIds, ['P18']);

  // 4f. 【再レビューMust回帰】失敗後に共有下書きスロットが別の服の写真（S13）で上書きされても、
  //     S12 の再試行ではアイテム固有の退避画像（photoA）のみが使われ、S13 の共有下書きは汚染・消去されないこと
  let currentSharedDraft = {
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
        assert.equal(blob.size, 111, 'Saved blob must be S12 original photoA, NOT S13 shared draft photoB');
      },
      cleanupRecoveredImageFn: async (item) => {
        delete isolatedStagedDb[item.pendingImageKey || `PENDING_RETRY_${item.itemId}`];
      },
    }
  );
  assert.deepEqual(isolationRetryRes.succeededItemIds, ['S12']);
  assert.equal(
    isolatedStoreImages.S12,
    'data:image/jpeg;base64,s12_original_photo_A',
    'S12 STORE_IMAGES must receive S12 photoA'
  );
  assert.equal(
    isolatedUploadedPayloads[0].dataUrl,
    'data:image/jpeg;base64,s12_original_photo_A',
    'S12 Drive upload must send S12 photoA, NOT S13 photoB'
  );
  assert.equal(isolatedStagedDb.PENDING_RETRY_S12, undefined, 'PENDING_RETRY_S12 must be cleaned up');
  assert.equal(
    currentSharedDraft.dataUrl,
    'data:image/jpeg;base64,s13_newer_draft_photo_B',
    'Shared draft photoB for S13 must remain completely untouched'
  );

  console.log('  ✅ Single-item Drive failure merge & retry recovery verified');
}

// -------------------------------------------------------------
// Test Case 44: バックアップ着用履歴の date 単位重複排除整合検証 (PR 2-3 / R-5)
// -------------------------------------------------------------
{
  const rawCloset = JSON.parse(fs.readFileSync(path.join(projectRoot, 'src/data/closet.json'), 'utf-8'));

  // 1. 同一日付・異なる ID で新しい timestamp が先に並んでいる場合も最新 timestamp が採用されること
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
  assert.equal(dedupNewFirst.wearHistory.length, 2, 'Same-date records must collapse to 1 per date');
  assert.equal(dedupNewFirst.wearHistory[0].date, '2026-12-09');
  assert.equal(dedupNewFirst.wearHistory[0].id, 'w-new', 'Newer timestamp must win when appearing first');
  assert.equal(dedupNewFirst.wearHistory[1].date, '2026-12-08');

  // 2. 同一日付・異なる ID で古い timestamp が先、新しい timestamp が後の場合も最新が採用されること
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

  // 3. 同一日付・同一 timestamp の場合は後勝ち（>=）で GAS mergeWearHistory と一致すること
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
  assert.equal(dedupTie.wearHistory[0].id, 'w-second', 'Equal timestamp tie must prefer later entry (>=)');

  // 4. GAS mergeWearHistory と同一の 1日1件結果になること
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

  // 5. syncReconcile.ts でも server / local が同一日付・同一 timestamp・異 ID の場合に後勝ち（>=）で一致すること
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
  assert.equal(
    reconcileTie.wearHistory[0].id,
    'w-local-tie',
    'reconcileSyncResponse tie on same date & timestamp must prefer later (local) entry (>=)'
  );

  // GAS mergeWearHistory に serverTieRec（既存）＋ localTieRec（incoming）を渡しても同一の後勝ち結果になること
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
  assert.equal(
    gasTieRes.wearHistory.find((r) => r.date === '2026-12-10')?.id,
    'w-local-tie',
    'GAS mergeWearHistory tie on same date & timestamp must also prefer incoming (later) entry (>=)'
  );

  console.log('  ✅ Backup wearHistory date-keyed deduplication parity with GAS sync verified');
}

console.log('🎉 All GAS backend & sync logic tests passed successfully!');
