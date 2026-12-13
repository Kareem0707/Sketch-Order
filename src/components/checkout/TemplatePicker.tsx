// Checkout M2 (2026-12-13) — visual template picker for OrderModal
// step 1 («اختر القالب والباقة»).
//
// Two states:
//   - selected: one card (cover thumb, English one-word name only —
//     Kareem's 2026-12-12 rule, niche pill, «✓ تم الاختيار») with a
//     «تغيير القالب» button that reopens the picker;
//   - picking: search («ابحث عن قالب باسمه أو مجاله») + niche pills +
//     a 2-col (mobile) / 3-col (desktop) scroll grid of mini-cards
//     (cover / English name / niche, orange ring + «✓ محدد» on the
//     current pick), plus the Studio pill for clients who want to
//     customize first.
// The parent gates «متابعة» until a template is selected; this
// component never invents a default template.
import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  STUDIO_TEMPLATES,
  TEMPLATE_NICHES_MAP,
  templateDisplayName,
  type StudioTemplateMeta,
} from '../studioData';
import {
  STORE_CATEGORIES,
  storeNicheForTemplate,
  type StoreNicheId,
} from '../storeCategories';
import { playClick } from '../../utils/soundEffects';

interface TemplatePickerProps {
  selectedId: string | null;
  onSelect: (templateId: string) => void;
  onOpenStudio: () => void;
  error?: string;
}

/** Heroes are stored at w=2048 for the storefront; a picker thumb
 *  must not download that. Downscale Unsplash URLs to w=400. */
function thumbUrl(url: string): string {
  if (!url.includes('images.unsplash.com')) return url;
  return url.replace(/([?&])w=\d+/, '$1w=400').replace(/([?&])q=\d+/, '$1q=70');
}

function nicheOf(meta: StudioTemplateMeta): StoreNicheId {
  return storeNicheForTemplate(TEMPLATE_NICHES_MAP[meta.id], meta.category, meta.id);
}

function nicheLabel(id: StoreNicheId): string {
  return STORE_CATEGORIES.find((c) => c.id === id)?.nameAr ?? id;
}

