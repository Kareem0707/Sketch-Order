// Worker C fixtures — live-store banner + cross-template bleed + economy caps.
// Run: node scripts/live-store-bleed-fixtures.mjs
// No network. Real storePersistence.ts + real catalog maps via Vite
// SSR (supabase unconfigured without .env, localStorage in memory).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

/** @param {string} rel */
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

// In-memory localStorage before the real module loads (supabase is
// unconfigured without .env, so persistence stays local — no network).
const memory = new Map();
Object.assign(globalThis, {
  localStorage: {
    getItem: (/** @type {string} */ k) => (memory.has(k) ? memory.get(k) : null),
    setItem: (/** @type {string} */ k, /** @type {string} */ v) => memory.set(k, String(v)),
    removeItem: (/** @type {string} */ k) => memory.delete(k),
  },
});
const server = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'error',
  server: { middlewareMode: true },
  appType: 'custom',
});
const persistence = await server.ssrLoadModule('/src/lib/storePersistence.ts');
const sanitize = await server.ssrLoadModule('/src/lib/storeSanitize.ts');
// Sync sanitize checks need the hashed index loaded first (the app
// awaits this on every load/save path).
await sanitize.ensureSanitizeIndex();
const studioData = await server.ssrLoadModule('/src/components/studioData.ts');
const {
  sanitizeStoreCatalog, sanitizeStoreConfig, mergeStoreConfigs,
  foreignTemplateHeroFallback, capEconomyCategories,
  saveTenantStore, loadTenantStore,
} = persistence;
// Fixture inputs are the REAL catalog rows (probe trap: explicit
// DEFAULT_PRODUCTS_MAP entries, never productsForTemplate(id) alone).
const nabtaProducts = studioData.DEFAULT_PRODUCTS_MAP['nabta-plants'];
const naseemProducts = studioData.DEFAULT_PRODUCTS_MAP['naseem-perfume'];
const nabtaCategories = studioData.DEFAULT_CATEGORIES_MAP['nabta-plants'];
const naseemCategories = studioData.DEFAULT_CATEGORIES_MAP['naseem-perfume'];

let passed = 0;
/**
 * @param {string} name
 * @param {() => void} fn
 */
const check = (name, fn) => { fn(); passed += 1; console.log('ok -', name); };
/**
 * @param {string} name
 * @param {() => Promise<void>} fn
 */
const checkAsync = async (name, fn) => { await fn(); passed += 1; console.log('ok -', name); };

/** @param {Record<string, unknown>} [extra] */
const config = (extra = {}) => ({
  storeName: 'nbt', tagline: 'هات الطبيعة لبيتك', niche: 'plants',
  templateId: 'nabta-plants', accentColor: '#2F6B3A', currency: 'ج.م',
  whatsappNumber: '01000000000', governorate: 'القاهرة',
  sections: { heroBanner: true, footer: true },
  categories: [...nabtaCategories],
  products: nabtaProducts,
  ...extra,
});
/** @param {Record<string, unknown>} cfg @param {Record<string, unknown>} [extra] */
const store = (cfg, extra = {}) => ({
  tenantId: 't-nbt', subdomain: 'nbt', brandName: 'nbt', ownerName: 'O',
  ownerPhone: '01000000000', planTier: 'standard', status: 'active',
  templateId: 'nabta-plants', createdAt: '2026-01-01', salesTotal: 0,
  ordersCount: 0, storeConfig: cfg, ...extra,
});

// The exact nbt bleed shape: Naseem hero + 9 categories + 40 products.
const bled = config({
  tagline: 'عطر يمشي معاك في كل مكان',
  categories: [...nabtaCategories, ...naseemCategories.filter((/** @type {string} */ c) => c !== 'الكل')],
  products: [...nabtaProducts, ...naseemProducts],
});

check('nbt bleed sanitizes to own template: hero, 4/4 categories, 20 products', () => {
  const clean = sanitizeStoreCatalog(store(bled));
  assert.equal(clean.storeConfig.tagline, 'nbt'); // foreign hero -> store name, never stays foreign
  assert.deepEqual(clean.storeConfig.categories, nabtaCategories);
  assert.equal(clean.storeConfig.categories.filter((/** @type {string} */ c) => c !== 'الكل').length, 4);
  assert.equal(clean.storeConfig.products.length, 20);
  assert.ok(clean.storeConfig.products.every((/** @type {{id: string}} */ p) => p.id.startsWith('nabta-plants-')));
  // Non-destructive: the stored/input config is untouched.
  assert.equal(bled.products.length, 40);
  assert.equal(bled.categories.length, nabtaCategories.length + naseemCategories.length - 1);
});

check('merchant custom category + product preserved, sanitize never truncates (FLOW-37)', () => {
  const custom = { id: 'p-1700000000000', name: 'نبتة خاصة', price: 500, category: 'تشكيلة الموسم', imageUrl: 'https://img.test/custom.jpg' };
  const clean = sanitizeStoreConfig(
    config({
      categories: ['الكل', 'تشكيلة الموسم', ...nabtaCategories.filter((/** @type {string} */ c) => c !== 'الكل'), naseemCategories[1]],
      products: [custom, ...nabtaProducts, ...naseemProducts, custom],
    }),
    'nabta-plants', 'standard',
  );
  assert.ok(clean.products.some((/** @type {{id: string}} */ p) => p.id === custom.id));
  assert.equal(clean.products.filter((/** @type {{id: string}} */ p) => p.id === custom.id).length, 1, 'deduped');
  // FLOW-37: over-cap categories survive sanitize whole — caps
  // bind ADD actions only, never stored data.
  assert.deepEqual(clean.categories, ['الكل', 'تشكيلة الموسم', ...nabtaCategories.filter((/** @type {string} */ c) => c !== 'الكل')]); // foreign default dropped
});

