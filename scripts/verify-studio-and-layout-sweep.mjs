// @ts-nocheck
// verify-studio-and-layout-sweep.mjs — Studio + layout sweep (2026-12-23).
//
// Serves the local dist/ build and drives the Playwright Chromium
// headless shell over CDP (same pattern as verify-preview-
// interactivity.mjs; no playwright npm package is installed).
// Build first: `npx vite build` (or `npm run build`).
//
// SUBSET MATRIX (stated, not exhaustive):
//   Platform routes /, /templates, /partner, /track, /secret-admin
//     at 360 / 768 / 1280 (ar, light), plus samples: / 393 dark+en,
//     /templates 1440 dark, /partner 393 en, /track 1440 ar.
//   /studio (Monolith seeded via draft templateId) at
//     360 / 393 / 768 / 1280 / 1440 (ar, light), plus 393 dark,
//     1280 en. Asserts: top bar single-line, fixed bar inside the
//     preview-stage trap rect, ? help modal opens inside viewport,
//     0 clipped tooltip/dialog/popover after help hover+click.
//   Special previews /demo/<id>?preview=1 for monolith, void-raw,
//     kutla-studio, noise-street, inferno, stride at 393 (native
//     mobile stage) AND 1280 with the موبايل toggle (phone frame):
//     every visible position:fixed element must sit inside a
//     [data-preview-stage-trap] rect (platform scrollbar + modal
//     backdrops allowlisted); templates with a mobile dock/bar must
//     show >=1 fixed element inside the trap (Inferno has none —
//     sticky header only — so it asserts trap + no escape).
//   /portal/nbt and /store/nbt at 393 / 1280: render + no overflow;
//     /store/nbt must have NO preview trap (live store fixed bars
//     keep viewport behaviour). Both depend on Supabase: when the
//     external tunnel is down they render their not-found state —
//     that is reported as EXTERNAL, not a layout failure.
//
// Every case also asserts: 0 horizontal document overflow, 0
// pageerrors, 0 local console/network errors, 0 broken LOCAL
// images. External resource failures (images.pexels.com,
// fonts.googleapis.com, Supabase — ERR_TUNNEL_CONNECTION_FAILED in
// this sandbox) are counted separately as EXTERNAL and never fail
// the sweep. Exit code 1 iff any assertion fails; prints a table.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { spawn } from 'node:child_process';

const dist = new URL('../dist', import.meta.url).pathname;
if (!existsSync(join(dist, 'index.html'))) {
  console.error('dist/index.html missing — build first: npx vite build');
  process.exit(2);
}
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain', '.xml': 'application/xml' };
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = join(dist, p);
  if (!existsSync(f) || !statSync(f).isFile()) {
    // SPA fallback for extensionless routes; missing assets 404 so
    // broken local resources are detectable.
    if (extname(p)) { res.writeHead(404); res.end(); return; }
    f = join(dist, 'index.html');
  }
  res.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream' });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

