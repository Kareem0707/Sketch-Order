// Area D fixtures — portal/business rules, no real orders, no network.
// Run: node scripts/portal-business-rules-fixtures.mjs
// Mocks PostgREST + Storage in memory and drives the real server
// cores (api/_lib/referral.ts, api/_lib/plan-upgrade.ts) plus the
// governorate fee rules and static portal invariants.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const cfg = { url: 'https://fixture.local', serviceKey: 'fixture' };
/** @type {Record<string, Record<string, unknown>[]>} */
const db = {
  tenant_stores: [
    { subdomain: 'alpha', brand_name: 'Alpha', owner_name: 'A', owner_phone: '0100', owner_email: 'owner@fixture.test', plan_tier: 'standard', status: 'active', template_id: 'kicks', store_config: { planTier: 'standard' }, created_at: '2026-01-01' },
    { subdomain: 'beta', brand_name: 'Beta', owner_name: 'A', owner_phone: '0100', owner_email: 'owner@fixture.test', plan_tier: 'standard', status: 'active', template_id: 'naseem', store_config: { planTier: 'standard' }, created_at: '2026-01-02' },
    { subdomain: 'gamma', brand_name: 'Gamma', owner_email: 'g@fixture.test', plan_tier: 'standard', status: 'active', template_id: 'kicks', store_config: {}, created_at: '2026-01-03' },
    { subdomain: 'delta', brand_name: 'Delta', owner_email: 'd@fixture.test', plan_tier: 'standard', status: 'active', template_id: 'kicks', store_config: {}, created_at: '2026-01-04' },
    { subdomain: 'sleepy', brand_name: 'Sleepy', owner_email: 's@fixture.test', plan_tier: 'standard', status: 'pending', template_id: 'kicks', store_config: {}, created_at: '2026-01-05' },
  ],
  store_referrals: [],
  referral_template_claims: [],
  website_orders: [],
  admin_pricing_plans: [
    { id: 'economy', current_price_egp: 1250, is_active: true },
    { id: 'pro', current_price_egp: 2400, is_active: true },
  ],
  plan_upgrade_requests: [],
  user_profiles: [],
};
/** @type {string[]} */
const storage = [];
let rpcMode = 'missing'; // sequential fallback first

/**
 * @param {Record<string, unknown>} row
 * @param {URLSearchParams} params
 */
function match(row, params) {
  for (const [key, raw] of params.entries()) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(key)) continue;
    if (key === 'or') {
      // PostgREST or=(col.op.val,col.op.val) — any branch may match.
      const branches = raw.replace(/^\(|\)$/g, '').split(',');
      const any = branches.some((branch) => {
        const [col, op, ...rest] = branch.split('.');
        const val = decodeURIComponent(rest.join('.'));
        if (op === 'eq') return String(row[col] ?? '') === val;
        if (op === 'neq') return String(row[col] ?? '') !== val;
        return false;
      });
      if (!any) return false;
      continue;
    }
    const dot = raw.indexOf('.');
    const op = raw.slice(0, dot);
    const val = raw.slice(dot + 1);
    const cell = row[key];
    if (op === 'eq' && String(cell ?? '') !== val) return false;
    if (op === 'neq' && String(cell ?? '') === val) return false;
    if (op === 'ilike' && String(cell ?? '').toLowerCase() !== val.replace(/\\(.)/g, '$1').toLowerCase()) return false;
    if (op === 'in') {
      const list = val.replace(/^\(|\)$/g, '').split(',').map(decodeURIComponent);
      if (!list.includes(String(cell ?? ''))) return false;
    }
  }
  return true;
}
/**
 * @param {number} status
 * @param {unknown} data
 */
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

