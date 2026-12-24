// STEP 4: hero shared surface (types, copy resolution, shared
// atoms, floating header) split from FullBleedHeroSystem.tsx so
// each of the 10 architectures loads as its own lazy chunk
// (heroVariants/<variant>.tsx) — a store downloads only its hero.
//
// ROOT RULE: no viewport-breakpoint structural classes anywhere in this
// file. viewportMode decides the tree. 'responsive' (live store /
// preview modal / studio phone frame) measures the CONTAINER width
// with ResizeObserver — a 390px phone frame inside a 1440px desktop
// window renders the genuine mobile tree, never a crushed desktop
// split. Covers force the tree explicitly.
import React from 'react';
import { ShoppingBag } from 'lucide-react';
import {
  type DisplayFont,
  type HeroArchetypeId,
  type HeroPolarity,
} from '../../lib/heroLite';
import type { TextHighlightRule } from '../../types';
import { getOptimizedImageAttrs, type ImageSlot } from '../../utils/smart-image';
import { BrandLogoMark } from './BrandLogoMark';
import { StyledRichHeadline } from './StyledRichHeadline';
import { AutoFitText } from './AutoFitText';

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

export const SHADOW = '[text-shadow:0_2px_16px_rgba(0,0,0,0.38)]';
export const GOLD = '#C6A15B';

export function rewriteImage(url: string, width: number, quality?: number): string {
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

export function imageAttrs(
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

export interface HeroCopy {
  eyebrow?: string;
  headline: string;
  subtitle?: string;
  cta: string;
}

export function slugIs(props: FullBleedHeroSystemProps, prefix: string): boolean {
  const slug = props.slug.trim().toLowerCase();
  return slug === prefix || slug.startsWith(`${prefix}-`);
}

export function resolveCopy(props: FullBleedHeroSystemProps, lang: 'ar' | 'en'): HeroCopy {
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
export const SURFACE: Record<HeroPolarity, { bg: string; ink: string; sub: string; card: string }> = {
  dark: { bg: '#0B0D10', ink: '#FFFFFF', sub: 'rgba(255,255,255,0.72)', card: 'rgba(255,255,255,0.07)' },
  rich: { bg: '#1F140E', ink: '#FFF7EA', sub: 'rgba(255,247,234,0.75)', card: 'rgba(255,247,234,0.09)' },
  warm: { bg: '#F4EFE6', ink: '#1D1A14', sub: 'rgba(29,26,20,0.68)', card: '#FFFFFF' },
  light: { bg: '#FFFFFF', ink: '#141517', sub: 'rgba(20,21,23,0.64)', card: '#F4F4F5' },
};
export const RICH_BG = ['#102820', '#3A0E16', '#0D1B2A', '#7C2D12', '#1F140E', '#102229'];

export function hashOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 37 + id.charCodeAt(i)) >>> 0;
  return h;
}

export interface Ctx {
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

export function formatPrice(price: number, lang: 'ar' | 'en'): string {
  return `${price.toLocaleString('en-US')} ${lang === 'en' ? 'EGP' : 'ج.م'}`;
}

export function cellImages(ctx: Ctx, count: number): string[] {
  const imgs = [ctx.props.heroImage, ...ctx.products.map((p) => p.imageUrl)].filter(Boolean);
  while (imgs.length < count) imgs.push(ctx.props.heroImage);
  return imgs.slice(0, count);
}

export const Cta: React.FC<{ ctx: Ctx; label?: string; className?: string; style?: React.CSSProperties }> = ({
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

export const Chip: React.FC<{ ctx: Ctx; label: string; className?: string; style?: React.CSSProperties }> = ({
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

export const Headline: React.FC<{ ctx: Ctx; className?: string; style?: React.CSSProperties }> = ({ ctx, className = '', style }) => (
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

export const Eyebrow: React.FC<{ ctx: Ctx; className?: string; style?: React.CSSProperties }> = ({ ctx, className = '', style }) =>
  ctx.copy.eyebrow ? (
    <p className={`${ctx.mode === 'mobile' ? 'text-xs' : 'text-[13px]'} font-black tracking-[0.18em] break-words ${className}`} style={style}>{ctx.copy.eyebrow}</p>
  ) : null;

export const Subtitle: React.FC<{ ctx: Ctx; className?: string; style?: React.CSSProperties }> = ({ ctx, className = '', style }) =>
  ctx.copy.subtitle ? (
    <p data-hero-subtitle className={`line-clamp-2 min-w-0 ${ctx.mode === 'mobile' ? 'text-sm' : 'text-[17px]'} leading-relaxed font-bold break-words ${className}`} style={style}>
      {ctx.copy.subtitle}
    </p>
  ) : null;

export const Img: React.FC<{ ctx: Ctx; src: string; kind?: 'hero' | 'product'; className?: string; style?: React.CSSProperties }> = ({
  ctx, src, kind = 'hero', className = '', style,
}) => {
  // STEP5 opacity: same global fade-in as SmartStoreImage
  // (data-img-loaded + index.css @layer components). This raw
  // <img> keeps its own imageAttrs cover sizing — converting it
  // to SmartStoreImage would change cover slot behaviour — and
  // deliberately does NOT take data-smart-store-image, so
  // ImageOverrideBoundary handling is unchanged. Loaded state
  // keyed to src; cached-complete checked in the ref; error
  // reveals instead of leaving an invisible hero.
  const [loadedSrc, setLoadedSrc] = React.useState<string | null>(null);
  const imgLoaded = !src || loadedSrc === src;
  return (
    <img
      {...imageAttrs(src, ctx.props.surface, ctx.mode, kind)}
      data-img-loaded={imgLoaded ? 'true' : 'false'}
      ref={(node) => {
        if (node && node.complete && node.naturalWidth > 0) setLoadedSrc(src);
      }}
      onLoad={() => setLoadedSrc(src)}
      onError={() => setLoadedSrc(src)}
      alt=""
      draggable={false}
      loading={ctx.props.isCover ? 'lazy' : undefined}
      className={`${className} ${ctx.props.isCover && kind === 'hero' ? 'antialiased [image-rendering:-webkit-optimize-contrast]' : ''}`}
      style={style}
    />
  );
};

export const FloatingHeader: React.FC<{ ctx: Ctx }> = ({ ctx }) => {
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
