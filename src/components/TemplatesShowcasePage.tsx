// Templates marketplace gallery (Worker E rework, 2026-12-10).
//
// The "قوالب المتاجر الحية" marketplace, adapted from the spec's Next.js
// reference into this Vite/React stack (no new deps — see index.css
// "MARKETPLACE GALLERY" + marketplaceControls.tsx for the adaptations).
//
// Zones:
//  1. Sticky header, ONE clean row (Module 2, 2026-12-14): back arrow
//     + heading (القوالب on phones) + count pill (real count from
//     STUDIO_TEMPLATES, updates when filtered) | global [ديسكتوب |
//     موبايل] switcher + search toggle (search bar expands below the
//     row). No امتلك متجرك / امتلك موقعك الآن CTA in this header.
//     M toggles modes globally (ignored while typing).
//  2. Category pills (real niches from the catalog + الأقسام الأكبر)
//     with a sliding orange pill + instant search.
//  3. 3-column grid, locked 16:10 stage per card. Desktop mode: full-bleed
//     live desktop render that gently auto-scrolls on hover + a
//     liquid-glass action capsule. Mobile mode: palette-tinted stage with
//     TWO upright iPhone frames, staggered (right/home higher, left/
//     spotlight lower — never single/tilted/bento). Footer below the
//     stage: English one-word title, niche • paradigm, tier pill, heart.
//  4. Live Preview Modal (TemplateLivePreviewModal) — mounted only when
//     opened, never per card in the grid.
//  5. Bottom dock: FloatingBottomNav (Split 2026 liquid-glass dock —
//     Worker F replaced the socket-circle dock; see that component).
//  6. Mobile <1024px: 52px sticky header row, swipeable pills with
//     arrows outside the scroll area, full-width cards, always-visible
//     thumb-action row.
//
// TIER DATA — there is NO tier/isPro field in StudioTemplateMeta (verified
// by grep: the meta has no tier at all). What exists: every template ships
// free with the package, so the tier pill is مجاني for all templates
// except جديد for the most recently added ones (23 ids: the two
// 2026-12-10 pushes + Inferno 2026-12-15; catalog 144 = 23 جديد +
// 121 مجاني while ENABLE_PRO_TIER=false). The set lives in
// templateCardComposition.tsx (NEW_TEMPLATE_IDS / templateTierFor,
// next to the shared TemplateMarketplaceCard); Pro data stays intact
// behind the flag and no Pro pill renders while it is off.
//
// "الأقسام الأكبر" (gallery.mostUsed) — no usage telemetry exists
// anywhere in the codebase (no order counts per template are read
// client-side), so the pill is honestly labelled for what it is:
// templates in the three largest niches by real catalog count,
// largest niche first. It must never be relabelled "الأكثر استخداماً"
// until real order counts back it.
//
// FOOTER TITLE — English one-word display name only (#12, Kareem
// 2026-12-12, no exceptions); the Arabic meta.name is a hidden search
// keyword only and is never rendered as a template name.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Heart,
  Search,
  X,
} from 'lucide-react';
import type { TemplateId } from '../types';
import { STUDIO_TEMPLATES } from './FullPageStoreStudio';
import { TEMPLATE_CATALOG_INDEX, TEMPLATE_NICHES_MAP, type StudioTemplateMeta } from './studioData';
import { STORE_CATEGORIES, storeNicheForTemplate, type StoreNicheId } from './storeCategories';
import { NEW_TEMPLATE_IDS, TemplateMarketplaceCard, templateCardTheme } from './templateCardComposition';
import { ModeSwitcher, SlidingPillRow, type PreviewMode } from './marketplaceControls';
import { TemplateLivePreviewModal } from './TemplateLivePreviewModal';
import { interleaveWithFlagshipPins } from '../utils/interleave-templates';
import { playClick, playPaperFlip } from '../utils/soundEffects';
import { useFavorites } from '../lib/favorites';
import { useDockOverlaySignal } from '../lib/dockOverlay';
import { useLanguage } from '../i18n';
import { tplBadge, tplDescription, tplName } from '../i18n/templateText';
import { HorizontalCategoryScroller } from './HorizontalCategoryScroller';
import { SketchButton } from './ui/SketchButton';
import {
  effectiveOrder,
  isTemplateVisible,
  useTemplateOverrides,
  visibleTemplateCount,
} from '../lib/templateOverrides';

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

/** Arabic-aware search folding: ة/ه, ي/ى, إ/أ/آ/ا, ؤ/و, ئ/ي and
 *  diacritics/tatweel all match, so "عبايه" finds "عباية" and a query
 *  typed without hamza still hits. Applied to BOTH haystack and query. */
const normalizeSearchText = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');

