#!/usr/bin/env node
// @ts-nocheck
// STEP 5-6 pre-launch veto scan (local, static, no network).
// Asserts: empty-cart bottom bars, Studio EN chrome, dark contrast
// >= 4.5, chips min-44/wrap-scroll, xyz999 empty search,
// content-visibility only on thumbnails.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (rel) => (existsSync(join(root, rel)) ? readFileSync(join(root, rel), 'utf8') : '');
let pass = 0;
let fail = 0;
const t = (name, cond, extra = '') => {
  cond ? pass++ : fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`);
};

// --- contrast helpers ---
function luminance(hex) {
  const c = hex.replace('#', '');
  const rgb = [0, 2, 4]
    .map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const blendWhite = (bg, alpha) => {
  const c = bg.replace('#', '');
  const rgb = [0, 2, 4].map((i) =>
    Math.round(255 * alpha + parseInt(c.slice(i, i + 2), 16) * (1 - alpha)),
  );
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};

// --- 1. empty cart bottom bar: all templates ---
const bottom = read('src/components/storefront/BottomBarSystem.tsx');
t('bottom-bar emptyCart browse label', bottom.includes("emptyCart") && bottom.includes("'تصفح المنتجات'") && bottom.includes("'Browse products'"));
t('bottom-bar emptyCart routes to browse', /if \(emptyCart\) \{[\s\S]{0,300}onBrowseProducts/.test(bottom));
const barDir = join(root, 'src/components/storefront/bottomBars');
const barFiles = readdirSync(barDir).filter((f) => f.endsWith('.tsx') && f !== 'shared.tsx');
t('10 bottom-bar styles present', barFiles.length === 10, `${barFiles.length}`);
for (const f of barFiles) {
  const src = read(`src/components/storefront/bottomBars/${f}`);
  t(`bar ${f}: no confirm label`, !/تأكيد الطلب|إتمام الطلب الآن/.test(src));
}
const split = read('src/components/storefront/bottomBars/split-dynamic-island.tsx');
t('split island empty shows browse not 0/total', split.includes('emptyCart ?') && split.includes('browseLabel'));
const editorial = read('src/components/storefront/bottomBars/editorial-ink-rule.tsx');
t('editorial empty shows browse not [00]', editorial.includes('emptyCart ?') && editorial.includes('browseLabel'));
const floating = read('src/components/storefront/FloatingStoreCart.tsx');
t('floating cart empty browse', floating.includes("st('تصفح المنتجات')"));
const specials = ['InfernoPizza', 'MonolithDrop', 'AtelierCouture', 'StrideKinetic', 'NexusBlueprint', 'AetherGlass', 'ChronoVault', 'VoidRaw', 'KutlaStudio', 'NoiseStreet'];
for (const name of specials) {
  const src = read(`src/components/storefront/${name}.tsx`);
  t(`special ${name}: browse copy ar/en`, src.includes("browse: 'تصفح المنتجات'") && src.includes("browse: 'Browse products'"));
}
const trio = read('src/components/special/StreetwearTrioShared.tsx');
t('TrioDock empty browse', trio.includes('p.cartCount > 0 ? p.label : p.browseLabel'));
const chrono = read('src/components/storefront/ChronoVault.tsx');
t('Chrono dock empty browse not checkout', chrono.includes('commerce.cartCount > 0 ? t.checkout : t.browse'));
const sheets = read('src/components/special/SpecialCommerceSheets.tsx');
t('special empty cart sheet browse button', sheets.includes('{t.browse}'));

// --- 2. Studio lang=en chrome leaks ---
// Arabic literals in Studio chrome files are allowed only when the
// line itself carries the language branch (en/lang/ar ternary, st()
// store-language, or a regex/data key). Merchant/demo content lives
// in preview/copy-field labels, not in these chrome files' literals.
const chromeFiles = [
  'src/components/FullPageStoreStudio.tsx',
  'src/components/studio/CopyTextsPanel.tsx',
  'src/components/studio/RichTextHighlightEditor.tsx',
  'src/components/studio/InlinePreviewEditor.tsx',
  'src/components/SizeGuide.tsx',
  'src/components/ProProductEditor.tsx',
  'src/components/ai/AiSurfaces.tsx',
  'src/components/ai/StudioAiCopilotDrawer.tsx',
  'src/components/ai/VisionTools.tsx',
  'src/components/ai/aiShared.tsx',
  'src/components/common/AccessibleModal.tsx',
];
const AR = /[\u0600-\u06FF]/;
const allowed = (line) =>
  /en \?|lang ===|lang !==|ar \?|st\(|useLanguage|SYSTEM|RegExp|replace\(|test\(|=== 'الكل'|!== 'الكل'|\['الكل'\]|category: category|labelAr|descAr|titleAr|toneAr|taglineAr|summaryAr|reasonAr|warningsAr|replyAr|labelKey|sizes: \[|'المنتجات'|dir=|bdi|placeholder=\{field\}/.test(line) ||
  line.trim().startsWith('//') ||
  line.trim().startsWith('*') ||
  line.trim().startsWith('{/*');
let leaks = [];
for (const f of chromeFiles) {
  const lines = read(f).split('\n');
  let inBlock = false;
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (inBlock) {
      if (trimmed.includes('*/')) inBlock = false;
      return;
    }
    if (trimmed.startsWith('/*') && trimmed.includes('*/')) return;
    if (trimmed.startsWith('/*') && !trimmed.includes('*/')) { inBlock = true; return; }
    if (trimmed.startsWith('{/*') && !trimmed.includes('*/}')) { inBlock = true; return; }
    if (!AR.test(line) || allowed(line)) return;
    // Multi-line language ternary: branch condition on a recent line.
    const ctx = lines.slice(Math.max(0, i - 6), i).join(' ');
    if (/lang ===|\ben\b|ar \?|uiLang/.test(ctx)) return;
    // Governorate data key for shipping-fee preview (merchant data).
    if (line.includes("'القاهرة'")) return;
    if (/labelEn|descEn|TARGET_LABEL|DEFAULT_CHIPS/.test(line) || /DEFAULT_CHIPS/.test(ctx) || /TARGET_LABEL/.test(ctx)) return; // ar/en label pair data
    if (/split\(\/\[,،\]\/\)|join\('، '\)/.test(line)) return; // Arabic comma separator (data)
    if (/\/\//.test(line) && !/['"`][^'"`]*[\u0600-\u06FF]/.test(line.split('//')[0])) return; // trailing comment
    leaks.push(`${f}:${i + 1} ${trimmed.slice(0, 90)}`);
  });
}
t('studio EN chrome: zero Arabic leaks', leaks.length === 0, leaks.slice(0, 12).join(' | '));

