import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import {
  DESKTOP_VIEWPORT,
  EVIDENCE_DIR,
  MOBILE_VIEWPORT,
  attachErrorListeners,
  ensureCleanEvidenceDir,
  measureLayoutAndTapTargets,
  setupDeterministicEnv,
  writeEvidenceSummary,
  type ScreenCheckRecord,
} from './helpers/mockEnv';

const records: ScreenCheckRecord[] = [];

async function captureScreen(
  page: Page,
  params: {
    id: string;
    file: string;
    label: string;
    viewportLabel: string;
    fullPage: boolean;
    tracker: ReturnType<typeof attachErrorListeners>;
    tapTargetLocators: ReturnType<Page['locator']>[];
  }
): Promise<void> {
  ensureCleanEvidenceDir();
  await page.evaluate(() => window.scrollTo(0, 0));
  const layout = await measureLayoutAndTapTargets(page, params.tapTargetLocators);
  expect(params.tracker.pageErrors, `Uncaught page errors on ${params.id}`).toEqual([]);
  expect(params.tracker.consoleErrors, `Console errors on ${params.id}`).toEqual([]);

  await page.screenshot({
    path: path.join(EVIDENCE_DIR, params.file),
    fullPage: params.fullPage,
    animations: 'disabled',
  });

  records.push({
    id: params.id,
    file: params.file,
    label: params.label,
    viewport: params.viewportLabel,
    consoleErrors: params.tracker.consoleErrors.length,
    pageErrors: params.tracker.pageErrors.length,
    horizontalOverflowPx: layout.horizontalOverflowPx,
    minTapTargetWidthPx: layout.minTapTargetWidthPx,
    minTapTargetHeightPx: layout.minTapTargetHeightPx,
    tapTargetsChecked: layout.tapTargetsChecked,
  });
}

function getShellTapTargets(page: Page) {
  return [
    page.getByRole('button', { name: 'クラウド同期・スプレッドシート設定' }),
    page.getByRole('button', { name: '着用履歴' }),
    page.getByRole('navigation', { name: 'メインナビゲーション' }).getByRole('button'),
  ];
}

