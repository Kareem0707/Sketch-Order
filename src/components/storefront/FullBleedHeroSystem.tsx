// FullBleedHeroSystem — 10 hero architectures, prop-driven trees.
//
// ROOT RULE: no viewport-breakpoint structural classes anywhere in this
// file. viewportMode decides the tree. 'responsive' (live store /
// preview modal / studio phone frame) measures the CONTAINER width
// with ResizeObserver — a 390px phone frame inside a 1440px desktop
// window renders the genuine mobile tree, never a crushed desktop
// split. Covers force the tree explicitly.
import React, { useEffect, useRef, useState } from 'react';
import { ShoppingBag } from 'lucide-react';
import type { HeroArchetypeId, HeroPolarity } from '../../lib/heroArchetypes';
import {
  displayFontForTemplate,
  displayFontStack,
  type DisplayFont,
} from '../../config/industry-architectures';
import type { TextHighlightRule } from '../../types';
import { getOptimizedImageAttrs, type ImageSlot } from '../../utils/smart-image';
import { BrandLogoMark } from './BrandLogoMark';
import { StyledRichHeadline } from './StyledRichHeadline';
import { AutoFitText } from './AutoFitText';
import { observeCoverResize } from './coverObservers';

export type FullBleedHeroSurface = 'live' | 'desktop-cover' | 'mobile-cover';
export type HeroLayoutMode = 'desktop' | 'mobile' | 'responsive';
export type HeroViewportMode = HeroLayoutMode;

export interface HeroProductLite {
  name: string;
  price: number;
  imageUrl: string;
  originalPrice?: number;
  category?: string;
}

export interface FullBleedHeroSystemProps {
  name: string;
  logoUrl?: string | null;
  showStoreName?: boolean;
  slug: string;
  niche?: string;
  heroImage: string;
  accent: string;
  headline?: string;
  tagline?: string;
  subtitle?: string;
  featuredName?: string;
  featuredPrice?: number;
  products?: HeroProductLite[];
  categories?: string[];
  variant: HeroArchetypeId;
  surface: FullBleedHeroSurface;
  viewportMode?: HeroViewportMode;
  layout?: HeroLayoutMode;
  lang?: 'ar' | 'en';
  highlights?: TextHighlightRule[];
  ctaLabel?: string;
  onCta?: () => void;
  onSearch?: (query: string) => void;
  onCategory?: (category: string) => void;
  className?: string;
  hideHeader?: boolean;
  isCover?: boolean;
  /** Solved catalog polarity; defaults per architecture. */
  polarity?: HeroPolarity;
  /** Arabic display font personality; defaults by niche. */
  displayFont?: DisplayFont;
  /** Off-niche Brand Preview adaptation: slug-native copy and
   *  category labels must never leak over the merchant niche. */
  nicheAdapted?: boolean;
}

const SHADOW = '[text-shadow:0_2px_16px_rgba(0,0,0,0.38)]';
const GOLD = '#C6A15B';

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
    sizes: kind === 'hero' ? (mode === 'mobile' ? '390px' : '1280px') : mode === 'mobile' ? '195px' : '400px',
  };
}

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
  if (lang !== 'ar' || props.nicheAdapted) return generic;
  if (slugIs(props, 'naseem')) {
    return { eyebrow: 'عطور شرقية فاخرة', headline: 'عطر يمشي معاك في كل مكان', subtitle: props.subtitle ?? 'عود وعنبر وفانيليا — ثبات طويل وتركيبات مميزة.', cta: 'اكتشف العطور' };
  }
  if (slugIs(props, 'codebase')) {
    return { eyebrow: 'أدوات مبرمجين', headline: 'سيت أب برمجة على مستوى عالمي', subtitle: props.subtitle ?? 'كيبوردات ميكانيكية وهبات وستاندات — أدوات مكتب للمبرمجين.', cta: 'تسوق الأدوات' };
  }
  if (slugIs(props, 'sitra')) {
    return { eyebrow: props.tagline, headline: 'أناقة يومية — على ذوقك', subtitle: 'عبايات وفساتين بخامات فاخرة وقصّات عصرية', cta: 'تسوق الكولكشن' };
  }
  if (slugIs(props, 'nabta')) {
    return { eyebrow: 'نباتات طبيعية', headline: 'هات الطبيعة لبيتك', subtitle: 'نباتات داخلية وخارجية مختارة بعناية مع دليل عناية واضح', cta: 'تسوق النباتات' };
  }
  if (slugIs(props, 'kicks')) {
    return { eyebrow: props.tagline, headline: 'سنيكرز بستايل الشارع', subtitle: props.subtitle ?? 'نعل خفيف ومقاسات فورية — الدفع عند الاستلام.', cta: 'تسوق الإصدارات' };
  }
  return generic;
}

// Polarity surfaces: bg + ink per solved polarity.
const SURFACE: Record<HeroPolarity, { bg: string; ink: string; sub: string; card: string }> = {
  dark: { bg: '#0B0D10', ink: '#FFFFFF', sub: 'rgba(255,255,255,0.72)', card: 'rgba(255,255,255,0.07)' },
  rich: { bg: '#1F140E', ink: '#FFF7EA', sub: 'rgba(255,247,234,0.75)', card: 'rgba(255,247,234,0.09)' },
  warm: { bg: '#F4EFE6', ink: '#1D1A14', sub: 'rgba(29,26,20,0.68)', card: '#FFFFFF' },
  light: { bg: '#FFFFFF', ink: '#141517', sub: 'rgba(20,21,23,0.64)', card: '#F4F4F5' },
};
const RICH_BG = ['#102820', '#3A0E16', '#0D1B2A', '#7C2D12', '#1F140E', '#102229'];

function hashOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 37 + id.charCodeAt(i)) >>> 0;
  return h;
}

interface Ctx {
  props: FullBleedHeroSystemProps;
  mode: 'mobile' | 'desktop';
  lang: 'ar' | 'en';
  copy: HeroCopy;
  products: HeroProductLite[];
  featured?: HeroProductLite;
  polarity: HeroPolarity;
  font: DisplayFont;
  fontStack: string;
  surf: (typeof SURFACE)[HeroPolarity];
  richBg: string;
}

function formatPrice(price: number, lang: 'ar' | 'en'): string {
  return `${price.toLocaleString('en-US')} ${lang === 'en' ? 'EGP' : 'ج.م'}`;
}

function cellImages(ctx: Ctx, count: number): string[] {
  const imgs = [ctx.props.heroImage, ...ctx.products.map((p) => p.imageUrl)].filter(Boolean);
  while (imgs.length < count) imgs.push(ctx.props.heroImage);
  return imgs.slice(0, count);
}

const Cta: React.FC<{ ctx: Ctx; label?: string; className?: string; style?: React.CSSProperties }> = ({
  ctx, label, className = '', style,
}) => {
  const raw = label ?? ctx.copy.cta;
  const text = /[←→]\s*$/.test(raw) ? raw : `${raw} ${ctx.lang === 'en' ? '→' : '←'}`;
  const classes = `inline-flex min-w-0 shrink-0 items-center justify-center gap-1 rounded-full font-black whitespace-nowrap ${ctx.mode === 'mobile' ? 'h-[46px] px-6 text-sm' : 'h-[52px] px-7 text-[15px]'}` + ` transition-transform duration-300 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:transform-none ${className}`;
  if (ctx.props.onCta && !ctx.props.isCover) {
    return <button type="button" data-hero-cta onClick={ctx.props.onCta} className={classes} style={style}>{text}</button>;
  }
  return <span aria-hidden="true" data-hero-cta className={classes} style={style}>{text}</span>;
};

const Chip: React.FC<{ ctx: Ctx; label: string; className?: string; style?: React.CSSProperties }> = ({
  ctx, label, className = '', style,
}) => {
  const classes = `shrink-0 rounded-full border px-4 py-1.5 text-xs font-black whitespace-nowrap ${className}`;
  if (ctx.props.onCategory && !ctx.props.isCover) {
    return (
      <button type="button" onClick={() => ctx.props.onCategory?.(label)} className={classes} style={style}>
        {label}
      </button>
    );
  }
  return <span aria-hidden="true" className={classes} style={style}>{label}</span>;
};

const Headline: React.FC<{ ctx: Ctx; className?: string; style?: React.CSSProperties }> = ({ ctx, className = '', style }) => (
  /* AutoFit: ceiling = the variant's class size (29-64px), shrink
     only when the merchant headline wraps past 3 lines or a word
     overflows — long store-name headlines no longer clip.
     Semantics (2026-12-23 proportions): the hero headline IS the
     page h1 on every live surface (demo / preview / bought store —
     no other h1 renders there; the store-gate page is separate).
     Covers keep h2: they are aria-hidden/inert miniatures inside
     gallery pages that must not sprout dozens of h1s, and the
     scaled canvas stays byte-identical. hardFloor + mode floor
     (40 desktop / 26 mobile) make the old soft-floor collapse
     (3-15px headlines in squeezed containers) impossible live:
     a long headline wraps at a readable size instead. Inside
     covers hardFloor is suspended by AutoFitStaticContext and the
     soft search result is floor-independent, so covers fit
     exactly as before. */
  <AutoFitText
    as={ctx.props.isCover ? 'h2' : 'h1'}
    maxLines={3}
    minPx={ctx.mode === 'mobile' ? 26 : 40}
    hardFloor={!ctx.props.isCover}
    data-hero-headline
    data-display-font={ctx.font}
    // w-full: a fit-content headline (mx-auto max-w-[820px] in a
    // flex column) gives AutoFit an avail width equal to its own
    // text width, so the 4px safety margin failed at every size
    // and the search shrank to the floor (Sitra 48 -> 40px).
    // Definite width (capped by each variant's max-w) is the real
    // container the headline must fit.
    className={`w-full min-w-0 font-black text-balance ${className}`}
    style={{ fontFamily: ctx.fontStack, ...style }}
  >
    <StyledRichHeadline text={ctx.copy.headline} rules={ctx.props.highlights} />
  </AutoFitText>
);

const Eyebrow: React.FC<{ ctx: Ctx; className?: string; style?: React.CSSProperties }> = ({ ctx, className = '', style }) =>
  ctx.copy.eyebrow ? (
    <p className={`${ctx.mode === 'mobile' ? 'text-xs' : 'text-[13px]'} font-black tracking-[0.18em] break-words ${className}`} style={style}>{ctx.copy.eyebrow}</p>
  ) : null;

const Subtitle: React.FC<{ ctx: Ctx; className?: string; style?: React.CSSProperties }> = ({ ctx, className = '', style }) =>
  ctx.copy.subtitle ? (
    <p data-hero-subtitle className={`line-clamp-2 min-w-0 ${ctx.mode === 'mobile' ? 'text-sm' : 'text-[17px]'} leading-relaxed font-bold break-words ${className}`} style={style}>
      {ctx.copy.subtitle}
    </p>
  ) : null;

