// Dual-commerce E2E audit harness — isolated, no network, no DB,
// no prod data. Two layers:
//   1. Synthetic invariants (B2B money math, discount spreading).
//   2. Source-contract checks: the status matrix, epoch scoping,
//      idempotency wiring and performance shells must agree across
//      merchantOs / API / SQL / UI. These read repo files only.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
/** @param {string} rel */
const read = (rel) => {
  const path = join(root, rel);
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
};

/** @param {number} x */ const r2 = (x) => Math.round(x * 100) / 100;
let pass = 0;
let fail = 0;
/** @param {string} n @param {boolean} c */
const t = (n, c) => {
  c ? pass++ : fail++;
  console.log(`${c ? 'PASS' : 'FAIL'} ${n}`);
};

// --- 1. Synthetic money invariants -----------------------------------------
t('B2B net', r2(1250 * 0.9) === 1125);
t('B2B commission', r2(1125 * 0.2) === 225);
t('B2B platform', r2(1125 - 225) === 900);
/** @param {number[]} lines @param {number} disc */
function spread(lines, disc) {
  const tot = lines.reduce((a, b) => a + b, 0);
  let acc = 0;
  return lines.map((l, i) => {
    if (i === lines.length - 1) return r2(disc - acc);
    const v = r2((disc * l) / tot);
    acc = r2(acc + v);
    return v;
  });
}
const s = spread([333.33, 333.33, 333.34], 100);
t('spread exact sum', r2(s.reduce((a, b) => a + b, 0)) === 100);

