import { useState, useRef, useEffect, useCallback } from 'react';
import { copyTextToClipboard, type CopyFeedbackStatus } from '../utils/clipboard';

/**
 * クリップボードへのコピー実行とフィードバック状態（成功/失敗、3秒後自動リセット、アンマウント時クリーンアップ付き）を統一管理するフック。
 */
export function useCopyFeedback(durationMs = 3000) {
  const [status, setStatus] = useState<CopyFeedbackStatus>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const copy = useCallback(
    async (text: string): Promise<boolean> => {
      const ok = await copyTextToClipboard(text);
      if (!isMountedRef.current) {
        return ok;
      }
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      setStatus(ok ? 'success' : 'error');
      timerRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setStatus('idle');
        }
        timerRef.current = null;
      }, durationMs);
      return ok;
    },
    [durationMs]
  );

  return { status, copy };
}
