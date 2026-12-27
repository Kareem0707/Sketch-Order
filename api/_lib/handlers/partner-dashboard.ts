// Sketch Order — partner (affiliate) dashboard + PIN login
// (Module 3, 2026-12-23).
//
// Routes (coordinator wires in api/router.ts):
//   POST /api/partner/pin-login  { email, pin,
//          turnstileToken } -> sets HttpOnly sketch_partner_session
//          cookie (HMAC, 2h) + { ok, partner:{name,email}, expiresAt }
//   POST /api/partner/dashboard  { credential? } (Google ID token,
//          body or x-google-credential header) OR partner cookie
//          -> { ok, partner, totals, coupons:[...] }
//   GET  /api/partner/dashboard  (cookie or x-google-credential)
//   POST /api/partner/logout     -> clears the partner cookie
//
// AUTH (either proof, both server-verified):
//   1. Google ID token (verifyGoogleIdToken: RS256/JWKS, audience,
//      email_verified) whose canonical email matches partner_email
//      on at least one coupon. A bare email in the body is never
//      trusted; a Supabase bearer is NOT accepted here (spec:
//      Google JWT or PIN).
//   2. PIN login: Turnstile + DUAL durable rate limit (IP bucket
//      AND identity bucket, 5 per 15 min each — enforceRateLimit's
//      identity limit is 5, IP ceiling pinned to 5 too) + scrypt
//      against partner_access_code_hash, then the HMAC cookie.
//      Generic 401 for every failure (unknown email, no PIN
//      set, wrong PIN) so the endpoint enumerates nothing.
//
// PRIVACY: a partner sees ONLY their own coupons (canonical
// partner_email match). A coupon code alone NEVER signs a partner
// in: PIN login requires the agreed partner email + PIN, and a
// session cookie without an email claim is rejected.
// Orders are sanitized to { orderRef masked SK-***482, storeName,
// planNameAr, statusAr, paid (net), commission, dateCairo }.
// NEVER serialized: customer email/phone, receipt, platformNet,
// partner_notes, PIN hash, other partners' anything. Totals here
// deliberately exclude platformNet/gross-platform figures.
import {
  envNotConfiguredBody,
  getAdminSupabase,
  header,
  isSameOrigin,
  parseBody,
  str,
  supabaseRest,
  verifyGoogleIdToken,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import { canonicalizeEmail } from '../../../config/referral.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import { enforceTurnstile } from '../turnstile.ts';
import {
  aggregateCouponAnalytics,
  dateCairo,
  loadCouponData,
  maskOrderRef,
  mintPartnerSessionToken,
  orderStatusAr,
  partnerSessionClearCookieHeader,
  partnerSessionCookieHeader,
  partnerSessionCookieValue,
  planNameAr,
  round2,
  signPayoutReferenceImages,
  verifyPartnerPin,
  verifyPartnerPinDummy,
  verifyPartnerSessionToken,
  type CouponOrderRow,
  type CouponRecord,
} from '../coupon-analytics.ts';

const fail = (
  res: ApiResponse,
  status: number,
  errorCode: string,
  messageAr: string,
): void => {
  res.status(status).json({ ok: false, errorCode, messageAr });
};

interface PartnerIdentity {
  /** Canonical partner email — always present, both proofs. */
  email: string;
  via: 'google' | 'pin';
}

function ownCoupons(
  coupons: CouponRecord[],
  identity: PartnerIdentity,
): CouponRecord[] {
  return coupons.filter(
    (c) => canonicalizeEmail(c.partnerEmail) === identity.email,
  );
}

function sanitizedOrder(order: CouponOrderRow): Record<string, unknown> {
  return {
    orderRef: maskOrderRef(order.displayId),
    storeName: order.brandName,
    planNameAr: planNameAr(order.selectedPlan, order.planName),
    statusAr: orderStatusAr(order.status),
    paid: order.net,
    commission: order.commission,
    dateCairo: dateCairo(order.createdAt),
  };
}

async function dashboardFor(
  cfg: SupabaseConfig,
  identity: PartnerIdentity,
  res: ApiResponse,
): Promise<void> {
  const data = await loadCouponData(cfg);
  if (!data.schemaReady) {
    fail(
      res, 503, 'schema_not_ready',
      'لوحة الشريك لسه مش مهيأة على السيرفر — كلّم إدارة Sketch Order.',
    );
    return;
  }
  const mine = ownCoupons(data.coupons, identity).filter((c) => c.isActive);
  if (!mine.length) {
    fail(res, 403, 'not_a_partner', 'الحساب ده مش مربوط بأي كوبون شريك.');
    return;
  }
  const coupons = await Promise.all(mine.map(async (coupon) => {
    const orders = data.ordersByCode.get(coupon.code) ?? [];
    const payouts = data.payoutsByCode.get(coupon.code) ?? [];
    const a = aggregateCouponAnalytics(coupon.code, orders, payouts);
    return {
      code: coupon.code,
      discountPct: coupon.discountPct,
      isActive: coupon.isActive,
      expiresAt: coupon.expiresAt,
      commissionType: coupon.commissionType,
      commissionValue: coupon.commissionValue,
      partnerPayoutMethod: coupon.partnerPayoutMethod,
      partnerPayoutNumber: coupon.partnerPayoutNumber,
      analytics: {
        approvedCount: a.approvedCount,
        pendingCount: a.pendingCount,
        rejectedCount: a.rejectedCount,
        netCollected: a.netCollected,
        earned: a.earned,
        pendingCommission: a.pendingCommission,
        paidOut: a.paidOut,
        remaining: a.remaining,
        // platformNet / gross / discount are platform figures and
        // are deliberately NOT exposed to partners.
      },
      orders: orders.map(sanitizedOrder),
      payouts: (await signPayoutReferenceImages(cfg, payouts)).map((p) => ({
        amount: p.amount,
        method: p.method,
        reference: p.reference.startsWith('partner-payouts/') ? '' : p.reference,
        referenceImageUrl: p.referenceImageUrl ?? '',
        paidAt: p.paidAt,
        dateCairo: dateCairo(p.paidAt ?? p.createdAt ?? ''),
      })),
    };
  }));
  const totals = {
    approvedCount: 0,
    pendingCount: 0,
    rejectedCount: 0,
    netCollected: 0,
    earned: 0,
    pendingCommission: 0,
    paidOut: 0,
    remaining: 0,
  };
  for (const c of coupons) {
    totals.approvedCount += c.analytics.approvedCount;
    totals.pendingCount += c.analytics.pendingCount;
    totals.rejectedCount += c.analytics.rejectedCount;
    totals.netCollected = round2(totals.netCollected + c.analytics.netCollected);
    totals.earned = round2(totals.earned + c.analytics.earned);
    totals.pendingCommission = round2(
      totals.pendingCommission + c.analytics.pendingCommission,
    );
    totals.paidOut = round2(totals.paidOut + c.analytics.paidOut);
    totals.remaining = round2(totals.remaining + c.analytics.remaining);
  }
  const first = mine[0] as CouponRecord;
  res.status(200).json({
    ok: true,
    partner: {
      name: first.partnerName,
      email: identity.email,
    },
    totals,
    coupons,
  });
}

async function resolveIdentity(
  req: ApiRequest,
  body: Record<string, unknown>,
): Promise<PartnerIdentity | null> {
  const credential =
    str(body.credential ?? body.googleCredential ?? body.idToken, 4000) ||
    header(req, 'x-google-credential');
  if (credential) {
    const verified = await verifyGoogleIdToken(credential).catch(() => null);
    const email = verified ? canonicalizeEmail(verified.email) : '';
    if (email) return { email, via: 'google' };
    return null; // presented-but-invalid Google proof never falls through
  }
  const claims = verifyPartnerSessionToken(partnerSessionCookieValue(req));
  // Code-only session cookies (minted before email+PIN became the
  // only PIN path) are dead: no email claim, no dashboard.
  if (claims && claims.email) return { email: claims.email, via: 'pin' };
  return null;
}

export async function dashboardHandler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSameOrigin(req)) {
    fail(res, 403, 'cross_origin', 'طلب من مصدر غير مسموح.');
    return;
  }
  const method = (req.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'POST') {
    fail(res, 405, 'method_not_allowed', 'طريقة الطلب مش مدعومة.');
    return;
  }
  const body = method === 'POST' ? parseBody(req) ?? {} : {};
  const identity = await resolveIdentity(req, body);
  if (!identity) {
    fail(res, 401, 'partner_session_required', 'سجّل دخول الشريك الأول (جوجل أو PIN).');
    return;
  }
  const cfg = getAdminSupabase();
  if (!cfg) {
    res.status(503).json(envNotConfiguredBody());
    return;
  }
  await dashboardFor(cfg, identity, res);
}

