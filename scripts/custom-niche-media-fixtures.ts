// Worker F fixtures: custom-niche image search backend, fully
// mocked (no live keys, no network). Covers planner-query
// precedence + deterministic Arabic-brief expansion, provider
// gating by env keys, license/dimension/orientation/relevance/
// banned-term filters, dedupe, WebP/srcset metadata, niche-bank
// backfill to target, exact + semantic cache, 429 circuit breaker,
// provider timeout isolation, secret non-leakage, and the HTTP
// handler guards (405 / cross-origin / empty-content bank answer /
// mocked provider POST).
// Run: npm run verify:custom-niche-media
import {
  __resetCustomNicheMediaStateForTests,
  customNicheMediaHandler,
  planCustomNicheQueries,
  searchCustomNicheMedia,
  type CustomNicheMediaDeps,
} from '../api/_lib/custom-niche-media.ts';
import type { ApiRequest, ApiResponse } from '../api/_lib/server.ts';

const failures: string[] = [];
let checks = 0;
const check = (cond: boolean, msg: string) => {
  checks += 1;
  if (!cond) failures.push(msg);
};

interface RecordedCall {
  url: string;
  headers: Record<string, string>;
}

const jsonResponse = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

// --- Mock provider payloads -------------------------------------------
const openversePayload = {
  results: [
    {
      id: 'ov-1', title: 'Oversized hoodie on clothing rack',
      url: 'https://live.staticflickr.com/1/hoodie.jpg',
      foreign_landing_url: 'https://flickr.com/photos/x/1',
      width: 2400, height: 1600, license: 'by', license_url: 'https://creativecommons.org/licenses/by/2.0/',
      creator: 'Jane Doe', creator_url: 'https://flickr.com/jane',
      tags: [{ name: 'hoodie' }, { name: 'streetwear' }],
    },
    {
      // NC license: must be dropped (commercial storefront).
      id: 'ov-nc', title: 'Hoodie streetwear shot',
      url: 'https://live.staticflickr.com/2/nc.jpg',
      foreign_landing_url: 'https://flickr.com/photos/x/2',
      width: 2400, height: 1600, license: 'by-nc', license_url: '',
      creator: 'NC', creator_url: '', tags: [{ name: 'hoodie' }],
    },
    {
      // Banned subject term: must be dropped (no-women rule).
      id: 'ov-woman', title: 'Woman wearing hoodie',
      url: 'https://live.staticflickr.com/3/w.jpg',
      foreign_landing_url: 'https://flickr.com/photos/x/3',
      width: 2400, height: 1600, license: 'cc0', license_url: '',
      creator: 'A', creator_url: '', tags: [{ name: 'hoodie' }],
    },
    {
      // Too small: must be dropped.
      id: 'ov-small', title: 'Hoodie thumbnail',
      url: 'https://live.staticflickr.com/4/s.jpg',
      foreign_landing_url: 'https://flickr.com/photos/x/4',
      width: 320, height: 240, license: 'cc0', license_url: '',
      creator: 'B', creator_url: '', tags: [{ name: 'hoodie' }],
    },
    {
      // Off-topic (no relevance term): zero-key must drop.
      id: 'ov-off', title: 'Mountain landscape sunset valley',
      url: 'https://live.staticflickr.com/5/m.jpg',
      foreign_landing_url: 'https://flickr.com/photos/x/5',
      width: 3000, height: 2000, license: 'cc0', license_url: '',
      creator: 'C', creator_url: '', tags: [{ name: 'mountain' }],
    },
    {
      // Duplicate URL of ov-1 under another id: dedupe drops it.
      id: 'ov-dupe', title: 'Hoodie rack again',
      url: 'https://live.staticflickr.com/1/hoodie.jpg',
      foreign_landing_url: 'https://flickr.com/photos/x/6',
      width: 2400, height: 1600, license: 'cc0', license_url: '',
      creator: 'D', creator_url: '', tags: [{ name: 'hoodie' }],
    },
  ],
};

