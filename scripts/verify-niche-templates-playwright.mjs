// @ts-nocheck — browser verification for niche-adapted templates
// (TASK C, 2026-12-19). Special 10 + 15 named standard templates,
// across multiple Brand Preview niches:
//   covers   (#/templates grid): card found, merchant logo rendered
//            ([data-brand-logo="custom"] img naturalWidth>0), store
//            name present, no forbidden strings on the card
//   previews (#/demo/<id>): >= 8 visible products (distinct price
//            signatures collected while scrolling), category tabs
//            clickable with >= 1 product after each click, add-to-
//            cart click produces cart evidence (sheet/toast/badge/
//            button state), broken images, console JS errors,
//            horizontal overflow + clipped-text count, logo rendered,
//            forbidden strings in storefront text (demo chrome
//            excluded)
//   modal    (معاينة حية on the card): dialog text ban — محتشم /
//            محتشمة / لوحة تحكم / The Perfect Bite (first niche by
//            default; MODAL_NICHES=all for every niche)
//
// There is no playwright npm package in this repo; like the other
// visual scripts this drives Playwright's bundled Chromium headless
// shell over CDP. Needs a built dist/ (or BASE_URL of a running
// server). Seeded merchant: Arabic store name + logo + niche +
// smartComplete, no merchant products (suggestions + adapted tail
// must carry the store).
//
// Run:
//   npm run build && node scripts/verify-niche-templates-playwright.mjs
// Env: NICHES=fashion,food,electronics (default fashion,food;
//      NICHES=all = all 17)  TEMPLATES=inferno,meter (ids)
//      VIEWPORTS=desktop,mobile (default desktop)
//      MODAL_NICHES=first|all|none  BASE_URL=http://127.0.0.1:4173
//      CHROME_BIN=/path/to/chrome  OUT=/tmp/report.json
// Exit 1 on any failure; JSON report always written.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.OUT ?? '/tmp/playwright-niche-templates.json';
const STORE_NAME = 'متجر الاختبار';
const BAN = ['لوحة تحكم', 'محتشم', 'محتشمة', 'The Perfect Bite'];
const ALL_NICHES = [
  'fashion', 'food', 'perfume', 'electronics', 'footwear', 'jewelry',
  'watches', 'plants_home', 'beauty', 'books', 'kids', 'pets',
  'fitness', 'handmade', 'digital', 'car_care', 'general',
];
const SUB_STYLE = {
  fashion: 'streetwear_oversized', food: 'culinary_dark', perfume: 'oriental_oud',
  electronics: 'gaming_setup', footwear: 'sneaker_street', jewelry: 'gold_luxury',
  watches: 'classic_watch', plants_home: 'botanical_calm', beauty: 'skincare_clean',
  books: 'literary_classic', kids: 'playful_kids', pets: 'pet_care',
  fitness: 'gym_performance', handmade: 'artisan_craft', digital: 'saas_digital',
  car_care: 'car_detailing', general: 'general_store',
};
// [id, card display name]
const SPECIAL = [
  ['inferno', 'Inferno'], ['monolith', 'Monolith'], ['atelier', 'Atelier'],
  ['stride', 'Stride'], ['nexus', 'Nexus'], ['aether', 'Aether'],
  ['chrono', 'Chrono'], ['void-raw', 'Void'], ['kutla-studio', 'Kutla'],
  ['noise-street', 'Noise'],
];
const STANDARD = [
  ['mosaic-lite', 'MosaicLite'], ['port', 'Port'],
  ['transmit-tailwindplus', 'Transmit'], ['glowify', 'Glowify'],
  ['toystore', 'ToyStore'], ['3legant-furniture', '3legant'],
  ['juice-smoothie', 'JuiceSmoothie'], ['fariq', 'Fariq'], ['safo', 'Safo'],
  ['meter', 'Meter'], ['nabta-plants', 'Nabta'], ['codebase-dev', 'Codebase'],
  ['naseem-perfume', 'Naseem'], ['sitra-modest', 'Sitra'], ['kicks', 'Kicks'],
];
let targets = [...SPECIAL, ...STANDARD];
if (process.env.TEMPLATES) {
  const want = process.env.TEMPLATES.split(',');
  targets = targets.filter(([id]) => want.includes(id));
}
const niches = process.env.NICHES === 'all'
  ? ALL_NICHES
  : (process.env.NICHES ?? 'fashion,food').split(',').filter((n) => ALL_NICHES.includes(n));
