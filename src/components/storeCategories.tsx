// The 21 store categories (Task 5, 2026-12-06; 'luggage' added
// 2026-12-10 for Sabk — see POOL_LUGGAGE in productPools.ts).
//
// The names match the Easy Orders niche list exactly (Arabic is the source
// of truth in code; `categories.<id>` locale keys mirror them). The old
// niche taxonomy (kids, tech, subscriptions, flowers, ...) is kept in
// TEMPLATE_NICHES_MAP for compatibility, but the showcase filter and the
// store config now resolve every template to one of these 21 via
// storeNicheForTemplate(): curated override -> legacy translation ->
// meta-category fallback -> id heuristics -> 'general'.
//
// The icons are ORIGINAL hand-drawn-style inline SVGs (single-color line
// art, slightly irregular strokes, rounded caps) drawn for Sketch Order —
// not copies of Easy Orders' icons.

import React from 'react';
import type { TemplateId } from '../types';

export type StoreNicheId =
  | 'furniture'
  | 'home-kitchen'
  | 'electronics'
  | 'fitness'
  | 'beauty'
  | 'perfume'
  | 'watches'
  | 'jewelry'
  | 'shoes'
  | 'luggage'
  | 'fashion'
  | 'general'
  | 'plants'
  | 'digital'
  | 'tools'
  | 'handmade'
  | 'food'
  | 'pets'
  | 'automotive'
  | 'books'
  | 'toys';

/** The 20 categories in the Easy Orders order, with their exact Arabic names. */
export const STORE_CATEGORIES: { id: StoreNicheId; nameAr: string }[] = [
  { id: 'furniture', nameAr: 'الأثاث والديكور' },
  { id: 'home-kitchen', nameAr: 'المنزل والمطبخ' },
  { id: 'electronics', nameAr: 'الإلكترونيات' },
  { id: 'fitness', nameAr: 'الصحة واللياقة' },
  { id: 'beauty', nameAr: 'مستحضرات تجميل' },
  { id: 'perfume', nameAr: 'عطور' },
  { id: 'watches', nameAr: 'ساعات ونظارات' },
  { id: 'jewelry', nameAr: 'إكسسوارات ومجوهرات' },
  { id: 'shoes', nameAr: 'أحذية وشنط' },
  { id: 'luggage', nameAr: 'شنط سفر وأمتعة' },
  { id: 'fashion', nameAr: 'ملابس وأزياء' },
  { id: 'general', nameAr: 'متجر عام' },
  { id: 'plants', nameAr: 'الزراعة والحدائق' },
  { id: 'digital', nameAr: 'المنتجات الرقمية' },
  { id: 'tools', nameAr: 'الأدوات والمعدات' },
  { id: 'handmade', nameAr: 'الهدايا والهاند ميد' },
  { id: 'food', nameAr: 'الطعام والمشروبات' },
  { id: 'pets', nameAr: 'الحيوانات الأليفة' },
  { id: 'automotive', nameAr: 'السيارات وإكسسوارات' },
  { id: 'books', nameAr: 'الكتب' },
  { id: 'toys', nameAr: 'الألعاب والهوايات' },
];

export const STORE_NICHE_IDS: StoreNicheId[] = STORE_CATEGORIES.map((c) => c.id);

/** Curated re-mapping where the legacy niche value is wrong for the
 *  template (wrong bucket, or a legacy value that maps ambiguously).
 *  Everything else goes through the translation table below. */
