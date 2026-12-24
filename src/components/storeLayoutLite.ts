// Storefront layout presets + design-world resolution, WITHOUT the
// template catalog (Pass B bundle, BUN-01). Moved verbatim from
// studioData.ts; studioData re-exports these names and keeps
// catalog-backed wrappers (storeLayoutFor / resolveStoreLayout /
// resolveDesignWorld) for Studio/portal/admin. The live storefront
// imports THIS module plus its own template's lite meta
// (templateLite.ts) and never downloads the 144-template catalog.
//
// This module must NEVER import studioData.ts.

import type { CartAxis, CustomStoreConfig, LayoutAxes, TemplateId } from '../types';
import {
  isDesignWorldId,
  type DesignWorldId,
} from '../config/design-world-ids';

/** Resolve a store's world from config + the template's stamped
 *  world (lite meta): config wins, else template, else zen. */
export function resolveDesignWorldLite(
  config: CustomStoreConfig | null | undefined,
  templateWorld: string | undefined,
): DesignWorldId {
  if (isDesignWorldId(config?.designWorld)) return config.designWorld;
  return isDesignWorldId(templateWorld) ? templateWorld : 'zen-minimal';
}

/** Root token class for the store's world (dw-font only while the
 *  merchant has not picked their own font). */
export function designWorldClassForLite(
  config: CustomStoreConfig | null | undefined,
  templateWorld: string | undefined,
): string {
  const world = resolveDesignWorldLite(config, templateWorld);
  return config?.fontFamily ? `dw-${world}` : `dw-${world} dw-font`;
}

// STEP 4: world CSS vars load per-world via storeLiteLoaders
// (designWorldLite/<id>.ts) — the DESIGN_WORLDS table no longer
// rides the live-store static closure through this module.

// -------------------------------------------------------------
// STOREFRONT LAYOUT FAMILIES — the structural skeleton of the store
// itself (header/nav, hero, categories, product listing, cart place-
// ment). The template CARDS already vary;
// these families vary the STORES, so two bought stores look genuinely
// different, not just different colours.
// -------------------------------------------------------------

// Layout axes live in src/types/index.ts (single source of truth — see the
// note there); re-exported here so renderers can import everything layout
// related from './studioData'.
export type { HeaderAxis, HeroAxis, CategoriesAxis, ProductsAxis, CartAxis, FooterAxis, LayoutAxes } from '../types';

/** Stable hash (same style as the card layoutVariantFor): same id → same value. */
function storeLayoutHash(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 37 + id.charCodeAt(i)) >>> 0;
  return h;
}

/** One storefront layout preset: a named, curated combination of axes. */
// STEP 4: full preset tables (names/descs) live in layoutPresets.ts
// for Studio/portal/admin; re-exported here so existing imports
// keep working (tree-shaken out of the live-store closure). The
// store resolves axes from the compact generated table instead.
export {
  LAYOUT_PRESETS,
  PARADIGM_PRESETS,
  type LayoutPreset,
  type StoreLayout,
} from './layoutPresets';
import type { StoreLayout } from './layoutPresets';
import { LAYOUT_AXES_LITE, LAYOUT_AXES_VOCAB } from './layoutAxesLite';

const PARADIGM_PRESET_IDS = new Set([
  'apple-bento-showcase', 'luxury-runway-lookbook', 'vault-drop-brutalist',
  'swiss-editorial-grid', 'botanical-organic-soft', 'magazine-story-shop',
  'spatial-liquid-glass', 'neo-brutalist-pop', 'minimal-zen-commerce',
  'dark-cinema-theatre', 'artisan-craft-market', 'hyper-conversion-pop',
]);

/** True when a preset id is a Module 6 paradigm. */
export function isParadigmPreset(id: string | null | undefined): boolean {
  return !!id && PARADIGM_PRESET_IDS.has(id);
}

/** Root token class for the config's paradigm ('' when none). */
export function paradigmClassFor(config: CustomStoreConfig | null | undefined): string {
  return isParadigmPreset(config?.layoutPreset) ? `sv-paradigm-${config!.layoutPreset}` : '';
}

