import React from 'react';
import { AlertCircle, Check, RefreshCw, Sliders } from 'lucide-react';
import type {
  BatchGarmentDraftItem,
  Category,
  GarmentMeasurements,
} from '../types/closet';
import { MAX_BATCH_GARMENTS } from '../utils/garmentRegistration';
import { GarmentDraftEditor } from './GarmentDraftEditor';

export interface EvaluatedBatchDraftEntry {
  draft: BatchGarmentDraftItem;
  assignedId?: string;
  isIncluded: boolean;
  isColorValid: boolean;
  validation: { valid: boolean; error?: string };
}

interface BatchGarmentConfirmationPanelProps {
  evaluatedEntries: EvaluatedBatchDraftEntry[];
  includedCount: number;
  previewDataUrl: string | null;
  batchNormalizedPreviews: (string | null)[];
  batchSmartCropFlags: boolean[];
  onToggleInclude: (idx: number, included: boolean) => void;
  onToggleSmartCrop: (idx: number, checked: boolean) => void;
  onSwitchCategory: (idx: number, targetCategory: Category) => void;
  onUpdateField: <K extends keyof BatchGarmentDraftItem>(
    idx: number,
    field: K,
    value: BatchGarmentDraftItem[K]
  ) => void;
  onUpdateMeasurement: (idx: number, key: keyof GarmentMeasurements, rawVal: string) => void;
  isApplyingBatch: boolean;
  onApplyBatch: () => void;
}

/**
 * Step 3 まとめ撮り確認・微修正パネル（useMemo 済み評価結果を描画）。
 */
export const BatchGarmentConfirmationPanel: React.FC<BatchGarmentConfirmationPanelProps> = ({
  evaluatedEntries,
  includedCount,
  previewDataUrl,
  batchNormalizedPreviews,
  batchSmartCropFlags,
  onToggleInclude,
  onToggleSmartCrop,
  onSwitchCategory,
  onUpdateField,
  onUpdateMeasurement,
  isApplyingBatch,
  onApplyBatch,
}) => {
  const totalCount = evaluatedEntries.length;

  return (
    <div className="p-4 bg-slate-900/95 border border-indigo-500/50 rounded-2xl space-y-4 shadow-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-indigo-400" />
            まとめ撮り確認パネル（全{totalCount}着）
          </span>
        </div>
        <span className="text-[11px] font-mono bg-indigo-950 text-indigo-300 border border-indigo-800 px-2 py-0.5 rounded-lg">
          {includedCount}着 登録対象 / {totalCount}着
        </span>
      </div>

      {totalCount > MAX_BATCH_GARMENTS && (
        <div className="p-2.5 bg-rose-950/80 border border-rose-800 rounded-xl text-xs text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
          <span>
            まとめ撮りの上限（最大{MAX_BATCH_GARMENTS}着）を超えています（現在{totalCount}着）。
            チェックを外して{MAX_BATCH_GARMENTS}着以下にするか、JSONを修正してください。
          </span>
        </div>
      )}

      <div className="p-2.5 bg-slate-950/80 border border-slate-800 rounded-xl text-xs text-slate-300 leading-relaxed">
        💡 AIが写真から検出した各着の切り抜き・種別・色・寸法です。問題なければそのまま最下部の<strong>［選択した{includedCount}着を一括マージ・保存］</strong>をタップするだけで登録完了します（微修正は任意です）。
      </div>

      <div className="space-y-4">
        {evaluatedEntries.map((entry, idx) => {
          const { draft, assignedId, isIncluded, isColorValid, validation } = entry;
          const shouldCrop = batchSmartCropFlags[idx] !== false;

          return (
            <div
              key={idx}
              className={`p-3.5 rounded-xl border transition-all space-y-3 ${
                !isIncluded
                  ? 'bg-slate-950/40 border-slate-800/60 opacity-60'
                  : 'bg-slate-950/90 border-slate-700/80 shadow-md'
              }`}
            >
              {/* Card Header: Checkbox + Assigned ID + Status Badge */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                <label className="min-h-[44px] flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isIncluded}
                    onChange={(e) => onToggleInclude(idx, e.target.checked)}
                    className="w-4 h-4 rounded-sm text-blue-600 focus:ring-3 focus:ring-blue-500 bg-slate-900 border-slate-700"
                  />
                  <span className="text-xs font-bold text-white">
                    この服を登録する（{idx + 1}着目）
                  </span>
                </label>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {isIncluded && assignedId ? (
                    <span className="text-xs font-mono font-bold bg-blue-950 text-blue-300 border border-blue-800 px-2 py-0.5 rounded-sm">
                      ID: {assignedId}
                    </span>
                  ) : (
                    <span className="text-xs font-mono text-slate-500 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded-sm">
                      （除外中）
                    </span>
                  )}

                  {isIncluded && (
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-sm font-bold ${
                        validation.valid
                          ? isColorValid
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                            : 'bg-amber-950 text-amber-300 border border-amber-800'
                          : 'bg-rose-950 text-rose-300 border border-rose-800'
                      }`}
                    >
                      {validation.valid
                        ? isColorValid
                          ? '✅ 検証OK'
                          : `⚠️ 色：未確定${draft.color ? `（目安：${draft.color}）` : ''}`
                        : `❌ ${validation.error}`}
                    </span>
                  )}
                </div>
              </div>

              {isIncluded && (
                <GarmentDraftEditor
                  variant="batch"
                  draft={draft}
                  targetId={assignedId || `${idx + 1}`}
                  previewDataUrl={previewDataUrl}
                  normalizedPreviewUrl={batchNormalizedPreviews[idx] ?? null}
                  applySmartCrop={shouldCrop}
                  onToggleSmartCrop={(checked) => onToggleSmartCrop(idx, checked)}
                  onSwitchCategory={(cat) => onSwitchCategory(idx, cat)}
                  onUpdateField={(field, val) => onUpdateField(idx, field, val)}
                  onUpdateMeasurement={(key, rawVal) => onUpdateMeasurement(idx, key, rawVal)}
                />
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onApplyBatch}
        disabled={isApplyingBatch || includedCount === 0 || totalCount > MAX_BATCH_GARMENTS}
        className="w-full min-h-[44px] py-3 px-4 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 text-white shadow-lg shadow-emerald-900/40 flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
      >
        {isApplyingBatch ? (
          <>
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>一括マージ・保存中...</span>
          </>
        ) : (
          <>
            <Check className="w-4 h-4" />
            <span>💾 選択した{includedCount}着を一括マージ・保存</span>
          </>
        )}
      </button>
    </div>
  );
};
