import type { Category, ClosetItem } from '../types/closet';
import { parseSyncInputJson } from './closetValidation';
import { validateSingleClosetItem } from './garmentRegistration';

export interface SingleRegistrationManualOverrides {
  manualCategory: 'auto' | Category;
  manualIsOuterwear: 'auto' | 'single' | 'outerwear';
  manualItemName: string;
  manualSleeve: string;
}

export interface SingleRegistrationApiOutcome {
  kind: 'ready' | 'validation_failed';
  rawText: string;
  message: string;
}

/**
 * 単一登録 Gemini API 応答テキストを既存 Step 3 パーサー（parseSyncInputJson）および
 * 単一アイテム検証ゲート（validateSingleClosetItem）で分類する純粋関数。
 * - 有効な single アイテムの場合: kind: 'ready'
 * - 構文・スキーマ検証失敗の場合: kind: 'validation_failed'（生レスポンスを Step 3 に展開して手動修正可能にする）
 */
export function classifySingleRegistrationApiText(
  rawText: string,
  existingItems: ClosetItem[]
): SingleRegistrationApiOutcome {
  const parseRes = parseSyncInputJson(rawText, existingItems);
  if (parseRes.kind === 'single' && parseRes.item) {
    const validation = validateSingleClosetItem(parseRes.item, { items: existingItems });
    if (validation.valid) {
      return {
        kind: 'ready',
        rawText,
        message: '解析結果を Step 3 に読み込みました。色・実寸・3:4 切り抜きを確認して保存してください。',
      };
    }
    return {
      kind: 'validation_failed',
      rawText,
      message: `Gemini の回答に一部不備がありました（${validation.error || 'スキーマ検証エラー'}）。既存の Step 3 入力は保持しています。再試行・コピー方式を使うか、明示操作で Step 3 へ反映して手動修正してください。`,
    };
  }

  return {
    kind: 'validation_failed',
    rawText,
    message:
      'Gemini の回答に一部不備がありました。既存の Step 3 入力は保持しています。再試行・コピー方式を使うか、明示操作で Step 3 へ反映して手動修正してください。',
  };
}
