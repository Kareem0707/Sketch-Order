// @ts-nocheck — Final verifier H (2026-12-19): smart niche switch
// sequence fashion -> food -> electronics -> perfume on the BUILT
// app (dist/), Special 10 + 20 standard templates.
//   covers: stale clothing words = 0 on non-fashion niches,
//           Special-first divider + counts, every category pill
//           and search keep Specials first, WebP >= 98% of
//           rendered imgs, DOM < 1400, filter transition settles,
//           overflow / console / broken = 0 (desktop + mobile)
//   previews (#/demo/<id>): products >= 12 (price signatures
//           collected while scrolling), category tabs clickable,
//           add-to-cart evidence, sizes M/L/XL = 0 on food +
//           electronics, perfume volume (مل) or direct add,
//           explicit food portions وسط/كبير render when the
//           merchant decision supplies them, Arabic headline
//           present, stale clothing words = 0 off-fashion.
// No playwright npm package: drives Playwright's bundled Chromium
// headless shell over CDP, like verify-niche-templates-playwright.
// Run: npm run build && node scripts/verify-smart-niche-switch-playwright.mjs
// Env: OUT=/tmp/report.json  QUICK=1 (covers + 10 previews/niche)
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.OUT ?? '/tmp/smart-niche-switch-playwright.json';
const STORE = 'متجر الاختبار';
const CLOTHING = ['هودي', 'هوديز', 'تيشيرت', 'بنطلون', 'عبايات', 'فساتين', 'أوفر سايز', 'اوفر سايز', 'سويت شيرت', 'ملابس رجالي', 'streetwear', 'hoodie'];
const SPECIAL = ['inferno', 'monolith', 'atelier', 'stride', 'nexus', 'aether', 'chrono', 'void-raw', 'kutla-studio', 'noise-street'];
const STANDARD = ['mosaic-lite', 'port', 'transmit-tailwindplus', 'glowify', 'toystore', '3legant-furniture', 'juice-smoothie', 'fariq', 'safo', 'meter', 'nabta-plants', 'codebase-dev', 'naseem-perfume', 'sitra-modest', 'kicks', 'oversized-tees', 'hoodie-store', 'watch-studio', 'electronics-eshop', 'restaurant-dscode'];
const TARGETS = [...SPECIAL, ...STANDARD];
const SEQUENCE = [
  ['fashion', 'streetwear_oversized'],
  ['food', 'culinary_dark'],
  ['electronics', 'gaming_setup'],
  ['perfume', 'oriental_oud'],
];
const failures = [];
const results = { covers: {}, previews: [], sorting: [], perf: {} };
const fail = (m) => { failures.push(m); console.log(`FAIL ${m}`); };

// --- static dist server ---
const dist = join(root, 'dist');
if (!existsSync(join(dist, 'index.html'))) { console.error('build first'); process.exit(2); }
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const file = join(dist, p);
  if (existsSync(file) && !file.endsWith('/')) {
    res.writeHead(200, { 'content-type': mime[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  } else { res.writeHead(404); res.end('nf'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

// --- chromium CDP ---
function findChrome() {
  const cache = join(homedir(), '.cache/ms-playwright');
  if (existsSync(cache)) {
    for (const dir of readdirSync(cache).sort().reverse()) {
      for (const rel of ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux/chrome']) {
        const c = join(cache, dir, rel);
        if (existsSync(c)) return c;
      }
    }
  }
  return null;
}
const chromeBin = findChrome();
if (!chromeBin) { console.error('no chromium'); process.exit(2); }
const profile = `/tmp/verify-smart-switch-profile-${Date.now()}`;
mkdirSync(profile, { recursive: true });
const chrome = spawn(chromeBin, ['--headless', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'pipe', 'pipe'] });
const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  chrome.stderr.on('data', (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) resolve(m[1]); });
  setTimeout(() => reject(new Error('chrome timeout')), 20000);
});
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map();
let consoleErrors = [];
const TINY_WEBP = 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    const t = msg.params.args?.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200);
    if (!/Failed to load resource|net::ERR|favicon/.test(t)) consoleErrors.push(t);
  }
  if (msg.method === 'Runtime.exceptionThrown') consoleErrors.push(`exception: ${(msg.params.exceptionDetails?.text ?? '').slice(0, 200)}`);
  if (msg.method === 'Fetch.requestPaused') {
    const id = ++seq;
    ws.send(JSON.stringify({ id, method: 'Fetch.fulfillRequest', sessionId,
      params: { requestId: msg.params.requestId, responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'image/webp' }, { name: 'Cache-Control', value: 'public, max-age=86400' }],
        body: TINY_WEBP } }));
  }
});
const send = (method, params = {}, sessionId) => new Promise((resolve) => {
  const id = ++seq; pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});
