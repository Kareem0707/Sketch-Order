// ComparisonBlock — Teko "TEKO vs. Standard" quick comparison.
//
// A compact 3-column table (feature / Teko / standard charger) with a
// highlighted Teko column. Fits 390px: small text, no horizontal scroll
// needed. The rows come from the templateFeatures map (comparison),
// so the copy is data, not hard-coded markup.

import React from 'react';
import { Check, X } from 'lucide-react';
import type { ComparisonRow } from '../templateFeatures';

interface ComparisonBlockProps {
  title: string;
  rows: ComparisonRow[];
  accent: string;
  navy?: string;
}

export const ComparisonBlock: React.FC<ComparisonBlockProps> = ({
  title,
  rows,
  accent,
  navy = '#0B162C',
}) => (
  <section id="teko-compare" className="@container max-w-[1380px] mx-auto pt-6"><div className="px-4 @[40rem]:px-6">
    <div className="rounded-3xl bg-white border border-slate-200 overflow-hidden">
      <div className="px-4 @[40rem]:px-6 py-4 text-center" style={{ backgroundColor: navy }}>
        <h2 className="text-lg @[40rem]:text-xl font-black text-white">{title}</h2>
        <p className="text-[11px] @[40rem]:text-xs font-bold text-white/70 mt-1">
          ليه تيكو يكسب؟ قارن بنفسك قبل ما تطلب
        </p>
      </div>
      <div>
        <div
          className="grid grid-cols-[0.9fr_1.05fr_1.05fr] gap-2 px-4 @[40rem]:px-6 py-2.5 text-[11px] @[40rem]:text-xs font-black border-b border-slate-200"
          style={{ color: navy }}
        >
          <span>الميزة</span>
          <span className="text-center">تيكو</span>
          <span className="text-center opacity-60">شاحن عادي</span>
        </div>
        {rows.map((row) => (
          <div
            key={row.label}
            className="grid grid-cols-[0.9fr_1.05fr_1.05fr] gap-2 px-4 @[40rem]:px-6 py-3 text-xs @[40rem]:text-sm font-bold border-b border-slate-100 last:border-b-0 items-center"
          >
            <span className="text-slate-900">{row.label}</span>
            <span
              className="flex items-center justify-center gap-1 text-center rounded-xl py-2 px-1"
              style={{ backgroundColor: `${accent}14`, color: navy }}
            >
              <Check className="w-4 h-4 shrink-0" style={{ color: accent }} />
              <span>{row.teko}</span>
            </span>
            <span className="flex items-center justify-center gap-1 text-center text-slate-500">
              <X className="w-4 h-4 shrink-0" />
              <span>{row.standard}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  </div></section>
);