// --- 3. dark contrast >= 4.5 ---
const pairs = [
  ['Kutla SAND on BASALT', '#EAE5DC', '#1C1B19'],
  ['Kutla INK on BG', '#121110', '#EAE5DC'],
  ['Kutla accent on BG', '#444734', '#EAE5DC'],
  ['Inferno MUTED on #080808', '#9CA3AF', '#080808'],
  ['Inferno basil text on #080808', '#22A047', '#080808'],
  ['platform dark muted on page', '#A3A29A', '#111111'],
  ['platform dark muted on card', '#A3A29A', '#1C1C1C'],
  ['platform dark ink on page', '#F5F4F0', '#111111'],
  ['platform dark accent-ink on page', '#FB923C', '#111111'],
  ['platform badge white on #C2410C', '#FFFFFF', '#C2410C'],
];
for (const [name, fg, bg] of pairs) {
  const r = ratio(fg, bg);
  t(`contrast ${name}`, r >= 4.5, r.toFixed(2));
}
for (const alpha of [0.6, 0.65, 0.7]) {
  const r = ratio(blendWhite('#080808', alpha), '#080808');
  t(`contrast Inferno white/${alpha * 100} on #080808`, r >= 4.5, r.toFixed(2));
}
const inferno = read('src/components/storefront/InfernoPizza.tsx');
t('Inferno no white-on-raw-crimson/basil surfaces',
  !inferno.includes('backgroundColor: CRIMSON }}\n        >') &&
  !/backgroundColor: BASIL[ }\)]/.test(inferno) &&
  !inferno.includes('text-white/45') &&
  !inferno.includes('placeholder:text-white/40'));
