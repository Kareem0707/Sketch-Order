// Phase 1.5 sanitize-lookup equivalence probe.
// Run: node scripts/sanitize-lookup-fixtures.mjs
// No network. Loads the REAL handler core (api/_lib/handlers/
// sanitize-lookup.ts) plus the generated client + server indexes
// via Vite SSR, then for every one of the 150 templates proves:
//   1. server index data == client index data (deep equal)
//   2. lookup verdicts, fed EVERY hash/category in the catalog in
//      <=400-hash / <=200-category chunks exactly like the client
//      chunks a store config, union to the full-index foreign sets
//      (the templateCatalogIndex algorithm in storeSanitize.ts)
//      per domain: pi / pm / hero / preview / name / categories
//   3. the returned own entry == the client index own entry
//   4. an unknown templateId mirrors the client build (own null,
//      everything foreign)
// So a lookup-built TemplateCatalogIndex decides identically to the
// full-index one for any candidate a store config can present.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'error',
  server: { middlewareMode: true },
  appType: 'custom',
});
const handler = await server.ssrLoadModule(
  '/api/_lib/handlers/sanitize-lookup.ts',
);
const clientIndex = (
  await server.ssrLoadModule('/src/lib/templateSanitizeIndex.ts')
).TEMPLATE_SANITIZE_INDEX;
const serverIndex = (
  await server.ssrLoadModule('/api/_lib/template-sanitize-index.ts')
).TEMPLATE_SANITIZE_INDEX;
const { sanitizeLookup, MAX_LOOKUP_HASHES, MAX_LOOKUP_CATEGORIES } = handler;

let passed = 0;
/**
 * @param {string} name
 * @param {() => void} fn
 */
const check = (name, fn) => {
  fn();
  passed += 1;
  console.log('ok -', name);
};

/** @param {string | undefined} s */
const splitHashes = (s) => (s ? s.split(' ').filter(Boolean) : []);
const templateIds = Object.keys(clientIndex);

check('150 templates in both indexes, server data deep-equals client', () => {
  assert.equal(templateIds.length, 150);
  assert.deepEqual(serverIndex, clientIndex);
});

// Every candidate any store config could ever present.
const allHashes = new Set();
const allCategories = new Set();
for (const entry of Object.values(clientIndex)) {
  for (const h of splitHashes(entry.pi)) allHashes.add(h);
  for (const h of splitHashes(entry.pm)) allHashes.add(h);
  for (const h of splitHashes(entry.hero)) allHashes.add(h);
  if (entry.preview) allHashes.add(entry.preview);
  for (const h of splitHashes(entry.name)) allHashes.add(h);
  for (const c of entry.cats) allCategories.add(c);
}
const hashList = [...allHashes];
const categoryList = [...allCategories];
console.log(
  `candidates: ${hashList.length} hashes, ${categoryList.length} categories ` +
    `(caps ${MAX_LOOKUP_HASHES}/${MAX_LOOKUP_CATEGORIES} per request)`,
);

/**
 * @template T
 * @param {T[]} items
 * @param {number} size
 * @returns {T[][]}
 */
const chunk = (items, size) => {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out.length > 0 ? out : [[]];
};

/**
 * @typedef {{ pi: Set<string>, pm: Set<string>, hero: Set<string>,
 *   preview: Set<string>, name: Set<string>, categories: Set<string> }} ForeignSets
 */
/** @type {('pi' | 'pm' | 'hero' | 'preview' | 'name' | 'categories')[]} */
const FOREIGN_KEYS = ['pi', 'pm', 'hero', 'preview', 'name', 'categories'];

/** Full-index foreign sets — the storeSanitize.ts algorithm.
 *  @param {string} templateId
 *  @returns {ForeignSets} */
function fullForeignSets(templateId) {
  const own = clientIndex[templateId];
  const ownCategories = new Set(own?.cats ?? []);
  const ownPi = new Set(splitHashes(own?.pi));
  const ownPm = new Set(splitHashes(own?.pm));
  const ownHero = new Set(splitHashes(own?.hero));
  const ownPreview = new Set(own?.preview ? [own.preview] : []);
  const ownName = new Set(splitHashes(own?.name));
  const sets = {
    pi: new Set(),
    pm: new Set(),
    hero: new Set(),
    preview: new Set(),
    name: new Set(),
    categories: new Set(),
  };
  for (const [id, entry] of Object.entries(clientIndex)) {
    if (id === templateId) continue;
    for (const c of entry.cats) {
      if (!ownCategories.has(c)) sets.categories.add(c);
    }
    for (const h of splitHashes(entry.pi)) if (!ownPi.has(h)) sets.pi.add(h);
    for (const h of splitHashes(entry.pm)) if (!ownPm.has(h)) sets.pm.add(h);
    for (const h of splitHashes(entry.hero)) {
      if (!ownHero.has(h)) sets.hero.add(h);
    }
    if (entry.preview && !ownPreview.has(entry.preview)) {
      sets.preview.add(entry.preview);
    }
    for (const h of splitHashes(entry.name)) {
      if (!ownName.has(h)) sets.name.add(h);
    }
  }
  return sets;
}

/** Lookup verdicts unioned over client-style chunks.
 *  @param {string} templateId */
function lookupForeignSets(templateId) {
  const hashChunks = chunk(hashList, MAX_LOOKUP_HASHES);
  const categoryChunks = chunk(categoryList, MAX_LOOKUP_CATEGORIES);
  const requests = Math.max(hashChunks.length, categoryChunks.length);
  const sets = {
    pi: new Set(),
    pm: new Set(),
    hero: new Set(),
    preview: new Set(),
    name: new Set(),
    categories: new Set(),
  };
  let own = undefined;
  for (let i = 0; i < requests; i += 1) {
    const result = sanitizeLookup(
      templateId,
      hashChunks[i] ?? [],
      categoryChunks[i] ?? [],
    );
    own = result.own;
    for (const key of FOREIGN_KEYS) {
      for (const v of result.foreign[key]) sets[key].add(v);
    }
  }
  return { sets, own };
}

check('all 150 templates: lookup foreign sets == full-index foreign sets, own entry identical', () => {
  for (const templateId of templateIds) {
    const full = fullForeignSets(templateId);
    const { sets, own } = lookupForeignSets(templateId);
    assert.deepEqual(own, clientIndex[templateId], `${templateId} own entry`);
    for (const key of FOREIGN_KEYS) {
      assert.deepEqual(
        [...sets[key]].sort(),
        [...full[key]].sort(),
        `${templateId} foreign.${key}`,
      );
    }
  }
});

check('unknown templateId mirrors client build: own null, everything foreign', () => {
  const full = fullForeignSets('no-such-template');
  const { sets, own } = lookupForeignSets('no-such-template');
  assert.equal(own, null);
  for (const key of FOREIGN_KEYS) {
    assert.deepEqual([...sets[key]].sort(), [...full[key]].sort(), key);
  }
});

check('merchant candidates (unknown hashes/categories) get no foreign verdict', () => {
  const result = sanitizeLookup(
    templateIds[0],
    ['zzzzzz', '000000'],
    ['تشكيلة الموسم', 'الكل'],
  );
  for (const key of FOREIGN_KEYS) {
    assert.deepEqual(result.foreign[key], [], key);
  }
});

await server.close();
console.log(`\n${passed} checks passed`);
