import React from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  RefreshCw,
  X,
} from 'lucide-react';
import type { FailedDriveUploadItem } from '../types/closet';
import { FailedDriveUploadBanner } from './FailedDriveUploadBanner';

interface PhotoDraftSectionProps {
  registrationMode: 'single' | 'batch';
  onModeSwitch: (targetMode: 'single' | 'batch') => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  isProcessingImage: boolean;
  previewDataUrl: string | null;
  onClearPhoto: () => void;
  isDraftRestored: boolean;
  imageUploadStatus: {
    type: 'idle' | 'uploading' | 'success' | 'error';
    text: string;
  };
  nextShirtId: string;
  nextPantsId: string;
  failedDriveUploads: FailedDriveUploadItem[];
  isRetryingDriveUploads: boolean;
  onRetryDriveUploads: () => void;
}

/**
 * Step 1: 服の写真選択・登録モード切替・専用下書き保存＆復元・Drive再試行セクション。
 */
export const PhotoDraftSection: React.FC<PhotoDraftSectionProps> = ({
  registrationMode,
  onModeSwitch,
  fileInputRef,
  onFileSelect,
  isProcessingImage,
  previewDataUrl,
  onClearPhoto,
  isDraftRestored,
  imageUploadStatus,
  nextShirtId,
  nextPantsId,
  failedDriveUploads,
  isRetryingDriveUploads,
  onRetryDriveUploads,
}) => {
  return (
    <section className="bg-slate-800/80 border border-slate-700/70 rounded-2xl p-4 space-y-3">
      <div className="flex items-center gap-2">
        <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center">
          1
        </span>
        <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
          <Camera className="w-4 h-4 text-sky-400" />
          服の写真を選択（自動下書き保存）
        </h3>
      </div>

      {/* Registration Mode Switcher */}
      <div className="pl-8">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onModeSwitch('single')}
            className={`min-h-[44px] py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition-all ${
              registrationMode === 'single'
                ? 'bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-950 ring-1 ring-blue-400'
                : 'bg-slate-900/60 text-slate-400 border-slate-700 hover:text-white'
            }`}
          >
            <span>👕 1着ずつ登録（通常）</span>
          </button>
          <button
            type="button"
            onClick={() => onModeSwitch('batch')}
            className={`min-h-[44px] py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition-all ${
              registrationMode === 'batch'
                ? 'bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-950 ring-1 ring-blue-400'
                : 'bg-slate-900/60 text-slate-400 border-slate-700 hover:text-white'
            }`}
          >
            <span>🧥 まとめ撮り一括登録（最大3着）</span>
          </button>
        </div>
      </div>

      {/* Dynamic A4 Paper & Photography Guide Banner */}
      <div className="pl-8">
        {registrationMode === 'single' ? (
          <div className="p-2.5 bg-blue-950/40 border border-blue-800/40 rounded-xl text-xs text-blue-300 leading-relaxed">
            💡 服の隣に <strong>A4の白い紙（210×297mm）</strong> を置いて撮影すると、AIがA4用紙を参照して色判定（色かぶり考慮）・実寸（cm）推定・服だけの自動切り抜き（3:4配置）を行います。
          </div>
        ) : (
          <div className="p-2.5 bg-blue-950/40 border border-blue-800/40 rounded-xl text-xs text-blue-300 leading-relaxed">
            💡 <strong>服同士を重ねず、少し間を空けて並べ</strong>、その隣に <strong>A4の白い紙（210×297mm）を1枚</strong> 置いて撮影してください（推奨2〜3着・最大3着）。AIがA4用紙を全着共通の基準として色判定（色かぶり考慮）・実寸（cm）推定・着ごとの自動切り抜き（3:4配置）を行います。
          </div>
        )}
      </div>

      <p className="text-xs text-slate-300 leading-relaxed pl-8">
        スマホの写真を選択またはカメラ撮影します。写真はアプリ内の専用下書き枠に自動保存されるため、Gemini アプリに切り替えて戻っても消えません。
      </p>

      <div className="pl-8 space-y-3">
        <input
          type="file"
          ref={fileInputRef}
          onChange={onFileSelect}
          accept="image/*"
          className="hidden"
        />

        <div className="flex flex-wrap gap-2.5 items-center">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessingImage}
            className="min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 disabled:bg-slate-700 text-white shadow-lg shadow-sky-900/40 flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
          >
            {isProcessingImage ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>画像を処理中...</span>
              </>
            ) : (
              <>
                <Camera className="w-4 h-4" />
                <span>{previewDataUrl ? '📷 写真を変更する' : '📷 写真を選択 / 撮影する'}</span>
              </>
            )}
          </button>

          {previewDataUrl && (
            <button
              type="button"
              onClick={onClearPhoto}
              className="min-h-[44px] py-2.5 px-3 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-rose-950/60 text-slate-300 hover:text-rose-300 border border-slate-700 hover:border-rose-800/60 flex items-center justify-center gap-1.5 transition-all"
            >
              <X className="w-4 h-4 text-rose-400" />
              <span>写真を取り消す</span>
            </button>
          )}
        </div>

        {previewDataUrl && (
          <div className="p-3 bg-slate-900/80 rounded-xl border border-slate-700/60 flex items-center gap-3">
            <div className="w-16 h-20 rounded-lg overflow-hidden bg-slate-950 flex-shrink-0 border border-slate-700">
              <img
                src={previewDataUrl}
                alt="下書き写真"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-white">下書き写真</span>
                <span className="text-[10px] bg-sky-950 text-sky-300 border border-sky-800 px-1.5 py-0.5 rounded font-bold">
                  下書き1枠保存中
                </span>
                {isDraftRestored && (
                  <span className="text-[10px] bg-emerald-950 text-emerald-300 border border-emerald-800 px-1.5 py-0.5 rounded font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    自動復元済
                  </span>
                )}
              </div>
              {imageUploadStatus.text ? (
                <p
                  className={`text-[11px] leading-relaxed flex items-center gap-1 ${
                    imageUploadStatus.type === 'success'
                      ? 'text-emerald-300'
                      : imageUploadStatus.type === 'error'
                      ? 'text-amber-300'
                      : 'text-sky-300'
                  }`}
                >
                  {imageUploadStatus.type === 'uploading' && (
                    <RefreshCw className="w-3 h-3 animate-spin flex-shrink-0" />
                  )}
                  {imageUploadStatus.type === 'success' && (
                    <CheckCircle2 className="w-3 h-3 flex-shrink-0 text-emerald-400" />
                  )}
                  {imageUploadStatus.type === 'error' && (
                    <AlertCircle className="w-3 h-3 flex-shrink-0 text-amber-400" />
                  )}
                  <span>{imageUploadStatus.text}</span>
                </p>
              ) : (
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {registrationMode === 'batch'
                    ? '※ JSON取り込み時に各着へ連番IDを自動割り当てし、3:4正規化本保存・ドライブ同期されます。'
                    : `※ JSON取り込み成功時に確定ID（${nextShirtId} または ${nextPantsId}）で3:4正規化本保存・ドライブ同期されます。`}
                </p>
              )}
            </div>
          </div>
        )}

        <FailedDriveUploadBanner
          failedUploads={failedDriveUploads}
          isRetrying={isRetryingDriveUploads}
          onRetry={onRetryDriveUploads}
        />
      </div>
    </section>
  );
};
