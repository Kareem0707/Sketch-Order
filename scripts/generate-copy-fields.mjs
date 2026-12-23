// @ts-nocheck — plain-Node tooling script (runtime-asserted).
// Generate the Studio «النصوص» copy-field registry
// (src/components/studio/copyFieldRegistry.ts).
//
//   node scripts/generate-copy-fields.mjs
//
// Merchant text editability (2026-12-18): config.copyOverrides is
// keyed by the EXACT default visible string, so the Studio panel
// needs, per template, every default string that template can
// render. This script extracts them from source — never hand-edit
// the registry; regenerate after adding/changing template copy:
//
//   special 7   Inferno/Monolith/Atelier/Stride/Nexus/Aether/Chrono
//               component files (COPY ar+en, JSX text, attrs,
//               numeric spec values like Nexus 92) + their
//               templateFeatures entry + studioData copy, plus
//               the shared SpecialCommerce sheets copy.
//   paradigm 22 component file + its *_CONFIG block in
//               templateFeatures.ts + entry + studioData copy,
//               plus the generic common set.
//   generic     studioData copy (via the generated templateLite
//               JSON, itself generated from studioData.ts:
//               description/categoryBadge/heroLine/benefits/FAQ/
//               specRows/marquee/newsletter/…) + templateFeatures
//               entry copy + the generic common set.
//   common      STORE_EN ar/en pairs (storeLanguage.tsx), st('…')
//               args (TenantLiveStore, Studio preview,
//               templateCardComposition MiniStorefront,
//               StoreProductPage, shared storefront components),
//               t('key') values from the ar/en locales for keys
//               used by shared storefront components, and literal
//               / JSX copy in those shared components (cart,
//               checkout, quick view, header, bottom bar, footer,
//               sections…).
//
// Excluded on purpose: code/CSS/class names/URLs/ids/enums,
// single symbols, product names/prices + categories + store
// name/tagline (primary editable fields elsewhere — no confusing
// duplicates), governorate names (checkout select data), Sketch
// Order seal/platform chrome (data-copy-locked at runtime), and
// regions marked copy-registry:exclude-start/end in source.
//
// The registry is LAZY: the Studio panel dynamic-imports it only
// when «النصوص» opens, so home/templates/store/entry bundles
// never download it.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

// ------------------------------------------------------------------
// Source cleaning: blank comments (string-aware), drop excluded
// regions. Strings are preserved verbatim for extraction.
// ------------------------------------------------------------------
function cleanSource(src) {
  let out = '';
  let i = 0;
  let state = null; // ' " ` // /*
  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1] ?? '';
    if (state === '//') {
      if (c === '\n') { state = null; out += c; }
      i += 1;
    } else if (state === '/*') {
      if (c === '*' && next === '/') { state = null; i += 2; } else {
        if (c === '\n') out += c;
        i += 1;
      }
    } else if (state === "'" || state === '"' || state === '`') {
      out += c;
      if (c === '\\') { out += next; i += 2; continue; }
      if (c === state) state = null;
      i += 1;
    } else if (c === '/' && next === '/') {
      state = '//'; i += 2;
    } else if (c === '/' && next === '*') {
      state = '/*'; i += 2;
    } else {
      if (c === "'" || c === '"' || c === '`') state = c;
      out += c;
      i += 1;
    }
  }
  return out;
}

function stripExcluded(src) {
  return src.replace(
    /copy-registry:exclude-start[\s\S]*?copy-registry:exclude-end/g,
    '',
  );
}

const load = (rel) => stripExcluded(cleanSource(read(rel)));

