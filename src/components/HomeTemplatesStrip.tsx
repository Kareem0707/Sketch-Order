// Homepage top-6 templates strip + metrics — LITE (BUN-01, Pass A).
// Renders the six flagships from homeFlagshipsLite.ts (<25KB with
// this file) instead of pulling the 144-template catalog +
// marketplace card renderer + first-fold chunk (~1.8MB) onto home.
// Cards keep marketplace geometry (16:10 stage, dual staggered
// phones in mobile mode, footer, thumb actions); the stage is a
// lite composition of the template's real hero/categories/products
// and the live preview modal (real first fold) streams in on first
// preview click. Admin overrides are the one thing lite data
// cannot know: near the viewport it checks the override registry
// (dynamic import) and swaps to HomeTemplatesStripFull if any
// override exists. Likes likewise arm on visibility.
import React, { Suspense, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpLeft, Grid, Heart, ShoppingBag } from 'lucide-react';
import { ModeSwitcher, type PreviewMode } from './marketplaceControls';
import {
  HOME_FLAGSHIPS_LITE,
  HOME_TEMPLATE_COUNT_LITE,
  type HomeFlagshipLite,
} from './homeFlagshipsLite';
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
import { Realistic3DIPhoneFrame } from './hardware/Realistic3DIPhoneFrame';
import { motion, useReducedMotion, type Variants } from 'motion/react';
import { SmartStoreImage } from './storefront/SmartStoreImage';
// Dual-tier templates (Phase 1): tiny dependency-free helper, safe for
// the lite home bundle (unlike templateCardComposition).
import { isSpecialTemplate } from '../../config/template-tiers';
import { useGlobalBrandPreview } from '../context/GlobalBrandPreviewContext';
import {
  mergePreviewProductsLite,
  nicheSuggestionCopyLite,
  nicheUrlsForTemplateLite,
} from '../lib/brandPreviewRegistry';
import {
  brandPreviewNicheRelation,
  isBrandPreviewAdapted,
} from '../lib/brandPreviewNicheMatch';
import { BrandLogoMark } from './storefront/BrandLogoMark';
import { BrandPreviewTriggerBar } from './templates/BrandPreviewTriggerBar';

const TemplateLivePreviewModal = React.lazy(() =>
  import('./TemplateLivePreviewModal').then((m) => ({
    default: m.TemplateLivePreviewModal,
  })),
);
const HomeTemplatesStripFull = React.lazy(() =>
  import('./HomeTemplatesStripFull').then((m) => ({
    default: m.HomeTemplatesStripFull,
  })),
);
const TemplateLikeButton = React.lazy(() =>
  import('./TemplateLikeButton').then((m) => ({
    default: m.TemplateLikeButton,
  })),
);

interface HomeTemplatesStripProps {
  isDarkMode: boolean;
  onOpenStudioWithTemplate: (templateId: TemplateId) => void;
  onOpenTemplates: () => void;
  onOpenLiveStore: (templateId: TemplateId) => void;
}

