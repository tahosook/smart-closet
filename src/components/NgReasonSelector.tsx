import React from 'react';
import { SELF_NG_REASON_DEFAULT, WIFE_NG_REASON_DEFAULT } from '../utils/recommendations';

export type NgReasonChoice = 'wife' | 'self' | null;

export function resolveNgReasonText(choice: NgReasonChoice): string {
  return choice === 'self' ? SELF_NG_REASON_DEFAULT : WIFE_NG_REASON_DEFAULT;
}

export interface NgReasonSelectorProps {
  value: NgReasonChoice;
  onChange: (next: NgReasonChoice) => void;
}

/**
 * 奥様NG / 自己判断の実績NG を任意で選ぶ共通2択チップ（朝モード・相性タブ共通）。
 */
export const NgReasonSelector: React.FC<NgReasonSelectorProps> = ({ value, onChange }) => {
  const toggleChoice = (target: 'wife' | 'self') => {
    onChange(value === target ? null : target);
  };

  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-semibold text-slate-400">
        理由（任意・付けなくても登録できます）
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => toggleChoice('wife')}
          aria-pressed={value === 'wife'}
          className={`flex-1 min-h-[44px] py-2 px-2.5 rounded-xl text-xs font-bold border transition-colors ${
            value === 'wife'
              ? 'bg-rose-900/70 text-rose-100 border-rose-500 ring-1 ring-rose-500/50'
              : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:border-slate-600'
          }`}
        >
          🚨 奥様NG
        </button>
        <button
          type="button"
          onClick={() => toggleChoice('self')}
          aria-pressed={value === 'self'}
          className={`flex-1 min-h-[44px] py-2 px-2.5 rounded-xl text-xs font-bold border transition-colors ${
            value === 'self'
              ? 'bg-amber-900/60 text-amber-100 border-amber-500 ring-1 ring-amber-500/50'
              : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:border-slate-600'
          }`}
        >
          👤 自分で合わないと感じた
        </button>
      </div>
    </div>
  );
};
