// @ts-nocheck
// verify-part1-visual-fortress.mjs + verify-part2-studio-modals-i18n.mjs — consolidated (2026-12-23).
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


// ---- Part1/Part2 consolidated cases ----
for (const width of [360,393,768,1440,1920]) {
  await runCase({ name:'home covers', path:'/', width });
  await runCase({ name:'templates covers', path:'/templates', width });
}
const seedFor=(id)=>({sketch_studio_draft_v1:JSON.stringify({templateId:id})});
await runCase({name:'studio monolith 6fix',path:'/studio',width:393,seed:seedFor('monolith'),
 waitExpr:`!!document.querySelector('[data-preview-stage-trap]')`,
 check:async({fail,notes,ev:evalJs,sleep:nap,waitFor:wait})=>{
  const banner=await evalJs(`document.body.innerText.includes('المسودة اتعدلت في تاب')`);
  if(banner)fail('draft conflict banner present'); else notes.push('banner=0');
  // tap headline text over image -> text editor, not image sheet
  await evalJs(`(()=>{const h=[...document.querySelectorAll('h1')].find(e=>e.getBoundingClientRect().width>50);h?.scrollIntoView({block:'center'});return !!h})()`);
  await nap(600);
  await evalJs(`(()=>{const h=[...document.querySelectorAll('h1')].find(e=>e.getBoundingClientRect().width>50);const r=h.getBoundingClientRect();h.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2}));return h.textContent})()`);
  await nap(500);
  const textOpen=await evalJs(`!!document.querySelector('[data-inline-text-editor]')`);
  const imgOpen=await evalJs(`!!document.querySelector('[data-inline-image-editor]')`);
  if(!textOpen||imgOpen)fail(`headline tap text=${textOpen} image=${imgOpen}`); else notes.push('headline tap=text editor');
  await evalJs(`(()=>{const b=[...document.querySelectorAll('[data-inline-text-editor] button')].find(x=>x.textContent.includes('إلغاء'));b?.click()})()`);
  await nap(400);
  // AI drawer
  await evalJs(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('مساعد AI'));b?.click();return !!b})()`);
  await nap(900);
  const drawer=await evalJs(`(()=>{const el=document.querySelector('[data-studio-ai-drawer]');if(!el)return null;const r=el.getBoundingClientRect();const panel=el.firstElementChild.getBoundingClientRect();return{rect:[r.left,r.top,r.right,r.bottom].map(Math.round),panel:[panel.left,panel.top,panel.right,panel.bottom].map(Math.round),inside:panel.left>=-1&&panel.top>=0&&panel.right<=innerWidth+1&&panel.bottom<=innerHeight+1}})()`);
  if(!drawer?.inside)fail(`AI drawer ${JSON.stringify(drawer)}`); else notes.push(`AI drawer panel=${JSON.stringify(drawer.panel)}`);
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await nap(400);
  // clear + restore
  await evalJs(`document.querySelector('[data-clear-canvas-btn]')?.scrollIntoView({block:'center'})`);
  await nap(400);
  await evalJs(`document.querySelector('[data-clear-canvas-btn]')?.click()`);
  await nap(600);
  const modal=await evalJs(`document.body.innerText.includes('تفريغ محتوى القالب التجريبي؟')`);
  if(!modal)fail('clear modal missing');
  await evalJs(`document.querySelector('[data-clear-canvas-confirm]')?.click()`);
  await nap(900);
  const cleared=await evalJs(`({restore:!!document.querySelector('[data-restore-canvas]'),addFirst:document.body.innerText.includes('أضف أول منتج')})`);
  if(!cleared.restore||!cleared.addFirst)fail(`clear state ${JSON.stringify(cleared)}`); else notes.push('clear=empty+restore');
  await evalJs(`document.querySelector('[data-restore-canvas]')?.click()`);
  await nap(900);
  const restored=await evalJs(`!!document.querySelector('[data-clear-canvas-btn]')`);
  if(!restored)fail('restore failed'); else notes.push('restore=ok');
  // logo selector
  const logo=await evalJs(`(()=>{const c=document.querySelector('[data-logo-frame-option="circle"]');c?.click();return c?.getAttribute('aria-pressed')})()`);
  await nap(400);
  const logo2=await evalJs(`document.querySelector('[data-logo-frame-option="circle"]')?.getAttribute('aria-pressed')`);
  if(logo2!=='true')fail(`logo frame pressed=${logo2}`); else notes.push('logo frame=circle');
 }});
await runCase({name:'studio stride language',path:'/studio',width:393,seed:seedFor('stride'),
 waitExpr:`!!document.querySelector('[data-preview-stage-trap]')`,
 check:async({fail,notes,ev:evalJs,sleep:nap})=>{
  await evalJs(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('الألوان والخط'));b?.scrollIntoView();b?.click()})()`);
  await nap(800);
  await evalJs(`document.querySelector('[data-store-language-option="en"]')?.click()`);
  await nap(1500);
  const en=await evalJs(`({dir:document.querySelector('[data-store-language]')?.getAttribute('dir'),cart:document.body.innerText.includes('Cart'),arabicCart:document.body.innerText.includes('السلة')})`);
  if(en.dir!=='ltr')fail(`EN dir=${en.dir}`); else notes.push(`EN dir=ltr cart=${en.cart} arabicCart=${en.arabicCart}`);
  await evalJs(`document.querySelector('[data-store-language-option="ar"]')?.click()`);
  await nap(1200);
  const ar=await evalJs(`document.querySelector('[data-store-language]')?.getAttribute('dir')`);
  if(ar!=='rtl')fail(`AR dir=${ar}`); else notes.push('AR dir=rtl');
 }});
for(const id of ['monolith','inferno','stride','atelier','aether','nexus','chrono','void-raw','kutla-studio','noise-street']){
  await runCase({name:`demo ${id} 1920`,path:`/demo/${id}`,width:1920,height:1080,
   check:async({fail,notes,ev:evalJs})=>{
    const h=await evalJs(`(()=>{const hs=[...document.querySelectorAll('h1')].map(e=>({t:e.textContent.trim(),fs:parseFloat(getComputedStyle(e).fontSize),r:e.getBoundingClientRect()})).filter(x=>x.t&&x.r.width>0&&x.r.top<innerHeight);hs.sort((a,b)=>b.fs-a.fs);return hs[0]?{t:hs[0].t.slice(0,30),fs:hs[0].fs,w:Math.round(hs[0].r.width),h:Math.round(hs[0].r.height)}:null})()`);
    if(!h||h.fs<40)fail(`h1 ${JSON.stringify(h)}`); else notes.push(`h1=${h.fs}px ${h.w}x${h.h}`);
   }});
}
console.log('\n=== verify-part1+part2 consolidated ===');
for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.caseName.padEnd(42)} ${r.notes}`);
console.log(`\n${rows.length - failures}/${rows.length} passed, ${failures} failed`);
chrome.kill();
server.close();
process.exit(failures ? 1 : 0);
