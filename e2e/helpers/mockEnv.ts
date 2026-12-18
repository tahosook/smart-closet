import fs from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';

export const MOBILE_VIEWPORT = { width: 412, height: 915 } as const;
export const DESKTOP_VIEWPORT = { width: 1280, height: 800 } as const;
export const EVIDENCE_DIR = path.resolve(process.cwd(), 'e2e-evidence');

export interface ScreenCheckRecord {
  id: string;
  file: string;
  label: string;
  viewport: string;
  consoleErrors: number;
  pageErrors: number;
  horizontalOverflowPx: number;
  minTapTargetWidthPx: number | null;
  minTapTargetHeightPx: number | null;
  tapTargetsChecked: number;
}

/**
 * Sets deterministic clock, weather API response, and Preview-equivalent
 * /api/bootstrap-config 404 stub without modifying production app code.
 */
export async function setupDeterministicEnv(page: Page): Promise<void> {
  await page.clock.install({ time: new Date('2026-12-18T08:00:00+09:00') });

  await page.route('https://api.open-meteo.com/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        current_weather: {
          temperature: 15,
          weathercode: 1,
        },
        daily: {
          temperature_2m_max: [18],
          temperature_2m_min: [10],
          weathercode: [1],
        },
      }),
    });
  });

  await page.route('**/api/bootstrap-config', async (route) => {
    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Not configured in preview' }),
    });
  });

  await page.route('https://script.google.com/**', async (route) => {
    await route.abort();
  });
}

export interface ErrorTracker {
  consoleErrors: string[];
  pageErrors: string[];
}

const EXPECTED_PREVIEW_NETWORK_ERROR_RE =
  /Failed to load resource: the server responded with a status of 404/;

export function attachErrorListeners(page: Page): ErrorTracker {
  const tracker: ErrorTracker = {
    consoleErrors: [],
    pageErrors: [],
  };

  page.on('pageerror', (err) => {
    tracker.pageErrors.push(err.message);
  });

  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    const locationUrl = msg.location()?.url ?? '';
    const isExpectedPreview404 =
      EXPECTED_PREVIEW_NETWORK_ERROR_RE.test(text) &&
      (locationUrl.includes('/api/bootstrap-config') || locationUrl.includes('/images/'));
    if (!isExpectedPreview404) {
      tracker.consoleErrors.push(`${text}${locationUrl ? ` (${locationUrl})` : ''}`);
    }
  });

  return tracker;
}

export async function measureLayoutAndTapTargets(
  page: Page,
  tapTargetLocators: Locator[]
): Promise<{
  horizontalOverflowPx: number;
  minTapTargetWidthPx: number | null;
  minTapTargetHeightPx: number | null;
  tapTargetsChecked: number;
}> {
  const horizontalOverflowPx = await page.evaluate(() => {
    return Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
  });
  expect(horizontalOverflowPx, 'No horizontal overflow allowed').toBe(0);

  let minWidth: number | null = null;
  let minHeight: number | null = null;
  let checked = 0;

  for (const locator of tapTargetLocators) {
    const count = await locator.count();
    for (let i = 0; i < count; i += 1) {
      const target = locator.nth(i);
      if (!(await target.isVisible())) continue;
      const box = await target.boundingBox();
      if (!box) continue;
      checked += 1;
      const w = Math.round(box.width);
      const h = Math.round(box.height);
      minWidth = minWidth === null ? w : Math.min(minWidth, w);
      minHeight = minHeight === null ? h : Math.min(minHeight, h);
      expect(w, `Tap target width >= 44px`).toBeGreaterThanOrEqual(44);
      expect(h, `Tap target height >= 44px`).toBeGreaterThanOrEqual(44);
    }
  }

  return {
    horizontalOverflowPx,
    minTapTargetWidthPx: minWidth,
    minTapTargetHeightPx: minHeight,
    tapTargetsChecked: checked,
  };
}

export function ensureCleanEvidenceDir(): void {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
}

export function writeEvidenceSummary(records: ScreenCheckRecord[]): void {
  ensureCleanEvidenceDir();
  const jsonPath = path.join(EVIDENCE_DIR, 'summary.json');
  fs.writeFileSync(jsonPath, JSON.stringify({ generatedAt: new Date().toISOString(), screens: records }, null, 2));
}
