// Templates marketplace gallery (Worker E rework, 2026-12-10).
//
// The "قوالب المتاجر الحية" marketplace, adapted from the spec's Next.js
// reference into this Vite/React stack (no new deps — see index.css
// "MARKETPLACE GALLERY" + marketplaceControls.tsx for the adaptations).
//
// Zones:
//  1. Sticky header: dot-grid mark + bold heading + live counter capsule
//     (real count from STUDIO_TEMPLATES, updates when filtered) + the
//     global [ديسكتوب | موبايل] switcher. M toggles modes globally
//     (ignored while typing).
//  2. Category pills (real niches from the catalog + الأكثر استخداماً)
//     with a sliding orange pill + instant search.
//  3. 3-column grid, locked 16:10 stage per card. Desktop mode: full-bleed
//     live desktop render that gently auto-scrolls on hover + a
//     liquid-glass action capsule. Mobile mode: palette-tinted stage with
//     TWO upright iPhone 13 frames (home + checkout sheet). Footer below
//     the stage: bilingual title, niche • paradigm, tier pill, heart.
//  4. Live Preview Modal (TemplateLivePreviewModal) — mounted only when
//     opened, never per card in the grid.
//  5. Bottom dock: FloatingBottomNav (Split 2026 liquid-glass dock —
//     Worker F replaced the socket-circle dock; see that component).
//  6. Mobile <1024px: 56px sticky header + search sheet, swipeable pills,
//     full-width cards, always-visible thumb-action row.
//
// TIER DATA — there is NO tier/isPro field in StudioTemplateMeta (verified
// by grep: the meta has no tier at all). What exists: every template ships
// free with the package (the old card's showcase.023 "مجاني" badge;
// showcase.017 "شامل مجاناً بالباقة"), so the tier pill is مجاني for all
// templates, and جديد for the most recently added ones. "New" is the 22
// ids from the two 2026-12-10 pushes (Batch 14 + the 14-template push) —
// the only recency signal in the data; ids that no longer exist (dedup)
// simply never match. No Pro pill is rendered: no template carries Pro
// data, and inventing one would be fake.
//
// "الأكثر استخداماً" — no usage telemetry exists anywhere in the codebase
// (no order counts per template are read client-side), so the pill is a
// catalog-derived proxy: templates in the three largest niches by real
// catalog count, largest niche first. Flagged here so it can be wired to
// real order counts when telemetry lands — it is NOT real usage data.
//
// FOOTER TITLE — bilingual "زمان — Zaman" per the spec, which deviates
// from the #12 rule (English one-word display names only). The deviation
// is scoped to this catalog label; the storefront header inside the live
// renders still shows the English display name only.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpLeft,
  Heart,
  Moon,
  Rocket,
  Search,
  Sun,
  X,
} from 'lucide-react';
import type { TemplateId } from '../types';
import { STUDIO_TEMPLATES } from './FullPageStoreStudio';
import { TEMPLATE_NICHES_MAP, templateDisplayName, type StudioTemplateMeta } from './studioData';
import { STORE_CATEGORIES, storeNicheForTemplate, type StoreNicheId } from './storeCategories';
import { TemplateDesktopStage, TemplateMobileStage, templateCardTheme } from './templateCardComposition';
import { ModeSwitcher, SlidingPillRow, type PreviewMode } from './marketplaceControls';
import { TemplateLivePreviewModal } from './TemplateLivePreviewModal';
import { playClick, playPaperFlip } from '../utils/soundEffects';
import { useFavorites } from '../lib/favorites';
import { setDockOverlayOpen } from '../lib/dockOverlay';
import { useLanguage } from '../i18n';
import { tplBadge, tplDescription, tplName } from '../i18n/templateText';

