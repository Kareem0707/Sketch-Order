// Template showcase card compositions (2026-12-06, Tasks 1 + 2; axis-driven
// rework 2026-12-06, Item 3).
//
// Replaces the single hero + 2-thumbs mockup on the templates page with a
// miniature storefront driven by the template's REAL layout axes
// (resolveStoreLayout(null, template.id) — the same preset storeLayoutFor
// assigns, the same default the Studio preview and the bought live store
// use), so the card shows the exact structure the client receives —
// header + hero + categories + products + cart + footer, each in the
// preset's own variant — in both the desktop frame and the phone frame.
//
// Colours (Task 1): every card expresses its OWN template's palette —
// accentColor for the frame, name plate, badges and CTA surfaces; bgPage
// for the preview background; cardBg for inner surfaces; textColor for
// text on those surfaces. Light text is only ever placed on dark enough
// backgrounds (contrastTextOn); the site theme itself is untouched.
//
// Images: ONLY template.previewImage is fetched (the same single URL the
// old card used), repeated across the thumbs with CSS hue filters for
// variety — no new image fetches, so 185 cards stay fast on phones.
// Phone frame: a compact storefront at the frame's own width, no scaling
// (the 390px `transform: scale()` version never painted live — pure white
// on every card despite the content being in the DOM; reworked 2026-12-06
// to mirror the desktop frame's proven `absolute inset-0` structure).
// Product names / prices / categories come from the template's real demo
// products (DEFAULT_PRODUCTS_MAP, same source the live store uses) with
// buildFallbackProducts for templates without an entry. No live preview
// scaling, no new libraries; hover motion is transform-only and disabled
// under prefers-reduced-motion.

import React from 'react';
import {
  ArrowLeft,
  ArrowUpLeft,
  ArrowUpRight,
  BatteryFull,
  ChevronDown,
  Heart,
  House,
  LayoutGrid,
  Mail,
  Menu,
  Phone,
  RefreshCcw,
  ShieldCheck,
  ShoppingBag,
  Signal,
  Truck,
  User,
  Wifi,
  X,
} from 'lucide-react';
import type { StudioTemplateMeta, StoreLayout } from './studioData';
import {
  DEFAULT_CATEGORIES_MAP,
  DEFAULT_PRODUCTS_MAP,
  TEMPLATE_NICHES_MAP,
  buildFallbackProducts,
  layoutFamilyForPreset,
  resolveStoreLayout,
  storeLayoutFor,
  templateDisplayName,
} from './studioData';
import { storeNicheForTemplate } from './storeCategories';
import type { PreviewMode } from './marketplaceControls';
import type { CustomProduct, LayoutAxes } from '../types';
import { useLanguage, type TFunction } from '../i18n';
import { playClick } from '../utils/soundEffects';

// ---------------------------------------------------------------------------
// Colour helpers
// ---------------------------------------------------------------------------

/** Relative luminance (0..1) of a #RRGGBB colour; unknown values read as light. */
export function hexLuminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  const srgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

/**
 * Readable text colour on top of a background hex: whichever of white /
 * near-black gives the better WCAG contrast ratio wins. A fixed luminance
 * threshold gets this wrong for mid-tone accents (e.g. white on #F59E0B
 * amber is 2.15:1 while #111111 on it is 8.79:1; white on #A3E635 lime is
 * 1.51:1 while #111111 is 12.52:1).
 */
export function contrastTextOn(hex: string): string {
  const bg = hexLuminance(hex);
  const whiteRatio = 1.05 / (bg + 0.05);
  const darkRatio = (bg + 0.05) / (hexLuminance('#111111') + 0.05);
  return whiteRatio >= darkRatio ? '#FFFFFF' : '#111111';
}

/** Append an alpha byte to a #RRGGBB hex (#RRGGBBAA); other values pass through unchanged. */
export function withAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `#${m[1]}${a}`;
}

// ---------------------------------------------------------------------------
// Per-template card theme (Task 1 palette + Task 2 family + demo content)
// ---------------------------------------------------------------------------

export interface TemplateCardTheme {
  template: StudioTemplateMeta;
  family: StoreLayout;
  /** The template's REAL layout axes (the preset storeLayoutFor assigns). */
  axes: LayoutAxes;
  accent: string;
  bgPage: string;
  /** True when the page background is dark (drives phone status-bar + stage tint). */
  dark: boolean;
  cardBg: string;
  textColor: string;
  /** Contrast text for surfaces painted with `accent`. */
  onAccent: string;
  storeName: string;
  previewImage: string;
  /** Real demo products (≥3: map entry or buildFallbackProducts). */
  products: CustomProduct[];
  /** Real categories without the 'الكل' catch-all (≥1). */
  categories: string[];
}

/** Resolve everything a showcase card needs from the template meta alone. */
export function templateCardTheme(template: StudioTemplateMeta): TemplateCardTheme {
  const family = layoutFamilyForPreset(storeLayoutFor(template.id));
  const axes = resolveStoreLayout(null, template.id);
  const products = DEFAULT_PRODUCTS_MAP[template.id] ?? buildFallbackProducts(template);
  const rawCats = DEFAULT_CATEGORIES_MAP[template.id] ?? [template.categoryBadge];
  const categories = rawCats.filter((c) => c !== 'الكل');
  return {
    template,
    family,
    axes,
    accent: template.accentColor,
    bgPage: template.bgPage,
    dark: hexLuminance(template.bgPage) < 0.4,
    cardBg: template.cardBg,
    textColor: template.textColor,
    onAccent: contrastTextOn(template.accentColor),
    // #12: the mockup store header shows the template's one-word English
    // display name, never the Arabic meta.name.
    storeName: templateDisplayName(template.nameEn),
    previewImage: template.previewImage,
    products,
    categories: categories.length > 0 ? categories : [template.categoryBadge],
  };
}

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

/** Hue variants so the repeated hero image reads as different thumbs. */
const THUMB_FILTERS = [
  '',
  'hue-rotate(28deg) saturate(1.3)',
  'hue-rotate(-32deg) brightness(1.07)',
  'hue-rotate(95deg) saturate(1.15)',
];

const formatPrice = (p: CustomProduct): string => `${p.price} ج.م`;

// ---------------------------------------------------------------------------
// Phone frame — compact natural-size composition (rework, 2026-12-06).
//
// WHY: the 390px composition shrunk with `transform: scale()` (Task 2 fix)
// never painted live — pixel sampling showed the frame as pure white on
// every card (Darb/Maskan/Zaman/Sitra/Nabd), even though the content was
// present in the DOM (a11y tree: "Darb" 6x, "Maskan" 5x, phone copy
// included) and scrolled into view with all images loaded. The desktop
// frame — same theme, same images, unscaled, `absolute inset-0` — paints
// fine, so the phone frame now mirrors exactly that proven structure:
// `absolute inset-0 flex flex-col` inside the overflow-hidden frame, at
// the frame's own 132px width, no 390px box, no transform scale, no
// IntersectionObserver. Images use the same previewImage URL as the
// desktop frame (browser cache dedupe, zero extra bytes) with plain
// loading="eager" — the desktop frame's lazy images already paint, so no
// reveal gating is needed here.
// ---------------------------------------------------------------------------

// (CompactPhoneBody lived here until 2026-12-06: the phone frame is
// now MiniStorefront with compact=true — same `absolute inset-0`,
// no scaling, eager images.)


/** Classic desktop browser chrome — dots only; used by classic + menu. */
const DotsBar: React.FC<{ bg: string }> = ({ bg }) => (
  <div
    className="flex h-5 shrink-0 items-center gap-1.5 border-b border-black/10 px-2.5 sm:h-6"
    style={{ backgroundColor: bg }}
    dir="ltr"
  >
    <span className="h-2 w-2 rounded-full bg-red-400" />
    <span className="h-2 w-2 rounded-full bg-amber-400" />
    <span className="h-2 w-2 rounded-full bg-emerald-400" />
  </div>
);

/** Small accent chip (tag / badge) with contrast-checked text. */
const AccentChip: React.FC<{ theme: TemplateCardTheme; children: React.ReactNode }> = ({ theme, children }) => (
  <span
    className="inline-block shrink-0 rounded-full px-2 py-0.5 text-[7px] font-black whitespace-nowrap sm:text-[8px]"
    style={{ backgroundColor: theme.accent, color: theme.onAccent }}
  >
    {children}
  </span>
);

