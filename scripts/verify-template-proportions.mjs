// @ts-nocheck
// verify-template-proportions.mjs — template proportion pass (2026-12-23).
//
// Serves the local dist/ build and drives the Playwright Chromium
// headless shell over CDP (same pattern as
// verify-studio-and-layout-sweep.mjs; no playwright npm package is
// installed). Build first: `npx vite build` (or `npm run build`).
// Run: `node scripts/verify-template-proportions.mjs`
//      [--only=slug,slug] [--out=<dir>] [--dist=<dir>]
//   --dist pins a snapshot copy of dist/ (baseline runs stay valid
//   while another worker rebuilds dist/); evidence records the
//   served dist/index.html mtime.
//
// ROUTE CHOICE: /demo/<slug> WITHOUT ?preview=1.
//   /store/<slug> resolves against Supabase first (tenant data; in
//   this sandbox the external tunnel is down, so it is slow and
//   nondeterministic) and only falls back to the template demo on a
//   DB miss. /demo/<slug> renders the same DemoStorefront directly
//   from the catalog, and omitting ?preview=1 keeps preview chrome
//   (toolbar / phone frame / stage trap) off, so the first fold is
//   measured at native viewport size — exactly what a buyer sees.
//
// SLUGS (verified against src/components/studioData.ts catalog ids):
//   10 Specials: monolith, inferno, stride, atelier, aether, nexus,
//     chrono, void-raw, kutla-studio, noise-street (all exist as-is).
//   10 standard/paradigm, with substitutions where the requested
//     name is not a catalog id:
//       nbt    -> kaira-fashion (nbt is a live TENANT slug, not a
//                 template; kaira-fashion is the default studio
//                 template, a representative standard storefront)
//       sitra  -> sitra-modest  (catalog id)
//       denim  -> denim-store   (catalog id)
//       nabta  -> nabta-plants  (catalog id; nabta is the nbt store
//                 brand name, not a template id)
//       kaset, mosaic-lite, port, safo, meter, kicks exist as-is.
//
// VIEWPORTS: 393x852 (mobile), 1440x900 + 1920x1080 (desktop).
// prefers-reduced-motion is emulated so entrance animations settle
// to their final geometry before measuring (font-size/bbox are the
// resting proportions, not a mid-animation frame).
//
// ASSERTIONS per template x viewport:
//   hero h1: a visible, non-empty <h1> whose top is in the first
//     fold; the LARGEST such h1 is the hero h1 (ties: first in DOM).
//     fontSize >= 40 desktop / >= 26 mobile;
//     bbox height >= 40 desktop / >= 28 mobile;
//     bbox width  >= 140 desktop / >= 100 mobile.
//   hero subtitle: first visible <p> (>=10 chars) at/below the h1
//     top, nearest below it, top within 1.05x viewport height;
//     fontSize >= 15 desktop / >= 14 mobile.
//   primary CTA: first prominent visible button/link at/below the
//     h1 top (width >= 80, text >= 2 chars, not position:fixed, not
//     inside header/nav — so a mobile dock or header cart cannot
//     pass vacuously); height >= 44 and top <= 1.05x viewport height.
//   1920 only: inner hero container width <= 1480. Heuristic: walk
//     the h1 ancestor chain; the inner container is the WIDEST
//     ancestor with a computed max-width != none (the outer
//     constraining wrapper, e.g. max-w-7xl); if no ancestor is
//     max-width-constrained, fall back to the widest non-full-bleed
//     ancestor (width < viewport - 8); if every ancestor is
//     full-bleed, the container width is the viewport width (text
//     stretched edge to edge = proportion failure). The full
//     ancestor chain is recorded in the JSON evidence.
//   0 horizontal document overflow (>1px fails).
//   0 broken LOCAL images (src on the local server, complete with
//     naturalWidth 0). External broken images are counted separately.
//   0 pageerrors / local console errors / local network errors.
//     External failures (pexels, Google Fonts, Supabase, Turnstile —
//     ERR_TUNNEL_CONNECTION_FAILED in this sandbox) are categorized
//     as EXTERNAL and never fail the run.
//
// COVERS: / and /templates at 1440x900 + 393x852 — flagship
//   (Special) cards present (>= 3 distinct Special slugs/names
//   referenced in the DOM after scrolling to trigger lazy covers)
//   and 0 horizontal overflow (+ same error/image rules).
//
// OUTPUT: measured table on stdout
//   Template | H1 1920 | H1 393 | Subtitle | CTA fold | Overflow | Status
//   (H1 = fontSize/bbox WxH; Subtitle = fontSize 1920/393;
//    CTA fold = in-fold+height verdict per 393/1440/1920;
//    Overflow = worst px across viewports)
//   plus JSON + markdown evidence in
//   ~/workspace/sketch-order-proportions-2026-12-23/
//   (override with --out=<dir>). Exit 1 iff any assertion fails.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/); return m ? [m[1], m[2] ?? '1'] : [a, '1'];
}));
const outDir = resolve(args.out ?? new URL('../../sketch-order-proportions-2026-12-23', import.meta.url).pathname);

