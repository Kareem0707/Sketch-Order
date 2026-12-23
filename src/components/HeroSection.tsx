import React, { Suspense, useState } from 'react';
import {
  Hammer,
  ShoppingBag,
} from 'lucide-react';
import { StickmanDoodle } from './common/StickmanDoodle';
import { ComicSpeechBubble } from './common/ComicSpeechBubble';
import { HomeVideoSlot, HOME_VIDEO_URL } from './HomeVideoSlot';
import { playClick } from '../utils/soundEffects';
import type { TemplateId } from '../types';
import { useLanguage } from '../i18n';
import { SketchButton } from './ui/SketchButton';
import { SketchBadge } from './ui/SketchBadge';
import { ScrollInkHighlight } from './motion/ScrollInkHighlight';
import { DraftingFrameCorners } from './motion/DraftingFrameCorners';

// Task A: top-6 strip (catalog + card renderer) is its own lazy chunk;
// the hero banner above it paints without the 144-template catalog.
const HomeTemplatesStrip = React.lazy(() =>
  import('./HomeTemplatesStrip').then((m) => ({ default: m.HomeTemplatesStrip })),
);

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
  const { t, lang } = useLanguage();

  // Module 5 — mascot micro-interaction: hovering/focusing either hero
  // CTA makes the mascot happy + speech bubble; clicking the mascot
  // cycles a spark burst (3 variants) and the bubble line.
  const [ctaHover, setCtaHover] = useState(false);
  const [spark, setSpark] = useState(-1);
  const sparkLines = [t('hero.spark1'), t('hero.spark2'), t('hero.spark3')];
  const sparkColors = ['#F97316', '#D9722B', '#141517'];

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
              <SketchBadge variant="subtle" size="compact" className="mt-1">{t('hero.007')}</SketchBadge>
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
                        <span className="font-curly">{t('hero.008')}</span> • <ScrollInkHighlight variant="mount" className="text-[#C2410C] dark:text-[#E88B4D] font-curly">{t('hero.009')}</ScrollInkHighlight>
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
                <Hammer className="w-4 h-4 shrink-0 text-[#C2410C]" />
                <span>{t('hero.012')}</span>
              </SketchButton>

              {/* UX24: pricing in one tap from the mobile hero. */}
              <a
                href="#pricing-plans"
                onClick={() => playClick()}
                data-hero-pricing
                className="flex min-h-11 w-full items-center justify-center rounded-full border-2 border-[#141517] bg-[#C2410C] px-5 py-2.5 text-sm font-black text-white shadow-[-3px_3px_0_#141517] transition-transform active:scale-95 sm:w-auto dark:border-white/40"
              >
                {lang === 'ar' ? 'شوف الباقات والأسعار' : 'See plans & pricing'}
              </a>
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

        {/* 3b. TEMPLATES GRID + metrics: lazy strip (Task A) — the only
            hero part needing the full catalog + card renderer. The
            fallback keeps the panel shell (theme colours, anchor id)
            so layout/anchors hold while the chunk streams in. */}
        <Suspense
          fallback={
            <div
              id="store-playground"
              aria-hidden="true"
              className="scroll-mt-28 relative rounded-2xl md:rounded-3xl border-3 border-[#0F0F0F] dark:border-[#333333] bg-[#FAF9F6] dark:bg-[#0D0F12] p-4 sm:p-5 -mx-4 sm:-mx-5 sketch-shadow min-h-[1400px] lg:min-h-[760px]"
            />
          }
        >
          <HomeTemplatesStrip
            isDarkMode={isDarkMode}
            onOpenStudioWithTemplate={onOpenStudioWithTemplate}
            onOpenTemplates={onOpenTemplates}
            onOpenLiveStore={onOpenLiveStore}
          />
        </Suspense>

      </div>

    </section>
  );
};
