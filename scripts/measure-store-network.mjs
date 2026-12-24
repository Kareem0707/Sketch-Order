// @ts-nocheck
// FIX3 cold-network store measure — Playwright + vite preview.
//
//   npm run build
//   npx vite preview --port 4173 &
//   node scripts/measure-store-network.mjs [--seeded] [baseUrl]
//
// Why: the manifest closure (measure-store-step4.mjs) cannot see
// what a cold visit ACTUALLY transfers (initial-route flash chunks,
// idle prewarms, DB-miss catalog fallback, sanitize-index fallback,
// footer/motion near-viewport loads). This measures the real
// network: fresh browser context per slug, HTTP cache disabled via
// CDP, gzip bodies as served by vite preview, networkidle + 5s
// settle, no scroll / no interaction.
//
// Numbers reported per slug:
//   encoded  = CDP encodedDataLength sum (body + response headers)
//   body     = encoded - header bytes (the gzip JS actually shipped)
//   catalog  = catalog/catalogProfiles chunks seen on the wire
//   images   = DOM <img> currentSrc WebP classification (fm=webp /
//              format=webp / f_webp / .webp) + loaded count
//
// Modes:
//   default   unseeded preview (no Supabase env): /store/nbt is the
//             not-found gate, /store/kutla-studio is the template
//             demo fallback — both must stay catalog-free.
//   --seeded  localStorage-seeded live stores (nabta-plants +
//             kutla-studio, 20 galleryLite products each): the
//             TenantLiveStore chain. NOTE: unconfigured preview
//             hydrates local stores with the full sanitize index
//             (~38KB gz); the production public branch gets server
//             verdicts instead and never downloads it — subtract
//             that chunk for the prod-public equivalent (printed).
//
// Playwright is not a project dependency: set PLAYWRIGHT_CORE_PATH
// to a playwright-core install and CHROMIUM_PATH to its browser,
// or run where ~/.cache/ms-playwright exists (auto-discovered).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const seeded = process.argv.includes('--seeded');
const base =
  process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:4173';
const BUDGET_KB = 205; // BLOCK1: live-store initial JS budget

async function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_CORE_PATH,
    'playwright-core',
    '/tmp/pw/node_modules/playwright-core/index.mjs',
  ].filter(Boolean);
  for (const c of candidates) {
    try {
      return await import(
        c.startsWith('/') ? pathToFileURL(c).href : c
      );
    } catch { /* try next */ }
  }
  console.error(
    'playwright-core not found — set PLAYWRIGHT_CORE_PATH to its index.mjs',
  );
  process.exit(2);
}

function chromiumPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const cache = join(process.env.HOME ?? '', '.cache/ms-playwright');
  if (existsSync(cache)) {
    for (const dir of readdirSync(cache).sort().reverse()) {
      const exe = join(
        cache,
        dir,
        'chrome-headless-shell-linux64/chrome-headless-shell',
      );
      if (existsSync(exe)) return exe;
    }
  }
  return undefined; // playwright default
}

function gallery(id) {
  const raw = readFileSync(
    `src/components/galleryLite/${id}.ts`,
    'utf8',
  );
  return JSON.parse(raw.split('export default ')[1].replace(/;\s*$/, ''));
}

function seededStores() {
  const make = (slug, tplId) => {
    const g = gallery(tplId);
    return {
      tenantId: slug,
      subdomain: slug,
      brandName: g.meta.nameEn,
      ownerName: 'Measure',
      ownerPhone: '01000000000',
      planTier: 'pro',
      status: 'active',
      templateId: tplId,
      createdAt: new Date().toISOString(),
      salesTotal: 0,
      ordersCount: 0,
      storeConfig: {
        storeName: g.meta.nameEn.split('—')[0].trim(),
        tagline: g.tagline || g.meta.description,
        niche: g.niche || 'general',
        templateId: tplId,
        accentColor: g.meta.accentColor,
        customDomain: '',
        currency: 'ج.م',
        whatsappNumber: '201000000000',
        governorate: 'القاهرة',
        sections: {
          announcementBar: true, heroBanner: true, categoriesBar: true,
          sizeGuide: true, bestSellers: true, flashSale: true,
          countdown: false, benefits: true, newsletter: false,
          footer: true, floatingCart: true, badges: true,
          reviewsSection: true, instantWhatsappCart: false,
          analyticsDashboard: false,
        },
        categories: g.categories || [],
        products: g.products || [],
        images: { hero: g.meta.previewImage },
        planTier: 'pro',
        storeLanguage: 'ar',
      },
    };
  };
  return {
    nbt: make('nbt', 'nabta-plants'),
    'kutla-studio': make('kutla-studio', 'kutla-studio'),
  };
}