test.describe('UI Preview Screenshot Evidence & Layout Guard', () => {
  test.afterAll(() => {
    writeEvidenceSummary(records);
  });

  test('01: TodayView Mobile (Pixel 9a)', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: MOBILE_VIEWPORT,
      hasTouch: true,
      locale: 'ja-JP',
      timezoneId: 'Asia/Tokyo',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const tracker = attachErrorListeners(page);
    await setupDeterministicEnv(page);

    await page.goto('/');
    await expect(page.getByText('千葉県 我孫子市')).toBeVisible();
    await expect(page.getByRole('button', { name: /✅ 今日これ着る/ }).first()).toBeVisible();

    await captureScreen(page, {
      id: '01-today-mobile',
      file: '01-today-mobile.png',
      label: '朝モード初期表示（モバイル）',
      viewportLabel: '412x915',
      fullPage: false,
      tracker,
      tapTargetLocators: [
        ...getShellTapTargets(page),
        page.getByRole('button', { name: /オフィス出社/ }),
        page.getByRole('button', { name: /外出/ }),
        page.getByRole('button', { name: /✅ 今日これ着る/ }).first(),
      ],
    });
    await context.close();
  });

  test('02: TodayView Desktop 2-Pane (Mac mini)', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: DESKTOP_VIEWPORT,
      locale: 'ja-JP',
      timezoneId: 'Asia/Tokyo',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const tracker = attachErrorListeners(page);
    await setupDeterministicEnv(page);

    await page.goto('/');
    await expect(page.getByText('千葉県 我孫子市')).toBeVisible();
    await expect(page.getByRole('button', { name: /✅ 今日これ着る/ }).first()).toBeVisible();

    await captureScreen(page, {
      id: '02-today-desktop',
      file: '02-today-desktop.png',
      label: '朝モード2ペイン表示（デスクトップ）',
      viewportLabel: '1280x800',
      fullPage: false,
      tracker,
      tapTargetLocators: [
        ...getShellTapTargets(page),
        page.getByRole('button', { name: /オフィス出社/ }),
        page.getByRole('button', { name: /✅ 今日これ着る/ }).first(),
      ],
    });
    await context.close();
  });

  test('03: TodayView Decided State Mobile (Pixel 9a)', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: MOBILE_VIEWPORT,
      hasTouch: true,
      locale: 'ja-JP',
      timezoneId: 'Asia/Tokyo',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const tracker = attachErrorListeners(page);
    await setupDeterministicEnv(page);

    await page.goto('/');
    await expect(page.getByText('千葉県 我孫子市')).toBeVisible();
    await page.getByRole('button', { name: /✅ 今日これ着る/ }).first().click();
    await expect(page.getByText('本日の決定コーディネート')).toBeVisible();
    await expect(page.getByRole('button', { name: /本日着用中/ }).first()).toBeVisible();

    await captureScreen(page, {
      id: '03-today-decided-mobile',
      file: '03-today-decided-mobile.png',
      label: '朝モード決定後（モバイル）',
      viewportLabel: '412x915',
      fullPage: false,
      tracker,
      tapTargetLocators: [
        ...getShellTapTargets(page),
        page.getByRole('button', { name: /本日着用中/ }).first(),
      ],
    });
    await context.close();
  });

  test('04: MatrixView Desktop (Mac mini)', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: DESKTOP_VIEWPORT,
      locale: 'ja-JP',
      timezoneId: 'Asia/Tokyo',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const tracker = attachErrorListeners(page);
    await setupDeterministicEnv(page);

    await page.goto('/');
    await page.getByRole('navigation', { name: 'メインナビゲーション' }).getByRole('button', { name: '相性' }).click();
    await expect(page.getByText('総組合せ')).toBeVisible();
    await expect(page.locator('table').first()).toBeVisible();

    await captureScreen(page, {
      id: '04-matrix-desktop',
      file: '04-matrix-desktop.png',
      label: '相性タブ全体マトリックス（デスクトップ）',
      viewportLabel: '1280x800',
      fullPage: true,
      tracker,
      tapTargetLocators: [...getShellTapTargets(page)],
    });
    await context.close();
  });

  test('05: ManageView Mobile (Pixel 9a)', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: MOBILE_VIEWPORT,
      hasTouch: true,
      locale: 'ja-JP',
      timezoneId: 'Asia/Tokyo',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const tracker = attachErrorListeners(page);
    await setupDeterministicEnv(page);

    await page.goto('/');
    await page.getByRole('navigation', { name: 'メインナビゲーション' }).getByRole('button', { name: '管理' }).click();
    await expect(page.getByRole('heading', { name: 'クローゼット写真一覧' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '📦 ワードローブ整理' })).toBeVisible();

    await captureScreen(page, {
      id: '05-manage-mobile',
      file: '05-manage-mobile.png',
      label: '管理タブ（モバイル）',
      viewportLabel: '412x915',
      fullPage: true,
      tracker,
      tapTargetLocators: [...getShellTapTargets(page)],
    });
    await context.close();
  });

  test('06: AiSyncView Mobile (Pixel 9a)', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: MOBILE_VIEWPORT,
      hasTouch: true,
      locale: 'ja-JP',
      timezoneId: 'Asia/Tokyo',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const tracker = attachErrorListeners(page);
    await setupDeterministicEnv(page);

    await page.goto('/');
    await page.getByRole('navigation', { name: 'メインナビゲーション' }).getByRole('button', { name: '追加・相談' }).click();
    await expect(page.getByRole('heading', { name: /服の写真を選択/ })).toBeVisible();

    await captureScreen(page, {
      id: '06-ai-sync-mobile',
      file: '06-ai-sync-mobile.png',
      label: '追加・相談タブ（モバイル）',
      viewportLabel: '412x915',
      fullPage: true,
      tracker,
      tapTargetLocators: [
        ...getShellTapTargets(page),
        page.getByRole('button', { name: /1着ずつ登録/ }),
        page.getByRole('button', { name: /まとめ撮り一括登録/ }),
      ],
    });
    await context.close();
  });
});
