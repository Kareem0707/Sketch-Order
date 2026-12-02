import React from 'react';
import {
  Hammer,
  Grid,
  ArrowLeft,
  ShoppingBag,
  Home,
  User,
  Sparkles,
} from 'lucide-react';
import { StickmanDoodle } from './common/StickmanDoodle';
import { ComicSpeechBubble } from './common/ComicSpeechBubble';
import { HomeVideoSlot, HOME_VIDEO_URL } from './HomeVideoSlot';
import { STUDIO_TEMPLATES } from './FullPageStoreStudio';
import { playClick } from '../utils/soundEffects';
import type { TemplateId } from '../types';
import { useLanguage } from '../i18n';
import { tplName, tplBadge } from '../i18n/templateText';

interface HeroSectionProps {
  onOpenOrderModal: () => void;
  onExplorePlayground: () => void;
  onOpenStudio: () => void;
  onOpenStudioWithTemplate: (templateId: TemplateId) => void;
  onOpenTemplates: () => void;
  onOpenMerchantPortal?: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  onOpenOrderModal,
  onExplorePlayground: _onExplorePlayground,
  onOpenStudio,
  onOpenStudioWithTemplate,
  onOpenTemplates,
  onOpenMerchantPortal,
}) => {
  const { t } = useLanguage();

  // Templates grid: show the first 6, "show more" reveals all 67 templates.
  const [showAllTemplates, setShowAllTemplates] = React.useState(false);
  const visibleTemplates = showAllTemplates ? STUDIO_TEMPLATES : STUDIO_TEMPLATES.slice(0, 6);

  return (
    <section id="story-chaos" className="scroll-mt-24 relative pt-6 sm:pt-10 pb-12 sm:pb-16 overflow-hidden paper-pattern">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8">

        {/* ======================================================== */}
        {/* 1. HERO BANNER: HEADLINE & ACTION BUTTONS               */}
        {/* ======================================================== */}
        <div className="relative rounded-2xl md:rounded-3xl border-3 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#111111] sketch-stripes p-5 sm:p-7 overflow-hidden sketch-shadow">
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
                    <h1 className="text-2xl sm:text-4xl md:text-5xl font-black font-heading tracking-tight text-[#0F0F0F] dark:text-white">
                      <span className="font-curly">{t('hero.008')}</span> • <span className="text-[#D9722B] dark:text-[#E88B4D] font-curly">{t('hero.009')}</span>
                    </h1>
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
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-red-400 inline-block"></span>
                <span className="w-3 h-3 rounded-full bg-amber-400 inline-block"></span>
                <span className="w-3 h-3 rounded-full bg-emerald-400 inline-block"></span>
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
        {/* 3b. TEMPLATES GRID: large image cards, 2 per row        */}
        {/* Each card: big image on top + ONE small caption line    */}
        {/* underneath (name + category). Clicking opens the Studio  */}
        {/* WITH that template loaded.                             */}
        {/* ======================================================== */}
        <div id="store-playground" className="scroll-mt-24 rounded-2xl md:rounded-3xl border-3 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#111111] p-4 sm:p-5 sketch-shadow">
          <div className="flex items-center justify-between border-b-2 border-zinc-100 dark:border-[#262626] pb-2.5">
            <div className="flex items-center gap-2">
              <Grid className="w-4 h-4 text-[#D9722B]" />
              <h3 className="font-heading font-black text-sm sm:text-base text-zinc-900 dark:text-white">{t('hero.014')}</h3>
            </div>
            <span className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">{t('nav.036')}</span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-4 pt-4">
            {visibleTemplates.map((template) => (
              <button
                key={template.id}
                onClick={() => {
                  playClick();
                  onOpenStudioWithTemplate(template.id);
                }}
                className="group text-right rounded-2xl border-2 border-[#0F0F0F]/15 dark:border-[#333333] hover:border-[#D9722B] bg-neutral-50 dark:bg-[#1C1C1C]/60 overflow-hidden transition-all cursor-pointer hover:-translate-y-0.5 shadow-2xs"
              >
                <div className="relative aspect-[16/10] overflow-hidden bg-slate-900">
                  <img
                    src={template.previewImage}
                    alt={tplName(template, t)}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    loading="lazy"
                  />
                </div>
                <div className="px-2.5 sm:px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] sm:text-xs font-black font-heading text-zinc-900 dark:text-white truncate group-hover:text-[#D9722B] transition-colors">
                    {tplName(template, t)}
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-mono font-bold text-zinc-500 dark:text-zinc-400 shrink-0">
                    {tplBadge(template, t)}
                  </span>
                </div>
              </button>
            ))}
          </div>

          <div className="pt-4 space-y-2">
            <button
              onClick={() => {
                playClick();
                setShowAllTemplates((v) => !v);
              }}
              className="w-full py-2.5 px-3 rounded-xl border-2 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#262626] hover:bg-neutral-100 dark:hover:bg-[#2E2E2E] text-xs font-black font-heading text-zinc-900 dark:text-white transition-all flex items-center justify-center gap-1.5"
            >
              <Grid className="w-3.5 h-3.5 text-[#D9722B]" />
              <span>{showAllTemplates ? t('hero.001') : t('hero.002')}</span>
            </button>
            <button
              onClick={() => {
                playClick();
                onOpenTemplates();
              }}
              className="w-full py-2.5 px-3 rounded-xl bg-[#D9722B] hover:bg-[#C25E1D] text-white text-xs font-black font-heading transition-all flex items-center justify-center gap-1.5"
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
          <div className="p-3 sm:p-4 border-2 border-[#0F0F0F]/15 dark:border-[#262626] rounded-2xl bg-white dark:bg-[#1C1C1C] sketch-shadow-sm">
            <div className="text-2xl sm:text-3xl font-black font-mono text-[#D9722B] dark:text-[#E88B4D]">67</div>
            <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 mt-1">{t('hero.017')}</div>
          </div>
          <div className="p-3 sm:p-4 border-2 border-[#0F0F0F]/15 dark:border-[#262626] rounded-2xl bg-white dark:bg-[#1C1C1C] sketch-shadow-sm">
            <div className="text-2xl sm:text-3xl font-black font-mono text-[#D9722B] dark:text-[#E88B4D]">0%</div>
            <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 mt-1">{t('hero.018')}</div>
          </div>
          <div className="p-3 sm:p-4 border-2 border-[#0F0F0F]/15 dark:border-[#262626] rounded-2xl bg-white dark:bg-[#1C1C1C] sketch-shadow-sm">
            <div className="text-2xl sm:text-3xl font-black font-mono text-[#D9722B] dark:text-[#E88B4D]">100%</div>
            <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 mt-1">{t('hero.019')}</div>
          </div>
          <div className="p-3 sm:p-4 border-2 border-[#0F0F0F]/15 dark:border-[#262626] rounded-2xl bg-white dark:bg-[#1C1C1C] sketch-shadow-sm">
            <div className="text-2xl sm:text-3xl font-black font-mono text-[#D9722B] dark:text-[#E88B4D]">{t('hero.020')}</div>
            <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 mt-1">{t('hero.021')}</div>
          </div>
        </div>

      </div>

      {/* ======================================================== */}
      {/* 5. FLOATING BENTO DOCK (Clean, minimal quick access)     */}
      {/* ======================================================== */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-1rem)] px-2 py-3 rounded-2xl bg-[#0F0F0F]/90 dark:bg-[#111111]/95 backdrop-blur-md border-2 border-white/20 dark:border-[#333333] shadow-2xl flex items-center gap-1 sm:gap-1.5 text-white">
        <button
          onClick={() => {
            playClick();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="p-2.5 sm:px-3 sm:py-2 rounded-xl hover:bg-white/10 flex items-center gap-1.5 text-xs font-bold transition-colors"
          title={t('hero.003')}
        >
          <Home className="w-4 h-4 text-[#D9722B]" />
          <span className="hidden sm:inline">{t('hero.003')}</span>
        </button>

        <button
          onClick={() => {
            playClick();
            onOpenTemplates();
          }}
          className="p-2.5 sm:px-3 sm:py-2 rounded-xl hover:bg-white/10 flex items-center gap-1.5 text-xs font-bold transition-colors"
          title={t('app.029')}
        >
          <Grid className="w-4 h-4 text-zinc-300" />
          <span className="hidden sm:inline">{t('hero.022')}</span>
        </button>

        <button
          onClick={() => {
            playClick();
            onOpenStudio();
          }}
          className="p-2.5 sm:px-3 sm:py-2 rounded-xl hover:bg-white/10 flex items-center gap-1.5 text-xs font-bold transition-colors"
          title={t('hero.004')}
        >
          <Hammer className="w-4 h-4 text-zinc-300" />
          <span className="hidden sm:inline">{t('hero.023')}</span>
        </button>

        {onOpenMerchantPortal && (
          <button
            onClick={() => {
              playClick();
              onOpenMerchantPortal();
            }}
            className="p-2.5 sm:px-3 sm:py-2 rounded-xl hover:bg-white/10 flex items-center gap-1.5 text-xs font-bold transition-colors"
            title={t('hero.005')}
          >
            <User className="w-4 h-4 text-zinc-300" />
            <span className="hidden sm:inline">{t('hero.024')}</span>
          </button>
        )}

        <div className="w-[1px] h-7 bg-white/20 mx-1"></div>

        <button
          onClick={() => {
            playClick();
            onOpenOrderModal();
          }}
          className="px-3 py-2.5 rounded-xl bg-[#D9722B] hover:bg-[#C25E1D] text-white flex items-center gap-1.5 text-xs font-black shadow-md transition-all transform hover:scale-105 active:scale-95"
          title={t('hero.006')}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>{t('nav.023')}</span>
        </button>
      </div>

    </section>
  );
};
