export type TemplateId =
  | 'sketch-order'         // Sketch — Sketch Order flagship (original, site's own sketch identity)
  | 'kaira-fashion'        // Kaira — Clean Minimal Fashion (Figma: TemplatesJungle)
  | 'stardesign-fashion'   // Editorial Fashion (Figma: StarDesign)
  | 'sneaker-soul'         // SNEAKER SOUL — Bold Streetwear (Figma: Byron Robertson)
  | 'watch-studio'         // Watch Store (Figma: imran naeem)
  | 'electronics-eshop'    // Electronics Eshop (Figma: Amir Rustamov)
  | 'cryonix-saas'         // SaaS & Digital Subscriptions (Figma: Auric-Studio)
  | 'yousuf-beauty'        // Natural Beauty — Cosmetics (Figma: Yousuf Raza)
  | 'restaurant-dscode'    // Restaurant (Figma: DSCODE)
  | '3legant-furniture'    // 3legant — Modern Furniture (Figma: Jenkate)
  | 'kids-toys-figma'      // Kids Toys & Games (Figma: Summit Nautiyal)
  | 'baby-toys'            // Baby Toys (Figma: Nguyen Nam)
  | 'protein-mart'         // Protein Mart — Fitness Supplements (Figma: Zahid)
  | 'chilso-jewelers'      // Chilso Jewelers — Dark Luxury (Figma: Muhammad Danish)
  | 'shopery-grocery'      // Shopery — Organic eCommerce (Figma: Templatecookie)
  | 'beanie-coffee'        // Beanie — Coffee Shop (Figma: TemplatesJungle)
  | 'monito-pets'          // Monito Pets — Pet Store (Figma Community; brand renamed, EGP prices)
  | 'coldrose-perfume'     // ColdRose — Perfume (Figma: TemplatesJungle)
  | 'plantly-plants'       // Plantly — Plant Shop (Figma: TemplatesJungle)
  | 'delicious-bakery'     // Delicious — Bakery & Cake Shop (Figma: TemplatesJungle)
  | 'booksaw-books'        // Booksaw — Book Store (Figma: TemplatesJungle)
  | 'glowy-skincare'       // Glowy — Skincare Store (Figma: TemplatesJungle)
  | 'skate-store'          // Skate — Skateboard Store (Figma: TemplatesJungle)
  | 'pedalhub-bikes'       // PedalHub — Bicycle Store (Figma: TemplatesJungle)
  | 'wingtea-tea'          // WingTea — Tea eCommerce (Figma: TemplatesJungle; free = homepage only)
  | 'ceramic-pottery'      // Ceramic — Handmade Pottery Shop (Figma: TemplatesJungle)
  | 'vaso-decor'           // Vaso — Interior Decor (Figma: TemplatesJungle; free = homepage only)
  | 'faucet-fixtures'      // Faucet — Bathroom & Kitchen (Figma: TemplatesJungle)
  | 'flower-delivery'      // Flower Delivery — Luxury Bouquets (Figma: Dmytro Tomashchuk)
  | 'shoplite-store'       // ShopLite — Simple eCommerce (Figma: TemplatesJungle)
  | 'gloria-fashion'       // Gloria — Modern Classic Fashion (Figma: TemplatesJungle; free = homepage only)
  | 'swanky-fashion'       // Swanky — Clean Modern Fashion (Figma: TemplatesJungle; free = homepage only)
  | 'denim-store'          // Denim — Modern Minimal Clothing (Figma: TemplatesJungle; free = homepage only)
  | 'stylish-shoes'        // Stylish — Shoe Store / Sneakers (Figma: TemplatesJungle)
  | 'modimal-fashion'      // modimal — Women's Clothing, 70+ screens (Figma Community; author not surfaced)
  | 'ourfit-streetwear'    // Ourfit — Streetwear / Urban Clothing (Figma: TemplatesJungle; free = homepage only)
  | 'kiddo-fashion'        // Kiddo — Kids Fashion (Figma: TemplatesJungle)
  | 'ultras-fashion'       // Ultras — Casual Wear (Figma: TemplatesJungle)
  | 'clean-boutique'
  | 'warm-basics'
  | 'active-wear'
  | 'handmade-craft'
  | 'pet-world'
  | 'rose-beauty'
  | 'burger-house'
  | 'home-atelier'      // Clean Boutique — Minimal Fashion (Sketch Order original layout)
  | 'oversized-tees'
  | 'hoodie-store'
  | 'joggers-pants'
  | 'cargo-pants'
  | 'basic-tees'
  | 'youth-shirts'
  | 'summer-shorts'
  | 'bomber-jackets'
  | 'tracksuits'
  | 'graphic-tees'
  | 'shawarma-spot'
  | 'sushi-asian'
  | 'oriental-sweets'
  | 'juice-smoothie'
  | 'ecomus'
  | 'glowify'
  | 'mariela'
  | 'toystore'
  | 'store-starter'
  | 'lens'
  | 'sveltekit-commerce-vercel'
  | 'nuxt-commerce-vercel'
  | 'blazity-ecommerce-vercel'
  | 'catalyst-bigcommerce-vercel'
  | 'wix-events-vercel'
  | 'wamjewelry-ui8'
  | 'kardone'
  | 'goemart'
  | 'magicmart'
  | 'detailed-car-care'
  | 'focal-point'
  | 'movers-framer'
  | 'helexa'
  | 'cluster-webflow'
  | 'woodland'
  | 'massively'
  | 'stellar'
  | 'mosaic-lite'
  | 'felix-cruip'
  | 'argon-cruip'
  | 'podcast-cruip'
  | 'pocket-tailwindplus'
  | 'compass-tailwindplus'
  | 'transmit-tailwindplus'
  | 'flexi-ui8'
  | 'swiper-fintech-ui8'
  | 'synctra-ui8'
  | 'codebase-dev'         // Codebase — Dev Gear (original, GitHub-style design language)
  | 'quantum-trade'        // Quant — Trading Desk Gear (original, Binance-style)
  | 'payflow-tech'         // PayFlow — Smart Business Tech (original, Stripe-style)
  | 'aura-store'           // Aura — Premium Tech Accessories (original, Apple-style)
  | 'cinehome'             // CineHome — Home Cinema Gear (original, Netflix-style)
  | 'all-store'            // AllStore — Everything Marketplace (original, Amazon-style)
  | 'volt-sport'           // Volta — Sneakers & Streetwear (original, Nike-style)
  | 'bayti-living'         // Bayti — Affordable Home Living (original, IKEA-style)
  | 'electra-ev'           // Electra — EV & Future Tech (original, Tesla-style)
  | 'sanaa-handmade'       // Sanaa — Handmade Crafts (original, Etsy-style)
  | 'palette-studio'       // Palette — Creative Studio Supplies (original, Figma-style)
  | 'daftar-paper'         // Daftar — Minimal Stationery (original, Notion-style)
  | 'playzone-gaming'      // PlayZone — Gaming Gear (original, Discord-style)
  | 'roast-coffee'         // Roast — Coffee & Café Goods (original, Starbucks-style)
  | 'decora-home'          // Decora — Home Décor & Styling (original, Pinterest-style)
  | 'darb-bikes'           // Darb — Mountain Bikes & Trail Gear (original, ROCKSHIFT-style design language)
  | 'sitra-modest'         // Sitra — Modest Fashion (original)
  | 'nabta-plants'         // Nabta — Plant Shop (original)
  | 'naseem-perfume'       // Naseem — Fragrance House (original)
  | 'frame'                // Frame — OLED Reels Streetwear (original, FRM)
  | 'kaset'                // Kaset — Vintage Graphic & Pop (original, KASET)
  | 'set'                  // Set — Shop The Look Builder (original, SET)
  | 'cero'                 // Cero — Dark Chrome DROP 03 (original, CERO)
  | 'mada'                 // Mada — Quiet Street-Luxury Editorial (original, MADA)
  | 'kode'                 // Kode — Lime Brutalist DROP 04 (original, KODE)
  | 'volt'                 // Volt — Smart Audio & Electronics (original, VOLT)
  | 'kicks'                // Kicks — Sneakers Arcade Pop (original, KICKS)
  | 'teko'                 // Teko — Smart Gadgets Funnel Pop (original, TEKO)
  | 'athar'                // Athar — Luxury Perfume Vertical Blinds (original, ATHAR)
  | 'diya'                 // Diya — Architectural Lighting Dual-Track (original, DIYA)
  | 'madar'                // Madar — Eyewear Gallery Track + Dock (original, MADAR)
  | 'nawah'                // Nawah — Desk Hardware Archive Table (original, NAWAH)
  | 'port'                 // Port — Studio OS Gaming Store (original, PORT OS)
  | 'meter'                // Meter — Light Studio OS Streetwear (original, STORE OS)
  | 'safo'                 // Safo — Skincare Spatial Canvas (original, SAFO)
  | 'rashfa'              // Rashfa — Coffee & Matcha Dispenser (original, RASHFA)
  | 'nada'                // Nada — Botanical Skincare Diagnostic Concierge (original, نَدى)
  | 'hal'                 // Hal — Smart Home/Kitchen Gadgets Live Proof Stage (original, حَل)
  | 'naseej'              // Naseej — Luxury Modest Abayas & Kaftans Runway (original, نَسِيج)
  | 'chroma'              // Chroma — Youth Tech Accessories 3D Card Deck (original, كروما)
  | 'ard'                 // Ard — Furniture Architectural Lookbook (original, أَرْض)
  | 'numo'                // Numo — Kids Montessori Milestone Track (original, نُمو)
  | 'voltlab'             // VoltLab — Sports Supplements Performance HUD (original, فُولت); 'Volt' taken by electronics, 'Volta' by old sneakers
  | 'mihwar'               // Mihwar — Daily Essentials Morphing Bento Grid (original, مِحور)
  | 'nasaq'                // Nasaq — Editorial Broadsheet Men's Winter Fashion (original, نَسَق)
  | 'kadr'                 // Kadr — Men's Fashion Film Archive (original, كَادر)
  | 'sabk'                 // Sabk — Aluminum Luggage Feature Chapters (original, سَبْك)
  | 'fariq'                // Fariq — Smartwatch VS Duel Store (original, فَارق)
  | 'riwaq'                // Riwaq — Kinetic Architectural Ribbons Homeware (original, رِواق)
  | 'sarh'                 // Sarh — Luxury Espresso Machine Monolith Configurator (original, صَرْح)
  | 'inferno'              // Inferno — Artisan Pizza Dark Studio (original, English-first)
  | 'monolith'             // Monolith — Special streetwear drop (original, locked design)
  | 'atelier'              // Atelier — Special luxury couture (original, locked design)
  | 'stride'               // Stride — Special sneakers (original, locked design)
  | 'nexus'                // Nexus — Special electronics (original, locked design)
  | 'aether'               // Aether — Special perfume/beauty (original, locked design)
  | 'chrono'               // Chrono — Special watches/jewelry (original, locked design)
  | 'void-raw'             // Void — Special streetwear (brutalist fabric lab, locked layout; font/highlight open)
  | 'kutla-studio'         // Kutla — Special streetwear (quiet-luxury sand, locked layout; font/highlight open)
  | 'noise-street';        // Noise — Special streetwear (zine crimson, locked layout; font/highlight open)