const familyOf = (id: string): string | undefined =>
  LAYOUT_AXES_VOCAB[LAYOUT_AXES_LITE[id]?.[0] ?? -1];
const MENU_PRESET_IDS = Object.keys(LAYOUT_AXES_LITE).filter(
  (id) => familyOf(id) === 'menu',
);
const NON_FOOD_PRESET_IDS = Object.keys(LAYOUT_AXES_LITE).filter(
  (id) => familyOf(id) !== 'menu' && familyOf(id) !== 'paradigm',
);

/** Preset for a preset id, or undefined when unknown. */
export function layoutPresetById(
  id: string,
): { id: string; family: StoreLayout; axes: LayoutAxes } | undefined {
  const row = LAYOUT_AXES_LITE[id];
  if (!row) return undefined;
  const v = (i: number) => LAYOUT_AXES_VOCAB[row[i]];
  return {
    id,
    family: v(0) as StoreLayout,
    axes: {
      header: v(1),
      hero: v(2),
      categories: v(3),
      products: v(4),
      cart: v(5),
      footer: v(6),
    } as LayoutAxes,
  };
}

/** Family of a preset id; 'classic' for unknown ids. */
export function layoutFamilyForPreset(presetId: string): StoreLayout {
  const family = familyOf(presetId);
  return family && family !== 'paradigm' ? (family as StoreLayout) : 'classic';
}

/**
 * Batch 13 (2026-12-09): explicit layout pins, checked BEFORE the hash
 * in storeLayoutFor. The plain hash lands the 7 new templates on
 * lookbook-4, editorial-5, editorial-2, lookbook-3, gallery-4, market-6
 * and classic-6 — every family EXCEPT menu. 'set' is pinned to 'menu-7'
 * so all 6 families are covered: Set is the Shop The Look builder, its
 * spec lists outfits in rows under a big on-model photo, which is
 * exactly menu-7 (minimal header, full-bleed hero, text-links, rows).
 * menu-7 uses products 'rows' (not 'menu-list'), so the coherence rule
 * "non-food presets never use menu-list" still holds.
 */
