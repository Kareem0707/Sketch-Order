import React, { useEffect, useState } from 'react';
import {
  Hammer,
  Grid,
  ArrowLeft,
  ShoppingBag,
} from 'lucide-react';
import { StickmanDoodle } from './common/StickmanDoodle';
import { ComicSpeechBubble } from './common/ComicSpeechBubble';
import { NEW_TEMPLATE_IDS, TemplateMarketplaceCard } from './templateCardComposition';
import { ModeSwitcher, type PreviewMode } from './marketplaceControls';
import { TemplateLivePreviewModal } from './TemplateLivePreviewModal';
import { HomeVideoSlot, HOME_VIDEO_URL } from './HomeVideoSlot';
import { STUDIO_TEMPLATES } from './FullPageStoreStudio';
import {
  homeTemplates,
  useTemplateOverrides,
  visibleTemplateCount,
} from '../lib/templateOverrides';
import type { StudioTemplateMeta } from './studioData';
import { playClick } from '../utils/soundEffects';
import { useFavorites } from '../lib/favorites';
import { setDockOverlayOpen } from '../lib/dockOverlay';
import type { TemplateId } from '../types';
import { useLanguage } from '../i18n';
import { SketchButton } from './ui/SketchButton';
import { ScrollInkHighlight } from './motion/ScrollInkHighlight';
import { DraftingSheetReveal } from './motion/DraftingSheetReveal';
import { DraftingFrameCorners } from './motion/DraftingFrameCorners';

