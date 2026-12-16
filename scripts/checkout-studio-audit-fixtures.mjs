// Area E fixtures — checkout steps 1-3 + Studio accordions audit.
// Run: node scripts/checkout-studio-audit-fixtures.mjs
// No network, no real orders. mergeStoreConfigs + the website-order
// mapper run as REAL code via Vite SSR (supabase unconfigured without
// .env, localStorage stubbed in memory). The rest are static
// invariants over the owned files
// (OrderModal / FullPageStoreStudio / OwnerAdminPage / submit-order).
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
const { mergeStoreConfigs, websiteOrderRowToClientOrder, saveTenantStore, loadTenantStore } =
  persistence;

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

/**
 * @param {string} id
 * @param {Record<string, unknown>} [extra]
 */
const product = (id, extra = {}) => ({ id, name: id, price: 100, category: 'عام', imageUrl: 'x', ...extra });
/** @param {Record<string, unknown>} [extra] */
const baseConfig = (extra = {}) => ({
  storeName: 'Base', tagline: 't', niche: 'fashion', templateId: 'kaira-fashion',
  accentColor: '#111', currency: 'ج.م', whatsappNumber: '01000000000',
  governorate: 'القاهرة', sections: { heroBanner: true, footer: true },
  sectionOrder: ['heroBanner', 'categoriesBar', 'countdown', 'bestSellers', 'flashSale', 'benefits'],
  categories: ['الكل', 'أ', 'ب'], products: [product('p1'), product('p2'), product('p3')],
  images: { hero: 'hero.jpg', logo: 'logo.jpg' },
  ...extra,
});

// --- mergeStoreConfigs ------------------------------------------------------
check('category deletion does not resurrect', () => {
  const merged = mergeStoreConfigs(baseConfig(), baseConfig({ categories: ['الكل', 'أ'] }));
  assert.deepEqual(merged.categories, ['الكل', 'أ']);
});

check('incoming product order wins, base-only appended', () => {
  const merged = mergeStoreConfigs(
    baseConfig(),
    baseConfig({ products: [product('p3'), product('p9'), product('p1')] }),
  );
  assert.deepEqual(merged.products.map((/** @type {{id: string}} */ p) => p.id), ['p3', 'p9', 'p1', 'p2']);
});

check('tombstoned product stays deleted; stale draft cannot resurrect', () => {
  const merged = mergeStoreConfigs(
    baseConfig({ deletedProductIds: ['p2'] }),
    baseConfig({ products: [product('p1'), product('p2'), product('p3')] }),
  );
  assert.deepEqual(merged.products.map((/** @type {{id: string}} */ p) => p.id), ['p1', 'p3']);
  const merged2 = mergeStoreConfigs(
    baseConfig(),
    baseConfig({ products: [product('p1'), product('p3')], deletedProductIds: ['p2'] }),
  );
  assert.deepEqual(merged2.products.map((/** @type {{id: string}} */ p) => p.id), ['p1', 'p3']);
  assert.deepEqual(merged2.deletedProductIds, ['p2']);
});

check('clearing scheme/sizeGuide/highlights/motion/images does not resurrect base', () => {
  const base = baseConfig({
    colorSchemeId: 'ocean', colorMode: 'dark', fontFamily: 'Cairo',
    sizeGuide: { columns: ['S'], rows: [] }, textHighlights: [{ text: 'x' }],
    motionEffects: { preset: 'balanced' }, buttonStyle: 'pill',
    layoutPreset: 'classic-1', designWorld: 'atelier', storeLanguage: 'en',
    soundsEnabled: false, offerEndsAt: '2027-01-01',
  });
  // Incoming writer cleared them: absent after the draft JSON round-trip.
  const incoming = baseConfig({ images: { hero: '', logo: 'logo.jpg' } });
  const merged = mergeStoreConfigs(base, incoming);
  for (const key of ['colorSchemeId', 'colorMode', 'fontFamily', 'sizeGuide',
    'textHighlights', 'motionEffects', 'buttonStyle', 'layoutPreset',
    'designWorld', 'storeLanguage', 'soundsEnabled', 'offerEndsAt']) {
    assert.equal(merged[key], undefined, `${key} resurrected`);
  }
  assert.deepEqual(merged.images, { logo: 'logo.jpg' });
});

check('merchantSettings + planTier preserved when Studio config lacks them', () => {
  const base = baseConfig({ planTier: 'pro', merchantSettings: { shippingFee: 60 } });
  const merged = mergeStoreConfigs(base, baseConfig());
  assert.equal(merged.planTier, 'pro');
  assert.deepEqual(merged.merchantSettings, { shippingFee: 60 });
});

check('sections merge key-by-key with defaults filled', () => {
  const merged = mergeStoreConfigs(
    baseConfig({ sections: { heroBanner: false, footer: false } }),
    baseConfig({ sections: { heroBanner: true } }),
  );
  assert.equal(merged.sections.heroBanner, true);
  assert.equal(merged.sections.footer, false);
  assert.equal(merged.sections.newsletter, true);
});

check('referral columns round-trip through the order mapper', () => {
  const order = websiteOrderRowToClientOrder({
    id: 'uuid-1', display_id: 'SK-ABC123', created_at: '2026-01-01',
    client_name: 'A', customer_email: 'a@b.c', is_google_verified: false,
    whatsapp_number: '01000000000', brand_name: 'B', subdomain: 'b-store',
    selected_plan: 'standard', plan_name: 'Standard', amount: 1250,
    template_id: 'kaira-fashion', template_name: 'Kaira',
    payment_method: 'instapay', status: 'pending_review',
    referral_code: 'ALPHASK', referrer_slug: 'alpha',
  });
  assert.equal(order.referralCode, 'ALPHASK');
  assert.equal(order.referrerSlug, 'alpha');
});