const STORE_LAYOUT_PINS: Partial<Record<TemplateId, string>> = {
  set: 'menu-7',
  // Teko (2026-12-09): pinned to 'market-3' so its horizontal category
  // filter pills render (market-3: standard header, banner hero, pills,
  // grid-2, sticky-bar, newsletter). The plain hash lands Teko on
  // editorial-6 (categories 'list'), which has no pill row.
  teko: 'market-3',
  // Athar (2026-12-10): pinned to 'lookbook-1' (Dark Lookbook: dark
  // hero, large cards, wordmark footer) — the closest fallback shape
  // to the obsidian/gold blinds stage if the feature ever unloads.
  athar: 'lookbook-1',
  // Diya (2026-12-10): pinned to 'editorial-2' (Bold Magazine: split
  // hero, large cards, wordmark footer) — the closest fallback shape
  // to the alabaster editorial dual-track.
  diya: 'editorial-2',
  // Madar (2026-12-10): pinned to 'gallery-2' (Bright Gallery: banner
  // hero, gallery products, floating cart) — the closest fallback shape
  // to the light gallery-canvas track.
  madar: 'gallery-2',
  // Nawah (2026-12-10): pinned to 'editorial-1' (Quiet Magazine:
  // full-bleed hero, large cards, minimal footer) — the closest
  // fallback shape to the paper-tech archive ledger.
  nawah: 'editorial-1',
  // Port (2026-12-10): pinned to 'gallery-5' (Dark Gallery: full-bleed
  // hero, gallery products, wordmark footer) — the closest fallback
  // shape to the dark OS desktop.
  port: 'gallery-5',
  // Meter (2026-12-10): pinned to 'classic-1' (Calm Classic: minimal
  // header, banner hero, pills, grid-3, minimal footer) — the closest
  // fallback shape to the light OS desktop.
  meter: 'classic-1',
  // Safo (2026-12-10): pinned to 'gallery-3' (Market Gallery:
  // logo-only header, no hero, list categories, grid-3, bottom-nav)
  // — the closest fallback shape to the light spatial canvas.
  safo: 'gallery-3',
  // Rashfa (2026-12-10): pinned to 'editorial-3' (Dark Magazine:
  // minimal header, dark hero, text-links categories, grid-3,
  // floating cart, newsletter footer) — the closest fallback shape
  // to the warm ceramic boutique.
  rashfa: 'editorial-3',
  // Batch 15 (2026-12-10): 7 distinct pins, none colliding with the
  // used set (Sketch gallery-6; Frame lookbook-4, Kaset editorial-5,
  // Set menu-7, Cero lookbook-3, Mada gallery-4, Kode market-6, Volt
  // classic-6, Kicks market-2, Teko market-3; Athar lookbook-1, Diya
  // editorial-2, Madar gallery-2, Nawah editorial-1, Port gallery-5,
  // Meter classic-1, Safo gallery-3, Rashfa editorial-3).
  nada: 'gallery-1',
  hal: 'market-1',
  naseej: 'lookbook-2',
  chroma: 'classic-3',
  ard: 'editorial-4',
  numo: 'classic-4',
  voltlab: 'market-5',
  // Mihwar (Batch 16, 2026-12-10): classic-2 — standard header, banner
  // hero, pills categories, grid-3 products, header-only cart.
  mihwar: 'classic-2',
  // Nasaq (Batch 16, 2026-12-10): pinned to 'editorial-6' (Gallery
  // Magazine: hamburger header, banner hero, list categories, gallery
  // products, bottom-nav cart, trust footer) — the closest fallback
  // shape to the broadsheet masthead + cover story.
  nasaq: 'editorial-6',
  // Kadr (Batch 16, 2026-12-10): pinned to 'lookbook-5' (Luxe Lookbook)
  // — the closest fallback shape to the 35mm film-archive storefront.
  kadr: 'lookbook-5',
  // Sabk (Batch 16, 2026-12-10): pinned to 'gallery-7' (Night
  // Gallery: dark hero, large cards, minimal header, wordmark
  // footer) — the closest fallback shape to the aluminum chapters
  // stage if the feature ever unloads.
  sabk: 'gallery-7',
  // Fariq (Batch 16, 2026-12-10): pinned to 'market-4' (Quick Market:
  // minimal header, slider hero, select categories, rows, floating
  // cart, trust footer) — the closest fallback shape to the dark VS
  // duel arena.
  fariq: 'market-4',
  // Riwaq (2026-12-10): pinned to 'market-7' (Dark Market: dark hero,
  // text-links categories, grid-2, sticky-bar, trust footer) — the
  // closest fallback shape to the bronze-on-paper ribbons stage if the
  // feature ever unloads.
  riwaq: 'market-7',
  // Sarh (Batch 16, 2026-12-10): light classic pin.
  sarh: 'classic-5',
  // Inferno (2026-12-15): pinned to 'menu-6' (Night Menu: transparent
  // header over dark hero, tabs, menu-list, floating cart, wordmark
  // footer) — the closest fallback shape to the dark-studio paradigm
  // and the cover's menu-family structure.
  inferno: 'menu-6',
  // Monolith (2026-12-16): dark lookbook fallback shape.
  monolith: 'lookbook-1',
  atelier: 'lookbook-1',
  stride: 'lookbook-1',
  nexus: 'lookbook-1',
  aether: 'lookbook-1',
  chrono: 'lookbook-1',
  'void-raw': 'lookbook-1',
  'kutla-studio': 'lookbook-1',
  'noise-street': 'lookbook-1',
};

/**
 * Storefront layout PRESET id for a template id. Pure and stable: the same
 * id always returns the same preset, in both the Studio preview
 * (StorefrontPreview) and the real bought store (TenantLiveStore), so what
 * Kareem sees in the Studio is exactly what the client gets.
 * Food templates (meta.category === 'food') get one of the 7 menu-family
 * presets; everything else spreads across the other 35 presets, except
 * the explicit pins in STORE_LAYOUT_PINS above (checked first). The plain
 * hash modulo covers all 42 presets across the 195 templates (verified
 * at 195 templates: min 1, max 10 templates per preset, no preset uncovered).
 */