globalThis.fetch = async (url, init = {}) => {
  const u = new URL(String(url));
  const method = init.method ?? 'GET';
  if (u.pathname.startsWith('/storage/v1/object/')) {
    storage.push(u.pathname);
    return json(200, { Key: u.pathname });
  }
  const table = u.pathname.replace('/rest/v1/', '');
  if (table === 'rpc/approve_plan_upgrade') {
    if (rpcMode === 'missing') return json(404, { code: 'PGRST202', message: 'function not found' });
    const { p_request_code } = JSON.parse(String(init.body));
    const req = db.plan_upgrade_requests.find((r) => r.request_code === p_request_code);
    if (!req) return json(200, { ok: false, error: 'not_found' });
    if (req.status === 'approved') return json(200, { ok: true, already: true, store_slug: req.store_subdomain });
    if (req.status !== 'pending') return json(200, { ok: false, error: 'not_pending' });
    const store = db.tenant_stores.find((r) => r.subdomain === req.store_subdomain);
    if (!store) return json(200, { ok: false, error: 'store_not_found' });
    store.plan_tier = 'pro';
    const storeConfig = /** @type {Record<string, unknown>} */ (store.store_config);
    if ('planTier' in storeConfig) storeConfig.planTier = 'pro';
    req.status = 'approved';
    return json(200, { ok: true, already: false, store_slug: req.store_subdomain });
  }
  const rows = db[table];
  assert.ok(rows, `unknown table ${table}`);
  const params = u.searchParams;
  if (method === 'GET') {
    let out = rows.filter((r) => match(r, params));
    const offset = Number(params.get('offset') ?? 0);
    if (offset) out = out.slice(offset);
    const limit = Number(params.get('limit') ?? 0);
    if (limit) out = out.slice(0, limit);
    return json(200, structuredClone(out));
  }
  const body = init.body ? JSON.parse(String(init.body)) : {};
  const headers = /** @type {Record<string, string>} */ (init.headers ?? {});
  const prefer = headers.Prefer ?? '';
  if (method === 'POST') {
    const conflictKey = params.get('on_conflict');
    /** @type {Record<string, string>} */
    const uniqueMap = { store_referrals: 'referred_slug', referral_template_claims: 'owner_email', plan_upgrade_requests: 'request_code', user_profiles: 'email' };
    const unique = uniqueMap[table];
    const key = conflictKey ?? unique;
    const existing = key ? rows.find((r) => r[key] === body[key]) : null;
    if (existing) {
      if (prefer.includes('ignore-duplicates')) return json(201, prefer.includes('representation') ? [] : null);
      if (prefer.includes('merge-duplicates')) { Object.assign(existing, body); return json(201, prefer.includes('representation') ? [structuredClone(existing)] : null); }
      return json(409, { code: '23505', message: 'duplicate' });
    }
    if (table === 'plan_upgrade_requests' && body.status === 'pending'
      && rows.some((r) => r.store_subdomain === body.store_subdomain && r.status === 'pending')) {
      return json(409, { code: '23505', message: 'one pending' });
    }
    const row = { id: `id-${rows.length + 1}`, created_at: new Date().toISOString(), ...body };
    rows.push(row);
    return json(201, prefer.includes('representation') ? [structuredClone(row)] : null);
  }
  if (method === 'PATCH') {
    const hit = rows.filter((r) => match(r, params));
    for (const row of hit) Object.assign(row, body);
    return json(200, prefer.includes('representation') ? structuredClone(hit) : null);
  }
  if (method === 'DELETE') {
    db[table] = rows.filter((r) => !match(r, params));
    return json(200, null);
  }
  return json(405, {});
};

const referral = await import('../api/_lib/referral.ts');
const upgrade = await import('../api/_lib/plan-upgrade.ts');
const gov = await import('../src/lib/governorates.ts');
const code = await import('../config/referral.ts');
let passed = 0;
/**
 * @param {string} name
 * @param {unknown} cond
 */
const ok = (name, cond) => { assert.ok(cond, name); passed += 1; console.log(`ok ${passed} - ${name}`); };

