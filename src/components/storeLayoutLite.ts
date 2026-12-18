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
  designWorldStyleVars,
  isDesignWorldId,
  type DesignWorldId,
} from '../config/design-worlds';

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

/** Inline CSS vars for the store's world tokens. */
export function designWorldVarsForLite(
  config: CustomStoreConfig | null | undefined,
  templateWorld: string | undefined,
): Record<string, string> {
  return designWorldStyleVars(resolveDesignWorldLite(config, templateWorld));
}

// -------------------------------------------------------------
// STOREFRONT LAYOUT FAMILIES — the structural skeleton of the store
// itself (header/nav, hero, categories, product listing, cart place-
// ment). The template CARDS already vary;
// these families vary the STORES, so two bought stores look genuinely
// different, not just different colours.
// -------------------------------------------------------------
export type StoreLayout = 'classic' | 'editorial' | 'gallery' | 'market' | 'menu' | 'lookbook' | 'paradigm';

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
export interface LayoutPreset {
  id: string;
  name: string;
  nameEn: string;
  desc: string;
  family: StoreLayout;
  axes: LayoutAxes;
}

/**
 * LAYOUT_PRESETS — exactly 42 curated presets in 6 family groups of 7
 * (Classic / Editorial / Gallery / Market / Menu-food / Lookbook). The
 * FIRST preset of each group is the existing family exactly as implemented
 * before (classic-1 / editorial-1 / gallery-1 / market-1 / menu-1 /
 * lookbook-1); the other 36 are new coherent combinations.
 *
 * Coherence rules enforced (see the verification script in the task
 * report — all checked programmatically):
 * - no two presets share the same full axis combination;
 * - within a family, any two presets differ in at least 2 axes;
 * - menu-family presets use products 'menu-list' (or 'rows' for
 *   grocery-style); non-food presets never use 'menu-list';
 * - 'transparent' header only with a hero present (hero !== 'none');
 * - 'bottom-nav' cart only when the header has no nav links (header
 *   'logo-only' or 'hamburger', never 'standard');
 * - 'tiles' categories only with products 'rows' or 'grid-2'/'grid-3',
 *   never with 'menu-list'.
 */