/** Lite stage: desktop = hero fold, mobile = dual staggered phones. */
const LiteStage: React.FC<{ tpl: HomeFlagshipLite; mode: PreviewMode }> = ({
  tpl: tplIn,
  mode,
}) => {
  const bp = useGlobalBrandPreview();
  // Module 1 relation: flagship native niche (id overrides) vs
  // merchant niche — same preserves native hero/products/copy.
  const relation = bp.active
    ? brandPreviewNicheRelation(bp.data.niche, tplIn.id)
    : 'none';
  const adapted = bp.active && isBrandPreviewAdapted(relation, bp.data.nicheMatchImages);
  const suggestionCopy = bp.active ? nicheSuggestionCopyLite(bp.data, relation, tplIn.id) : null;
  // Per-template niche slice seeded on tpl.id (hero + product photos
  // differ per flagship; merchant uploads win) via the lite merge.
  const nicheUrls = bp.active
    ? nicheUrlsForTemplateLite(tplIn.id, bp.data, bp.urls, relation)
    : null;
  const heroUrl = nicheUrls?.hero || tplIn.hero;
  const tpl: HomeFlagshipLite = bp.active
    ? {
        ...tplIn,
        name: bp.data.storeName?.trim() || tplIn.name,
        hero: heroUrl,
        tagline:
          bp.data.heroTitle?.trim() ||
          bp.data.description?.trim() ||
          (adapted ? suggestionCopy?.heroTitle : undefined) ||
          tplIn.tagline,
        accent: bp.data.accentColor?.trim() || tplIn.accent,
        cats: bp.data.categories?.length
          ? bp.data.categories.slice(0, 4)
          : adapted && suggestionCopy?.categories.length
            ? suggestionCopy.categories
            : tplIn.cats,
        products: mergePreviewProductsLite(
          tplIn.products.map((p, i) => ({
            id: `home-${tplIn.id}-${i}`,
            name: p.n,
            price: p.p,
            category: tplIn.cats[0] ?? 'عام',
            imageUrl: p.img,
          })),
          bp.data,
          bp.urls.products,
          heroUrl,
          tplIn.id,
          relation,
        )
          .slice(0, Math.max(4, tplIn.products.length))
          .map((p) => ({ n: p.name, p: p.price, img: p.imageUrl })),
      }
    : tplIn;
  const inferno = tpl.id === 'inferno' && !adapted;
  const heroFold = (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden"
      style={{ backgroundColor: tpl.bg, color: tpl.text }}
      dir={inferno ? 'ltr' : 'rtl'}
    >
      <div
        className="flex shrink-0 items-center justify-between gap-2 px-3 py-2"
        style={{ backgroundColor: tpl.card }}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {bp.active && bp.urls.logo && (
            <BrandLogoMark customLogoUrl={bp.urls.logo} storeName={tpl.name} size={22} background={tpl.accent} surfaceColor={tpl.card} />
          )}
          {!(bp.active && bp.urls.logo && bp.data.showStoreNameWithLogo === false) && (
            <span className="truncate text-[13px] font-black" dir="auto">
              {tpl.name}
              <span style={{ color: tpl.accent }}>. </span>
            </span>
          )}
        </span>
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white"
          style={{ backgroundColor: tpl.accent }}
        >
          <ShoppingBag className="h-3 w-3" aria-hidden="true" />
        </span>
      </div>
      <div className="relative min-h-0 flex-1">
        <SmartStoreImage
          src={tpl.hero}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 space-y-1.5 p-3 text-white">
          <p className="line-clamp-2 text-[13px] leading-snug font-black">
            {tpl.tagline}
          </p>
          <span
            className="inline-block rounded-full px-2.5 py-1 text-[10px] font-black text-white"
            style={{ backgroundColor: tpl.accent }}
          >
            {inferno ? 'Order Now' : 'اطلب الآن'}
          </span>
        </div>
      </div>
    </div>
  );
  const stage = mode === 'desktop' ? heroFold : <LiteMobileStage tpl={tpl} heroFold={heroFold} adapted={adapted} />;
  if (!adapted) return stage;
  return (
    <div className="relative h-full w-full">
      {stage}
      <span
        data-brand-adapted-badge
        className="absolute start-2.5 top-2.5 z-20 rounded-full bg-[#111111]/85 px-2.5 py-1 text-[10px] font-black text-white shadow-lg backdrop-blur-sm"
      >
        مُكيّف لمجالك
      </span>
    </div>
  );
};

/** Mobile stage: the SAME realistic dual-iPhone presentation as the
 *  gallery TemplateMobileStage — titanium chassis, notch, status bar,
 *  side buttons, glass sheen, 3D pose, staggered entrance (right
 *  phone settles -14px first, left +14px at 0.14s, 28px step), crop-
 *  to-fill bottom edge fade. Lite data only; hardware identical. */