const Img: React.FC<{ ctx: Ctx; src: string; kind?: 'hero' | 'product'; className?: string; style?: React.CSSProperties }> = ({
  ctx, src, kind = 'hero', className = '', style,
}) => (
  <img
    {...imageAttrs(src, ctx.props.surface, ctx.mode, kind)}
    alt=""
    draggable={false}
    loading={ctx.props.isCover ? 'lazy' : undefined}
    className={`${className} ${ctx.props.isCover && kind === 'hero' ? 'antialiased [image-rendering:-webkit-optimize-contrast]' : ''}`}
    style={style}
  />
);

const FloatingHeader: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const { props, lang, mode } = ctx;
  const links = lang === 'en' ? ['Home', 'Products', 'Offers'] : ['الرئيسية', 'المنتجات', 'العروض'];
  return (
    <header
      data-hero-header="floating"
      className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 py-5 text-white ${mode === 'desktop' ? 'sf-stage-pad' : 'px-4'}`}
    >
      <span className="flex min-w-0 items-center gap-2">
        <BrandLogoMark templateSlug={props.slug} niche={props.niche} storeName={props.name} customLogoUrl={props.logoUrl} size={34} color="#FFFFFF" background={props.accent} surfaceColor="#101014" />
        {!(props.logoUrl && props.showStoreName === false) && (
          <span dir="auto" className={`truncate text-lg font-black tracking-tight ${SHADOW}`}>
            {props.name}
            <span aria-hidden="true" style={{ color: props.accent }}>.</span>
          </span>
        )}
      </span>
      {mode === 'desktop' && (
        <nav aria-hidden="true" className={`flex items-center gap-5 text-sm font-bold ${SHADOW}`}>
          {links.map((link) => (
            <span key={link} className="opacity-90">{link}</span>
          ))}
        </nav>
      )}
      <span className="relative flex shrink-0 items-center justify-center rounded-full border border-white/35 bg-black/25 p-2">
        <ShoppingBag className="h-5 w-5" aria-hidden="true" />
        <span aria-hidden="true" className="absolute -top-0.5 -end-0.5 h-2 w-2 rounded-full border border-black/30" style={{ backgroundColor: props.accent }} />
      </span>
    </header>
  );
};

// 1 — fullbleed-cinema-center
const Cinema: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-[#080808]">
      <Img ctx={ctx} src={ctx.props.heroImage} className="absolute inset-0 h-full w-full object-cover object-center" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(72%_62%_at_50%_50%,rgba(0,0,0,0.55),rgba(0,0,0,0.18)_70%,rgba(0,0,0,0.6))]" />
      {/* Desktop content column is a real max-w-[1380px] box
          (geometry-identical to sf-stage-pad: 1380 stage + 32px
          rhythm; inert on the 1280 cover canvas), not padding on a
          full-bleed box — the inner hero container is explicit. */}
      <div className={`relative z-10 mx-auto flex w-full flex-1 flex-col items-center justify-center text-center text-white ${m ? 'px-4 py-16' : 'max-w-[1380px] px-8 py-24'}`}>
        <Eyebrow ctx={ctx} style={{ color: GOLD }} />
        <Headline ctx={ctx} className={`${SHADOW} mt-3 ${m ? 'text-[30px] leading-[1.2]' : 'text-[56px] leading-[1.08]'}`} />
        <Subtitle ctx={ctx} className={`mt-3 max-w-[560px] text-white/80 ${SHADOW}`} />
        <Cta ctx={ctx} className="mt-6 text-white" style={{ backgroundColor: ctx.props.accent }} />
        {m && (
          <div className="mt-6 flex max-w-full gap-2 overflow-x-auto pb-1">
            {(ctx.props.categories?.slice(0, 3) ?? ['الكل', 'المميز', 'الكلاسيك']).map((c) => (
              <Chip key={c} ctx={ctx} label={c} className="border-white/35 bg-black/35 text-white" />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// 2 — focal-centered-layered (Nabta art direction; no orphan price pill)
const Focal: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const dark = ctx.polarity === 'dark' || ctx.polarity === 'rich';
  const bg = ctx.polarity === 'rich' ? ctx.richBg : ctx.polarity === 'warm' ? '#EEF2E9' : ctx.surf.bg;
  const ink = dark ? '#FFFFFF' : '#102419';
  const sub = dark ? 'rgba(255,255,255,0.78)' : 'rgba(16,36,25,0.7)';
  if (m) {
    return (
      <div className="relative flex min-h-[560px] flex-1 flex-col justify-between overflow-hidden px-5 pt-7 pb-6" style={{ backgroundColor: bg, color: ink }}>
        <div className="flex min-w-0 flex-col items-center text-center">
          <Eyebrow ctx={ctx} style={{ color: dark ? GOLD : '#2F5D3A' }} />
          <div className="relative mt-4 w-[88%] max-w-[320px] overflow-hidden rounded-t-[180px] rounded-b-[20px]">
            <Img ctx={ctx} src={ctx.props.heroImage} className="aspect-square w-full object-cover object-center" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(16,36,25,0.28),transparent_45%)]" />
          </div>
          <Headline ctx={ctx} className="mt-5 w-full max-w-full px-4 text-[30px] leading-[1.2]" style={{ color: ink }} />
          <Subtitle ctx={ctx} className="mt-2 px-4 text-sm" style={{ color: sub }} />
        </div>
        <div className="mt-5 flex w-full min-w-0 flex-col items-center gap-3">
          <Cta ctx={ctx} className="w-full text-white" style={{ backgroundColor: dark ? ctx.props.accent : '#1E4630' }} />
          <div className="flex w-full items-center justify-between gap-2 text-[11px] font-black" style={{ color: sub }}>
            <span>إضاءة طبيعية</span><span aria-hidden="true">•</span>
            <span>توصيل آمن</span><span aria-hidden="true">•</span>
            <span>دليل عناية</span>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden py-16 text-center" style={{ backgroundColor: bg, color: ink }}>
      {/* Explicit 1380 content column (see Cinema note). */}
      <div className="mx-auto flex w-full max-w-[1380px] flex-col items-center px-8">
      <Eyebrow ctx={ctx} style={{ color: dark ? GOLD : '#2F5D3A' }} />
      <div className="relative mt-6 w-[min(520px,60%)] overflow-hidden rounded-t-[999px] rounded-b-[24px]">
        <Img ctx={ctx} src={ctx.props.heroImage} className="aspect-[4/3] w-full object-cover object-center" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(16,36,25,0.3),transparent_50%)]" />
      </div>
      <Headline ctx={ctx} className="mt-7 max-w-[760px] text-[48px] leading-[1.15]" style={{ color: ink }} />
      <Subtitle ctx={ctx} className="mt-3 max-w-[560px]" style={{ color: sub }} />
      <Cta ctx={ctx} className="mt-6 text-white" style={{ backgroundColor: dark ? ctx.props.accent : '#1E4630' }} />
      <div className="mt-6 flex items-center gap-3 text-xs font-black" style={{ color: sub }}>
        <span>إضاءة طبيعية</span><span aria-hidden="true">•</span><span>توصيل آمن</span><span aria-hidden="true">•</span><span>دليل عناية</span>
      </div>
      </div>
    </div>
  );
};

// 3 — bold-colorblock-editorial (Naseem espresso/gold; Sanaa/Mada crafts)
const Colorblock: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const bg = ctx.polarity === 'dark' ? '#14100C' : ctx.richBg;
  if (m) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden px-4 pt-7 pb-6 text-[#FFF7EA]" style={{ backgroundColor: bg }}>
        <Eyebrow ctx={ctx} style={{ color: GOLD }} />
        <Headline ctx={ctx} className="mt-3 w-full max-w-full text-[30px] leading-[1.2]" />
        <Subtitle ctx={ctx} className="mt-2 text-sm text-[#FFF7EA]/75" />
        <div className="mt-5 w-full overflow-hidden rounded-t-[160px] rounded-b-[20px] border border-white/15">
          <Img ctx={ctx} src={ctx.props.heroImage} className="aspect-[4/3] w-full object-cover object-center" />
        </div>
        <Cta ctx={ctx} className="mt-5 w-full rounded-[2px] border bg-transparent tracking-[0.12em]" style={{ borderColor: GOLD, color: GOLD }} />
      </div>
    );
  }
  return (
    <div className="grid flex-1 grid-cols-12 overflow-hidden text-[#FFF7EA]" style={{ backgroundColor: bg }}>
      <div className="col-span-6 flex min-w-0 flex-col justify-center sf-stage-pad-start py-16">
        <Eyebrow ctx={ctx} style={{ color: GOLD }} />
        <Headline ctx={ctx} className="mt-4 text-[50px] leading-[1.15]" />
        <Subtitle ctx={ctx} className="mt-4 max-w-[480px] text-[#FFF7EA]/75" />
        <div className="mt-8">
          <Cta ctx={ctx} className="rounded-[2px] border bg-transparent px-8 tracking-[0.12em]" style={{ borderColor: GOLD, color: GOLD }} />
        </div>
      </div>
      <div className="relative col-span-6 min-w-0 overflow-hidden">
        <Img ctx={ctx} src={ctx.props.heroImage} className="absolute inset-0 h-full w-full object-cover object-center" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: `linear-gradient(to left, transparent 55%, ${bg})` }} />
      </div>
    </div>
  );
};

// 4 — dark-bento-tech-grid (Codebase stacked mobile, zero overflow)
const Bento: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const imgs = cellImages(ctx, 3);
  if (m) {
    return (
      <div className="flex flex-1 flex-col gap-3 overflow-hidden bg-[#0B1016] px-4 pt-4 pb-6 text-white">
        <div className="relative w-full overflow-hidden rounded-2xl border border-white/[0.08]">
          <Img ctx={ctx} src={imgs[0]} className="aspect-[16/10] w-full object-cover object-center" />
          <span className="absolute top-3 start-3 rounded-full bg-black/55 px-3 py-1 text-[11px] font-black text-emerald-300">
            {ctx.copy.eyebrow ?? 'تقنية'}
          </span>
        </div>
        <div className="w-full min-w-0 rounded-2xl border border-white/[0.08] bg-[#121A24] p-4">
          <Headline ctx={ctx} className="w-full max-w-full text-[29px] leading-[1.2]" />
          <Subtitle ctx={ctx} className="mt-2 text-sm text-white/65" />
          <Cta ctx={ctx} className="mt-4 w-full text-white" style={{ backgroundColor: ctx.props.accent }} />
        </div>
        {ctx.featured && (
          <div className="flex w-full min-w-0 items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#121A24] px-4 py-3">
            <span className="min-w-0 truncate text-sm font-black">{ctx.featured.name}</span>
            <span className="shrink-0 text-sm font-black text-emerald-300">{formatPrice(ctx.featured.price, ctx.lang)}</span>
            <span className="shrink-0 rounded-full px-3 py-1 text-xs font-black text-white" style={{ backgroundColor: ctx.props.accent }}>+ أضف</span>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="grid flex-1 grid-cols-12 gap-4 overflow-hidden bg-[#0B1016] sf-stage-pad py-6 text-white">
      <div className="col-span-7 flex min-w-0 flex-col justify-center rounded-3xl border border-white/[0.08] bg-[#121A24] px-12 py-14">
        <Eyebrow ctx={ctx} className="text-emerald-300" />
        <Headline ctx={ctx} className="mt-4 text-[48px] leading-[1.15]" />
        <Subtitle ctx={ctx} className="mt-4 max-w-[520px] text-white/65" />
        <div className="mt-8">
          <Cta ctx={ctx} className="text-white" style={{ backgroundColor: ctx.props.accent }} />
        </div>
      </div>
      <div className="col-span-5 flex min-w-0 flex-col gap-4">
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-3xl border border-white/[0.08]">
          <Img ctx={ctx} src={imgs[0]} className="absolute inset-0 h-full w-full object-cover object-center" />
        </div>
        {ctx.featured && (
          <div className="flex items-center gap-4 rounded-3xl border border-white/[0.08] bg-[#121A24] p-4">
            <Img ctx={ctx} src={ctx.featured.imageUrl} kind="product" className="h-16 w-16 shrink-0 rounded-2xl object-cover" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-black">{ctx.featured.name}</span>
              <span className="block text-sm font-black text-emerald-300">{formatPrice(ctx.featured.price, ctx.lang)}</span>
            </span>
            <span className="shrink-0 rounded-full px-4 py-2 text-xs font-black text-white" style={{ backgroundColor: ctx.props.accent }}>+ أضف</span>
          </div>
        )}
      </div>
    </div>
  );
};

// 5 — monolith-minimal-pedestal (Aura / ChilsoJewelers)
const Monolith: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const warm = ctx.polarity === 'warm';
  const bg = warm ? '#EAE4DC' : '#09090B';
  const ink = warm ? '#1A1816' : '#FFFFFF';
  return (
    <div className={`relative flex flex-1 flex-col items-center justify-center overflow-hidden text-center ${m ? 'px-4 py-10' : 'px-12 py-16'}`} style={{ backgroundColor: bg, color: ink }}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-3 border" style={{ borderColor: warm ? 'rgba(26,24,22,0.18)' : 'rgba(198,161,91,0.45)' }} />
      {/* Explicit 1380 content column (see Cinema note); children
          are max-w capped + centered, so geometry is unchanged. */}
      <div className="relative mx-auto flex w-full max-w-[1380px] flex-col items-center">
      <Eyebrow ctx={ctx} className="relative tracking-[0.3em]" style={{ color: GOLD }} />
      <div className={`relative mt-5 overflow-hidden ${m ? 'w-[72%] max-w-[280px]' : 'w-[min(420px,42%)]'}`}>
        <Img ctx={ctx} src={ctx.props.heroImage} className="aspect-[4/5] w-full object-cover object-center" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(70% 60% at 50% 45%, transparent 55%, ${bg} 100%)` }} />
      </div>
      <Headline ctx={ctx} className={`relative mt-6 max-w-[720px] tracking-[0.04em] ${m ? 'w-full px-4 text-[29px] leading-[1.2]' : 'text-[48px] leading-[1.12]'}`} />
      <Subtitle ctx={ctx} className="relative mt-3 max-w-[520px]" style={{ color: warm ? 'rgba(26,24,22,0.66)' : 'rgba(255,255,255,0.68)' }} />
      <Cta ctx={ctx} className="relative mt-6 rounded-[2px] border bg-transparent px-8 tracking-[0.16em]" style={{ borderColor: GOLD, color: warm ? '#8A6A2F' : GOLD }} />
      </div>
    </div>
  );
};

