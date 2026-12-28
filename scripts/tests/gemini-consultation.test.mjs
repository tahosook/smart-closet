import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CONSULTATION_MESSAGES,
  DEFAULT_INITIAL_CONSULTATION_SUMMARY,
  createInitialConsultationTurns,
  createInitialDisplayMessage,
  appendFollowUpTurn,
  appendModelReply,
  getRemainingFollowUpCount,
  canSendFollowUp,
  formatConsultationHistoryForCopy,
  resolveConsultationCopyParams,
} from '../../src/utils/geminiConsultation.ts';

describe('Shopping Consultation API turn helpers (geminiConsultation.ts)', () => {
  test('creates initial turns and display summary cleanly', () => {
    const turns = createInitialConsultationTurns('FULL_PROMPT');
    assert.deepEqual(turns, [{ role: 'user', text: 'FULL_PROMPT' }]);
    assert.equal(canSendFollowUp(turns), false);

    assert.deepEqual(createInitialDisplayMessage('  出社用パンツを探したい  '), {
      role: 'user',
      text: '出社用パンツを探したい',
    });
    assert.deepEqual(createInitialDisplayMessage('   '), {
      role: 'user',
      text: DEFAULT_INITIAL_CONSULTATION_SUMMARY,
    });
  });

  test('enforces turn alternation and MAX_CONSULTATION_MESSAGES (12 messages / 6 round-trips)', () => {
    let turns = createInitialConsultationTurns('BASE_PROMPT');
    assert.equal(appendFollowUpTurn(turns, '追質問'), null, 'Cannot follow up before model reply');

    turns = appendModelReply(turns, '初回回答');
    assert.equal(turns.length, 2);
    assert.equal(getRemainingFollowUpCount(turns), 5);
    assert.equal(canSendFollowUp(turns), true);

    assert.equal(appendFollowUpTurn(turns, '   '), null, 'Empty follow-up must be rejected');

    for (let i = 1; i <= 5; i++) {
      const withUser = appendFollowUpTurn(turns, `追質問 ${i}`);
      assert.ok(withUser, `Follow-up ${i} must succeed`);
      turns = appendModelReply(withUser, `回答 ${i}`);
    }

    assert.equal(turns.length, MAX_CONSULTATION_MESSAGES);
    assert.equal(getRemainingFollowUpCount(turns), 0);
    assert.equal(canSendFollowUp(turns), false);
    assert.equal(appendFollowUpTurn(turns, '上限超過'), null);
  });

  test('formats copy fallback text with or without follow-up history', () => {
    const basePrompt = 'FULL_BASE_PROMPT';
    assert.equal(
      formatConsultationHistoryForCopy({
        basePrompt,
        displayMessages: [],
      }),
      basePrompt
    );
    assert.equal(
      formatConsultationHistoryForCopy({
        basePrompt,
        displayMessages: [{ role: 'user', text: 'メモ' }],
      }),
      basePrompt
    );

    const withHistory = formatConsultationHistoryForCopy({
      basePrompt,
      displayMessages: [
        { role: 'user', text: 'メモ' },
        { role: 'model', text: '黒のスラックスをおすすめします。' },
        { role: 'user', text: '予算は1万円前後です。' },
        { role: 'model', text: 'ウォッシャブル素材が向いています。' },
      ],
    });
    assert.ok(withHistory.startsWith(basePrompt));
    assert.ok(withHistory.includes('### ここまでの相談履歴'));
    assert.ok(withHistory.includes('【Gemini（直前の回答）】\n黒のスラックスをおすすめします。'));
    assert.ok(withHistory.includes('【私（追質問）】\n予算は1万円前後です。'));
    assert.ok(withHistory.includes('【Gemini（直前の回答）】\nウォッシャブル素材が向いています。'));

    const withFailedFollowUp = formatConsultationHistoryForCopy({
      basePrompt,
      displayMessages: [
        { role: 'user', text: 'メモ' },
        { role: 'model', text: '黒のスラックスをおすすめします。' },
      ],
      pendingFollowUp: '  洗える素材に絞りたいです。  ',
    });
    assert.ok(withFailedFollowUp.includes('【Gemini（直前の回答）】\n黒のスラックスをおすすめします。'));
    assert.ok(withFailedFollowUp.includes('【私（追質問・未送信）】\n洗える素材に絞りたいです。'));

    const noDuplicate = formatConsultationHistoryForCopy({
      basePrompt,
      displayMessages: [
        { role: 'user', text: 'メモ' },
        { role: 'model', text: '黒のスラックスをおすすめします。' },
        { role: 'user', text: '洗える素材に絞りたいです。' },
      ],
      pendingFollowUp: '洗える素材に絞りたいです。',
    });
    assert.equal(noDuplicate.split('洗える素材に絞りたいです。').length - 1, 1);

    const initialOnly = formatConsultationHistoryForCopy({
      basePrompt,
      displayMessages: [],
      pendingFollowUp: 'まだ会話開始前',
    });
    assert.equal(initialOnly, basePrompt);
  });

  test('prefers failed new-consultation retryTurns over previous conversation when copying', () => {
    const prevTurns = [
      { role: 'user', text: 'OLD_PROMPT_WITH_OLD_MEMO' },
      { role: 'model', text: 'OLD_MODEL_REPLY' },
    ];
    const prevDisplay = [
      { role: 'user', text: '古いメモ' },
      { role: 'model', text: 'OLD_MODEL_REPLY' },
    ];

    // 1. Existing conversation present, new initial consultation fails -> must copy NEW prompt without old history
    const newConsultResolved = resolveConsultationCopyParams({
      apiTurns: prevTurns,
      displayMessages: prevDisplay,
      buildFreshPrompt: () => 'STALE_FRESH',
      followUpInput: '古い追質問の下書き',
      retryTurns: [{ role: 'user', text: 'NEW_PROMPT_WITH_NEW_MEMO' }],
      retryDisplayMessages: [{ role: 'user', text: '新しい相談メモ' }],
    });
    const newConsultCopy = formatConsultationHistoryForCopy(newConsultResolved);
    assert.equal(newConsultCopy, 'NEW_PROMPT_WITH_NEW_MEMO');
    assert.equal(newConsultCopy.includes('OLD_PROMPT_WITH_OLD_MEMO'), false);
    assert.equal(newConsultCopy.includes('OLD_MODEL_REPLY'), false);
    assert.equal(newConsultCopy.includes('古い追質問の下書き'), false);

    // 2. Follow-up fails -> keeps previous reply and includes failed follow-up text
    const followUpResolved = resolveConsultationCopyParams({
      apiTurns: prevTurns,
      displayMessages: prevDisplay,
      buildFreshPrompt: () => 'STALE_FRESH',
      followUpInput: '失敗した追質問',
      retryTurns: [...prevTurns, { role: 'user', text: '失敗した追質問' }],
      retryDisplayMessages: [...prevDisplay, { role: 'user', text: '失敗した追質問' }],
    });
    const followUpCopy = formatConsultationHistoryForCopy(followUpResolved);
    assert.ok(followUpCopy.startsWith('OLD_PROMPT_WITH_OLD_MEMO'));
    assert.ok(followUpCopy.includes('OLD_MODEL_REPLY'));
    assert.ok(followUpCopy.includes('【私（追質問・未送信）】\n失敗した追質問'));

    // 3. Follow-up fails and user later cleared followUpInput -> still falls back to failed retryDisplayMessages text
    const followUpClearedResolved = resolveConsultationCopyParams({
      apiTurns: prevTurns,
      displayMessages: prevDisplay,
      buildFreshPrompt: () => 'STALE_FRESH',
      followUpInput: '',
      retryTurns: [...prevTurns, { role: 'user', text: '退避された追質問' }],
      retryDisplayMessages: [...prevDisplay, { role: 'user', text: '退避された追質問' }],
    });
    const followUpClearedCopy = formatConsultationHistoryForCopy(followUpClearedResolved);
    assert.ok(followUpClearedCopy.includes('【私（追質問・未送信）】\n退避された追質問'));
  });
});
