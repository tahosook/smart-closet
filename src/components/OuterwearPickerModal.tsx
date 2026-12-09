import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, Maximize2, X } from 'lucide-react';
import { ClosetItem } from '../types/closet';
import { ItemImage } from './ItemImage';
import { FullscreenPhotoViewer } from './FullscreenPhotoViewer';

export interface OuterwearPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  baseShirt: ClosetItem;
  basePants: ClosetItem;
  availableOuterwears: ClosetItem[];
  selectedOuterwearId?: string;
  yesterdayWornOuterwearIds: Set<string>;
  onSelectOuterwear: (outerwearId: string | undefined) => void;
}

/**
 * 朝モード Step 3「仕上げの羽織りを選ぶ」共通ピッカー（モバイル＝ボトムシート / デスクトップ＝軽量モーダル）。
 * 羽織りは自動推薦・順位付けを行わず、ID昇順の固定位置で表示し、タップで 0ms 即時保存する。
 */
export const OuterwearPickerModal: React.FC<OuterwearPickerModalProps> = ({
  isOpen,
  onClose,
  baseShirt,
  basePants,
  availableOuterwears,
  selectedOuterwearId,
  yesterdayWornOuterwearIds,
  onSelectOuterwear,
}) => {
  const [previewOuterwearId, setPreviewOuterwearId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setPreviewOuterwearId(null);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !previewOuterwearId) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, previewOuterwearId]);

  if (!isOpen) return null;

  const selectedOuterwear = selectedOuterwearId
    ? availableOuterwears.find((item) => item.id === selectedOuterwearId)
    : undefined;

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

          {/* Outerwear Grid (ID ascending fixed order, zero recommendation ranking) */}
          {availableOuterwears.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 bg-slate-800/40 border border-slate-800 rounded-2xl">
              選択できる羽織りがありません。
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {availableOuterwears.map((outer) => {
                const isSelected = outer.id === selectedOuterwearId;
                const isYesterdayWorn = yesterdayWornOuterwearIds.has(outer.id);

                return (
                  <div
                    key={outer.id}
                    className={`min-h-[44px] flex flex-col text-left p-1.5 rounded-xl border transition-all relative ${
                      isSelected
                        ? 'bg-amber-950/60 border-amber-500 ring-2 ring-amber-500/50 shadow-md'
                        : 'bg-slate-800/80 border-slate-700/60 hover:border-slate-600'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectOuterwear(isSelected ? undefined : outer.id)}
                      className="absolute inset-0 z-10 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                      aria-pressed={isSelected}
                      aria-label={`${outer.id} ${outer.name} を${isSelected ? '解除' : '選択'}`}
                    />
                    <div className="aspect-square w-full rounded-lg overflow-hidden bg-slate-950 relative">
                      <ItemImage
                        item={outer}
                        className="w-full h-full pointer-events-none"
                        imgClassName="object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => setPreviewOuterwearId(outer.id)}
                        className="absolute bottom-0 right-0 z-20 min-w-[44px] min-h-[44px] flex items-end justify-end p-1 group/zoom focus:outline-none"
                        title={`${outer.id} ${outer.name} の写真を拡大`}
                        aria-label={`${outer.id} ${outer.name} の写真を拡大`}
                      >
                        <span className="w-6 h-6 rounded-md bg-slate-900/85 border border-slate-600/60 text-slate-300 group-hover/zoom:text-white group-hover/zoom:bg-slate-800 group-focus-visible/zoom:ring-2 group-focus-visible/zoom:ring-amber-400 backdrop-blur-sm flex items-center justify-center shadow transition-colors">
                          <Maximize2 className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    </div>
                    <div className="mt-1 px-0.5 space-y-0.5 pointer-events-none">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold text-amber-400">{outer.id}</span>
                        <span className="text-[9px] text-slate-400 truncate max-w-[50px]">
                          {outer.seasonSleeve.split('・')[0]}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-slate-100 line-clamp-1 leading-tight">
                        {outer.name}
                      </div>
                      {outer.color && (
                        <div className="text-[9px] text-slate-300 truncate">🎨 {outer.color}</div>
                      )}
                      {isYesterdayWorn && (
                        <div className="inline-block px-1 py-0.5 rounded text-[8px] font-bold bg-rose-950/80 text-rose-300 border border-rose-800/60">
                          ⚠️ 昨日着用
                        </div>
                      )}
                    </div>

                    {isSelected && (
                      <div className="absolute top-1 right-1 z-20 bg-amber-500 text-slate-950 p-0.5 rounded-full shadow pointer-events-none">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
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

    {previewOuterwearId && (
      <FullscreenPhotoViewer
        items={availableOuterwears}
        currentItemId={previewOuterwearId}
        onSelectItem={setPreviewOuterwearId}
        onClose={() => setPreviewOuterwearId(null)}
        showDetailsFooter={false}
      />
    )}
    </>
  );
};