const SPECIALS = ['monolith', 'inferno', 'stride', 'atelier', 'aether', 'nexus', 'chrono', 'void-raw', 'kutla-studio', 'noise-street'];
const STANDARD = [
  ['kaira-fashion', 'sub for nbt (tenant slug, not a template)'],
  ['sitra-modest', 'sub for sitra'],
  ['kaset', null],
  ['denim-store', 'sub for denim'],
  ['mosaic-lite', null],
  ['port', null],
  ['safo', null],
  ['meter', null],
  ['kicks', null],
  ['nabta-plants', 'sub for nabta'],
];
let TEMPLATES = [
  ...SPECIALS.map((slug) => ({ slug, group: 'special', note: null })),
  ...STANDARD.map(([slug, note]) => ({ slug, group: 'standard', note })),
];
if (args.only) {
  const only = new Set(args.only.split(',').map((s) => s.trim()));
  TEMPLATES = TEMPLATES.filter((t) => only.has(t.slug));
  if (!TEMPLATES.length) { console.error(`--only matched no templates: ${args.only}`); process.exit(2); }
}
const VIEWPORTS = [
  { name: '393', width: 393, height: 852, mobile: true },
  { name: '1440', width: 1440, height: 900, mobile: false },
  { name: '1920', width: 1920, height: 1080, mobile: false },
];

