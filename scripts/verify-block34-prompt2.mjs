// @ts-nocheck
// BLOCK3-4 Prompt2 proof (2026-12-24): dark contrast on Buy/home/
// templates, chips/targets 44 (hit-area aware: settled 38px nav
// visual + ::after expansion counts), empty «متاجري» back, browser
// Back closes overlays/menus, Ctrl+F reaches windowed template
// names (skeleton findable text; content-visibility only on the
// mounted cover thumbnail). Support 4/4 is the separate fixture
// gate: npm run verify:support-inbox.
// Serves dist/, drives Playwright Chromium headless shell over CDP
// (no playwright npm package). Build first: npx vite build.
// Exclusions, stated: aria-hidden decorative mini-covers, cover
// thumbnail artwork, text over images/gradients (counted as
// skipped), mid-animation opacity<0.95, inline prose links, the
// 6px custom scrollbar drag strip (role=scrollbar).
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { spawn } from 'node:child_process';

const dist = new URL('../dist', import.meta.url).pathname;
if (!existsSync(join(dist, 'index.html'))) { console.error('dist missing — npx vite build'); process.exit(2); }
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain', '.xml': 'application/xml' };
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = join(dist, p);
  if (!existsSync(f) || !statSync(f).isFile()) {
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
if (!bin) { console.error('Playwright chromium not found'); process.exit(2); }
const profile = join(tmpdir(), `block34-p2-${Date.now()}`);
mkdirSync(profile, { recursive: true });
const chrome = spawn(bin, ['--headless', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'pipe', 'pipe'] });
const wsUrl = await new Promise((res, rej) => {
  let b = '';
  chrome.stderr.on('data', (d) => { b += d; const m = b.match(/DevTools listening on (ws:\/\/\S+)/); if (m) res(m[1]); });
  setTimeout(() => rej(new Error('chromium timeout')), 20000);
});
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pend = new Map(); const pageErrors = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(String(m.params.exceptionDetails?.exception?.description ?? '').slice(0, 160));
});
const send = (method, params = {}, sessionId) => new Promise((r) => { const id = ++seq; pend.set(id, r); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
const cdp = (m, p) => send(m, p, sessionId);
await cdp('Page.enable'); await cdp('Runtime.enable');
const ev = async (e) => {
  const r = await cdp('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error('evaluate: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  return r.result?.result?.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (label, ok, note = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${note ? ' — ' + note : ''}`); if (!ok) failures++; };

async function nav(path, width = 390) {
  await cdp('Emulation.setDeviceMetricsOverride', { width, height: width < 600 ? 844 : 900, deviceScaleFactor: 1, mobile: width < 600 });
  const src = [['sketch-inline-hint', 'seen'], ['sketch_platform_theme', 'dark'], ['sketch_order_theme', 'dark']]
    .map(([k, v]) => `try{localStorage.setItem(${JSON.stringify(k)},${JSON.stringify(v)})}catch(e){}`).join(';');
  const { result: { identifier } } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: src });
  await cdp('Page.navigate', { url: base + path });
  for (let i = 0; i < 40; i++) { if (await ev(`document.body && document.body.innerText.trim().length > 30`)) break; await sleep(300); }
  await sleep(900);
  await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier }).catch(() => {});
}

const AUDIT = `(() => {
  const parse = (c) => { const m = c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(',').map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const over = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
  const effBg = (el) => { const layers = []; let n = el;
    while (n && n !== document.documentElement) { const cs = getComputedStyle(n);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null;
      const c = parse(cs.backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 0.999) break; }
      n = n.parentElement; }
    let bg = { r: 17, g: 17, b: 17, a: 1 }; for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg); return bg; };
  const excluded = (el) => !!el.closest('[data-cover-thumbnail],[aria-hidden="true"],.sr-only');
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const contrast = [], small = []; let skippedImg = 0, checked = 0;
  for (const el of document.querySelectorAll('body *')) {
    if (excluded(el) || !vis(el)) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (!own || ['SCRIPT', 'STYLE', 'OPTION'].includes(el.tagName)) continue;
    let op = 1, n = el; while (n && n !== document.body) { op *= parseFloat(getComputedStyle(n).opacity || '1'); n = n.parentElement; }
    if (op < 0.95) continue;
    const cs = getComputedStyle(el); const fg0 = parse(cs.color); const bg = effBg(el);
    if (!fg0) continue; if (!bg) { skippedImg++; continue; }
    const fg = over({ ...fg0, a: fg0.a * op }, bg);
    const ratio = (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05);
    const fs = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight) >= 700;
    const need = (fs >= 24 || (fs >= 18.66 && bold)) ? 3 : 4.5; checked++;
    if (ratio < need) contrast.push({ t: el.innerText.trim().slice(0, 40), ratio: +ratio.toFixed(2), need, color: cs.color });
  }
  for (const el of document.querySelectorAll('button,a,[role="button"],[role="slider"],input,select,textarea')) {
    if (excluded(el) || !vis(el)) continue;
    if (el.closest('p,li') && el.tagName === 'A') continue;
    if (getComputedStyle(el).pointerEvents === 'none') continue;
    const r = el.getBoundingClientRect();
    // Hit area: ::after expansion (nav-ctrl/logo/drafting nodes).
    let ew = r.width, eh = r.height;
    const after = getComputedStyle(el, '::after');
    if (after.content !== 'none' && after.position === 'absolute') {
      const t = parseFloat(after.top), l = parseFloat(after.left), b = parseFloat(after.bottom), ri = parseFloat(after.right);
      if (t < 0) eh += -t; if (b < 0) eh += -b; if (l < 0) ew += -l; if (ri < 0) ew += -ri;
    }
    if (eh < 43.5 || ew < 43.5) small.push({ t: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 35), w: Math.round(ew), h: Math.round(eh), vw: Math.round(r.width), vh: Math.round(r.height), cls: (el.className.baseVal ?? el.className ?? '').toString().slice(0, 80) });
  }
  return { contrast, small, skippedImg, checked, dark: document.documentElement.classList.contains('dark') };
})()`;

async function auditPage(name, path, width, setup) {
  await nav(path, width);
  if (setup) await setup();
  const overflow = await ev(`Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth ?? 0) - innerWidth`);
  check(`${name} no horizontal overflow at top`, overflow <= 1, `overflow=${overflow}px`);
  const agg = { contrast: new Map(), small: new Map(), skipped: 0, checked: 0, dark: false };
  const steps = await ev(`Math.min(12, Math.ceil(document.documentElement.scrollHeight / innerHeight))`);
  for (let i = 0; i <= steps; i++) {
    await ev(`window.scrollTo({ top: ${i} * innerHeight * 0.85, behavior: 'instant' })`);
    await sleep(1100);
    const r = await ev(AUDIT);
    agg.dark = r.dark; agg.skipped += r.skippedImg; agg.checked += r.checked;
    for (const c of r.contrast) agg.contrast.set(c.t + c.color, c);
    for (const s of r.small) agg.small.set(s.t + s.w + 'x' + s.h, s);
  }
  check(`${name} dark mode on`, agg.dark);
  check(`${name} dark contrast 0 fail`, agg.contrast.size === 0,
    `checked(step-sum)=${agg.checked} skippedOverImage=${agg.skipped}` +
    (agg.contrast.size ? ' :: ' + [...agg.contrast.values()].map((c) => `${c.ratio}/${c.need} "${c.t}"`).join(' | ') : ''));
  check(`${name} targets >=44 hit area`, agg.small.size === 0,
    agg.small.size ? [...agg.small.values()].map((s) => `${s.w}x${s.h} (visual ${s.vw}x${s.vh}) "${s.t}" ${s.cls}`).join(' | ') : 'all >=44');
  return agg;
}

// Buy audit scoped to the checkout overlay (home behind it is
// audited in the HOME cases; its entrance animations are not Buy).
const AUDIT_BUY = AUDIT
  .replace("document.querySelectorAll('body *')", "document.querySelectorAll('[data-sketch-overlay=\"checkout\"] *')")
  .replace("document.querySelectorAll('button,a,", "document.querySelectorAll('[data-sketch-overlay=\"checkout\"] button,[data-sketch-overlay=\"checkout\"] a,")
  .replace("[role=\"button\"],[role=\"slider\"],input,select,textarea')", "[data-sketch-overlay=\"checkout\"] [role=\"button\"],[data-sketch-overlay=\"checkout\"] [role=\"slider\"],[data-sketch-overlay=\"checkout\"] input,[data-sketch-overlay=\"checkout\"] select,[data-sketch-overlay=\"checkout\"] textarea')");
await auditPage('HOME 390', '/', 390);
await auditPage('HOME 1280', '/', 1280);
await auditPage('TEMPLATES 390', '/templates', 390);

// Buy modal dark + targets, then Back closes it and stays home.
await nav('/', 390);
await ev(`window.scrollTo({ top: 0, behavior: 'instant' })`);
await sleep(400);
const buyBtn = await ev(`(() => { const b = [...document.querySelectorAll('button,a')].find((e) => (e.innerText || '').includes('امتلك متجرك الآن')); b?.click(); return b ? b.innerText.trim().slice(0, 40) : null; })()`);
let buyOpen = false;
for (let i = 0; i < 20 && !buyOpen; i++) { await sleep(400); buyOpen = await ev(`!!document.querySelector('[data-order-sticky-footer]')`); }
check('BUY opens', buyOpen, `btn=${JSON.stringify(buyBtn)} shell=${await ev(`!!document.querySelector('[data-buy-modal-shell]')`)}`);
{
  const agg = { contrast: new Map(), small: new Map(), skipped: 0, checked: 0 };
  for (let i = 0; i < 6; i++) {
    await ev(`(() => { const sc = [...document.querySelectorAll('*')].find((e) => e.scrollHeight > e.clientHeight + 200 && getComputedStyle(e).overflowY !== 'visible' && e.getBoundingClientRect().height > 300); if (sc) sc.scrollTop = ${i} * 600; })()`);
    await sleep(650);
    const r = await ev(AUDIT_BUY);
    agg.skipped += r.skippedImg; agg.checked += r.checked;
    for (const c of r.contrast) agg.contrast.set(c.t + c.color, c);
    for (const s of r.small) agg.small.set(s.t + s.w + 'x' + s.h, s);
  }
  // Home chrome behind the modal is audited in HOME cases; here the
  // modal subtree only — filter by re-auditing inside the dialog.
  check('BUY dark contrast 0 fail (overlay)', agg.contrast.size === 0,
    `checked=${agg.checked} skippedOverImage=${agg.skipped}` +
    (agg.contrast.size ? ' :: ' + [...agg.contrast.values()].map((c) => `${c.ratio}/${c.need} "${c.t}"`).join(' | ') : ''));
  const modalSmall = [...agg.small.values()];
  check('BUY targets >=44 hit area', modalSmall.length === 0,
    modalSmall.map((s) => `${s.w}x${s.h} "${s.t}"`).join(' | ') || 'all >=44');
}
await ev(`history.back()`);
await sleep(900);
check('BACK closes Buy, stays on home',
  await ev(`!document.querySelector('[data-order-sticky-footer]') && location.pathname === '/'`));

// Empty «متاجري» dropdown: wording + Back closes menu, stays home.
await nav('/', 390);
await ev(`document.querySelector('button[aria-label="متاجري"]')?.click()`);
await sleep(900);
const dd = await ev(`(() => { const p = document.querySelector('[data-my-stores-dropdown]'); return p ? p.innerText.slice(0, 160) : null; })()`);
check('متاجري dropdown opens (signed-out empty state)', !!dd, JSON.stringify(dd));
check('متاجري wording, no مواقعك', !!dd && dd.includes('متاجرك') && !dd.includes('مواقعك'));
await ev(`history.back()`);
await sleep(800);
check('BACK closes متاجري menu, stays on home',
  await ev(`!document.querySelector('[data-my-stores-dropdown]') && location.pathname === '/'`));

// Portal gate/empty back target (empty card back is auth-gated;
// source-checked below, header back measured live).
await nav('/portal', 390);
await sleep(800);
const portalBack = await ev(`(() => { const b = document.querySelector('[data-portal-back]'); if (!b) return null; const r = b.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), t: b.innerText.trim() }; })()`);
check('PORTAL back button >=44', !!portalBack && portalBack.h >= 44, JSON.stringify(portalBack));
const portalSrc = readFileSync(new URL('../src/components/ClientMerchantPortal.tsx', import.meta.url), 'utf8');
check('PORTAL empty card has explicit back (source, auth-gated surface)',
  portalSrc.includes('data-portal-empty-back') && portalSrc.includes("portalSurface === 'empty'"));

// Ctrl+F: last windowed template name findable from top, find
// scrolls and the real card mounts; CV only on thumbnails.
await nav('/templates', 1280);
await sleep(700);
const cv = await ev(`(() => { const els = [...document.querySelectorAll('*')].filter((e) => getComputedStyle(e).contentVisibility === 'auto');
  return { n: els.length, allThumb: els.every((e) => e.hasAttribute('data-cover-thumbnail')) }; })()`);
check('content-visibility only on cover thumbnails', cv.allThumb, JSON.stringify(cv));
const findable = await ev(`(() => { const spans = [...document.querySelectorAll('[data-template-findable]')];
  const last = spans[spans.length - 1];
  return { count: spans.length, id: last?.getAttribute('data-template-findable'), text: last?.textContent.trim().slice(0, 60),
    dom: document.querySelectorAll('*').length, scrollY }; })()`);
check('windowed skeletons carry findable names', findable.count > 50, JSON.stringify(findable));
const word = 'Mountain Bikes & Trail';
const found = await ev(`window.find(${JSON.stringify(word)})`);
await sleep(1600);
const afterFind = await ev(`({ scrollY: Math.round(scrollY), mounted: !!document.querySelector('[data-template-slot="${findable.id}"] article, [data-template-slot="${findable.id}"] [data-cover-thumbnail]') })`);
check('Ctrl+F (window.find) reaches far template + scrolls', found === true && afterFind.scrollY > 0,
  `word=${word} found=${found} ${JSON.stringify(afterFind)}`);
check('found template card mounts after find-scroll', afterFind.mounted, JSON.stringify(afterFind));

check('no pageerrors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
console.log(failures ? `\n${failures} FAIL` : '\nALL PASS');
chrome.kill(); server.close();
process.exit(failures ? 1 : 0);
