import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PWA_UPDATE_MIN_INTERVAL_MS,
  PWA_UPDATE_POLL_INTERVAL_MS,
  shouldCheckPwaUpdate,
  createPwaUpdateController,
  createReloadOnceGuard,
} from '../../src/utils/pwaUpdateScheduler.ts';

describe('PWA Update Scheduler & Reload Guard', () => {
  test('shouldCheckPwaUpdate enforces online state, concurrency, and throttle window', () => {
    assert.equal(PWA_UPDATE_MIN_INTERVAL_MS, 60_000);
    assert.equal(PWA_UPDATE_POLL_INTERVAL_MS, 3_600_000);

    // Offline must skip
    assert.equal(
      shouldCheckPwaUpdate({
        isOnline: false,
        nowMs: 100_000,
        lastCheckedAtMs: null,
        isChecking: false,
      }),
      false
    );

    // In-flight check must skip
    assert.equal(
      shouldCheckPwaUpdate({
        isOnline: true,
        nowMs: 100_000,
        lastCheckedAtMs: null,
        isChecking: true,
      }),
      false
    );

    // First check when online and idle succeeds
    assert.equal(
      shouldCheckPwaUpdate({
        isOnline: true,
        nowMs: 100_000,
        lastCheckedAtMs: null,
        isChecking: false,
      }),
      true
    );

    // Within min interval must skip
    assert.equal(
      shouldCheckPwaUpdate({
        isOnline: true,
        nowMs: 159_999,
        lastCheckedAtMs: 100_000,
        isChecking: false,
      }),
      false
    );

    // At or past min interval succeeds
    assert.equal(
      shouldCheckPwaUpdate({
        isOnline: true,
        nowMs: 160_000,
        lastCheckedAtMs: 100_000,
        isChecking: false,
      }),
      true
    );
  });

  test('createPwaUpdateController throttles rapid calls, blocks concurrent runs, and recovers on error', async () => {
    let nowMs = 1_000;
    let online = false;
    let updateCalls = 0;
    let shouldReject = false;
    const errors = [];

    let resolvePending;
    const check = createPwaUpdateController({
      isOnline: () => online,
      now: () => nowMs,
      minIntervalMs: 60_000,
      runUpdate: async () => {
        updateCalls++;
        if (shouldReject) {
          throw new Error('network or 302 redirect');
        }
        if (resolvePending) {
          await new Promise((resolve) => {
            resolvePending = resolve;
          });
        }
      },
      onError: (err) => errors.push(err),
    });

    // Offline call skips without consuming throttle window
    assert.equal(await check(), false);
    assert.equal(updateCalls, 0);

    // Back online immediately runs even within 60s of skipped offline attempt
    online = true;
    nowMs = 2_000;
    assert.equal(await check(), true);
    assert.equal(updateCalls, 1);

    // Rapid resume within 60s is throttled
    nowMs = 30_000;
    assert.equal(await check(), false);
    assert.equal(updateCalls, 1);

    // After 60s, rejected update is caught without throwing and advances throttle timestamp
    nowMs = 62_000;
    shouldReject = true;
    assert.equal(await check(), false);
    assert.equal(updateCalls, 2);
    assert.equal(errors.length, 1);

    // Immediately retrying after failure is still throttled to avoid hammering Access/network
    nowMs = 63_000;
    shouldReject = false;
    assert.equal(await check(), false);
    assert.equal(updateCalls, 2);

    // Concurrent in-flight guard
    nowMs = 130_000;
    resolvePending = () => {};
    const firstPromise = check();
    nowMs = 200_000;
    const concurrentResult = await check();
    assert.equal(concurrentResult, false);
    assert.equal(updateCalls, 3);
    resolvePending();
    assert.equal(await firstPromise, true);
  });

  test('createReloadOnceGuard suppresses initial install reload and allows only one reload on update', () => {
    let reloadCountInitial = 0;
    const reloadOnInitial = createReloadOnceGuard({
      hasControllerOnBoot: false,
      reloadFn: () => {
        reloadCountInitial++;
      },
    });
    assert.equal(reloadOnInitial(), false);
    assert.equal(reloadOnInitial(), false);
    assert.equal(reloadCountInitial, 0);

    let reloadCountUpdate = 0;
    const reloadOnUpdate = createReloadOnceGuard({
      hasControllerOnBoot: true,
      reloadFn: () => {
        reloadCountUpdate++;
      },
    });
    assert.equal(reloadOnUpdate(), true);
    assert.equal(reloadOnUpdate(), false);
    assert.equal(reloadCountUpdate, 1);
  });
});
