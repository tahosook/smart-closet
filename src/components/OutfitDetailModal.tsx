import React, { useEffect } from 'react';
import { CheckCircle2, Maximize2, X } from 'lucide-react';
import type { ClosetItem, SceneMode } from '../types/closet';
import { formatGarmentMeasurements } from '../utils/garmentColors';
import { ItemImage } from './ItemImage';

export interface OutfitDetailModalProps {
  pair: { shirt: ClosetItem; pants: ClosetItem } | null;
  outerwear?: ClosetItem;
  scene: SceneMode;
  ngStatus: { isNg: boolean; isWifeNg?: boolean; reason?: string } | null;
  isFullscreenOpen: boolean;
  onClose: () => void;
  onOpenFullscreen: (items: ClosetItem[], currentItemId: string) => void;
  onSelectWear: (pants: ClosetItem) => void;
}

/**
 * 朝モードの上下コーディネート詳細モーダル（2着または羽織り込み3着の並べて比較・NG理由確認・決定）。
 * FullscreenPhotoViewer が重なって表示されている間は Escape で親モーダルを閉じない。
 */
export const OutfitDetailModal: React.FC<OutfitDetailModalProps> = ({
  pair,
  outerwear,
  scene,
  ngStatus,
  isFullscreenOpen,
  onClose,
  onOpenFullscreen,
  onSelectWear,
}) => {
  useEffect(() => {
    if (!pair) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isFullscreenOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pair, isFullscreenOpen, onClose]);

  if (!pair) return null;

  const pairZoomItems = outerwear
    ? [pair.shirt, pair.pants, outerwear]
    : [pair.shirt, pair.pants];

  const shirtMeasurements = formatGarmentMeasurements(pair.shirt.measurements, 'shirt', ' / ', '');
  const pantsMeasurements = formatGarmentMeasurements(pair.pants.measurements, 'pants', ' / ', '');
  const outerwearMeasurements = outerwear
    ? formatGarmentMeasurements(outerwear.measurements, 'shirt', ' / ', '')
    : '';

  const isOfficeIneligible =
    ngStatus !== null && !ngStatus.isNg && scene === 'office' && pair.pants.dressScore < 3.0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="outfit-detail-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`bg-slate-900 border border-slate-700 rounded-3xl w-full p-5 space-y-4 shadow-2xl relative ${
          outerwear ? 'max-w-lg' : 'max-w-sm'
        }`}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-white rounded-full bg-slate-800 transition-colors"
          title="閉じる"
          aria-label="閉じる"
        >
          <X className="w-4 h-4" />
        </button>

        <div>
          <h3 id="outfit-detail-modal-title" className="text-sm font-bold text-white pr-10">
            上下コーディネート詳細
          </h3>
          <p className="text-[11px] text-slate-400">
            色の相性とシルエットの確認（写真をタップで全画面拡大）
          </p>
        </div>

        {/* Side-by-side large photo showcase */}
        <div className={`grid gap-2.5 items-stretch ${outerwear ? 'grid-cols-3' : 'grid-cols-2'}`}>
          <div className="p-2.5 sm:p-3 bg-slate-800/80 rounded-2xl border border-slate-700 flex flex-col items-center">
            <div className="text-[10px] font-bold text-blue-400 mb-1">{pair.shirt.id} (トップス)</div>
            <button
              type="button"
              onClick={() => onOpenFullscreen(pairZoomItems, pair.shirt.id)}
              className="w-full h-36 sm:h-44 rounded-xl overflow-hidden bg-slate-950 mb-2 relative group cursor-pointer focus:outline-hidden focus:ring-2 focus:ring-blue-500 text-left"
              title={`${pair.shirt.id} ${pair.shirt.name} を全画面で拡大`}
              aria-label={`${pair.shirt.id} ${pair.shirt.name} を全画面で拡大`}
            >
              <ItemImage
                item={pair.shirt}
                className="w-full h-full"
                imgClassName="object-contain transition-transform group-hover:scale-105"
              />
              <span className="absolute bottom-1.5 right-1.5 p-1 rounded-md bg-slate-900/80 text-slate-300 backdrop-blur-sm group-hover:text-white transition-colors">
                <Maximize2 className="w-3.5 h-3.5" />
              </span>
            </button>
            <div className="text-xs font-bold text-white text-center line-clamp-1">
              {pair.shirt.name}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1 mt-1.5">
              {pair.shirt.color && (
                <span className="px-1.5 py-0.5 rounded-sm text-[9px] font-medium text-slate-300 bg-slate-900 border border-slate-700">
                  🎨 {pair.shirt.color}
                </span>
              )}
              {shirtMeasurements && (
                <span className="px-1.5 py-0.5 rounded-sm text-[9px] text-slate-400 bg-slate-900 border border-slate-700">
                  📏 {shirtMeasurements}
                </span>
              )}
            </div>
          </div>

          <div className="p-2.5 sm:p-3 bg-slate-800/80 rounded-2xl border border-slate-700 flex flex-col items-center">
            <div className="text-[10px] font-bold text-emerald-400 mb-1">{pair.pants.id} (パンツ)</div>
            <button
              type="button"
              onClick={() => onOpenFullscreen(pairZoomItems, pair.pants.id)}
              className="w-full h-36 sm:h-44 rounded-xl overflow-hidden bg-slate-950 mb-2 relative group cursor-pointer focus:outline-hidden focus:ring-2 focus:ring-emerald-500 text-left"
              title={`${pair.pants.id} ${pair.pants.name} を全画面で拡大`}
              aria-label={`${pair.pants.id} ${pair.pants.name} を全画面で拡大`}
            >
              <ItemImage
                item={pair.pants}
                className="w-full h-full"
                imgClassName="object-contain transition-transform group-hover:scale-105"
              />
              <span className="absolute bottom-1.5 right-1.5 p-1 rounded-md bg-slate-900/80 text-slate-300 backdrop-blur-sm group-hover:text-white transition-colors">
                <Maximize2 className="w-3.5 h-3.5" />
              </span>
            </button>
            <div className="text-xs font-bold text-white text-center line-clamp-1">
              {pair.pants.name}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1 mt-1.5">
              {pair.pants.color && (
                <span className="px-1.5 py-0.5 rounded-sm text-[9px] font-medium text-slate-300 bg-slate-900 border border-slate-700">
                  🎨 {pair.pants.color}
                </span>
              )}
              {pantsMeasurements && (
                <span className="px-1.5 py-0.5 rounded-sm text-[9px] text-slate-400 bg-slate-900 border border-slate-700">
                  📏 {pantsMeasurements}
                </span>
              )}
            </div>
          </div>

          {outerwear && (
            <div className="p-2.5 sm:p-3 bg-amber-950/20 rounded-2xl border border-amber-500/50 flex flex-col items-center">
              <div className="text-[10px] font-bold text-amber-300 mb-1">{outerwear.id} (羽織り)</div>
              <button
                type="button"
                onClick={() => onOpenFullscreen(pairZoomItems, outerwear.id)}
                className="w-full h-36 sm:h-44 rounded-xl overflow-hidden bg-slate-950 mb-2 relative group cursor-pointer focus:outline-hidden focus:ring-2 focus:ring-amber-500 text-left"
                title={`${outerwear.id} ${outerwear.name} を全画面で拡大`}
                aria-label={`${outerwear.id} ${outerwear.name} を全画面で拡大`}
              >
                <ItemImage
                  item={outerwear}
                  className="w-full h-full"
                  imgClassName="object-contain transition-transform group-hover:scale-105"
                />
                <span className="absolute bottom-1.5 right-1.5 p-1 rounded-md bg-slate-900/80 text-slate-300 backdrop-blur-sm group-hover:text-white transition-colors">
                  <Maximize2 className="w-3.5 h-3.5" />
                </span>
              </button>
              <div className="text-xs font-bold text-amber-100 text-center line-clamp-1">
                {outerwear.name}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1 mt-1.5">
                {outerwear.color && (
                  <span className="px-1.5 py-0.5 rounded-sm text-[9px] font-medium text-amber-200 bg-slate-900 border border-amber-700/50">
                    🎨 {outerwear.color}
                  </span>
                )}
                {outerwearMeasurements && (
                  <span className="px-1.5 py-0.5 rounded-sm text-[9px] text-slate-400 bg-slate-900 border border-slate-700">
                    📏 {outerwearMeasurements}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* NG / Office ineligibility warning */}
        {ngStatus && (ngStatus.isNg || isOfficeIneligible) && (
          <div
            className={`p-2.5 rounded-xl border space-y-1 ${
              ngStatus.isNg
                ? 'bg-rose-950/50 border-rose-800/60'
                : 'bg-amber-950/40 border-amber-800/60'
            }`}
          >
            <div className="flex items-center gap-1.5 flex-wrap">
              {ngStatus.isNg ? (
                ngStatus.isWifeNg ? (
                  <span className="px-1.5 py-0.5 rounded-sm text-[9px] font-bold bg-rose-900/80 text-rose-200 border border-rose-700/60">
                    🚨 奥様NG
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 rounded-sm text-[9px] font-bold bg-rose-950/90 text-rose-300 border border-rose-800/60">
                    × 絶対NG
                  </span>
                )
              ) : (
                <span className="px-1.5 py-0.5 rounded-sm text-[9px] font-bold bg-amber-950/90 text-amber-300 border border-amber-700/60">
                  🏢 出社対象外
                </span>
              )}
            </div>
            <div
              className={`text-[11px] leading-snug ${
                ngStatus.isNg ? 'text-rose-300' : 'text-amber-300'
              }`}
            >
              理由:{' '}
              {ngStatus.isNg
                ? ngStatus.reason || '相性NG'
                : `ドレス度 ${pair.pants.dressScore.toFixed(1)} のためオフィス出社モードの対象外です`}
            </div>
          </div>
        )}

        {/* Action button inside modal */}
        <button
          type="button"
          onClick={() => {
            onSelectWear(pair.pants);
            onClose();
          }}
          className="w-full min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-900/40 flex items-center justify-center gap-1.5 transition-colors"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>この組み合わせを着る</span>
        </button>
      </div>
    </div>
  );
};
