// Special-first gallery verification (Worker D, 2026-12-19).
//
// Asserts the sorting/titles contract over the REAL gallery data
// path (GALLERY_INDEX + storeNicheForTemplate + the same
// partitionSpecialFirst TemplatesShowcasePage renders with):
//   - denominator 153 templates, exactly 10 Specials, and the
//     canonical Special order == config/template-tiers membership;
//   - «الكل»: Specials lead (10) ahead of the rest (143), divider
//     counts 10/143, permutation of 153, items by reference (no
//     title/tagline/likes field rewritten by ordering);
//   - EVERY category pill: Specials present in that category lead
//     in canonical order, rest has no Special, totals preserved;
//   - search cases (English + Arabic, Special-only, rest-only,
//     mixed): same Special-first partition of the matched set;
//   - favorites / most-used style inputs: rest order preserved
//     exactly, Specials re-canonicalised to the front;
//   - homepage 6 unchanged: Inferno first, exactly the first six
//     canonical Specials (homeFlagshipsLite + gallery index head);
//   - native unique titles preserved with no Brand Preview: index
//     name/nameEn/description are 153/153 unique, and the native
//     hero headline source (eo.heroLine ?? tagline ?? capped
//     description, the no-preview path in templateCardComposition)
//     is 153/153 unique in the per-card galleryLite data — no
//     generic duplicate hero titles;
//   - the showcase component actually renders the partition with
//     the counted divider (static wiring check, no default-view
//     gate left).
//
// Run (rolldown bundles the TS entry; no esbuild in this repo):
//   node_modules/.bin/rolldown scripts/verify-special-first-gallery.ts -o /tmp/verify-special-first-gallery.mjs
//   node /tmp/verify-special-first-gallery.mjs
// Exit 0 + stats JSON on pass; exit 1 with every failure listed.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GALLERY_INDEX, type GalleryIndexEntry } from '../src/components/galleryIndexLite';
import { HOME_FLAGSHIPS_LITE, HOME_TEMPLATE_COUNT_LITE } from '../src/components/homeFlagshipsLite';
import {
  STORE_CATEGORIES,
  storeNicheForTemplate,
} from '../src/components/storeCategories';
import {
  SPECIAL_FIRST_TEMPLATE_IDS,
  partitionSpecialFirst,
} from '../src/utils/interleave-templates';
import {
  SPECIAL_TEMPLATE_IDS,
  isSpecialTemplate,
} from '../config/template-tiers';