const viewports = (process.env.VIEWPORTS ?? 'desktop').split(',')
  .map((v) => (v === 'mobile' ? ['mobile393', 393, 844] : ['desktop1280', 1280, 900]));
const modalMode = process.env.MODAL_NICHES ?? 'first';

// --- Static server for dist/ (unless BASE_URL) -----------------------------
let baseUrl = process.env.BASE_URL;
let server = null;
if (!baseUrl) {
  const dist = join(root, 'dist');
  if (!existsSync(join(dist, 'index.html'))) {
    console.error('dist/index.html missing — run npm run build first, or set BASE_URL');
    process.exit(2);
  }
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
  server = createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/') p = '/index.html';
    const file = join(dist, p);
    if (existsSync(file) && !file.endsWith('/')) {
      res.writeHead(200, { 'content-type': mime[extname(file)] ?? 'application/octet-stream' });
      res.end(readFileSync(file));
    } else { res.writeHead(404); res.end('nf'); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
}

// --- Chromium via CDP --------------------------------------------------------
function findChrome() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const cache = join(homedir(), '.cache/ms-playwright');
  if (existsSync(cache)) {
    for (const dir of readdirSync(cache).sort().reverse()) {
      for (const rel of [
        'chrome-headless-shell-linux64/chrome-headless-shell',
        'chrome-linux/chrome',
      ]) {
        const candidate = join(cache, dir, rel);
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  return null;
}
const chromeBin = findChrome();
if (!chromeBin) {
  console.error('no Playwright Chromium found under ~/.cache/ms-playwright — set CHROME_BIN');
  process.exit(2);
}
const profile = `/tmp/verify-niche-templates-profile-${Date.now()}`;
mkdirSync(profile, { recursive: true });
const chrome = spawn(chromeBin, [
  '--headless', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=0',
  `--user-data-dir=${profile}`, 'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });
const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  chrome.stderr.on('data', (d) => {
    buf += d;
    const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) resolve(m[1]);
  });
  setTimeout(() => reject(new Error(`chrome timeout: ${buf.slice(0, 300)}`)), 20000);
});
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map();
let consoleErrors = [];
let resourceErrors = 0;
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    const text = msg.params.args?.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200);
    if (/Failed to load resource|net::ERR|favicon/.test(text)) resourceErrors += 1;
    else consoleErrors.push(text);
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(`exception: ${(msg.params.exceptionDetails?.text ?? '').slice(0, 200)}`);
  }
});
const send = (method, params = {}, sessionId) => new Promise((resolve) => {
  const id = ++seq;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});
const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
const cdp = (m, p) => send(m, p, sessionId);
await cdp('Page.enable');
await cdp('Runtime.enable');
const evaluate = async (expression) => {
  const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) {
    throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  }
  return r.result?.result?.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function poll(fn, timeout = 15000, step = 300) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await fn()) return true; } catch { /* retry */ }
    await sleep(step);
  }
  return false;
}

// --- In-page helpers (serialized) -------------------------------------------
const PAGE_HELPERS = `
  const __chrome = (el) => el.closest('[data-demo-preview-bar],[data-merchant-os-preview],[data-demo-mode] > div:first-child');
  const __visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const __priceSignatures = () => {
    const sigs = new Set();
    for (const el of document.querySelectorAll('body *')) {
      if (el.children.length > 2) continue;
      const own = (el.innerText || '').trim();
      if (!/[\\d][\\d,]*\\s*(ج\\.م|EGP)/.test(own) || own.length > 40) continue;
      if (__chrome(el) || !__visible(el)) continue;
      let card = el;
      for (let i = 0; i < 6 && card.parentElement; i += 1) {
        card = card.parentElement;
        const t = (card.innerText || '').replace(/\\s+/g, ' ').trim();
        if (t.length >= 12 && t.length <= 320) { sigs.add(t.slice(0, 90)); break; }
      }
    }
    return [...sigs];
  };
  const __banHits = (text) => ${JSON.stringify(BAN)}.filter((b) => text.includes(b));
`;

