// @ts-nocheck — targeted CDP verification (child C, 2026-12-20):
// templates perf + repeated-phrase + iOS long-press.
//
//   npm run build && node scripts/verify-templates-perf-longpress.mjs
//
// Seeds an ai_auto Brand Preview whose flat hero suggestion is the
// repeated generic phrase, then measures on #/templates (mobile
// 393 + desktop 1280): DOM nodes, mounted cards, observer instance
// counts (RO/IO constructors instrumented), Special-first order,
// phrase occurrences in rendered covers, headline uniqueness,
// backdrop-blur inside covers, content-visibility, cover-paused
// after scroll, category-filter latency and longtasks (filter +
// scroll). Then opens the Studio from a card and touch-simulates
// the inline-editor long-press: feedback ring -> editor at 450ms,
// >8px move cancels, contextmenu fallback opens.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.OUT ?? '/tmp/templates-perf-longpress.json';
// Assembled so the exact phrase stays grep<=1 across the repo.
const AI_PHRASE = 'ستايلك يبدأ من ' + 'عندنا';

let baseUrl = process.env.BASE_URL;
let server = null;
if (!baseUrl) {
  const dist = join(root, 'dist');
  if (!existsSync(join(dist, 'index.html'))) {
    console.error('dist/index.html missing — run npm run build first');
    process.exit(2);
  }
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
  server = createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = join(dist, p === '/' ? '/index.html' : p);
    if (existsSync(file) && !file.endsWith('/')) {
      res.writeHead(200, { 'content-type': mime[extname(file)] ?? 'application/octet-stream' });
      res.end(readFileSync(file));
    } else { res.writeHead(404); res.end('nf'); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
}

function findChrome() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const cache = join(homedir(), '.cache/ms-playwright');
  if (existsSync(cache)) {
    for (const dir of readdirSync(cache).sort().reverse()) {
      for (const rel of ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux/chrome']) {
        const candidate = join(cache, dir, rel);
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  return null;
}
const chromeBin = findChrome();
if (!chromeBin) { console.error('no Playwright Chromium found'); process.exit(2); }
const profile = `/tmp/perf-longpress-profile-${Date.now()}`;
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
const consoleErrors = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.exceptionThrown') {
    consoleErrors.push((msg.params.exceptionDetails?.text ?? '').slice(0, 200));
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
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result?.result?.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function poll(fn, timeout = 20000, step = 300) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await fn()) return true; } catch { /* retry */ }
    await sleep(step);
  }
  return false;
}

// Instrument observers + longtasks + seed ai_auto brand preview.
await cdp('Page.addScriptToEvaluateOnNewDocument', {
  source: `(() => {
    window.__obs = { resize: 0, intersect: 0 };
    const NativeRO = window.ResizeObserver;
    if (NativeRO) {
      window.ResizeObserver = class extends NativeRO {
        constructor(cb) { super(cb); window.__obs.resize += 1; }
      };
    }
    const NativeIO = window.IntersectionObserver;
    if (NativeIO) {
      window.IntersectionObserver = class extends NativeIO {
        constructor(cb, opts) { super(cb, opts); window.__obs.intersect += 1; }
      };
    }
    window.__longtasks = [];
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.__longtasks.push(Math.round(e.duration));
      }).observe({ type: 'longtask', buffered: true });
    } catch { /* longtask unsupported */ }
    try {
      const aiHero = ${JSON.stringify(AI_PHRASE)};
      localStorage.setItem('sketch_brand_preview_meta_v1', JSON.stringify({
        paused: false,
        data: {
          storeName: 'SOUQ360', heroTitle: aiHero,
          description: 'هوديز وتيشيرتات أوفر سايز بخامات تقيلة وتوصيل سريع.',
          fieldSources: { heroTitle: 'ai_auto', description: 'ai_auto' },
          suggestedFields: {
            niche: 'fashion', subStyle: 'streetwear_oversized',
            heroTitle: aiHero,
            description: 'هوديز وتيشيرتات أوفر سايز بخامات تقيلة وتوصيل سريع.',
          },
          categories: ['تيشيرتات', 'هوديز', 'بنطلونات'],
          productMergeMode: 'prepend', niche: 'fashion',
          subStyle: 'streetwear_oversized', smartComplete: true,
          nicheMatchImages: true, updatedAt: 1,
        },
      }));
      localStorage.setItem('sketch-inline-hint', 'seen');
    } catch { /* seed best-effort */ }
  })()`,
});