// 6 — swiss-editorial-magazine (Booksaw / EditorialFashion)
const Swiss: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const warm = ctx.polarity === 'warm';
  const bg = warm ? '#F7F3EB' : '#FFFFFF';
  const imgs = cellImages(ctx, 3);
  if (m) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden px-4 pt-5 pb-6 text-[#141517]" style={{ backgroundColor: bg }}>
        <div className="flex items-center justify-between border-y-2 border-[#141517] py-2 text-[11px] font-black tracking-[0.14em]">
          <span>العدد 2026</span><span>{ctx.copy.eyebrow ?? 'مختارات تحريرية'}</span><span>01</span>
        </div>
        <Headline ctx={ctx} className="mt-4 w-full max-w-full text-[29px] leading-[1.2]" />
        <Subtitle ctx={ctx} className="mt-2 text-sm text-black/60" />
        <div className="relative mt-5 w-full overflow-hidden">
          <Img ctx={ctx} src={imgs[0]} className="aspect-[4/3] w-full object-cover object-center" />
          <span className="absolute top-3 start-3 bg-[#141517] px-3 py-1 text-[11px] font-black text-white">اختيار القراء</span>
        </div>
        <div className="mt-4 flex max-w-full gap-2 overflow-x-auto pb-1">
          {(ctx.props.categories?.slice(0, 4) ?? ['روايات', 'تطوير ذات', 'أطفال']).map((c) => (
            <Chip key={c} ctx={ctx} label={c} className="border-black/25 text-[#141517]" />
          ))}
        </div>
        <Cta ctx={ctx} className="mt-4 w-full rounded-[2px] bg-[#141517] text-white" />
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col overflow-hidden sf-stage-pad py-10 text-[#141517]" style={{ backgroundColor: bg }}>
      <div className="flex items-center justify-between border-y-2 border-[#141517] py-3 text-xs font-black tracking-[0.18em]">
        <span>العدد 2026</span><span>{ctx.copy.eyebrow ?? 'مختارات تحريرية'}</span><span>01 / 2026</span>
      </div>
      <div className="mt-8 grid flex-1 grid-cols-12 gap-6">
        <div className="col-span-5 flex min-w-0 flex-col justify-center">
          <Headline ctx={ctx} className="text-[50px] leading-[1.12]" />
          <Subtitle ctx={ctx} className="mt-4 text-black/60" />
          <div className="mt-7">
            <Cta ctx={ctx} className="rounded-[2px] bg-[#141517] text-white" />
          </div>
        </div>
        <div className="col-span-7 grid min-w-0 grid-cols-3 gap-4">
          {imgs.map((src, i) => (
            <div key={i} className={`relative min-w-0 overflow-hidden ${i === 1 ? 'mt-10' : ''}`}>
              <Img ctx={ctx} src={src} kind={i === 0 ? 'hero' : 'product'} className="aspect-[3/4] w-full object-cover object-center" />
              {i === 0 && <span className="absolute top-3 start-3 bg-[#141517] px-3 py-1 text-[11px] font-black text-white">كتاب الأسبوع</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// 7 — runway-3-panel-lookbook (Sitra; fashion only, cap 12)
const Runway: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const bg = ctx.polarity === 'light' ? '#FFFFFF' : '#FAF7F2';
  const imgs = cellImages(ctx, 3);
  if (m) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden px-4 pt-6 pb-6 text-center text-[#1A1816]" style={{ backgroundColor: bg }}>
        <Eyebrow ctx={ctx} className="text-black/50" />
        <Headline ctx={ctx} className="mt-2 w-full max-w-full px-4 text-[29px] leading-[1.2]" />
        <Subtitle ctx={ctx} className="mt-2 text-sm text-black/60" />
        <div className="mt-5 flex w-full snap-x gap-3 overflow-x-auto pb-2">
          {imgs.map((src, i) => (
            <div key={i} className="w-[72%] shrink-0 snap-center overflow-hidden rounded-[4px]">
              <Img ctx={ctx} src={src} kind={i === 0 ? 'hero' : 'product'} className="aspect-[4/5] w-full object-cover object-center" />
            </div>
          ))}
        </div>
        <Cta ctx={ctx} className="mt-4 w-full bg-[#1A1816] text-white" />
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col overflow-hidden py-10 text-center text-[#1A1816]" style={{ backgroundColor: bg }}>
      {/* Explicit 1380 content column (see Cinema note). */}
      <div className="mx-auto flex min-h-0 w-full max-w-[1380px] flex-1 flex-col px-8">
      <Eyebrow ctx={ctx} className="text-black/50" />
      <Headline ctx={ctx} className="mx-auto mt-2 max-w-[820px] text-[48px] leading-[1.12]" />
      <Subtitle ctx={ctx} className="mx-auto mt-2 max-w-[560px] text-black/60" />
      <div className="mt-6">
        <Cta ctx={ctx} className="bg-[#1A1816] text-white" />
      </div>
      <div className="mt-8 grid min-h-0 flex-1 grid-cols-3 gap-4">
        {imgs.map((src, i) => (
          <div key={i} className="relative min-w-0 overflow-hidden rounded-[4px]">
            <Img ctx={ctx} src={src} kind={i === 0 ? 'hero' : 'product'} className="absolute inset-0 h-full w-full object-cover object-center" />
          </div>
        ))}
      </div>
      </div>
    </div>
  );
};

// 8 — street-poster-brutalist (Kicks / Aviator)
const Street: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const ticker = 'DROP #04 • LIMITED EDITION • #033 / 100 • ';
  if (m) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden bg-[#111215] pb-6 text-white">
        <div className="overflow-hidden bg-[#F97316] py-2 text-[11px] font-black tracking-[0.14em] text-black">
          <span className="block truncate px-4">{ticker.repeat(2)}</span>
        </div>
        <div className="px-4 pt-4">
          <div className="relative w-full overflow-hidden rounded-[4px] border-2 border-white/80">
            <Img ctx={ctx} src={ctx.props.heroImage} className="aspect-[4/3] w-full object-cover object-center" />
            <span className="absolute bottom-3 end-3 rounded-full bg-black/70 px-3 py-1 text-[11px] font-black">#033 / 100</span>
          </div>
          <Headline ctx={ctx} className="mt-4 w-full max-w-full text-[30px] leading-[1.2]" />
          <Subtitle ctx={ctx} className="mt-2 text-sm text-white/70" />
          <Cta ctx={ctx} className="mt-4 w-full rounded-[2px] bg-[#F97316] text-black" />
        </div>
      </div>
    );
  }
  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-[#111215] text-white">
      <Img ctx={ctx} src={ctx.props.heroImage} className="absolute inset-0 h-full w-full object-cover object-center" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(10,10,12,0.92),rgba(10,10,12,0.25)_55%,rgba(10,10,12,0.35))]" />
      <div className="relative z-10 overflow-hidden bg-[#F97316] py-2 text-xs font-black tracking-[0.16em] text-black">
        <span className="block truncate px-6">{ticker.repeat(4)}</span>
      </div>
      {/* Explicit 1380 content column (see Cinema note). */}
      <div className="relative z-10 mx-auto mt-auto w-full max-w-[1380px] px-8 pb-12">
        <span className="text-xs font-black tracking-[0.2em] text-[#F97316]">SEASON 04 / 2026</span>
        <Headline ctx={ctx} className={`${SHADOW} mt-2 max-w-[900px] text-[64px] leading-[1.05]`} />
        <Subtitle ctx={ctx} className="mt-3 max-w-[560px] text-white/80" />
        <Cta ctx={ctx} className="mt-6 rounded-[2px] bg-[#F97316] px-8 text-black" />
      </div>
    </div>
  );
};

// 9 — interactive-look-checklist (Midtown / Set / Kaira; cap 12)
const Checklist: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const bg = ctx.polarity === 'rich' ? ctx.richBg : ctx.surf.bg;
  const ink = ctx.polarity === 'rich' ? '#FFF7EA' : ctx.surf.ink;
  const items = ctx.products.slice(0, 3);
  const list = (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="text-xs font-black tracking-[0.14em] opacity-60">قطع الإطلالة ({items.length || 3} قطع)</p>
      {(items.length ? items : [0, 1, 2].map((n) => ({ name: `قطعة ${n + 1}`, price: 0, imageUrl: ctx.props.heroImage }))).map((p, i) => (
        <div key={i} className="flex min-w-0 items-center gap-3 rounded-2xl px-3 py-2.5" style={{ backgroundColor: ctx.polarity === 'rich' ? 'rgba(255,247,234,0.1)' : ctx.surf.card }}>
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black text-white" style={{ backgroundColor: ctx.props.accent }}>
            {`0${i + 1}`}
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-black">{p.name}</span>
          {p.price > 0 && <span className="shrink-0 text-sm font-black">{formatPrice(p.price, ctx.lang)}</span>}
        </div>
      ))}
      <Cta ctx={ctx} label="أضف الطقم كامل" className="mt-2 w-full text-white" style={{ backgroundColor: ctx.props.accent }} />
    </div>
  );
  if (m) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden px-4 pt-5 pb-6" style={{ backgroundColor: bg, color: ink }}>
        <Eyebrow ctx={ctx} className="opacity-60" />
        <Headline ctx={ctx} className="mt-2 w-full max-w-full text-[29px] leading-[1.2]" />
        <Subtitle ctx={ctx} className="mt-2 opacity-70" />
        <div className="relative mt-4 w-full overflow-hidden rounded-[20px]">
          <Img ctx={ctx} src={ctx.props.heroImage} className="aspect-[4/3] w-full object-cover object-center" />
          {['top-[18%] start-[30%]', 'top-[48%] start-[62%]', 'top-[74%] start-[38%]'].map((pos, i) => (
            <span key={i} className={`absolute ${pos} flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-[11px] font-black text-white`}>
              {`0${i + 1}`}
            </span>
          ))}
        </div>
        <div className="mt-4">{list}</div>
      </div>
    );
  }
  return (
    <div className="grid flex-1 grid-cols-12 overflow-hidden" style={{ backgroundColor: bg, color: ink }}>
      <div className="relative col-span-7 min-w-0 overflow-hidden">
        <Img ctx={ctx} src={ctx.props.heroImage} className="absolute inset-0 h-full w-full object-cover object-center" />
        {['top-[20%] start-[32%]', 'top-[50%] start-[64%]', 'top-[76%] start-[40%]'].map((pos, i) => (
          <span key={i} className={`absolute ${pos} flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-xs font-black text-white`}>
            {`0${i + 1}`}
          </span>
        ))}
      </div>
      <div className="col-span-5 flex min-w-0 flex-col justify-center px-10 py-14">
        <Eyebrow ctx={ctx} className="opacity-60" />
        <Headline ctx={ctx} className="mt-3 text-[46px] leading-[1.12]" />
        <Subtitle ctx={ctx} className="mt-3 opacity-70" />
        <div className="mt-7">{list}</div>
      </div>
    </div>
  );
};

