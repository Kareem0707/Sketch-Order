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
// Images: every product thumb renders the template's REAL demo product
// imageUrl (DEFAULT_PRODUCTS_MAP / buildFallbackProducts — the same source
// the live store uses); the hero alone keeps previewImage because it IS
// the cover. No hue-rotate fake variety: a mini storefront that used to
// show 6 <img> / 1 distinct src (Sketch modal) now shows one distinct src
// per product. Phone frame: a compact storefront at the frame's own width,
// no scaling (the 390px `transform: scale()` version never painted live —
// pure white on every card despite the content being in the DOM; reworked
// 2026-12-06 to mirror the desktop frame's proven `absolute inset-0`
// structure). Safe-area: MkIPhone-hosted phone content (MiniStorefront
// with the safeArea prop, checkout sheet, Phone 2 archetype sheets)
// starts with an 11.3cqw (~44px @390) spacer painted in the store's
// bgPage, so the 9:41 status bar + notch overlay empty space and the
// store header never sits under the notch (MkIPhone itself is
// theme-agnostic, so the theme-aware children own the spacer's colour
// — see the MkIPhone contract note below). The modal does NOT get the
// spacer: its RealisticIPhone13Frame already owns a dedicated 44px
// status-bar row.
// Phone 2 (gallery left phone): no longer a cloned checkout sheet — one
// of 8 archetype screens (editorial / bento / filmstrip / vs / vault /
// monolith / botanical / cinematic), picked by signature paradigm, then
// paradigm core lists, then layout family; the checkout sheet survives
// only as the unreachable fallback. Sizing is container-driven: the mini
// storefront root is a @container and `sm:` viewport breakpoints inside
// it became @[40rem] container queries, so a 390px phone renders the
// same at a 1440 viewport as at a 390 viewport.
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
  Check,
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
  Star,
  Timer,
  Truck,
  User,
  Wifi,
  X,
  Zap,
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

const formatPrice = (p: CustomProduct): string => `${p.price} ج.م`;

/**
 * Product thumb aspect (unified renderer, C1): locked to the product's
 * field, never a stretched fixed height. 4/5 for fashion / editorial /
 * furniture (and everything else by default); square for small hard
 * goods — watches / electronics / cosmetics.
 */
export function thumbAspect(theme: TemplateCardTheme): string {
  const cat = theme.template.category;
  if (cat === 'electronics' || cat === 'beauty' || theme.template.id.includes('watch')) {
    return 'aspect-square';
  }
  return 'aspect-[4/5]';
}

/**
 * Root Fix 4 — footer display title (exact logic): strip any "(...)"
 * suffix from the Arabic name, trim; if the clean Arabic name is empty
 * or equals the clean English display name (case-insensitive) return the
 * English name; else "Arabic — English" ("كوانت — Quant", never
 * "كوانت (Quant) — Quant").
 */
export function formatTemplateDisplayTitle(nameAr: string, nameEn?: string): string {
  const cleanAr = nameAr
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanEn = nameEn ? templateDisplayName(nameEn) : '';
  if (!cleanAr || !cleanEn || cleanAr.toLowerCase() === cleanEn.toLowerCase()) {
    return cleanEn || cleanAr;
  }
  return `${cleanAr} — ${cleanEn}`;
}

/** Notch safe-area height: 44px on a 390px phone, in container units so
 * it scales with the phone (11.3cqw ≈ 44px @390, ~13px on a 115px card
 * phone — the notch itself is 7.7cqw tall, so this always clears it). */
const SAFE_AREA_H = 'h-[11.3cqw]';

/** One-line CTA chip (anti-clutter law: buttons never wrap). 44px tall
 * on a 390px phone (h-11), clamped so it stays tappable-but-proportional
 * on a ~115px card phone. */
const OneLineCta: React.FC<{ theme: TemplateCardTheme; children: React.ReactNode }> = ({
  theme,
  children,
}) => (
  <span
    className="flex h-[clamp(20px,11.3cqw,44px)] shrink-0 items-center justify-center truncate rounded-full px-[clamp(4px,2cqw,12px)] text-[clamp(6px,2.2cqw,8px)] font-black whitespace-nowrap"
    style={{ backgroundColor: theme.accent, color: theme.onAccent }}
  >
    {children}
  </span>
);

// ---------------------------------------------------------------------------
// PHONE 2 ARCHETYPES (unified renderer, C1).
//
// The gallery's left phone used to render MiniCheckoutSheet for EVERY
// template — same structure, only products/prices/accent differed.
// It now renders one of 8 archetype screens, each with genuinely
// different structure, built from the template's REAL products, names,
// prices and theme vars. Mapping rule (in order):
//   1. signature paradigm (paradigms 1–4, one template each),
//   2. paradigm 5–8 core lists,
//   3. cinematic for cinehome + any dark-theme template (computed theme,
//      never the template name — all-store is named dark but computes
//      light bgPage #EAEDED, so it is NOT cinematic),
//   4. layout-family fallback.
// The checkout sheet survives only as the fallback when nothing matches
// — with the family fallback covering all 6 families that cannot happen.
// ---------------------------------------------------------------------------

export type Phone2Archetype =
  | 'editorial'
  | 'bento'
  | 'filmstrip'
  | 'vs'
  | 'vault'
  | 'monolith'
  | 'botanical'
  | 'cinematic'
  | 'checkout';

/** Paradigms 1–4: one signature template each. */
const SIGNATURE_ARCHETYPE: Record<string, Exclude<Phone2Archetype, 'checkout'>> = {
  nasaq: 'editorial',
  mihwar: 'bento',
  teko: 'bento', // bentoHero hero-only — still the bento paradigm
  kadr: 'filmstrip',
  fariq: 'vs',
};

/** Paradigm 5 — vault-drop: numbered sneaker/streetwear editions. */
const VAULT_IDS: ReadonlySet<string> = new Set([
  'kicks', 'sneaker-soul', 'stylish-shoes', 'volt-sport', 'ourfit-streetwear', 'cero', 'kode',
]);
/** Paradigm 6 — monolith-configurator: watches / furniture craft. */
const MONOLITH_IDS: ReadonlySet<string> = new Set(['sarh', 'watch-studio', '3legant-furniture']);
/** Paradigm 7 — spatial-botanical: plants / beauty / grocery routines. */
const BOTANICAL_IDS: ReadonlySet<string> = new Set([
  'nabta-plants', 'plantly-plants', 'flower-delivery', 'glowy-skincare',
  'glowify', 'yousuf-beauty', 'rose-beauty', 'shopery-grocery',
]);

