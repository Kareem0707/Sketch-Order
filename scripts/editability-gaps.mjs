// @ts-nocheck — Gemini gap audit (Kareem approved 2026-12-18 18:09):
// pseudo-element content, canvas/SVG, schema-vs-DOM, desktop 1440
// all 153 demos. node scripts/editability-gaps.mjs (needs dist)
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { COMMON_GENERIC_COPY, COMMON_SPECIAL_COPY, TEMPLATE_COPY, TEMPLATE_COPY_KIND } from '../src/components/studio/copyFieldRegistry.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (r) => readFileSync(join(root, r), 'utf8');
const ids = Object.keys(TEMPLATE_COPY_KIND).sort();
const gallery = {};
for (const f of readdirSync(join(root, 'src/components/galleryLite'))) {
  if (!f.endsWith('.ts')) continue;
  const s = read(`src/components/galleryLite/${f}`);
  const j = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1).replace(/;$/, ''));
  gallery[j.meta.id] = j;
}

// ---- static: pseudo content / canvas / svg text in storefront src
const walk = (d) => readdirSync(join(root, d), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]);
const statik = { pseudoText: [], pseudoUrl: [], canvas: [], svgText: [], svgImage: 0 };
for (const f of walk('src').filter((x) => /\.(tsx|css)$/.test(x))) {
  const s = read(f);
  for (const m of s.matchAll(/::(?:before|after)\s*\{([^}]*)\}/g)) {
    const c = m[1].match(/content:\s*(['"])((?:(?!\1).)*)\1/);
    if (c && c[2].trim()) statik.pseudoText.push(`${f}: "${c[2]}"`);
    if (/content:\s*url\(/.test(m[1]) || /background(?:-image)?:[^;}]*url\(/.test(m[1])) statik.pseudoUrl.push(f);
  }
  for (const m of s.matchAll(/before:content-\[([^\]]+)\]|after:content-\[([^\]]+)\]/g))
    statik.pseudoText.push(`${f}: tailwind "${m[1] ?? m[2]}"`);
  if (/<canvas[\s>]/.test(s)) statik.canvas.push(f);
  for (const m of s.matchAll(/<text[\s>][^<]*?(?:\{([^}]+)\}|([^<]+))<\/text>/g))
    statik.svgText.push(`${f}: ${(m[1] ?? m[2] ?? '').trim().slice(0, 60)}`);
  statik.svgImage += (s.match(/<image[\s>]/g) ?? []).length;
}

// ---- runtime desktop 1440, all 153
const dist = join(root, 'dist');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const file = join(dist, p);
  if (existsSync(file) && !file.endsWith('/')) { res.writeHead(200, { 'content-type': mime[extname(file)] ?? 'application/octet-stream' }); res.end(readFileSync(file)); }
  else { res.writeHead(404); res.end('nf'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const chromeBin = process.env.CHROME_BIN ?? `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell`;
const chrome = spawn(chromeBin, ['--headless', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=0', '--user-data-dir=/tmp/editability-gaps-profile', 'about:blank'], { stdio: ['ignore', 'pipe', 'pipe'] });
const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  chrome.stderr.on('data', (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) resolve(m[1]); });
  setTimeout(() => reject(new Error('chrome timeout ' + buf.slice(0, 300))), 20000);
});
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pending = new Map(); let consoleErrors = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error')
    consoleErrors.push(msg.params.args?.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 160));
  if (msg.method === 'Runtime.exceptionThrown')
    consoleErrors.push('exception: ' + (msg.params.exceptionDetails?.text ?? '').slice(0, 160));
});
const send = (method, params = {}, sessionId) => new Promise((resolve) => {
  const id = ++seq; pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
});
const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
const cdp = (m, p) => send(m, p, sessionId);
await cdp('Page.enable'); await cdp('Runtime.enable');
const evaluate = async (expression) => {
  const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  return r.result?.result?.value;
};