const NICHE_OVERRIDES: Partial<Record<TemplateId, StoreNicheId>> = {
  // Beauty / jewelry / watches
  'barber-kraft': 'beauty',
  'chilso-jewelers': 'jewelry',
  'wamjewelry-ui8': 'jewelry',
  // Fitness (sports / gym wear)
  'protein-mart': 'fitness',
  'volt-sport': 'fitness',
  'voltlab': 'fitness',
  'active-wear': 'fitness',
  // Automotive
  'detailed-car-care': 'automotive',
  kardone: 'automotive',
  'electra-ev': 'automotive',
  // Digital products / SaaS / apps / courses / ebooks / podcasts
  'cryonix-saas': 'digital',
  techarin: 'digital',
  waitlistkit: 'digital',
  'platform-framer': 'digital',
  helexa: 'digital',
  'cluster-webflow': 'digital',
  hyperspace: 'digital',
  'argon-cruip': 'digital',
  'kestrel-cruip': 'digital',
  'podcast-cruip': 'digital',
  'transmit-tailwindplus': 'digital',
  'pocket-tailwindplus': 'digital',
  'compass-tailwindplus': 'digital',
  'primer-tailwindplus': 'digital',
  'swiper-fintech-ui8': 'digital',
  'synctra-ui8': 'digital',
  'zupply-ui8': 'digital',
  'codebase-dev': 'digital',
  'quantum-trade': 'digital',
  'payflow-tech': 'digital',
  // Tools / home-kitchen
  'faucet-fixtures': 'tools',
  'bayti-living': 'home-kitchen',
  'hal': 'home-kitchen',
  // Sabk luggage: its own 'luggage' niche + POOL_LUGGAGE (was 'shoes'
  // — the top-up was sneakers; fix 2026-12-10).
  'sabk': 'luggage',
  'sarh': 'home-kitchen',
  // Toys & games
  'playzone-gaming': 'toys',
  // Fashion (kids' fashion is clothing, not toys)
  'kiddo-fashion': 'fashion',
  // General store (generic / demo / agency / portfolio / landing templates
  // that the legacy map filed under 'tech', 'food', 'electronics' or
  // 'handmade' by mistake)
  'store-starter': 'general',
  'saleor-commerce-vercel': 'general',
  'your-next-store-vercel': 'general',
  'medusa-store-vercel': 'general',
  'sveltekit-commerce-vercel': 'general',
  'nuxt-commerce-vercel': 'general',
  'blazity-ecommerce-vercel': 'general',
  'catalyst-bigcommerce-vercel': 'general',
  'shopware-nuxt-vercel': 'general',
  'wix-events-vercel': 'general',
  ratherapp: 'general',
  goemart: 'general',
  'shoplite-store': 'general',
  'focal-point': 'general',
  'movers-framer': 'general',
  'twist-framer': 'general',
  'read-only': 'general',
  dimension: 'general',
  'simple-light': 'general',
  'open-cruip': 'general',
  'mosaic-lite': 'general',
  'maren-cruip': 'general',
  'halden-cruip': 'general',
  salient: 'general',
  radiant: 'general',
  'oatmeal-tailwindplus': 'general',
  'flexi-ui8': 'general',
  'photographer-studio-ui8': 'general',
  'designor-ui8': 'general',
  'portfore-ui8': 'general',
  'cocote-ui8': 'general',
  'lotus-path': 'general',
  'nocturne-club': 'general',
  'all-store': 'general',
  'palette-studio': 'general',
};

/** Legacy niche value -> one of the 21 categories. 'tech' is the legacy
 *  catch-all for generic/demo sites, so it lands in 'general' unless an
 *  override above says otherwise. */
const LEGACY_TO_STORE: Record<string, StoreNicheId> = {
  sneakers: 'shoes',
  streetwear: 'fashion',
  coffee: 'food',
  food: 'food',
  handmade: 'handmade',
  tech: 'general',
  furniture: 'furniture',
  beauty: 'beauty',
  watches: 'watches',
  electronics: 'electronics',
  subscriptions: 'digital',
  kids: 'toys',
  pets: 'pets',
  flowers: 'plants',
  books: 'books',
  decor: 'furniture',
  grocery: 'food',
  fashion: 'fashion',
  modest: 'fashion',
  shoes: 'shoes',
  luggage: 'luggage',
  perfume: 'perfume',
  plants: 'plants',
  bakery: 'food',
  skincare: 'beauty',
  skate: 'fitness',
  bikes: 'fitness',
  tea: 'food',
  fixtures: 'tools',
  denim: 'fashion',
};

/** Meta category (StudioTemplateMeta.category) -> one of the 21. */
const CATEGORY_TO_STORE: Record<string, StoreNicheId> = {
  fashion: 'fashion',
  food: 'food',
  electronics: 'electronics',
  beauty: 'beauty',
  home: 'furniture',
  kids: 'toys',
  sports: 'fitness',
  general: 'general',
};

/** Id-keyword heuristics for templates with no map entry (future templates). */
const ID_HEURISTICS: [RegExp, StoreNicheId][] = [
  [/watch|optic|zaman/, 'watches'],
  [/perfume|brume|naseem|scents/, 'perfume'],
  [/book|daftar|primer/, 'books'],
  [/toy|brick|play|leabti|game/, 'toys'],
  [/pet|monito/, 'pets'],
  [/plant|nabta|bloom|flower|flor/, 'plants'],
  [/coffee|tea|bakery|juice|dessert|sukkar|roast|mazag/, 'food'],
  [/bike|skate|sport|protein|active|fitness|gym/, 'fitness'],
  [/car|ev|kardone|auto/, 'automotive'],
  [/tool|faucet|fixture/, 'tools'],
  [/saas|code|dev|trade|fintech|app|kit|platform|podcast|job|course/, 'digital'],
  [/jewel|chilso/, 'jewelry'],
  [/shoe|sneaker|sole/, 'shoes'],
  [/furniture|decor|maskan|atelier|vinfur|vaso/, 'furniture'],
  [/kitchen|bayti/, 'home-kitchen'],
  [/barber|salon/, 'beauty'],
  [/handmade|craft|pottery|sanaa/, 'handmade'],
];

