// FullBleedHeroSystem — the 12 industry first-fold architectures (M4).
//
// Twelve structurally distinct first folds (config/industry-
// architectures.ts), each with a DEDICATED mobile tree and a DEDICATED
// desktop tree — not one tree with breakpoint classes — shared by the
// live generic storefront, the Studio preview, the demo/modal mini
// storefront and the template covers (via StorefrontFirstFold, which
// adds the real StorefrontHeader above the hero, floating over it only
// for cinema-dark-culinary):
//
//   cinema-dark-culinary        full-bleed dark culinary photo
//   vault-luxury-jewelry        obsidian + gold hairline frame, serif
//   editorial-lookbook-trio     ivory copy + 3 tall 3:4 panels
//   streetwear-poster-brutalist campaign poster + masthead + marquee
//   modular-bento-tech          dark 3-tile bento / stacked mobile
//   editorial-magazine-books    parchment masthead + book shelf
//   playful-pop-bento-kids      cream rounded pop cards + age pills
//   warm-pet-care-hub           honey/sand cats|dogs selector
//   kinetic-sport-performance   diagonal graphite motion + metrics
//   shop-the-look-outfit-set    outfit hotspots + قطعة checklist
//   organic-archway-botanical   sage/linen archway + trust pills
//   luxury-50-50-fragrance      dark serif 50/50 (fragrance/furniture)
//
// viewportMode forces the tree (covers render a native 1280px / 390px
// canvas downscaled by transform, where viewport breakpoints would
// lie; Studio phone/desktop frames force it too). 'responsive' (live
// store) renders both trees and lets CSS pick at md:. `layout` is the
// legacy alias of viewportMode.
//
// Mobile contract (every mobile tree): px-4 gutters, min-w-0 +
// break-words so Arabic headlines never push sideways, headline
// 24–28px / line-height 1.22 (Codebase's exact spec copy is 22px),
// and NEVER a 2-column hero split — two-across elements (kids cards,
// pet selector) are flex rows, not grid-cols-2.
//
// Flagships render their exact copy (Inferno cinema, Naseem fragrance,
// Codebase bento, Sitra lookbook, Nabta organic, Kicks streetwear);
// every other template renders the same architecture with its own
// name/tagline/headline/hero + product images/accent/prices. Existing
// catalog images only — no new photos are introduced here. Covers pass
// isCover: CTAs/chips render as inert spans, so a card never carries
// nested interactives or cart side effects.
import React from 'react';
import { ShoppingBag } from 'lucide-react';
import type { HeroArchetypeId } from '../../lib/heroArchetypes';
import type { TextHighlightRule } from '../../types';
import { getOptimizedImageAttrs, type ImageSlot } from '../../utils/smart-image';
import { BrandLogoMark } from './BrandLogoMark';
import { StyledRichHeadline } from './StyledRichHeadline';

export type FullBleedHeroSurface = 'live' | 'desktop-cover' | 'mobile-cover';
export type HeroLayoutMode = 'desktop' | 'mobile' | 'responsive';
export type HeroViewportMode = HeroLayoutMode;

export interface HeroProductLite {
  name: string;
  price: number;
  imageUrl: string;
  originalPrice?: number;
}

export interface FullBleedHeroSystemProps {
  /** Store display name (English one-word on covers). */
  name: string;
  /** Template/store slug — brand mark + flagship copy detection. */
  slug: string;
  niche?: string;
  heroImage: string;
  accent: string;
  headline?: string;
  /** Eyebrow line (category badge on covers). */
  tagline?: string;
  subtitle?: string;
  featuredName?: string;
  featuredPrice?: number;
  /** Real products for bento/lookbook/shelf/checklist cells. */
  products?: HeroProductLite[];
  categories?: string[];
  variant: HeroArchetypeId;
  surface: FullBleedHeroSurface;
  /** Forced tree; defaults from surface (live = responsive). */
  viewportMode?: HeroViewportMode;
  /** Legacy alias of viewportMode. */
  layout?: HeroLayoutMode;
  lang?: 'ar' | 'en';
  highlights?: TextHighlightRule[];
  ctaLabel?: string;
  onCta?: () => void;
  onSearch?: (query: string) => void;
  onCategory?: (category: string) => void;
  className?: string;
  /** Suppress internal header (FirstFold/live/Studio render the real header). */
  hideHeader?: boolean;
  /** Cover render: every interactive element becomes an inert span. */
  isCover?: boolean;
}

const SERIF_STACK = "'Playfair Display', 'Amiri', Georgia, serif";
const HEADLINE_SHADOW = '[text-shadow:0_2px_16px_rgba(0,0,0,0.38)]';
const GOLD = '#C6A15B';
/** Mobile headline contract: 26px / 1.22 unless a flagship spec says else. */
const M_HEADLINE = 'text-[26px] leading-[1.22]';

// ---------------------------------------------------------------------------
// Image sizing (existing images only, width/quality-rewritten).
// Hero: desktop-cover w=960&q=90, mobile-cover w=600&q=90, live
// w=1920&q=85. Product cells keep their smaller card widths.
// ---------------------------------------------------------------------------

function rewriteImage(url: string, width: number, quality?: number): string {
  try {
    const parsed = new URL(url.startsWith('//') ? `https:${url}` : url);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'images.unsplash.com' && host !== 'images.pexels.com') return url;
    parsed.searchParams.set('w', String(width));
    if (quality !== undefined) parsed.searchParams.set('q', String(quality));
    parsed.searchParams.delete('h');
    return parsed.toString();
  } catch {
    return url;
  }
}

function imageAttrs(
  src: string,
  surface: FullBleedHeroSurface,
  mode: 'mobile' | 'desktop',
  kind: 'hero' | 'product',
) {
  const slot: ImageSlot = kind === 'hero' ? 'hero-desktop' : 'product-card';
  const base = getOptimizedImageAttrs(src, slot);
  const { width, quality } =
    kind === 'hero'
      ? surface === 'desktop-cover'
        ? { width: 960, quality: 90 }
        : surface === 'mobile-cover'
          ? { width: 600, quality: 90 }
          : { width: 1920, quality: 85 }
      : { width: mode === 'mobile' ? 480 : 800, quality: undefined };
  const rewritten = rewriteImage(base.src, width, quality);
  if (rewritten === base.src) return base;
  return {
    ...base,
    src: rewritten,
    srcSet: `${rewritten} ${width}w`,
    sizes:
      kind === 'hero'
        ? surface === 'mobile-cover' || mode === 'mobile'
          ? '390px'
          : '1280px'
        : mode === 'mobile'
          ? '195px'
          : '400px',
  };
}

// ---------------------------------------------------------------------------
// Copy resolution — flagship exact copy wins on its pinned architecture.
// ---------------------------------------------------------------------------

interface HeroCopy {
  eyebrow?: string;
  headline: string;
  subtitle?: string;
  cta: string;
}

function slugIs(props: FullBleedHeroSystemProps, prefix: string): boolean {
  const slug = props.slug.trim().toLowerCase();
  return slug === prefix || slug.startsWith(`${prefix}-`);
}

function resolveCopy(props: FullBleedHeroSystemProps, lang: 'ar' | 'en'): HeroCopy {
  const generic: HeroCopy = {
    eyebrow: props.tagline,
    headline: props.headline?.trim() || props.name,
    subtitle: props.subtitle,
    cta: props.ctaLabel?.trim() || (lang === 'en' ? 'Shop now' : 'تسوق الآن'),
  };
  if (lang !== 'ar') return generic;
  if (slugIs(props, 'naseem') && props.variant === 'luxury-50-50-fragrance') {
    return {
      eyebrow: 'عطور شرقية فاخرة',
      headline: 'عطر يمشي معاك في كل مكان',
      subtitle: props.subtitle ?? 'عود وعنبر وفانيليا — ثبات طويل وتركيبات مميزة.',
      cta: 'اكتشف العطور ←',
    };
  }
  if (slugIs(props, 'codebase') && props.variant === 'modular-bento-tech') {
    return {
      eyebrow: 'أدوات مبرمجين',
      headline: 'سيت أب برمجة على مستوى عالمي',
      subtitle: props.subtitle ?? 'كيبوردات ميكانيكية وهبات وستاندات — أدوات مكتب للمبرمجين.',
      cta: 'تسوق الأدوات',
    };
  }
  if (slugIs(props, 'sitra') && props.variant === 'editorial-lookbook-trio') {
    return {
      eyebrow: props.tagline,
      headline: 'أناقة يومية — على ذوقك',
      subtitle: 'عبايات وفساتين بخامات فاخرة وقصّات عصرية',
      cta: 'تسوق الكولكشن',
    };
  }
  if (slugIs(props, 'nabta') && props.variant === 'organic-archway-botanical') {
    return {
      eyebrow: props.tagline,
      headline: 'هات الطبيعة لبيتك',
      subtitle: props.subtitle ?? 'نباتات داخلية وخارجية وأصص — كل نبتة مع دليل عناية واضح.',
      cta: 'تسوق النباتات',
    };
  }
  if (slugIs(props, 'kicks') && props.variant === 'streetwear-poster-brutalist') {
    return {
      eyebrow: props.tagline,
      headline: 'سنيكرز بستايل الشارع',
      subtitle: props.subtitle ?? 'نعل Air خفيف ومقاسات فورية — اطلب بضغطة والدفع عند الاستلام.',
      cta: 'تسوق الإصدارات',
    };
  }
  return generic;
}

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