// ---- serve dist (same pattern as verify-studio-and-layout-sweep) ----
const dist = args.dist ? resolve(args.dist) : new URL('../dist', import.meta.url).pathname;
if (!existsSync(join(dist, 'index.html'))) {
  console.error('dist/index.html missing — build first: npx vite build');
  process.exit(2);
}
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain', '.xml': 'application/xml' };
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = join(dist, p);
  if (!existsSync(f) || !statSync(f).isFile()) {
    if (extname(p)) { res.writeHead(404); res.end(); return; }
    f = join(dist, 'index.html');
  }
  try {
    const body = readFileSync(f);
    res.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(503); res.end(); } // dist rebuilt mid-run: never crash the harness
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// ---- launch Playwright chromium headless shell over CDP ----
let bin;
for (const d of readdirSync(join(homedir(), '.cache/ms-playwright')).sort().reverse()) {
  const c = join(homedir(), '.cache/ms-playwright', d, 'chrome-headless-shell-linux64/chrome-headless-shell');
  if (existsSync(c)) { bin = c; break; }
}
if (!bin) { console.error('Playwright chromium headless shell not found in ~/.cache/ms-playwright'); process.exit(2); }
const profile = join(tmpdir(), `proportions-profile-${Date.now()}`);
mkdirSync(profile, { recursive: true });
const chrome = spawn(bin, ['--headless', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'pipe', 'pipe'] });
const wsUrl = await new Promise((res, rej) => {
  let b = '';
  chrome.stderr.on('data', (d) => { b += d; const m = b.match(/DevTools listening on (ws:\/\/\S+)/); if (m) res(m[1]); });
  setTimeout(() => rej(new Error('chromium start timeout: ' + b.slice(0, 400))), 20000);
});
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pend = new Map();
let bucket = null;
const newBucket = () => ({ pageErrors: [], consoleErrors: [], localNet: [], external: new Map() });
const bumpExternal = (url) => {
  let host = 'external';
  try { host = new URL(url).host; } catch {}
  bucket.external.set(host, (bucket.external.get(host) ?? 0) + 1);
};
const EXTERNAL_RE = /ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_CONNECTION|Failed to load resource|net::ERR_|supabase|turnstile|challenges\.cloudflare|fonts\.googleapis|fonts\.gstatic|pexels/i;
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (!bucket || !m.method) return;
  if (m.method === 'Runtime.exceptionThrown') {
    bucket.pageErrors.push(String(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text ?? 'exception').slice(0, 200));
  } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    const text = (m.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 240);
    if (EXTERNAL_RE.test(text)) bumpExternal(text.match(/https?:\/\/[^\s'")]+/)?.[0] ?? '');
    else bucket.consoleErrors.push(text);
  } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
    const e = m.params.entry;
    if (e.url && !e.url.startsWith(base)) bumpExternal(e.url);
    else if (EXTERNAL_RE.test(e.text ?? '')) bumpExternal(e.url ?? '');
    else bucket.localNet.push(`${e.source}: ${e.text} ${e.url ?? ''}`.slice(0, 240));
  } else if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
    const url = m.params.response.url;
    if (url.startsWith(base)) bucket.localNet.push(`HTTP ${m.params.response.status} ${url}`);
    else bumpExternal(url);
  }
});
const send = (method, params = {}, sessionId) => new Promise((r) => {
  const id = ++seq; pend.set(id, r);
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});
const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
const cdp = (m, p) => send(m, p, sessionId);
await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Network.enable');
await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
const ev = async (e) => {
  const r = await cdp('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error('evaluate: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  return r.result?.result?.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(expr, timeout = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try { if (await ev(expr)) return true; } catch {}
    await sleep(300);
  }
  return false;
}

// ---- in-page hero probe ----
const PROBE = (baseUrl) => `(() => {
  const vw = innerWidth, vh = innerHeight;
  const vis = (el) => {
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05;
  };
  const info = (el) => {
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    return {
      tag: el.tagName.toLowerCase(),
      text: (el.innerText || el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 90),
      fontSize: Math.round(parseFloat(cs.fontSize) * 10) / 10,
      fontWeight: cs.fontWeight,
      rect: { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height), bottom: Math.round(r.bottom) },
    };
  };
  // Hero h1: visible non-empty h1s with top in first fold; largest wins.
  const h1s = [...document.querySelectorAll('h1')].filter((el) => vis(el) && (el.innerText || '').trim());
  const h1Fold = h1s.filter((el) => { const r = el.getBoundingClientRect(); return r.top < vh && r.bottom > 0; });
  const h1El = h1Fold.slice().sort((a, b) =>
    parseFloat(getComputedStyle(b).fontSize) - parseFloat(getComputedStyle(a).fontSize))[0] ?? null;
  const h1 = h1El ? info(h1El) : null;
  // Diagnostic: largest heading of any level in the fold. When a
  // template has NO hero h1 (itself a failure), subtitle/CTA are
  // anchored to this heading so header chrome (announcement bar,
  // cart button) is not mistaken for hero copy.
  const headings = [...document.querySelectorAll('h1,h2')].filter((el) => vis(el) && (el.innerText || '').trim()
    && el.getBoundingClientRect().top < vh);
  const largestHeading = headings.length ? info(headings.slice().sort((a, b) =>
    parseFloat(getComputedStyle(b).fontSize) - parseFloat(getComputedStyle(a).fontSize))[0]) : null;
  const h1Top = h1 ? h1.rect.top : (largestHeading ? largestHeading.rect.top : 0);
  // Subtitle: nearest visible p (>=10 chars) at/below h1 top, in/near fold.
  const subs = [...document.querySelectorAll('p')]
    .filter((el) => vis(el) && (el.innerText || '').trim().length >= 10 && !el.closest('header, nav, footer'))
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.top >= h1Top - 4 && r.top <= vh * 1.05)
    .sort((a, b) => a.r.top - b.r.top);
  const subtitle = subs.length ? info(subs[0].el) : null;
  // CTA: first prominent button/link at/below h1 top; no fixed dock,
  // no header/nav chrome.
  const ctas = [...document.querySelectorAll('a, button')]
    .filter((el) => vis(el) && (el.innerText || '').trim().length >= 2
      && !el.closest('header, nav') && getComputedStyle(el).position !== 'fixed'
      && !/سلة|cart|بحث|search|القائمة|menu/i.test((el.innerText || '') + ' ' + (el.getAttribute('aria-label') || '')))
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.width >= 80 && r.height >= 20 && r.top >= h1Top - 4 && r.top <= vh * 1.6)
    .sort((a, b) => (a.r.top - b.r.top) || (b.r.width - a.r.width));
  const cta = ctas.length ? { ...info(ctas[0].el), href: ctas[0].el.getAttribute('href') } : null;
  const ctaCandidates = ctas.slice(0, 4).map(({ el }) => info(el));
  // Inner hero container heuristic (see header): widest max-width
  // ancestor, else widest non-full-bleed ancestor, else viewport.
  let container = null; const chain = [];
  if (h1El) {
    let el = h1El.parentElement;
    while (el && el !== document.body) {
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      chain.push({ tag: el.tagName.toLowerCase(), cls: (el.className.baseVal ?? el.className ?? '').toString().slice(0, 70),
        width: Math.round(r.width), maxWidth: cs.maxWidth });
      el = el.parentElement;
    }
    const constrained = chain.filter((c) => c.maxWidth && c.maxWidth !== 'none' && c.width > 0);
    if (constrained.length) {
      const widest = constrained.reduce((a, b) => (b.width > a.width ? b : a));
      container = { width: widest.width, via: 'widest max-width ancestor', maxWidth: widest.maxWidth, cls: widest.cls };
    } else {
      const nonFull = chain.filter((c) => c.width > 0 && c.width < vw - 8);
      if (nonFull.length) {
        const widest = nonFull.reduce((a, b) => (b.width > a.width ? b : a));
        container = { width: widest.width, via: 'widest non-full-bleed ancestor (no max-width ancestor)', cls: widest.cls };
      } else container = { width: vw, via: 'all ancestors full-bleed', cls: null };
    }
  }
  const brokenLocal = [...document.images]
    .filter((i) => i.complete && i.naturalWidth === 0 && i.src.startsWith(${JSON.stringify(baseUrl)}))
    .map((i) => i.src);
  const brokenExternal = [...document.images]
    .filter((i) => i.complete && i.naturalWidth === 0 && i.src && !i.src.startsWith(${JSON.stringify(baseUrl)}) && !i.src.startsWith('data:')).length;
  return {
    vw, vh, h1, h1Candidates: h1Fold.map(info), largestHeading, subtitle, cta, ctaCandidates,
    container, ancestorChain: chain,
    overflow: Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth ?? 0) - vw,
    brokenLocal, brokenExternal,
    textLen: document.body.innerText.trim().length,
    notFound: /غير موجود|not found/i.test(document.body.innerText.slice(0, 600)),
  };
})()`;

const COVER_PROBE = (baseUrl, specials) => `(() => {
  const html = document.documentElement.innerHTML;
  const text = document.body.innerText;
  const names = { monolith:'Monolith', inferno:'Inferno', stride:'Stride', atelier:'Atelier', aether:'Aether', nexus:'Nexus', chrono:'Chrono', 'void-raw':'Void', 'kutla-studio':'Kutla', 'noise-street':'Noise' };
  const signals = {};
  const found = ${JSON.stringify(specials)}.filter((s) => {
    const sig = [];
    if (html.includes('/demo/' + s)) sig.push('demo-href');
    if (html.includes('data-paradigm-cover="' + s + '"')) sig.push('paradigm-cover');
    if (html.includes('data-template-id="' + s + '"')) sig.push('template-id');
    if (new RegExp('\\\\b' + names[s] + '\\\\b').test(text)) sig.push('name-text');
    if (html.includes(s)) sig.push('slug-in-dom');
    signals[s] = sig;
    return sig.length > 0;
  });
  const brokenLocal = [...document.images]
    .filter((i) => i.complete && i.naturalWidth === 0 && i.src.startsWith(${JSON.stringify(baseUrl)}))
    .map((i) => i.src);
  const brokenExternal = [...document.images]
    .filter((i) => i.complete && i.naturalWidth === 0 && i.src && !i.src.startsWith(${JSON.stringify(baseUrl)}) && !i.src.startsWith('data:')).length;
  return {
    flagshipFound: found, flagshipSignals: signals,
    textSample: text.trim().replace(/\\s+/g, ' ').slice(0, 300),
    hrefSample: [...document.querySelectorAll('a[href]')].slice(0, 12).map((a) => a.getAttribute('href')),
    overflow: Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth ?? 0) - innerWidth,
    brokenLocal, brokenExternal, textLen: text.trim().length,
  };
})()`;

async function navigate(path, vp, waitExpr) {
  bucket = newBucket();
  await cdp('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
  const seed = `try{localStorage.setItem('sketch-inline-hint','seen')}catch(e){}`;
  const { result: { identifier } } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: seed });
  try {
    await cdp('Page.navigate', { url: base + path });
    const ready = await waitFor(waitExpr);
    await sleep(1100); // settle entrance animations / lazy hero media
    return ready;
  } finally {
    await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier }).catch(() => {});
  }
}
const bucketSummary = () => ({
  pageErrors: bucket.pageErrors, consoleErrors: bucket.consoleErrors, localNet: bucket.localNet,
  external: Object.fromEntries(bucket.external),
  externalTotal: [...bucket.external.values()].reduce((a, b) => a + b, 0),
});