// 10 — dual-category-visual-split (PetWorld / ToyStore / PedalHub)
const Dual: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
  const m = ctx.mode === 'mobile';
  const bg = ctx.polarity === 'rich' ? ctx.richBg : ctx.surf.bg;
  const ink = ctx.polarity === 'rich' ? '#FFF7EA' : ctx.surf.ink;
  const imgs = cellImages(ctx, 3);
  const cats = (ctx.props.categories?.filter((c) => c && c !== 'الكل').slice(0, 2) ?? []);
  // Label-image binding: card i shows products[i] photo, so its
  // label is THAT product's category (exact garment match) —
  // never categories[i] over a different product's photo.
  const productLabels = [ctx.products[0]?.category, ctx.products[1]?.category];
  const labels =
    productLabels[0] && productLabels[1]
      ? (productLabels as string[])
      : cats.length === 2
        ? cats
        : ctx.props.nicheAdapted
          ? ['تسوق التشكيلة', 'الأكثر مبيعاً']
          : slugIs(ctx.props, 'pet')
            ? ['تسوق للقطط', 'تسوق للكلاب']
            : slugIs(ctx.props, 'toy')
              ? ['0–2 سنة', '3–5 سنوات']
              : slugIs(ctx.props, 'pedal')
                ? ['دراجات جبلية', 'دراجات طريق']
                : ['تسوق الفئة الأولى', 'تسوق الفئة الثانية'];
  const cards = (
    <div className={`flex w-full min-w-0 gap-3 ${m ? 'flex-row' : 'flex-row'}`}>
      {labels.map((label, i) => (
        <div key={label} className="relative min-w-0 flex-1 overflow-hidden rounded-[20px]">
          <Img ctx={ctx} src={imgs[i + 1] ?? imgs[0]} kind="product" className={`w-full object-cover object-center ${m ? 'aspect-[3/4]' : 'aspect-[4/5]'}`} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.72),transparent_55%)]" />
          <span className="absolute inset-x-3 bottom-3 truncate text-center text-sm font-black text-white">{label}</span>
        </div>
      ))}
    </div>
  );
  return (
    <div className={`flex flex-1 flex-col overflow-hidden text-center ${m ? 'px-4 pt-6 pb-6' : 'py-12'}`} style={{ backgroundColor: bg, color: ink }}>
      {/* Explicit 1380 content column on desktop (see Cinema
          note); mobile keeps its px-4 root, wrapper is inert. */}
      <div className={`mx-auto flex min-h-0 w-full flex-1 flex-col ${m ? '' : 'max-w-[1380px] px-8'}`}>
      <Eyebrow ctx={ctx} className="opacity-60" />
      <Headline ctx={ctx} className={`mx-auto mt-2 ${m ? 'w-full max-w-full px-4 text-[29px] leading-[1.2]' : 'max-w-[820px] text-[50px] leading-[1.12]'}`} />
      <Subtitle ctx={ctx} className="mx-auto mt-2 max-w-[560px] opacity-70" />
      <div className={`mx-auto w-full ${m ? 'mt-5' : 'mt-8 max-w-[880px] flex-1'}`}>{cards}</div>
      <div className="mt-5 flex justify-center">
        <Cta ctx={ctx} className={`text-white ${m ? 'w-full' : ''}`} style={{ backgroundColor: ctx.props.accent }} />
      </div>
      </div>
    </div>
  );
};

