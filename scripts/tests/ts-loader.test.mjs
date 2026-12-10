import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { runSmokeCalculation } from './fixtures/smoke-a.ts';
import { runSmokeCalculation as runSmokeExtensionless } from './fixtures/smoke-a';
import { hasRemainingTombstones } from '../../src/utils/syncReconcile.ts';

describe('TS ESM Loader & Relative Import Smoke Tests', () => {
  test('resolves extensionless relative imports inside .ts modules', () => {
    assert.equal(runSmokeCalculation(4), 13);
    assert.equal(runSmokeExtensionless(5), 16);
  });

  test('directly imports src/utils TypeScript modules via loader', () => {
    assert.equal(
      hasRemainingTombstones({ deletedWearMap: {}, deletedWifeNgMap: {} }),
      false
    );
  });
});