// ------------------------------------------------------------------
// Visible-copy filter
// ------------------------------------------------------------------
const ARABIC = /[\u0600-\u06FF]/;
const DENY = new Set([
  'Sketch Order', 'مبني بـ', 'Powered by Sketch Order',
  'Promise', 'OK', 'String', 'Number', 'Boolean', 'Array', 'Object',
  'Record', 'React', 'JSX', 'undefined', 'null', 'true', 'false',
]);
// Governorate names are checkout select data, not merchant copy.
for (const m of load('src/lib/governorates.ts').matchAll(/'([^']+)'/g)) {
  DENY.add(m[1]);
}
for (const en of [
  'Cairo', 'Giza', 'Qalyubia', 'Alexandria', 'Beheira', 'Matrouh',
  'Gharbia', 'Monufia', 'Dakahlia', 'Kafr El Sheikh', 'Damietta',
  'Port Said', 'Ismailia', 'Suez', 'Sharqia', 'Fayoum', 'Beni Suef',
  'Minya', 'Asyut', 'Sohag', 'Qena', 'Luxor', 'Aswan', 'Red Sea',
  'New Valley', 'North Sinai', 'South Sinai',
]) DENY.add(en);
const CLASS_TOKEN = /^(absolute|relative|fixed|sticky|static|flex|grid|block|hidden|inline-flex|inline-block|inline|w-|h-|min-w|min-h|max-w|max-h|p[xytrblse]?-|m[xytrblse]?-|text-|bg-|border|rounded|shadow|font-|items-|justify-|gap-|inset|top-|bottom-|start-|end-|left-|right-|z-|opacity|overflow|object-|aspect|leading|tracking|uppercase|lowercase|capitalize|truncate|line-clamp|transition|duration|ease|hover:|focus:|active:|sm:|md:|lg:|xl:|col-|row-|space-|divide|ring|outline|cursor|select-|pointer-events|backdrop|blur|scale-|rotate-|translate|animate|sr-only|mx-auto|order-|basis|grow|shrink|self-|place-|content-|whitespace|break-|list-|align-|float|box-|visible|invisible|sp-|nx-|eo-|dw-|fx-|store-|tabular|antialiased|selection:|placeholder:|disabled:|checked:|group|peer|container|@)/;
function isVisibleCopy(raw) {
  if (typeof raw !== 'string') return false;
  const s = raw.trim();
  if (s.length < 2 || s.length > 800) return false;
  if (DENY.has(s)) return false;
  if (/&&|\|\||=>|===|!==|\?\.|;|`|\$/.test(s)) return false;
  if (/^(const|let|var|return|function|export|import|if|else|for|while)\b/.test(s)) return false;
  if (/[A-Za-z]\.[A-Za-z]/.test(s)) return false; // member access / file
  if ((s.match(/\(/g) ?? []).length !== (s.match(/\)/g) ?? []).length) return false;
  if (/[\[\]]/.test(s)) return false;
  if (s.split(/\s+/).some((tok) => CLASS_TOKEN.test(tok))) return false;
  if (/https?:|www\.|\.com|\.eg\b|data:|blob:|mailto:|tel:|wa\.me/.test(s)) return false;
  if (/[{}<>\\]/.test(s)) return false;
  if (s.includes('${')) return false;
  if (/^#[0-9a-fA-F]{3,8}$/.test(s)) return false;
  if (/var\(--|rgba?\(|hsla?\(|linear-gradient|radial-gradient|cubic-bezier|polygon\(|env\(|color-mix|translate|scale\(|rotate\(|blur\(|drop-shadow/.test(s)) return false;
  if (/^-?\d+(\.\d+)?(px|rem|em|vh|vw|dvh|%|s|ms|deg|fr)$/.test(s)) return false;
  if (/^(\d+(\.\d+)?(px|rem|em|vh|vw|dvh|%)(\s+|$))+$/.test(s)) return false;
  if (/^\d{1,3}$/.test(s)) return true; // numeric spec value
  if (ARABIC.test(s)) {
    // Arabic copy; reject class/id-like mixes and file paths.
    if (/^[a-z0-9\-_./]+$/.test(s)) return false;
    return true;
  }
  // English copy: must look like words, not code.
  if (!/[A-Za-z]/.test(s)) return false;
  if (/^[a-z][a-zA-Z0-9]*$/.test(s)) return false; // camelCase id
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(s)) return false; // kebab id/class
  if (/^[a-z0-9_]+$/.test(s)) return false; // snake / lowercase token
  if (/^[A-Z][A-Z0-9_]+$/.test(s) && s.includes('_')) return false;
  if (/^[.#\[]/.test(s)) return false;
  if (s.includes('=') || s.includes(';') || s.includes('|')) return false;
  if (/\b(px|rem|grid-cols|flex|items-|justify-|text-|bg-|border|rounded|shadow|w-|h-|p-|m-|gap-|font-|leading|tracking|opacity|z-\[)/.test(s) && !/\s/.test(s.replace(/-/g, ''))) return false;
  if (/^[A-Z][a-z]+$/.test(s)) return true; // single Capitalized word
  if (/^[A-Z0-9][A-Z0-9 '&+\-/.:%()!؟?،,]*$/.test(s)) return true; // UPPER / Title
  if (/^[A-Z][A-Za-z0-9 '&+\-/.:%()!؟?،,]*$/.test(s)) return true;
  if (/^[a-z]+( [a-z]+)+$/.test(s)) return false; // lowercase phrase = code-ish
  return /\s/.test(s) && /^[A-Za-z0-9]/.test(s);
}

// ------------------------------------------------------------------
// Literal extraction
// ------------------------------------------------------------------
function unescapeLiteral(s) {
  return s
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\n/g, '\n').replace(/\\t/g, '\t')
    .replace(/\\'/g, "'").replace(/\\"/g, '"')
    .replace(/\\`/g, '`').replace(/\\\\/g, '\\');
}

