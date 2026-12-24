// STEP1-2 customize-buy roundtrip (2026-12-24).
// Run: node scripts/verify-customize-buy-roundtrip.mjs
// No network, no real orders. Real code via Vite SSR for the client
// hops (studioDraftStore localStorage+IndexedDB, routing deep link,
// merge/sanitize/row-mapper, media bridge upload) + the shared
// config contract imported directly (Node strips erasable types).
// SQL hops are static allowlist assertions over every release
// definition (no local Postgres; the migration carries its own
// raising verification DO block for the real DB run).
//
// Contract under test: the 22 CUSTOMIZE_BUY_CONTRACT_FIELDS +
// logoUrl media bridge survive Studio draft -> buy payload ->
// merge/stamp -> sanitize -> public SQL DTO, canvasCleared stays
// boolean-true only, and a quota-sized draft round-trips through
// IndexedDB with only a meta record in localStorage.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

import {
  CUSTOMIZE_BUY_CONTRACT_FIELDS,
  mergeCustomizeBuyContractFields,
  normalizeStoreConfigContract,
} from '../config/store-config-contract.ts';

/** @param {string} rel */
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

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

// ---------------------------------------------------------------------------
// Browser stubs: quota-limited localStorage + a minimal IndexedDB
// (open/upgrade/transaction/put/get/delete with async callbacks —
// exactly the surface studioDraftStore uses).
// ---------------------------------------------------------------------------
const memory = new Map();
let localQuotaBytes = Infinity;
Object.assign(globalThis, {
  localStorage: {
    getItem: (/** @type {string} */ k) => (memory.has(k) ? memory.get(k) : null),
    setItem: (/** @type {string} */ k, /** @type {string} */ v) => {
      const value = String(v);
      if (value.length > localQuotaBytes) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      memory.set(k, value);
    },
    removeItem: (/** @type {string} */ k) => memory.delete(k),
    key: (/** @type {number} */ i) => [...memory.keys()][i] ?? null,
    get length() { return memory.size; },
  },
});

/** @type {Map<string, Map<string, unknown>>} */
const idbData = new Map();
Object.assign(globalThis, {
  indexedDB: {
    open: (/** @type {string} */ name) => {
      const request = /** @type {any} */ ({});
      queueMicrotask(() => {
        if (!idbData.has(name)) idbData.set(name, new Map());
        const stores = /** @type {Map<string, any>} */ (idbData.get(name));
        const db = {
          objectStoreNames: { contains: (/** @type {string} */ n) => stores.has(n) },
          createObjectStore: (/** @type {string} */ n) => { stores.set(n, new Map()); },
          close: () => undefined,
          onversionchange: null,
          transaction: (/** @type {string} */ storeName) => {
            const store = /** @type {Map<string, any>} */ (stores.get(storeName));
            const tx = /** @type {any} */ ({ onerror: null });
            const wrap = (/** @type {() => unknown} */ run) => {
              const req = /** @type {any} */ ({});
              queueMicrotask(() => {
                try {
                  req.result = run();
                  req.onsuccess?.();
                } catch (e) {
                  req.error = e;
                  req.onerror?.();
                }
              });
              return req;
            };
            tx.objectStore = () => ({
              put: (/** @type {{id: string}} */ row) => wrap(() => { store.set(row.id, row); return row.id; }),
              get: (/** @type {string} */ id) => wrap(() => store.get(id)),
              delete: (/** @type {string} */ id) => wrap(() => { store.delete(id); return undefined; }),
            });
            return tx;
          },
        };
        request.result = db;
        if (!stores.has('drafts')) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    },
  },
});

const server = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'error',
  server: { middlewareMode: true },
  appType: 'custom',
});
const draftStore = await server.ssrLoadModule('/src/lib/studioDraftStore.ts');
const routing = await server.ssrLoadModule('/src/lib/routing.ts');
const siteUrl = await server.ssrLoadModule('/src/config/siteUrl.ts');
const persistence = await server.ssrLoadModule('/src/lib/storePersistence.ts');
const sanitize = await server.ssrLoadModule('/src/lib/storeSanitize.ts');
const rowMappers = await server.ssrLoadModule('/src/lib/storeRowMappers.ts');
const mediaBridge = await server.ssrLoadModule('/src/lib/brandPreviewUpload.ts');