/** One product thumb card: image + name + accent price. */
const ProductMiniCard: React.FC<{
  theme: TemplateCardTheme;
  product: CustomProduct;
  filter: string;
  imgClassName: string;
  /** Phone frame: eager, so the image is in the first paint. */
  eager?: boolean;
}> = ({ theme, product, filter, imgClassName, eager }) => (
  <div
    className="flex min-w-0 flex-col overflow-hidden rounded-xl border"
    style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.14) }}
  >
    <img
      src={theme.previewImage}
      alt={product.name}
      className={`w-full object-cover ${imgClassName}`}
      style={{ filter: filter || undefined }}
      loading={eager ? 'eager' : 'lazy'}
    />
    <div className="min-w-0 px-1.5 py-1">
      <div className="truncate text-[7px] font-bold sm:text-[8px]" style={{ color: theme.textColor }}>
        {product.name}
      </div>
      <div className="font-mono text-[7px] font-black sm:text-[8px]" style={{ color: theme.accent }}>
        {formatPrice(product)}
      </div>
    </div>
  </div>
);

// ---------------------------------------------------------------------------
// Axis-driven miniature storefront (2026-12-06, Item 3).
//
// The card used to render one of 6 STATIC family compositions (ClassicBody
// etc.) — family-correct, but two templates in the same family with
// different presets looked identical, and neither matched the store the
// client actually gets. The card now renders the template's REAL layout
// axes (resolveStoreLayout(null, template.id) — the same preset
// storeLayoutFor assigns, the same default the Studio preview and the
// bought live store use), so the cover IS the structure the client
// receives: header + hero + categories + products + cart + footer, each
// drawn in the preset's own variant. Both frames render the same
// MiniStorefront — the desktop frame at 16/10 (with the DotsBar browser
// chrome above it), the phone frame at its own 132px width, `absolute
// inset-0`, no scaling (the 390px `transform: scale()` version never
// painted live; see the phone-frame note above — CompactPhoneBody is gone,
// the phone frame is MiniStorefront with compact=true).
//
// Per-axis override values (centered, split-nav, minimal-text, countdown,
// circles, grid-4, floating-pill, links-columns, ...) can never come out
// of resolveStoreLayout for a bare template — the 42 presets only use the
// base values — but every block maps them to the nearest base variant
// anyway, so a future override never renders a blank frame. Mappings:
// header centered->logo-only, split-nav->standard, dark-bar->dark bar,
// compact->minimal, announcement->standard+strip; hero split-reverse->
// split (mirrored), gradient->image+accent gradient, minimal-text->text
// only, countdown->image+digit boxes; categories circles/chips-outline->
// tiles/pills, scroll-cards->tiles, vertical->list; products grid-4->
// 4-col grid, carousel->3-col row, compact-rows->rows, masonry->
// staggered 2-col; cart floating-pill/center-fab->floating button,
// mini-bar/checkout-bar->sticky bar, top-bar/drawer->header-only;
// footer links-columns/social/payment/big-cta/contact/dark->their own
// compact blocks. The cart bag shows in the header only when the cart
// axis puts it there (header-only / top-bar / drawer).
// ---------------------------------------------------------------------------

interface MiniProps {
  theme: TemplateCardTheme;
  /** Phone frame: smaller sizes, fewer items, eager images. */
  compact: boolean;
  t: TFunction;
}