export async function pinLoginHandler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSameOrigin(req)) {
    fail(res, 403, 'cross_origin', 'طلب من مصدر غير مسموح.');
    return;
  }
  if ((req.method ?? '').toUpperCase() !== 'POST') {
    fail(res, 405, 'method_not_allowed', 'طريقة الطلب مش مدعومة.');
    return;
  }
  const body = parseBody(req);
  if (!body) {
    fail(res, 400, 'malformed_body', 'بيانات الطلب مش سليمة.');
    return;
  }
  // Email + PIN is the ONLY PIN path. A coupon code in the body
  // (code/promoCode/identifier) is ignored entirely — it can never
  // substitute for the agreed partner email.
  const email = canonicalizeEmail(str(body.email ?? body.partnerEmail, 200));
  const pin = str(body.pin ?? body.accessCode, 20);
  // Dual rate limit BEFORE credential work: identity AND IP
  // buckets both 5/15min (ipLimit pinned), so rotating the
  // email/code half cannot buy extra PIN guesses from one IP.
  if (
    !(await enforceRateLimit(req, res, {
      bucket: 'partner-pin-login',
      limit: 5,
      windowSec: 15 * 60,
      ipLimit: 5,
      identity: email || 'unknown',
      messageAr: 'محاولات دخول كتير — استنى 15 دقيقة وحاول تاني.',
    }))
  ) {
    return;
  }
  // Turnstile: the action union in turnstile.ts has no partner
  // action yet (that file is outside this module); 'admin_login'
  // is the existing credential-form action, the same reuse
  // admin-change-password already makes. Coordinator/frontend
  // must mint the widget token with action 'admin_login' — or add
  // a 'partner_login' action to turnstile.ts and switch this call.
  if (!(await enforceTurnstile(req, res, body, 'partner_pin_login'))) return;

  const generic401 = (): void =>
    fail(res, 401, 'invalid_partner_credentials', 'بيانات دخول الشريك مش صحيحة.');
  if (!email || !/^\d{4,12}$/.test(pin)) {
    generic401();
    return;
  }
  const cfg = getAdminSupabase();
  if (!cfg) {
    res.status(503).json(envNotConfiguredBody());
    return;
  }
  // Candidate coupons: every coupon of that partner email
  // (case-insensitive; canonical compare in code so Gmail
  // dot/plus variants of the partner still match).
  const select =
    'code,partner_name,partner_email,partner_access_code_hash,is_active';
  const query = `admin_promo_codes?partner_email=ilike.${encodeURIComponent(email.replace(/([%_\\])/g, '\\$1'))}&select=${select}&limit=50`;
  const read = await supabaseRest(cfg, query, {}, 8000);
  if (!read.ok) {
    // Pre-SQL (partner columns absent) reads as a generic failure
    // to the caller; the schema state is an admin concern.
    generic401();
    return;
  }
  const rows = (
    Array.isArray(read.data) ? read.data : []
  ) as Record<string, unknown>[];
  const candidates = rows.filter((row) => {
    // Only an explicitly active coupon's PIN may log in
    // (null/missing is_active is not active).
    if (row.is_active !== true) return false;
    return canonicalizeEmail(str(row.partner_email, 200)) === email;
  });
  // Verify against every candidate hash (a partner may hold
  // several coupons; the PIN is per-coupon). No early exit on the
  // first mismatch keeps timing uniform-ish across candidates.
  let matched: Record<string, unknown> | null = null;
  if (candidates.length === 0) verifyPartnerPinDummy(pin);
  for (const row of candidates) {
    if (verifyPartnerPin(pin, row.partner_access_code_hash)) matched = row;
  }
  if (!matched) {
    generic401();
    return;
  }
  const partnerEmail = canonicalizeEmail(str(matched.partner_email, 200));
  const minted = mintPartnerSessionToken({
    email: partnerEmail,
    code: '',
  });
  if (!minted) {
    fail(res, 503, 'partner_session_unconfigured', 'تسجيل دخول الشريك مش مهيأ على السيرفر.');
    return;
  }
  res.setHeader('Set-Cookie', partnerSessionCookieHeader(req, minted.token));
  res.status(200).json({
    ok: true,
    partner: {
      name: str(matched.partner_name, 120),
      email: partnerEmail,
    },
    expiresAt: minted.expiresAt,
  });
}

export async function partnerLogoutHandler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSameOrigin(req)) {
    fail(res, 403, 'cross_origin', 'طلب من مصدر غير مسموح.');
    return;
  }
  if ((req.method ?? '').toUpperCase() !== 'POST') {
    fail(res, 405, 'method_not_allowed', 'طريقة الطلب مش مدعومة.');
    return;
  }
  res.setHeader('Set-Cookie', partnerSessionClearCookieHeader(req));
  res.status(200).json({ ok: true });
}

export default dashboardHandler;