function stringLiterals(src) {
  const out = [];
  const re = /'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"|`((?:\\.|[^`\\])*)`/g;
  let m;
  while ((m = re.exec(src))) {
    const raw = m[1] ?? m[2] ?? m[3] ?? '';
    if (raw.includes('${')) continue;
    out.push(unescapeLiteral(raw));
  }
  return out;
}

function jsxText(src) {
  const out = [];
  const patterns = [
    />([^<>{}]+)</g,
    />([^<>{}]+)\{/g,
    /\}([^<>{}]+)</g,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(src))) {
      const text = m[1].replace(/\s+/g, ' ').trim();
      if (text) out.push(text);
    }
  }
  return out;
}

/** Brace-matched block starting at the first { after `marker`. */
function blockAfter(src, marker) {
  const at = src.indexOf(marker);
  if (at < 0) return '';
  const open = src.indexOf('{', at);
  if (open < 0) return '';
  let depth = 0;
  let state = null;
  for (let i = open; i < src.length; i += 1) {
    const c = src[i];
    if (state) {
      if (c === '\\') i += 1;
      else if (c === state) state = null;
    } else if (c === "'" || c === '"' || c === '`') state = c;
    else if (c === '{') depth += 1;
    else if (c === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(open, i + 1);
    }
  }
  return src.slice(open);
}

/** Numeric spec values inside a COPY/config block. */
function numericValues(block) {
  const out = new Set();
  let m;
  const inArray = /[,\[]\s*(\d{1,3})\s*[\],]/g;
  while ((m = inArray.exec(block))) out.add(m[1]);
  const keyed = /(?:pct|percent|score|hours|rating|value|level)\w*\s*:\s*(\d{1,3})\b/gi;
  while ((m = keyed.exec(block))) out.add(m[1]);
  return [...out];
}

function extractComponentCopy(src) {
  const fields = new Set();
  for (const s of stringLiterals(src)) {
    const t = s.trim();
    if (isVisibleCopy(t)) fields.add(t);
  }
  for (const s of jsxText(src)) {
    if (isVisibleCopy(s)) fields.add(s);
  }
  const copyBlock = blockAfter(src, 'const COPY');
  if (copyBlock) {
    for (const n of numericValues(copyBlock)) fields.add(n);
  }
  return fields;
}

function stArgs(src) {
  const out = new Set();
  const re = /\bst\(\s*'((?:\\.|[^'\\])*)'\s*\)|\bst\(\s*"((?:\\.|[^"\\])*)"\s*\)/g;
  let m;
  while ((m = re.exec(src))) {
    const t = unescapeLiteral(m[1] ?? m[2]).trim();
    if (isVisibleCopy(t)) out.add(t);
  }
  return out;
}

// ------------------------------------------------------------------
// Catalog maps: template ids, paradigm flag -> file/template/config
// ------------------------------------------------------------------
const liteDir = join(root, 'src/components/templateLite');
const templateIds = readdirSync(liteDir)
  .filter((f) => f.endsWith('.ts'))
  .map((f) => f.replace(/\.ts$/, ''))
  .sort();

const SPECIAL_FILES = {
  inferno: 'InfernoPizza',
  monolith: 'MonolithDrop',
  atelier: 'AtelierCouture',
  stride: 'StrideKinetic',
  nexus: 'NexusBlueprint',
  aether: 'AetherGlass',
  chrono: 'ChronoVault',
  'void-raw': 'VoidRaw',
  'kutla-studio': 'KutlaStudio',
  'noise-street': 'NoiseStreet',
};

