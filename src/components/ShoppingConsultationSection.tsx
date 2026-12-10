import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  FileText,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import type { ClosetItem, WearRecord, WifeNgPair } from '../types/closet';
import { useCopyFeedback } from '../hooks/useCopyFeedback';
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

/**
 * Gemini スタイリスト（ワードローブ買い足し相談）セクションカード。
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
  const { status: copiedStatus, copy } = useCopyFeedback();

  const handleCopyConsultationPrompt = async () => {
    const promptText = buildShoppingConsultationPrompt({
      items,
      wifeNgPairs,
      wearHistory,
      userMemo: consultationMemo,
    });
    await copy(promptText);
  };

  return (
    <section className="space-y-4 pt-6 border-t border-slate-800">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-base font-bold text-white flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-indigo-400" />
          <span>💬 Gemini スタイリスト相談</span>
        </h2>
      </div>

      <p className="text-xs text-slate-400 px-1 leading-relaxed">
        現在のワードローブの相性・着用実績・奥様NG傾向をもとに、Geminiに買い足し候補の提案を依頼するプロンプトを生成します。
      </p>

      <div className="space-y-4">
        <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-2xl space-y-3 shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-blue-300 flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-blue-400" />
              <span>🛍️ ワードローブ買い足し相談</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              現在{activeItemsCount}着（シャツ{activeShirtsCount}・パンツ{activePantsCount}）
            </span>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            手持ちの服や相性の死角、着用実績をふまえ、ワードローブに最も合い活躍するアイテムの買い足し候補（色・形・理由）を Gemini に提案してもらうプロンプトです。
          </p>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
              <FileText className="w-3.5 h-3.5 text-indigo-400" />
              <span>相談したい条件・悩み（任意・1行）</span>
            </label>
            <input
              type="text"
              value={consultationMemo}
              onChange={(e) => setConsultationMemo(e.target.value)}
              placeholder="例: 出社用のパンツを増やしたい、S1に合う服が欲しい、夏物を探している 等（空欄でもOK）"
              className="w-full min-h-[44px] p-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          {activeWifeNgCount > 0 && (
            <div className="p-2.5 bg-rose-950/40 border border-rose-800/40 rounded-xl flex items-center gap-2 text-[11px] text-rose-300">
              <ShieldCheck className="w-4 h-4 flex-shrink-0 text-rose-400" />
              <span>
                登録済みの<strong>奥様NG（{activeWifeNgCount}件）</strong>も注意喚起（おすすめ除外対象）としてプロンプトに含めます。
              </span>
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
      </div>
    </section>
  );
};
