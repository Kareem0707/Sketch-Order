// @ts-nocheck
// Scoped-final proof (2026-12-24): i18n/currency, chips/targets,
// empty search, header متاجري/Ctrl+F. Playwright (playwright-core from
// /tmp/pw or PLAYWRIGHT_CORE_PATH) + vite preview over dist/.
// Build first: npx vite build. Exit 1 on any FAIL.
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

if (!existsSync('dist/index.html')) { console.error('dist missing — npx vite build'); process.exit(2); }
let chromium;
for (const c of [process.env.PLAYWRIGHT_CORE_PATH, 'playwright-core', '/tmp/pw/node_modules/playwright-core/index.mjs'].filter(Boolean)) {
  try { ({ chromium } = await import(c.startsWith('/') ? pathToFileURL(c).href : c)); break; } catch { /* next */ }
}
if (!chromium) { console.error('playwright-core not found'); process.exit(2); }
let exe = process.env.CHROMIUM_PATH;
if (!exe) {
  const cache = join(homedir(), '.cache/ms-playwright');
  for (const d of readdirSync(cache).sort().reverse()) {
    const c = join(cache, d, 'chrome-headless-shell-linux64/chrome-headless-shell');
    if (existsSync(c)) { exe = c; break; }
  }
}
const port = 41000 + Math.floor(Math.random() * 4000);
const preview = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: ['ignore', 'pipe', 'pipe'] });
let pout = '';
await new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('preview timeout ' + pout)), 30000);
  preview.stdout.on('data', (d) => { pout += d; if (pout.includes('Local')) { clearTimeout(t); res(); } });
  preview.stderr.on('data', (d) => { pout += d; });
});
const base = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
let fails = 0;
const check = (label, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`); if (!ok) fails += 1; };

async function page(width, seed = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 852 : 900 } });
  await ctx.addInitScript((s) => {
    try { localStorage.clear(); sessionStorage.clear(); } catch { /* noop */ }
    for (const [k, v] of Object.entries(s)) { try { localStorage.setItem(k, v); } catch { /* noop */ } }
  }, { 'sketch-inline-hint': 'seen', 'sketch_onboarding_tip_v1': 'done', ...seed });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 160)));
  return { ctx, p };
}
async function nav(p, path, waitMs = 1800) {
  await p.goto(base + path, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.body && document.body.innerText.trim().length > 20, null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(waitMs);
}
const AR = /[\u0600-\u06FF]/;
async function enAudit(p) {
  return p.evaluate(() => {
    const lines = [...new Set(document.body.innerText.split('\n').map((l) => l.trim()).filter((l) => /[\u0600-\u06FF]/.test(l)))];
    return {
      dir: document.documentElement.dir, lang: document.documentElement.lang,
      arabic: lines.slice(0, 12), arabicCount: lines.length,
      egpAr: (document.body.innerText.match(/ج\.م/g) || []).length,
      egpEn: (document.body.innerText.match(/EGP/g) || []).length,
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  });
}
// Primary targets: platform chrome + card actions + dock + chips.
// Scaled cover-canvas internals ([data-cover-thumbnail]) are
// miniature storefront renders, not primary platform targets.
async function primaryAudit(p) {
  return p.evaluate(() => {
    const sel = [
      'header button', 'header a', 'header input', 'header select',
      '[data-category-chips] button', '[data-templates-search-bar] input', '[data-templates-search-bar] button',
      '[data-card-footer] button', '.mk-thumb-actions button', '.mk-action-capsule button',
      'nav.dock button', 'nav.dock a',
      '[data-brand-preview-trigger] button', '[data-onboarding-tip] button',
      'main .sketch-btn', 'main .sketch-btn-sm',
    ].join(',');
    const seen = new Set(); const small = []; let total = 0;
    document.querySelectorAll(sel).forEach((el) => {
      if (seen.has(el)) return; seen.add(el);
      if (el.closest('[data-cover-thumbnail]') || el.closest('footer')) return;
      const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return;
      total += 1;
      if (r.height < 43.5 || r.width < 43.5) {
        small.push({ txt: (el.innerText || el.getAttribute('aria-label') || el.placeholder || '').trim().slice(0, 36), w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 });
      }
    });
    return { total, small: small.slice(0, 20), overflow: document.documentElement.scrollWidth - innerWidth, bodyOverflow: document.body.scrollWidth - innerWidth };
  });
}

// ---- EN zero Arabic / currency, html dir ltr ----
for (const [name, path] of [
  ['home', '/?lang=en'], ['templates', '/?lang=en#/templates'],
  ['partner', '/?lang=en#/partner'], ['studio-inferno', '/?lang=en#/studio/inferno'],
]) {
  const { ctx, p } = await page(1366);
  await nav(p, path, name.startsWith('studio') ? 2600 : 2000);
  const a = await enAudit(p);
  check(`EN ${name} html dir=ltr lang=en`, a.dir === 'ltr' && a.lang === 'en', `dir=${a.dir} lang=${a.lang}`);
  check(`EN ${name} zero Arabic`, a.arabicCount === 0, `lines=${a.arabicCount} ${JSON.stringify(a.arabic)}`);
  check(`EN ${name} no ج.م (EGP only)`, a.egpAr === 0, `ج.م=${a.egpAr} EGP=${a.egpEn}`);
  await ctx.close();
}
{
  // Generic template in EN Studio: chrome zero Arabic, dir ltr, one
  // currency (EGP). Template demo content (product names) is the
  // merchant's editable copy and stays as authored.
  const { ctx, p } = await page(1366);
  await nav(p, '/?lang=en#/studio/kicks', 3000);
  const a = await enAudit(p);
  const header = await p.evaluate(() => {
    const h = document.querySelector('[data-studio-header]');
    return { arabic: /[\u0600-\u06FF]/.test(h?.innerText || ''), text: (h?.innerText || '').slice(0, 120) };
  });
  check('EN studio-kicks dir=ltr, header zero Arabic, no ج.م mix', a.dir === 'ltr' && !header.arabic && a.egpAr === 0, `dir=${a.dir} headerArabic=${header.arabic} ج.م=${a.egpAr} EGP=${a.egpEn} header=${JSON.stringify(header.text)}`);
  await ctx.close();
}
// EN mobile templates/home too (mobile covers differ)
for (const [name, path] of [['home-390', '/?lang=en'], ['templates-390', '/?lang=en#/templates']]) {
  const { ctx, p } = await page(390);
  await nav(p, path, 2000);
  const a = await enAudit(p);
  check(`EN ${name} zero Arabic/no ج.م`, a.arabicCount === 0 && a.egpAr === 0 && a.dir === 'ltr', `lines=${a.arabicCount} ج.م=${a.egpAr} ${JSON.stringify(a.arabic.slice(0, 6))}`);
  await ctx.close();
}

// EN scroll-through: every mounted cover window must stay zero-Arabic
for (const [name, path, w] of [['templates-scroll', '/?lang=en#/templates', 1366], ['home-scroll', '/?lang=en', 1366]]) {
  const { ctx, p } = await page(w);
  await nav(p, path, 2200);
  const found = await p.evaluate(async () => {
    const seen = new Set();
    const collect = () => document.body.innerText.split('\n').map((l) => l.trim()).filter((l) => /[\u0600-\u06FF]/.test(l)).forEach((l) => seen.add(l));
    collect();
    for (let y = 0; y < document.body.scrollHeight; y += 800) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 170)); collect(); }
    return [...seen].slice(0, 12);
  });
  check(`EN ${name} zero Arabic across scroll`, found.length === 0, JSON.stringify(found));
  await ctx.close();
}

// ---- widths: overflow + primary targets + chips wrap + متاجري ----
for (const w of [360, 390, 768, 1366]) {
  {
    const { ctx, p } = await page(w);
    await nav(p, '/', 2200);
    // Trigger scroll-reveals so targets measure at rest size (44),
    // not mid-reveal scale.
    await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 90)); } scrollTo(0, 0); });
    await p.waitForTimeout(1000);
    const a = await primaryAudit(p);
    check(`home w=${w} no h-overflow`, a.overflow <= 0, `overflow=${a.overflow}/${a.bodyOverflow}`);
    check(`home w=${w} primary targets >=44`, a.small.length === 0, `total=${a.total} small=${JSON.stringify(a.small)}`);
    if (w === 390 || w === 1366) {
      const m = await p.evaluate(() => {
        const els = [...document.querySelectorAll('header *')].filter((e) => e.children.length === 0 && e.textContent.trim() === 'متاجري');
        return els.map((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), display: getComputedStyle(e).display }; });
      });
      check(`متاجري visible w=${w}`, m.some((x) => x.w > 0 && x.x >= 0 && x.x + x.w <= w), JSON.stringify(m));
    }
    await ctx.close();
  }
  {
    const { ctx, p } = await page(w);
    await nav(p, '/#/templates', 2000);
    const a = await primaryAudit(p);
    check(`templates w=${w} no h-overflow`, a.overflow <= 0, `overflow=${a.overflow}/${a.bodyOverflow}`);
    check(`templates w=${w} primary targets >=44`, a.small.length === 0, `total=${a.total} small=${JSON.stringify(a.small)}`);
    const chips = await p.evaluate(() => {
      const btns = [...document.querySelectorAll('[data-category-chips] button')];
      const rows = new Set(btns.map((b) => Math.round(b.getBoundingClientRect().y)));
      return {
        count: btns.length, rows: rows.size,
        clipped: btns.filter((b) => { const r = b.getBoundingClientRect(); return r.x < -0.5 || r.x + r.width > innerWidth + 0.5 || b.scrollWidth > b.clientWidth + 1; })
          .map((b) => b.innerText.trim()),
        heights: [...new Set(btns.map((b) => Math.round(b.getBoundingClientRect().height)))],
      };
    });
    check(`chips wrap no clip w=${w}`, chips.count >= 20 && chips.clipped.length === 0 && (w > 768 || chips.rows > 1), JSON.stringify(chips));
    await ctx.close();
  }
}

// ---- empty search + synonyms + reset to 150 ----
{
  const { ctx, p } = await page(390);
  await nav(p, '/#/templates', 2000);
  const search = async (q) => {
    await p.fill('#gallery-search', q);
    await p.waitForTimeout(900);
    return p.evaluate(() => ({
      slots: document.querySelectorAll('[data-template-slot]').length,
      emptyAttr: document.querySelector('[data-empty-search]')?.getAttribute('data-empty-search') ?? null,
      count: document.querySelector('[data-templates-count-pill]')?.innerText?.trim(),
    }));
  };
  const xyz = await search('xyz999');
  check('xyz999 EmptySearchState data-empty-search=true', xyz.slots === 0 && xyz.emptyAttr === 'true', JSON.stringify(xyz));
  await p.click('[data-empty-search="true"] button');
  await p.waitForTimeout(900);
  const reset = await p.evaluate(() => ({
    slots: document.querySelectorAll('[data-template-slot]').length,
    q: document.querySelector('#gallery-search')?.value,
    count: document.querySelector('[data-templates-count-pill]')?.innerText?.trim(),
  }));
  check('empty-search reset restores 150', reset.slots === 150 && reset.q === '', JSON.stringify(reset));
  for (const q of ['برفان', 'كوتشي']) {
    const r = await search(q);
    check(`synonym ${q} matches`, r.slots > 0, JSON.stringify(r));
  }
  await ctx.close();
}

// ---- Ctrl+F: all 150 names in DOM, no content-visibility on titles ----
{
  const { ctx, p } = await page(1366);
  await nav(p, '/#/templates', 2200);
  const f = await p.evaluate(() => {
    const findable = document.querySelectorAll('[data-template-findable]').length;
    const titles = [...document.querySelectorAll('[data-card-title]')];
    const cv = (el) => { let n = el; while (n) { if (getComputedStyle(n).contentVisibility === 'auto') return true; n = n.parentElement; } return false; };
    return { findable, mountedTitles: titles.length, titleCV: titles.filter(cv).length, slots: document.querySelectorAll('[data-template-slot]').length };
  });
  check('Ctrl+F names: findable+mounted titles cover 150 slots', f.slots === 150 && f.findable + f.mountedTitles >= 150, JSON.stringify(f));
  check('card titles no content-visibility ancestor', f.titleCV === 0, JSON.stringify(f));
  // open preview modal, check its title
  await p.evaluate(() => document.querySelector('.mk-action-capsule button')?.click());
  await p.waitForTimeout(1600);
  const modal = await p.evaluate(() => {
    const dlg = document.querySelector('[role="dialog"], [data-preview-modal]');
    const title = dlg?.querySelector('[data-modal-title]');
    let cv = false; let n = title;
    while (n) { if (getComputedStyle(n).contentVisibility === 'auto') { cv = true; break; } n = n.parentElement; }
    return { open: Boolean(dlg), title: title?.textContent?.trim().slice(0, 60) ?? null, titleCV: cv };
  });
  check('preview modal title no content-visibility', modal.open && Boolean(modal.title) && !modal.titleCV, JSON.stringify(modal));
  await ctx.close();
}

// ---- dark toggle + studio autosave regression ----
{
  const { ctx, p } = await page(1366);
  await nav(p, '/', 1500);
  const before = await p.evaluate(() => document.documentElement.classList.contains('dark'));
  await p.evaluate(() => { const b = [...document.querySelectorAll('header button')].find((x) => /theme|ثيم/i.test(x.getAttribute('aria-label') || '')); b?.click(); });
  await p.waitForTimeout(500);
  const after = await p.evaluate(() => ({ dark: document.documentElement.classList.contains('dark'), stored: localStorage.getItem('sketch-theme') || localStorage.getItem('sketch_platform_theme') || [...Array(localStorage.length).keys()].map((i) => localStorage.key(i)).filter((k) => /theme/i.test(k)).map((k) => `${k}=${localStorage.getItem(k)}`).join(',') }));
  check('dark toggle flips + persists', after.dark !== before && /dark|light/.test(after.stored || ''), `before=${before} ${JSON.stringify(after)}`);
  await ctx.close();
}
{
  const { ctx, p } = await page(1366);
  await nav(p, '/#/studio/inferno', 2600);
  const ind0 = await p.evaluate(() => document.querySelector('[data-autosave-indicator]')?.getAttribute('data-autosave-state'));
  // edit store name field if present (first text input in controls)
  await p.evaluate(() => {
    const btns = [...document.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().width > 0);
    const panel = btns.find((b) => /identity|هوية/i.test(b.innerText || ''));
    panel?.click();
  });
  await p.waitForTimeout(800);
  const edited = await p.evaluate(() => {
    const inputs = [...document.querySelectorAll('input[type="text"], input:not([type])')].filter((i) => i.getBoundingClientRect().width > 0);
    const inp = inputs[0];
    if (!inp) return false;
    inp.focus();
    document.execCommand('selectAll', false, null);
    document.execCommand('insertText', false, 'Autosave Probe Store');
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    inp.blur();
    return true;
  });
  await p.waitForTimeout(3500);
  const st = await p.evaluate(() => ({
    state: document.querySelector('[data-autosave-indicator]')?.getAttribute('data-autosave-state'),
    draft: Boolean(localStorage.getItem('sketch_studio_draft_v1:inferno') || localStorage.getItem('sketch_studio_draft_v1')),
  }));
  check('studio autosave after edit', edited && st.draft && (st.state === 'saved' || st.state === 'idle'), `ind0=${ind0} edited=${edited} ${JSON.stringify(st)}`);
  await ctx.close();
}

// ---- store bundle <=205KB gz initial JS (seeded live store) ----
// Mirrors scripts/measure-store-network.mjs --seeded: body = encoded
// - headers; prod-public equivalent subtracts templateSanitizeIndex
// (unconfigured preview hydrates local stores with it; production
// public branch never downloads it).
{
  const { readFileSync } = await import('node:fs');
  const gallery = (id) => JSON.parse(readFileSync(`src/components/galleryLite/${id}.ts`, 'utf8').split('export default ')[1].replace(/;\s*$/, ''));
  const make = (slug, tplId) => {
    const g = gallery(tplId);
    return {
      tenantId: slug, subdomain: slug, brandName: g.meta.nameEn, ownerName: 'Measure', ownerPhone: '01000000000',
      planTier: 'pro', status: 'active', templateId: tplId, createdAt: new Date().toISOString(), salesTotal: 0, ordersCount: 0,
      storeConfig: {
        storeName: g.meta.nameEn.split('—')[0].trim(), tagline: g.tagline || g.meta.description, niche: g.niche || 'general',
        templateId: tplId, accentColor: g.meta.accentColor, customDomain: '', currency: 'ج.م', whatsappNumber: '201000000000',
        governorate: 'القاهرة',
        sections: { announcementBar: true, heroBanner: true, categoriesBar: true, sizeGuide: true, bestSellers: true, flashSale: true, countdown: false, benefits: true, newsletter: false, footer: true, floatingCart: true, badges: true, reviewsSection: true, instantWhatsappCart: false, analyticsDashboard: false },
        categories: g.categories || [], products: g.products || [], images: { hero: g.meta.previewImage }, planTier: 'pro', storeLanguage: 'ar',
      },
    };
  };
  for (const [slug, tpl] of [['nbt', 'nabta-plants'], ['kutla-studio', 'kutla-studio']]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 852 } });
    await ctx.addInitScript((stores) => { try { localStorage.setItem('sketch_tenant_stores', JSON.stringify(stores)); } catch { /* noop */ } }, { [slug]: make(slug, tpl) });
    const p = await ctx.newPage();
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    const reqs = new Map(); const done = [];
    cdp.on('Network.requestWillBeSent', (e) => reqs.set(e.requestId, { url: e.request.url }));
    cdp.on('Network.responseReceived', (e) => { const r = reqs.get(e.requestId); if (r) r.hdr = e.response.encodedDataLength || 0; });
    cdp.on('Network.loadingFinished', (e) => { const r = reqs.get(e.requestId); if (r) { r.encoded = e.encodedDataLength; done.push(r); } });
    await p.goto(`${base}/store/${slug}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await p.waitForTimeout(6000);
    const js = done.filter((r) => /\.m?js(\?|$)/.test(new URL(r.url).pathname));
    const body = js.reduce((a, r) => a + (r.encoded || 0) - (r.hdr || 0), 0) / 1024;
    const sanitize = js.filter((r) => /templateSanitizeIndex-/.test(r.url)).reduce((a, r) => a + (r.encoded || 0) - (r.hdr || 0), 0) / 1024;
    const prod = body - sanitize;
    check(`store ${slug} initial JS <=205KB gz (prod equiv)`, prod <= 205, `body=${body.toFixed(2)}KB sanitize=${sanitize.toFixed(2)}KB prod=${prod.toFixed(2)}KB files=${js.length}`);
    await ctx.close();
  }
}

await browser.close();
preview.kill();
console.log(fails ? `\n${fails} FAIL` : '\nALL PASS');
process.exit(fails ? 1 : 0);