export type StoreThemeId = 'modern-clean' | 'comic-red' | 'minimal-luxury' | 'sketch-mono';

export interface StoreTheme {
  id: StoreThemeId;
  name: string;
  nameEn: string;
  styleMode: 'modern' | 'sketch';
  bgPaper: string;
  cardBg: string;
  inkColor: string;
  accentColor: string;
  secondaryAccent: string;
  borderColor: string;
  borderRadius: string;
  boxShadow: string;
  description: string;
  tag: string;
}

export interface StoreTemplate {
  id: TemplateId;
  name: string;
  nameEn: string;
  categoryName: string;
  badge: string;
  themeStyle: 'modern' | 'luxury-dark' | 'minimal' | 'retro' | 'sketch' | 'editorial' | 'warm-dark' | 'grid-dark' | 'paper' | 'playful' | 'bold' | 'luxury' | 'warm' | 'romantic' | 'classic' | 'clean' | 'earthy' | 'fresh' | 'tailored' | 'chic' | 'polished' | 'tech' | 'showcase' | 'pro' | 'subscription';
  accentColor: string;
  bgPage: string;
  cardBg: string;
  textColor: string;
  description: string;
  previewImage: string;
  categories: string[];
  priceTier?: 'standard' | 'pro' | 'custom';
  layout?: string;
  heroStyle?: string;
  // Dual-tier templates (Phase 1, config/template-tiers.ts):
  // 'special' = locked-design flagship (design overrides are
  // stripped from its store config everywhere); absent =
  // 'flexible', the freely restylable default.
  tier?: 'flexible' | 'special';
}