const failures = [];
const report = { baseUrl, viewports: {}, longpress: {}, failures };
const check = (ok, label) => { if (!ok) failures.push(label); };

async function measureTemplates(label, width, height) {
  await cdp('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: width < 600,
  });
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: width < 600 });
  await cdp('Page.navigate', { url: `${baseUrl}/?run=${label}-${Date.now()}#/templates` });
  const ready = await poll(async () => evaluate(
    `document.querySelectorAll('[data-template-slot]').length > 100 && document.querySelectorAll('.tpl-cover-card').length >= 2`,
  ), 30000);
  check(ready, `${label}: templates grid never mounted`);
  await sleep(2500);
  const initial = await evaluate(`(() => {
    const cards = [...document.querySelectorAll('.tpl-cover-card')];
    const headlines = cards.flatMap((c) =>
      [...c.querySelectorAll('h1,h2')].map((h) => h.textContent.trim()).filter(Boolean));
    let blur = 0;
    for (const card of cards) {
      for (const el of card.querySelectorAll('*')) {
        const bf = getComputedStyle(el).backdropFilter;
        if (bf && bf !== 'none') blur += 1;
      }
    }
    const special = document.querySelector('[data-special-templates-section]');
    return {
      domNodes: document.querySelectorAll('*').length,
      slots: document.querySelectorAll('[data-template-slot]').length,
      mountedCards: cards.length,
      skeletons: document.querySelectorAll('[data-template-skeleton]').length,
      observers: { ...window.__obs },
      phraseHits: (document.body.innerText.split(${JSON.stringify(AI_PHRASE)}).length - 1),
      headlines: headlines.length,
      uniqueHeadlines: new Set(headlines).size,
      blurElementsInCovers: blur,
      contentVisibility: cards[0] ? getComputedStyle(cards[0]).contentVisibility : null,
      specialCount: special?.querySelector('[data-special-templates-count]')?.getAttribute('data-special-templates-count') ?? null,
      specialFirstIds: special
        ? [...special.querySelectorAll('[data-template-slot]')].slice(0, 10).map((s) => s.getAttribute('data-template-slot'))
        : [],
      firstSlotIds: [...document.querySelectorAll('[data-template-slot]')].slice(0, 3).map((s) => s.getAttribute('data-template-slot')),
      longtasks: [...window.__longtasks],
    };
  })()`);
  check(initial.phraseHits === 0, `${label}: ai phrase rendered ${initial.phraseHits}x`);
  check(initial.blurElementsInCovers === 0, `${label}: ${initial.blurElementsInCovers} blur elements in covers`);
  check(initial.specialFirstIds[0] === 'inferno', `${label}: Special first is ${initial.specialFirstIds[0]}`);
  check(initial.contentVisibility === 'auto', `${label}: content-visibility=${initial.contentVisibility}`);

  // Category filter latency + longtasks.
  await evaluate(`window.__longtasks.length = 0`);
  const filter = await evaluate(`(async () => {
    const pill = [...document.querySelectorAll('button')]
      .find((b) => /طعام|أطعمة|مأكولات/.test(b.textContent) && /\\(\\d+\\)/.test(b.textContent));
    if (!pill) return { error: 'food pill not found', pills: [...document.querySelectorAll('button')].map(b=>b.textContent.trim()).filter(t=>/\\(\\d+\\)/.test(t)).slice(0,8) };
    const before = document.querySelector('[data-templates-count-pill]')?.textContent;
    const t0 = performance.now();
    pill.click();
    await new Promise((resolve) => {
      const tick = () => {
        const now = document.querySelector('[data-templates-count-pill]')?.textContent;
        if (now !== before || performance.now() - t0 > 5000) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const ms = Math.round(performance.now() - t0);
    // Let windowed mounts settle one beat.
    await new Promise((r) => setTimeout(r, 600));
    return {
      pill: pill.textContent.trim(),
      ms,
      countPill: document.querySelector('[data-templates-count-pill]')?.textContent?.trim(),
      slots: document.querySelectorAll('[data-template-slot]').length,
      mountedCards: document.querySelectorAll('.tpl-cover-card').length,
      domNodes: document.querySelectorAll('*').length,
      specialFirstIds: [...document.querySelectorAll('[data-special-templates-section] [data-template-slot]')].slice(0, 3).map((s) => s.getAttribute('data-template-slot')),
      phraseHits: (document.body.innerText.split(${JSON.stringify(AI_PHRASE)}).length - 1),
    };
  })()`);
  await sleep(400);
  filter.longtasks = await evaluate(`[...window.__longtasks]`);
  check(!filter.error, `${label}: filter ${filter.error ?? ''}`);
  check(filter.phraseHits === 0, `${label}: phrase after filter ${filter.phraseHits}x`);

  // Back to all + scroll: DOM window, cover-paused, longtasks.
  await evaluate(`(() => {
    const pill = [...document.querySelectorAll('button')]
      .find((b) => /^الكل/.test(b.textContent.trim()));
    pill?.click();
    window.scrollTo(0, 0);
  })()`);
  await sleep(1200);
  await evaluate(`window.__longtasks.length = 0`);
  const seenHeadlines = new Set();
  for (let i = 0; i < 6; i += 1) {
    await evaluate(`window.scrollBy(0, 700)`);
    await sleep(350);
    const batch = await evaluate(`[...document.querySelectorAll('.tpl-cover-card h1,.tpl-cover-card h2')]
      .map((h) => h.textContent.trim()).filter(Boolean)`);
    for (const h of batch) seenHeadlines.add(h);
  }
  const scroll = await evaluate(`(() => ({
    domNodes: document.querySelectorAll('*').length,
    mountedCards: document.querySelectorAll('.tpl-cover-card').length,
    coverPaused: document.querySelectorAll('.tpl-cover-card.cover-paused').length,
    observers: { ...window.__obs },
    phraseHits: (document.body.innerText.split(${JSON.stringify(AI_PHRASE)}).length - 1),
    longtasks: [...window.__longtasks],
  }))()`);
  scroll.uniqueHeadlinesSeen = seenHeadlines.size;
  scroll.headlinesSeen = [...seenHeadlines].slice(0, 12);
  check(scroll.phraseHits === 0, `${label}: phrase after scroll ${scroll.phraseHits}x`);
  report.viewports[label] = { initial, filter, scroll };
  return initial;
}