export const LAYOUT_PRESETS: LayoutPreset[] = [
  // ---- Classic (7) ----
  { id: 'classic-1', name: 'كلاسيك هادئ', nameEn: 'Calm Classic', desc: 'المتجر التقليدي الهادئ بسلايدر وبطاقات واضحة', family: 'classic', axes: { header: 'apple-liquid-glass', hero: 'slider', categories: 'pills', products: 'grid-2', cart: 'sticky-bar', footer: 'newsletter' } },
  { id: 'classic-2', name: 'كلاسيك أنيق', nameEn: 'Elegant Classic', desc: 'هيدر تقليدي وبنر مدمج وشبكة ثلاثية', family: 'classic', axes: { header: 'frosted-edge-glass', hero: 'banner', categories: 'pills', products: 'grid-3', cart: 'header-only', footer: 'trust' } },
  { id: 'classic-3', name: 'كلاسيك عصري', nameEn: 'Modern Classic', desc: 'هيدر بسيط وهيرو مقسوم وروابط نصية', family: 'classic', axes: { header: 'minimal-corner-docks', hero: 'split', categories: 'text-links', products: 'grid-3', cart: 'floating', footer: 'newsletter' } },
  { id: 'classic-4', name: 'كلاسيك السوق', nameEn: 'Classic Market', desc: 'بلاطات تصنيفات كبيرة وصفوف منتجات متحركة', family: 'classic', axes: { header: 'command-search-header', hero: 'slider', categories: 'tiles', products: 'rows', cart: 'sticky-bar', footer: 'trust' } },
  { id: 'classic-5', name: 'كلاسيك خفيف', nameEn: 'Light Classic', desc: 'شعار فقط وبنر قصير وتنقّل سفلي', family: 'classic', axes: { header: 'luxury-centered-editorial', hero: 'banner', categories: 'pills', products: 'grid-2', cart: 'bottom-nav', footer: 'minimal' } },
  { id: 'classic-6', name: 'كلاسيك القائمة', nameEn: 'Classic Menu', desc: 'قائمة همبرغر وهيرو مقسوم وشبكة ثلاثية', family: 'classic', axes: { header: 'split-dynamic-island', hero: 'split', categories: 'list', products: 'grid-3', cart: 'bottom-nav', footer: 'trust' } },
  { id: 'classic-7', name: 'كلاسيك فاخر', nameEn: 'Luxe Classic', desc: 'هيدر شفاف فوق هيرو عريض وكلمة علامة كبيرة', family: 'classic', axes: { header: 'transparent-overlay-hero', hero: 'full-bleed', categories: 'pills', products: 'grid-2', cart: 'floating', footer: 'wordmark' } },
  // ---- Editorial (7) ----
  { id: 'editorial-1', name: 'مجلة هادئة', nameEn: 'Quiet Magazine', desc: 'هيرو عريض وبطاقات كبيرة وروابط نصية', family: 'editorial', axes: { header: 'broadsheet-ink-masthead', hero: 'full-bleed', categories: 'text-links', products: 'large-cards', cart: 'floating', footer: 'minimal' } },
  { id: 'editorial-2', name: 'مجلة جريئة', nameEn: 'Bold Magazine', desc: 'هيرو مقسوم وبطاقات كبيرة وكلمة علامة', family: 'editorial', axes: { header: 'broadsheet-ink-masthead', hero: 'split', categories: 'text-links', products: 'large-cards', cart: 'header-only', footer: 'wordmark' } },
  { id: 'editorial-3', name: 'مجلة داكنة', nameEn: 'Dark Magazine', desc: 'هيرو داكن وشبكة ثلاثية ونشرة بريدية', family: 'editorial', axes: { header: 'obsidian-floating-bar', hero: 'dark', categories: 'text-links', products: 'grid-3', cart: 'floating', footer: 'newsletter' } },
  { id: 'editorial-4', name: 'مجلة شفافة', nameEn: 'Sheer Magazine', desc: 'هيدر شفاف فوق هيرو عريض وقائمة منسدلة', family: 'editorial', axes: { header: 'transparent-overlay-hero', hero: 'full-bleed', categories: 'select', products: 'large-cards', cart: 'floating', footer: 'wordmark' } },
  { id: 'editorial-5', name: 'مجلة خفيفة', nameEn: 'Light Magazine', desc: 'شعار فقط وهيرو مقسوم وشبكة ثنائية', family: 'editorial', axes: { header: 'luxury-centered-editorial', hero: 'split', categories: 'pills', products: 'grid-2', cart: 'header-only', footer: 'minimal' } },
  { id: 'editorial-6', name: 'مجلة المعرض', nameEn: 'Gallery Magazine', desc: 'قائمة همبرغر وبنر ومعرض صور', family: 'editorial', axes: { header: 'split-dynamic-island', hero: 'banner', categories: 'list', products: 'gallery', cart: 'bottom-nav', footer: 'trust' } },
  { id: 'editorial-7', name: 'مجلة يومية', nameEn: 'Daily Magazine', desc: 'سلايدر وروابط نصية وشريط سلة ثابت', family: 'editorial', axes: { header: 'frosted-edge-glass', hero: 'slider', categories: 'text-links', products: 'grid-2', cart: 'sticky-bar', footer: 'trust' } },
  // ---- Gallery (7) ----
  { id: 'gallery-1', name: 'معرض بسيط', nameEn: 'Simple Gallery', desc: 'بلا هيرو، المنتجات أولاً بمعرض غير متماثل', family: 'gallery', axes: { header: 'split-dynamic-island', hero: 'none', categories: 'list', products: 'gallery', cart: 'floating', footer: 'minimal' } },
  { id: 'gallery-2', name: 'معرض أنيق', nameEn: 'Elegant Gallery', desc: 'قائمة منسدلة ومعرض صور وكلمة علامة', family: 'gallery', axes: { header: 'frosted-edge-glass', hero: 'none', categories: 'select', products: 'gallery', cart: 'floating', footer: 'wordmark' } },
  { id: 'gallery-3', name: 'معرض السوق', nameEn: 'Market Gallery', desc: 'شعار فقط وشبكة ثلاثية وتنقّل سفلي', family: 'gallery', axes: { header: 'minimal-corner-docks', hero: 'none', categories: 'list', products: 'grid-3', cart: 'bottom-nav', footer: 'minimal' } },
  { id: 'gallery-4', name: 'معرض كلاسيكي', nameEn: 'Classic Gallery', desc: 'هيرو مقسوم ومعرض صور وشريط ثقة', family: 'gallery', axes: { header: 'apple-liquid-glass', hero: 'split', categories: 'pills', products: 'gallery', cart: 'header-only', footer: 'trust' } },
  { id: 'gallery-5', name: 'معرض داكن', nameEn: 'Dark Gallery', desc: 'هيرو داكن بملء الشاشة ومعرض صور', family: 'gallery', axes: { header: 'transparent-overlay-hero', hero: 'full-bleed', categories: 'text-links', products: 'gallery', cart: 'floating', footer: 'wordmark' } },
  { id: 'gallery-6', name: 'معرض ملوّن', nameEn: 'Vivid Gallery', desc: 'بنر وبلاطات تصنيفات وشبكة ثنائية', family: 'gallery', axes: { header: 'announcement-ticker-glass', hero: 'banner', categories: 'tiles', products: 'grid-2', cart: 'bottom-nav', footer: 'newsletter' } },
  { id: 'gallery-7', name: 'معرض ليلي', nameEn: 'Night Gallery', desc: 'هيرو داكن وبطاقات كبيرة وهيدر بسيط', family: 'gallery', axes: { header: 'obsidian-floating-bar', hero: 'dark', categories: 'select', products: 'large-cards', cart: 'header-only', footer: 'minimal' } },
  // ---- Market (7) ----
  { id: 'market-1', name: 'سوق مفتوح', nameEn: 'Open Market', desc: 'بلاطات تصنيفات وصفوف منتجات وتنقّل سفلي', family: 'market', axes: { header: 'minimal-corner-docks', hero: 'none', categories: 'tiles', products: 'rows', cart: 'bottom-nav', footer: 'minimal' } },
  { id: 'market-2', name: 'سوق الحي', nameEn: 'Neighbourhood Market', desc: 'قائمة همبرغر وبلاطات وشبكة ثلاثية', family: 'market', axes: { header: 'command-search-header', hero: 'none', categories: 'tiles', products: 'grid-3', cart: 'bottom-nav', footer: 'trust' } },
  { id: 'market-3', name: 'سوق تقليدي', nameEn: 'Traditional Market', desc: 'هيدر تقليدي وبنر وشبكة ثنائية', family: 'market', axes: { header: 'command-search-header', hero: 'banner', categories: 'pills', products: 'grid-2', cart: 'sticky-bar', footer: 'newsletter' } },
  { id: 'market-4', name: 'سوق سريع', nameEn: 'Quick Market', desc: 'سلايدر وقائمة منسدلة وصفوف منتجات', family: 'market', axes: { header: 'frosted-edge-glass', hero: 'slider', categories: 'select', products: 'rows', cart: 'floating', footer: 'trust' } },
  { id: 'market-5', name: 'سوق هادئ', nameEn: 'Calm Market', desc: 'شعار فقط وهيرو مقسوم وشبكة ثلاثية', family: 'market', axes: { header: 'luxury-centered-editorial', hero: 'split', categories: 'list', products: 'grid-3', cart: 'header-only', footer: 'minimal' } },
  { id: 'market-6', name: 'سوق ليلي', nameEn: 'Night Market', desc: 'هيرو عريض وبلاطات وكلمة علامة', family: 'market', axes: { header: 'transparent-overlay-hero', hero: 'full-bleed', categories: 'tiles', products: 'rows', cart: 'bottom-nav', footer: 'wordmark' } },
  { id: 'market-7', name: 'سوق داكن', nameEn: 'Dark Market', desc: 'هيرو داكن وروابط نصية وشبكة ثنائية', family: 'market', axes: { header: 'obsidian-floating-bar', hero: 'dark', categories: 'text-links', products: 'grid-2', cart: 'sticky-bar', footer: 'trust' } },
  // ---- Menu / food (7) ----
  { id: 'menu-1', name: 'قائمة المطعم', nameEn: 'Restaurant Menu', desc: 'بنر مدمج وتبويبات ثابتة وقائمة طعام', family: 'menu', axes: { header: 'command-search-header', hero: 'banner', categories: 'tabs', products: 'menu-list', cart: 'sticky-bar', footer: 'minimal' } },
  { id: 'menu-2', name: 'قائمة هادئة', nameEn: 'Calm Menu', desc: 'هيدر بسيط وتبويبات وقائمة طعام', family: 'menu', axes: { header: 'frosted-edge-glass', hero: 'banner', categories: 'tabs', products: 'menu-list', cart: 'floating', footer: 'trust' } },
  { id: 'menu-3', name: 'قائمة سريعة', nameEn: 'Quick Menu', desc: 'بلا هيرو، قائمة طعام مباشرة وتنقّل سفلي', family: 'menu', axes: { header: 'minimal-corner-docks', hero: 'none', categories: 'list', products: 'menu-list', cart: 'bottom-nav', footer: 'minimal' } },
  { id: 'menu-4', name: 'قائمة أنيقة', nameEn: 'Elegant Menu', desc: 'هيرو مقسوم وقائمة منسدلة ونشرة بريدية', family: 'menu', axes: { header: 'apple-liquid-glass', hero: 'split', categories: 'select', products: 'menu-list', cart: 'header-only', footer: 'newsletter' } },
  { id: 'menu-5', name: 'قائمة البقالة', nameEn: 'Grocery Menu', desc: 'بلاطات وصفوف منتجات للبقالة والماركت', family: 'menu', axes: { header: 'announcement-ticker-glass', hero: 'banner', categories: 'pills', products: 'rows', cart: 'bottom-nav', footer: 'trust' } },
  { id: 'menu-6', name: 'قائمة ليلية', nameEn: 'Night Menu', desc: 'هيرو داكن شفاف وتبويبات وكلمة علامة', family: 'menu', axes: { header: 'transparent-overlay-hero', hero: 'dark', categories: 'tabs', products: 'menu-list', cart: 'floating', footer: 'wordmark' } },
  { id: 'menu-7', name: 'قائمة مفتوحة', nameEn: 'Open Menu', desc: 'هيرو عريض وروابط نصية وصفوف منتجات', family: 'menu', axes: { header: 'broadsheet-ink-masthead', hero: 'full-bleed', categories: 'text-links', products: 'rows', cart: 'sticky-bar', footer: 'minimal' } },
  // ---- Lookbook (7) ----
  { id: 'lookbook-1', name: 'لوك بوك داكن', nameEn: 'Dark Lookbook', desc: 'هيرو داكن بملء الشاشة وكلمة علامة كبيرة', family: 'lookbook', axes: { header: 'transparent-overlay-hero', hero: 'dark', categories: 'select', products: 'large-cards', cart: 'floating', footer: 'wordmark' } },
  { id: 'lookbook-2', name: 'لوك بوك هادئ', nameEn: 'Calm Lookbook', desc: 'هيرو عريض وبطاقات كبيرة وشريط سلة ثابت', family: 'lookbook', axes: { header: 'luxury-centered-editorial', hero: 'full-bleed', categories: 'text-links', products: 'large-cards', cart: 'sticky-bar', footer: 'trust' } },
  { id: 'lookbook-3', name: 'لوك بوك المعرض', nameEn: 'Gallery Lookbook', desc: 'قائمة همبرغر وهيرو داكن ومعرض صور', family: 'lookbook', axes: { header: 'obsidian-floating-bar', hero: 'dark', categories: 'list', products: 'gallery', cart: 'bottom-nav', footer: 'trust' } },
  { id: 'lookbook-4', name: 'لوك بوك كلاسيكي', nameEn: 'Classic Lookbook', desc: 'هيرو مقسوم وشبكة ثلاثية ونشرة بريدية', family: 'lookbook', axes: { header: 'apple-liquid-glass', hero: 'split', categories: 'pills', products: 'grid-3', cart: 'header-only', footer: 'newsletter' } },
  { id: 'lookbook-5', name: 'لوك بوك فاخر', nameEn: 'Luxe Lookbook', desc: 'هيرو عريض وشعار فقط وكلمة علامة', family: 'lookbook', axes: { header: 'luxury-centered-editorial', hero: 'full-bleed', categories: 'select', products: 'grid-2', cart: 'sticky-bar', footer: 'wordmark' } },
  { id: 'lookbook-6', name: 'لوك بوك شفاف', nameEn: 'Sheer Lookbook', desc: 'هيدر شفاف وسلايدر وبطاقات كبيرة', family: 'lookbook', axes: { header: 'transparent-overlay-hero', hero: 'slider', categories: 'text-links', products: 'large-cards', cart: 'floating', footer: 'trust' } },
  { id: 'lookbook-7', name: 'لوك بوك يومي', nameEn: 'Daily Lookbook', desc: 'بنر وبلاطات وصفوف منتجات', family: 'lookbook', axes: { header: 'announcement-ticker-glass', hero: 'banner', categories: 'pills', products: 'rows', cart: 'header-only', footer: 'minimal' } },
];

