// @ts-nocheck — plain-Node tooling script (runtime-asserted).
// Comprehensive editability scan (Kareem 2026-12-18, item 9):
// literally every text field + image slot across all 153 templates.
//
//   node scripts/editability-scan.mjs            static denominators
//   node scripts/editability-scan.mjs --runtime  + headless demo scan
//                                                of all 153 (390px)
//                                                + Studio interaction
//                                                probes (1440px)
//
// Static: catalog kinds (special/paradigm/generic), copy-field
// registry totals per kind, hero+product image slots, uniqueness,
// source-level image surfaces (img/picture/svg/poster/bg/carousel).
// Runtime: each #/demo/<id> rendered headless — img/bg/svg/poster
// surfaces, visible text fields, marquee animation, 390 overflow.
// Studio: help button visible, side-section edge toggle expands
// preview, tap edits WHOLE field, long-press hero opens image sheet.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { extname } from 'node:path';

import {
  COMMON_GENERIC_COPY, COMMON_SPECIAL_COPY, TEMPLATE_COPY, TEMPLATE_COPY_KIND,
} from '../src/components/studio/copyFieldRegistry.ts';
import { SPECIAL_TEMPLATE_IDS, planAllowsTemplate } from '../config/template-tiers.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const ids = Object.keys(TEMPLATE_COPY_KIND).sort();
const byKind = { special: [], paradigm: [], generic: [] };
for (const id of ids) byKind[TEMPLATE_COPY_KIND[id]].push(id);

const gallery = {};
for (const f of readdirSync(join(root, 'src/components/galleryLite'))) {
  if (!f.endsWith('.ts')) continue;
  const s = read(`src/components/galleryLite/${f}`);
  const j = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1).replace(/;$/, ''));
  gallery[j.meta.id] = j;
}

const report = { catalog: ids.length, kinds: {}, copyFields: {}, images: {}, runtime: null, studio: null, exceptions: [] };
let totalFields = 0;
for (const [kind, list] of Object.entries(byKind)) {
  const common = kind === 'special' ? COMMON_SPECIAL_COPY.length : COMMON_GENERIC_COPY.length;
  const own = list.reduce((n, id) => n + (TEMPLATE_COPY[id]?.length ?? 0), 0);
  const perTemplate = list.map((id) => (TEMPLATE_COPY[id]?.length ?? 0) + common);
  report.kinds[kind] = list.length;
  report.copyFields[kind] = {
    templates: list.length, commonPerTemplate: common, ownTotal: own,
    fieldSlots: perTemplate.reduce((a, b) => a + b, 0),
    minPerTemplate: Math.min(...perTemplate), maxPerTemplate: Math.max(...perTemplate),
  };
  totalFields += report.copyFields[kind].fieldSlots;
}
report.copyFields.totalSlots = totalFields;
report.copyFields.uniqueOwn = Object.values(TEMPLATE_COPY).reduce((n, a) => n + a.length, 0);

let heroSlots = 0, productSlots = 0;
const photoIds = new Map();
const canon = (u) => (u.match(/images\.pexels\.com\/photos\/(\d+)/)?.[1]
  ? `pexels:${u.match(/images\.pexels\.com\/photos\/(\d+)/)[1]}`
  : u.match(/images\.unsplash\.com\/(photo-[\w-]+)/)?.[1]
    ? `unsplash:${u.match(/images\.unsplash\.com\/(photo-[\w-]+)/)[1]}`
    : u.split('?')[0]);
for (const id of ids) {
  const g = gallery[id];
  if (!g) { report.exceptions.push(`missing galleryLite ${id}`); continue; }
  heroSlots += 1;
  const all = [g.meta.previewImage, ...g.products.map((p) => p.imageUrl)];
  productSlots += g.products.length;
  if (g.products.length !== 20) report.exceptions.push(`${id} products=${g.products.length}`);
  for (const u of all) {
    const c = canon(u);
    if (photoIds.has(c)) report.exceptions.push(`duplicate image ${c} in ${photoIds.get(c)} + ${id}`);
    photoIds.set(c, id);
  }
}
report.images = { heroSlots, productSlots, totalSlots: heroSlots + productSlots, uniquePhotos: photoIds.size };