// ---------------------------------------------------------------------------
// SIZE GUIDE — the store owner's editable size table (B11). One guide per
// store (storeConfig.sizeGuide); it overrides the template's own guide
// (eo.sizeGuide in studioData.ts) when set. Shape mirrors
// EasyOrdersSizeGuide (columns + rows) so a template guide can be used
// as-is wherever a SizeGuide is expected; `note` is the owner-editable
// footnote line. Defined here (not imported from studioData.ts) because
// studioData.ts imports its types from this file.
// ---------------------------------------------------------------------------

export interface SizeGuide {
  columns: string[];
  rows: { size: string; values: string[] }[];
  note?: string;
}

/** Sensible default table, pre-filled for clothing stores so the guide is
 *  never empty. Measurements in cm (chest / waist / length / shoulder). */
export const DEFAULT_SIZE_GUIDE: SizeGuide = {
  columns: ['المقاس', 'صدر', 'خصر', 'طول', 'كتف'],
  rows: [
    { size: 'S', values: ['48', '40', '66', '42'] },
    { size: 'M', values: ['51', '43', '68', '44'] },
    { size: 'L', values: ['54', '46', '70', '46'] },
    { size: 'XL', values: ['57', '49', '72', '48'] },
    { size: '2XL', values: ['60', '52', '74', '50'] },
  ],
  note: 'كل المقاسات بالسنتيمتر.',
};

/** Niches whose stores sell wearable garments (editor is offered). */
export const CLOTHING_NICHES: ReadonlyArray<CustomStoreConfig['niche']> = [
  'fashion',
  'sneakers',
  'streetwear',
  'shoes',
  'denim',
  'modest',
  'kids',
];

/** True for garment-selling niches (the size-guide editor is offered). */
export const isClothingNiche = (niche: CustomStoreConfig['niche']): boolean =>
  (CLOTHING_NICHES as ReadonlyArray<string>).includes(niche);

/**
 * The guide a storefront shows: the owner's stored guide wins, then the
 * template's own guide, then the shared default — but only for the
 * pure-clothing niches. 'kids' is deliberately NOT auto-defaulted: the
 * niche also covers toy stores (toystore, leabti-kids), so a kids store
 * shows a guide only when its template carries one or the merchant
 * fills one in.
 */
export const effectiveSizeGuide = (
  storeGuide: SizeGuide | undefined,
  templateGuide: SizeGuide | undefined,
  niche: CustomStoreConfig['niche'],
): SizeGuide | undefined =>
  storeGuide ??
  templateGuide ??
  (niche === 'fashion' || niche === 'sneakers' || niche === 'streetwear' || niche === 'shoes' || niche === 'denim' || niche === 'modest'
    ? DEFAULT_SIZE_GUIDE
    : undefined);

// ---------------------------------------------------------------------------
// Storefront sections system (Studio "الأقسام" panel).
// Every block a bought storefront can render gets a toggle in
// CustomStoreConfig.sections; the six home-flow blocks are additionally
// reorderable via CustomStoreConfig.sectionOrder. Old configs (saved
// before a key existed) treat a missing key as ON — see isSectionOn —
// so turning a section off is always an explicit merchant choice.
// ---------------------------------------------------------------------------
/** Every toggleable storefront block. `reviewsSection` has no storefront
 *  block yet (only per-product stars on the product page) and
 *  `analyticsDashboard` is a portal feature — both stay out of the
 *  Studio storefront list (see getSectionDefs). */
export type StoreSectionKey =
  | 'announcementBar'
  | 'heroBanner'
  | 'categoriesBar'
  | 'bestSellers'
  | 'flashSale'
  | 'countdown'
  | 'benefits'
  | 'newsletter'
  | 'footer'
  | 'floatingCart'
  | 'instantWhatsappCart'
  | 'sizeGuide'
  | 'badges'
  | 'reviewsSection'
  | 'analyticsDashboard';

/** The home-flow blocks the merchant may reorder (header / footer /
 *  floating cart / WhatsApp / size guide / badges are chrome or live on
 *  other screens, so they have toggles but no order slot). */
export type OrderableSectionKey =
  | 'heroBanner'
  | 'categoriesBar'
  | 'countdown'
  | 'bestSellers'
  | 'flashSale'
  | 'benefits';

/** Default on for every section (a new store shows everything). */
export const DEFAULT_SECTIONS: Record<StoreSectionKey, boolean> = {
  announcementBar: true,
  heroBanner: true,
  categoriesBar: true,
  bestSellers: true,
  flashSale: true,
  countdown: true,
  benefits: true,
  newsletter: true,
  footer: true,
  floatingCart: true,
  instantWhatsappCart: true,
  sizeGuide: true,
  badges: true,
  reviewsSection: true,
  analyticsDashboard: true,
};

/** Default flow order = the historical DOM order, so stores that never
 *  reorder look exactly as before. */
export const DEFAULT_SECTION_ORDER: OrderableSectionKey[] = [
  'heroBanner',
  'categoriesBar',
  'countdown',
  'bestSellers',
  'flashSale',
  'benefits',
];

/** A section is on unless explicitly switched off. Missing keys (old
 *  configs saved before the key existed) read as ON. */
export const isSectionOn = (
  config: { sections?: Partial<Record<StoreSectionKey, boolean>> } | null | undefined,
  key: StoreSectionKey,
): boolean => config?.sections?.[key] !== false;

/** Validate a saved order: keep known keys in the saved sequence, drop
 *  unknown ones, append any missing default keys at the end. */
export const effectiveSectionOrder = (
  order: OrderableSectionKey[] | undefined | null,
): OrderableSectionKey[] => {
  const seen = new Set<OrderableSectionKey>();
  const next: OrderableSectionKey[] = [];
  for (const key of order ?? []) {
    if (DEFAULT_SECTION_ORDER.includes(key) && !seen.has(key)) {
      seen.add(key);
      next.push(key);
    }
  }
  for (const key of DEFAULT_SECTION_ORDER) {
    if (!seen.has(key)) next.push(key);
  }
  return next;
};

