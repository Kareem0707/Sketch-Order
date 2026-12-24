// @ts-nocheck
// Prompt2 proof (2026-12-24): studio header <=64 no clip, seal mascot
// <=24 (latest explicit), sized CTA cart isolation, EN dir + zero
// Arabic currency. Serves dist/, drives Playwright Chromium headless
// shell over CDP (no playwright npm pkg). Build first: npx vite build.
// Exit 1 on any FAIL. External (tunnel/fonts/images) never fails.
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
if (!bin) { console.error('chromium headless shell not found'); process.exit(2); }
const profile = join(tmpdir(), `prompt2-profile-${Date.now()}`);
mkdirSync(profile, { recursive: true });
const chrome = spawn(bin, ['--headless', '--disable-gpu', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'pipe', 'pipe'] });
const wsUrl = await new Promise((res, rej) => {
  let b = '';
  chrome.stderr.on('data', (d) => { b += d; const m = b.match(/DevTools listening on (ws:\/\/\S+)/); if (m) res(m[1]); });
  setTimeout(() => rej(new Error('chromium timeout ' + b.slice(0, 300))), 20000);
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
const cdp = (method, params = {}) => send(method, params, sessionId);
await cdp('Page.enable'); await cdp('Runtime.enable');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = async (expr) => {
  const m = await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (m.result?.exceptionDetails) throw new Error(String(m.result.exceptionDetails.exception?.description ?? 'eval').slice(0, 300));
  return m.result?.result?.value;
};
const waitFor = async (expr, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(`!!(${expr})`).catch(() => false)) return true; await sleep(250); } return false; };