let bin;
for (const d of readdirSync(join(homedir(), '.cache/ms-playwright')).sort().reverse()) {
  const c = join(homedir(), '.cache/ms-playwright', d, 'chrome-headless-shell-linux64/chrome-headless-shell');
  if (existsSync(c)) { bin = c; break; }
}
if (!bin) { console.error('Playwright chromium headless shell not found in ~/.cache/ms-playwright'); process.exit(2); }
const profile = join(tmpdir(), `sweep-profile-${Date.now()}`);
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
// Per-case error buckets, reset before each navigation.
let bucket = null;
const newBucket = () => ({ pageErrors: [], consoleErrors: [], localNet: [], external: new Map() });
const bumpExternal = (url) => {
  let host = 'external';
  try { host = new URL(url).host; } catch {}
  bucket.external.set(host, (bucket.external.get(host) ?? 0) + 1);
};
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (!bucket || !m.method) return;
  if (m.method === 'Runtime.exceptionThrown') {
    bucket.pageErrors.push(String(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text ?? 'exception').slice(0, 200));
  } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    const text = (m.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 240);
    if (/ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|Failed to load resource|net::ERR_/.test(text)) bumpExternal(text.match(/https?:\/\/[^\s'")]+/)?.[0] ?? '');
    else bucket.consoleErrors.push(text);
  } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
    const e = m.params.entry;
    if (e.url && !e.url.startsWith(base)) bumpExternal(e.url);
    else if (/ERR_TUNNEL|net::ERR_/.test(e.text ?? '')) bumpExternal(e.url ?? '');
    else bucket.localNet.push(`${e.source}: ${e.text} ${e.url ?? ''}`.slice(0, 240));
  } else if (m.method === 'Network.loadingFailed') {
    const url = m.params.requestId ? '' : '';
    if (/ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|ERR_INTERNET|ERR_CONNECTION/.test(m.params.errorText ?? '')) bumpExternal(url);
    // Local failures surface via Log entries with URLs; loadingFailed
    // alone has no URL here, so it is not double-counted.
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
const ev = async (e) => {
  const r = await cdp('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error('evaluate: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  return r.result?.result?.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(expr, timeout = 12000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try { if (await ev(expr)) return true; } catch {}
    await sleep(300);
  }
  return false;
}

const rows = [];
let failures = 0;
function record(caseName, ok, notes) {
  rows.push({ caseName, ok, notes });
  if (!ok) failures++;
}

// Generic per-page probe: overflow, broken local images, fixed escapes.
const PROBE = (baseUrl) => `(() => {
  const traps = [...document.querySelectorAll('[data-preview-stage-trap]')].map((el) => {
    const r = el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
  });
  const inside = (r) => traps.some((t) => r.left >= t.l - 2 && r.top >= t.t - 2 && r.right <= t.r + 2 && r.bottom <= t.b + 2);
  const fixed = [...document.querySelectorAll('body *')]
    .filter((el) => getComputedStyle(el).position === 'fixed')
    .map((el) => {
      const r = el.getBoundingClientRect();
      return {
        cls: (el.className.baseVal ?? el.className ?? '').toString().slice(0, 50),
        text: (el.innerText || '').trim().slice(0, 30),
        rect: [r.left, r.top, r.right, r.bottom].map(Math.round),
        vis: r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight,
        inTrap: !!el.closest('[data-preview-stage-trap]'),
        rectInTrap: inside(r),
        allow: el.classList.contains('sk-page-scroll') || !!el.closest('[data-accessible-modal-backdrop]') || el.hasAttribute('data-accessible-modal-backdrop'),
      };
    }).filter((x) => x.vis);
  const brokenLocal = [...document.images]
    .filter((i) => i.complete && i.naturalWidth === 0 && i.src.startsWith(${JSON.stringify(baseUrl)}))
    .map((i) => i.src);
  const brokenExternal = [...document.images]
    .filter((i) => i.complete && i.naturalWidth === 0 && i.src && !i.src.startsWith(${JSON.stringify(baseUrl)}) && !i.src.startsWith('data:')).length;
  return {
    overflow: Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth ?? 0) - innerWidth,
    traps: traps.map((t) => [t.l, t.t, t.r, t.b].map(Math.round)),
    fixed, brokenLocal, brokenExternal,
    textLen: document.body.innerText.trim().length,
  };
})()`;

async function runCase({ name, path, width, height = width < 600 ? 852 : 900, seed = {}, waitExpr, check }) {
  bucket = newBucket();
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  const seedScript = Object.entries({ 'sketch-inline-hint': 'seen', ...seed })
    .map(([k, v]) => `try{localStorage.setItem(${JSON.stringify(k)},${JSON.stringify(v)})}catch(e){}`).join(';');
  const { result: { identifier } } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: seedScript });
  try {
    await cdp('Page.navigate', { url: base + path });
    const ready = await waitFor(waitExpr ?? `document.body && document.body.innerText.trim().length > 20`);
    await sleep(700);
    const probe = await ev(PROBE(base));
    const notes = [];
    let ok = true;
    const fail = (msg) => { ok = false; notes.push('FAIL ' + msg); };
    if (!ready) fail('page did not render text in time');
    if (probe.overflow > 1) fail(`horizontal overflow ${probe.overflow}px`);
    if (probe.brokenLocal.length) fail(`broken local images: ${probe.brokenLocal.slice(0, 3).join(', ')}`);
    if (bucket.pageErrors.length) fail(`pageerrors: ${bucket.pageErrors.slice(0, 2).join(' | ')}`);
    if (bucket.consoleErrors.length) fail(`console errors: ${bucket.consoleErrors.slice(0, 2).join(' | ')}`);
    if (bucket.localNet.length) fail(`local network errors: ${bucket.localNet.slice(0, 2).join(' | ')}`);
    if (check) await check({ probe, fail, notes, ev, sleep, waitFor });
    const extTotal = [...bucket.external.values()].reduce((a, b) => a + b, 0) + probe.brokenExternal;
    if (extTotal) notes.push(`external×${extTotal} (${[...bucket.external.entries()].map(([h, n]) => `${h}:${n}`).join(' ')})`);
    record(`${name} @${width}`, ok, notes.join('; ') || 'ok');
  } catch (err) {
    record(`${name} @${width}`, false, 'FAIL harness: ' + String(err).slice(0, 240));
  } finally {
    await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier }).catch(() => {});
    bucket = null;
  }
}

