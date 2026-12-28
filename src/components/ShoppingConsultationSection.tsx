import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  FileText,
  Info,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import type { ClosetItem, WearRecord, WifeNgPair } from '../types/closet';
import { useCopyFeedback } from '../hooks/useCopyFeedback';
import {
  callGeminiProxy,
  type GeminiContentTurn,
  type GeminiErrorCode,
} from '../utils/geminiClient';
import {
  appendFollowUpTurn,
  appendModelReply,
  canSendFollowUp,
  createInitialConsultationTurns,
  createInitialDisplayMessage,
  formatConsultationHistoryForCopy,
  getRemainingFollowUpCount,
  resolveConsultationCopyParams,
  type ConsultationDisplayMessage,
} from '../utils/geminiConsultation';
import { buildShoppingConsultationPrompt } from '../utils/prompts';

interface ShoppingConsultationSectionProps {
  items: ClosetItem[];
  activeItemsCount: number;
  activeShirtsCount: number;
  activePantsCount: number;
  wifeNgPairs: WifeNgPair[];
  activeWifeNgCount: number;
  wearHistory: WearRecord[];
}

interface ConsultationErrorState {
  code: GeminiErrorCode;
  message: string;
  retryTurns?: GeminiContentTurn[];
  retryDisplayMessages?: ConsultationDisplayMessage[];
  failedTurns?: GeminiContentTurn[];
  failedDisplayMessages?: ConsultationDisplayMessage[];
}

/**
 * Gemini スタイリスト（ワードローブ買い足し相談）セクションカード。
 * - 既存のコピー方式を恒久的な正本フォールバックとして常設
 * - 明示オプトイン時のみ /api/gemini 経由で無料枠 Gemini API（テキストのみ）へ送信
 */