await checkAsync('local saveTenantStore merges instead of blind overwrite', async () => {
  /** @param {Record<string, unknown>} config */
  const tenant = (config) => ({
    tenantId: 't1', subdomain: 'fixture-store', brandName: 'Fixture',
    ownerName: 'O', ownerPhone: '01000000000', ownerEmail: 'o@b.c',
    planTier: 'pro', status: 'active', templateId: 'kaira-fashion',
    createdAt: '2026-01-01', salesTotal: 500, ordersCount: 3,
    storeConfig: config,
  });
  await saveTenantStore(tenant(baseConfig({ merchantSettings: { shippingFee: 60 } })));
  // Studio-shaped save without merchantSettings must not erase it,
  // and counters never go backwards.
  const second = tenant(baseConfig({ categories: ['الكل', 'أ'] }));
  second.salesTotal = 0; second.ordersCount = 0;
  await saveTenantStore(second);
  const loaded = await loadTenantStore('fixture-store');
  assert.deepEqual(loaded.storeConfig.merchantSettings, { shippingFee: 60 });
  // Real catalog defaults fill in on save; the invariant is the
  // deleted custom category ('ب') does not resurrect.
  assert.ok(loaded.storeConfig.categories.includes('أ'));
  assert.ok(!loaded.storeConfig.categories.includes('ب'));
  assert.equal(loaded.salesTotal, 500);
  assert.equal(loaded.ordersCount, 3);
});

// --- static invariants: OrderModal ------------------------------------------
const modal = read('../src/components/OrderModal.tsx');
check('promo invalidates on slug/email/plan edit + race guard', () => {
  assert.match(modal, /validatedSlug/);
  assert.match(modal, /appliedPromo\.validatedSlug !== cleanSubdomain/);
  assert.match(modal, /promoSeqRef/);
});
check('slug badge is a real check, reserved slugs blocked', () => {
  assert.match(modal, /RESERVED_SLUGS/);
  // DB-01: slug status via RPC helper, no base-table SELECT.
  assert.match(modal, /fetchStoreSlugTaken\(cleanSubdomain\)/);
  assert.doesNotMatch(modal, /existing checker/);
});
check('payment switch clears receipt; receipt race + payload cap', () => {
  assert.match(modal, /handleSelectPaymentMethod/);
  assert.match(modal, /receiptSeqRef/);
  assert.match(modal, /RECEIPT_PAYLOAD_MAX_BYTES/);
});
check('manual Google email is unverified; no sample/default accounts', () => {
  assert.match(modal, /if \(!credential\) \{/);
  assert.doesNotMatch(modal, /merchant@gmail\.com|kareem\.store\.owner|saveGoogleClientId/);
});
check('canonical governorates + stable store-type keys', () => {
  assert.match(modal, /EGYPT_GOVERNORATES\.map/);
  assert.match(modal, /value: key, label: t\(key\)/);
});
check('submit sends referral code; no direct website_orders fallback write', () => {
  const submit = read('../src/components/checkout/submit-order.ts');
  // Wave 1 deleted the browser fallback upsert (bypassed server
  // pricing/promo/referral validation); referral travels in the
  // server payload and the row mapper keeps the columns.
  assert.match(submit, /referralCode: string \| null/);
  assert.doesNotMatch(submit, /from\('website_orders'\)/);
  const persistenceSrc = read('../src/lib/storePersistence.ts');
  assert.match(persistenceSrc, /referral_code: order\.referralCode/);
});

// --- static invariants: Studio ----------------------------------------------
const studio = read('../src/components/FullPageStoreStudio.tsx');
check('studio init: config template/scheme/font win; active template click safe', () => {
  assert.match(studio, /initialConfig && isValidTemplate\(initialConfig\.templateId\)/);
  assert.match(studio, /resolveColorSchemeId\(storeConfig\.colorSchemeId\)/);
  assert.match(studio, /storeConfig\.fontFamily \?\? \(fontTouched/);
  assert.match(studio, /if \(tmplId === selectedTemplateId\) return;/);
});
check('studio autosave only pushes own live store', () => {
  assert.match(studio, /draftSlug === loggedSub\.toLowerCase\(\)/);
});
check('size-guide comma typing + section toggle + hidden products', () => {
  assert.doesNotMatch(studio, /columns: raw\.split\(\/\[,،\]\/\)\.map\(\(s\) => s\.trim\(\)\)\.filter\(Boolean\)/);
  assert.match(studio, /\[key\]: !isSectionOn\(prev, key\)/);
  assert.match(studio, /products: visibleProducts,\n\s+currency: config\.currency/);
  assert.doesNotMatch(studio, /products=\{config\.products\}/);
});

// --- static invariants: approval --------------------------------------------
const admin = read('../src/components/OwnerAdminPage.tsx');
check('approval wholesale overlay preserves every config field', () => {
  assert.match(admin, /buildInitialStoreConfig\(order\.templateId\)/);
  assert.match(admin, /\.\.\.customDefined/);
  assert.doesNotMatch(admin, /products\?\.length\n \? order\.customStoreConfig\.products/);
  assert.match(admin, /approvingRef/);
  assert.match(admin, /const deployed = await handleApproveAndDeploy\(raw\);\n\s+if \(!deployed\) return;/);
});

await server.close();
console.log(`\n${passed} checks passed`);