const LITE_SPRING = { type: 'spring', stiffness: 260, damping: 24, mass: 0.9 } as const;
const LITE_HOME_VARIANTS: Variants = {
  hidden: { y: 14, opacity: 0 },
  show: { y: -14, opacity: 1, transition: { ...LITE_SPRING, delay: 0 } },
  hover: { y: -20, opacity: 1, transition: { ...LITE_SPRING, delay: 0 } },
};
const LITE_SHEET_VARIANTS: Variants = {
  hidden: { y: 42, opacity: 0 },
  show: { y: 14, opacity: 1, transition: { ...LITE_SPRING, delay: 0.14 } },
  hover: { y: 8, opacity: 1, transition: { ...LITE_SPRING, delay: 0 } },
};
const LiteMobileStage: React.FC<{ tpl: HomeFlagshipLite; heroFold: React.ReactNode; adapted?: boolean }> = ({ tpl, heroFold, adapted }) => {
  const inferno = tpl.id === 'inferno' && !adapted;
  const reduceMotion = useReducedMotion();
  const productsFold = (
    <div
      className="flex h-full w-full flex-col overflow-hidden"
      style={{ backgroundColor: tpl.bg, color: tpl.text }}
      dir={inferno ? 'ltr' : 'rtl'}
    >
      <div aria-hidden="true" className="h-[8.2cqw] shrink-0" />
      <p className="shrink-0 px-2.5 pt-1 text-[12px] font-black">
        {inferno ? 'The Menu' : 'المنتجات'}
      </p>
      <div className="flex shrink-0 gap-1 overflow-hidden px-2.5 pt-1.5">
        {tpl.cats.slice(0, 3).map((c, i) => (
          <span
            key={c}
            className="shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black whitespace-nowrap"
            style={i === 0 ? { backgroundColor: tpl.accent, color: '#fff' } : { backgroundColor: tpl.card }}
          >
            {c}
          </span>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-1.5 overflow-hidden p-2.5">
        {tpl.products.map((prod) => (
          <div key={prod.n} className="flex flex-col gap-1 rounded-xl p-1.5" style={{ backgroundColor: tpl.card }}>
            <SmartStoreImage src={prod.img} alt="" loading="lazy" decoding="async" className="aspect-[4/5] w-full rounded-lg object-cover" />
            <p className="line-clamp-2 min-h-[2.2em] text-[9px] leading-tight font-black">{prod.n}</p>
            <span className="text-[10px] font-black tabular-nums" style={{ color: tpl.accent }}>
              {prod.p.toLocaleString('en-US')} {inferno ? 'EGP' : 'ج.م'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
  const heroWithSafeArea = (
    <div className="flex h-full w-full flex-col" style={{ backgroundColor: tpl.bg }}>
      <div aria-hidden="true" className="h-[8.2cqw] shrink-0" />
      <div className="min-h-0 flex-1">{heroFold}</div>
    </div>
  );
  return (
    <div
      data-mobile-stage
      className="absolute inset-0 overflow-hidden antialiased"
      style={{
        background: `radial-gradient(90% 75% at 50% 38%, ${tpl.accent}${tpl.dark ? '6b' : '4d'}, transparent 70%), radial-gradient(130% 100% at 50% 0%, ${tpl.accent}${tpl.dark ? '4d' : '33'}, ${tpl.bg} 72%)`,
      }}
      aria-hidden="true"
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: tpl.dark
            ? 'radial-gradient(65% 55% at 50% 42%, rgba(255,255,255,0.16), transparent 70%), radial-gradient(120% 120% at 50% 50%, transparent 52%, rgba(0,0,0,0.42) 100%)'
            : `radial-gradient(65% 55% at 50% 42%, rgba(255,255,255,0.5), transparent 70%), radial-gradient(120% 120% at 50% 50%, transparent 55%, ${tpl.accent}29 100%)`,
        }}
      />
      <motion.div
        dir="ltr"
        data-cover-row
        className="absolute inset-x-0 top-0 flex items-start justify-center gap-[2%] pt-[14px]"
        style={{ perspective: '1100px' }}
        initial={reduceMotion ? 'show' : 'hidden'}
        whileInView="show"
        viewport={{ once: true, amount: 0.15 }}
        whileHover={reduceMotion ? undefined : 'hover'}
      >
        <motion.div
          data-cover-phone="home"
          variants={LITE_HOME_VARIANTS}
          className="relative z-20 order-2 w-[46%]"
          transformTemplate={({ y }) => `translateY(${Math.round(Number(y ?? 0))}px)`}
        >
          <div className="mk-phone3d mk-phone3d-home relative">
            <Realistic3DIPhoneFrame variant="card-mini" statusBarTheme={tpl.dark ? 'dark' : 'light'} statusBarBg={tpl.bg}>
              {heroWithSafeArea}
            </Realistic3DIPhoneFrame>
            <span aria-hidden="true" className="mk-phone3d-sheen" />
          </div>
        </motion.div>
        <motion.div
          data-cover-phone="spotlight"
          variants={LITE_SHEET_VARIANTS}
          className="relative z-10 order-1 w-[46%]"
          transformTemplate={({ y }) => `translateY(${Math.round(Number(y ?? 0))}px)`}
        >
          <div className="mk-phone3d mk-phone3d-sheet relative">
            <Realistic3DIPhoneFrame variant="card-mini" statusBarTheme={tpl.dark ? 'dark' : 'light'} statusBarBg={tpl.bg}>
              {productsFold}
            </Realistic3DIPhoneFrame>
            <span aria-hidden="true" className="mk-phone3d-sheen" />
          </div>
        </motion.div>
      </motion.div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-[26px]"
        style={{ background: `linear-gradient(to top, ${tpl.bg}, transparent)` }}
      />
    </div>
  );

};

export const HomeTemplatesStrip: React.FC<HomeTemplatesStripProps> = (props) => {
  const { isDarkMode, onOpenStudioWithTemplate, onOpenTemplates, onOpenLiveStore } =
    props;
  const { t, lang } = useLanguage();
  const { isFavorite, toggleFavorite } = useFavorites();
  const [previewMode, setPreviewMode] = useState<PreviewMode>('mobile');
  const [previewTemplate, setPreviewTemplate] =
    useState<StudioTemplateMeta | null>(null);
  const [useFullStrip, setUseFullStrip] = useState(false);
  const [likesArmed, setLikesArmed] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDockOverlayOpen(previewTemplate != null);
    return () => setDockOverlayOpen(false);
  }, [previewTemplate]);

  // Arm likes + overrides check only near the viewport: initial
  // home JS stays lite; no scroll here = no supabase/catalog fetch.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setLikesArmed(true);
      return;
    }
    let cancelled = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        setLikesArmed(true);
        void import('../lib/templateOverrides')
          .then(async (m) => {
            const res = await m.fetchTemplateOverrides();
            if (!cancelled && res.count > 0) setUseFullStrip(true);
          })
          .catch(() => undefined);
      },
      { rootMargin: '600px' },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, []);

  const openPreview = (id: string) => {
    playClick();
    void import('./studioData')
      .then((m) => {
        const meta = m.STUDIO_TEMPLATES.find((tpl) => tpl.id === id);
        if (meta) setPreviewTemplate(meta);
      })
      .catch(() => undefined);
  };

  if (useFullStrip) {
    return (
      <Suspense fallback={null}>
        <HomeTemplatesStripFull {...props} />
      </Suspense>
    );
  }

  const publicTemplateCount = HOME_TEMPLATE_COUNT_LITE;
  const heartFallback = (
    <span
      className="flex h-[26px] w-14 items-center justify-center rounded-full border border-[var(--mk-hairline)]"
      aria-hidden="true"
    >
      <Heart className="h-3.5 w-3.5 text-[#52525B]" />
    </span>
  );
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
                onChange={(next) => {
                  setPreviewMode(next);
                  try {
                    navigator.vibrate?.(10);
                  } catch {
                    // nicety only
                  }
                }}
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
            data-home-templates={HOME_FLAGSHIPS_LITE.length}
            data-home-templates-lite=""
            className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6 pt-4"
          >
            {HOME_FLAGSHIPS_LITE.map((tpl) => (
              <DraftingSheetReveal key={tpl.id} mobileCardFocus mobileOnly>
                <article className="drafting-card-hover site-reveal fx-tilt-card group relative flex flex-col rounded-[20px] border border-[var(--mk-hairline)] bg-[var(--mk-card)] p-3.5 shadow-[0_8px_20px_-12px_rgba(20,21,23,0.14)] transition-all duration-300 hover:-translate-y-1 hover:border-[#F97316] motion-reduce:transform-none">
                  <div className="relative aspect-[16/10] overflow-hidden rounded-[14px]">
                    <LiteStage tpl={tpl} mode={previewMode} />
                    <div className="mk-action-capsule absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
                      <div className="marketplace-liquid-glass flex items-center gap-1.5 rounded-full p-1.5">
                        <button
                          type="button"
                          onClick={() => openPreview(tpl.id)}
                          className="sketch-btn-sm sketch-btn--secondary fx-btn flex !min-h-[34px] items-center gap-1.5 !px-3.5 !py-1 text-[11px] font-black whitespace-nowrap"
                        >
                          <ArrowUpLeft className="h-3.5 w-3.5" />
                          <span>
                            {previewMode === 'desktop'
                              ? t('gallery.livePreview')
                              : t('gallery.mobilePreview')}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            playClick();
                            onOpenStudioWithTemplate(tpl.id as TemplateId);
                          }}
                          className="sketch-btn-sm fx-btn flex !min-h-[34px] items-center gap-1.5 !px-3.5 !py-1 text-[11px] font-black whitespace-nowrap bg-[#9A3412] text-white hover:bg-[#7C2D12]"
                        >
                          <span>{t('gallery.useTemplate')}</span>
                          <ArrowLeft className="h-3.5 w-3.5 ltr:rotate-180" />
                        </button>
                      </div>
                    </div>
                  </div>
                  <div
                    data-card-footer
                    className="flex items-start justify-between gap-2 px-0.5 pt-3"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <h3
                        className="min-w-0 truncate text-[18px] leading-tight font-black line-clamp-1"
                        style={{ color: isDarkMode ? '#FFFFFF' : '#111111' }}
                        dir="auto"
                      >
                        {tpl.name}
                      </h3>
                      <p
                        className="min-w-0 text-[11px] leading-snug font-bold line-clamp-2"
                        style={{ color: isDarkMode ? '#E4E4E7' : '#3F3F46' }}
                      >
                        {t(`templates.${tpl.id}.badge`) || tpl.badge} • {t(`layoutChooser.family.${tpl.family}`)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                      {/* Dual-tier (Phase 1): the special flagship
                          (Inferno) swaps its catalog pill for the
                          premium 'Special' pill — same h-26 slot, so
                          the footer row never shifts. Markup mirrors
                          SpecialTemplateBadge in
                          templateCardComposition (not imported here:
                          that module is the heavy marketplace chunk
                          this lite strip exists to avoid). */}
                      {isSpecialTemplate(tpl.id) ? (
                        <span
                          dir="ltr"
                          data-special-template-badge=""
                          className="inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-full border border-[#F97316]/45 bg-gradient-to-b from-[#26262B] to-[#101013] px-2.5 text-[11.5px] font-black leading-none tracking-wide whitespace-nowrap text-white shadow-[0_4px_14px_-6px_rgba(249,115,22,0.55)] select-none"
                        >
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F97316] shadow-[0_0_6px_rgba(249,115,22,0.9)]"
                          />
                          {lang === 'en' ? 'Special • Pro' : 'سبيشيال • برو'}
                        </span>
                      ) : (
                        <span className="inline-flex h-[26px] items-center rounded-full bg-[#FFF1E6] px-2.5 text-[11px] font-black text-[#9A3412] dark:bg-[#2A1A10] dark:text-[#FDBA74]">
                          {t('gallery.tierFree')}
                        </span>
                      )}
                      {likesArmed ? (
                        <Suspense fallback={heartFallback}>
                          <TemplateLikeButton
                            slug={tpl.id}
                            isFavorite={isFavorite(tpl.id)}
                            onToggleFavorite={toggleFavorite}
                            isDarkMode={isDarkMode}
                            variant="card"
                          />
                        </Suspense>
                      ) : (
                        <button
                          type="button"
                          aria-pressed={isFavorite(tpl.id)}
                          aria-label={t('likes.like')}
                          onClick={() => toggleFavorite(tpl.id)}
                          className="flex h-[26px] w-14 items-center justify-center rounded-full border border-[var(--mk-hairline)] bg-white text-[#3F3F46] dark:border-[#2A2A2A] dark:bg-[#262626] dark:text-[#E4E4E7]"
                        >
                          <Heart
                            className={`h-3.5 w-3.5 ${isFavorite(tpl.id) ? 'fill-[#D9722B] text-[#D9722B]' : ''}`}
                          />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="mk-thumb-actions grid grid-cols-2 gap-2 pt-2 lg:hidden">
                    <button
                      type="button"
                      onClick={() => openPreview(tpl.id)}
                      className="sketch-btn-sm sketch-btn--secondary fx-btn flex !min-h-[40px] items-center justify-center gap-1.5 !px-3.5 !py-1 text-[11px] font-black"
                    >
                      <ArrowUpLeft className="h-4 w-4 text-[#9A3412] dark:text-[#FDBA74]" />
                      <span>
                        {previewMode === 'desktop'
                          ? t('gallery.livePreview')
                          : t('gallery.mobilePreview')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playClick();
                        onOpenStudioWithTemplate(tpl.id as TemplateId);
                      }}
                      className="sketch-btn-sm fx-btn flex !min-h-[40px] items-center justify-center gap-1.5 !px-3.5 !py-1 text-[11px] font-black bg-[#9A3412] text-white"
                    >
                      <span>{t('gallery.useTemplate')}</span>
                      <ArrowLeft className="h-4 w-4 ltr:rotate-180" />
                    </button>
                  </div>
                </article>
              </DraftingSheetReveal>
            ))}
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