// Source-level image surfaces across storefront components.
const surfaces = { img: 0, pictureSource: 0, svgImage: 0, videoPoster: 0, bgInline: 0, carouselClone: 0 };
const walk = (dir) => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]);
for (const f of walk('src/components/storefront').filter((f) => f.endsWith('.tsx'))) {
  const s = read(f);
  surfaces.img += (s.match(/<img[\s>]/g) ?? []).length;
  surfaces.pictureSource += (s.match(/<picture|<source/g) ?? []).length;
  surfaces.svgImage += (s.match(/<image[\s>]/g) ?? []).length;
  surfaces.videoPoster += (s.match(/poster=/g) ?? []).length;
  surfaces.bgInline += (s.match(/backgroundImage:/g) ?? []).length;
  surfaces.carouselClone += (s.match(/aria-hidden=\{half|aria-hidden="true"[^>]*>\s*\{|repeat\(3\)/g) ?? []).length;
}
report.images.sourceSurfaces = surfaces;
report.proGating = {
  special: [...SPECIAL_TEMPLATE_IDS].length,
  specialStandardAllowed: [...SPECIAL_TEMPLATE_IDS].filter((id) => planAllowsTemplate('standard', id)).length,
  specialProAllowed: [...SPECIAL_TEMPLATE_IDS].filter((id) => planAllowsTemplate('pro', id)).length,
  flexibleStandardAllowed: byKind.generic.concat(byKind.paradigm).filter((id) => planAllowsTemplate('standard', id)).length,
};
report.monolithCopy = {
  newCtaInRegistry: (TEMPLATE_COPY.monolith ?? []).includes('تسوق تشكيلة الدروب'),
  oldCtaInRegistry: (TEMPLATE_COPY.monolith ?? []).includes('تسوق الدروب'),
  voidDropContext: (TEMPLATE_COPY['void-raw'] ?? []).some((x) => x.includes('تشكيلة الدروب المحدودة')),
};
const atelier = gallery.atelier;
report.atelier = {
  products: atelier.products.length,
  categories: atelier.categories,
  modestIds: atelier.products.slice(5, 10).map((p) => p.imageUrl.match(/photos\/(\d+)/)[1]),
  revealingIdsPresent: ['11203484', '12633690', '35538618', '19895956', '15591288']
    .filter((x) => JSON.stringify(atelier).includes(x)),
};

// ---------------- runtime (headless CDP) ----------------
async function runtime() {
  const dist = join(root, 'dist');
  if (!existsSync(join(dist, 'index.html'))) throw new Error('dist missing — npm run build first');
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
  const server = createServer((req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/') path = '/index.html';
    const file = join(dist, path);
    if (existsSync(file) && !file.endsWith('/')) {
      res.writeHead(200, { 'content-type': mime[extname(file)] ?? 'application/octet-stream' });
      res.end(readFileSync(file));
    } else { res.writeHead(404); res.end('nf'); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const chromeBin = process.env.CHROME_BIN
    ?? `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell`;
  const chrome = spawn(chromeBin, ['--headless', '--disable-gpu', '--no-sandbox',
    '--remote-debugging-port=0', `--user-data-dir=/tmp/editability-scan-profile`, 'about:blank'],
    { stdio: ['ignore', 'pipe', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    chrome.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) resolve(m[1]);
    });
    setTimeout(() => reject(new Error('chrome start timeout: ' + buf.slice(0, 400))), 20000);
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
  const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (method, params) => send(method, params, sessionId);
  await cdp('Page.enable');
  await cdp('Runtime.enable');
  const evaluate = async (expression) => {
    const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
    return r.result?.result?.value;
  };
  const goto = async (hash, width, height) => {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
    await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/${hash}` });
    await new Promise((r) => setTimeout(r, 1100));
  };

  const demo = { scanned: 0, failures: [], totals: { img: 0, bg: 0, svgImage: 0, poster: 0, textFields: 0, marqueeAnimated: 0, marqueeStatic: 0 }, overflow390: [] };
  for (const id of ids) {
    try {
      await goto(`#/demo/${id}`, 390, 844);
      const scan = await evaluate(`(() => {
        const imgs = document.querySelectorAll('img').length;
        let bg = 0;
        document.querySelectorAll('div,section,header,article,figure,a,span').forEach((el) => {
          if (el.offsetWidth >= 72 && el.offsetHeight >= 48 && getComputedStyle(el).backgroundImage.includes('url(')) bg++;
        });
        const fields = new Set();
        document.querySelectorAll('h1,h2,h3,h4,p,button,a,li,figcaption,span').forEach((el) => {
          const t = (el.textContent || '').trim();
          if (t && t.length <= 800 && el.children.length === 0) fields.add(t);
        });
        const tracks = [...document.querySelectorAll('.eo-marquee-track,.fx-marquee-track,.header-ticker-track,.sp-marquee-track,.riwaq-track,.at-rail-track')];
        return {
          img: imgs, bg,
          svgImage: document.querySelectorAll('image').length,
          poster: document.querySelectorAll('video[poster]').length,
          textFields: fields.size,
          marquee: tracks.map((t) => getComputedStyle(t).animationName),
          overflow: document.documentElement.scrollWidth - 390,
          title: document.title,
          bodyText: (document.body.innerText || '').length,
        };
      })()`);
      demo.scanned += 1;
      demo.totals.img += scan.img; demo.totals.bg += scan.bg;
      demo.totals.svgImage += scan.svgImage; demo.totals.poster += scan.poster;
      demo.totals.textFields += scan.textFields;
      for (const name of scan.marquee) {
        if (name && name !== 'none') demo.totals.marqueeAnimated += 1;
        else demo.totals.marqueeStatic += 1;
      }
      if (scan.overflow > 1) demo.overflow390.push(`${id}:${scan.overflow}`);
      if (scan.bodyText < 40) demo.failures.push(`${id}:empty-render`);
    } catch (e) {
      demo.failures.push(`${id}:${String(e).slice(0, 160)}`);
    }
  }
  report.runtime = demo;

  // Studio interaction probes at 1440.
  await goto('#/studio', 1440, 900);
  await new Promise((r) => setTimeout(r, 2500));
  const studio = await evaluate(`(async () => {
    const out = {};
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const help = document.querySelector('[data-studio-help]');
    out.helpVisible = !!help && help.offsetParent !== null;
    if (help) { help.click(); await sleep(300); }
    out.hintShown = document.body.innerText.includes('دوس على أي نص');
    const toggle = document.querySelector('[data-studio-side-toggle]');
    out.sideToggleVisible = !!toggle && toggle.offsetParent !== null;
    const stageBefore = document.querySelector('[data-studio-stage]')?.offsetWidth ?? 0;
    if (toggle) { toggle.click(); await sleep(400); }
    const stageAfter = document.querySelector('[data-studio-stage]')?.offsetWidth ?? 0;
    out.stageBefore = stageBefore; out.stageAfter = stageAfter;
    out.controlsHidden = getComputedStyle(document.querySelector('[data-studio-controls]')).display === 'none';
    if (toggle) { toggle.click(); await sleep(400); }
    out.controlsBack = getComputedStyle(document.querySelector('[data-studio-controls]')).display !== 'none';
    out.headerHeight = document.querySelector('header')?.offsetHeight ?? 0;
    // Tap a hero headline word -> whole-field editor value.
    const editor = document.querySelector('[data-inline-editor]');
    out.inlineEditorMounted = !!editor;
    if (editor) {
      const h = editor.querySelector('h1,h2');
      const word = h?.querySelector('span') ?? h;
      if (word) {
        word.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 700, clientY: 300 }));
        await sleep(300);
        const ta = document.querySelector('[data-inline-ui] textarea');
        out.tapFieldValue = ta?.value ?? null;
        out.headlineText = (h.textContent || '').trim();
        out.tapWholeField = !!ta && ta.value.trim() === out.headlineText;
        document.querySelectorAll('[data-inline-ui] button').forEach((b) => { if (b.textContent.trim() === 'إلغاء') b.click(); });
        await sleep(200);
      }
      // Long-press the hero surface (img or bg) -> image sheet.
      const heroImg = editor.querySelector('img');
      const target = heroImg ?? editor.querySelector('section,div');
      if (target) {
        target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 700, clientY: 300, pointerId: 1 }));
        await sleep(800);
        out.longPressSheet = document.body.innerText.includes('تبديل الصورة دي');
        target.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 700, clientY: 300, pointerId: 1 }));
      }
    }
    out.overflow1440 = document.documentElement.scrollWidth - 1440;
    return out;
  })()`);
  report.studio = studio;
  ws.close();
  chrome.kill();
  server.close();
}

if (process.argv.includes('--runtime')) await runtime();
console.log(JSON.stringify(report, null, 1));
if (report.exceptions.length) process.exitCode = 2;
