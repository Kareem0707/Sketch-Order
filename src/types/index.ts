export type TemplateId =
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
  | 'optic-store'
  | 'tech-hub'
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
  | 'pizza-house'
  | 'shawarma-spot'
  | 'koshari-egyptian'
  | 'sushi-asian'
  | 'grill-kebab'
  | 'oriental-sweets'
  | 'juice-smoothie'
  | 'healthy-food'
  | 'seafood-house'
  | 'fried-chicken'
  | 'sole-style'
  | 'shionhouse'
  | 'ashion'
  | 'little-closet'
  | 'shoppers'
  | 'wish'
  | 'shoe-vibe'
  | 'barber-kraft'
  | 'wardrobe'
  | 'chicavenue'
  | 'merino'
  | 'clothsify'
  | 'nougat'
  | 'ecomus'
  | 'brume'
  | 'perfuma-scents'
  | 'glowify'
  | 'vinfur'
  | 'onsus'
  | 'bermiz'
  | 'mariela'
  | 'toystore'
  | 'coffeestyle'
  | 'zeal-taste'
  | 'bitebuddy'
  | 'store-starter'
  | 'editorial'
  | 'forty'
  | 'lens'
  | 'vibrance'
  | 't-shirts'
  | 'florita'
  | 'aroma'
  | 'vercel-shop'
  | 'saleor-commerce-vercel'
  | 'your-next-store-vercel'
  | 'medusa-store-vercel'
  | 'sveltekit-commerce-vercel'
  | 'nuxt-commerce-vercel'
  | 'blazity-ecommerce-vercel'
  | 'catalyst-bigcommerce-vercel'
  | 'shopware-nuxt-vercel'
  | 'wix-events-vercel'
  | 'celeste-ui8'
  | 'glamwear-ui8'
  | 'orios-ui8'
  | 'wamjewelry-ui8'
  | 'coffee-harmonia-ui8'
  | 'tasty-colorlib'
  | 'feliciano'
  | 'vegefoods'
  | 'pizza-templatemonster'
  | 'electronics-templatemonster'
  | 'kardone'
  | 'ratherapp'
  | 'aureole'
  | 'techarin'
  | 'goemart'
  | 'magicmart'
  | 'savory-bites'
  | 'violet-templatemonster'
  | 'glaciajo'
  | 'ebazar'
  | 'lotus-path'
  | 'nocturne-club'
  | 'detailed-car-care'
  | 'perform'
  | 'focal-point'
  | 'waitlistkit'
  | 'platform-framer'
  | 'movers-framer'
  | 'twist-framer'
  | 'helexa'
  | 'cluster-webflow'
  | 'woodland'
  | 'diorix'
  | 'massively'
  | 'hyperspace'
  | 'aerial'
  | 'read-only'
  | 'stellar'
  | 'solid-state'
  | 'dimension'
  | 'simple-light'
  | 'open-cruip'
  | 'mosaic-lite'
  | 'felix-cruip'
  | 'maren-cruip'
  | 'argon-cruip'
  | 'halden-cruip'
  | 'kestrel-cruip'
  | 'jobboard-cruip'
  | 'podcast-cruip'
  | 'salient'
  | 'radiant'
  | 'oatmeal-tailwindplus'
  | 'spotlight-tailwindplus'
  | 'studio-tailwindplus'
  | 'pocket-tailwindplus'
  | 'compass-tailwindplus'
  | 'primer-tailwindplus'
  | 'keynote-tailwindplus'
  | 'transmit-tailwindplus'
  | 'flexi-ui8'
  | 'skandic-ui8'
  | 'swiper-fintech-ui8'
  | 'bartoons-ui8'
  | 'voltco-ui8'
  | 'photographer-studio-ui8'
  | 'designor-ui8'
  | 'portfore-ui8'
  | 'cocote-ui8'
  | 'zupply-ui8'
  | 'synctra-ui8'
  | 'ataman-ui8'
  | 'codebase-dev'         // Codebase — Dev Gear (original, GitHub-style design language)
  | 'quantum-trade'        // Quant — Trading Desk Gear (original, Binance-style)
  | 'payflow-tech'         // PayFlow — Smart Business Tech (original, Stripe-style)
  | 'aura-store'           // Aura — Premium Tech Accessories (original, Apple-style)
  | 'cinehome'             // CineHome — Home Cinema Gear (original, Netflix-style)
  | 'vinyl-store'          // Vinyl — Music & Audio (original, Spotify-style)
  | 'all-store'            // AllStore — Everything Marketplace (original, Amazon-style)
  | 'volt-sport'           // Volt — Sneakers & Streetwear (original, Nike-style)
  | 'bayti-living'         // Bayti — Affordable Home Living (original, IKEA-style)
  | 'electra-ev'           // Electra — EV & Future Tech (original, Tesla-style)
  | 'atelier-store'        // Atelier — Editorial Fashion (original, Zara-style)
  | 'sanaa-handmade'       // Sanaa — Handmade Crafts (original, Etsy-style)
  | 'palette-studio'       // Palette — Creative Studio Supplies (original, Figma-style)
  | 'daftar-paper'         // Daftar — Minimal Stationery (original, Notion-style)
  | 'flow-dev'             // Flow — Dev Desk Gear (original, Linear-style)
  | 'playzone-gaming'      // PlayZone — Gaming Gear (original, Discord-style)
  | 'brick-play'           // Brick — Toys & Creative Play (original, LEGO-style)
  | 'fastbite-food'        // FastBite — Fast Food (original, McDonald's-style)
  | 'roast-coffee'         // Roast — Coffee & Café Goods (original, Starbucks-style)
  | 'decora-home';         // Decora — Home Décor & Styling (original, Pinterest-style)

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
}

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