// --- 27 governorates: save sanitize + checkout fee ---
ok('27 unique governorates', gov.EGYPT_GOVERNORATES.length === 27 && new Set(gov.EGYPT_GOVERNORATES).size === 27);
const saved = gov.sanitizeShippingFees({ 'المنصورة': 88, 'الدقهلية': 99, 'طنطا': 77, 'نارنيا': 10, 'القاهرة': -5, 'الجيزة': 60.6 });
ok('alias folds, canonical wins, unknown/negative dropped', saved['الدقهلية'] === 99 && saved['الغربية'] === 77 && !('نارنيا' in saved) && !('القاهرة' in saved) && saved['الجيزة'] === 61);
ok('checkout fee = saved per-governorate', gov.resolveShippingFee({ shippingFees: saved }, 'الدقهلية', 500) === 99);
ok('checkout fee alias city resolves', gov.resolveShippingFee({ shippingFees: saved }, 'المنصورة', 500) === 99);
ok('flat default beats governorate default', gov.resolveShippingFee({ shippingFeeDefault: 45 }, 'أسوان', 500) === 45);
ok('governorate default when nothing saved', gov.resolveShippingFee({}, 'الوادي الجديد', 500) === 130);
ok('free-shipping threshold', gov.resolveShippingFee({ freeShippingThreshold: 1000 }, 'القاهرة', 1000) === 0);

// --- referral code {SLUG}SK, 10%, self-reject ---
ok('code format/parse', code.referralCodeForSlug('alpha') === 'ALPHASK' && code.parseReferralCode(' alpha sk ') === 'alpha');
let v = await referral.validateReferralCode(cfg, 'ALPHASK', { slug: 'gamma', email: 'g@fixture.test' });
ok('valid referral 10%', v.valid && v.discountPct === 10 && v.referrerSlug === 'alpha');
v = await referral.validateReferralCode(cfg, 'ALPHASK', { slug: 'alpha', email: 'x@fixture.test' });
ok('self-referral by slug rejected', !v.valid && v.reason === 'self_referral');
v = await referral.validateReferralCode(cfg, 'ALPHASK', { slug: 'gamma', email: 'owner@fixture.test' });
ok('self-referral by owner email rejected', !v.valid && v.reason === 'self_referral');
v = await referral.validateReferralCode(cfg, 'SLEEPYSK', { slug: 'gamma' });
ok('inactive referrer rejected', !v.valid && v.reason === 'store_not_active');
v = await referral.validateReferralCode(cfg, 'NOSUCHSK', { slug: 'gamma' });
ok('unknown referrer rejected', !v.valid && v.reason === 'store_not_found');

// --- credited on approval (incl. rejected-first-order re-point) ---
db.website_orders.push(
  { id: 'wo-old1', display_id: 'SK-OLD1', subdomain: 'gamma', customer_email: 'g@fixture.test', status: 'rejected', referral_code: 'ALPHASK', referrer_slug: 'alpha', server_verified: true, is_google_verified: true, created_at: '2026-01-06' },
  { id: 'wo-new1', display_id: 'SK-NEW1', subdomain: 'gamma', customer_email: 'g@fixture.test', status: 'pending_review', referral_code: 'ALPHASK', referrer_slug: 'alpha', server_verified: true, is_google_verified: true, created_at: '2026-01-07' },
);
await referral.recordReferralForOrder(cfg, { orderCode: 'SK-OLD1', referredSlug: 'gamma', referredOwnerEmail: 'g@fixture.test', referrerSlug: 'alpha', referrerOwnerEmail: 'owner@fixture.test', couponCode: 'ALPHASK', serverVerified: true });
await referral.recordReferralForOrder(cfg, { orderCode: 'SK-NEW1', referredSlug: 'gamma', referredOwnerEmail: 'g@fixture.test', referrerSlug: 'alpha', referrerOwnerEmail: 'owner@fixture.test', couponCode: 'ALPHASK', serverVerified: true });
ok('one tracking row, re-pointed to newest order', db.store_referrals.length === 1 && db.store_referrals[0].referred_order_code === 'SK-NEW1');
let status = await referral.referralStatusForOwner(cfg, 'owner@fixture.test');
ok('pending before approval, structure locked', status.creditedCount === 0 && status.pendingCount === 1 && !status.unlocked && !status.claimAvailable);
ok('dual stores listed with own codes', status.stores.length === 2 && status.stores.map((s) => s.referralCode).join() === 'ALPHASK,BETASK');
const new1Order = db.website_orders.find((o) => o.display_id === 'SK-NEW1');
assert.ok(new1Order);
new1Order.status = 'deployed_live';
const credit = await referral.creditReferralForOrder(cfg, 'SK-NEW1');
ok('credited on approval', credit.credited && db.store_referrals[0].status === 'credited');
const creditAgain = await referral.creditReferralForOrder(cfg, 'SK-NEW1');
ok('credit idempotent, no double count', !creditAgain.credited && db.store_referrals.length === 1);
status = await referral.referralStatusForOwner(cfg, 'owner@fixture.test');
ok('1 credited still locked', status.creditedCount === 1 && !status.unlocked);