const TREES: Record<HeroArchetypeId, React.FC<{ ctx: Ctx }>> = {
  'fullbleed-cinema-center': Cinema,
  'focal-centered-layered': Focal,
  'bold-colorblock-editorial': Colorblock,
  'dark-bento-tech-grid': Bento,
  'monolith-minimal-pedestal': Monolith,
  'swiss-editorial-magazine': Swiss,
  'runway-3-panel-lookbook': Runway,
  'street-poster-brutalist': Street,
  'interactive-look-checklist': Checklist,
  'dual-category-visual-split': Dual,
};

const DEFAULT_POLARITY: Record<HeroArchetypeId, HeroPolarity> = {
  'fullbleed-cinema-center': 'dark',
  'focal-centered-layered': 'warm',
  'bold-colorblock-editorial': 'rich',
  'dark-bento-tech-grid': 'dark',
  'monolith-minimal-pedestal': 'dark',
  'swiss-editorial-magazine': 'warm',
  'runway-3-panel-lookbook': 'warm',
  'street-poster-brutalist': 'dark',
  'interactive-look-checklist': 'light',
  'dual-category-visual-split': 'warm',
};

export const FullBleedHeroSystem: React.FC<FullBleedHeroSystemProps> = (props) => {
  const lang = props.lang ?? 'ar';
  const layout: HeroLayoutMode =
    props.viewportMode ??
    props.layout ??
    (props.surface === 'live' ? 'responsive' : props.surface === 'desktop-cover' ? 'desktop' : 'mobile');
  // Container-width engine: responsive follows the actual box width
  // (phone frame on desktop = mobile tree), never viewport breakpoints.
  const sectionRef = useRef<HTMLElement | null>(null);
  const [containerMobile, setContainerMobile] = useState<boolean>(
    () => typeof window === 'undefined' || window.innerWidth < 768,
  );
  useEffect(() => {
    if (layout !== 'responsive') return;
    const el = sectionRef.current;
    if (!el) return;
    return observeCoverResize(el, (width) => {
      if (width > 0) setContainerMobile(width < 768);
    });
  }, [layout]);
  const mode: 'mobile' | 'desktop' =
    layout === 'mobile' ? 'mobile' : layout === 'desktop' ? 'desktop' : containerMobile ? 'mobile' : 'desktop';
  const products: HeroProductLite[] =
    props.products ??
    (props.featuredName
      ? [{ name: props.featuredName, price: props.featuredPrice ?? 0, imageUrl: props.heroImage }]
      : []);
  const polarity = props.polarity ?? DEFAULT_POLARITY[props.variant];
  const font = props.displayFont ?? displayFontForTemplate(props.slug, props.niche);
  const ctx: Ctx = {
    props,
    mode,
    lang,
    copy: resolveCopy(props, lang),
    products,
    featured: products[0],
    polarity,
    font,
    fontStack: displayFontStack(font),
    surf: SURFACE[polarity],
    richBg: RICH_BG[hashOf(props.slug) % RICH_BG.length],
  };
  const Tree = TREES[props.variant];
  const cinema = props.variant === 'fullbleed-cinema-center';
  const heightCls = props.isCover
    ? 'h-full min-h-0 flex-1'
    : mode === 'desktop'
      ? cinema
        ? 'min-h-[100svh]'
        : 'min-h-[88vh]'
      : cinema
        ? 'min-h-[92svh]'
        : '';
  return (
    <section
      ref={sectionRef}
      data-fullbleed-hero={props.variant}
      data-hero-surface={props.surface}
      data-hero-layout={layout}
      data-hero-viewport-mode={mode}
      data-hero-polarity={polarity}
      data-display-font={font}
      dir={lang === 'en' ? 'ltr' : 'rtl'}
      className={`@container group/hero relative flex w-full min-w-0 flex-col overflow-hidden ${heightCls} ${props.className ?? ''}`}
      style={{ fontFamily: `'Tajawal', 'Cairo', sans-serif` }}
    >
      <Tree ctx={ctx} />
      {!props.hideHeader && cinema && <FloatingHeader ctx={ctx} />}
    </section>
  );
};

export default FullBleedHeroSystem;