const results = [];
let failures = 0;

for (const t of (args['covers-only'] ? [] : TEMPLATES)) {
  const perVp = {};
  for (const vp of VIEWPORTS) {
    const path = `/demo/${t.slug}`;
    const fails = [];
    let probe = null; let ready = false; let errors = null;
    try {
      ready = await navigate(path, vp,
        `document.body && document.body.innerText.trim().length > 80`);
      // Give a late hero h1 a short extra window; a rendered page
      // with no h1 is a finding, not a reason to burn the timeout.
      const h1Ready = await waitFor(
        `[...document.querySelectorAll('h1')].some((el)=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&(el.innerText||'').trim()&&r.top<innerHeight})`, 4000);
      ready = ready && h1Ready;
      probe = await ev(PROBE(base));
      errors = bucketSummary();
    } catch (err) {
      fails.push(`harness: ${String(err).slice(0, 200)}`);
    } finally { bucket = null; }
    const min = vp.mobile
      ? { font: 26, h: 28, w: 100, sub: 14 }
      : { font: 40, h: 40, w: 140, sub: 15 };
    if (probe) {
      if (!ready) fails.push('no visible first-fold h1 rendered in time');
      if (probe.notFound) fails.push('demo route rendered not-found state');
      if (!probe.h1) fails.push('no visible non-empty h1 in first fold');
      else {
        if (probe.h1.fontSize < min.font) fails.push(`h1 fontSize ${probe.h1.fontSize} < ${min.font}`);
        if (probe.h1.rect.height < min.h) fails.push(`h1 bbox height ${probe.h1.rect.height} < ${min.h}`);
        if (probe.h1.rect.width < min.w) fails.push(`h1 bbox width ${probe.h1.rect.width} < ${min.w}`);
      }
      if (!probe.subtitle) fails.push('no hero subtitle <p> near h1');
      else if (probe.subtitle.fontSize < min.sub) fails.push(`subtitle fontSize ${probe.subtitle.fontSize} < ${min.sub}`);
      if (!probe.cta) fails.push('no prominent CTA button/link near hero');
      else {
        if (probe.cta.rect.height < 44) fails.push(`CTA height ${probe.cta.rect.height} < 44 ("${probe.cta.text}")`);
        if (probe.cta.rect.top > 1.05 * vp.height) fails.push(`CTA top ${probe.cta.rect.top} > 1.05x${vp.height} ("${probe.cta.text}")`);
      }
      if (vp.width === 1920) {
        if (!probe.container) fails.push('no hero container measured');
        else if (probe.container.width > 1480) fails.push(`inner hero container ${probe.container.width} > 1480 (${probe.container.via})`);
      }
      if (probe.overflow > 1) fails.push(`horizontal overflow ${probe.overflow}px`);
      if (probe.brokenLocal.length) fails.push(`broken local images: ${probe.brokenLocal.slice(0, 3).join(', ')}`);
      if (errors.pageErrors.length) fails.push(`pageerrors: ${errors.pageErrors.slice(0, 2).join(' | ')}`);
      if (errors.consoleErrors.length) fails.push(`console errors: ${errors.consoleErrors.slice(0, 2).join(' | ')}`);
      if (errors.localNet.length) fails.push(`local network errors: ${errors.localNet.slice(0, 2).join(' | ')}`);
    }
    if (fails.length) failures++;
    perVp[vp.name] = { viewport: `${vp.width}x${vp.height}`, path, ready, probe, errors, fails, ok: !fails.length };
    console.log(`${fails.length ? 'FAIL' : 'PASS'}  ${t.slug} @${vp.width}  h1=${probe?.h1 ? `${probe.h1.fontSize}px ${probe.h1.rect.width}x${probe.h1.rect.height}` : 'none'} sub=${probe?.subtitle?.fontSize ?? 'none'} cta=${probe?.cta ? `top${probe.cta.rect.top} h${probe.cta.rect.height}` : 'none'} overflow=${probe?.overflow ?? '?'}${fails.length ? '  :: ' + fails.join('; ') : ''}`);
  }
  results.push({ ...t, viewports: perVp, ok: Object.values(perVp).every((v) => v.ok) });
}

