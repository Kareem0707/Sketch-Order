// Per-section style variants (2026-12-06).
//
// The Studio offers 10+ distinct choices per section. The 42 LAYOUT_PRESETS
// still use only the ORIGINAL axis values (their axes assignments are
// untouched); the extra values below are offered as per-axis OVERRIDES in
// the Studio's "تخصيص الهيكل" dropdowns and ride inside
// CustomStoreConfig.layoutOverrides, so they travel Studio -> order ->
// approval -> live store exactly like any other override (OwnerAdminPage
// stamps layoutOverrides through; no approval change needed for them).
//
// Each new value maps to a STRUCTURAL BASE (one of the original values)
// via normalizeAxes(), so every existing structural branch keeps working
// unchanged: the renderers key off the normalized axes, and the variant's
// visible difference comes from the root classes in sectionVariantClasses()
// plus the `.store-*` hooks, styled in index.css ("SECTION VARIANTS").
// Values whose base renders nothing in a slot (top-bar / drawer -> base
// 'header-only') get their own small JSX branch in both renderers instead.
//
// Counts (original -> now): header 5 -> 10, hero 6 -> 10,
// categories 6 -> 10, products 6 -> 10, cart 4 -> 10, footer 4 -> 10.

import type { LayoutAxes } from '../types';

// ---------------------------------------------------------------------------
// Base mapping: new value -> the original value whose structure it reuses.
// ---------------------------------------------------------------------------

const HEADER_BASE: Record<string, LayoutAxes['header']> = {
  centered: 'minimal',
  'split-nav': 'standard',
  'dark-bar': 'standard',
  compact: 'standard',
  announcement: 'standard',
  // Module 4 header styles (2026-12-13) -> structural base. The base
  // keeps every existing branch working (Studio mobile header, Tenant
  // header, tabs offsets); the style's visible identity comes from
  // StorefrontHeader (desktop + Studio/demo mobile) and the
  // sv-header-* token rules in index.css (Tenant + legacy branches).
  'apple-liquid-glass': 'minimal',
  'split-dynamic-island': 'hamburger',
  'frosted-edge-glass': 'minimal',
  'obsidian-floating-bar': 'dark-bar',
  'luxury-centered-editorial': 'centered',
  'announcement-ticker-glass': 'announcement',
  'command-search-header': 'standard',
  'broadsheet-ink-masthead': 'centered',
  'transparent-overlay-hero': 'transparent',
  'minimal-corner-docks': 'logo-only',
};

/** The 10 Module 4 header styles, in Studio picker order. */
export const HEADER_STYLES = [
  'apple-liquid-glass',
  'split-dynamic-island',
  'frosted-edge-glass',
  'obsidian-floating-bar',
  'luxury-centered-editorial',
  'announcement-ticker-glass',
  'command-search-header',
  'broadsheet-ink-masthead',
  'transparent-overlay-hero',
  'minimal-corner-docks',
] as const;

export type HeaderStyle = (typeof HEADER_STYLES)[number];

/** True when the raw header value is a Module 4 style (not legacy). */
export function isHeaderStyle(value: string): value is HeaderStyle {
  return (HEADER_STYLES as readonly string[]).includes(value);
}

const HERO_BASE: Record<string, LayoutAxes['hero']> = {
  'minimal-text': 'banner',
  countdown: 'slider',
  'split-reverse': 'split',
  gradient: 'full-bleed',
};

const CATEGORIES_BASE: Record<string, LayoutAxes['categories']> = {
  circles: 'pills',
  'chips-outline': 'pills',
  'scroll-cards': 'tiles',
  vertical: 'list',
};

const PRODUCTS_BASE: Record<string, LayoutAxes['products']> = {
  'grid-4': 'grid-3',
  // QA 2026-12-14 (worker C): carousel must survive normalization —
  // mapping it to 'rows' made every `axes.products === 'carousel'`
  // branch in Studio/Tenant dead code, so picking كاروسيل rendered rows.
  carousel: 'carousel',
  'compact-rows': 'rows',
  masonry: 'gallery',
};

const CART_BASE: Record<string, LayoutAxes['cart']> = {
  'floating-pill': 'floating',
  'mini-bar': 'sticky-bar',
  'checkout-bar': 'sticky-bar',
  'top-bar': 'header-only',
  drawer: 'header-only',
  'center-fab': 'floating',
};

const FOOTER_BASE: Record<string, LayoutAxes['footer']> = {
  'links-columns': 'minimal',
  social: 'trust',
  payment: 'newsletter',
  'big-cta': 'minimal',
  contact: 'minimal',
  dark: 'minimal',
};

/** Structural base for one axis value (original values map to themselves). */
export function axisBase<K extends keyof LayoutAxes>(axis: K, value: LayoutAxes[K]): LayoutAxes[K] {
  const map =
    axis === 'header'
      ? HEADER_BASE
      : axis === 'hero'
        ? HERO_BASE
        : axis === 'categories'
          ? CATEGORIES_BASE
          : axis === 'products'
            ? PRODUCTS_BASE
            : axis === 'cart'
              ? CART_BASE
              : FOOTER_BASE;
  return ((map as Record<string, string>)[value as string] ?? value) as LayoutAxes[K];
}

/** Resolve raw axes (preset + overrides) to the structural axes the
 *  renderers branch on. The raw values stay available for the variant
 *  classes / JSX branches (see sectionVariantClasses). */
export function normalizeAxes(raw: LayoutAxes): LayoutAxes {
  return {
    header: axisBase('header', raw.header),
    hero: axisBase('hero', raw.hero),
    categories: axisBase('categories', raw.categories),
    products: axisBase('products', raw.products),
    cart: axisBase('cart', raw.cart),
    footer: axisBase('footer', raw.footer),
  };
}

// ---------------------------------------------------------------------------
// Root variant classes: one `sv-<axis>-<value>` class per NEW value, so
// index.css can style that section distinctly in BOTH renderers (the
// classes go on the preview root / live-store root; the sections carry
// `.store-header` / `.store-hero` / `.store-categories` /
// `.store-products` / `.store-cart` / `.store-footer` hooks).
// ---------------------------------------------------------------------------

const NEW_VALUES: Record<keyof LayoutAxes, readonly string[]> = {
  header: ['centered', 'split-nav', 'dark-bar', 'compact', 'announcement', ...HEADER_STYLES],
  hero: ['minimal-text', 'countdown', 'split-reverse', 'gradient'],
  categories: ['circles', 'chips-outline', 'scroll-cards', 'vertical'],
  products: ['grid-4', 'carousel', 'compact-rows', 'masonry'],
  cart: ['floating-pill', 'mini-bar', 'checkout-bar', 'top-bar', 'drawer', 'center-fab'],
  footer: ['links-columns', 'social', 'payment', 'big-cta', 'contact', 'dark'],
};

/** Space-separated root classes for the raw axes ('' when no new value). */
export function sectionVariantClasses(raw: LayoutAxes): string {
  const out: string[] = [];
  (Object.keys(NEW_VALUES) as (keyof LayoutAxes)[]).forEach((axis) => {
    const v = raw[axis];
    if ((NEW_VALUES[axis] as readonly string[]).includes(v)) out.push(`sv-${axis}-${v}`);
  });
  return out.join(' ');
}

/** True when the raw axes use at least one new (non-preset) variant value. */
export function hasSectionVariant(raw: LayoutAxes): boolean {
  return sectionVariantClasses(raw).length > 0;
}