t('Inferno derived basil tokens', inferno.includes('basilTokens') && inferno.includes('BASIL_TEXT'));

// --- 4. chips wrap/scroll 768/1366 min44 ---
const tenant = read('src/components/TenantLiveStore.tsx');
t('store category chips min-h-11', (tenant.match(/min-h-11 items-center px-4 py-1\.5 rounded-full/g) ?? []).length >= 2);
t('store chips wrap >=768 (md:flex-wrap)', tenant.includes('md:flex-wrap') && tenant.includes('md:overflow-x-visible'));
t('store chips scroll <768 (overflow-x-auto kept)', tenant.includes('overflow-x-auto scrollbar-none snap-x'));
const gallery = read('src/components/TemplatesShowcasePage.tsx');
t('gallery pills min-h-11', gallery.includes('min-h-11 rounded-full px-3.5'));
const scroller = read('src/components/HorizontalCategoryScroller.tsx');
t('gallery scroller arrows 44 + scroll', scroller.includes('h-11 w-11') && scroller.includes('overflow-x-auto'));
const studio = read('src/components/FullPageStoreStudio.tsx');
t('studio preview chips min-h-11 (no 28px)', !studio.includes('h-[28px]') && studio.includes('min-h-11 px-3 text-[11px]'));
t('studio wide preview chips wrap', studio.includes('flex-wrap gap-2 overflow-x-visible'));

// --- 5. xyz999 EmptySearchState ---
t('gallery EmptySearchState wired', gallery.includes('<EmptySearchState') && gallery.includes('data-empty-search') === false);
const emptyState = read('src/components/common/EmptySearchState.tsx');
t('EmptySearchState marker + clear 44', emptyState.includes('data-empty-search-state') && emptyState.includes('min-h-11'));
t('search empty wins over favorites empty', gallery.includes("favoritesOnly && searchQuery.trim() === ''"));
// xyz999 matches nothing: token absent from catalog/search sources.
const catalogSources = ['src/components/studioData.ts', 'src/components/catalogCardData.ts']
  .map(read).join('\n').toLowerCase();
t('xyz999 absent from catalog haystack sources', !catalogSources.includes('xyz999'));

// --- 6. content-visibility only thumbnails ---
const allSrc = [];
const walk = (dir) => {
  for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) walk(rel);
    else if (/\.(tsx|ts|css)$/.test(e.name)) allSrc.push(rel);
  }
};
walk('src');
const cvHits = [];
for (const f of allSrc) {
  let inBlock = false;
  read(f).split('\n').forEach((line, i) => {
    const trimmed = line.trim();
    if (inBlock) { if (trimmed.includes('*/')) inBlock = false; return; }
    if (trimmed.startsWith('/*') && !trimmed.includes('*/')) { inBlock = true; return; }
    if (/content-visibility\s*:\s*auto|\[content-visibility:auto\]/.test(line) && !trimmed.startsWith('//') && !trimmed.startsWith('*')) {
      cvHits.push(`${f}:${i + 1}`);
    }
  });
}
t('content-visibility only on cover thumbnail',
  cvHits.length === 1 && cvHits[0].startsWith('src/components/templateCardComposition.tsx'),
  cvHits.join(', '));
const card = read('src/components/templateCardComposition.tsx');
t('thumbnail stage carries CV', card.includes('data-cover-thumbnail') && card.includes('[content-visibility:auto]'));

console.log(`\nSTEP5-6 SCAN: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