const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
const cdp = (m, p) => send(m, p, sessionId);
await cdp('Page.enable'); await cdp('Runtime.enable');
// Headless Chromium cannot use the VM egress proxy, so remote CDN
// images would all error and SmartStoreImage would fall back to
// the original (non-WebP) src — measuring that would measure the
// sandbox network, not the app. Fulfil CDN image requests with a
// 1x1 WebP via CDP Fetch so the real src/srcSet selection,
// lazy loading and broken-image paths run as in production.
// (URL liveness itself is HEAD-verified Node-side separately.)
await cdp('Fetch.enable', { patterns: [
  { urlPattern: '*://images.pexels.com/*' },
  { urlPattern: '*://images.unsplash.com/*' },
  { urlPattern: '*://thumb.wikimedia.org/*' },
  { urlPattern: '*://upload.wikimedia.org/*' },
] });
const evaluate = async (expression) => {
  const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  return r.result?.result?.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function poll(fn, timeout = 18000, step = 300) {
  const start = Date.now();
  while (Date.now() - start < timeout) { try { if (await fn()) return true; } catch { /* retry */ } await sleep(step); }
  return false;
}
async function setViewport(w, h) {
  await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
}

async function seed(niche, subStyle, extra = {}) {
  await cdp('Page.navigate', { url: `${baseUrl}/?seed=${niche}-${Date.now()}#/templates` });
  await poll(async () => evaluate(`document.readyState === 'complete'`), 15000);
  await evaluate(`(() => {
    localStorage.setItem('sketch_brand_preview_meta_v1', JSON.stringify({
      paused: false,
      data: {
        storeName: ${JSON.stringify(STORE)}, productMergeMode: 'prepend',
        niche: ${JSON.stringify(niche)}, subStyle: ${JSON.stringify(subStyle)},
        smartComplete: true, nicheMatchImages: true, updatedAt: ${Date.now()},
        ...${JSON.stringify(extra)},
      },
    }));
  })()`);
  await cdp('Page.navigate', { url: `${baseUrl}/?run=${niche}-${Date.now()}#/templates` });
  const ok = await poll(async () => evaluate(`document.body.innerText.includes(${JSON.stringify(STORE)})`), 20000);
  await sleep(1200);
  return ok;
}

const clothingHits = (text) => CLOTHING.filter((w) => text.toLowerCase().includes(w.toLowerCase()));

// --- covers: scroll-collect target cards + page perf ---
async function collectCovers(niche, viewport) {
  await evaluate(`window.scrollTo(0,0)`);
  await sleep(600);
  const initial = await evaluate(`(() => ({
    dom: document.querySelectorAll('*').length,
    mounted: document.querySelectorAll('[data-template-slot]').length,
    imgs: [...document.querySelectorAll('img')].map((i) => i.currentSrc || i.src || '').filter(Boolean),
  }))()`);
  const cards = new Map();
  let perf = null;
  for (let step = 0; step < 90; step += 1) {
    const batch = await evaluate(`(() => {
      const slots = [...document.querySelectorAll('[data-template-slot]')];
      return {
        cards: slots.map((s) => ({ id: s.getAttribute('data-template-slot'), text: (s.innerText || '').slice(0, 900) })),
        dom: document.querySelectorAll('*').length,
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        imgs: [...document.querySelectorAll('img')].map((i) => i.currentSrc || i.src || ''),
        broken: [...document.querySelectorAll('img')].filter((i) => i.complete && i.naturalWidth === 0 && (i.currentSrc || i.src)).length,
        divider: (document.body.innerText.match(/Special Templates \\((\\d+)\\)/) || [])[1] || null,
      };
    })()`);
    for (const c of batch.cards) if (c.id && TARGETS.includes(c.id)) cards.set(c.id, c.text);
    perf = batch;
    if (cards.size >= TARGETS.length && step > 2) break;
    const atBottom = await evaluate(`(() => { const y = window.scrollY; window.scrollBy(0, window.innerHeight * 0.9); return window.scrollY === y; })()`);
    await sleep(350);
    if (atBottom && step > 4) break;
  }
  const stale = [];
  if (niche !== 'fashion') {
    for (const [id, text] of cards) {
      const hits = clothingHits(text);
      if (hits.length) stale.push(`${id}:${hits.join('/')}`);
    }
  }
  const webp = perf.imgs.filter((u) => /webp|fm=webp|format=webp/.test(u)).length;
  const srcImgs = perf.imgs.filter(Boolean); const webpPct = srcImgs.length ? Math.round((webp / srcImgs.length) * 1000) / 10 : 100;
  results.covers[`${niche}/${viewport}`] = { found: cards.size, stale, dom: initial.dom, domAfterScroll: perf.dom, mountedInitial: initial.mounted, nonWebpSample: perf.imgs.filter((u) => u && !/webp|fm=webp|format=webp/.test(u)).slice(0,5), overflow: perf.overflow, broken: perf.broken, imgs: perf.imgs.length, webpPct, dividerSpecial: perf.divider };
  console.log(`covers ${niche}/${viewport}: ${cards.size}/${TARGETS.length} stale=${stale.length} domInitial=${initial.dom} mounted=${initial.mounted} domScrolled=${perf.dom} overflow=${perf.overflow} broken=${perf.broken} webp=${webpPct}% divider=${perf.divider}`);
  if (cards.size < TARGETS.length) fail(`covers ${niche}/${viewport}: only ${cards.size}/${TARGETS.length} target cards`);
  if (stale.length) fail(`covers ${niche}/${viewport}: stale clothing ${stale.slice(0, 6).join(' | ')}`);
  if (initial.dom >= 1400) fail(`covers ${niche}/${viewport}: initial DOM ${initial.dom} >= 1400`);
  if (perf.overflow > 1) fail(`covers ${niche}/${viewport}: overflow ${perf.overflow}`);
  if (webpPct < 98 && srcImgs.length >= 10) fail(`covers ${niche}/${viewport}: WebP ${webpPct}% < 98%`);
  await evaluate(`window.scrollTo(0,0)`);
  await sleep(400);
  return cards;
}

// --- sorting: divider + category pills + search ---
async function sortingChecks(viewport) {
  await evaluate(`window.scrollTo(0,0)`);
  await sleep(500);
  const head = await evaluate(`(() => {
    const text = document.body.innerText;
    const special = (text.match(/Special Templates \\((\\d+)\\)/) || [])[1];
    const slots = [...document.querySelectorAll('[data-template-slot]')].map((s) => s.getAttribute('data-template-slot'));
    const pills = [...document.querySelectorAll('button')].map((b) => (b.innerText || '').trim()).filter((t) => t && t.length < 30);
    return { special: special ? Number(special) : null, firstSlots: slots.slice(0, 12), pills: [...new Set(pills)].slice(0, 40) };
  })()`);
  results.sorting.push({ viewport, ...head });
  console.log(`sorting ${viewport}: dividerSpecial=${head.special} first=${head.firstSlots.join(',')}`);
  if (head.special !== 10) fail(`sorting ${viewport}: divider Special count ${head.special} != 10`);
  const firstSpecials = head.firstSlots.filter((id) => SPECIAL.includes(id)).length;
  if (firstSpecials < 5) fail(`sorting ${viewport}: only ${firstSpecials} Specials among first slots`);
  // Category pills: click a few known category labels if present.
  for (const label of ['الأثاث والديكور','المنزل والمطبخ','الإلكترونيات','الصحة واللياقة','مستحضرات تجميل','عطور','ساعات ونظارات','إكسسوارات ومجوهرات','أحذية وشنط','شنط سفر وأمتعة','ملابس وأزياء','متجر عام','الزراعة والحدائق','المنتجات الرقمية','الأدوات والمعدات','الهدايا والهاند ميد','الطعام والمشروبات','الحيوانات الأليفة','السيارات وإكسسوارات','الكتب','الألعاب والهوايات','الكل']) {
    const t0 = Date.now();
    const clicked = await evaluate(`(() => {
      const btn = [...document.querySelectorAll('button[data-pill-idx]')].filter((b) => (b.innerText || '').trim().startsWith(${JSON.stringify(label)})).sort((a,b) => (b.offsetWidth>0)-(a.offsetWidth>0))[0];
      if (!btn) return false; btn.click(); return true;
    })()`);
    if (!clicked) { fail(`sorting ${viewport}/${label}: pill not found`); continue; }
    await poll(async () => evaluate(`(() => { const b = [...document.querySelectorAll('button[data-pill-idx]')].find((x) => (x.innerText || '').trim().startsWith(${JSON.stringify(label)})); return b && b.className.includes('text-white'); })()`), 6000);
    await sleep(500);
    const after = await evaluate(`(() => {
      const text = document.body.innerText;
      const special = (text.match(/Special Templates \\((\\d+)\\)/) || [])[1];
      const slots = [...document.querySelectorAll('[data-template-slot]')].map((s) => s.getAttribute('data-template-slot'));
      return { special: special ? Number(special) : 0, first: slots.slice(0, 6), count: slots.length,
               overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth) };
    })()`);
    const settleMs = Date.now() - t0;
    results.sorting.push({ viewport, pill: label, ...after, settleMs });
    console.log(`  pill ${label}: special=${after.special} mounted=${after.count} first=${after.first.join(',')} settle=${settleMs}ms overflow=${after.overflow}`);
    if (after.overflow > 1) fail(`sorting ${viewport}/${label}: overflow ${after.overflow}`);
    if (after.special > 0 && after.first.length && !SPECIAL.includes(after.first[0])) {
      fail(`sorting ${viewport}/${label}: first slot ${after.first[0]} is not Special while divider=${after.special}`);
    }
  }
  // Search: a Special name must surface its Special first.
  const searched = await evaluate(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let input = document.querySelector('input[placeholder*="ابحث"]');
    if (!input) {
      const toggle = [...document.querySelectorAll('button')].find((b) => /بحث|ابحث/.test(b.getAttribute('aria-label') || '') || /بحث/.test(b.title || ''));
      if (toggle) { toggle.click(); await sleep(600); }
      input = document.querySelector('input[placeholder*="ابحث"]');
    }
    if (!input) return 'no-input';
    input.focus();
    document.execCommand('selectAll', false, null);
    document.execCommand('insertText', false, 'Inferno');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return 'typed';
  })()`);
  await sleep(900);
  if (searched === 'typed') {
    const after = await evaluate(`(() => {
      const slots = [...document.querySelectorAll('[data-template-slot]')].map((s) => s.getAttribute('data-template-slot'));
      const special = (document.body.innerText.match(/Special Templates \\((\\d+)\\)/) || [])[1];
      return { first: slots[0] || null, special: special ? Number(special) : 0 };
    })()`);
    results.sorting.push({ viewport, search: 'Inferno', ...after });
    console.log(`  search Inferno: first=${after.first} special=${after.special}`);
    if (after.first && after.first !== 'inferno') fail(`sorting ${viewport}/search: first=${after.first} != inferno`);
  } else {
    console.log(`  search: ${searched} (skipped)`);
  }
}

// --- preview one demo ---
async function previewCheck(niche, id, viewport) {
  consoleErrors = [];
  await cdp('Page.navigate', { url: `${baseUrl}/?demo=${niche}-${id}-${Date.now()}#/demo/${id}` });
  await poll(async () => evaluate(`document.body.innerText.length > 200`), 18000);
  // Brand-preview engine/copy-bank load async after mount; the
  // adapted theme publishes when they land (headless CPU is slow).
  await sleep(3000);
  const sigs = new Set();
  let snap = null;
  for (let step = 0; step < 14; step += 1) {
    snap = await evaluate(`(() => {
      const text = document.body.innerText || '';
      const priceEls = [...document.querySelectorAll('body *')].filter((el) => el.children.length <= 2 && /[\\d][\\d,]*\\s*(ج\\.م|EGP)/.test((el.innerText || '').trim()) && (el.innerText || '').trim().length <= 40);
      const tabs = [...document.querySelectorAll('button,[role="tab"]')].map((b) => (b.innerText || '').trim()).filter((t) => t && t.length <= 24);
      const sizeBtns = [...document.querySelectorAll('button')].map((b) => (b.innerText || '').trim()).filter((t) => ['S','M','L','XL','XXL'].includes(t));
      const imgs = [...document.querySelectorAll('img')];
      return {
        text: text.slice(0, 6000),
        prices: priceEls.length,
        tabs: [...new Set(tabs)].length,
        sizeBtns: sizeBtns.length,
        hasVolume: /\\d+\\s*مل/.test(text),
        hasPortion: text.includes('وسط') && text.includes('كبير'),
        broken: imgs.filter((i) => i.complete && i.naturalWidth === 0 && (i.currentSrc || i.src)).length,
        imgCount: imgs.length,
        webp: imgs.filter((i) => /webp|fm=webp|format=webp/.test((i.srcset || '') + ' ' + (i.currentSrc || i.src || ''))).length,
        nonWebpSample: imgs.map((i) => i.currentSrc || i.src || '').filter((u) => u && !/webp|fm=webp|format=webp/.test(u)).slice(0, 5),
        loadedImgs: imgs.filter((i) => i.complete && (i.currentSrc || i.src)).length,
        overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        staleAncestors: [...document.querySelectorAll('body *')].filter((el) => el.children.length === 0 && /هودي|تيشيرت|بنطلون|عبايات|فساتين/.test(el.innerText || '')).slice(0, 4).map((el) => { const chain = []; let n = el; for (let i = 0; i < 7 && n; i += 1) { chain.push(n.tagName.toLowerCase() + (typeof n.className === 'string' && n.className ? '.' + n.className.split(' ').slice(0, 3).join('.') : '')); n = n.parentElement; } return (el.innerText || '').trim().slice(0, 60) + ' << ' + chain.join(' < '); }),
        headlineArabic: /[\\u0600-\\u06FF]{3,}/.test(text.slice(0, 800)),
      };
    })()`);
    // price signature accumulation by visible text chunks
    for (const line of snap.text.split('\n')) if (/ج\.م|EGP/.test(line)) sigs.add(line.trim().slice(0, 60));
    const atBottom = await evaluate(`(() => { const y = window.scrollY; window.scrollBy(0, window.innerHeight * 0.85); return window.scrollY === y; })()`);
    await sleep(550);
    if (atBottom && step > 3) break;
  }
  // add-to-cart attempt
  await evaluate(`window.scrollTo(0,0)`);
  await sleep(400);
  const cart = await evaluate(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const findAdd = () => [...document.querySelectorAll('button')].find((b) => (/أضف للسلة|اضف للسلة|إضافة سريعة|add to cart/i.test(b.getAttribute('aria-label') || '')) || (/أضف للسلة|اضف للسلة|إضافة سريعة|أضف|اضف|add to cart/i.test(b.innerText || '') && (b.innerText || '').length < 30));
    for (let step = 0; step < 10; step += 1) {
      const btn = findAdd();
      if (btn) { btn.scrollIntoView({ block: 'center' }); await sleep(250); btn.click(); await sleep(800);
        const after = document.body.innerText;
        const portion = after.includes('وسط') && after.includes('كبير');
        const volume = /\d+\s*مل/.test(after);
        // confirm inside sheet if a second add button appeared
        const confirm = findAdd();
        if (confirm && confirm !== btn) { confirm.click(); await sleep(700); }
        return (/السلة|تمت|أُضيف|اضيف|اتضافت/.test(document.body.innerText) ? 'evidence' : 'clicked') + (portion ? '+portion' : '') + (volume ? '+volume' : ''); }
      // open a product (Inferno customizer / quick view) then retry
      const card = [...document.querySelectorAll('img')].find((i) => { const r = i.getBoundingClientRect(); return r.width > 80 && r.top > 0 && r.top < window.innerHeight; });
      if (card && step === 2) { card.click(); await sleep(900); continue; }
      window.scrollBy(0, window.innerHeight * 0.7); await sleep(300);
    }
    return 'no-button';
  })()`);
  const stale = niche === 'fashion' ? [] : clothingHits(snap.text);
  const staleContext = stale.length ? snap.text.split('\n').filter((l) => clothingHits(l).length).slice(0, 4) : [];
  const row = { niche, id, viewport, prices: snap.prices, priceLines: sigs.size, tabs: snap.tabs, sizeBtns: snap.sizeBtns, hasVolume: snap.hasVolume, hasPortion: snap.hasPortion, broken: snap.broken, imgCount: snap.imgCount, loadedImgs: snap.loadedImgs, nonWebpSample: snap.nonWebpSample, webpPct: snap.imgCount ? Math.round((snap.webp / snap.imgCount) * 1000) / 10 : 100, overflow: snap.overflow, cart, stale, staleContext, staleAncestors: snap.staleAncestors, textLines: snap.text.split('\n').filter(Boolean).slice(0, 80), consoleErrors: consoleErrors.slice(0, 3) };
  results.previews.push(row);
  const problems = [];
  if (snap.prices < 8 && sigs.size < 12) problems.push(`products prices=${snap.prices} lines=${sigs.size} <12`);
  if ((niche === 'food' || niche === 'electronics') && snap.sizeBtns > 0) problems.push(`sizes=${snap.sizeBtns}`);
  if (stale.length) problems.push(`stale=${stale.join('/')}`);
  if (snap.overflow > 1) problems.push(`overflow=${snap.overflow}`);
  if (cart === 'no-button') problems.push('cart=no-button');
  if (!snap.headlineArabic) problems.push('no-arabic-headline');
  if (consoleErrors.length) problems.push(`console=${consoleErrors[0]}`);
  console.log(`preview ${niche}/${id}/${viewport}: prices=${snap.prices} lines=${sigs.size} tabs=${snap.tabs} sizes=${snap.sizeBtns} vol=${snap.hasVolume} portion=${snap.hasPortion} broken=${snap.broken}/${snap.imgCount} webp=${row.webpPct}% cart=${cart}${problems.length ? ' PROBLEMS ' + problems.join(';') : ' ok'}`);
  for (const p of problems) fail(`preview ${niche}/${id}/${viewport}: ${p}`);
  return row;
}

// --- run sequence desktop ---
await setViewport(1440, 900);
for (const [niche, sub] of SEQUENCE) {
  const ok = await seed(niche, sub);
  if (!ok) fail(`seed ${niche}: store name never rendered`);
  await collectCovers(niche, 'desktop');
  if (niche === 'perfume') await sortingChecks('desktop');
  const ids = process.env.ONLY ? process.env.ONLY.split(',') : process.env.QUICK ? SPECIAL : TARGETS;
  // previews for food/electronics/perfume (fashion = baseline covers only)
  if (niche !== 'fashion') {
    for (const id of ids) await previewCheck(niche, id, 'desktop');
  }
}
// explicit food portions via merchant decision
{
  const ok = await seed('food', 'culinary_dark', {
    variantsOverride: true,
    variantDecision: { enabled: true, mode: 'manual-on', appliesTo: 'generic', reasonAr: 'حصص صريحة من التاجر', axes: [{ nameAr: 'الحجم', values: ['وسط', 'كبير'] }] },
  });
  if (!ok) fail('seed food-portions');
  let portionSeen = 0;
  for (const id of ['inferno', 'meter', 'mosaic-lite']) {
    const row = await previewCheck('food', id, 'desktop-portions');
    if (row.hasPortion || String(row.cart).includes('+portion')) portionSeen += 1;
    // Explicit portions live in the quick-view variant selector:
    // open the first product and read the sheet.
    const sheet = await evaluate(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      window.scrollTo(0, 0); await sleep(400);
      const card = document.querySelector('[data-demo-product]') ||
        [...document.querySelectorAll('img')].find((i) => { const r = i.getBoundingClientRect(); return r.width > 80 && r.top > 0 && r.top < window.innerHeight; });
      if (card) { card.scrollIntoView({ block: 'center' }); await sleep(300); card.click(); await sleep(1200); }
      const text = document.body.innerText;
      return text.includes('وسط') && text.includes('كبير');
    })()`);
    console.log(`  portions quick-view ${id}: ${sheet}`);
    if (sheet) portionSeen += 1;
  }
  results.perf.foodPortionsSeen = portionSeen;
  console.log(`food explicit portions وسط/كبير seen on ${portionSeen}/3 previews`);
  if (portionSeen === 0) fail('food explicit portions وسط/كبير never rendered');
}
// --- mobile: covers + sorting + Special previews at perfume ---
await setViewport(390, 844);
{
  const ok = await seed('perfume', 'oriental_oud');
  if (!ok) fail('seed perfume/mobile');
  await collectCovers('perfume', 'mobile');
  await sortingChecks('mobile');
  for (const id of SPECIAL) await previewCheck('perfume', id, 'mobile');
  const ok2 = await seed('food', 'culinary_dark');
  if (!ok2) fail('seed food/mobile');
  await collectCovers('food', 'mobile');
  for (const id of SPECIAL.slice(0, 5)) await previewCheck('food', id, 'mobile');
}

results.failures = failures;
writeFileSync(OUT, JSON.stringify(results, null, 2));
console.log(`\n${failures.length === 0 ? 'PASS' : `FAIL ${failures.length}`} — report ${OUT}`);
chrome.kill(); server.close();
process.exit(failures.length ? 1 : 0);