/** Header structure. */
export type HeaderAxis = 'standard' | 'minimal' | 'transparent' | 'logo-only' | 'hamburger';
/** Hero structure. 'none' = no hero, products first. */
export type HeroAxis = 'slider' | 'banner' | 'full-bleed' | 'split' | 'dark' | 'none';
/** Category navigation structure. */
export type CategoriesAxis = 'pills' | 'text-links' | 'tiles' | 'tabs' | 'select' | 'list';
/** Product listing structure. */
export type ProductsAxis = 'grid-2' | 'grid-3' | 'large-cards' | 'rows' | 'menu-list' | 'gallery';
/** Cart placement. */
export type CartAxis = 'sticky-bar' | 'floating' | 'bottom-nav' | 'header-only';
/** Footer structure. */
export type FooterAxis = 'newsletter' | 'trust' | 'minimal' | 'wordmark';

/** The six structural axes that fully describe a storefront layout. */
export interface LayoutAxes {
  header: HeaderAxis;
  hero: HeroAxis;
  categories: CategoriesAxis;
  products: ProductsAxis;
  cart: CartAxis;
  footer: FooterAxis;
}

export interface CustomStoreConfig {
  storeName: string;
  tagline: string;
  niche: 'sneakers' | 'streetwear' | 'coffee' | 'food' | 'handmade' | 'tech' | 'furniture' | 'beauty' | 'watches' | 'electronics' | 'subscriptions' | 'kids' | 'pets' | 'flowers' | 'books' | 'decor' | 'grocery' | 'fashion' | 'modest' | 'shoes' | 'perfume' | 'plants' | 'bakery' | 'skincare' | 'skate' | 'bikes' | 'tea' | 'fixtures' | 'denim';
  templateId: TemplateId;
  themeId?: StoreThemeId;
  accentColor: string;
  // The Studio color-scheme preset the merchant picked (studioColorSchemes.ts).
  // It travels with the order into tenant_stores.store_config so the bought
  // live store renders with the same tone (TenantLiveStore resolves it).
  // Absent -> the template's own colours (today's behavior).
  colorSchemeId?: string;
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
  customDomain: string;
  currency: string;
  whatsappNumber: string;
  governorate: string;
  sections: {
    heroBanner: boolean;
    categoriesBar: boolean;
    sizeGuide: boolean;
    bestSellers: boolean;
    flashSale: boolean;
    reviewsSection: boolean;
    instantWhatsappCart: boolean;
    analyticsDashboard: boolean;
  };
  categories: string[];
  products: CustomProduct[];
  images?: { logo?: string; hero?: string; banner?: string; };
  // The plan the client bought (standard/pro/custom) — stored here too so it
  // travels inside store_config (no schema migration) and gates portal tabs.
  planTier?: 'standard' | 'pro' | 'custom';
  // Storefront layout preset chosen for this store (a LAYOUT_PRESETS id in
  // studioData.ts). Absent -> the preset derived from the template id via
  // storeLayoutFor(templateId). Set by buildInitialStoreConfig.
  layoutPreset?: string;
  // Per-axis overrides on top of the preset (the Studio layout chooser /
  // customizer writes these). resolveStoreLayout() applies them over the
  // preset axes; isCustomLayout() reports whether any are set.
  layoutOverrides?: Partial<LayoutAxes>;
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
}

export interface CartItem extends CustomProduct {
  quantity: number;
  selectedSize?: string;
  selectedColor?: string;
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
  paymentMethod: 'instapay'; // InstaPay only — Kareem, 2026-11-29. No Vodafone Cash, no card.
  transactionRef?: string;
  receiptImageUrl?: string; // Transfer receipt image reference (max 2MB preview; upload to storage in Phase 2)
  receiptImageName?: string;
  receiptUploadedAt?: string;
  notes?: string;
  status: 'pending_review' | 'approved_building' | 'deployed_live' | 'cancelled';
  approvedAt?: string;
  // The Studio draft config the client ordered with (template, products,
  // accent, colorSchemeId). Persisted to website_orders.store_config so
  // approval can carry the color-scheme choice into the deployed store.
  customStoreConfig?: CustomStoreConfig;
}


export interface TenantCustomerOrder {
  id: string;
  tenantSubdomain: string;
  createdAt: string;
  customerName: string;
  customerPhone: string;
  customerGovernorate: string;
  customerAddress: string;
  items: CartItem[];
  totalAmount: number;
  paymentMethod: 'cash_on_delivery' | 'instapay' | 'vodafone_cash';
  status: 'new' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled';
  notes?: string;
}

export interface TenantStoreAccount {
  tenantId: string;
  subdomain: string;
  brandName: string;
  ownerName: string;
  ownerPhone: string;
  ownerEmail?: string; // Client email from the website order — used to list the client's stores (مواقعي) and to send the activation email.
  planTier: 'standard' | 'pro' | 'custom';
  status: 'active' | 'pending' | 'suspended';
  templateId: TemplateId;
  storeConfig: CustomStoreConfig;
  createdAt: string;
  salesTotal: number;
  ordersCount: number;
  customDomain?: string;
  vercelStatus?: 'verified' | 'pending_dns' | 'not_registered';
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
  rawAnswer?: any;
  message: string;
  checkedAt: string;
}

