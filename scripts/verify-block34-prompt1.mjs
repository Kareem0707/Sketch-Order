// BLOCK3-4 Prompt1 detectors (2026-12-24): Buy instant shell +
// sticky honest pricing + slug50 + phone normalization; Studio
// guest autosave (IndexedDB, save pill, picker/clear/products).
// Unit checks import the real TS modules (Node type stripping);
// the rest are static source checks. Exit 1 on any failure.
import { readFileSync, existsSync } from 'node:fs';

/** @param {string} p */
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '');
/** @param {string} p @param {string} needle */
const has = (p, needle) => read(p).includes(needle);

const { normalizeEgyptianPhone, validateEgyptianPhone } = await import(
  '../src/components/checkout/egyptian-phone.ts'
);
const { generateStoreSlug, MAX_SLUG_LENGTH } = await import(
  '../src/utils/auto-slugify.ts'
);

const APP = 'src/App.tsx';
const ORDER = 'src/components/OrderModal.tsx';
const STUDIO = 'src/components/FullPageStoreStudio.tsx';
const DRAFT = 'src/lib/studioDraftStore.ts';

const longSlug = generateStoreSlug(
  'براند الملابس العصرية الحديثة للشباب والبنات في مصر كلها والوطن العربي',
);

const checks = [
  // Buy instant shell (entry chunk, measured paint stamp)
  ['buy shell paints from entry chunk with ms stamp + sticky skeleton',
    has(APP, 'data-buy-modal-shell') && has(APP, 'data-buy-shell-ms') &&
    has(APP, 'data-buy-shell-footer')],
  ['buy body stays lazy, picker first page 12',
    has(APP, "import('./components/OrderModal')") &&
    has('src/components/checkout/TemplatePicker.tsx', 'data-first-page="12"')],
  // Sticky + honest pricing
  ['sticky footer plan/total/CTA + provisional label + safe-area',
    has(ORDER, 'data-order-sticky-footer') && has(ORDER, 'provisional price') &&
    has(ORDER, 'env(safe-area-inset-bottom)')],
  ['step3 provisional banner + retry + transfer actions gated',
    has(ORDER, 'data-pricing-step3') &&
    has(ORDER, "pricingState.status !== 'ready' || !(") &&
    has(ORDER, 'Open InstaPay after the price is confirmed')],
  ['submit gated until pricing ready',
    has(ORDER, "if (pricingState.status !== 'ready')")],
  // Slug 50
  ['slug cap 50 aligned client/server',
    MAX_SLUG_LENGTH === 50 && has(ORDER, 'maxLength={MAX_SLUG_LENGTH}') &&
    has('api/_lib/order-validation.ts', 'MAX_NEW_SLUG_LENGTH = 50')],
  ['auto slug can exceed old 32 cap, never exceeds 50',
    longSlug.length > 32 && longSlug.length <= 50 && !longSlug.endsWith('-')],
  ['slug truncation/over-length named to buyer',
    has(ORDER, 'trimmed it to that limit') &&
    has(ORDER, 'cleanSubdomain.length > MAX_SLUG_LENGTH')],
  // Phone normalization
  ['phone +20 (0) trunk normalized',
    normalizeEgyptianPhone('+20 (0)101 234-5678') === '01012345678'],
  ['phone dots/spaces/dashes normalized',
    normalizeEgyptianPhone('0101.234.5678') === '01012345678' &&
    normalizeEgyptianPhone('0020 109 876 5432') === '01098765432'],
  ['phone Arabic-Indic digits normalized',
    normalizeEgyptianPhone('٠١٠٩٨٧٦٥٤٣٢') === '01098765432'],
  ['dummy placeholder rejected + not used as placeholder',
    validateEgyptianPhone('01012345678').ok === false &&
    !has(ORDER, "placeholder={lang === 'ar' ? 'مثال: 01012345678'")],
  ['brand-preview phone prefill normalized or dropped',
    has(ORDER, 'bpPhoneCheck.ok ? bpPhoneCheck.normalized')],
  // Studio guest autosave
  ['guest autosave local+IDB, quota meta record',
    has(DRAFT, 'sketch_studio_draft_idb_v1') && has(DRAFT, "draftStorage: 'indexeddb'") &&
    has(STUDIO, 'writeStudioDraft(draft)')],
  ['autosave flush on pagehide/visibility (debounce loss closed)',
    has(STUDIO, "window.addEventListener('pagehide', flush)") &&
    has(STUDIO, 'autosaveDirtyRef')],
  ['save pill idle/saving/saved/error on desktop+mobile',
    has(STUDIO, 'حفظ تلقائي') && has(STUDIO, 'Autosave on') &&
    (read(STUDIO).match(/data-autosave-indicator/g) ?? []).length >= 2],
  ['picker switch autosaves (template in deps) + carries work',
    has(STUDIO, 'applyTemplateSwitch') &&
    has(STUDIO, '[storeConfig, selectedTemplateId, selectedFont, fontTouched, selectedSchemeId]')],
  ['clear snapshot in IndexedDB + restore deletes both layers',
    has(DRAFT, 'writePreclearSnapshot') && has(STUDIO, 'readPreclearSnapshot(selectedTemplateId)') &&
    has(STUDIO, 'deletePreclearSnapshot(selectedTemplateId)')],
  ['preclear wiped on account clear (local + IDB)',
    has(DRAFT, "key?.startsWith('sketch_preclear_')") &&
    has(DRAFT, 'store.clear(), PRECLEAR_STORE')],
  ['products edit autosaves via storeConfig + clear tombstones',
    has(STUDIO, 'deletedProductIds') && has(STUDIO, 'data-undo-delete-product')],
];

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
}
console.log(`\nBLOCK3-4 Prompt1 detectors: ${checks.length - failed}/${checks.length} pass (longSlug=${longSlug} len=${longSlug.length})`);
process.exit(failed ? 1 : 0);