const wikimediaPayload = {
  query: {
    pages: [
      {
        pageid: 11, title: 'File:Hoodie clothing rack.jpg',
        imageinfo: [{
          url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Hoodie_clothing_rack.jpg',
          thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Hoodie_clothing_rack.jpg/1200px-Hoodie_clothing_rack.jpg',
          width: 3000, height: 2000, mime: 'image/jpeg',
          descriptionurl: 'https://commons.wikimedia.org/wiki/File:Hoodie_clothing_rack.jpg',
          extmetadata: {
            LicenseShortName: { value: 'CC BY-SA 4.0' },
            LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' },
            Artist: { value: '<a href="#">Sam Photographer</a>' },
            ImageDescription: { value: 'Hoodie garments on a clothing rack' },
          },
        }],
      },
      {
        // GFDL-only: must be dropped.
        pageid: 12, title: 'File:Streetwear hoodie.jpg',
        imageinfo: [{
          url: 'https://upload.wikimedia.org/wikipedia/commons/c/cd/Streetwear_hoodie.jpg',
          thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/c/cd/Streetwear_hoodie.jpg/1200px-Streetwear_hoodie.jpg',
          width: 3000, height: 2000, mime: 'image/jpeg',
          descriptionurl: 'https://commons.wikimedia.org/wiki/File:Streetwear_hoodie.jpg',
          extmetadata: {
            LicenseShortName: { value: 'GFDL 1.2' },
            LicenseUrl: { value: '' },
            Artist: { value: 'Old' },
            ImageDescription: { value: 'Streetwear hoodie' },
          },
        }],
      },
      {
        // Portrait: dropped when landscape requested (case 2).
        pageid: 13, title: 'File:Hoodie portrait.jpg',
        imageinfo: [{
          url: 'https://upload.wikimedia.org/wikipedia/commons/e/ef/Hoodie_portrait.jpg',
          thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/ef/Hoodie_portrait.jpg/1200px-Hoodie_portrait.jpg',
          width: 1200, height: 1800, mime: 'image/jpeg',
          descriptionurl: 'https://commons.wikimedia.org/wiki/File:Hoodie_portrait.jpg',
          extmetadata: {
            LicenseShortName: { value: 'CC0' },
            LicenseUrl: { value: 'https://creativecommons.org/publicdomain/zero/1.0' },
            Artist: { value: 'Pat' },
            ImageDescription: { value: 'Oversized hoodie garment' },
          },
        }],
      },
    ],
  },
};

const pexelsPayload = {
  photos: [
    {
      id: 101, width: 4000, height: 2667,
      url: 'https://www.pexels.com/photo/101/',
      photographer: 'Pex Photographer', photographer_url: 'https://www.pexels.com/@pex',
      alt: 'Oversized hoodie hanging on rack',
      src: { original: 'https://images.pexels.com/photos/101/pexels-photo-101.jpeg' },
    },
    {
      // Generic alt, no term match: curated rank floor keeps it.
      id: 102, width: 3000, height: 2000,
      url: 'https://www.pexels.com/photo/102/',
      photographer: 'Pex Two', photographer_url: 'https://www.pexels.com/@pex2',
      alt: 'Assorted garments in a shop',
      src: { original: 'https://images.pexels.com/photos/102/pexels-photo-102.jpeg' },
    },
  ],
};

const unsplashPayload = {
  results: [
    {
      id: 'un-1', width: 5000, height: 3333,
      alt_description: 'Streetwear hoodie flat lay',
      description: null,
      urls: { raw: 'https://images.unsplash.com/photo-123?ixid=abc' },
      links: { html: 'https://unsplash.com/photos/un-1' },
      user: { name: 'Una Splash', links: { html: 'https://unsplash.com/@una' } },
      tags: [{ title: 'hoodie' }],
    },
  ],
};

const pixabayPayload = {
  hits: [
    {
      id: 201, pageURL: 'https://pixabay.com/photos/201/',
      tags: 'hoodie, streetwear, clothing',
      webformatURL: 'https://cdn.pixabay.com/photo/201_640.jpg',
      largeImageURL: 'https://cdn.pixabay.com/photo/201_1280.jpg',
      imageWidth: 4000, imageHeight: 2667, user: 'Pix User', user_id: 99,
    },
  ],
};

function mockFetch(
  calls: RecordedCall[],
  overrides: Partial<Record<string, () => Promise<Response>>> = {},
): NonNullable<CustomNicheMediaDeps['fetchFn']> {
  return async (url, init) => {
    calls.push({ url, headers: (init.headers ?? {}) as Record<string, string> });
    const route = (name: string, payload: unknown) =>
      overrides[name] ? overrides[name]() : Promise.resolve(jsonResponse(payload));
    if (url.includes('api.pexels.com')) return route('pexels', pexelsPayload);
    if (url.includes('api.unsplash.com')) return route('unsplash', unsplashPayload);
    if (url.includes('pixabay.com/api')) return route('pixabay', pixabayPayload);
    if (url.includes('api.openverse.org')) return route('openverse', openversePayload);
    if (url.includes('commons.wikimedia.org')) return route('wikimedia', wikimediaPayload);
    throw new Error(`unexpected mock url host: ${new URL(url).hostname}`);
  };
}