export const TemplatesShowcasePage: React.FC<TemplatesShowcasePageProps> = ({
  onBackToHome,
  onSelectTemplateToStudio,
  onOpenLiveStore,
  // onBuyTemplate / onToggleDarkMode stay in the props interface (App
  // passes them) but are no longer destructured: Module 2 (2026-12-14)
  // removed BOTH header CTAs (امتلك متجرك / امتلك موقعك الآن) and the
  // theme toggle so the header is one clean row — back, title, count
  // pill, device toggle, search toggle.
  isDarkMode,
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
  // Module 2 — header search toggle: the search bar expands below the
  // single header row (inside the sticky header) at every width.
  const [searchOpen, setSearchOpen] = useState(false);
  // Split dock (Worker F, 2026-12-10): while the live preview modal is
  // open the dock retracts so it never collides with its CTAs (the
  // dock counts open/close signals). The signal hook fires exactly
  // once per transition and balances the count if the page unmounts
  // or navigates away while it is open, so the dock never stays
  // retracted. The inline search bar needs no signal — it lives in
  // the header, far from the dock.
  useDockOverlaySignal(previewTemplate != null);
  // Item 8 — liked ids live in localStorage ('sketch-favorites') via the
  // shared hook, so likes survive reloads and match the hearts on the
  // home grid.
  const { favorites, toggleFavorite, isFavorite } = useFavorites();
  // M6: published template overrides (hidden / display_order / niche /
  // copy) merge live; zero overrides = the exact pre-M6 gallery.
  const templateOverrides = useTemplateOverrides();
  const publicCount = visibleTemplateCount(STUDIO_TEMPLATES, templateOverrides);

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

  // Category filter built from the 20 store niches (Task 5): every template
  // resolves to exactly one niche via storeNicheForTemplate() (legacy niche
  // map -> curated overrides -> meta category -> id heuristics). Only
  // non-empty niches get a pill; each pill shows its template count.
  const nicheOf = (tmpl: (typeof STUDIO_TEMPLATES)[number]): StoreNicheId =>
    (templateOverrides.get(tmpl.id)?.layoutConfig?.nicheId as StoreNicheId | undefined) ??
    storeNicheForTemplate(TEMPLATE_NICHES_MAP[tmpl.id], tmpl.category, tmpl.id);

  // Per-template search index (built once per language): niche, layout
  // family ("paradigm") and one lowercase haystack covering nameAr,
  // nameEn, description, badge, tag, niche label and family label, so
  // instant search is a single substring test per template.
  const searchIndex = useMemo(
    () =>
      STUDIO_TEMPLATES.filter((tmpl) => isTemplateVisible(tmpl.id, templateOverrides)).map((tmpl) => {
        const niche = nicheOf(tmpl);
        // One theme resolution per template: family + dark drive both the
        // search haystack (family label) and the default-order interleave
        // (family fallback + stage theme) below.
        const theme = templateCardTheme(tmpl);
        const family = theme.family;
        const haystack = [
          tmpl.id,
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
        const normalizedHaystack = normalizeSearchText(haystack);
        return { tmpl, niche, family, dark: theme.dark, haystack: normalizedHaystack };
      }),
    // nicheOf reads templateOverrides; t changes with the language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, templateOverrides],
  );

  const nicheCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of searchIndex) {
      counts.set(entry.niche, (counts.get(entry.niche) ?? 0) + 1);
    }
    return counts;
  }, [searchIndex]);

  // "الأقسام الأكبر" (see the header note): the three largest
  // niches by real catalog count; ties break by catalog order so the
  // set is stable across renders and languages.
  const mostUsedNiches = useMemo(() => {
    const ranked = STORE_CATEGORIES.filter((c) => (nicheCounts.get(c.id) ?? 0) > 0).sort((a, b) => {
      const diff = (nicheCounts.get(b.id) ?? 0) - (nicheCounts.get(a.id) ?? 0);
      return diff !== 0 ? diff : STORE_CATEGORIES.indexOf(a) - STORE_CATEGORIES.indexOf(b);
    });
    return new Set(ranked.slice(0, 3).map((c) => c.id));
  }, [nicheCounts]);

  // Favorites chip count = favorites that are actually visible in the
  // catalog right now. favorites.length also counts stale ids (deduped
  // templates from an old visit, admin-hidden ones), which made the
  // chip promise more cards than the favorites grid could show.
  const visibleFavoritesCount = useMemo(
    () => searchIndex.filter(({ tmpl }) => favorites.includes(tmpl.id)).length,
    [searchIndex, favorites],
  );

  const mostUsedCount = useMemo(() => {
    let n = 0;
    for (const id of mostUsedNiches) n += nicheCounts.get(id) ?? 0;
    return n;
  }, [mostUsedNiches, nicheCounts]);

  const categories = [
    { id: 'all', label: t('categories.all', { count: publicCount }) },
    ...STORE_CATEGORIES.filter((c) => (nicheCounts.get(c.id) ?? 0) > 0).map((c) => ({
      id: c.id,
      label: `${t(`categories.${c.id}`)} (${nicheCounts.get(c.id) ?? 0})`,
    })),
  ];
  // The pills row is الكل + niches + الأقسام الأكبر (last).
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
    const q = normalizeSearchText(searchQuery.trim());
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
      .map(({ tmpl, niche, family, dark }) => ({ tmpl, niche, family, dark }));
    // Default "الكل" ONLY (Module 2, 2026-12-13; top-8 showcase
    // 2026-12-14; Inferno 2026-12-15): Naseem, Inferno, Maskan,
    // Codebase, Kicks, Nabta, Sitra, Sketch, Volt pinned (Maskan is
    // absent from the catalog — deduped 2026-12-10 — so its pin is
    // skipped and the eight present flagships take positions 1-8; see
    // interleave-templates.ts), the rest interleaved for grid
    // diversity (no two horizontally adjacent cards share an
    // archetype or a stage theme), Darb strictly last (#144).
    if (selectedCategoryFilter === 'all' && !favoritesOnly && q === '') {
      // M6: once Kareem publishes any override, الكل respects the
      // effective display_order (Darb defaults to 144, last) instead
      // of the diversity interleave.
      if (templateOverrides.size > 0) {
        const defaultIndex = new Map(STUDIO_TEMPLATES.map((tmpl, i) => [tmpl.id, i] as const));
        return [...out]
          .sort((a, b) => {
            const diff =
              effectiveOrder(a.tmpl.id, defaultIndex.get(a.tmpl.id) ?? 0, templateOverrides) -
              effectiveOrder(b.tmpl.id, defaultIndex.get(b.tmpl.id) ?? 0, templateOverrides);
            if (diff !== 0) return diff;
            const aExplicit = templateOverrides.get(a.tmpl.id)?.displayOrder != null ? 0 : 1;
            const bExplicit = templateOverrides.get(b.tmpl.id)?.displayOrder != null ? 0 : 1;
            return aExplicit !== bExplicit
              ? aExplicit - bExplicit
              : (defaultIndex.get(a.tmpl.id) ?? 0) - (defaultIndex.get(b.tmpl.id) ?? 0);
          })
          .map(({ tmpl }) => tmpl);
      }
      return interleaveWithFlagshipPins(
        out.map(({ tmpl, family, dark }) => ({
          id: tmpl.id,
          family,
          stageTheme: dark ? ('dark' as const) : ('light' as const),
          tmpl,
        })),
      ).map((entry) => entry.tmpl);
    }
    // Filtered views, search, favorites and "الأقسام الأكبر" keep the
    // raw catalog order (STUDIO_TEMPLATES itself is flagship-pinned, so
    // restore catalog position explicitly — Darb is not forced last
    // inside its own category).
    out.sort(
      (a, b) =>
        (TEMPLATE_CATALOG_INDEX.get(a.tmpl.id) ?? 0) -
        (TEMPLATE_CATALOG_INDEX.get(b.tmpl.id) ?? 0),
    );
    // Most-used sorts largest niche first (stable: catalog order inside
    // a niche is kept).
    if (selectedCategoryFilter === 'most-used') {
      out.sort((a, b) => (nicheCounts.get(b.niche) ?? 0) - (nicheCounts.get(a.niche) ?? 0));
    }
    return out.map(({ tmpl }) => tmpl);
  }, [searchIndex, favoritesOnly, favorites, selectedCategoryFilter, mostUsedNiches, nicheCounts, searchQuery, templateOverrides]);

  const isFiltered =
    favoritesOnly || selectedCategoryFilter !== 'all' || searchQuery.trim() !== '';
  const counterLabel = isFiltered
    ? t('gallery.countFiltered', { shown: filteredTemplates.length, total: publicCount })
    : t('gallery.countAll', { count: publicCount });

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

  // Search input rendered in the expandable bar below the header row.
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
        <div className="mx-auto flex h-[52px] max-w-7xl items-center gap-2 px-3 sm:gap-3 sm:px-6 lg:h-[68px]" data-templates-header-row>
          <button
            onClick={() => {
              playClick();
              onBackToHome();
            }}
            title={t('hero.003')}
            aria-label={t('hero.003')}
            className={`sketch-btn-sm sketch-btn--secondary flex h-9 min-h-9 w-9 shrink-0 items-center justify-center px-0 py-0 ${isDarkMode ? 'text-slate-200' : ''}`}
          >
            <ArrowRight className="h-4 w-4 ltr:rotate-180" />
          </button>

          {/* Dot-grid mark + bold heading + live counter capsule. */}
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="hidden shrink-0 grid-cols-3 gap-[3px] rounded-xl border border-[var(--mk-hairline)] bg-[#F97316]/10 p-2 sm:grid"
            >
              {Array.from({ length: 9 }).map((_, i) => (
                <span key={i} className="h-[5px] w-[5px] rounded-full bg-[#F97316]" />
              ))}
            </span>
            {/* Short title on phones (القوالب) so the single row fits
                at 393px beside back/count/device/search; full title
                from sm up. */}
            <h1 className="truncate text-base font-black tracking-tight whitespace-nowrap sm:text-xl lg:text-[26px]">
              <span className="sm:hidden">{t('gallery.titleShort')}</span>
              <span className="hidden sm:inline">{t('gallery.title')}</span>
            </h1>
            {/* Count pill at every width: numbers-only on phones,
                full label from md up. */}
            <span
              data-templates-count-pill
              className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold whitespace-nowrap tabular-nums md:px-3 ${
                isDarkMode ? 'bg-white/10 text-slate-200' : 'bg-[#141517]/5 text-slate-600'
              }`}
            >
              <span className="md:hidden">
                {isFiltered ? `${filteredTemplates.length}/${publicCount}` : publicCount}
              </span>
              <span className="hidden md:inline">{counterLabel}</span>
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

          {/* Search toggle (every width) — expands the search bar
              below this row, inside the sticky header. Orange while
              open or while a query is active. */}
          <button
            type="button"
            data-templates-search-toggle
            onClick={() => {
              playClick();
              setSearchOpen((v) => !v);
            }}
            title={t('gallery.searchTitle')}
            aria-label={t('gallery.searchTitle')}
            aria-expanded={searchOpen}
            className={`sketch-btn-sm flex h-9 min-h-9 w-9 shrink-0 items-center justify-center px-0 py-0 ${
              searchOpen || searchQuery !== ''
                ? 'bg-[#F97316] text-white'
                : `sketch-btn--secondary ${isDarkMode ? 'text-slate-200' : ''}`
            }`}
          >
            <Search className="h-4 w-4" />
          </button>
        </div>

        {/* Search bar below the header row (toggled from the row). */}
        {searchOpen && (
          <div className="mx-auto max-w-7xl px-3 pb-3 sm:px-6" data-templates-search-bar>
            <div className="flex items-center gap-2 lg:max-w-md">
              <div className="min-w-0 flex-1">{searchInput(true, 'gallery-search')}</div>
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label={t('gallery.modalClose')}
                className={`sketch-btn-sm sketch-btn--secondary flex h-9 min-h-9 w-9 shrink-0 items-center justify-center px-0 py-0 ${isDarkMode ? 'text-slate-200' : 'text-slate-600'}`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6">
        {/* ======================================================== */}
        {/* Zone 2 — CATEGORY PILLS (search lives in the header bar) */}
        {/* ======================================================== */}
        <section className="pt-4 lg:pt-5">
          {/* Swipeable pills row: favorites chip + sliding-pill categories.
              Arrows sit OUTSIDE the scroll area (reserved slots in
              HorizontalCategoryScroller) so they never overlap a pill. */}
          <HorizontalCategoryScroller
            isDarkMode={isDarkMode}
            prevLabel={t('gallery.categoriesPrev')}
            nextLabel={t('gallery.categoriesNext')}
            className="-mx-4 sm:mx-0"
          >
            <div className="flex w-max items-center gap-2 px-1.5 sm:px-0">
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
              {t('favorites.001')} ({visibleFavoritesCount})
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
          </HorizontalCategoryScroller>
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
                <SketchButton variant="accent" size="md" onClick={clearAllFilters} className="mt-5">
                  {t('categories.all', { count: publicCount })}
                </SketchButton>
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
                <SketchButton variant="accent" size="md" onClick={clearAllFilters} className="mt-5">
                  {t('gallery.clearFilters')}
                </SketchButton>
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
              {filteredTemplates.map((tmpl, idx) => (
                <TemplateMarketplaceCard
                  key={tmpl.id}
                  template={tmpl}
                  previewMode={previewMode}
                  isFavorite={isFavorite(tmpl.id)}
                  isNew={NEW_TEMPLATE_IDS.has(tmpl.id)}
                  isDarkMode={isDarkMode}
                  animationDelayMs={Math.min(idx, 12) * 60}
                  coverIndex={idx}
                  onPreview={openPreview}
                  onUseTemplate={useTemplate}
                  onToggleFavorite={toggleFavorite}
                />
              ))}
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
