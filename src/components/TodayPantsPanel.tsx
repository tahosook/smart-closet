import React from 'react';
import {
  AlertTriangle,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Undo2,
  X,
} from 'lucide-react';
import { ClosetItem, RecommendationResult, WearRecord } from '../types/closet';
import { formatGarmentMeasurements } from '../utils/garmentColors';
import { ItemImage } from './ItemImage';

export interface NgPantsCandidate {
  pants: ClosetItem;
  reason: string;
  isWifeNg: boolean;
}

export interface TodayPantsPanelProps {
  selectedShirt: ClosetItem;
  todayRecord?: WearRecord;
  todayOuterwear?: ClosetItem;
  todayAvailableOuterwearsCount: number;
  yesterdayWornPantsIds: Set<string>;
  topRecommendations: RecommendationResult[];
  remainingRecommendations: RecommendationResult[];
  otherOk: RecommendationResult[];
  ngList: NgPantsCandidate[];
  showOtherPants: boolean;
  onToggleOtherPants: () => void;
  showNgAccordion: boolean;
  onToggleNgAccordion: () => void;
  isSelectedPantsInNg: boolean;
  recommendationsRef: React.RefObject<HTMLElement>;
  onScrollToShirts: () => void;
  onZoomPair: (pair: { shirt: ClosetItem; pants: ClosetItem }) => void;
  onSelectWear: (pants: ClosetItem) => void;
  onRegisterWifeNg: (pants: ClosetItem) => void;
  onRemoveWifeNg: (pants: ClosetItem) => void;
  onOpenOuterwearPicker: () => void;
  onClearTodayOuterwear: () => void;
}

/**
 * 朝モード右ペイン: 選択中トップスのコンテキスト、おすすめパンツ（写真拡大版）、
 * その他の着用可能パンツ、およびNGパンツ一覧アコーディオン。
 */