/** Accent bag button with a "2" badge — in the header only when the cart lives there (MiniHeader decides). */
const MiniBag: React.FC<{ theme: TemplateCardTheme; compact: boolean }> = ({ theme, compact }) => (
  <span
    className={`relative flex shrink-0 items-center justify-center rounded-full ${compact ? 'h-5 w-5' : 'h-6 w-6'}`}
    style={{ backgroundColor: theme.accent, color: theme.onAccent }}
  >
    <ShoppingBag className={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
    <span className="absolute -top-0.5 -left-0.5 flex h-2.5 w-2.5 items-center justify-center rounded-full bg-white text-[6px] font-black text-zinc-900 ring-1 ring-black/10">
      2
    </span>
  </span>
);

/** Store header in the preset's own variant. 'transparent' renders nothing here — the hero overlays it (see MiniHero). */
const MiniHeader: React.FC<MiniProps> = ({ theme, compact }) => {
  const { axes } = theme;
  const cartInHeader = axes.cart === 'header-only' || axes.cart === 'top-bar' || axes.cart === 'drawer';
  const name = (
    <span
      className={`truncate font-heading font-black tracking-wide ${compact ? 'text-[10px]' : 'text-[12px] sm:text-sm'}`}
      style={{ color: theme.textColor }}
    >
      {theme.storeName}
    </span>
  );
  const bagOrSpacer = cartInHeader ? (
    <MiniBag theme={theme} compact={compact} />
  ) : (
    <span className="w-6 shrink-0" />
  );
  const navLinks = (count: number) => (
    <span className="flex min-w-0 items-center gap-2.5">
      {[0, 1, 2].slice(0, count).map((i) => (
        <span
          key={i}
          className="truncate text-[8px] font-bold"
          style={{ color: i === 0 ? theme.accent : theme.textColor, opacity: i === 0 ? 1 : 0.65 }}
        >
          {theme.categories[i % theme.categories.length]}
        </span>
      ))}
    </span>
  );
  const bar = (children: React.ReactNode) => (
    <div
      className="flex shrink-0 items-center justify-between gap-2 px-2.5 py-2"
      style={{ backgroundColor: theme.cardBg }}
    >
      {children}
    </div>
  );
  // 'transparent' overlays the hero; with no hero there is nothing to overlay, so fall back to minimal.
  const header = axes.header === 'transparent' && axes.hero === 'none' ? 'minimal' : axes.header;
  switch (header) {
    case 'transparent':
      return null;
    case 'logo-only':
    case 'centered':
      return bar(
        <>
          <span className="w-6 shrink-0" />
          {name}
          {bagOrSpacer}
        </>,
      );
    case 'hamburger':
      return bar(
        <>
          <span className="flex min-w-0 items-center gap-2">
            <Menu className="h-3.5 w-3.5 shrink-0" style={{ color: theme.textColor }} />
            {name}
          </span>
          {bagOrSpacer}
        </>,
      );
    case 'minimal':
    case 'compact':
      return (
        <div
          className="flex shrink-0 flex-col px-2.5 pt-2"
          style={{ backgroundColor: theme.cardBg }}
        >
          <div className="flex items-center justify-between gap-2">
            {name}
            {bagOrSpacer}
          </div>
          <span className="mt-1.5 h-0.5 w-8 rounded-full" style={{ backgroundColor: theme.accent }} />
        </div>
      );
    case 'dark-bar':
      return (
        <div
          className="flex shrink-0 items-center justify-between gap-2 px-2.5 py-2"
          style={{ backgroundColor: '#111111' }}
        >
          <span className="truncate font-heading text-[12px] font-black tracking-wide text-white">
            {theme.storeName}
          </span>
          {bagOrSpacer}
        </div>
      );
    case 'announcement':
      return (
        <div className="flex shrink-0 flex-col" style={{ backgroundColor: theme.cardBg }}>
          <div
            className="flex items-center justify-center py-0.5 text-[7px] font-black"
            style={{ backgroundColor: theme.accent, color: theme.onAccent }}
          >
            {theme.template.tag}
          </div>
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
            {name}
            {navLinks(compact ? 0 : 2)}
            {bagOrSpacer}
          </div>
        </div>
      );
    case 'split-nav':
      return bar(
        <>
          {navLinks(compact ? 1 : 2)}
          {name}
          {bagOrSpacer}
        </>,
      );
    case 'standard':
    default:
      return bar(
        <>
          {name}
          {navLinks(compact ? 0 : 2)}
          {bagOrSpacer}
        </>,
      );
  }
};

/** Hero in the preset's own variant. 'none' = no hero, products first. */
const MiniHero: React.FC<MiniProps> = ({ theme, compact, t }) => {
  const { axes } = theme;
  const img = (extra?: string) => (
    <img
      src={theme.previewImage}
      alt={templateDisplayName(theme.template.nameEn)}
      className={`absolute inset-0 h-full w-full object-cover ${extra ?? ''}`}
      loading={compact ? 'eager' : 'lazy'}
      decoding="async"
    />
  );
  // Transparent header overlays the hero (white store name + bag on the image).
  const overlayHead =
    axes.header === 'transparent' ? (
      <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-2 p-2 sm:p-2.5">
        <span className="truncate font-heading text-[11px] font-black tracking-wide text-white drop-shadow sm:text-[13px]">
          {theme.storeName}
        </span>
        <MiniBag theme={theme} compact={compact} />
      </div>
    ) : null;
  const tag = <AccentChip theme={theme}>{theme.template.tag}</AccentChip>;
  const heroName = (cls: string) => (
    <div className={`truncate font-heading font-black leading-tight text-white drop-shadow-sm ${cls}`}>
      {theme.storeName}
    </div>
  );
  const desc = (
    <p className="truncate text-[7px] font-bold text-white/85 sm:text-[8px]">{theme.template.description}</p>
  );
  const tall = compact ? 'h-16' : 'h-24 sm:h-28';
  const short = compact ? 'h-12' : 'h-16 sm:h-20';
  const textOnly = compact ? 'h-10' : 'h-14';
  switch (axes.hero) {
    case 'none':
      return null;
    case 'banner':
      return (
        <div className={`relative shrink-0 overflow-hidden ${short}`}>
          {img()}
          <div className="absolute inset-0 bg-black/45" />
          {overlayHead}
          <div className="absolute inset-0 z-10 flex flex-col items-start justify-center gap-0.5 p-2.5">
            {tag}
            {heroName(compact ? 'text-[11px]' : 'text-[13px] sm:text-base')}
          </div>
        </div>
      );
    case 'full-bleed':
      return (
        <div className={`relative shrink-0 overflow-hidden ${tall}`}>
          {img()}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/20" />
          {overlayHead}
          <div className="absolute inset-x-0 bottom-0 z-10 p-2.5">
            {tag}
            <div className="mt-1">{heroName(compact ? 'text-[12px]' : 'text-[14px] sm:text-lg')}</div>
            {desc}
          </div>
        </div>
      );
    case 'split':
    case 'split-reverse': {
      const textSide = (
        <div className="flex min-w-0 flex-col justify-center gap-1 p-2.5" style={{ backgroundColor: theme.cardBg }}>
          {tag}
          <div
            className="font-heading text-[11px] font-black leading-snug sm:text-[13px]"
            style={{ color: theme.textColor }}
          >
            {theme.storeName}
          </div>
          <p className="line-clamp-2 text-[7px] leading-relaxed opacity-70 sm:text-[8px]">
            {theme.template.description}
          </p>
          <span
            className="mt-0.5 inline-flex w-fit items-center rounded-full px-2 py-1 text-[7px] font-black whitespace-nowrap sm:text-[8px]"
            style={{ backgroundColor: theme.accent, color: theme.onAccent }}
          >
            {t('mockup.003')}
          </span>
        </div>
      );
      const imgSide = (
        <div className="relative min-h-0 overflow-hidden">{img()}</div>
      );
      return (
        <div
          className={`relative grid shrink-0 grid-cols-2 overflow-hidden ${tall}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          {axes.hero === 'split-reverse' ? (
            <>
              {imgSide}
              {textSide}
            </>
          ) : (
            <>
              {textSide}
              {imgSide}
            </>
          )}
          {overlayHead}
        </div>
      );
    }
    case 'dark':
      return (
        <div className={`relative shrink-0 overflow-hidden ${tall}`} style={{ backgroundColor: '#111111' }}>
          {img('opacity-60')}
          <div className="absolute inset-0 bg-black/55" />
          {overlayHead}
          <div className="absolute inset-0 z-10 flex flex-col items-start justify-end gap-1 p-2.5">
            {tag}
            {heroName(compact ? 'text-[12px]' : 'text-[13px] sm:text-base')}
            {desc}
          </div>
        </div>
      );
    case 'gradient':
      return (
        <div className={`relative shrink-0 overflow-hidden ${tall}`}>
          {img()}
          <div
            className="absolute inset-0"
            style={{ background: `linear-gradient(to top, ${withAlpha(theme.accent, 0.85)}, transparent 70%)` }}
          />
          {overlayHead}
          <div className="absolute inset-x-0 bottom-0 z-10 p-2.5">
            {tag}
            <div className="mt-1">{heroName(compact ? 'text-[12px]' : 'text-[13px] sm:text-base')}</div>
          </div>
        </div>
      );
    case 'minimal-text':
      return (
        <div
          className={`flex shrink-0 flex-col items-start justify-center gap-1 px-2.5 ${textOnly}`}
          style={{ backgroundColor: theme.bgPage }}
        >
          <div
            className="font-heading text-[12px] font-black sm:text-sm"
            style={{ color: theme.textColor }}
          >
            {theme.storeName}
          </div>
          <p className="w-full truncate text-[7px] font-bold opacity-70 sm:text-[8px]">
            {theme.template.description}
          </p>
          <span className="h-0.5 w-8 rounded-full" style={{ backgroundColor: theme.accent }} />
        </div>
      );
    case 'countdown':
      return (
        <div className={`relative shrink-0 overflow-hidden ${compact ? 'h-14' : 'h-[72px]'}`}>
          {img()}
          <div className="absolute inset-0 bg-black/55" />
          {overlayHead}
          <div className="absolute inset-0 z-10 flex items-center justify-between gap-2 p-2.5">
            <div className="min-w-0">
              <div className="truncate font-heading text-[11px] font-black text-white sm:text-[13px]">
                {theme.storeName}
              </div>
              <div className="truncate text-[7px] font-bold text-white/80">{theme.template.tag}</div>
            </div>
            <div className="flex shrink-0 gap-1" dir="ltr">
              {['05', '12', '30'].map((v) => (
                <span
                  key={v}
                  className="rounded-md bg-white/95 px-1.5 py-1 font-mono text-[8px] font-black"
                  style={{ color: theme.accent }}
                >
                  {v}
                </span>
              ))}
            </div>
          </div>
        </div>
      );
    case 'slider':
    default:
      return (
        <div className={`relative shrink-0 overflow-hidden ${tall}`}>
          {img()}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
          {overlayHead}
          <div className="absolute top-2 right-2 z-10 flex gap-1" dir="ltr">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="h-1 w-1 rounded-full"
                style={{ backgroundColor: i === 0 ? theme.accent : 'rgba(255,255,255,0.6)' }}
              />
            ))}
          </div>
          <div className="absolute inset-x-0 bottom-0 z-10 p-2.5">
            {tag}
            <div className="mt-1">{heroName(compact ? 'text-[12px]' : 'text-[13px] sm:text-base')}</div>
            {desc}
          </div>
        </div>
      );
  }
};

/** Category navigation in the preset's own variant. */
const MiniCategories: React.FC<MiniProps> = ({ theme, compact }) => {
  const { axes } = theme;
  const all = [0, 1, 2, 3].map((i) => theme.categories[i % theme.categories.length]);
  const wrap = (children: React.ReactNode) => (
    <div
      className="flex shrink-0 items-center gap-1.5 overflow-hidden px-2 py-1.5 sm:px-2.5"
      style={{ backgroundColor: theme.bgPage }}
    >
      {children}
    </div>
  );
  switch (axes.categories) {
    case 'text-links':
      return wrap(
        all.slice(0, compact ? 2 : 4).map((c, i) => (
          <span
            key={`${c}-${i}`}
            className="truncate text-[8px] font-bold sm:text-[9px]"
            style={{
              color: i === 0 ? theme.accent : theme.textColor,
              opacity: i === 0 ? 1 : 0.65,
              textDecoration: i === 0 ? 'underline' : 'none',
              textUnderlineOffset: 3,
            }}
          >
            {c}
          </span>
        )),
      );
    case 'tiles':
    case 'circles':
    case 'scroll-cards': {
      const round = axes.categories === 'circles';
      return (
        <div
          className="grid shrink-0 grid-cols-3 gap-1.5 px-2 py-1.5 sm:px-2.5"
          style={{ backgroundColor: theme.bgPage }}
        >
          {all.slice(0, 3).map((c, i) => (
            <div
              key={`${c}-${i}`}
              className={`relative h-11 overflow-hidden sm:h-12 ${round ? 'rounded-full' : 'rounded-xl'}`}
            >
              <img
                src={theme.previewImage}
                alt={c}
                className="absolute inset-0 h-full w-full object-cover"
                style={{ filter: THUMB_FILTERS[i] || undefined }}
                loading={compact ? 'eager' : 'lazy'}
              />
              <div className="absolute inset-0 bg-black/35" />
              {!round && (
                <span className="absolute inset-x-0 bottom-1 text-center text-[7px] font-black text-white sm:text-[8px]">
                  {c}
                </span>
              )}
            </div>
          ))}
        </div>
      );
    }
    case 'tabs':
      return (
        <div
          className="flex shrink-0 items-center gap-3 overflow-hidden border-b px-2 py-1.5 sm:px-2.5"
          style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.14) }}
        >
          {all.slice(0, compact ? 2 : 4).map((c, i) => (
            <span
              key={`${c}-${i}`}
              className="truncate border-b-2 pb-0.5 text-[8px] font-black sm:text-[9px]"
              style={{
                color: i === 0 ? theme.accent : theme.textColor,
                borderColor: i === 0 ? theme.accent : 'transparent',
                opacity: i === 0 ? 1 : 0.6,
              }}
            >
              {c}
            </span>
          ))}
        </div>
      );
    case 'select':
      return wrap(
        <span
          className="flex w-full items-center justify-between rounded-lg border px-2 py-1 text-[8px] font-bold sm:text-[9px]"
          style={{
            backgroundColor: theme.cardBg,
            color: theme.textColor,
            borderColor: withAlpha(theme.textColor, 0.2),
          }}
        >
          {all[0]}
          <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
        </span>,
      );
    case 'list':
    case 'vertical':
      return (
        <div
          className="flex shrink-0 flex-col gap-1 px-2 py-1.5 sm:px-2.5"
          style={{ backgroundColor: theme.bgPage }}
        >
          {all.slice(0, 2).map((c, i) => (
            <div key={`${c}-${i}`} className="flex items-center gap-1.5">
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: i === 0 ? theme.accent : withAlpha(theme.textColor, 0.35) }}
              />
              <span
                className="truncate text-[8px] font-bold"
                style={{ color: theme.textColor, opacity: i === 0 ? 1 : 0.7 }}
              >
                {c}
              </span>
            </div>
          ))}
        </div>
      );
    case 'pills':
    case 'chips-outline':
    default:
      return wrap(
        all.slice(0, compact ? 2 : 4).map((c, i) => (
          <span
            key={`${c}-${i}`}
            className={`shrink-0 truncate rounded-full px-2 py-0.5 text-[7px] font-black sm:text-[8px] ${
              axes.categories === 'chips-outline' && i !== 0 ? 'border' : ''
            }`}
            style={
              i === 0
                ? { backgroundColor: theme.accent, color: theme.onAccent }
                : {
                    backgroundColor: theme.cardBg,
                    color: theme.textColor,
                    borderColor: withAlpha(theme.textColor, 0.2),
                  }
            }
          >
            {c}
          </span>
        )),
      );
  }
};

/** Product listing in the preset's own variant. */
const MiniProducts: React.FC<MiniProps> = ({ theme, compact, t }) => {
  const { axes } = theme;
  const prods = [0, 1, 2, 3].map((i) => theme.products[i % theme.products.length]);
  const imgH = compact ? 'h-9' : 'h-10 sm:h-12';
  switch (axes.products) {
    case 'grid-3':
    case 'grid-4':
    case 'carousel': {
      const four = axes.products === 'grid-4';
      return (
        <div className={`grid min-h-0 flex-1 ${four ? 'grid-cols-4' : 'grid-cols-3'} content-center gap-1.5`}>
          {prods.slice(0, four ? 4 : 3).map((p, i) => (
            <ProductMiniCard
              key={p.id}
              theme={theme}
              product={p}
              filter={THUMB_FILTERS[i]}
              imgClassName={compact ? 'h-8' : 'h-9 sm:h-10'}
              eager={compact}
            />
          ))}
        </div>
      );
    }
    case 'masonry':
      return (
        <div className="grid min-h-0 flex-1 grid-cols-2 content-center items-start gap-1.5">
          <ProductMiniCard
            theme={theme}
            product={prods[0]}
            filter={THUMB_FILTERS[0]}
            imgClassName={compact ? 'h-14' : 'h-16 sm:h-20'}
            eager={compact}
          />
          <div className="flex flex-col gap-1.5">
            <ProductMiniCard
              theme={theme}
              product={prods[1]}
              filter={THUMB_FILTERS[1]}
              imgClassName={compact ? 'h-8' : 'h-9 sm:h-10'}
              eager={compact}
            />
            <ProductMiniCard
              theme={theme}
              product={prods[2]}
              filter={THUMB_FILTERS[2]}
              imgClassName={compact ? 'h-8' : 'h-9 sm:h-10'}
              eager={compact}
            />
          </div>
        </div>
      );
    case 'large-cards': {
      const p0 = prods[0];
      return (
        <div
          className="grid min-h-0 flex-1 grid-cols-5 gap-2 overflow-hidden rounded-2xl border"
          style={{ borderColor: withAlpha(theme.accent, 0.45), backgroundColor: theme.cardBg }}
        >
          <img
            src={theme.previewImage}
            alt={p0.name}
            className="col-span-3 h-full w-full object-cover"
            loading={compact ? 'eager' : 'lazy'}
          />
          <div className="col-span-2 flex min-w-0 flex-col justify-center gap-1 p-2">
            <AccentChip theme={theme}>{p0.category}</AccentChip>
            <div
              className="font-heading text-[10px] font-black leading-snug sm:text-[12px]"
              style={{ color: theme.textColor }}
            >
              {p0.name}
            </div>
            <div className="font-mono text-[9px] font-black sm:text-[10px]" style={{ color: theme.accent }}>
              {formatPrice(p0)}
            </div>
            <span
              className="mt-0.5 inline-flex w-fit items-center gap-1 rounded-full px-2 py-1 text-[7px] font-black whitespace-nowrap sm:text-[8px]"
              style={{ backgroundColor: theme.accent, color: theme.onAccent }}
            >
              {t('mockup.003')}
              <ArrowUpRight className="h-2.5 w-2.5" />
            </span>
          </div>
        </div>
      );
    }
    case 'rows':
    case 'compact-rows':
    case 'menu-list': {
      const menu = axes.products === 'menu-list';
      const rows = compact ? prods.slice(0, 2) : prods.slice(0, 3);
      return (
        <div className="flex min-h-0 flex-1 flex-col justify-evenly">
          {rows.map((p, i) => (
            <div
              key={p.id}
              className="flex items-center gap-2 border-b py-1 last:border-b-0"
              style={{ borderColor: withAlpha(theme.textColor, 0.12) }}
            >
              <img
                src={theme.previewImage}
                alt={p.name}
                className={`${menu ? 'h-8 w-8 sm:h-9 sm:w-9' : 'h-7 w-7'} shrink-0 rounded-lg object-cover`}
                style={{ filter: THUMB_FILTERS[i] || undefined }}
                loading={compact ? 'eager' : 'lazy'}
              />
              <div className="min-w-0 flex-1">
                <div
                  className="truncate text-[8px] font-bold sm:text-[9px]"
                  style={{ color: theme.textColor }}
                >
                  {p.name}
                </div>
                <div className="truncate text-[7px] opacity-60">{p.category}</div>
              </div>
              {menu && (
                <span
                  className="mx-0.5 hidden flex-1 border-b border-dotted sm:block"
                  style={{ borderColor: withAlpha(theme.textColor, 0.35) }}
                />
              )}
              <span
                className="shrink-0 font-mono text-[8px] font-black sm:text-[9px]"
                style={{ color: theme.accent }}
              >
                {formatPrice(p)}
              </span>
            </div>
          ))}
        </div>
      );
    }
    case 'gallery': {
      const [p0, p1, p2] = prods;
      return (
        <div className="grid min-h-0 flex-1 grid-cols-5 gap-1.5">
          <div className="relative col-span-3 overflow-hidden rounded-2xl">
            <img
              src={theme.previewImage}
              alt={p0.name}
              className="absolute inset-0 h-full w-full object-cover"
              loading={compact ? 'eager' : 'lazy'}
            />
            <span className="absolute right-2 bottom-2">
              <AccentChip theme={theme}>{theme.template.tag}</AccentChip>
            </span>
          </div>
          <div className="col-span-2 flex min-h-0 flex-col gap-1.5">
            {[p1, p2].map((p, i) => (
              <div key={p.id} className="relative min-h-0 flex-1 overflow-hidden rounded-2xl">
                <img
                  src={theme.previewImage}
                  alt={p.name}
                  className="absolute inset-0 h-full w-full object-cover"
                  style={{ filter: THUMB_FILTERS[i + 1] }}
                  loading={compact ? 'eager' : 'lazy'}
                />
                <span className="absolute right-1.5 bottom-1.5 rounded-full bg-black/55 px-1.5 py-0.5 font-mono text-[7px] font-black text-white">
                  {formatPrice(p)}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    case 'grid-2':
    default:
      return (
        <div className="grid min-h-0 flex-1 grid-cols-2 content-center gap-1.5">
          {prods.slice(0, 2).map((p, i) => (
            <ProductMiniCard
              key={p.id}
              theme={theme}
              product={p}
              filter={THUMB_FILTERS[i]}
              imgClassName={imgH}
              eager={compact}
            />
          ))}
        </div>
      );
  }
};

/** Cart in the preset's own variant. header-only / top-bar / drawer render nothing — the bag is in the header. */
const MiniCart: React.FC<MiniProps> = ({ theme }) => {
  const { axes } = theme;
  const cartTotal = theme.products[0].price + theme.products[1 % theme.products.length].price;
  switch (axes.cart) {
    case 'sticky-bar':
    case 'mini-bar':
    case 'checkout-bar':
      return (
        <div
          className="mx-2 mb-2 flex shrink-0 items-center justify-between rounded-full px-2.5 py-1.5"
          style={{ backgroundColor: theme.accent, color: theme.onAccent }}
        >
          <span className="flex items-center gap-1 text-[8px] font-black">
            <ShoppingBag className="h-3 w-3" />
            <span>2</span>
          </span>
          <span className="font-mono text-[8px] font-black">{cartTotal} ج.م</span>
        </div>
      );
    case 'floating':
      return (
        <span
          className="absolute right-2 bottom-2 z-10 flex h-8 w-8 items-center justify-center rounded-full shadow-lg"
          style={{ backgroundColor: theme.accent, color: theme.onAccent }}
        >
          <ShoppingBag className="h-4 w-4" />
          <span className="absolute -top-1 -left-1 flex h-4 w-4 items-center justify-center rounded-full bg-white text-[7px] font-black text-zinc-900 ring-1 ring-black/10">
            2
          </span>
        </span>
      );
    case 'floating-pill':
      return (
        <span
          className="absolute bottom-2 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full px-3 py-1.5 shadow-lg"
          style={{ backgroundColor: theme.accent, color: theme.onAccent }}
        >
          <ShoppingBag className="h-3 w-3" />
          <span className="text-[8px] font-black">2</span>
          <span className="font-mono text-[8px] font-black">{cartTotal} ج.م</span>
        </span>
      );
    case 'center-fab':
      return (
        <span
          className="absolute bottom-2 left-1/2 z-10 flex h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full shadow-lg"
          style={{ backgroundColor: theme.accent, color: theme.onAccent }}
        >
          <ShoppingBag className="h-4 w-4" />
        </span>
      );
    case 'bottom-nav':
      return (
        <div
          className="flex shrink-0 items-center justify-around border-t px-2 py-1.5"
          style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.12) }}
        >
          <House className="h-4 w-4" style={{ color: theme.accent }} />
          <LayoutGrid className="h-4 w-4 opacity-50" style={{ color: theme.textColor }} />
          <span
            className="relative flex h-6 w-6 items-center justify-center rounded-full"
            style={{ backgroundColor: theme.accent, color: theme.onAccent }}
          >
            <ShoppingBag className="h-3 w-3" />
            <span className="absolute -top-1 -left-1 flex h-3 w-3 items-center justify-center rounded-full bg-white text-[6px] font-black text-zinc-900 ring-1 ring-black/10">
              2
            </span>
          </span>
          <User className="h-4 w-4 opacity-50" style={{ color: theme.textColor }} />
        </div>
      );
    case 'header-only':
    case 'top-bar':
    case 'drawer':
    default:
      return null;
  }
};

/** Footer in the preset's own variant. */
const MiniFooter: React.FC<MiniProps> = ({ theme }) => {
  const { axes } = theme;
  const pad = 'px-2 py-1.5 sm:px-2.5';
  switch (axes.footer) {
    case 'newsletter':
      return (
        <div
          className={`flex shrink-0 items-center gap-1.5 ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          <span
            className="h-5 flex-1 rounded-full border px-2"
            style={{ borderColor: withAlpha(theme.textColor, 0.2) }}
          />
          <span
            className="flex h-5 items-center rounded-full px-2.5 text-[7px] font-black whitespace-nowrap"
            style={{ backgroundColor: theme.accent, color: theme.onAccent }}
          >
            {theme.template.tag}
          </span>
        </div>
      );
    case 'trust':
      return (
        <div
          className={`flex shrink-0 items-center justify-center gap-3 ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          {[ShieldCheck, Truck, RefreshCcw].map((Icon, i) => (
            <span key={i} className="flex items-center gap-1 opacity-70">
              <Icon className="h-3 w-3" style={{ color: theme.accent }} />
              <span
                className="h-1 w-6 rounded-full"
                style={{ backgroundColor: withAlpha(theme.textColor, 0.25) }}
              />
            </span>
          ))}
        </div>
      );
    case 'wordmark':
      return (
        <div
          className={`flex shrink-0 items-center justify-center ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          <span
            className="truncate font-heading text-[13px] font-black tracking-wide sm:text-base"
            style={{ color: theme.textColor }}
          >
            {theme.storeName}
          </span>
        </div>
      );
    case 'links-columns':
      return (
        <div
          className={`grid shrink-0 grid-cols-3 gap-2 ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          {[0, 1, 2].map((col) => (
            <div key={col} className="flex flex-col gap-1">
              <span
                className="h-1.5 w-8 rounded-full"
                style={{ backgroundColor: withAlpha(theme.textColor, 0.4) }}
              />
              <span
                className="h-1 w-10 rounded-full"
                style={{ backgroundColor: withAlpha(theme.textColor, 0.18) }}
              />
              <span
                className="h-1 w-8 rounded-full"
                style={{ backgroundColor: withAlpha(theme.textColor, 0.18) }}
              />
            </div>
          ))}
        </div>
      );
    case 'social':
      return (
        <div
          className={`flex shrink-0 items-center justify-center gap-2 ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="flex h-5 w-5 items-center justify-center rounded-full border"
              style={{ borderColor: withAlpha(theme.textColor, 0.25), color: theme.textColor }}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: theme.accent }} />
            </span>
          ))}
        </div>
      );
    case 'payment':
      return (
        <div
          className={`flex shrink-0 items-center justify-center gap-1.5 ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          <span
            className="rounded-full border px-2 py-0.5 text-[7px] font-black"
            style={{ borderColor: withAlpha(theme.textColor, 0.2), color: theme.textColor }}
            dir="ltr"
          >
            InstaPay
          </span>
          <span
            className="rounded-full border px-2 py-0.5 text-[7px] font-black"
            style={{ borderColor: withAlpha(theme.textColor, 0.2), color: theme.textColor }}
            dir="ltr"
          >
            Vodafone Cash
          </span>
        </div>
      );
    case 'big-cta':
      return (
        <div
          className={`flex shrink-0 items-center justify-center ${pad}`}
          style={{ backgroundColor: theme.accent }}
        >
          <span className="truncate text-[9px] font-black" style={{ color: theme.onAccent }}>
            {theme.template.tag}
          </span>
        </div>
      );
    case 'contact':
      return (
        <div
          className={`flex shrink-0 items-center justify-center gap-3 ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          <span className="flex items-center gap-1 opacity-70">
            <Phone className="h-3 w-3" style={{ color: theme.accent }} />
            <span
              className="h-1 w-10 rounded-full"
              style={{ backgroundColor: withAlpha(theme.textColor, 0.25) }}
            />
          </span>
          <span className="flex items-center gap-1 opacity-70">
            <Mail className="h-3 w-3" style={{ color: theme.accent }} />
            <span
              className="h-1 w-12 rounded-full"
              style={{ backgroundColor: withAlpha(theme.textColor, 0.25) }}
            />
          </span>
        </div>
      );
    case 'dark':
      return (
        <div
          className={`flex shrink-0 items-center justify-between gap-2 ${pad}`}
          style={{ backgroundColor: '#111111' }}
        >
          <span className="truncate font-heading text-[10px] font-black text-white">{theme.storeName}</span>
          <span className="flex gap-2">
            <span className="h-1 w-6 rounded-full bg-white/40" />
            <span className="h-1 w-6 rounded-full bg-white/40" />
          </span>
        </div>
      );
    case 'minimal':
    default:
      return (
        <div
          className={`flex shrink-0 items-center justify-center ${pad}`}
          style={{ backgroundColor: theme.cardBg }}
        >
          <span className="truncate text-[7px] font-bold opacity-60">© 2026 {theme.storeName}</span>
        </div>
      );
  }
};

/**
 * The whole miniature storefront: header + hero + categories + products +
 * footer + cart, driven by the template's real axes. Rendered identically
 * in the desktop frame (16/10) and the phone frame (own width, no scaling,
 * eager images when compact) — so the cover always shows the structure the
 * bought store gets.
 */
const MiniStorefront: React.FC<MiniProps> = ({ theme, compact, t }) => (
  <div
    className="relative flex min-h-0 flex-1 flex-col"
    style={{ backgroundColor: theme.bgPage }}
  >
    <MiniHeader theme={theme} compact={compact} t={t} />
    <MiniHero theme={theme} compact={compact} t={t} />
    <MiniCategories theme={theme} compact={compact} t={t} />
    <div
      className="flex min-h-0 flex-1 flex-col justify-center overflow-hidden px-2 py-1.5 sm:px-2.5"
      style={{ backgroundColor: theme.bgPage }}
    >
      <MiniProducts theme={theme} compact={compact} t={t} />
    </div>
    <MiniFooter theme={theme} compact={compact} t={t} />
    <MiniCart theme={theme} compact={compact} t={t} />
  </div>
);

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Public component: the angled dual-device collage of a showcase card
// (Task 6 clarification, 2026-12-06; phone frame reworked Task 2, 2026-12-06;
// axis-driven MiniStorefront 2026-12-06, Item 3).
//
// Like the Easy Orders cards: a desktop preview tilted at a slight angle
// with a phone mockup overlapping it, on the template's own accent-tinted
// background (not EO's pale green). BOTH frames render the same
// MiniStorefront — the template's real layout axes — the desktop frame at
// 16/10 with the DotsBar browser chrome above it, the phone frame at its
// own width (`absolute inset-0`, no scaling, mirroring the desktop frame's
// proven structure; the 390px `transform: scale()` version never painted
// live). The cover is the structure the bought store gets.
// ---------------------------------------------------------------------------

interface TemplateCardCompositionProps {
  template: StudioTemplateMeta;
  onPreviewClick?: () => void;
  // Item 8 — favorites heart. Optional so older call sites keep working;
  // when onToggleFavorite is absent the heart is not rendered. Rendered
  // as a <span role="button"> (not a <button>) because the home grid
  // nests this composition inside a <button> — a nested button would be
  // invalid HTML and would double-fire the card click.
  isFavorite?: boolean;
  onToggleFavorite?: (id: string) => void;
}

export const TemplateCardComposition: React.FC<TemplateCardCompositionProps> = ({
  template,
  onPreviewClick,
  isFavorite,
  onToggleFavorite,
}) => {
  const { t } = useLanguage();
  const theme = templateCardTheme(template);
  return (
    <div
      onClick={onPreviewClick}
      className="template-collage fx-grain relative w-full cursor-pointer select-none overflow-hidden px-4 pt-5 pb-16 sm:pb-20"
      style={{ backgroundColor: withAlpha(theme.accent, 0.1), color: theme.textColor }}
    >
      {/* Free badge on the preview (the template ships free with the package). */}
      <span
        className="absolute top-2 right-3 z-20 rounded-full px-2.5 py-1 text-[10px] font-black shadow"
        style={{ backgroundColor: theme.accent, color: theme.onAccent }}
      >
        {t('showcase.023')}
      </span>
      {/* Item 8 — favorites heart, top-left corner opposite the free badge
          so it never covers the angled collage. stopPropagation keeps it
          from opening the Studio / preview underneath. */}
      {onToggleFavorite && (
        <span
          role="button"
          tabIndex={0}
          aria-pressed={isFavorite === true}
          aria-label={t('showcase.004')}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(template.id);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              onToggleFavorite(template.id);
            }
          }}
          className="absolute top-2 left-3 z-20 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 border-[#0F0F0F] bg-white shadow-[-2px_2px_0px_#0F0F0F] transition-transform hover:scale-110 active:scale-95"
        >
          <Heart
            className={`h-4 w-4 ${isFavorite ? 'fill-[#D9722B] text-[#D9722B]' : 'text-[#0F0F0F]'}`}
          />
        </span>
      )}
      {/* Desktop frame, tilted at a slight angle: browser chrome + the real mini storefront. */}
      <div className="template-collage-desktop relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-black/10 bg-white shadow-xl">
        <div className="absolute inset-0 flex flex-col">
          <DotsBar bg={theme.cardBg} />
          <MiniStorefront theme={theme} compact={false} t={t} />
        </div>
      </div>
      {/* Phone frame overlapping the desktop's bottom-left corner. The same
          mini storefront renders at the frame's own width (`absolute
          inset-0`, no scaling) — mirroring the desktop frame's proven
          structure. */}
      <div
        className="template-collage-phone absolute bottom-3 left-4 z-10 w-[132px] overflow-hidden rounded-[1.4rem] border-[3px] border-black/80 bg-white shadow-2xl sm:w-[150px]"
        style={{ aspectRatio: '9 / 19' }}
      >
        <div className="absolute inset-0 flex flex-col">
          <MiniStorefront theme={theme} compact t={t} />
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// MARKETPLACE GALLERY (Worker E, 2026-12-10).
//
// The gallery page no longer uses the angled collage above for its cards:
// the spec's anatomy is a locked 16:10 stage, so the same real
// MiniStorefront is re-exposed in three stage shapes, all driven by the
// template's real layout axes + real demo products (no screenshots, no
// new images, no full StorefrontPreview mount per card):
//   - TemplateDesktopStage: full-bleed desktop render, 145% tall so the
//     card hovers auto-scroll it (see .mk-stage-scroll in index.css).
//   - TemplateMobileStage: palette-tinted stage with TWO pure-CSS
//     iPhone 13 frames — home (compact MiniStorefront) + checkout sheet.
//   - TemplateLiveStorefront: the bare mini storefront at full size,
//     for the preview modal (mounted only when opened).
// MkIPhone is the shared iPhone 13 frame (notch + 9:41 status bar +
// home indicator), sized in cqw so it is exact at any width — the same
// proportions as the Studio's 1:1 frame (190px notch on a 390px phone).
// ---------------------------------------------------------------------------

