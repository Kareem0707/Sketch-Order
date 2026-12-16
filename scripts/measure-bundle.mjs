// Bundle measure (Phase 1.5) — FROZEN METHOD, do not tweak per run.
//
//   node scripts/measure-bundle.mjs [distDir]
//
// Sizes are gzip level 9, KB = bytes / 1024, computed per file and
// summed (per-file gzip, never gzip-of-concatenation: each chunk is
// a separate HTTP response on the wire).
//
// Static closure: BFS from the route roots over static imports only,
// parsed from dist JS as  from"./x.js"  /  import"./x.js"  (both
// quote styles). Dynamic import(`./x.js`) is NOT followed — lazy
// chunks enter a route total only through the named additions below.
//
// Roots:
//   entry     = index-*.js named by dist/index.html's module script
//   home      = entry + LandingPage-*.js
//   templates = entry + TemplatesShowcasePage-*.js
//   store     = entry + TenantLiveStore-*.js
//
// Named additions (dynamic chunks a first visit to the route really
// downloads; each addition contributes its own static closure, files
// already in the route closure counted once):
//   ar locale chunk (ar-*.js)      home, templates, store
//   index-*.css                    home, templates, store
//   platform-*.css                 home, templates
//   storefront-*.css               store
//   FloatingBottomNav-*.css        home, templates (dock mounted)
//   templateCardComposition-*.css  templates only
//   SupportChatWidget-*.js         home, templates (mounted there;
//                                  NOT mounted on the store branch)
//   templateSanitizeIndex-*.js     store only, "eventual": dynamic-
//                                  imported on the store load path.
//                                  Since Phase 1.5 the PUBLIC branch
//                                  gets verdicts from
//                                  /api/sanitize-lookup and never
//                                  downloads this chunk (owner /
//                                  fallback still can, so the chunk
//                                  remains in dist). It stays in the
//                                  frozen store total for baseline
//                                  comparability; the extra
//                                  store-public line below excludes
//                                  it — that is what a public
//                                  shopper actually downloads.
//   entry                          no additions (shell only)
//
// The extra "store-eventual" line = store static + sanitize index +
// storefront CSS (excludes ar locale + index CSS) — the scale the
// Phase 1.5 baseline quoted for the store (247.0) so before/after
// stays comparable on both scales.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const distDir = process.argv[2] ?? 'dist';
const assetsDir = join(distDir, 'assets');
if (!existsSync(assetsDir)) {
  console.error(`no assets dir at ${assetsDir} — build first`);
  process.exit(1);
}
const files = new Set(readdirSync(assetsDir));

/** @type {Map<string, number>} */
const gzCache = new Map();
/** @param {string} file */
const gzKB = (file) => {
  if (!gzCache.has(file)) {
    gzCache.set(
      file,
      gzipSync(readFileSync(join(assetsDir, file)), { level: 9 }).length /
        1024,
    );
  }
  return gzCache.get(file) ?? 0;
};

const STATIC_IMPORT_RE = /(?:from|import)\s*["']\.\/([^"']+\.js)["']/g;
/** @param {(string | null)[]} roots */
function staticClosure(roots) {
  const seen = new Set();
  const queue = [...roots];
  while (queue.length > 0) {
    const file = queue.pop();
    if (!file || seen.has(file) || !files.has(file)) continue;
    seen.add(file);
    if (!file.endsWith('.js')) continue;
    const src = readFileSync(join(assetsDir, file), 'utf8');
    for (const m of src.matchAll(STATIC_IMPORT_RE)) queue.push(m[1]);
  }
  return seen;
}

/**
 * @param {string} prefix
 * @param {string} ext
 */
const findChunk = (prefix, ext) =>
  [...files].find((f) => f.startsWith(prefix) && f.endsWith(ext)) ?? null;