// ---------------------------------------------------------------------------
// Fixture: a customized config carrying every contract field.
// ---------------------------------------------------------------------------
const LOGO_HTTPS = 'https://cdn.example.com/logo.webp';
/** @type {Record<string, any>} */
const contractValues = {
  canvasCleared: true,
  backgroundStyle: 'glow',
  backgroundIntensity: 'bold',
  copyOverrides: { 'Shop now': 'Buy it' },
  imageOverrides: { 'https://img.example.com/a.jpg': 'https://img.example.com/b.webp' },
  announcementText: 'Free shipping Friday',
  locationText: 'Cairo, Nasr City',
  workingHours: 'Sat-Thu 9-22',
  contactEmail: 'shop@example.com',
  socialLinks: { instagram: 'https://instagram.com/shop' },
  brandNiche: 'streetwear',
  brandSubStyle: 'oversized',
  nicheBrief: 'Youth basics, bold prints',
  variantsOverride: true,
  variantsEnabled: true,
  // Canonical shapes (brandPreviewPlanNormalize whitelist output),
  // so merge/sanitize hops must preserve them byte-for-byte.
  variantDecision: {
    enabled: true, mode: 'manual-on', appliesTo: 'apparel',
    reasonAr: 'sizes', axes: [{ nameAr: 'Size', values: ['M', 'L'] }],
  },
  customNiche: {
    labelAr: 'Streetwear basics', labelEn: 'Streetwear basics',
    pillAr: 'Streetwear basics', isCustom: true,
    baseNiche: 'fashion', baseSubStyle: 'streetwear',
    briefOverrodeSelection: false,
  },
  customNicheLabel: 'Streetwear basics',
  brandPreviewPlan: {
    variantDecision: {
      enabled: true, mode: 'manual-on', appliesTo: 'apparel',
      reasonAr: 'sizes', axes: [{ nameAr: 'Size', values: ['M', 'L'] }],
    },
    mediaDirective: {
      heroQuery: 'streetwear storefront',
      productQueries: ['oversized tee'],
      lifestyleQuery: '',
      orientation: 'mixed',
      avoid: [],
      peoplePolicy: 'no-women',
      queries: [{ purpose: 'hero', query: 'streetwear storefront', orientation: 'landscape' }],
    },
    customNiche: {
      labelAr: 'Streetwear basics', labelEn: 'Streetwear basics',
      pillAr: 'Streetwear basics', isCustom: true,
      baseNiche: 'fashion', baseSubStyle: 'streetwear',
      briefOverrodeSelection: false,
    },
    imageSearchQueries: ['streetwear storefront'],
    specialTemplatePlans: [],
    archetypeCopyVariants: [],
  },
  customMediaImages: [{
    id: 'custom-1', provider: 'pexels',
    url: 'https://img.example.com/custom-1.webp',
  }],
  showStoreNameWithLogo: false,
  logoFrameStyle: 'circle',
};
/** @returns {Record<string, any>} */
const baseConfig = () => ({
  storeName: 'Roundtrip Store',
  tagline: 'Custom tagline',
  niche: 'fashion',
  templateId: 'kaira-fashion',
  accentColor: '#C2410C',
  customDomain: 'https://sketchorder.vercel.app/store/roundtrip',
  currency: 'EGP',
  whatsappNumber: '01012345678',
  governorate: 'القاهرة',
  sections: { announcementBar: true, heroBanner: true, categoriesBar: true, sizeGuide: true, bestSellers: true, flashSale: true, countdown: true, benefits: true, newsletter: true, footer: true, floatingCart: true, badges: true, reviewsSection: true, instantWhatsappCart: true, analyticsDashboard: true },
  categories: ['الكل', 'Basics'],
  products: [{ id: 'p1', name: 'Tee', price: 499, category: 'Basics', imageUrl: 'https://img.example.com/tee.webp' }],
  images: { logo: LOGO_HTTPS, hero: 'https://img.example.com/hero.webp' },
  ...structuredClone(contractValues),
});

