// Homepage top-6 templates strip + metrics.
//
// 2026-12-23 visual restore: the strip previously painted a generic
// lite stage (dark banner + اطلب الآن pill on desktop, bare-photo
// phone + generic المنتجات grid on mobile) that collapsed every
// Special flagship to the same look. It now renders the EXACT same
// bespoke covers as /templates — TemplateMarketplaceCard with the
// generated per-template galleryLite data (desktop 16:10 browser
// chrome + scaled 1280 first fold, polarity/fonts/paradigm layout;
// mobile dual staggered iPhones, right = complete hero headline/CTA,
// left = template-styled Phone-2 sheet) — via HomeFlagshipCovers.
//
// Bundle contract: only the six flagships are referenced anywhere on
// this path (no 153-template catalog, no studioData, no glob). The
// rich renderer is React.lazy and mounts only when the strip nears
// the viewport (IntersectionObserver, 400px rootMargin); until then
// six CLS-safe skeletons with the gallery card's exact geometry
// (platform.css .tpl-card-skeleton formula, inlined as Tailwind so
// it holds before platform.css arrives with the rich chunk) occupy
// the grid. Brand Preview applies inside the card's
// templateCardTheme, identical to /templates.
import React, {
  Suspense,
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ArrowLeft, Grid } from 'lucide-react';
import { ModeSwitcher, type PreviewMode } from './marketplaceControls';
import { HOME_TEMPLATE_COUNT_LITE } from './homeFlagshipsLite';
import { playClick } from '../utils/soundEffects';
import { useFavorites } from '../lib/favorites';
import { setDockOverlayOpen } from '../lib/dockOverlay';
import type { TemplateId } from '../types';
import type { StudioTemplateMeta } from './studioData';
import { useLanguage } from '../i18n';
import { SketchButton } from './ui/SketchButton';
import { SketchBadge } from './ui/SketchBadge';
import { DraftingSheetReveal } from './motion/DraftingSheetReveal';
import { DraftingFrameCorners } from './motion/DraftingFrameCorners';
import { BrandPreviewTriggerBar } from './templates/BrandPreviewTriggerBar';

const TemplateLivePreviewModal = React.lazy(() =>
  import('./TemplateLivePreviewModal').then((m) => ({
    default: m.TemplateLivePreviewModal,
  })),
);
const HomeFlagshipCovers = React.lazy(() =>
  import('./HomeFlagshipCovers').then((m) => ({
    default: m.HomeFlagshipCovers,
  })),
);

/** The six home flagships, in home order (Inferno first) — skeleton
 *  keys only; the rich chunk carries their data. */
const HOME_FLAGSHIP_IDS = [
  'inferno',
  'monolith',
  'atelier',
  'stride',
  'nexus',
  'aether',
] as const;

/** CLS-safe card skeleton: gallery geometry (16:10 stage + footer +
 *  mobile thumb row) via the .tpl-card-skeleton padding formula. */
const CoverSkeleton: React.FC<{ id: string }> = ({ id }) => (
  <div
    aria-hidden="true"
    data-home-cover-skeleton={id}
    className="h-0 overflow-hidden rounded-[20px] border border-[var(--mk-hairline,#e6e3dc)] bg-[var(--mk-card,#ffffff)] pt-[calc(62.5%_+_122.5px)] lg:pt-[calc(62.5%_+_74.5px)]"
  />
);

interface HomeTemplatesStripProps {
  isDarkMode: boolean;
  onOpenStudioWithTemplate: (templateId: TemplateId) => void;
  onOpenTemplates: () => void;
  onOpenLiveStore: (templateId: TemplateId) => void;
}

