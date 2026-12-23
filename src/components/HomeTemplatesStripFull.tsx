// Homepage top-6 templates strip + metrics — FULL version.
// BUN-01 (Pass A): the default home strip is now the lite
// HomeTemplatesStrip (homeFlagshipsLite data, <25KB, no catalog).
// This full version (144-template catalog + marketplace card
// renderer with real first-fold covers) streams in ONLY when admin
// template overrides exist, because featured/hidden/display-order
// overrides can change which 6 show and restyle them — the lite
// dataset must never override the admin's published selection.

import React, { Suspense, startTransition, useEffect, useState } from 'react';
import { ArrowLeft, Grid } from 'lucide-react';
import { NEW_TEMPLATE_IDS, TemplateMarketplaceCard } from './templateCardComposition';
import './catalogCardData'; // Phase 1.6: register catalog card-data provider
import { ModeSwitcher, type PreviewMode } from './marketplaceControls';
import { STUDIO_TEMPLATES, type StudioTemplateMeta } from './studioData';
import {
  homeTemplates,
  useTemplateOverrides,
  visibleTemplateCount,
} from '../lib/templateOverrides';
import { playClick } from '../utils/soundEffects';
import { useFavorites } from '../lib/favorites';
import { setDockOverlayOpen } from '../lib/dockOverlay';
import type { TemplateId } from '../types';
import { useLanguage } from '../i18n';
import { SketchButton } from './ui/SketchButton';
import { SketchBadge } from './ui/SketchBadge';
import { DraftingSheetReveal } from './motion/DraftingSheetReveal';
import { DraftingFrameCorners } from './motion/DraftingFrameCorners';
import { BrandPreviewTriggerBar } from './templates/BrandPreviewTriggerBar';

const TemplateLivePreviewModal = React.lazy(() =>
  import('./TemplateLivePreviewModal').then((m) => ({ default: m.TemplateLivePreviewModal })),
);

interface HomeTemplatesStripFullProps {
  isDarkMode: boolean;
  onOpenStudioWithTemplate: (templateId: TemplateId) => void;
  onOpenTemplates: () => void;
  onOpenLiveStore: (templateId: TemplateId) => void;
}

export const HomeTemplatesStripFull: React.FC<HomeTemplatesStripFullProps> = ({
  isDarkMode,
  onOpenStudioWithTemplate,
  onOpenTemplates,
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
  // ModeSwitcher beside the heading — the same capsule the #/templates
  // gallery uses. Default mobile (phone-first audience's view).
  const [previewMode, setPreviewMode] = useState<PreviewMode>('mobile');
  const changeMode = (next: PreviewMode) => {
    // Re-mounting 6 dual-phone/desktop covers is the expensive
    // part — transition it so the switcher paints first.
    startTransition(() => setPreviewMode(next));
    try {
      navigator.vibrate?.(10);
    } catch {
      // Ignore — vibration is a nicety, never a failure.
    }
  };

  // Home selection is override-proof: exactly 6 Special templates,
  // Inferno first (homeTemplates), even with featured/hidden/
  // display-order overrides — overrides only restyle the cards.
  // The count pill / metrics / CTA report the
  // LIVE visible count, never a stale hardcoded 144.
  const templateOverrides = useTemplateOverrides();
  const visibleTemplates = homeTemplates(STUDIO_TEMPLATES, templateOverrides, 6).slice(0, 6);
  const publicTemplateCount = visibleTemplateCount(STUDIO_TEMPLATES, templateOverrides);

  return (
    <>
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
              <Grid className="w-4 h-4 text-[#C2410C]" />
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
            <SketchBadge variant="ink" numeric={publicTemplateCount}>{t('nav.036', { count: '' }).trim()}</SketchBadge>
          </div>

          <div className="pt-3"><BrandPreviewTriggerBar templateCount={publicTemplateCount} /></div>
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
            <div className="text-2xl sm:text-3xl font-black text-[#C2410C] dark:text-[#E88B4D]">{publicTemplateCount}</div>
            <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 mt-1">{t('hero.017')}</div>
          </div>
          <div className="p-3 sm:p-4 border-2 border-[#0F0F0F] dark:border-[#333333] rounded-2xl bg-white dark:bg-[#1C1C1C] sketch-shadow-sm transition-transform hover:-translate-y-0.5">
            <div className="text-2xl sm:text-3xl font-black text-[#C2410C] dark:text-[#E88B4D]">0%</div>
            <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 mt-1">{t('hero.018')}</div>
          </div>
          <div className="p-3 sm:p-4 border-2 border-[#0F0F0F] dark:border-[#333333] rounded-2xl bg-white dark:bg-[#1C1C1C] sketch-shadow-sm transition-transform hover:-translate-y-0.5">
            <div className="text-2xl sm:text-3xl font-black text-[#C2410C] dark:text-[#E88B4D]">100%</div>
            <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 mt-1">{t('hero.019')}</div>
          </div>
          <div className="p-3 sm:p-4 border-2 border-[#0F0F0F] dark:border-[#333333] rounded-2xl bg-white dark:bg-[#1C1C1C] sketch-shadow-sm transition-transform hover:-translate-y-0.5">
            <div className="text-2xl sm:text-3xl font-black text-[#C2410C] dark:text-[#E88B4D]">{t('hero.020')}</div>
            <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 mt-1">{t('hero.021')}</div>
          </div>
        </div>

      <Suspense fallback={null}>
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
      </Suspense>
    </>
  );
};
