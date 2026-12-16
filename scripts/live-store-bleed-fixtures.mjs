// Worker C fixtures — live-store banner + cross-template bleed + economy caps.
// Run: node scripts/live-store-bleed-fixtures.mjs
// No network. Real storePersistence.ts code with stubbed imports; the
// Nabta/Naseem stub maps mirror src/components/studioData.ts values
// (categories + eo.heroLine) and productPools pool-id shape
// (`<templateId>-pool-<niche>-<n>`).
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const types = await import('../src/types/index.ts');
globalThis.__fixtureTypes = types;
globalThis.localStorage = {
  _m: new Map(),
  getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
  setItem(k, v) { this._m.set(k, String(v)); },
  removeItem(k) { this._m.delete(k); },
};

const pool = (tid, niche, n, category) => ({
  id: `${tid}-pool-${niche}-${n}`,
  name: `${tid} product ${n}`,
  price: 100 + n,
  category,
  imageUrl: `https://img.test/${tid}/${n}.jpg?w=800`,
});
const nabtaProducts = Array.from({ length: 20 }, (_, i) =>
  pool('nabta-plants', 'plants', i, ['داخلية', 'خارجية', 'أصص', 'عناية'][i % 4]));
const naseemProducts = Array.from({ length: 20 }, (_, i) =>
  pool('naseem-perfume', 'perfume', i, ['شرقي', 'زهري', 'عود', 'هدايا'][i % 4]));

globalThis.__fixtureMaps = {
  DEFAULT_PRODUCTS_MAP: {
    'nabta-plants': nabtaProducts,
    'naseem-perfume': naseemProducts,
  },
  DEFAULT_CATEGORIES_MAP: {
    'nabta-plants': ['الكل', 'داخلية', 'خارجية', 'أصص', 'عناية'],
    'naseem-perfume': ['الكل', 'شرقي', 'زهري', 'عود', 'هدايا'],
  },
  TEMPLATE_TAGLINES_MAP: {},
  STUDIO_TEMPLATES: [
    { id: 'nabta-plants', description: 'نباتات داخلية وخارجية وأصص', eo: { heroLine: 'هات الطبيعة لبيتك' } },
    { id: 'naseem-perfume', description: 'عطور شرقية وزهرية وعود', eo: { heroLine: 'عطر يمشي معاك في كل مكان' } },
  ],
};

const src = read('../src/lib/storePersistence.ts');
const stubbed = src.replace(/^import[\s\S]*?;$/gm, '');
const prelude = `
const supabase = null;
const isSupabaseConfigured = false;
const { DEFAULT_PRODUCTS_MAP, DEFAULT_CATEGORIES_MAP, TEMPLATE_TAGLINES_MAP, STUDIO_TEMPLATES } = globalThis.__fixtureMaps;
const sendNewOrderEmailToOwner = async () => {};
const { effectiveSectionOrder, normalizeStoreSections } = globalThis.__fixtureTypes;
const formatDateArLatin = () => '';
const isEmptyOverwrite = () => false;
const normalizeHeroArchetype = (v) => v;
const normalizePaymentSettings = (v) => v;
`;
const tmpFile = join(mkdtempSync(join(tmpdir(), 'worker-c-')), 'storePersistence.ts');
writeFileSync(tmpFile, prelude + stubbed);
const {
  sanitizeStoreCatalog, sanitizeStoreConfig, mergeStoreConfigs,
  foreignTemplateHeroFallback, capEconomyCategories,
  saveTenantStore, loadTenantStore,
} = await import(pathToFileURL(tmpFile).href);

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log('ok -', name); };
const checkAsync = async (name, fn) => { await fn(); passed += 1; console.log('ok -', name); };

const config = (extra = {}) => ({
  storeName: 'nbt', tagline: 'هات الطبيعة لبيتك', niche: 'plants',
  templateId: 'nabta-plants', accentColor: '#2F6B3A', currency: 'ج.م',
  whatsappNumber: '01000000000', governorate: 'القاهرة',
  sections: { heroBanner: true, footer: true },
  categories: ['الكل', 'داخلية', 'خارجية', 'أصص', 'عناية'],
  products: nabtaProducts,
  ...extra,
});
const store = (cfg, extra = {}) => ({
  tenantId: 't-nbt', subdomain: 'nbt', brandName: 'nbt', ownerName: 'O',
  ownerPhone: '01000000000', planTier: 'standard', status: 'active',
  templateId: 'nabta-plants', createdAt: '2026-01-01', salesTotal: 0,
  ordersCount: 0, storeConfig: cfg, ...extra,
});

// The exact nbt bleed shape: Naseem hero + 9 categories + 40 products.
const bled = config({
  tagline: 'عطر يمشي معاك في كل مكان',
  categories: ['الكل', 'داخلية', 'خارجية', 'أصص', 'عناية', 'شرقي', 'زهري', 'عود', 'هدايا'],
  products: [...nabtaProducts, ...naseemProducts],
});