interface Ctx {
  props: FullBleedHeroSystemProps;
  /** Which dedicated tree is rendering. */
  mode: 'mobile' | 'desktop';
  lang: 'ar' | 'en';
  copy: HeroCopy;
  products: HeroProductLite[];
  featured?: HeroProductLite;
}

function formatPrice(price: number, lang: 'ar' | 'en'): string {
  return `${price.toLocaleString('en-US')} ${lang === 'en' ? 'EGP' : 'ج.م'}`;
}

/** Product images padded with the hero image so cells never go blank. */
function cellImages(ctx: Ctx, count: number): string[] {
  const imgs = [ctx.props.heroImage, ...ctx.products.map((p) => p.imageUrl)].filter(Boolean);
  while (imgs.length < count) imgs.push(ctx.props.heroImage);
  return imgs.slice(0, count);
}

/** CTA: real button only when wired and not a cover; span otherwise. */
const Cta: React.FC<{
  ctx: Ctx;
  label?: string;
  arrow?: boolean;
  className?: string;
  style?: React.CSSProperties;
}> = ({ ctx, label, arrow = true, className = '', style }) => {
  const raw = label ?? ctx.copy.cta;
  const text =
    !arrow || /[←→]\s*$/.test(raw) ? raw : `${raw} ${ctx.lang === 'en' ? '→' : '←'}`;
  const classes = `inline-flex min-w-0 shrink-0 items-center justify-center gap-1 rounded-full px-6 py-3 text-sm font-black whitespace-nowrap transition-transform duration-300 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:transform-none ${className}`;
  if (ctx.props.onCta && !ctx.props.isCover) {
    return (
      <button type="button" onClick={ctx.props.onCta} className={classes} style={style}>
        {text}
      </button>
    );
  }
  return (
    <span aria-hidden="true" className={classes} style={style}>
      {text}
    </span>
  );
};

/** Pill/tab chip: button when category wiring exists, span on covers. */
const Chip: React.FC<{
  ctx: Ctx;
  label: string;
  active?: boolean;
  className?: string;
  style?: React.CSSProperties;
}> = ({ ctx, label, active = false, className = '', style }) => {
  const classes = `shrink-0 rounded-full border px-4 py-1.5 text-xs font-black whitespace-nowrap ${className}`;
  if (ctx.props.onCategory && !ctx.props.isCover) {
    return (
      <button
        type="button"
        aria-pressed={active}
        onClick={() => ctx.props.onCategory?.(label)}
        className={classes}
        style={style}
      >
        {label}
      </button>
    );
  }
  return (
    <span aria-hidden="true" className={classes} style={style}>
      {label}
    </span>
  );
};

const Headline: React.FC<{ ctx: Ctx; className?: string; style?: React.CSSProperties }> = ({
  ctx,
  className = '',
  style,
}) => (
  <h2
    data-hero-headline
    className={`min-w-0 font-black break-words text-balance ${className}`}
    style={style}
  >
    <StyledRichHeadline text={ctx.copy.headline} rules={ctx.props.highlights} />
  </h2>
);

const Eyebrow: React.FC<{ ctx: Ctx; className?: string; style?: React.CSSProperties }> = ({
  ctx,
  className = '',
  style,
}) =>
  ctx.copy.eyebrow ? (
    <p className={`text-xs font-black tracking-[0.18em] break-words ${className}`} style={style}>
      {ctx.copy.eyebrow}
    </p>
  ) : null;

const Subtitle: React.FC<{ ctx: Ctx; className?: string }> = ({ ctx, className = '' }) =>
  ctx.copy.subtitle ? (
    <p className={`line-clamp-2 min-w-0 text-base leading-relaxed font-bold break-words ${className}`}>
      {ctx.copy.subtitle}
    </p>
  ) : null;

const Img: React.FC<{
  ctx: Ctx;
  src: string;
  kind?: 'hero' | 'product';
  className?: string;
}> = ({ ctx, src, kind = 'hero', className = '' }) => (
  <img
    {...imageAttrs(src, ctx.props.surface, ctx.mode, kind)}
    alt=""
    draggable={false}
    loading={ctx.props.isCover ? 'lazy' : undefined}
    className={`${className} ${
      ctx.props.isCover && kind === 'hero'
        ? 'antialiased [image-rendering:-webkit-optimize-contrast]'
        : ''
    }`}
  />
);

/** Floating header — cinema only, when no external header is rendered. */
const FloatingHeader: React.FC<{ ctx: Ctx; layout: HeroLayoutMode }> = ({ ctx, layout }) => {
  const { props, lang } = ctx;
  const links = lang === 'en' ? ['Home', 'Products', 'Offers'] : ['الرئيسية', 'المنتجات', 'العروض'];
  return (
    <header
      data-hero-header="floating"
      className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 px-4 py-5 text-white md:px-12"
    >
      <span className="flex min-w-0 items-center gap-2">
        <BrandLogoMark
          templateSlug={props.slug}
          niche={props.niche}
          storeName={props.name}
          size={34}
          color="#FFFFFF"
          background={props.accent}
        />
        <span dir="auto" className={`truncate text-lg font-black tracking-tight ${HEADLINE_SHADOW}`}>
          {props.name}
          <span aria-hidden="true" style={{ color: props.accent }}>
            .
          </span>
        </span>
      </span>
      <nav
        aria-hidden="true"
        className={`items-center gap-5 text-sm font-bold ${HEADLINE_SHADOW} ${
          layout === 'desktop' ? 'flex' : layout === 'mobile' ? 'hidden' : 'hidden md:flex'
        }`}
      >
        {links.map((link) => (
          <span key={link} className="opacity-90">
            {link}
          </span>
        ))}
      </nav>
      <span className="relative flex shrink-0 items-center justify-center rounded-full border border-white/35 bg-black/25 p-2">
        <ShoppingBag className="h-5 w-5" aria-hidden="true" />
        <span
          aria-hidden="true"
          className="absolute -top-0.5 -end-0.5 h-2 w-2 rounded-full border border-black/30"
          style={{ backgroundColor: props.accent }}
        />
      </span>
    </header>
  );
};

// ---------------------------------------------------------------------------
// 1 — cinema-dark-culinary
// Desktop: 100vh #080808 full-bleed food, centred dual-colour headline,
// floating nav (FloatingHeader / FirstFold header). Mobile: full-bleed
// dark photo, bottom vignette, centred title, Explore Menu, category
// pills ALL | SIGNATURE | CLASSIC. Inferno paradigm copy untouched.
// ---------------------------------------------------------------------------

const CinemaDesktop: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props } = ctx;
  const isInferno = slugIs(props, 'inferno');
  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-[#080808]">
      <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(72%_62%_at_50%_50%,rgba(0,0,0,0.55),rgba(0,0,0,0.18)_70%,transparent)]"
      />
      {isInferno ? (
        <div
          dir="ltr"
          className="relative z-10 flex flex-1 flex-col items-center justify-center gap-3 p-12 text-center text-white"
        >
          <h2 data-hero-headline className={`text-6xl leading-[1.12] font-black italic ${HEADLINE_SHADOW}`}>
            Slow-fermented
            <br />
            <span style={{ color: '#22A047' }}>72-hour Dough</span>
          </h2>
          <p className={`text-lg font-bold text-white/90 ${HEADLINE_SHADOW}`}>
            The Perfect <span style={{ color: props.accent }}>Bite.</span> Fresh Out of the Brick Oven.
          </p>
          <Cta ctx={ctx} className="mt-1 text-white" style={{ backgroundColor: props.accent }} />
        </div>
      ) : (
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-3 p-12 text-center text-white">
          <span aria-hidden="true" className="h-1 w-10 rounded-full" style={{ backgroundColor: props.accent }} />
          <Eyebrow ctx={ctx} className="text-white/85" />
          <Headline ctx={ctx} className={`max-w-3xl text-6xl leading-[1.12] ${HEADLINE_SHADOW}`} />
          <Subtitle ctx={ctx} className={`max-w-xl text-white/85 ${HEADLINE_SHADOW}`} />
          <Cta ctx={ctx} className="mt-1 text-white" style={{ backgroundColor: props.accent }} />
        </div>
      )}
    </div>
  );
};

