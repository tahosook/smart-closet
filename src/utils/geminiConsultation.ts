import type { GeminiContentTurn } from './geminiClient';

/**
 * 買い足し相談の最大メッセージ数（functions/api/gemini.ts の MAX_CONSULTATION_TURNS と一致）。
 * 初回 [user, model] + 追質問最大 5 往復 = 計 12 メッセージ（最大 6 往復）。
 */
export const MAX_CONSULTATION_MESSAGES = 12;

export interface ConsultationDisplayMessage {
  role: 'user' | 'model';
  text: string;
}

export const DEFAULT_INITIAL_CONSULTATION_SUMMARY =
  '現在のワードローブ（相性・着用実績・奥様NG傾向）をもとに、おすすめの買い足し候補を提案してください。';

/**
 * 初回の完全プロンプトから送信用会話ターン配列を生成する純粋関数。
 */
export function createInitialConsultationTurns(promptText: string): GeminiContentTurn[] {
  return [{ role: 'user', text: promptText }];
}

/**
 * 画面表示用の初回ユーザーメッセージ要約を返す純粋関数。
 * 長大なプロンプト全文の代わりに相談メモ（未入力時は既定の案内文）を表示する。
 */
export function createInitialDisplayMessage(userMemo: string): ConsultationDisplayMessage {
  const trimmed = userMemo.trim();
  return {
    role: 'user',
    text: trimmed || DEFAULT_INITIAL_CONSULTATION_SUMMARY,
  };
}

/**
 * 追質問ターンを既存会話へ追加できるか検証し、可能であれば新しい配列を返す純粋関数。
 */
export function appendFollowUpTurn(
  turns: GeminiContentTurn[],
  followUpText: string
): GeminiContentTurn[] | null {
  const trimmed = followUpText.trim();
  if (!trimmed || turns.length === 0) {
    return null;
  }
  const lastTurn = turns[turns.length - 1];
  if (lastTurn.role !== 'model') {
    return null;
  }
  if (turns.length + 1 > MAX_CONSULTATION_MESSAGES) {
    return null;
  }
  return [...turns, { role: 'user', text: trimmed }];
}

/**
 * モデル応答を会話ターン配列へ追加する純粋関数。
 */
export function appendModelReply(
  turns: GeminiContentTurn[],
  replyText: string
): GeminiContentTurn[] {
  return [...turns, { role: 'model', text: replyText }];
}

/**
 * 残り追質問可能回数（往復数）を算出する純粋関数。
 */
export function getRemainingFollowUpCount(turns: GeminiContentTurn[]): number {
  if (turns.length === 0) return 0;
  return Math.max(0, Math.floor((MAX_CONSULTATION_MESSAGES - turns.length) / 2));
}

/**
 * 追質問を送信可能な状態かどうかを判定する純粋関数。
 */
export function canSendFollowUp(turns: GeminiContentTurn[]): boolean {
  if (turns.length === 0) return false;
  if (turns[turns.length - 1].role !== 'model') return false;
  return getRemainingFollowUpCount(turns) > 0;
}

/**
 * コピー方式フォールバック／Gemini アプリ移行用のテキストを組み立てる純粋関数。
 * 会話開始前や初回未応答時はプロンプト全文をそのまま返し、追質問済みまたは未送信の追質問がある場合は履歴を末尾に添える。
 */
export function formatConsultationHistoryForCopy(params: {
  basePrompt: string;
  displayMessages: ConsultationDisplayMessage[];
  pendingFollowUp?: string;
}): string {
  const { basePrompt, displayMessages, pendingFollowUp } = params;
  const trimmedPending = pendingFollowUp?.trim() || '';

  const effectiveMessages = [...displayMessages];
  let appendedPending = false;
  if (trimmedPending && effectiveMessages.length > 0) {
    const last = effectiveMessages[effectiveMessages.length - 1];
    if (!(last.role === 'user' && last.text === trimmedPending)) {
      effectiveMessages.push({ role: 'user', text: trimmedPending });
      appendedPending = true;
    }
  }

  if (effectiveMessages.length <= 1) {
    return basePrompt;
  }

  const historyLines = effectiveMessages.slice(1).map((msg, idx) => {
    const isPendingLast = appendedPending && idx === effectiveMessages.length - 2;
    const speaker = isPendingLast
      ? '私（追質問・未送信）'
      : msg.role === 'user'
      ? '私（追質問）'
      : 'Gemini（直前の回答）';
    return `【${speaker}】\n${msg.text}`;
  });

  return `${basePrompt}\n\n---\n### ここまでの相談履歴（続きから相談したい場合）\n${historyLines.join('\n\n')}`;
}

export interface ResolveConsultationCopyParamsInput {
  apiTurns: GeminiContentTurn[];
  displayMessages: ConsultationDisplayMessage[];
  buildFreshPrompt: () => string;
  followUpInput: string;
  retryTurns?: GeminiContentTurn[];
  retryDisplayMessages?: ConsultationDisplayMessage[];
}

/**
 * コピーボタン押下時に参照すべき basePrompt・displayMessages・pendingFollowUp を決定する純粋関数。
 * - 新しい相談の初回 API リクエストが失敗した場合（retryTurns.length === 1）は、
 *   既存の成功済み会話ではなく失敗した新相談の retryTurns / retryDisplayMessages を優先する。
 * - 追質問が失敗した場合（retryTurns.length > 1）は、成功済み履歴に加えて
 *   入力中（編集後）または失敗した追質問テキストを未送信追質問として末尾に含める。
 */
export function resolveConsultationCopyParams(input: ResolveConsultationCopyParamsInput): {
  basePrompt: string;
  displayMessages: ConsultationDisplayMessage[];
  pendingFollowUp: string;
} {
  const {
    apiTurns,
    displayMessages,
    buildFreshPrompt,
    followUpInput,
    retryTurns,
    retryDisplayMessages,
  } = input;

  if (retryTurns && retryTurns.length === 1 && retryTurns[0].role === 'user') {
    return {
      basePrompt: retryTurns[0].text,
      displayMessages:
        retryDisplayMessages && retryDisplayMessages.length > 0
          ? retryDisplayMessages
          : [{ role: 'user', text: retryTurns[0].text }],
      pendingFollowUp: '',
    };
  }

  if (retryTurns && retryTurns.length > 1 && retryTurns[0].role === 'user') {
    const failedLast =
      retryDisplayMessages && retryDisplayMessages.length > displayMessages.length
        ? retryDisplayMessages[retryDisplayMessages.length - 1]
        : undefined;
    const baseMessages =
      retryDisplayMessages && retryDisplayMessages.length > 1
        ? retryDisplayMessages.slice(0, -1)
        : displayMessages;
    return {
      basePrompt: retryTurns[0].text,
      displayMessages: baseMessages,
      pendingFollowUp:
        followUpInput.trim() || (failedLast?.role === 'user' ? failedLast.text : ''),
    };
  }

  const basePrompt =
    apiTurns.length > 0 && apiTurns[0].role === 'user' ? apiTurns[0].text : buildFreshPrompt();
  return {
    basePrompt,
    displayMessages,
    pendingFollowUp: displayMessages.length > 0 ? followUpInput.trim() : '',
  };
}