const LAYOUT_PRESETS_BY_ID: Record<string, LayoutPreset> = Object.fromEntries(
  LAYOUT_PRESETS.map((p) => [p.id, p]),
);

/**
 * PARADIGM_PRESETS — Module 6 creative structures (2026-12-13): 12 named
 * paradigms mapped onto the 42-preset system. Each is a LayoutPreset
 * (same axes contract, so Studio -> order -> approval -> live store
 * carries it in config.layoutPreset with zero schema change) plus
 * distinguishing tokens: the `sv-paradigm-<id>` root class
 * (paradigmClassFor) styled in index.css (radius / border / shadow /
 * spacing / hero + card treatment per paradigm).
 *
 * Deliberately NOT part of LAYOUT_PRESETS: storeLayoutFor's hash pools
 * stay the original 42, so no template's default layout moves. A
 * paradigm is only ever chosen explicitly in the Studio picker.
 * family 'paradigm' is picker grouping only (layoutFamilyForPreset
 * falls back to 'classic' for paradigm ids via the map below).
 */
export const PARADIGM_PRESETS: LayoutPreset[] = [
  { id: 'apple-bento-showcase', name: 'بينتو آبل', nameEn: 'Apple Bento Showcase', desc: 'زجاج سائل وبطاقات بينتو كبيرة مستديرة', family: 'paradigm', axes: { header: 'apple-liquid-glass', hero: 'split', categories: 'circles', products: 'gallery', cart: 'floating-pill', footer: 'minimal' } },
  { id: 'luxury-runway-lookbook', name: 'منصة فاخرة', nameEn: 'Luxury Runway Lookbook', desc: 'هيدر مركّز فاخر وهيرو عريض وبطاقات كبيرة', family: 'paradigm', axes: { header: 'luxury-centered-editorial', hero: 'full-bleed', categories: 'text-links', products: 'large-cards', cart: 'floating', footer: 'wordmark' } },
  { id: 'vault-drop-brutalist', name: 'خزنة بروتالست', nameEn: 'Vault Drop Brutalist', desc: 'أوبسيديان وهيرو داكن وحدود صريحة وعدّاد', family: 'paradigm', axes: { header: 'obsidian-floating-bar', hero: 'countdown', categories: 'chips-outline', products: 'grid-2', cart: 'checkout-bar', footer: 'dark' } },
  { id: 'swiss-editorial-grid', name: 'شبكة سويسرية', nameEn: 'Swiss Editorial Grid', desc: 'ماست هيد صحفي وشبكة رباعية صارمة', family: 'paradigm', axes: { header: 'broadsheet-ink-masthead', hero: 'minimal-text', categories: 'text-links', products: 'grid-4', cart: 'header-only', footer: 'links-columns' } },
  { id: 'botanical-organic-soft', name: 'نباتي ناعم', nameEn: 'Botanical Organic Soft', desc: 'زجاج مثلج ودوائر تصنيفات وبطاقات عضوية', family: 'paradigm', axes: { header: 'frosted-edge-glass', hero: 'gradient', categories: 'circles', products: 'masonry', cart: 'floating-pill', footer: 'social' } },
  { id: 'magazine-story-shop', name: 'مجلة القصة', nameEn: 'Magazine Story Shop', desc: 'ماست هيد وهيرو مقسوم معكوس وكاروسيل قصص', family: 'paradigm', axes: { header: 'broadsheet-ink-masthead', hero: 'split-reverse', categories: 'scroll-cards', products: 'carousel', cart: 'mini-bar', footer: 'newsletter' } },
  { id: 'spatial-liquid-glass', name: 'زجاج فضائي', nameEn: 'Spatial Liquid Glass', desc: 'جزيرة ديناميكية وهيرو شفاف ومعرض عائم', family: 'paradigm', axes: { header: 'split-dynamic-island', hero: 'full-bleed', categories: 'scroll-cards', products: 'gallery', cart: 'center-fab', footer: 'minimal' } },
  { id: 'neo-brutalist-pop', name: 'نيو بروتالست بوب', nameEn: 'Neo Brutalist Pop', desc: 'شريط إعلانات متحرك وحدود سوداء وظلال صلبة', family: 'paradigm', axes: { header: 'announcement-ticker-glass', hero: 'banner', categories: 'chips-outline', products: 'grid-3', cart: 'sticky-bar', footer: 'big-cta' } },
  { id: 'minimal-zen-commerce', name: 'زن بسيط', nameEn: 'Minimal Zen Commerce', desc: 'أركان هادئة ومساحات واسعة وبلا زخرفة', family: 'paradigm', axes: { header: 'minimal-corner-docks', hero: 'minimal-text', categories: 'text-links', products: 'large-cards', cart: 'mini-bar', footer: 'minimal' } },
  { id: 'dark-cinema-theatre', name: 'سينما داكنة', nameEn: 'Dark Cinema Theatre', desc: 'هيرو شفاف فوق مشهد داكن وبطاقات سينمائية', family: 'paradigm', axes: { header: 'transparent-overlay-hero', hero: 'dark', categories: 'tabs', products: 'large-cards', cart: 'floating', footer: 'dark' } },
  { id: 'artisan-craft-market', name: 'سوق حرفي', nameEn: 'Artisan Craft Market', desc: 'بحث أوامر وبلاطات تصنيفات وصفوف حرفية', family: 'paradigm', axes: { header: 'command-search-header', hero: 'banner', categories: 'tiles', products: 'rows', cart: 'bottom-nav', footer: 'trust' } },
  { id: 'hyper-conversion-pop', name: 'تحويل سريع', nameEn: 'Hyper Conversion Pop', desc: 'إعلانات وعدّاد وشبكة كثيفة وشريط شراء ثابت', family: 'paradigm', axes: { header: 'announcement-ticker-glass', hero: 'countdown', categories: 'pills', products: 'grid-4', cart: 'checkout-bar', footer: 'payment' } },
];

