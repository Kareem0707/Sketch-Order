// FullBleedHeroSystem (full-bleed hero system, Part A).
//
// One hero renderer for three surfaces — the live storefront
// (min-h-[88vh]), the desktop template cover (inside the browser
// frame) and the mobile cover's right phone — driven by the eight
// hero archetypes in lib/heroArchetypes.ts. The variant is resolved
// by the caller via heroArchetypeForTemplate(id) (catalog map, so
// neighbouring covers never repeat a structure); this component only
// renders the variant it is given, which keeps covers and the bought
// live store structurally identical.
//
// Contract notes:
//  - Existing images only: heroImage is the template previewImage /
//    merchant hero, resized per surface (live w=1920, desktop cover
//    w=960, mobile cover w=640) through getOptimizedImageAttrs plus a
//    width rewrite for Unsplash/Pexels URLs (the 'cover-mini' slot is
//    w=600, too soft for the desktop stage; the 'hero-desktop' slot
//    srcSet starts at 1024w). Unknown hosts pass through untouched.
//  - Headline goes through StyledRichHeadline so merchant word-styler
//    highlights (TextHighlightRule[]) apply on every surface.
//  - Transparent floating header (brand mark + English one-word name,
//    nav links on live/desktop cover, cart) overlays the photo; the
//    mobile cover keeps name + cart only and pads below the phone
//    status bar / notch overlay.
//  - Western numerals everywhere (prices, 01 / 2026, #033/100 stamp).
//  - Hover: photo scales 1.04 and the headline lifts, under the named
//    group/hero so card-level `group` hovers never double-trigger;
//    both are motion-reduce safe. Covers render the CTA as a span
//    (no nested interactive inside the card); live passes onCta and
//    gets a real button.
import React from 'react';
import { ShoppingBag } from 'lucide-react';
import type { HeroArchetypeId } from '../../lib/heroArchetypes';
import type { TextHighlightRule } from '../../types';
import { getOptimizedImageAttrs, type ImageSlot } from '../../utils/smart-image';
import { BrandLogoMark } from './BrandLogoMark';
import { StyledRichHeadline } from './StyledRichHeadline';

export type FullBleedHeroSurface = 'live' | 'desktop-cover' | 'mobile-cover';

export interface FullBleedHeroSystemProps {
  /** Store display name (English one-word on covers). */
  name: string;
  /** Template/store slug — brand mark + Inferno special case. */
  slug: string;
  niche?: string;
  heroImage: string;
  accent: string;
  headline?: string;
  tagline?: string;
  featuredName?: string;
  featuredPrice?: number;
  variant: HeroArchetypeId;
  surface: FullBleedHeroSurface;
  lang?: 'ar' | 'en';
  highlights?: TextHighlightRule[];
  ctaLabel?: string;
  onCta?: () => void;
  className?: string;
  /** Suppress internal floating header (live store/Studio already render the real sticky header above). Covers keep it. */
  hideHeader?: boolean;
}

// ---------------------------------------------------------------------------
// Surface size tokens — one scale per surface so covers stay legible at
// card size and the live hero keeps display typography.
// ---------------------------------------------------------------------------

interface SurfaceTokens {
  headline: string;
  sub: string;
  masthead: string;
  name: string;
  nav: string;
  tag: string;
  cta: string;
  pad: string;
  headerPad: string;
  markSize: number;
  cartIcon: string;
  frameInset: string;
}