/** Fill a loaded config's sections + order with defaults for any key the
 *  saved config predates (old drafts / old tenant rows). */
export const normalizeStoreSections = <T extends {
  sections?: Partial<Record<StoreSectionKey, boolean>>;
  sectionOrder?: OrderableSectionKey[];
}>(config: T): T => ({
  ...config,
  sections: { ...DEFAULT_SECTIONS, ...(config.sections ?? {}) },
  sectionOrder: effectiveSectionOrder(config.sectionOrder),
});

/**
 * One colour of a product with its own photo gallery (Module 7 pro
 * product editor, 2026-12-12). `images` holds 0–4 photos for THIS
 * colour (data URLs from the high-res uploader, or plain URLs); empty
 * means "fall back to the product's default gallery". `nameAr` is the
 * Arabic display name (curated swatch name, or a merchant/custom name).
 */
export interface ProductColorVariant {
  id: string;
  nameAr: string;
  hex: string;
  images: string[];
  /** M5 Merchant OS: per-colour stock (Pro variant-stock). Absent =
   *  fall back to the product-level stockQuantity / untracked. */
  stock?: number;
}

/** Stock state set in the pro editor. Absent = 'in-stock' (old products). */
export type ProductStockStatus = 'in-stock' | 'low-stock' | 'sold-out';

/** Promo badge pill picked in the pro editor. Absent/'none' = no badge. */
export type ProductPromoBadge =
  | 'none'
  | 'best-seller'
  | 'new'
  | 'special-offer'
  | 'free-shipping';

export interface CustomProduct {
  id: string;
  name: string;
  price: number;
  originalPrice?: number;
  costPrice?: number; // Cost price for calculating net profit
  category: string;
  description?: string;
  tag?: string;
  imageUrl: string;
  sketchSvg?: string;
  badge?: string;
  sizes?: string[];
  colors?: { name: string; hex: string }[];
  rating?: number;
  reviewsCount?: number;
  soldCount?: string;
  /** Key-feature bullets shown on the product page (e.g. phone specs). */
  features?: string[];
  // ---- Module 7 pro product editor (all optional, backwards-compatible:
  // every pre-module product/config renders exactly as before). The whole
  // product object travels Studio draft -> order store_config -> approval
  // stamp -> tenant store, and mergeStoreConfigs merges products by id
  // wholesale, so these fields need no extra persistence plumbing.
  /** Default photo gallery, 1–5 images; [0] is the main photo and is
   *  kept in sync with `imageUrl` on save. Absent -> [imageUrl]. */
  gallery?: string[];
  /** Colour variants with per-colour photos. When present this is the
   *  source of truth and `colors` is rewritten from it on save so legacy
   *  renderers (dots, cart colour name) keep working unchanged. */
  colorVariants?: ProductColorVariant[];
  /** Stock state; 'sold-out' disables add-to-cart on the storefront. */
  stockStatus?: ProductStockStatus;
  /** Optional remaining quantity (display/merchant info; the 3-state
   *  status above is what gates buying). */
  stockQuantity?: number;
  /** Promo badge pill rendered on cards / quick-view / product page. */
  promoBadge?: ProductPromoBadge;
  /** إظهار في المتجر — false hides the product from every storefront
   *  surface while keeping it editable in Studio/portal. Absent = shown. */
  visible?: boolean;
  /** Optional merchant SKU / product code. */
  sku?: string;
  /** M5 Merchant OS: per-variant stock keyed by variantKey(size,color)
   *  (see src/lib/merchantOs.ts). Absent key = untracked for that
   *  variant. Only meaningful when the plan has variantStock (Pro). */
  variantStock?: Record<string, number>;
}

/** M5 Merchant OS promo code (merchant's own store codes, Pro). */
export interface MerchantPromoCode {
  code: string;
  discountPct: number;
  active: boolean;
  minSubtotal?: number;
}

/** M5 Merchant OS store settings. Travels inside store_config so the
 *  live checkout reads the merchant's own shipping/payment config.
 *  Absent = today's behaviour exactly (flat 50 shipping, all three
 *  payment methods, no promo codes). Payment numbers are the
 *  MERCHANT's own — never platform numbers. */
export interface MerchantStoreSettings {
  /** Default shipping fee (EGP). Absent = 50 (legacy flat fee). */
  shippingFeeDefault?: number;
  /** Per-governorate shipping fee overrides (EGP), keyed by any of
   *  Egypt's 27 governorates (lib/governorates.ts). Missing key =
   *  that governorate's sensible default fee. */
  shippingFees?: Record<string, number>;
  /** Free-shipping threshold override (EGP subtotal). */
  freeShippingThreshold?: number;
  payments?: {
    cod: boolean;
    instapay: boolean;
    instapayNumber?: string;
    vodafoneCash: boolean;
    vodafoneNumber?: string;
  };
  promoCodes?: MerchantPromoCode[];
  /** Newsletter promo mirror (config/newsletter-promo.ts). */
  newsletterPromo?: import('../../config/newsletter-promo').NewsletterPromo;
}

export interface StoreSectionToggle {
  id: string;
  label: string;
  icon: string;
  enabled: boolean;
}

// ---------------------------------------------------------------------------
// STOREFRONT LAYOUT AXES — single source of truth for the structural axes
// of a storefront layout (header, hero, categories, product listing, cart,
// footer). Defined here (not in studioData.ts) because studioData.ts already
// imports its types from this file; defining them here avoids a circular
// import. studioData.ts re-exports them, so renderers may import from
// either './studioData' or '../types'.
// ---------------------------------------------------------------------------

/** Header structure. The first 10 values are the legacy axis values
 *  (pre-2026-12-13 configs may still store them; they keep rendering
 *  via headerPresetForAxis). The last 10 are the Module 4 header
 *  styles offered in Studio الهيكل → الهيدر; the 42 presets migrated
 *  onto them (see studioData LAYOUT_PRESETS). */