const PARADIGM_PRESETS_BY_ID: Record<string, LayoutPreset> = Object.fromEntries(
  PARADIGM_PRESETS.map((p) => [p.id, p]),
);

/** True when a preset id is a Module 6 paradigm. */
export function isParadigmPreset(id: string | null | undefined): boolean {
  return !!id && id in PARADIGM_PRESETS_BY_ID;
}

/** Root token class for the config's paradigm ('' when none). Applied
 *  on the Studio preview root + live-store root next to
 *  sectionVariantClasses; styled in index.css (PARADIGM TOKENS). */
export function paradigmClassFor(config: CustomStoreConfig | null | undefined): string {
  return isParadigmPreset(config?.layoutPreset) ? `sv-paradigm-${config!.layoutPreset}` : '';
}

const MENU_PRESETS = LAYOUT_PRESETS.filter((p) => p.family === 'menu');
const NON_FOOD_PRESETS = LAYOUT_PRESETS.filter((p) => p.family !== 'menu');

/** Preset for a preset id, or undefined when unknown. */
export function layoutPresetById(id: string): LayoutPreset | undefined {
  return LAYOUT_PRESETS_BY_ID[id] ?? PARADIGM_PRESETS_BY_ID[id];
}

/** Family of a preset id; 'classic' for unknown ids. */
export function layoutFamilyForPreset(presetId: string): StoreLayout {
  return LAYOUT_PRESETS_BY_ID[presetId]?.family ?? 'classic';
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
    return MENU_PRESETS[h % MENU_PRESETS.length].id;
  }
  return NON_FOOD_PRESETS[h % NON_FOOD_PRESETS.length].id;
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
  const base: LayoutAxes = preset?.axes ?? LAYOUT_PRESETS_BY_ID['classic-1'].axes;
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