const TOKENS: Record<FullBleedHeroSurface, SurfaceTokens> = {
  live: {
    headline: 'text-4xl leading-[1.12] md:text-6xl',
    sub: 'text-sm md:text-lg',
    masthead: 'text-6xl md:text-8xl',
    name: 'text-lg',
    nav: 'text-sm',
    tag: 'px-3 py-1 text-[11px]',
    cta: 'px-6 py-3 text-sm',
    pad: 'p-6 md:p-12',
    headerPad: 'px-6 py-5 md:px-12',
    markSize: 34,
    cartIcon: 'h-5 w-5',
    frameInset: 'inset-4 md:inset-6',
  },
  'desktop-cover': {
    headline: 'text-[22px] leading-[1.15]',
    sub: 'text-[10px] leading-snug',
    masthead: 'text-[34px] leading-none',
    name: 'text-[12px]',
    nav: 'text-[10px]',
    tag: 'px-2 py-0.5 text-[8px]',
    cta: 'px-3.5 py-1.5 text-[10px]',
    pad: 'p-4',
    headerPad: 'px-4 py-2.5',
    markSize: 22,
    cartIcon: 'h-3.5 w-3.5',
    frameInset: 'inset-3',
  },
  'mobile-cover': {
    headline: 'text-[16px] leading-[1.2]',
    sub: 'text-[9px] leading-snug',
    masthead: 'text-[24px] leading-none',
    name: 'text-[11px]',
    nav: 'text-[9px]',
    tag: 'px-2 py-0.5 text-[8px]',
    cta: 'px-3 py-1.5 text-[9px]',
    pad: 'p-3',
    // Top padding clears the card-mini status bar + notch overlay.
    headerPad: 'px-3 pt-[24px] pb-2',
    markSize: 18,
    cartIcon: 'h-3.5 w-3.5',
    frameInset: 'inset-2.5',
  },
};

const HEADLINE_SHADOW = '[text-shadow:0_2px_16px_rgba(0,0,0,0.38)]';
const SERIF_STACK = "'Playfair Display', 'Amiri', Georgia, serif";

// ---------------------------------------------------------------------------
// Image sizing per surface
// ---------------------------------------------------------------------------

const SURFACE_IMAGE: Record<
  FullBleedHeroSurface,
  { slot: ImageSlot; width: number; sizes: string }
> = {
  live: { slot: 'hero-desktop', width: 1920, sizes: '100vw' },
  'desktop-cover': { slot: 'cover-mini', width: 960, sizes: '480px' },
  'mobile-cover': { slot: 'hero-mobile', width: 640, sizes: '200px' },
};

/** Rewrite the w param (and drop a stale h crop) on Unsplash/Pexels URLs. */
function rewriteWidth(url: string, width: number): string {
  try {
    const parsed = new URL(url.startsWith('//') ? `https:${url}` : url);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'images.unsplash.com' && host !== 'images.pexels.com') return url;
    parsed.searchParams.set('w', String(width));
    parsed.searchParams.delete('h');
    return parsed.toString();
  } catch {
    return url;
  }
}

function heroImageAttrs(heroImage: string, surface: FullBleedHeroSurface) {
  const spec = SURFACE_IMAGE[surface];
  const base = getOptimizedImageAttrs(heroImage, spec.slot);
  const src = rewriteWidth(base.src, spec.width);
  if (src === base.src) return base;
  return {
    ...base,
    src,
    srcSet: `${src} ${spec.width}w`,
    sizes: spec.sizes,
    ...(surface === 'live' ? {} : { fetchPriority: 'low' as const }),
  };
}

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

interface HeroContext {
  props: FullBleedHeroSystemProps;
  t: SurfaceTokens;
  lang: 'ar' | 'en';
  headline: string;
  ctaText: string;
  isInferno: boolean;
}

function formatPrice(price: number, lang: 'ar' | 'en'): string {
  return `${price.toLocaleString('en-US')} ${lang === 'en' ? 'EGP' : 'ج.م'}`;
}

