import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCode,
  FileText,
  Info,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import type { Category, ClosetItem, WifeNgPair } from '../types/closet';
import { useCopyFeedback } from '../hooks/useCopyFeedback';
import type { GeminiErrorCode } from '../utils/geminiClient';
import type { SingleRegistrationManualOverrides } from '../utils/geminiRegistration';
import {
  buildBatchRegistrationPrompt,
  buildSingleRegistrationPrompt,
} from '../utils/prompts';
import { PANTS_SLEEVE_PRESETS, SHIRT_SLEEVE_PRESETS } from './GarmentDraftEditor';

export interface SingleAnalysisStatus {
  type: 'success' | 'warning' | 'unconfigured' | 'error';
  code?: GeminiErrorCode;
  message: string;
  canRetry?: boolean;
  failedRawText?: string;
}

interface PromptGenerationSectionProps {
  registrationMode: 'single' | 'batch';
  items: ClosetItem[];
  wifeNgPairs: WifeNgPair[];
  activeWifeNgCount: number;
  nextShirtId: string;
  nextPantsId: string;
  optionalNote: string;
  onChangeOptionalNote: (note: string) => void;
  resetSignal?: number;
  hasPhoto?: boolean;
  isProcessingImage?: boolean;
  isAnalyzing?: boolean;
  isApiUnconfigured?: boolean;
  analysisStatus?: SingleAnalysisStatus | null;
  onAnalyzeWithGemini?: (overrides: SingleRegistrationManualOverrides) => void;
  onCancelAnalysis?: () => void;
  onRetryAnalysis?: (overrides: SingleRegistrationManualOverrides) => void;
  onApplyFailedRawText?: (rawText: string) => void;
}

/**
 * Step 2: 補足メモ・任意手動指定アコーディオン・プロンプトコピーセクション。
 */
