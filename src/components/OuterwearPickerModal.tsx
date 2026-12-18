import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Maximize2, Sparkles, Undo2, X } from 'lucide-react';
import type {
  ClosetItem,
  OuterwearPickerRecommendationsResult,
  RecommendedOuterwearForOutfitItem,
} from '../types/closet';
import { isSelfExperienceNgReason } from '../utils/recommendations';
import { ItemImage } from './ItemImage';
import { FullscreenPhotoViewer } from './FullscreenPhotoViewer';
import { GarmentSelectCard } from './GarmentSelectCard';

export interface OuterwearPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  baseShirt: ClosetItem;
  basePants: ClosetItem;
  recommendations: OuterwearPickerRecommendationsResult;
  selectedOuterwearId?: string;
  onSelectOuterwear: (outerwearId: string | undefined) => void;
  onRemoveNgPair?: (shirtId: string, pantsId: string) => void;
}

const RANK_LABELS = ['🥇 第1候補', '🥈 第2候補', '🥉 第3候補'];

/**
 * 朝モード Step 3「仕上げの羽織りを選ぶ」共通ピッカー（モバイル＝ボトムシート / デスクトップ＝軽量モーダル）。
 * 決定したトップス＋パンツに合うおすすめ羽織り（最大3着）を提示し、タップで 0ms 即時保存する。
 */
