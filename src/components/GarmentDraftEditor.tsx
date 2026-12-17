import React from 'react';
import { AlertCircle, Crop, Palette, Ruler } from 'lucide-react';
import type {
  BatchGarmentDraftItem,
  Category,
  GarmentCropBox,
  GarmentMeasurements,
} from '../types/closet';
import {
  GARMENT_COLOR_PALETTE,
  isValidGarmentColor,
  normalizeCropBox,
} from '../utils/garmentColors';
import { getColorForPalette } from './ItemImage';

export const SHIRT_SLEEVE_PRESETS = [
  '長袖・通年',
  '春夏秋・七分袖',
  '春夏・半袖',
  '秋冬・長袖',
];

export const PANTS_SLEEVE_PRESETS = [
  '通年',
  '春夏秋',
  '春夏',
  '秋冬',
];

export const SHIRT_MEASUREMENT_FIELDS: {
  key: keyof GarmentMeasurements;
  label: string;
  desc: string;
}[] = [
  { key: 'bodyLength', label: '着丈', desc: '衿リブ下〜裾' },
  { key: 'chestWidth', label: '身幅', desc: '両脇下の直線距離' },
  { key: 'shoulderWidth', label: '肩幅', desc: '両肩先の直線距離' },
  { key: 'sleeveLength', label: '袖丈', desc: '肩先〜袖口' },
];

export const PANTS_MEASUREMENT_FIELDS: {
  key: keyof GarmentMeasurements;
  label: string;
  desc: string;
}[] = [
  { key: 'waist', label: 'ウエスト', desc: '内周目安' },
  { key: 'inseam', label: '股下', desc: '股の十字縫目〜裾' },
  { key: 'totalLength', label: '総丈', desc: 'ウエスト上端〜裾' },
  { key: 'hemWidth', label: '裾幅', desc: '裾の直線距離' },
];

