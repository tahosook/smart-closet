import React from 'react';
import { Check, Maximize2 } from 'lucide-react';
import type { ClosetItem } from '../types/closet';
import { ItemImage } from './ItemImage';

export interface GarmentSelectCardProps {
  item: ClosetItem;
  isSelected: boolean;
  onSelect: () => void;
  onZoom: () => void;
  accentTone?: 'blue' | 'amber';
  muted?: boolean;
  showOuterwearBadge?: boolean;
  showColor?: boolean;
  isYesterdayWorn?: boolean;
  rankBadge?: string;
  hintBadge?: string;
  selectAriaLabel?: string;
}

/**
 * 朝モードのトップス一覧および羽織りピッカーで共通利用する、拡大アイコン付き選択カード。
 * 全面選択ボタンと右下の44×44px写真拡大ボタンを分離し、1タップ選択とズームを両立する。
 */
export const GarmentSelectCard: React.FC<GarmentSelectCardProps> = ({
  item,
  isSelected,
  onSelect,
  onZoom,
  accentTone = 'blue',
  muted = false,
  showOuterwearBadge = false,
  showColor = false,
  isYesterdayWorn = false,
  rankBadge,
  hintBadge,
  selectAriaLabel,
}) => {
  const isAmber = accentTone === 'amber';

  const containerStyle = isSelected
    ? isAmber
      ? 'bg-amber-950/60 border-amber-500 ring-2 ring-amber-500/50 shadow-md'
      : 'bg-blue-950/70 border-blue-500 ring-2 ring-blue-500/50 shadow-lg'
    : muted
      ? 'bg-slate-800/40 border-slate-700/40 hover:border-slate-600 hover:bg-slate-800 opacity-75 hover:opacity-100'
      : isAmber
        ? 'bg-slate-800/80 border-slate-700/60 hover:border-slate-600'
        : 'bg-slate-800/80 border-slate-700/60 hover:border-slate-600 hover:bg-slate-800';

  const focusRingClass = isAmber ? 'focus-visible:ring-amber-400' : 'focus-visible:ring-blue-400';
  const zoomFocusRingClass = isAmber
    ? 'group-focus-visible/zoom:ring-amber-400'
    : 'group-focus-visible/zoom:ring-blue-400';

  const idTextClass = isAmber
    ? 'text-amber-400'
    : muted
      ? 'text-slate-400'
      : 'text-blue-400';

  const seasonTextClass = !isAmber && muted ? 'text-amber-400/80' : 'text-slate-400';

  return (
    <div
      className={`min-h-[44px] flex flex-col text-left p-1.5 rounded-xl border transition-all relative ${containerStyle}`}
    >
      <button
        type="button"
        onClick={onSelect}
        className={`absolute inset-0 z-10 rounded-xl focus:outline-hidden focus-visible:ring-2 ${focusRingClass}`}
        aria-pressed={isSelected}
        aria-label={selectAriaLabel ?? `${item.id} ${item.name} を選択`}
      />

      <div
        className={`aspect-square w-full rounded-lg overflow-hidden relative ${
          isAmber ? 'bg-slate-950' : 'bg-slate-900'
        }`}
      >
        <ItemImage
          item={item}
          className="w-full h-full pointer-events-none"
          imgClassName="object-contain"
        />
        <button
          type="button"
          onClick={onZoom}
          className="absolute bottom-0 right-0 z-20 min-w-[44px] min-h-[44px] flex items-end justify-end p-1 group/zoom focus:outline-hidden"
          title={`${item.id} ${item.name} の写真を拡大`}
          aria-label={`${item.id} ${item.name} の写真を拡大`}
        >
          <span
            className={`w-6 h-6 rounded-md bg-slate-900/85 border border-slate-600/60 text-slate-300 group-hover/zoom:text-white group-hover/zoom:bg-slate-800 group-focus-visible/zoom:ring-2 ${zoomFocusRingClass} backdrop-blur-sm flex items-center justify-center shadow-sm transition-colors`}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </span>
        </button>
      </div>

      <div className={`mt-1 px-0.5 pointer-events-none ${isAmber ? 'space-y-0.5' : ''}`}>
        {rankBadge && (
          <div className="mb-0.5">
            <span
              className={`inline-block px-1.5 py-0.5 rounded-sm text-[9px] font-bold border ${
                isAmber
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-blue-500/20 text-blue-300 border-blue-500/40'
              }`}
            >
              {rankBadge}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-1">
          <span className={`text-[10px] font-bold ${idTextClass}`}>{item.id}</span>
          <span
            className={`text-[9px] truncate ${isAmber ? 'max-w-[50px]' : 'max-w-[55px]'} ${seasonTextClass}`}
          >
            {item.seasonSleeve.split('・')[0]}
          </span>
        </div>
        <div
          className={`text-[11px] font-semibold line-clamp-1 leading-tight ${
            !isAmber ? 'mt-0.5 ' : ''
          }${!isAmber && muted ? 'text-slate-300' : 'text-slate-100'}`}
        >
          {item.name}
        </div>
        {showOuterwearBadge && item.isOuterwear && (
          <span className="inline-block mt-0.5 px-1 py-0.5 rounded-sm text-[8px] font-bold bg-indigo-950 text-indigo-300 border border-indigo-700/60">
            🧥 羽織り
          </span>
        )}
        {showColor && item.color && (
          <div className="text-[9px] text-slate-300 truncate">🎨 {item.color}</div>
        )}
        {hintBadge && (
          <div className="inline-block px-1 py-0.5 rounded-sm text-[8px] font-semibold bg-slate-900/90 text-amber-200 border border-amber-700/40">
            {hintBadge}
          </div>
        )}
        {isYesterdayWorn && (
          <div className="inline-block px-1 py-0.5 rounded-sm text-[8px] font-bold bg-rose-950/80 text-rose-300 border border-rose-800/60">
            ⚠️ 昨日着用
          </div>
        )}
      </div>

      {isSelected && (
        <div
          className={`absolute top-1 right-1 z-20 p-0.5 rounded-full shadow-sm pointer-events-none ${
            isAmber ? 'bg-amber-500 text-slate-950' : 'bg-blue-600 text-white'
          }`}
        >
          <Check className="w-3 h-3 stroke-[3]" />
        </div>
      )}
    </div>
  );
};
