import { registerSW } from 'virtual:pwa-register';
import {
  createPwaUpdateController,
  createReloadOnceGuard,
  PWA_UPDATE_MIN_INTERVAL_MS,
  PWA_UPDATE_POLL_INTERVAL_MS,
} from './pwaUpdateScheduler';

let isPwaRegistered = false;

/**
 * Registers the PWA Service Worker in auto-update mode with automatic reload
 * and triggers throttled update checks on boot, resume, reconnect, and interval.
 */
export function registerPwaAutoUpdate(): void {
  if (isPwaRegistered) return;
  if (import.meta.env.DEV) return;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  isPwaRegistered = true;

  const hasControllerOnBoot = Boolean(navigator.serviceWorker.controller);
  const reloadOnce = createReloadOnceGuard({
    hasControllerOnBoot,
    reloadFn: () => window.location.reload(),
  });

  // Fallback for WebKit/iPadOS cases where controllerchange occurs without Workbox activated reload.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    window.setTimeout(() => {
      reloadOnce();
    }, 200);
  });

  let listenersAttached = false;

  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration || listenersAttached) return;
      listenersAttached = true;

      const checkForUpdate = createPwaUpdateController({
        isOnline: () => navigator.onLine,
        now: () => Date.now(),
        minIntervalMs: PWA_UPDATE_MIN_INTERVAL_MS,
        runUpdate: async () => {
          await registration.update();
        },
        onError: (err) => {
          // Non-blocking: offline or Cloudflare Access session expiry must never block 0ms UI.
          console.warn('Service Worker update check failed:', err);
        },
      });

      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          void checkForUpdate();
        }
      };

      const handlePageShow = (event: PageTransitionEvent) => {
        if (event.persisted) {
          void checkForUpdate();
        }
      };

      const handleOnline = () => {
        void checkForUpdate();
      };

      document.addEventListener('visibilitychange', handleVisibilityChange);
      window.addEventListener('pageshow', handlePageShow);
      window.addEventListener('online', handleOnline);
      window.setInterval(() => {
        void checkForUpdate();
      }, PWA_UPDATE_POLL_INTERVAL_MS);

      void checkForUpdate();
    },
    onRegisterError(error) {
      console.warn('Service Worker registration failed:', error);
    },
  });
}
