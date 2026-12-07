import React from 'react';
import {
  Hammer,
  Grid,
  ArrowLeft,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { StickmanDoodle } from './common/StickmanDoodle';
import { ComicSpeechBubble } from './common/ComicSpeechBubble';
import { TemplateCardComposition } from './templateCardComposition';
import { HomeVideoSlot, HOME_VIDEO_URL } from './HomeVideoSlot';
import { STUDIO_TEMPLATES } from './FullPageStoreStudio';
import { playClick } from '../utils/soundEffects';
import { useFavorites } from '../lib/favorites';
import type { TemplateId } from '../types';
import { useLanguage } from '../i18n';
import { tplName } from '../i18n/templateText';

interface HeroSectionProps {
  onOpenOrderModal: () => void;
  onExplorePlayground: () => void;
  onOpenStudio: () => void;
  onOpenStudioWithTemplate: (templateId: TemplateId) => void;
  onOpenTemplates: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  onOpenOrderModal,
  onExplorePlayground: _onExplorePlayground,
  onOpenStudio,
  onOpenStudioWithTemplate,
  onOpenTemplates,
}) => {
  const { t } = useLanguage();
  const { isFavorite, toggleFavorite } = useFavorites();

  // Home grid: the first 6 templates only. The full catalogue lives on
  // the templates page — "تصفح كل القوالب" (hero.015) is the single entry
  // point (Item 9: the old show-all toggle is gone).
  const visibleTemplates = STUDIO_TEMPLATES.slice(0, 6);

  return (
    <section id="story-chaos" className="scroll-mt-24 relative pt-6 sm:pt-10 pb-12 sm:pb-16 overflow-hidden paper-pattern">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8">

        {/* ======================================================== */}
        {/* 1. HERO BANNER: HEADLINE & ACTION BUTTONS               */}
        {/* ======================================================== */}
        <div className="site-reveal relative rounded-2xl md:rounded-3xl border-3 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#111111] sketch-stripes p-5 sm:p-7 overflow-hidden sketch-shadow">
          <div className="absolute inset-0 bg-white/85 dark:bg-[#111111]/90 pointer-events-none"></div>

          <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-5">
            {/* Mascot Silhouette Doodle */}
            <div className="hidden lg:flex flex-col items-center justify-center shrink-0">
              <StickmanDoodle size={100} />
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
                        <span className="font-curly">{t('hero.008')}</span> • <span className="text-[#D9722B] dark:text-[#E88B4D] font-curly">{t('hero.009')}</span>
                      </h1>
                      <svg className="mt-1 block h-2 w-32 text-[#D9722B]" viewBox="0 0 120 8" fill="none" aria-hidden="true">
                        <path d="M2 5 Q 12 1 22 5 T 42 5 T 62 5 T 82 5 T 102 5 T 118 5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                      </svg>
                    </div>
                  </div>
                </ComicSpeechBubble>
              </div>

              <p className="text-xs sm:text-sm md:text-base font-bold text-zinc-700 dark:text-zinc-200 max-w-2xl leading-relaxed">{t('hero.010')}</p>
            </div>

            {/* Main Action Buttons */}
            <div className="flex flex-col sm:flex-row md:flex-col gap-2.5 shrink-0 items-center justify-center w-full sm:w-auto">
              <button
                onClick={() => {
                  playClick();
                  onOpenOrderModal();
                }}
                className="w-full sm:w-auto btn-sketch btn-sketch-primary text-xs sm:text-sm py-3 px-5 -rotate-1 shadow-md hover:scale-105 transition-transform flex items-center justify-center gap-2 font-heading font-black"
              >
                <ShoppingBag className="w-4 h-4 text-white dark:text-slate-950" />
                <span>{t('hero.011')}</span>
              </button>

              <button
                onClick={() => {
                  playClick();
                  onOpenStudio();
                }}
                className="w-full sm:w-auto btn-sketch text-xs sm:text-sm py-2 px-4 rotate-1 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white border-2 border-[#0F0F0F] dark:border-[#3A3A3A] flex items-center justify-center gap-2 font-heading font-black"
              >
                <Hammer className="w-4 h-4 text-[#D9722B]" />
                <span>{t('hero.012')}</span>
              </button>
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
        {/* 3b. TEMPLATES GRID: angled collage cards (tilted desktop +
            overlapping phone mockup), 1 per row on mobile */}
        {/* Each card: the same dual-device collage as the templates page
            + ONE small caption line underneath (template name only).
            Clicking opens the Studio WITH that template loaded. */}
        {/* ======================================================== */}
        <div id="store-playground" className="scroll-mt-24 rounded-2xl md:rounded-3xl border-3 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#111111] p-4 sm:p-5 sketch-shadow">
          <div className="flex items-center justify-between border-b-2 border-zinc-100 dark:border-[#262626] pb-2.5">
            <div className="flex items-center gap-2">
              <Grid className="w-4 h-4 text-[#D9722B]" />
              <h3 className="font-heading font-black text-sm sm:text-base text-zinc-900 dark:text-white">{t('hero.014')}</h3>
            </div>
            {/* Item 2 — count pill in the brand orange, not generic green. */}
            <span className="text-[10px] font-mono font-bold text-[#D9722B] dark:text-[#E88B4D] bg-[#D9722B]/10 border border-[#D9722B]/30 px-2 py-0.5 rounded-full">{t('nav.036')}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 pt-4">
            {visibleTemplates.map((template) => (
              <button
                key={template.id}
                onClick={() => {
                  playClick();
                  onOpenStudioWithTemplate(template.id);
                }}
                className="group text-right rounded-2xl border-2 border-[#0F0F0F] dark:border-[#333333] hover:border-[#D9722B] bg-neutral-50 dark:bg-[#1C1C1C]/60 overflow-hidden transition-all cursor-pointer hover:-translate-y-0.5 hover:shadow-[-4px_4px_0px_#0F0F0F] dark:hover:shadow-[-4px_4px_0px_#262626]"
              >
                {/* Angled collage (desktop + phone mockup), same as the templates page.
                    No onPreviewClick here: the wrapping button already opens the
                    Studio, so the collage click bubbles to it exactly once. */}
                {/* Item 2 — solid black border + hard offset shadow on hover
                    instead of the faint generic /15 border. */}
                <TemplateCardComposition
                  template={template}
                  isFavorite={isFavorite(template.id)}
                  onToggleFavorite={(id) => {
                    playClick();
                    toggleFavorite(id);
                  }}
                />
                <div className="px-2.5 sm:px-3 py-2 flex items-center min-w-0">
                  <span className="text-[11px] sm:text-xs font-black font-heading text-zinc-900 dark:text-white truncate min-w-0 flex-1 text-right group-hover:text-[#D9722B] transition-colors">
                    {tplName(template, t)}
                  </span>
                </div>
              </button>
            ))}
          </div>

          <div className="pt-4 space-y-2">
            {/* Item 9 — the old "show all" toggle is gone: "تصفح كل
                القوالب" below is the single entry point to the full page.
                Item 2 — the entry button now wears the hard offset shadow
                instead of a flat fill. */}
            <button
              onClick={() => {
                playClick();
                onOpenTemplates();
              }}
              className="w-full py-2.5 px-3 rounded-xl bg-[#D9722B] hover:bg-[#C25E1D] text-white text-xs font-black font-heading transition-all flex items-center justify-center gap-1.5 border-2 border-[#0F0F0F] dark:border-[#333333] shadow-[-3px_3px_0px_#0F0F0F] dark:shadow-[-3px_3px_0px_#262626]"
            >
              <Grid className="w-3.5 h-3.5" />
              <span>{t('hero.015')}</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <div className="flex items-center justify-center gap-2 text-[11px] font-bold text-zinc-500 dark:text-zinc-400 pt-1">
              <Sparkles className="w-3 h-3 text-[#D9722B]" />
              <span>{t('hero.016')}</span>
            </div>
          </div>
        </div>

        {/* 4. SOCIAL PROOF & METRICS ROW                           */}
        {/* ======================================================== */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 text-center">
          <div className="p-3 sm:p-4 border-2 border-[#0F0F0F] dark:border-[#333333] rounded-2xl bg-white dark:bg-[#1C1C1C] sketch-shadow-sm transition-transform hover:-translate-y-0.5">
            <div className="text-2xl sm:text-3xl font-black font-mono text-[#D9722B] dark:text-[#E88B4D]">{STUDIO_TEMPLATES.length}</div>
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

    </section>
  );
};
