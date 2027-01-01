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
//      AND identity bucket, 5 per 15 min each, STRICT durable:
//      fails closed 503 when no durable store answers) + scrypt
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
import { bindingFor, isHardAnomaly } from '../session-binding.ts';
import {
  bumpPartnerSessionVersion, logSecurityEvent, noteKnownDevice,
  readPartnerSessionVersion,
} from '../security-state.ts';
import { createHash } from 'node:crypto';
import { checkDurableRateLimitStrict } from '../durable-rate-limit.ts';
import { trustedClientIp } from '../rate-limit.ts';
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
  email: string;
  via: 'google' | 'pin';
  claims?: { sv?: number; cc?: string; ua?: string; iat: number };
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
  if (claims && claims.email) return { email: claims.email, via: 'pin', claims };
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
  if (identity.via === 'pin' && identity.claims) {
    if (isHardAnomaly(identity.claims, bindingFor(req))) {
      await bumpPartnerSessionVersion(cfg, identity.email).catch(() => false);
      await logSecurityEvent('CRITICAL_SESSION_ANOMALY_REVOKED', 'partner', identity.email, {});
      res.setHeader('Set-Cookie', partnerSessionClearCookieHeader(req));
      fail(res, 401, 'partner_session_required', 'الجلسة اتلغت لأسباب أمان — سجّل دخول تاني.');
      return;
    }
    const liveSv = await readPartnerSessionVersion(cfg, identity.email);
    if (liveSv !== null && identity.claims.sv !== undefined && identity.claims.sv !== liveSv) {
      res.setHeader('Set-Cookie', partnerSessionClearCookieHeader(req));
      fail(res, 401, 'partner_session_required', 'الجلسة اتلغت — سجّل دخول تاني.');
      return;
    }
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
  const rawEmail = str(body.email ?? body.partnerEmail, 200).trim().toLowerCase();
  const email = canonicalizeEmail(rawEmail);
  const pin = str(body.pin ?? body.accessCode, 20);
  // Dual rate limit BEFORE credential work: identity AND IP
  // buckets both 5/15min (ipLimit pinned), so rotating the
  // email/code half cannot buy extra PIN guesses from one IP.
  // STRICT durable buckets, fail CLOSED (503) when no durable
  // store answers — per-instance memory must never be the only
  // thing between a PIN and a stuffer. IP bucket (5/15min) is
  // counted first; the identity bucket is counted only AFTER
  // Turnstile passes, so an unauthenticated attacker cannot lock
  // a partner out by spraying their email without solving it.
  const ipRate = await checkDurableRateLimitStrict(
    `partner-pin-login:ip:${trustedClientIp(req)}`, 5, 15 * 60,
  );
  res.setHeader('X-RateLimit-Limit', '5');
  if (ipRate.result.remaining >= 0) {
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, ipRate.result.remaining)));
  }
  if (ipRate.result.resetAtSec > 0) {
    res.setHeader('X-RateLimit-Reset', String(ipRate.result.resetAtSec));
  }
  if (!ipRate.ok) {
    fail(res, 503, 'rate_limit_unavailable',
      'خدمة حماية تسجيل الدخول مش متاحة دلوقتي — حاول تاني بعد شوية.');
    return;
  }
  if (!ipRate.result.allowed) {
    const retryAfterSec = Math.max(1, ipRate.result.retryAfterSec);
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({
      ok: false,
      errorCode: 'rate_limited',
      messageAr: 'محاولات دخول كتير — استنى 15 دقيقة وحاول تاني.',
      retryAfterSec,
    });
    return;
  }
  // Turnstile action partner_pin_login (frontend mints the same
  // action in PartnerDashboardPage) before any credential work.
  if (!(await enforceTurnstile(req, res, body, 'partner_pin_login'))) return;

  const idRate = await checkDurableRateLimitStrict(
    `partner-pin-login:id:${email || 'unknown'}`, 5, 15 * 60,
  );
  if (!idRate.ok) {
    fail(res, 503, 'rate_limit_unavailable',
      'خدمة حماية تسجيل الدخول مش متاحة دلوقتي — حاول تاني بعد شوية.');
    return;
  }
  if (!idRate.result.allowed) {
    const retryAfterSec = Math.max(1, idRate.result.retryAfterSec);
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({
      ok: false,
      errorCode: 'rate_limited',
      messageAr: 'محاولات دخول كتير — استنى 15 دقيقة وحاول تاني.',
      retryAfterSec,
    });
    return;
  }

  // Every credential failure pays one scrypt (dummy when there is
  // nothing real to verify) + a fixed delay, and answers the same
  // generic 401 — unknown email, malformed PIN, no PIN set, wrong
  // PIN and unreadable rows are indistinguishable. Audit line
  // carries only SHA-256 hashes of email/IP, never the PIN.
  const generic401 = async (payDummy: boolean): Promise<void> => {
    if (payDummy) verifyPartnerPinDummy(pin);
    const hash = (v: string): string =>
      createHash('sha256').update(v).digest('hex').slice(0, 16);
    console.warn(
      `[partner-pin] result=fail email_hash=${hash(email || 'unknown')} ip_hash=${hash(trustedClientIp(req))}`,
    );
    await new Promise((resolve) => setTimeout(resolve, 500));
    fail(res, 401, 'invalid_partner_credentials', 'بيانات دخول الشريك مش صحيحة.');
  };
  if (!email || !/^\d{4,12}$/.test(pin)) {
    await generic401(true);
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
  // Stored partner_email may carry Gmail dots/+tags while `email`
  // is canonicalized: query BOTH spellings, merge, then canonical-
  // compare in code. Querying only the canonical form would miss
  // a dotted stored address entirely.
  const spellings = Array.from(new Set([email, rawEmail].filter(Boolean)));
  const reads = await Promise.all(spellings.map((spelling) =>
    supabaseRest(
      cfg,
      `admin_promo_codes?partner_email=ilike.${encodeURIComponent(spelling.replace(/([%_\\])/g, '\\$1'))}&select=${select}&limit=50`,
      {}, 8000,
    ),
  ));
  const read = reads.find((r) => r.ok) ?? reads[0] ?? { ok: false, data: null };
  if (!read.ok) {
    // Pre-SQL (partner columns absent) reads as a generic failure
    // to the caller; the schema state is an admin concern.
    await generic401(true);
    return;
  }
  const seenCodes = new Set<string>();
  const rows = reads
    .flatMap((r) => (Array.isArray(r.data) ? r.data : []) as Record<string, unknown>[])
    .filter((row) => {
      const code = str(row.code, 80);
      if (!code || seenCodes.has(code)) return false;
      seenCodes.add(code);
      return true;
    });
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
    // Candidates already paid real scrypt verifies; with zero
    // candidates the dummy above paid it. Delay+audit still apply.
    await generic401(false);
    return;
  }
  const partnerEmail = canonicalizeEmail(str(matched.partner_email, 200));
  const liveSv = await readPartnerSessionVersion(cfg, partnerEmail);
  const minted = mintPartnerSessionToken({
    email: partnerEmail,
    code: '',
    ...(liveSv !== null ? { sv: liveSv } : {}),
    ...bindingFor(req),
  });
  if (!minted) {
    fail(res, 503, 'partner_session_unconfigured', 'تسجيل دخول الشريك مش مهيأ على السيرفر.');
    return;
  }
  await logSecurityEvent('PARTNER_LOGIN_SUCCESS', 'partner', partnerEmail, {});
  void noteKnownDevice(req, 'partner', partnerEmail).then(async (v) => {
    if (v === 'new') { const m = await import('../security-alert.ts');
      await m.sendSecurityAlert(req, partnerEmail, 'NEW_DEVICE_LOGIN', 'تسجيل دخول شريك من جهاز/دولة جديدة.', { principalType: 'partner', principalId: partnerEmail }); }
  }).catch(() => undefined);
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