// The 22 most recently added templates (2026-12-10): Batch 14
// (Athar, Diya, Madar, Nawah, Port, Meter, Safo, Rashfa) + the
// 14-template push (Mihwar, Nasaq, Kadr, Sabk, Fariq, Riwaq, Sarh, Nada,
// Hal, Naseej, Chroma, Ard, Numo, VoltLab). See the tier note above.
const NEW_TEMPLATE_IDS: ReadonlySet<string> = new Set([
  'athar', 'diya', 'madar', 'nawah', 'port', 'meter', 'safo', 'rashfa',
  'mihwar', 'nasaq', 'kadr', 'sabk', 'fariq', 'riwaq', 'sarh', 'nada',
  'hal', 'naseej', 'chroma', 'ard', 'numo', 'voltlab',
]);

interface TemplatesShowcasePageProps {
  onBackToHome: () => void;
  onSelectTemplateToStudio: (templateId: TemplateId) => void;
  onOpenLiveStore: (templateId: TemplateId) => void;
  onBuyTemplate: (templateId: TemplateId) => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  // Item 8 + 10 — favorites filter, controlled by App so the bottom nav's
  // احببته tab (#/templates/favorites) and this page's chip stay in sync.
  // The parent updates the hash when this changes; a reload on
  // #/templates/favorites re-opens the filter.
  favoritesOnly?: boolean;
  onFavoritesOnlyChange?: (showFavorites: boolean) => void;
}