const BRIEF = 'متجر هودي اوفرسايز وملابس ستريت وير للشباب';
const BANK = Array.from(
  { length: 30 },
  (_, i) => `https://images.pexels.com/photos/${9000 + i}/pexels-photo-${9000 + i}.jpeg?auto=compress&cs=tinysrgb&w=800`,
);

// --- 1. Query planning -------------------------------------------------
{
  const plan = planCustomNicheQueries({
    brief: BRIEF, storeName: 'SOUQ360', niche: 'fashion',
    subStyle: 'streetwear_oversized',
  });
  check(plan.querySource === 'deterministic', 'no planner -> deterministic');
  check(plan.queries.length >= 3 && plan.queries.length <= 6, 'expansion 3..6 queries');
  check(
    plan.queries.some((q) => q.includes('hoodie')),
    `arabic brief maps to english hoodie query: ${plan.queries.join(' | ')}`,
  );
  check(plan.relevanceTerms.includes('hoodie'), 'relevance terms include hoodie');

  const planned = planCustomNicheQueries({
    brief: BRIEF, storeName: '', niche: 'fashion',
    subStyle: 'streetwear_oversized',
    queries: ['oversized hoodie product photography', 'https://evil.example/x', 'هودي فقط'],
  });
  check(planned.queries[0] === 'oversized hoodie product photography', 'planner query first');
  check(!planned.queries.some((q) => q.includes('evil')), 'URL planner query dropped');
  check(planned.querySource === 'mixed', 'planner+expansion = mixed');
}

// --- 2. Zero-key only: gating, filters, backfill, cache ----------------
{
  __resetCustomNicheMediaStateForTests();
  const calls: RecordedCall[] = [];
  const deps: CustomNicheMediaDeps = { fetchFn: mockFetch(calls), envVars: {}, bankUrls: BANK };
  const result = await searchCustomNicheMedia(
    { brief: BRIEF, targetCount: 10, orientation: 'landscape' },
    deps,
  );
  check(result.niche === 'fashion', `brief classifies fashion, got ${result.niche}`);
  check(
    calls.every((c) => c.url.includes('openverse') || c.url.includes('wikimedia')),
    'no keys -> only zero-key providers called',
  );
  check(result.providers.pexels.state === 'not_configured', 'pexels not_configured');
  check(result.providers.unsplash.configured === false, 'unsplash not configured');
  check(result.providers.pixabay.configured === false, 'pixabay not configured');
  const ids = result.images.map((i) => i.id);
  check(ids.includes('openverse:ov-1'), 'openverse CC-BY kept');
  check(!ids.includes('openverse:ov-nc'), 'openverse NC dropped');
  check(!ids.includes('openverse:ov-woman'), 'banned-term image dropped');
  check(!ids.includes('openverse:ov-small'), 'undersized image dropped');
  check(!ids.includes('openverse:ov-off'), 'off-topic zero-key image dropped');
  check(!ids.includes('openverse:ov-dupe'), 'duplicate URL deduped');
  check(ids.includes('wikimedia:11'), 'wikimedia CC BY-SA kept');
  check(!ids.includes('wikimedia:12'), 'wikimedia GFDL dropped');
  check(!ids.includes('wikimedia:13'), 'portrait dropped under landscape');
  const ov = result.images.find((i) => i.id === 'openverse:ov-1');
  check(ov?.license.attributionRequired === true, 'CC-BY attribution required');
  check(ov?.attribution?.name === 'Jane Doe', 'attribution name carried');
  const wm = result.images.find((i) => i.id === 'wikimedia:11');
  check(Boolean(wm?.srcset.includes('640px-')), 'wikimedia thumb srcset widths');
  check(wm?.attribution?.name === 'Sam Photographer', 'wikimedia artist html stripped');
  check(result.images.length === 10, `backfilled to target 10, got ${result.images.length}`);
  check(result.backfilled === 8, `backfilled 8 from bank, got ${result.backfilled}`);
  check(result.source === 'mixed', 'source mixed');
  const bankImg = result.images.find((i) => i.provider === 'niche-bank');
  check(Boolean(bankImg?.url.includes('fm=webp')), 'bank backfill webp url');
  check(Boolean(bankImg?.srcset.includes('1200w')), 'bank backfill srcset');

  // Exact cache: second identical search makes no provider calls.
  const callsBefore = calls.length;
  const cached = await searchCustomNicheMedia(
    { brief: BRIEF, targetCount: 10, orientation: 'landscape' },
    deps,
  );
  check(cached.cached && cached.semanticCache === 'exact', 'exact cache hit');
  check(calls.length === callsBefore, 'cache hit = zero provider calls');

  // Semantic cache: near-identical brief (one extra token).
  const semantic = await searchCustomNicheMedia(
    { brief: `${BRIEF} جديده`, targetCount: 8, orientation: 'landscape' },
    deps,
  );
  check(
    semantic.cached && semantic.semanticCache === 'semantic',
    `semantic cache hit, got ${semantic.semanticCache}`,
  );
  check(semantic.images.length === 8, 'semantic hit sliced to target');
  check(calls.length === callsBefore, 'semantic hit = zero provider calls');
}