// ---- covers: / and /templates ----
const covers = [];
for (const path of ['/', '/templates']) {
  for (const vp of [VIEWPORTS[1], VIEWPORTS[0]]) { // 1440, 393
    const fails = []; let probe = null; let errors = null;
    try {
      const ready = await navigate(path, vp, `document.body && document.body.innerText.trim().length > 100`);
      if (!ready) fails.push('page did not render text in time');
      // Scroll through to trigger lazy flagship covers, then back to top.
      await ev(`(async () => {
        // Scroll window AND any inner scroll container (templates
        // page may virtualize inside one) to trigger lazy covers.
        const scrollers = [document.scrollingElement,
          ...[...document.querySelectorAll('body *')].filter((el) =>
            el.scrollHeight > el.clientHeight + 400 && /auto|scroll/.test(getComputedStyle(el).overflowY))];
        for (const sc of scrollers) {
          const h = sc.scrollHeight; let steps = 0;
          for (let y = 0; y < h && steps < 36; y += innerHeight * 0.9, steps++) {
            sc.scrollTop = y; await new Promise((r) => setTimeout(r, 70));
          }
          sc.scrollTop = 0;
        }
        scrollTo(0, 0); return scrollers.length; })()`);
      await sleep(700);
      probe = await ev(COVER_PROBE(base, SPECIALS));
      errors = bucketSummary();
    } catch (err) {
      fails.push(`harness: ${String(err).slice(0, 200)}`);
    } finally { bucket = null; }
    if (probe) {
      if (probe.flagshipFound.length < 3) fails.push(`flagship cards: only ${probe.flagshipFound.length} Special slugs/names found (${probe.flagshipFound.join(',') || 'none'})`);
      if (probe.overflow > 1) fails.push(`horizontal overflow ${probe.overflow}px`);
      if (probe.brokenLocal.length) fails.push(`broken local images: ${probe.brokenLocal.slice(0, 3).join(', ')}`);
      if (errors.pageErrors.length) fails.push(`pageerrors: ${errors.pageErrors.slice(0, 2).join(' | ')}`);
      if (errors.consoleErrors.length) fails.push(`console errors: ${errors.consoleErrors.slice(0, 2).join(' | ')}`);
      if (errors.localNet.length) fails.push(`local network errors: ${errors.localNet.slice(0, 2).join(' | ')}`);
    }
    if (fails.length) failures++;
    covers.push({ path, viewport: `${vp.width}x${vp.height}`, probe, errors, fails, ok: !fails.length });
    console.log(`${fails.length ? 'FAIL' : 'PASS'}  covers ${path} @${vp.width}  flagship=${probe?.flagshipFound.length ?? '?'} (${probe?.flagshipFound.join(',') ?? ''}) overflow=${probe?.overflow ?? '?'}${fails.length ? '  :: ' + fails.join('; ') : ''}`);
  }
}