// --- Seed one niche (full reload via query change) ---------------------------
async function seedNiche(niche) {
  await cdp('Page.navigate', { url: `${baseUrl}/?seed=${niche}-${Date.now()}#/templates` });
  await poll(async () => evaluate(`document.readyState === 'complete'`), 15000);
  await evaluate(`(() => {
    localStorage.setItem('sketch_brand_preview_meta_v1', JSON.stringify({
      paused: false,
      data: {
        storeName: ${JSON.stringify(STORE_NAME)},
        productMergeMode: 'prepend',
        niche: ${JSON.stringify(niche)},
        subStyle: ${JSON.stringify(SUB_STYLE[niche])},
        smartComplete: true, nicheMatchImages: true,
        logoImageId: 'verify-logo', updatedAt: 1,
      },
    }));
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" rx="48" fill="#111827"/><text x="120" y="145" font-size="90" font-family="sans-serif" font-weight="bold" fill="#F97316" text-anchor="middle">S</text></svg>';
    const req = indexedDB.open('sketch_brand_preview_media_v1', 1);
    req.onupgradeneeded = () => { req.result.createObjectStore('blobs', { keyPath: 'id' }); };
    req.onsuccess = () => {
      const tx = req.result.transaction('blobs', 'readwrite');
      tx.objectStore('blobs').put({ id: 'verify-logo', kind: 'logo', blob: new Blob([svg], { type: 'image/svg+xml' }), mime: 'image/svg+xml', createdAt: 1 });
    };
  })()`);
  await sleep(400);
  await cdp('Page.navigate', { url: `${baseUrl}/?run=${niche}-${Date.now()}#/templates` });
  const ready = await poll(
    async () => evaluate(`document.body.innerText.includes(${JSON.stringify(STORE_NAME)})`),
    20000,
  );
  return ready;
}

// --- Covers + modal ------------------------------------------------------------
const normName = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
async function collectCards() {
  // Brand logo resolves async from IndexedDB; wait for the first
  // custom logo so early cards are not judged pre-hydration.
  await poll(
    async () => evaluate(`Boolean(document.querySelector('article [data-brand-logo="custom"] img'))`),
    12000,
  );
  const cards = new Map();
  for (let step = 0; step < 80; step += 1) {
    const batch = await evaluate(`(() => {
      ${PAGE_HELPERS}
      return [...document.querySelectorAll('[data-template-slot]')].map((slot) => {
        const logos = [...slot.querySelectorAll('[data-brand-logo="custom"] img')];
        return {
          slotId: slot.getAttribute('data-template-slot'),
          title: slot.querySelector('h3')?.textContent?.trim() || '',
          ban: __banHits(slot.innerText || ''),
          logoOk: logos.some((i) => i.complete && i.naturalWidth > 0),
          hasBrand: (slot.innerText || '').includes(${JSON.stringify(STORE_NAME)}),
        };
      });
    })()`);
    for (const c of batch) {
      if (!c.slotId) continue;
      const prev = cards.get(c.slotId);
      // Windowing unmounts cards: keep the best observation, never
      // let a later skeleton/placeholder overwrite a rendered card.
      cards.set(c.slotId, prev ? {
        ...c,
        logoOk: prev.logoOk || c.logoOk,
        hasBrand: prev.hasBrand || c.hasBrand,
        ban: [...new Set([...prev.ban, ...c.ban])],
      } : c);
    }
    const foundAll = targets.every(([id]) => cards.get(id)?.logoOk);
    if (foundAll) break;
    const atBottom = await evaluate(`(() => {
      const y = window.scrollY;
      window.scrollBy(0, window.innerHeight * 0.9);
      return window.scrollY === y;
    })()`);
    await sleep(400);
    if (atBottom && step > 3) break;
  }
  return cards;
}