// Entry root comes from dist/index.html, never from a guess.
const indexHtml = readFileSync(join(distDir, 'index.html'), 'utf8');
const entryMatch = /src="\/assets\/(index-[^"]+\.js)"/.exec(indexHtml);
if (!entryMatch) {
  console.error('entry chunk not found in dist/index.html');
  process.exit(1);
}
const entry = entryMatch[1];

const ar = findChunk('ar-', '.js');
const support = findChunk('SupportChatWidget-', '.js');
const sanitize = findChunk('templateSanitizeIndex-', '.js');
const css = {
  index: findChunk('index-', '.css'),
  platform: findChunk('platform-', '.css'),
  storefront: findChunk('storefront-', '.css'),
  floatingBottomNav: findChunk('FloatingBottomNav-', '.css'),
  templateCardComposition: findChunk('templateCardComposition-', '.css'),
};

const ROUTES = [
  { name: 'entry', roots: [entry], additions: [] },
  {
    name: 'home',
    roots: [entry, findChunk('LandingPage-', '.js')],
    additions: [ar, css.index, css.platform, css.floatingBottomNav, support],
  },
  {
    name: 'templates',
    roots: [entry, findChunk('TemplatesShowcasePage-', '.js')],
    additions: [
      ar,
      css.index,
      css.platform,
      css.floatingBottomNav,
      css.templateCardComposition,
      support,
    ],
  },
  {
    name: 'store',
    roots: [entry, findChunk('TenantLiveStore-', '.js')],
    additions: [ar, css.index, css.storefront, sanitize],
  },
];

/** @param {Set<string>} set */
const sumKB = (set) => [...set].reduce((acc, f) => acc + gzKB(f), 0);
/** @param {number} n */
const fmt = (n) => n.toFixed(1).padStart(7);

console.log(`dist: ${distDir}  entry: ${entry}`);
console.log('route           static    total  files  additions (gz KB)');
/** @type {Set<string> | null} */
let storeStatic = null;
for (const route of ROUTES) {
  const missing = route.roots.filter((r) => !r);
  if (missing.length > 0) {
    console.log(`${route.name.padEnd(14)}  MISSING ROOT CHUNK`);
    continue;
  }
  const staticSet = staticClosure(route.roots);
  const totalSet = new Set(staticSet);
  const addedParts = [];
  for (const addition of route.additions) {
    if (!addition) {
      addedParts.push('(missing)');
      continue;
    }
    let addedKB = 0;
    for (const f of staticClosure([addition])) {
      if (!totalSet.has(f)) {
        totalSet.add(f);
        addedKB += gzKB(f);
      }
    }
    addedParts.push(`${addition} +${addedKB.toFixed(1)}`);
  }
  if (route.name === 'store') storeStatic = staticSet;
  console.log(
    `${route.name.padEnd(14)} ${fmt(sumKB(staticSet))} ${fmt(sumKB(totalSet))}` +
      `  ${String(totalSet.size).padStart(5)}  ${addedParts.join(', ') || '—'}`,
  );
}

if (storeStatic) {
  const eventual = new Set(storeStatic);
  for (const addition of [sanitize, css.storefront]) {
    if (addition) {
      for (const f of staticClosure([addition])) eventual.add(f);
    }
  }
  console.log(
    `${'store-eventual'.padEnd(14)} ${fmt(sumKB(storeStatic))} ${fmt(sumKB(eventual))}` +
      `  ${String(eventual.size).padStart(5)}  static + sanitize index + storefront CSS (excl. ar/index CSS)`,
  );
  // Public shopper scale (Phase 1.5): same eventual set minus the
  // sanitize index chunk the lookup replaced.
  const publicSet = new Set(eventual);
  if (sanitize) publicSet.delete(sanitize);
  console.log(
    `${'store-public'.padEnd(14)} ${fmt(sumKB(storeStatic))} ${fmt(sumKB(publicSet))}` +
      `  ${String(publicSet.size).padStart(5)}  store-eventual minus sanitize index (public lookup path)`,
  );
}
