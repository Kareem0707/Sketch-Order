// Niche media banks proof (Task B, 2026-12-19).
//
//   node scripts/verify-niche-media-200.mjs [--no-http] [--concurrency N]
//
// Checks, per niche (17) and in total:
//   - src/data/niche-media/<niche>.json exists, count >= 200,
//     total >= 3400;
//   - URLs unique within the niche AND globally (canonical photo
//     id, so width params cannot disguise a duplicate);
//   - every image carries subBucket / orientation (matching its
//     real width/height) / focal in [0,1] / source metadata;
//   - every URL HEAD-verifies 200 + image/* (concurrent; skip
//     with --no-http for an offline structural pass);
//   - allocator over the loaded bank: heroes unique across all
//     153 templates for every niche/subStyle, hero != secondary,
//     20 products with no duplicates and no hero/secondary repeat;
//   - onError fallback chain: next verified image is never the
//     failed/excluded URL and the chain never repeats.
//
// Exit 0 only when every check passes.
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const NO_HTTP = args.includes('--no-http');
const concIdx = args.indexOf('--concurrency');
const CONCURRENCY = concIdx >= 0 ? Math.max(1, Number(args[concIdx + 1]) || 24) : 24;

const NICHES = [
  'fashion', 'food', 'perfume', 'electronics', 'footwear', 'jewelry',
  'watches', 'plants_home', 'beauty', 'books', 'kids', 'pets',
  'fitness', 'handmade', 'digital', 'car_care', 'general',
];

/** @type {string[]} */
const failures = [];
/**
 * @param {string} label
 * @param {boolean} ok
 * @param {string} [detail]
 */
const check = (label, ok, detail = '') => {
  if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
};

/** Canonical photo identity (mirrors productPools.canonicalPhotoKey). */
/**
 * @param {string} url
 * @returns {string}
 */
const canonicalKey = (url) => {
  const unsplash = url.match(/photo-[\w-]+/)?.[0];
  if (unsplash && url.includes('images.unsplash.com')) return `unsplash:${unsplash}`;
  const pexels = url.match(/images\.pexels\.com\/photos\/(\d+)\//)?.[1];
  if (pexels) return `pexels:${pexels}`;
  return url.split('?')[0] ?? url;
};

/** @type {Map<string, any>} */
const banks = new Map();
/** @type {Set<string>} */
const globalKeys = new Set();
let total = 0;

for (const niche of NICHES) {
  const path = new URL(`../src/data/niche-media/${niche}.json`, import.meta.url)
    .pathname;
  check(`${niche} bank exists`, existsSync(path), path);
  if (!existsSync(path)) continue;
  const bank = JSON.parse(readFileSync(path, 'utf8'));
  banks.set(niche, bank);
  const images = Array.isArray(bank.images) ? bank.images : [];
  total += images.length;
  check(`${niche} count>=200`, images.length >= 200, `${images.length}`);
  check(`${niche} count field`, bank.count === images.length,
    `field=${bank.count} actual=${images.length}`);
  /** @type {Set<string>} */
  const localKeys = new Set();
  for (const img of images) {
    const key = canonicalKey(String(img.url ?? ''));
    check(`${niche} unique in niche`, !localKeys.has(key), key);
    check(`${niche} unique globally`, !globalKeys.has(key), key);
    localKeys.add(key);
    globalKeys.add(key);
    check(`${niche} https url`, String(img.url ?? '').startsWith('https://'), img.url);
    check(`${niche} subBucket`, typeof img.subBucket === 'string' && img.subBucket.length > 0, img.url);
    check(`${niche} source`, typeof img.source === 'string' && img.source.length > 0, img.url);
    const expected = img.width > img.height
      ? 'landscape'
      : img.height > img.width
        ? 'portrait'
        : 'square';
    check(`${niche} orientation`, img.orientation === expected,
      `${img.url} ${img.orientation} vs ${img.width}x${img.height}`);
    check(`${niche} focal`,
      typeof img.focal?.x === 'number' && img.focal.x >= 0 && img.focal.x <= 1 &&
      typeof img.focal?.y === 'number' && img.focal.y >= 0 && img.focal.y <= 1,
      img.url);
  }
  console.log(`bank ${niche} ${images.length}`);
}
console.log(`bank total ${total}`);
check('total>=3400', total >= 3400, `${total}`);

// --- HTTP HEAD verification (every URL, concurrent) -------------------------
if (!NO_HTTP) {
  /** @type {{ niche: string, url: string }[]} */
  const jobs = [];
  for (const [niche, bank] of banks) {
    for (const img of bank.images) jobs.push({ niche, url: img.url });
  }
  let cursor = 0;
  let done = 0;
  /**
   * @param {string} url
   * @returns {Promise<string | null>} failure reason or null
   */
  const headCheck = async (url) => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await fetch(url, {
          method: 'HEAD',
          headers: { 'User-Agent': 'Mozilla/5.0 (SketchOrder niche-media verifier)' },
          signal: AbortSignal.timeout(20000),
        });
        const ctype = res.headers.get('content-type') ?? '';
        if (res.status === 200 && ctype.startsWith('image/')) return null;
        if ([403, 404, 410].includes(res.status)) return `HEAD ${res.status}`;
        if (attempt === 1) return `HEAD ${res.status} ${ctype}`;
      } catch (err) {
        if (attempt === 1) return `HEAD error ${err instanceof Error ? err.name : 'unknown'}`;
      }
    }
    return 'HEAD unknown';
  };
  const worker = async () => {
    while (cursor < jobs.length) {
      const job = jobs[cursor];
      cursor += 1;
      if (!job) break;
      const failure = await headCheck(job.url);
      done += 1;
      if (failure) check(`${job.niche} http`, false, `${failure} ${job.url}`);
      if (done % 500 === 0) console.log(`head ${done}/${jobs.length}`);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, worker),
  );
  console.log(`head verified ${done}/${jobs.length}`);
}