/** Pure-CSS iPhone 13 frame. Children fill the screen (absolute inset-0).
 *
 * The WRAPPER owns `container-type: inline-size` — NOT the frame itself.
 * Container query units on an element resolve against its nearest ANCESTOR
 * container: an element can never be its own query container. When the
 * frame carried both the container and its own cqw padding / radius /
 * shadow, those resolved against the viewport (1cqw = 19.2px at 1920px),
 * so the frame's padding ballooned to ~50px a side and crushed the screen
 * to a ~29px sliver — the "black arches + thin white strip" gallery bug.
 * The wrapper is exactly the phone width, so every cqw value below now
 * resolves against the phone itself at any size (129px card phones and
 * the 390px modal phone alike). `className` (e.g. the modal's w-[390px])
 * goes on the wrapper, which is the sized box. */
export const MkIPhone: React.FC<{
  children: React.ReactNode;
  className?: string;
  /** Dark storefront content -> white status text/icons. */
  statusDark?: boolean;
}> = ({ children, className, statusDark }) => (
  <div className={`mk-iphone-wrap ${className ?? ''}`}>
    <div className="mk-iphone">
      {/* Side buttons (decorative): mute + volume left, power right. */}
      <div aria-hidden="true" className="mk-iphone-btn" style={{ left: '-0.5cqw', top: '14.2%', height: '2.8%' }} />
      <div aria-hidden="true" className="mk-iphone-btn" style={{ left: '-0.5cqw', top: '19%', height: '4.7%' }} />
      <div aria-hidden="true" className="mk-iphone-btn" style={{ left: '-0.5cqw', top: '25.1%', height: '4.7%' }} />
      <div aria-hidden="true" className="mk-iphone-btn" style={{ right: '-0.5cqw', top: '20.1%', height: '6.6%' }} />
      <div className="mk-iphone-screen">
        <div className="absolute inset-0 flex flex-col overflow-hidden">{children}</div>
        {/* Status bar: 9:41 + signal/wifi/battery, split around the notch. */}
        <div
          className="mk-iphone-status"
          dir="ltr"
          style={{ color: statusDark ? '#FFFFFF' : '#111111' }}
        >
          <span>9:41</span>
          <span className="flex items-center gap-[1cqw]">
            <Signal strokeWidth={2.5} />
            <Wifi strokeWidth={2.5} />
            <BatteryFull strokeWidth={1.5} />
          </span>
        </div>
        {/* iPhone 13 notch: wide, with earpiece slot + front camera lens. */}
        <div aria-hidden="true" className="mk-iphone-notch">
          <div aria-hidden="true" className="mk-iphone-earpiece" />
          <div aria-hidden="true" className="mk-iphone-camera" />
        </div>
        <div aria-hidden="true" className="mk-iphone-home" />
      </div>
    </div>
  </div>
);

