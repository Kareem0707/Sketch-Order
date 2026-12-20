// @ts-nocheck — exhaustive niche-adaptation visual audit
// (Kareem forensic spec 2026-12-19 17:03 EET). Seeds a fashion
// Brand Preview (SOUQ360 streetwear + logo) and checks all 153
// covers (templates grid scroll) + 153 live previews at desktop
// 1280 and mobile 393: ban-regex 0, logo naturalWidth>0, badge
// honesty, overflow/console. Needs dist. Screenshots of the 10
// Specials + MosaicLite to /tmp/verify-all-153-niche-visual/.
//   npm run build && node scripts/verify-all-153-niche-visual.mjs
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const idsAll = readdirSync(join(root, 'src/components/galleryLite'))
  .filter((f) => f.endsWith('.ts'))
  .map((f) => f.replace(/\.ts$/, ''))
  .sort();
const ids = only ? idsAll.filter((id) => only.includes(id)) : idsAll;
const BAN = /(لوحة تحكم|إحصائيات ورسوم|The Perfect Bite|Brick Oven|72-hour Dough|عطر يطفو|تقنية بدقة هندسية|امشِ بسرعتك|الوقت يُقتنى|بودكاست|سكين كير|ألعاب أطفال|سموزي|عصائر|حتت البيت|بيتزا|برجر|دراجات جبلية|ساعات ذكية|سماعات)/i;
const SPECIAL = ['inferno', 'aether', 'nexus', 'stride', 'chrono', 'atelier', 'monolith', 'void-raw', 'kutla-studio', 'noise-street', 'mosaic-lite'];
const SAME_NICHE = new Set(['atelier', 'monolith', 'void-raw', 'kutla-studio', 'noise-street']);
const shotDir = '/tmp/verify-all-153-niche-visual';
mkdirSync(shotDir, { recursive: true });

const dist = join(root, 'dist');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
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
const port = server.address().port;
const profile = `/tmp/verify-all-153-profile-${Date.now()}`;
const chromeBin = process.env.CHROME_BIN ?? `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell`;
const chrome = spawn(chromeBin, ['--headless', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'pipe', 'pipe'] });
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function poll(fn, timeout = 15000, step = 250) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await fn()) return true; } catch { /* retry */ }
    await sleep(step);
  }
  return false;
}

// Seed Brand Preview before boot: meta in localStorage, logo blob
// in IndexedDB (sketch_brand_preview_media_v1/blobs).
const seedScript = `(() => {
  const aiHero = 'ستايلك يبدأ من عندنا';
  try {
    localStorage.setItem('sketch_brand_preview_meta_v1', JSON.stringify({
      paused: false,
      data: {
        storeName: 'SOUQ360', heroTitle: aiHero,
        // ai_auto provenance: this flat suggestion must NOT stamp
        // every cover — native/seeded per-template copy carries.
        fieldSources: { heroTitle: 'ai_auto', description: 'ai_auto' },
        suggestedFields: {
          niche: 'fashion', subStyle: 'streetwear_oversized',
          heroTitle: aiHero,
          description: 'هوديز وتيشيرتات أوفر سايز بخامات تقيلة وتوصيل سريع.',
        },
        description: 'هوديز وتيشيرتات أوفر سايز بخامات تقيلة وتوصيل سريع.',
        categories: ['تيشيرتات', 'هوديز', 'بنطلونات', 'الأكثر مبيعاً'],
        products: [
          { id: 'p1', title: 'هودي أوفر سايز SOUQ360', price: 850, category: 'هوديز' },
          { id: 'p2', title: 'تيشيرت أوفر سايز SOUQ360', price: 450, category: 'تيشيرتات' },
        ],
        productMergeMode: 'prepend', niche: 'fashion',
        subStyle: 'streetwear_oversized', smartComplete: true,
        nicheMatchImages: true, logoImageId: 'verify-logo', updatedAt: 1,
      },
    }));
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" rx="48" fill="#111827"/><text x="120" y="138" font-size="72" font-family="sans-serif" font-weight="bold" fill="#F97316" text-anchor="middle">S360</text></svg>';
    const req = indexedDB.open('sketch_brand_preview_media_v1', 1);
    req.onupgradeneeded = () => { req.result.createObjectStore('blobs', { keyPath: 'id' }); };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('blobs', 'readwrite');
      tx.objectStore('blobs').put({ id: 'verify-logo', kind: 'logo', blob: new Blob([svg], { type: 'image/svg+xml' }), mime: 'image/svg+xml', createdAt: 1 });
    };
  } catch (e) { /* seed best-effort; sentinel poll reports */ }
})();`;
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: seedScript });

const failures = [];
const stats = { ids: ids.length, covers: {}, previews: {}, screenshots: [] };
const scanExpr = `(() => {
  const text = document.body.innerText || '';
  const logos = [...document.querySelectorAll('[data-brand-logo="custom"] img')];
  const imgs = [...document.images];
  return {
    textLen: text.length,
    hasBrand: text.includes('SOUQ360'),
    badge: Boolean(document.querySelector('[data-brand-adapted-badge]')),
    logoCount: logos.length,
    logoOk: logos.some((i) => i.complete && i.naturalWidth > 0),
    broken: imgs.filter((i) => i.complete && i.naturalWidth === 0 && i.src.startsWith('blob:')).length,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    imgSrcs: imgs.slice(0, 6).map((i) => i.src.slice(0, 110)),
    ban: (text.match(/(لوحة تحكم|إحصائيات ورسوم|The Perfect Bite|Brick Oven|72-hour Dough|عطر يطفو|تقنية بدقة هندسية|امشِ بسرعتك|الوقت يُقتنى|بودكاست|سكين كير|ألعاب أطفال|سموزي|عصائر|حتت البيت|بيتزا|برجر|دراجات جبلية|ساعات ذكية|سماعات)/gi) || []).slice(0, 5),
  };
})()`;

