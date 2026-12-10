import React from 'react';
import { AlertCircle, RefreshCw, UploadCloud } from 'lucide-react';
import type { FailedDriveUploadItem } from '../types/closet';

interface FailedDriveUploadBannerProps {
  failedUploads: FailedDriveUploadItem[];
  isRetrying: boolean;
  onRetry: () => void;
}

/**
 * Step 1 / Step 3 共用の未完了ドライブ・端末内画像保存リトライバナー。
 */
export const FailedDriveUploadBanner: React.FC<FailedDriveUploadBannerProps> = ({
  failedUploads,
  isRetrying,
  onRetry,
}) => {
  if (failedUploads.length === 0) return null;

  const hasLocalSavePending = failedUploads.some((f) => f.needsLocalSave === true);
  const itemIdsText = failedUploads.map((f) => f.itemId).join(', ');

  return (
    <div className="p-3 bg-amber-950/70 border border-amber-700/80 rounded-xl space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold flex items-center gap-1.5 text-amber-300">
          <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0" />
          {hasLocalSavePending
            ? `端末内・ドライブへの画像保存未完了（${failedUploads.length}着）`
            : `Google ドライブへの画像保存未完了（${failedUploads.length}着）`}
        </span>
      </div>
      <p className="text-[11px] text-amber-200/90 leading-relaxed">
        {hasLocalSavePending
          ? `服データの登録は完了しています。服を二重登録することなく、未完了の画像（${itemIdsText}）の端末内本保存・ドライブ送信を再試行できます。`
          : `服データと端末内 IndexedDB への画像保存は完了しています。服を二重登録することなく、未送信の画像（${itemIdsText}）のみをドライブへ再送信できます。`}
      </p>
      <button
        type="button"
        onClick={onRetry}
        disabled={isRetrying}
        className="min-h-[44px] w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-500 disabled:bg-slate-700 text-white shadow-md flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
      >
        {isRetrying ? (
          <>
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>{hasLocalSavePending ? '画像を再保存・再送信中...' : 'ドライブへ画像再送信中...'}</span>
          </>
        ) : (
          <>
            <UploadCloud className="w-4 h-4" />
            <span>
              {hasLocalSavePending
                ? `☁️ 失敗した画像（${failedUploads.length}着）を再保存・再試行`
                : `☁️ 失敗した画像（${failedUploads.length}着）のみ再試行`}
            </span>
          </>
        )}
      </button>
    </div>
  );
};