// --- 3. Keyed providers: auth headers, webp, no secret leakage ---------
{
  __resetCustomNicheMediaStateForTests();
  const calls: RecordedCall[] = [];
  const deps: CustomNicheMediaDeps = {
    fetchFn: mockFetch(calls),
    envVars: {
      PEXELS_API_KEY: 'test-pexels-key',
      UNSPLASH_ACCESS_KEY: 'test-unsplash-key',
      PIXABAY_API_KEY: 'test-pixabay-key',
    },
    bankUrls: BANK,
    disableCache: true,
  };
  const result = await searchCustomNicheMedia(
    { brief: BRIEF, queries: ['oversized hoodie streetwear'], targetCount: 24 },
    deps,
  );
  check(result.querySource === 'mixed' || result.querySource === 'planner', 'planner queries used');
  check(result.queries[0] === 'oversized hoodie streetwear', 'planner query leads');
  const pexelsCall = calls.find((c) => c.url.includes('api.pexels.com'));
  check(pexelsCall?.headers.Authorization === 'test-pexels-key', 'pexels key in header');
  const unsplashCall = calls.find((c) => c.url.includes('api.unsplash.com'));
  check(
    unsplashCall?.headers.Authorization === 'Client-ID test-unsplash-key',
    'unsplash Client-ID header',
  );
  check(calls.some((c) => c.url.includes('pixabay.com/api')), 'pixabay called when keyed');
  const serialized = JSON.stringify(result);
  check(
    !serialized.includes('test-pexels-key') &&
      !serialized.includes('test-unsplash-key') &&
      !serialized.includes('test-pixabay-key'),
    'no provider key leaks into result',
  );
  const pexelsImg = result.images.find((i) => i.id === 'pexels:101');
  check(Boolean(pexelsImg?.url.includes('fm=webp&w=1200')), 'pexels webp 1200 url');
  check(Boolean(pexelsImg?.srcset.includes('400w')), 'pexels srcset has 400w');
  check(pexelsImg?.format === 'webp', 'pexels format webp');
  check(
    result.images.some((i) => i.id === 'pexels:102'),
    'curated generic-alt kept by rank floor',
  );
  const unsplashImg = result.images.find((i) => i.id === 'unsplash:un-1');
  check(Boolean(unsplashImg?.url.includes('fm=webp')), 'unsplash webp url');
  const pixabayImg = result.images.find((i) => i.id === 'pixabay:201');
  check(pixabayImg?.format === 'jpeg', 'pixabay stays jpeg (no transform CDN)');
  check(Boolean(pixabayImg?.srcset.includes('1280w')), 'pixabay srcset large candidate');
  check(result.images.length === 24, `target 24 reached, got ${result.images.length}`);
  check(
    result.images.every((i, idx, arr) => idx === 0 || arr[idx - 1]!.score >= i.score || i.provider === 'niche-bank'),
    'provider images sorted by score desc',
  );
}

// --- 4. 429 breaker + timeout isolation --------------------------------
{
  __resetCustomNicheMediaStateForTests();
  const calls: RecordedCall[] = [];
  const deps: CustomNicheMediaDeps = {
    fetchFn: mockFetch(calls, {
      pexels: async () => jsonResponse({}, 429, { 'retry-after': '120' }),
      openverse: async () => {
        const err = new Error('The operation was aborted');
        err.name = 'AbortError';
        throw err;
      },
    }),
    envVars: { PEXELS_API_KEY: 'k' },
    bankUrls: BANK,
    disableCache: true,
  };
  const first = await searchCustomNicheMedia({ brief: BRIEF, targetCount: 6 }, deps);
  check(first.providers.pexels.state === 'error', '429 pexels state error');
  check(first.providers.openverse.state === 'timeout', 'openverse timeout isolated');
  check(first.providers.wikimedia.state === 'ok', 'wikimedia still ok');
  check(first.images.length === 6, 'backfill covers provider failures');

  const pexelsCallsBefore = calls.filter((c) => c.url.includes('pexels')).length;
  const second = await searchCustomNicheMedia({ brief: BRIEF, targetCount: 6 }, deps);
  check(second.providers.pexels.state === 'cooldown', 'breaker opens after 429');
  check(
    calls.filter((c) => c.url.includes('pexels')).length === pexelsCallsBefore,
    'cooldown provider not called again',
  );
}