export const TemplatesShowcasePage: React.FC<TemplatesShowcasePageProps> = ({
  onBackToHome,
  onSelectTemplateToStudio,
  onOpenLiveStore,
  onBuyTemplate,
  isDarkMode,
  onToggleDarkMode,
  favoritesOnly = false,
  onFavoritesOnlyChange,
}) => {
  const { t } = useLanguage();

  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  // Zone 1 — global preview mode (desktop | mobile). The grid stages and
  // the modal's viewport switcher both read it.
  const [previewMode, setPreviewMode] = useState<PreviewMode>('desktop');
  // Zone 4 — the template open in the live preview modal (null = closed).
  const [previewTemplate, setPreviewTemplate] = useState<StudioTemplateMeta | null>(null);
  // Zone 6 — mobile search sheet.
  const [searchSheetOpen, setSearchSheetOpen] = useState(false);
  // Split dock (Worker F, 2026-12-10): while the live preview modal or
  // the mobile search sheet is open the dock retracts so it never
  // collides with their CTAs (the dock counts open/close signals).
  // Cleanup balances the count if the page unmounts or navigates away
  // while one is open, so the dock never stays retracted.
  useEffect(() => {
    setDockOverlayOpen(previewTemplate != null);
    return () => setDockOverlayOpen(false);
  }, [previewTemplate]);
  useEffect(() => {
    setDockOverlayOpen(searchSheetOpen);
    return () => setDockOverlayOpen(false);
  }, [searchSheetOpen]);
  // Item 8 — liked ids live in localStorage ('sketch-favorites') via the
  // shared hook, so likes survive reloads and match the hearts on the
  // home grid.
  const { favorites, toggleFavorite, isFavorite } = useFavorites();

  const changeMode = useCallback((next: PreviewMode) => {
    setPreviewMode(next);
    // Haptic tick on the switch (mobile). No-op on desktop.
    try {
      navigator.vibrate?.(10);
    } catch {
      // Ignore — vibration is a nicety, never a failure.
    }
  }, []);

  const toggleMode = useCallback(() => {
    changeMode(previewMode === 'desktop' ? 'mobile' : 'desktop');
  }, [changeMode, previewMode]);

  // M toggles modes globally — ignored while typing in the search input
  // (or any input/textarea/select), and never with a modifier key.
  // e.code is layout-independent, so it works on Arabic keyboards too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyM' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      toggleMode();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleMode]);

  // Worker D 2026-12-10 — cursor tilt on template cards (desktop only).
  // The pointer position over a card writes --rx / --ry (max ±2deg); the
  // .fx-tilt-card rule turns them into a small rotateX/rotateY, so the
  // card follows the cursor like a physical card being held. Touch
  // pointers and prefers-reduced-motion are ignored — the card stays flat.
  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--ry', `${(px * 4).toFixed(2)}deg`);
    el.style.setProperty('--rx', `${(-py * 4).toFixed(2)}deg`);
  };
  const handleCardPointerLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.style.setProperty('--rx', '0deg');
    e.currentTarget.style.setProperty('--ry', '0deg');
  };

  // Category filter built from the 20 store niches (Task 5): every template
  // resolves to exactly one niche via storeNicheForTemplate() (legacy niche
  // map -> curated overrides -> meta category -> id heuristics). Only
  // non-empty niches get a pill; each pill shows its template count.
  const nicheOf = (tmpl: (typeof STUDIO_TEMPLATES)[number]): StoreNicheId =>
    storeNicheForTemplate(TEMPLATE_NICHES_MAP[tmpl.id], tmpl.category, tmpl.id);

  // Per-template search index (built once per language): niche, layout
  // family ("paradigm") and one lowercase haystack covering nameAr,
  // nameEn, description, badge, tag, niche label and family label, so
  // instant search is a single substring test per template.
  const searchIndex = useMemo(
    () =>
      STUDIO_TEMPLATES.map((tmpl) => {
        const niche = nicheOf(tmpl);
        const family = templateCardTheme(tmpl).family;
        const haystack = [
          tmpl.name,
          tmpl.nameEn,
          tplName(tmpl, t),
          tplDescription(tmpl, t),
          tplBadge(tmpl, t),
          tmpl.tag,
          tmpl.categoryBadge,
          t(`categories.${niche}`),
          niche,
          t(`layoutChooser.family.${family}`),
          family,
        ]
          .join(' ')
          .toLowerCase();
        return { tmpl, niche, family, haystack };
      }),
    // nicheOf is a stable local helper; t changes with the language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t],
  );

  const nicheCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of searchIndex) {
      counts.set(entry.niche, (counts.get(entry.niche) ?? 0) + 1);
    }
    return counts;
  }, [searchIndex]);

  // "الأكثر استخداماً" proxy (see the header note): the three largest
  // niches by real catalog count; ties break by catalog order so the
  // set is stable across renders and languages.
  const mostUsedNiches = useMemo(() => {
    const ranked = STORE_CATEGORIES.filter((c) => (nicheCounts.get(c.id) ?? 0) > 0).sort((a, b) => {
      const diff = (nicheCounts.get(b.id) ?? 0) - (nicheCounts.get(a.id) ?? 0);
      return diff !== 0 ? diff : STORE_CATEGORIES.indexOf(a) - STORE_CATEGORIES.indexOf(b);
    });
    return new Set(ranked.slice(0, 3).map((c) => c.id));
  }, [nicheCounts]);

  const mostUsedCount = useMemo(() => {
    let n = 0;
    for (const id of mostUsedNiches) n += nicheCounts.get(id) ?? 0;
    return n;
  }, [mostUsedNiches, nicheCounts]);

  const categories = [
    { id: 'all', label: t('categories.all', { count: STUDIO_TEMPLATES.length }) },
    ...STORE_CATEGORIES.filter((c) => (nicheCounts.get(c.id) ?? 0) > 0).map((c) => ({
      id: c.id,
      label: `${t(`categories.${c.id}`)} (${nicheCounts.get(c.id) ?? 0})`,
    })),
  ];
  // The pills row is الكل + niches + الأكثر استخداماً (last).
  const pillItems = [
    ...categories,
    { id: 'most-used', label: `${t('gallery.mostUsed')} (${mostUsedCount})` },
  ];
  const pillActiveIndex = Math.max(
    0,
    pillItems.findIndex((p) => p.id === selectedCategoryFilter),
  );

  // Issue 3 — a category pill must leave the favorites view. The pills
  // promise "all templates in this category" (their labels count ALL
  // templates, e.g. الكل (186 قالباً)), but favoritesOnly stayed on when
  // the page was opened via #/templates/favorites, so clicking الكل (or
  // any category) from the favorites view only re-filtered the liked
  // templates and the URL stayed on #/templates/favorites — the pill
  // looked dead. Clearing it here goes through onFavoritesOnlyChange,
  // which in App sets the state AND moves the hash to #/templates, so
  // the route check, the bottom nav tab and a reload all agree.
  const selectCategory = (catId: string) => {
    playPaperFlip();
    if (favoritesOnly) onFavoritesOnlyChange?.(false);
    setSelectedCategoryFilter(catId);
  };

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const out = searchIndex
      .filter(({ tmpl, niche, haystack }) => {
        if (favoritesOnly && !favorites.includes(tmpl.id)) return false;
        if (selectedCategoryFilter === 'most-used') {
          if (!mostUsedNiches.has(niche)) return false;
        } else if (selectedCategoryFilter !== 'all' && niche !== selectedCategoryFilter) {
          return false;
        }
        if (q !== '' && !haystack.includes(q)) return false;
        return true;
      })
      .map(({ tmpl, niche }) => ({ tmpl, niche }));
    // Most-used sorts largest niche first (stable: catalog order inside
    // a niche is kept).
    if (selectedCategoryFilter === 'most-used') {
      out.sort((a, b) => (nicheCounts.get(b.niche) ?? 0) - (nicheCounts.get(a.niche) ?? 0));
    }
    return out.map(({ tmpl }) => tmpl);
  }, [searchIndex, favoritesOnly, favorites, selectedCategoryFilter, mostUsedNiches, nicheCounts, searchQuery]);

  const isFiltered =
    favoritesOnly || selectedCategoryFilter !== 'all' || searchQuery.trim() !== '';
  const counterLabel = isFiltered
    ? t('gallery.countFiltered', { shown: filteredTemplates.length, total: STUDIO_TEMPLATES.length })
    : t('gallery.countAll', { count: STUDIO_TEMPLATES.length });

  const clearAllFilters = () => {
    playClick();
    setSearchQuery('');
    if (favoritesOnly) onFavoritesOnlyChange?.(false);
    setSelectedCategoryFilter('all');
  };

  const openPreview = (tmpl: StudioTemplateMeta) => {
    playClick();
    setPreviewTemplate(tmpl);
  };
  const useTemplate = (tmpl: StudioTemplateMeta) => {
    playClick();
    onSelectTemplateToStudio(tmpl.id);
  };

  // Shared search input (desktop row + mobile sheet share the state).
  const searchInput = (autoFocus: boolean, id: string) => (
    <div className="relative w-full">
      <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        id={id}
        type="text"
        placeholder={t('gallery.searchPlaceholder')}
        value={searchQuery}
        autoFocus={autoFocus}
        onChange={(e) => setSearchQuery(e.target.value)}
        className={`w-full rounded-full border py-2.5 pr-10 pl-10 text-xs font-bold outline-none transition-all focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 ${
          isDarkMode
            ? 'border-[#2A2A2A] bg-[#1C1C1C] text-white placeholder-slate-500'
            : 'border-[var(--mk-hairline)] bg-white text-[#141517] placeholder-slate-400'
        }`}
      />
      {searchQuery !== '' && (
        <button
          type="button"
          onClick={() => setSearchQuery('')}
          title={t('gallery.searchClear')}
          aria-label={t('gallery.searchClear')}
          className="absolute left-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-black/5 text-slate-500 hover:bg-black/10 hover:text-[#141517]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );

  return (
    <div
      className={`mk-dot-grid min-h-screen font-body antialiased selection:bg-[#D9722B] selection:text-white pb-32 ${
        isDarkMode ? 'text-white' : 'text-[#0F0F0F]'
      }`}
    >
      {/* ======================================================== */}
      {/* Zone 1 — STICKY MARKETPLACE HEADER (56px on mobile) */}
      {/* ======================================================== */}
      <header
        className={`fx-glass sticky top-0 z-40 border-b backdrop-blur-md transition-colors ${
          isDarkMode ? 'border-[#262626] bg-[#111111]/90' : 'border-[var(--mk-hairline)] bg-[#FAF9F6]/90'
        }`}
      >
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 sm:gap-3 sm:px-6 lg:h-[68px]">
          <button
            onClick={() => {
              playClick();
              onBackToHome();
            }}
            title={t('hero.003')}
            aria-label={t('hero.003')}
            className={`fx-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${
              isDarkMode
                ? 'border-[#2A2A2A] bg-[#1C1C1C] text-slate-200 hover:bg-[#262626]'
                : 'border-[var(--mk-hairline)] bg-white text-[#141517] hover:bg-[#F97316]/10'
            }`}
          >
            <ArrowRight className="h-4 w-4" />
          </button>

          {/* Dot-grid mark + bold heading + live counter capsule. */}
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="grid shrink-0 grid-cols-3 gap-[3px] rounded-xl border border-[var(--mk-hairline)] bg-[#F97316]/10 p-2"
            >
              {Array.from({ length: 9 }).map((_, i) => (
                <span key={i} className="h-[5px] w-[5px] rounded-full bg-[#F97316]" />
              ))}
            </span>
            <h1 className="truncate text-lg font-black tracking-tight sm:text-xl lg:text-[26px]">
              {t('gallery.title')}
            </h1>
            <span
              className={`hidden shrink-0 rounded-full px-3 py-1 text-[11px] font-bold whitespace-nowrap md:inline-flex ${
                isDarkMode ? 'bg-white/10 text-slate-200' : 'bg-[#141517]/5 text-slate-600'
              }`}
            >
              {counterLabel}
            </span>
          </div>

          <div className="flex-1" />

          {/* Global preview switcher (compact = icons only on mobile). */}
          <ModeSwitcher
            mode={previewMode}
            onChange={changeMode}
            desktopLabel={t('gallery.modeDesktop')}
            mobileLabel={t('gallery.modeMobile')}
            isDarkMode={isDarkMode}
          />

          {/* Zone 6 — mobile search icon (opens the search sheet). */}
          <button
            type="button"
            onClick={() => {
              playClick();
              setSearchSheetOpen((v) => !v);
            }}
            title={t('gallery.searchTitle')}
            aria-label={t('gallery.searchTitle')}
            aria-expanded={searchSheetOpen}
            className={`fx-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors lg:hidden ${
              isDarkMode
                ? 'border-[#2A2A2A] bg-[#1C1C1C] text-slate-200 hover:bg-[#262626]'
                : 'border-[var(--mk-hairline)] bg-white text-[#141517] hover:bg-[#F97316]/10'
            }`}
          >
            <Search className="h-4 w-4" />
          </button>

          {/* Theme toggle */}
          <button
            onClick={() => {
              playClick();
              onToggleDarkMode();
            }}
            title={isDarkMode ? t('nav.012') : t('nav.013')}
            aria-label={isDarkMode ? t('nav.012') : t('nav.013')}
            className={`fx-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${
              isDarkMode
                ? 'border-[#2A2A2A] bg-[#1C1C1C] text-slate-200 hover:bg-[#262626]'
                : 'border-[var(--mk-hairline)] bg-white text-[#141517] hover:bg-[#F97316]/10'
            }`}
          >
            {isDarkMode ? <Sun className="h-4 w-4 text-[#D9722B]" /> : <Moon className="h-4 w-4 text-slate-800" />}
          </button>

          {/* Direct buy CTA (desktop). */}
          <button
            onClick={() => {
              playClick();
              onBuyTemplate('kaira-fashion');
            }}
            className="fx-btn hidden items-center gap-1.5 rounded-full bg-[#F97316] px-4 py-2.5 text-xs font-black whitespace-nowrap text-white transition-colors hover:bg-[#EA580C] active:scale-95 md:flex"
          >
            <Rocket className="h-4 w-4" />
            <span>{t('showcase.008')}</span>
          </button>
        </div>
      </header>

      {/* Zone 6 — mobile search sheet (under the sticky header). */}
      {searchSheetOpen && (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0 z-40 bg-black/30 lg:hidden"
            onClick={() => setSearchSheetOpen(false)}
          />
          <div
            className={`fixed inset-x-0 top-14 z-50 border-b p-3 shadow-lg lg:hidden ${
              isDarkMode ? 'border-[#2A2A2A] bg-[#1C1C1C]' : 'border-[var(--mk-hairline)] bg-white'
            }`}
          >
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">{searchInput(true, 'gallery-search-mobile')}</div>
              <button
                type="button"
                onClick={() => setSearchSheetOpen(false)}
                aria-label={t('gallery.modalClose')}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
                  isDarkMode ? 'border-[#2A2A2A] text-slate-200' : 'border-[var(--mk-hairline)] text-slate-600'
                }`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </>
      )}

      <main className="mx-auto max-w-7xl px-4 sm:px-6">
        {/* ======================================================== */}
        {/* Zone 2 — SEARCH + CATEGORY PILLS */}
        {/* ======================================================== */}
        <section className="pt-5 lg:pt-6">
          {/* Desktop search (mobile uses the sheet from the header). */}
          <div className="hidden max-w-md lg:block">{searchInput(false, 'gallery-search-desktop')}</div>

          {/* Swipeable pills row: favorites chip + sliding-pill categories. */}
          <div className="no-scrollbar mt-4 -mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            {/* Item 8 — favorites filter chip (the heart is the section's
                logo). Same on/off treatment as the category pills; the
                count is the live number of liked templates. */}
            <button
              type="button"
              onClick={() => {
                playPaperFlip();
                onFavoritesOnlyChange?.(!favoritesOnly);
              }}
              aria-pressed={favoritesOnly}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-black whitespace-nowrap transition-all active:scale-95 ${
                favoritesOnly
                  ? 'bg-[#F97316] text-white shadow-[0_6px_16px_-6px_rgba(249,115,22,0.55)]'
                  : isDarkMode
                    ? 'border border-[#2A2A2A] bg-[#1C1C1C] text-slate-300 hover:border-[#F97316]'
                    : 'border border-[var(--mk-hairline)] bg-white text-slate-700 hover:border-[#F97316]'
              }`}
            >
              <Heart className={`h-4 w-4 shrink-0 ${favoritesOnly ? 'fill-white text-white' : 'text-[#F97316]'}`} />
              {t('favorites.001')} ({favorites.length})
            </button>
            <SlidingPillRow
              activeIndex={pillActiveIndex}
              pillClassName="rounded-full bg-[#F97316] shadow-[0_6px_16px_-6px_rgba(249,115,22,0.55)]"
              className="flex shrink-0 items-center gap-1"
            >
              {pillItems.map((pill, idx) => {
                const isSelected = selectedCategoryFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    data-pill-idx={idx}
                    onClick={() => selectCategory(pill.id)}
                    className={`relative z-[1] rounded-full px-3.5 py-2 text-xs font-black whitespace-nowrap transition-colors duration-200 ${
                      isSelected
                        ? 'text-white'
                        : isDarkMode
                          ? 'text-slate-400 hover:text-white'
                          : 'text-slate-600 hover:text-[#141517]'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </SlidingPillRow>
          </div>
        </section>

        {/* ======================================================== */}
        {/* Zone 3 — TEMPLATE GRID (locked 16:10 stages) */}
        {/* ======================================================== */}
        <section className="pt-5 pb-8">
          {filteredTemplates.length === 0 ? (
            favoritesOnly ? (
              /* Item 8 — favorites empty state: the heart is the section's
                  logo, so the empty state is built around it. */
              <div
                className={`site-reveal rounded-[20px] border p-8 text-center sm:p-12 ${
                  isDarkMode ? 'border-[#2A2A2A] bg-[#1C1C1C]' : 'border-[var(--mk-hairline)] bg-white'
                }`}
              >
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#F97316]/30 bg-[#F97316]/10">
                  <Heart className="h-8 w-8 text-[#F97316]" />
                </div>
                <h3 className="mt-4 text-lg font-black sm:text-2xl">{t('favorites.003')}</h3>
                <p className="mx-auto mt-2 max-w-md text-xs font-bold leading-relaxed opacity-80 sm:text-sm">
                  {t('favorites.002')}
                </p>
                <button
                  onClick={clearAllFilters}
                  className="fx-btn mt-5 rounded-full bg-[#F97316] px-5 py-2.5 text-xs font-black text-white transition-colors hover:bg-[#EA580C] active:scale-95"
                >
                  {t('categories.all', { count: STUDIO_TEMPLATES.length })}
                </button>
              </div>
            ) : (
              /* A search/category combination with no matches used to
                  render a blank grid. Show the query and a way out. */
              <div
                className={`site-reveal rounded-[20px] border p-8 text-center sm:p-12 ${
                  isDarkMode ? 'border-[#2A2A2A] bg-[#1C1C1C]' : 'border-[var(--mk-hairline)] bg-white'
                }`}
              >
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#F97316]/30 bg-[#F97316]/10">
                  <Search className="h-8 w-8 text-[#F97316]" />
                </div>
                {searchQuery !== '' && (
                  <p dir="ltr" className="mx-auto mt-4 max-w-md truncate text-sm font-black sm:text-base">
                    “{searchQuery}”
                  </p>
                )}
                <p className="mx-auto mt-2 max-w-md text-xs font-bold leading-relaxed opacity-80 sm:text-sm">
                  {t('gallery.noResults')}
                </p>
                <button
                  onClick={clearAllFilters}
                  className="fx-btn mt-5 rounded-full bg-[#F97316] px-5 py-2.5 text-xs font-black text-white transition-colors hover:bg-[#EA580C] active:scale-95"
                >
                  {t('gallery.clearFilters')}
                </button>
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
              {filteredTemplates.map((tmpl, idx) => {
                const isLiked = isFavorite(tmpl.id);
                const theme = templateCardTheme(tmpl);
                const isNew = NEW_TEMPLATE_IDS.has(tmpl.id);
                const niche = nicheOf(tmpl);
                return (
                  <article
                    key={tmpl.id}
                    onPointerMove={handleCardPointerMove}
                    onPointerLeave={handleCardPointerLeave}
                    className={`site-reveal fx-tilt-card group relative flex flex-col rounded-[20px] border border-[var(--mk-hairline)] bg-[var(--mk-card)] p-3.5 shadow-[0_8px_20px_-12px_rgba(20,21,23,0.14)] transition-all duration-300 hover:-translate-y-1 hover:border-[1.5px] hover:border-[#F97316] hover:shadow-[0_18px_36px_-16px_rgba(20,21,23,0.28)] motion-reduce:transform-none`}
                    style={{ animationDelay: `${Math.min(idx, 12) * 60}ms` }}
                  >
                    {/* Locked 16:10 preview stage. */}
                    <div className="relative aspect-[16/10] overflow-hidden rounded-[14px]">
                      {previewMode === 'desktop' ? (
                        <TemplateDesktopStage template={tmpl} />
                      ) : (
                        <TemplateMobileStage template={tmpl} />
                      )}
                      {/* Hover action capsule (fine pointers only — touch
                          gets the always-visible thumb row below). */}
                      <div className="mk-action-capsule absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
                        <div className="marketplace-liquid-glass flex items-center gap-1.5 rounded-full p-1.5">
                          <button
                            type="button"
                            onClick={() => openPreview(tmpl)}
                            className="fx-btn flex items-center gap-1.5 rounded-full px-3 py-2 text-[11px] font-black whitespace-nowrap text-[#141517] transition-colors hover:bg-black/5"
                          >
                            <ArrowUpLeft className="h-3.5 w-3.5" />
                            <span>
                              {previewMode === 'desktop' ? t('gallery.livePreview') : t('gallery.mobilePreview')}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => useTemplate(tmpl)}
                            className="fx-btn flex items-center gap-1.5 rounded-full bg-[#F97316] px-3 py-2 text-[11px] font-black whitespace-nowrap text-white transition-colors hover:bg-[#EA580C]"
                          >
                            <span>{t('gallery.useTemplate')}</span>
                            <ArrowLeft className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Metadata footer — strictly below the stage, never
                        overlaid on the artwork. */}
                    <div className="flex flex-col gap-1 px-1 pt-3.5">
                      <h3 className="truncate text-[15px] leading-snug font-black" dir="auto">
                        {tmpl.name} — {templateDisplayName(tmpl.nameEn)}
                      </h3>
                      <p className="truncate text-xs font-bold" style={{ color: 'var(--mk-muted)' }}>
                        {t(`categories.${niche}`)} • {t(`layoutChooser.family.${theme.family}`)}
                      </p>
                      <div className="flex items-center gap-2 pt-1.5">
                        <div className="ms-auto flex items-center gap-2">
                          {isNew ? (
                            <span className="rounded-full border border-[#F97316]/30 bg-[#F97316]/10 px-2.5 py-1 text-[11px] font-black whitespace-nowrap text-[#C2410C] dark:text-[#FDBA74]">
                              🔥 {t('gallery.tierNew')}
                            </span>
                          ) : (
                            <span className="rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-2.5 py-1 text-[11px] font-black whitespace-nowrap text-[#0B7A55] dark:text-[#6EE7B7]">
                              {t('gallery.tierFree')}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              playClick();
                              toggleFavorite(tmpl.id);
                            }}
                            aria-pressed={isLiked}
                            aria-label={t('showcase.004')}
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-transform hover:scale-110 active:scale-95 ${
                              isDarkMode
                                ? 'border-[#2A2A2A] bg-[#262626]'
                                : 'border-[var(--mk-hairline)] bg-white'
                            }`}
                          >
                            <Heart
                              key={isLiked ? 'liked' : 'unliked'}
                              className={`h-4 w-4 ${
                                isLiked
                                  ? 'mk-heart-pop fill-[#F97316] text-[#F97316]'
                                  : 'text-slate-400'
                              }`}
                            />
                          </button>
                        </div>
                      </div>

                      {/* Zone 6 — always-visible thumb-action row (touch). */}
                      <div className="mk-thumb-actions grid grid-cols-2 gap-2 pt-2 lg:hidden">
                        <button
                          type="button"
                          onClick={() => openPreview(tmpl)}
                          className={`fx-btn flex items-center justify-center gap-1.5 rounded-full border px-3 py-2.5 text-xs font-black active:scale-95 ${
                            isDarkMode
                              ? 'border-[#2A2A2A] bg-[#262626] text-white'
                              : 'border-[var(--mk-hairline)] bg-white text-[#141517]'
                          }`}
                        >
                          <ArrowUpLeft className="h-4 w-4 text-[#F97316]" />
                          <span>
                            {previewMode === 'desktop' ? t('gallery.livePreview') : t('gallery.mobilePreview')}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => useTemplate(tmpl)}
                          className="fx-btn flex items-center justify-center gap-1.5 rounded-full bg-[#F97316] px-3 py-2.5 text-xs font-black text-white active:scale-95"
                        >
                          <span>{t('gallery.useTemplate')}</span>
                          <ArrowLeft className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Zone 4 — live preview modal (mounted only when opened). */}
      {previewTemplate && (
        <TemplateLivePreviewModal
          template={previewTemplate}
          initialMode={previewMode}
          isDarkMode={isDarkMode}
          onClose={() => setPreviewTemplate(null)}
          onUseTemplate={(id) => {
            setPreviewTemplate(null);
            onSelectTemplateToStudio(id as TemplateId);
          }}
          onOpenLiveStore={(id) => {
            setPreviewTemplate(null);
            onOpenLiveStore(id as TemplateId);
          }}
        />
      )}
    </div>
  );
};
