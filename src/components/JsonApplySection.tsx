import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  RefreshCw,
  Sliders,
} from 'lucide-react';
import type {
  BatchGarmentDraftItem,
  Category,
  ClosetItem,
  FailedDriveUploadItem,
  GarmentCropBox,
  GarmentMeasurements,
} from '../types/closet';
import { GarmentDraftEditor } from './GarmentDraftEditor';
import {
  BatchGarmentConfirmationPanel,
  type EvaluatedBatchDraftEntry,
} from './BatchGarmentConfirmationPanel';
import { FailedDriveUploadBanner } from './FailedDriveUploadBanner';

interface JsonApplySectionProps {
  registrationMode: 'single' | 'batch';
  nextShirtId: string;
  nextPantsId: string;
  jsonInput: string;
  onChangeJsonInput: (val: string) => void;
  jsonParseWarning: string | null;
  draftEditItem: Partial<ClosetItem> | null;
  draftCropBox: GarmentCropBox | null;
  previewDataUrl: string | null;
  normalizedPreviewUrl: string | null;
  applySmartCrop: boolean;
  onToggleSmartCrop: (checked: boolean) => void;
  onSwitchSingleCategory: (cat: Category) => void;
  onUpdateSingleField: <K extends keyof BatchGarmentDraftItem>(
    field: K,
    value: BatchGarmentDraftItem[K]
  ) => void;
  onUpdateSingleMeasurement: (key: keyof GarmentMeasurements, rawVal: string) => void;
  isCategorySwitched: boolean;
  isApplyingSingle: boolean;
  onApplySingle: () => void;
  draftBatchGarments: BatchGarmentDraftItem[] | null;
  batchEvaluatedEntries: EvaluatedBatchDraftEntry[];
  batchIncludedCount: number;
  batchNormalizedPreviews: (string | null)[];
  batchSmartCropFlags: boolean[];
  onToggleBatchInclude: (idx: number, included: boolean) => void;
  onToggleBatchSmartCrop: (idx: number, checked: boolean) => void;
  onSwitchBatchCategory: (idx: number, targetCategory: Category) => void;
  onUpdateBatchField: <K extends keyof BatchGarmentDraftItem>(
    idx: number,
    field: K,
    value: BatchGarmentDraftItem[K]
  ) => void;
  onUpdateBatchMeasurement: (
    idx: number,
    key: keyof GarmentMeasurements,
    rawVal: string
  ) => void;
  isApplyingBatch: boolean;
  onApplyBatch: () => void;
  failedDriveUploads: FailedDriveUploadItem[];
  isRetryingDriveUploads: boolean;
  onRetryDriveUploads: () => void;
  importStatus: { type: 'success' | 'error'; message: string } | null;
}

/**
 * Step 3: AI が出力した JSON 貼り付け・単一/まとめ撮り確認パネル・適用セクション。
 */