interface HeroSectionProps {
  onOpenOrderModal: () => void;
  onExplorePlayground: () => void;
  onOpenStudio: () => void;
  onOpenStudioWithTemplate: (templateId: TemplateId) => void;
  onOpenTemplates: () => void;
  isDarkMode: boolean;
  onOpenLiveStore: (templateId: TemplateId) => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  onOpenOrderModal,
  onExplorePlayground: _onExplorePlayground,
  onOpenStudio,
  onOpenStudioWithTemplate,
  onOpenTemplates,
  isDarkMode,
  onOpenLiveStore,
}) => {
  const { t } = useLanguage();
  const { isFavorite, toggleFavorite } = useFavorites();

  // Live preview modal (same one the gallery opens from a card's preview
  // button). While it is open the dock retracts so it never collides
  // with the modal's CTAs — same pattern as TemplatesShowcasePage.
  const [previewTemplate, setPreviewTemplate] = useState<StudioTemplateMeta | null>(null);
  useEffect(() => {
    setDockOverlayOpen(previewTemplate != null);
    return () => setDockOverlayOpen(false);
  }, [previewTemplate]);

  // Home strip preview mode (ديسكتوب | موبايل), switched by the
  // ModeSwitcher beside the "قوالب المتاجر الحية" heading — the same
  // capsule the #/templates gallery uses. Default mobile: it is the
  // mode Kareem compared in his screenshots (and the phone-first
  // audience's view). Local state, like the gallery's own.
  const [previewMode, setPreviewMode] = useState<PreviewMode>('mobile');
  const changeMode = (next: PreviewMode) => {
    setPreviewMode(next);
    try {
      navigator.vibrate?.(10);
    } catch {
      // Ignore — vibration is a nicety, never a failure.
    }
  };

  // Home grid: exactly the first 6 templates only (Module 2,
  // 2026-12-15 — supersedes the top-8 showcase; 3x2 on lg). The full
  // 144-template catalogue lives on the templates page — "تصفح كل
  // القوالب الـ 144" (hero.015) is the single entry point (Item 9: the
  // old show-all toggle is gone).
  // Module 5 — mascot micro-interaction: hovering/focusing either hero
  // CTA makes the mascot happy + speech bubble; clicking the mascot
  // cycles a spark burst (3 variants) and the bubble line.
  const [ctaHover, setCtaHover] = useState(false);
  const [spark, setSpark] = useState(-1);
  const sparkLines = [t('hero.spark1'), t('hero.spark2'), t('hero.spark3')];
  const sparkColors = ['#F97316', '#D9722B', '#141517'];

  // M6: featured overrides boost into the home strip, hidden templates
  // drop out; with no overrides this is exactly slice(0, 6) of the
  // flagship-pinned catalog — Naseem, Inferno, Codebase, Kicks, Nabta,
  // Sitra (Maskan's pin is skipped: it is absent from the catalog).
  // The count pill / metrics / CTA below report the LIVE visible
  // count (publicTemplateCount), so a hidden-template override can
  // never leave a stale hardcoded 144 on screen.
  const templateOverrides = useTemplateOverrides();
  const visibleTemplates = homeTemplates(STUDIO_TEMPLATES, templateOverrides, 6).slice(0, 6);
  const publicTemplateCount = visibleTemplateCount(STUDIO_TEMPLATES, templateOverrides);

  return (
    <section id="story-chaos" className="scroll-mt-28 relative pt-6 sm:pt-10 pb-12 sm:pb-16 overflow-hidden paper-pattern">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8">

        {/* ======================================================== */}
        {/* 1. HERO BANNER: HEADLINE & ACTION BUTTONS               */}
        {/* ======================================================== */}
        <div className="site-reveal relative rounded-2xl md:rounded-3xl border-3 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#111111] sketch-stripes p-5 sm:p-7 overflow-hidden sketch-shadow">
          <div className="absolute inset-0 bg-white/85 dark:bg-[#111111]/90 pointer-events-none"></div>
          <DraftingFrameCorners />

          <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-5">
            {/* Mascot Silhouette Doodle */}
            <div className="relative hidden lg:flex flex-col items-center justify-center shrink-0">
              {(ctaHover || spark >= 0) && (
                <span
                  data-mascot-bubble
                  className="absolute -top-9 start-1/2 z-20 -translate-x-1/2 rtl:translate-x-1/2 whitespace-nowrap rounded-xl border-2 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#1C1C1C] px-2.5 py-1 text-[11px] font-black text-[#0F0F0F] dark:text-white shadow-[3px_3px_0px_#0F0F0F] dark:shadow-[3px_3px_0px_#000]"
                >
                  {sparkLines[Math.max(0, spark) % sparkLines.length]}
                </span>
              )}
              <button
                type="button"
                data-mascot
                aria-label={t('hero.007')}
                onClick={() => setSpark((v) => (v + 1) % 3)}
                className={`drafting-mascot relative cursor-pointer ${ctaHover ? 'drafting-mascot-happy' : ''}`}
              >
                <StickmanDoodle size={100} />
                {spark >= 0 && (
                  <svg
                    key={spark}
                    data-mascot-spark={spark}
                    aria-hidden="true"
                    className="drafting-spark absolute -top-2 -end-3"
                    width="26"
                    height="26"
                    viewBox="0 0 24 24"
                    fill={sparkColors[spark]}
                  >
                    <path d="M12 1 L14.2 9.8 L23 12 L14.2 14.2 L12 23 L9.8 14.2 L1 12 L9.8 9.8 Z" />
                  </svg>
                )}
              </button>
              <span className="text-[10px] font-mono font-bold bg-white dark:bg-[#1C1C1C] border border-[#0F0F0F] dark:border-[#333333] px-2 py-0.5 rounded-md mt-1">{t('hero.007')}</span>
            </div>

            {/* Speech Bubble Headline */}
            <div className="text-center md:text-right flex-1 space-y-2.5">
              <div className="inline-block">
                <ComicSpeechBubble className="-rotate-1" variant="normal">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#D9722B] animate-pulse"></span>
                    {/* Item 2 — headline with a hand-drawn wavy underline in
                        brand orange, instead of a plain text headline. */}
                    <div className="flex flex-col items-center md:items-start">
                      <h1 className="text-2xl sm:text-4xl md:text-5xl font-black font-heading tracking-tight text-[#0F0F0F] dark:text-white">
                        <span className="font-curly">{t('hero.008')}</span> • <ScrollInkHighlight variant="mount" className="text-[#D9722B] dark:text-[#E88B4D] font-curly">{t('hero.009')}</ScrollInkHighlight>
                      </h1>
                    </div>
                  </div>
                </ComicSpeechBubble>
              </div>

              <p className="text-xs sm:text-sm md:text-base font-bold text-zinc-700 dark:text-zinc-200 max-w-2xl leading-relaxed">{t('hero.010')}</p>
            </div>

            {/* Main Action Buttons */}
            <div
              className="flex flex-col sm:flex-row md:flex-col gap-2.5 shrink-0 items-center justify-center w-full sm:w-auto"
              onMouseEnter={() => setCtaHover(true)}
              onMouseLeave={() => setCtaHover(false)}
              onFocus={() => setCtaHover(true)}
              onBlur={() => setCtaHover(false)}
            >
              {/* Module 10 copy cleanup: clean own-store CTA (hero.006). */}
              <SketchButton
                variant="primary"
                size="lg"
                onClick={() => {
                  playClick();
                  onOpenOrderModal();
                }}
                className="w-full sm:w-auto -rotate-1"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span>{t('hero.006')}</span>
              </SketchButton>

              <SketchButton
                variant="secondary"
                size="md"
                onClick={() => {
                  playClick();
                  onOpenStudio();
                }}
                className="w-full sm:w-auto rotate-1"
              >
                <Hammer className="w-4 h-4 shrink-0 text-[#D9722B]" />
                <span>{t('hero.012')}</span>
              </SketchButton>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* ======================================================== */}
        {/* 3. SHOWCASE CENTERPIECE: VIDEO (full width)             */}
        {/* ======================================================== */}
        {HOME_VIDEO_URL ? (
        <div className="rounded-2xl md:rounded-3xl border-3 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#111111] p-3 sm:p-4 sketch-shadow-lg flex flex-col justify-between space-y-3">
          {/* Video Bar Header */}
          <div className="flex items-center justify-between pb-2 border-b-2 border-zinc-100 dark:border-[#262626] px-1">
            <div className="flex items-center gap-2">
              {/* Item 2 — sketch-palette dots (black / orange / cream with a
                  black ring) instead of the generic macOS traffic lights. */}
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-[#0F0F0F] dark:bg-white inline-block"></span>
                <span className="w-3 h-3 rounded-full bg-[#D9722B] inline-block"></span>
                <span className="w-3 h-3 rounded-full bg-[#FAF8F5] border-2 border-[#0F0F0F] dark:border-white inline-block"></span>
              </div>
              <span className="text-xs sm:text-sm font-heading font-black text-zinc-800 dark:text-zinc-200 mr-2">{t('hero.013')}</span>
            </div>
          </div>

          {/* The Video Player Slot */}
          <div className="min-h-[300px] sm:min-h-[360px] flex items-center justify-center">
            <HomeVideoSlot onOpenStudio={onOpenStudio} className="w-full h-full" />
          </div>
        </div>
        ) : null}

        {/* ======================================================== */}
        {/* 3b. TEMPLATES GRID: the SAME TemplateMarketplaceCard the
            #/templates gallery renders (locked 16:10 stage, dual
            iPhone frames in mobile mode, full footer + action rows),
            so a home card and a gallery card of the same template are
            visually identical. The ModeSwitcher beside the heading
            (same capsule as the gallery) flips the home cards between
            ديسكتوب and موبايل; it defaults to mobile — the mode Kareem
            compared in his screenshots (and the phone-first audience's
            view). "استخدام القالب" opens the Studio WITH that template
            loaded; the preview button opens the live preview modal,
            exactly like the gallery. */}
        {/* ======================================================== */}
        {/* The panel bleeds -mx-4 sm:-mx-5 (exactly its own p-4 sm:p-5)
            so a home card is exactly as wide as a #/templates gallery
            card at every width. Without the bleed the home card is
            32–40px narrower and the checkout sheet's CTA + payment pills
            fall below the locked 16:10 stage edge at 390px (measured
            2026-12-11: home card 320px, CTA slack -9, pills -24/-28;
            gallery card 358px, CTA +24, pills +5/+8). */}
        <DraftingSheetReveal>
        <div id="store-playground" className="scroll-mt-28 relative rounded-2xl md:rounded-3xl border-3 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#111111] p-4 sm:p-5 -mx-4 sm:-mx-5 sketch-shadow">
          <DraftingFrameCorners />
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-zinc-100 dark:border-[#262626] pb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Grid className="w-4 h-4 text-[#D9722B]" />
              <h3 className="font-heading font-black text-sm sm:text-base text-zinc-900 dark:text-white">{t('hero.014')}</h3>
              {/* Mode switcher beside the heading — same ModeSwitcher
                  capsule as the #/templates gallery (icons only below
                  sm). Flips the home cards between ديسكتوب / موبايل. */}
              <ModeSwitcher
                mode={previewMode}
                onChange={changeMode}
                desktopLabel={t('gallery.modeDesktop')}
                mobileLabel={t('gallery.modeMobile')}
                isDarkMode={isDarkMode}
              />
            </div>
            {/* Item 2 — count pill in the brand orange, not generic green. */}
            <span className="text-[10px] font-mono font-bold text-[#D9722B] dark:text-[#E88B4D] bg-[#D9722B]/10 border border-[#D9722B]/30 px-2 py-0.5 rounded-full">{t('nav.036', { count: publicTemplateCount })}</span>
          </div>

          <div data-home-templates={visibleTemplates.length} className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6 pt-4">
            {visibleTemplates.map((template, coverIdx) => (
              <DraftingSheetReveal
                key={template.id}
                mobileCardFocus
                mobileOnly
              >
              <div className="drafting-card-hover">
              <TemplateMarketplaceCard
                template={template}
                previewMode={previewMode}
                isFavorite={isFavorite(template.id)}
                isNew={NEW_TEMPLATE_IDS.has(template.id)}
                isDarkMode={isDarkMode}
                coverIndex={coverIdx}
                onPreview={(tmpl) => {
                  playClick();
                  setPreviewTemplate(tmpl);
                }}
                onUseTemplate={(tmpl) => {
                  playClick();
                  onOpenStudioWithTemplate(tmpl.id);
                }}
                onToggleFavorite={toggleFavorite}
              />
              </div>
              </DraftingSheetReveal>
            ))}
          </div>

          <div className="pt-4 space-y-2">
            {/* Item 9 — the old "show all" toggle is gone: "تصفح كل
                القوالب" below is the single entry point to the full page.
                Item 2 — the entry button now wears the hard offset shadow
                instead of a flat fill. */}
            <SketchButton
              variant="accent"
              size="lg"
              onClick={() => {
                playClick();
                onOpenTemplates();
              }}
              className="w-full"
            >
              <Grid className="w-4 h-4 shrink-0" />
              <span>{t('hero.015', { count: publicTemplateCount })}</span>
              <ArrowLeft className="w-4 h-4 shrink-0 ltr:rotate-180" />
            </SketchButton>
            {/* The hero.016 promo line ("دفع لمرة واحدة • 0% عمولة •
                لينكك الخاص") that sat under this button was removed
                2026-12-12: with the full-width orange browse bar it
                formed the strip that peeked out from behind the split
                dock while scrolling. The same points stay in the
                metrics row below (0% commission etc.), and the dock
                now carries a backdrop scrim (FloatingBottomNav.css)
                so content fades cleanly under it. */}
          </div>
        </div>

        </DraftingSheetReveal>

        {/* 4. SOCIAL PROOF & METRICS ROW                           */}
        {/* ======================================================== */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 text-center">
          <div className="p-3 sm:p-4 border-2 border-[#0F0F0F] dark:border-[#333333] rounded-2xl bg-white dark:bg-[#1C1C1C] sketch-shadow-sm transition-transform hover:-translate-y-0.5">
            <div className="text-2xl sm:text-3xl font-black font-mono text-[#D9722B] dark:text-[#E88B4D]">{publicTemplateCount}</div>
            <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 mt-1">{t('hero.017')}</div>
          </div>
          <div className="p-3 sm:p-4 border-2 border-[#0F0F0F] dark:border-[#333333] rounded-2xl bg-white dark:bg-[#1C1C1C] sketch-shadow-sm transition-transform hover:-translate-y-0.5">
            <div className="text-2xl sm:text-3xl font-black font-mono text-[#D9722B] dark:text-[#E88B4D]">0%</div>
            <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 mt-1">{t('hero.018')}</div>
          </div>
          <div className="p-3 sm:p-4 border-2 border-[#0F0F0F] dark:border-[#333333] rounded-2xl bg-white dark:bg-[#1C1C1C] sketch-shadow-sm transition-transform hover:-translate-y-0.5">
            <div className="text-2xl sm:text-3xl font-black font-mono text-[#D9722B] dark:text-[#E88B4D]">100%</div>
            <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 mt-1">{t('hero.019')}</div>
          </div>
          <div className="p-3 sm:p-4 border-2 border-[#0F0F0F] dark:border-[#333333] rounded-2xl bg-white dark:bg-[#1C1C1C] sketch-shadow-sm transition-transform hover:-translate-y-0.5">
            <div className="text-2xl sm:text-3xl font-black font-mono text-[#D9722B] dark:text-[#E88B4D]">{t('hero.020')}</div>
            <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 mt-1">{t('hero.021')}</div>
          </div>
        </div>

      </div>

      {/* Live preview modal — the same one the gallery opens from a
          card's preview button (mounted only when opened). */}
      {previewTemplate && (
        <TemplateLivePreviewModal
          template={previewTemplate}
          initialMode="mobile"
          isDarkMode={isDarkMode}
          onClose={() => setPreviewTemplate(null)}
          onUseTemplate={(id) => {
            setPreviewTemplate(null);
            onOpenStudioWithTemplate(id as TemplateId);
          }}
          onOpenLiveStore={(id) => {
            setPreviewTemplate(null);
            onOpenLiveStore(id as TemplateId);
          }}
        />
      )}
    </section>
  );
};
