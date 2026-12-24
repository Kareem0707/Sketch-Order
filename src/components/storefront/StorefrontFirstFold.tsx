// StorefrontFirstFold — header + hero, the real first fold.
//
// One composition shared by:
//   - template covers (desktop 1280x800 stage + mobile 390px phone,
//     rendered natively then downscaled by ScaledFirstFoldStage), and
//   - the live generic storefront / Studio preview / demo, which render
//     the same hero architecture under their own real header
//     (externalHeader: their header carries cart/search/menu wiring and
//     must stay sticky above every page, so it cannot move inside the
//     hero's section-order slot; the architecture below it is identical).
//
// Header rule: the real StorefrontHeader sits ABOVE the hero in flow,
// except fullbleed-cinema-center where it floats over
// the photo. Covers pass isCover: handlers are stripped, the whole fold
// is pointer-events-none + aria-hidden, and no cart side effect can
// fire from a card. The platform seal never renders here.
import React, { useEffect, useRef, useState } from 'react';
import {
  FullBleedHeroSystem,
  type FullBleedHeroSystemProps,
  type HeroLayoutMode,
} from './FullBleedHeroSystem';
import type { StorefrontHeaderPreset } from './StorefrontHeader';
// STEP 4: header is lazy — the live store renders its own wired
// header (externalHeader) and never downloads this one; covers
// stream it with a reserved-height shell.
const StorefrontHeader = React.lazy(() =>
  import('./StorefrontHeader').then((m) => ({
    default: m.StorefrontHeader,
  })),
);
import {
  observeCoverIntersection,
  observeCoverResize,
} from './coverObservers';
// Bundle trim (2026-12-23): hero archetype/polarity/display-font
// resolution lives HERE (lazy first-fold chunk, which already pulls
// industry-architectures via FullBleedHeroSystem) instead of in
// TenantLiveStore, so the assignment tables leave the store static
// closure. Covers/Studio keep passing variant/polarity/displayFont
// explicitly and are unaffected.
// STEP 4: only tiny normalizers ride the store; the template's
// variant+polarity arrive baked via templateLite props.
import {
  normalizeDisplayFont,
  normalizeHeroArchetype,
  type DisplayFont,
  type HeroArchetypeId,
  type HeroPolarity,
} from '../../lib/heroLite';

export interface StorefrontFirstFoldProps extends Omit<
  FullBleedHeroSystemProps,
  'surface' | 'hideHeader' | 'layout' | 'viewportMode' | 'variant' | 'polarity' | 'displayFont'
> {
  /** Explicit hero architecture (covers/Studio). Omit with
   *  resolveHeroForTemplate to resolve from slug + merchant pick. */
  variant?: HeroArchetypeId;
  polarity?: HeroPolarity;
  displayFont?: DisplayFont;
  /** Merchant's Studio hero pick (legacy values normalized here). */
  heroArchetypeRaw?: string | null;
  /** Untrusted display-font value (lite meta), normalized here. */
  displayFontRaw?: unknown;
  /** Live store: variant = merchant pick ?? template archetype,
   *  polarity = template polarity unless the merchant picked,
   *  displayFont = normalized lite-meta font ?? Cairo. Exactly the
   *  resolution TenantLiveStore used to do inline. */
  resolveHeroForTemplate?: boolean;
  layout: Exclude<HeroLayoutMode, 'responsive'> | 'responsive';
  /** Header preset from the template's header axis. */
  headerPreset?: StorefrontHeaderPreset;
  cardBg?: string;
  textColor?: string;
  onAccent?: string;
  logoUrl?: string | null;
  category?: string | null;
  cartCount?: number;
  cartTotal?: number;
  announcement?: string | null;
  onOpenCart?: () => void;
  onMenu?: () => void;
  onHeaderSearch?: () => void;
  onNavigate?: (id: string) => void;
  /** Live/Studio/demo: parent already renders the real header above. */
  externalHeader?: boolean;
  className?: string;
}

