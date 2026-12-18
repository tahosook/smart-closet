import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import {
  DESKTOP_VIEWPORT,
  MOBILE_VIEWPORT,
  attachErrorListeners,
  setupDeterministicEnv,
} from './helpers/mockEnv';

test.describe('Core UI Integration Flows (Real Build + Browser)', () => {
  test('Flow 1: Morning 1-second decision, auto-open outerwear picker & reload persistence', async ({
    browser,
  }) => {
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

    // Mark S1 (long-sleeve) as outerwear via Manage tab UI (zero localStorage test injection)
    await page.getByRole('navigation', { name: 'メインナビゲーション' }).getByRole('button', { name: '管理' }).click();
    await page.getByRole('button', { name: /今着ている服から選んで片付ける/ }).click();
    await page.getByTitle('羽織りに変更').first().click();

    // Return to Today tab: weather stub is 18°C (long sleeve), S2 is selected single top
    await page.getByRole('navigation', { name: 'メインナビゲーション' }).getByRole('button', { name: '朝モード' }).click();
    await expect(page.getByRole('button', { name: '🧥 羽織りから' })).toBeVisible();

    // Decide pants -> cold day auto-opens OuterwearPickerModal
    await page.getByRole('button', { name: /✅ 今日これ着る/ }).first().click();
    const pickerDialog = page.getByRole('dialog', { name: /仕上げの羽織りを1着足す/ });
    await expect(pickerDialog).toBeVisible();

    // Select S1 outerwear and confirm 3-garment outfit
    await pickerDialog.getByRole('button', { name: /S1 .* を選択/ }).click();
    await pickerDialog.getByRole('button', { name: 'この3着で完了' }).click();
    await expect(pickerDialog).toBeHidden();

    await expect(page.getByText('本日の決定コーディネート')).toBeVisible();

    // Reload and verify 3-garment decision and wear history persist
    await page.reload();
    await expect(page.getByText('本日の決定コーディネート')).toBeVisible();
    await expect(page.getByTitle('タップして羽織りを変更')).toBeVisible();

    await page.getByRole('button', { name: '着用履歴' }).click();
    const historyDialog = page.getByRole('dialog', { name: '着用履歴' });
    await expect(historyDialog).toBeVisible();
    await expect(historyDialog.getByText(/2026-12-18 \(出社\)/)).toBeVisible();
    await expect(historyDialog.getByText(/＋ 🧥/)).toBeVisible();

    expect(tracker.pageErrors).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
    await context.close();
  });

  test('Flow 2: Domain invariants in UI (cooling, office dress code & wife NG exclusion)', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: DESKTOP_VIEWPORT,
      locale: 'ja-JP',
      timezoneId: 'Asia/Tokyo',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const tracker = attachErrorListeners(page);
    await setupDeterministicEnv(page);

    // Seed yesterday's wear record (2026-12-17) for S2 + P9 and a non-collared knit top (S99)
    // so both office (collared shirts) and remote (non-shirt casual tops) populations are active.
    const rawCloset = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'src/data/closet.json'), 'utf8')
    );
    const seededCloset = {
      ...rawCloset,
      items: [
        ...rawCloset.items.map((item: { id: string; remoteRecommendIds: string[] }) =>
          item.id === 'P14' || item.id === 'P13'
            ? { ...item, remoteRecommendIds: [...item.remoteRecommendIds, 'S99'] }
            : item
        ),
        {
          id: 'S99',
          category: 'shirt',
          name: '白無地クルーネックニット',
          imageUrl: '',
          seasonSleeve: '長袖・通年',
          dressScore: 3.5,
          comfortScore: 5.0,
          officeRecommendIds: ['P8', 'P3'],
          remoteRecommendIds: ['P14', 'P13'],
          ngIds: [],
          ngReason: 'なし',
          notes: '外出用ニット',
          color: '白',
        },
      ],
    };

    await page.addInitScript((customData) => {
      if (!window.localStorage.getItem('__e2e_flow2_seeded')) {
        window.localStorage.setItem('smart_closet_custom_data', JSON.stringify(customData));
        window.localStorage.setItem(
          'smart_closet_wear_history',
          JSON.stringify([
            {
              id: 'wear-yesterday-p9',
              date: '2026-12-17',
              shirtId: 'S2',
              pantsId: 'P9',
              scene: 'office',
              timestamp: 1797465600000,
            },
          ])
        );
        window.localStorage.setItem('__e2e_flow2_seeded', '1');
      }
    }, seededCloset);

    await page.goto('/');
    await expect(page.getByText('千葉県 我孫子市')).toBeVisible();

    // 1. Cooling invariant: P9 worn yesterday is demoted to bottom (#3) and shows cooling badge
    await expect(page.getByText('🥇 第1候補')).toBeVisible();
    await expect(page.getByText('⚠️ 昨日着用（冷却中）')).toBeVisible();
    const thirdCandidateCard = page.locator('div', { hasText: '🥉 第3候補' }).filter({
      has: page.locator('h3', { hasText: 'ミディアムグレーイージースラックス' }),
    }).first();
    await expect(thirdCandidateCard).toBeVisible();
    await expect(thirdCandidateCard.getByText('⚠️ 昨日着用（冷却中）')).toBeVisible();

    // 2. Office dress code invariant: dressScore < 3.0 sweatpants/joggers excluded in office, shown in remote
    await expect(page.locator('h3', { hasText: 'チャコールグレージョガーパンツ' })).toHaveCount(0);
    await page.getByRole('button', { name: /🚶 外出/ }).click();
    await expect(page.locator('h3', { hasText: 'チャコールグレージョガーパンツ' })).toBeVisible();
    await page.getByRole('button', { name: /🏢 オフィス出社/ }).click();
    await expect(page.locator('h3', { hasText: 'チャコールグレージョガーパンツ' })).toHaveCount(0);

    // 3. Wife NG invariant: immediate exclusion from TodayView + reflected in MatrixView
    await page.getByRole('button', { name: /🚨 奥様NGに登録/ }).first().click();
    const ngDialog = page.getByRole('dialog', { name: /NG登録/ });
    await expect(ngDialog).toBeVisible();
    await ngDialog.getByRole('button', { name: 'NGに登録する（候補から除外）' }).click();
    await expect(ngDialog).toBeHidden();

    await page.getByRole('button', { name: /🚫 このトップスのNGパンツ/ }).click();
    await expect(page.getByText('🚨 奥様NG', { exact: true }).first()).toBeVisible();

    await page.getByRole('navigation', { name: 'メインナビゲーション' }).getByRole('button', { name: '相性' }).click();
    await expect(page.getByText('30組')).toBeVisible();

    expect(tracker.pageErrors).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
    await context.close();
  });

  test('Flow 3: Manage archive/unarchive & nested modal Escape hierarchy', async ({
    browser,
  }) => {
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

    // 1. Archive S2 in Manage tab -> excluded on Today tab -> Unarchive -> restored
    await page.getByRole('navigation', { name: 'メインナビゲーション' }).getByRole('button', { name: '管理' }).click();
    await page.getByRole('button', { name: /今着ている服から選んで片付ける/ }).click();
    await page.getByTitle('白無地長袖シャツ（紺ボタン） を片付ける').click();
    await expect(page.getByText('1着 片付けた服')).toBeVisible();

    await page.getByRole('navigation', { name: 'メインナビゲーション' }).getByRole('button', { name: '朝モード' }).click();
    await expect(page.getByRole('button', { name: /気温に合うトップスを全部見る（全4着）/ })).toBeVisible();

    await page.getByRole('navigation', { name: 'メインナビゲーション' }).getByRole('button', { name: '管理' }).click();
    await page.getByTitle('白無地長袖シャツ（紺ボタン） を出す').click();
    await expect(page.getByText('0着 片付けた服')).toBeVisible();

    await page.getByRole('navigation', { name: 'メインナビゲーション' }).getByRole('button', { name: '朝モード' }).click();
    await expect(page.getByRole('button', { name: /気温に合うトップスを全部見る（全5着）/ })).toBeVisible();

    // 2. Nested modal Escape hierarchy: OutfitDetailModal -> FullscreenPhotoViewer
    await page
      .getByRole('button', {
        name: '白無地長袖シャツ（紺ボタン） × ミディアムグレーイージースラックス の上下拡大プレビュー',
      })
      .click();
    const detailDialog = page.getByRole('dialog', { name: '上下コーディネート詳細' });
    await expect(detailDialog).toBeVisible();

    await detailDialog.getByRole('button', { name: 'S2 白無地長袖シャツ（紺ボタン） を全画面で拡大' }).click();
    const fullscreenDialog = page.getByRole('dialog', {
      name: 'S2 白無地長袖シャツ（紺ボタン） の全画面表示',
    });
    await expect(fullscreenDialog).toBeVisible();

    // First Escape closes only FullscreenPhotoViewer, keeping OutfitDetailModal open
    await page.keyboard.press('Escape');
    await expect(fullscreenDialog).toBeHidden();
    await expect(detailDialog).toBeVisible();

    // Second Escape closes OutfitDetailModal
    await page.keyboard.press('Escape');
    await expect(detailDialog).toBeHidden();

    expect(tracker.pageErrors).toEqual([]);
    expect(tracker.consoleErrors).toEqual([]);
    await context.close();
  });

  test('Flow 4: PWA production build assets, Service Worker registration & offline 0ms reload', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: MOBILE_VIEWPORT,
      hasTouch: true,
      locale: 'ja-JP',
      timezoneId: 'Asia/Tokyo',
      serviceWorkers: 'allow',
    });
    const page = await context.newPage();
    const tracker = attachErrorListeners(page);

    await page.route('https://api.open-meteo.com/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          current_weather: { temperature: 15, weathercode: 1 },
          daily: { temperature_2m_max: [18], temperature_2m_min: [10], weathercode: [1] },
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

    const manifestRes = await page.request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.short_name).toBe('SmartCloset');

    const swRes = await page.request.get('/sw.js');
    expect(swRes.status()).toBe(200);

    await page.goto('/');
    await expect(page.getByText('千葉県 我孫子市')).toBeVisible();

    const swActivated = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active);
    });
    expect(swActivated).toBe(true);

    // Reload once so the active Service Worker controls the client
    await page.reload();
    const hasController = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    expect(hasController).toBe(true);

    // Switch browser offline and verify 0ms local-first reload & wear decision works
    await page.unroute('https://api.open-meteo.com/**');
    await context.setOffline(true);

    await page.reload();
    await expect(page.getByRole('button', { name: /✅ 今日これ着る/ }).first()).toBeVisible();
    await page.getByRole('button', { name: /✅ 今日これ着る/ }).first().click();
    await expect(page.getByText('本日の決定コーディネート')).toBeVisible();

    // Reload again while still offline to verify localStorage decision survives
    await page.reload();
    await expect(page.getByText('本日の決定コーディネート')).toBeVisible();

    await context.setOffline(false);
    expect(tracker.pageErrors).toEqual([]);
    await context.close();
  });
});