check('nbt bleed sanitizes to own template: hero, 4/4 categories, 20 products', () => {
  const clean = sanitizeStoreCatalog(store(bled));
  assert.equal(clean.storeConfig.tagline, 'هات الطبيعة لبيتك');
  assert.deepEqual(clean.storeConfig.categories, ['الكل', 'داخلية', 'خارجية', 'أصص', 'عناية']);
  assert.equal(clean.storeConfig.categories.filter((c) => c !== 'الكل').length, 4);
  assert.equal(clean.storeConfig.products.length, 20);
  assert.ok(clean.storeConfig.products.every((p) => p.id.startsWith('nabta-plants-')));
  // Non-destructive: the stored/input config is untouched.
  assert.equal(bled.products.length, 40);
  assert.equal(bled.categories.length, 9);
});

check('merchant custom category + product preserved, sanitize never truncates (FLOW-37)', () => {
  const custom = { id: 'p-1700000000000', name: 'نبتة خاصة', price: 500, category: 'تشكيلة الموسم', imageUrl: 'https://img.test/custom.jpg' };
  const clean = sanitizeStoreConfig(
    config({
      categories: ['الكل', 'تشكيلة الموسم', 'داخلية', 'خارجية', 'أصص', 'عناية', 'شرقي'],
      products: [custom, ...nabtaProducts, ...naseemProducts, custom],
    }),
    'nabta-plants', 'standard',
  );
  assert.ok(clean.products.some((p) => p.id === custom.id));
  assert.equal(clean.products.filter((p) => p.id === custom.id).length, 1, 'deduped');
  // FLOW-37: over-cap categories survive sanitize whole — caps
  // bind ADD actions only, never stored data.
  assert.deepEqual(clean.categories, ['الكل', 'تشكيلة الموسم', 'داخلية', 'خارجية', 'أصص', 'عناية']); // شرقي = foreign default, dropped
});

check('merchant-written tagline and own hero are never replaced', () => {
  assert.equal(foreignTemplateHeroFallback('أجمل نباتات في مصر', 'nabta-plants', 'nbt'), null);
  assert.equal(foreignTemplateHeroFallback('هات الطبيعة لبيتك', 'nabta-plants', 'nbt'), null);
  assert.equal(
    foreignTemplateHeroFallback('عطر يمشي معاك في كل مكان', 'nabta-plants', 'nbt'),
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
  assert.equal(eco.categories.filter((c) => c !== 'الكل').length, 6);
  assert.equal(eco.products.length, 45);
});

check('merge: approval stamp over foreign pending row does not union catalogs', () => {
  const pendingNaseem = config({
    templateId: 'naseem-perfume', tagline: 'عطر يمشي معاك في كل مكان',
    categories: ['الكل', 'شرقي', 'زهري', 'عود', 'هدايا'], products: naseemProducts,
  });
  const merged = mergeStoreConfigs(pendingNaseem, config(), 'nabta-plants');
  assert.equal(merged.templateId, 'nabta-plants');
  assert.equal(merged.products.length, 20);
  assert.ok(merged.products.every((p) => p.id.startsWith('nabta-plants-')));
  assert.deepEqual(merged.categories, ['الكل', 'داخلية', 'خارجية', 'أصص', 'عناية']);
  assert.equal(merged.tagline, 'هات الطبيعة لبيتك');
});

check('merge: foreign Studio draft into live store keeps live hero/categories', () => {
  const live = config({ tagline: 'أجمل نباتات في مصر', categories: ['الكل', 'داخلية', 'تشكيلة الموسم'] });
  const foreignDraft = config({
    templateId: 'naseem-perfume', tagline: 'عطر يمشي معاك في كل مكان',
    categories: ['الكل', 'شرقي', 'زهري', 'عود', 'هدايا'], products: naseemProducts,
  });
  const merged = mergeStoreConfigs(live, foreignDraft, 'nabta-plants');
  assert.equal(merged.tagline, 'أجمل نباتات في مصر');
  assert.deepEqual(merged.categories, ['الكل', 'داخلية', 'تشكيلة الموسم']);
  assert.ok(merged.products.every((p) => !p.id.startsWith('naseem-perfume-')));
});

await checkAsync('save/load round-trip: bled store hydrates clean, fresh economy <=4/4', async () => {
  await saveTenantStore(store(bled));
  const loaded = await loadTenantStore('nbt');
  assert.equal(loaded.storeConfig.tagline, 'هات الطبيعة لبيتك');
  assert.equal(loaded.storeConfig.categories.filter((c) => c !== 'الكل').length, 4);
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

console.log(`\n${passed} checks passed`);
