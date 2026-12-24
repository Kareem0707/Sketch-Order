// Size-guide table + editor (Task A code splitting, 2026-12-16).
// Moved verbatim out of FullPageStoreStudio.tsx: the merchant portal
// uses the same editor, and importing it from the Studio file dragged
// the whole Studio (6k lines) into the portal chunk. FullPageStoreStudio
// re-exports both names for compat.

import { Trash2 } from 'lucide-react';
import { useLanguage } from '../i18n';
import type { SizeGuide } from '../types';

/** B11: the size-guide table as the customer sees it — horizontally
 *  scrollable at 390px, accent header, compact chic rows. */
export const SizeGuideTable = ({ guide }: { guide: SizeGuide }) => (
  <div className="overflow-x-auto rounded-xl border border-black/15">
    <table className="w-full text-[11px] font-bold text-center min-w-60">
      <thead>
        <tr style={{ backgroundColor: 'var(--acc, #D9722B)', color: 'var(--on-acc, #FFFFFF)' }}>
          {guide.columns.map((c, i) => (
            <th key={i} className="px-2 py-2 whitespace-nowrap">{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {guide.rows.map((r, ri) => (
          <tr key={ri} className="border-t border-black/10">
            <td className="px-2 py-2 font-black whitespace-nowrap">{r.size}</td>
            {r.values.map((v, i) => (
              <td key={i} className="px-2 py-2 whitespace-nowrap">{v}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

/** B11: the owner's size-guide editor — every cell editable: columns
 *  (comma-separated), one row per size (size + comma-separated values),
 *  add/remove rows, and the footnote line. Exported for the merchant
 *  portal, which uses the same editor. */
export const SizeGuideEditor = ({ guide, onChange }: { guide: SizeGuide; onChange: (next: SizeGuide) => void }) => {
  const { lang } = useLanguage();
  const en = lang === 'en';
  // Keep empty segments while typing: filtering them out made the
  // controlled input swallow every comma the merchant typed (the
  // re-joined value never contained it), so a new column/value could
  // never be started. Empty cells render as empty cells in the table.
  const setColumns = (raw: string) =>
    onChange({ ...guide, columns: raw.split(/[,،]/).map((s) => s.trim()) });
  const setRow = (idx: number, size: string, valuesRaw: string) =>
    onChange({
      ...guide,
      rows: guide.rows.map((r, i) =>
        i === idx ? { size, values: valuesRaw.split(/[,،]/).map((s) => s.trim()) } : r,
      ),
    });
  return (
    <div className="space-y-2 text-xs">
      <div>
        <span className="block font-black mb-1">{en ? 'Columns (comma-separated)' : 'الأعمدة (افصل بفاصلة)'}</span>
        <input
          value={guide.columns.join('، ')}
          onChange={(e) => setColumns(e.target.value)}
          className="w-full p-2 rounded-xl border border-inherit/30 bg-inherit font-bold"
          dir="rtl"
        />
      </div>
      {guide.rows.map((r, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <input
            value={r.size}
            onChange={(e) => setRow(i, e.target.value, r.values.join('، '))}
            className="w-14 shrink-0 p-2 rounded-xl border border-inherit/30 bg-inherit font-black text-center"
            aria-label={en ? 'Size' : 'المقاس'}
          />
          <input
            value={r.values.join('، ')}
            onChange={(e) => setRow(i, r.size, e.target.value)}
            className="flex-1 min-w-0 p-2 rounded-xl border border-inherit/30 bg-inherit font-bold"
            dir="ltr"
            aria-label={en ? 'Values' : 'القيم'}
          />
          <button
            type="button"
            onClick={() => onChange({ ...guide, rows: guide.rows.filter((_, j) => j !== i) })}
            className="p-2 rounded-lg text-red-500 hover:bg-red-500/10 shrink-0"
            aria-label={en ? 'Delete row' : 'حذف الصف'}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange({ ...guide, rows: [...guide.rows, { size: '', values: [] }] })}
        className="w-full py-2 rounded-xl border-2 border-dashed border-black/30 text-xs font-black hover:border-[#D9722B] hover:text-[#D9722B]"
      >
        {en ? '+ Add size' : '+ إضافة مقاس'}
      </button>
      <div>
        <span className="block font-black mb-1">{en ? 'Note under the table' : 'ملاحظة تحت الجدول'}</span>
        <input
          value={guide.note ?? ''}
          onChange={(e) => onChange({ ...guide, note: e.target.value })}
          className="w-full p-2 rounded-xl border border-inherit/30 bg-inherit font-bold"
        />
      </div>
    </div>
  );
};