export type HeaderAxis =
  | 'standard' | 'minimal' | 'transparent' | 'logo-only' | 'hamburger' | 'centered' | 'split-nav' | 'dark-bar' | 'compact' | 'announcement'
  | 'apple-liquid-glass' | 'split-dynamic-island' | 'frosted-edge-glass' | 'obsidian-floating-bar'
  | 'luxury-centered-editorial' | 'announcement-ticker-glass' | 'command-search-header'
  | 'broadsheet-ink-masthead' | 'transparent-overlay-hero' | 'minimal-corner-docks';
/** Hero structure. 'none' = no hero, products first. */
export type HeroAxis = 'slider' | 'banner' | 'full-bleed' | 'split' | 'dark' | 'none' | 'minimal-text' | 'countdown' | 'split-reverse' | 'gradient';
/** Category navigation structure. */
export type CategoriesAxis = 'pills' | 'text-links' | 'tiles' | 'tabs' | 'select' | 'list' | 'circles' | 'chips-outline' | 'scroll-cards' | 'vertical';
/** Product listing structure. */
export type ProductsAxis = 'grid-2' | 'grid-3' | 'large-cards' | 'rows' | 'menu-list' | 'gallery' | 'grid-4' | 'carousel' | 'compact-rows' | 'masonry';
/** Cart placement. */
export type CartAxis = 'sticky-bar' | 'floating' | 'bottom-nav' | 'header-only' | 'floating-pill' | 'mini-bar' | 'checkout-bar' | 'top-bar' | 'drawer' | 'center-fab';
/** Footer structure. */
export type FooterAxis = 'newsletter' | 'trust' | 'minimal' | 'wordmark' | 'links-columns' | 'social' | 'payment' | 'big-cta' | 'contact' | 'dark';

/** The six structural axes that fully describe a storefront layout. */
export interface LayoutAxes {
  header: HeaderAxis;
  hero: HeroAxis;
  categories: CategoriesAxis;
  products: ProductsAxis;
  cart: CartAxis;
  footer: FooterAxis;
}

/**
 * Inline word/phrase styling rule (Module 4 — Studio «تلوين وتخصيص خط
 * كلمات محددة»). One rule styles every exact occurrence of `phrase`
 * inside the headline text its `targetField` maps to. The mapping is
 * honest about what text actually exists in a store config — there is
 * no separate hero-title/subtitle/story copy field; the merchant's
 * real headline texts are `storeName` and `tagline`:
 *  - 'heroTitle'    -> the storeName headline slots (SmartHeroBanner
 *                      title + the generic hero <h1>/<h2> name lines);
 *  - 'tagline'      -> the tagline slots (hero subtitle lines, and the
 *                      branches where the tagline IS the hero title);
 *  - 'heroSubtitle' -> alias of 'tagline' (same underlying string —
 *                      the tagline is what renders as hero subtitle);
 *  - 'storyTitle'   -> no generic-storefront story headline exists yet;
 *                      the renderer supports it, the Studio editor does
 *                      not offer it until such a section ships.
 * Rendered by StyledRichHeadline (storefront/StyledRichHeadline.tsx):
 * exact-phrase matching, longest phrase first, no overlapping wraps.
 */
export interface TextHighlightRule {
  id: string;
  targetField: 'heroTitle' | 'heroSubtitle' | 'storyTitle' | 'tagline';
  /** Exact phrase to style (matched verbatim, case-sensitive). */
  phrase: string;
  /** CSS hex colour, e.g. '#E63926'. */
  colorHex: string;
  /** CSS font-family override; absent = inherit the store font. */
  fontFamily?: string;
  italic?: boolean;
  weight?: 'normal' | 'bold' | 'black';
}