let fails = 0;
const check = (label, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`); if (!ok) fails += 1; };

async function nav(path, width, seed = {}, waitExpr) {
  await cdp('Emulation.setDeviceMetricsOverride', { width, height: width < 600 ? 852 : 900, deviceScaleFactor: 1, mobile: width < 600 });
  const src = `try{localStorage.clear()}catch(e){};` + Object.entries({ 'sketch-inline-hint': 'seen', ...seed })
    .map(([k, v]) => `try{localStorage.setItem(${JSON.stringify(k)},${JSON.stringify(v)})}catch(e){}`).join(';')
    + `;try{sessionStorage.clear()}catch(e){}`;
  const { result: { identifier } } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: src });
  pageErrors.length = 0;
  await cdp('Page.navigate', { url: base + path });
  const ready = await waitFor(waitExpr ?? `document.body && document.body.innerText.trim().length > 20`);
  await sleep(900);
  await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier }).catch(() => {});
  return ready;
}

// 1) Studio header <=64, no clipped control, ar+en, phone+lg breakpoints.
for (const [width, lang] of [[360, 'ar'], [390, 'ar'], [390, 'en'], [1024, 'ar'], [1024, 'en'], [1280, 'en'], [1440, 'ar']]) {
  const seed = { sketch_studio_draft_v1: JSON.stringify({ templateId: 'oversized-tees' }), ...(lang === 'en' ? { 'sketch-lang': 'en' } : {}) };
  const ready = await nav('/studio', width, seed, `!!document.querySelector('[data-preview-stage-trap]')`);
  const bar = await ev(`(() => {
    const header = document.querySelector('header');
    if (!header) return null;
    const hr = header.getBoundingClientRect();
    const clipped = [...header.querySelectorAll('button,select,a,[data-studio-toolbar-zone],span')]
      .filter((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; })
      .filter((el) => { const r = el.getBoundingClientRect();
        return r.left < hr.left - 1 || r.right > hr.right + 1 || r.top < hr.top - 1 || r.bottom > hr.bottom + 1; })
      .map((el) => { const r = el.getBoundingClientRect();
        return el.tagName + ':' + (el.textContent || '').trim().slice(0, 24) + ' [' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(',') + ']'; })
      .slice(0, 5);
    return { h: Math.round(hr.height * 10) / 10, clipped, dir: document.documentElement.dir,
      overflow: document.documentElement.scrollWidth - innerWidth };
  })()`);
  check(`studio header @${width} ${lang} <=64 no-clip`, ready && bar && bar.h <= 64 && bar.clipped.length === 0 && bar.overflow <= 1,
    `h=${bar?.h} clipped=${JSON.stringify(bar?.clipped)} overflow=${bar?.overflow} pageErrors=${pageErrors.length}`);
}

// 2) Seal mascot <=24: link seal in demo footer (live) + static
// badge variant source cap (variant="static" currently unmounted).
const badgeSrc = readFileSync(new URL('../src/components/footer/SketchBadge.tsx', import.meta.url), 'utf8');
const sealSrc = readFileSync(new URL('../src/components/footer/SketchOrderSeal.tsx', import.meta.url), 'utf8');
const cap = (src) => { const m = src.match(/so-seal-mascot[^"]*h-\[(\d+)px\] w-\[(\d+)px\]/); return m ? [Number(m[2]), Number(m[1])] : null; };
check('mascot static badge source <=24', JSON.stringify(cap(badgeSrc)) !== 'null' && cap(badgeSrc).every((n) => n <= 24), `badge=${JSON.stringify(cap(badgeSrc))} seal=${JSON.stringify(cap(sealSrc))}`);

await nav('/demo/oversized-tees?preview=1', 393, {}, `!!document.querySelector('[data-preview-stage-trap]')`);
await ev(`(() => { const trap = document.querySelector('[data-preview-stage-trap]');
  const sc = trap?.querySelector('[data-preview-scroll]') || [...(trap?.querySelectorAll('*') ?? [])].find((el) => el.scrollHeight > el.clientHeight + 50);
  if (sc) sc.scrollTop = sc.scrollHeight; window.scrollTo(0, document.body.scrollHeight); return !!sc; })()`);
await sleep(900);
const seal = await ev(`(() => { const els = [...document.querySelectorAll('.so-seal-mascot')]
  .map((el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, mode: el.closest('[data-seal-mode]')?.dataset.sealMode ?? el.closest('[data-sketch-badge]')?.dataset.sketchBadge ?? '?' }; })
  .filter((r) => r.w > 0); return els; })()`);
check('mascot link seal <=24', seal.length > 0 && seal.every((r) => r.w <= 24 && r.h <= 24), JSON.stringify(seal));

// 3) EN dir + zero Arabic currency: demo storefront EN + studio EN preview.
for (const [label, path, seed, wait] of [
  ['demo en', '/demo/oversized-tees?preview=1', { 'sketch-lang': 'en' }, `!!document.querySelector('[data-preview-stage-trap]')`],
  ['demo fariq en', '/demo/fariq?preview=1', { 'sketch-lang': 'en' }, `!!document.querySelector('[data-preview-stage-trap]')`],
  ['demo numo en', '/demo/numo?preview=1', { 'sketch-lang': 'en' }, `!!document.querySelector('[data-preview-stage-trap]')`],
  ['demo meter en', '/demo/meter?preview=1', { 'sketch-lang': 'en' }, `!!document.querySelector('[data-preview-stage-trap]')`],
  ['studio en', '/studio', { 'sketch-lang': 'en', sketch_studio_draft_v1: JSON.stringify({ templateId: 'oversized-tees' }) }, `!!document.querySelector('[data-preview-stage-trap]')`],
]) {
  await nav(path, 393, seed, wait);
  const en = await ev(`(() => {
    const trap = document.querySelector('[data-preview-stage-trap]');
    const root = trap?.querySelector('[data-store-language]') || trap;
    const text = (root?.innerText ?? document.body.innerText);
    return { htmlDir: document.documentElement.dir, storeDir: root?.getAttribute('dir'),
      storeLang: root?.getAttribute('data-store-language'),
      arabicCurrency: (text.match(/ج\\.م|جنيه/g) ?? []).length,
      egp: (text.match(/EGP/g) ?? []).length,
      sample: (text.match(/.{0,24}(?:ج\\.م|جنيه).{0,12}/g) ?? []).slice(0, 3) };
  })()`);
  check(`EN dir + zero Arabic currency (${label})`, en.htmlDir === 'ltr' && en.arabicCurrency === 0, JSON.stringify(en));
}

// EN store inside Studio (merchant storeLanguage=en, currency still ج.م in config).
{
  const draft = { templateId: 'oversized-tees', storeConfig: { storeName: 'Test Store', tagline: 'Tees', storeLanguage: 'en', currency: 'ج.م', accentColor: '#C2410C', whatsappNumber: '01000000000', categories: ['Tees'], products: [{ id: 'p1', name: 'Oversized Tee', price: 320, originalPrice: 420, category: 'Tees', description: 'Heavy cotton', imageUrl: '', sizes: ['S', 'M', 'L'], colors: [] }] } };
  await nav('/studio', 393, { 'sketch-lang': 'en', sketch_studio_draft_v1: JSON.stringify(draft) }, `!!document.querySelector('[data-preview-stage-trap]')`);
  const en = await ev(`(() => { const trap = document.querySelector('[data-preview-stage-trap]');
    const root = trap?.querySelector('[data-store-language]') || trap;
    const text = root?.innerText ?? '';
    return { storeDir: root?.getAttribute('dir'), storeLang: root?.getAttribute('data-store-language'),
      arabicCurrency: (text.match(/ج\.م|جنيه/g) ?? []).length, egp: (text.match(/EGP/g) ?? []).length,
      sample: (text.match(/.{0,24}(?:ج\.م|جنيه).{0,12}/g) ?? []).slice(0, 3), head: text.slice(0, 160) }; })()`);
  check('EN store dir=ltr + zero Arabic currency (studio seeded)', en.storeLang === 'en' && en.storeDir === 'ltr' && en.arabicCurrency === 0, JSON.stringify(en));
}

// 4) Sized CTA cart isolation (studio preview, sized template):
// card CTA on a sized product must NOT silently add sizes[0]; it opens
// the size choice. Then two sizes = two isolated cart lines.
await nav('/studio', 393, { sketch_studio_draft_v1: JSON.stringify({ templateId: 'oversized-tees' }) },
  `!!document.querySelector('[data-preview-stage-trap]')`);
const sized = await ev(`(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const trap = document.querySelector('[data-preview-stage-trap]');
  const cartText = () => (trap.innerText.match(/في السلة[^\\n]*|السلة[^\\n]*/g) ?? []).slice(0, 2);
  const before = trap.innerText;
  const ctas = [...trap.querySelectorAll('button')].filter((b) => /اختر المقاس|أضف|Add to cart|Choose size/.test(b.textContent) && b.getBoundingClientRect().width > 0);
  const first = ctas[0];
  if (!first) return { error: 'no card CTA', buttons: [...trap.querySelectorAll('button')].map((b) => b.textContent.trim().slice(0, 30)).slice(0, 20) };
  const label = first.textContent.trim();
  first.scrollIntoView({ block: 'center' }); await sleep(300); first.click();
  for (let i = 0; i < 20 && !trap.querySelector('[data-product-page]'); i++) await sleep(250);
  const afterClick = trap.innerText;
  const page = trap.querySelector('[data-product-page]');
  const sizeBtns = [...(page?.querySelectorAll('button') ?? [])].filter((b) => /^(S|M|L|XL|XXL|2XL|3XL)[ /]/.test(b.textContent.trim()) && b.getBoundingClientRect().width > 0);
  // Cart isolation: add size L, reopen, add XL -> two separate lines.
  let cartLines = [];
  if (page && sizeBtns.length >= 2) {
    const addBtn = () => [...trap.querySelectorAll('[data-product-page] button')].find((b) => /أضف إلى السلة|Add to cart/.test(b.textContent));
    const pick = async (re) => { const b = [...trap.querySelectorAll('[data-product-page] button')].find((x) => re.test(x.textContent.trim())); b?.click(); await sleep(250); addBtn()?.click(); await sleep(600); };
    await pick(/^L /);
    const back = [...trap.querySelectorAll('[data-product-page] button')].find((b) => /رجوع|Back/.test(b.textContent));
    back?.click(); await sleep(600);
    const cta2 = [...trap.querySelectorAll('button')].find((b) => /اختر المقاس/.test(b.textContent) && b.getBoundingClientRect().width > 0);
    cta2?.scrollIntoView({ block: 'center' }); await sleep(250); cta2?.click();
    for (let i = 0; i < 20 && !trap.querySelector('[data-product-page]'); i++) await sleep(250);
    await pick(/^XL /);
    const back2 = [...trap.querySelectorAll('[data-product-page] button')].find((b) => /رجوع|Back/.test(b.textContent));
    back2?.click(); await sleep(600);
    const cartBtn = [...trap.querySelectorAll('button')].find((b) => b.textContent.trim() === '2');
    cartBtn?.click(); await sleep(900);
    cartLines = trap.innerText.split(String.fromCharCode(10)).filter((x) => x.includes('تيشيرت أوفرسايز أسود') || /^\s*(L|XL)( |$)/.test(x)).slice(0, 6);
  }
  return { label, ctaCount: ctas.length, sizeOptions: sizeBtns.map((b) => b.textContent.trim()), productPage: !!page, cartLines, afterHead: afterClick.slice(0, 300), pageButtons: [...(page?.querySelectorAll('button') ?? [])].map((b)=>b.textContent.trim().slice(0,40)).slice(0,40), afterButtons: [...trap.querySelectorAll('button')].filter((b)=>b.getBoundingClientRect().width>0).map((b)=>b.textContent.trim().slice(0,40)).slice(0,30),
    cartBefore: cartText(), changed: before !== afterClick,
    toast: (afterClick.match(/تمت الإضافة[^\\n]*/g) ?? []).slice(0, 2) };
})()`);
console.log('  sized probe:', JSON.stringify(sized));
check('sized CTA opens size choice, no silent add',
  !sized.error && /اختر المقاس|Choose size/.test(sized.label ?? '') && sized.sizeOptions.length >= 2 && sized.toast.length === 0 && sized.cartLines.length >= 2,
  `label=${sized.label} sizes=${JSON.stringify(sized.sizeOptions)} toast=${JSON.stringify(sized.toast)}`);

console.log(`\nPrompt2 proof: ${fails === 0 ? 'ALL PASS' : fails + ' FAIL'}`);
chrome.kill(); server.close();
process.exit(fails ? 1 : 0);