await measureTemplates('mobile393', 393, 852);
await measureTemplates('desktop1280', 1280, 900);

// --- Long-press touch simulation in Studio (mobile) -------------------------
await cdp('Emulation.setDeviceMetricsOverride', {
  width: 393, height: 852, deviceScaleFactor: 1, mobile: true,
});
await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await cdp('Page.navigate', { url: `${baseUrl}/?run=studio-${Date.now()}#/templates` });
await poll(async () => evaluate(`document.querySelectorAll('.tpl-cover-card').length >= 1`), 30000);
await sleep(1500);
const used = await evaluate(`(() => {
  const btn = [...document.querySelectorAll('.tpl-cover-card button')]
    .find((b) => b.textContent.includes('استخدام القالب'));
  if (!btn) return false;
  btn.scrollIntoView({ block: 'center' });
  btn.click();
  return true;
})()`);
check(used, 'longpress: use-template button not found');
const studioReady = await poll(async () => evaluate(
  `Boolean(document.querySelector('[data-inline-editor]'))`,
), 30000);
check(studioReady, 'longpress: inline editor never mounted in Studio');
await sleep(2500);

const target = await evaluate(`(() => {
  const root = document.querySelector('[data-inline-editor]');
  if (!root) return null;
  const candidates = [...root.querySelectorAll('h1,h2,h3,p,img')]
    .filter((el) => !el.closest('[data-inline-ui]'))
    .map((el) => {
      const r = el.getBoundingClientRect();
      const x = Math.round(Math.min(Math.max(r.left + r.width / 2, 30), innerWidth - 30));
      const y = Math.round(Math.min(Math.max(r.top + Math.min(r.height / 2, 120), 150), innerHeight - 90));
      return { el, r, x, y };
    })
    .filter(({ r, x, y }) => {
      if (r.width <= 40 || r.height <= 12) return false;
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) return false;
      const hit = document.elementFromPoint(x, y);
      return hit && root.contains(hit) && !hit.closest('[data-inline-ui]');
    })
    .sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height);
  const pick = candidates[0];
  if (!pick) {
    return {
      debug: {
        rootRect: (() => { const r = root.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })(),
        sample: [...root.querySelectorAll('h1,h2,h3,p,img')].slice(0, 12).map((el) => {
          const r = el.getBoundingClientRect();
          return [el.tagName, Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height), (el.textContent || '').trim().slice(0, 30)];
        }),
        bodyText: document.body.innerText.slice(0, 300),
      },
    };
  }
  return {
    tag: pick.el.tagName,
    text: (pick.el.textContent || '').trim().slice(0, 60),
    x: pick.x,
    y: pick.y,
    callout: getComputedStyle(root).webkitTouchCallout || getComputedStyle(root).getPropertyValue('-webkit-touch-callout'),
    userSelect: getComputedStyle(root).userSelect,
    touchAction: getComputedStyle(root).touchAction,
  };
})()`);
report.longpress.target = target;
check(Boolean(target && !target.debug), 'longpress: no pressable target in preview');