// ---- measured table ----
const fmtH1 = (v) => v?.probe?.h1 ? `${v.probe.h1.fontSize}px ${v.probe.h1.rect.width}x${v.probe.h1.rect.height}` : 'NONE';
const ctaFold = (r) => VIEWPORTS.map((vp) => {
  const v = r.viewports[vp.name]; const c = v?.probe?.cta;
  if (!c) return `${vp.name}:none`;
  const ok = c.rect.height >= 44 && c.rect.top <= 1.05 * vp.height;
  return `${vp.name}:${ok ? 'in' : 'OUT'}(t${c.rect.top},h${c.rect.height})`;
}).join(' ');
const tableRows = results.map((r) => {
  const failCount = Object.values(r.viewports).reduce((n, v) => n + v.fails.length, 0);
  return {
    template: r.slug + (r.note ? ` (${r.note})` : ''),
    h1_1920: fmtH1(r.viewports['1920']),
    h1_393: fmtH1(r.viewports['393']),
    subtitle: `${r.viewports['1920']?.probe?.subtitle?.fontSize ?? 'none'}/${r.viewports['393']?.probe?.subtitle?.fontSize ?? 'none'}px`,
    ctaFold: ctaFold(r),
    overflow: `${Math.max(...Object.values(r.viewports).map((v) => v.probe?.overflow ?? 0))}px`,
    status: r.ok ? 'PASS' : `FAIL (${failCount})`,
  };
});
const header = ['Template', 'H1 1920', 'H1 393', 'Subtitle', 'CTA fold', 'Overflow', 'Status'];
const cells = tableRows.map((r) => [r.template, r.h1_1920, r.h1_393, r.subtitle, r.ctaFold, r.overflow, r.status]);
const widths = header.map((h, i) => Math.max(h.length, ...cells.map((c) => c[i].length)));
const line = (c) => c.map((x, i) => x.padEnd(widths[i])).join(' | ');
const table = [line(header), widths.map((w) => '-'.repeat(w)).join('-|-'), ...cells.map(line)].join('\n');
console.log('\n=== verify-template-proportions ===');
console.log('(H1 = fontSize bbox WxH; Subtitle = fontSize 1920/393; CTA fold = verdict(top,height) per viewport; Overflow = worst px)');
console.log(table);
for (const c of covers) console.log(`covers ${c.path} @${c.viewport}: ${c.ok ? 'PASS' : 'FAIL ' + c.fails.join('; ')} flagship=${c.probe?.flagshipFound.join(',')}`);
const totalCases = results.length * VIEWPORTS.length + covers.length;
console.log(`\n${totalCases - failures}/${totalCases} cases passed, ${failures} failed`);