db.website_orders.push(
  { id: 'wo-new2', display_id: 'SK-NEW2', subdomain: 'delta', customer_email: 'd@fixture.test', status: 'deployed_live', referral_code: 'BETASK', referrer_slug: 'beta', server_verified: true, is_google_verified: true, created_at: '2026-01-08' },
);
await referral.recordReferralForOrder(cfg, { orderCode: 'SK-NEW2', referredSlug: 'delta', referredOwnerEmail: 'd@fixture.test', referrerSlug: 'beta', referrerOwnerEmail: 'owner@fixture.test', couponCode: 'BETASK', serverVerified: true });
await referral.creditReferralForOrder(cfg, 'SK-NEW2');
status = await referral.referralStatusForOwner(cfg, 'owner@fixture.test');
ok('2 credited unlocks + claim available', status.creditedCount === 2 && status.unlocked && status.claimAvailable);

// --- free 2nd-template claim ---
let claim = await referral.claimFreeTemplate(cfg, 'owner@fixture.test', 'alpha', 'kicks');
ok('claiming current template rejected, claim not burned', !claim.ok && claim.errorCode === 'same_template' && db.referral_template_claims.length === 0);
claim = await referral.claimFreeTemplate(cfg, 'owner@fixture.test', 'alpha', 'bogus template!');
ok('bogus template rejected', !claim.ok && db.referral_template_claims.length === 0);
claim = await referral.claimFreeTemplate(cfg, 'owner@fixture.test', 'beta', 'sitra');
ok('claim applies to chosen (second) store', claim.ok && db.tenant_stores.find((s) => s.subdomain === 'beta')?.template_id === 'sitra');
claim = await referral.claimFreeTemplate(cfg, 'owner@fixture.test', 'alpha', 'sitra');
ok('second claim rejected (once per owner)', !claim.ok && claim.errorCode === 'already_claimed');
const adminStatus = await referral.referralStatusForOwner(cfg, 'kelshafie8743@gmail.com');
ok('admin layout bypass but no free claim without referrals', adminStatus.unlocked && !adminStatus.claimAvailable);