check('merchant-written tagline and own hero are never replaced', () => {
  assert.equal(foreignTemplateHeroFallback('أجمل نباتات في مصر', 'nabta-plants', 'nbt'), null);
  assert.equal(foreignTemplateHeroFallback('هات الطبيعة لبيتك', 'nabta-plants', 'nbt'), null);
  assert.equal(
    foreignTemplateHeroFallback('عطر يمشي معاك في كل مكان', 'nabta-plants', 'nbt'),
    'nbt',
  );
  assert.equal(
    foreignTemplateHeroFallback('عطر يمشي معاك في كل مكان', 'nabta-plants', 'nbt', 'هات الطبيعة لبيتك'),
    'هات الطبيعة لبيتك',
  );
});

check('economy cap helper: الكل virtual, slice(0,4) for ADD paths; sanitize uncapped (FLOW-37)', () => {
  assert.deepEqual(
    capEconomyCategories(['الكل', 'أ', 'ب', 'ج', 'د', 'هـ']),
    ['الكل', 'أ', 'ب', 'ج', 'د'],
  );
  const pro = sanitizeStoreConfig(bled, 'nabta-plants', 'pro');
  assert.equal(pro.products.length, 20, 'foreign still filtered on pro');
  const manyCustom = config({
    categories: ['الكل', 'أ', 'ب', 'ج', 'د', 'هـ', 'و'],
    products: Array.from({ length: 45 }, (_, i) => ({
      id: `p-${i}`, name: `p${i}`, price: 10, category: 'أ', imageUrl: `https://img.test/${i}.jpg`,
    })),
  });
  assert.equal(sanitizeStoreConfig(manyCustom, 'nabta-plants', 'pro').categories.length, 7);
  const eco = sanitizeStoreConfig(manyCustom, 'nabta-plants', 'standard');
  // FLOW-37: a stale/absent plan must never delete stored catalog.
  assert.equal(eco.categories.filter((/** @type {string} */ c) => c !== 'الكل').length, 6);
  assert.equal(eco.products.length, 45);
});

check('merge: approval stamp over foreign pending row does not union catalogs', () => {
  const pendingNaseem = config({
    templateId: 'naseem-perfume', tagline: 'عطر يمشي معاك في كل مكان',
    categories: [...naseemCategories], products: naseemProducts,
  });
  const merged = mergeStoreConfigs(pendingNaseem, config(), 'nabta-plants');
  assert.equal(merged.templateId, 'nabta-plants');
  assert.equal(merged.products.length, 20);
  assert.ok(merged.products.every((/** @type {{id: string}} */ p) => p.id.startsWith('nabta-plants-')));
  assert.deepEqual(merged.categories, nabtaCategories);
  assert.equal(merged.tagline, 'هات الطبيعة لبيتك'); // merge restores own hero
});

check('merge: foreign Studio draft into live store keeps live hero/categories', () => {
  const live = config({ tagline: 'أجمل نباتات في مصر', categories: ['الكل', 'داخلية', 'تشكيلة الموسم'] });
  const foreignDraft = config({
    templateId: 'naseem-perfume', tagline: 'عطر يمشي معاك في كل مكان',
    categories: [...naseemCategories], products: naseemProducts,
  });
  const merged = mergeStoreConfigs(live, foreignDraft, 'nabta-plants');
  assert.equal(merged.tagline, 'أجمل نباتات في مصر');
  assert.deepEqual(merged.categories, ['الكل', 'داخلية', 'تشكيلة الموسم']);
  assert.ok(merged.products.every((/** @type {{id: string}} */ p) => !p.id.startsWith('naseem-perfume-')));
});

await checkAsync('save/load round-trip: bled store hydrates clean, fresh economy <=4/4', async () => {
  await saveTenantStore(store(bled));
  const loaded = await loadTenantStore('nbt');
  assert.equal(loaded.storeConfig.tagline, 'nbt');
  assert.equal(loaded.storeConfig.categories.filter((/** @type {string} */ c) => c !== 'الكل').length, 4);
  assert.equal(loaded.storeConfig.products.length, 20);
});

check('static: live banner removed, demo PreviewTopBar untouched, no ?ref override', () => {
  const live = read('../src/components/TenantLiveStore.tsx');
  assert.ok(!live.includes('أنت الآن تتصفح المتجر المباشر'));
  assert.ok(!live.includes('SIMULATOR CONTROLS BAR'));
  const demo = read('../src/components/DemoStorefront.tsx');
  assert.ok(demo.includes('PreviewTopBar'));
  const persistence = read('../src/lib/storePersistence.ts');
  assert.ok(!/searchParams|location\.search/.test(persistence), 'ref/query must never steer template');
  assert.ok(!/searchParams|location\.search/.test(live), 'ref/query must never steer template');
});

await server.close();
console.log(`\n${passed} checks passed`);
