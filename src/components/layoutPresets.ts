// Full layout preset tables (42 presets + 12 paradigms) with
// picker names/descriptions — Studio/portal/admin surfaces.
// STEP 4: split from storeLayoutLite.ts so the live store carries
// only the compact axes table (layoutAxesLite.ts, generated from
// this file via scripts/generate-layout-axes.ts).
import type { LayoutAxes } from '../types';

export type StoreLayout = 'classic' | 'editorial' | 'gallery' | 'market' | 'menu' | 'lookbook' | 'paradigm';

export interface LayoutPreset {
  id: string;
  name: string;
  nameEn: string;
  desc: string;
  descEn?: string;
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
  { id: 'apple-bento-showcase', name: 'بينتو آبل', nameEn: 'Apple Bento Showcase', desc: 'زجاج سائل وبطاقات بينتو كبيرة مستديرة', descEn: 'Liquid glass and large rounded bento cards', family: 'paradigm', axes: { header: 'apple-liquid-glass', hero: 'split', categories: 'circles', products: 'gallery', cart: 'floating-pill', footer: 'minimal' } },
  { id: 'luxury-runway-lookbook', name: 'منصة فاخرة', nameEn: 'Luxury Runway Lookbook', desc: 'هيدر مركّز فاخر وهيرو عريض وبطاقات كبيرة', descEn: 'Centered luxury header, full-bleed hero, large cards', family: 'paradigm', axes: { header: 'luxury-centered-editorial', hero: 'full-bleed', categories: 'text-links', products: 'large-cards', cart: 'floating', footer: 'wordmark' } },
  { id: 'vault-drop-brutalist', name: 'خزنة بروتالست', nameEn: 'Vault Drop Brutalist', desc: 'أوبسيديان وهيرو داكن وحدود صريحة وعدّاد', descEn: 'Obsidian, dark hero, hard borders and a countdown', family: 'paradigm', axes: { header: 'obsidian-floating-bar', hero: 'countdown', categories: 'chips-outline', products: 'grid-2', cart: 'checkout-bar', footer: 'dark' } },
  { id: 'swiss-editorial-grid', name: 'شبكة سويسرية', nameEn: 'Swiss Editorial Grid', desc: 'ماست هيد صحفي وشبكة رباعية صارمة', descEn: 'Newspaper masthead and a strict four-column grid', family: 'paradigm', axes: { header: 'broadsheet-ink-masthead', hero: 'minimal-text', categories: 'text-links', products: 'grid-4', cart: 'header-only', footer: 'links-columns' } },
  { id: 'botanical-organic-soft', name: 'نباتي ناعم', nameEn: 'Botanical Organic Soft', desc: 'زجاج مثلج ودوائر تصنيفات وبطاقات عضوية', descEn: 'Frosted glass, category circles and organic cards', family: 'paradigm', axes: { header: 'frosted-edge-glass', hero: 'gradient', categories: 'circles', products: 'masonry', cart: 'floating-pill', footer: 'social' } },
  { id: 'magazine-story-shop', name: 'مجلة القصة', nameEn: 'Magazine Story Shop', desc: 'ماست هيد وهيرو مقسوم معكوس وكاروسيل قصص', descEn: 'Masthead, reversed split hero and a story carousel', family: 'paradigm', axes: { header: 'broadsheet-ink-masthead', hero: 'split-reverse', categories: 'scroll-cards', products: 'carousel', cart: 'mini-bar', footer: 'newsletter' } },
  { id: 'spatial-liquid-glass', name: 'زجاج فضائي', nameEn: 'Spatial Liquid Glass', desc: 'جزيرة ديناميكية وهيرو شفاف ومعرض عائم', descEn: 'Dynamic island, transparent hero and floating gallery', family: 'paradigm', axes: { header: 'split-dynamic-island', hero: 'full-bleed', categories: 'scroll-cards', products: 'gallery', cart: 'center-fab', footer: 'minimal' } },
  { id: 'neo-brutalist-pop', name: 'نيو بروتالست بوب', nameEn: 'Neo Brutalist Pop', desc: 'شريط إعلانات متحرك وحدود سوداء وظلال صلبة', descEn: 'Ticker bar, black borders and hard shadows', family: 'paradigm', axes: { header: 'announcement-ticker-glass', hero: 'banner', categories: 'chips-outline', products: 'grid-3', cart: 'sticky-bar', footer: 'big-cta' } },
  { id: 'minimal-zen-commerce', name: 'زن بسيط', nameEn: 'Minimal Zen Commerce', desc: 'أركان هادئة ومساحات واسعة وبلا زخرفة', descEn: 'Quiet corners, wide space, no decoration', family: 'paradigm', axes: { header: 'minimal-corner-docks', hero: 'minimal-text', categories: 'text-links', products: 'large-cards', cart: 'mini-bar', footer: 'minimal' } },
  { id: 'dark-cinema-theatre', name: 'سينما داكنة', nameEn: 'Dark Cinema Theatre', desc: 'هيرو شفاف فوق مشهد داكن وبطاقات سينمائية', descEn: 'Transparent hero over a dark scene, cinematic cards', family: 'paradigm', axes: { header: 'transparent-overlay-hero', hero: 'dark', categories: 'tabs', products: 'large-cards', cart: 'floating', footer: 'dark' } },
  { id: 'artisan-craft-market', name: 'سوق حرفي', nameEn: 'Artisan Craft Market', desc: 'بحث أوامر وبلاطات تصنيفات وصفوف حرفية', descEn: 'Command search, category tiles and craft rows', family: 'paradigm', axes: { header: 'command-search-header', hero: 'banner', categories: 'tiles', products: 'rows', cart: 'bottom-nav', footer: 'trust' } },
  { id: 'hyper-conversion-pop', name: 'تحويل سريع', nameEn: 'Hyper Conversion Pop', desc: 'إعلانات وعدّاد وشبكة كثيفة وشريط شراء ثابت', descEn: 'Ticker, countdown, dense grid and sticky buy bar', family: 'paradigm', axes: { header: 'announcement-ticker-glass', hero: 'countdown', categories: 'pills', products: 'grid-4', cart: 'checkout-bar', footer: 'payment' } },
];