// --- 2. Status matrix: one truth in merchantOs + API + SQL ------------------
const MATRIX = {
  new: ['confirmed', 'shipped', 'cancelled'],
  confirmed: ['shipped', 'delivered', 'cancelled'],
  shipped: ['delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
};
const merchantOs = read('src/lib/merchantOs.ts');
for (const [from, tos] of Object.entries(MATRIX)) {
  const expected = `${from}: [${tos.map((x) => `'${x}'`).join(', ')}]`;
  t(`merchantOs matrix ${from}`, merchantOs.includes(expected));
}
const apiStatus = read('api/_lib/handlers/merchant-order-status.ts');
for (const [from, tos] of Object.entries(MATRIX)) {
  const expected = `${from}: [${tos.map((x) => `'${x}'`).join(', ')}]`;
  t(`API matrix ${from}`, apiStatus.includes(expected));
}
t('API guard before RPC', apiStatus.indexOf('transition_not_allowed') > -1 &&
  apiStatus.indexOf('transition_not_allowed') <
    apiStatus.indexOf('rpc/transition_store_order_status'));
t('API canonical owner email', apiStatus.includes('canonicalizeEmail(user.email)'));

const sql = read('supabase/dual-commerce-hardening.sql');
t('SQL exists', sql.length > 0);
t('SQL matrix pending', sql.includes(
  "when 'new'       then v_to in ('confirmed', 'shipped', 'cancelled')"));
t('SQL matrix confirmed', sql.includes(
  "when 'confirmed' then v_to in ('shipped', 'delivered', 'cancelled')"));
t('SQL matrix shipped', sql.includes(
  "when 'shipped'   then v_to in ('delivered', 'cancelled')"));
t('SQL matrix terminal', sql.includes("when 'delivered' then false") &&
  sql.includes("when 'cancelled' then false"));
t('SQL no reopen/step-back', !sql.includes("v_to = 'new'") &&
  !sql.includes("'shipped', 'confirmed'"));
t('SQL additive idempotent', sql.includes('add column if not exists') &&
  sql.includes('create or replace function') &&
  sql.includes('drop trigger if exists'));
t('SQL NOTIFY reload', sql.includes("notify pgrst, 'reload schema'"));
t('SQL REVIEW economy trigger removed',
  !sql.includes('enforce_economy_plan_caps') &&
  !sql.includes('trg_economy_plan_caps'));
t('SQL safe jsonb backfill', sql.includes('dual_safe_jsonb'));
t('SQL epoch stamp+bump', sql.includes('stamp_tenant_order_epoch') &&
  sql.includes('bump_store_epoch_on_owner_change') &&
  sql.includes('new.store_epoch is not distinct from old.store_epoch'));
t('SQL epoch public expose', sql.includes('coalesce(store_epoch, 1) as store_epoch'));
t('SQL epoch portal RLS', sql.includes('tenant_orders.store_epoch = ('));
t('SQL counters stripped', sql.includes('0::numeric as sales_total') &&
  sql.includes('0::integer as orders_count'));
t('SQL AHLAN10 opt-in only',
  sql.includes("(v_news ->> 'enabled') = 'true'") &&
  !sql.includes("coalesce(v_news ->> 'enabled', 'true')") &&
  !sql.includes("coalesce(p -> 'newsletterPromo' ->> 'enabled', 'true')"));
t('SQL payout idempotency unique',
  sql.includes('promo_coupon_payouts_idempotency_uidx'));
t('SQL owner email trace table', sql.includes('owner_email_notifications') &&
  sql.includes('claim_owner_email_retries'));
t('SQL canonical email RLS', sql.includes('canonical_email') &&
  sql.includes('dual_jwt_matches_owner'));

// --- 3. Wiring: trace / payout key / pagination / epoch reads ---------------
const checkout = read('api/_lib/handlers/store-checkout.ts');
t('checkout owner-email trace insert+patch',
  checkout.includes('owner_email_notifications') &&
  checkout.includes("status: 'queued'") &&
  checkout.includes("status: 'sent'") &&
  checkout.includes("status: 'failed'"));
const coupons = read('src/components/admin/AdminCouponsPanel.tsx');
t('AdminCoupons payout idempotencyKey UI',
  coupons.includes('idempotencyKey: payoutIdempotencyKey(') &&
  coupons.includes('payoutKeyRef'));
const ownerAdmin = read('src/components/OwnerAdminPage.tsx');
t('OwnerAdmin nextOffset pagination',
  ownerAdmin.includes('ordersNextOffset') &&
  ownerAdmin.includes('nextOffset') &&
  ownerAdmin.includes('onLoadMore'));
const ordersModule = read('src/components/admin/OrdersModule.tsx');
t('OrdersModule load-more button', ordersModule.includes('تحميل طلبات أقدم'));
const persistence = read('src/lib/storePersistence.ts');
t('portal epoch-scoped orders', persistence.includes('currentEpoch') &&
  persistence.includes('row.store_epoch'));
const tenantReads = read('src/lib/tenantStoreReads.ts');
t('public columns carry store_epoch', tenantReads.includes('store_epoch'));
t('RPC 5xx retry', tenantReads.includes('attempt < 2') &&
  tenantReads.includes('status < 500'));
const storefrontData = read('src/lib/storefrontData.ts');
t('RPC failure throws (no null mask)',
  storefrontData.includes('never a silent not-found/demo mask') ||
  storefrontData.includes('error+retry upstream'));
const app = read('src/App.tsx');
t('App RPC error state, no demo fallback on catch',
  app.includes("setStoreRouteStatus('error')") &&
  !/\.catch\(\(\) => \{\s*if \(cancelled\) return;\s*resolveFallback/.test(app));
t('App buy shell same-frame',
  app.includes('orderModalMounted || orderModalOpen'));

// --- 4. Performance shells ---------------------------------------------------
const picker = read('src/components/checkout/TemplatePicker.tsx');
t('Buy picker first 12', picker.includes('useState(12)') &&
  picker.includes('filtered.slice(0, visibleCount)'));
const orderModal = read('src/components/OrderModal.tsx');
t('Buy sticky footer', orderModal.includes('data-order-sticky-footer') &&
  orderModal.includes('sticky bottom-0'));
const tenant = read('src/components/TenantLiveStore.tsx');
t('store skeleton reserved geometry',
  tenant.includes('data-page-skeleton') &&
  tenant.includes('aspect-[4/5]') &&
  tenant.includes('min-h-[320px]'));
t('store error+retry UI', tenant.includes('storeLoadError') &&
  tenant.includes('setStoreLoadRetry'));
t('image boundary lazy split', tenant.includes('LazyImageOverrideBoundary'));
t('offline page exists', existsSync(join(root, 'public/offline.html')));
const sw = read('public/sw.js');
t('SW offline fallback', sw.includes("'/offline.html'") &&
  sw.includes("caches.match('/offline.html')"));

// --- 5. Paradigm bundle drift ------------------------------------------------
const registry = read('src/components/storefront/paradigmRegistry.tsx');
const flag = read('src/components/storefront/paradigmFlag.ts');
const regKeys = [...registry.matchAll(/^ {2}(\w+): lazyParadigm/gm)].map((m) => m[1]);
const flagKeys = [...flag.matchAll(/^ {2}'(\w+)',/gm)].map((m) => m[1]);
t('paradigm registry == flag order',
  regKeys.length === flagKeys.length &&
    regKeys.every((k) => flagKeys.includes(k)));
const paradigmFiles = [...registry.matchAll(/import\('\.\/(\w+)'\)/g)].map((m) => m[1]);
t('paradigm files all exist', paradigmFiles.every((f) =>
  existsSync(join(root, `src/components/storefront/${f}.tsx`))));
const liteDir = join(root, 'src/components/templateLite');
const liteCount = existsSync(liteDir)
  ? readdirSync(liteDir).filter((f) => f.endsWith('.ts')).length
  : 0;
console.log(`INFO templateLite modules: ${liteCount} (catalog 150; ` +
  '3 deleted-template modules retained for possible live stores)');

console.log(`\n${pass} pass ${fail} fail`);
process.exit(fail ? 1 : 0);
