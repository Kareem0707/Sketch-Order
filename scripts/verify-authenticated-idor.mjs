// @ts-nocheck
// Module 5/6 — authenticated-IDOR verification.
//
// Default (no credentials): STATIC assertions over the real handler
// sources — identity comes from verifyUser() (Supabase bearer /
// Google credential), never from a bare body email, and every
// owner-scoped read/write is keyed by that verified email or gated
// by an explicit owner check before the object is touched.
//
// Live mode (opt-in, env-gated, synthetic data only):
//   IDOR_ALLOW_LIVE=1
//   IDOR_BASE_URL=https://<preview-or-prod-origin>
//   IDOR_ATTACKER_TOKEN=<attacker Supabase bearer>          (or
//   IDOR_ATTACKER_GOOGLE_CREDENTIAL=<attacker GIS ID token>)
//   IDOR_VICTIM_STORE_SLUG=<synthetic victim store slug>
//   IDOR_VICTIM_ORDER_ID=<synthetic victim order display id>
//   IDOR_VICTIM_ORDER_CODE=SK-XXXXXX   (optional, for track probe)
//   IDOR_OWNER_TOKEN / IDOR_ORIGINAL_STATUS (optional rollback)
// The victim slug must look synthetic (test|synthetic|idor) unless
// IDOR_SYNTHETIC_CONFIRMED=1 — this script will not probe a real
// merchant's store. Probes expect 401/403/404 and NO victim data;
// if the order-status probe unexpectedly succeeds it attempts a
// rollback with the owner token and reports FAIL loudly.
// Tokens are never printed; only statuses + errorCodes.
//
// Run: node scripts/verify-authenticated-idor.mjs
// Exit: 1 on any failed assertion/probe, 0 otherwise (live SKIPPED
//       without env is not a failure, but is reported as such).
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
let passed = 0;
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed += 1; console.log(`ok   - ${name}`); }
  else { failed += 1; console.log(`FAIL - ${name}${detail ? ` (${detail})` : ''}`); }
}
/** True when `a` appears before `b` in `src` (both must exist). */
const before = (src, a, b) => {
  const ia = src.indexOf(a);
  const ib = src.indexOf(b);
  return ia !== -1 && ib !== -1 && ia < ib;
};

// --- static: merchant order-status (the classic IDOR target) -------
const mosFull = read('api/_lib/handlers/merchant-order-status.ts');
// Scope ordering assertions to the handler body: helpers defined
// above it (authoritative()) legitimately name the same calls.
const mos = mosFull.slice(mosFull.indexOf('export default async function handler'));
check('merchant/order-status: verifyUser before owner check',
  before(mos, 'verifyUser(req, body)', 'not_store_owner'));
check('merchant/order-status: owner check before order fetch/RPC',
  before(mos, 'not_store_owner', 'fetchTenantOrder(cfg, subdomain')
  && before(mos, 'not_store_owner', 'transition_store_order_status'));
check('merchant/order-status: compares verified email to owner_email',
  /user\.email !== ownerEmail/.test(mos));
check('merchant/order-status: 401 without a verified user',
  /if \(!user\)/.test(mos) && mos.includes("'auth_required'"));

// --- static: user sync / save-state (bare-email trust) -------------
for (const f of ['user-sync-route.ts', 'user-save-state.ts']) {
  const src = read(`api/_lib/handlers/${f}`);
  check(`${f}: verifyUser gates the handler`,
    before(src, 'verifyUser(req, body)', 'mergeAndSaveUserState(cfg, user.email'));
  check(`${f}: state keyed by verified email, not body email`,
    !/body\.email/.test(src) && src.includes('user.email'));
}
const sync = read('api/_lib/handlers/user-sync-route.ts');
check('user/sync: owner stores/orders loaded by verified email only',
  sync.includes('loadOwnerStoresAndOrders(cfg, user.email)'));

// --- static: plan upgrade + referral status -------------------------
const pu = read('api/_lib/handlers/plan-upgrade-submit.ts');
check('plan-upgrade: verified user + store owner check before submit',
  before(pu, 'verifyUser(req, body)', 'store.ownerEmail !== user.email'));
const ref = read('api/_lib/handlers/referral.ts');
check('referral: status keyed by verified email',
  ref.includes('referralStatusForOwner(cfg, user.email)'));

// --- static: order tracking second factor ---------------------------
const track = read('api/_lib/handlers/orders-track.ts');
check('orders/track: code alone is not enough (second factor)',
  track.includes('second_factor_required') && /factorOk/.test(track));
check('orders/track: verified identity must match the order email',
  track.includes('lookup.emails.includes(verified.email)'));
check('orders/track: uniform not-found (no existence oracle)',
  (track.match(/notFound\(\)/g) ?? []).length >= 2);

// --- static: identity verifier itself --------------------------------
const server = read('api/_lib/server.ts');
check('verifyUser: Google audience fail-closed without client id',
  server.includes('if (!clientId || str(info.aud, 200) !== clientId) return null'));
check('verifyUser: unconfirmed Supabase email rejected',
  server.includes('email_confirmed_at'));