export interface CustomStoreConfig {
  storeName: string;
  tagline: string;
  niche: 'sneakers' | 'streetwear' | 'coffee' | 'food' | 'handmade' | 'tech' | 'furniture' | 'beauty' | 'watches' | 'electronics' | 'subscriptions' | 'kids' | 'pets' | 'flowers' | 'books' | 'decor' | 'grocery' | 'fashion' | 'modest' | 'shoes' | 'perfume' | 'plants' | 'bakery' | 'skincare' | 'skate' | 'bikes' | 'tea' | 'fixtures' | 'denim' | 'home-kitchen' | 'fitness' | 'jewelry' | 'general' | 'digital' | 'tools' | 'automotive' | 'toys' | 'luggage';
  templateId: TemplateId;
  themeId?: StoreThemeId;
  accentColor: string;
  // The Studio color-scheme preset the merchant picked (studioColorSchemes.ts).
  // It travels with the order into tenant_stores.store_config so the bought
  // live store renders with the same tone (TenantLiveStore resolves it).
  // Absent -> the template's own colours (today's behavior).
  colorSchemeId?: string;
  // Storefront dark/light mode (Studio toggle, 2026-12-14). Travels
  // Studio -> order -> approval -> live store inside store_config like
  // colorSchemeId; buildInitialStoreConfig stamps the template's
  // native mode, picking a colour scheme clears it (the scheme's own
  // tone wins until the merchant flips the toggle again). Absent
  // (old drafts/orders/stores) -> native tone, unchanged rendering.
  // Applied via applyColorMode + deriveSafePalette
  // (src/utils/theme-contrast.ts) in preview and live store alike.
  colorMode?: 'light' | 'dark';
  // The Studio font the merchant picked (a CSS font-family string from
  // FullPageStoreStudio FONT_FAMILIES, e.g. "'Almarai', 'Cairo', sans-serif").
  // Stamped into the config when the merchant picks a font, so it travels
  // Studio -> order -> approval -> live store (TenantLiveStore prefers it
  // over the template's own fontFamily). Absent -> the template's font.
  fontFamily?: string;
  /** The owner's editable size-guide table (B11). Travels Studio ->
   *  order -> approval -> live store exactly like fontFamily. Absent ->
   *  the template's own guide (eo.sizeGuide), else the shared default
   *  for clothing niches (see effectiveSizeGuide). */
  sizeGuide?: SizeGuide;
  /** Button sounds on/off (Task 7). Merchant-controlled in the Studio; default true when absent. */
  soundsEnabled?: boolean;
  /** Storefront language chosen in the Studio: 'ar' (RTL, default when
   *  absent — existing stores unaffected) or 'en' (LTR, EN dictionary in
   *  storefront/storeLanguage.tsx). Travels Studio -> order -> approval
   *  -> live store inside store_config like layoutPreset. Merchant
   *  content (names, products, categories) is never translated. */
  storeLanguage?: 'ar' | 'en';
  // Inline word/phrase styling rules (Module 4, TextHighlightRule
  // above). Travels Studio -> order -> approval -> live store inside
  // store_config like colorMode/storeLanguage. Absent/empty (old
  // drafts/orders/stores) -> headlines render plain, unchanged.
  // Applied by StyledRichHeadline at the generic hero headline slots
  // in the Studio preview and TenantLiveStore alike.
  textHighlights?: TextHighlightRule[];
  // Limited-offer countdown target (ISO date). Set by the template default
  // (5 days ahead) when the template's eo.countdown is on; the merchant
  // can change it in the Studio. Absent -> no countdown shown.
  offerEndsAt?: string;
  // Sync metadata for Studio <-> portal merges (see mergeStoreConfigs in
  // storePersistence.ts): ISO timestamp of the last config save, and the
  // ids of products deleted in either editor so a merge never resurrects
  // them. Absent on old configs -> treated as "very old".
  configUpdatedAt?: string;
  deletedProductIds?: string[];
  /** Blank-canvas mode: demo content cleared by merchant; blocks
   *  category/product resurrection in sanitize + live top-up. */
  canvasCleared?: boolean;
  customDomain: string;
  currency: string;
  whatsappNumber: string;
  governorate: string;
  sections: {
    announcementBar: boolean;
    heroBanner: boolean;
    categoriesBar: boolean;
    sizeGuide: boolean;
    bestSellers: boolean;
    flashSale: boolean;
    countdown: boolean;
    benefits: boolean;
    newsletter: boolean;
    footer: boolean;
    floatingCart: boolean;
    badges: boolean;
    reviewsSection: boolean;
    instantWhatsappCart: boolean;
    analyticsDashboard: boolean;
  };
  /** Merchant-chosen order of the six home-flow sections (see
   *  OrderableSectionKey). Travels Studio -> order -> approval -> live
   *  store exactly like `sections`; absent -> DEFAULT_SECTION_ORDER. */
  sectionOrder?: OrderableSectionKey[];
  categories: string[];
  products: CustomProduct[];
  images?: { logo?: string; hero?: string; banner?: string; };
  /** Media bridge (STEP1-2 customize-buy): flat mirror of
   *  images.logo for brand-preview/legacy configs and public-DTO
   *  consumers. normalizeStoreConfigContract
   *  (config/store-config-contract.ts) keeps the two in sync on
   *  every save/submit/stamp/load hop; images.logo is canonical. */
  logoUrl?: string;
  // The plan the client bought (standard/pro/custom) — stored here too so it
  // travels inside store_config (no schema migration) and gates portal tabs.
  planTier?: 'standard' | 'pro' | 'custom';
  // Storefront layout preset chosen for this store (a LAYOUT_PRESETS id in
  // studioData.ts). Absent -> the preset derived from the template id via
  // storeLayoutFor(templateId). Set by buildInitialStoreConfig.
  layoutPreset?: string;
  // Industry hero architecture (src/config/industry-architectures.ts,
  // 12 ids; legacy 8-archetype values normalize on read) picked
  // in the Studio «الهيكل» panel. Travels Studio -> order -> approval ->
  // live store inside store_config like layoutPreset (approval is a
  // wholesale overlay, mergeStoreConfigs preserves it). Absent (old
  // drafts/orders/stores, and buildInitialStoreConfig — stamping there
  // would cycle studioData <-> lib/heroArchetypes) -> renderers resolve
  // heroArchetypeForTemplate(templateId), so every store still gets its
  // template's archetype with no migration.
  heroArchetype?: import('../lib/heroArchetypes').HeroArchetypeId;
  // Design DNA World (2026-12-14, src/config/design-worlds.ts): one of
  // the 8 worlds, stamped by buildInitialStoreConfig from the
  // template's traits and travelling Studio -> order -> approval ->
  // live store inside store_config like layoutPreset. Absent (old
  // drafts/orders/stores) -> resolveDesignWorld derives the template's
  // world, so existing stores render their world with no migration.
  designWorld?: import('../config/design-worlds').DesignWorldId;
  // Per-axis overrides on top of the preset (the Studio layout chooser /
  // customizer writes these). resolveStoreLayout() applies them over the
  // preset axes; isCustomLayout() reports whether any are set.
  layoutOverrides?: Partial<LayoutAxes>;
  // Motion effects the merchant enabled in the Studio (Module 2 — ids from
  // src/config/motion-effects.ts). Travels Studio draft -> order ->
  // approval -> live store inside store_config like layoutPreset.
  // Absent (pre-module stores) -> balanced defaults on render; an explicit
  // empty array -> no effects. See resolveMotionEffects.
  motionEffects?: import('../config/motion-effects').MotionEffectId[];
  // 3D button style picked in the Studio «الهيكل» section (ids from
  // src/config/button-styles.ts). Travels Studio draft -> order ->
  // approval -> live store inside store_config like motionEffects.
  // Absent/unknown (pre-module stores) -> legacy flat buttons, unchanged;
  // new stores get DEFAULT_BUTTON_STYLE from buildInitialStoreConfig.
  buttonStyle?: import('../config/button-styles').ButtonStyleId;
  // Background depth treatment picked in the Studio colours panel
  // (ids from src/config/store-background.ts). Travels Studio draft ->
  // order -> approval -> live store inside store_config like
  // buttonStyle. Absent/unknown (pre-module stores, gallery covers)
  // -> 'world' recipe at 'soft' intensity, so cover == preview == live
  // with no migration; 'plain' restores the flat background.
  backgroundStyle?: import('../config/store-background').BackgroundStyleId;
  backgroundIntensity?: import('../config/store-background').BackgroundIntensityId;
  /** M5 Merchant OS settings (shipping / payments / promo codes). */
  merchantSettings?: MerchantStoreSettings;
  /** Stored newsletter promo (newsletter removed 2026-12-16;
   *  absent = disabled, D6-28). See config/newsletter-promo.ts. */
  newsletterPromo?: import('../../config/newsletter-promo').NewsletterPromo;
  /** Merchant payment gateways (Module 2, 2026-12-15): COD / InstaPay /
   *  Vodafone Cash / card gateway with the merchant's own numbers.
   *  Mirrored from tenant_stores.payment_settings_json so checkout
   *  works before that column exists. Absent = legacy
   *  merchantSettings.payments migrates forward (lib/merchantPayments). */
  paymentSettings?: import('../lib/merchantPayments').MerchantPaymentSettings;
  /** Merchant copy overrides (text editability, 2026-12-18):
   *  exact default visible string -> merchant replacement, ar and
   *  en defaults are separate keys. Applied at render by
   *  CopyOverrideBoundary (Studio preview / live store / demo);
   *  absent/empty = every default renders unchanged. Content, not
   *  design: allowed on Special templates (never stripped by
   *  config/template-tiers), edited in Studio «النصوص». Caps +
   *  cleaning: config/copy-overrides.ts. Travels Studio draft ->
   *  order -> approval -> live store inside store_config like
   *  layoutPreset; mergeStoreConfigs treats a present object
   *  (even {}) as authoritative so resets stick, absence
   *  preserves the live value. */
  copyOverrides?: Record<string, string>;
  /** Merchant image overrides: original src -> replacement. */
  imageOverrides?: Record<string, string>;
  /** Brand-preview carry-over (2026-12-19): optional merchant contact
   *  copy from «جرّب بيانات متجرك». Absent = template defaults. */
  announcementText?: string;
  locationText?: string;
  workingHours?: string;
  contactEmail?: string;
  socialLinks?: { instagram?: string; facebook?: string; tiktok?: string };
  /** Module 4 niche carry-over (2026-12-19): the merchant's
   *  analyzed niche/subStyle/brief from «جرّب بيانات متجرك»,
   *  stamped by mergeBrandPreview alongside the niche image URLs
   *  in images/products. `niche` above is also mapped to the
   *  config taxonomy. Absent = no niche analysis was applied. */
  brandNiche?: string;
  brandSubStyle?: string;
  nicheBrief?: string;
  /** Planner-plan carry-over (integration G, 2026-12-19): variant
   *  decision/toggle, custom niche label/pill, full plan and
   *  custom-niche-media images from «جرّب بيانات متجرك», stamped
   *  by mergeBrandPreview (whitelisted in lib/brandPreviewPlan).
   *  Travels Studio -> order -> approval -> live store inside
   *  store_config; absent = no planner analysis was applied. */
  variantsOverride?: boolean;
  variantsEnabled?: boolean;
  variantDecision?: import('../lib/brandPreviewPlan').VariantDecision;
  customNiche?: import('../lib/brandPreviewPlan').CustomNiche;
  customNicheLabel?: string;
  brandPreviewPlan?: import('../lib/brandPreviewPlan').BrandPreviewPlan;
  customMediaImages?: import('../lib/brandPreviewPlan').CustomMediaImage[];
  /** Logo + store-name pairing (forensic module 4, 2026-12-19):
   *  false = headers/footers show the merchant logo WITHOUT the
   *  store name beside it (logo-only branding). Absent/true =
   *  logo + name. Only takes effect when images.logo is set —
   *  hiding the name with no logo would blank the brand slot.
   *  Travels Studio -> order -> approval -> live store inside
   *  store_config like the other brand fields. */
  showStoreNameWithLogo?: boolean;
  /** Logo frame: auto (frameless/adaptive) | soft | circle. */
  logoFrameStyle?: import('../../config/logo-frame').LogoFrameStyleId;
  // NOTE: persistent storage must move to a database (Supabase) in the next phase, not localStorage.
}