// --- Allocator + fallback chain over the real engine -----------------------
const server = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'error',
  server: { middlewareMode: true },
  appType: 'custom',
});
try {
  const engine = await server.ssrLoadModule('/src/utils/nicheMediaEngine.ts');
  const order = engine.TEMPLATE_ALLOCATION_ORDER;
  check('allocation order 153', order.length === 153, `${order.length}`);
  for (const niche of NICHES) {
    const bank = banks.get(niche);
    if (!bank) continue;
    check(`${niche} register`, engine.registerNicheMediaBank(niche, bank) !== null);
    for (const sub of engine.SUB_STYLES_BY_NICHE[niche]) {
      const selections = order.map((/** @type {string} */ slug) =>
        engine.nicheMediaForTemplate({
          niche, subStyle: sub, templateSlug: slug, productCount: 20,
        }));
      const heroes = selections.map((/** @type {any} */ s) => s?.hero ?? '');
      check(`${niche}/${sub} heroes unique across 153`,
        new Set(heroes).size === 153,
        `${new Set(heroes).size} distinct`);
      for (const [i, sel] of selections.entries()) {
        if (!sel) {
          check(`${niche}/${sub} selection`, false, `null at ${order[i]}`);
          continue;
        }
        check(`${niche}/${sub} hero!=secondary`, sel.hero !== sel.secondary, order[i]);
        check(`${niche}/${sub} 20 products`, sel.products.length === 20,
          `${order[i]} ${sel.products.length}`);
        check(`${niche}/${sub} products no dup`,
          new Set(sel.products).size === sel.products.length, order[i]);
        check(`${niche}/${sub} products spare`,
          !sel.products.includes(sel.hero) && !sel.products.includes(sel.secondary),
          order[i]);
      }
      // 24-window hero+secondary slots disjoint.
      const secondaries = selections.map((/** @type {any} */ s) => s?.secondary ?? '');
      for (let start = 0; start + 24 <= order.length; start += 1) {
        const slots = [
          ...heroes.slice(start, start + 24),
          ...secondaries.slice(start, start + 24),
        ];
        check(`${niche}/${sub} 24-window slots`,
          new Set(slots).size === 48, `window ${start}`);
      }
    }
    // onError chain: failed + excluded never reappear, no repeats.
    const first = bank.images[0].url;
    const chain = engine.nicheImageFallbackChain({
      niche, failedUrl: first, exclude: [bank.images[1].url], limit: 10,
    });
    check(`${niche} fallback chain length`, chain.length === 10, `${chain.length}`);
    check(`${niche} fallback chain clean`,
      !chain.includes(first) &&
      !chain.includes(bank.images[1].url) &&
      new Set(chain).size === chain.length);
    check(`${niche} next verified`,
      engine.nextVerifiedNicheImage({ niche, failedUrl: first }) === chain[0] ||
      engine.nextVerifiedNicheImage({ niche, failedUrl: first }) !== first);
  }
  console.log('allocator: 153 heroes unique + 20 products, every niche/subStyle');
} finally {
  await server.close();
}

if (failures.length > 0) {
  console.error(`FAIL ${failures.length} checks`);
  for (const failure of failures.slice(0, 50)) console.error(`FAIL ${failure}`);
  process.exit(1);
}
console.log('verify-niche-media-200: ALL PASS');