const isWebpUrl = (url) =>
  /\.webp(\?|#|$)/i.test(url) ||
  /[?&]fm=webp(&|$)/.test(url) ||
  /[?&]format=webp(&|$)/.test(url) ||
  /f_webp/.test(url);

const { chromium } = await loadPlaywright();
const browser = await chromium.launch({
  executablePath: chromiumPath(),
  args: ['--no-sandbox'],
});
let failed = false;

for (const slug of ['nbt', 'kutla-studio']) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  if (seeded) {
    await ctx.addInitScript((stores) => {
      localStorage.setItem('sketch_tenant_stores', JSON.stringify(stores));
    }, seededStores());
  }
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const reqs = new Map();
  const done = [];
  cdp.on('Network.requestWillBeSent', (e) =>
    reqs.set(e.requestId, { url: e.request.url, type: e.type }),
  );
  cdp.on('Network.responseReceived', (e) => {
    const r = reqs.get(e.requestId);
    if (r) {
      r.status = e.response.status;
      r.mime = e.response.mimeType;
      r.hdr = e.response.encodedDataLength || 0;
    }
  });
  cdp.on('Network.loadingFinished', (e) => {
    const r = reqs.get(e.requestId);
    if (r) {
      r.encoded = e.encodedDataLength;
      done.push(r);
    }
  });
  cdp.on('Network.loadingFailed', (e) => {
    const r = reqs.get(e.requestId);
    if (r) {
      r.failed = e.errorText;
      done.push(r);
    }
  });
  try {
    await page.goto(`${base}/store/${slug}`, {
      waitUntil: 'networkidle',
      timeout: 60000,
    });
  } catch (e) {
    console.log(`/store/${slug} goto: ${String(e).split('\n')[0]}`);
  }
  await page.waitForTimeout(5000);
  const title = await page.title().catch(() => '');
  const js = done.filter((r) =>
    /\.m?js(\?|$)/.test(new URL(r.url).pathname),
  );
  const encoded = js.reduce((a, r) => a + (r.encoded || 0), 0) / 1024;
  const headers = js.reduce((a, r) => a + (r.hdr || 0), 0) / 1024;
  const body = encoded - headers;
  const catalog = js.filter((r) =>
    /\/catalog(Profiles)?-/.test(r.url),
  );
  const sanitize = js.filter((r) => /templateSanitizeIndex-/.test(r.url));
  const sanitizeKB =
    sanitize.reduce((a, r) => a + (r.encoded || 0) - (r.hdr || 0), 0) / 1024;
  const imgs = await page
    .evaluate(() =>
      [...document.images].map((i) => ({
        src: i.currentSrc || i.src,
        loaded: i.complete && i.naturalWidth > 0,
      })),
    )
    .catch(() => []);
  const webpImgs = imgs.filter((i) => isWebpUrl(i.src)).length;
  const loadedImgs = imgs.filter((i) => i.loaded);
  const loadedWebp = loadedImgs.filter((i) => isWebpUrl(i.src)).length;
  console.log(
    `\n/store/${slug}${seeded ? ' (seeded live)' : ''} — ${title}`,
  );
  console.log(
    `  JS encoded ${encoded.toFixed(1)} KB | body-gzip ${body.toFixed(1)} KB | headers ${headers.toFixed(1)} KB | ${js.length} files | budget <=${BUDGET_KB} prod-public ${(body - sanitizeKB).toFixed(1)} ${(body - sanitizeKB) <= BUDGET_KB ? 'PASS' : 'FAIL'}`,
  );
  if (sanitizeKB > 0) {
    console.log(
      `  sanitize index on wire ${sanitizeKB.toFixed(1)} KB body (local/owner path; prod public = server verdicts, body would be ${(body - sanitizeKB).toFixed(1)} KB)`,
    );
  }
  console.log(
    `  catalog/catalogProfiles on wire: ${catalog.length ? catalog.map((r) => r.url.split('/').pop()).join(', ') : 'NONE'}`,
  );
  const banned = js.filter((r) => /\/(motion|templateCardComposition)-/.test(r.url));
  console.log(
    `  motion/templateCardComposition on wire: ${banned.length ? banned.map((r) => r.url.split('/').pop()).join(', ') : 'NONE'}`,
  );
  if (seeded && banned.length) failed = true;
  console.log(
    `  images: ${webpImgs}/${imgs.length} DOM WebP (${imgs.length ? ((webpImgs / imgs.length) * 100).toFixed(1) : '—'}%), loaded ${loadedWebp}/${loadedImgs.length} WebP`,
  );
  const top = [...js]
    .sort((a, b) => (b.encoded || 0) - (a.encoded || 0))
    .slice(0, 5);
  for (const r of top) {
    console.log(
      `    ${(((r.encoded || 0) - (r.hdr || 0)) / 1024).toFixed(1).padStart(6)}  ${r.url.replace(base, '')}`,
    );
  }
  // Budget is the prod-public shopper scale: seeded local mode
  // downloads the sanitize index (owner path); prod public gets
  // server verdicts and never does. Catalog on wire always fails.
  if (catalog.length || body - sanitizeKB > BUDGET_KB) failed = true;
  await ctx.close();
}

await browser.close();
console.log(failed ? '\nNETWORK BUDGET: FAIL' : '\nNETWORK BUDGET: PASS');
process.exit(failed ? 1 : 0);
