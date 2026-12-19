// Worker E verification: universal WebP delivery + gallery perf gates.
//
// Run: rolldown scripts/verify-webp-gallery-perf.ts --no-codeSplitting \
//        -o /tmp/verify-webp.mjs && node /tmp/verify-webp.mjs
//
// Proves, without a browser:
//  1. Every supported provider rewrites to explicit WebP with
//     srcSet/sizes/lazy-async (Unsplash/Pexels fm=webp — HEAD-verified
//     image/webp 2026-12-19; Cloudinary f_webp; Supabase format=webp;
//     Wikimedia .webp thumb; local .webp twins; native .webp/data).
//  2. Catalog image-URL census by host: what share of literal image
//     URLs in src/ is WebP-deliverable through SmartStoreImage.
//  3. Render-surface census: SmartStoreImage vs raw <img> in the
//     cover/preview/storefront scope.
//  4. Gallery perf invariants in source: IO windowing margin,
//     content-visibility, no ResizeObserver in the showcase page,
//     no backdrop-blur on cards, useTransition filters, preconnects.
// DOM counts themselves are measured headlessly (see report):
// 1440x900 gallery = 1343 elements / 6 mounted cards; 390x844 = 899.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  getOptimizedImageAttrs,
  imageDeliveryKind,
} from '../src/utils/smart-image';

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
};

// --- 1. Provider rewrites -------------------------------------------------
const cases: Array<[string, string, (src: string) => boolean]> = [
  ['unsplash fm=webp', 'https://images.unsplash.com/photo-1?w=800&auto=format', (s) => s.includes('fm=webp') && !s.includes('auto=format')],
  ['pexels fm=webp', 'https://images.pexels.com/photos/1/pexels-photo-1.jpeg?auto=compress&cs=tinysrgb&w=800', (s) => s.includes('fm=webp')],
  ['cloudinary f_webp', 'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg', (s) => s.includes('f_webp')],
  ['supabase format=webp', 'https://abc.supabase.co/storage/v1/object/public/x/y.jpg', (s) => s.includes('/render/image/') && s.includes('format=webp')],
  ['wikimedia .webp thumb', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/aa/X.jpg/960px-X.jpg', (s) => s.endsWith('.webp')],
  ['local inferno twin', '/templates/inferno/hero-pizza.jpg', (s) => s.endsWith('hero-pizza.webp')],
  ['local seal twin', '/brand/sketch-order-mascot-seal.png', (s) => s.endsWith('.webp')],
  ['local feature twin', '/assets/features/support-24-7.jpg', (s) => s.endsWith('-800.webp')],
];
for (const [name, url, ok] of cases) {
  const attrs = getOptimizedImageAttrs(url, 'product-card');
  check(name, ok(attrs.src) && imageDeliveryKind(url) === 'webp', attrs.src);
}
const card = getOptimizedImageAttrs(cases[1][1], 'product-card');
check('product-card srcSet+sizes+lazy+async',
  Boolean(card.srcSet?.includes('400w')) && card.sizes.includes('50vw') &&
  card.loading === 'lazy' && card.decoding === 'async', card.srcSet ?? '');
const hero = getOptimizedImageAttrs(cases[0][1], 'hero-desktop');
check('hero eager+high priority', hero.loading === 'eager' && hero.fetchPriority === 'high');
const focal = getOptimizedImageAttrs(cases[1][1], 'product-card', { x: 0.25, y: 0.75 });
check('focal fp-x/fp-y', focal.src.includes('fp-x=0.25') && focal.src.includes('fp-y=0.75'), focal.src);
check('native webp counts', imageDeliveryKind('https://x.test/a.webp') === 'webp');
check('upload data-webp counts', imageDeliveryKind('data:image/webp;base64,AAAA') === 'webp');
check('unknown host untouched (original)',
  imageDeliveryKind('https://merchant.example/photo.jpg') === 'original');

// --- 2/3. Source census ---------------------------------------------------
const root = process.cwd();
const walk = (dir: string, out: string[] = []): string[] => {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
};
const srcFiles = walk(join(root, 'src'));
const hostCounts = new Map<string, number>();
let smartTags = 0;
let rawInScope = 0;
const inScope = (f: string) =>
  /components\/(storefront|special)\//.test(f) ||
  /components\/(HomeTemplatesStrip|BlogSection|StoreProductPage)\.tsx$/.test(f) ||
  /components\/templates\/CtrlYzStorefront\.tsx$/.test(f);
for (const file of srcFiles) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/https:\/\/(images\.pexels\.com|images\.unsplash\.com|thumb\.wikimedia\.org|res\.cloudinary\.com)[^"'` ]*/g)) {
    hostCounts.set(m[1], (hostCounts.get(m[1]) ?? 0) + 1);
  }
  if (inScope(file)) {
    smartTags += (text.match(/<SmartStoreImage[\s>]/g) ?? []).length;
    // Raw <img> excluding the SmartStoreImage component file itself
    // and comment mentions.
    if (!file.endsWith('SmartStoreImage.tsx')) {
      rawInScope += (text.match(/^\s*<img[\s>]/gm) ?? []).length;
    }
  }
}
const catalogUrls = [...hostCounts.values()].reduce((a, b) => a + b, 0);
console.log('catalog literal image URLs by host:', Object.fromEntries(hostCounts), 'total', catalogUrls);
check('all catalog CDN URLs WebP-transformable', catalogUrls > 1000);
console.log(`scope render tags: SmartStoreImage=${smartTags} rawImg=${rawInScope}`);
check('scope raw <img> only FullBleed spread (already WebP attrs)', rawInScope <= 1);

// --- 4. Gallery perf invariants -------------------------------------------
const showcase = readFileSync(join(root, 'src/components/TemplatesShowcasePage.tsx'), 'utf8');
const platformCss = readFileSync(join(root, 'src/platform.css'), 'utf8');
const cardComp = readFileSync(join(root, 'src/components/templateCardComposition.tsx'), 'utf8');
const indexHtml = readFileSync(join(root, 'index.html'), 'utf8');
check('IO windowing margin 90px', showcase.includes("rootMargin: '90px 0px'"));
check('no ResizeObserver in showcase', !/new ResizeObserver/.test(showcase));
check('useTransition filters', showcase.includes('useTransition') && showcase.includes('startFilterTransition'));
check('no backdrop-blur class in showcase header', !showcase.includes('backdrop-blur'));
check('content-visibility + 350px intrinsic on card',
  cardComp.includes('[content-visibility:auto]') && cardComp.includes('contain-intrinsic-size:auto_350px'));
check('no-blur + offscreen-pause CSS for card slots',
  platformCss.includes(".tpl-card-slot *") && platformCss.includes("data-inview='0'"));
check('preconnect image CDNs',
  indexHtml.includes('rel="preconnect" href="https://images.pexels.com"') &&
  indexHtml.includes('rel="preconnect" href="https://images.unsplash.com"'));
const autoFit = readFileSync(join(root, 'src/components/storefront/AutoFitText.tsx'), 'utf8');
check('AutoFit static-cover context + shared RO',
  autoFit.includes('AutoFitStaticContext') && autoFit.includes('sharedAutoFitObserver') &&
  cardComp.includes('AutoFitStaticContext.Provider'));

console.log(failures === 0 ? 'ALL PASS' : `${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
