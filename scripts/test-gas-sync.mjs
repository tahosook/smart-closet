import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// テスト本体は scripts/tests/*.test.mjs（node --test）へ分割移行済み。
// 従来の `node scripts/test-gas-sync.mjs` 呼び出し互換のための薄いラッパー。
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const testsDir = path.join(__dirname, 'tests');
const testFiles = fs
  .readdirSync(testsDir)
  .filter((name) => name.endsWith('.test.mjs'))
  .sort()
  .map((name) => path.join(testsDir, name));

const result = spawnSync(
  process.execPath,
  ['--import', './scripts/ts-loader-register.mjs', '--test', ...testFiles],
  { cwd: projectRoot, stdio: 'inherit' }
);

process.exit(result.status ?? 1);