// --- 5. Real niche pool backfill (no override) --------------------------
{
  __resetCustomNicheMediaStateForTests();
  const calls: RecordedCall[] = [];
  const result = await searchCustomNicheMedia(
    { brief: 'قهوه مختصه وكافيه', targetCount: 12 },
    {
      fetchFn: mockFetch(calls, {
        openverse: async () => jsonResponse({ results: [] }),
        wikimedia: async () => jsonResponse({ query: { pages: [] } }),
      }),
      envVars: {},
      disableCache: true,
    },
  );
  check(result.niche === 'food', `coffee brief -> food, got ${result.niche}`);
  check(result.source === 'niche-bank', 'bank-only source when providers empty');
  check(result.images.length === 12, `real pool backfills 12, got ${result.images.length}`);
  check(
    result.images.every((i) => i.provider === 'niche-bank' && i.url.startsWith('https://')),
    'bank images are https pool urls',
  );
}

// --- 6. HTTP handler guards (global fetch stubbed, env keyless) --------
{
  __resetCustomNicheMediaStateForTests();
  for (const name of ['PEXELS_API_KEY', 'UNSPLASH_ACCESS_KEY', 'UNSPLASH_API_KEY', 'PIXABAY_API_KEY', 'TURNSTILE_SECRET_KEY']) {
    delete process.env[name];
  }
  const calls: RecordedCall[] = [];
  const fetchFn = mockFetch(calls);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) =>
    fetchFn(String(url), init ?? {}, 4500)) as typeof fetch;

  const runHandler = async (req: Partial<ApiRequest>) => {
    let status = 0;
    let payload: Record<string, unknown> = {};
    const res: ApiResponse = {
      status(code: number) { status = code; return res; },
      json(body: unknown) { payload = body as Record<string, unknown>; },
      setHeader() { /* noop */ },
    };
    await customNicheMediaHandler(
      { headers: { host: 'sketchorder.vercel.app' }, ...req } as ApiRequest,
      res,
    );
    return { status, payload };
  };

  try {
    const method = await runHandler({ method: 'GET', body: {} });
    check(method.status === 405, 'GET -> 405');

    const cross = await runHandler({
      method: 'POST',
      headers: { host: 'sketchorder.vercel.app', origin: 'https://evil.example' },
      body: { description: BRIEF },
    });
    check(cross.status === 403, 'cross-origin -> 403');

    const empty = await runHandler({ method: 'POST', body: {} });
    check(empty.status === 200 && empty.payload.source === 'niche-bank', 'empty -> bank answer');
    check(calls.length === 0, 'empty -> zero provider calls');

    const ok = await runHandler({
      method: 'POST',
      headers: { host: 'sketchorder.vercel.app', 'x-real-ip': '203.0.113.7' },
      body: { description: BRIEF, targetCount: 10 },
    });
    check(ok.status === 200 && ok.payload.ok === true, 'POST brief -> 200 ok');
    check(
      Array.isArray(ok.payload.images) && (ok.payload.images as unknown[]).length === 10,
      'handler returns targetCount images',
    );
    check(
      calls.every((c) => c.url.includes('openverse') || c.url.includes('wikimedia')),
      'handler keyless env -> zero-key providers only',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
}

{
  const plan = planCustomNicheQueries({
    brief: 'بيع ميداليات باشكال انمي', storeName: 'Souq360',
    niche: 'handmade', subStyle: 'artisan_craft',
  });
  check(plan.queries.some((q) => q.includes('anime') && q.includes('keychain')),
    `anime brief maps to keychain query: ${plan.queries.join(' | ')}`);
  check(!plan.queries.some((q) => /hoodie|clothing|streetwear/.test(q)),
    'anime queries carry no fashion seeds');
}

if (failures.length > 0) {
  console.error(`custom-niche-media fixtures: ${failures.length}/${checks} FAILED`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(`custom-niche-media fixtures: ${checks}/${checks} passed`);
