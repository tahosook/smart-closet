import React from 'react';
import {
  AlertCircle,
  Check,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  RebuildFieldKey,
  RebuildFieldSelection,
  RebuildItemDiff,
  RebuildMode,
} from '../types/closet';
import { formatGarmentMeasurements } from '../utils/garmentColors';

export interface RebuildDiffStepProps {
  rebuildMode: RebuildMode;
  rebuildDiffs: RebuildItemDiff[];
  fieldSelections: Record<string, RebuildFieldSelection>;
  isApplyingRebuild: boolean;
  rebuildSuccessMessage: string | null;
  applyError: string | null;
  onDismissApplyError: () => void;
  onToggleField: (itemId: string, field: RebuildFieldKey) => void;
  onBatchSelectAll: (select: boolean, filterProtected?: boolean) => void;
  onBackToInputStep: () => void;
  onApplyRebuild: () => void;
  onClose: () => void;
}

/**
 * ワードローブ全体見直し（クイック Step 2 / フル Step 3）:
 * 差分比較、保護ロック（確定色・確定実寸）確認、および選択適用 UI。
 */
export const RebuildDiffStep: React.FC<RebuildDiffStepProps> = ({
  rebuildMode,
  rebuildDiffs,
  fieldSelections,
  isApplyingRebuild,
  rebuildSuccessMessage,
  applyError,
  onDismissApplyError,
  onToggleField,
  onBatchSelectAll,
  onBackToInputStep,
  onApplyRebuild,
  onClose,
}) => {
  if (rebuildSuccessMessage) {
    return (
      <div className="space-y-6">
        <div className="text-center py-10 px-4 border border-emerald-700/60 rounded-2xl bg-emerald-950/40 space-y-4">
          <div className="w-12 h-12 rounded-full bg-emerald-900/70 text-emerald-300 flex items-center justify-center mx-auto shadow-xs border border-emerald-700/60">
            <Check className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-bold text-emerald-100">
              {rebuildMode === 'quick' ? 'クイック見直しの適用が完了しました' : 'フル見直しの適用が完了しました'}
            </h3>
            <p className="text-xs sm:text-sm text-emerald-200 max-w-lg mx-auto leading-relaxed">
              {rebuildSuccessMessage}
            </p>
          </div>
          <div className="pt-2 flex flex-col sm:flex-row gap-2.5 justify-center">
            <button
              type="button"
              onClick={onBackToInputStep}
              className="px-4 py-2.5 bg-slate-800 border border-slate-600 text-slate-200 rounded-xl text-sm font-bold hover:bg-slate-700 transition-colors min-h-[44px]"
            >
              {rebuildMode === 'quick' ? 'Step 1 に戻る' : 'Step 2 に戻る'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2.5 bg-emerald-600 text-white rounded-xl text-sm font-bold hover:bg-emerald-500 transition-colors shadow-xs flex items-center justify-center gap-2 min-h-[44px]"
            >
              <Check className="w-4 h-4" />
              完了して閉じる
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-4 text-sm text-slate-100 space-y-1">
        <div className="font-bold flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0" />
          {rebuildMode === 'quick'
            ? 'クイック見直し結果の差分比較と選択適用'
            : '再分析結果の差分比較と選択適用'}
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          {rebuildMode === 'quick' ? (
            <>
              変更点を確認して個別に適用できます。クイック見直しでは<strong>相性（出社/NG）</strong>と<strong>羽織り分類</strong>のみが更新対象です。確定色・実寸・着用履歴・奥様NG・片付け状態は保護されています。
            </>
          ) : (
            <>
              全上書きは行わず、変更点を確認して個別に適用できます。
              <strong>確定済みの色</strong>や<strong>実寸データ</strong>は意図しない上書きを防ぐため、デフォルトで保護（チェックOFF）されています。
            </>
          )}
        </p>
      </div>

      {applyError && (
        <div
          role="alert"
          className="bg-rose-950/60 border border-rose-700/70 rounded-xl p-3.5 text-xs sm:text-sm text-rose-200 flex items-start justify-between gap-2"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{applyError}</span>
          </div>
          <button
            type="button"
            onClick={onDismissApplyError}
            className="min-w-[44px] min-h-[44px] -my-2 -mr-2 flex items-center justify-center rounded-lg text-rose-300 hover:text-white hover:bg-rose-900/50 transition-colors shrink-0"
            aria-label="エラーを閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 一括操作バー */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-700">
        <div className="text-xs font-bold text-slate-200">
          差分対象: 全{rebuildDiffs.length}着中 {rebuildDiffs.filter((d) => d.changedFields.length > 0).length}着に変更あり
        </div>
        <div className="flex items-center flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => onBatchSelectAll(true, true)}
            className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-sm font-medium min-h-[44px] flex items-center justify-center"
          >
            安全デフォルト（保護維持）
          </button>
          <button
            type="button"
            onClick={() => onBatchSelectAll(true, false)}
            className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-sm font-medium min-h-[44px] flex items-center justify-center"
          >
            全項目を選択
          </button>
          <button
            type="button"
            onClick={() => onBatchSelectAll(false)}
            className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-sm font-medium min-h-[44px] flex items-center justify-center"
          >
            全解除
          </button>
        </div>
      </div>

      {/* 差分カードリスト */}
      <div className="space-y-4">
        {rebuildDiffs.map((diff) => {
          const selection = fieldSelections[diff.id] || diff.defaultSelection;
          const hasDiff = diff.changedFields.length > 0;

          return (
            <div
              key={diff.id}
              className={`border rounded-xl p-4 transition-all ${
                hasDiff ? 'border-slate-700 bg-slate-800/80 shadow-xs' : 'border-slate-800 bg-slate-900/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-700/70">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-sm text-white">[{diff.id}]</span>
                  <span className="text-xs text-slate-300 truncate max-w-[200px] sm:max-w-md">
                    {diff.before.name}
                  </span>
                </div>
                {hasDiff ? (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-950/70 text-amber-300 border border-amber-700/60 font-bold shrink-0">
                    {diff.changedFields.length}項目に変更
                  </span>
                ) : (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-900 text-slate-400 border border-slate-700 shrink-0">
                    変更なし
                  </span>
                )}
              </div>

              {hasDiff && (
                <div className="mt-3 space-y-2 text-xs">
                  {/* 1. 名前 */}
                  {diff.changedFields.includes('name') && (
                    <label className="flex items-start gap-2 p-2 rounded-sm bg-slate-900/70 hover:bg-slate-900 border border-slate-800/80 cursor-pointer min-h-[44px]">
                      <input
                        type="checkbox"
                        checked={selection.name}
                        onChange={() => onToggleField(diff.id, 'name')}
                        className="w-4 h-4 mt-0.5 text-indigo-500 rounded-sm accent-indigo-500"
                      />
                      <div className="flex-1">
                        <span className="font-bold text-slate-200">アイテム名:</span>
                        <div className="text-slate-400 line-through">{diff.before.name}</div>
                        <div className="text-emerald-300 font-medium">{diff.after.name}</div>
                      </div>
                    </label>
                  )}

                  {/* 2. 色（保護機能付き） */}
                  {diff.changedFields.includes('color') && (
                    <label className="flex items-start gap-2 p-2 rounded-sm bg-slate-900/70 hover:bg-slate-900 border border-slate-800/80 cursor-pointer min-h-[44px]">
                      <input
                        type="checkbox"
                        checked={selection.color}
                        onChange={() => onToggleField(diff.id, 'color')}
                        className="w-4 h-4 mt-0.5 text-indigo-500 rounded-sm accent-indigo-500"
                      />
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-200">確定色 (13色):</span>
                          {diff.isColorProtected && (
                            <span className="text-[10px] px-1.5 py-0.5 bg-blue-950/80 text-blue-300 border border-blue-700/60 rounded-sm font-medium">
                              確定色保護中
                            </span>
                          )}
                        </div>
                        <div className="text-slate-400 line-through">
                          {diff.before.color || '未確定'}
                        </div>
                        <div className="text-emerald-300 font-medium">{diff.after.color}</div>
                      </div>
                    </label>
                  )}

                  {/* 3. 季節・袖丈 */}
                  {diff.changedFields.includes('seasonSleeve') && (
                    <label className="flex items-start gap-2 p-2 rounded-sm bg-slate-900/70 hover:bg-slate-900 border border-slate-800/80 cursor-pointer min-h-[44px]">
                      <input
                        type="checkbox"
                        checked={selection.seasonSleeve}
                        onChange={() => onToggleField(diff.id, 'seasonSleeve')}
                        className="w-4 h-4 mt-0.5 text-indigo-500 rounded-sm accent-indigo-500"
                      />
                      <div className="flex-1">
                        <span className="font-bold text-slate-200">季節・袖丈:</span>
                        <div className="text-slate-400 line-through">{diff.before.seasonSleeve}</div>
                        <div className="text-emerald-300 font-medium">
                          {diff.after.seasonSleeve}
                        </div>
                      </div>
                    </label>
                  )}

                  {/* 4. スコア */}
                  {diff.changedFields.includes('scores') && (
                    <label className="flex items-start gap-2 p-2 rounded-sm bg-slate-900/70 hover:bg-slate-900 border border-slate-800/80 cursor-pointer min-h-[44px]">
                      <input
                        type="checkbox"
                        checked={selection.scores}
                        onChange={() => onToggleField(diff.id, 'scores')}
                        className="w-4 h-4 mt-0.5 text-indigo-500 rounded-sm accent-indigo-500"
                      />
                      <div className="flex-1">
                        <span className="font-bold text-slate-200">ドレス度 / 快適度:</span>
                        <div className="text-slate-400 line-through">
                          ドレス {diff.before.dressScore} / 快適 {diff.before.comfortScore}
                        </div>
                        <div className="text-emerald-300 font-medium">
                          ドレス {diff.after.dressScore} / 快適 {diff.after.comfortScore}
                        </div>
                      </div>
                    </label>
                  )}

                  {/* 4.5 実寸目安（保護機能付き） */}
                  {diff.changedFields.includes('measurements') && (
                    <label className="flex items-start gap-2 p-2 rounded-sm bg-slate-900/70 hover:bg-slate-900 border border-slate-800/80 cursor-pointer min-h-[44px]">
                      <input
                        type="checkbox"
                        checked={selection.measurements}
                        onChange={() => onToggleField(diff.id, 'measurements')}
                        className="w-4 h-4 mt-0.5 text-indigo-500 rounded-sm accent-indigo-500"
                      />
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-200">実寸目安:</span>
                          {diff.isMeasurementsProtected && (
                            <span className="text-[10px] px-1.5 py-0.5 bg-blue-950/80 text-blue-300 border border-blue-700/60 rounded-sm font-medium">
                              確定実寸保護中
                            </span>
                          )}
                        </div>
                        <div className="text-slate-400 line-through">
                          {formatGarmentMeasurements(diff.before.measurements, diff.category)}
                        </div>
                        <div className="text-emerald-300 font-medium">
                          {formatGarmentMeasurements(diff.after.measurements, diff.category)}
                        </div>
                      </div>
                    </label>
                  )}

                  {/* 5. 相性配列 */}
                  {diff.changedFields.includes('compatibility') && (
                    <label className="flex items-start gap-2 p-2 rounded-sm bg-slate-900/70 hover:bg-slate-900 border border-slate-800/80 cursor-pointer min-h-[44px]">
                      <input
                        type="checkbox"
                        checked={selection.compatibility}
                        onChange={() => onToggleField(diff.id, 'compatibility')}
                        className="w-4 h-4 mt-0.5 text-indigo-500 rounded-sm accent-indigo-500"
                      />
                      <div className="flex-1">
                        <span className="font-bold text-slate-200">相性・NG・理由:</span>
                        <div className="text-slate-400">
                          現行: 出社[{(diff.before.officeRecommendIds || []).join(',')}] / NG[
                          {(diff.before.ngIds || []).join(',')}]
                          {diff.before.ngReason ? ` (理由: ${diff.before.ngReason})` : ''}
                        </div>
                        <div className="text-emerald-300 font-medium">
                          新: 出社[{(diff.after.officeRecommendIds || []).join(',')}] / NG[
                          {(diff.after.ngIds || []).join(',')}]
                          {diff.after.ngReason ? ` (理由: ${diff.after.ngReason})` : ''}
                        </div>
                      </div>
                    </label>
                  )}

                  {/* 6. メモ */}
                  {diff.changedFields.includes('notes') && (
                    <label className="flex items-start gap-2 p-2 rounded-sm bg-slate-900/70 hover:bg-slate-900 border border-slate-800/80 cursor-pointer min-h-[44px]">
                      <input
                        type="checkbox"
                        checked={selection.notes}
                        onChange={() => onToggleField(diff.id, 'notes')}
                        className="w-4 h-4 mt-0.5 text-indigo-500 rounded-sm accent-indigo-500"
                      />
                      <div className="flex-1">
                        <span className="font-bold text-slate-200">メモ:</span>
                        <div className="text-slate-400 line-through">{diff.before.notes || 'なし'}</div>
                        <div className="text-emerald-300 font-medium">{diff.after.notes || 'なし'}</div>
                      </div>
                    </label>
                  )}

                  {/* 7. 羽織り分類 */}
                  {diff.changedFields.includes('isOuterwear') && (
                    <label className="flex items-start gap-2 p-2 rounded-sm bg-slate-900/70 hover:bg-slate-900 border border-slate-800/80 cursor-pointer min-h-[44px]">
                      <input
                        type="checkbox"
                        checked={selection.isOuterwear}
                        onChange={() => onToggleField(diff.id, 'isOuterwear')}
                        className="w-4 h-4 mt-0.5 text-indigo-500 rounded-sm accent-indigo-500"
                      />
                      <div className="flex-1">
                        <span className="font-bold text-slate-200">羽織り分類:</span>
                        <div className="text-slate-400 line-through">
                          {diff.before.isOuterwear ? '🧥 羽織り' : '👔 1枚もの'}
                        </div>
                        <div className="text-emerald-300 font-medium">
                          {diff.after.isOuterwear ? '🧥 羽織り' : '👔 1枚もの'}
                        </div>
                      </div>
                    </label>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 確定適用ボタン */}
      <div className="pt-4 border-t border-slate-700 flex flex-col sm:flex-row gap-2 justify-end">
        <button
          type="button"
          onClick={onBackToInputStep}
          className="px-4 py-2.5 bg-slate-800 border border-slate-600 text-slate-200 rounded-xl text-sm font-bold hover:bg-slate-700 transition-colors min-h-[44px]"
        >
          {rebuildMode === 'quick' ? 'Step 1 に戻る' : 'Step 2 に戻る'}
        </button>
        <button
          type="button"
          onClick={onApplyRebuild}
          disabled={isApplyingRebuild}
          className="px-6 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-500 disabled:opacity-50 transition-colors shadow-xs flex items-center justify-center gap-2 min-h-[44px]"
        >
          {isApplyingRebuild ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              適用中...
            </>
          ) : (
            <>
              <Check className="w-4 h-4" />
              選択した差分をワードローブへ適用する
            </>
          )}
        </button>
      </div>
    </div>
  );
};
