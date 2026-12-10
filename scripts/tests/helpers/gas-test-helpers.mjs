import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const projectRoot = path.resolve(__dirname, '..', '..', '..');

const codeGsPath = path.join(projectRoot, 'gas/Code.gs');
const closetJsonPath = path.join(projectRoot, 'src/data/closet.json');

let cachedCodeGs = null;
let cachedClosetJsonRaw = null;

export function getCodeGsPath() {
  return codeGsPath;
}

export function getCodeGsContent() {
  if (cachedCodeGs === null) {
    cachedCodeGs = fs.readFileSync(codeGsPath, 'utf-8');
  }
  return cachedCodeGs;
}

export function getClosetFixture() {
  if (cachedClosetJsonRaw === null) {
    cachedClosetJsonRaw = fs.readFileSync(closetJsonPath, 'utf-8');
  }
  return JSON.parse(cachedClosetJsonRaw);
}

export class MockRange {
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

export class MockSheet {
  constructor(name) {
    this.name = name;
    this.grid = [];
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

export class MockSpreadsheet {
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

export function createGasEnvironment(
  initialToken = 'test-secret-token-123',
  lockOptions = { shouldAcquire: true }
) {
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
        tryLock: () => {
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
        getFilesByName: () => ({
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
  const codeToRun = getCodeGsContent().replace('__SMART_CLOSET_SECRET_TOKEN__', initialToken);
  vm.runInContext(codeToRun, context);

  return {
    ss,
    context,
    getLockStatus: () => ({ lockAcquired, lockTryCount, lockReleaseCount }),
  };
}
