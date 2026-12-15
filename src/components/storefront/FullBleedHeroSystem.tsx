// FullBleedHeroSystem — the 6+2 real first-fold hero architectures.
//
// Eight structurally distinct first folds (not overlay variants on one
// photo), shared by the live generic storefront, the Studio preview,
// the demo/modal mini storefront and the template covers (via
// StorefrontFirstFold, which adds the real StorefrontHeader above the
// hero — floating over it only for A cinema):
//
//   A fullbleed-cinema-studio   full-bleed photo, centred studio copy
//   B editorial-50-50-split     dark text panel | edge-to-edge photo
//   C apple-bento-grid          12-col bento: text tile + photo/product
//   D minimal-lookbook-trio     ivory centred copy + 3 tall frames
//   E organic-archway-split     text + arch photo + floating price chip
//   F street-vault-spotlight    drop bar, oversized type, framed card
//   G swiss-arch-grid           hairline grid panel + arch photo cell
//   H hyper-mart-pro            search + chips + promo + product row
//
// Flagships render their exact copy (Naseem B, Codebase C, Sitra D,
// Nabta E, Kicks F); every other template renders the same architecture
// with its own name/tagline/headline/hero + product images/accent.
// Existing catalog images only — no new photos are introduced here.
//
// Layout contract: `layout` forces the desktop or mobile structure
// (covers render a native 1280px / 390px canvas downscaled by
// transform, where viewport breakpoints would lie); 'responsive'
// (live store / Studio / demo) stacks on mobile and opens up at md:.
// Live desktop height is ~88vh; live mobile is auto (stacked content).
// Covers pass isCover: CTAs/chips/search render as inert spans, so a
// card never carries nested interactives or cart side effects.
import React, { useState } from 'react';
import { Search, ShoppingBag } from 'lucide-react';
import type { HeroArchetypeId } from '../../lib/heroArchetypes';
import type { TextHighlightRule } from '../../types';
import { getOptimizedImageAttrs, type ImageSlot } from '../../utils/smart-image';
import { BrandLogoMark } from './BrandLogoMark';
import { StyledRichHeadline } from './StyledRichHeadline';

export type FullBleedHeroSurface = 'live' | 'desktop-cover' | 'mobile-cover';
export type HeroLayoutMode = 'desktop' | 'mobile' | 'responsive';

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
  /** Real products for bento/lookbook/vault/hyper-mart cells. */
  products?: HeroProductLite[];
  categories?: string[];
  variant: HeroArchetypeId;
  surface: FullBleedHeroSurface;
  /** Forced structure; defaults from surface (live = responsive). */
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

// ---------------------------------------------------------------------------
// Image sizing per layout (existing images only, width-rewritten).
// ---------------------------------------------------------------------------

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