export const PromptGenerationSection: React.FC<PromptGenerationSectionProps> = ({
  registrationMode,
  items,
  wifeNgPairs,
  activeWifeNgCount,
  nextShirtId,
  nextPantsId,
  optionalNote,
  onChangeOptionalNote,
  resetSignal = 0,
  hasPhoto = false,
  isProcessingImage = false,
  isAnalyzing = false,
  isApiUnconfigured = false,
  analysisStatus = null,
  onAnalyzeWithGemini,
  onCancelAnalysis,
  onRetryAnalysis,
  onApplyFailedRawText,
}) => {
  const [isManualOverrideOpen, setIsManualOverrideOpen] = useState(false);
  const [manualCategory, setManualCategory] = useState<'auto' | Category>('auto');
  const [manualIsOuterwear, setManualIsOuterwear] = useState<'auto' | 'single' | 'outerwear'>('auto');
  const [manualItemName, setManualItemName] = useState('');
  const [manualSleeve, setManualSleeve] = useState('');
  const { status: copiedPromptStatus, copy } = useCopyFeedback();

  // 登録成功時に前回の手動固定値（種別・羽織り・名前・袖丈）を自動リセットする
  useEffect(() => {
    if (resetSignal === 0) return;
    setManualCategory('auto');
    setManualIsOuterwear('auto');
    setManualItemName('');
    setManualSleeve('');
    setIsManualOverrideOpen(false);
  }, [resetSignal]);

  const handleSelectManualCategory = (nextCategory: 'auto' | Category) => {
    setManualCategory(nextCategory);
    if (nextCategory === 'shirt' && manualSleeve && !SHIRT_SLEEVE_PRESETS.includes(manualSleeve)) {
      setManualSleeve('');
    } else if (nextCategory === 'pants') {
      if (manualSleeve && !PANTS_SLEEVE_PRESETS.includes(manualSleeve)) {
        setManualSleeve('');
      }
      setManualIsOuterwear('auto');
    }
  };

  const currentManualOverrides = (): SingleRegistrationManualOverrides => ({
    manualCategory,
    manualIsOuterwear,
    manualItemName,
    manualSleeve,
  });

  const handleCopyPromptAndData = async () => {
    const promptText =
      registrationMode === 'batch'
        ? buildBatchRegistrationPrompt({
            items,
            wifeNgPairs,
            optionalNote,
          })
        : buildSingleRegistrationPrompt({
            items,
            wifeNgPairs,
            nextShirtId,
            nextPantsId,
            optionalNote,
            manualCategory,
            manualIsOuterwear,
            manualItemName,
            manualSleeve,
          });

    await copy(promptText);
  };

  const handleTriggerAnalyze = () => {
    if (!onAnalyzeWithGemini || !hasPhoto || isProcessingImage || isAnalyzing) return;
    onAnalyzeWithGemini(currentManualOverrides());
  };

  const handleTriggerRetry = () => {
    if (!onRetryAnalysis || !hasPhoto || isProcessingImage || isAnalyzing) return;
    onRetryAnalysis(currentManualOverrides());
  };

  return (
    <section className="bg-slate-800/80 border border-slate-700/70 rounded-2xl p-4 space-y-4">
      <div className="flex items-center gap-2">
        <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center">
          2
        </span>
        <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
          <FileCode className="w-4 h-4 text-indigo-400" />
          プロンプトコピー ＆ Geminiに写真相談
        </h3>
      </div>

      <p className="text-xs text-slate-300 leading-relaxed pl-8">
        プロンプトをコピーして Gemini に写真と一緒に送信するだけです。写真で判別しにくい特徴がある場合のみ、1行メモを入力してください。
      </p>

      <div className="pl-8 space-y-3">
        {/* Optional 1-line memo */}
        <div>
          <label className="text-[11px] font-bold text-slate-300 mb-1 flex items-center gap-1">
            <FileText className="w-3.5 h-3.5 text-indigo-400" />
            <span>補足メモ（任意・1行）</span>
          </label>
          <input
            type="text"
            value={optionalNote}
            onChange={(e) => onChangeOptionalNote(e.target.value)}
            placeholder="例: ストレッチあり、麻混で涼しい、ウエストゴム 等（空欄でもOK）"
            className="w-full min-h-[44px] p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-blue-500"
          />
        </div>

        {/* Collapsible Manual Override Accordion (Single mode only) */}
        {registrationMode === 'single' && (
          <div className="border border-slate-700/60 rounded-xl overflow-hidden bg-slate-900/40">
            <button
              type="button"
              onClick={() => setIsManualOverrideOpen(!isManualOverrideOpen)}
              className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-300 hover:text-white transition-colors"
            >
              <span className="flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-slate-400" />
                <span>⚙️ 種別・名前・袖丈を手動で固定する（任意）</span>
              </span>
              {isManualOverrideOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>

            {isManualOverrideOpen && (
              <div className="p-3.5 border-t border-slate-800 space-y-3 bg-slate-900/70">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 mb-1.5 block">
                    種別指定
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectManualCategory('auto')}
                      className={`min-h-[44px] py-2 px-2 rounded-xl text-xs font-bold border transition-all ${
                        manualCategory === 'auto'
                          ? 'bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-950'
                          : 'bg-slate-900/60 text-slate-400 border-slate-700 hover:text-white'
                      }`}
                    >
                      AIにおまかせ
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectManualCategory('shirt')}
                      className={`min-h-[44px] py-2 px-2 rounded-xl text-xs font-bold border transition-all ${
                        manualCategory === 'shirt'
                          ? 'bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-950'
                          : 'bg-slate-900/60 text-slate-400 border-slate-700 hover:text-white'
                      }`}
                    >
                      シャツ ({nextShirtId})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectManualCategory('pants')}
                      className={`min-h-[44px] py-2 px-2 rounded-xl text-xs font-bold border transition-all ${
                        manualCategory === 'pants'
                          ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-950'
                          : 'bg-slate-900/60 text-slate-400 border-slate-700 hover:text-white'
                      }`}
                    >
                      パンツ ({nextPantsId})
                    </button>
                  </div>
                </div>

                {(manualCategory === 'auto' || manualCategory === 'shirt') && (
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 mb-1.5 block">
                      羽織り分類指定（シャツの場合）
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setManualIsOuterwear('auto')}
                        className={`min-h-[44px] py-2 px-2 rounded-xl text-xs font-bold border transition-all ${
                          manualIsOuterwear === 'auto'
                            ? 'bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-950'
                            : 'bg-slate-900/60 text-slate-400 border-slate-700 hover:text-white'
                        }`}
                      >
                        AIにおまかせ
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualIsOuterwear('single')}
                        className={`min-h-[44px] py-2 px-2 rounded-xl text-xs font-bold border transition-all ${
                          manualIsOuterwear === 'single'
                            ? 'bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-950'
                            : 'bg-slate-900/60 text-slate-400 border-slate-700 hover:text-white'
                        }`}
                      >
                        👔 1枚もの
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualIsOuterwear('outerwear')}
                        className={`min-h-[44px] py-2 px-2 rounded-xl text-xs font-bold border transition-all ${
                          manualIsOuterwear === 'outerwear'
                            ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-950'
                            : 'bg-slate-900/60 text-slate-400 border-slate-700 hover:text-white'
                        }`}
                      >
                        🧥 羽織り
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-bold text-slate-300 mb-1 block">
                    アイテム名固定
                  </label>
                  <input
                    type="text"
                    value={manualItemName}
                    onChange={(e) => setManualItemName(e.target.value)}
                    placeholder="指定がなければ写真から自動命名"
                    className="w-full min-h-[44px] p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-600 focus:outline-hidden focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-300 mb-1.5 block">
                    季節・袖丈固定
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(manualCategory === 'shirt'
                      ? SHIRT_SLEEVE_PRESETS
                      : manualCategory === 'pants'
                      ? PANTS_SLEEVE_PRESETS
                      : [...SHIRT_SLEEVE_PRESETS, ...PANTS_SLEEVE_PRESETS]
                    ).map((preset) => {
                      const isSelected = manualSleeve === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setManualSleeve(isSelected ? '' : preset)}
                          className={`min-h-[44px] py-2 px-2 rounded-xl text-xs font-bold border transition-all ${
                            isSelected
                              ? 'bg-blue-600 text-white border-blue-500 shadow-md ring-1 ring-blue-400'
                              : 'bg-slate-950 text-slate-400 border-slate-700 hover:text-white'
                          }`}
                        >
                          {preset}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeWifeNgCount > 0 && (
          <div className="p-2.5 bg-rose-950/40 border border-rose-800/40 rounded-xl flex items-center gap-2 text-[11px] text-rose-300">
            <ShieldCheck className="w-4 h-4 shrink-0 text-rose-400" />
            <span>
              登録済みの<strong>奥様NG（{activeWifeNgCount}件）</strong>と競合しないようプロンプトを構築します。
            </span>
          </div>
        )}

        {registrationMode === 'single' && onAnalyzeWithGemini && !isApiUnconfigured && (
          <div className="space-y-2">
            <div className="p-2.5 bg-slate-950/70 border border-slate-700/70 rounded-xl flex items-start gap-2 text-[11px] text-slate-300 leading-relaxed">
              <Info className="w-4 h-4 shrink-0 text-indigo-400 mt-0.5" />
              <span>
                ※「Gemini で自動解析」では<strong>無料枠 Gemini API</strong>へ<strong>服の写真 1 枚</strong>と服データ・補足メモを送信します。Google の製品改善・モデル学習等に利用される場合があるため、部屋の写り込み等が気になる場合は下のコピー方式をご利用ください。
              </span>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleTriggerAnalyze}
                disabled={!hasPhoto || isProcessingImage || isAnalyzing}
                className="flex-1 min-h-[44px] py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-lg bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 disabled:text-slate-400 text-white shadow-indigo-950/50 active:scale-[0.98]"
              >
                {isAnalyzing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>写真を解析中...</span>
                  </>
                ) : isProcessingImage ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>写真を処理中...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>✨ Gemini で自動解析する（無料枠・写真必須）</span>
                  </>
                )}
              </button>
              {isAnalyzing && onCancelAnalysis && (
                <button
                  type="button"
                  onClick={onCancelAnalysis}
                  aria-label="解析をキャンセル"
                  className="min-w-[44px] min-h-[44px] px-3 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 flex items-center justify-center gap-1 transition-colors"
                >
                  <X className="w-4 h-4" />
                  <span className="hidden sm:inline">中止</span>
                </button>
              )}
            </div>

            {!hasPhoto && !isProcessingImage && (
              <p className="text-[11px] text-slate-400 leading-relaxed">
                ※ Step 1 で服の写真を選択すると自動解析を実行できます。
              </p>
            )}
            {isProcessingImage && (
              <p className="text-[11px] text-slate-400 leading-relaxed">
                ※ 写真を処理中です。完了後に自動解析を実行できます。
              </p>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={handleCopyPromptAndData}
          className={`w-full min-h-[44px] py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-lg ${
            copiedPromptStatus === 'success'
              ? 'bg-emerald-600 text-white'
              : copiedPromptStatus === 'error'
              ? 'bg-rose-600 text-white'
              : 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-900/40 active:scale-[0.98]'
          }`}
        >
          {copiedPromptStatus === 'success' ? (
            <>
              <Check className="w-4 h-4" />
              <span>コピー完了！ Gemini に写真と一緒に貼ってください</span>
            </>
          ) : copiedPromptStatus === 'error' ? (
            <>
              <AlertCircle className="w-4 h-4" />
              <span>コピーに失敗しました（もう一度お試しください）</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" />
              <span>
                {registrationMode === 'batch'
                  ? '📋 まとめ撮り用プロンプトをコピー（推奨2〜3着・最大3着）'
                  : `📋 Gemini相談用プロンプトをコピー（次連番: ${nextShirtId} / ${nextPantsId}）`}
              </span>
            </>
          )}
        </button>

        {registrationMode === 'single' && analysisStatus?.type === 'unconfigured' && (
          <div className="p-3 bg-slate-900/80 border border-slate-700 rounded-xl flex items-start gap-2 text-xs text-slate-300 leading-relaxed">
            <Info className="w-4 h-4 shrink-0 text-sky-400 mt-0.5" />
            <span>{analysisStatus.message}</span>
          </div>
        )}

        {registrationMode === 'single' && analysisStatus?.type === 'success' && (
          <div className="p-3 bg-emerald-950/70 border border-emerald-800 rounded-xl flex items-start gap-2 text-xs text-emerald-200 leading-relaxed">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
            <span>{analysisStatus.message}</span>
          </div>
        )}

        {registrationMode === 'single' &&
          (analysisStatus?.type === 'warning' || analysisStatus?.type === 'error') && (
            <div
              role="alert"
              className="p-3 bg-amber-950/40 border border-amber-700/60 rounded-xl space-y-2.5 text-xs text-amber-100"
            >
              <div className="flex items-start gap-2 leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                <span>{analysisStatus.message}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {analysisStatus.canRetry && onRetryAnalysis && (
                  <button
                    type="button"
                    onClick={handleTriggerRetry}
                    disabled={!hasPhoto || isProcessingImage || isAnalyzing}
                    className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white flex items-center gap-1.5 transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>再試行</span>
                  </button>
                )}
                {analysisStatus.failedRawText && onApplyFailedRawText && (
                  <button
                    type="button"
                    onClick={() => onApplyFailedRawText(analysisStatus.failedRawText!)}
                    className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 border border-amber-600/60 text-amber-200 flex items-center gap-1.5 transition-colors"
                  >
                    <span>Step 3 へ反映する（手動修正）</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCopyPromptAndData}
                  className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 flex items-center gap-1.5 transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>📋 プロンプトをコピーして手動で続行</span>
                </button>
              </div>
            </div>
          )}
      </div>
    </section>
  );
};
