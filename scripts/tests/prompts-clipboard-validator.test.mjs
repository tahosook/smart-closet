import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { copyTextToClipboard } from '../../src/utils/clipboard.ts';
import {
  STYLIST_PERSONA_HEADER,
  SHARED_STYLING_CORE_RULES,
  OUTERWEAR_CLASSIFICATION_GUIDE,
  buildSingleRegistrationPrompt,
  buildBatchRegistrationPrompt,
  buildShoppingConsultationPrompt,
  buildQuickRebuildPrompt,
  buildWardrobeRebuildPrompt,
} from '../../src/utils/prompts.ts';
import {
  validateDocLinksAndPaths,
  collectDocFilesToVerify,
  collectRootEnvFiles,
  scanFilesForSecrets,
} from '../validate-closet.mjs';
import { projectRoot, getClosetFixture } from './helpers/gas-test-helpers.mjs';

describe('Shopping Consultation Prompt, Clipboard & Repo Validator Guards', () => {
  test('TC 29: buildShoppingConsultationPrompt pure domain logic', () => {
    const rawClosetJson = getClosetFixture();

    const mockWearHistory = [
      { id: 'w1', date: '2026-10-30', shirtId: 'S1', pantsId: 'P3', scene: 'office', timestamp: 1000 },
      { id: 'w2', date: '2026-10-31', shirtId: 'S1', pantsId: 'P9', scene: 'office', timestamp: 2000 },
      { id: 'w3', date: '2026-11-01', shirtId: 'S2', pantsId: 'P8', scene: 'office', timestamp: 3000 },
    ];
    const mockWifeNgs = [
      { shirtId: 'S2', pantsId: 'P8', reason: '色合いが重たい', createdAt: '2026-10-25' },
      { shirtId: 'S1', pantsId: 'P12', reason: 'シルエットがアンバランス', createdAt: '2026-10-26' },
    ];
    const userMemo = '出社で使えるスラックスのバリエーションを増やしたいです。';

    const promptWithHistory = buildShoppingConsultationPrompt({
      items: rawClosetJson.items,
      wifeNgPairs: mockWifeNgs,
      wearHistory: mockWearHistory,
      userMemo,
    });

    assert.ok(promptWithHistory.includes('40代後半男性（オフィス出社・リモートワーク併用）専属のプロスタイリストAI'));
    assert.ok(promptWithHistory.includes('JSONコードではなく、人間が読みやすい自然言語の対話形式'));
    assert.ok(promptWithHistory.includes(userMemo));

    assert.ok(promptWithHistory.includes('[S1] 濃インディゴ無地長袖シャツ'));
    assert.ok(promptWithHistory.includes('着用回数: 2回'));
    assert.ok(promptWithHistory.includes('[S2] 白無地長袖シャツ（紺ボタン）'));
    assert.ok(promptWithHistory.includes('着用回数: 1回'));
    assert.ok(promptWithHistory.includes('[S3] サックスシャンブレー長袖シャツ'));
    assert.ok(promptWithHistory.includes('着用回数: 0回'));
    assert.ok(promptWithHistory.includes('[P3] グレージュチノトラウザー'));
    assert.ok(promptWithHistory.includes('[P8] 濃紺スリムテーパードスラックス'));
    assert.ok(promptWithHistory.includes('[P1] 濃紺ステッチベイカーパンツ'));

    assert.ok(promptWithHistory.includes('出社推奨: P3, P9, P12'));
    assert.ok(promptWithHistory.includes('NG相手: P1, P5, P6, P8, P11（上下同系色の濃紺になり、作業着・パジャマ見えするため）'));

    assert.ok(promptWithHistory.includes('S2 × P8: 色合いが重たい'));
    assert.ok(promptWithHistory.includes('S1 × P12: シルエットがアンバランス'));
    assert.ok(promptWithHistory.includes('通常の提案ではこのペアを推薦しないでください'));
    assert.ok(promptWithHistory.includes('服自体の着用や他アイテムとの活用を禁止するものではありません'));

    assert.equal(promptWithHistory.includes('【参考・別枠】'), false);
    assert.equal(promptWithHistory.includes('片付けた服:'), false);
    assert.equal(promptWithHistory.includes('片付けた服の活用'), false);
    assert.ok(promptWithHistory.includes('登録済み奥様NG（現役同士）: 2件'));

    assert.ok(promptWithHistory.includes('ドレス度3.5以上＝優先'));
    assert.ok(promptWithHistory.includes('3.0以上3.5未満＝出社可の次点'));
    assert.ok(promptWithHistory.includes('3.0未満（スウェット・ジョガー系）＝出社除外'));
    assert.ok(promptWithHistory.includes('トップスは「ドレス度3.0以上」を対象'));
    assert.ok(promptWithHistory.includes('パンツ・トップスともにドレス度3.5以上を狙う'));

    const prioritySection = promptWithHistory.split('### 判断の優先順位')[1].split('### AIへの回答・相談指示')[0];
    const idxWife = prioritySection.indexOf('奥様NG');
    const idxRules = prioritySection.indexOf('スタイリング原則');
    const idxItemNg = prioritySection.indexOf('個別NG');
    const idxRec = prioritySection.indexOf('推奨相手');
    const idxAi = prioritySection.indexOf('AI判断');
    assert.ok(idxWife >= 0 && idxWife < idxRules && idxRules < idxItemNg && idxItemNg < idxRec && idxRec < idxAi);

    assert.ok(promptWithHistory.includes('現在の現役の手持ち服だけで十分に回せると判断した場合は、無理に購入を勧めず「今は買い足し不要」という結論を出しても構いません'));
    assert.ok(promptWithHistory.includes('2026-10-30 〜 2026-11-01（記録3件：出社3件 / リモート・外出0件）'));
    assert.ok(promptWithHistory.includes('着用回数が少ない＝不要'));
    assert.ok(promptWithHistory.includes('2. **対話の進め方**:'));
    assert.ok(promptWithHistory.includes('ユーザーメモ最優先'));
    assert.ok(promptWithHistory.includes('初回は2〜3案に絞る'));
    assert.ok(promptWithHistory.includes('優先度の高い2〜3案（買い足し不要の結論を含む）に絞り'));
    assert.ok(promptWithHistory.includes('逆質問を添える'));
    assert.ok(promptWithHistory.includes('3. **正確性・ハルシネーション防止ルール**:'));
    assert.ok(promptWithHistory.includes('実在IDのみ使用'));
    assert.ok(promptWithHistory.includes('言及する手持ち服は、このプロンプト内に記載されているIDと情報のみを使ってください'));
    assert.ok(promptWithHistory.includes('不確かな情報の明示'));
    assert.ok(promptWithHistory.includes('ブランド名・価格の抑制'));
    assert.ok(promptWithHistory.includes('濃紺・インディゴ同士は絶対NG。他の同系色・近似トーンも原則として避ける（個別NGに従う）'));
    assert.ok(promptWithHistory.includes('淡青×青デニムの禁止'));
    assert.ok(promptWithHistory.includes('淡色×淡色の膨張禁止'));
    assert.ok(promptWithHistory.includes('柄×柄の完全禁止'));
    const pantsSectionWithHistory = promptWithHistory.split('【パンツ・ボトムス')[1].split('【注意喚起】')[0];
    assert.ok(pantsSectionWithHistory.includes('出社推奨: S2, S3, S4, S5, S6, S7, S9'));

    const springPrompt = buildShoppingConsultationPrompt({ items: rawClosetJson.items, wifeNgPairs: [], todayStr: '2026-04-15' });
    assert.ok(springPrompt.includes('2026-04-15（現在季節: 春）／ 対象季節の目安: 春〜初夏'));
    const summerPrompt = buildShoppingConsultationPrompt({ items: rawClosetJson.items, wifeNgPairs: [], todayStr: '2026-07-20' });
    assert.ok(summerPrompt.includes('2026-07-20（現在季節: 夏）／ 対象季節の目安: 夏〜初秋'));
    const autumnPrompt = buildShoppingConsultationPrompt({ items: rawClosetJson.items, wifeNgPairs: [], todayStr: '2026-10-10' });
    assert.ok(autumnPrompt.includes('2026-10-10（現在季節: 秋）／ 対象季節の目安: 秋〜冬'));
    const winterPrompt = buildShoppingConsultationPrompt({ items: rawClosetJson.items, wifeNgPairs: [], todayStr: '2026-12-10' });
    assert.ok(winterPrompt.includes('2026-12-10（現在季節: 冬）／ 対象季節の目安: 冬〜初春'));

    assert.ok(springPrompt.includes('着用履歴の集計期間: 記録なし（0件）'));
    const singleDayPrompt = buildShoppingConsultationPrompt({
      items: rawClosetJson.items,
      wifeNgPairs: [],
      wearHistory: [{ id: 'w_one', date: '2026-05-01', shirtId: 'S2', pantsId: 'P8', scene: 'remote', timestamp: 1000 }],
      todayStr: '2026-05-02',
    });
    assert.ok(singleDayPrompt.includes('2026-05-01（記録1件：出社0件 / リモート・外出1件）'));

    const summaryInHistory = promptWithHistory.split('### 【事前集計サマリ】')[1].split('### 【主データ】')[0];
    assert.ok(summaryInHistory.includes('現役トップス: 全9着（1枚もの 9着 / 羽織り 0着、うちドレス度3.0以上 9着）'));
    assert.ok(summaryInHistory.includes('現役パンツ: 全15本（出社優先[ドレス度3.5以上] 6本 / 出社可・次点[3.0以上3.5未満] 0本 / 出社除外[3.0未満] 9本）'));
    assert.ok(summaryInHistory.includes('出社可能パンツ（ドレス度3.0以上）: 濃紺: 3本、ミディアムグレー: 1本、グレージュ: 1本、オリーブ: 1本'));
    assert.ok(summaryInHistory.includes('**現役トップスの袖丈・季節分布**: 長袖系 5着 / 七分袖系 2着 / 半袖系 2着'));
    assert.ok(summaryInHistory.includes('[S1] 濃インディゴ無地長袖シャツ（出社推奨2本 / 出社可非NG2本 / 全NG9本）'));
    assert.ok(summaryInHistory.includes('**相棒が少ない出社可能パンツ（1枚ものの出社推奨3着以下 または NG率40%以上）**: なし'));

    const promptWithOuterwearSummary = buildShoppingConsultationPrompt({
      items: [
        ...rawClosetJson.items,
        {
          id: 'S99',
          category: 'shirt',
          name: 'テスト濃紺カーディガン',
          imageUrl: '/images/S99.jpg',
          seasonSleeve: '長袖・秋冬',
          dressScore: 3.5,
          comfortScore: 4.5,
          officeRecommendIds: [],
          remoteRecommendIds: [],
          ngIds: [],
          ngReason: 'なし',
          notes: '羽織りテスト',
          color: '濃紺',
          isOuterwear: true,
        },
      ],
      wifeNgPairs: [],
      todayStr: '2026-12-10',
    });
    const outerwearSummary = promptWithOuterwearSummary.split('### 【事前集計サマリ】')[1].split('### 【主データ】')[0];
    assert.ok(outerwearSummary.includes('1枚もの 9着 / 羽織り 1着'));
    assert.equal(outerwearSummary.includes('[S99]'), false);

    const makeTestShirt = (id, dressScore, officeRecommendIds = [], ngIds = []) => ({
      id,
      category: 'shirt',
      name: `テストトップス${id}`,
      imageUrl: `/images/${id}.jpg`,
      seasonSleeve: '長袖・通年',
      dressScore,
      comfortScore: 4.5,
      officeRecommendIds,
      remoteRecommendIds: [],
      ngIds,
      ngReason: ngIds.length > 0 ? 'テストNG' : 'なし',
      notes: '',
      color: '白',
    });
    const testOfficePants = {
      id: 'P1',
      category: 'pants',
      name: 'テスト出社スラックス',
      imageUrl: '/images/P1.jpg',
      seasonSleeve: '通年',
      dressScore: 4.0,
      comfortScore: 4.0,
      officeRecommendIds: [],
      remoteRecommendIds: [],
      ngIds: [],
      ngReason: 'なし',
      notes: '',
      color: '濃紺',
    };

    const promptExcludeCasualNg = buildShoppingConsultationPrompt({
      items: [
        makeTestShirt('S1', 3.5, ['P1']),
        makeTestShirt('S2', 3.5, ['P1']),
        makeTestShirt('S3', 3.5, ['P1']),
        makeTestShirt('S4', 3.5, ['P1']),
        makeTestShirt('S5', 3.5, [], ['P1']),
        makeTestShirt('S6', 2.0, [], ['P1']),
        makeTestShirt('S7', 2.5, [], ['P1']),
        makeTestShirt('S8', 2.0, [], ['P1']),
        testOfficePants,
      ],
      wifeNgPairs: [],
      todayStr: '2026-12-10',
    });
    const casualNgSummary = promptExcludeCasualNg.split('### 【事前集計サマリ】')[1].split('### 【主データ】')[0];
    assert.ok(casualNgSummary.includes('**相棒が少ない出社可能パンツ（1枚ものの出社推奨3着以下 または NG率40%以上）**: なし'));

    const promptExcludeCasualDenominator = buildShoppingConsultationPrompt({
      items: [
        makeTestShirt('S1', 3.5, ['P1']),
        makeTestShirt('S2', 3.5, ['P1']),
        makeTestShirt('S3', 3.0, ['P1']),
        makeTestShirt('S4', 3.0, ['P1']),
        makeTestShirt('S5', 3.5, [], ['P1']),
        makeTestShirt('S6', 3.0, [], ['P1']),
        makeTestShirt('S7', 3.5, [], ['P1']),
        makeTestShirt('S8', 2.5, ['P1']),
        makeTestShirt('S9', 2.0, []),
        testOfficePants,
      ],
      wifeNgPairs: [],
      todayStr: '2026-12-10',
    });
    const casualDenomSummary = promptExcludeCasualDenominator.split('### 【事前集計サマリ】')[1].split('### 【主データ】')[0];
    assert.ok(casualDenomSummary.includes('[P1] テスト出社スラックス（ドレス度4 / 出社推奨1枚もの4着 / 非NG4着 / NG3着）'));

    const itemsWithArchived = rawClosetJson.items.map((item) => {
      if (item.id === 'P12' || item.id === 'S8') return { ...item, archived: true };
      return item;
    });

    const promptWithArchived = buildShoppingConsultationPrompt({
      items: itemsWithArchived,
      wifeNgPairs: mockWifeNgs,
      wearHistory: mockWearHistory,
      userMemo: '',
    });

    const activeShirtSection = promptWithArchived.split('【シャツ（1枚もの・羽織り）')[1].split('【パンツ・ボトムス')[0];
    const activePantsSection = promptWithArchived.split('【パンツ・ボトムス')[1].split('【注意喚起】')[0];
    assert.equal(activeShirtSection.includes('[S8]'), false);
    assert.equal(activePantsSection.includes('[P12]'), false);
    assert.ok(activeShirtSection.includes('出社推奨: P3, P9'));
    assert.equal(activeShirtSection.includes('P12'), false);
    assert.equal(activePantsSection.includes('S8'), false);

    assert.equal(promptWithArchived.includes('【参考・別枠】'), false);
    assert.equal(promptWithArchived.includes('[P12]'), false);
    assert.equal(promptWithArchived.includes('オリーブグリーンチノパン'), false);
    assert.equal(promptWithArchived.includes('[S8]'), false);
    assert.equal(promptWithArchived.includes('生成りワーク長袖シャツ'), false);
    assert.equal(promptWithArchived.includes('片付けた服:'), false);
    assert.equal(promptWithArchived.includes('片付けた服の活用提案'), false);
    assert.equal(promptWithArchived.includes('片付けている服とほぼ同一のアイテムを重複して買い足し提案することは避けてください'), false);

    const archivedPromptSummary = promptWithArchived.split('### 【事前集計サマリ】')[1].split('### 【主データ】')[0];
    assert.ok(archivedPromptSummary.includes('現役トップス: 全8着'));
    assert.ok(archivedPromptSummary.includes('現役パンツ: 全14本'));
    assert.ok(archivedPromptSummary.includes('登録済み奥様NG（現役同士）: 1件'));

    const wifeNgSection = promptWithArchived.split('【注意喚起】登録済みの奥様NGペア')[1].split('### スタイリング絶対原則')[0];
    assert.ok(wifeNgSection.includes('S2 × P8'));
    assert.equal(wifeNgSection.includes('S1 × P12'), false);

    assert.ok(promptWithArchived.includes('特になし（現在のワードローブの相性・着用状況から、おすすめの買い足し候補を提案してください）'));

    const promptMeasurements = buildShoppingConsultationPrompt({
      items: [
        { ...rawClosetJson.items[0], measurements: { bodyLength: 72, chestWidth: 54 } },
        { ...rawClosetJson.items[9], measurements: { waist: 82, inseam: 72 } },
      ],
      wifeNgPairs: [],
    });
    assert.ok(promptMeasurements.includes('実寸: [着丈72cm, 身幅54cm]'));
    assert.ok(promptMeasurements.includes('実寸: [ウエスト82cm, 股下72cm]'));
  });

  test('Single & Batch registration prompts + unified SSOT rules across all 5 prompts', () => {
    const rawClosetJson = getClosetFixture();
    const itemsWithArchived = rawClosetJson.items.map((it) =>
      it.id === 'S9' || it.id === 'P15' ? { ...it, archived: true } : it
    );
    const wifeNgs = [
      { shirtId: 'S1', pantsId: 'P8', reason: '上下濃紺', createdAt: '2026-12-01T00:00:00.000Z' },
      { shirtId: 'S9', pantsId: 'P1', reason: 'アーカイブ済みNG', createdAt: '2026-12-01T00:00:00.000Z' },
    ];

    // 1. Single registration prompt (auto mode)
    const singleAuto = buildSingleRegistrationPrompt({
      items: itemsWithArchived,
      wifeNgPairs: wifeNgs,
      optionalNote: '春向けの仕事用',
    });
    assert.ok(singleAuto.includes(STYLIST_PERSONA_HEADER));
    assert.ok(singleAuto.includes(SHARED_STYLING_CORE_RULES));
    assert.ok(singleAuto.includes(OUTERWEAR_CLASSIFICATION_GUIDE));
    assert.ok(singleAuto.includes('bodyLength') && singleAuto.includes('waist'));
    assert.ok(singleAuto.includes('"id": "S10"') && singleAuto.includes('/images/S10.jpg'));
    assert.ok(singleAuto.includes('"id": "P16"') && singleAuto.includes('/images/P16.jpg'));
    assert.ok(singleAuto.includes('春向けの仕事用'));
    assert.ok(singleAuto.includes('S1 × P8: 上下濃紺'));
    assert.equal(singleAuto.includes('S9 × P1'), false, 'Archived item wife NG must be excluded');
    assert.equal(singleAuto.includes('[S9]'), false, 'Archived shirt S9 must be excluded');
    assert.equal(singleAuto.includes('[P15]'), false, 'Archived pants P15 must be excluded');

    // No hardcoded initial-24 rule IDs remaining in styling principles
    const stylingSection = singleAuto.split('### 判定・スタイリング絶対原則')[1].split('### 出力スキーマ厳密制約')[0];
    assert.equal(stylingSection.includes('P1/P5/P6/P8/P11'), false);
    assert.equal(stylingSection.includes('P4/P7/P15'), false);
    assert.equal(stylingSection.includes('S5/S6/S9'), false);
    assert.equal(stylingSection.includes('P2/P4/P13/P14/P15'), false);
    assert.ok(stylingSection.includes('生成り・ベージュ・白'));

    // 2. Single registration prompt (manual overrides)
    const singleManual = buildSingleRegistrationPrompt({
      items: rawClosetJson.items,
      wifeNgPairs: [],
      manualCategory: 'shirt',
      manualItemName: '濃紺オックスフォードBDシャツ',
      manualSleeve: '長袖・通年',
      manualIsOuterwear: 'outerwear',
    });
    assert.ok(singleManual.includes('必ず "shirt"（シャツ）として判定'));
    assert.ok(singleManual.includes('アイテム名指定: "濃紺オックスフォードBDシャツ"'));
    assert.ok(singleManual.includes('季節・袖丈指定: "長袖・通年"'));
    assert.ok(singleManual.includes('必ず "isOuterwear": true'));

    // Pants category ignores stale shirt outerwear flag
    const singlePantsWithStaleOuterwear = buildSingleRegistrationPrompt({
      items: rawClosetJson.items,
      wifeNgPairs: [],
      manualCategory: 'pants',
      manualIsOuterwear: 'outerwear',
    });
    assert.ok(singlePantsWithStaleOuterwear.includes('必ず "pants"（パンツ）として判定'));
    assert.equal(
      singlePantsWithStaleOuterwear.includes('必ず "isOuterwear": true'),
      false,
      'Pants mode must not emit shirt outerwear override instruction'
    );

    // 3. Batch registration prompt
    const batchPrompt = buildBatchRegistrationPrompt({
      items: itemsWithArchived,
      wifeNgPairs: wifeNgs,
      optionalNote: 'まとめ撮りテスト',
    });
    assert.ok(batchPrompt.includes(STYLIST_PERSONA_HEADER));
    assert.ok(batchPrompt.includes(SHARED_STYLING_CORE_RULES));
    assert.ok(batchPrompt.includes(OUTERWEAR_CLASSIFICATION_GUIDE));
    assert.ok(batchPrompt.includes('bodyLength') && batchPrompt.includes('waist'));
    assert.ok(batchPrompt.includes('まとめ撮り一括登録用JSON'));
    assert.ok(batchPrompt.includes('"garments": ['));
    assert.ok(batchPrompt.includes('バッチ内の服同士の相性は含めず、現存する相手カテゴリの服'));
    assert.ok(batchPrompt.includes('まとめ撮りテスト'));
    assert.ok(batchPrompt.includes('S1 × P8: 上下濃紺'));
    assert.equal(batchPrompt.includes('S9 × P1'), false);
    assert.equal(batchPrompt.includes('[S9]'), false);
    assert.equal(batchPrompt.includes('[P15]'), false);

    // 4. All 5 prompts share the canonical persona & core styling rules
    const allPrompts = [
      singleAuto,
      batchPrompt,
      buildShoppingConsultationPrompt({ items: rawClosetJson.items, wifeNgPairs: [] }),
      buildQuickRebuildPrompt({ items: rawClosetJson.items, wifeNgPairs: [] }),
      buildWardrobeRebuildPrompt({ items: rawClosetJson.items, contactSheetsCount: 2, wifeNgPairs: [] }),
    ];
    for (const promptText of allPrompts) {
      assert.ok(promptText.includes(STYLIST_PERSONA_HEADER), 'Every prompt must share STYLIST_PERSONA_HEADER');
      assert.ok(promptText.includes(SHARED_STYLING_CORE_RULES), 'Every prompt must share SHARED_STYLING_CORE_RULES');
    }
  });

  test('TC 30: copyTextToClipboard pure logic', async () => {
    let copiedData = null;
    const successRes = await copyTextToClipboard('test prompt content', {
      writeText: async (text) => {
        copiedData = text;
      },
    });
    assert.equal(successRes, true);
    assert.equal(copiedData, 'test prompt content');

    const origConsoleError = console.error;
    console.error = () => {};
    const failRes = await copyTextToClipboard('test text', {
      writeText: async () => {
        throw new Error('NotAllowedError: Permission denied');
      },
    });
    console.error = origConsoleError;
    assert.equal(failRes, false);

    assert.equal(await copyTextToClipboard('test text', undefined), false);
    assert.equal(await copyTextToClipboard('test text', {}), false);
  });

  test('TC 22: Broken Path Guard Markdown relative, root & forbidden link regression', () => {
    const dummyDocRoot = path.join(projectRoot, 'AGENTS.md');
    const dummyDocSub = path.join(projectRoot, 'docs/SPECIFICATION.md');

    const validContentRoot = `
# Sample
- [Self](./AGENTS.md)
- [Readme](README.md)
- [Doc](docs/SPECIFICATION.md)
- [Data](src/data/closet.json)
- [Anchor](README.md#step-1)
- [External](https://smart-closet-djw.pages.dev)
- [Mail](mailto:test@example.com)
- \`src/utils/recommendations.ts\`
`;
    const errorsRoot = validateDocLinksAndPaths(dummyDocRoot, validContentRoot, projectRoot);
    assert.equal(errorsRoot.length, 0, `Valid root links must produce 0 errors, got: ${JSON.stringify(errorsRoot)}`);

    const validContentSub = `
# Sub
- [Parent Link](../AGENTS.md)
- [Sibling Link](./OPERATIONS.md)
- [Types](../src/types/closet.ts)
`;
    const errorsSub = validateDocLinksAndPaths(dummyDocSub, validContentSub, projectRoot);
    assert.equal(errorsSub.length, 0, `Valid sub links must produce 0 errors, got: ${JSON.stringify(errorsSub)}`);

    const errorsBrokenRoot = validateDocLinksAndPaths(dummyDocRoot, '[Broken](./NON_EXISTENT_ROOT_FILE.md)', projectRoot);
    assert.equal(errorsBrokenRoot.length, 1);
    assert.ok(errorsBrokenRoot[0].includes('NON_EXISTENT_ROOT_FILE.md'));

    const errorsBrokenSub = validateDocLinksAndPaths(dummyDocRoot, '[Broken](docs/NON_EXISTENT_SUB_FILE.md)', projectRoot);
    assert.equal(errorsBrokenSub.length, 1);
    assert.ok(errorsBrokenSub[0].includes('NON_EXISTENT_SUB_FILE.md'));

    const errorsFileUrl = validateDocLinksAndPaths(
      dummyDocRoot,
      '[Forbidden](file:///Users/tahosook/Documents/codex/smart-closet/docs/SPECIFICATION.md)',
      projectRoot
    );
    assert.equal(errorsFileUrl.length, 1);
    assert.ok(errorsFileUrl[0].includes('Forbidden local absolute link'));
  });

  test('TC 41: Broken Path Guard dynamic docs scan & Secret Guard (gas/scripts)', () => {
    const actualDocs = collectDocFilesToVerify(projectRoot).map((p) => path.relative(projectRoot, p));
    assert.ok(actualDocs.includes('docs/FEATURE_MAP.md'));
    assert.ok(actualDocs.includes('docs/OUTERWEAR_UX_DESIGN.md'));
    assert.ok(actualDocs.includes('AGENTS.md'));
    assert.ok(actualDocs.includes('README.md'));

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-guard-test-'));
    try {
      const tmpDocsDir = path.join(tmpRoot, 'docs');
      const tmpGasDir = path.join(tmpRoot, 'gas');
      const tmpScriptsDir = path.join(tmpRoot, 'scripts');
      fs.mkdirSync(tmpDocsDir, { recursive: true });
      fs.mkdirSync(tmpGasDir, { recursive: true });
      fs.mkdirSync(tmpScriptsDir, { recursive: true });

      const dynamicDocPath = path.join(tmpDocsDir, 'NEW_FEATURE_DOC.md');
      fs.writeFileSync(dynamicDocPath, '# Dynamic Doc', 'utf-8');
      assert.ok(collectDocFilesToVerify(tmpRoot).includes(dynamicDocPath));

      const secretToken = 'sc_' + '0123456789abcdef'.repeat(2);
      fs.writeFileSync(path.join(tmpGasDir, 'Code.gs'), `const SECRET = '${secretToken}';`, 'utf-8');
      const gasErrors = [];
      scanFilesForSecrets([tmpGasDir], gasErrors);
      assert.equal(gasErrors.length, 1);
      assert.ok(gasErrors[0].includes('[Secret Guard]'));

      const fakeGasUrl = 'https://script.google.com/macros/s/' + 'A'.repeat(24) + '/exec';
      fs.writeFileSync(path.join(tmpScriptsDir, 'helper.mjs'), `const url = '${fakeGasUrl}';`, 'utf-8');
      const scriptErrors = [];
      scanFilesForSecrets([tmpScriptsDir], scriptErrors);
      assert.equal(scriptErrors.length, 1);
      assert.ok(scriptErrors[0].includes('[Secret Guard]'));

      const fakeGoogleApiKey = 'AIza' + 'B'.repeat(35);
      const tmpApiKeyFile = path.join(tmpScriptsDir, 'gemini-key.mjs');
      fs.writeFileSync(tmpApiKeyFile, `const apiKey = '${fakeGoogleApiKey}';`, 'utf-8');
      const apiKeyErrors = [];
      scanFilesForSecrets([tmpApiKeyFile], apiKeyErrors);
      assert.equal(apiKeyErrors.length, 1);
      assert.ok(apiKeyErrors[0].includes('[Secret Guard]'));
      assert.ok(apiKeyErrors[0].includes('AIza...'));

      const envFileNames = ['.env', '.env.development', '.env.local', '.env.production', '.env.production.local'];
      for (const name of envFileNames) {
        fs.writeFileSync(path.join(tmpRoot, name), `GEMINI_API_KEY=${fakeGoogleApiKey}\n`, 'utf-8');
      }
      fs.writeFileSync(path.join(tmpRoot, '.envrc'), `GEMINI_API_KEY=${fakeGoogleApiKey}\n`, 'utf-8');
      const collectedEnvFiles = collectRootEnvFiles(tmpRoot);
      assert.deepEqual(
        collectedEnvFiles.map((p) => path.basename(p)),
        envFileNames
      );
      const envErrors = [];
      scanFilesForSecrets(collectedEnvFiles, envErrors);
      assert.equal(envErrors.length, envFileNames.length);
      assert.ok(envErrors.every((e) => e.includes('[Secret Guard]') && e.includes('AIza...')));

      const realRepoErrors = [];
      scanFilesForSecrets(
        [
          path.join(projectRoot, 'src'),
          path.join(projectRoot, 'functions'),
          path.join(projectRoot, 'gas'),
          path.join(projectRoot, 'scripts'),
          path.join(projectRoot, 'docs'),
          path.join(projectRoot, 'site'),
          ...collectRootEnvFiles(projectRoot),
        ],
        realRepoErrors
      );
      assert.equal(realRepoErrors.length, 0, `Real repo directories must pass Secret Guard: ${JSON.stringify(realRepoErrors)}`);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  test('TC 43: prompts separate layering NG (shirt x shirt) from cross-category ngIds instructions', () => {
    const rawCloset = getClosetFixture();
    const shirts = rawCloset.items.filter((i) => i.category === 'shirt');
    const shirtA = shirts[0];
    const shirtB = shirts[1];
    const pantsA = rawCloset.items.find((i) => i.category === 'pants');
    const wifeNgPairs = [
      { shirtId: shirtA.id, pantsId: pantsA.id, reason: '奥様NG指定', createdAt: '2026-12-16' },
      { shirtId: shirtA.id, pantsId: shirtB.id, reason: '実績NG（自分で違和感）', createdAt: '2026-12-17' },
    ];

    const consultPrompt = buildShoppingConsultationPrompt({
      items: rawCloset.items,
      wearHistory: [],
      wifeNgPairs,
      userMemo: '羽織り検討',
    });
    assert.ok(consultPrompt.includes('登録済みの重ね着実績NG（羽織り×トップス'));
    assert.ok(consultPrompt.includes(`${shirtA.id} × ${shirtB.id}`));

    const quickPrompt = buildQuickRebuildPrompt({
      items: rawCloset.items,
      wifeNgPairs,
    });
    assert.ok(quickPrompt.includes('登録済みの重ね着実績NG（羽織り×トップス'));
    assert.ok(quickPrompt.includes('シャツID同士を ngIds に含めないでください'));
    assert.ok(quickPrompt.includes(`${shirtA.id} × ${shirtB.id}`));

    const fullPrompt = buildWardrobeRebuildPrompt({
      items: rawCloset.items,
      contactSheetsCount: 1,
      wifeNgPairs,
    });
    assert.ok(fullPrompt.includes('登録済みの重ね着実績NG（羽織り×トップス'));
    assert.ok(fullPrompt.includes('シャツID同士を ngIds に含めないでください'));
    assert.ok(fullPrompt.includes(`${shirtA.id} × ${shirtB.id}`));
  });
});
