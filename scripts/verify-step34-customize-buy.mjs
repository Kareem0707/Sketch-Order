// STEP3-4 customize-buy detectors (2026-12-24): dead Studio controls
// (clear/products/template selector), single-row headers, EN dir/
// currency, Buy modal pricing honesty + retry, sticky footer,
// slug/phone validation, dark contrast. Static source checks +
// computed contrast + catalog-150 guard. Exit 1 on any failure.
import { readFileSync, existsSync } from 'node:fs';

/** @param {string} p */
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '');
/** @param {string} p @param {string} needle */
const has = (p, needle) => read(p).includes(needle);

/** @param {string} hex */
function luminance(hex) {
  const c = hex.replace('#', '');
  const rgb = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
/** @param {string} a @param {string} b */
const contrast = (a, b) => {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};

const STUDIO = 'src/components/FullPageStoreStudio.tsx';
const EDITOR = 'src/components/ProProductEditor.tsx';
const ORDER = 'src/components/OrderModal.tsx';
const NAV = 'src/components/Navbar.tsx';
const PRICING = 'src/lib/pricingPlans.ts';
const catalogSlugs = (read('config/template-catalog.ts').match(/'[a-z0-9-]+'/g) ?? []).length;
const removed = ['sveltekit-commerce-vercel', 'nuxt-commerce-vercel', 'blazity-ecommerce-vercel']
  .filter((s) => has('config/removed-templates.ts', s)).length;

const checks = [
  ['clear hero placeholder is a real button opening images section',
    has(STUDIO, 'data-clear-add-hero') && has(STUDIO, 'data-studio-section={sectionId}')],
  ['clear confirm honest when nothing selected + cart cleared',
    has(STUDIO, 'Pick at least one item') && has(STUDIO, 'Cleared demo products must not linger')],
  ['clear restore snapshot is per-template',
    has(STUDIO, 'sketch_preclear_${selectedTemplateId}') && has(STUDIO, 'per-template — reloading')],
  ['product delete has undo, edit scrolls editor into view, empty state',
    has(STUDIO, 'data-undo-delete-product') && has(STUDIO, "[data-pro-product-editor]')?.scrollIntoView")
    && has(STUDIO, 'No products yet')],
  ['product editor Arabic numerals + honest compare-at/stock errors + discard guard',
    has(EDITOR, 'parseAmount') && has(EDITOR, 'Compare-at price must be higher')
    && has(EDITOR, 'discardArmed') && has(EDITOR, 'role="alert"')],
  ['template switch carries merchant work, confirms override loss only',
    has(STUDIO, 'applyTemplateSwitch') && has(STUDIO, 'data-confirm-template-switch')
    && has(STUDIO, 'productsCustomized')],
  ['template picker search matches Arabic category/badge/id',
    has(STUDIO, 'categoryBadge') && has(STUDIO, 'tmpl.id.includes(q)')],
  ['studio header single-row no-clip at lg (flex-1 identity, chip gated)',
    has(STUDIO, 'data-studio-toolbar-zone="identity" className="flex min-w-0 flex-1')
    && has(STUDIO, 'min-[1440px]:inline-flex')],
  ['navbar mobile single-row nowrap + label gated',
    has(NAV, 'data-nav-mobile-row') && has(NAV, 'flex-nowrap')],
  ['EN dir: studio phone frame + buy form follow language',
    has(STUDIO, "resolveStoreLanguage(storeConfig) === 'en' ? 'ltr' : 'rtl'")
    && has(ORDER, "dir={lang === 'en' ? 'ltr' : 'rtl'}")],
  ['EN currency: store currency localized in preview chrome/paradigm',
    has(STUDIO, 'storeCurrencyLabel(storeConfig.currency')
    && has(STUDIO, 'storeCurrencyLabel(config.currency, previewLang)')],
  ['pricing status loading/ready/failed + retry exported',
    has(PRICING, 'PricingLoadStatus') && has(PRICING, 'retryPricingFromCloud')],
  ['buy modal provisional price + retry + submit gate',
    has(ORDER, 'data-pricing-retry') && has(ORDER, "pricingState.status !== 'ready'")
    && has(ORDER, 'provisional price')],
  ['sticky footer safe-area + 44px CTA',
    has(ORDER, 'data-order-sticky-footer') && has(ORDER, 'env(safe-area-inset-bottom)')
    && has(ORDER, 'min-h-11 shrink-0 px-4')],
  ['slug spaces/underscores to dashes + stripped chars named',
    has(ORDER, 'slugInputNote') && has(ORDER, 'unsupported characters')],
  ['phone EN helper + touched-invalid alert + aria-invalid',
    has(ORDER, 'phoneHelper') && has(ORDER, 'phoneTouched') && has(ORDER, 'aria-invalid')],
  ['retry never silent-disabled (turnstile explains)',
    has(ORDER, 'Wait a few seconds for the security check, then tap retry')],
  ['dark contrast pairs AA (red-400/#111, E88B4D/#1C1C1C, white/C2410C)',
    contrast('#F87171', '#111111') >= 4.5 && contrast('#E88B4D', '#1C1C1C') >= 4.5
    && contrast('#FFFFFF', '#C2410C') >= 4.5 && !has(ORDER, 'text-red-500')
    && !has(ORDER, 'opacity-45')],
  ['catalog 150 preserved (150 + 3 removed mapped)',
    catalogSlugs >= 150 && removed === 3],
];

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
}
console.log(`\nSTEP3-4 detectors: ${checks.length - failed}/${checks.length} pass`);
console.log(`contrast red400/#111=${contrast('#F87171', '#111111').toFixed(2)} E88B4D/#1C1C1C=${contrast('#E88B4D', '#1C1C1C').toFixed(2)} catalogSlugs~${catalogSlugs} removedMapped=${removed}`);
process.exit(failed ? 1 : 0);