export function storeLayoutForLite(
  templateId: string,
  category: string | undefined,
): string {
  const pinned = STORE_LAYOUT_PINS[templateId as TemplateId];
  if (pinned) return pinned;
  const h = storeLayoutHash(templateId);
  if (category === 'food') {
    return MENU_PRESET_IDS[h % MENU_PRESET_IDS.length];
  }
  return NON_FOOD_PRESET_IDS[h % NON_FOOD_PRESET_IDS.length];
}

/**
 * Resolve the effective layout axes for a store: the preset named by
 * config.layoutPreset when it is a known preset, otherwise the preset
 * derived from the template id via storeLayoutFor(templateId); then the
 * per-axis overrides in config.layoutOverrides are applied on top.
 * This is what both renderers call (Studio preview + live store).
 */
export function resolveStoreLayoutLite(
  config: CustomStoreConfig | null | undefined,
  templateId: string,
  category: string | undefined,
): LayoutAxes {
  const preset = (config?.layoutPreset ? layoutPresetById(config.layoutPreset) : undefined)
    ?? layoutPresetById(storeLayoutForLite(templateId, category));
  const base: LayoutAxes = preset?.axes ?? layoutPresetById('classic-1')!.axes;
  return { ...base, ...(config?.layoutOverrides ?? {}) };
}

/** True when the config carries at least one per-axis layout override. */
export function isCustomLayout(config: CustomStoreConfig | null | undefined): boolean {
  return !!config?.layoutOverrides && Object.keys(config.layoutOverrides).length > 0;
}

// ---------------------------------------------------------------------------
// Bottom-bar style resolution (moved from BottomBarSystem.tsx, Pass B:
// TenantLiveStore needs these pure helpers without statically pulling
// the motion-powered bar component into the store chunk; the bar
// itself is React.lazy there. BottomBarSystem re-exports them.)
// ---------------------------------------------------------------------------
export type BottomBarStyleId =
  | 'apple-liquid-glass'
  | 'split-dynamic-island'
  | 'center-fab-dock'
  | 'dark-obsidian-pill'
  | 'morphing-pill-tabs'
  | 'checkout-command-bar'
  | 'editorial-ink-rule'
  | 'frosted-edge-sheet'
  | 'curved-cradle-dock'
  | 'minimal-gesture-strip';

/** The cart axis value -> the bottom-bar style it renders. */
export const BOTTOM_BAR_STYLE_FOR_CART: Record<CartAxis, BottomBarStyleId> = {
  'bottom-nav': 'apple-liquid-glass',
  'floating-pill': 'split-dynamic-island',
  'center-fab': 'center-fab-dock',
  'sticky-bar': 'checkout-command-bar',
  'mini-bar': 'minimal-gesture-strip',
  'checkout-bar': 'dark-obsidian-pill',
  'top-bar': 'editorial-ink-rule',
  drawer: 'curved-cradle-dock',
  'header-only': 'frosted-edge-sheet',
  // 'floating' renders the Module 2 floating pill while the
  // floating-cart section is on; this is only its fallback bar.
  floating: 'morphing-pill-tabs',
};

export function bottomBarStyleForCart(cart: CartAxis): BottomBarStyleId {
  return BOTTOM_BAR_STYLE_FOR_CART[cart];
}

/** True when the cart value renders a bottom bar (as opposed to the
 *  standalone floating pill). 'floating' renders a bar only when the
 *  floating-cart section is off. */
export function isBottomBarCart(cart: CartAxis, showFloatingCart: boolean): boolean {
  if (cart === 'floating') return !showFloatingCart;
  return true;
}

export interface BottomBarTab {
  id: string;
  label: string;
  icon: 'home' | 'grid' | 'offers' | 'about' | 'search';
}