const report = { static: statik, desktop: { scanned: 0, overflow: [], console: {}, totals: { img: 0, bg: 0, pseudoText: 0, pseudoBg: 0, canvas: 0, svgText: 0, svgImage: 0, textLeaves: 0 }, pseudoSamples: {}, canvasSamples: {}, svgTextSamples: {} }, orphans: { renderedNotInSchemaTop: [], renderedNotInSchemaTotal: 0, schemaNotRendered: {} } };
const orphanFreq = new Map();
let schemaNotRenderedTotal = 0, schemaTotal = 0;

for (const id of (process.argv.includes('--studio-only') ? [] : ids)) {
  consoleErrors = [];
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/#/demo/${id}` });
  await new Promise((r) => setTimeout(r, 1000));
  let scan;
  try {
    scan = await evaluate(`(() => {
      const leaves = new Set();
      document.querySelectorAll('h1,h2,h3,h4,h5,p,button,a,li,figcaption,span,div,td,th,label,strong,em,small').forEach((el) => {
        if (el.children.length) return;
        const t = (el.textContent || '').trim().replace(/\\s+/g, ' ');
        if (t && t.length <= 300) leaves.add(t);
      });
      let bg = 0, pseudoText = [], pseudoBg = 0;
      document.querySelectorAll('div,section,header,article,figure,a,span,button,li').forEach((el) => {
        const cs = getComputedStyle(el);
        if (el.offsetWidth >= 72 && el.offsetHeight >= 48 && cs.backgroundImage.includes('url(')) bg++;
        for (const ps of ['::before', '::after']) {
          const p = getComputedStyle(el, ps);
          const c = (p.content || '').replace(/^"|"$/g, '');
          if (c && c !== 'none' && c !== 'normal') pseudoText.push(c.slice(0, 60));
          if (p.backgroundImage && p.backgroundImage.includes('url(')) pseudoBg++;
        }
      });
      return {
        img: document.querySelectorAll('img').length, bg,
        pseudoText: [...new Set(pseudoText)], pseudoBg,
        canvas: [...document.querySelectorAll('canvas')].map((c) => c.width + 'x' + c.height),
        svgText: [...document.querySelectorAll('svg text')].map((t) => (t.textContent || '').trim()).filter(Boolean),
        svgImage: document.querySelectorAll('svg image').length,
        leaves: [...leaves],
        overflow: document.documentElement.scrollWidth - 1440,
        bodyLen: (document.body.innerText || '').length,
      };
    })()`);
  } catch (e) { report.desktop.console[id] = ['scan-error ' + String(e).slice(0, 120)]; continue; }
  report.desktop.scanned += 1;
  const T = report.desktop.totals;
  T.img += scan.img; T.bg += scan.bg; T.pseudoText += scan.pseudoText.length; T.pseudoBg += scan.pseudoBg;
  T.canvas += scan.canvas.length; T.svgText += scan.svgText.length; T.svgImage += scan.svgImage;
  T.textLeaves += scan.leaves.length;
  if (scan.overflow > 1) report.desktop.overflow.push(`${id}:${scan.overflow}`);
  if (scan.bodyLen < 40) report.desktop.console[id] = [...(report.desktop.console[id] ?? []), 'empty-render'];
  const errs = consoleErrors.filter((e) => !/favicon|net::ERR|Failed to load resource/.test(e));
  if (errs.length) report.desktop.console[id] = [...(report.desktop.console[id] ?? []), ...new Set(errs)].slice(0, 4);
  if (scan.pseudoText.length) report.desktop.pseudoSamples[id] = scan.pseudoText;
  if (scan.canvas.length) report.desktop.canvasSamples[id] = scan.canvas;
  if (scan.svgText.length) report.desktop.svgTextSamples[id] = scan.svgText.slice(0, 8);

  // schema cross-check
  const kind = TEMPLATE_COPY_KIND[id];
  const schema = new Set([...(TEMPLATE_COPY[id] ?? []), ...(kind === 'special' ? COMMON_SPECIAL_COPY : COMMON_GENERIC_COPY)]);
  const g = gallery[id];
  const dataStrings = new Set();
  if (g) {
    dataStrings.add(g.meta.name); dataStrings.add(g.meta.previewImage);
    for (const p of g.products) { dataStrings.add(p.name); dataStrings.add(p.category); if (p.description) dataStrings.add(p.description); }
    for (const c of g.categories ?? []) dataStrings.add(c);
  }
  const rendered = new Set(scan.leaves);
  for (const leaf of rendered) {
    if (schema.has(leaf) || dataStrings.has(leaf)) continue;
    if (/^[\d\s.,:%+\-/()×x]+$/.test(leaf)) continue; // prices/numbers
    if (/^[\d.,]+\s*ج\.م$/.test(leaf)) continue; // product price data
    const CHROME = new Set(['الرجوع للقوالب','تعديل في الاستوديو','امتلك هذا القالب','معاينة الباقة:','الاقتصادية','الاحترافية Pro','المخصصة','التحليلات وCOGS وأكواد الخصم في Pro','لوحة تحليلات التاجر — متاحة في الباقة الاحترافية Pro','عايز متجر زي ده في 15 دقيقة؟','←','العودة للموقع','ديسكتوب','موبايل','EN','مبني بـ','★','Sketch Order']);
    if (CHROME.has(leaf)) continue; // demo/platform chrome, not merchant copy
    if (leaf.startsWith('أدوات التاجر في الباقة دي') || leaf.startsWith('رقّي متجرك للاحترافية')) continue;
    if ([...dataStrings].some((d) => d && (leaf.includes(d) || d.includes(leaf)))) continue;
    orphanFreq.set(leaf, (orphanFreq.get(leaf) ?? 0) + 1);
    report.orphans.renderedNotInSchemaTotal += 1;
  }
  const notRendered = [...schema].filter((s) => !rendered.has(s) && ![...rendered].some((l) => l.includes(s) || s.includes(l)));
  schemaTotal += schema.size; schemaNotRenderedTotal += notRendered.length;
  report.orphans.schemaNotRendered[id] = { schema: schema.size, notRenderedInitialDom: notRendered.length };
}
report.orphans.renderedNotInSchemaTop = [...orphanFreq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 200);
report.orphans.schemaTotals = { schemaSlots: schemaTotal, notRenderedInitialDom: schemaNotRenderedTotal };
// Studio representative probes per family: tap whole-field + long-press hero
report.studio = {};
for (const tid of ['inferno', 'ard', 'aura-store']) {
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/#/studio` });
  await new Promise((r) => setTimeout(r, 2200));
  report.studio[tid] = await evaluate(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const pill = document.querySelector('[data-studio-template-pill]');
    if (pill) { pill.click(); await sleep(600); }
    let pick = document.querySelector('[data-studio-picker-template="${tid}"]');
    if (!pick) {
      const search = document.querySelector('[data-studio-picker-search]');
      if (search) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(search, '${tid}');
        search.dispatchEvent(new Event('input', { bubbles: true }));
        await sleep(700);
        pick = document.querySelector('[data-studio-picker-template="${tid}"]');
      }
    }
    if (pick) { pick.click(); await sleep(1600); }
    const out = { picked: !!pick };
    const editor = document.querySelector('[data-inline-editor]');
    out.editor = !!editor;
    if (editor) {
      const h = editor.querySelector('h1,h2');
      const word = h?.querySelector('span') ?? h;
      if (word) {
        word.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 700, clientY: 300 }));
        await sleep(300);
        const ta = document.querySelector('[data-inline-ui] textarea');
        out.tapWholeField = !!ta && ta.value.trim() === (h.textContent || '').trim();
        document.querySelectorAll('[data-inline-ui] button').forEach((b) => { if (b.textContent.trim() === 'إلغاء') b.click(); });
        await sleep(200);
      }
      const target = editor.querySelector('img') ?? editor.querySelector('section,div');
      if (target) {
        target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 700, clientY: 300, pointerId: 1 }));
        await sleep(800);
        out.longPressSheet = document.body.innerText.includes('تبديل الصورة دي');
        target.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 700, clientY: 300, pointerId: 1 }));
      }
    }
    return out;
  })()`);
}
ws.close(); chrome.kill(); server.close();
console.log(JSON.stringify(report, null, 1));