const HeroHeader: React.FC<{ ctx: HeroContext }> = ({ ctx }) => {
  const { props, t, lang } = ctx;
  const compact = props.surface === 'mobile-cover';
  const links = lang === 'en' ? ['Home', 'Products', 'Offers'] : ['الرئيسية', 'المنتجات', 'العروض'];
  return (
    <header
      data-hero-header
      className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 text-white ${t.headerPad}`}
    >
      <span className="flex min-w-0 items-center gap-2">
        {!compact && (
          <BrandLogoMark
            templateSlug={props.slug}
            niche={props.niche}
            storeName={props.name}
            size={t.markSize}
            color="#FFFFFF"
            background={props.accent}
          />
        )}
        <span
          dir="auto"
          className={`truncate font-black tracking-tight ${t.name} ${HEADLINE_SHADOW}`}
        >
          {props.name}
          <span aria-hidden="true" style={{ color: props.accent }}>
            .
          </span>
        </span>
      </span>
      {!compact && (
        <nav aria-hidden="true" className={`flex items-center gap-4 font-bold ${t.nav} ${HEADLINE_SHADOW}`}>
          {links.map((link) => (
            <span key={link} className="opacity-90">
              {link}
            </span>
          ))}
        </nav>
      )}
      <span className="relative flex shrink-0 items-center justify-center rounded-full border border-white/35 bg-black/25 p-2 backdrop-blur-md">
        <ShoppingBag className={t.cartIcon} aria-hidden="true" />
        <span
          aria-hidden="true"
          className="absolute -top-0.5 -end-0.5 h-2 w-2 rounded-full border border-black/30"
          style={{ backgroundColor: props.accent }}
        />
      </span>
    </header>
  );
};

/** CTA: real button only when the caller wires onCta (live); span on covers. */
const HeroCta: React.FC<{
  ctx: HeroContext;
  className?: string;
  style?: React.CSSProperties;
}> = ({ ctx, className = '', style }) => {
  const classes = `inline-flex shrink-0 items-center justify-center rounded-full font-black whitespace-nowrap transition-transform duration-300 group-hover/hero:-translate-y-0.5 motion-reduce:transition-none motion-reduce:transform-none ${ctx.t.cta} ${className}`;
  if (ctx.props.onCta) {
    return (
      <button type="button" onClick={ctx.props.onCta} className={classes} style={style}>
        {ctx.ctaText}
      </button>
    );
  }
  return (
    <span aria-hidden="true" className={classes} style={style}>
      {ctx.ctaText}
    </span>
  );
};

/** Headline with word-styler highlights + hover lift. Inferno is special-cased in cinema. */
const HeroHeadline: React.FC<{
  ctx: HeroContext;
  className?: string;
  style?: React.CSSProperties;
}> = ({ ctx, className = '', style }) => (
  <h2
    data-hero-headline
    className={`font-black text-balance transition-transform duration-500 group-hover/hero:-translate-y-0.5 motion-reduce:transition-none motion-reduce:transform-none ${ctx.t.headline} ${HEADLINE_SHADOW} ${className}`}
    style={style}
  >
    <StyledRichHeadline text={ctx.headline} rules={ctx.props.highlights} />
  </h2>
);

const HeroTagline: React.FC<{ ctx: HeroContext; className?: string }> = ({ ctx, className = '' }) =>
  ctx.props.tagline ? (
    <p className={`line-clamp-2 font-bold text-white/85 ${ctx.t.sub} ${HEADLINE_SHADOW} ${className}`}>
      {ctx.props.tagline}
    </p>
  ) : null;

/** Directional scrim: darkens the side/edge the text sits on. */
const Scrim: React.FC<{ className: string }> = ({ className }) => (
  <div aria-hidden="true" className={`pointer-events-none absolute inset-0 z-[1] ${className}`} />
);

function sideScrim(lang: 'ar' | 'en'): string {
  // Text sits at the inline-start side: right in RTL, left in LTR.
  return lang === 'ar'
    ? 'bg-gradient-to-l from-black/70 via-black/30 to-transparent'
    : 'bg-gradient-to-r from-black/70 via-black/30 to-transparent';
}

// ---------------------------------------------------------------------------
// The eight variants
// ---------------------------------------------------------------------------

const CinemaCenter: React.FC<{ ctx: HeroContext }> = ({ ctx }) => {
  const { props, t } = ctx;
  if (ctx.isInferno) {
    // Inferno flagship: dual-colour centred studio headline.
    return (
      <>
        <Scrim className="bg-[radial-gradient(70%_60%_at_50%_50%,rgba(0,0,0,0.55),rgba(0,0,0,0.15)_70%,transparent)]" />
        <div
          dir="ltr"
          className={`relative z-10 flex flex-1 flex-col items-center justify-center gap-2 text-center text-white ${t.pad}`}
        >
          <h2
            data-hero-headline
            className={`font-black italic transition-transform duration-500 group-hover/hero:-translate-y-0.5 motion-reduce:transition-none motion-reduce:transform-none ${t.headline} ${HEADLINE_SHADOW}`}
          >
            Slow-fermented
            <br />
            <span style={{ color: '#22A047' }}>72-hour Dough</span>
          </h2>
          <p className={`font-bold text-white/90 ${t.sub} ${HEADLINE_SHADOW}`}>
            The Perfect <span style={{ color: props.accent }}>Bite.</span>
          </p>
          <HeroCta ctx={ctx} className="mt-1 text-white" style={{ backgroundColor: props.accent }} />
        </div>
      </>
    );
  }
  return (
    <>
      <Scrim className="bg-[radial-gradient(70%_60%_at_50%_50%,rgba(0,0,0,0.55),rgba(0,0,0,0.15)_70%,transparent)]" />
      <div className={`relative z-10 flex flex-1 flex-col items-center justify-center gap-2 text-center text-white ${t.pad}`}>
        <span aria-hidden="true" className="h-1 w-10 rounded-full" style={{ backgroundColor: props.accent }} />
        <HeroHeadline ctx={ctx} className="max-w-3xl" />
        <HeroTagline ctx={ctx} className="max-w-xl" />
        <HeroCta ctx={ctx} className="mt-1 text-white" style={{ backgroundColor: props.accent }} />
      </div>
    </>
  );
};

const RunwayBottom: React.FC<{ ctx: HeroContext }> = ({ ctx }) => {
  const { t } = ctx;
  const compact = ctx.props.surface === 'mobile-cover';
  return (
    <>
      <Scrim className="bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
      <div className={`relative z-10 flex flex-1 flex-col justify-end text-white ${t.pad}`}>
        <div className={`flex gap-3 ${compact ? 'flex-col items-start' : 'items-end justify-between'}`}>
          <div className="min-w-0">
            <HeroTagline ctx={ctx} className="mb-1 tracking-wide" />
            <HeroHeadline ctx={ctx} className="max-w-2xl italic" style={{ fontFamily: SERIF_STACK }} />
          </div>
          <HeroCta ctx={ctx} className="border border-white/80 text-white backdrop-blur-sm" />
        </div>
      </div>
    </>
  );
};

const PosterMasthead: React.FC<{ ctx: HeroContext }> = ({ ctx }) => {
  const { props, t } = ctx;
  const compact = props.surface === 'mobile-cover';
  return (
    <>
      <Scrim className="bg-gradient-to-b from-black/60 via-transparent to-black/20" />
      <div className="relative z-10 flex flex-1 flex-col text-white">
        <div className={`${t.pad} ${compact ? 'pt-12' : props.surface === 'live' ? 'pt-24 md:pt-28' : 'pt-10'}`}>
          <p
            dir="ltr"
            className={`truncate text-center font-black tracking-tight uppercase ${t.masthead} ${HEADLINE_SHADOW}`}
          >
            {props.name}
          </p>
          <div aria-hidden="true" className="mx-auto mt-1 h-px w-3/4 bg-white/60" />
        </div>
        <div className="mt-auto">
          <div
            className={`flex gap-3 bg-white/85 text-neutral-900 backdrop-blur-md ${t.pad} ${
              compact ? 'flex-col items-start' : 'items-center justify-between'
            }`}
          >
            <div className="min-w-0">
              <h2
                data-hero-headline
                className={`line-clamp-2 font-black text-balance transition-transform duration-500 group-hover/hero:-translate-y-0.5 motion-reduce:transition-none motion-reduce:transform-none ${t.headline}`}
              >
                <StyledRichHeadline text={ctx.headline} rules={props.highlights} />
              </h2>
              {props.tagline && <p className={`line-clamp-1 font-bold text-neutral-600 ${t.sub}`}>{props.tagline}</p>}
            </div>
            <HeroCta ctx={ctx} className="text-white" style={{ backgroundColor: props.accent }} />
          </div>
        </div>
      </div>
    </>
  );
};

const KineticDrop: React.FC<{ ctx: HeroContext }> = ({ ctx }) => {
  const { props, t, lang } = ctx;
  return (
    <>
      <Scrim className={sideScrim(lang)} />
      <div className={`relative z-10 flex flex-1 flex-col items-start justify-center gap-2 text-white ${t.pad}`}>
        <span
          className={`-rotate-3 rounded-md font-black tracking-widest text-white uppercase ${t.tag}`}
          style={{ backgroundColor: props.accent }}
        >
          Drop
        </span>
        <HeroHeadline ctx={ctx} className="max-w-2xl uppercase" />
        <HeroTagline ctx={ctx} className="max-w-md" />
        <HeroCta ctx={ctx} className="mt-1 rounded-xl text-white" style={{ backgroundColor: props.accent }} />
      </div>
      <span
        aria-hidden="true"
        dir="ltr"
        className={`absolute end-3 bottom-3 z-10 rotate-6 rounded border border-white/70 px-1.5 py-0.5 font-black tracking-widest text-white tabular-nums ${t.tag}`}
      >
        #033/100
      </span>
    </>
  );
};

const SpatialGlass: React.FC<{ ctx: HeroContext }> = ({ ctx }) => {
  const { props, t, lang } = ctx;
  const compact = props.surface === 'mobile-cover';
  return (
    <>
      <Scrim className={sideScrim(lang)} />
      <div
        className={`relative z-10 flex flex-1 flex-col items-start text-white ${t.pad} ${
          compact ? 'justify-start pt-14' : 'justify-center'
        }`}
      >
        <div className={compact ? 'max-w-full' : 'max-w-[55%]'}>
          <HeroTagline ctx={ctx} className="mb-1" />
          <HeroHeadline ctx={ctx} />
        </div>
      </div>
      <div
        className={`absolute z-10 rounded-2xl border border-white/35 bg-white/15 text-white shadow-[0_18px_40px_-18px_rgba(0,0,0,0.55)] backdrop-blur-xl ${
          compact ? 'inset-x-3 bottom-3 p-3' : props.surface === 'live' ? 'end-12 bottom-12 w-72 p-5' : 'end-4 bottom-4 w-44 p-3'
        }`}
      >
        <p className={`font-black tracking-widest text-white/75 uppercase ${t.tag}`}>
          {lang === 'en' ? 'Featured' : 'مختار لك'}
        </p>
        <p className={`mt-1 line-clamp-2 font-black ${compact ? 'text-[11px]' : t.sub}`}>
          {props.featuredName ?? props.name}
        </p>
        {props.featuredPrice !== undefined && (
          <p className={`mt-0.5 font-black tabular-nums ${t.sub}`} style={{ color: props.accent }}>
            {formatPrice(props.featuredPrice, lang)}
          </p>
        )}
        <HeroCta ctx={ctx} className="mt-2 text-white" style={{ backgroundColor: props.accent }} />
      </div>
    </>
  );
};

const OrganicCanvas: React.FC<{ ctx: HeroContext }> = ({ ctx }) => {
  const { props, t } = ctx;
  return (
    <>
      <Scrim className="bg-gradient-to-b from-black/45 via-transparent to-black/35" />
      <div
        className={`relative z-10 flex flex-1 flex-col items-center text-center text-white ${t.pad} ${
          props.surface === 'mobile-cover' ? 'justify-start pt-14' : 'justify-start pt-[18%]'
        }`}
      >
        {props.tagline && (
          <span className={`mb-2 line-clamp-1 max-w-full rounded-full border border-white/40 bg-white/20 font-bold backdrop-blur-md ${t.tag}`}>
            {props.tagline}
          </span>
        )}
        <HeroHeadline ctx={ctx} className="max-w-2xl" />
        <HeroCta ctx={ctx} className="mt-3 bg-white text-neutral-900 shadow-lg" />
      </div>
      <div aria-hidden="true" className="absolute inset-x-0 bottom-3 z-10 flex items-center justify-center gap-1.5">
        <span className="h-1.5 w-5 rounded-full bg-white" />
        <span className="h-1.5 w-1.5 rounded-full bg-white/50" />
        <span className="h-1.5 w-1.5 rounded-full bg-white/50" />
      </div>
    </>
  );
};

const DualitySplit: React.FC<{ ctx: HeroContext; img: React.ReactNode }> = ({ ctx, img }) => {
  const { props, t } = ctx;
  const compact = props.surface === 'mobile-cover';
  return (
    <div className="relative z-0 grid flex-1 grid-cols-12">
      <div
        className={`col-span-5 flex flex-col items-start justify-center gap-2 text-white ${
          compact ? 'p-2.5 pt-10' : t.pad
        }`}
        style={{ backgroundColor: '#0E1014' }}
      >
        <span aria-hidden="true" className="h-1 w-8 rounded-full" style={{ backgroundColor: props.accent }} />
        <HeroHeadline ctx={ctx} className={compact ? '!text-[13px] leading-snug' : ''} />
        <HeroTagline ctx={ctx} className={compact ? 'line-clamp-3' : ''} />
        <HeroCta ctx={ctx} className="mt-1 text-white" style={{ backgroundColor: props.accent }} />
      </div>
      <div className="relative col-span-7 overflow-hidden">
        {img}
        <Scrim className="bg-gradient-to-t from-black/35 via-transparent to-black/25" />
      </div>
    </div>
  );
};

const SwissFrame: React.FC<{ ctx: HeroContext }> = ({ ctx }) => {
  const { props, t } = ctx;
  return (
    <>
      <Scrim className="bg-black/35" />
      <div aria-hidden="true" className={`pointer-events-none absolute z-10 border border-white/55 ${t.frameInset}`}>
        <span dir="ltr" className={`absolute top-1.5 start-2 font-black tracking-widest text-white tabular-nums ${t.tag}`}>
          01
        </span>
        <span dir="ltr" className={`absolute top-1.5 end-2 font-black tracking-widest text-white tabular-nums ${t.tag}`}>
          2026
        </span>
        <span className="absolute bottom-2 start-2 h-2 w-2" style={{ backgroundColor: props.accent }} />
        <span dir="ltr" className={`absolute end-2 bottom-1.5 font-black tracking-widest text-white/85 uppercase ${t.tag}`}>
          {props.slug}
        </span>
      </div>
      <div className={`relative z-10 flex flex-1 flex-col items-start justify-center gap-2 text-white ${props.surface === 'live' ? 'p-12 md:p-20' : 'p-6'}`}>
        <HeroTagline ctx={ctx} className="tracking-wide" />
        <HeroHeadline ctx={ctx} className="max-w-2xl" />
        <HeroCta ctx={ctx} className="mt-1 rounded-none border border-white text-white" />
      </div>
    </>
  );
};

// ---------------------------------------------------------------------------
// Root
// ---------------------------------------------------------------------------

export const FullBleedHeroSystem: React.FC<FullBleedHeroSystemProps> = (props) => {
  const lang = props.lang ?? 'ar';
  const ctx: HeroContext = {
    props,
    t: TOKENS[props.surface],
    lang,
    headline: props.headline?.trim() || props.name,
    ctaText: props.ctaLabel?.trim() || (lang === 'en' ? 'Shop now' : 'تسوق الآن'),
    isInferno: props.slug === 'inferno' || props.slug.startsWith('inferno-'),
  };
  const attrs = heroImageAttrs(props.heroImage, props.surface);
  const img = (
    <img
      {...attrs}
      alt=""
      draggable={false}
      className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover/hero:scale-[1.04] motion-reduce:transition-none motion-reduce:transform-none"
    />
  );

  return (
    <section
      data-fullbleed-hero={props.variant}
      data-hero-surface={props.surface}
      dir={lang === 'en' ? 'ltr' : 'rtl'}
      className={`group/hero relative flex w-full flex-col overflow-hidden bg-[#0E1014] ${
        props.surface === 'live' ? 'min-h-[88vh]' : 'h-full'
      } ${props.className ?? ''}`}
    >
      {props.variant === 'duality-50-50-fullheight' ? (
        <DualitySplit ctx={ctx} img={img} />
      ) : (
        <>
          {img}
          {props.variant === 'cinema-center-studio' && <CinemaCenter ctx={ctx} />}
          {props.variant === 'runway-bottom-editorial' && <RunwayBottom ctx={ctx} />}
          {props.variant === 'poster-masthead-top' && <PosterMasthead ctx={ctx} />}
          {props.variant === 'kinetic-drop-spotlight' && <KineticDrop ctx={ctx} />}
          {props.variant === 'spatial-glass-corner' && <SpatialGlass ctx={ctx} />}
          {props.variant === 'organic-framed-canvas' && <OrganicCanvas ctx={ctx} />}
          {props.variant === 'swiss-frame-overlay' && <SwissFrame ctx={ctx} />}
        </>
      )}
      {!props.hideHeader && <HeroHeader ctx={ctx} />}
    </section>
  );
};

export default FullBleedHeroSystem;