export const JsonApplySection: React.FC<JsonApplySectionProps> = ({
  registrationMode,
  nextShirtId,
  nextPantsId,
  jsonInput,
  onChangeJsonInput,
  jsonParseWarning,
  draftEditItem,
  draftCropBox,
  previewDataUrl,
  normalizedPreviewUrl,
  applySmartCrop,
  onToggleSmartCrop,
  onSwitchSingleCategory,
  onUpdateSingleField,
  onUpdateSingleMeasurement,
  isCategorySwitched,
  isApplyingSingle,
  onApplySingle,
  draftBatchGarments,
  batchEvaluatedEntries,
  batchIncludedCount,
  batchNormalizedPreviews,
  batchSmartCropFlags,
  onToggleBatchInclude,
  onToggleBatchSmartCrop,
  onSwitchBatchCategory,
  onUpdateBatchField,
  onUpdateBatchMeasurement,
  isApplyingBatch,
  onApplyBatch,
  failedDriveUploads,
  isRetryingDriveUploads,
  onRetryDriveUploads,
  importStatus,
}) => {
  return (
    <section className="bg-slate-800/80 border border-slate-700/70 rounded-2xl p-4 space-y-4">
      <div className="flex items-center gap-2">
        <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center">
          3
        </span>
        <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
          <ArrowRight className="w-4 h-4 text-emerald-400" />
          AIが出力したJSONを貼り付けて適用
        </h3>
      </div>

      <p className="text-xs text-slate-300 leading-relaxed pl-8">
        Geminiから出力された【1着分のJSON】（またはまとめ撮り一括登録JSON）を貼り付けると、下に確認・微修正パネルが表示されます。
      </p>

      <div className="pl-8 space-y-3">
        <textarea
          value={jsonInput}
          onChange={(e) => onChangeJsonInput(e.target.value)}
          placeholder={
            registrationMode === 'batch'
              ? `{\n  "garments": [\n    {\n      "category": "shirt",\n      "name": "...",\n      "color": "濃紺",\n      "cropBox": { ... },\n      ...\n    }\n  ]\n}`
              : `{\n  "id": "${nextShirtId} または ${nextPantsId}",\n  "category": "shirt または pants",\n  "color": "濃紺",\n  "name": "...",\n  "measurements": { ... },\n  "cropBox": { ... },\n  ...\n}`
          }
          rows={5}
          className="w-full p-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-slate-200 placeholder-slate-600 focus:outline-none focus:border-blue-500"
        />

        {jsonParseWarning && (
          <div className="p-2.5 bg-rose-950/70 border border-rose-800/80 rounded-xl flex items-start gap-2 text-xs text-rose-300">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-400 mt-0.5" />
            <span className="leading-relaxed">{jsonParseWarning}</span>
          </div>
        )}

        {/* Single Confirmation Panel */}
        {draftEditItem && (
          <div className="p-4 bg-slate-900/95 border border-indigo-500/50 rounded-2xl space-y-4 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-indigo-400" />
                  取り込み内容の確認・微修正 (ID: {draftEditItem.id})
                </span>
              </div>
              <span className="text-[11px] font-mono bg-indigo-950 text-indigo-300 border border-indigo-800 px-2 py-0.5 rounded-lg">
                {draftEditItem.category === 'shirt' ? 'シャツ' : 'パンツ'}
              </span>
            </div>

            <GarmentDraftEditor
              variant="single"
              draft={draftEditItem}
              cropBox={draftCropBox}
              previewDataUrl={previewDataUrl}
              normalizedPreviewUrl={normalizedPreviewUrl}
              applySmartCrop={applySmartCrop}
              onToggleSmartCrop={onToggleSmartCrop}
              onSwitchCategory={onSwitchSingleCategory}
              onUpdateField={onUpdateSingleField}
              onUpdateMeasurement={onUpdateSingleMeasurement}
              shirtLabel={`シャツ (${nextShirtId})`}
              pantsLabel={`パンツ (${nextPantsId})`}
              showCategorySwitchedNotice={isCategorySwitched}
            />
          </div>
        )}

        {/* Batch Confirmation Panel */}
        {draftBatchGarments && draftBatchGarments.length > 0 && (
          <BatchGarmentConfirmationPanel
            evaluatedEntries={batchEvaluatedEntries}
            includedCount={batchIncludedCount}
            previewDataUrl={previewDataUrl}
            batchNormalizedPreviews={batchNormalizedPreviews}
            batchSmartCropFlags={batchSmartCropFlags}
            onToggleInclude={onToggleBatchInclude}
            onToggleSmartCrop={onToggleBatchSmartCrop}
            onSwitchCategory={onSwitchBatchCategory}
            onUpdateField={onUpdateBatchField}
            onUpdateMeasurement={onUpdateBatchMeasurement}
            isApplyingBatch={isApplyingBatch}
            onApplyBatch={onApplyBatch}
          />
        )}

        <FailedDriveUploadBanner
          failedUploads={failedDriveUploads}
          isRetrying={isRetryingDriveUploads}
          onRetry={onRetryDriveUploads}
        />

        {importStatus && (
          <div
            className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
              importStatus.type === 'success'
                ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-800'
                : 'bg-rose-950/80 text-rose-300 border border-rose-800'
            }`}
          >
            {importStatus.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
            )}
            <span>{importStatus.message}</span>
          </div>
        )}

        {!draftBatchGarments && (
          <button
            onClick={onApplySingle}
            disabled={isApplyingSingle}
            className="w-full min-h-[44px] py-3 px-4 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 text-white shadow-lg shadow-emerald-900/40 flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
          >
            {isApplyingSingle ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>適用・保存中...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>💾 JSONを適用して自動マージ・保存</span>
              </>
            )}
          </button>
        )}
      </div>
    </section>
  );
};