/** @param {Record<string, unknown>} cfg @param {string} hop */
function assertContract(cfg, hop) {
  for (const field of CUSTOMIZE_BUY_CONTRACT_FIELDS) {
    assert.deepEqual(cfg[field], contractValues[field], `${hop}: ${field} lost/changed`);
  }
  assert.equal(cfg.logoUrl, LOGO_HTTPS, `${hop}: logoUrl bridge`);
  assert.equal(/** @type {any} */ (cfg.images)?.logo, LOGO_HTTPS, `${hop}: images.logo`);
}

check('contract is exactly 22 fields', () => {
  assert.equal(CUSTOMIZE_BUY_CONTRACT_FIELDS.length, 22);
  assert.equal(new Set(CUSTOMIZE_BUY_CONTRACT_FIELDS).size, 22);
});

check('normalize: logoUrl-only bridges into images.logo; images.logo wins', () => {
  const flat = normalizeStoreConfigContract({ logoUrl: LOGO_HTTPS, products: [], categories: [] });
  assert.equal(/** @type {any} */ (flat).images.logo, LOGO_HTTPS);
  assert.equal(flat.logoUrl, LOGO_HTTPS);
  const both = normalizeStoreConfigContract({
    logoUrl: 'https://cdn.example.com/stale.webp',
    images: { logo: LOGO_HTTPS },
  });
  assert.equal(both.logoUrl, LOGO_HTTPS);
});

check('normalize: blob:/javascript: logos and non-true canvasCleared dropped', () => {
  const out = normalizeStoreConfigContract({
    logoUrl: 'blob:https://sketchorder.vercel.app/dead',
    images: { logo: 'javascript:alert(1)', hero: 'blob:dead' },
    canvasCleared: 'yes',
    backgroundStyle: 'rainbow',
    showStoreNameWithLogo: 'no',
  });
  assert.equal(out.logoUrl, undefined);
  assert.equal(out.images, undefined);
  assert.equal(out.canvasCleared, undefined);
  assert.equal(out.backgroundStyle, undefined);
  assert.equal(out.showStoreNameWithLogo, undefined);
});

check('contract survives JSON round-trip + normalize (order payload hop)', () => {
  const wire = JSON.parse(JSON.stringify(baseConfig()));
  assertContract(normalizeStoreConfigContract(wire), 'payload');
});

check('merge: authoritative absence sticks, present-wins preserved, foreign blocked', () => {
  const base = baseConfig();
  // Incoming full config that cleared canvas/announcement/background:
  const incoming = { ...baseConfig() };
  delete incoming.canvasCleared;
  delete incoming.announcementText;
  delete incoming.backgroundStyle;
  delete incoming.copyOverrides; // present-wins: base copy must survive
  delete incoming.brandPreviewPlan; // present-wins
  const merged = mergeCustomizeBuyContractFields(base, incoming);
  assert.equal(merged.canvasCleared, undefined, 'cleared canvas resurrected');
  assert.equal(merged.announcementText, undefined);
  assert.equal(merged.backgroundStyle, undefined);
  assert.deepEqual(merged.copyOverrides, contractValues.copyOverrides);
  assert.deepEqual(merged.brandPreviewPlan, contractValues.brandPreviewPlan);
  const foreign = mergeCustomizeBuyContractFields(base, { canvasCleared: true, announcementText: 'foreign' }, true);
  assert.equal(foreign.announcementText, contractValues.announcementText);
});

check('mergeStoreConfigs + sanitizeStoreConfig keep all 22 + logoUrl', () => {
  const live = { ...baseConfig(), storeName: 'Live Name' };
  const incoming = baseConfig();
  const merged = persistence.mergeStoreConfigs(live, incoming, 'kaira-fashion');
  assertContract(merged, 'mergeStoreConfigs');
  const sanitized = sanitize.sanitizeStoreConfig(merged, 'kaira-fashion', 'pro');
  assertContract(sanitized, 'sanitizeStoreConfig');
});

check('mergeStoreConfigs: restored canvas (absent) does not resurrect cleared', () => {
  const live = baseConfig(); // canvasCleared: true
  const incoming = baseConfig();
  delete incoming.canvasCleared;
  const merged = persistence.mergeStoreConfigs(live, incoming, 'kaira-fashion');
  assert.equal(merged.canvasCleared, undefined);
});