const CinemaMobile: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, lang } = ctx;
  const isInferno = slugIs(props, 'inferno');
  const pills = ['ALL', 'SIGNATURE', 'CLASSIC'];
  return (
    <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-[#080808]">
      <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/10"
      />
      <div className="relative z-10 mt-auto flex min-w-0 flex-col items-center gap-3 px-4 pt-40 pb-6 text-center text-white">
        {isInferno ? (
          <>
            <h2
              dir="ltr"
              data-hero-headline
              className={`min-w-0 text-[28px] leading-[1.22] font-black break-words italic ${HEADLINE_SHADOW}`}
            >
              Slow-fermented <span style={{ color: '#22A047' }}>72-hour Dough</span>
            </h2>
            <p className={`text-sm font-bold break-words text-white/90 ${HEADLINE_SHADOW}`}>
              The Perfect <span style={{ color: props.accent }}>Bite.</span> Fresh Out of the Brick Oven.
            </p>
          </>
        ) : (
          <>
            <Eyebrow ctx={ctx} className="text-white/85" />
            <Headline ctx={ctx} className={`text-[28px] leading-[1.22] ${HEADLINE_SHADOW}`} />
            <Subtitle ctx={ctx} className={`text-sm text-white/85 ${HEADLINE_SHADOW}`} />
          </>
        )}
        <Cta
          ctx={ctx}
          arrow={false}
          label={lang === 'en' ? 'Explore Menu' : 'استكشف القائمة'}
          className="mt-1 w-full text-white"
          style={{ backgroundColor: props.accent }}
        />
        <div dir="ltr" className="flex flex-wrap items-center justify-center gap-2">
          {pills.map((pill, i) => (
            <Chip
              key={pill}
              ctx={ctx}
              label={pill}
              active={i === 0}
              className="tracking-[0.14em]"
              style={
                i === 0
                  ? { backgroundColor: props.accent, borderColor: props.accent, color: '#FFFFFF' }
                  : { borderColor: 'rgba(255,255,255,0.45)', color: '#FFFFFF', backgroundColor: 'rgba(0,0,0,0.35)' }
              }
            />
          ))}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2 — vault-luxury-jewelry
// Desktop: obsidian #09090B, gold 1px inner frame, centred macro jewel,
// serif tracking-[0.2em], thin gold outline CTA. Mobile: centred
// pedestal + gold hairline, serif headline, gold border button.
// ---------------------------------------------------------------------------

const VaultDesktop: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props } = ctx;
  return (
    <div className="relative flex flex-1 flex-col bg-[#09090B] p-5 text-[#EDE6D6]">
      <div
        className="relative flex flex-1 flex-col items-center justify-center gap-5 border px-12 py-10 text-center"
        style={{ borderColor: `${GOLD}66` }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-2 border"
          style={{ borderColor: `${GOLD}2E` }}
        />
        <p className="text-xs font-black tracking-[0.2em] uppercase" style={{ color: GOLD }}>
          {ctx.copy.eyebrow ?? props.name}
        </p>
        <div className="relative h-[300px] w-[420px] max-w-full overflow-hidden rounded-t-[999px] rounded-b-md border" style={{ borderColor: `${GOLD}80` }}>
          <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
        </div>
        <Headline
          ctx={ctx}
          className="max-w-2xl text-5xl leading-[1.18] tracking-[0.2em]"
          style={{ fontFamily: SERIF_STACK }}
        />
        <Subtitle ctx={ctx} className="max-w-md text-white/60" />
        <Cta
          ctx={ctx}
          className="rounded-none border bg-transparent tracking-[0.2em]"
          style={{ borderColor: GOLD, color: GOLD }}
        />
      </div>
    </div>
  );
};

const VaultMobile: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props } = ctx;
  return (
    <div className="flex min-w-0 flex-1 flex-col bg-[#09090B] px-4 py-6 text-[#EDE6D6]">
      <div
        className="flex min-w-0 flex-1 flex-col items-center justify-center gap-4 border px-4 py-8 text-center"
        style={{ borderColor: `${GOLD}66` }}
      >
        <p className="min-w-0 text-[11px] font-black tracking-[0.2em] break-words uppercase" style={{ color: GOLD }}>
          {ctx.copy.eyebrow ?? props.name}
        </p>
        <div
          className="relative aspect-[4/5] w-full max-w-[260px] overflow-hidden rounded-t-[999px] rounded-b-md border"
          style={{ borderColor: `${GOLD}80` }}
        >
          <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
        </div>
        <span aria-hidden="true" className="h-px w-16" style={{ backgroundColor: GOLD }} />
        <Headline
          ctx={ctx}
          className={`${M_HEADLINE} tracking-[0.08em]`}
          style={{ fontFamily: SERIF_STACK }}
        />
        <Subtitle ctx={ctx} className="text-sm text-white/60" />
        <Cta
          ctx={ctx}
          arrow={false}
          className="w-full rounded-none border bg-transparent tracking-[0.14em]"
          style={{ borderColor: GOLD, color: GOLD }}
        />
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3 — editorial-lookbook-trio
// Desktop: ivory, centred headline/CTA + 3 full-height 3:4 panels.
// Mobile: centred title + 4:5 portrait card with frosted bottom bar +
// swipe strip. Sitra exact: أناقة يومية — على ذوقك + pill + 3:4 peek.
// ---------------------------------------------------------------------------

const LookbookDesktop: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props } = ctx;
  const frames = cellImages(ctx, 3);
  return (
    <div className="flex flex-1 flex-col bg-[#FAF7F2] text-[#1A1816]">
      <div className="flex flex-col items-center gap-3 px-6 pt-12 pb-6 text-center">
        <Eyebrow ctx={ctx} style={{ color: props.accent }} />
        <Headline ctx={ctx} className="text-5xl leading-[1.18]" style={{ fontFamily: SERIF_STACK }} />
        <Subtitle ctx={ctx} className="text-[#1A1816]/65" />
        <Cta ctx={ctx} className="mt-1 bg-[#1A1816] text-white" />
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-3 gap-4 px-10 pb-10">
        {frames.map((src, i) => (
          <div key={i} className={`relative overflow-hidden rounded-[20px] ${i === 1 ? 'translate-y-4' : ''}`}>
            <Img ctx={ctx} src={src} kind={i === 0 ? 'hero' : 'product'} className="absolute inset-0 h-full w-full object-cover" />
            <span
              aria-hidden="true"
              className="absolute start-3 bottom-3 rounded-full bg-white/85 px-3 py-1 text-[11px] font-black text-[#1A1816] tabular-nums"
            >
              0{i + 1} / 03
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

const LookbookMobile: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, featured } = ctx;
  const frames = cellImages(ctx, 3);
  return (
    <div className="flex min-w-0 flex-1 flex-col bg-[#FAF7F2] px-4 pt-6 pb-5 text-[#1A1816]">
      <div className="flex min-w-0 flex-col items-center gap-2.5 text-center">
        <Eyebrow ctx={ctx} style={{ color: props.accent }} />
        <Headline ctx={ctx} className={M_HEADLINE} style={{ fontFamily: SERIF_STACK }} />
        <Subtitle ctx={ctx} className="text-sm text-[#1A1816]/65" />
        <Cta ctx={ctx} arrow={false} className="bg-[#1A1816] px-8 text-white" />
      </div>
      <div className="relative mx-auto mt-5 aspect-[4/5] w-full max-w-[300px] shrink-0 overflow-hidden rounded-[24px]">
        <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-x-3 bottom-3 flex min-w-0 items-center justify-between gap-3 rounded-2xl bg-white/80 px-4 py-3 backdrop-blur-md">
          <span className="min-w-0">
            <span className="block truncate text-sm font-black">{featured?.name ?? props.name}</span>
            {(featured?.price ?? props.featuredPrice) !== undefined && (
              <span className="block text-sm font-black tabular-nums" style={{ color: props.accent }}>
                {formatPrice((featured?.price ?? props.featuredPrice) as number, ctx.lang)}
              </span>
            )}
          </span>
          <span aria-hidden="true" className="shrink-0 text-[11px] font-black tracking-[0.14em] tabular-nums">
            01 / 03
          </span>
        </div>
      </div>
      <div className="mt-4 flex gap-3 overflow-x-auto pb-1" aria-hidden="true">
        {frames.map((src, i) => (
          <div key={i} className="relative aspect-[3/4] w-[92px] shrink-0 overflow-hidden rounded-2xl">
            <Img ctx={ctx} src={src} kind="product" className="absolute inset-0 h-full w-full object-cover" />
          </div>
        ))}
        <div className="relative aspect-[3/4] w-[52px] shrink-0 overflow-hidden rounded-2xl opacity-70">
          <Img ctx={ctx} src={frames[0]} kind="product" className="absolute inset-0 h-full w-full object-cover" />
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 4 — streetwear-poster-brutalist
// Desktop: full-bleed campaign, giant condensed masthead lower third,
// vertical stamp SEASON 04/2026, rectangular button, marquee.
// Mobile: drop ticker + 4:5 poster with bottom title + full CTA bar.
// Kicks exact mobile: ticker + framed aspect-[4/3] + #033/100 pill +
// سنيكرز بستايل الشارع + full CTA.
// ---------------------------------------------------------------------------

const Ticker: React.FC<{ ctx: Ctx; dark?: boolean }> = ({ ctx, dark = true }) => {
  const { props } = ctx;
  const isKicks = slugIs(props, 'kicks');
  const text = isKicks
    ? 'DROP #04 • LIMITED EDITION • #033 / 100 • '
    : `${props.name.toUpperCase()} • SEASON 04/2026 • LIMITED DROP • `;
  return (
    <div
      dir="ltr"
      aria-hidden="true"
      className={`shrink-0 overflow-hidden py-2 text-[11px] font-black tracking-[0.22em] ${
        dark ? 'bg-[#111215] text-white' : 'border-y-2 border-[#111215] bg-[#FAFAF8] text-[#111215]'
      }`}
    >
      <div className="animate-marquee">
        {[0, 1].map((half) => (
          <span key={half} className="flex shrink-0">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="shrink-0 pe-2 whitespace-nowrap">
                {text}
              </span>
            ))}
          </span>
        ))}
      </div>
    </div>
  );
};

const StreetwearDesktop: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props } = ctx;
  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-[#111215] text-white">
      <div className="relative flex-1 overflow-hidden">
        <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
        <span
          dir="ltr"
          aria-hidden="true"
          className="absolute top-8 end-6 border border-white/70 px-2 py-3 text-[11px] font-black tracking-[0.3em]"
          style={{ writingMode: 'vertical-rl' }}
        >
          SEASON 04/2026
        </span>
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-6 p-12">
          <div className="flex min-w-0 flex-col items-start gap-3">
            <Eyebrow ctx={ctx} className="text-white/85" />
            <Headline
              ctx={ctx}
              className={`max-w-3xl text-[72px] leading-[1.02] tracking-tight uppercase ${HEADLINE_SHADOW}`}
            />
            <Subtitle ctx={ctx} className="max-w-lg text-white/80" />
          </div>
          <Cta ctx={ctx} className="rounded-none bg-white px-8 py-4 text-[#111215]" />
        </div>
      </div>
      <Ticker ctx={ctx} dark={false} />
    </div>
  );
};

