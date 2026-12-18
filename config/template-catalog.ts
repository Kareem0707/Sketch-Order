// Sketch Order — template catalog slugs (DB-26).
// Server-side allowlist for order submission: a templateId must be
// a real catalog template, not any slug-shaped string. Keep in
// sync with the 153-template catalog (src/components/studioData.ts
// STUDIO_TEMPLATES / supabase/template-likes.sql seed). Adding a
// template = add its slug here in the same change.
export const TEMPLATE_CATALOG_SLUGS: ReadonlySet<string> = new Set([
  'naseem-perfume', 'inferno', 'monolith', 'atelier', 'stride', 'nexus', 'aether', 'chrono', 'void-raw', 'kutla-studio', 'noise-street', 'sitra-modest', 'kicks',
  'codebase-dev', 'nabta-plants', 'sketch-order', 'quantum-trade',
  'payflow-tech', 'aura-store', 'cinehome', 'all-store',
  'volt-sport', 'bayti-living', 'electra-ev', 'sanaa-handmade',
  'palette-studio', 'daftar-paper', 'playzone-gaming', 'roast-coffee',
  'decora-home', 'frame', 'kaset', 'set',
  'cero', 'mada', 'kode', 'volt',
  'teko', 'athar', 'diya', 'madar',
  'nawah', 'port', 'meter', 'safo',
  'rashfa', 'nada', 'hal', 'naseej',
  'chroma', 'ard', 'numo', 'voltlab',
  'mihwar', 'nasaq', 'kadr', 'sabk',
  'fariq', 'riwaq', 'sarh', 'oversized-tees',
  'hoodie-store', 'joggers-pants', 'cargo-pants', 'basic-tees',
  'youth-shirts', 'summer-shorts', 'bomber-jackets', 'tracksuits',
  'graphic-tees', 'clean-boutique', 'warm-basics', 'active-wear',
  'kaira-fashion', 'stardesign-fashion', 'sneaker-soul', 'gloria-fashion',
  'swanky-fashion', 'denim-store', 'stylish-shoes', 'modimal-fashion',
  'ourfit-streetwear', 'kiddo-fashion', 'ultras-fashion', 'watch-studio',
  'electronics-eshop', 'cryonix-saas', 'yousuf-beauty', 'restaurant-dscode',
  '3legant-furniture', 'kids-toys-figma', 'baby-toys', 'protein-mart',
  'chilso-jewelers', 'shopery-grocery', 'beanie-coffee', 'monito-pets',
  'coldrose-perfume', 'plantly-plants', 'delicious-bakery', 'booksaw-books',
  'glowy-skincare', 'skate-store', 'pedalhub-bikes', 'wingtea-tea',
  'ceramic-pottery', 'vaso-decor', 'faucet-fixtures', 'flower-delivery',
  'shoplite-store', 'handmade-craft', 'pet-world', 'rose-beauty',
  'burger-house', 'home-atelier', 'shawarma-spot', 'sushi-asian',
  'oriental-sweets', 'juice-smoothie', 'ecomus', 'glowify',
  'mariela', 'toystore', 'store-starter', 'lens',
  'sveltekit-commerce-vercel', 'nuxt-commerce-vercel', 'blazity-ecommerce-vercel', 'catalyst-bigcommerce-vercel',
  'wix-events-vercel', 'wamjewelry-ui8', 'kardone', 'goemart',
  'magicmart', 'detailed-car-care', 'focal-point', 'movers-framer',
  'helexa', 'cluster-webflow', 'woodland', 'massively',
  'stellar', 'mosaic-lite', 'felix-cruip', 'argon-cruip',
  'podcast-cruip', 'pocket-tailwindplus', 'compass-tailwindplus', 'transmit-tailwindplus',
  'flexi-ui8', 'swiper-fintech-ui8', 'synctra-ui8', 'darb-bikes',
]);

export const isCatalogTemplateSlug = (slug: string): boolean =>
  TEMPLATE_CATALOG_SLUGS.has(slug.trim().toLowerCase());
