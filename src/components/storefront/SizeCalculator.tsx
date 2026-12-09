// SizeCalculator — (a) height + weight -> recommended size.
//
// Pure recommendation lives in templateFeatures.recommendSize; this is
// the UI: two sliders, a fit selector, the size table with the
// recommended row highlighted, model reference cards, and an apply
// button that hands the size back to the product page.

import React, { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import {
  recommendSize,
  type ModelRef,
  type SizeFit,
  type SizeTable,
} from '../templateFeatures';

interface SizeCalculatorProps {
  table: SizeTable;
  modelRefs?: ModelRef[];
  accent: string;
  onAccText: string;
  /** Current product sizes (apply is hidden when the size is not sold). */
  availableSizes?: string[];
  onApplySize?: (size: string) => void;
  initialHeight?: number;
  initialWeight?: number;
}

const FITS: { id: SizeFit; label: string }[] = [
  { id: 'slim', label: 'مضبوط' },
  { id: 'regular', label: 'عادي' },
  { id: 'oversized', label: 'أوفرسايز' },
];

export const SizeCalculator: React.FC<SizeCalculatorProps> = ({
  table,
  modelRefs,
  accent,
  onAccText,
  availableSizes,
  onApplySize,
  initialHeight = 180,
  initialWeight = 74,
}) => {
  const [height, setHeight] = useState(initialHeight);
  const [weight, setWeight] = useState(initialWeight);
  const [fit, setFit] = useState<SizeFit>('oversized');
  const recommended = useMemo(
    () => recommendSize(height, weight, table, fit),
    [height, weight, table, fit],
  );
  const canApply = !availableSizes || availableSizes.includes(recommended);

  return (
    <div className="space-y-3 rounded-2xl border border-black/10 p-3">
      <p className="font-black text-sm">احسب مقاسك المثالي</p>
      <div className="space-y-2">
        <label className="block text-xs font-bold">
          الطول: {height} سم
          <input
            type="range"
            min={150}
            max={200}
            value={height}
            onChange={(e) => setHeight(Number(e.target.value))}
            className="w-full accent-[var(--acc,#D9722B)]"
            aria-label="الطول بالسنتيمتر"
          />
        </label>
        <label className="block text-xs font-bold">
          الوزن: {weight} كجم
          <input
            type="range"
            min={40}
            max={130}
            value={weight}
            onChange={(e) => setWeight(Number(e.target.value))}
            className="w-full accent-[var(--acc,#D9722B)]"
            aria-label="الوزن بالكيلوجرام"
          />
        </label>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold shrink-0">نوع القصّة:</span>
        <div className="flex gap-1.5 flex-wrap">
          {FITS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFit(f.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-black border transition-all ${
                fit === f.id ? 'text-white border-transparent' : 'border-black/15'
              }`}
              style={fit === f.id ? { backgroundColor: accent, color: onAccText } : undefined}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm font-black rounded-xl px-3 py-2 text-center text-white" style={{ backgroundColor: accent }}>
        المقاس الأنسب لك: {recommended}
        {fit === 'oversized' ? ' أوفرسايز متوازن' : fit === 'slim' ? ' بقصّة مضبوطة' : ''}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-xs font-bold text-center border border-slate-200 rounded-xl overflow-hidden">
          <thead>
            <tr className="bg-slate-950 text-white">
              <th className="px-2 py-2">المقاس</th>
              <th className="px-2 py-2">الوزن</th>
              <th className="px-2 py-2">الصدر</th>
              <th className="px-2 py-2">الطول</th>
              <th className="px-2 py-2">الكم</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r) => (
              <tr
                key={r.size}
                className={`border-t border-slate-200 ${r.size === recommended ? 'bg-amber-100 text-slate-900' : ''}`}
              >
                <td className="px-2 py-2 font-black">
                  {r.size}
                  {r.size === recommended ? ' •' : ''}
                </td>
                <td className="px-2 py-2">
                  {r.weightMin}–{r.weightMax} كجم
                </td>
                <td className="px-2 py-2">{r.chest} سم</td>
                <td className="px-2 py-2">{r.length} سم</td>
                <td className="px-2 py-2">{r.sleeve} سم</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {modelRefs && modelRefs.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-black">مرجع الموديل على القامة</p>
          {modelRefs.map((m) => (
            <p
              key={`${m.heightCm}-${m.weightKg}`}
              className={`text-xs font-bold rounded-lg px-2.5 py-2 border ${
                m.main ? 'border-black/40 bg-black/5' : 'border-black/10'
              }`}
            >
              طول {m.heightCm} سم • وزن {m.weightKg} كجم • يرتدي مقاس {m.size}
              {m.main ? ' — الموديل الرئيسي' : ''}
            </p>
          ))}
        </div>
      )}
      {onApplySize && (
        <button
          type="button"
          disabled={!canApply}
          onClick={() => onApplySize(recommended)}
          className="w-full py-2.5 rounded-full font-black text-sm text-white transition-transform active:scale-95 disabled:opacity-40 flex items-center justify-center gap-1.5"
          style={{ backgroundColor: accent }}
        >
          <Check className="w-4 h-4" />
          تطبيق مقاس {recommended}
        </button>
      )}
    </div>
  );
};