check('row mapper bridges logoUrl-only public DTO into images.logo', () => {
  const cfg = baseConfig();
  delete cfg.images;
  cfg.logoUrl = LOGO_HTTPS;
  const account = rowMappers.tenantStoreRowToAccount({
    subdomain: 'roundtrip',
    brand_name: 'Roundtrip Store',
    status: 'active',
    template_id: 'kaira-fashion',
    store_config: cfg,
  });
  assert.equal(account.storeConfig.images.logo, LOGO_HTTPS);
  assert.equal(account.storeConfig.logoUrl, LOGO_HTTPS);
  assert.equal(account.storeConfig.canvasCleared, true);
});

// ---------------------------------------------------------------------------
// STEP1 draft store: local mirror, quota meta + IDB, newer wins, wipe.
// ---------------------------------------------------------------------------
await checkAsync('draft store: local mirror + IDB both hold the full draft', async () => {
  memory.clear();
  localQuotaBytes = Infinity;
  const draft = {
    templateId: 'kaira-fashion',
    storeConfig: baseConfig(),
    selectedFont: 'cairo',
    savedAt: '2026-12-24T10:00:00.000Z',
    revision: 'rev-1',
  };
  const res = draftStore.writeStudioDraft(draft);
  assert.equal(res.localSaved, true);
  assert.equal(await res.idbSaved, true);
  assertContract(draftStore.readStudioDraftSync().storeConfig, 'local draft');
  const loaded = await draftStore.loadStudioDraftAsync();
  assert.equal(loaded.revision, 'rev-1');
  assertContract(loaded.storeConfig, 'idb draft');
});

await checkAsync('draft store: quota draft -> meta local + full IDB round-trip', async () => {
  memory.clear();
  localQuotaBytes = 600; // meta fits, full draft (with images) does not
  const big = baseConfig();
  big.images.hero = `data:image/webp;base64,${'A'.repeat(4000)}`;
  const draft = {
    templateId: 'inferno',
    storeConfig: big,
    savedAt: '2026-12-24T11:00:00.000Z',
    revision: 'rev-big',
  };
  const res = draftStore.writeStudioDraft(draft);
  assert.equal(res.localSaved, false);
  assert.equal(res.metaSaved, true);
  assert.equal(await res.idbSaved, true);
  // Meta is never mistaken for a draft, but names the template.
  assert.equal(draftStore.readStudioDraftSync(), null);
  const meta = draftStore.readStudioDraftMetaSync();
  assert.equal(meta.templateId, 'inferno');
  assert.equal(meta.revision, 'rev-big');
  const loaded = await draftStore.loadStudioDraftAsync();
  assert.equal(loaded.templateId, 'inferno');
  assert.equal(loaded.storeConfig.images.hero, big.images.hero);
  assertContract({ ...loaded.storeConfig, images: { logo: LOGO_HTTPS } }, 'quota idb draft');
  localQuotaBytes = Infinity;
});

await checkAsync('draft store: clear wipes both layers (account switch)', async () => {
  await draftStore.clearStudioDraftStore();
  assert.equal(draftStore.readStudioDraftSync(), null);
  assert.equal(await draftStore.loadStudioDraftAsync(), null);
});

// ---------------------------------------------------------------------------
// STEP1 deep link: /studio/<id>, hash twin, ?template=, builders.
// ---------------------------------------------------------------------------
check('deep link: clean path, hash twin and ?template= all resolve', () => {
  assert.deepEqual(
    routing.parseRoute('', '', '/studio/inferno'),
    { kind: 'studio', templateId: 'inferno' },
  );
  assert.deepEqual(
    routing.parseRoute('#/studio/kutla-studio', '', '/'),
    { kind: 'studio', templateId: 'kutla-studio' },
  );
  assert.deepEqual(
    routing.parseRoute('', '?template=noise-street', '/studio'),
    { kind: 'studio', templateId: 'noise-street' },
  );
  assert.deepEqual(
    routing.parseRoute('', '?view=studio&template=atelier', '/'),
    { kind: 'studio', templateId: 'atelier' },
  );
  assert.deepEqual(
    routing.parseRoute('', '', '/studio'),
    { kind: 'studio', templateId: '' },
  );
  // Junk ids never route as a template (Studio falls back).
  assert.equal(routing.parseRoute('', '', '/studio/<script>').templateId, '');
});