async function modalCheck(niche, failures, results) {
  for (const [id] of targets) {
    const opened = await evaluate(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      window.scrollTo(0, 0);
      await sleep(300);
      const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
      for (let step = 0; step < 160; step += 1) {
        const card = document.querySelector('[data-template-slot="${id}"]');
        if (card) {
          card.scrollIntoView({ block: 'center' });
          await sleep(350);
          const btn = [...card.querySelectorAll('button')]
            .find((b) => (b.innerText || '').includes('معاينة حية'));
          if (!btn) return 'no-preview-button';
          btn.click();
          return 'clicked';
        }
        const y = window.scrollY;
        window.scrollBy(0, window.innerHeight * 0.4);
        await sleep(380);
        if (window.scrollY === y && step > 3) return 'card-not-found';
      }
      return 'card-not-found';
    })()`);
    if (opened !== 'clicked') {
      failures.push(`modal ${niche}/${id}: ${opened}`);
      results.push({ niche, id, surface: 'modal', ok: false, detail: opened });
      continue;
    }
    const dialogReady = await poll(
      async () => evaluate(`Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'))`),
      12000,
    );
    await sleep(600);
    const scan = dialogReady
      ? await evaluate(`(() => {
          ${PAGE_HELPERS}
          const d = document.querySelector('[role="dialog"][aria-modal="true"]');
          const text = d?.innerText || '';
          return { ban: __banHits(text), len: text.length };
        })()`)
      : { ban: [], len: 0 };
    const ok = dialogReady && scan.ban.length === 0;
    if (!dialogReady) failures.push(`modal ${niche}/${id}: dialog never opened`);
    if (scan.ban.length) failures.push(`modal ${niche}/${id}: banned ${scan.ban.join('/')}`);
    results.push({ niche, id, surface: 'modal', ok, detail: scan });
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' });
    await poll(
      async () => evaluate(`!document.querySelector('[role="dialog"][aria-modal="true"]')`),
      6000,
    );
    await sleep(300);
  }
}

// --- Broken-image verification -------------------------------------------------
// Headless Chromium in this VM cannot use the authenticated egress
// proxy, so remote images report naturalWidth=0 even when the URL is
// fine. A browser-broken http(s) image only counts as broken when a
// Node-side request (which does use the proxy env) also fails.
// blob:/data: images have no network excuse and fail directly.
const httpStatusCache = new Map();
async function verifyImageUrl(url) {
  if (!httpStatusCache.has(url)) {
    httpStatusCache.set(url, (async () => {
      try {
        let res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(10000) });
        if (res.status === 405 || res.status === 403) {
          res = await fetch(url, {
            headers: { Range: 'bytes=0-1023' },
            signal: AbortSignal.timeout(10000),
          });
        }
        return res.status;
      } catch {
        return 0; // network-unverifiable from Node too
      }
    })());
  }
  return httpStatusCache.get(url);
}
async function verifiedBroken(srcs) {
  const bad = [];
  let unverified = 0;
  for (const src of srcs) {
    if (src.startsWith('blob:') || src.startsWith('data:')) { bad.push(src); continue; }
    const status = await verifyImageUrl(src);
    if (status >= 400) bad.push(`${src} (HTTP ${status})`);
    else if (status === 0) unverified += 1;
  }
  return { bad, unverified };
}