export const ShoppingConsultationSection: React.FC<ShoppingConsultationSectionProps> = ({
  items,
  activeItemsCount,
  activeShirtsCount,
  activePantsCount,
  wifeNgPairs,
  activeWifeNgCount,
  wearHistory,
}) => {
  const [consultationMemo, setConsultationMemo] = useState('');
  const [followUpInput, setFollowUpInput] = useState('');
  const [apiTurns, setApiTurns] = useState<GeminiContentTurn[]>([]);
  const [displayMessages, setDisplayMessages] = useState<ConsultationDisplayMessage[]>([]);
  const [isRequesting, setIsRequesting] = useState(false);
  const [isApiUnconfigured, setIsApiUnconfigured] = useState(false);
  const [errorState, setErrorState] = useState<ConsultationErrorState | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const { status: copiedStatus, copy } = useCopyFeedback();

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const buildBasePrompt = () =>
    buildShoppingConsultationPrompt({
      items,
      wifeNgPairs,
      wearHistory,
      userMemo: consultationMemo,
    });

  const handleCopyConsultationPrompt = async () => {
    const resolved = resolveConsultationCopyParams({
      apiTurns,
      displayMessages,
      buildFreshPrompt: buildBasePrompt,
      followUpInput,
      retryTurns: errorState?.retryTurns ?? errorState?.failedTurns,
      retryDisplayMessages: errorState?.retryDisplayMessages ?? errorState?.failedDisplayMessages,
    });
    const copyText = formatConsultationHistoryForCopy(resolved);
    await copy(copyText);
  };

  const executeConsultationRequest = async (
    requestTurns: GeminiContentTurn[],
    nextDisplayMessages: ConsultationDisplayMessage[],
    options?: { clearFollowUpOnSuccess?: boolean }
  ) => {
    if (isRequesting) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsRequesting(true);
    setErrorState(null);

    try {
      const result = await callGeminiProxy(
        {
          task: 'shopping_consultation',
          contents: requestTurns,
        },
        { signal: controller.signal }
      );

      if (abortControllerRef.current !== controller) {
        return;
      }

      if (result.ok) {
        const completedTurns = appendModelReply(requestTurns, result.text);
        const completedDisplay: ConsultationDisplayMessage[] = [
          ...nextDisplayMessages,
          { role: 'model', text: result.text },
        ];
        setApiTurns(completedTurns);
        setDisplayMessages(completedDisplay);
        setIsApiUnconfigured(false);
        if (options?.clearFollowUpOnSuccess) {
          setFollowUpInput('');
        }
        return;
      }

      if (result.code === 'unconfigured') {
        setIsApiUnconfigured(true);
        setErrorState({
          code: result.code,
          message: result.message,
          failedTurns: requestTurns,
          failedDisplayMessages: nextDisplayMessages,
        });
        return;
      }

      setErrorState({
        code: result.code,
        message: result.message,
        retryTurns:
          result.code === 'unauthorized' || result.code === 'aborted'
            ? undefined
            : requestTurns,
        retryDisplayMessages:
          result.code === 'unauthorized' || result.code === 'aborted'
            ? undefined
            : nextDisplayMessages,
        failedTurns: requestTurns,
        failedDisplayMessages: nextDisplayMessages,
      });
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsRequesting(false);
      }
    }
  };

  const handleStartDirectConsultation = async () => {
    const promptText = buildBasePrompt();
    const initialTurns = createInitialConsultationTurns(promptText);
    const initialDisplay = [createInitialDisplayMessage(consultationMemo)];
    await executeConsultationRequest(initialTurns, initialDisplay);
  };

  const handleSendFollowUp = async () => {
    const nextTurns = appendFollowUpTurn(apiTurns, followUpInput);
    if (!nextTurns) return;
    const nextDisplay: ConsultationDisplayMessage[] = [
      ...displayMessages,
      { role: 'user', text: followUpInput.trim() },
    ];
    await executeConsultationRequest(nextTurns, nextDisplay, { clearFollowUpOnSuccess: true });
  };

  const handleRetryLastRequest = async () => {
    if (!errorState?.retryTurns || !errorState.retryDisplayMessages) return;
    await executeConsultationRequest(errorState.retryTurns, errorState.retryDisplayMessages, {
      clearFollowUpOnSuccess: errorState.retryTurns.length > 1,
    });
  };

  const handleCancelRequest = () => {
    const controller = abortControllerRef.current;
    if (!controller) return;
    abortControllerRef.current = null;
    controller.abort();
    setIsRequesting(false);
  };

  const handleResetConversation = () => {
    const controller = abortControllerRef.current;
    abortControllerRef.current = null;
    controller?.abort();
    setIsRequesting(false);
    setApiTurns([]);
    setDisplayMessages([]);
    setFollowUpInput('');
    setErrorState(null);
  };

  const remainingFollowUps = getRemainingFollowUpCount(apiTurns);
  const followUpAllowed = canSendFollowUp(apiTurns);
  const hasConversation = displayMessages.length > 0;
  const isFollowUpLimitReached =
    hasConversation && apiTurns[apiTurns.length - 1]?.role === 'model' && remainingFollowUps === 0;

  return (
    <section className="space-y-4 pt-6 border-t border-slate-800">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-base font-bold text-white flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-indigo-400" />
          <span>💬 Gemini スタイリスト相談</span>
        </h2>
      </div>

      <p className="text-xs text-slate-400 px-1 leading-relaxed">
        現在のワードローブの相性・着用実績・奥様NG傾向をもとに、Gemini へ買い足し候補の提案を依頼できます（直接相談またはコピー方式）。
      </p>

      <div className="space-y-4">
        <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-2xl space-y-3 shadow-md">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-sm font-bold text-blue-300 flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-blue-400" />
              <span>🛍️ ワードローブ買い足し相談</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              現在{activeItemsCount}着（シャツ{activeShirtsCount}・パンツ{activePantsCount}）
            </span>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            手持ちの服や相性の死角、着用実績をふまえ、ワードローブに最も合い活躍するアイテムの買い足し候補（色・形・理由）を Gemini に提案してもらいます。
          </p>

          <div className="space-y-1.5">
            <label
              htmlFor="shopping-consultation-memo"
              className="text-[11px] font-bold text-slate-300 flex items-center gap-1"
            >
              <FileText className="w-3.5 h-3.5 text-indigo-400" />
              <span>相談したい条件・悩み（任意・1行）</span>
            </label>
            <input
              id="shopping-consultation-memo"
              type="text"
              value={consultationMemo}
              onChange={(e) => setConsultationMemo(e.target.value)}
              disabled={isRequesting}
              placeholder="例: 出社用のパンツを増やしたい、S1に合う服が欲しい、夏物を探している 等（空欄でもOK）"
              className="w-full min-h-[44px] p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-blue-500 disabled:opacity-60"
            />
          </div>

          {activeWifeNgCount > 0 && (
            <div className="p-2.5 bg-rose-950/40 border border-rose-800/40 rounded-xl flex items-center gap-2 text-[11px] text-rose-300">
              <ShieldCheck className="w-4 h-4 shrink-0 text-rose-400" />
              <span>
                登録済みの<strong>奥様NG（{activeWifeNgCount}件）</strong>も注意喚起（おすすめ除外対象）としてプロンプトに含めます。
              </span>
            </div>
          )}

          {/* 無料枠送信注記（常時明示） */}
          {!isApiUnconfigured && (
            <div className="p-2.5 bg-slate-950/70 border border-slate-700/70 rounded-xl flex items-start gap-2 text-[11px] text-slate-300 leading-relaxed">
              <Info className="w-4 h-4 shrink-0 text-indigo-400 mt-0.5" />
              <span>
                ※「Gemini に直接相談」では<strong>無料枠 Gemini API</strong>へワードローブ要約・奥様NG傾向・相談メモを送信します（<strong>写真は送信しません</strong>）。Google の製品改善等に利用される場合があるため、気になる場合は下のコピー方式をご利用ください。
              </span>
            </div>
          )}

          {/* プライマリアクション: 直接相談（未設定判定前/有効時）＆ コピー方式フォールバック */}
          <div className="space-y-2">
            {!isApiUnconfigured && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleStartDirectConsultation}
                  disabled={isRequesting}
                  className="flex-1 min-h-[44px] py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-lg bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 disabled:text-slate-300 text-white shadow-indigo-950/50 active:scale-[0.98]"
                >
                  {isRequesting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Gemini に相談中...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>
                        {hasConversation
                          ? '✨ 現在のメモで新しく直接相談'
                          : '✨ Gemini に直接相談する（無料枠・テキストのみ）'}
                      </span>
                    </>
                  )}
                </button>
                {isRequesting && (
                  <button
                    type="button"
                    onClick={handleCancelRequest}
                    aria-label="相談をキャンセル"
                    className="min-w-[44px] min-h-[44px] px-3 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 flex items-center justify-center gap-1 transition-colors"
                  >
                    <X className="w-4 h-4" />
                    <span className="hidden sm:inline">中止</span>
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleCopyConsultationPrompt}
              className={`w-full min-h-[44px] py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-lg ${
                copiedStatus === 'success'
                  ? 'bg-emerald-600 text-white'
                  : copiedStatus === 'error'
                  ? 'bg-rose-600 text-white'
                  : 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-900/40 active:scale-[0.98]'
              }`}
            >
              {copiedStatus === 'success' ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>コピー完了！ Gemini に貼って相談してください</span>
                </>
              ) : copiedStatus === 'error' ? (
                <>
                  <AlertCircle className="w-4 h-4" />
                  <span>コピーに失敗しました（もう一度お試しください）</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>📋 買い足し相談用プロンプトをコピー</span>
                </>
              )}
            </button>
          </div>

          {/* 状態別メッセージ / フォールバック */}
          {errorState && errorState.code === 'unconfigured' && (
            <div className="p-3 bg-slate-800/80 border border-slate-700 rounded-xl flex items-start gap-2 text-xs text-slate-300 leading-relaxed">
              <Info className="w-4 h-4 shrink-0 text-sky-400 mt-0.5" />
              <span>{errorState.message}</span>
            </div>
          )}

          {errorState && errorState.code !== 'unconfigured' && (
            <div
              role="alert"
              className="p-3 bg-amber-950/40 border border-amber-700/60 rounded-xl space-y-2.5 text-xs text-amber-100"
            >
              <div className="flex items-start gap-2 leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                <span>{errorState.message}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {errorState.retryTurns && (
                  <button
                    type="button"
                    onClick={handleRetryLastRequest}
                    disabled={isRequesting}
                    className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white flex items-center gap-1.5 transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>再試行</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCopyConsultationPrompt}
                  className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 flex items-center gap-1.5 transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>📋 プロンプトをコピーして手動で続行</span>
                </button>
              </div>
            </div>
          )}

          {/* 相談結果 ＆ 簡易追質問エリア */}
          {hasConversation && (
            <div className="pt-3 border-t border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Gemini 相談結果</span>
                </span>
                <button
                  type="button"
                  onClick={handleResetConversation}
                  className="min-h-[44px] px-3 py-1.5 rounded-lg text-[11px] font-bold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>会話リセット</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {displayMessages.map((msg, idx) => (
                  <div
                    key={`${msg.role}-${idx}`}
                    className={`p-3 rounded-xl text-xs leading-relaxed whitespace-pre-wrap break-words border ${
                      msg.role === 'user'
                        ? 'bg-slate-950/90 border-slate-700/80 text-slate-200'
                        : 'bg-indigo-950/35 border-indigo-800/50 text-slate-100'
                    }`}
                  >
                    <div
                      className={`text-[10px] font-bold mb-1 ${
                        msg.role === 'user' ? 'text-slate-400' : 'text-indigo-300'
                      }`}
                    >
                      {msg.role === 'user' ? 'あなた' : 'Gemini'}
                    </div>
                    {msg.text}
                  </div>
                ))}
              </div>

              {followUpAllowed && !isApiUnconfigured && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="shopping-consultation-followup"
                    className="text-[11px] font-bold text-slate-300 flex items-center justify-between gap-2"
                  >
                    <span>追質問（条件を絞る・逆質問への回答）</span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      残り {remainingFollowUps} 回
                    </span>
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      id="shopping-consultation-followup"
                      type="text"
                      value={followUpInput}
                      onChange={(e) => setFollowUpInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing && followUpInput.trim()) {
                          e.preventDefault();
                          handleSendFollowUp();
                        }
                      }}
                      disabled={isRequesting}
                      placeholder="例: 予算は1万円前後、洗濯機で洗える素材が希望"
                      className="flex-1 min-h-[44px] p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-indigo-500 disabled:opacity-60"
                    />
                    <button
                      type="button"
                      onClick={handleSendFollowUp}
                      disabled={isRequesting || !followUpInput.trim()}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 disabled:text-slate-400 text-white flex items-center justify-center gap-1.5 transition-colors shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>送信</span>
                    </button>
                  </div>
                </div>
              )}

              {isFollowUpLimitReached && (
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  ※ 追質問の上限（最大 6 往復）に達しました。続けて深掘りしたい場合は、下のボタンで履歴ごとコピーして Gemini アプリをご利用ください。
                </p>
              )}

              {/* 常設の Gemini アプリ移行（実売商品検索など） */}
              <button
                type="button"
                onClick={handleCopyConsultationPrompt}
                className={`w-full min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors border ${
                  copiedStatus === 'success'
                    ? 'bg-emerald-700 border-emerald-500 text-white'
                    : copiedStatus === 'error'
                    ? 'bg-rose-700 border-rose-500 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-100'
                }`}
              >
                {copiedStatus === 'success' ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>コピー完了！ Gemini アプリへ貼り付けてください</span>
                  </>
                ) : copiedStatus === 'error' ? (
                  <>
                    <AlertCircle className="w-4 h-4" />
                    <span>コピーに失敗しました（もう一度お試しください）</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-blue-400" />
                    <span>📋 この条件をコピーして Gemini アプリで詳しく相談（商品検索など）</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