/**
 * Miniature checkout sheet for the left phone: the template's REAL first
 * two demo products with real prices, a COD total and the platform's real
 * payment methods (InstaPay / Vodafone Cash, same pair MiniFooter's
 * payment variant shows). Labels are Arabic demo-store content, like the
 * mockup's other store copy — client store content is not translated.
 *
 * VERTICAL BUDGET: the phone is taller than the 16:10 stage, so the
 * stage's bottom edge cuts the sheet ~207px into the screen at desktop
 * card widths and ~185px at a 390px viewport (the sheet phone also sits
 * 14px lower). The rhythm below is deliberately tight — 16px thumbs,
 * 2px gaps, tight leading — so the title, both products, totals, the
 * confirm CTA *and* the payment pills all clear that cut at both
 * widths. Loosen any of these and the CTA/pills slide under the edge.
 */
const MiniCheckoutSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const items = [theme.products[0], theme.products[1 % theme.products.length]];
  const subtotal = items.reduce((sum, p) => sum + p.price, 0);
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      style={{ backgroundColor: theme.bgPage, color: theme.textColor }}
    >
      <div
        className="flex shrink-0 items-center justify-between px-2.5 pt-1 pb-0.5"
        style={{ backgroundColor: theme.cardBg }}
      >
        <span className="truncate font-heading text-[10px] font-black">{theme.storeName}</span>
        <X className="h-3 w-3 shrink-0 opacity-60" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-0.5 px-2.5 py-1">
        <div className="shrink-0">
          <div className="text-[11px] font-black leading-tight">إتمام الطلب</div>
          <div className="text-[7px] font-bold leading-tight opacity-60">الدفع عند الاستلام</div>
        </div>
        {items.map((p) => (
          <div
            key={p.id}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border px-1.5 py-0.5"
            style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.14) }}
          >
            <img
              src={theme.previewImage}
              alt={p.name}
              className="h-4 w-4 shrink-0 rounded-md object-cover"
              loading="lazy"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[7px] leading-tight font-bold">{p.name}</div>
              <div className="text-[6px] leading-tight opacity-60">×1</div>
            </div>
            <span className="shrink-0 font-mono text-[7px] font-black" style={{ color: theme.accent }}>
              {formatPrice(p)}
            </span>
          </div>
        ))}
        <div className="flex shrink-0 flex-col gap-0 border-t pt-1" style={{ borderColor: withAlpha(theme.textColor, 0.12) }}>
          <div className="flex items-center justify-between text-[7px] font-bold leading-tight opacity-70">
            <span>المجموع الفرعي</span>
            <span className="font-mono">{subtotal} ج.م</span>
          </div>
          <div className="flex items-center justify-between text-[7px] font-bold leading-tight opacity-70">
            <span>التوصيل</span>
            <span>مجاني</span>
          </div>
          <div className="flex items-center justify-between text-[8px] font-black leading-tight">
            <span>الإجمالي</span>
            <span className="font-mono" style={{ color: theme.accent }}>{subtotal} ج.م</span>
          </div>
        </div>
        <span
          className="flex shrink-0 items-center justify-center rounded-full py-1 text-center text-[8px] font-black leading-tight"
          style={{ backgroundColor: theme.accent, color: theme.onAccent }}
        >
          تأكيد الطلب — الدفع عند الاستلام
        </span>
        <div className="flex shrink-0 items-center justify-center gap-1">
          {['InstaPay', 'Vodafone Cash'].map((m) => (
            <span
              key={m}
              className="rounded-full border px-1.5 py-0 text-[6px] font-black leading-tight"
              style={{ borderColor: withAlpha(theme.textColor, 0.2) }}
              dir="ltr"
            >
              {m}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};

/**
 * Desktop stage: full-bleed live desktop storefront (browser chrome +
 * the real mini storefront), 145% tall inside the 16/10 stage so the
 * card hover auto-scrolls it — see .mk-stage-scroll in index.css.
 */
export const TemplateDesktopStage: React.FC<{ template: StudioTemplateMeta }> = ({ template }) => {
  const { t } = useLanguage();
  const theme = templateCardTheme(template);
  return (
    <div
      className="absolute inset-0 overflow-hidden"
      style={{ backgroundColor: theme.bgPage }}
    >
      <div className="mk-stage-scroll flex flex-col">
        <DotsBar bg={theme.cardBg} />
        <MiniStorefront theme={theme} compact={false} t={t} />
      </div>
    </div>
  );
};

/**
 * Mobile stage: the stage cross-tints to the template's own palette
 * (accent wash over bgPage, radial vignette) with TWO upright iPhone 13
 * frames side-by-side — right phone (higher) = storefront home, left
 * phone (lower) = product/checkout sheet. Both phones show the real
 * live renders, scaled by the frame itself (cqw), never a full
 * StorefrontPreview per phone per card.
 */
export const TemplateMobileStage: React.FC<{ template: StudioTemplateMeta }> = ({ template }) => {
  const { t } = useLanguage();
  const theme = templateCardTheme(template);
  return (
    <div
      className="absolute inset-0 overflow-hidden"
      style={{
        background: `radial-gradient(130% 100% at 50% 0%, ${withAlpha(theme.accent, theme.dark ? 0.34 : 0.24)}, ${theme.bgPage} 72%)`,
      }}
    >
      {/* Subtle radial vignette so the phones sit in the tint. */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(120% 120% at 50% 50%, transparent 55%, rgba(0,0,0,0.14) 100%)' }}
      />
      <div className="mk-phones absolute inset-x-0 top-1 flex items-start justify-center gap-2 px-2">
        <div className="mk-phone mk-phone-home w-[37%]">
          <MkIPhone statusDark={theme.dark}>
            <MiniStorefront theme={theme} compact t={t} />
          </MkIPhone>
        </div>
        <div className="mk-phone mk-phone-sheet w-[37%]">
          <MkIPhone statusDark={theme.dark}>
            <MiniCheckoutSheet theme={theme} />
          </MkIPhone>
        </div>
      </div>
    </div>
  );
};

/**
 * The bare mini storefront at full size, for the preview modal only
 * (mounted when the modal opens, never in the grid). The modal wraps
 * it in a scrollable container, so it fills at least the viewport and
 * grows with its content.
 */
export const TemplateLiveStorefront: React.FC<{
  template: StudioTemplateMeta;
  compact?: boolean;
}> = ({ template, compact = false }) => {
  const { t } = useLanguage();
  const theme = templateCardTheme(template);
  return (
    <div
      className="flex min-h-full flex-col"
      style={{ backgroundColor: theme.bgPage }}
    >
      <MiniStorefront theme={theme} compact={compact} t={t} />
    </div>
  );
};

// ---------------------------------------------------------------------------
// SHARED MARKETPLACE CARD (Worker 2, home-strip unification, 2026-12-11).
//
// The gallery card, extracted verbatim from TemplatesShowcasePage so the
// home strip ("قوالب المتاجر الحية") and the #/templates gallery render
// the SAME card from the SAME component — one source of truth, no copied
// markup to drift apart again. Previously the home strip used the older
// TemplateCardComposition angled collage (tilted desktop frame + one
// overlapping phone, name-only caption, whole card a <button>), while the
// gallery used the locked 16:10 stage + dual MkIPhone frames + full
// footer + action rows — the mismatch Kareem's 2026-12-11 iPhone
// screenshots caught. Both call sites now render this component; the
// only per-site differences are the props: the gallery passes its live
// previewMode + stagger delay, the home strip pins previewMode="mobile"
// (it has no mode switcher; mobile is the mode Kareem compared, and the
// phone-first audience's view) and no stagger.
// ---------------------------------------------------------------------------

// The 22 most recently added templates (2026-12-10): Batch 14
// (Athar, Diya, Madar, Nawah, Port, Meter, Safo, Rashfa) + the
// 14-template push (Mihwar, Nasaq, Kadr, Sabk, Fariq, Riwaq, Sarh, Nada,
// Hal, Naseej, Chroma, Ard, Numo, VoltLab). See the tier note in
// TemplatesShowcasePage: no tier/isPro field exists in StudioTemplateMeta,
// so the pill is مجاني for all templates and جديد for these ids.
export const NEW_TEMPLATE_IDS: ReadonlySet<string> = new Set([
  'athar', 'diya', 'madar', 'nawah', 'port', 'meter', 'safo', 'rashfa',
  'mihwar', 'nasaq', 'kadr', 'sabk', 'fariq', 'riwaq', 'sarh', 'nada',
  'hal', 'naseej', 'chroma', 'ard', 'numo', 'voltlab',
]);

export interface TemplateMarketplaceCardProps {
  template: StudioTemplateMeta;
  previewMode: PreviewMode;
  isFavorite: boolean;
  isNew: boolean;
  isDarkMode: boolean;
  /** Stagger for the site-reveal entrance (gallery only). */
  animationDelayMs?: number;
  onPreview: (template: StudioTemplateMeta) => void;
  onUseTemplate: (template: StudioTemplateMeta) => void;
  onToggleFavorite: (id: string) => void;
}

export const TemplateMarketplaceCard: React.FC<TemplateMarketplaceCardProps> = ({
  template,
  previewMode,
  isFavorite,
  isNew,
  isDarkMode,
  animationDelayMs,
  onPreview,
  onUseTemplate,
  onToggleFavorite,
}) => {
  const { t } = useLanguage();
  const theme = templateCardTheme(template);
  const niche = storeNicheForTemplate(TEMPLATE_NICHES_MAP[template.id], template.category, template.id);

  // Cursor tilt on template cards (desktop only). The pointer position
  // over a card writes --rx / --ry (max ±2deg); the .fx-tilt-card rule
  // turns them into a small rotateX/rotateY, so the card follows the
  // cursor like a physical card being held. Touch pointers and
  // prefers-reduced-motion are ignored — the card stays flat.
  const handleCardPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--ry', `${(px * 4).toFixed(2)}deg`);
    el.style.setProperty('--rx', `${(-py * 4).toFixed(2)}deg`);
  };
  const handleCardPointerLeave = (e: React.PointerEvent<HTMLElement>) => {
    e.currentTarget.style.setProperty('--rx', '0deg');
    e.currentTarget.style.setProperty('--ry', '0deg');
  };

  return (
    <article
      onPointerMove={handleCardPointerMove}
      onPointerLeave={handleCardPointerLeave}
      className={`site-reveal fx-tilt-card group relative flex flex-col rounded-[20px] border border-[var(--mk-hairline)] bg-[var(--mk-card)] p-3.5 shadow-[0_8px_20px_-12px_rgba(20,21,23,0.14)] transition-all duration-300 hover:-translate-y-1 hover:border-[1.5px] hover:border-[#F97316] hover:shadow-[0_18px_36px_-16px_rgba(20,21,23,0.28)] motion-reduce:transform-none`}
      style={animationDelayMs !== undefined ? { animationDelay: `${animationDelayMs}ms` } : undefined}
    >
      {/* Locked 16:10 preview stage. */}
      <div className="relative aspect-[16/10] overflow-hidden rounded-[14px]">
        {previewMode === 'desktop' ? (
          <TemplateDesktopStage template={template} />
        ) : (
          <TemplateMobileStage template={template} />
        )}
        {/* Hover action capsule (fine pointers only — touch
            gets the always-visible thumb row below). */}
        <div className="mk-action-capsule absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
          <div className="marketplace-liquid-glass flex items-center gap-1.5 rounded-full p-1.5">
            <button
              type="button"
              onClick={() => onPreview(template)}
              className="fx-btn flex items-center gap-1.5 rounded-full px-3 py-2 text-[11px] font-black whitespace-nowrap text-[#141517] transition-colors hover:bg-black/5"
            >
              <ArrowUpLeft className="h-3.5 w-3.5" />
              <span>
                {previewMode === 'desktop' ? t('gallery.livePreview') : t('gallery.mobilePreview')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onUseTemplate(template)}
              className="fx-btn flex items-center gap-1.5 rounded-full bg-[#F97316] px-3 py-2 text-[11px] font-black whitespace-nowrap text-white transition-colors hover:bg-[#EA580C]"
            >
              <span>{t('gallery.useTemplate')}</span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Metadata footer — strictly below the stage, never
          overlaid on the artwork. */}
      <div className="flex flex-col gap-1 px-1 pt-3.5">
        <h3 className="truncate text-[15px] leading-snug font-black" dir="auto">
          {template.name} — {templateDisplayName(template.nameEn)}
        </h3>
        <p className="truncate text-xs font-bold" style={{ color: 'var(--mk-muted)' }}>
          {t(`categories.${niche}`)} • {t(`layoutChooser.family.${theme.family}`)}
        </p>
        <div className="flex items-center gap-2 pt-1.5">
          <div className="ms-auto flex items-center gap-2">
            {isNew ? (
              <span className="rounded-full border border-[#F97316]/30 bg-[#F97316]/10 px-2.5 py-1 text-[11px] font-black whitespace-nowrap text-[#C2410C] dark:text-[#FDBA74]">
                🔥 {t('gallery.tierNew')}
              </span>
            ) : (
              <span className="rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-2.5 py-1 text-[11px] font-black whitespace-nowrap text-[#0B7A55] dark:text-[#6EE7B7]">
                {t('gallery.tierFree')}
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                playClick();
                onToggleFavorite(template.id);
              }}
              aria-pressed={isFavorite}
              aria-label={t('showcase.004')}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-transform hover:scale-110 active:scale-95 ${
                isDarkMode
                  ? 'border-[#2A2A2A] bg-[#262626]'
                  : 'border-[var(--mk-hairline)] bg-white'
              }`}
            >
              <Heart
                key={isFavorite ? 'liked' : 'unliked'}
                className={`h-4 w-4 ${
                  isFavorite
                    ? 'mk-heart-pop fill-[#F97316] text-[#F97316]'
                    : 'text-slate-400'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Zone 6 — always-visible thumb-action row (touch). */}
        <div className="mk-thumb-actions grid grid-cols-2 gap-2 pt-2 lg:hidden">
          <button
            type="button"
            onClick={() => onPreview(template)}
            className={`fx-btn flex items-center justify-center gap-1.5 rounded-full border px-3 py-2.5 text-xs font-black active:scale-95 ${
              isDarkMode
                ? 'border-[#2A2A2A] bg-[#262626] text-white'
                : 'border-[var(--mk-hairline)] bg-white text-[#141517]'
            }`}
          >
            <ArrowUpLeft className="h-4 w-4 text-[#F97316]" />
            <span>
              {previewMode === 'desktop' ? t('gallery.livePreview') : t('gallery.mobilePreview')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onUseTemplate(template)}
            className="fx-btn flex items-center justify-center gap-1.5 rounded-full bg-[#F97316] px-3 py-2.5 text-xs font-black text-white active:scale-95"
          >
            <span>{t('gallery.useTemplate')}</span>
            <ArrowLeft className="h-4 w-4" />
          </button>
        </div>
      </div>
    </article>
  );
};