export const TodayPantsPanel: React.FC<TodayPantsPanelProps> = ({
  selectedShirt,
  todayRecord,
  todayOuterwear,
  todayAvailableOuterwearsCount,
  yesterdayWornPantsIds,
  topRecommendations,
  remainingRecommendations,
  otherOk,
  ngList,
  showOtherPants,
  onToggleOtherPants,
  showNgAccordion,
  onToggleNgAccordion,
  isSelectedPantsInNg,
  recommendationsRef,
  onScrollToShirts,
  onZoomPair,
  onSelectWear,
  onRegisterWifeNg,
  onRemoveWifeNg,
  onOpenOuterwearPicker,
  onClearTodayOuterwear,
}) => {
  const renderTodayOuterwearShortcut = () => {
    if (!todayRecord || (!todayOuterwear && todayAvailableOuterwearsCount === 0)) {
      return null;
    }
    return (
      <div className="mt-2.5 pt-2 border-t border-slate-700/60 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 text-xs">
          <span className="flex-shrink-0">🧥</span>
          {todayOuterwear ? (
            <span className="font-semibold text-amber-200 truncate">{todayOuterwear.name}</span>
          ) : (
            <span className="text-slate-400 truncate">羽織り：なし</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={onOpenOuterwearPicker}
            className="min-h-[44px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-amber-950/60 hover:bg-amber-900/70 text-amber-200 border border-amber-700/60 transition-colors"
          >
            {todayOuterwear ? '変更' : '＋ 羽織りを足す'}
          </button>
          {todayOuterwear && (
            <button
              type="button"
              onClick={onClearTodayOuterwear}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-slate-900 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 border border-slate-700/70 transition-colors"
              title="羽織りを解除"
              aria-label="羽織りを解除"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 lg:col-span-7">
      {/* 4. Lower: Instant Pants Decision Panel (Large Photo Cards) */}
      <section ref={recommendationsRef} className="scroll-mt-16 space-y-3 pt-1 lg:pt-0">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-bold text-slate-200 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-400"></span>
            <span>【1秒即決】おすすめパンツ（写真拡大版）</span>
          </h2>
          <span className="text-xs text-slate-400">
            {selectedShirt.name.split('（')[0]} に合う候補
          </span>
        </div>

        {/* Selected Shirt Context Capsule with Mobile Quick Return */}
        <div className="p-2.5 bg-slate-800/80 border border-slate-700/80 rounded-xl flex items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg overflow-hidden flex-shrink-0 bg-slate-900 border border-slate-700/60">
              <ItemImage
                item={selectedShirt}
                showBadge={false}
                className="w-full h-full"
                imgClassName="object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold text-blue-400">{selectedShirt.id}</span>
                <div className="text-xs font-bold text-white truncate">{selectedShirt.name}</div>
                {selectedShirt.isOuterwear && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-950 text-indigo-300 border border-indigo-700/60">
                    🧥 羽織り
                  </span>
                )}
                {selectedShirt.color && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-medium text-slate-300 bg-slate-900 border border-slate-700">
                    🎨 {selectedShirt.color}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-400 truncate mt-0.5">{selectedShirt.notes}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={onScrollToShirts}
            className="lg:hidden flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-3 py-2 -my-1 rounded-lg bg-blue-950/70 hover:bg-blue-900 border border-blue-700/50 text-[11px] font-bold text-blue-300 flex-shrink-0 transition-colors active:scale-95 shadow"
            title="トップス一覧へ戻る"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            <span>トップス変更</span>
          </button>
        </div>

        {/* Top Recommendations (1st to 3rd candidates) with ENLARGED photos */}
        {topRecommendations.length === 0 ? (
          <div className="p-6 bg-slate-800/40 border border-dashed border-slate-700 rounded-2xl text-center text-slate-400 text-sm">
            このトップスに合う推奨パンツがありません。
          </div>
        ) : (
          <div className="space-y-3.5">
            {topRecommendations.map((rec) => {
              const p = rec.pants;
              const isTodayChosen =
                todayRecord?.shirtId === selectedShirt.id && todayRecord?.pantsId === p.id;
              const rankLabels = ['🥇 第1候補', '🥈 第2候補', '🥉 第3候補'];
              const rankColors = [
                'bg-amber-500/20 text-amber-300 border-amber-500/40',
                'bg-slate-300/20 text-slate-200 border-slate-400/40',
                'bg-amber-700/20 text-amber-400 border-amber-700/40',
              ];
              const pantsMeasurements = formatGarmentMeasurements(p.measurements, 'pants', ' / ', '');

              return (
                <div
                  key={p.id}
                  className={`p-3.5 rounded-2xl border transition-all ${
                    isTodayChosen
                      ? 'bg-slate-800/95 border-emerald-500/80 ring-2 ring-emerald-500/30'
                      : 'bg-slate-800/90 border-slate-700/80 shadow-md'
                  }`}
                >
                  <div className="flex gap-3.5 items-stretch">
                    {/* Enlarged Pants Photo Card (Optimized for 1:2 ~ 3:5 portrait aspect ratio) */}
                    <button
                      type="button"
                      onClick={() => onZoomPair({ shirt: selectedShirt, pants: p })}
                      className="w-36 h-52 sm:w-44 sm:h-60 flex-shrink-0 rounded-2xl overflow-hidden bg-gradient-to-b from-slate-900 via-slate-950 to-slate-900 border border-slate-700/80 shadow-inner relative group cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                      title="タップして上下拡大プレビュー"
                      aria-label={`${selectedShirt.name} × ${p.name} の上下拡大プレビュー`}
                    >
                      <ItemImage
                        item={p}
                        className="w-full h-full p-1 pointer-events-none"
                        imgClassName="object-contain drop-shadow-md transition-transform group-hover:scale-105"
                      />

                      {/* Mini Shirt Thumbnail overlay in top-right corner */}
                      <span
                        className="block absolute top-1.5 right-1.5 w-8 h-10 rounded-lg border border-slate-600/80 overflow-hidden shadow-lg bg-slate-900 pointer-events-none"
                        title="選択中のトップス"
                      >
                        <ItemImage item={selectedShirt} showBadge={false} className="w-full h-full" />
                      </span>

                      {/* Zoom hint icon */}
                      <span className="flex items-center justify-center absolute bottom-1.5 right-1.5 p-1 rounded-md bg-slate-900/80 text-slate-400 backdrop-blur-sm group-hover:text-white transition-colors pointer-events-none">
                        <Maximize2 className="w-3 h-3" />
                      </span>
                    </button>

                    {/* Information & Action Buttons */}
                    <div className="flex-1 flex flex-col justify-between min-w-0">
                      <div>
                        {/* Badges row */}
                        <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                              rankColors[rec.rank - 1] || 'bg-slate-700 text-slate-300'
                            }`}
                          >
                            {rankLabels[rec.rank - 1] || `第${rec.rank}候補`}
                          </span>

                          {rec.isYesterdayWorn && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-950/70 text-rose-300 border border-rose-800/70 flex items-center gap-1">
                              ⚠️ 昨日着用（冷却中）
                            </span>
                          )}

                          <span className="px-1.5 py-0.5 rounded text-[9px] text-slate-400 bg-slate-900 border border-slate-700">
                            ドレス度 {p.dressScore}
                          </span>

                          {p.color && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-medium text-slate-300 bg-slate-900 border border-slate-700">
                              🎨 {p.color}
                            </span>
                          )}

                          {pantsMeasurements && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] text-slate-400 bg-slate-900 border border-slate-700">
                              📏 {pantsMeasurements}
                            </span>
                          )}
                        </div>

                        {/* Pants Name */}
                        <h3 className="text-sm sm:text-base font-bold text-white leading-snug line-clamp-2">
                          {p.name}
                        </h3>

                        {/* Affinity Reason */}
                        <p className="text-xs text-slate-300 leading-relaxed mt-1.5 line-clamp-3">
                          {rec.affinityReason}
                        </p>
                      </div>

                      {/* Action Buttons */}
                      <div className="flex items-center gap-2 mt-3 pt-2 border-t border-slate-700/50">
                        <button
                          type="button"
                          onClick={() => onSelectWear(p)}
                          className={`flex-1 min-h-[44px] py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                            isTodayChosen
                              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-900/40'
                              : 'bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-900/40 active:scale-[0.98]'
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{isTodayChosen ? '本日着用中' : '✅ 今日これ着る'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onRegisterWifeNg(p)}
                          className="min-h-[44px] min-w-[44px] py-2.5 px-3 rounded-xl text-[11px] font-semibold bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/50 flex items-center justify-center gap-1 transition-colors active:scale-[0.98]"
                          title="🚨 奥様NGに登録する（候補から除外）"
                        >
                          <span>🚨 奥様NGに登録</span>
                        </button>
                      </div>

                      {isTodayChosen && renderTodayOuterwearShortcut()}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Other Acceptable Pants Toggle (Enlarged cards) */}
        {(remainingRecommendations.length > 0 || otherOk.length > 0) && (
          <div className="pt-1">
            <button
              type="button"
              onClick={onToggleOtherPants}
              className="w-full min-h-[44px] py-2.5 px-3 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/70 text-xs font-semibold text-slate-300 flex items-center justify-between"
            >
              <span>その他の着用可能パンツ（{remainingRecommendations.length + otherOk.length}本）</span>
              {showOtherPants ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showOtherPants && (
              <div className="grid grid-cols-2 gap-2.5 mt-2">
                {[...remainingRecommendations, ...otherOk].map((rec) => {
                  const p = rec.pants;
                  const isTodayChosen =
                    todayRecord?.shirtId === selectedShirt.id && todayRecord?.pantsId === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`p-3 rounded-xl border flex flex-col justify-between ${
                        isTodayChosen
                          ? 'bg-slate-800/95 border-emerald-500/80 ring-1 ring-emerald-500/30'
                          : 'bg-slate-800/80 border-slate-700/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onZoomPair({ shirt: selectedShirt, pants: p })}
                        className="aspect-[3/4] w-full rounded-xl overflow-hidden bg-slate-950 mb-2 border border-slate-700/40 cursor-pointer block relative group focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                        title="タップして拡大プレビュー"
                        aria-label={`${selectedShirt.name} × ${p.name} の上下拡大プレビュー`}
                      >
                        <ItemImage
                          item={p}
                          className="w-full h-full p-1 pointer-events-none"
                          imgClassName="object-contain transition-transform group-hover:scale-105"
                        />
                        <span className="flex items-center justify-center absolute bottom-1.5 right-1.5 p-1 rounded-md bg-slate-900/80 text-slate-400 backdrop-blur-sm group-hover:text-white transition-colors pointer-events-none">
                          <Maximize2 className="w-3 h-3" />
                        </span>
                      </button>
                      <div className="min-w-0">
                        {rec.isYesterdayWorn && (
                          <span className="text-[9px] text-rose-300 bg-rose-950 px-1 py-0.5 rounded block mb-1 truncate">
                            ⚠️ 昨日着用（冷却中）
                          </span>
                        )}
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <div className="text-xs font-bold text-white truncate">{p.name}</div>
                          {p.color && (
                            <span className="text-[9px] text-slate-300 flex-shrink-0">
                              🎨 {p.color}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate mt-0.5">{p.notes}</div>
                      </div>
                      <div className="flex gap-1.5 mt-2.5">
                        <button
                          type="button"
                          onClick={() => onSelectWear(p)}
                          className={`flex-1 min-h-[44px] py-2 px-2 rounded-lg text-xs font-bold text-white transition-colors flex items-center justify-center ${
                            isTodayChosen
                              ? 'bg-emerald-600'
                              : 'bg-slate-700 hover:bg-blue-600'
                          }`}
                        >
                          {isTodayChosen ? '着用中' : '着る'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRegisterWifeNg(p)}
                          className="min-h-[44px] min-w-[44px] py-2 px-2.5 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/50 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors"
                          title="🚨 奥様NGに登録する（候補から除外）"
                        >
                          <span>🚨 奥様NGに登録</span>
                        </button>
                      </div>
                      {isTodayChosen && renderTodayOuterwearShortcut()}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 5. NG Accordion */}
        <div className="pt-2">
          <button
            type="button"
            onClick={onToggleNgAccordion}
            className="w-full min-h-[44px] py-2.5 px-3 rounded-xl bg-slate-900/80 hover:bg-slate-900 border border-rose-900/40 text-xs font-semibold text-rose-300 flex items-center justify-between transition-colors"
          >
            <div className="flex items-center gap-1.5 flex-wrap">
              <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0" />
              <span>🚫 このトップスのNGパンツ（{ngList.length}本）</span>
              {isSelectedPantsInNg && (
                <span className="text-[10px] bg-emerald-950/90 text-emerald-300 border border-emerald-700/60 px-1.5 py-0.5 rounded font-bold">
                  本日着用中あり
                </span>
              )}
            </div>
            {showNgAccordion ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {showNgAccordion && (
            <div className="space-y-2 mt-2">
              {ngList.length === 0 ? (
                <div className="p-3 text-center text-xs text-slate-400 bg-slate-900/60 rounded-xl">
                  このトップスにはNGパンツはありません。すべてのパンツと合わせられます。
                </div>
              ) : (
                ngList.map(({ pants: p, reason, isWifeNg }) => {
                  const isTodayChosen =
                    todayRecord?.shirtId === selectedShirt.id && todayRecord?.pantsId === p.id;
                  const isYesterdayWorn = yesterdayWornPantsIds.has(p.id);

                  return (
                    <div
                      key={p.id}
                      className={`p-3 rounded-xl border transition-all space-y-2.5 ${
                        isTodayChosen
                          ? 'bg-slate-900/95 border-emerald-500/80 ring-1 ring-emerald-500/30'
                          : 'bg-slate-900/90 border-rose-900/40'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {/* Photo thumbnail with pair zoom preview (tap to preview & wear) */}
                        <button
                          type="button"
                          onClick={() => onZoomPair({ shirt: selectedShirt, pants: p })}
                          className="w-12 h-16 rounded-lg overflow-hidden bg-slate-950 border border-slate-800 flex-shrink-0 cursor-pointer group relative focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                          title="タップして上下拡大プレビュー・着用"
                          aria-label={`${selectedShirt.name} × ${p.name} の上下拡大プレビュー・着用`}
                        >
                          <ItemImage
                            item={p}
                            showBadge={false}
                            className="w-full h-full pointer-events-none"
                            imgClassName="object-contain transition-transform group-hover:scale-105"
                          />
                          <span className="flex items-center justify-center absolute bottom-1 right-1 p-0.5 rounded bg-slate-900/80 text-slate-400 pointer-events-none">
                            <Maximize2 className="w-2.5 h-2.5" />
                          </span>
                        </button>

                        {/* Info area: ID, name, NG badge, cooling badge, color, today wear badge, reason */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-bold text-slate-400">{p.id}</span>
                            <span className="text-xs font-bold text-slate-200 truncate">{p.name}</span>
                            {isWifeNg ? (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-900/80 text-rose-200 border border-rose-700/60">
                                🚨 奥様NG
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-950/90 text-rose-300 border border-rose-800/60">
                                × 絶対NG
                              </span>
                            )}
                            {isTodayChosen && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-950/90 text-emerald-300 border border-emerald-700/60 flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                本日着用中
                              </span>
                            )}
                            {isYesterdayWorn && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-950/70 text-rose-300 border border-rose-800/70">
                                ⚠️ 昨日着用（冷却中）
                              </span>
                            )}
                            {p.color && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-medium text-slate-300 bg-slate-900 border border-slate-700">
                                🎨 {p.color}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-rose-400/95 leading-snug line-clamp-2 mt-1">
                            理由: {reason}
                          </div>
                        </div>
                      </div>

                      {/* アクションボタン（奥様NG解除ボタン） */}
                      {isWifeNg && (
                        <div className="flex items-center justify-end pt-0.5">
                          <button
                            type="button"
                            onClick={() => onRemoveWifeNg(p)}
                            className="min-h-[44px] min-w-[44px] px-3 py-2 bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/80 rounded-xl transition-colors flex items-center justify-center gap-1 text-xs font-semibold flex-shrink-0 active:scale-[0.98]"
                            title="🚨 奥様NGを解除する"
                          >
                            <Undo2 className="w-3.5 h-3.5 flex-shrink-0" />
                            <span>🚨 奥様NGを解除する</span>
                          </button>
                        </div>
                      )}

                      {isTodayChosen && renderTodayOuterwearShortcut()}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