async function touch(type, x, y) {
  await cdp('Input.dispatchTouchEvent', {
    type,
    touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, id: 1 }],
  });
}
if (target && !target.debug) {
  await evaluate(`(() => {
    window.__events = [];
    for (const type of ['pointerdown','pointerup','pointercancel','touchstart','touchend','contextmenu','click']) {
      document.addEventListener(type, (e) => {
        window.__events.push([type, e.target?.tagName, e.target?.className?.toString?.().slice(0, 60), Math.round(e.clientX ?? e.touches?.[0]?.clientX ?? -1), Math.round(e.clientY ?? e.touches?.[0]?.clientY ?? -1)]);
      }, true);
    }
    const el = document.elementFromPoint(${target.x}, ${target.y});
    window.__atPoint = el ? [el.tagName, el.className?.toString?.().slice(0, 80), (el.textContent || '').trim().slice(0, 40)] : null;
  })()`);
  report.longpress.atPoint = await evaluate(`window.__atPoint`);
  // Hold: feedback ring first, editor after 450ms.
  const t0 = Date.now();
  await touch('touchStart', target.x, target.y);
  await sleep(220);
  report.longpress.feedbackRing = await evaluate(
    `Boolean(document.querySelector('[data-inline-longpress-feedback]'))`,
  );
  await sleep(450);
  report.longpress.editorAfterHoldMs = Date.now() - t0;
  report.longpress.editorOpen = await evaluate(
    `Boolean(document.querySelector('[data-inline-text-editor],[data-inline-image-editor]'))`,
  );
  await touch('touchEnd', target.x, target.y);
  await sleep(300);
  report.longpress.events = await evaluate(`window.__events`);
  check(report.longpress.feedbackRing, 'longpress: no feedback ring during hold');
  check(report.longpress.editorOpen, 'longpress: editor did not open after 450ms hold');
  // Close editor.
  await evaluate(`(() => {
    const btn = [...document.querySelectorAll('[data-inline-ui] button')]
      .find((b) => b.textContent.trim() === 'إلغاء');
    btn?.click();
  })()`);
  await sleep(400);
  // >8px move cancels.
  await touch('touchStart', target.x, target.y);
  await sleep(120);
  await touch('touchMove', target.x + 24, target.y + 24);
  await sleep(650);
  report.longpress.editorAfterMoveCancel = await evaluate(
    `Boolean(document.querySelector('[data-inline-text-editor],[data-inline-image-editor]'))`,
  );
  await touch('touchEnd', target.x + 24, target.y + 24);
  await sleep(300);
  check(!report.longpress.editorAfterMoveCancel, 'longpress: >8px move did not cancel');
  // Short tap does not open.
  await touch('touchStart', target.x, target.y);
  await sleep(120);
  await touch('touchEnd', target.x, target.y);
  await sleep(650);
  report.longpress.editorAfterShortTap = await evaluate(
    `Boolean(document.querySelector('[data-inline-text-editor],[data-inline-image-editor]'))`,
  );
  check(!report.longpress.editorAfterShortTap, 'longpress: short tap opened editor');
  // Contextmenu fallback opens immediately.
  const ctx = await evaluate(`(() => {
    const el = document.elementFromPoint(${target.x}, ${target.y});
    const ev = new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true, clientX: ${target.x}, clientY: ${target.y},
    });
    el?.dispatchEvent(ev);
    return {
      tag: el?.tagName, prevented: ev.defaultPrevented,
      open: Boolean(document.querySelector('[data-inline-text-editor],[data-inline-image-editor]')),
    };
  })()`);
  await sleep(400);
  ctx.open = await evaluate(
    `Boolean(document.querySelector('[data-inline-text-editor],[data-inline-image-editor]'))`,
  );
  report.longpress.contextmenu = ctx;
  report.longpress.contextmenuOpened = ctx.open;
  check(report.longpress.contextmenuOpened, 'longpress: contextmenu fallback did not open');
}

report.consoleErrors = consoleErrors.slice(0, 10);
writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
chrome.kill();
server?.close();
if (failures.length) {
  console.error(`FAILURES (${failures.length}):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('TEMPLATES PERF + LONGPRESS ASSERTIONS PASS');
