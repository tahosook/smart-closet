/**
 * Pure scheduling and reload-guard helpers for PWA Service Worker auto-updates.
 * Kept DOM-free so they can be verified in the Node test suite.
 */

export const PWA_UPDATE_MIN_INTERVAL_MS = 60_000;
export const PWA_UPDATE_POLL_INTERVAL_MS = 60 * 60 * 1000;

export interface UpdateCheckDecisionInput {
  isOnline: boolean;
  nowMs: number;
  lastCheckedAtMs: number | null;
  isChecking: boolean;
  minIntervalMs?: number;
}

/**
 * Returns true when an update check should be attempted given online status,
 * in-flight state, and throttle interval.
 */
export function shouldCheckPwaUpdate(input: UpdateCheckDecisionInput): boolean {
  if (!input.isOnline) return false;
  if (input.isChecking) return false;

  const minInterval = input.minIntervalMs ?? PWA_UPDATE_MIN_INTERVAL_MS;
  if (input.lastCheckedAtMs !== null && input.nowMs - input.lastCheckedAtMs < minInterval) {
    return false;
  }

  return true;
}

export interface PwaUpdateControllerOptions {
  isOnline: () => boolean;
  now: () => number;
  runUpdate: () => Promise<void>;
  minIntervalMs?: number;
  onError?: (error: unknown) => void;
}

/**
 * Creates a throttled, concurrency-safe update check trigger.
 */
export function createPwaUpdateController(
  options: PwaUpdateControllerOptions
): () => Promise<boolean> {
  let lastCheckedAtMs: number | null = null;
  let isChecking = false;

  return async (): Promise<boolean> => {
    const nowMs = options.now();
    if (
      !shouldCheckPwaUpdate({
        isOnline: options.isOnline(),
        nowMs,
        lastCheckedAtMs,
        isChecking,
        minIntervalMs: options.minIntervalMs,
      })
    ) {
      return false;
    }

    isChecking = true;
    lastCheckedAtMs = nowMs;
    try {
      await options.runUpdate();
      return true;
    } catch (error) {
      options.onError?.(error);
      return false;
    } finally {
      isChecking = false;
    }
  };
}

export interface ReloadOnceGuardOptions {
  hasControllerOnBoot: boolean;
  reloadFn: () => void;
}

/**
 * Ensures page reload runs at most once and never on initial SW installation
 * (when no controller was present on boot).
 */
export function createReloadOnceGuard(options: ReloadOnceGuardOptions): () => boolean {
  let hasReloaded = false;

  return (): boolean => {
    if (!options.hasControllerOnBoot || hasReloaded) {
      return false;
    }
    hasReloaded = true;
    options.reloadFn();
    return true;
  };
}