const StreetwearMobile: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, featured } = ctx;
  const isKicks = slugIs(props, 'kicks');
  if (isKicks) {
    return (
      <div className="flex min-w-0 flex-1 flex-col bg-[#FAFAF8] text-[#111215]">
        <Ticker ctx={ctx} />
        <div className="flex min-w-0 flex-1 flex-col px-4 pt-4 pb-5">
          <div className="rounded-[24px] border-2 border-[#111215] bg-[#F97316]/12 p-3">
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl">
              <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
              <span
                dir="ltr"
                className="absolute top-3 start-3 rounded-full bg-[#111215] px-3 py-1 text-[11px] font-black tracking-[0.14em] text-white tabular-nums"
              >
                #033 / 100
              </span>
              {(featured?.price ?? props.featuredPrice) !== undefined && (
                <span className="absolute bottom-3 start-3 rounded-full bg-white px-3 py-1 text-xs font-black tabular-nums">
                  {formatPrice((featured?.price ?? props.featuredPrice) as number, ctx.lang)}
                </span>
              )}
            </div>
          </div>
          <div className="mt-4 flex min-w-0 flex-col items-start gap-2">
            <Eyebrow ctx={ctx} style={{ color: props.accent }} />
            <Headline ctx={ctx} className="text-[28px] leading-[1.22]" />
            <Subtitle ctx={ctx} className="text-sm text-[#111215]/65" />
          </div>
          <Cta ctx={ctx} arrow={false} className="mt-4 w-full rounded-none bg-[#111215] py-4 text-white" />
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-1 flex-col bg-[#111215] text-white">
      <Ticker ctx={ctx} dark={false} />
      <div className="flex min-w-0 flex-1 flex-col px-4 pt-4 pb-5">
        <div className="relative aspect-[4/5] w-full shrink-0 overflow-hidden rounded-[4px] border-2 border-white/85">
          <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
          <span
            dir="ltr"
            aria-hidden="true"
            className="absolute top-3 end-3 border border-white/70 px-1.5 py-2 text-[10px] font-black tracking-[0.3em]"
            style={{ writingMode: 'vertical-rl' }}
          >
            SEASON 04/2026
          </span>
          <div className="absolute inset-x-0 bottom-0 flex min-w-0 flex-col gap-1.5 p-4">
            <Eyebrow ctx={ctx} className="text-white/85" />
            <Headline ctx={ctx} className={`text-[28px] leading-[1.22] uppercase ${HEADLINE_SHADOW}`} />
          </div>
        </div>
        <Subtitle ctx={ctx} className="mt-3 text-sm text-white/70" />
        <Cta ctx={ctx} arrow={false} className="mt-3 w-full rounded-none bg-white py-4 text-[#111215]" />
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 5 — modular-bento-tech
// Desktop: 3-tile dark bento #0B1016 (text / photo / featured).
// Mobile: vertical stack photo -> text/CTA card -> featured bar.
// Codebase exact mobile: photo aspect-[16/10] + badge أدوات مبرمجين,
// text card 22px سيت أب برمجة على مستوى عالمي, full CTA تسوق الأدوات,
// featured bar كيبورد ميكانيكي 75% + 2,850 ج.م + أضف.
// ---------------------------------------------------------------------------

const BentoDesktop: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, featured } = ctx;
  const imgs = cellImages(ctx, 2);
  return (
    <div className="flex flex-1 flex-col bg-[#0B1016] p-6">
      <div className="grid min-h-0 flex-1 grid-cols-12 gap-4">
        <div className="col-span-6 flex flex-col items-start justify-center gap-4 rounded-3xl border border-white/[0.08] bg-[#121A24] p-10">
          <Eyebrow ctx={ctx} style={{ color: props.accent }} />
          <Headline ctx={ctx} className="text-[52px] leading-[1.15] text-white" />
          <Subtitle ctx={ctx} className="max-w-lg text-white/65" />
          <Cta ctx={ctx} className="mt-1 text-white" style={{ backgroundColor: props.accent }} />
        </div>
        <div className="relative col-span-4 overflow-hidden rounded-3xl border border-white/[0.08]">
          <Img ctx={ctx} src={imgs[0]} className="absolute inset-0 h-full w-full object-cover" />
        </div>
        <div className="col-span-2 flex flex-col gap-4">
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-3xl border border-white/[0.08]">
            <Img ctx={ctx} src={imgs[1]} kind="product" className="absolute inset-0 h-full w-full object-cover" />
          </div>
          <div className="shrink-0 rounded-3xl border border-white/[0.08] bg-[#121A24] p-5">
            <p className="text-[11px] font-black tracking-[0.18em] text-white/50 uppercase">
              {ctx.lang === 'en' ? 'Featured' : 'مختار لك'}
            </p>
            <p className="mt-1 line-clamp-2 text-base font-black break-words text-white">
              {featured?.name ?? props.featuredName ?? props.name}
            </p>
            {(featured?.price ?? props.featuredPrice) !== undefined && (
              <p className="mt-0.5 text-base font-black tabular-nums" style={{ color: props.accent }}>
                {formatPrice((featured?.price ?? props.featuredPrice) as number, ctx.lang)}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const BentoMobile: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, featured } = ctx;
  const isCodebase = slugIs(props, 'codebase');
  const featuredName = isCodebase ? 'كيبورد ميكانيكي 75%' : (featured?.name ?? props.featuredName ?? props.name);
  const featuredPrice = isCodebase ? 2850 : (featured?.price ?? props.featuredPrice);
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3 bg-[#0B1016] px-4 py-4">
      <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden rounded-3xl border border-white/[0.08]">
        <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
        {ctx.copy.eyebrow && (
          <span
            className="absolute top-3 start-3 rounded-full px-3 py-1 text-[11px] font-black text-white"
            style={{ backgroundColor: props.accent }}
          >
            {ctx.copy.eyebrow}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col items-start gap-2.5 rounded-3xl border border-white/[0.08] bg-[#121A24] p-5">
        <Headline
          ctx={ctx}
          className={isCodebase ? 'text-[22px] leading-[1.22] text-white' : `${M_HEADLINE} text-white`}
        />
        <Subtitle ctx={ctx} className="text-sm text-white/65" />
        <Cta ctx={ctx} arrow={false} className="w-full text-white" style={{ backgroundColor: props.accent }} />
      </div>
      <div className="flex min-w-0 items-center justify-between gap-3 rounded-3xl border border-white/[0.08] bg-[#121A24] px-5 py-4">
        <span className="min-w-0">
          <span className="block truncate text-sm font-black text-white">{featuredName}</span>
          {featuredPrice !== undefined && (
            <span className="block text-sm font-black tabular-nums" style={{ color: props.accent }}>
              {formatPrice(featuredPrice, ctx.lang)}
            </span>
          )}
        </span>
        <Cta
          ctx={ctx}
          arrow={false}
          label={ctx.lang === 'en' ? 'Add' : 'أضف'}
          className="px-5 py-2 text-white"
          style={{ backgroundColor: props.accent }}
        />
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 6 — editorial-magazine-books
// Desktop: parchment #F7F3EB, masthead rules العدد 2026 • مكتبة مختارة,
// 3-col book shelf, كتاب الأسبوع badge. Mobile: masthead + اختيار
// القراء horizontal card + tabs روايات | تطوير ذات | أطفال.
// ---------------------------------------------------------------------------

const MagazineDesktop: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, products } = ctx;
  const shelf = (products.length ? products : [{ name: props.name, price: props.featuredPrice ?? 0, imageUrl: props.heroImage }]).slice(0, 3);
  const imgs = cellImages(ctx, 3);
  return (
    <div className="flex flex-1 flex-col bg-[#F7F3EB] px-12 py-8 text-[#211D16]">
      <div className="border-y-2 border-[#211D16] py-2 text-center">
        <p className="text-xs font-black tracking-[0.2em]">العدد 2026 • مكتبة مختارة</p>
      </div>
      <div className="flex flex-col items-center gap-3 pt-8 pb-6 text-center">
        <Eyebrow ctx={ctx} style={{ color: props.accent }} />
        <Headline ctx={ctx} className="max-w-3xl text-5xl leading-[1.18]" style={{ fontFamily: SERIF_STACK }} />
        <Subtitle ctx={ctx} className="max-w-xl text-[#211D16]/65" />
        <Cta ctx={ctx} className="mt-1 rounded-none bg-[#211D16] text-[#F7F3EB]" />
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-3 gap-5 border-t border-[#211D16]/30 pt-6">
        {shelf.map((book, i) => (
          <div key={i} className="flex min-w-0 flex-col gap-2">
            <div className="relative min-h-0 flex-1 overflow-hidden rounded-md border border-[#211D16]/20">
              <Img ctx={ctx} src={book.imageUrl || imgs[i]} kind={i === 0 ? 'hero' : 'product'} className="absolute inset-0 h-full w-full object-cover" />
              {i === 0 && (
                <span className="absolute top-3 start-3 rounded-full px-3 py-1 text-[11px] font-black text-white" style={{ backgroundColor: props.accent }}>
                  كتاب الأسبوع
                </span>
              )}
            </div>
            <p className="line-clamp-1 text-sm font-black break-words">{book.name}</p>
            {book.price > 0 && (
              <p className="text-sm font-black tabular-nums" style={{ color: props.accent }}>
                {formatPrice(book.price, ctx.lang)}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

const MagazineMobile: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, featured } = ctx;
  const tabs =
    props.niche === 'books' || slugIs(props, 'booksaw')
      ? ['روايات', 'تطوير ذات', 'أطفال']
      : (props.categories ?? []).filter((c) => c !== 'الكل').slice(0, 3);
  return (
    <div className="flex min-w-0 flex-1 flex-col bg-[#F7F3EB] px-4 py-5 text-[#211D16]">
      <div className="border-y-2 border-[#211D16] py-2 text-center">
        <p className="text-[11px] font-black tracking-[0.2em]">العدد 2026 • مكتبة مختارة</p>
      </div>
      <div className="flex min-w-0 flex-col items-center gap-2.5 pt-5 text-center">
        <Eyebrow ctx={ctx} style={{ color: props.accent }} />
        <Headline ctx={ctx} className={M_HEADLINE} style={{ fontFamily: SERIF_STACK }} />
        <Subtitle ctx={ctx} className="text-sm text-[#211D16]/65" />
      </div>
      <div className="mt-5 flex min-w-0 items-stretch gap-3 rounded-2xl border border-[#211D16]/20 bg-white/60 p-3">
        <div className="relative aspect-[3/4] w-[92px] shrink-0 overflow-hidden rounded-lg">
          <Img ctx={ctx} src={featured?.imageUrl ?? props.heroImage} kind="hero" className="absolute inset-0 h-full w-full object-cover" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col items-start justify-center gap-1.5">
          <span className="rounded-full px-2.5 py-0.5 text-[11px] font-black text-white" style={{ backgroundColor: props.accent }}>
            اختيار القراء
          </span>
          <p className="line-clamp-2 min-w-0 text-base font-black break-words">
            {featured?.name ?? props.featuredName ?? props.name}
          </p>
          {(featured?.price ?? props.featuredPrice) !== undefined && (
            <p className="text-sm font-black tabular-nums" style={{ color: props.accent }}>
              {formatPrice((featured?.price ?? props.featuredPrice) as number, ctx.lang)}
            </p>
          )}
          <Cta ctx={ctx} arrow={false} className="rounded-none bg-[#211D16] px-5 py-2 text-[#F7F3EB]" />
        </div>
      </div>
      {tabs.length > 0 && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {tabs.map((tab, i) => (
            <Chip
              key={tab}
              ctx={ctx}
              label={tab}
              active={i === 0}
              className="rounded-none"
              style={
                i === 0
                  ? { backgroundColor: '#211D16', borderColor: '#211D16', color: '#F7F3EB' }
                  : { borderColor: 'rgba(33,29,22,0.4)', color: '#211D16' }
              }
            />
          ))}
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// 7 — playful-pop-bento-kids
// Desktop: cream #FFFBF2, rounded-[32px] cards, age pills
// 0–2 | 3–5 | 6+ سنة, 3-tile spotlight. Mobile: rounded banner + age
// pills + 2-col product cards (flex wrap — never grid-cols-2).
// ---------------------------------------------------------------------------

const AGE_PILLS = ['0–2 سنة', '3–5 سنة', '6+ سنة'];

const AgePills: React.FC<{ ctx: Ctx }> = ({ ctx }) => (
  <div className="flex flex-wrap gap-2">
    {AGE_PILLS.map((pill, i) => (
      <Chip
        key={pill}
        ctx={ctx}
        label={pill}
        active={i === 1}
        className="px-4 py-2"
        style={
          i === 1
            ? { backgroundColor: ctx.props.accent, borderColor: ctx.props.accent, color: '#FFFFFF' }
            : { backgroundColor: '#FFFFFF', borderColor: 'rgba(0,0,0,0.14)', color: '#2A2118' }
        }
      />
    ))}
  </div>
);

const KidsDesktop: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, products } = ctx;
  const tiles = (products.length ? products : [{ name: props.name, price: props.featuredPrice ?? 0, imageUrl: props.heroImage }]).slice(0, 3);
  const imgs = cellImages(ctx, 3);
  return (
    <div className="flex flex-1 flex-col bg-[#FFFBF2] px-12 py-10 text-[#2A2118]">
      <div className="flex items-end justify-between gap-6">
        <div className="flex min-w-0 flex-col items-start gap-3">
          <Eyebrow ctx={ctx} style={{ color: props.accent }} />
          <Headline ctx={ctx} className="max-w-2xl text-5xl leading-[1.18]" />
          <Subtitle ctx={ctx} className="max-w-lg text-[#2A2118]/65" />
          <AgePills ctx={ctx} />
        </div>
        <Cta ctx={ctx} className="px-8 py-4 text-white" style={{ backgroundColor: props.accent }} />
      </div>
      <div className="mt-8 grid min-h-0 flex-1 grid-cols-3 gap-5">
        {tiles.map((tile, i) => (
          <div key={i} className="flex min-w-0 flex-col gap-2 rounded-[32px] border border-black/[0.06] bg-white p-3 shadow-[0_18px_40px_-24px_rgba(42,33,24,0.45)]">
            <div className="relative min-h-0 flex-1 overflow-hidden rounded-[24px]">
              <Img ctx={ctx} src={i === 0 ? props.heroImage : tile.imageUrl || imgs[i]} kind={i === 0 ? 'hero' : 'product'} className="absolute inset-0 h-full w-full object-cover" />
            </div>
            <p className="line-clamp-1 px-2 text-sm font-black break-words">{tile.name}</p>
            {tile.price > 0 && (
              <p className="px-2 pb-1 text-sm font-black tabular-nums" style={{ color: props.accent }}>
                {formatPrice(tile.price, ctx.lang)}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

const KidsMobile: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, products } = ctx;
  const cards = products.slice(0, 4);
  return (
    <div className="flex min-w-0 flex-1 flex-col bg-[#FFFBF2] px-4 py-4 text-[#2A2118]">
      <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden rounded-[32px]">
        <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 flex min-w-0 flex-col gap-1 p-4 text-white">
          <Eyebrow ctx={ctx} className="text-white/85" />
          <Headline ctx={ctx} className={`${M_HEADLINE} ${HEADLINE_SHADOW}`} />
        </div>
      </div>
      <Subtitle ctx={ctx} className="mt-3 text-sm text-[#2A2118]/65" />
      <div className="mt-3">
        <AgePills ctx={ctx} />
      </div>
      {cards.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-3">
          {cards.map((card, i) => (
            <div
              key={i}
              className="flex min-w-0 flex-col gap-1.5 rounded-[24px] border border-black/[0.06] bg-white p-2.5"
              style={{ width: 'calc(50% - 6px)' }}
            >
              <div className="relative aspect-[4/3] overflow-hidden rounded-[18px]">
                <Img ctx={ctx} src={card.imageUrl} kind="product" className="absolute inset-0 h-full w-full object-cover" />
              </div>
              <p className="line-clamp-1 px-1 text-[13px] font-black break-words">{card.name}</p>
              <p className="px-1 pb-0.5 text-[13px] font-black tabular-nums" style={{ color: props.accent }}>
                {formatPrice(card.price, ctx.lang)}
              </p>
            </div>
          ))}
        </div>
      )}
      <Cta ctx={ctx} arrow={false} className="mt-4 w-full py-3.5 text-white" style={{ backgroundColor: props.accent }} />
    </div>
  );
};

// ---------------------------------------------------------------------------
// 8 — warm-pet-care-hub
// Desktop: honey/sand, تسوق للقطط / تسوق للكلاب visual cards.
// Mobile: headline + 2-tile selector قطط | كلاب + best-sellers shelf.
// ---------------------------------------------------------------------------

const PetDesktop: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props } = ctx;
  const imgs = cellImages(ctx, 2);
  const cards = [
    { label: 'تسوق للقطط', src: imgs[0] },
    { label: 'تسوق للكلاب', src: imgs[1] },
  ];
  return (
    <div className="flex flex-1 flex-col bg-[#FBF3E4] px-12 py-10 text-[#33261A]">
      <div className="flex flex-col items-center gap-3 text-center">
        <Eyebrow ctx={ctx} style={{ color: props.accent }} />
        <Headline ctx={ctx} className="max-w-2xl text-5xl leading-[1.18]" />
        <Subtitle ctx={ctx} className="max-w-lg text-[#33261A]/65" />
      </div>
      <div className="mt-8 grid min-h-0 flex-1 grid-cols-2 gap-5">
        {cards.map((card, i) => (
          <div key={card.label} className="relative overflow-hidden rounded-[32px]">
            <Img ctx={ctx} src={card.src} kind={i === 0 ? 'hero' : 'product'} className="absolute inset-0 h-full w-full object-cover" />
            <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 p-6 text-white">
              <span className="text-2xl font-black">{card.label}</span>
              <span aria-hidden="true" className="rounded-full bg-white px-4 py-2 text-xs font-black text-[#33261A]">
                {ctx.lang === 'en' ? 'Shop' : 'تسوق'} {ctx.lang === 'en' ? '→' : '←'}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const PetMobile: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, products } = ctx;
  const imgs = cellImages(ctx, 2);
  const tiles = [
    { label: 'قطط', src: imgs[0] },
    { label: 'كلاب', src: imgs[1] },
  ];
  return (
    <div className="flex min-w-0 flex-1 flex-col bg-[#FBF3E4] px-4 py-5 text-[#33261A]">
      <div className="flex min-w-0 flex-col items-center gap-2.5 text-center">
        <Eyebrow ctx={ctx} style={{ color: props.accent }} />
        <Headline ctx={ctx} className={M_HEADLINE} />
        <Subtitle ctx={ctx} className="text-sm text-[#33261A]/65" />
      </div>
      <div className="mt-5 flex gap-3">
        {tiles.map((tile, i) => (
          <div key={tile.label} className="relative aspect-[4/5] min-w-0 flex-1 overflow-hidden rounded-[24px]">
            <Img ctx={ctx} src={tile.src} kind={i === 0 ? 'hero' : 'product'} className="absolute inset-0 h-full w-full object-cover" />
            <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
            <span className="absolute inset-x-0 bottom-0 p-3 text-center text-lg font-black text-white">
              {tile.label}
            </span>
          </div>
        ))}
      </div>
      {products.length > 0 && (
        <>
          <p className="mt-5 text-sm font-black">{ctx.lang === 'en' ? 'Best sellers' : 'الأكثر مبيعاً'}</p>
          <div className="mt-2.5 flex gap-3 overflow-x-auto pb-1">
            {products.slice(0, 4).map((p, i) => (
              <div key={i} className="w-[132px] shrink-0 rounded-2xl border border-black/[0.06] bg-white p-2">
                <div className="relative aspect-square overflow-hidden rounded-xl">
                  <Img ctx={ctx} src={p.imageUrl} kind="product" className="absolute inset-0 h-full w-full object-cover" />
                </div>
                <p className="mt-1.5 line-clamp-1 px-1 text-[13px] font-black break-words">{p.name}</p>
                <p className="px-1 pb-0.5 text-[13px] font-black tabular-nums" style={{ color: props.accent }}>
                  {formatPrice(p.price, ctx.lang)}
                </p>
              </div>
            ))}
          </div>
        </>
      )}
      <Cta ctx={ctx} arrow={false} className="mt-4 w-full py-3.5 text-white" style={{ backgroundColor: props.accent }} />
    </div>
  );
};

// ---------------------------------------------------------------------------
// 9 — kinetic-sport-performance
// Desktop: diagonal graphite motion photo, italic headline, 3-metric
// strip وزن خفيف | ضمان 5 سنوات | شحن مُجمّع. Mobile: action banner
// aspect-[16/10] -> italic headline -> 3-spec strip -> full CTA.
// ---------------------------------------------------------------------------

const SPORT_METRICS = ['وزن خفيف', 'ضمان 5 سنوات', 'شحن مُجمّع'];

const SportDesktop: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props } = ctx;
  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-[#17191D] text-white">
      <div
        aria-hidden="true"
        className="absolute inset-y-0 end-0 w-[62%]"
        style={{ clipPath: 'polygon(18% 0, 100% 0, 100% 100%, 0 100%)' }}
      >
        <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-l from-transparent via-[#17191D]/25 to-[#17191D]" />
      </div>
      <span
        aria-hidden="true"
        className="absolute top-0 bottom-0 w-1 -skew-x-12"
        style={{ insetInlineStart: '38%', backgroundColor: props.accent }}
      />
      <div className="relative z-10 flex flex-1 flex-col items-start justify-center gap-4 px-12 py-10">
        <Eyebrow ctx={ctx} style={{ color: props.accent }} />
        <Headline ctx={ctx} className="max-w-xl text-[56px] leading-[1.12] italic" />
        <Subtitle ctx={ctx} className="max-w-md text-white/70" />
        <Cta ctx={ctx} className="-skew-x-6 rounded-none px-8 py-4 text-white" style={{ backgroundColor: props.accent }} />
      </div>
      <div className="relative z-10 flex shrink-0 border-t border-white/15 bg-black/35 backdrop-blur-sm">
        {SPORT_METRICS.map((metric) => (
          <span key={metric} className="flex-1 border-e border-white/15 px-6 py-3.5 text-center text-sm font-black last:border-e-0">
            {metric}
          </span>
        ))}
      </div>
    </div>
  );
};

const SportMobile: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props } = ctx;
  return (
    <div className="flex min-w-0 flex-1 flex-col bg-[#17191D] px-4 py-4 text-white">
      <div
        className="relative aspect-[16/10] w-full shrink-0 overflow-hidden"
        style={{ clipPath: 'polygon(0 0, 100% 0, 100% 92%, 0 100%)' }}
      >
        <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[#17191D]/80 via-transparent to-transparent" />
        {ctx.copy.eyebrow && (
          <span className="absolute top-3 start-3 -skew-x-6 px-3 py-1 text-[11px] font-black text-white" style={{ backgroundColor: props.accent }}>
            {ctx.copy.eyebrow}
          </span>
        )}
      </div>
      <div className="mt-4 flex min-w-0 flex-col items-start gap-2">
        <Headline ctx={ctx} className={`${M_HEADLINE} italic`} />
        <Subtitle ctx={ctx} className="text-sm text-white/70" />
      </div>
      <div className="mt-4 flex overflow-hidden rounded-xl border border-white/15 bg-white/[0.04]">
        {SPORT_METRICS.map((metric) => (
          <span key={metric} className="min-w-0 flex-1 border-e border-white/15 px-2 py-2.5 text-center text-xs font-black break-words last:border-e-0">
            {metric}
          </span>
        ))}
      </div>
      <Cta ctx={ctx} arrow={false} className="mt-4 w-full -skew-x-3 rounded-none py-4 text-white" style={{ backgroundColor: props.accent }} />
    </div>
  );
};

// ---------------------------------------------------------------------------
// 10 — shop-the-look-outfit-set
// Desktop: outfit photo 60% with hotspot dots 01 02 03, checklist 40%
// قطع الإطلالة (3 قطع) + أضف الطقم كامل. Mobile: outfit aspect-[4/5]
// with pins + quick-add strip.
// ---------------------------------------------------------------------------

const HOTSPOTS = [
  { n: '01', top: '22%', start: '38%' },
  { n: '02', top: '48%', start: '58%' },
  { n: '03', top: '74%', start: '42%' },
];

const HotspotDots: React.FC<{ ctx: Ctx }> = ({ ctx }) => (
  <>
    {HOTSPOTS.map((spot) => (
      <span
        key={spot.n}
        dir="ltr"
        aria-hidden="true"
        className="absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-[11px] font-black text-white shadow-lg tabular-nums"
        style={{ top: spot.top, insetInlineStart: spot.start, backgroundColor: ctx.props.accent }}
      >
        {spot.n}
      </span>
    ))}
  </>
);

function outfitPieces(ctx: Ctx): HeroProductLite[] {
  const pieces = ctx.products.slice(0, 3);
  while (pieces.length < 3) {
    pieces.push({
      name: ctx.props.featuredName ?? ctx.props.name,
      price: ctx.props.featuredPrice ?? 0,
      imageUrl: ctx.props.heroImage,
    });
  }
  return pieces;
}

const ShopLookDesktop: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props } = ctx;
  const pieces = outfitPieces(ctx);
  const total = pieces.reduce((sum, p) => sum + p.price, 0);
  return (
    <div className="flex flex-1 bg-[#F6F2EC] text-[#1D1A16]">
      <div className="relative w-[60%] shrink-0 overflow-hidden">
        <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
        <HotspotDots ctx={ctx} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-4 px-10 py-10">
        <Eyebrow ctx={ctx} style={{ color: props.accent }} />
        <Headline ctx={ctx} className="text-4xl leading-[1.18]" style={{ fontFamily: SERIF_STACK }} />
        <p className="text-sm font-black tracking-[0.08em]">
          قطع الإطلالة <span className="tabular-nums">(3 قطع)</span>
        </p>
        <ul className="flex flex-col divide-y divide-[#1D1A16]/10 border-y border-[#1D1A16]/10">
          {pieces.map((piece, i) => (
            <li key={i} className="flex min-w-0 items-center gap-3 py-3">
              <span
                dir="ltr"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-black text-white tabular-nums"
                style={{ backgroundColor: props.accent }}
              >
                0{i + 1}
              </span>
              <span className="line-clamp-1 min-w-0 flex-1 text-sm font-black break-words">{piece.name}</span>
              {piece.price > 0 && (
                <span className="shrink-0 text-sm font-black tabular-nums">{formatPrice(piece.price, ctx.lang)}</span>
              )}
            </li>
          ))}
        </ul>
        <Cta
          ctx={ctx}
          arrow={false}
          label={total > 0 ? `أضف الطقم كامل — ${formatPrice(total, ctx.lang)}` : 'أضف الطقم كامل'}
          className="w-full rounded-none bg-[#1D1A16] py-4 text-white"
        />
      </div>
    </div>
  );
};

const ShopLookMobile: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props } = ctx;
  const pieces = outfitPieces(ctx);
  const total = pieces.reduce((sum, p) => sum + p.price, 0);
  return (
    <div className="flex min-w-0 flex-1 flex-col bg-[#F6F2EC] px-4 py-4 text-[#1D1A16]">
      <div className="flex min-w-0 flex-col items-center gap-2 text-center">
        <Eyebrow ctx={ctx} style={{ color: props.accent }} />
        <Headline ctx={ctx} className={M_HEADLINE} style={{ fontFamily: SERIF_STACK }} />
      </div>
      <div className="relative mx-auto mt-4 aspect-[4/5] w-full max-w-[340px] shrink-0 overflow-hidden rounded-[24px]">
        <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
        <HotspotDots ctx={ctx} />
      </div>
      <div className="mt-4 flex gap-2.5 overflow-x-auto pb-1">
        {pieces.map((piece, i) => (
          <div key={i} className="flex w-[150px] shrink-0 items-center gap-2 rounded-2xl border border-[#1D1A16]/10 bg-white p-2">
            <span
              dir="ltr"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-black text-white tabular-nums"
              style={{ backgroundColor: props.accent }}
            >
              0{i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-black">{piece.name}</span>
              {piece.price > 0 && (
                <span className="block text-xs font-black tabular-nums" style={{ color: props.accent }}>
                  {formatPrice(piece.price, ctx.lang)}
                </span>
              )}
            </span>
            <span aria-hidden="true" className="shrink-0 text-base font-black" style={{ color: props.accent }}>
              +
            </span>
          </div>
        ))}
      </div>
      <Cta
        ctx={ctx}
        arrow={false}
        label={total > 0 ? `أضف الطقم كامل — ${formatPrice(total, ctx.lang)}` : 'أضف الطقم كامل'}
        className="mt-3 w-full rounded-none bg-[#1D1A16] py-3.5 text-white"
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// 11 — organic-archway-botanical
// Desktop: sage/linen archway, humanist type, trust pills. Mobile:
// arch photo max-w-[320px] aspect-[4/3] rounded-t-[180px] -> centred
// headline -> pill CTA -> trust strip. Nabta exact mobile sequence:
// arch -> 26px هات الطبيعة لبيتك -> subtitle -> full pill تسوق
// النباتات -> trust.
// ---------------------------------------------------------------------------

function trustPills(ctx: Ctx): string[] {
  if (slugIs(ctx.props, 'nabta')) return ['إضاءة طبيعية', 'توصيل آمن', 'دليل عناية'];
  const cats = (ctx.props.categories ?? []).filter((c) => c !== 'الكل').slice(0, 3);
  return cats.length ? cats : ['خامات طبيعية', 'توصيل آمن', 'دعم بعد الشراء'];
}

const OrganicDesktop: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, featured } = ctx;
  return (
    <div className="flex flex-1 items-center gap-12 bg-[#EEF2E6] px-12 py-10 text-[#1E3325]">
      <div className="flex min-w-0 flex-1 flex-col items-start gap-4">
        <Eyebrow ctx={ctx} style={{ color: props.accent }} />
        <Headline ctx={ctx} className="text-[52px] leading-[1.15]" />
        <Subtitle ctx={ctx} className="max-w-md text-[#1E3325]/70" />
        <Cta ctx={ctx} className="mt-1 bg-[#1E3325] px-8 text-[#EEF2E6]" />
        <div className="mt-2 flex flex-wrap gap-2">
          {trustPills(ctx).map((pill) => (
            <span key={pill} className="rounded-full border border-[#1E3325]/25 bg-white/50 px-3.5 py-1.5 text-xs font-black">
              {pill}
            </span>
          ))}
        </div>
      </div>
      <div className="relative h-full max-h-[640px] min-h-[420px] w-[44%] shrink-0">
        <Img ctx={ctx} src={props.heroImage} className="h-full w-full rounded-t-[999px] rounded-b-[24px] object-cover" />
        {(featured ?? props.featuredName) && (
          <span className="absolute bottom-6 start-6 flex max-w-[85%] items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-black text-[#1E3325] shadow-[0_16px_36px_-16px_rgba(30,51,37,0.55)]">
            <span className="truncate">{featured?.name ?? props.featuredName}</span>
            {(featured?.price ?? props.featuredPrice) !== undefined && (
              <span className="shrink-0 tabular-nums" style={{ color: props.accent }}>
                {formatPrice((featured?.price ?? props.featuredPrice) as number, ctx.lang)}
              </span>
            )}
          </span>
        )}
      </div>
    </div>
  );
};

const OrganicMobile: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props } = ctx;
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center bg-[#EEF2E6] px-4 pt-6 pb-5 text-[#1E3325]">
      <div className="relative aspect-[4/3] w-full max-w-[320px] shrink-0 overflow-hidden rounded-t-[180px] rounded-b-[20px]">
        <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
      </div>
      <div className="mt-5 flex min-w-0 flex-col items-center gap-2.5 text-center">
        <Eyebrow ctx={ctx} style={{ color: props.accent }} />
        <Headline ctx={ctx} className="text-[26px] leading-[1.22]" />
        <Subtitle ctx={ctx} className="text-sm text-[#1E3325]/70" />
      </div>
      <Cta ctx={ctx} arrow={false} className="mt-4 w-full bg-[#1E3325] py-3.5 text-[#EEF2E6]" />
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {trustPills(ctx).map((pill) => (
          <span key={pill} className="rounded-full border border-[#1E3325]/25 bg-white/50 px-3 py-1 text-[11px] font-black">
            {pill}
          </span>
        ))}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 12 — luxury-50-50-fragrance (fragrance / furniture ONLY)
// Desktop: dark 50/50 serif + bottle photo. Mobile: bottle photo
// aspect-[4/3] with gradient fade to #0E0D0B -> centred serif headline
// -> gold rectangular CTA. Naseem mobile = this tree.
// ---------------------------------------------------------------------------

const FragranceDesktop: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props } = ctx;
  return (
    <div className="grid flex-1 grid-cols-2 bg-[#0E0D0B]">
      <div className="flex flex-col items-start justify-center gap-4 p-14 text-[#F3EBDD]">
        <Eyebrow ctx={ctx} style={{ color: GOLD }} />
        <Headline ctx={ctx} className="text-[52px] leading-[1.18]" style={{ fontFamily: SERIF_STACK }} />
        <Subtitle ctx={ctx} className="max-w-md text-white/70" />
        <Cta
          ctx={ctx}
          className="mt-2 rounded-none border bg-transparent px-8 tracking-[0.14em]"
          style={{ borderColor: GOLD, color: GOLD }}
        />
      </div>
      <div className="relative overflow-hidden">
        <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-l from-transparent via-transparent to-[#0E0D0B]/55" />
      </div>
    </div>
  );
};

const FragranceMobile: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props } = ctx;
  return (
    <div className="flex min-w-0 flex-1 flex-col bg-[#0E0D0B] text-[#F3EBDD]">
      <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden">
        <Img ctx={ctx} src={props.heroImage} className="absolute inset-0 h-full w-full object-cover" />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#0E0D0B]"
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col items-center gap-3 px-4 pt-2 pb-6 text-center">
        <Eyebrow ctx={ctx} style={{ color: GOLD }} />
        <Headline ctx={ctx} className={M_HEADLINE} style={{ fontFamily: SERIF_STACK }} />
        <Subtitle ctx={ctx} className="text-sm text-white/70" />
        <Cta
          ctx={ctx}
          arrow={false}
          className="mt-1 w-full rounded-none border bg-transparent py-3.5 tracking-[0.14em]"
          style={{ borderColor: GOLD, color: GOLD }}
        />
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Root — dedicated tree per viewportMode; responsive renders both and
// CSS picks at md: (live store only; covers/Studio force a tree).
// ---------------------------------------------------------------------------

const TREES: Record<
  HeroArchetypeId,
  { mobile: React.FC<{ ctx: Ctx }>; desktop: React.FC<{ ctx: Ctx }> }
> = {
  'cinema-dark-culinary': { mobile: CinemaMobile, desktop: CinemaDesktop },
  'vault-luxury-jewelry': { mobile: VaultMobile, desktop: VaultDesktop },
  'editorial-lookbook-trio': { mobile: LookbookMobile, desktop: LookbookDesktop },
  'streetwear-poster-brutalist': { mobile: StreetwearMobile, desktop: StreetwearDesktop },
  'modular-bento-tech': { mobile: BentoMobile, desktop: BentoDesktop },
  'editorial-magazine-books': { mobile: MagazineMobile, desktop: MagazineDesktop },
  'playful-pop-bento-kids': { mobile: KidsMobile, desktop: KidsDesktop },
  'warm-pet-care-hub': { mobile: PetMobile, desktop: PetDesktop },
  'kinetic-sport-performance': { mobile: SportMobile, desktop: SportDesktop },
  'shop-the-look-outfit-set': { mobile: ShopLookMobile, desktop: ShopLookDesktop },
  'organic-archway-botanical': { mobile: OrganicMobile, desktop: OrganicDesktop },
  'luxury-50-50-fragrance': { mobile: FragranceMobile, desktop: FragranceDesktop },
};

export const FullBleedHeroSystem: React.FC<FullBleedHeroSystemProps> = (props) => {
  const lang = props.lang ?? 'ar';
  const layout: HeroLayoutMode =
    props.viewportMode ??
    props.layout ??
    (props.surface === 'live'
      ? 'responsive'
      : props.surface === 'desktop-cover'
        ? 'desktop'
        : 'mobile');
  const products: HeroProductLite[] =
    props.products ??
    (props.featuredName
      ? [{ name: props.featuredName, price: props.featuredPrice ?? 0, imageUrl: props.heroImage }]
      : []);
  const copy = resolveCopy(props, lang);
  const ctxFor = (mode: 'mobile' | 'desktop'): Ctx => ({
    props,
    mode,
    lang,
    copy,
    products,
    featured: products[0],
  });
  const tree = TREES[props.variant];
  const cinema = props.variant === 'cinema-dark-culinary';
  // Cover canvases are fixed-height (1280x800 / 390x844): hero fills.
  // Forced-layout live surfaces (Studio frames, demo modal) keep the
  // live contract: cinema 100vh desktop / 92svh mobile, other desktop
  // trees ~88vh, mobile trees auto (stacked content).
  const heightCls = props.isCover
    ? 'h-full min-h-0 flex-1'
    : layout === 'desktop'
      ? cinema
        ? 'min-h-[100svh]'
        : 'min-h-[88vh]'
      : layout === 'mobile'
        ? cinema
          ? 'min-h-[92svh]'
          : ''
        : cinema
          ? 'min-h-[92svh] md:min-h-[100svh]'
          : 'md:min-h-[88vh]';
  const MobileTree = tree.mobile;
  const DesktopTree = tree.desktop;
  return (
    <section
      data-fullbleed-hero={props.variant}
      data-hero-surface={props.surface}
      data-hero-layout={layout}
      data-hero-viewport-mode={layout}
      dir={lang === 'en' ? 'ltr' : 'rtl'}
      className={`group/hero relative flex w-full min-w-0 flex-col overflow-hidden ${heightCls} ${
        props.className ?? ''
      }`}
    >
      {layout === 'mobile' && <MobileTree ctx={ctxFor('mobile')} />}
      {layout === 'desktop' && <DesktopTree ctx={ctxFor('desktop')} />}
      {layout === 'responsive' && (
        <>
          <div className="flex min-w-0 flex-1 flex-col md:hidden">
            <MobileTree ctx={ctxFor('mobile')} />
          </div>
          <div className="hidden min-w-0 flex-1 flex-col md:flex">
            <DesktopTree ctx={ctxFor('desktop')} />
          </div>
        </>
      )}
      {!props.hideHeader && cinema && <FloatingHeader ctx={ctxFor('desktop')} layout={layout} />}
    </section>
  );
};

export default FullBleedHeroSystem;