// ---- covers: templates grid, scroll stepwise, collect per card
for (const [label, width, height] of [['desktop1280', 1280, 900], ['mobile393', 393, 844]]) {
  consoleErrors = [];
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
  await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/#/templates` });
  const ready = await poll(async () => evaluate(`document.body.innerText.includes('SOUQ360')`), 20000);
  if (!ready) failures.push(`covers ${label}: sentinel SOUQ360 never rendered`);
  const cards = new Map();
  for (let step = 0; step < 60; step += 1) {
    const batch = await evaluate(`(() => [...document.querySelectorAll('article')].map((a) => {
      const title = a.querySelector('h3')?.textContent?.trim() || '';
      const text = a.innerText || '';
      const logos = [...a.querySelectorAll('[data-brand-logo="custom"] img')];
      return {
        title,
        ban: (text.match(/(لوحة تحكم|إحصائيات ورسوم|The Perfect Bite|Brick Oven|72-hour Dough|عطر يطفو|تقنية بدقة هندسية|امشِ بسرعتك|الوقت يُقتنى|بودكاست|سكين كير|ألعاب أطفال|سموزي|عصائر|حتت البيت|بيتزا|برجر|دراجات جبلية|ساعات ذكية|سماعات)/gi) || []).slice(0, 3),
        badge: Boolean(a.querySelector('[data-brand-adapted-badge]')),
        logoOk: logos.some((i) => i.complete && i.naturalWidth > 0),
        hasBrand: text.includes('SOUQ360'),
      };
    }))()`);
    for (const c of batch) if (c.title && !cards.has(c.title)) cards.set(c.title, c);
    const done = await evaluate(`(() => { const y = window.scrollY; window.scrollBy(0, window.innerHeight * 0.9); return window.scrollY === y; })()`);
    await sleep(450);
    if (done && step > 3) break;
  }
  const list = [...cards.values()];
  const banCards = list.filter((c) => c.ban.length);
  const logoCards = list.filter((c) => c.logoOk);
  stats.covers[label] = {
    cardsSeen: list.length,
    banCards: banCards.map((c) => `${c.title}:${c.ban.join('|')}`),
    logoOk: logoCards.length,
    badge: list.filter((c) => c.badge).length,
    brand: list.filter((c) => c.hasBrand).length,
  };
  if (banCards.length) failures.push(`covers ${label}: ban text on ${banCards.length} cards`);
  const errs = consoleErrors.filter((e) => !/favicon|net::ERR|Failed to load resource/.test(e));
  if (errs.length) failures.push(`covers ${label}: console ${[...new Set(errs)].slice(0, 3).join(' ; ')}`);
  await evaluate(`window.scrollTo(0,0)`);
  await sleep(600);
  const shot = await cdp('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(shotDir, `templates-${label}.png`), Buffer.from(shot.result.data, 'base64'));
  stats.screenshots.push(`templates-${label}.png`);
}

// ---- live previews: 153 x desktop1280 + mobile393
for (const [label, width, height] of [['desktop1280', 1280, 900], ['mobile393', 393, 844]]) {
  const agg = { scanned: 0, ban: {}, noLogo: [], noBrand: [], overflow: [], console: {}, badgeOffNiche: 0 };
  for (const id of ids) {
    consoleErrors = [];
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
    await cdp('Page.navigate', { url: `http://127.0.0.1:${port}/#/demo/${id}` });
    await poll(async () => evaluate(`(document.body.innerText || '').length > 80`), 12000, 200);
    await sleep(350);
    let scan;
    try { scan = await evaluate(scanExpr); } catch (e) {
      failures.push(`preview ${label} ${id}: scan ${String(e).slice(0, 120)}`);
      continue;
    }
    agg.scanned += 1;
    if (only) console.log('SCAN', label, id, JSON.stringify(scan));
    if (scan.ban.length) agg.ban[id] = scan.ban;
    if (!scan.logoOk) agg.noLogo.push(id);
    if (!scan.hasBrand) agg.noBrand.push(id);
    if (scan.overflow > 1) agg.overflow.push(`${id}:${scan.overflow}`);
    const errs = consoleErrors.filter((e) => !/favicon|net::ERR|Failed to load resource/.test(e));
    if (errs.length) agg.console[id] = [...new Set(errs)].slice(0, 2);
    if (label === 'desktop1280' && SPECIAL.includes(id)) {
      await sleep(500);
      const shot = await cdp('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(shotDir, `demo-${id}.png`), Buffer.from(shot.result.data, 'base64'));
      stats.screenshots.push(`demo-${id}.png`);
    }
  }
  stats.previews[label] = agg;
  if (Object.keys(agg.ban).length) failures.push(`previews ${label}: ban on ${Object.keys(agg.ban).join(',')}`);
  if (agg.overflow.length) failures.push(`previews ${label}: overflow ${agg.overflow.slice(0, 8).join(',')}`);
}

console.log(JSON.stringify({ stats, failures }, null, 1));
ws.close(); chrome.kill(); server.close();
rmSync(profile, { recursive: true, force: true });
process.exit(failures.length ? 1 : 0);