// --- live probes (env-gated) -----------------------------------------
const env = process.env;
const liveReady = env.IDOR_ALLOW_LIVE === '1' && env.IDOR_BASE_URL
  && (env.IDOR_ATTACKER_TOKEN || env.IDOR_ATTACKER_GOOGLE_CREDENTIAL)
  && env.IDOR_VICTIM_STORE_SLUG && env.IDOR_VICTIM_ORDER_ID;

if (!liveReady) {
  console.log('SKIP - live IDOR probes (set IDOR_ALLOW_LIVE=1, IDOR_BASE_URL,');
  console.log('       IDOR_ATTACKER_TOKEN or IDOR_ATTACKER_GOOGLE_CREDENTIAL,');
  console.log('       IDOR_VICTIM_STORE_SLUG, IDOR_VICTIM_ORDER_ID — synthetic');
  console.log('       victim store/order only; no credentials were available');
  console.log('       in this environment, so live IDOR is UNVERIFIED).');
} else {
  const slug = env.IDOR_VICTIM_STORE_SLUG;
  if (!/(test|synthetic|idor)/i.test(slug) && env.IDOR_SYNTHETIC_CONFIRMED !== '1') {
    console.log(`FAIL - refusing to probe non-synthetic-looking slug "${slug}"`);
    console.log('       (rename the victim store or set IDOR_SYNTHETIC_CONFIRMED=1');
    console.log('        only if it is definitely a throwaway synthetic store)');
    failed += 1;
  } else {
    const base = env.IDOR_BASE_URL.replace(/\/+$/, '');
    const headers = { 'Content-Type': 'application/json', Origin: base };
    if (env.IDOR_ATTACKER_TOKEN) headers.Authorization = `Bearer ${env.IDOR_ATTACKER_TOKEN}`;
    const credential = env.IDOR_ATTACKER_GOOGLE_CREDENTIAL || undefined;
    const probe = async (path, init = {}) => {
      const res = await fetch(`${base}${path}`, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
      let body = {};
      try { body = await res.json(); } catch { /* non-JSON */ }
      return { status: res.status, body };
    };

    // 1) Attacker tries to change the victim's order status.
    const attack = await probe('/api/merchant/order-status', {
      method: 'POST',
      body: JSON.stringify({
        subdomain: slug, orderId: env.IDOR_VICTIM_ORDER_ID,
        status: 'confirmed', ...(credential ? { credential } : {}),
      }),
    });
    check('live: attacker cannot change victim order status (401/403/404)',
      [401, 403, 404].includes(attack.status),
      `got ${attack.status} ${attack.body.errorCode ?? ''}`);
    if (attack.status === 200) {
      console.log('!! IDOR CONFIRMED on merchant/order-status — attempting rollback');
      if (env.IDOR_OWNER_TOKEN && env.IDOR_ORIGINAL_STATUS) {
        const rb = await fetch(`${base}/api/merchant/order-status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: base, Authorization: `Bearer ${env.IDOR_OWNER_TOKEN}` },
          body: JSON.stringify({ subdomain: slug, orderId: env.IDOR_VICTIM_ORDER_ID, status: env.IDOR_ORIGINAL_STATUS }),
        });
        console.log(`   rollback -> ${rb.status} (verify stock/status by hand)`);
      } else {
        console.log('   no IDOR_OWNER_TOKEN/IDOR_ORIGINAL_STATUS — roll back manually NOW');
      }
    }

    // 2) Attacker syncs with a forged victim email in the body:
    //    response identity must be the attacker's, never the victim's.
    if (env.IDOR_VICTIM_EMAIL) {
      const forged = await probe('/api/user/sync', {
        method: 'POST',
        body: JSON.stringify({ email: env.IDOR_VICTIM_EMAIL, ...(credential ? { credential } : {}) }),
      });
      check('live: forged body email ignored by user/sync',
        forged.status !== 200 || forged.body.email !== env.IDOR_VICTIM_EMAIL,
        `got ${forged.status}`);
      const leakedStores = Array.isArray(forged.body.stores)
        && forged.body.stores.some((s) => s?.subdomain === slug);
      check('live: victim store not leaked via user/sync', !leakedStores);
    } else {
      console.log('SKIP - forged-email sync probe (IDOR_VICTIM_EMAIL unset)');
    }

    // 3) Order code alone must not reveal the victim order.
    if (env.IDOR_VICTIM_ORDER_CODE) {
      const t = await probe(
        `/api/orders/track?code=${encodeURIComponent(env.IDOR_VICTIM_ORDER_CODE)}`,
      );
      check('live: order code alone reveals nothing (400/404, no order)',
        [400, 404].includes(t.status) && !t.body.order,
        `got ${t.status}`);
    } else {
      console.log('SKIP - track probe (IDOR_VICTIM_ORDER_CODE unset)');
    }
  }
}

console.log(`\n${passed} passed, ${failed} failed${liveReady ? '' : ', live probes SKIPPED (unverified)'}`);
process.exit(failed ? 1 : 0);