const fixedEscapeCheck = ({ expectFixedInTrap }) => ({ probe, fail, notes }) => {
  if (!probe.traps.length) { fail('no [data-preview-stage-trap] stage found'); return; }
  const escapes = probe.fixed.filter((f) => !f.allow && !(f.inTrap && f.rectInTrap));
  if (escapes.length) fail(`fixed escapes stage: ${escapes.map((f) => `${f.cls} "${f.text}" [${f.rect}]`).join(' | ')}`);
  const inTrap = probe.fixed.filter((f) => f.inTrap && f.rectInTrap && !f.allow);
  if (expectFixedInTrap && !inTrap.length) fail('expected >=1 fixed bar/dock inside trap, found none');
  notes.push(`trap=${JSON.stringify(probe.traps[0])} fixedInTrap=${inTrap.length}`);
};

// ---- Platform routes -------------------------------------------------------
for (const [path, label] of [['/', 'home'], ['/templates', 'templates'], ['/partner', 'partner'], ['/track', 'track'], ['/secret-admin', 'secret-admin']]) {
  for (const width of [360, 768, 1280]) await runCase({ name: `${label} ar/light`, path, width });
}
await runCase({ name: 'home en/dark', path: '/', width: 393, seed: { 'sketch-lang': 'en', sketch_platform_theme: 'dark' } });
await runCase({ name: 'templates ar/dark', path: '/templates', width: 1440, seed: { sketch_platform_theme: 'dark' } });
await runCase({ name: 'partner en/light', path: '/partner', width: 393, seed: { 'sketch-lang': 'en' } });
await runCase({ name: 'track ar/light', path: '/track', width: 1440 });

// ---- Studio (Monolith) ------------------------------------------------------
const studioSeed = { sketch_studio_draft_v1: JSON.stringify({ templateId: 'monolith' }) };
const studioCheck = async ({ probe, fail, notes, ev: evalJs, sleep: nap, waitFor: wait }) => {
  fixedEscapeCheck({ expectFixedInTrap: true })({ probe, fail, notes });
  const bar = await evalJs(`(() => {
    const header = document.querySelector('header');
    const toolbar = document.querySelector('[data-studio-mobile-toolbar]');
    const hr = header?.getBoundingClientRect();
    const kids = header ? [...header.querySelectorAll(':scope > *')].filter((el) => el.getBoundingClientRect().height > 0) : [];
    const kidTops = kids.map((el) => Math.round(el.getBoundingClientRect().top));
    return {
      headerH: hr ? Math.round(hr.height) : null,
      toolbarH: toolbar ? Math.round(toolbar.getBoundingClientRect().height) : null,
      kidTopSpread: kidTops.length ? Math.max(...kidTops) - Math.min(...kidTops) : 0,
      help: !!document.querySelector('[data-studio-help], [data-studio-mobile-help]'),
    };
  })()`);
  // Single-line top bar: fixed-height header, no wrapped second row.
  if (bar.headerH == null || bar.headerH > 72) fail(`studio top bar height ${bar.headerH} (wrapped?)`);
  if (bar.toolbarH != null && bar.toolbarH > 58) fail(`studio mobile toolbar height ${bar.toolbarH}`);
  notes.push(`topbarH=${bar.headerH}`);
  if (!bar.help) { fail('studio ? help button missing'); return; }
  // Pick the help button a user can actually see (the other copy
  // sits below the fold in the controls column); scroll it into
  // view if neither is in the viewport yet.
  await evalJs(`(() => {
    const btns = [...document.querySelectorAll('[data-studio-help], [data-studio-mobile-help]')]
      .filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    let b = btns.find((x) => { const r = x.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; });
    const visible = !!b;
    if (!b) b = document.querySelector('[data-studio-help], [data-studio-mobile-help]');
    if (b) b.setAttribute('data-sweep-help', '');
    return visible;
  })()`);
  const helpVisible = await evalJs(`(() => { const b = document.querySelector('[data-sweep-help]');
    if (!b) return false; const r = b.getBoundingClientRect();
    return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight; })()`);
  if (!helpVisible) fail('no visible ? help button in viewport');
  await nap(400);
  // Hover/focus tooltip must not clip outside the viewport.
  await evalJs(`(() => { const b = document.querySelector('[data-sweep-help]');
    b?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); b?.focus?.(); return !!b; })()`);
  await nap(500);
  // Only fixed-position (portalled) hints/popovers can clip against
  // the viewport; absolute tooltips deep in scroll content below
  // the fold are normal and excluded.
  const clipped = await evalJs(`(() => [...document.querySelectorAll('[role="tooltip"], [role="dialog"], [data-accessible-modal]')]
    .filter((el) => { const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).position === 'fixed'; })
    .map((el) => { const r = el.getBoundingClientRect();
      return { role: el.getAttribute('role'), rect: [r.left, r.top, r.right, r.bottom].map(Math.round),
        clipped: r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 }; }))()`);
  const badClip = clipped.filter((c) => c.clipped);
  if (badClip.length) fail(`clipped hint/popover: ${JSON.stringify(badClip)}`);
  notes.push(`tooltip/dialog visible=${clipped.length} clipped=${badClip.length}`);
  // ? modal opens inside the viewport, then closes with Escape.
  await evalJs(`document.querySelector('[data-sweep-help]')?.click()`);
  const modalOpen = await wait(`!!document.querySelector('[data-accessible-modal]')`, 6000);
  if (!modalOpen) { fail('? help modal did not open'); return; }
  await nap(500);
  const modal = await evalJs(`(() => { const el = document.querySelector('[data-accessible-modal]');
    if (!el) return null; const r = el.getBoundingClientRect();
    return { rect: [r.left, r.top, r.right, r.bottom].map(Math.round),
      inside: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 }; })()`);
  if (!modal?.inside) fail(`? modal outside viewport: ${JSON.stringify(modal)}`);
  else notes.push(`?modal=${JSON.stringify(modal.rect)}`);
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await nap(400);
};
for (const width of [360, 393, 768, 1280, 1440]) {
  await runCase({ name: 'studio monolith ar/light', path: '/studio', width, seed: studioSeed, waitExpr: `!!document.querySelector('[data-preview-stage-trap]')`, check: studioCheck });
}
await runCase({ name: 'studio monolith ar/dark', path: '/studio', width: 393, seed: { ...studioSeed, sketch_platform_theme: 'dark' }, waitExpr: `!!document.querySelector('[data-preview-stage-trap]')`, check: studioCheck });
await runCase({ name: 'studio monolith en/light', path: '/studio', width: 1280, seed: { ...studioSeed, 'sketch-lang': 'en' }, waitExpr: `!!document.querySelector('[data-preview-stage-trap]')`, check: studioCheck });