const failures: string[] = [];
const fail = (msg: string) => failures.push(msg);
const eq = (label: string, actual: unknown, expected: unknown) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    fail(`${label}: ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
  }
};
const ids = (items: readonly { id: string }[]) => items.map((t) => t.id);
const canonicalSubsequence = (present: ReadonlySet<string>) =>
  SPECIAL_FIRST_TEMPLATE_IDS.filter((id) => present.has(id));

/** The partition contract for one result list, whatever produced it. */
function checkResult(label: string, input: readonly GalleryIndexEntry[]) {
  const { special, rest, ordered } = partitionSpecialFirst(input);
  eq(`${label} total preserved`, ordered.length, input.length);
  eq(
    `${label} permutation`,
    [...ids(ordered)].sort(),
    [...ids(input)].sort(),
  );
  eq(
    `${label} specials canonical-first`,
    ids(special),
    canonicalSubsequence(new Set(ids(input).filter(isSpecialTemplate))),
  );
  if (rest.some((t) => isSpecialTemplate(t.id))) {
    fail(`${label}: rest still contains a Special (${ids(rest).filter(isSpecialTemplate)})`);
  }
  eq(
    `${label} rest order preserved`,
    ids(rest),
    ids(input.filter((t) => !isSpecialTemplate(t.id))),
  );
  eq(`${label} ordered = special ++ rest`, ids(ordered), [...ids(special), ...ids(rest)]);
  // Ordering returns items by reference — titles/taglines/likes on
  // the entry objects cannot be rewritten by sorting.
  if (!ordered.every((t) => input.includes(t))) {
    fail(`${label}: ordered contains a copied/rewritten entry`);
  }
  return { special, rest, ordered };
}

// --- Denominators -----------------------------------------------------------
eq('gallery index count', GALLERY_INDEX.length, 153);
eq('home lite count', HOME_TEMPLATE_COUNT_LITE, 153);
eq('special tier count', SPECIAL_TEMPLATE_IDS.size, 10);
eq('canonical special order count', SPECIAL_FIRST_TEMPLATE_IDS.length, 10);
eq(
  'canonical order == tier membership',
  [...SPECIAL_FIRST_TEMPLATE_IDS].sort(),
  [...SPECIAL_TEMPLATE_IDS].sort(),
);
eq(
  'specials present in catalog',
  ids(GALLERY_INDEX.filter((t) => isSpecialTemplate(t.id))).sort(),
  [...SPECIAL_TEMPLATE_IDS].sort(),
);

// --- «الكل» -----------------------------------------------------------------
const all = checkResult('all', GALLERY_INDEX);
eq('all divider counts', [all.special.length, all.rest.length], [10, 143]);
eq('all special order', ids(all.special), [...SPECIAL_FIRST_TEMPLATE_IDS]);

// --- Every category pill ------------------------------------------------------
// Same niche resolution as the showcase (no admin overrides here).
const nicheOf = (tmpl: GalleryIndexEntry) =>
  storeNicheForTemplate(tmpl.niche ?? undefined, tmpl.category, tmpl.id);
const categoryStats: Record<string, { total: number; special: number; rest: number }> = {};
for (const category of STORE_CATEGORIES) {
  const inCategory = GALLERY_INDEX.filter((t) => nicheOf(t) === category.id)
    // The showcase's filtered order: raw catalog position.
    .sort((a, b) => a.catalogIndex - b.catalogIndex);
  if (inCategory.length === 0) continue;
  const { special, rest } = checkResult(`category ${category.id}`, inCategory);
  categoryStats[category.id] = {
    total: inCategory.length,
    special: special.length,
    rest: rest.length,
  };
}
eq(
  'categories cover the catalog',
  Object.values(categoryStats).reduce((n, c) => n + c.total, 0),
  153,
);
eq(
  'category specials cover the ten',
  Object.values(categoryStats).reduce((n, c) => n + c.special, 0),
  10,
);
// Spot-check the categories that actually hold Specials.
eq('fashion specials', categoryStats.fashion?.special, 5);
for (const id of ['food', 'shoes', 'electronics', 'perfume', 'watches']) {
  eq(`${id} specials`, categoryStats[id]?.special, 1);
}

// --- Search -------------------------------------------------------------------
// Same Arabic-aware folding + haystack fields as the showcase
// (minus locale labels, which only add matches).
const normalizeSearchText = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
const search = (query: string) => {
  const q = normalizeSearchText(query.trim());
  return GALLERY_INDEX.filter((tmpl) => {
    const haystack = normalizeSearchText(
      [
        tmpl.id, tmpl.name, tmpl.nameEn, tmpl.description, tmpl.tag,
        tmpl.categoryBadge, nicheOf(tmpl), tmpl.family,
      ].join(' ').toLowerCase(),
    );
    return q === '' || haystack.includes(q);
  }).sort((a, b) => a.catalogIndex - b.catalogIndex);
};
const searchStats: Record<string, { total: number; special: number; first: string | null }> = {};
for (const query of ['streetwear', 'سنيكرز', 'عطور', 'inferno', 'nabta', 'zzzz-no-match']) {
  const matched = search(query);
  const { special, ordered } = checkResult(`search "${query}"`, matched);
  searchStats[query] = {
    total: matched.length,
    special: special.length,
    first: ordered[0]?.id ?? null,
  };
}
if (!(searchStats.streetwear.special >= 4)) {
  fail(`search "streetwear" specials ${searchStats.streetwear.special}, expected >= 4`);
}
eq('search "inferno" is Special-only', [searchStats.inferno.total, searchStats.inferno.special], [1, 1]);
eq('search "nabta" is rest-only', searchStats.nabta.special, 0);
eq('search no-match is empty', searchStats['zzzz-no-match'].total, 0);

// --- Favorites / most-used style orderings -------------------------------------
// Favorites in arbitrary liked order; most-used = largest niche
// first. In both, the rest must keep the caller's order exactly.
const byId = new Map(GALLERY_INDEX.map((t) => [t.id, t] as const));
const favoritesInput = ['kicks', 'chrono', 'nabta-plants', 'inferno', 'volt']
  .map((id) => byId.get(id))
  .filter((t): t is GalleryIndexEntry => Boolean(t));
const favorites = checkResult('favorites', favoritesInput);
eq('favorites special order', ids(favorites.special), ['inferno', 'chrono']);
eq('favorites rest order', ids(favorites.rest), ['kicks', 'nabta-plants', 'volt']);

const nicheCounts = new Map<string, number>();
for (const t of GALLERY_INDEX) nicheCounts.set(nicheOf(t), (nicheCounts.get(nicheOf(t)) ?? 0) + 1);
const largestNiches = new Set(
  [...nicheCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id),
);
const mostUsedInput = GALLERY_INDEX.filter((t) => largestNiches.has(nicheOf(t)))
  .sort((a, b) => a.catalogIndex - b.catalogIndex)
  .sort((a, b) => (nicheCounts.get(nicheOf(b)) ?? 0) - (nicheCounts.get(nicheOf(a)) ?? 0));
const mostUsed = checkResult('most-used', mostUsedInput);

// --- Homepage 6 unchanged --------------------------------------------------------
eq('homepage count', HOME_FLAGSHIPS_LITE.length, 6);
eq('homepage ids', ids(HOME_FLAGSHIPS_LITE), [...SPECIAL_FIRST_TEMPLATE_IDS.slice(0, 6)]);
eq('homepage first is Inferno', HOME_FLAGSHIPS_LITE[0]?.id, 'inferno');
eq('gallery head matches homepage', ids(GALLERY_INDEX.slice(0, 6)), ids(HOME_FLAGSHIPS_LITE));

// --- Native unique titles (no Brand Preview) --------------------------------------
for (const field of ['name', 'nameEn', 'description'] as const) {
  eq(`unique native ${field}`, new Set(GALLERY_INDEX.map((t) => t[field])).size, 153);
}
// Per-card native hero headline: eo.heroLine ?? tagline ?? capped
// description — the exact no-preview fallback chain coverHeroProps
// uses (templateCardComposition, untouched by this worker).
const coverHeadline = (text: string, max = 48): string => {
  const clean = text.replace(/\s+/g, ' ').trim();
  if ([...clean].length <= max) return clean;
  const cut = [...clean].slice(0, max - 1).join('');
  const atWord = cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s—–\-،,.:؛]+$/u, '');
  return `${atWord || cut.trimEnd()}…`;
};
const liteDir = join(process.cwd(), 'src/components/galleryLite');
const headlines: string[] = [];
for (const file of readdirSync(liteDir).filter((f) => f.endsWith('.ts'))) {
  const source = readFileSync(join(liteDir, file), 'utf8');
  const data = JSON.parse(source.slice(source.indexOf('{')).replace(/;\s*$/, '')) as {
    meta: { description: string; eo?: { heroLine?: string } };
    tagline?: string | null;
  };
  headlines.push(
    data.meta.eo?.heroLine ?? data.tagline ?? coverHeadline(data.meta.description),
  );
}
eq('galleryLite card count', headlines.length, 153);
eq('unique native hero headlines', new Set(headlines).size, 153);
eq(
  'unique native hero headlines at mobile 28 cap',
  new Set(headlines.map((h) => coverHeadline(h, 28))).size,
  153,
);

// --- Showcase wiring (static) -------------------------------------------------------
const showcase = readFileSync(
  join(process.cwd(), 'src/components/TemplatesShowcasePage.tsx'),
  'utf8',
);
if (!showcase.includes('partitionSpecialFirst(filteredTemplates)')) {
  fail('showcase does not partition filteredTemplates Special-first');
}
if (!showcase.includes('data-special-rest-divider')) {
  fail('showcase renders no Special/rest divider');
}
if (!showcase.includes('data-special-templates-count')) {
  fail('showcase Special panel shows no count');
}
if (/isDefaultView\s*\?/.test(showcase)) {
  fail('showcase still gates the Special section to the default view');
}

const stats = {
  templates: GALLERY_INDEX.length,
  specials: SPECIAL_TEMPLATE_IDS.size,
  all: { special: all.special.length, rest: all.rest.length },
  categories: categoryStats,
  search: searchStats,
  mostUsed: {
    total: mostUsedInput.length,
    special: mostUsed.special.length,
    rest: mostUsed.rest.length,
  },
  homepage6: ids(HOME_FLAGSHIPS_LITE),
  uniqueNativeTitles: {
    name: new Set(GALLERY_INDEX.map((t) => t.name)).size,
    nameEn: new Set(GALLERY_INDEX.map((t) => t.nameEn)).size,
    description: new Set(GALLERY_INDEX.map((t) => t.description)).size,
    heroHeadline: new Set(headlines).size,
  },
  failures,
};
console.log(JSON.stringify(stats, null, 2));
if (failures.length > 0) {
  console.error(`FAIL ${failures.length}: ${failures.join(' | ')}`);
  process.exit(1);
}
console.log('PASS special-first gallery: 153 templates, 10 Specials first in every category/search/filter');