/**
 * Resolve a template to one of the 20 store categories.
 * @param mapValue the template's legacy niche from TEMPLATE_NICHES_MAP (if any)
 * @param category the template meta category (fashion/food/electronics/...)
 * @param templateId the template id (for overrides + heuristics)
 */
export function storeNicheForTemplate(
  mapValue: string | undefined,
  category: string,
  templateId: string,
): StoreNicheId {
  const override = NICHE_OVERRIDES[templateId as TemplateId];
  if (override) return override;
  if (mapValue) {
    const translated = LEGACY_TO_STORE[mapValue];
    if (translated) return translated;
  }
  const byCategory = CATEGORY_TO_STORE[category];
  if (byCategory && category !== 'general') return byCategory;
  const id = templateId.toLowerCase();
  for (const [re, niche] of ID_HEURISTICS) {
    if (re.test(id)) return niche;
  }
  return byCategory ?? 'general';
}

// ---------------------------------------------------------------------------
// Hand-drawn category icons (originals, drawn for Sketch Order).
// Single-color line art: stroke currentColor, fill none, strokeWidth ~1.7,
// round caps/joins, slightly irregular paths for the hand-drawn feel.
// ---------------------------------------------------------------------------

const ICON_PATHS: Record<StoreNicheId, React.ReactNode> = {
  furniture: (
    <>
      <path d="M4 11.5c-.4-2.6.8-4.4 2.6-4.3l1.6.2" />
      <path d="M20 11.5c.4-2.6-.8-4.4-2.6-4.3l-1.6.2" />
      <path d="M5.5 11.5v-1.8c0-.8.6-1.4 1.4-1.4h10.2c.8 0 1.4.6 1.4 1.4v1.8" />
      <path d="M3.5 11.5h17v3.2c0 .9-.7 1.6-1.6 1.6H5.1c-.9 0-1.6-.7-1.6-1.6v-3.2Z" />
      <path d="M6 16.3v1.9M18 16.3v1.9" />
      <path d="M8.5 11.5v2M15.5 11.5v2" />
    </>
  ),
  'home-kitchen': (
    <>
      <path d="M4.5 10.5h15l-1.2 6.4c-.2 1-1 1.7-2 1.7H7.7c-1 0-1.8-.7-2-1.7L4.5 10.5Z" />
      <path d="M9 10.5c0-2.2 1-3.4 3-3.4s3 1.2 3 3.4" />
      <path d="M4 10.5h16" />
      <path d="M9.5 5.5c.3-.8-.3-1.3 0-2M13.5 5.5c.3-.8-.3-1.3 0-2" />
    </>
  ),
  electronics: (
    <>
      <path d="M8 3.5h8c1 0 1.8.8 1.8 1.8v13.4c0 1-.8 1.8-1.8 1.8H8c-1 0-1.8-.8-1.8-1.8V5.3c0-1 .8-1.8 1.8-1.8Z" />
      <path d="M10.5 6h3" />
      <path d="M9 9.5h6M9 12.5h6" />
      <path d="M11 17.5h2" />
    </>
  ),
  fitness: (
    <>
      <path d="M6.5 7.5v9M3.5 9.5v5M17.5 7.5v9M20.5 9.5v5" />
      <path d="M6.5 12h11" />
      <path d="M3.5 9.5h3M17.5 9.5h3M3.5 14.5h3M17.5 14.5h3" />
    </>
  ),
  beauty: (
    <>
      <path d="M10 3.5h4l.6 4.2-2.6 1.3-2.6-1.3.6-4.2Z" />
      <path d="M9.4 9h5.2v3.2c0 .9-.7 1.6-1.6 1.6h-2c-.9 0-1.6-.7-1.6-1.6V9Z" />
      <path d="M8.5 13.8h7c.6 0 1 .4 1 1v3.4c0 1-.8 1.8-1.8 1.8H9.3c-1 0-1.8-.8-1.8-1.8v-3.4c0-.6.4-1 1-1Z" />
      <path d="M12 3.5V2" />
    </>
  ),
  perfume: (
    <>
      <path d="M9.5 8h5v3.2c0 .8-.6 1.4-1.4 1.4h-2.2c-.8 0-1.4-.6-1.4-1.4V8Z" />
      <path d="M10.5 5.5h3V8h-3z" />
      <path d="M12 5.5V3.5" />
      <path d="M8.5 12.6c-1 1-1.6 2.4-1.6 3.9 0 1.6 1.2 2.8 2.8 2.8h4.6c1.6 0 2.8-1.2 2.8-2.8 0-1.5-.6-2.9-1.6-3.9" />
      <path d="M12 8v11.3" />
      <path d="M9 15.5h6" />
    </>
  ),
  watches: (
    <>
      <circle cx="12" cy="12" r="5.2" />
      <path d="M12 9.5V12l1.8 1.2" />
      <path d="M9.8 7.2 9 3.8c-.1-.6.3-1.1.9-1.1h4.2c.6 0 1 .5.9 1.1l-.8 3.4" />
      <path d="M9.8 16.8 9 20.2c-.1.6.3 1.1.9 1.1h4.2c.6 0 1 .5.9-1.1l-.8-3.4" />
    </>
  ),
  jewelry: (
    <>
      <circle cx="12" cy="14.5" r="5" />
      <path d="M9.5 10.5 12 5.5l2.5 5" />
      <path d="M10.2 8.5h3.6" />
      <path d="M12 12.5v4" />
    </>
  ),
  shoes: (
    <>
      <path d="M3.5 15.5c1.5.3 3 .2 4.5-.3 1.8-.6 3.2-1.6 5-2.3 1.9-.8 4-1.2 6-.8.8.2 1.5 1 1.5 1.9v1.5H3.5v-1Z" />
      <path d="M3.5 15.5v2.2c0 .6.5 1.1 1.1 1.1h14.8c.6 0 1.1-.5 1.1-1.1v-2.2" />
      <path d="M7 13.5c.8.2 1.6.1 2.3-.3M12.5 11.8c.9-.3 1.9-.4 2.8-.2" />
    </>
  ),
  luggage: (
    <>
      <path d="M9.8 7.5V4.3h4.4v3.2" />
      <path d="M6.5 7.5h11c.8 0 1.5.7 1.5 1.5v8c0 .8-.7 1.5-1.5 1.5h-11c-.8 0-1.5-.7-1.5-1.5V9c0-.8.7-1.5 1.5-1.5Z" />
      <path d="M9.5 9.5v8M14.5 9.5v8" />
      <path d="M8 18.5v.6M16 18.5v.6" />
      <circle cx="8" cy="20.2" r="1" />
      <circle cx="16" cy="20.2" r="1" />
    </>
  ),
  fashion: (
    <>
      <path d="M8.5 4.5 4 7.2c-.5.3-.6 1-.2 1.5l1.8 2c.4.4 1 .4 1.4 0l.5-.6v9.4c0 .6.5 1.1 1.1 1.1h6.8c.6 0 1.1-.5 1.1-1.1v-9.4l.5.6c.4.4 1 .4 1.4 0l1.8-2c.4-.5.3-1.2-.2-1.5L15.5 4.5" />
      <path d="M8.5 4.5c.6 1.2 1.9 1.9 3.5 1.9s2.9-.7 3.5-1.9" />
    </>
  ),
  general: (
    <>
      <path d="M4 9.5 5.2 4.8c.1-.6.6-1 1.2-1h11.2c.6 0 1.1.4 1.2 1L20 9.5" />
      <path d="M4 9.5c0 1.2.9 2.1 2 2.1s2-.9 2-2.1c0 1.2.9 2.1 2 2.1s2-.9 2-2.1c0 1.2.9 2.1 2 2.1s2-.9 2-2.1c0 1.2.9 2.1 2 2.1s2-.9 2-2.1" />
      <path d="M5 13.5v6.5h14v-6.5" />
      <path d="M10 20v-4.5h4V20" />
    </>
  ),
  plants: (
    <>
      <path d="M12 21v-8.5" />
      <path d="M12 12.5C12 8.5 9.5 6 5.5 5.8c.2 4 2.7 6.5 6.5 6.7Z" />
      <path d="M12 10.5c0-3.5 2.3-5.8 6-6-.2 3.8-2.5 6-6 6Z" />
      <path d="M8.5 21h7" />
    </>
  ),
  digital: (
    <>
      <path d="M4 5.5h16c.6 0 1 .4 1 1v10c0 .6-.4 1-1 1H4c-.6 0-1-.4-1-1v-10c0-.6.4-1 1-1Z" />
      <path d="M12 8v5.5" />
      <path d="M9.5 11.2 12 13.7l2.5-2.5" />
      <path d="M9 20h6" />
    </>
  ),
  tools: (
    <>
      <path d="M14.5 4.5c1.8-1.3 4.3-1 5.6.8 1 1.4.9 3.2-.2 4.5l-2.6 1.4-2.3-2.3 1.4-2.6c-.6-.5-1.6-.5-2.2.1" />
      <path d="M12.5 6.5 4.8 14.2c-.6.6-.6 1.6 0 2.2l1.6 1.6c.6.6 1.6.6 2.2 0l7.7-7.7" />
      <path d="M14.8 8.8l1.6 1.6" />
    </>
  ),
  handmade: (
    <>
      <path d="M4.5 9.5h15v9.3c0 .7-.6 1.2-1.2 1.2H5.7c-.7 0-1.2-.5-1.2-1.2V9.5Z" />
      <path d="M12 9.5V20" />
      <path d="M4.5 12.5h15" />
      <path d="M12 9.5c-2.8.3-5.5-.6-5.3-2.7.1-1.6 1.6-2.4 3-1.9 1.5.5 2 1.8 2.3 4.6Z" />
      <path d="M12 9.5c2.8.3 5.5-.6 5.3-2.7-.1-1.6-1.6-2.4-3-1.9-1.5.5-2 1.8-2.3 4.6Z" />
    </>
  ),
  food: (
    <>
      <path d="M5 10.5c0-2.5 3.1-4.2 7-4.2s7 1.7 7 4.2" />
      <path d="M4 10.5h16v1.8c0 .7-.5 1.2-1.2 1.2H5.2c-.7 0-1.2-.5-1.2-1.2v-1.8Z" />
      <path d="M5.5 13.5v2.3c0 1.2 1 2.2 2.2 2.2h8.6c1.2 0 2.2-1 2.2-2.2v-2.3" />
      <path d="M9 18v2M15 18v2" />
    </>
  ),
  pets: (
    <>
      <ellipse cx="12" cy="15.5" rx="4.2" ry="3.4" />
      <circle cx="6.5" cy="10.5" r="1.7" />
      <circle cx="10" cy="7.8" r="1.7" />
      <circle cx="14" cy="7.8" r="1.7" />
      <circle cx="17.5" cy="10.5" r="1.7" />
    </>
  ),
  automotive: (
    <>
      <path d="M4.5 13.5 6 8.2c.3-1 1.1-1.7 2.1-1.7h7.8c1 0 1.8.7 2.1 1.7l1.5 5.3" />
      <path d="M3.5 13.5h17v3.2c0 .8-.6 1.4-1.4 1.4h-1.4c-.8 0-1.4-.6-1.4-1.4" />
      <path d="M7.7 16.7c0 .8-.6 1.4-1.4 1.4H4.9c-.8 0-1.4-.6-1.4-1.4" />
      <circle cx="8" cy="16.7" r="1.9" />
      <circle cx="16" cy="16.7" r="1.9" />
      <path d="M10 16.7h4" />
    </>
  ),
  books: (
    <>
      <path d="M12 6.5C10.5 4.8 8 4.2 4.5 4.5c-.6.1-1 .6-1 1.2v12.6c0 .7.6 1.2 1.2 1.2 3.5.2 6-.4 7.3-1.8" />
      <path d="M12 6.5c1.5-1.7 4-2.3 7.5-2 0 .1 1 .6 1 1.2v12.6c0 .7-.6 1.2-1.2 1.2-3.5.2-6-.4-7.3-1.8" />
      <path d="M12 6.5v11.2" />
      <path d="M7 8.5c1.5-.2 2.8 0 3.8.6M7 11.5c1.5-.2 2.8 0 3.8.6" />
    </>
  ),
  toys: (
    <>
      <path d="M7.5 8h9c2.5 0 4.5 2 4.5 4.5 0 2-.8 3.6-2.3 4.4-.9.5-2 .2-2.5-.7l-.5-1H8.3l-.5 1c-.5.9-1.6 1.2-2.5.7C3.8 16.1 3 14.5 3 12.5 3 10 5 8 7.5 8Z" />
      <path d="M8 11v3M6.5 12.5h3" />
      <circle cx="15.5" cy="11.5" r=".9" />
      <circle cx="17.8" cy="13.5" r=".9" />
    </>
  ),
};

export const StoreCategoryIcon: React.FC<{ niche: StoreNicheId; className?: string }> = ({
  niche,
  className,
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.7}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className ?? 'w-5 h-5'}
    aria-hidden="true"
  >
    {ICON_PATHS[niche]}
  </svg>
);