export type StoreProduct = CustomProduct;

export interface PricingPlan {
  id: 'standard' | 'pro' | 'custom';
  name: string;
  nameEn: string;
  price: number | 'custom';
  priceDisplay: string;
  badge?: string;
  description: string;
  features: string[];
  limitations?: string;
  isPopular?: boolean;
  // Admin OS M8 (published pricing merge, src/lib/pricingPlans.ts).
  // All optional: absent = the pre-M8 card, byte for byte. A discount
  // badge renders only when showDiscountBadge is true AND a real
  // compare-at price above the current price was published.
  compareAtPrice?: number | null;
  discountPct?: number | null;
  saveAmountEgp?: number | null;
  showDiscountBadge?: boolean;
  shimmerEnabled?: boolean;
  ctaText?: string;
  highlightPills?: string[];
  customNote?: string;
  customPriceLabel?: string;
}

export interface CartItem extends CustomProduct {
  quantity: number;
  selectedSize?: string;
  selectedColor?: string;
  /** M5 COGS freeze at order time (unit cost snapshot). Later cost
   *  edits never rewrite a placed order's profit. */
  unitCost?: number;
  cogs?: number;
  netProfit?: number;
}

export interface FeatureItem {
  id: string;
  title: string;
  description: string;
  category: 'core' | 'orders' | 'marketing' | 'custom' | 'identity' | 'integrations';
  basePrice: number;
  daysNeeded: number;
  blueprintModule: string;
  sketchIcon: string;
}

export interface BlueprintFormData {
  fullName: string;
  customerEmail?: string;
  isGoogleVerified?: boolean;
  googleProfile?: {
    email: string;
    name: string;
    picture?: string;
  };
  storeName: string;
  storeType: string;
  whatsapp: string;
  governorate: string;
  paymentMethod: string;
  selectedPlan: 'standard' | 'pro' | 'custom';
  notes: string;
  selectedFeatures?: string[];
  themeId?: string;
  customStoreConfig?: CustomStoreConfig;
  subdomain?: string;
  receiptImageUrl?: string;
  transactionRef?: string;
}