export const TemplatePicker: React.FC<TemplatePickerProps> = ({
  selectedId,
  onSelect,
  onOpenStudio,
  error,
}) => {
  const [pickerOpen, setPickerOpen] = useState<boolean>(!selectedId);
  const [query, setQuery] = useState('');
  const [nicheFilter, setNicheFilter] = useState<StoreNicheId | 'all'>('all');

  const selected = useMemo(
    () => STUDIO_TEMPLATES.find((tpl) => tpl.id === selectedId) ?? null,
    [selectedId],
  );

  // Niche pills only for niches that actually have templates.
  const availableNiches = useMemo(() => {
    const present = new Set(STUDIO_TEMPLATES.map(nicheOf));
    return STORE_CATEGORIES.filter((c) => present.has(c.id));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return STUDIO_TEMPLATES.filter((meta) => {
      const niche = nicheOf(meta);
      if (nicheFilter !== 'all' && niche !== nicheFilter) return false;
      if (!q) return true;
      // meta.name (Arabic) is a hidden search keyword only — it is
      // never displayed (template names render English-only).
      const haystack = [
        templateDisplayName(meta.nameEn),
        meta.nameEn,
        meta.name,
        meta.id,
        meta.categoryBadge,
        nicheLabel(niche),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [query, nicheFilter]);

  const handlePick = (meta: StudioTemplateMeta) => {
    playClick();
    onSelect(meta.id);
    setPickerOpen(false);
  };

  return (
    <div>
      <label className="block text-xs font-black mb-1.5 text-[#0F0F0F] dark:text-white">
        القالب المختار لمتجرك *
      </label>

      {selected && !pickerOpen ? (
        <div className="flex items-center gap-3 p-2.5 border-2 border-[#D9722B] sketch-border-tag bg-orange-500/5 dark:bg-[#D9722B]/10">
          <img
            src={thumbUrl(selected.previewImage)}
            alt={templateDisplayName(selected.nameEn)}
            loading="lazy"
            decoding="async"
            className="w-16 h-14 object-cover rounded-lg border border-[#0F0F0F]/20 dark:border-[#333333] shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-heading font-black text-base text-[#0F0F0F] dark:text-white" dir="ltr">
                {templateDisplayName(selected.nameEn)}
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800/60 border border-zinc-200 dark:border-[#333333] text-zinc-700 dark:text-zinc-300">
                {nicheLabel(nicheOf(selected))}
              </span>
            </div>
            <span className="text-[11px] font-black text-emerald-600 dark:text-emerald-400 flex items-center gap-1 mt-0.5">
              ✓ تم الاختيار
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              playClick();
              setPickerOpen(true);
            }}
            className="shrink-0 text-xs font-black px-3 py-2 rounded-lg border-2 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#262626] text-[#0F0F0F] dark:text-white hover:bg-neutral-50 dark:hover:bg-[#2E2E2E] transition-colors"
          >
            تغيير القالب
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="relative">
            <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن قالب باسمه أو مجاله"
              className="w-full pr-9 pl-3 py-2.5 text-sm font-bold border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-3 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white placeholder:text-[#141517]/35 dark:placeholder:text-white/35 focus:outline-hidden"
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-0.5 px-0.5">
            <button
              type="button"
              onClick={() => setNicheFilter('all')}
              className={`shrink-0 text-[11px] font-black px-2.5 py-1 rounded-full border-2 transition-colors ${
                nicheFilter === 'all'
                  ? 'bg-[#D9722B] text-white border-[#D9722B]'
                  : 'bg-white dark:bg-[#262626] text-[#0F0F0F] dark:text-slate-200 border-[#0F0F0F]/25 dark:border-[#333333]'
              }`}
            >
              الكل
            </button>
            {availableNiches.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setNicheFilter(cat.id)}
                className={`shrink-0 text-[11px] font-black px-2.5 py-1 rounded-full border-2 transition-colors ${
                  nicheFilter === cat.id
                    ? 'bg-[#D9722B] text-white border-[#D9722B]'
                    : 'bg-white dark:bg-[#262626] text-[#0F0F0F] dark:text-slate-200 border-[#0F0F0F]/25 dark:border-[#333333]'
                }`}
              >
                {cat.nameAr}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[240px] overflow-y-auto overscroll-contain p-0.5">
            {filtered.map((meta) => {
              const isSelected = meta.id === selectedId;
              return (
                <button
                  key={meta.id}
                  type="button"
                  onClick={() => handlePick(meta)}
                  aria-pressed={isSelected}
                  className={`relative text-right border-2 sketch-border-tag overflow-hidden bg-white dark:bg-[#262626] transition-all ${
                    isSelected
                      ? 'border-[#D9722B] ring-2 ring-[#D9722B]'
                      : 'border-[#0F0F0F]/25 dark:border-[#333333] hover:border-[#D9722B]/70'
                  }`}
                >
                  <img
                    src={thumbUrl(meta.previewImage)}
                    alt={templateDisplayName(meta.nameEn)}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-16 object-cover block"
                  />
                  {isSelected && (
                    <span className="absolute top-1 right-1 text-[10px] font-black px-1.5 py-0.5 rounded-full bg-[#D9722B] text-white flex items-center gap-0.5">
                      ✓ محدد
                    </span>
                  )}
                  <span className="block p-1.5">
                    <span
                      className="block font-heading font-black text-xs text-[#0F0F0F] dark:text-white truncate"
                      dir="ltr"
                    >
                      {templateDisplayName(meta.nameEn)}
                    </span>
                    <span className="inline-block mt-0.5 text-[10px] font-bold px-1.5 py-px rounded-full bg-zinc-100 dark:bg-zinc-800/60 border border-zinc-200 dark:border-[#333333] text-zinc-700 dark:text-zinc-300">
                      {nicheLabel(nicheOf(meta))}
                    </span>
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <p className="col-span-2 sm:col-span-3 text-center text-xs font-bold text-slate-500 dark:text-slate-400 py-6">
                لا توجد قوالب مطابقة لبحثك — جرّب اسماً أو مجالاً آخر.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenStudio();
            }}
            className="w-full text-xs font-black px-3 py-2 rounded-full border-2 border-dashed border-[#D9722B]/70 text-[#D9722B] dark:text-[#E88B4D] bg-orange-500/5 dark:bg-[#D9722B]/10 hover:bg-orange-500/10 transition-colors"
          >
            أو افتح الاستوديو لتخصيص قالب أولاً ↗
          </button>
        </div>
      )}

      {error && (
        <p className="text-xs text-red-500 font-bold mt-1.5">{error}</p>
      )}
    </div>
  );
};
