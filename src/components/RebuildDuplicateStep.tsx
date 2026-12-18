import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronRight,
  Info,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ClosetItem,
  DuplicateGroupCandidate,
  DuplicateMergeSelection,
} from '../types/closet';
import { ItemImage } from './ItemImage';

export interface DuplicateMergePreviewSummary {
  totalRemovedCount: number;
  affectedWearRecordsCount: number;
  affectedWifeNgCount: number;
  itemsAfterCount: number;
}

export interface RebuildDuplicateStepProps {
  items: ClosetItem[];
  duplicateGroups: DuplicateGroupCandidate[];
  isDetectingDuplicates: boolean;
  mergeSelections: Record<string, DuplicateMergeSelection>;
  mergePreview: DuplicateMergePreviewSummary;
  deleteImagesOnGas: boolean;
  isMerging: boolean;
  mergeSuccessMessage: string | null;
  mergeError: string | null;
  onDismissMergeError: () => void;
  onToggleGroupIncluded: (groupId: string) => void;
  onSurvivorChange: (groupId: string, newSurvivorId: string) => void;
  onChangeDeleteImagesOnGas: (checked: boolean) => void;
  onExecuteMerge: () => void;
  onNextStep: () => void;
}

/**
 * ワードローブフル見直し Step 1: 重複写真・二重登録の検出と統合 UI。
 */