export interface ClientOrderRequest {
  id: string;
  // Row uuid (website_orders.id) — preserved from the DB so update/delete
  // match on the uuid, not on the display id alone (2026-12-10: the old
  // 4-digit display ids could collide). Absent for local-only orders.
  uuid?: string;
  createdAt: string;
  clientName: string;
  customerEmail?: string;
  isGoogleVerified?: boolean;
  whatsappNumber: string;
  brandName: string;
  subdomain: string;
  selectedPlan: 'standard' | 'pro' | 'custom';
  planName: string;
  amount: number | string;
  templateId: TemplateId;
  templateName: string;
  paymentMethod: 'instapay' | 'vodafone_cash'; // InstaPay + Vodafone Cash — Kareem, 2026-12-06. No card.
  transactionRef?: string;
  receiptImageUrl?: string; // Transfer receipt image reference (max 2MB preview; upload to storage in Phase 2)
  receiptImageName?: string;
  receiptUploadedAt?: string;
  // Storage path of the uploaded receipt (receipts/<uuid>/<file>) — kept
  // so the admin can mint a fresh signed URL on view; the signed URL in
  // receiptImageUrl expires after 1h.
  receiptPath?: string;
  // The governorate the client picked in the order form. Travels inside
  // store_config (website_orders has no governorate column) — see
  // websiteOrderRowToClientOrder / clientOrderToWebsiteOrderRow.
  governorate?: string;
  notes?: string;
  // Admin OS M8 promo: amount above is the DISCOUNTED total actually
  // paid; these record how it was reached. Absent = no promo used.
  promoCode?: string;
  originalAmount?: number;
  discountPct?: number;
  // Referral coupon ({SLUG}SK, 10%) when promoCode is one: the
  // referrer store credited once this order is approved/paid.
  referralCode?: string;
  referrerSlug?: string;
  // 'rejected'/'archived' are written by the admin decision/archive
  // flows (TS-2: they were missing from this union, so status
  // comparisons against them never type-checked).
  status:
    | 'pending_review'
    | 'approved_building'
    | 'deployed_live'
    | 'cancelled'
    | 'rejected'
    | 'archived';
  approvedAt?: string;
  // The Studio draft config the client ordered with (template, products,
  // accent, colorSchemeId). Persisted to website_orders.store_config so
  // approval can carry the color-scheme choice into the deployed store.
  customStoreConfig?: CustomStoreConfig;
  /** Module 4: buyer ticked the required terms checkbox;
   *  server stamps website_orders.terms_accepted_at. */
  termsAccepted?: boolean;
}


export interface TenantCustomerOrder {
  id: string;
  // Row uuid (tenant_orders.id) — preserved from the DB so status updates
  // match on the uuid, not on the display id alone (2026-12-10). Absent
  // for local-only orders.
  uuid?: string;
  tenantSubdomain: string;
  createdAt: string;
  customerName: string;
  customerPhone: string;
  customerGovernorate: string;
  customerAddress: string;
  items: CartItem[];
  totalAmount: number;
  paymentMethod: 'cash_on_delivery' | 'instapay' | 'vodafone_cash' | 'card';
  status: 'new' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled';
  notes?: string;
  /** Module 2: transfer-receipt storage path (order-receipts bucket,
   *  or `receipts:<path>` for the pre-SQL legacy bucket). */
  paymentReceiptUrl?: string;
  /** Module 2: gateway/provider reference (card provider, discount
   *  note, COD fee note) recorded at checkout. */
  paymentReference?: string;
  /** Module 2: prepaid discount amount (EGP) already taken off
   *  totalAmount for InstaPay/Vodafone Cash. */
  paymentDiscountAmount?: number;
  /** Module 2: COD extra fee (EGP) already included in totalAmount. */
  codFee?: number;
  /** WAVE 1: true while this order's quantities are deducted from
   *  the catalog (checkout deducts at placement). Cancel restores
   *  + clears it. Guards double-deduct. */
  stockApplied?: boolean;
  /** WAVE 1 persisted stock state (tenant_orders.stock_state):
   *  'deducted' = out of catalog, 'restored' = cancel put it back.
   *  Absent on legacy orders (deducted iff confirmed/shipped/
   *  delivered, the pre-WAVE-1 reading). */
  stockState?: 'deducted' | 'restored' | 'none';
  shippingFee?: number;
  promoCode?: string;
  discountAmount?: number;
  /** M5 frozen totals from item COGS freeze. */
  cogsTotal?: number;
  netProfit?: number;
}

export interface TenantStoreAccount {
  tenantId: string;
  subdomain: string;
  brandName: string;
  ownerName: string;
  ownerPhone: string;
  ownerEmail?: string; // Client email from the website order — used to list the client's stores (مواقعي) and to send the activation email.
  planTier: 'standard' | 'pro' | 'custom';
  // 'archived' is written by the admin archive flow (tenant_stores
  // status='archived', is_live=false) — LIFE-1 gate below reads it.
  status: 'active' | 'pending' | 'suspended' | 'archived';
  templateId: TemplateId;
  storeConfig: CustomStoreConfig;
  createdAt: string;
  salesTotal: number;
  ordersCount: number;
  customDomain?: string;
  vercelStatus?: 'verified' | 'pending_dns' | 'not_registered';
  /** tenant_stores.payment_settings_json (Module 2). Carried on the
   *  account so saveTenantStore writes the column when it exists and
   *  retries without it pre-SQL; store_config.paymentSettings is the
   *  always-present mirror. */
  paymentSettingsJson?: import('../lib/merchantPayments').MerchantPaymentSettings;
  /** tenant_stores.updated_at (server-maintained). MT-2 CAS token:
   *  the portal patches only changed keys and writes
   *  WHERE updated_at = this value; a mismatch is a 409 conflict,
   *  never a silent whole-config overwrite. */
  updatedAt?: string;
  /** tenant_stores.store_epoch (dual-commerce SQL): bumped when a
   *  slug changes owner, so carts/orders of the previous owner are
   *  never inherited. Undefined pre-SQL. */
  storeEpoch?: number;
}

export interface GoogleUserProfile {
  sub: string;
  email: string;
  name: string;
  picture?: string;
  email_verified?: boolean;
}

export interface VercelDomainRecord {
  name: string;
  apexName: string;
  verified: boolean;
  verification?: Array<{
    type: string;
    domain: string;
    value: string;
    reason?: string;
  }>;
  createdAt?: number;
  updatedAt?: number;
}

export interface VercelConfig {
  token: string;
  projectId: string;
  teamId?: string;
}

export interface LiveDnsCheckResult {
  domain: string;
  isVercelIp: boolean;
  resolvedIps: string[];
  cnameTargets: string[];
  status: 'pointing_to_vercel' | 'not_pointing' | 'not_found' | 'error';
  rawAnswer?: unknown;
  message: string;
  checkedAt: string;
}