export const OuterwearPickerModal: React.FC<OuterwearPickerModalProps> = ({
  isOpen,
  onClose,
  baseShirt,
  basePants,
  recommendations,
  selectedOuterwearId,
  onSelectOuterwear,
  onRemoveNgPair,
}) => {
  const [previewState, setPreviewState] = useState<{
    items: ClosetItem[];
    currentItemId: string;
  } | null>(null);
  const [showOtherOuterwears, setShowOtherOuterwears] = useState(false);
  const [showNgOuterwears, setShowNgOuterwears] = useState(false);

  const { recommended, otherMatching, hiddenOk, ngList, isUsingTempFallback } = recommendations;
  const otherOuterwearsCount = otherMatching.length + hiddenOk.length;

  const isSelectedInOther = useMemo(
    () =>
      Boolean(
        selectedOuterwearId &&
          (otherMatching.some((r) => r.outerwear.id === selectedOuterwearId) ||
            hiddenOk.some((r) => r.outerwear.id === selectedOuterwearId))
      ),
    [selectedOuterwearId, otherMatching, hiddenOk]
  );

  const isSelectedInNg = useMemo(
    () => Boolean(selectedOuterwearId && ngList.some((n) => n.outerwear.id === selectedOuterwearId)),
    [selectedOuterwearId, ngList]
  );

  useEffect(() => {
    if (!isOpen) {
      setPreviewState(null);
      setShowOtherOuterwears(false);
      setShowNgOuterwears(false);
      return;
    }
    if (isSelectedInOther) setShowOtherOuterwears(true);
    if (isSelectedInNg) setShowNgOuterwears(true);
  }, [isOpen, isSelectedInOther, isSelectedInNg]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !previewState) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, previewState]);

  const allSelectableOuterwears = useMemo(
    () => [
      ...recommended.map((r) => r.outerwear),
      ...otherMatching.map((r) => r.outerwear),
      ...hiddenOk.map((r) => r.outerwear),
    ],
    [recommended, otherMatching, hiddenOk]
  );

  const allOuterwearsMap = useMemo(() => {
    const map = new Map<string, ClosetItem>();
    allSelectableOuterwears.forEach((o) => map.set(o.id, o));
    ngList.forEach((n) => map.set(n.outerwear.id, n.outerwear));
    return map;
  }, [allSelectableOuterwears, ngList]);

  if (!isOpen) return null;

  const selectedOuterwear = selectedOuterwearId ? allOuterwearsMap.get(selectedOuterwearId) : undefined;
  const totalAvailableCount = allSelectableOuterwears.length + ngList.length;

  const renderOuterwearCard = (
    rec: RecommendedOuterwearForOutfitItem,
    zoomItems: ClosetItem[],
    rankIndex?: number,
    muted = false
  ) => {
    const outer = rec.outerwear;
    const isSelected = outer.id === selectedOuterwearId;
    return (
      <GarmentSelectCard
        key={outer.id}
        item={outer}
        isSelected={isSelected}
        onSelect={() => onSelectOuterwear(isSelected ? undefined : outer.id)}
        onZoom={() => setPreviewState({ items: zoomItems, currentItemId: outer.id })}
        accentTone="amber"
        muted={muted}
        showColor
        rankBadge={rankIndex !== undefined ? RANK_LABELS[rankIndex] : undefined}
        hintBadge={rec.reasonLabel}
        isYesterdayWorn={rec.isYesterdayWorn}
        selectAriaLabel={`${outer.id} ${outer.name} を${isSelected ? '解除' : '選択'}`}
      />
    );
  };

  return (
    <>
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm sm:p-4 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="outerwear-picker-title"
    >
      <div
        className="w-full sm:max-w-lg max-h-[90dvh] bg-slate-900 border-t sm:border border-slate-700 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 flex-shrink-0">
          <h3 id="outerwear-picker-title" className="text-sm font-bold text-white">
            🧥 仕上げの羽織りを1着足す（任意）
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
            title="閉じる"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* 3-Garment Balance Preview */}
          <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-2xl space-y-2">
            <div className="text-[11px] font-bold text-slate-300">今日の3着バランス</div>
            <div className="flex items-stretch gap-1.5">
              {/* Shirt */}
              <div className="flex-1 min-w-0 p-1.5 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-col items-center text-center">
                <div className="w-12 h-16 rounded-lg overflow-hidden bg-slate-950">
                  <ItemImage
                    item={baseShirt}
                    showBadge={false}
                    className="w-full h-full"
                    imgClassName="object-contain"
                  />
                </div>
                <div className="text-[10px] font-semibold text-slate-200 line-clamp-1 mt-1 w-full">
                  {baseShirt.name}
                </div>
                {baseShirt.color && (
                  <span className="mt-0.5 px-1.5 py-0.5 rounded text-[9px] text-slate-300 bg-slate-950 border border-slate-800">
                    🎨 {baseShirt.color}
                  </span>
                )}
              </div>

              <div className="flex items-center text-slate-500 font-bold text-xs flex-shrink-0">
                ×
              </div>

              {/* Pants */}
              <div className="flex-1 min-w-0 p-1.5 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-col items-center text-center">
                <div className="w-12 h-16 rounded-lg overflow-hidden bg-slate-950">
                  <ItemImage
                    item={basePants}
                    showBadge={false}
                    className="w-full h-full"
                    imgClassName="object-contain"
                  />
                </div>
                <div className="text-[10px] font-semibold text-slate-200 line-clamp-1 mt-1 w-full">
                  {basePants.name}
                </div>
                {basePants.color && (
                  <span className="mt-0.5 px-1.5 py-0.5 rounded text-[9px] text-slate-300 bg-slate-950 border border-slate-800">
                    🎨 {basePants.color}
                  </span>
                )}
              </div>

              <div className="flex items-center text-slate-500 font-bold text-xs flex-shrink-0">
                ＋
              </div>

              {/* Outerwear */}
              <div
                className={`flex-1 min-w-0 p-1.5 rounded-xl border flex flex-col items-center text-center ${
                  selectedOuterwear
                    ? 'bg-amber-950/30 border-amber-500/60'
                    : 'bg-slate-900/40 border-dashed border-slate-700 justify-center'
                }`}
              >
                {selectedOuterwear ? (
                  <>
                    <div className="w-12 h-16 rounded-lg overflow-hidden bg-slate-950">
                      <ItemImage
                        item={selectedOuterwear}
                        showBadge={false}
                        className="w-full h-full"
                        imgClassName="object-contain"
                      />
                    </div>
                    <div className="text-[10px] font-semibold text-amber-200 line-clamp-1 mt-1 w-full">
                      {selectedOuterwear.name}
                    </div>
                    {selectedOuterwear.color && (
                      <span className="mt-0.5 px-1.5 py-0.5 rounded text-[9px] text-amber-200 bg-slate-950 border border-amber-700/50">
                        🎨 {selectedOuterwear.color}
                      </span>
                    )}
                  </>
                ) : (
                  <div className="py-4 space-y-1">
                    <div className="text-lg leading-none">🧥</div>
                    <div className="text-[10px] font-semibold text-slate-400">未選択</div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {totalAvailableCount === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 bg-slate-800/40 border border-slate-800 rounded-2xl">
              選択できる羽織りがありません。
            </div>
          ) : (
            <>
              {/* 1. Recommended Outerwears (Up to 3) */}
              {recommended.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                      <Sparkles className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>このコーデにおすすめの羽織り</span>
                    </div>
                    {isUsingTempFallback && (
                      <span className="text-[10px] text-slate-400">※ 気温外から表示</span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {recommended.map((rec, idx) =>
                      renderOuterwearCard(
                        rec,
                        allSelectableOuterwears,
                        idx,
                        isUsingTempFallback
                      )
                    )}
                  </div>
                </div>
              ) : (
                  <div className="p-3.5 text-center text-xs text-slate-400 bg-slate-800/40 border border-slate-800 rounded-2xl">
                    このコーデと相性OKの羽織りがありません。下のNG一覧を確認できます。
                  </div>
              )}

              {/* 2. Other Non-NG Outerwears (Remaining matching + out-of-temp) */}
              {otherOuterwearsCount > 0 && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowOtherOuterwears((prev) => !prev)}
                    className="w-full min-h-[44px] py-2 px-3 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/70 text-xs font-semibold text-slate-300 flex items-center justify-between transition-colors"
                  >
                    <span>その他の羽織りを見る（{otherOuterwearsCount}着）</span>
                    {showOtherOuterwears ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </button>

                  {showOtherOuterwears && (
                    <div className="space-y-3 pt-1">
                      {otherMatching.length > 0 && (
                        <div className="grid grid-cols-3 gap-2">
                          {otherMatching.map((rec) =>
                            renderOuterwearCard(rec, allSelectableOuterwears, undefined, false)
                          )}
                        </div>
                      )}
                      {hiddenOk.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[10px] text-slate-400 font-semibold px-0.5">
                            ※ 気温外の羽織り（{hiddenOk.length}着）
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {hiddenOk.map((rec) =>
                              renderOuterwearCard(rec, allSelectableOuterwears, undefined, true)
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 3. NG Outerwears Accordion (Isolated, closed by default) */}
              {ngList.length > 0 && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowNgOuterwears((prev) => !prev)}
                    className="w-full min-h-[44px] py-2 px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800/80 border border-rose-900/40 text-xs font-semibold text-rose-300 flex items-center justify-between transition-colors"
                  >
                    <div className="flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" />
                      <span>🚫 このコーデとNGの羽織り（{ngList.length}着）</span>
                    </div>
                    {showNgOuterwears ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </button>

                  {showNgOuterwears && (
                    <div className="space-y-2">
                      {ngList.map(({ outerwear, reason, isWifeNg, pantsIsWifeNg, shirtIsWifeNg }) => {
                        const isSelfNg = isWifeNg && isSelfExperienceNgReason(reason);
                        return (
                        <div
                          key={outerwear.id}
                          className="p-2.5 rounded-xl bg-slate-950/70 border border-rose-900/40 space-y-2"
                        >
                          <div className="flex items-start gap-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewState({
                                  items: ngList.map((n) => n.outerwear),
                                  currentItemId: outerwear.id,
                                })
                              }
                              className="w-11 h-14 rounded-lg overflow-hidden bg-slate-900 border border-slate-800 flex-shrink-0 relative group"
                              title={`${outerwear.id} ${outerwear.name} を拡大`}
                              aria-label={`${outerwear.id} ${outerwear.name} を拡大`}
                            >
                              <ItemImage
                                item={outerwear}
                                showBadge={false}
                                className="w-full h-full pointer-events-none"
                                imgClassName="object-contain"
                              />
                              <span className="flex items-center justify-center absolute bottom-0.5 right-0.5 p-0.5 rounded bg-slate-900/85 text-slate-300">
                                <Maximize2 className="w-2.5 h-2.5" />
                              </span>
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] font-bold text-slate-400">
                                  {outerwear.id}
                                </span>
                                <span className="text-xs font-bold text-slate-200 truncate">
                                  {outerwear.name}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                                    isWifeNg
                                      ? isSelfNg
                                        ? 'bg-amber-900/70 text-amber-200 border-amber-700/60'
                                        : 'bg-rose-900/80 text-rose-200 border-rose-700/60'
                                      : 'bg-rose-950/90 text-rose-300 border-rose-800/60'
                                  }`}
                                >
                                  {isWifeNg ? (isSelfNg ? '⚠️ 実績NG' : '🚨 奥様NG') : '× 絶対NG'}
                                </span>
                                {outerwear.color && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] text-slate-300 bg-slate-900 border border-slate-700">
                                    🎨 {outerwear.color}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-rose-400/95 leading-snug mt-1">
                                理由: {reason}
                              </div>
                            </div>
                          </div>
                          {isWifeNg && onRemoveNgPair && (
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => {
                                  if (pantsIsWifeNg) {
                                    onRemoveNgPair(outerwear.id, basePants.id);
                                  }
                                  if (shirtIsWifeNg) {
                                    onRemoveNgPair(outerwear.id, baseShirt.id);
                                  }
                                  if (!pantsIsWifeNg && !shirtIsWifeNg) {
                                    onRemoveNgPair(outerwear.id, basePants.id);
                                  }
                                }}
                                className="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1 transition-colors"
                              >
                                <Undo2 className="w-3.5 h-3.5 flex-shrink-0" />
                                <span>{isSelfNg ? '実績NGを解除する' : '奥様NGを解除する'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-3.5 border-t border-slate-800 bg-slate-900/95 flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => {
              onSelectOuterwear(undefined);
              onClose();
            }}
            className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors"
          >
            羽織りなし（解除）
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-900/40 flex items-center justify-center gap-1.5 transition-colors"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{selectedOuterwear ? 'この3着で完了' : '閉じる'}</span>
          </button>
        </div>
      </div>
    </div>

    {previewState && (
      <FullscreenPhotoViewer
        items={previewState.items}
        currentItemId={previewState.currentItemId}
        onSelectItem={(id) =>
          setPreviewState((prev) => (prev ? { ...prev, currentItemId: id } : null))
        }
        onClose={() => setPreviewState(null)}
        showDetailsFooter={false}
      />
    )}
    </>
  );
};
