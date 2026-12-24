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
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpLeft, Check, Search } from 'lucide-react';
import { TemplateMiniCover } from './TemplateMiniCover';
import { FrostedScrollTrack } from '../common/FrostedScrollTrack';
import { TemplateLivePreviewModal } from '../TemplateLivePreviewModal';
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
import { useLanguage } from '../../i18n';

interface TemplatePickerProps {
  selectedId: string | null;
  onSelect: (templateId: string) => void;
  onOpenStudio: () => void;
  error?: string;
}

function nicheOf(meta: StudioTemplateMeta): StoreNicheId {
  return storeNicheForTemplate(TEMPLATE_NICHES_MAP[meta.id], meta.category, meta.id);
}

function nicheLabel(id: StoreNicheId, lang: string): string {
  const cat = STORE_CATEGORIES.find((c) => c.id === id);
  return (lang === 'en' ? cat?.nameEn : cat?.nameAr) ?? id;
}

export const TemplatePicker: React.FC<TemplatePickerProps> = ({
  selectedId,
  onSelect,
  onOpenStudio,
  error,
}) => {
  const { lang } = useLanguage();
  const en = lang === 'en';
  const [pickerOpen, setPickerOpen] = useState<boolean>(!selectedId);
  const [query, setQuery] = useState('');
  const [nicheFilter, setNicheFilter] = useState<StoreNicheId | 'all'>('all');
  // Buy-modal shell speed: render the first 12 covers only, expand
  // in pages of 24 on scroll/button. Mounting all 150 mini covers
  // (each a live composition) was the modal's first-paint cost.
  const [visibleCount, setVisibleCount] = useState(12);
  useEffect(() => {
    setVisibleCount(12);
  }, [query, nicheFilter]);
  // Quick preview (معاينة) — the gallery's live preview modal layered
  // OVER checkout; OrderModal stays mounted, so closing the preview
  // returns to the exact checkout progress (form + picker state).
  const [previewMeta, setPreviewMeta] = useState<StudioTemplateMeta | null>(null);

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
        nicheLabel(niche, 'ar'),
        nicheLabel(niche, 'en'),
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
        {en ? 'Your chosen template *' : 'القالب المختار لمتجرك *'}
      </label>

      {selected && !pickerOpen ? (
        <div className="flex items-center gap-3 p-2.5 border-2 border-[#D9722B] sketch-border-tag bg-orange-500/5 dark:bg-[#D9722B]/10">
          <TemplateMiniCover
            meta={selected}
            compact
            className="w-28 shrink-0 overflow-hidden rounded-lg border border-[#0F0F0F]/20 dark:border-[#333333]"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-heading font-black text-base text-[#0F0F0F] dark:text-white" dir="ltr">
                {templateDisplayName(selected.nameEn)}
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800/60 border border-zinc-200 dark:border-[#333333] text-zinc-700 dark:text-zinc-300">
                {nicheLabel(nicheOf(selected), lang)}
              </span>
            </div>
            <span className="text-[11px] font-black text-emerald-600 dark:text-emerald-400 flex items-center gap-1 mt-0.5">
              <Check className="w-3.5 h-3.5" strokeWidth={3} /> {en ? 'Selected' : 'محدد'}
            </span>
          </div>
          <span className="flex shrink-0 flex-col gap-1.5">
            <button
              type="button"
              onClick={() => {
                playClick();
                setPreviewMeta(selected);
              }}
              className="inline-flex min-h-11 items-center justify-center gap-1 text-xs font-black px-3 rounded-lg border-2 border-[#D9722B]/70 bg-orange-500/5 dark:bg-[#D9722B]/10 text-[#C2410C] dark:text-[#E88B4D] hover:bg-orange-500/10 transition-colors"
            >
              {en ? 'Preview' : 'معاينة'} <ArrowUpLeft className="w-3.5 h-3.5" strokeWidth={2.5} />
            </button>
            <button
              type="button"
              onClick={() => {
                playClick();
                setPickerOpen(true);
              }}
              className="min-h-11 text-xs font-black px-3 rounded-lg border-2 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#262626] text-[#0F0F0F] dark:text-white hover:bg-neutral-50 dark:hover:bg-[#2E2E2E] transition-colors"
            >
              {en ? 'Change template' : 'تغيير القالب'}
            </button>
          </span>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="relative">
            <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={en ? 'Search templates by name or niche' : 'ابحث عن قالب باسمه أو مجاله'}
              className="w-full pr-9 pl-3 py-2.5 text-sm font-bold border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-3 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white placeholder:text-[#141517]/35 dark:placeholder:text-white/35 focus:outline-hidden"
            />
          </div>

          {/* Category pills: clean horizontal scroll — scrollbar
              hidden, iOS progressive edge blur via FrostedScrollTrack
              (frosts only an edge with pills past it; the old static
              mask fade is gone), px-4 end padding + scroll-px so the
              first/last pill rests clear and is never clipped
              mid-word at rest. */}
          <FrostedScrollTrack edgeWidth={28} edgeBlur={6} className="flex gap-1.5 overscroll-x-contain touch-pan-x py-1 px-4 scroll-px-4">
            <button
              type="button"
              onClick={() => setNicheFilter('all')}
              className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap text-[11px] font-black px-3 rounded-full border-2 transition active:scale-95 ${
                nicheFilter === 'all'
                  ? 'bg-[#C2410C] text-white border-[#D9722B]'
                  : 'bg-white dark:bg-[#262626] text-[#0F0F0F] dark:text-slate-200 border-[#0F0F0F]/25 dark:border-[#333333]'
              }`}
            >
              {en ? 'All' : 'الكل'}
            </button>
            {availableNiches.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setNicheFilter(cat.id)}
                className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap text-[11px] font-black px-3 rounded-full border-2 transition active:scale-95 ${
                  nicheFilter === cat.id
                    ? 'bg-[#C2410C] text-white border-[#D9722B]'
                    : 'bg-white dark:bg-[#262626] text-[#0F0F0F] dark:text-slate-200 border-[#0F0F0F]/25 dark:border-[#333333]'
                }`}
              >
                {en ? cat.nameEn : cat.nameAr}
              </button>
            ))}
          </FrostedScrollTrack>

          <div
            className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[300px] overflow-y-auto overscroll-contain p-0.5"
            data-template-picker-grid
            data-first-page="12"
            onScroll={(e) => {
              const el = e.currentTarget;
              if (
                el.scrollTop + el.clientHeight >= el.scrollHeight - 240 &&
                visibleCount < filtered.length
              ) {
                setVisibleCount((c) => Math.min(c + 24, filtered.length));
              }
            }}
          >
            {filtered.slice(0, visibleCount).map((meta) => {
              const isSelected = meta.id === selectedId;
              return (
                <div
                  key={meta.id}
                  className={`relative border-2 sketch-border-tag overflow-hidden bg-white dark:bg-[#262626] transition-all ${
                    isSelected
                      ? 'border-[#D9722B] ring-2 ring-[#D9722B]'
                      : 'border-[#0F0F0F]/25 dark:border-[#333333] hover:border-[#D9722B]/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handlePick(meta)}
                    aria-pressed={isSelected}
                    aria-label={templateDisplayName(meta.nameEn)}
                    className="block w-full text-right transition-transform active:scale-[0.97]"
                  >
                    <TemplateMiniCover meta={meta} />
                    <span className="block p-1.5 ps-2">
                      <span
                        className="block font-heading font-black text-xs text-[#0F0F0F] dark:text-white truncate"
                        dir="ltr"
                      >
                        {templateDisplayName(meta.nameEn)}
                      </span>
                      <span className="inline-block mt-0.5 text-[11px] font-bold px-1.5 py-px rounded-full bg-zinc-100 dark:bg-zinc-800/60 border border-zinc-200 dark:border-[#333333] text-zinc-700 dark:text-zinc-300">
                        {nicheLabel(nicheOf(meta), lang)}
                      </span>
                    </span>
                  </button>
                  {isSelected && (
                    <span className="absolute top-8 start-2.5 z-10 text-[11px] font-black px-1.5 py-0.5 rounded-full bg-[#C2410C] text-white flex items-center gap-0.5 shadow">
                      <Check className="w-3 h-3" strokeWidth={3.5} /> {en ? 'Selected' : 'محدد'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      setPreviewMeta(meta);
                    }}
                    aria-label={`${en ? 'Preview' : 'معاينة'} ${templateDisplayName(meta.nameEn)}`}
                    className="absolute bottom-1.5 end-1.5 z-10 inline-flex min-h-11 items-center gap-0.5 text-[11px] font-black px-3 rounded-full border border-[#D9722B]/60 bg-white/90 dark:bg-[#1C1C1C]/90 backdrop-blur-sm text-[#C2410C] dark:text-[#E88B4D] shadow-sm hover:bg-orange-50 dark:hover:bg-[#2E2E2E] active:scale-95 transition"
                  >
                    {en ? 'Preview' : 'معاينة'} <ArrowUpLeft className="w-3 h-3" strokeWidth={2.5} />
                  </button>
                </div>
              );
            })}
            {filtered.length === 0 && (
              <p className="col-span-2 sm:col-span-3 text-center text-xs font-bold text-slate-500 dark:text-slate-400 py-6">
                {en ? 'No templates match your search — try another name or niche.' : 'لا توجد قوالب مطابقة لبحثك — جرّب اسماً أو مجالاً آخر.'}
              </p>
            )}
          </div>

          {visibleCount < filtered.length && (
            <button
              type="button"
              onClick={() => {
                playClick();
                setVisibleCount((c) => Math.min(c + 24, filtered.length));
              }}
              className="w-full min-h-11 text-xs font-black px-3 py-2 rounded-full border-2 border-[#0F0F0F]/25 dark:border-[#333333] bg-white dark:bg-[#262626] text-[#0F0F0F] dark:text-white transition-colors"
            >
              {en ? `Show more templates (${filtered.length - visibleCount} left)` : `عرض قوالب أكثر (${filtered.length - visibleCount} متبقي)`}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenStudio();
            }}
            className="w-full min-h-11 text-xs font-black px-3 rounded-full border-2 border-dashed border-[#D9722B]/70 text-[#C2410C] dark:text-[#E88B4D] bg-orange-500/5 dark:bg-[#D9722B]/10 hover:bg-orange-500/10 transition-colors"
          >
            {en ? 'Or open the Studio to customise a template first ↗' : 'أو افتح الاستوديو لتخصيص قالب أولاً ↗'}
          </button>
        </div>
      )}

      {error && (
        <p className="text-xs text-red-500 font-bold mt-1.5">{error}</p>
      )}

      {/* Quick preview over checkout — closing returns here with all
          checkout progress intact; «استخدام القالب» selects it. */}
      {previewMeta && (
        <TemplateLivePreviewModal
          template={previewMeta}
          initialMode="mobile"
          isDarkMode={
            typeof document !== 'undefined' &&
            document.documentElement.classList.contains('dark')
          }
          onClose={() => setPreviewMeta(null)}
          onUseTemplate={(templateId) => {
            setPreviewMeta(null);
            playClick();
            onSelect(templateId);
            setPickerOpen(false);
          }}
          onOpenLiveStore={() => setPreviewMeta(null)}
        />
      )}
    </div>
  );
};