// --- plan upgrade: diff, receipt, admin approve flips pro ---
const pricing = await upgrade.upgradePricing(cfg);
assert.ok(pricing);
ok('diff = published pro - economy = 1150', pricing.diffEgp === 1150 && pricing.source === 'published');
ok('receipt required', !upgrade.validateUpgradeReceipt({}).ok);
ok('receipt type gated', !upgrade.validateUpgradeReceipt({ receiptDataUrl: 'data:text/html;base64,SGk=' }).ok);
// Real PNG signature — the validator sniffs magic bytes (WebP era).
const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const receipt = upgrade.validateUpgradeReceipt({ receiptDataUrl: `data:image/png;base64,${pngBytes.toString('base64')}`, receiptName: 'transfer.png' });
ok('receipt accepted', receipt.ok);
const stored = await upgrade.storeUpgradeReceipt(cfg, 'UP-FIXT01', receipt);
ok('receipt stored privately by path', stored.receiptUrl === 'plan-upgrades/UP-FIXT01/transfer.png' && storage.length === 1);
db.plan_upgrade_requests.push({ request_code: 'UP-FIXT01', store_subdomain: 'alpha', store_name: 'Alpha', owner_email: 'owner@fixture.test', from_plan: 'standard', to_plan: 'pro', amount_egp: pricing.diffEgp, payment_method: 'instapay', receipt_url: stored.receiptUrl, status: 'pending', created_at: new Date().toISOString() });
let outcome = await upgrade.approveUpgrade(cfg, 'UP-FIXT01'); // RPC missing -> sequential
const alpha = db.tenant_stores.find((s) => s.subdomain === 'alpha');
ok('admin approve flips plan_tier + config to pro', outcome.ok && alpha?.plan_tier === 'pro' && /** @type {Record<string, unknown>} */ (alpha?.store_config).planTier === 'pro');
outcome = await upgrade.approveUpgrade(cfg, 'UP-FIXT01');
ok('approve idempotent', outcome.ok && outcome.already);
rpcMode = 'live';
db.plan_upgrade_requests.push({ request_code: 'UP-FIXT02', store_subdomain: 'beta', owner_email: 'owner@fixture.test', amount_egp: 1150, payment_method: 'vodafone_cash', receipt_url: 'plan-upgrades/UP-FIXT02/r.png', status: 'pending', created_at: new Date().toISOString() });
outcome = await upgrade.approveUpgrade(cfg, 'UP-FIXT02');
ok('approve via RPC verdict flips second store', outcome.ok && outcome.atomic && db.tenant_stores.find((s) => s.subdomain === 'beta')?.plan_tier === 'pro');
db.plan_upgrade_requests.push({ request_code: 'UP-FIXT03', store_subdomain: 'gamma', owner_email: 'g@fixture.test', amount_egp: 1150, payment_method: 'instapay', status: 'rejected', created_at: new Date().toISOString() });
outcome = await upgrade.approveUpgrade(cfg, 'UP-FIXT03');
ok('rejected request cannot be approved', !outcome.ok && outcome.notPending);

// --- static portal invariants ---
const portal = readFileSync(new URL('../src/components/ClientMerchantPortal.tsx', import.meta.url), 'utf8');
const modal = readFileSync(new URL('../src/components/merchant/PlanUpgradeModal.tsx', import.meta.url), 'utf8');
const planUi = readFileSync(new URL('../src/components/merchant/MerchantPlanUi.tsx', import.meta.url), 'utf8');
ok('single upgrade modal', (portal.match(/<PlanUpgradeModal/g) ?? []).length === 1);
ok('plan preview admin-only', /\{effectiveIsAdminEntry && \(\s*<PlanPreviewSwitcher/.test(portal));
ok('one clean store-link card', (portal.match(/data-store-link-card/g) ?? []).length === 1 && !portal.includes("|| 'kaira'"));
ok('dual-store switcher present', portal.includes('data-store-switcher'));
const visible = (portal + planUi).replace(/^\s*\/\/.*$/gm, '');
ok('no tech jargon in portal/plan UI copy', !/Merchant OS|Multi-Tenant|تصدير الطلبات CSV/.test(visible));
ok('upgrade diff not hard-coded in portal/plan UI', !portal.includes('(1,150 ج.م)') && !planUi.includes('(1,150 ج.م)'));
ok('modal resets per store', modal.includes('}, [open, storeSlug]);') && modal.includes('setSuccessCode(null)'));
ok('27 governorate inputs in portal', portal.includes('EGYPT_GOVERNORATES.map') && portal.includes('data-shipping-gov'));

console.log(`\n${passed} fixture checks passed`);