// ---- JSON + markdown evidence ----
mkdirSync(outDir, { recursive: true });
const evidence = {
  generatedAt: new Date().toISOString(),
  distServed: dist,
  distIndexMtime: statSync(join(dist, 'index.html')).mtime.toISOString(),
  route: '/demo/<slug> (no ?preview=1; /store/<slug> is Supabase-first, nondeterministic headless)',
  viewports: VIEWPORTS.map((v) => `${v.width}x${v.height}`),
  reducedMotionEmulated: true,
  thresholds: {
    h1FontSize: { desktop: 40, mobile: 26 }, h1BboxHeight: { desktop: 40, mobile: 28 },
    h1BboxWidth: { desktop: 140, mobile: 100 }, subtitleFontSize: { desktop: 15, mobile: 14 },
    ctaHeight: 44, ctaTopMaxRatio: 1.05, container1920Max: 1480, overflowMaxPx: 1,
  },
  templates: results, covers,
  summary: { cases: totalCases, failedCases: failures },
};
writeFileSync(join(outDir, 'proportions.json'), JSON.stringify(evidence, null, 2));
const md = [
  '# Template proportions evidence', '',
  `Generated: ${evidence.generatedAt}`, `Route: ${evidence.route}`,
  `Viewports: ${evidence.viewports.join(', ')} (prefers-reduced-motion emulated)`, '',
  '| ' + header.join(' | ') + ' |',
  '| ' + header.map(() => '---').join(' | ') + ' |',
  ...cells.map((c) => '| ' + c.join(' | ') + ' |'),
  '', '## Covers', '',
  ...covers.map((c) => `- ${c.path} @${c.viewport}: ${c.ok ? 'PASS' : 'FAIL — ' + c.fails.join('; ')}; flagship=${c.probe?.flagshipFound.join(',')}; overflow=${c.probe?.overflow}px`),
  '', '## Failures by case', '',
  ...results.flatMap((r) => Object.entries(r.viewports)
    .filter(([, v]) => v.fails.length)
    .map(([name, v]) => `- ${r.slug} @${name}: ${v.fails.join('; ')}`)),
  '',
].join('\n');
writeFileSync(join(outDir, 'proportions.md'), md);
console.log(`evidence: ${join(outDir, 'proportions.json')}`);
console.log(`evidence: ${join(outDir, 'proportions.md')}`);

chrome.kill();
server.close();
process.exit(failures ? 1 : 0);