// ---- Special previews --------------------------------------------------------
const specials = [
  ['monolith', true], ['void-raw', true], ['kutla-studio', true],
  ['noise-street', true], ['inferno', false], ['stride', true],
];
for (const [id, expectFixed] of specials) {
  await runCase({
    name: `demo-preview ${id} mobile-stage`, path: `/demo/${id}?preview=1`, width: 393,
    waitExpr: `!!document.querySelector('[data-preview-stage-trap]')`,
    check: fixedEscapeCheck({ expectFixedInTrap: expectFixed }),
  });
  await runCase({
    name: `demo-preview ${id} phone-frame`, path: `/demo/${id}?preview=1`, width: 1280,
    waitExpr: `!!document.querySelector('[data-preview-stage-trap]')`,
    check: async (ctx) => {
      await ctx.ev(`(() => { const b = [...document.querySelectorAll('button')]
        .find((x) => /موبايل|Mobile/.test(x.textContent)); b?.click(); return !!b; })()`);
      await ctx.sleep(1800);
      const probe2 = await ctx.ev(PROBE(base));
      fixedEscapeCheck({ expectFixedInTrap: expectFixed })({ ...ctx, probe: probe2 });
      if (probe2.overflow > 1) ctx.fail(`phone-frame overflow ${probe2.overflow}px`);
    },
  });
}

// ---- Tenant routes (external-dependent) --------------------------------------
for (const width of [393, 1280]) {
  await runCase({
    name: 'portal/nbt', path: '/portal/nbt', width,
    check: ({ notes }) => notes.push('supabase-dependent; not-found state = external tunnel down'),
  });
  await runCase({
    name: 'store/nbt live', path: '/store/nbt', width,
    check: ({ probe, fail, notes }) => {
      if (probe.traps.length) fail('live store must NOT render a preview trap');
      notes.push('no trap on live store (fixed = viewport, unchanged)');
    },
  });
}

// ---- Table + exit code --------------------------------------------------------
console.log('\n=== verify-studio-and-layout-sweep ===');
for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.caseName.padEnd(42)} ${r.notes}`);
console.log(`\n${rows.length - failures}/${rows.length} passed, ${failures} failed`);
chrome.kill();
server.close();
process.exit(failures ? 1 : 0);