function imageAttrs(src: string, layout: HeroLayoutMode, kind: 'hero' | 'product') {
  const slot: ImageSlot = kind === 'hero' ? 'hero-desktop' : 'product-card';
  const width =
    kind === 'hero'
      ? layout === 'mobile'
        ? 780
        : layout === 'desktop'
          ? 1280
          : 1920
      : layout === 'mobile'
        ? 480
        : 800;
  const base = getOptimizedImageAttrs(src, slot);
  const rewritten = rewriteWidth(base.src, width);
  if (rewritten === base.src) return base;
  return {
    ...base,
    src: rewritten,
    srcSet: `${rewritten} ${width}w`,
    sizes: layout === 'mobile' ? '390px' : '1280px',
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

function resolveCopy(props: FullBleedHeroSystemProps, lang: 'ar' | 'en'): HeroCopy {
  const slug = props.slug.trim().toLowerCase();
  const is = (prefix: string) => slug === prefix || slug.startsWith(`${prefix}-`);
  const generic: HeroCopy = {
    eyebrow: props.tagline,
    headline: props.headline?.trim() || props.name,
    subtitle: props.subtitle,
    cta: props.ctaLabel?.trim() || (lang === 'en' ? 'Shop now' : 'تسوق الآن'),
  };
  if (lang !== 'ar') return generic;
  if (is('naseem') && props.variant === 'editorial-50-50-split') {
    return {
      eyebrow: 'عطور شرقية فاخرة',
      headline: 'عطر يمشي معاك في كل مكان',
      subtitle: props.subtitle ?? 'عود وعنبر وفانيليا — ثبات طويل وتركيبات مميزة.',
      cta: 'اكتشف العطور ←',
    };
  }
  if (is('codebase') && props.variant === 'apple-bento-grid') {
    return {
      eyebrow: 'أدوات مبرمجين',
      headline: 'سيت أب برمجة على مستوى عالمي',
      subtitle: props.subtitle ?? 'كيبوردات ميكانيكية وهبات وستاندات — أدوات مكتب للمبرمجين.',
      cta: 'تسوق الأدوات ←',
    };
  }
  if (is('sitra') && props.variant === 'minimal-lookbook-trio') {
    return {
      eyebrow: props.tagline,
      headline: 'أناقة يومية — على ذوقك',
      subtitle: 'عبايات وفساتين بخامات فاخرة وقصّات عصرية',
      cta: 'تسوق الكولكشن ←',
    };
  }
  if (is('nabta') && props.variant === 'organic-archway-split') {
    return {
      eyebrow: props.tagline,
      headline: 'هات الطبيعة لبيتك',
      subtitle: props.subtitle ?? 'نباتات داخلية وخارجية وأصص — كل نبتة مع دليل عناية واضح.',
      cta: 'تسوق النباتات ←',
    };
  }
  if (is('kicks') && props.variant === 'street-vault-spotlight') {
    return {
      eyebrow: props.tagline,
      headline: 'سنيكرز بستايل الشارع',
      subtitle: props.subtitle ?? 'نعل Air خفيف ومقاسات فورية — اطلب بضغطة والدفع عند الاستلام.',
      cta: 'تسوق الإصدارات ←',
    };
  }
  return generic;
}

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

interface Ctx {
  props: FullBleedHeroSystemProps;
  layout: HeroLayoutMode;
  lang: 'ar' | 'en';
  copy: HeroCopy;
  products: HeroProductLite[];
  featured?: HeroProductLite;
}

function formatPrice(price: number, lang: 'ar' | 'en'): string {
  return `${price.toLocaleString('en-US')} ${lang === 'en' ? 'EGP' : 'ج.م'}`;
}

/** CTA: real button only when wired and not a cover; span otherwise. */
const Cta: React.FC<{ ctx: Ctx; className?: string; style?: React.CSSProperties }> = ({
  ctx,
  className = '',
  style,
}) => {
  const label = /[←→]\s*$/.test(ctx.copy.cta)
    ? ctx.copy.cta
    : `${ctx.copy.cta} ${ctx.lang === 'en' ? '→' : '←'}`;
  const classes = `inline-flex shrink-0 items-center justify-center gap-1 rounded-full px-6 py-3 text-sm font-black whitespace-nowrap transition-transform duration-300 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:transform-none ${className}`;
  if (ctx.props.onCta && !ctx.props.isCover) {
    return (
      <button type="button" onClick={ctx.props.onCta} className={classes} style={style}>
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
  <h2 data-hero-headline className={`font-black text-balance ${className}`} style={style}>
    <StyledRichHeadline text={ctx.copy.headline} rules={ctx.props.highlights} />
  </h2>
);

const Eyebrow: React.FC<{ ctx: Ctx; className?: string; style?: React.CSSProperties }> = ({
  ctx,
  className = '',
  style,
}) =>
  ctx.copy.eyebrow ? (
    <p className={`text-xs font-black tracking-[0.18em] ${className}`} style={style}>
      {ctx.copy.eyebrow}
    </p>
  ) : null;

const Subtitle: React.FC<{ ctx: Ctx; className?: string }> = ({ ctx, className = '' }) =>
  ctx.copy.subtitle ? (
    <p className={`line-clamp-2 text-base leading-relaxed font-bold ${className}`}>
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
    {...imageAttrs(src, ctx.layout, kind)}
    alt=""
    draggable={false}
    loading={ctx.props.isCover ? 'lazy' : undefined}
    className={className}
  />
);

/** Floating header — architecture A only (cinema overlay). */
const FloatingHeader: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, lang } = ctx;
  const links = lang === 'en' ? ['Home', 'Products', 'Offers'] : ['الرئيسية', 'المنتجات', 'العروض'];
  const mobile = ctx.layout === 'mobile';
  return (
    <header
      data-hero-header="floating"
      className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 px-6 py-5 text-white md:px-12"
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
      {!mobile && (
        <nav
          aria-hidden="true"
          className={`hidden items-center gap-5 text-sm font-bold md:flex ${HEADLINE_SHADOW} ${
            ctx.layout === 'desktop' ? 'md:flex' : ''
          }`}
        >
          {links.map((link) => (
            <span key={link} className="opacity-90">
              {link}
            </span>
          ))}
        </nav>
      )}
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
// A — fullbleed-cinema-studio
// ---------------------------------------------------------------------------

const CinemaStudio: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props } = ctx;
  const isInferno = props.slug === 'inferno' || props.slug.startsWith('inferno-');
  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-[#080808]">
      <Img
        ctx={ctx}
        src={props.heroImage}
        className="absolute inset-0 h-full w-full object-cover"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(72%_62%_at_50%_50%,rgba(0,0,0,0.55),rgba(0,0,0,0.18)_70%,transparent)]"
      />
      {isInferno ? (
        <div
          dir="ltr"
          className="relative z-10 flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-white md:p-12"
        >
          <h2
            data-hero-headline
            className={`text-4xl leading-[1.12] font-black italic md:text-6xl ${HEADLINE_SHADOW}`}
          >
            Slow-fermented
            <br />
            <span style={{ color: '#22A047' }}>72-hour Dough</span>
          </h2>
          <p className={`text-base font-bold text-white/90 md:text-lg ${HEADLINE_SHADOW}`}>
            The Perfect <span style={{ color: props.accent }}>Bite.</span> Fresh Out of the Brick
            Oven.
          </p>
          <Cta ctx={ctx} className="mt-1 text-white" style={{ backgroundColor: props.accent }} />
        </div>
      ) : (
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-white md:p-12">
          <span
            aria-hidden="true"
            className="h-1 w-10 rounded-full"
            style={{ backgroundColor: props.accent }}
          />
          <Eyebrow ctx={ctx} className="text-white/85" />
          <Headline
            ctx={ctx}
            className={`max-w-3xl text-4xl leading-[1.12] md:text-6xl ${HEADLINE_SHADOW}`}
          />
          <Subtitle ctx={ctx} className={`max-w-xl text-white/85 ${HEADLINE_SHADOW}`} />
          <Cta ctx={ctx} className="mt-1 text-white" style={{ backgroundColor: props.accent }} />
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// B — editorial-50-50-split
// ---------------------------------------------------------------------------

const EditorialSplit: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, layout } = ctx;
  const grid =
    layout === 'desktop'
      ? 'grid-cols-2'
      : layout === 'mobile'
        ? 'grid-cols-1'
        : 'grid-cols-1 md:grid-cols-2';
  const photoH =
    layout === 'desktop' ? 'h-full' : layout === 'mobile' ? 'min-h-[46%]' : 'min-h-[320px] md:min-h-0 md:h-full';
  return (
    <div className={`grid flex-1 ${grid} bg-[#0E0D0B]`}>
      {/* Text panel at the RTL start side; photo edge-to-edge, no overlay. */}
      <div className="flex flex-col items-start justify-center gap-4 p-8 text-[#F3EBDD] md:p-14">
        <Eyebrow ctx={ctx} style={{ color: props.accent }} />
        <Headline
          ctx={ctx}
          className="text-4xl leading-[1.18] md:text-[52px]"
          style={{ fontFamily: SERIF_STACK }}
        />
        <Subtitle ctx={ctx} className="max-w-md text-white/70" />
        <Cta
          ctx={ctx}
          className="mt-2 border bg-transparent"
          style={{ borderColor: props.accent, color: props.accent }}
        />
      </div>
      <div className={`relative overflow-hidden ${photoH}`}>
        <Img
          ctx={ctx}
          src={props.heroImage}
          className="absolute inset-0 h-full w-full object-cover"
        />
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// C — apple-bento-grid
// ---------------------------------------------------------------------------

const BentoGrid: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, layout, featured } = ctx;
  const desktop = layout === 'desktop';
  const mobile = layout === 'mobile';
  return (
    <div className={`flex-1 bg-[#0B1016] ${mobile ? 'p-4' : 'p-4 md:p-6'}`}>
      <div
        className={`grid h-full grid-cols-12 gap-4 ${mobile ? '' : ''}`}
      >
        <div
          className={`flex flex-col items-start justify-center gap-4 rounded-3xl border border-white/[0.08] bg-[#121A24] p-6 md:p-10 ${
            desktop ? 'col-span-7' : mobile ? 'col-span-12' : 'col-span-12 md:col-span-7'
          }`}
        >
          <Eyebrow ctx={ctx} style={{ color: props.accent }} />
          <Headline ctx={ctx} className="text-4xl leading-[1.15] text-white md:text-[52px]" />
          <Subtitle ctx={ctx} className="max-w-lg text-white/65" />
          <Cta ctx={ctx} className="mt-1 text-white" style={{ backgroundColor: props.accent }} />
        </div>
        <div
          className={`flex flex-col gap-4 ${
            desktop ? 'col-span-5' : mobile ? 'col-span-12' : 'col-span-12 md:col-span-5'
          }`}
        >
          <div
            className={`relative overflow-hidden rounded-3xl border border-white/[0.08] ${
              mobile ? 'h-52 shrink-0' : 'min-h-[220px] flex-1 md:min-h-0'
            }`}
          >
            <Img
              ctx={ctx}
              src={props.heroImage}
              className="absolute inset-0 h-full w-full object-cover"
            />
          </div>
          <div className="shrink-0 rounded-3xl border border-white/[0.08] bg-[#121A24] p-5">
            <p className="text-[11px] font-black tracking-[0.18em] text-white/50 uppercase">
              {ctx.lang === 'en' ? 'Featured' : 'مختار لك'}
            </p>
            <p className="mt-1 line-clamp-1 text-base font-black text-white">
              {featured?.name ?? props.featuredName ?? props.name}
            </p>
            {(featured?.price ?? props.featuredPrice) !== undefined && (
              <p
                className="mt-0.5 text-base font-black tabular-nums"
                style={{ color: props.accent }}
              >
                {formatPrice((featured?.price ?? props.featuredPrice) as number, ctx.lang)}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// D — minimal-lookbook-trio
// ---------------------------------------------------------------------------

const LookbookTrio: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, layout, products } = ctx;
  const frames = [props.heroImage, products[0]?.imageUrl, products[1]?.imageUrl].filter(
    (src): src is string => !!src,
  );
  while (frames.length < 3) frames.push(props.heroImage);
  const mobile = layout === 'mobile';
  return (
    <div className="flex flex-1 flex-col bg-[#FAF7F2] text-[#1A1816]">
      <div
        className={`flex flex-col items-center gap-3 px-6 text-center ${
          mobile ? 'pt-8 pb-5' : 'pt-10 pb-6 md:pt-14'
        }`}
      >
        <Eyebrow ctx={ctx} style={{ color: props.accent }} />
        <Headline
          ctx={ctx}
          className={`${mobile ? 'text-3xl' : 'text-4xl md:text-5xl'} leading-[1.18]`}
          style={{ fontFamily: SERIF_STACK }}
        />
        <Subtitle ctx={ctx} className="text-[#1A1816]/65" />
        <Cta ctx={ctx} className="mt-1 bg-[#1A1816] text-white" />
      </div>
      <div
        className={`grid min-h-0 flex-1 grid-cols-3 gap-3 px-5 pb-6 md:gap-4 md:px-10 md:pb-10 ${
          mobile ? 'min-h-[300px]' : ''
        }`}
      >
        {frames.slice(0, 3).map((src, i) => (
          <div
            key={i}
            className={`relative overflow-hidden rounded-[20px] ${i === 1 ? 'translate-y-4' : ''}`}
          >
            <Img
              ctx={ctx}
              src={src}
              kind={i === 0 ? 'hero' : 'product'}
              className="absolute inset-0 h-full w-full object-cover"
            />
          </div>
        ))}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// E — organic-archway-split
// ---------------------------------------------------------------------------

const ArchwaySplit: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, layout, featured } = ctx;
  const desktop = layout === 'desktop';
  const mobile = layout === 'mobile';
  const isNabta = props.slug === 'nabta-plants' || props.slug.startsWith('nabta-');
  const tags = isNabta
    ? ['إضاءة طبيعية', 'توصيل آمن', 'دليل عناية']
    : (props.categories ?? []).slice(0, 3);
  return (
    <div
      className={`grid flex-1 items-center bg-[#F3F5EE] text-[#14291E] ${
        desktop
          ? 'grid-cols-12 gap-10 px-12 py-10'
          : mobile
            ? 'grid-cols-1 gap-2 px-6 pt-8 pb-8'
            : 'grid-cols-1 gap-2 px-6 pt-8 pb-8 md:grid-cols-12 md:gap-10 md:px-12 md:py-10'
      }`}
    >
      <div
        className={`flex flex-col items-start gap-4 ${
          desktop ? 'col-span-6' : mobile ? '' : 'md:col-span-6'
        }`}
      >
        <Eyebrow ctx={ctx} style={{ color: props.accent }} />
        <Headline ctx={ctx} className="text-4xl leading-[1.15] md:text-[52px]" />
        <Subtitle ctx={ctx} className="max-w-md text-[#14291E]/70" />
        <Cta ctx={ctx} className="mt-1 bg-[#14291E] text-[#F3F5EE]" />
        {tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full border border-[#14291E]/25 px-3 py-1 text-xs font-black"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
      <div
        className={`relative ${
          desktop
            ? 'col-span-6 h-full max-h-[640px] min-h-[420px]'
            : mobile
              ? 'mt-4 h-[380px]'
              : 'mt-4 h-[380px] md:col-span-6 md:mt-0 md:h-full md:max-h-[640px] md:min-h-[420px]'
        }`}
      >
        <Img
          ctx={ctx}
          src={props.heroImage}
          className="h-full w-full rounded-t-[999px] rounded-b-[20px] object-cover"
        />
        {(featured ?? props.featuredName) && (
          <span className="absolute bottom-6 start-6 flex max-w-[80%] items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-black text-[#14291E] shadow-[0_16px_36px_-16px_rgba(20,41,30,0.55)]">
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

// ---------------------------------------------------------------------------
// F — street-vault-spotlight
// ---------------------------------------------------------------------------

const StreetVault: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, layout, products, featured } = ctx;
  const desktop = layout === 'desktop';
  const mobile = layout === 'mobile';
  const isKicks = props.slug === 'kicks' || props.slug.startsWith('kicks-');
  const thumbs = products.slice(0, 2);
  return (
    <div className="flex flex-1 flex-col bg-[#FAFAF8] text-[#111215]">
      <div
        dir="ltr"
        className="flex shrink-0 items-center justify-between gap-3 border-b-2 border-[#111215] px-5 py-2.5 text-[11px] font-black tracking-[0.22em] md:px-8 md:text-xs"
      >
        <span className="truncate">
          {isKicks ? 'DROP #04 • LIMITED EDITION' : `${props.name.toUpperCase()} • LIMITED EDITION`}
        </span>
        <span className="shrink-0 tabular-nums">#033 / 100</span>
      </div>
      <div
        className={`grid flex-1 items-center gap-8 ${
          desktop
            ? 'grid-cols-2 px-12 py-10'
            : mobile
              ? 'grid-cols-1 px-5 py-6'
              : 'grid-cols-1 px-5 py-6 md:grid-cols-2 md:px-12 md:py-10'
        }`}
      >
        <div className="flex flex-col items-start gap-4">
          <Eyebrow ctx={ctx} style={{ color: props.accent }} />
          <Headline
            ctx={ctx}
            className={`leading-[1.05] ${mobile ? 'text-[42px]' : 'text-5xl md:text-[64px]'}`}
          />
          <Subtitle ctx={ctx} className="max-w-md text-[#111215]/65" />
          <Cta ctx={ctx} className="mt-1 bg-[#111215] text-white" />
        </div>
        <div
          className={`rounded-[28px] border-2 border-[#111215] p-4 md:p-5 ${
            isKicks ? 'bg-[#F97316]/12' : ''
          }`}
          style={isKicks ? undefined : { backgroundColor: `${props.accent}1F` }}
        >
          <div className={`relative overflow-hidden rounded-2xl ${mobile ? 'h-60' : 'h-64 md:h-80'}`}>
            <Img
              ctx={ctx}
              src={props.heroImage}
              className="absolute inset-0 h-full w-full object-cover"
            />
            {(featured?.price ?? props.featuredPrice) !== undefined && (
              <span className="absolute bottom-3 start-3 rounded-full bg-[#111215] px-3 py-1 text-xs font-black text-white tabular-nums">
                {formatPrice((featured?.price ?? props.featuredPrice) as number, ctx.lang)}
              </span>
            )}
          </div>
          {thumbs.length > 0 && (
            <div className="mt-3 flex gap-3">
              {thumbs.map((p, i) => (
                <div
                  key={i}
                  className="relative h-20 flex-1 overflow-hidden rounded-xl border-2 border-[#111215]"
                >
                  <Img
                    ctx={ctx}
                    src={p.imageUrl}
                    kind="product"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// G — swiss-arch-grid
// ---------------------------------------------------------------------------

const SwissArchGrid: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, layout } = ctx;
  const desktop = layout === 'desktop';
  const mobile = layout === 'mobile';
  return (
    <div className={`flex-1 bg-[#FAF8F5] text-[#141517] ${mobile ? 'p-4' : 'p-4 md:p-6'}`}>
      <div className="flex h-full flex-col border border-[#141517]/70">
        <div className="grid shrink-0 grid-cols-12 border-b border-[#141517]/70 text-xs font-black tracking-[0.18em]">
          <span dir="ltr" className="col-span-2 border-e border-[#141517]/70 px-4 py-3 tabular-nums">
            01
          </span>
          <span dir="auto" className="col-span-7 truncate px-4 py-3">
            {props.name}
          </span>
          <span
            dir="ltr"
            className="col-span-3 border-s border-[#141517]/70 px-4 py-3 text-end tabular-nums"
          >
            2026
          </span>
        </div>
        <div
          className={`grid min-h-0 flex-1 ${
            desktop ? 'grid-cols-12' : mobile ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
          }`}
        >
          <div
            className={`flex flex-col items-start justify-center gap-4 p-6 md:p-10 ${
              desktop
                ? 'col-span-7 border-e border-[#141517]/70'
                : mobile
                  ? 'border-b border-[#141517]/70'
                  : 'border-b border-[#141517]/70 md:col-span-7 md:border-e md:border-b-0'
            }`}
          >
            <Eyebrow ctx={ctx} style={{ color: props.accent }} />
            <Headline ctx={ctx} className="text-4xl leading-[1.12] md:text-[52px]" />
            <Subtitle ctx={ctx} className="max-w-md text-[#141517]/65" />
            <Cta
              ctx={ctx}
              className="mt-1 rounded-none text-white"
              style={{ backgroundColor: props.accent }}
            />
          </div>
          <div
            className={`relative ${
              desktop
                ? 'col-span-5'
                : mobile
                  ? 'h-64 shrink-0'
                  : 'h-64 shrink-0 md:col-span-5 md:h-auto'
            }`}
          >
            <div className="absolute inset-5 overflow-hidden rounded-t-[999px] rounded-b-[4px] border border-[#141517]/70 md:inset-8">
              <Img
                ctx={ctx}
                src={props.heroImage}
                className="absolute inset-0 h-full w-full object-cover"
              />
            </div>
          </div>
        </div>
        <div className="grid shrink-0 grid-cols-12 border-t border-[#141517]/70 text-xs font-black">
          <span dir="ltr" className="col-span-5 truncate px-4 py-3 tracking-[0.18em] uppercase">
            {props.slug}
          </span>
          <span className="col-span-7 truncate border-s border-[#141517]/70 px-4 py-3">
            {(props.categories ?? []).slice(0, 3).join(' · ') || ctx.copy.eyebrow || props.name}
          </span>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// H — hyper-mart-pro
// ---------------------------------------------------------------------------

const HyperMart: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, layout, products } = ctx;
  const mobile = layout === 'mobile';
  const [query, setQuery] = useState('');
  const chips = (props.categories ?? []).filter((c) => c !== 'الكل').slice(0, 6);
  const row = products.slice(0, mobile ? 4 : 4);
  const searchInner = (
    <>
      <Search className="h-5 w-5 shrink-0 opacity-50" aria-hidden="true" />
      <span className="flex-1 truncate text-start text-sm font-bold opacity-50">
        {ctx.lang === 'en' ? 'Search products…' : 'ابحث عن منتج…'}
      </span>
      <span
        className="shrink-0 rounded-full px-4 py-1.5 text-xs font-black text-white"
        style={{ backgroundColor: props.accent }}
      >
        {ctx.lang === 'en' ? 'Search' : 'بحث'}
      </span>
    </>
  );
  return (
    <div
      className={`flex flex-1 flex-col gap-4 bg-[#F6F7F9] text-[#141517] ${
        mobile ? 'p-4' : 'p-4 md:p-6'
      }`}
    >
      {props.onSearch && !props.isCover ? (
        <form
          className="flex shrink-0 items-center gap-3 rounded-full border border-black/10 bg-white px-5 py-2.5 shadow-sm"
          onSubmit={(e) => {
            e.preventDefault();
            props.onSearch?.(query.trim());
          }}
        >
          <Search className="h-5 w-5 shrink-0 opacity-50" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={ctx.lang === 'en' ? 'Search products…' : 'ابحث عن منتج…'}
            aria-label={ctx.lang === 'en' ? 'Search products' : 'ابحث عن منتج'}
            className="min-w-0 flex-1 bg-transparent text-sm font-bold outline-none placeholder:opacity-50"
          />
          <button
            type="submit"
            className="shrink-0 rounded-full px-4 py-1.5 text-xs font-black text-white"
            style={{ backgroundColor: props.accent }}
          >
            {ctx.lang === 'en' ? 'Search' : 'بحث'}
          </button>
        </form>
      ) : (
        <div
          aria-hidden="true"
          className="flex shrink-0 items-center gap-3 rounded-full border border-black/10 bg-white px-5 py-3 shadow-sm"
        >
          {searchInner}
        </div>
      )}
      {chips.length > 0 && (
        <div className="flex shrink-0 gap-2 overflow-hidden">
          {chips.map((chip, i) =>
            props.onCategory && !props.isCover ? (
              <button
                key={chip}
                type="button"
                onClick={() => props.onCategory?.(chip)}
                className="shrink-0 rounded-full border px-4 py-1.5 text-xs font-black whitespace-nowrap"
                style={
                  i === 0
                    ? { backgroundColor: props.accent, borderColor: props.accent, color: '#FFFFFF' }
                    : { backgroundColor: '#FFFFFF', borderColor: 'rgba(0,0,0,0.12)' }
                }
              >
                {chip}
              </button>
            ) : (
              <span
                key={chip}
                aria-hidden="true"
                className="shrink-0 rounded-full border px-4 py-1.5 text-xs font-black whitespace-nowrap"
                style={
                  i === 0
                    ? { backgroundColor: props.accent, borderColor: props.accent, color: '#FFFFFF' }
                    : { backgroundColor: '#FFFFFF', borderColor: 'rgba(0,0,0,0.12)' }
                }
              >
                {chip}
              </span>
            ),
          )}
        </div>
      )}
      <div
        className={`relative shrink-0 overflow-hidden rounded-3xl ${
          mobile ? 'h-44' : 'h-48 md:h-[300px]'
        }`}
      >
        <Img
          ctx={ctx}
          src={props.heroImage}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/20 to-transparent"
        />
        <div className="relative z-10 flex h-full flex-col items-start justify-end gap-2 p-6 text-white">
          <Eyebrow ctx={ctx} className="text-white/85" />
          <Headline ctx={ctx} className={`max-w-2xl text-3xl leading-[1.15] md:text-4xl ${HEADLINE_SHADOW}`} />
          <Cta ctx={ctx} className="text-white" style={{ backgroundColor: props.accent }} />
        </div>
      </div>
      {row.length > 0 && (
        <div
          className={`grid min-h-0 flex-1 gap-3 md:gap-4 ${
            mobile ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-4'
          }`}
        >
          {row.map((p, i) => (
            <div
              key={i}
              className="flex min-h-0 flex-col gap-1.5 rounded-2xl border border-black/[0.06] bg-white p-3"
            >
              <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl">
                <Img
                  ctx={ctx}
                  src={p.imageUrl}
                  kind="product"
                  className="absolute inset-0 h-full w-full object-cover"
                />
              </div>
              <p className="line-clamp-1 shrink-0 text-sm font-black">{p.name}</p>
              <p className="shrink-0 text-sm font-black tabular-nums" style={{ color: props.accent }}>
                {formatPrice(p.price, ctx.lang)}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Root
// ---------------------------------------------------------------------------

export const FullBleedHeroSystem: React.FC<FullBleedHeroSystemProps> = (props) => {
  const lang = props.lang ?? 'ar';
  const layout: HeroLayoutMode =
    props.layout ??
    (props.surface === 'live'
      ? 'responsive'
      : props.surface === 'desktop-cover'
        ? 'desktop'
        : 'mobile');
  const products: HeroProductLite[] =
    props.products ??
    (props.featuredName
      ? [
          {
            name: props.featuredName,
            price: props.featuredPrice ?? 0,
            imageUrl: props.heroImage,
          },
        ]
      : []);
  const ctx: Ctx = {
    props,
    layout,
    lang,
    copy: resolveCopy(props, lang),
    products,
    featured: products[0],
  };
  // Cover canvases are fixed-height (1280x800 / 390x844): hero fills.
  // Forced-layout live surfaces (Studio phone/desktop frames, demo
  // modal) keep the live contract: ~88vh desktop, auto stacked mobile.
  const heightCls = props.isCover
    ? 'h-full min-h-0 flex-1'
    : layout === 'desktop'
      ? 'min-h-[88vh]'
      : layout === 'mobile'
        ? props.variant === 'fullbleed-cinema-studio'
          ? 'min-h-[78vh]'
          : ''
        : props.variant === 'fullbleed-cinema-studio'
          ? 'min-h-[78vh] md:min-h-[88vh]'
          : 'md:min-h-[88vh]';
  return (
    <section
      data-fullbleed-hero={props.variant}
      data-hero-surface={props.surface}
      data-hero-layout={layout}
      dir={lang === 'en' ? 'ltr' : 'rtl'}
      className={`group/hero relative flex w-full flex-col overflow-hidden ${heightCls} ${
        props.className ?? ''
      }`}
    >
      {props.variant === 'fullbleed-cinema-studio' && <CinemaStudio ctx={ctx} />}
      {props.variant === 'editorial-50-50-split' && <EditorialSplit ctx={ctx} />}
      {props.variant === 'apple-bento-grid' && <BentoGrid ctx={ctx} />}
      {props.variant === 'minimal-lookbook-trio' && <LookbookTrio ctx={ctx} />}
      {props.variant === 'organic-archway-split' && <ArchwaySplit ctx={ctx} />}
      {props.variant === 'street-vault-spotlight' && <StreetVault ctx={ctx} />}
      {props.variant === 'swiss-arch-grid' && <SwissArchGrid ctx={ctx} />}
      {props.variant === 'hyper-mart-pro' && <HyperMart ctx={ctx} />}
      {!props.hideHeader && props.variant === 'fullbleed-cinema-studio' && (
        <FloatingHeader ctx={ctx} />
      )}
    </section>
  );
};

export default FullBleedHeroSystem;