export const HomeTemplatesStrip: React.FC<HomeTemplatesStripProps> = (props) => {
  const { isDarkMode, onOpenStudioWithTemplate, onOpenTemplates, onOpenLiveStore } =
    props;
  const { t } = useLanguage();
  const { isFavorite, toggleFavorite } = useFavorites();
  const [previewMode, setPreviewMode] = useState<PreviewMode>('mobile');
  const [previewTemplate, setPreviewTemplate] =
    useState<StudioTemplateMeta | null>(null);
  // Rich covers arm only near the viewport: initial home JS stays
  // lite; no scroll here = no card-renderer download.
  const [coversArmed, setCoversArmed] = useState(false);
  const [visibleCount, setVisibleCount] = useState(HOME_TEMPLATE_COUNT_LITE);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDockOverlayOpen(previewTemplate != null);
    return () => setDockOverlayOpen(false);
  }, [previewTemplate]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setCoversArmed(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        setCoversArmed(true);
      },
      { rootMargin: '400px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const changeMode = (next: PreviewMode) => {
    // Re-mounting 6 dual-phone/desktop covers is the expensive
    // part — transition it so the switcher paints first.
    startTransition(() => setPreviewMode(next));
    try {
      navigator.vibrate?.(10);
    } catch {
      // nicety only
    }
  };

  const handlePreview = useCallback((template: StudioTemplateMeta) => {
    playClick();
    setPreviewTemplate(template);
  }, []);
  const handleUseTemplate = useCallback(
    (template: StudioTemplateMeta) => {
      playClick();
      onOpenStudioWithTemplate(template.id as TemplateId);
    },
    [onOpenStudioWithTemplate],
  );
  const handleVisibleCount = useCallback((count: number) => {
    setVisibleCount((prev) => (prev === count ? prev : count));
  }, []);

  const publicTemplateCount = visibleCount;
  const skeletons = HOME_FLAGSHIP_IDS.map((id) => (
    <CoverSkeleton key={id} id={id} />
  ));
  return (
    <div ref={rootRef}>
      <DraftingSheetReveal>
        <div
          id="store-playground"
          className="scroll-mt-28 relative rounded-2xl md:rounded-3xl border-3 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#111111] p-4 sm:p-5 -mx-4 sm:-mx-5 sketch-shadow"
        >
          <DraftingFrameCorners />
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-zinc-100 dark:border-[#262626] pb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Grid className="w-4 h-4 text-[#D9722B]" />
              <h3 className="font-heading font-black text-sm sm:text-base text-zinc-900 dark:text-white">
                {t('hero.014')}
              </h3>
              <ModeSwitcher
                mode={previewMode}
                onChange={changeMode}
                desktopLabel={t('gallery.modeDesktop')}
                mobileLabel={t('gallery.modeMobile')}
                isDarkMode={isDarkMode}
              />
            </div>
            <SketchBadge variant="ink" numeric={publicTemplateCount}>
              {t('nav.036', { count: '' }).trim()}
            </SketchBadge>
          </div>
          <div className="pt-3">
            <BrandPreviewTriggerBar templateCount={publicTemplateCount} />
          </div>

          <div
            data-home-templates={HOME_FLAGSHIP_IDS.length}
            data-home-covers-armed={coversArmed ? '' : undefined}
            className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6 pt-4"
          >
            {coversArmed ? (
              <Suspense fallback={skeletons}>
                <HomeFlagshipCovers
                  previewMode={previewMode}
                  isDarkMode={isDarkMode}
                  isFavorite={isFavorite}
                  onToggleFavorite={toggleFavorite}
                  onPreview={handlePreview}
                  onUseTemplate={handleUseTemplate}
                  onVisibleCount={handleVisibleCount}
                />
              </Suspense>
            ) : (
              skeletons
            )}
          </div>

          <div className="pt-4 space-y-2">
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
          </div>
        </div>
      </DraftingSheetReveal>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 text-center">
        {[
          [String(publicTemplateCount), t('hero.017')],
          ['0%', t('hero.018')],
          ['100%', t('hero.019')],
          [t('hero.020'), t('hero.021')],
        ].map(([value, label]) => (
          <div
            key={label}
            className="p-3 sm:p-4 border-2 border-[#0F0F0F] dark:border-[#333333] rounded-2xl bg-white dark:bg-[#1C1C1C] sketch-shadow-sm transition-transform hover:-translate-y-0.5"
          >
            <div className="text-2xl sm:text-3xl font-black text-[#D9722B] dark:text-[#E88B4D]">
              {value}
            </div>
            <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400 mt-1">
              {label}
            </div>
          </div>
        ))}
      </div>

      <Suspense fallback={null}>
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
    </div>
  );
};