export function updateMeasurementValue(
  current: GarmentMeasurements | undefined,
  key: keyof GarmentMeasurements,
  rawVal: string
): GarmentMeasurements | undefined {
  const next: GarmentMeasurements = { ...(current || {}) };
  if (rawVal.trim() === '') {
    delete next[key];
  } else {
    const num = parseFloat(rawVal);
    if (!isNaN(num)) {
      next[key] = num;
    }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

export interface GarmentDraftEditorProps {
  variant: 'single' | 'batch';
  draft: BatchGarmentDraftItem;
  targetId?: string;
  cropBox?: GarmentCropBox | null;
  previewDataUrl: string | null;
  normalizedPreviewUrl: string | null;
  applySmartCrop: boolean;
  onToggleSmartCrop: (checked: boolean) => void;
  onSwitchCategory: (targetCategory: Category) => void;
  onUpdateField: <K extends keyof BatchGarmentDraftItem>(
    field: K,
    value: BatchGarmentDraftItem[K]
  ) => void;
  onUpdateMeasurement: (key: keyof GarmentMeasurements, rawVal: string) => void;
  shirtLabel?: string;
  pantsLabel?: string;
  showCategorySwitchedNotice?: boolean;
}

/**
 * 単一登録・まとめ撮り登録共用の服ドラフト確認・微修正フォーム。
 * カテゴリ切替・羽織り切替・13色チップ・実寸4項目・3:4切り抜きプレビュー・名前・袖丈・スコア・メモ・相性サマリーを提供する。
 */
export const GarmentDraftEditor: React.FC<GarmentDraftEditorProps> = ({
  variant,
  draft,
  targetId,
  cropBox,
  previewDataUrl,
  normalizedPreviewUrl,
  applySmartCrop,
  onToggleSmartCrop,
  onSwitchCategory,
  onUpdateField,
  onUpdateMeasurement,
  shirtLabel = 'シャツ',
  pantsLabel = 'パンツ',
  showCategorySwitchedNotice = false,
}) => {
  const isSingle = variant === 'single';
  const labelClass = isSingle
    ? 'text-[11px] font-bold text-slate-300'
    : 'text-[10px] font-bold text-slate-400';
  const inputBg = isSingle ? 'bg-slate-950' : 'bg-slate-900';
  const unselectedBtnBg = isSingle
    ? 'bg-slate-950 text-slate-400 border-slate-700 hover:text-white'
    : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white';

  const colorValid = isValidGarmentColor(draft.color);
  const effectiveCropBox = cropBox !== undefined ? cropBox : draft.cropBox;
  const hasValidCropBox = Boolean(effectiveCropBox && normalizeCropBox(effectiveCropBox));
  const sleevePresets =
    draft.category === 'shirt' ? SHIRT_SLEEVE_PRESETS : PANTS_SLEEVE_PRESETS;
  const measurementFields =
    draft.category === 'shirt' ? SHIRT_MEASUREMENT_FIELDS : PANTS_MEASUREMENT_FIELDS;

  return (
    <div className={isSingle ? 'space-y-4' : 'space-y-3 pt-1'}>
      {/* 1. Category Switcher */}
      <div>
        <label className={`${labelClass} ${isSingle ? 'mb-1.5' : 'mb-1'} block`}>
          {isSingle ? '種別（もしAIの判定が違っていればここで切替）' : '種別（シャツ／パンツ）'}
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onSwitchCategory('shirt')}
            className={`min-h-[44px] ${isSingle ? 'py-2' : 'py-1.5'} px-3 rounded-xl text-xs font-bold border transition-all ${
              draft.category === 'shirt'
                ? 'bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-950 ring-1 ring-blue-400'
                : unselectedBtnBg
            }`}
          >
            {shirtLabel}
          </button>
          <button
            type="button"
            onClick={() => onSwitchCategory('pants')}
            className={`min-h-[44px] ${isSingle ? 'py-2' : 'py-1.5'} px-3 rounded-xl text-xs font-bold border transition-all ${
              draft.category === 'pants'
                ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-950 ring-1 ring-emerald-400'
                : unselectedBtnBg
            }`}
          >
            {pantsLabel}
          </button>
        </div>

        {showCategorySwitchedNotice && (
          <div className="mt-2.5 p-2.5 bg-amber-950/60 border border-amber-800/80 rounded-xl flex items-start gap-2 text-xs text-amber-300">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
            <span>
              ⚠️ 種別を変更したため、相性リスト（出社◎・リモート○・NG）は未設定（0件）になりました。再度 Gemini に相談するか、このまま追加して後から編集してください。
            </span>
          </div>
        )}
      </div>

      {/* Outerwear Toggle (Shirt only) */}
      {draft.category === 'shirt' && (
        <div>
          <label
            className={`${labelClass} ${isSingle ? 'mb-1.5' : 'mb-1'} flex items-center justify-between`}
          >
            <span>羽織り分類</span>
            <span className="text-[10px] text-indigo-400 font-mono">
              {draft.isOuterwear ? '🧥 羽織り' : '👔 1枚もの'}
            </span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onUpdateField('isOuterwear', false)}
              className={`min-h-[44px] ${isSingle ? 'py-2' : 'py-1.5'} px-3 rounded-xl text-xs font-bold border transition-all ${
                !draft.isOuterwear
                  ? 'bg-blue-600 text-white border-blue-500 shadow-md ring-1 ring-blue-400'
                  : unselectedBtnBg
              }`}
            >
              👔 1枚もの
            </button>
            <button
              type="button"
              onClick={() => onUpdateField('isOuterwear', true)}
              className={`min-h-[44px] ${isSingle ? 'py-2' : 'py-1.5'} px-3 rounded-xl text-xs font-bold border transition-all ${
                draft.isOuterwear
                  ? 'bg-indigo-600 text-white border-indigo-500 shadow-md ring-1 ring-indigo-400'
                  : unselectedBtnBg
              }`}
            >
              🧥 羽織り
            </button>
          </div>
        </div>
      )}

      {/* 2. Color Palette Chips */}
      <div>
        <div className={`flex items-center justify-between ${isSingle ? 'mb-1.5' : 'mb-1'}`}>
          <label className={`${labelClass} flex items-center ${isSingle ? 'gap-1.5' : 'gap-1'}`}>
            <Palette className={`${isSingle ? 'w-3.5 h-3.5' : 'w-3 h-3'} text-blue-400`} />
            <span>{isSingle ? '色パレット（13色から1つ選択）' : '色パレット'}</span>
          </label>
          <span className="text-[10px] text-blue-400 font-mono">
            選択中: {draft.color || '未確定'}
          </span>
        </div>

        {(!draft.color || !colorValid) && (
          <div className="mb-2 p-2 bg-amber-950/60 border border-amber-800/70 rounded-xl flex items-center gap-2 text-xs text-amber-300">
            <AlertCircle
              className={`${isSingle ? 'w-4 h-4' : 'w-3.5 h-3.5'} shrink-0 text-amber-400`}
            />
            <span>
              ⚠️ 色：未確定{draft.color ? `（目安：${draft.color}）` : ''} —{' '}
              {isSingle
                ? '下の13色からタップして確定するか、未確定のまま登録できます。'
                : '13色チップから選択して確定するか、未確定のまま登録できます。'}
            </span>
          </div>
        )}

        <div className={`grid grid-cols-3 sm:grid-cols-4 ${isSingle ? 'gap-2' : 'gap-1.5'}`}>
          {GARMENT_COLOR_PALETTE.map((c) => {
            const isSelected = draft.color === c;
            const chipStyle = getColorForPalette(c);
            return (
              <button
                key={c}
                type="button"
                onClick={() => onUpdateField('color', c)}
                className={`min-h-[44px] ${
                  isSingle ? 'py-2 px-2.5 text-xs gap-2' : 'py-1.5 px-2 text-[11px] gap-1.5'
                } rounded-xl font-bold border flex items-center justify-center transition-all ${
                  isSelected
                    ? 'bg-blue-600/30 text-white border-blue-400 ring-2 ring-blue-500/60 shadow-lg'
                    : isSingle
                    ? 'bg-slate-950/80 text-slate-300 border-slate-700/80 hover:border-slate-500 hover:text-white'
                    : 'bg-slate-900 text-slate-300 border-slate-700/80 hover:border-slate-500 hover:text-white'
                }`}
              >
                <span
                  className={`${
                    isSingle ? 'w-3.5 h-3.5' : 'w-3 h-3'
                  } rounded-full shrink-0 shadow-inner`}
                  style={{
                    backgroundColor: chipStyle.fill,
                    border: `1.5px solid ${chipStyle.stroke}`,
                  }}
                />
                <span>{c}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Measurements Inputs */}
      <div>
        <div
          className={`flex flex-wrap items-center justify-between gap-1 ${
            isSingle ? 'mb-1.5' : 'mb-1'
          }`}
        >
          <label className={`${labelClass} flex items-center ${isSingle ? 'gap-1.5' : 'gap-1'}`}>
            <Ruler className={`${isSingle ? 'w-3.5 h-3.5' : 'w-3 h-3'} text-emerald-400`} />
            <span>実寸目安（cm）</span>
          </label>
          <span className={isSingle ? 'text-[10px] text-slate-400' : 'text-[9px] text-slate-500'}>
            {isSingle
              ? '有効範囲：10〜200cm（0.5cm刻み・空欄で未設定）'
              : '10〜200cm（0.5cm刻み・空欄で未設定）'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {measurementFields.map((f) => {
            const fieldVal = draft.measurements?.[f.key];
            const isOutOfRange = fieldVal !== undefined && (fieldVal < 10 || fieldVal > 200);
            return (
              <div key={f.key} className={isSingle ? 'space-y-1' : 'space-y-0.5'}>
                <label
                  className={`${
                    isSingle ? 'text-[10px] text-slate-300' : 'text-[9px] text-slate-400'
                  } font-bold flex items-center justify-between px-0.5`}
                >
                  <span>{f.label}</span>
                  <span className={`${isSingle ? 'text-[9px]' : 'text-[8px]'} text-slate-500`}>
                    {f.desc}
                  </span>
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={10}
                    max={200}
                    step={0.5}
                    value={fieldVal ?? ''}
                    onChange={(e) => onUpdateMeasurement(f.key, e.target.value)}
                    placeholder="未設定"
                    className={`w-full min-h-[44px] ${
                      isSingle ? 'p-2.5 pr-8' : 'p-2 pr-7'
                    } rounded-xl ${inputBg} border text-xs text-white focus:outline-hidden focus:border-blue-500 font-mono ${
                      isOutOfRange ? 'border-amber-500/80 text-amber-200' : 'border-slate-700'
                    }`}
                  />
                  <span
                    className={`absolute ${
                      isSingle ? 'right-2.5 text-[10px]' : 'right-2 text-[9px]'
                    } top-1/2 -translate-y-1/2 text-slate-500 font-mono pointer-events-none`}
                  >
                    cm
                  </span>
                </div>
                {isOutOfRange && (
                  <p className={`${isSingle ? 'text-[9px]' : 'text-[8px]'} text-amber-400 px-0.5`}>
                    ※10〜200cm外（保存時除外）
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Smart Cropping Preview & Toggle */}
      {previewDataUrl && (
        <div
          className={`${
            isSingle
              ? 'p-3 bg-slate-950/80 space-y-2.5'
              : 'p-2.5 bg-slate-900/80 space-y-2'
          } rounded-xl border border-slate-800`}
        >
          <div className="flex items-center justify-between">
            <span className={`${labelClass} flex items-center ${isSingle ? 'gap-1.5' : 'gap-1'}`}>
              <Crop className={`${isSingle ? 'w-3.5 h-3.5' : 'w-3 h-3'} text-blue-400`} />
              <span>{isSingle ? '3:4 画像正規化プレビュー' : '3:4 切り抜きプレビュー'}</span>
            </span>
            {hasValidCropBox ? (
              <span
                className={`${
                  isSingle ? 'text-[10px]' : 'text-[9px]'
                } text-emerald-400 bg-emerald-950/80 border border-emerald-800/80 px-1.5 py-0.5 rounded-sm font-mono`}
              >
                服領域座標あり
              </span>
            ) : (
              <span
                className={`${
                  isSingle ? 'text-[10px] bg-slate-900' : 'text-[9px] bg-slate-950'
                } text-slate-400 border border-slate-800 px-1.5 py-0.5 rounded-sm font-mono`}
              >
                {isSingle ? '全体配置フォールバック' : '全体配置'}
              </span>
            )}
          </div>

          <label
            className={`min-h-[44px] flex items-center ${
              isSingle
                ? 'gap-2.5 p-2 rounded-xl bg-slate-900 hover:bg-slate-800/80 transition-colors'
                : 'gap-2 p-1.5 rounded-lg bg-slate-950'
            } border border-slate-800 cursor-pointer`}
          >
            <input
              type="checkbox"
              checked={applySmartCrop}
              onChange={(e) => onToggleSmartCrop(e.target.checked)}
              className={`w-4 h-4 rounded-sm text-blue-600 focus:ring-3 focus:ring-blue-500 ${
                isSingle ? 'bg-slate-950' : 'bg-slate-900'
              } border-slate-700`}
            />
            {isSingle ? (
              <div className="text-xs text-slate-200">
                <span className="font-bold">✂️ 自動切り抜きを適用</span>
                <span className="text-[10px] text-slate-400 ml-1.5">
                  （A4用紙を除いて服本体を中心に3:4配置）
                </span>
              </div>
            ) : (
              <span className="text-[11px] text-slate-300">
                ✂️ 自動切り抜きを適用（服本体を中心に3:4配置）
              </span>
            )}
          </label>

          <div className={`flex items-center ${isSingle ? 'gap-3' : 'gap-2.5'} pt-1`}>
            <div
              className={`${
                isSingle ? 'w-20 h-28 rounded-xl shadow-inner' : 'w-16 h-[88px] rounded-lg'
              } overflow-hidden bg-slate-950 border border-slate-700 shrink-0 relative`}
            >
              {normalizedPreviewUrl ? (
                <img
                  src={normalizedPreviewUrl}
                  alt={isSingle ? '3:4正規化プレビュー' : `3:4プレビュー ${targetId || ''}`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div
                  className={`w-full h-full flex items-center justify-center ${
                    isSingle ? 'text-[10px]' : 'text-[9px]'
                  } text-slate-500`}
                >
                  生成中...
                </div>
              )}
            </div>
            {isSingle ? (
              <div className="text-[11px] text-slate-400 leading-relaxed space-y-1">
                <div className="text-white font-semibold">
                  {applySmartCrop && hasValidCropBox
                    ? '服本体の自動切り抜き（3:4 900×1200px）'
                    : '全体画像の中央配置（3:4 900×1200px 余白フォールバック）'}
                </div>
                <p>確定時にこの3:4画像が IndexedDB と Google ドライブ正本へ保存されます。</p>
              </div>
            ) : (
              <p className="text-[10px] text-slate-400 leading-relaxed">
                確定時にこの3:4画像が ID「{targetId || 'S/P'}」として保存されます。
              </p>
            )}
          </div>
        </div>
      )}

      {/* 5. Item Name */}
      <div>
        <label className={`${labelClass} mb-1 block`}>アイテム名</label>
        <input
          type="text"
          value={draft.name || ''}
          onChange={(e) => onUpdateField('name', e.target.value)}
          className={`w-full min-h-[44px] p-2.5 rounded-xl ${inputBg} border border-slate-700 text-xs text-white focus:outline-hidden focus:border-blue-500`}
        />
      </div>

      {/* 6. Season / Sleeve presets */}
      <div>
        <label
          className={`${labelClass} ${
            isSingle ? 'mb-1.5' : 'mb-1'
          } flex items-center justify-between`}
        >
          <span>季節・袖丈</span>
          <span className="text-[10px] text-blue-400 font-mono">
            選択中: {draft.seasonSleeve || '未設定'}
          </span>
        </label>
        <div className={`grid grid-cols-2 sm:grid-cols-4 ${isSingle ? 'gap-2' : 'gap-1.5'}`}>
          {sleevePresets.map((preset) => {
            const isSelected = draft.seasonSleeve === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => onUpdateField('seasonSleeve', preset)}
                className={`min-h-[44px] ${
                  isSingle ? 'py-2' : 'py-1.5'
                } px-2 rounded-xl text-xs font-bold border transition-all ${
                  isSelected
                    ? 'bg-blue-600 text-white border-blue-500 shadow-md ring-1 ring-blue-400'
                    : unselectedBtnBg
                }`}
              >
                {preset}
              </button>
            );
          })}
        </div>
      </div>

      {/* 7. Scores (Dress & Comfort) — 44px minimum tap targets on both modes */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={`${labelClass} mb-1 flex items-center justify-between`}>
            <span>ドレス度 (1.0〜5.0)</span>
            <span className="text-[10px] text-amber-400 font-mono font-bold">
              {draft.dressScore ?? 3.5}
            </span>
          </label>
          <input
            type="range"
            min="1.0"
            max="5.0"
            step="0.5"
            value={draft.dressScore ?? 3.5}
            onChange={(e) => onUpdateField('dressScore', parseFloat(e.target.value))}
            className="w-full accent-amber-500 min-h-[44px]"
          />
        </div>
        <div>
          <label className={`${labelClass} mb-1 flex items-center justify-between`}>
            <span>快適度 (1.0〜5.0)</span>
            <span className="text-[10px] text-emerald-400 font-mono font-bold">
              {draft.comfortScore ?? 3.5}
            </span>
          </label>
          <input
            type="range"
            min="1.0"
            max="5.0"
            step="0.5"
            value={draft.comfortScore ?? 3.5}
            onChange={(e) => onUpdateField('comfortScore', parseFloat(e.target.value))}
            className="w-full accent-emerald-500 min-h-[44px]"
          />
        </div>
      </div>

      {/* 8. Notes input */}
      <div>
        <label className={`${labelClass} mb-1 block`}>メモ・特徴</label>
        <input
          type="text"
          value={draft.notes || ''}
          onChange={(e) => onUpdateField('notes', e.target.value)}
          className={`w-full min-h-[44px] p-2.5 rounded-xl ${inputBg} border border-slate-700 text-xs text-white focus:outline-hidden focus:border-blue-500`}
        />
      </div>

      {/* 9. Compatibility summary chips */}
      <div
        className={`${
          isSingle
            ? 'p-3 bg-slate-950/80 space-y-2'
            : 'p-2.5 bg-slate-900/60 space-y-1'
        } rounded-xl border border-slate-800`}
      >
        <span className={`${labelClass} block`}>相性リストサマリー</span>
        <div className={`flex flex-wrap ${isSingle ? 'gap-2 text-xs' : 'gap-1.5 text-[11px]'}`}>
          <span
            className={`${
              isSingle ? 'px-2.5 py-1 rounded-lg' : 'px-2 py-0.5 rounded-sm'
            } bg-blue-950/80 text-blue-300 border border-blue-800`}
          >
            出社おすすめ: <strong>{draft.officeRecommendIds?.length ?? 0}着</strong>
          </span>
          <span
            className={`${
              isSingle ? 'px-2.5 py-1 rounded-lg' : 'px-2 py-0.5 rounded-sm'
            } bg-emerald-950/80 text-emerald-300 border border-emerald-800`}
          >
            リモートおすすめ: <strong>{draft.remoteRecommendIds?.length ?? 0}着</strong>
          </span>
          <span
            className={`${
              isSingle ? 'px-2.5 py-1 rounded-lg' : 'px-2 py-0.5 rounded-sm'
            } bg-rose-950/80 text-rose-300 border border-rose-800`}
          >
            NG: <strong>{draft.ngIds?.length ?? 0}着</strong>
          </span>
        </div>
        {isSingle && draft.ngReason && draft.ngReason !== 'なし' && (
          <p className="text-[11px] text-rose-400">NG理由: {draft.ngReason}</p>
        )}
      </div>
    </div>
  );
};