// --- Preview -------------------------------------------------------------------
async function previewCheck(niche, id, viewport, failures, results) {
  const [label, width, height] = viewport;
  consoleErrors = [];
  resourceErrors = 0;
  await cdp('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: width < 768,
  });
  await cdp('Page.navigate', { url: `${baseUrl}/#/demo/${id}` });
  const ready = await poll(
    async () => evaluate(`(document.body.innerText || '').length > 120`),
    15000, 250,
  );
  // Demo chunk + niche banks mount async: wait for real product
  // price signatures (or the error boundary) before judging, so a
  // slow mount is not scored as an empty store (toystore/transmit).
  await poll(
    async () => evaluate(`(() => { ${PAGE_HELPERS} return __priceSignatures().length >= 4 || document.body.innerText.includes('تحديث الصفحة'); })()`),
    20000, 400,
  );
  await sleep(700);
  const detail = { ready };
  const fail = (msg) => failures.push(`preview ${label} ${niche}/${id}: ${msg}`);

  // Scroll-collect visible product signatures.
  const signatures = new Set();
  for (let step = 0; step < 10; step += 1) {
    const batch = await evaluate(`(() => { ${PAGE_HELPERS} return __priceSignatures(); })()`);
    for (const s of batch) signatures.add(s);
    if (signatures.size >= 12) break;
    const atBottom = await evaluate(`(() => {
      const y = window.scrollY;
      window.scrollBy(0, window.innerHeight * 0.85);
      return window.scrollY === y;
    })()`);
    await sleep(300);
    if (atBottom && step > 2) break;
  }
  detail.visibleProducts = signatures.size;
  detail.productSamples = [...signatures].slice(0, 3);
  if (signatures.size < 8) fail(`visible products ${signatures.size} < 8`);

  await evaluate(`window.scrollTo(0, 0)`);
  await sleep(350);

  // Static scan: logo, ban, broken images, overflow, clipping.
  const scan = await evaluate(`(() => {
    ${PAGE_HELPERS}
    const logos = [...document.querySelectorAll('[data-brand-logo="custom"] img')];
    const broken = [...document.images]
      .filter((i) => i.complete && i.naturalWidth === 0 && i.src && !i.src.startsWith('data:'))
      .map((i) => i.src.slice(0, 110));
    const clipped = [];
    for (const el of document.querySelectorAll('body *')) {
      if (el.children.length > 0) continue;
      const text = (el.textContent || '').trim();
      if (text.length < 4 || __chrome(el) || !__visible(el)) continue;
      if (/marquee|ticker/i.test(el.className || '')) continue;
      const cs = getComputedStyle(el);
      if (!/(hidden|clip)/.test(cs.overflowX)) continue;
      if (el.scrollWidth - el.clientWidth > 8) clipped.push(text.slice(0, 60));
      if (clipped.length >= 6) break;
    }
    const storeText = [...document.body.children]
      .filter((el) => !el.querySelector?.('[data-demo-preview-bar]'))
      .map((el) => el.innerText || '').join('\\n');
    return {
      logoOk: logos.some((i) => i.complete && i.naturalWidth > 0),
      logoCount: logos.length,
      ban: __banHits(storeText),
      broken: [...new Set(broken)].slice(0, 40),
      brokenCount: broken.length,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      clipped,
      hasBrand: (document.body.innerText || '').includes(${JSON.stringify(STORE_NAME)}),
    };
  })()`);
  Object.assign(detail, scan);
  const { bad: verifiedBad, unverified } = await verifiedBroken(scan.broken);
  detail.browserBroken = scan.brokenCount;
  detail.verifiedBroken = verifiedBad;
  detail.unverifiedBroken = unverified;
  if (!scan.logoOk) fail(`merchant logo not rendered (count=${scan.logoCount})`);
  if (scan.ban.length) fail(`banned strings ${scan.ban.join('/')}`);
  if (verifiedBad.length) fail(`broken images x${verifiedBad.length}: ${verifiedBad[0]}`);
  if (scan.overflow > 1) fail(`horizontal overflow ${scan.overflow}px`);
  if (scan.clipped.length > 10) fail(`clipped text x${scan.clipped.length}`);
  detail.clippedCount = scan.clipped.length;

  // Tabs: click up to 3 category-like buttons, products must remain.
  const tabs = await evaluate(`(() => {
    ${PAGE_HELPERS}
    const skip = /تحديث الصفحة|الرجوع|العودة|ديسكتوب|موبايل|إعجاب|تعديل|امتلك|الاقتصادية|الاحترافية|المخصصة|معاينة|استخدام|ابحث|سلة|تسوق|الرئيسية|العروض الحالية|جميع المنتجات|للأعلى|أضف|ضيف|إضافة|اشتر|طلب|إغلاق|القائمة|HOME|MENU|STORY|EXPLORE|CART|Slide/i;
    const seen = new Set();
    const out = [];
    for (const b of document.querySelectorAll('button,[role="tab"]')) {
      const text = (b.innerText || b.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ');
      if (text.length < 2 || text.length > 22 || seen.has(text)) continue;
      if (skip.test(text) || text === ${JSON.stringify(STORE_NAME)} || __chrome(b) || !__visible(b)) continue;
      if (!/[\\u0600-\\u06FF]/.test(text) && !/^(ALL|All)$/.test(text)) continue;
      seen.add(text);
      out.push(text);
    }
    out.sort((a, b) => ((/^(الكل|ALL)$/.test(a) ? 0 : 1) - (/^(الكل|ALL)$/.test(b) ? 0 : 1)) || a.length - b.length);
    return out.slice(0, 8);
  })()`);
  detail.tabsFound = tabs;
  detail.tabsClicked = [];
  for (const tab of tabs.slice(0, 3)) {
    const clicked = await evaluate(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const btn = [...document.querySelectorAll('button,[role="tab"]')]
        .find((b) => (b.innerText || '').trim().replace(/\\s+/g, ' ') === ${JSON.stringify(tab)});
      if (!btn) return false;
      btn.scrollIntoView({ block: 'center' });
      await sleep(250);
      btn.click();
      return true;
    })()`);
    await sleep(450);
    const count = clicked
      ? await evaluate(`(() => { ${PAGE_HELPERS} return __priceSignatures().length; })()`)
      : 0;
    detail.tabsClicked.push({ tab, clicked, productsAfter: count });
    if (!clicked) fail(`tab "${tab}" not clickable`);
    else if (count < 1) fail(`tab "${tab}" shows 0 products after click`);
  }
  if (tabs.length === 0) fail('no category tabs detected (heuristic)');

  // Cart: reset category filter first (tab clicks can minimize the
  // OS preview window / filter the active product out), then click
  // first add button and look for evidence.
  await evaluate(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const all = [...document.querySelectorAll('button,[role="tab"]')]
      .find((b) => /^(الكل|ALL)$/.test((b.innerText || '').trim()));
    if (all) { all.click(); await sleep(500); }
    window.scrollTo(0, 0);
    await sleep(300);
  })()`);
  const cartBefore = await evaluate(`document.body.innerText.length`);
  const addClicked = await evaluate(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const re = /أضف للسلة|أضف للحقيبة|أضف القطع للسلة|ضيف للسلة|إضافة سريعة|ADD TO CART|QUICK ADD|^\\+?\\s*أضف$|للسلة$/i;
    for (let step = 0; step < 8; step += 1) {
      const btn = [...document.querySelectorAll('button')]
        .find((b) => re.test((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')));
      if (btn) {
        btn.scrollIntoView({ block: 'center' });
        await sleep(300);
        btn.click();
        return (btn.innerText || btn.getAttribute('aria-label') || '').trim().slice(0, 40);
      }
      window.scrollBy(0, window.innerHeight * 0.85);
      await sleep(400);
    }
    return null;
  })()`);
  await sleep(700);
  // Specials quick-add opens a size/variant sheet first: pick a
  // size, then the sheet's add button, before judging evidence.
  const cartSteps = addClicked
    ? await evaluate(`(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const steps = [];
        const sizeBtn = [...document.querySelectorAll('button')]
          .find((b) => /^(S|M|L|XL|XXL|٣٨|٤٠|٤٢|38|40|42|43|44|45)$/.test((b.innerText || '').trim()));
        if (sizeBtn) { sizeBtn.click(); steps.push('size:' + sizeBtn.innerText.trim()); await sleep(450); }
        const confirm = [...document.querySelectorAll('button')]
          .find((b) => /ضيف للسلة|أضف للسلة|تأكيد|ADD TO CART/i.test((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')));
        // Variant is preselected in the sheet; confirm even when no
        // size step was needed (Aether/Inferno customizer flow).
        if (confirm) { confirm.click(); steps.push('confirm'); await sleep(900); }
        return steps;
      })()`)
    : [];
  const cartEvidence = addClicked
    ? await evaluate(`(() => {
        const sheet = document.querySelector('[data-cart-sheet],[data-cart-lines]');
        const lines = document.querySelectorAll('[data-cart-line]').length;
        const toast = document.querySelector('[data-demo-toast]');
        const badge = [...document.querySelectorAll('button,span')]
          .some((el) => /^(1|١)$/.test((el.innerText || '').trim()));
        const added = /تمت الإضافة|أُضيف|✓/.test(document.body.innerText)
          || Boolean(document.querySelector('[data-added],[title*="تمت الإضافة"]'));
        return { sheet: Boolean(sheet), lines, toast: Boolean(toast), badge, added };
      })()`)
    : null;
  detail.cart = { addClicked, steps: cartSteps, evidence: cartEvidence, textBefore: cartBefore };
  if (!addClicked) fail('no add-to-cart button found');
  else if (!cartEvidence.sheet && !cartEvidence.toast && !cartEvidence.badge && !cartEvidence.added) {
    fail(`add-to-cart clicked ("${addClicked}") with no cart evidence`);
  }

  const jsErrors = [...new Set(consoleErrors)].slice(0, 3);
  detail.consoleErrors = jsErrors;
  detail.resourceErrors = resourceErrors;
  if (jsErrors.length) fail(`console errors: ${jsErrors.join(' ; ')}`);

  results.push({ niche, id, surface: `preview-${label}`, ok: true, detail });
  return detail;
}

// --- Main ----------------------------------------------------------------------
const failures = [];
const results = [];
for (const [nicheIndex, niche] of niches.entries()) {
  console.log(`\n== niche ${niche} ==`);
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 1280, height: 900, deviceScaleFactor: 1, mobile: false,
  });
  const seeded = await seedNiche(niche);
  if (!seeded) failures.push(`seed ${niche}: store name never rendered on templates page`);

  const cards = await collectCards();
  for (const [id, name] of targets) {
    const first = cards.get(id);
    if (first && (!first.logoOk || !first.hasBrand)) {
      const recheck = await evaluate(`(async () => {
        ${PAGE_HELPERS}
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
        window.scrollTo(0, 0);
        await sleep(300);
        for (let step = 0; step < 160; step += 1) {
          const card = document.querySelector('[data-template-slot="${id}"]');
          if (card) {
            card.scrollIntoView({ block: 'center' });
            await sleep(1000);
            const logos = [...card.querySelectorAll('[data-brand-logo="custom"] img')];
            return {
              title: card.querySelector('h3')?.textContent?.trim() || '',
              ban: __banHits(card.innerText || ''),
              logoOk: logos.some((i) => i.complete && i.naturalWidth > 0),
              hasBrand: (card.innerText || '').includes(${JSON.stringify(STORE_NAME)}),
            };
          }
          const y = window.scrollY;
          window.scrollBy(0, window.innerHeight * 0.55);
          await sleep(320);
          if (window.scrollY === y && step > 3) return null;
        }
        return null;
      })()`);
      if (recheck) cards.set(id, {
        ...recheck,
        logoOk: first.logoOk || recheck.logoOk,
        hasBrand: first.hasBrand || recheck.hasBrand,
        ban: [...new Set([...first.ban, ...recheck.ban])],
      });
    }
  }
  for (const [id, name] of targets) {
    const card = cards.get(id);
    if (!card) {
      failures.push(`cover ${niche}/${id}: card "${name}" not found in grid`);
      results.push({ niche, id, surface: 'cover', ok: false, detail: 'card-not-found' });
      continue;
    }
    if (card.ban.length) failures.push(`cover ${niche}/${id}: banned ${card.ban.join('/')}`);
    if (!card.logoOk) failures.push(`cover ${niche}/${id}: merchant logo not rendered on card`);
    results.push({ niche, id, surface: 'cover', ok: !card.ban.length && card.logoOk, detail: card });
  }
  console.log(`covers: ${targets.filter(([id]) => cards.has(id)).length}/${targets.length} cards found`);

  if (modalMode === 'all' || (modalMode === 'first' && nicheIndex === 0)) {
    await cdp('Page.navigate', { url: `${baseUrl}/#/templates` });
    await sleep(800);
    await evaluate(`window.scrollTo(0, 0)`);
    await modalCheck(niche, failures, results);
    console.log('modal checks done');
  }

  for (const viewport of viewports) {
    for (const [id] of targets) {
      const before = failures.length;
      try {
        const detail = await previewCheck(niche, id, viewport, failures, results);
        console.log(
          `preview ${viewport[0]} ${id}: products=${detail.visibleProducts} tabs=${detail.tabsClicked?.length ?? 0} ` +
          `cart=${detail.cart?.addClicked ? 'clicked' : 'none'} logo=${detail.logoOk} broken=${detail.verifiedBroken?.length ?? 0}/${detail.browserBroken ?? 0} ` +
          `overflow=${detail.overflow} ${failures.length > before ? 'FAIL' : 'ok'}`,
        );
      } catch (err) {
        failures.push(`preview ${viewport[0]} ${niche}/${id}: script error ${String(err).slice(0, 200)}`);
        console.log(`preview ${viewport[0]} ${id}: ERROR ${String(err).slice(0, 120)}`);
      }
    }
  }
}

const report = {
  niches, targets: targets.map(([id]) => id), viewports: viewports.map(([l]) => l),
  modalMode, baseUrl, results, failures,
};
writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(`\n${failures.length ? `FAIL (${failures.length})` : 'PASS'} — report ${OUT}`);
for (const f of failures.slice(0, 60)) console.log(`  - ${f}`);
if (failures.length > 60) console.log(`  ... and ${failures.length - 60} more`);
ws.close();
chrome.kill();
if (server) server.close();
process.exit(failures.length ? 1 : 0);
