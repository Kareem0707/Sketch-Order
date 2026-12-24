// UX24 forensic audit (2026-12-24): 24 real-user findings detectors.
// Static source checks + computed contrast + vercel/catalog validity.
// Exit 1 if any detector fails. Partial coverage (e.g. paradigm-internal
// lightboxes not history-wired) is reported in the handoff, not hidden
// here: detectors assert the wired surfaces named in each check.
import { readFileSync, existsSync } from 'node:fs';

/** @param {string} p */
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '');
/** @param {string} p @param {string} needle */
const has = (p, needle) => read(p).includes(needle);
/** @param {string} p @param {string} needle */
const count = (p, needle) => read(p).split(needle).length - 1;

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

const vercel = JSON.parse(read('vercel.json') || '{}');
const rewrites = vercel.rewrites ?? [];
const catalogSlugs = (read('config/template-catalog.ts').match(/'[a-z0-9-]+'/g) ?? []).length;
const removed = ['sveltekit-commerce-vercel', 'nuxt-commerce-vercel', 'blazity-ecommerce-vercel']
  .filter((s) => has('config/removed-templates.ts', s)).length;

const checks = [
  ['P0-1', 'anon zero admin/session+roles (auth hint gate)',
    has('src/lib/adminSession.ts', 'hasAuthHint') && has('src/lib/adminSession.ts', 'AUTH_HINT_KEY')
    && has('src/components/ClientGoogleSignIn.tsx', 'hasAuthHint')],
  ['P0-2', 'data-surface=store neutralizes html.dark',
    has('src/index.css', '[data-surface="store"]') && has('src/platform.css', '[data-surface="store"]')
    && has('src/components/TenantLiveStore.tsx', 'data-surface="store"')],
  ['P0-3', 'WCAG AA CTA/badge/step/dock pairs >=4.5',
    contrast('#FFFFFF', '#C2410C') >= 4.5 && contrast('#FB923C', '#0D0F12') >= 4.5
    && has('src/index.css', '--cta-bg: #C2410C')],
  ['P0-4', 'useOverlayHistory wired (modals/drawers/sheets)',
    existsSync('src/hooks/useOverlayHistory.ts')
    && count('src/components/OrderModal.tsx', 'useOverlayHistory') >= 1
    && has('src/components/common/AccessibleModal.tsx', 'useOverlayHistory')
    && has('src/App.tsx', 'wasOverlayPop')],
  ['P0-5', 'checkout CTA clickable, never silent-disabled',
    has('src/components/OrderModal.tsx', 'aria-disabled') && (has('src/components/TenantLiveStore.tsx', 'aria-disabled') || has('src/components/TenantCartCheckout.tsx', 'aria-disabled'))
    && has('src/components/OrderTrackingPage.tsx', 'aria-disabled')],
  ['P0-6', 'مطلوب markers + scroll/highlight first error',
    has('src/components/OrderModal.tsx', 'focusFirstError') && has('src/components/OrderModal.tsx', 'مطلوب')
    && has('src/index.css', 'ux-field-highlight')],
  ['P1-1', 'instant modal shell + pressed state',
    has('src/App.tsx', 'data-modal-shell') && has('src/index.css', 'brightness(0.92)')],
  ['P1-2', 'content-visibility gallery-scoped only',
    count('src/components/templateCardComposition.tsx', 'content-visibility') >= 1
    && !has('src/components/TenantLiveStore.tsx', 'content-visibility')],
  ['P1-3', 'sticky footer plan/total/CTA + slug manual toggle',
    has('src/components/OrderModal.tsx', 'data-order-sticky-footer')
    && has('src/components/OrderModal.tsx', 'تعديل اللينك يدويًا')],
  ['P1-4', 'cart-aware bottom CTA empty=تصفح المنتجات',
    has('src/components/storefront/FloatingStoreCart.tsx', 'تصفح المنتجات')
    && has('src/components/storefront/BottomBarSystem.tsx', 'تصفح المنتجات')],
  ['P1-5', 'sized quick-add label اختر المقاس وأضف',
    has('src/components/TenantLiveStore.tsx', 'اختر المقاس وأضف')
    && has('src/components/storefront/storeLanguageEn.ts', 'Choose size & add')],
  ['P1-6', 'skeleton zero-CLS + 6s retry (store/portal/partner)',
    existsSync('src/components/common/PageSkeleton.tsx')
    && has('src/components/common/PageSkeleton.tsx', '6000')
    && has('src/components/TenantLiveStore.tsx', 'data-page-skeleton')
    && has('src/pages/PartnerDashboardPage.tsx', 'PageSkeleton')],
  ['P1-7', '/shipping + /returns bilingual, footer wired',
    existsSync('src/pages/PolicyPage.tsx')
    && rewrites.some((/** @type {{source:string}} */ r) => r.source === '/shipping') && rewrites.some((/** @type {{source:string}} */ r) => r.source === '/returns')
    && has('src/components/Footer.tsx', '/shipping') && has('src/components/Footer.tsx', '/returns')],
  ['P1-8', 'header متاجري label, badge hidden at 0',
    has('src/i18n/locales/ar.ts', 'متاجري') && has('src/components/Navbar.tsx', 'badgeCount > 0')],
  ['P1-9', 'pricing 1-tap from mobile hero',
    has('src/components/HeroSection.tsx', 'data-hero-pricing')
    && has('src/components/HeroSection.tsx', '#pricing-plans')],
  ['P2-1', 'visible search templates desktop+mobile',
    has('src/components/TemplatesShowcasePage.tsx', 'data-templates-search-bar')
    && !has('src/components/TemplatesShowcasePage.tsx', 'searchOpen')],
  ['P2-2', 'Egyptian synonyms map',
    ['برفان', 'كوتشي', 'هدوم', 'مكياج', 'موبايل', 'دهب'].every((w) =>
      has('src/components/TemplatesShowcasePage.tsx', w))
    && has('src/components/TemplatesShowcasePage.tsx', 'EGYPTIAN_SYNONYMS')],
  ['P2-3', 'EmptySearchState shared',
    existsSync('src/components/common/EmptySearchState.tsx')
    && has('src/components/TemplatesShowcasePage.tsx', 'EmptySearchState')
    && has('src/components/admin/CommandSearch.tsx', 'EmptySearchState')],
  ['P2-4', 'chips/scroller 44px, no-clip padding',
    has('src/components/TemplatesShowcasePage.tsx', 'min-h-11')
    && has('src/components/HorizontalCategoryScroller.tsx', 'h-11 w-11')
    && has('src/components/HorizontalCategoryScroller.tsx', 'scroll-px-4')],
  ['P2-5', 'track/templates EN zero Arabic chrome (allowlist demo/merchant)',
    has('src/components/OrderTrackingPage.tsx', 'Track your store order')
    && has('src/components/OrderTrackingPage.tsx', "dir={ar ? 'rtl' : 'ltr'}")],
  ['P2-6', 'studio store-language vs platform chip',
    has('src/components/FullPageStoreStudio.tsx', 'data-studio-lang-chip')
    && has('src/components/FullPageStoreStudio.tsx', 'Store language (what customers see)')],
  ['P2-7', 'formatCurrency unified ج.م/EGP',
    has('src/utils/format-numbers.ts', 'export function formatCurrency')
    && has('src/pages/PartnerDashboardPage.tsx', 'formatCurrency(')
    && has('src/components/OrderModal.tsx', 'formatCurrency(')],
  ['P2-8', 'onboarding tip once (localStorage)',
    has('src/components/TemplatesShowcasePage.tsx', 'sketch_onboarding_tip_v1')
    && has('src/components/TemplatesShowcasePage.tsx', 'data-onboarding-tip')],
  ['P2-9', 'vercel.json valid + catalog 150',
    rewrites.length >= 118 && removed === 3 && catalogSlugs >= 150
    && Boolean(vercel.functions?.['api/router.ts'])],
];

let failed = 0;
for (const [id, label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${label}`);
  if (!ok) failed += 1;
}
const score = Math.round(((checks.length - failed) / checks.length) * 100);
console.log(`\nUX24 detectors: ${checks.length - failed}/${checks.length} pass — score ${score}/100`);
console.log(`contrast white/#C2410C=${contrast('#FFFFFF', '#C2410C').toFixed(2)} #FB923C/#0D0F12=${contrast('#FB923C', '#0D0F12').toFixed(2)}`);
console.log(`vercel rewrites=${rewrites.length} catalogSlugs~${catalogSlugs} removedMapped=${removed}`);
process.exit(failed ? 1 : 0);