export const StorefrontFirstFold: React.FC<StorefrontFirstFoldProps> = (props) => {
  const {
    layout,
    headerPreset = 'minimal-glass',
    cardBg = '#FFFFFF',
    textColor = '#141517',
    onAccent = '#FFFFFF',
    logoUrl,
    category,
    cartCount = 2,
    cartTotal,
    announcement,
    onOpenCart,
    onMenu,
    onHeaderSearch,
    onNavigate,
    externalHeader = false,
    className = '',
    variant: variantProp,
    polarity: polarityProp,
    displayFont: displayFontProp,
    heroArchetypeRaw,
    displayFontRaw,
    resolveHeroForTemplate = false,
    ...heroRest
  } = props;
  const merchantPick = resolveHeroForTemplate
    ? normalizeHeroArchetype(heroArchetypeRaw)
    : undefined;
  const heroProps = {
    ...heroRest,
    variant: merchantPick ?? variantProp ?? 'focal-centered-layered',
    polarity: polarityProp,
    displayFont:
      displayFontProp ??
      (resolveHeroForTemplate
        ? normalizeDisplayFont(displayFontRaw) ?? 'Cairo'
        : undefined),
  };
  const lang = heroProps.lang ?? 'ar';
  // Responsive (live/preview): header follows CONTAINER width, so a
  // 390px phone frame on a desktop window gets the mobile header.
  const foldRef = useRef<HTMLDivElement | null>(null);
  const [containerMobile, setContainerMobile] = useState(
    () => typeof window === 'undefined' || window.innerWidth < 768,
  );
  // True only after a real container measure <768 (never the
  // initial viewport guess — a desktop miniature on a phone must
  // not flash the mobile tree before its 1280 measure lands).
  const [measuredNarrow, setMeasuredNarrow] = useState(false);
  const isCover = !!heroProps.isCover;
  useEffect(() => {
    // Measure for 'responsive' AND for the narrow-container guard
    // below. contentRect is the UNSCALED layout width, so a 1280px
    // desktop miniature scaled onto a phone still reads 1280.
    if (layout === 'mobile' || isCover) return;
    const el = foldRef.current;
    if (!el) return;
    return observeCoverResize(el, (width) => {
      if (width > 0) { setContainerMobile(width < 768); setMeasuredNarrow(width < 768); }
    });
  }, [layout, isCover]);
  // Hero-collapse guard (2026-12-23): a caller forcing layout=
  // 'desktop' into a genuinely narrow container (public demo on a
  // phone: compact=false) squeezed the desktop tree into 393px —
  // 3-panel runway / 12-col bento at phone width, AutoFit headline
  // crushed to ~15px. Non-cover desktop in a <768px container
  // renders the mobile tree instead. Covers (isCover, native
  // 1280/390 canvas) and scaled desktop miniatures (layout width
  // 1280) are untouched, so cover == live first fold holds.
  const narrowGuard = layout === 'desktop' && !isCover && measuredNarrow;
  const effectiveLayout = narrowGuard ? 'mobile' : layout;
  const effectiveMobile = effectiveLayout === 'mobile' || (effectiveLayout === 'responsive' && containerMobile);
  const floating = heroProps.variant === 'fullbleed-cinema-center';
  const surface = narrowGuard
    ? 'live'
    : layout === 'desktop'
      ? 'desktop-cover'
      : layout === 'mobile'
        ? 'mobile-cover'
        : 'live';

  const header = externalHeader ? null : (
    <React.Suspense fallback={<div className="h-16 shrink-0" style={{ backgroundColor: cardBg }} aria-hidden="true" />}>
    <StorefrontHeader
      preset={floating ? 'luxury-transparent' : headerPreset}
      mode="container"
      forceBreakpoint={effectiveMobile ? 'mobile' : 'desktop'}
      storeName={heroProps.name}
      templateSlug={heroProps.slug}
      niche={heroProps.niche}
      category={category}
      logoUrl={logoUrl}
      showStoreName={heroProps.showStoreName}
      categories={heroProps.categories ?? []}
      activeCategory={heroProps.categories?.[0]}
      navItems={
        lang === 'en'
          ? [
              { id: 'home', label: 'Home' },
              { id: 'products', label: 'Products' },
              { id: 'offers', label: 'Offers' },
            ]
          : [
              { id: 'home', label: 'الرئيسية' },
              { id: 'products', label: 'المنتجات' },
              { id: 'offers', label: 'العروض' },
            ]
      }
      activeNav="home"
      onNavigate={isCover ? undefined : onNavigate}
      onOpenCart={isCover ? undefined : onOpenCart}
      onSearch={isCover ? undefined : onHeaderSearch}
      onMenu={isCover ? undefined : onMenu}
      storeLanguage={lang}
      cartCount={cartCount}
      cartTotal={cartTotal}
      currency={lang === 'en' ? 'EGP' : 'ج.م'}
      announcement={announcement}
      accent={heroProps.accent}
      onAccent={onAccent}
      cardBg={cardBg}
      textColor={textColor}
      sticky={false}
      opaque
      className={floating ? 'absolute inset-x-0 top-0 z-20' : 'relative z-20 shrink-0'}
    />
    </React.Suspense>
  );

  return (
    <div
      ref={foldRef}
      data-first-fold={heroProps.variant}
      data-first-fold-layout={effectiveLayout}
      aria-hidden={isCover || undefined}
      className={`relative flex w-full flex-col overflow-hidden ${
        isCover ? 'h-full' : ''
      } ${isCover ? 'pointer-events-none select-none' : ''} ${className}`}
      style={{ backgroundColor: cardBg }}
    >
      {header}
      <FullBleedHeroSystem
        {...heroProps}
        logoUrl={logoUrl}
        surface={surface}
        viewportMode={effectiveLayout}
        layout={effectiveLayout}
        hideHeader
        onCta={isCover ? undefined : heroProps.onCta}
        onSearch={isCover ? undefined : heroProps.onSearch}
        onCategory={isCover ? undefined : heroProps.onCategory}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// ScaledFirstFoldStage — native-size canvas downscaled into a card/phone.
//
// The child renders at its REAL native size (1280x800 desktop,
// 390x844 mobile) and is scaled by containerWidth / nativeWidth,
// measured with ResizeObserver. Direction logic: the scaler shell is
// dir="ltr" and the canvas is pinned left-0/top-0 with
// transform-origin "top left", so scaling is purely physical and can
// never mirror or offset under an RTL ancestor; the canvas content
// itself carries its own dir (ar = rtl) inside. The shell isolates
// stacking (isolation: isolate), kills backdrop-filter on every
// descendant (glass blur inside a scaled layer is a known soft-raster /
// repaint trap), never sets will-change at rest, and lazy-mounts the
// canvas only when the card approaches the viewport
// (IntersectionObserver, 400px root margin) so a 144-card gallery does
// not mount 144 first folds up front.
// ---------------------------------------------------------------------------

export interface ScaledFirstFoldStageProps {
  nativeWidth: number;
  nativeHeight: number;
  /** Placeholder paint before lazy mount / first measure. */
  placeholderBg?: string;
  className?: string;
  /** Font stacks the canvas renders in (template meta + catalog
   *  display font). Loaded on demand — batched across every card
   *  entering in the same tick — when this stage nears the viewport,
   *  the same IntersectionObserver trigger that lazy-mounts the
   *  canvas, so a 144-card gallery never requests 144 families up
   *  front (Task B: index.html carries core fonts only). */
  fontStacks?: readonly (string | null | undefined)[];
  children: React.ReactNode;
}

export const ScaledFirstFoldStage: React.FC<ScaledFirstFoldStageProps> = ({
  nativeWidth,
  nativeHeight,
  placeholderBg = '#111111',
  className = '',
  fontStacks,
  children,
}) => {
  const fontStacksKey = (fontStacks ?? []).join('|');
  const shellRef = useRef<HTMLDivElement>(null);
  const [containerW, setContainerW] = useState(0);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const el = shellRef.current;
    if (!el) return;
    const measure = () => {
      // Integer-snap the container width: a fractional stage width
      // gives a fractional scale, and the scaled canvas rasterizes
      // off-pixel (soft text/images on covers). Whole px in, scale
      // rounded to 3 decimals below.
      const w = Math.round(el.getBoundingClientRect().width);
      if (w > 0) setContainerW((prev) => (prev !== w ? w : prev));
    };
    measure();
    // Shared page-wide observers (coverObservers): one RO + one IO
    // per rootMargin total, not one pair per cover stage.
    const offResize = observeCoverResize(el, (width) => {
      const w = Math.round(width);
      if (w > 0) setContainerW((prev) => (prev !== w ? w : prev));
    });
    let offIntersect: (() => void) | undefined;
    offIntersect = observeCoverIntersection(
      el,
      (isIntersecting) => {
        if (!isIntersecting) return;
        // Display fonts arrive with the canvas, not at page load.
        if (fontStacksKey) void import('../../utils/dynamic-fonts').then((m) => m.ensureGoogleFontsLoaded(...fontStacksKey.split('|')));
        setMounted(true);
        offIntersect?.();
      },
      '250px',
    );
    return () => {
      offResize();
      offIntersect?.();
    };
    // fontStacksKey is stable per template; re-running would only
    // re-observe an already-mounted stage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scale = containerW > 0 ? Math.round((containerW / nativeWidth) * 1000) / 1000 : 0;
  return (
    <div
      ref={shellRef}
      dir="ltr"
      data-scaled-first-fold={`${nativeWidth}x${nativeHeight}`}
      className={`relative h-full w-full overflow-hidden ${className}`}
      style={{ isolation: 'isolate', backgroundColor: placeholderBg }}
    >
      {mounted && scale > 0 && (
        <div
          aria-hidden="true"
          inert
          className="pointer-events-none absolute top-0 left-0 select-none [&_*]:[backdrop-filter:none!important] [&_*]:[-webkit-backdrop-filter:none!important]"
          style={{
            width: nativeWidth,
            height: nativeHeight,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
};

export default StorefrontFirstFold;