export const RebuildDuplicateStep: React.FC<RebuildDuplicateStepProps> = ({
  items,
  duplicateGroups,
  isDetectingDuplicates,
  mergeSelections,
  mergePreview,
  deleteImagesOnGas,
  isMerging,
  mergeSuccessMessage,
  mergeError,
  onDismissMergeError,
  onToggleGroupIncluded,
  onSurvivorChange,
  onChangeDeleteImagesOnGas,
  onExecuteMerge,
  onNextStep,
}) => {
  return (
    <div className="space-y-6">
      <div className="bg-blue-950/40 border border-blue-800/60 rounded-xl p-4 text-sm text-blue-100 space-y-1">
        <div className="font-bold flex items-center gap-1.5">
          <Info className="w-4 h-4 text-blue-400 shrink-0" />
          同一写真・重複登録の検出と統合
        </div>
        <p className="text-xs text-blue-200/90 leading-relaxed">
          同じ写真を2回登録した二重登録を自動検出しました。残すIDを選択して統合できます。
          <br />
          <strong>【着用日の不変保証】</strong> 着用履歴の日付は一切変わらず、参照IDのみを残す服へ安全に差し替えます。
        </p>
      </div>

      {mergeSuccessMessage && (
        <div className="bg-emerald-950/60 border border-emerald-700/60 rounded-xl p-4 text-sm text-emerald-200 font-medium flex items-center gap-2">
          <Check className="w-5 h-5 text-emerald-400 shrink-0" />
          <span>{mergeSuccessMessage}</span>
        </div>
      )}

      {mergeError && (
        <div
          role="alert"
          className="bg-rose-950/60 border border-rose-700/70 rounded-xl p-3.5 text-xs sm:text-sm text-rose-200 flex items-start justify-between gap-2"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{mergeError}</span>
          </div>
          <button
            type="button"
            onClick={onDismissMergeError}
            className="min-w-[44px] min-h-[44px] -my-2 -mr-2 flex items-center justify-center rounded-lg text-rose-300 hover:text-white hover:bg-rose-900/50 transition-colors shrink-0"
            aria-label="エラーを閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {isDetectingDuplicates ? (
        <div className="text-center py-12 text-slate-400 space-y-2">
          <RefreshCw className="w-8 h-8 animate-spin mx-auto text-indigo-400" />
          <p className="text-sm">服の写真ハッシュ（SHA-256 / dHash）を照合中...</p>
        </div>
      ) : duplicateGroups.length === 0 ? (
        <div className="text-center py-12 border border-dashed border-slate-700 rounded-2xl bg-slate-800/40 space-y-3">
          <ShieldCheck className="w-10 h-10 text-emerald-400 mx-auto" />
          <div className="text-sm font-bold text-slate-100">重複は検出されませんでした</div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            現在登録されている全{items.length}着に写真の二重登録はありません。次のステップへ進んでください。
          </p>
          <button
            type="button"
            onClick={onNextStep}
            className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-500 transition-colors shadow-xs min-h-[44px]"
          >
            <span>Step 2: 写真シート＆分析へ進む</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="text-sm font-bold text-slate-100 flex items-center justify-between gap-2 flex-wrap">
            <span>検出された重複グループ（全{duplicateGroups.length}組）</span>
            <span className="text-xs text-slate-400 font-normal">
              残す服をラジオボタンで選択してください
            </span>
          </div>

          <div className="space-y-4">
            {duplicateGroups.map((group) => {
              const sel = mergeSelections[group.groupId];
              const isIncluded = sel?.included ?? true;
              const survivorId = sel?.survivorId || group.defaultSurvivorId;

              return (
                <div
                  key={group.groupId}
                  className={`border rounded-xl p-4 transition-all ${
                    isIncluded
                      ? 'border-indigo-500/60 bg-slate-800/80 shadow-xs'
                      : 'border-slate-700/60 bg-slate-800/30 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-700/70">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-sm text-slate-100 min-h-[44px]">
                      <input
                        type="checkbox"
                        checked={isIncluded}
                        onChange={() => onToggleGroupIncluded(group.groupId)}
                        className="w-4 h-4 text-indigo-500 rounded-sm accent-indigo-500"
                      />
                      <span>グループ: {group.itemIds.join(', ')}</span>
                    </label>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-slate-900 text-slate-300 border border-slate-700">
                      {group.similarityDetail}
                    </span>
                  </div>

                  {/* グループ内の服カード一覧 */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                    {group.itemIds.map((itemId) => {
                      const item = items.find((it) => it.id === itemId);
                      const isSurvivor = survivorId === itemId;

                      return (
                        <label
                          key={itemId}
                          className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-all min-h-[44px] ${
                            isSurvivor
                              ? 'border-indigo-500 bg-indigo-950/50 ring-1 ring-indigo-500'
                              : 'border-slate-700 bg-slate-900/70 hover:border-slate-600'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`survivor_${group.groupId}`}
                            checked={isSurvivor}
                            onChange={() => onSurvivorChange(group.groupId, itemId)}
                            className="w-4 h-4 text-indigo-500 accent-indigo-500"
                          />
                          <div className="w-14 h-[72px] shrink-0 rounded-sm overflow-hidden bg-slate-950 border border-slate-700">
                            <ItemImage
                              item={
                                item || {
                                  id: itemId,
                                  category: group.category,
                                  name: itemId,
                                  imageUrl: '',
                                  seasonSleeve: '通年',
                                  dressScore: 3,
                                  comfortScore: 3,
                                  officeRecommendIds: [],
                                  remoteRecommendIds: [],
                                  ngIds: [],
                                  ngReason: '',
                                  notes: '',
                                }
                              }
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="flex-1 min-w-0 text-left">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-sm text-white">[{itemId}]</span>
                              {isSurvivor ? (
                                <span className="text-[10px] px-1.5 py-0.5 bg-indigo-600 text-white rounded-sm font-bold">
                                  残す（主）
                                </span>
                              ) : (
                                <span className="text-[10px] px-1.5 py-0.5 bg-slate-700 text-slate-200 rounded-sm">
                                  統合・削除
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-200 truncate mt-0.5">
                              {item?.name || '名称未設定'}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              色: {item?.color || '未確定'} / 季節: {item?.seasonSleeve || '通年'}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 影響プレビューと実行オプション */}
          <div className="bg-slate-800/70 border border-slate-700 rounded-xl p-4 space-y-3">
            <div className="font-bold text-xs text-slate-200">マージ実行プレビュー</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-700/80">
                <div className="text-slate-400">整理される服</div>
                <div className="text-base font-bold text-amber-400">
                  {mergePreview.totalRemovedCount} 着
                </div>
              </div>
              <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-700/80">
                <div className="text-slate-400">ID置換される着用履歴</div>
                <div className="text-base font-bold text-indigo-400">
                  {mergePreview.affectedWearRecordsCount} 件
                </div>
              </div>
              <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-700/80">
                <div className="text-slate-400">統合される奥様NG</div>
                <div className="text-base font-bold text-slate-200">
                  {mergePreview.affectedWifeNgCount} 件
                </div>
              </div>
              <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-700/80">
                <div className="text-slate-400">統合後の総着数</div>
                <div className="text-base font-bold text-emerald-400">
                  {mergePreview.itemsAfterCount} 着
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer pt-2 text-xs text-slate-300 min-h-[44px]">
              <input
                type="checkbox"
                checked={deleteImagesOnGas}
                onChange={(e) => onChangeDeleteImagesOnGas(e.target.checked)}
                className="w-4 h-4 text-indigo-500 rounded-sm accent-indigo-500"
              />
              <span>Google ドライブ上の不要写真もゴミ箱へ移動する（推奨）</span>
            </label>

            <div className="pt-2 flex flex-col sm:flex-row gap-2 justify-end">
              <button
                type="button"
                onClick={onExecuteMerge}
                disabled={isMerging || mergePreview.totalRemovedCount === 0}
                className="px-5 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-500 disabled:opacity-50 transition-colors shadow-xs flex items-center justify-center gap-2 min-h-[44px]"
              >
                {isMerging ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    統合処理中...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    選択した重複を統合・整理する
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onNextStep}
                className="px-4 py-2.5 bg-slate-800 border border-slate-600 text-slate-200 rounded-xl text-sm font-bold hover:bg-slate-700 transition-colors flex items-center justify-center gap-1.5 min-h-[44px]"
              >
                Step 2 へ進む
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
