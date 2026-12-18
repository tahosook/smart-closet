import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  Download,
  FileText,
  Info,
  Layers,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type { RebuildMode } from '../types/closet';
import type { CopyFeedbackStatus } from '../utils/clipboard';
import { downloadBlobAsFile, type RebuildContactSheetResult } from '../utils/imageProcessor';

export interface RebuildPromptInputStepProps {
  rebuildMode: RebuildMode;
  itemsCount: number;
  contactSheets: RebuildContactSheetResult[];
  isGeneratingSheets: boolean;
  contactSheetError: string | null;
  generatedPrompt: string;
  copyStatus: CopyFeedbackStatus;
  rebuildJsonInput: string;
  selectedFileName: string | null;
  parseError: string | null;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onGenerateContactSheets: () => void;
  onDismissContactSheetError: () => void;
  onCopyPrompt: () => void;
  onChangeJsonInput: (value: string) => void;
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onParseRebuildJson: () => void;
}

/**
 * ワードローブ全体見直し（クイック Step 1 / フル Step 2）:
 * コンタクトシート生成（フルのみ）・Gemini プロンプトコピー・回答 JSON 取り込み UI。
 */
export const RebuildPromptInputStep: React.FC<RebuildPromptInputStepProps> = ({
  rebuildMode,
  itemsCount,
  contactSheets,
  isGeneratingSheets,
  contactSheetError,
  generatedPrompt,
  copyStatus,
  rebuildJsonInput,
  selectedFileName,
  parseError,
  fileInputRef,
  onGenerateContactSheets,
  onDismissContactSheetError,
  onCopyPrompt,
  onChangeJsonInput,
  onFileSelect,
  onParseRebuildJson,
}) => {
  return (
    <div className="space-y-6">
      {rebuildMode === 'quick' ? (
        <div className="bg-amber-950/35 border border-amber-700/60 rounded-xl p-4 text-sm text-amber-100 space-y-1">
          <div className="font-bold flex items-center gap-1.5 text-amber-200">
            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
            クイック見直しの安心保護
          </div>
          <p className="text-xs text-amber-200/90 leading-relaxed">
            写真の再アップロードは不要です。登録済みの情報（名前・確定色・季節袖丈・メモ）をもとに、現在のルールで<strong>相性（出社/NG）</strong>と<strong>羽織り分類</strong>のみを再判定します。
            <br />
            <strong>服の名前・確定色・実寸・着用履歴・片付け状態・奥様NGは一切変更されません。</strong>
          </p>
        </div>
      ) : (
        <div className="bg-indigo-950/40 border border-indigo-700/60 rounded-xl p-4 text-sm text-indigo-100 space-y-1">
          <div className="font-bold flex items-center gap-1.5 text-indigo-200">
            <Info className="w-4 h-4 text-indigo-400 shrink-0" />
            写真コンタクトシート生成とGemini相談手順
          </div>
          <p className="text-xs text-indigo-200/90 leading-relaxed">
            ワードローブ全{itemsCount}着の写真をIDラベル付きの「コンタクトシート画像」（1枚最大12着）として自動合成します。
            シート画像をダウンロードし、プロンプトと一緒に Gemini（Google AI Pro）へ提出してください。
          </p>
        </div>
      )}

      {/* フルモードのみ: コンタクトシート生成エリア */}
      {rebuildMode === 'full' && (
        <div className="border border-slate-700/80 rounded-xl p-4 bg-slate-800/70 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-sm text-slate-100">
                1. 写真コンタクトシートの作成
              </h3>
              <p className="text-xs text-slate-400">
                全{itemsCount}着 / 1シート最大12着（計{Math.ceil(itemsCount / 12)}枚）
              </p>
            </div>
            <button
              type="button"
              onClick={onGenerateContactSheets}
              disabled={isGeneratingSheets}
              className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-500 disabled:opacity-50 transition-colors shadow-xs flex items-center justify-center gap-1.5 min-h-[44px]"
            >
              {isGeneratingSheets ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  シート合成中...
                </>
              ) : (
                <>
                  <Layers className="w-4 h-4" />
                  コンタクトシートを生成する
                </>
              )}
            </button>
          </div>

          {contactSheetError && (
            <div
              role="alert"
              className="bg-rose-950/60 border border-rose-700/70 rounded-lg p-3 text-xs text-rose-200 flex items-start justify-between gap-2"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{contactSheetError}</span>
              </div>
              <button
                type="button"
                onClick={onDismissContactSheetError}
                className="min-w-[44px] min-h-[44px] -my-2 -mr-2 flex items-center justify-center rounded-lg text-rose-300 hover:text-white hover:bg-rose-900/50 transition-colors shrink-0"
                aria-label="エラーを閉じる"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {contactSheets.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              {contactSheets.map((sheet) => (
                <div
                  key={sheet.sheetIndex}
                  className="border border-slate-700 rounded-lg p-2 bg-slate-900/80 flex flex-col items-center space-y-2"
                >
                  <img
                    src={sheet.dataUrl}
                    alt={`Sheet ${sheet.sheetIndex}`}
                    className="w-full aspect-[3/4] object-contain rounded-sm bg-slate-950 border border-slate-800"
                  />
                  <div className="text-[11px] font-bold text-slate-200">
                    シート {sheet.sheetIndex} / {sheet.totalSheets}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadBlobAsFile(
                        sheet.blob,
                        `smart-closet-contact-sheet-${sheet.sheetIndex}.jpg`
                      )
                    }
                    className="w-full py-2 px-2 bg-slate-800 border border-slate-600 text-slate-200 rounded-sm text-xs font-medium hover:bg-slate-700 flex items-center justify-center gap-1 min-h-[44px]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    保存
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Geminiプロンプトコピーエリア */}
      <div className="border border-slate-700/80 rounded-xl p-4 bg-slate-800/70 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="font-bold text-sm text-slate-100">
            {rebuildMode === 'quick'
              ? '1. Gemini用プロンプト（相性・羽織り再判定用）'
              : '2. Gemini用プロンプト（確定13色パレット・判定アンカー準拠）'}
          </h3>
          <button
            type="button"
            onClick={onCopyPrompt}
            className={`px-3 py-2 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 min-h-[44px] border ${
              copyStatus === 'success'
                ? 'bg-emerald-950/70 border-emerald-600/60 text-emerald-300'
                : copyStatus === 'error'
                  ? 'bg-rose-950/70 border-rose-600/60 text-rose-300'
                  : 'bg-slate-700 hover:bg-slate-600 border-slate-600 text-slate-100'
            }`}
          >
            {copyStatus === 'success' ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" />
                コピー完了!
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                プロンプトをコピー
              </>
            )}
          </button>
        </div>

        <div className="relative">
          <textarea
            readOnly
            value={generatedPrompt}
            rows={6}
            className="w-full text-xs font-mono bg-slate-950 p-3 rounded-lg border border-slate-700 text-slate-200 resize-none outline-hidden focus:ring-1 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* 回答JSON取り込みエリア */}
      <div className="border border-slate-700/80 rounded-xl p-4 bg-slate-800/70 space-y-4">
        <div>
          <h3 className="font-bold text-sm text-slate-100">
            {rebuildMode === 'quick' ? '2. Geminiの回答JSONを取り込み' : '3. Geminiの回答JSONを取り込み'}
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Geminiから返信された JSON（```json ... ``` を含む全文でも可）をファイルまたは貼り付けで取り込んでください。全着分の長文JSONはファイル選択が確実です。
          </p>
        </div>

        {/* ファイル選択入り口 */}
        <div className="bg-slate-900/70 border border-slate-700 rounded-xl p-3.5 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <div className="font-bold text-xs text-slate-100 flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-indigo-400" />
                ファイルから取り込む（長文推奨）
              </div>
              <div className="text-[11px] text-slate-400">
                .json または .txt ファイルを選択すると、自動で検証して差分プレビューへ進みます
              </div>
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.txt,application/json,text/plain"
                onChange={onFileSelect}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full sm:w-auto px-4 py-2 bg-slate-800 border border-indigo-500/50 hover:border-indigo-400 text-indigo-300 hover:text-indigo-200 rounded-lg text-xs font-bold transition-colors shadow-xs flex items-center justify-center gap-1.5 min-h-[44px]"
              >
                <FileText className="w-4 h-4" />
                ファイルを選択
              </button>
            </div>
          </div>
          {selectedFileName && (
            <div className="text-[11px] text-indigo-300 font-medium flex items-center gap-1 pt-0.5">
              <Check className="w-3.5 h-3.5" />
              読み込み済み: {selectedFileName}
            </div>
          )}
        </div>

        {/* テキスト貼り付けエリア */}
        <div className="space-y-2">
          <div className="font-bold text-xs text-slate-200">
            またはテキストを直接貼り付け
          </div>
          <textarea
            value={rebuildJsonInput}
            onChange={(e) => onChangeJsonInput(e.target.value)}
            placeholder={
              rebuildMode === 'quick'
                ? `{\n  "rebuildItems": [\n    {\n      "id": "S1",\n      "officeRecommendIds": ["P1", "P2"],\n      "ngIds": ["P3"],\n      "ngReason": "...",\n      "isOuterwear": false\n    }\n  ]\n}`
                : `{\n  "rebuildItems": [\n    { "id": "S1", "name": "...", "color": "濃紺", ... }\n  ]\n}`
            }
            rows={6}
            className="w-full text-xs font-mono p-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 placeholder:text-slate-500 outline-hidden focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {parseError && (
          <div
            role="alert"
            className="p-3 bg-rose-950/60 border border-rose-700/70 rounded-lg text-xs text-rose-200 flex items-start gap-2 whitespace-pre-line"
          >
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>{parseError}</div>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onParseRebuildJson}
            disabled={!rebuildJsonInput.trim()}
            className="px-6 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-500 disabled:opacity-50 transition-colors shadow-xs flex items-center gap-2 min-h-[44px]"
          >
            <span>JSONを検証して差分プレビューへ進む</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
