import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCode,
  FileText,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import type { Category, ClosetItem, WifeNgPair } from '../types/closet';
import { useCopyFeedback } from '../hooks/useCopyFeedback';
import {
  buildBatchRegistrationPrompt,
  buildSingleRegistrationPrompt,
} from '../utils/prompts';
import { PANTS_SLEEVE_PRESETS, SHIRT_SLEEVE_PRESETS } from './GarmentDraftEditor';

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
            className="w-full min-h-[44px] p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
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
                    className="w-full min-h-[44px] p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-500"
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
            <ShieldCheck className="w-4 h-4 flex-shrink-0 text-rose-400" />
            <span>
              登録済みの<strong>奥様NG（{activeWifeNgCount}件）</strong>と競合しないようプロンプトを構築します。
            </span>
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
      </div>
    </section>
  );
};
