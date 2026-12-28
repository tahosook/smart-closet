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

  test('Flow 5: Shopping consultation direct Gemini API, follow-up & error fallbacks (preserve input)', async ({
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

    let apiCallCount = 0;
    let nextResponder: (body: { task: string; contents: { role: string; text: string }[]; image?: unknown }) => {
      status: number;
      body: Record<string, unknown>;
    } = () => ({
      status: 200,
      body: {
        ok: true,
        task: 'shopping_consultation',
        text: '初回提案: 黒の綺麗めテーパードスラックスを1本買い足すと出社コーデが安定します。',
        model: 'gemini-helium',
        finishReason: 'STOP',
      },
    });

    await page.route('**/api/gemini', async (route) => {
      apiCallCount += 1;
      const reqBody = route.request().postDataJSON();
      // Verify text-only invariant (no image sent)
      expect(reqBody.task).toBe('shopping_consultation');
      expect(reqBody.image).toBeUndefined();
      const res = nextResponder(reqBody);
      await route.fulfill({
        status: res.status,
        contentType: 'application/json',
        body: JSON.stringify(res.body),
      });
    });

    await page.goto('/');
    await page.getByRole('navigation', { name: 'メインナビゲーション' }).getByRole('button', { name: '追加・相談' }).click();

    // Free-tier disclosure & copy fallback button must always be visible
    await expect(page.getByText(/「Gemini に直接相談」では.*無料枠 Gemini API/)).toBeVisible();
    await expect(page.getByRole('button', { name: /買い足し相談用プロンプトをコピー/ })).toBeVisible();

    const memoInput = page.locator('#shopping-consultation-memo');
    await memoInput.fill('出社用パンツを増やしたい');

    // 1. Direct consultation success
    const directBtn = page.getByRole('button', { name: /Gemini に直接相談する/ });
    const directBox = await directBtn.boundingBox();
    expect(directBox && Math.round(directBox.height) >= 44, 'Direct consultation button >= 44px').toBe(true);
    await directBtn.click();

    await expect(page.getByText(/初回提案: 黒の綺麗めテーパードスラックス/)).toBeVisible();
    await expect(page.getByText('残り 5 回')).toBeVisible();
    expect(apiCallCount).toBe(1);

    // 2. Follow-up error (429 quota_exceeded) preserves follow-up input & shows fallback actions
    nextResponder = () => ({
      status: 429,
      body: { ok: false, code: 'quota_exceeded', error: 'quota exceeded' },
    });
    const followUpInput = page.locator('#shopping-consultation-followup');
    await followUpInput.fill('予算は1万円前後');
    await page.getByRole('button', { name: '送信', exact: true }).click();

    const alertBox = page.getByRole('alert').filter({ hasText: /無料枠上限/ });
    await expect(alertBox).toBeVisible();
    await expect(followUpInput).toHaveValue('予算は1万円前後');
    await expect(memoInput).toHaveValue('出社用パンツを増やしたい');
    const copyFallbackBtn = alertBox.getByRole('button', { name: /プロンプトをコピーして手動で続行/ });
    await expect(copyFallbackBtn).toBeVisible();

    // Verify copy fallback includes the failed follow-up question
    await page.evaluate(() => {
      let captured = '';
      Object.defineProperty(window, '__e2e_last_copied', {
        get: () => captured,
        configurable: true,
      });
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text: string) => {
            captured = text;
          },
        },
        configurable: true,
      });
    });
    await copyFallbackBtn.click();
    const copiedOn429 = await page.evaluate(
      () => (window as unknown as { __e2e_last_copied: string }).__e2e_last_copied
    );
    expect(copiedOn429).toContain('【私（追質問・未送信）】');
    expect(copiedOn429).toContain('予算は1万円前後');

    // 3. Retry succeeds with 502 invalid_response fallback first, still preserving input
    nextResponder = () => ({
      status: 502,
      body: { ok: false, code: 'invalid_response', error: 'blocked' },
    });
    await alertBox.getByRole('button', { name: '再試行' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /有効な回答を取得できませんでした/ })).toBeVisible();
    await expect(followUpInput).toHaveValue('予算は1万円前後');

    // 4. Retry succeeds and appends turn
    nextResponder = (reqBody) => {
      expect(reqBody.contents.length).toBe(3);
      return {
        status: 200,
        body: {
          ok: true,
          task: 'shopping_consultation',
          text: '追質問回答: 1万円前後ならウォッシャブル素材の濃色テーパードが最適です。',
          model: 'gemini-helium',
          finishReason: 'STOP',
        },
      };
    };
    await page.getByRole('button', { name: '再試行' }).click();
    await expect(page.getByText(/追質問回答: 1万円前後ならウォッシャブル素材/)).toBeVisible();
    await expect(followUpInput).toHaveValue('');
    await expect(page.getByText('残り 4 回')).toBeVisible();
    await expect(page.getByRole('button', { name: /この条件をコピーして Gemini アプリで詳しく相談/ })).toBeVisible();

    // 5. Starting a brand-new consultation while existing conversation is shown:
    //    if the new initial request fails, copy fallback must use the new memo/prompt (not previous conversation).
    await memoInput.fill('夏用の半袖シャツを探したい');
    nextResponder = () => ({
      status: 429,
      body: { ok: false, code: 'quota_exceeded', error: 'quota exceeded' },
    });
    await page.getByRole('button', { name: /現在のメモで新しく直接相談/ }).click();
    const newConsultAlert = page.getByRole('alert').filter({ hasText: /無料枠上限/ });
    await expect(newConsultAlert).toBeVisible();
    await newConsultAlert.getByRole('button', { name: /プロンプトをコピーして手動で続行/ }).click();
    const copiedNewConsult = await page.evaluate(
      () => (window as unknown as { __e2e_last_copied: string }).__e2e_last_copied
    );
    expect(copiedNewConsult).toContain('夏用の半袖シャツを探したい');
    expect(copiedNewConsult).not.toContain('追質問回答: 1万円前後ならウォッシャブル素材');

    // Check no horizontal overflow on mobile after rendering conversation
    const overflow = await page.evaluate(() =>
      Math.max(0, document.documentElement.scrollWidth - window.innerWidth)
    );
    expect(overflow).toBe(0);

    // Filter only unexpected console errors (429/502 fulfilled above log network errors in Chromium)
    const unexpectedConsoleErrors = tracker.consoleErrors.filter(
      (msg) => !msg.includes('/api/gemini') && !msg.includes('status of 429') && !msg.includes('status of 502')
    );
    expect(tracker.pageErrors).toEqual([]);
    expect(unexpectedConsoleErrors).toEqual([]);
    await context.close();
  });

  test('Flow 6: Single garment registration Gemini API (photo required, Step 3 handoff, fallbacks & batch untouched)', async ({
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

    let nextResponder: (reqBody: {
      task: string;
      contents: { role: string; text: string }[];
      image?: { mimeType: string; base64Data: string };
    }) => { status: number; body: Record<string, unknown> } = () => ({
      status: 502,
      body: { ok: false, code: 'invalid_response', error: 'blocked' },
    });

    let callCount = 0;
    await page.route('**/api/gemini', async (route) => {
      callCount += 1;
      const reqBody = route.request().postDataJSON();
      expect(reqBody.task).toBe('single_registration');
      expect(reqBody.contents.length).toBe(1);
      expect(reqBody.image?.mimeType).toBe('image/jpeg');
      expect(typeof reqBody.image?.base64Data).toBe('string');
      expect(reqBody.image.base64Data.length).toBeGreaterThan(0);
      expect(reqBody.image.base64Data.startsWith('data:')).toBe(false);
      const res = nextResponder(reqBody);
      await route.fulfill({
        status: res.status,
        contentType: 'application/json',
        body: JSON.stringify(res.body),
      });
    });

    await page.goto('/');
    await page.getByRole('navigation', { name: 'メインナビゲーション' }).getByRole('button', { name: '追加・相談' }).click();

    // 1. Single mode without photo: button disabled & disclosure visible
    const analyzeBtn = page.getByRole('button', { name: /Gemini で自動解析する/ });
    await expect(analyzeBtn).toBeVisible();
    await expect(analyzeBtn).toBeDisabled();
    await expect(page.getByText(/服の写真 1 枚/)).toBeVisible();
    await expect(page.getByText(/Step 1 で服の写真を選択すると自動解析を実行できます/)).toBeVisible();

    // 2. Batch mode hides direct API analysis button (copy workflow retained)
    await page.getByRole('button', { name: /まとめ撮り一括登録/ }).click();
    await expect(page.getByRole('button', { name: /Gemini で自動解析する/ })).toHaveCount(0);
    await page.getByRole('button', { name: /1着ずつ登録/ }).click();
    await expect(page.getByRole('button', { name: /Gemini で自動解析する/ })).toBeVisible();

    // 3. Select a tiny test image (converted to JPEG by processGarmentImage)
    const tinyPngBuffer = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );
    await page.locator('input[type="file"]').setInputFiles({
      name: 'shirt.png',
      mimeType: 'image/png',
      buffer: tinyPngBuffer,
    });
    await expect(page.getByText('下書き写真')).toBeVisible();
    await expect(analyzeBtn).toBeEnabled();
    const analyzeBox = await analyzeBtn.boundingBox();
    expect(analyzeBox && Math.round(analyzeBox.height) >= 44, 'Analyze button >= 44px').toBe(true);

    // Seed existing jsonInput text to verify 502 invalid_response does NOT overwrite it
    const step3Textarea = page.locator('textarea').first();
    await step3Textarea.fill('{"keep":"existing"}');

    // 4. 502 invalid_response preserves existing jsonInput
    await analyzeBtn.click();
    await expect(page.getByRole('alert').filter({ hasText: /有効な回答を取得できませんでした/ })).toBeVisible();
    await expect(step3Textarea).toHaveValue('{"keep":"existing"}');
    expect(callCount).toBe(1);

    // 5. Malformed JSON response preserves existing jsonInput until user explicitly applies it
    nextResponder = () => ({
      status: 200,
      body: {
        ok: true,
        task: 'single_registration',
        text: '{"broken": true',
        model: 'gemini-helium',
        finishReason: 'STOP',
      },
    });
    await page.getByRole('button', { name: '再試行' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /一部不備がありました/ })).toBeVisible();
    await expect(step3Textarea).toHaveValue('{"keep":"existing"}');
    await page.getByRole('button', { name: /Step 3 へ反映する（手動修正）/ }).click();
    await expect(step3Textarea).toHaveValue('{"broken": true');

    // 6. Valid single garment JSON populates Step 3 confirmation panel (without auto-saving)
    const validGarmentJson = JSON.stringify({
      id: 'S10',
      category: 'shirt',
      name: 'テスト濃紺ブロードシャツ',
      color: '濃紺',
      isOuterwear: false,
      imageUrl: '/images/S10.jpg',
      seasonSleeve: '長袖・通年',
      dressScore: 4.0,
      comfortScore: 4.0,
      officeRecommendIds: ['P3'],
      remoteRecommendIds: ['P9'],
      ngIds: [],
      ngReason: 'なし',
      notes: 'API自動解析テスト',
    });
    nextResponder = () => ({
      status: 200,
      body: {
        ok: true,
        task: 'single_registration',
        text: validGarmentJson,
        model: 'gemini-helium',
        finishReason: 'STOP',
      },
    });
    await analyzeBtn.click();
    await expect(page.getByText(/解析結果を Step 3 に読み込みました/)).toBeVisible();
    await expect(page.getByText(/取り込み内容の確認・微修正 \(ID: S10\)/)).toBeVisible();
    // Verify not auto-committed (still 24 active items shown in consultation badge)
    await expect(page.getByText('現在24着（シャツ9・パンツ15）')).toBeVisible();

    const overflow = await page.evaluate(() =>
      Math.max(0, document.documentElement.scrollWidth - window.innerWidth)
    );
    expect(overflow).toBe(0);

    const unexpectedConsoleErrors = tracker.consoleErrors.filter(
      (msg) => !msg.includes('/api/gemini') && !msg.includes('status of 502')
    );
    expect(tracker.pageErrors).toEqual([]);
    expect(unexpectedConsoleErrors).toEqual([]);
    await context.close();
  });
});