/** Layout-family fallback (step 4): every family maps to an archetype. */
const FAMILY_ARCHETYPE: Record<StoreLayout, Exclude<Phone2Archetype, 'checkout'>> = {
  editorial: 'editorial',
  lookbook: 'editorial',
  gallery: 'cinematic',
  market: 'bento',
  classic: 'bento',
  menu: 'filmstrip',
};

export function phone2ArchetypeFor(theme: TemplateCardTheme): Phone2Archetype {
  const id = theme.template.id;
  const sig = SIGNATURE_ARCHETYPE[id];
  if (sig) return sig;
  if (VAULT_IDS.has(id)) return 'vault';
  if (MONOLITH_IDS.has(id)) return 'monolith';
  if (BOTANICAL_IDS.has(id)) return 'botanical';
  if (id === 'cinehome' || theme.dark) return 'cinematic';
  return FAMILY_ARCHETYPE[theme.family] ?? 'checkout';
}

/** Deterministic per-template serial ("087") from the template id — the
 * vault sheet's edition number differs per template instead of cloning
 * one fixed number across every card. */
function serialFor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return String((h % 90) + 10).padStart(3, '0');
}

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
    className="flex h-5 shrink-0 items-center gap-1.5 border-b border-black/10 px-2.5 @[40rem]:h-6"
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
    className="inline-block shrink-0 rounded-full px-2 py-0.5 text-[7px] font-black whitespace-nowrap @[40rem]:text-[8px]"
    style={{ backgroundColor: theme.accent, color: theme.onAccent }}
  >
    {children}
  </span>
);

/** One product thumb card: the REAL product image + name + accent price.
 * The thumb is aspect-locked (4/5 or square, see thumbAspect) and
 * object-cover — never a fixed-height strip stretched across the row.
 * Every aspect-locked <img> in this file also carries overflow-hidden:
 * when an image fails to load, Chrome renders its alt text as content
 * and the text's min-content height OVERRIDES the aspect ratio (a broken
 * 16/10 thumb ballooned to 144px in headless verification) — overflow
 * makes the img a scroll container (min-content 0), so the ratio governs
 * and the alt text is clipped instead of breaking the layout. The same
 * applies to the Phone 2 sheet images below. `stage` (desktop-stage
 * window only): the thumb fills a cqw-height box instead — the stage's
 * 145% scroll window cannot hold aspect-locked thumbs at desktop widths
 * without pushing the footer out of the window permanently (see
 * MiniProducts). `extraClassName` gates the wide-count extras
 * (`hidden @[24rem]:flex`): they show only in phone-width containers
 * (≥24rem), so card phones keep the narrow count. */
const ProductMiniCard: React.FC<{
  theme: TemplateCardTheme;
  product: CustomProduct;
  /** Desktop-stage window: height-fitting thumb (see note above). */
  stage?: boolean;
  extraClassName?: string;
  /** Phone frame: eager, so the image is in the first paint. */
  eager?: boolean;
}> = ({ theme, product, stage, extraClassName, eager }) => (
  <div
    className={`flex min-w-0 flex-col overflow-hidden rounded-xl border ${extraClassName ?? ''}`}
    style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.14) }}
  >
    <img
      src={product.imageUrl}
      alt={product.name}
      className={stage ? 'h-[18cqw] w-full overflow-hidden object-cover' : `w-full overflow-hidden object-cover ${thumbAspect(theme)}`}
      loading={eager ? 'eager' : 'lazy'}
    />
    <div className="min-w-0 px-1.5 py-1">
      <div className="truncate text-[7px] font-bold @[40rem]:text-[8px]" style={{ color: theme.textColor }}>
        {product.name}
      </div>
      <div className="font-mono text-[7px] font-black @[40rem]:text-[8px]" style={{ color: theme.accent }}>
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
  /**
   * Desktop-stage window (TemplateDesktopStage only): the 16/10 stage
   * with its 145% hover-scroll window is height-constrained, so the hero
   * is shorter and product thumbs fit the window (see MiniHero /
   * MiniProducts). The modal and the phones are NOT stage windows — they
   * get the full contract (generous hero, aspect-locked thumbs).
   */
  stage?: boolean;
  /**
   * Notch safe-area (MkIPhone-hosted content ONLY): renders the 11.3cqw
   * spacer above the header. Pass it only where the frame's status bar
   * + notch OVERLAY the content — i.e. inside MkIPhone (gallery
   * phones). Do NOT pass it for TemplateLiveStorefront: the modal's
   * RealisticIPhone13Frame owns a dedicated 44px status-bar row above
   * its scrollable screen, so a spacer there would double the band.
   * The collage phone has no notch at all, so it never passes it either.
   */
  safeArea?: boolean;
  /**
   * Scrollable full-size context (TemplateLiveStorefront ONLY — the
   * preview modal / live store, whose container scrolls to reveal the
   * whole storefront): the products wrapper keeps its full content
   * height (shrink-0). Without it the wrapper is the only shrinkable
   * child, so in a height-constrained container it absorbs ALL the
   * excess and the products clip to ~113px while the modal scrolls an
   * almost-empty box (measured 2026-12-11: wrapper 113px vs grid
   * 1709px in the desktop modal). Gallery phones + desktop stage +
   * collage do NOT pass it: their fixed peek windows WANT the wrapper
   * to collapse so the footer/cart stay visible inside the frame.
   */
  scrollable?: boolean;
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
      className={`truncate font-heading font-black tracking-wide ${compact ? 'text-[10px]' : 'text-[12px] @[40rem]:text-sm'}`}
      style={{ color: theme.textColor }}
    >
      {theme.storeName}
    </span>
  );
  // Balance spacer (centres the name when the cart is not in the header).
  // In compact mode the phone is ~74px wide — the spacer would crush the
  // store name to ~0px (CineHome rendered as "…Home"); the name takes the
  // full row instead and the bag (when present) is the only other item.
  const bagOrSpacer = cartInHeader ? (
    <MiniBag theme={theme} compact={compact} />
  ) : compact ? null : (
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
      className="flex shrink-0 items-center justify-between gap-2 px-[clamp(10px,4cqw,16px)] py-2"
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
          {compact ? null : <span className="w-6 shrink-0" />}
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
          className="flex shrink-0 flex-col px-[clamp(10px,4cqw,16px)] pt-2"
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
          className="flex shrink-0 items-center justify-between gap-2 px-[clamp(10px,4cqw,16px)] py-2"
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
          <div className="flex items-center justify-between gap-2 px-[clamp(10px,4cqw,16px)] py-1.5">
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

/** Hero in the preset's own variant. 'none' = no hero, products first.
 * The cover keeps previewImage — it IS the cover (see the file header);
 * only the product thumbs below it had to stop repeating it.
 *
 * Layout contract (C1): generous, agency-grade MIN-heights in container
 * units — never thin strips. The desktop modal was 1280×80 (16:1); the
 * modal phone hero was 64px. cqw resolves against the mini storefront
 * root (the @container), so the hero scales with the render width at any
 * viewport: ~117px on a 390px phone, 320px max on a 1280px modal.
 * `stage` (desktop-stage window) keeps a shorter hero so the footer
 * survives the stage's 145% scroll window. */
const MiniHero: React.FC<MiniProps> = ({ theme, compact, t, stage }) => {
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
      <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-2 p-2 @[40rem]:p-2.5">
        <span className="truncate font-heading text-[11px] font-black tracking-wide text-white drop-shadow @[40rem]:text-[13px]">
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
    <p className="truncate text-[7px] font-bold text-white/85 @[40rem]:text-[8px]">{theme.template.description}</p>
  );
  const tall = stage ? 'min-h-[20cqw]' : 'min-h-[clamp(72px,30cqw,320px)]';
  const short = stage ? 'min-h-[16cqw]' : 'min-h-[clamp(56px,22cqw,320px)]';
  const textOnly = stage ? 'min-h-[12cqw]' : 'min-h-[clamp(48px,16cqw,140px)]';
  const countdownH = stage ? 'min-h-[18cqw]' : 'min-h-[clamp(64px,26cqw,260px)]';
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
            {heroName(compact ? 'text-[11px]' : 'text-[13px] @[40rem]:text-base')}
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
            <div className="mt-1">{heroName(compact ? 'text-[12px]' : 'text-[14px] @[40rem]:text-lg')}</div>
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
            className="font-heading text-[11px] font-black leading-snug @[40rem]:text-[13px]"
            style={{ color: theme.textColor }}
          >
            {theme.storeName}
          </div>
          <p className="line-clamp-2 text-[7px] leading-relaxed opacity-70 @[40rem]:text-[8px]">
            {theme.template.description}
          </p>
          <span
            className="mt-0.5 inline-flex w-fit items-center rounded-full px-2 py-1 text-[7px] font-black whitespace-nowrap @[40rem]:text-[8px]"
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
            {heroName(compact ? 'text-[12px]' : 'text-[13px] @[40rem]:text-base')}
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
            <div className="mt-1">{heroName(compact ? 'text-[12px]' : 'text-[13px] @[40rem]:text-base')}</div>
          </div>
        </div>
      );
    case 'minimal-text':
      return (
        <div
          className={`flex shrink-0 flex-col items-start justify-center gap-1 px-[clamp(10px,4cqw,16px)] ${textOnly}`}
          style={{ backgroundColor: theme.bgPage }}
        >
          <div
            className="font-heading text-[12px] font-black @[40rem]:text-sm"
            style={{ color: theme.textColor }}
          >
            {theme.storeName}
          </div>
          <p className="w-full truncate text-[7px] font-bold opacity-70 @[40rem]:text-[8px]">
            {theme.template.description}
          </p>
          <span className="h-0.5 w-8 rounded-full" style={{ backgroundColor: theme.accent }} />
        </div>
      );
    case 'countdown':
      return (
        <div className={`relative shrink-0 overflow-hidden ${countdownH}`}>
          {img()}
          <div className="absolute inset-0 bg-black/55" />
          {overlayHead}
          <div className="absolute inset-0 z-10 flex items-center justify-between gap-2 p-2.5">
            <div className="min-w-0">
              <div className="truncate font-heading text-[11px] font-black text-white @[40rem]:text-[13px]">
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
            <div className="mt-1">{heroName(compact ? 'text-[12px]' : 'text-[13px] @[40rem]:text-base')}</div>
            {desc}
          </div>
        </div>
      );
  }
};