check('deep link: builders + canonicalizer fold to /studio/<id>', () => {
  assert.equal(siteUrl.studioPath('inferno'), '/studio/inferno');
  assert.equal(siteUrl.studioPath(), '/studio');
  assert.equal(
    siteUrl.legacyHashToCleanUrl('#/studio/inferno', '', '/'),
    '/studio/inferno',
  );
  assert.equal(
    siteUrl.legacyHashToCleanUrl('#/studio?template=atelier', '', '/'),
    '/studio/atelier',
  );
  assert.equal(siteUrl.normalizeCleanPath('/Studio/Inferno/'), '/studio/inferno');
  const vercel = JSON.parse(read('../vercel.json'));
  const sources = vercel.rewrites.map((/** @type {{source: string}} */ r) => r.source);
  assert.ok(sources.includes('/studio/:template'), 'vercel rewrite /studio/:template');
});

// ---------------------------------------------------------------------------
// Media bridge: blob: + data: images upload to https, logo included.
// ---------------------------------------------------------------------------
await checkAsync('media bridge: blob:/data: logo+hero+product upload to https', async () => {
  const realFetch = globalThis.fetch;
  let ticketCalls = 0;
  globalThis.fetch = /** @type {any} */ (async (/** @type {any} */ url, /** @type {any} */ init) => {
    const u = String(url);
    if (u.startsWith('blob:')) {
      return { ok: true, blob: async () => new Blob(['x'], { type: 'image/webp' }) };
    }
    if (u.startsWith('data:')) return realFetch(u, init);
    if (u === '/api/brand-preview/upload') {
      ticketCalls += 1;
      const body = JSON.parse(init.body);
      assert.equal(body.turnstileToken, 'tok');
      return {
        ok: true,
        json: async () => ({
          ok: true,
          uploads: body.files.map((/** @type {any} */ _f, /** @type {number} */ i) => ({
            uploadUrl: `https://storage.example.com/up/${ticketCalls}-${i}`,
            publicUrl: `https://cdn.example.com/up/${ticketCalls}-${i}.webp`,
            path: `p/${ticketCalls}-${i}`,
          })),
        }),
      };
    }
    if (u.startsWith('https://storage.example.com/up/')) return { ok: true };
    throw new Error(`unexpected fetch ${u}`);
  });
  try {
    const cfg = baseConfig();
    cfg.images = {
      logo: 'data:image/webp;base64,UklGRg==',
      hero: 'blob:https://sketchorder.vercel.app/hero-blob',
    };
    cfg.logoUrl = cfg.images.logo;
    cfg.products[0].imageUrl = 'data:image/png;base64,iVBORw0KGgo=';
    assert.equal(mediaBridge.configNeedsMediaBridge(cfg), true);
    const out = await mediaBridge.replaceBlobUrlsInConfig(cfg, async () => 'tok');
    const wire = JSON.stringify(out);
    assert.ok(!wire.includes('blob:'), 'blob: survived bridge');
    assert.ok(!wire.includes('data:image'), 'data: survived bridge');
    assert.ok(out.images.logo.startsWith('https://cdn.example.com/'));
    assert.equal(out.logoUrl, out.images.logo);
    const contracted = normalizeStoreConfigContract(out);
    assert.equal(contracted.logoUrl, out.images.logo);
    assert.equal(contracted.canvasCleared, true);
  } finally {
    globalThis.fetch = realFetch;
  }
});

