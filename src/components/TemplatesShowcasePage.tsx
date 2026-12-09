import React, { useState } from 'react';
import {
  ArrowRight,
  Rocket,
  Search,
  CheckCircle2,
  Heart,
  MessageCircle,
  ExternalLink,
  ShoppingBag,
  Sparkles,
  Sun,
  Moon,
} from 'lucide-react';
import type { TemplateId } from '../types';
import { STUDIO_TEMPLATES } from './FullPageStoreStudio';
import { TEMPLATE_NICHES_MAP, templateDisplayName } from './studioData';
import { STORE_CATEGORIES, storeNicheForTemplate, StoreCategoryIcon } from './storeCategories';
import { TemplateCardComposition, templateCardTheme, withAlpha } from './templateCardComposition';
import { playClick, playPaperFlip } from '../utils/soundEffects';
import { useFavorites } from '../lib/favorites';
import brushLogoWhite from '../assets/sketch-brush-logo-white.png';
import brushLogoBlack from '../assets/sketch-brush-logo-black.png';
import mascotScarfImg from '../assets/sketch-mascot-scarf.png';
import { useLanguage } from '../i18n';
import { tplName, tplDescription, tplBadge } from '../i18n/templateText';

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
  // Item 8 — liked ids live in localStorage ('sketch-favorites') via the
  // shared hook, so likes survive reloads and match the hearts on the
  // home grid. (The old in-memory defaults pre-liked two templates the
  // user never chose; first visit now starts empty.)
  const { favorites, toggleFavorite, isFavorite } = useFavorites();

  // Category filter built from the 20 store niches (Task 5): every template
  // resolves to exactly one niche via storeNicheForTemplate() (legacy niche
  // map -> curated overrides -> meta category -> id heuristics). Only
  // non-empty niches get a chip; each chip shows the category's hand-drawn
  // icon next to its name, plus its template count. Labels live in the
  // locale files (categories.<niche>); the Arabic names in storeCategories
  // are the fallback.
  const nicheOf = (tmpl: (typeof STUDIO_TEMPLATES)[number]): string =>
    storeNicheForTemplate(TEMPLATE_NICHES_MAP[tmpl.id], tmpl.category, tmpl.id);

  // #12 — card names are the shared one-word English display name
  // (templateDisplayName, from nameEn). The Arabic meta.name stays in
  // the data and in search matching below — only the displayed name
  // changed. (The old local showcaseDisplayName helper did the same
  // derivation; it was removed so all three name sites share one.)
  const nicheCounts = new Map<string, number>();
  for (const tmpl of STUDIO_TEMPLATES) {
    const n = nicheOf(tmpl);
    nicheCounts.set(n, (nicheCounts.get(n) ?? 0) + 1);
  }
  const categories = [
    { id: 'all', label: t('categories.all', { count: STUDIO_TEMPLATES.length }), niche: null as string | null },
    ...STORE_CATEGORIES.filter((c) => (nicheCounts.get(c.id) ?? 0) > 0).map((c) => ({
      id: c.id,
      label: `${t(`categories.${c.id}`)} (${nicheCounts.get(c.id) ?? 0})`,
      niche: c.id as string | null,
    })),
  ];

  // Issue 3 — a category chip must leave the favorites view. The chips
  // promise "all templates in this category" (their labels count ALL
  // templates, e.g. الكل (186 قالباً)), but favoritesOnly stayed on when
  // the page was opened via #/templates/favorites, so clicking الكل (or
  // any category) from the favorites view only re-filtered the liked
  // templates and the URL stayed on #/templates/favorites — the chip
  // looked dead. Clearing it here goes through onFavoritesOnlyChange,
  // which in App sets the state AND moves the hash to #/templates, so
  // the route check, the bottom nav tab and a reload all agree.
  const selectCategory = (catId: string) => {
    playPaperFlip();
    if (favoritesOnly) onFavoritesOnlyChange?.(false);
    setSelectedCategoryFilter(catId);
  };

  const filteredTemplates = STUDIO_TEMPLATES.filter((tmpl) => {
    const matchesFavorites = !favoritesOnly || favorites.includes(tmpl.id);
    const matchesCategory =
      selectedCategoryFilter === 'all' || nicheOf(tmpl) === selectedCategoryFilter;
    const matchesSearch =
      searchQuery === '' ||
      tplName(tmpl, t).toLowerCase().includes(searchQuery.toLowerCase()) ||
      tmpl.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      tmpl.nameEn.toLowerCase().includes(searchQuery.toLowerCase()) ||
      tplDescription(tmpl, t).toLowerCase().includes(searchQuery.toLowerCase()) ||
      tplBadge(tmpl, t).toLowerCase().includes(searchQuery.toLowerCase());
    return matchesFavorites && matchesCategory && matchesSearch;
  });

  return (
    <div
      className={`min-h-screen transition-colors duration-200 ${
        isDarkMode ? 'bg-[#111111] text-white' : 'bg-[#FAF8F5] text-[#0F0F0F] paper-pattern'
      } font-body antialiased selection:bg-[#D9722B] selection:text-white pb-32`}
    >
      {/* ======================================================== */}
      {/* 1. TOP HEADER & BREADCRUMB BAR (Sketch Blueprint Style) */}
      {/* ======================================================== */}
      <header
        className={`sticky top-0 z-40 border-b backdrop-blur-md transition-colors ${
          isDarkMode
            ? 'bg-[#111111]/90 border-[#262626] shadow-[0_4px_20px_rgba(0,0,0,0.5)]'
            : 'bg-[#FAF8F5]/95 border-[#0F0F0F]/20 shadow-xs'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4">
          {/* Right: Brand and Back to Home */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => {
                playClick();
                onBackToHome();
              }}
              className={`shrink-0 flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all border-2 ${
                isDarkMode
                  ? 'bg-[#1C1C1C] hover:bg-[#262626] border-[#333333] text-slate-200'
                  : 'bg-white hover:bg-slate-100 border-[#0F0F0F] text-[#0F0F0F] shadow-[-2px_2px_0px_#0F0F0F]'
              } sketch-border-1 active:scale-95`}
            >
              <ArrowRight className="w-4 h-4 ml-0.5 -scale-x-100" />
              <span>{t('hero.003')}</span>
            </button>

            <div className="flex items-center gap-2.5 border-r-2 border-[#0F0F0F]/15 dark:border-[#262626] pr-3 min-w-0">
              <img
                src={isDarkMode ? brushLogoWhite : brushLogoBlack}
                alt={t('hero.008')}
                className="h-8 sm:h-12 object-contain shrink-0"
              />
              <div className="min-w-0">
                <span className="font-heading font-black text-base sm:text-lg tracking-tight block leading-none font-curly">{t('hero.008')}</span>
                <span className="text-[10px] text-[#D9722B] font-bold font-mono block truncate">{t('showcase.007')}</span>
              </div>
            </div>
          </div>

          {/* Left: Dark Theme + Direct Buy CTA */}
          <div className="flex items-center gap-2 sm:gap-3 w-full sm:w-auto">
            <button
              onClick={() => {
                playClick();
                onToggleDarkMode();
              }}
              className={`p-2 rounded-xl transition-all border-2 sketch-border-tag sketch-shadow-sm flex items-center gap-1.5 text-xs font-bold ${
                isDarkMode
                  ? 'bg-[#1C1C1C] border-[#333333] text-slate-200 hover:bg-[#262626]'
                  : 'bg-white border-[#0F0F0F] text-[#0F0F0F] hover:bg-slate-100'
              }`}
              title={isDarkMode ? t('nav.012') : t('nav.013')}
            >
              {isDarkMode ? (
                <>
                  <Sun className="w-4 h-4 text-[#D9722B]" />
                  <span className="hidden md:inline">{t('nav.024')}</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-slate-800" />
                  <span className="hidden md:inline">{t('nav.025')}</span>
                </>
              )}
            </button>

            <button
              onClick={() => {
                playClick();
                onBuyTemplate('kaira-fashion');
              }}
              className="px-4 py-2 rounded-xl bg-[#D9722B] hover:bg-[#C25E1D] text-white font-black text-xs sm:text-sm flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap shadow-[-3px_3px_0px_#0F0F0F] dark:shadow-none transition-transform active:scale-95 border-2 border-[#0F0F0F] dark:border-[#D9722B]"
            >
              <Rocket className="w-4 h-4" />
              <span>{t('showcase.008')}</span>
            </button>
          </div>
        </div>
      </header>

      {/* ======================================================== */}
      {/* 2. SKETCH HERO BANNER (Unified with Mascot & Campaign) */}
      {/* ======================================================== */}
      <section className="site-reveal max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-4">
        <div
          className={`relative p-6 sm:p-8 rounded-3xl border-2 sm:border-3 ${
            isDarkMode
              ? 'bg-[#1C1C1C]/80 border-[#333333] shadow-[6px_6px_0px_#262626]'
              : 'bg-white border-[#0F0F0F] shadow-[-6px_6px_0px_#0F0F0F]'
          } sketch-border-2 overflow-hidden flex flex-col md:flex-row items-center justify-between gap-6`}
        >
          {/* Tape decoration — sits only 6px proud of the card top
              (-top-1.5): at -top-3 the card's overflow-hidden clipped the
              top of the 9px glyphs, so the tape text read cut off. */}
          <div className="absolute -top-1.5 left-10 w-28 h-7 bg-amber-100 dark:bg-[#262626] border border-[#0F0F0F]/30 -rotate-3 text-[9px] font-mono font-bold flex items-center justify-center opacity-85 shadow-xs">
            SKETCH ORDER • 2026
          </div>

          {/* Right Text Content */}
          <div className="space-y-3 z-10 max-w-2xl text-right">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-bold bg-[#D9722B]/10 text-[#D9722B] border border-[#D9722B]/30 whitespace-nowrap">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('showcase.009')}</span>
            </div>

            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black font-heading tracking-tight leading-tight">{t('showcase.010')}<br />
              <span className="text-[#D9722B] underline decoration-wavy decoration-[#D9722B]/50 font-curly">{t('showcase.011')}</span>
            </h1>

            <p className="text-xs sm:text-sm opacity-80 leading-relaxed font-bold max-w-xl">{t('showcase.012')}</p>

            {/* Mascot Speech Bubble */}
            <div
              className={`inline-flex items-center gap-2.5 p-3 rounded-2xl border-2 ${
                isDarkMode
                  ? 'bg-[#1C1C1C] border-[#333333] text-slate-200'
                  : 'bg-[#FAF8F5] border-[#0F0F0F] text-[#0F0F0F]'
              } sketch-border-tag text-xs font-bold shadow-xs`}
            >
              <MessageCircle className="w-5 h-5 text-[#D9722B] shrink-0" />
              <span>
                {t('showcase.021')} <span className="text-[#D9722B] font-black">{t('showcase.014')}</span> {t('showcase.022')}
              </span>
            </div>
          </div>

          {/* Left Mascot Character with Warm Scarf */}
          <div className="relative shrink-0 flex flex-col items-center justify-center">
            <div className="w-32 h-44 sm:w-44 sm:h-56 relative animate-float-subtle">
              <img
                src={mascotScarfImg}
                alt={t('showcase.002')}
                className="w-full h-full object-contain filter drop-shadow-md"
              />
            </div>
            <div className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-[#D9722B] text-white -mt-2 shadow-xs">{t('showcase.016')}</div>
          </div>
        </div>

        {/* Search Bar + Filter Tabs */}
        <div className="mt-8 space-y-4">
          {/* Search Box */}
          <div className="relative max-w-md mx-auto">
            <Search className="w-4 h-4 absolute right-3.5 top-3.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder={t('showcase.003')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`w-full pr-10 pl-4 py-2.5 border-2 text-xs font-bold transition-all ${
                isDarkMode
                  ? 'bg-[#1C1C1C] border-[#333333] text-white placeholder-slate-500 focus:border-[#D9722B]'
                  : 'bg-white border-[#0F0F0F] text-[#0F0F0F] placeholder-slate-400 focus:border-[#D9722B] shadow-[-2px_2px_0px_#0F0F0F]'
              } sketch-border-2 outline-none`}
            />
          </div>

          {/* Category Filter Chips */}
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-2 pt-1 justify-start">
            {/* Item 8 — favorites filter chip (the heart is the section's
                logo). Same on/off treatment as the category chips; the
                count is the live number of liked templates. */}
            <button
              onClick={() => {
                playPaperFlip();
                onFavoritesOnlyChange?.(!favoritesOnly);
              }}
              aria-pressed={favoritesOnly}
              className={`px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap transition-all border-2 flex items-center gap-1.5 ${
                favoritesOnly
                  ? 'bg-[#D9722B] text-white border-[#0F0F0F] dark:border-white shadow-[-3px_3px_0px_#0F0F0F] dark:shadow-[-3px_3px_0px_#262626]'
                  : isDarkMode
                  ? 'bg-[#1C1C1C] text-slate-300 border-[#262626] hover:border-[#333333]'
                  : 'bg-white text-slate-800 border-[#0F0F0F]/30 hover:border-[#0F0F0F] shadow-[-2px_2px_0px_#0F0F0F]'
              } sketch-border-tag active:scale-95`}
              style={{ transform: 'rotate(-1deg)' }}
            >
              <Heart className={`w-4 h-4 shrink-0 ${favoritesOnly ? 'fill-white text-white' : 'text-[#D9722B]'}`} />
              {t('favorites.001')} ({favorites.length})
            </button>
            {categories.map((cat, idx) => {
              const isSelected = selectedCategoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => selectCategory(cat.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap transition-all border-2 flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-[#0F0F0F] text-white border-[#0F0F0F] dark:bg-white dark:text-slate-950 dark:border-white shadow-[-3px_3px_0px_#D9722B]'
                      : isDarkMode
                      ? 'bg-[#1C1C1C] text-slate-300 border-[#262626] hover:border-[#333333]'
                      : 'bg-white text-slate-800 border-[#0F0F0F]/30 hover:border-[#0F0F0F] shadow-[-2px_2px_0px_#0F0F0F]'
                  } sketch-border-tag active:scale-95`}
                  style={{ transform: `rotate(${(idx % 3) - 1}deg)` }}
                >
                  {cat.niche && <StoreCategoryIcon niche={cat.niche as never} className="w-4 h-4 shrink-0" />}
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 3. TEMPLATES GRID (Large High-Clarity Square/Rectangular Cards) */}
      {/* ======================================================== */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
        {filteredTemplates.length === 0 ? (
          favoritesOnly ? (
            /* Item 8 — favorites empty state: the heart is the section's
                logo, so the empty state is built around it. */
            <div
              className={`site-reveal rounded-3xl border-2 sm:border-3 p-8 sm:p-12 text-center space-y-4 ${
                isDarkMode
                  ? 'bg-[#1C1C1C]/80 border-[#333333]'
                  : 'bg-white border-[#0F0F0F] shadow-[-6px_6px_0px_#0F0F0F]'
              }`}
            >
              <div className="mx-auto w-16 h-16 rounded-full bg-[#D9722B]/10 border-2 border-[#D9722B]/30 flex items-center justify-center -rotate-6">
                <Heart className="w-8 h-8 text-[#D9722B]" />
              </div>
              <h3 className="text-lg sm:text-2xl font-black font-heading">{t('favorites.003')}</h3>
              <p className="text-xs sm:text-sm font-bold opacity-80 leading-relaxed max-w-md mx-auto">{t('favorites.002')}</p>
              <button
                onClick={() => {
                  playClick();
                  onFavoritesOnlyChange?.(false);
                }}
                className="py-2.5 px-5 rounded-xl bg-[#D9722B] hover:bg-[#C25E1D] text-white text-xs font-black font-heading transition-all border-2 border-[#0F0F0F] dark:border-[#333333] shadow-[-3px_3px_0px_#0F0F0F] dark:shadow-[-3px_3px_0px_#262626] active:scale-95"
              >
                {t('categories.all', { count: STUDIO_TEMPLATES.length })}
              </button>
            </div>
          ) : (
            /* Item 2 — a search/category combination with no matches used
                to render a blank grid. Show the query and a way out. */
            <div
              className={`site-reveal rounded-3xl border-2 sm:border-3 p-8 sm:p-12 text-center space-y-4 ${
                isDarkMode
                  ? 'bg-[#1C1C1C]/80 border-[#333333]'
                  : 'bg-white border-[#0F0F0F] shadow-[-6px_6px_0px_#0F0F0F]'
              }`}
            >
              <div className="mx-auto w-16 h-16 rounded-full bg-[#D9722B]/10 border-2 border-[#D9722B]/30 flex items-center justify-center">
                <Search className="w-8 h-8 text-[#D9722B]" />
              </div>
              {searchQuery !== '' && (
                <p dir="ltr" className="text-sm sm:text-base font-black font-heading truncate max-w-md mx-auto">
                  “{searchQuery}”
                </p>
              )}
              <button
                onClick={() => {
                  playClick();
                  setSearchQuery('');
                  setSelectedCategoryFilter('all');
                }}
                title={t('showcase.003')}
                className="py-2.5 px-5 rounded-xl bg-[#D9722B] hover:bg-[#C25E1D] text-white text-xs font-black font-heading transition-all border-2 border-[#0F0F0F] dark:border-[#333333] shadow-[-3px_3px_0px_#0F0F0F] dark:shadow-[-3px_3px_0px_#262626] active:scale-95"
              >
                {t('categories.all', { count: STUDIO_TEMPLATES.length })}
              </button>
            </div>
          )
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-10">
          {filteredTemplates.map((tmpl, idx) => {
            const isLiked = isFavorite(tmpl.id);
            // Task 1 — the card frame wears the template's OWN accent, so the
            // grid reads multicoloured at a glance instead of monochrome.
            const theme = templateCardTheme(tmpl);
            return (
              <div
                key={tmpl.id}
                className={`site-reveal rounded-3xl border-2 sm:border-3 transition-all duration-300 overflow-hidden flex flex-col justify-between group ${
                  isDarkMode ? 'bg-[#18181B]' : 'bg-white'
                } sketch-border-1 relative hover:-translate-y-1 motion-reduce:transform-none`}
                style={{
                  animationDelay: `${Math.min(idx, 12) * 60}ms`,
                  borderColor: theme.accent,
                  boxShadow: isDarkMode
                    ? `6px 6px 0 ${withAlpha(theme.accent, 0.35)}`
                    : `-6px 6px 0 ${theme.accent}`,
                }}
              >
                {/* Task 2 — per-family static composition (classic / editorial /
                    gallery / market / menu / lookbook), resolved from the
                    template's real layout preset; desktop preview, 4:3. */}
                <TemplateCardComposition
                  template={tmpl}
                  onPreviewClick={() => {
                    playClick();
                    onSelectTemplateToStudio(tmpl.id);
                  }}
                  isFavorite={isFavorite(tmpl.id)}
                  onToggleFavorite={(id) => {
                    playClick();
                    toggleFavorite(id);
                  }}
                />

                {/* Card Body — name plate in the template's accent, with the
                    layout-family chip so the structure is named, not just shown */}
                <div className="p-5 sm:p-6 space-y-4 flex-1 flex flex-col justify-between">
                  <div
                    className="flex items-center justify-center gap-2 rounded-2xl px-3 py-2.5"
                    style={{ backgroundColor: theme.accent, color: theme.onAccent }}
                  >
                    <h3 dir="ltr" className="text-lg sm:text-2xl font-black font-heading leading-snug truncate min-w-0 text-center">
                      {templateDisplayName(tmpl.nameEn)}
                    </h3>
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap"
                      style={{
                        backgroundColor:
                          theme.onAccent === '#FFFFFF' ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.14)',
                        color: theme.onAccent,
                      }}
                    >
                      {t(`layoutChooser.family.${theme.family}`)}
                    </span>
                  </div>

                  {/* Stats Bar */}
                  <div className="pt-2.5 border-t border-dashed border-inherit/20 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 font-bold">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        playClick();
                        toggleFavorite(tmpl.id);
                      }}
                      className="flex items-center gap-1.5 hover:text-[#D9722B] transition-colors"
                      title={t('showcase.004')}
                    >
                      <Heart className={`w-4 h-4 ${isLiked ? 'fill-[#D9722B] text-[#D9722B]' : 'text-zinc-400'}`} />
                      <span>{isLiked ? t('showcase.005') : t('showcase.006')}</span>
                    </button>
                    {/* Item 2 — availability check in brand orange, not
                        generic success-green. */}
                    <span className="flex items-center gap-1.5 text-[#D9722B] dark:text-[#E88B4D]">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{t('showcase.017')}</span>
                    </span>
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-2 space-y-2.5">
                    {/* Primary Button: Preview & Edit in Studio */}
                    <button
                      onClick={() => {
                        playClick();
                        onSelectTemplateToStudio(tmpl.id);
                      }}
                      className="w-full py-3 px-4 rounded-2xl bg-[#15803D] hover:bg-[#166534] text-white font-heading font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-all active:scale-98"
                    >
                      <Rocket className="w-4 h-4" />
                      <span>{t('showcase.018')}</span>
                    </button>

                    {/* Secondary Row: Direct Live Store & Order */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => {
                          playClick();
                          onOpenLiveStore(tmpl.id);
                        }}
                        className={`py-2.5 px-3 rounded-xl border-2 text-xs font-black flex items-center justify-center gap-1.5 transition-colors ${
                          isDarkMode
                            ? 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-200'
                            : 'bg-zinc-100 hover:bg-zinc-200 border-zinc-300 text-zinc-800'
                        }`}
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[#D9722B]" />
                        <span>{t('showcase.019')}</span>
                      </button>

                      <button
                        onClick={() => {
                          playClick();
                          onBuyTemplate(tmpl.id);
                        }}
                        className="py-2.5 px-3 rounded-xl bg-black dark:bg-white text-white dark:text-black font-black text-xs flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>{t('showcase.020')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        )}
      </section>
    </div>
  );
};