/** Category navigation in the preset's own variant.
 * Tiles show the REAL product photo for that category (one distinct src
 * per tile) — never the hero image with a hue filter again. Tiles are
 * aspect-[16/10] (the old h-11/h-12 strip was 416×48, 8.67:1, in the
 * desktop modal); circles stay round via aspect-square at a clamped
 * width so they never become ellipses or overflow narrow phones. */
const MiniCategories: React.FC<MiniProps> = ({ theme, compact }) => {
  const { axes } = theme;
  const all = [0, 1, 2, 3].map((i) => theme.categories[i % theme.categories.length]);
  const wrap = (children: React.ReactNode) => (
    <div
      className="flex shrink-0 items-center gap-[clamp(4px,2cqw,8px)] overflow-hidden px-[clamp(10px,4cqw,16px)] py-1.5"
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
            className="truncate text-[8px] font-bold @[40rem]:text-[9px]"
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
          className="grid shrink-0 grid-cols-3 gap-[clamp(6px,3cqw,12px)] px-[clamp(10px,4cqw,16px)] py-1.5"
          style={{ backgroundColor: theme.bgPage }}
        >
          {all.slice(0, 3).map((c, i) => {
            const p = theme.products[i % theme.products.length];
            return (
              <div
                key={`${c}-${i}`}
                className={`relative overflow-hidden ${
                  round
                    ? 'mx-auto aspect-square w-[min(100%,clamp(48px,20cqw,120px))] rounded-full'
                    : 'aspect-[16/10] rounded-xl'
                }`}
              >
                <img
                  src={p.imageUrl}
                  alt={c}
                  className="absolute inset-0 h-full w-full object-cover"
                  loading={compact ? 'eager' : 'lazy'}
                />
                <div className="absolute inset-0 bg-black/35" />
                {!round && (
                  <span className="absolute inset-x-0 bottom-1 text-center text-[7px] font-black text-white @[40rem]:text-[8px]">
                    {c}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      );
    }
    case 'tabs':
      return (
        <div
          className="flex shrink-0 items-center gap-3 overflow-hidden border-b px-[clamp(10px,4cqw,16px)] py-1.5"
          style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.14) }}
        >
          {all.slice(0, compact ? 2 : 4).map((c, i) => (
            <span
              key={`${c}-${i}`}
              className="truncate border-b-2 pb-0.5 text-[8px] font-black @[40rem]:text-[9px]"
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
          className="flex w-full items-center justify-between rounded-lg border px-2 py-1 text-[8px] font-bold @[40rem]:text-[9px]"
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
          className="flex shrink-0 flex-col gap-1 px-[clamp(10px,4cqw,16px)] py-1.5"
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
            className={`shrink-0 truncate rounded-full px-2 py-0.5 text-[7px] font-black @[40rem]:text-[8px] ${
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

/** Product listing in the preset's own variant.
 *
 * Layout contract (C1): every thumb renders the REAL product.imageUrl
 * (never the hero image again); thumbs are aspect-locked via
 * ProductMiniCard (4/5 or square) with object-cover — the old fixed
 * h-8/h-9/h-10/h-16 stretched thumbs are gone. The grids size to their
 * content and flow top-to-bottom: no flex-1, no content-center, no
 * justify-evenly — the products wrapper in MiniStorefront is content
 * sized, so the 571px wrapper holding 82px of centred cards (the modal
 * phone's 60% void) cannot recur.
 *
 * Counts are container-driven: the narrow count fits a ~130px card phone;
 * the wide count (a second row) appears only in phone-width containers
 * (≥24rem: the 390px modal phone) via `hidden @[24rem]:flex` extras, so
 * the modal phone fills instead of ending in a 280px blank band, while
 * card phones and the desktop stage keep the narrow count.
 *
 * `stage` (desktop-stage window only): thumbs fit a cqw-height box and
 * the hero is shorter (see MiniHero) — the stage's 145% scroll window
 * cannot hold aspect-locked thumbs at desktop widths without pushing
 * the footer out of the window permanently. */
const MiniProducts: React.FC<MiniProps> = ({ theme, compact, t, stage }) => {
  const { axes } = theme;
  const prods = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => theme.products[i % theme.products.length]);
  /** Wide-count extras: hidden on card phones / the desktop stage. */
  const EXTRA = 'hidden @[24rem]:flex';
  const gap = 'gap-[clamp(6px,3cqw,12px)]';
  switch (axes.products) {
    case 'grid-3':
    case 'grid-4':
    case 'carousel': {
      const four = axes.products === 'grid-4';
      const narrow = four ? 4 : 3;
      const wide = four ? 8 : 6;
      return (
        <div className={`grid ${four ? 'grid-cols-4' : 'grid-cols-3'} ${gap}`}>
          {prods.slice(0, wide).map((p, i) => (
            <ProductMiniCard
              key={p.id}
              theme={theme}
              product={p}
              stage={stage}
              extraClassName={i >= narrow ? EXTRA : undefined}
              eager={compact}
            />
          ))}
        </div>
      );
    }
    case 'masonry':
      return (
        <div className={`grid grid-cols-2 items-start ${gap}`}>
          <ProductMiniCard theme={theme} product={prods[0]} stage={stage} eager={compact} />
          <div className={`flex flex-col ${gap}`}>
            <ProductMiniCard theme={theme} product={prods[1]} stage={stage} eager={compact} />
            <ProductMiniCard
              theme={theme}
              product={prods[2]}
              stage={stage}
              extraClassName={EXTRA}
              eager={compact}
            />
          </div>
        </div>
      );
    case 'large-cards': {
      const p0 = prods[0];
      return (
        <div
          className={`grid grid-cols-5 gap-2 overflow-hidden rounded-2xl border ${stage ? '' : 'aspect-[16/10]'}`}
          style={{ borderColor: withAlpha(theme.accent, 0.45), backgroundColor: theme.cardBg }}
        >
          <img
            src={p0.imageUrl}
            alt={p0.name}
            className="col-span-3 h-full w-full overflow-hidden object-cover"
            loading={compact ? 'eager' : 'lazy'}
          />
          <div className="col-span-2 flex min-w-0 flex-col justify-center gap-1 p-2">
            <AccentChip theme={theme}>{p0.category}</AccentChip>
            <div
              className="truncate font-heading text-[10px] font-black leading-snug @[40rem]:text-[12px]"
              style={{ color: theme.textColor }}
            >
              {p0.name}
            </div>
            <div className="font-mono text-[9px] font-black @[40rem]:text-[10px]" style={{ color: theme.accent }}>
              {formatPrice(p0)}
            </div>
            <span
              className="mt-0.5 inline-flex w-fit items-center gap-1 rounded-full px-2 py-1 text-[7px] font-black whitespace-nowrap @[40rem]:text-[8px]"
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
      const rows = prods.slice(0, 4);
      return (
        <div className={`flex flex-col ${gap}`}>
          {rows.map((p, i) => (
            <div
              key={p.id}
              className={`flex items-center gap-2 border-b py-1 last:border-b-0 ${i >= 2 ? EXTRA : ''}`}
              style={{ borderColor: withAlpha(theme.textColor, 0.12) }}
            >
              <img
                src={p.imageUrl}
                alt={p.name}
                className="aspect-square w-[clamp(28px,9cqw,40px)] shrink-0 rounded-lg overflow-hidden object-cover"
                loading={compact ? 'eager' : 'lazy'}
              />
              <div className="min-w-0 flex-1">
                <div
                  className="truncate text-[8px] font-bold @[40rem]:text-[9px]"
                  style={{ color: theme.textColor }}
                >
                  {p.name}
                </div>
                <div className="truncate text-[7px] opacity-60">{p.category}</div>
              </div>
              {menu && (
                <span
                  className="mx-0.5 hidden flex-1 border-b border-dotted @[40rem]:block"
                  style={{ borderColor: withAlpha(theme.textColor, 0.35) }}
                />
              )}
              <span
                className="shrink-0 font-mono text-[8px] font-black @[40rem]:text-[9px]"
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
        <div className={`grid grid-cols-5 ${gap}`}>
          <div
            className={`relative col-span-3 overflow-hidden rounded-2xl ${stage ? 'h-[18cqw]' : thumbAspect(theme)}`}
          >
            <img
              src={p0.imageUrl}
              alt={p0.name}
              className="absolute inset-0 h-full w-full object-cover"
              loading={compact ? 'eager' : 'lazy'}
            />
            <span className="absolute right-2 bottom-2">
              <AccentChip theme={theme}>{theme.template.tag}</AccentChip>
            </span>
          </div>
          <div className="col-span-2 flex min-h-0 flex-col gap-[clamp(6px,3cqw,12px)]">
            {[p1, p2].map((p) => (
              <div key={p.id} className="relative min-h-0 flex-1 overflow-hidden rounded-2xl">
                <img
                  src={p.imageUrl}
                  alt={p.name}
                  className="absolute inset-0 h-full w-full object-cover"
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
        <div className={`grid grid-cols-2 ${gap}`}>
          {prods.slice(0, 4).map((p, i) => (
            <ProductMiniCard
              key={p.id}
              theme={theme}
              product={p}
              stage={stage}
              extraClassName={i >= 2 ? EXTRA : undefined}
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
  const pad = 'px-[clamp(10px,4cqw,16px)] py-1.5';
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
            className="truncate font-heading text-[13px] font-black tracking-wide @[40rem]:text-base"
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
 *
 * The root is a @container: every `sm:` viewport breakpoint inside the
 * mini components became an @[40rem] container query and every cqw size
 * below resolves against this root's width — a 390px phone renders the
 * same at a 1440 viewport as at a 390 viewport. When safeArea is set
 * (MkIPhone-hosted gallery phones) the storefront starts with the notch
 * safe-area spacer, so the 9:41 status bar + notch overlay empty bgPage
 * and the header never sits under the notch; the modal never sets it
 * because RealisticIPhone13Frame owns its own 44px status-bar row. The
 * products wrapper is content-sized and top-aligned (no flex-1, no
 * justify-center): products flow top-to-bottom and the wrapper can never
 * be a 571px box holding 82px of centred cards again.
 */
const MiniStorefront: React.FC<MiniProps> = ({ theme, compact, t, stage, safeArea, scrollable }) => (
  <div
    className="@container relative flex min-h-0 flex-1 flex-col"
    style={{ backgroundColor: theme.bgPage }}
  >
    {safeArea && (
      <div
        aria-hidden="true"
        className={`${SAFE_AREA_H} shrink-0`}
        style={{ backgroundColor: theme.bgPage }}
      />
    )}
    <MiniHeader theme={theme} compact={compact} t={t} />
    <MiniHero theme={theme} compact={compact} t={t} stage={stage} />
    <MiniCategories theme={theme} compact={compact} t={t} />
    <div
      data-mini-products
      className={`flex flex-col gap-[clamp(6px,3cqw,12px)] overflow-hidden px-[clamp(10px,4cqw,16px)] py-[clamp(6px,3cqw,12px)] ${scrollable ? 'shrink-0' : ''}`}
      style={{ backgroundColor: theme.bgPage }}
    >
      <MiniProducts theme={theme} compact={compact} t={t} stage={stage} />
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
        <div className="@container absolute inset-0 flex flex-col">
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
 * goes on the wrapper, which is the sized box.
 *
 * NOTCH SAFE-AREA (unified renderer, C1): the 9:41 status bar and the
 * notch are absolutely positioned OVER the screen top — children used to
 * start at y=0, so a centred store name sat entirely under the opaque
 * notch (CineHome @390: 62×18px of name hidden). The frame itself is
 * theme-agnostic and cannot paint the safe-area in the store's colour,
 * so every MkIPhone child owns it: MiniStorefront (safeArea prop) and
 * the Phone 2 archetype sheets / checkout sheet start with an 11.3cqw
 * (~44px @390) spacer in the store's bgPage (SAFE_AREA_H). The status
 * bar + notch overlay that empty band; the store header sits below it.
 * (The modal's RealisticIPhone13Frame is different: it owns a dedicated
 * 44px status-bar row above its scrollable screen, so TemplateLiveStorefront
 * never passes safeArea.) */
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
 * Miniature checkout sheet: the template's REAL first two demo products
 * with real photos, real prices, a COD total and the platform's real
 * payment methods (InstaPay / Vodafone Cash, same pair MiniFooter's
 * payment variant shows). Labels are Arabic demo-store content, like the
 * mockup's other store copy — client store content is not translated.
 *
 * FALLBACK ONLY (unified renderer, C1): the gallery's left phone used to
 * render this sheet for every template; it now renders one of the 8
 * Phone 2 archetype screens (see phone2ArchetypeFor). This sheet stays
 * as the fallback when a template matches no archetype — with the
 * layout-family fallback covering all 6 families that cannot happen.
 * The CTA is one line now ("تأكيد الطلب ←") — the old
 * "تأكيد الطلب — الدفع عند الاستلام" wrapped 2.8 lines.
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
        aria-hidden="true"
        className={`${SAFE_AREA_H} shrink-0`}
        style={{ backgroundColor: theme.bgPage }}
      />
      <div
        className="flex shrink-0 items-center justify-between px-[clamp(10px,4cqw,16px)] pt-1 pb-0.5"
        style={{ backgroundColor: theme.cardBg }}
      >
        <span className="truncate font-heading text-[10px] font-black">{theme.storeName}</span>
        <X className="h-3 w-3 shrink-0 opacity-60" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-0.5 px-[clamp(10px,4cqw,16px)] py-1">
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
              src={p.imageUrl}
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
        <OneLineCta theme={theme}>تأكيد الطلب ←</OneLineCta>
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

// ---------------------------------------------------------------------------
// PHONE 2 ARCHETYPE SHEETS (unified renderer, C1).
//
// Each sheet is a genuinely different structure — not a recolour — built
// from the template's REAL products, names, prices and theme vars. All
// sheets start with the notch safe-area spacer (SAFE_AREA_H) and share
// the SheetShell header (store name + close X). They render only in the
// gallery's left phone (~115px wide at a 390 viewport), so the rhythm is
// tight and every button is one line (OneLineCta). Vertical budget: the
// phones now fit inside the 16/10 stage (w-[25%]), so each sheet has the
// full phone height instead of being sliced by the stage edge.
// ---------------------------------------------------------------------------

/** Shared phone-sheet shell: safe-area + mini header. */
const SheetShell: React.FC<{ theme: TemplateCardTheme; children: React.ReactNode }> = ({
  theme,
  children,
}) => (
  <div
    className="flex min-h-0 flex-1 flex-col"
    style={{ backgroundColor: theme.bgPage, color: theme.textColor }}
  >
    <div
      aria-hidden="true"
      className={`${SAFE_AREA_H} shrink-0`}
      style={{ backgroundColor: theme.bgPage }}
    />
    <div
      className="flex shrink-0 items-center justify-between px-[clamp(10px,4cqw,16px)] pt-1 pb-0.5"
      style={{ backgroundColor: theme.cardBg }}
    >
      <span className="truncate font-heading text-[10px] font-black">{theme.storeName}</span>
      <X className="h-3 w-3 shrink-0 opacity-60" />
    </div>
    {children}
  </div>
);

/** Sheet body: tight top-to-bottom flow; the CTA is pushed to the bottom
 * with mt-auto so the sheet fills the phone instead of floating. The
 * horizontal padding is 6px at gallery-phone scale (the 25% phone's
 * screen is ~70px — 10px sides would leave a 50px body in which no
 * price or name fits); it grows to 16px in a full-size phone. */
const SHEET_BODY =
  'flex min-h-0 flex-1 flex-col gap-[clamp(4px,2cqw,8px)] px-[clamp(6px,2.5cqw,16px)] py-1.5';

/** Sheet CTA wrapper: pins the one-line CTA to the sheet bottom. */
const SheetCta: React.FC<{ theme: TemplateCardTheme; children: React.ReactNode }> = ({
  theme,
  children,
}) => (
  <div className="mt-auto shrink-0 pt-1">
    <OneLineCta theme={theme}>{children}</OneLineCta>
  </div>
);

/** 1 — Editorial Story / Lookbook Sheet (nasaq): big cover + headline +
 * numbered chapters, each a real product with its photo and price. */
const EditorialStorySheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const [p0, p1, p2] = [0, 1, 2].map((i) => theme.products[i % theme.products.length]);
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        <div className="relative shrink-0 overflow-hidden rounded-xl">
          <img src={p0.imageUrl} alt={p0.name} className="aspect-[16/10] w-full overflow-hidden object-cover" loading="lazy" />
          <span className="absolute right-1.5 bottom-1.5">
            <AccentChip theme={theme}>{theme.template.tag}</AccentChip>
          </span>
        </div>
        {[p1, p2].map((p, i) => (
          <div
            key={p.id}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border px-1.5 py-0.5"
            style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.14) }}
          >
            <span
              className="shrink-0 font-mono text-[8px] font-black"
              style={{ color: theme.accent }}
              dir="ltr"
            >
              0{i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[7px] leading-tight font-bold">{p.name}</div>
              <div className="font-mono text-[7px] font-black" style={{ color: theme.accent }}>
                {p.price} ج
              </div>
            </div>
          </div>
        ))}
        <SheetCta theme={theme}>تسوق الإطلالة ←</SheetCta>
      </div>
    </SheetShell>
  );
};

/** 2 — Bento Spec & Gallery Inspector (mihwar; teko): one big tile + a
 * 3-thumb gallery strip + a one-line name / rating / price spec line.
 * (Was: big tile + two spec tiles — at the 25% gallery phone the spec
 * tiles' content box is ~6px wide, so "490 ج.م" wrapped to 3 lines and
 * the sheet overflowed past the CTA. The spec line keeps the inspector
 * character with real price + rating in one truncating row.) */
const BentoSpecSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const [p0, p1, p2, p3] = [0, 1, 2, 3].map((i) => theme.products[i % theme.products.length]);
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        <img
          src={p0.imageUrl}
          alt={p0.name}
          className="aspect-[16/10] w-full shrink-0 rounded-xl overflow-hidden object-cover"
          loading="lazy"
        />
        <div className="grid shrink-0 grid-cols-3 gap-[clamp(4px,2cqw,8px)]">
          {[p1, p2, p3].map((p) => (
            <img
              key={p.id}
              src={p.imageUrl}
              alt={p.name}
              className="aspect-square w-full rounded-lg overflow-hidden object-cover"
              loading="lazy"
            />
          ))}
        </div>
        <div className="min-w-0 shrink-0">
          <div className="truncate text-[8px] font-black leading-tight">{p0.name}</div>
          <div className="flex items-center gap-0.5 truncate text-[7px] font-black">
            <Star className="h-2 w-2 shrink-0 fill-amber-400 text-amber-400" />
            <span className="shrink-0">{p0.rating ? p0.rating.toFixed(1) : 'جديد'}</span>
            <span className="shrink-0 font-mono" style={{ color: theme.accent }}>
              {p0.price} ج
            </span>
          </div>
        </div>
        <SheetCta theme={theme}>عرض المواصفات ←</SheetCta>
      </div>
    </SheetShell>
  );
};

/** 3 — Size & Kit Configurator Sheet (kadr): big photo + filmstrip with
 * an active frame + real size chips + "complete the kit" row. At the
 * 25% gallery phone the size chips only fit 3-across at h-4, the kit row
 * is stacked (name over price, no Plus — the row is 38px wide), and the
 * hero carries p0's price as an overlay chip. */
const FilmstripConfiguratorSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const [p0, p1, p2] = [0, 1, 2].map((i) => theme.products[i % theme.products.length]);
  const sizes = (p0.sizes ?? ['S', 'M', 'L']).slice(0, 3);
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        <div className="relative shrink-0 overflow-hidden rounded-xl">
          <img
            src={p0.imageUrl}
            alt={p0.name}
            className="aspect-[2/1] w-full overflow-hidden object-cover"
            loading="lazy"
          />
          <span
            className="absolute right-1.5 bottom-1.5 rounded-md px-1.5 py-0.5 font-mono text-[7px] font-black"
            style={{ backgroundColor: theme.cardBg, color: theme.accent }}
          >
            {formatPrice(p0)}
          </span>
        </div>
        <div className="flex shrink-0 gap-[clamp(4px,2cqw,8px)]">
          {[p0, p1, p2].map((p, i) => (
            <img
              key={p.id}
              src={p.imageUrl}
              alt={p.name}
              className={`aspect-[4/3] w-full flex-1 rounded-lg overflow-hidden object-cover ${
                i === 0 ? 'ring-2' : 'opacity-70'
              }`}
              style={i === 0 ? ({ '--tw-ring-color': theme.accent } as React.CSSProperties) : undefined}
              loading="lazy"
            />
          ))}
        </div>
        <div className="shrink-0">
          <div className="flex gap-0.5">
            {sizes.map((s, i) => (
              <span
                key={s}
                className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded-md border px-0.5 text-[7px] font-black"
                style={
                  i === 0
                    ? { backgroundColor: theme.accent, color: theme.onAccent, borderColor: theme.accent }
                    : { backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.2) }
                }
              >
                {s}
              </span>
            ))}
          </div>
        </div>
        <div
          className="min-w-0 shrink-0 rounded-xl border px-1.5 py-0.5"
          style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.14) }}
        >
          <div className="truncate text-[7px] font-bold">أكمل الطقم: {p1.name}</div>
          <div className="font-mono text-[7px] font-black" style={{ color: theme.accent }}>
            {formatPrice(p1)}
          </div>
        </div>
        <SheetCta theme={theme}>أضف للسلة ←</SheetCta>
      </div>
    </SheetShell>
  );
};

/** 4 — VS comparison screen (fariq): two real products head-to-head
 * with a VS badge, the cheaper one flagged, and the saving named. At
 * the 25% gallery phone each card is ~27px wide, so no price fits under
 * the thumbs — the verdict bar carries the cheaper name + the saving. */
const VsComparisonSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const [p0, p1] = [0, 1].map((i) => theme.products[i % theme.products.length]);
  const cheaper = p0.price <= p1.price ? p0 : p1;
  const saving = Math.abs(p0.price - p1.price);
  const card = (p: CustomProduct) => (
    <div
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border"
      style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.14) }}
    >
      <img src={p.imageUrl} alt={p.name} className="aspect-square w-full overflow-hidden object-cover" loading="lazy" />
      <div className="min-w-0 px-1 py-1">
        <div className="truncate text-[7px] font-bold">{p.name}</div>
      </div>
    </div>
  );
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        <div className="relative grid shrink-0 grid-cols-2 gap-[clamp(4px,2cqw,8px)]">
          {card(p0)}
          {card(p1)}
          <span
            className="absolute top-1/2 left-1/2 z-10 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-[8px] font-black shadow"
            style={{ backgroundColor: theme.accent, color: theme.onAccent }}
            dir="ltr"
          >
            VS
          </span>
        </div>
        <div
          className="min-w-0 shrink-0 rounded-xl border px-2 py-1"
          style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.accent, 0.45) }}
        >
          <div className="truncate text-[6px] font-bold">{cheaper.name}</div>
          <div className="truncate font-mono text-[6px] font-black" style={{ color: theme.accent }}>
            وفّر {saving} ج · الأرخص
          </div>
        </div>
        <SheetCta theme={theme}>قارن واطلب ←</SheetCta>
      </div>
    </SheetShell>
  );
};

/** 5 — Numbered Edition Serial Reserve Card (vault core): serial header
 * + countdown + 16:10 card with a frosted name/price overlay +
 * scarcity bar + reserve CTA. The serial is deterministic per template.
 * At the 25% gallery phone the serial and the countdown cannot share a
 * row (40px + 46px > 58px), so the countdown is one "05:12:30" chip. */
const VaultDropSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const [p0] = [0].map((i) => theme.products[i % theme.products.length]);
  const serial = serialFor(theme.template.id);
  const remaining = (Number(serial) % 14) + 6;
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        <div className="flex shrink-0 items-center justify-between">
          <span className="truncate font-heading text-[10px] font-black" dir="ltr">
            #{serial}/100
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1" dir="ltr">
          <span
            className="flex items-center gap-1 rounded-md px-1.5 py-0 font-mono text-[7px] font-black"
            style={{ backgroundColor: theme.cardBg, color: theme.accent }}
          >
            <Timer className="h-2.5 w-2.5" />
            05:12:30
          </span>
        </div>
        <div className="relative shrink-0 overflow-hidden rounded-xl">
          <img src={p0.imageUrl} alt={p0.name} className="aspect-[16/10] w-full overflow-hidden object-cover" loading="lazy" />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-1.5 pt-4">
            <div className="truncate text-[8px] font-black text-white">{p0.name}</div>
            <div className="font-mono text-[8px] font-black" style={{ color: '#FFFFFF' }}>
              {formatPrice(p0)}
            </div>
          </div>
        </div>
        <div className="shrink-0">
          <div className="flex items-center justify-between pb-0.5 text-[7px] font-bold">
            <span className="opacity-70">متبقي {remaining}/100</span>
            <span style={{ color: theme.accent }}>{remaining}%</span>
          </div>
          <div
            className="h-1.5 overflow-hidden rounded-full"
            style={{ backgroundColor: withAlpha(theme.textColor, 0.15) }}
          >
            <div className="h-full rounded-full" style={{ width: `${remaining}%`, backgroundColor: theme.accent }} />
          </div>
        </div>
        <SheetCta theme={theme}>احجز نسختك ←</SheetCta>
      </div>
    </SheetShell>
  );
};

/** 6 — Technical Craftsmanship & Build Summary (monolith core): angle
 * gallery with dots + a one-line spec (rating + price) + build bar.
 * At the 25% gallery phone the 3 spec cards were ~14px wide each — no
 * value fits — so the specs collapse to one truncating line and the
 * build bar carries the price. */
const MonolithCraftSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const [p0] = [0].map((i) => theme.products[i % theme.products.length]);
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        <div className="relative shrink-0 overflow-hidden rounded-xl">
          <img src={p0.imageUrl} alt={p0.name} className="aspect-[16/10] w-full overflow-hidden object-cover" loading="lazy" />
          <div className="absolute bottom-1.5 left-1/2 flex -translate-x-1/2 gap-1" dir="ltr">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="h-1 w-1 rounded-full"
                style={{ backgroundColor: i === 0 ? theme.accent : 'rgba(255,255,255,0.6)' }}
              />
            ))}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 truncate text-[6px] font-black">
          <Star className="h-2 w-2 shrink-0 fill-amber-400 text-amber-400" />
          <span className="shrink-0">{p0.rating ? p0.rating.toFixed(1) : 'جديد'}</span>
          <span className="shrink-0 opacity-50">·</span>
          <span className="shrink-0">{p0.category}</span>
          <span className="shrink-0 opacity-50">·</span>
          <span className="shrink-0 font-mono" style={{ color: theme.accent }}>
            {p0.price} ج
          </span>
        </div>
        <div
          className="shrink-0 rounded-xl border px-2 py-1"
          style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.14) }}
        >
          <div className="text-center font-mono text-[7px] font-black" style={{ color: theme.accent }}>
            {formatPrice(p0)}
          </div>
          <div
            className="mt-1 h-1 overflow-hidden rounded-full"
            style={{ backgroundColor: withAlpha(theme.textColor, 0.15) }}
          >
            <div className="h-full w-4/5 rounded-full" style={{ backgroundColor: theme.accent }} />
          </div>
        </div>
        <SheetCta theme={theme}>اطلب بالمواصفات ←</SheetCta>
      </div>
    </SheetShell>
  );
};

/** 7 — Routine / Room Bundle Builder (botanical core): 3-step visual
 * routine cards with checkmarks + a bundle discount bar (-15%). At the
 * 25% gallery phone a step row holds a check + a name only (thumb +
 * price + "الخطوة N" do not fit in 46px), and the bundle bar is two
 * short lines — the saving, not the struck-through sum, is the point. */
const BotanicalBundleSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const [p0, p1, p2] = [0, 1, 2].map((i) => theme.products[i % theme.products.length]);
  const steps = [p0, p1, p2];
  const sum = steps.reduce((s, p) => s + p.price, 0);
  const discount = Math.round(sum * 0.15);
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        {steps.map((p) => (
          <div
            key={p.id}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border px-1.5 py-0.5"
            style={{ backgroundColor: theme.cardBg, borderColor: withAlpha(theme.textColor, 0.14) }}
          >
            <span
              className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full"
              style={{ backgroundColor: theme.accent, color: theme.onAccent }}
            >
              <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[7px] leading-tight font-bold">{p.name}</div>
            </div>
          </div>
        ))}
        <div
          className="shrink-0 rounded-xl px-2 py-0.5"
          style={{ backgroundColor: theme.accent, color: theme.onAccent }}
        >
          <div className="truncate text-[7px] font-bold">الباقة كاملة</div>
          <div className="truncate pt-0.5 text-[6px] font-black">وفّر {discount} ج (-15%)</div>
        </div>
        <SheetCta theme={theme}>أضف الباقة ←</SheetCta>
      </div>
    </SheetShell>
  );
};

/** 8 — Immersive Product Showcase & Quick-Bag Drawer (cinematic core):
 * dark glass preview + glowing CTA + quick-bag rows + a COD / InstaPay
 * -5% compact pill. Glass tints follow the theme (dark glass on dark
 * stores, light glass on light ones) — the archetype is picked by the
 * COMPUTED theme, never the template name. At the 25% gallery phone the
 * bag rows are thumb + name (prices live in the glass overlay), and the
 * two pills collapse to one "InstaPay -5% · COD" pill. */
const CinematicShowcaseSheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  const [p0, p1] = [0, 1].map((i) => theme.products[i % theme.products.length]);
  return (
    <SheetShell theme={theme}>
      <div className={SHEET_BODY}>
        <div className="relative shrink-0 overflow-hidden rounded-xl">
          <img src={p0.imageUrl} alt={p0.name} className="aspect-[16/9] w-full overflow-hidden object-cover" loading="lazy" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
          <div
            className="absolute inset-x-1.5 bottom-1.5 rounded-lg px-1.5 py-1"
            style={{ backgroundColor: withAlpha(theme.cardBg, 0.82), color: theme.textColor }}
          >
            <div className="truncate text-[8px] font-black leading-tight">{p0.name}</div>
            <div className="font-mono text-[8px] font-black" style={{ color: theme.accent }}>
              {formatPrice(p0)}
            </div>
          </div>
        </div>
        <div className="shrink-0">
          {[p0, p1].map((p) => (
            <div key={p.id} className="flex items-center gap-1.5 border-b py-0.5 last:border-b-0" style={{ borderColor: withAlpha(theme.textColor, 0.12) }}>
              <img src={p.imageUrl} alt={p.name} className="h-3.5 w-3.5 shrink-0 rounded-md object-cover" loading="lazy" />
              <div className="min-w-0 flex-1 truncate text-[7px] font-bold">{p.name}</div>
            </div>
          ))}
        </div>
        <div className="mt-auto shrink-0 pt-1">
          <span
            className="flex h-[clamp(20px,11.3cqw,44px)] items-center justify-center gap-1 truncate rounded-full px-[clamp(4px,2cqw,12px)] text-[clamp(6px,2.2cqw,8px)] font-black whitespace-nowrap"
            style={{
              backgroundColor: theme.accent,
              color: theme.onAccent,
              boxShadow: `0 0 18px ${withAlpha(theme.accent, 0.65)}`,
            }}
          >
            <Zap className="h-3 w-3 shrink-0" />
            اطلب الآن ←
          </span>
          <div className="flex items-center justify-center gap-1">
            <span
              className="truncate rounded-full border px-1 py-0.5 text-[5px] font-black"
              style={{ borderColor: withAlpha(theme.textColor, 0.2) }}
            >
              InstaPay -5%·COD
            </span>
          </div>
        </div>
      </div>
    </SheetShell>
  );
};

/** Phone 2 switch: archetype screen for the template, checkout sheet
 * only as the unreachable fallback. */
const Phone2Sheet: React.FC<{ theme: TemplateCardTheme }> = ({ theme }) => {
  switch (phone2ArchetypeFor(theme)) {
    case 'editorial':
      return <EditorialStorySheet theme={theme} />;
    case 'bento':
      return <BentoSpecSheet theme={theme} />;
    case 'filmstrip':
      return <FilmstripConfiguratorSheet theme={theme} />;
    case 'vs':
      return <VsComparisonSheet theme={theme} />;
    case 'vault':
      return <VaultDropSheet theme={theme} />;
    case 'monolith':
      return <MonolithCraftSheet theme={theme} />;
    case 'botanical':
      return <BotanicalBundleSheet theme={theme} />;
    case 'cinematic':
      return <CinematicShowcaseSheet theme={theme} />;
    case 'checkout':
    default:
      return <MiniCheckoutSheet theme={theme} />;
  }
};

/**
 * Desktop stage: full-bleed live desktop storefront (browser chrome +
 * the real mini storefront), 145% tall inside the 16/10 stage so the
 * card hover auto-scrolls it — see .mk-stage-scroll in index.css.
 * `stage` keeps the render inside the 145% window (shorter hero,
 * height-fitting thumbs) — the full contract would push the footer out
 * of the window permanently.
 */
export const TemplateDesktopStage: React.FC<{ template: StudioTemplateMeta }> = ({ template }) => {
  const { t } = useLanguage();
  const theme = templateCardTheme(template);
  return (
    <div
      className="absolute inset-0 overflow-hidden"
      style={{ backgroundColor: theme.bgPage }}
    >
      <div className="mk-stage-scroll @container flex flex-col">
        <DotsBar bg={theme.cardBg} />
        <MiniStorefront theme={theme} compact={false} t={t} stage />
      </div>
    </div>
  );
};

/**
 * Mobile stage: the stage cross-tints to the template's own palette
 * (accent wash over bgPage, radial vignette) with TWO upright iPhone 13
 * frames side-by-side — right phone (higher) = storefront home, left
 * phone (lower) = Phone 2 archetype screen (Phone2Sheet: editorial /
 * bento / filmstrip / vs / vault / monolith / botanical / cinematic —
 * the checkout sheet survives only as the unreachable fallback).
 * Both phones show the real live renders, scaled by the frame itself
 * (cqw), never a full StorefrontPreview per phone per card.
 *
 * PHONE FIT (unified renderer, C1): the phones are w-[25%] — at 37%
 * they extended 47–61px below the 205px stage and the bottom product
 * cards were sliced mid-card. At 25% the full phone (home indicator
 * included) fits the 16/10 stage at every card width, hover float
 * included (phone height is 19.3/9 of its width; the sheet phone's
 * 14px stagger is inside the budget at 25%).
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
        <div className="mk-phone mk-phone-home w-[25%]">
          <MkIPhone statusDark={theme.dark}>
            <MiniStorefront theme={theme} compact t={t} safeArea />
          </MkIPhone>
        </div>
        <div className="mk-phone mk-phone-sheet w-[25%]">
          <MkIPhone statusDark={theme.dark}>
            <Phone2Sheet theme={theme} />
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
      <MiniStorefront theme={theme} compact={compact} t={t} scrollable />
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
// previewMode + stagger delay, the home strip passes its own live
// previewMode (ModeSwitcher beside the "قوالب المتاجر الحية" heading,
// default mobile — the mode Kareem compared, and the phone-first
// audience's view) and no stagger.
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
          {formatTemplateDisplayTitle(template.name, template.nameEn)}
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