// ---------------------------------------------------------------------------
// SQL hops: every release definition allowlists 22 + logoUrl.
// ---------------------------------------------------------------------------
check('SQL: all release sanitize definitions carry 22 fields + logoUrl', () => {
  const files = [
    '../supabase/dual-commerce-hardening.sql',
    '../supabase/security-atomic-lockdown.sql',
    '../supabase/FINAL_PRELAUNCH_ALL_IN_ONE.sql',
    '../supabase/customize-buy-contract.sql',
  ];
  for (const file of files) {
    const sql = read(file);
    const defs = [...sql.matchAll(/create or replace function public\.sanitize_public_store_config/g)];
    assert.ok(defs.length >= 1, `${file}: no sanitize definition`);
    for (const def of defs) {
      const seg = sql.slice(def.index, def.index + 12000);
      for (const field of [...CUSTOMIZE_BUY_CONTRACT_FIELDS, 'logoUrl']) {
        assert.ok(seg.includes(`'${field}'`), `${file}: ${field} missing from allowlist`);
      }
      assert.ok(seg.includes("'canvasCleared', 'true'::jsonb"), `${file}: canvasCleared not boolean-true gated`);
      // Logo bridge parity with the TS contract: unpersistable
      // slot falls back to valid flat logoUrl, crafted slot is
      // stripped from the verbatim 'images' copy.
      assert.ok(seg.includes('v_slot') && seg.includes('v_flat'), `${file}: logo bridge has no slot/flat fallback`);
      assert.ok(seg.includes("- 'logo'"), `${file}: crafted images.logo not stripped`);
      // Grants/revokes ride with every definition: PUBLIC revoked,
      // anon/authenticated/service_role granted (a bare
      // 'grant execute ...' with no TO clause is a syntax error
      // that would abort the whole release file).
      assert.ok(
        /revoke all on function public\.sanitize_public_store_config\(jsonb\) from public;\s*grant execute on function public\.sanitize_public_store_config\(jsonb\)\s*to anon, authenticated, service_role;/.test(seg),
        `${file}: sanitize revoke/grant pair incomplete`,
      );
    }
  }
});

check('SQL: FINAL in-transaction self-check probes 22 + logo + grants', () => {
  const sql = read('../supabase/FINAL_PRELAUNCH_ALL_IN_ONE.sql');
  const tail = sql.slice(sql.indexOf('4d. In-transaction self-check'));
  assert.ok(tail.length > 0, 'FINAL 4d self-check missing');
  for (const field of [...CUSTOMIZE_BUY_CONTRACT_FIELDS, 'logoUrl']) {
    assert.ok(tail.includes(`'${field}'`), `FINAL self-check: ${field} not probed`);
  }
  assert.ok(tail.includes("v -> 'images' ->> 'logo'"), 'FINAL self-check: images.logo bridge not probed');
  assert.ok(tail.includes("(v -> 'canvasCleared') <> 'true'::jsonb"), 'FINAL self-check: canvasCleared gate not probed');
  assert.ok(tail.includes("'javascript:alert(1)'"), 'FINAL self-check: crafted logo probe missing');
  assert.ok(
    tail.includes("has_function_privilege('anon',\n       'public.sanitize_public_store_config(jsonb)', 'execute')") ||
      tail.includes("'public.sanitize_public_store_config(jsonb)', 'execute'"),
    'FINAL self-check: sanitize EXECUTE grant not asserted',
  );
  assert.ok(tail.includes('aclexplode') && tail.includes('a.grantee = 0'),
    'FINAL self-check: PUBLIC execute revoke not asserted');
  // Self-check must run inside the transaction, before COMMIT.
  assert.ok(tail.indexOf('self-check passed') < tail.indexOf('commit;'),
    'FINAL self-check is not before COMMIT');
});

check('static: autosave indicator + draft store wired in Studio/App', () => {
  const studio = read('../src/components/FullPageStoreStudio.tsx');
  assert.ok(studio.includes('data-autosave-indicator'));
  assert.ok(studio.includes('writeStudioDraft'));
  assert.ok(studio.includes('loadStudioDraftAsync'));
  assert.ok(studio.includes('studioPath(tmplId)'));
  const app = read('../src/App.tsx');
  assert.ok(app.includes('studioPath(tId)'));
  assert.ok(app.includes('route.templateId'));
  const scope = read('../src/lib/userScope.ts');
  assert.ok(scope.includes('clearStudioDraftStore'));
});

await server.close();
console.log(`\nPASS: customize-buy roundtrip (${passed} checks, 22 fields + logoUrl + canvasCleared, draft IDB, deep link, media bridge, SQL allowlists).`);