const registrySrc = load('src/components/storefront/paradigmRegistry.tsx');
const flagToFile = {};
for (const m of registrySrc.matchAll(
  /(\w+): lazyParadigm\(\s*\(\) => import\('\.\/(\w+)'\)/g,
)) {
  flagToFile[m[1]] = m[2];
}
for (const m of registrySrc.matchAll(
  /(\w+): lazyParadigm\(\n\s*\(\) => import\('\.\/(\w+)'\)/g,
)) {
  flagToFile[m[1]] = m[2];
}

const featuresSrc = load('src/components/templateFeatures.ts');
const featuresBlock = blockAfter(featuresSrc, 'export const TEMPLATE_FEATURES');

/** Per-template TEMPLATE_FEATURES entry blocks (brace-matched). */
function featureEntries() {
  const entries = {};
  const re = /\n  (?:'([a-z0-9-]+)'|([a-zA-Z][a-zA-Z0-9]*)): \{/g;
  let m;
  while ((m = re.exec(featuresBlock))) {
    const id = m[1] ?? m[2];
    const open = featuresBlock.indexOf('{', m.index);
    let depth = 0;
    let state = null;
    let end = open;
    for (let i = open; i < featuresBlock.length; i += 1) {
      const c = featuresBlock[i];
      if (state) {
        if (c === '\\') i += 1;
        else if (c === state) state = null;
      } else if (c === "'" || c === '"' || c === '`') state = c;
      else if (c === '{') depth += 1;
      else if (c === '}') {
        depth -= 1;
        if (depth === 0) { end = i; break; }
      }
    }
    entries[id] = featuresBlock.slice(open, end + 1);
  }
  return entries;
}
const entries = featureEntries();

// flag -> { templateId, configConst }
const flagInfo = {};
for (const [id, block] of Object.entries(entries)) {
  for (const flag of Object.keys(flagToFile)) {
    const m = block.match(new RegExp(`\\b${flag}:\\s*([A-Z_]+_CONFIG|SPECIAL_FLAG_CONFIG|INFERNO_CONFIG|MONOLITH_CONFIG)`));
    if (m) flagInfo[flag] = { templateId: id, configConst: m[1] };
  }
}

const PARADIGM_FLAGS = Object.keys(flagToFile).filter(
  (f) => !Object.values(SPECIAL_FILES).includes(flagToFile[f]),
);

// ------------------------------------------------------------------
// studioData copy per template (via generated templateLite JSON)
// ------------------------------------------------------------------
function studioDataCopy(id) {
  const fields = new Set();
  let data;
  try {
    const raw = read(`src/components/templateLite/${id}.ts`);
    data = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
  } catch {
    return fields;
  }
  const add = (v) => {
    if (typeof v === 'string' && isVisibleCopy(v.trim())) fields.add(v.trim());
  };
  add(data.description);
  add(data.categoryBadge);
  // tagline excluded: primary editable field (identity panel).
  const eo = data.eo ?? {};
  for (const key of [
    'heroLine', 'heroCollectionLabel', 'headerTagline', 'marqueeText',
    'countdownTitle', 'buyCtaLabel', 'newsletterTitle',
    'newsletterSubtitle',
  ]) add(eo[key]);
  for (const b of eo.benefits ?? []) add(b);
  for (const f of eo.faq ?? []) { add(f.q); add(f.a); }
  for (const r of eo.specRows ?? []) { add(r.label); add(r.value); }
  if (eo.sizeGuide) {
    add(eo.sizeGuide.fabric); add(eo.sizeGuide.fit);
    add(eo.sizeGuide.choose); add(eo.sizeGuide.note);
    for (const c of eo.sizeGuide.columns ?? []) add(c);
  }
  return fields;
}

/** templateFeatures entry copy (Arabic/English visible strings). */
function featureEntryCopy(id) {
  const fields = new Set();
  const block = entries[id];
  if (!block) return fields;
  const withoutKeywords = block.replace(/keywords:\s*\[[^\]]*\]/g, '');
  for (const s of stringLiterals(withoutKeywords)) {
    const t = s.trim();
    if (isVisibleCopy(t)) fields.add(t);
  }
  return fields;
}

// ------------------------------------------------------------------
// Common sets
// ------------------------------------------------------------------
const SHARED_FILES = [
  'src/components/storefront/BentoHero.tsx',
  'src/components/storefront/BottomBarSystem.tsx',
  'src/components/storefront/BundleBar.tsx',
  'src/components/storefront/BundleCalculator.tsx',
  'src/components/storefront/CartCheckoutSheet.tsx',
  'src/components/storefront/CartUpsell.tsx',
  'src/components/storefront/CodQuickOrder.tsx',
  'src/components/storefront/ColorwaySwitcher.tsx',
  'src/components/storefront/ComparisonBlock.tsx',
  'src/components/storefront/DemoVideoModal.tsx',
  'src/components/storefront/FloatingStoreCart.tsx',
  'src/components/storefront/FullBleedHeroSystem.tsx',
  'src/components/storefront/Hotspots.tsx',
  'src/components/storefront/LookbookStrip.tsx',
  'src/components/storefront/OutfitBuilder.tsx',
  'src/components/storefront/ProductVariantBits.tsx',
  'src/components/storefront/QuickSizeMatrix.tsx',
  'src/components/storefront/QuickViewDrawer.tsx',
  'src/components/storefront/ReelsFeed.tsx',
  'src/components/storefront/SizeCalculator.tsx',
  'src/components/storefront/SmartHeroBanner.tsx',
  'src/components/storefront/StickyBuyBar.tsx',
  'src/components/storefront/StorefrontCarousel.tsx',
  'src/components/storefront/StorefrontFirstFold.tsx',
  'src/components/storefront/StorefrontHeader.tsx',
  'src/components/storefront/StoryRings.tsx',
  'src/components/StorefrontFooter.tsx',
  'src/components/SizeGuide.tsx',
  'src/components/StoreProductPage.tsx',
];

function localeDict(rel) {
  const src = load(rel);
  const dict = {};
  const re = /"([^"]+)":\s*"((?:\\.|[^"\\])*)"/g;
  let m;
  while ((m = re.exec(src))) dict[m[1]] = unescapeLiteral(m[2]);
  return dict;
}
const arLocale = localeDict('src/i18n/locales/ar.ts');
const enLocale = localeDict('src/i18n/locales/en.ts');

function commonGeneric() {
  const fields = new Set();
  // STORE_EN ar/en pairs (lazy dictionary module since 2026-12-23).
  const langSrc = load('src/components/storefront/storeLanguageEn.ts');
  const storeEn = blockAfter(langSrc, 'export const STORE_EN');
  const pairRe = /'((?:\\.|[^'\\])*)':\s*'((?:\\.|[^'\\])*)'/g;
  let m;
  while ((m = pairRe.exec(storeEn))) {
    for (const raw of [m[1], m[2]]) {
      const t = unescapeLiteral(raw).trim();
      if (isVisibleCopy(t)) fields.add(t);
    }
  }
  // st() args from the generic render surfaces.
  for (const rel of [
    'src/components/TenantLiveStore.tsx',
    'src/components/FullPageStoreStudio.tsx',
    'src/components/templateCardComposition.tsx',
    ...SHARED_FILES,
  ]) {
    for (const s of stArgs(load(rel))) fields.add(s);
  }
  // Shared component literals/JSX + t('key') locale values.
  for (const rel of SHARED_FILES) {
    const src = load(rel);
    for (const s of extractComponentCopy(src)) fields.add(s);
    for (const km of src.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) {
      for (const dict of [arLocale, enLocale]) {
        const v = dict[km[1]];
        if (v && isVisibleCopy(v.trim()) && !v.includes('{')) {
          fields.add(v.trim());
        }
      }
    }
  }
  return fields;
}

function commonSpecial() {
  const fields = new Set();
  for (const s of extractComponentCopy(
    load('src/components/special/SpecialCommerce.tsx'),
  )) fields.add(s);
  for (const s of stArgs(load('src/components/special/SpecialCommerce.tsx'))) {
    fields.add(s);
  }
  return fields;
}

// ------------------------------------------------------------------
// Assemble
// ------------------------------------------------------------------
const genericCommon = commonGeneric();
const specialCommon = commonSpecial();

const paradigmByTemplate = {};
for (const flag of PARADIGM_FLAGS) {
  const info = flagInfo[flag];
  if (!info) continue;
  paradigmByTemplate[info.templateId] = { flag, ...info };
}

const sortFields = (set) =>
  [...set].sort((a, b) => {
    const rank = (s) => (ARABIC.test(s) ? 0 : /^\d+$/.test(s) ? 2 : 1);
    return rank(a) - rank(b) || a.localeCompare(b, 'ar');
  });

const templateCopy = {};
const templateKind = {};
const counts = { special: 0, paradigm: 0, generic: 0 };

for (const id of templateIds) {
  const own = new Set([
    ...studioDataCopy(id),
    ...featureEntryCopy(id),
  ]);
  if (SPECIAL_FILES[id]) {
    templateKind[id] = 'special';
    for (const s of extractComponentCopy(
      load(`src/components/storefront/${SPECIAL_FILES[id]}.tsx`),
    )) own.add(s);
    counts.special += 1;
  } else if (paradigmByTemplate[id]) {
    templateKind[id] = 'paradigm';
    const { flag, configConst } = paradigmByTemplate[id];
    for (const s of extractComponentCopy(
      load(`src/components/storefront/${flagToFile[flag]}.tsx`),
    )) own.add(s);
    if (configConst && !configConst.startsWith('SPECIAL')) {
      const block = blockAfter(featuresSrc, `export const ${configConst}`);
      for (const s of stringLiterals(block)) {
        const t = s.trim();
        if (isVisibleCopy(t)) own.add(t);
      }
      for (const n of numericValues(block)) own.add(n);
    }
    counts.paradigm += 1;
  } else {
    templateKind[id] = 'generic';
    counts.generic += 1;
  }
  // Own fields only; the panel unions the matching common set.
  const common = templateKind[id] === 'special' ? specialCommon : genericCommon;
  for (const s of common) own.delete(s);
  templateCopy[id] = sortFields(own);
}

const nexus = new Set([
  ...templateCopy.nexus,
  ...specialCommon,
]);
for (const required of ['شبكة المواصفات', 'الأداء', '92', 'SPEC GRID', 'Performance']) {
  if (!nexus.has(required)) {
    throw new Error(`Nexus registry missing required field: ${required}`);
  }
}

const out = `// GENERATED by scripts/generate-copy-fields.mjs — do not edit by hand.
// Regenerate: node scripts/generate-copy-fields.mjs
//
// Studio «النصوص» copy-field registry (merchant text editability,
// 2026-12-18). Each field is an EXACT default visible string — the
// copyOverrides key CopyOverrideBoundary matches at render time.
// TEMPLATE_COPY holds per-template own fields; the panel unions
// COMMON_SPECIAL_COPY (Special templates) or COMMON_GENERIC_COPY
// (paradigm + generic) on top. LAZY: dynamic-imported by the
// Studio panel only when «النصوص» opens — never in the home /
// templates / store / entry bundles.
//
// Templates: ${templateIds.length} (${counts.special} special, ${counts.paradigm} paradigm, ${counts.generic} generic).
// Common generic fields: ${genericCommon.size}; common special: ${specialCommon.size}.

export type CopyTemplateKind = 'special' | 'paradigm' | 'generic';

export const COMMON_GENERIC_COPY: readonly string[] = ${JSON.stringify(sortFields(genericCommon))};

export const COMMON_SPECIAL_COPY: readonly string[] = ${JSON.stringify(sortFields(specialCommon))};

export const TEMPLATE_COPY_KIND: Readonly<Record<string, CopyTemplateKind>> = ${JSON.stringify(templateKind)};

export const TEMPLATE_COPY: Readonly<Record<string, readonly string[]>> = ${JSON.stringify(templateCopy)};
`;

writeFileSync(
  join(root, 'src/components/studio/copyFieldRegistry.ts'),
  out,
);

const ownTotal = Object.values(templateCopy).reduce((n, a) => n + a.length, 0);
console.log(
  `copy registry: ${templateIds.length} templates ` +
  `(${counts.special} special, ${counts.paradigm} paradigm, ${counts.generic} generic), ` +
  `common generic ${genericCommon.size}, common special ${specialCommon.size}, ` +
  `own fields total ${ownTotal}, nexus own ${templateCopy.nexus.length}`,
);
for (const id of Object.keys(SPECIAL_FILES)) {
  console.log(`  special ${id}: own ${templateCopy[id].length}`);
}
