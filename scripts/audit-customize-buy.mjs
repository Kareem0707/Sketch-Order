#!/usr/bin/env node
// @ts-nocheck
// STEP5 audit (2026-12-24, local, static, no network):
//  A. Global image opacity fade-in — SmartStoreImage exposes
//     data-img-loaded, index.css @layer components fades it in,
//     all 10 Specials render through SmartStoreImage (no raw
//     <img> bypass), intentional opacity (scrub crossfade, Kutla
//     drape stack, hero blur echo, Inferno map dim) is preserved
//     because utilities/inline styles outrank the components layer.
//  B. Customize -> buy flow anchors — showcase routes to Studio
//     for customization, Studio handleBuy guards an empty canvas
//     and hands the customized config to App, App opens the order
//     modal with that config, and the modal node is mounted in
//     the studio + showcase branches (buy never dead-ends).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (rel) =>
  existsSync(join(root, rel)) ? readFileSync(join(root, rel), 'utf8') : '';
let pass = 0;
let fail = 0;
const t = (name, cond, extra = '') => {
  cond ? pass++ : fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`);
};

// --- A1. SmartStoreImage opacity state machine ---
const smart = read('src/components/storefront/SmartStoreImage.tsx');
t('smart: data-img-loaded exposed', smart.includes("data-img-loaded={imgLoaded ? 'true' : 'false'}"));
t('smart: loaded keyed to effectiveSrc (src swap re-arms fade)',
  smart.includes('loadedSrc === effectiveSrc') && smart.includes('const effectiveSrc ='));
t('smart: onLoad marks loaded + caller onLoad preserved',
  smart.includes('setLoadedSrc(effectiveSrc)') && smart.includes('onLoad?.(event)') && smart.includes('onLoad={handleLoad}'));
t('smart: cached-complete marked loaded via ref (no flash)',
  smart.includes('node.complete && node.naturalWidth > 0'));
t('smart: caller ref forwarded (function + object)',
  smart.includes("typeof ref === 'function'") && smart.includes('ref={mergedRef}'));
t('smart: final error reveals instead of invisible hole',
  /no fallback left[\s\S]{0,200}setLoadedSrc\(effectiveSrc\)/.test(smart));
t('smart: security fallback untouched (sanitized original only)',
  smart.includes('const safeSrc = safeImageUrl(src)') && smart.includes('usingFallback'));
t('smart: no inline opacity override (utilities/inline win)',
  !/style=\{[^}]*opacity/.test(smart));

// --- A2. CSS fade rules ---
const css = read('src/index.css');
const layerAt = css.indexOf('@layer components');
const fadeAt = css.indexOf("img[data-img-loaded='false']");
t('css: fade rules inside @layer components (utilities win)',
  layerAt > -1 && fadeAt > layerAt);
t('css: loading state transparent + 0.35s opacity transition',
  /\[data-img-loaded='false'\] \{\s*opacity: 0;/.test(css) &&
    css.includes('transition: opacity 0.35s ease'));
t('css: reduced motion = visible immediately, no transition',
  /prefers-reduced-motion: reduce\) \{[\s\S]{0,400}img\[data-img-loaded='false'\] \{\s*opacity: 1;/.test(css));

// --- A3. Specials + global coverage ---
const specials = [
  'InfernoPizza', 'MonolithDrop', 'AtelierCouture', 'StrideKinetic',
  'NexusBlueprint', 'AetherGlass', 'ChronoVault', 'VoidRaw',
  'KutlaStudio', 'NoiseStreet',
];
for (const name of specials) {
  const src = read(`src/components/storefront/${name}.tsx`);
  // AetherGlass renders only via MaskedMedia (which wraps
  // SmartStoreImage) — that still inherits the global fade.
  t(`special ${name}: SmartStoreImage/MaskedMedia, no raw <img> bypass`,
    (src.includes('SmartStoreImage') || src.includes('MaskedMedia')) &&
      !/<img[\s>]/.test(src));
}
t('special primitives: masks + lens wrap SmartStoreImage',
  read('src/components/special/primitives/masks.tsx').includes('<SmartStoreImage') &&
    read('src/components/special/primitives/lens.tsx').includes('<SmartStoreImage'));
const countSmart = (dir) =>
  readdirSync(join(root, dir), { withFileTypes: true }).reduce((n, e) => {
    if (e.isDirectory()) return n + countSmart(join(dir, e.name));
    if (!e.name.endsWith('.tsx')) return n;
    return n + (read(join(dir, e.name)).match(/<SmartStoreImage\b/g) ?? []).length;
  }, 0);
t('hero variants: heroShared Img carries same data-img-loaded fade',
  read('src/components/storefront/heroShared.tsx').includes("data-img-loaded={imgLoaded ? 'true' : 'false'}"));
const usages = countSmart('src');
t('global: SmartStoreImage usages >= 150', usages >= 150, `${usages} usages`);

// --- A4. Intentional opacity preserved (anchors still present) ---
t('preserve: ScrubImage hover crossfade opacity-0 -> 100',
  read('src/components/storefront/ScrubImage.tsx').includes('opacity-0 group-hover:opacity-100'));
t('preserve: Kutla drape stack inline opacity 1/0',
  read('src/components/storefront/KutlaStudio.tsx').includes('opacity: i === gsmIdx ? 1 : 0'));
t('preserve: SmartHeroBanner blur echo opacity-25',
  read('src/components/storefront/SmartHeroBanner.tsx').includes('opacity-25 blur-3xl'));
t('preserve: Inferno map opacity-80 hover:100',
  read('src/components/storefront/InfernoPizza.tsx').includes('opacity-80 transition-opacity group-hover:opacity-100'));

// --- B. Customize -> buy flow ---
const app = read('src/App.tsx');
const studio = read('src/components/FullPageStoreStudio.tsx');
t('customize: showcase select routes to Studio (customize first)',
  app.includes('onSelectTemplateToStudio') && app.includes("setViewMode('studio')"));
t('customize: Studio receives initialTemplateId + initialConfig',
  app.includes('initialTemplateId={activeStudioTemplateId}') &&
    app.includes('initialConfig={activeCustomStore}'));
t('buy: Studio handleBuy guards empty cleared canvas',
  studio.includes('storeConfig.canvasCleared') && studio.includes('onBuyAndDeploy(storeConfig)'));
t('buy: App handleBuyCustomStore opens order modal with config',
  /handleBuyCustomStore = \(config: CustomStoreConfig\) => \{[\s\S]{0,300}setActiveCustomStore\(config\)[\s\S]{0,300}setOrderModalOpen\(true\)/.test(app));
t('buy: direct template buy builds config then same handler',
  app.includes('buildInitialStoreConfig(tId)') && app.includes('handleBuyCustomStore(buildInitialStoreConfig(tId))'));
t('buy: order modal node mounted in >=4 view branches (no dead-end)',
  (app.match(/\{orderModalNode\}/g) ?? []).length >= 4,
  `${(app.match(/\{orderModalNode\}/g) ?? []).length} mounts`);
t('buy: BuyStoreModal shell paints same render (data-buy-shell-ms)',
  app.includes('data-buy-modal-shell') && app.includes('buyShellMs'));
t('buy: showcase onBuyTemplate opens modal (not a no-op)',
  /onBuyTemplate=\{\(_tId\) => \{[\s\S]{0,200}setOrderModalOpen\(true\)/.test(app));

console.log(`\nSTEP5 CUSTOMIZE-BUY + OPACITY AUDIT: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
