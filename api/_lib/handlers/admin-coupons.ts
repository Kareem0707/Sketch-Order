// Sketch Order — admin affiliate coupons (Module 3, 2026-12-23).
//
// Routes (coordinator wires in api/router.ts):
//   POST /api/admin/coupons  { action:'analytics' }
//     -> { ok, schemaReady, complete, totals, coupons:[{...coupon,
//          analytics, payouts:[...] }] }
//   GET  /api/admin/coupons  -> same as analytics
//   POST /api/admin/coupons  { action:'upsert', code, discountPct,
//          maxUses?, expiresAt?, isActive?, partnerName?,
//          partnerEmail?, partnerPhone?, partnerNotes?,
//          commissionType?, commissionValue?,
//          generatePin?:boolean, rotatePin?:boolean, clearPin?:boolean }
//     -> { ok, coupon, generatedPin? }  (PIN plaintext ONCE, only
//        when generated/rotated; the scrypt hash never leaves)
//   POST /api/admin/coupons  { action:'payout', code, amount,
//          method?, reference?, notes?, paidAt? }
//     -> { ok, payout, analytics, auditLogged }
// Named exports analyticsHandler/upsertHandler/payoutHandler are
// the same operations for split-route wiring if preferred.
//
// AUTH: HttpOnly sketch_admin_session cookie ONLY, via
// admin-guard verifyAdminDefensive (same lock as admin/settings,
// admin/orders, admin/data). Same-origin required.
// TURNSTILE: existing admin MUTATIONS (settings, orders,
// kill-switch, data gateway) do NOT require Turnstile — only
// admin login + change-password do — so these mutations follow
// the mutation pattern and require none. Stated, not assumed.
// used_count is server-owned (atomic claim in orders/submit) and
// is never written here. partner_access_code_hash is write-only
// from this endpoint: accepted input is generate/rotate/clear
// flags, never a client-supplied PIN or hash.
import {
  envNotConfiguredBody,
  getAdminSupabase,
  isSameOrigin,
  supabaseStorageUploadDetailed,
  parseBody,
  str,
  supabaseRest,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import {
  adminAuthFailure,
  logAdminAudit,
  verifyAdminWithClaims,
} from '../admin-guard.ts';
import { checkStepUpFreshness, consumeStepUpToken, payloadHash, stepUpRequiredBody } from '../step-up.ts';
import { checkDeviceProof } from '../device-proof.ts';
import { header, env } from '../server.ts';
import {
  bumpPartnerSessionVersion, readUserSecurityState, upsertUserSecurityState,
} from '../security-state.ts';
import { maskDestination, sendSecurityAlert } from '../security-alert.ts';
import type { AdminSessionClaims } from '../admin-session.ts';
import { canonicalizeEmail } from '../../../config/referral.ts';
import {
  adminNotificationEmail,
  ownerCopyEmail,
  sendNotificationEmail,
} from '../email.ts';
import { getSiteUrl } from '../siteUrl.ts';
import { normalizePhoneEg } from '../normalize.ts';
import {
  aggregateCouponAnalytics,
  commissionValidationError,
  encodePartnerPayoutDetails,
  generatePartnerPin,
  hashPartnerPin,
  loadCouponByCode,
  loadCouponData,
  normalizeCommissionType,
  round2,
  signPayoutReferenceImages,
  sumAnalytics,
  type CouponAnalytics,
  type CouponRecord,
  type PayoutRecord,
} from '../coupon-analytics.ts';
import {
  MAX_RECEIPT_BYTES,
  decodeBase64Upload,
  sniffReceiptType,
  uuidObjectPath,
} from '../upload-validation.ts';

const CODE_RE = /^[A-Z0-9][A-Z0-9_-]{1,58}[A-Z0-9]$|^[A-Z0-9]{2,60}$/;
const PAYOUT_METHODS = new Set([
  'instapay',
  'vodafone_cash',
  'cash',
  'bank_transfer',
  'other',
]);

const fail = (
  res: ApiResponse,
  status: number,
  errorCode: string,
  messageAr: string,
  extra: Record<string, unknown> = {},
): void => {
  res.status(status).json({ ok: false, errorCode, messageAr, ...extra });
};

const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

interface AdminContext {
  req: ApiRequest;
  actor: string;
  claims: AdminSessionClaims;
  cfg: SupabaseConfig;
  body: Record<string, unknown>;
}

/** Same-origin + admin cookie + service config, or answers + null. */
async function adminContext(
  req: ApiRequest,
  res: ApiResponse,
  body: Record<string, unknown>,
): Promise<AdminContext | null> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSameOrigin(req)) {
    fail(res, 403, 'cross_origin', 'طلب من مصدر غير مسموح.');
    return null;
  }
  const verified = await verifyAdminWithClaims(req);
  const actor = verified?.email;
  if (!verified || !actor) {
    const failure = adminAuthFailure(req);
    res.status(failure.status).json(failure.body);
    return null;
  }
  const cfg = getAdminSupabase();
  if (!cfg) {
    res.status(503).json(envNotConfiguredBody());
    return null;
  }
  return { req, actor, claims: verified.claims, cfg, body };
}

async function requireStepUp(ctx: AdminContext, res: ApiResponse, action: 'PAYOUT_DESTINATION_UPDATE'|'PAYOUT_WITHDRAWAL_REQUEST', payload: unknown): Promise<boolean> {
  // Device proof (Part 3): enforced only when DEVICE_PROOF_REQUIRED
  // and a device is bound; stolen-cookie replay then 401s here.
  const proof = await checkDeviceProof(ctx.req, 'admin', ctx.actor,
    action === 'PAYOUT_WITHDRAWAL_REQUEST' ? '/api/admin/coupons/payout' : '/api/admin/coupons/upsert', ctx.body);
  if (!proof.ok) {
    res.status(proof.status).json({ ok: false, errorCode: 'device_proof_mismatch', code: proof.code,
      messageAr: 'إثبات الجهاز غير صالح — سجّل دخول من جهازك المعروف.' });
    return false;
  }
  // OTP step-up token, when presented, must consume atomically and
  // match action+payload+session; a bad token never falls through.
  const presented = header(ctx.req, 'x-step-up-token').trim();
  if (presented) {
    const verdict = await consumeStepUpToken({
      rawToken: presented, principalType: 'admin', principalId: ctx.actor,
      sessionBinding: `admin:${ctx.claims.session_version}:${ctx.claims.iat}`,
      action, payload,
    });
    if (verdict === 'ok') return true;
    if (verdict === 'rejected') {
      res.status(403).json(stepUpRequiredBody(action, payload));
      return false;
    }
    // 'absent' (pre-SQL): fall through to freshness gate below.
  }
  // Once the OTP UI ships, STEP_UP_OTP_REQUIRED=true makes the
  // token mandatory (no header-omission fallback).
  if ((env().STEP_UP_OTP_REQUIRED || '').trim().toLowerCase() === 'true') {
    res.status(403).json(stepUpRequiredBody(action, payload));
    return false;
  }
  const verdict = checkStepUpFreshness(ctx.claims);
  if (verdict.ok) return true;
  void sendSecurityAlert(ctx.req, ctx.actor, 'STEP_UP_REJECTED', `اترفض إجراء حساس ${action} من غير تسجيل دخول أدمن حديث.`, { action, reason: verdict.reason, payloadHash: payloadHash(action, payload) });
  res.status(403).json(stepUpRequiredBody(action, payload));
  return false;
}

async function couponAnalyticsView(
  cfg: SupabaseConfig,
  coupon: CouponRecord,
  orders: Parameters<typeof aggregateCouponAnalytics>[1],
  payouts: PayoutRecord[],
): Promise<Record<string, unknown>> {
  return {
    ...coupon,
    analytics: aggregateCouponAnalytics(coupon.code, orders, payouts),
    // Root-cause fix: admin detail previously received totals but
    // no orders array, so M10 showed commission due with 0 orders.
    orders: orders.map((o) => ({
      ref: o.displayId,
      plan: o.selectedPlan,
      planName: o.planName,
      amountBefore: o.gross,
      discountAmount: o.discount,
      paidAmount: o.net,
      commission: o.commission,
      platformNet: round2(o.net - o.commission),
      status: o.status,
      createdAt: o.createdAt,
    })),
    payouts: await signPayoutReferenceImages(cfg, payouts),
  };
}

async function analytics(ctx: AdminContext, res: ApiResponse): Promise<void> {
  const data = await loadCouponData(ctx.cfg);
  const coupons = await Promise.all(data.coupons.map((coupon) =>
    couponAnalyticsView(
      ctx.cfg,
      coupon,
      data.ordersByCode.get(coupon.code) ?? [],
      data.payoutsByCode.get(coupon.code) ?? [],
    ),
  ));
  const totals = sumAnalytics(
    coupons.map((c) => c.analytics as CouponAnalytics),
  );
  res.status(200).json({
    ok: true,
    schemaReady: data.schemaReady,
    complete: data.complete,
    totals,
    coupons,
    ...(data.schemaReady
      ? {}
      : {
          warningAr:
            'أعمدة الشركاء/العمولات لسه مش في قاعدة البيانات — شغّل supabase/affiliate-coupons-system.sql. الأرقام المعروضة من الأعمدة القديمة بس.',
        }),
  });
}

async function upsert(ctx: AdminContext, res: ApiResponse): Promise<void> {
  const { body, cfg, actor } = ctx;
  const code = str(body.code, 60).toUpperCase().replace(/\s+/g, '');
  if (!CODE_RE.test(code)) {
    fail(res, 400, 'validation_failed', 'كود الخصم لازم يكون حروف/أرقام إنجليزية (2-60).');
    return;
  }
  const discountPct = numOrNull(body.discountPct ?? body.discount_pct);
  if (discountPct === null || discountPct < 0 || discountPct > 100) {
    fail(res, 400, 'validation_failed', 'نسبة خصم العميل لازم تكون بين 0 و100.');
    return;
  }
  const commissionType =
    normalizeCommissionType(body.commissionType ?? body.commission_type) ?? 'none';
  const commissionValue = round2(
    numOrNull(body.commissionValue ?? body.commission_value) ?? 0,
  );
  const commissionError = commissionValidationError(commissionType, commissionValue);
  if (commissionError) {
    fail(res, 400, 'validation_failed', commissionError);
    return;
  }
  const partnerEmailRaw = str(body.partnerEmail ?? body.partner_email, 200);
  const partnerEmail = partnerEmailRaw ? canonicalizeEmail(partnerEmailRaw) : '';
  if (partnerEmailRaw && !partnerEmail) {
    fail(res, 400, 'validation_failed', 'إيميل الشريك مش سليم.');
    return;
  }
  const partnerPhoneRaw = str(body.partnerPhone ?? body.partner_phone, 40);
  const partnerPhone = partnerPhoneRaw ? normalizePhoneEg(partnerPhoneRaw) : '';
  if (partnerPhoneRaw && !partnerPhone) {
    fail(res, 400, 'validation_failed', 'رقم موبايل الشريك مش سليم.');
    return;
  }
  const partnerPayoutMethodRaw = str(body.partnerPayoutMethod ?? body.partner_payout_method, 40).toLowerCase();
  const partnerPayoutMethod = ['instapay', 'vodafone_cash'].includes(partnerPayoutMethodRaw)
    ? partnerPayoutMethodRaw
    : '';
  if (partnerPayoutMethodRaw && !partnerPayoutMethod) {
    fail(res, 400, 'validation_failed', 'طريقة تحويل عمولة الشريك لازم تكون InstaPay أو Vodafone Cash.');
    return;
  }
  const partnerPayoutNumberRaw = str(body.partnerPayoutNumber ?? body.partner_payout_number, 40);
  const partnerPayoutNumber = partnerPayoutNumberRaw ? normalizePhoneEg(partnerPayoutNumberRaw) : '';
  if (partnerPayoutNumberRaw && !partnerPayoutNumber) {
    fail(res, 400, 'validation_failed', 'رقم تحويل عمولة الشريك مش سليم.');
    return;
  }
  if ((partnerPayoutMethod && !partnerPayoutNumber) || (!partnerPayoutMethod && partnerPayoutNumber)) {
    fail(res, 400, 'validation_failed', 'اكتب طريقة تحويل العمولة ورقمها مع بعض.');
    return;
  }
  const maxUsesRaw = numOrNull(body.maxUses ?? body.max_uses);
  const maxUses =
    maxUsesRaw === null ? null : Math.max(0, Math.floor(maxUsesRaw));
  const expiresAtRaw = str(body.expiresAt ?? body.expires_at, 60);
  const expiresAt = expiresAtRaw
    ? Number.isNaN(Date.parse(expiresAtRaw))
      ? undefined
      : new Date(expiresAtRaw).toISOString()
    : null;
  if (expiresAt === undefined) {
    fail(res, 400, 'validation_failed', 'تاريخ انتهاء الكود مش سليم.');
    return;
  }
  const generatePin =
    body.generatePin === true || body.rotatePin === true;
  const clearPin = body.clearPin === true && !generatePin;
  // Kareem 2026-12-27: a partner PIN is issued only to the agreed
  // partner email (shown once to admin + emailed to partner and
  // admin/owner) — never as a code-only secret with no recipient.
  if (generatePin && !partnerEmail) {
    fail(res, 400, 'partner_email_required', 'اكتب إيميل الشريك المتفق عليه الأول — الرقم السري بيتبعت له بالإيميل ومش بيتولد من غير إيميل.');
    return;
  }
  const generatedPin = generatePin ? generatePartnerPin() : null;

  const row: Record<string, unknown> = {
    code,
    discount_pct: discountPct,
    max_uses: maxUses,
    expires_at: expiresAt,
    is_active: body.isActive !== false && body.is_active !== false,
    partner_name: str(body.partnerName ?? body.partner_name, 120) || null,
    partner_email: partnerEmail || null,
    partner_phone: partnerPhone || null,
    partner_payout_method: partnerPayoutMethod || null,
    partner_payout_number: partnerPayoutNumber || null,
    partner_notes: encodePartnerPayoutDetails(
      partnerPayoutMethod,
      partnerPayoutNumber,
      str(body.partnerNotes ?? body.partner_notes, 1000),
    ) || null,
    commission_type: commissionType,
    commission_value: commissionType === 'none' ? 0 : commissionValue,
    ...(generatedPin
      ? { partner_access_code_hash: hashPartnerPin(generatedPin) }
      : clearPin
        ? { partner_access_code_hash: null }
        : {}),
  };

  const existing = await loadCouponByCode(cfg, code);
  if (!existing.schemaReady) {
    fail(
      res, 503, 'schema_not_ready',
      'أعمدة الشركاء لسه مش في قاعدة البيانات — شغّل supabase/affiliate-coupons-system.sql الأول.',
    );
    return;
  }
  // STEP1 reassignment: a code with history (uses/orders/payouts)
  // can never move to a different partner — analytics are keyed by
  // code, so reassignment would transfer the old partner's history
  // and remaining commission. Create a NEW code for the new partner.
  if (existing.coupon) {
    const prevEmail = canonicalizeEmail(existing.coupon.partnerEmail);
    const prevPhone = existing.coupon.partnerPhone
      ? normalizePhoneEg(existing.coupon.partnerPhone)
      : '';
    const partnerChanged =
      (prevEmail && partnerEmail && prevEmail !== partnerEmail) ||
      (prevPhone && partnerPhone && prevPhone !== partnerPhone) ||
      (Boolean(prevEmail) !== Boolean(partnerEmail) && existing.coupon.usedCount > 0);
    if (partnerChanged && existing.coupon.usedCount > 0) {
      fail(
        res, 409, 'partner_reassignment_blocked',
        'الكود ده له استخدامات/تاريخ مع شريك تاني — ما ينفعش يتنقل لشريك جديد. اعمل كود جديد للشريك الجديد وسيب القديم بتاريخه.',
        { usedCount: existing.coupon.usedCount },
      );
      return;
    }
  }
  const destinationChanged = Boolean(existing.coupon) && (
    (existing.coupon?.partnerPayoutMethod || '') !== partnerPayoutMethod ||
    (existing.coupon?.partnerPayoutNumber || '') !== partnerPayoutNumber);
  if ((destinationChanged || generatePin || clearPin) &&
      !(await requireStepUp(ctx, res, 'PAYOUT_DESTINATION_UPDATE', { code, partnerPayoutMethod, partnerPayoutNumber, generatePin, clearPin }))) return;
  const writeRow = async (payload: Record<string, unknown>) => existing.coupon
    ? supabaseRest(
        cfg,
        `admin_promo_codes?code=eq.${encodeURIComponent(code)}`,
        { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(payload) },
        8000,
      )
    : supabaseRest(
        cfg,
        'admin_promo_codes',
        { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(payload) },
        8000,
      );
  let write = await writeRow(row);
  if (!write.ok && JSON.stringify(write.data ?? '').includes('partner_payout_')) {
    const { partner_payout_method: _m, partner_payout_number: _n, ...fallbackRow } = row;
    write = await writeRow(fallbackRow);
  }
  if (!write.ok) {
    const data =
      write.data && typeof write.data === 'object'
        ? (write.data as Record<string, unknown>)
        : {};
    fail(res, 502, 'coupon_save_failed', 'حفظ الكوبون فشل — حاول تاني.', {
      dbCode: str(data.code, 40) || `http_${write.status}`,
    });
    return;
  }
  const saved = await loadCouponByCode(cfg, code);
  const auditLogged = await logAdminAudit(
    ctx.req,
    actor,
    generatedPin ? 'COUPON_PIN_ROTATED' : 'COUPON_UPSERTED',
    'admin_promo_codes',
    code,
    generatedPin
      ? `توليد/تدوير PIN شريك للكوبون ${code}`
      : `حفظ كوبون شريك ${code}`,
    {
      code,
      discountPct,
      commissionType,
      commissionValue: row.commission_value,
      hasPartner: Boolean(partnerEmail),
      pinGenerated: Boolean(generatedPin),
      pinCleared: clearPin,
      created: !existing.coupon,
    },
  );
  if (destinationChanged && partnerEmail) {
    const holdHours = Math.max(0, Number(env().PAYOUT_CHANGE_HOLD_HOURS ?? 24) || 24);
    await upsertUserSecurityState(partnerEmail, {
      payout_hold_until: new Date(Date.now() + holdHours * 3600 * 1000).toISOString(),
      payout_frozen_reason: 'PAYOUT_DESTINATION_CHANGED',
    }).catch(() => false);
  }
  if ((generatedPin || clearPin) && partnerEmail) {
    await bumpPartnerSessionVersion(cfg, partnerEmail).catch(() => false);
    await sendSecurityAlert(ctx.req, actor, 'PARTNER_PIN_ROTATED',
      `اتغيّر PIN شريك كوبون ${code} واتلغت جلساته القديمة.`,
      { code, principalType: 'partner', principalId: partnerEmail });
  }
  if (destinationChanged) {
    await sendSecurityAlert(ctx.req, actor, 'PAYOUT_DESTINATION_CHANGED',
      `اتغيّرت وجهة تحويل عمولة كوبون ${code} إلى ${partnerPayoutMethod || 'بدون'} ${maskDestination(partnerPayoutNumber)}.`,
      { code, method: partnerPayoutMethod, destinationMasked: maskDestination(partnerPayoutNumber) });
  }
  // PIN delivery (Kareem 2026-12-27): email the plaintext PIN to
  // the partner AND to admin/owner; report actual delivery, never
  // assume it. Email failure does not undo the saved coupon — the
  // admin still sees the PIN once in this response and can rotate.
  let pinEmail: Record<string, unknown> | null = null;
  if (generatedPin) {
    const partnerUrl = getSiteUrl('/partner');
    const partnerName = str(body.partnerName ?? body.partner_name, 120);
    const esc = (v: string): string =>
      v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const sendPin = (to: string, copyToOwner: boolean, forAdmin: boolean) =>
      sendNotificationEmail({
        to,
        copyToOwner,
        subject: forAdmin
          ? `Sketch Order — الرقم السري لشريك كوبون ${code}`
          : 'Sketch Order — رقم دخولك السري للوحة الشريك',
        html: `<div dir="rtl" style="font-family:sans-serif;line-height:1.9"><h2>لوحة الشريك — Sketch Order</h2><p>${forAdmin ? `اتولد رقم سري جديد لشريك كوبون <b>${esc(code)}</b>${partnerName ? ` (${esc(partnerName)})` : ''} واتبعث له على إيميله المتفق عليه.` : `أهلاً${partnerName ? ` ${esc(partnerName)}` : ''}، ده رقم دخولك السري للوحة الشريك الخاصة بكوبون <b>${esc(code)}</b>.`}</p><p style="font-size:28px;font-weight:900;letter-spacing:4px" dir="ltr">${esc(generatedPin)}</p><p>الدخول من: <a href="${esc(partnerUrl)}">${esc(partnerUrl)}</a> — بالإيميل المتفق عليه مع الرقم السري، أو بنفس الإيميل عبر Google. اللوحة بتعرض تحليل مبيعات كوبونك وأرباحك منه بس. ما تشاركش الرقم ده مع حد.</p></div>`,
        text: `لوحة الشريك Sketch Order — كوبون ${code}\nالرقم السري: ${generatedPin}\nالدخول: ${partnerUrl} بالإيميل المتفق عليه مع الرقم السري، أو بنفس الإيميل عبر Google. اللوحة بتعرض تحليل مبيعات كوبونك وأرباحك منه بس.`,
        emailJsParams: {
          owner_name: 'Sketch Order',
          store_name: 'لوحة الشريك',
          order_id: code,
          customer_name: partnerName || 'شريك Sketch Order',
          customer_email: partnerEmail,
          message: `الرقم السري لدخول لوحة الشريك (كوبون ${code}): ${generatedPin} — الدخول من ${partnerUrl} بالإيميل المتفق عليه.`,
          items: `الكوبون: ${code}\nالرقم السري: ${generatedPin}\nلينك لوحة الشريك: ${partnerUrl}`,
          order_link: partnerUrl,
          portal_link: partnerUrl,
          reply_to: adminNotificationEmail(),
        },
      }).catch(() => null);
    const partnerResult = await sendPin(partnerEmail, false, false);
    const adminTo = adminNotificationEmail();
    const adminResult =
      adminTo.toLowerCase() === partnerEmail
        ? partnerResult
        : await sendPin(adminTo, true, true);
    pinEmail = {
      partnerDelivered: Boolean(partnerResult?.ok),
      adminDelivered: Boolean(adminResult?.ok),
      ownerCopyDelivered: Boolean(adminResult?.ownerCopyDelivered),
      ownerCopyConfigured: Boolean(ownerCopyEmail()),
    };
  }
  res.status(200).json({
    ok: true,
    coupon: saved.coupon,
    created: !existing.coupon,
    auditLogged,
    // Plaintext PIN exactly once, only when just generated. The
    // hash is never serialized anywhere in this response.
    ...(generatedPin ? { generatedPin, pinEmail } : {}),
  });
}

async function payout(ctx: AdminContext, res: ApiResponse): Promise<void> {
  const { body, cfg, actor } = ctx;
  if (!(await requireStepUp(ctx, res, 'PAYOUT_WITHDRAWAL_REQUEST', { code: str(body.code ?? body.promoCode, 60), amount: body.amount }))) return;
  const code = str(body.code ?? body.promoCode ?? body.promo_code, 60)
    .toUpperCase()
    .replace(/\s+/g, '');
  const amount = round2(numOrNull(body.amount) ?? 0);
  if (!CODE_RE.test(code) || amount <= 0) {
    fail(res, 400, 'validation_failed', 'الكود ومبلغ الصرف (أكبر من صفر) مطلوبين.');
    return;
  }
  const couponForHold = await loadCouponByCode(cfg, code).catch(() => null);
  const partnerEmailForHold = couponForHold?.coupon?.partnerEmail ?? '';
  if (partnerEmailForHold) {
    const state = await readUserSecurityState(partnerEmailForHold);
    if (state?.locked) {
      fail(res, 423, 'account_locked', 'حساب الشريك مجمّد أمنيًا — الصرف موقوف.');
      return;
    }
    if (state && state.payoutHoldUntilMs > Date.now()) {
      fail(res, 423, 'payout_hold',
        'الصرف موقوف مؤقتًا بعد تغيير وجهة التحويل (فترة حماية).',
        { holdUntil: new Date(state.payoutHoldUntilMs).toISOString() });
      return;
    }
  }
  const methodRaw = str(body.method, 40).toLowerCase() || 'other';
  const method = PAYOUT_METHODS.has(methodRaw) ? methodRaw : 'other';
  const paidAtRaw = str(body.paidAt ?? body.paid_at, 60);
  const paidAt = paidAtRaw
    ? Number.isNaN(Date.parse(paidAtRaw))
      ? undefined
      : new Date(paidAtRaw).toISOString()
    : new Date().toISOString();
  if (paidAt === undefined) {
    fail(res, 400, 'validation_failed', 'تاريخ الصرف مش سليم.');
    return;
  }

  // STEP1 payout idempotency: client key wins; else a reference
  // derives a deterministic key so a retried payout with the same
  // transfer reference can never double-pay. (UI should send
  // idempotencyKey per payout attempt.)
  const reference = str(body.reference, 160);
  const referenceImagePath = str(body.referenceImagePath ?? body.reference_image_path, 300);
  if (referenceImagePath && !/^partner-payouts\/[A-Z0-9_-]+\/[a-f0-9-]{36}\.(jpg|png|webp)$/i.test(referenceImagePath)) {
    fail(res, 400, 'validation_failed', 'صورة مرجع التحويل مش سليمة — ارفعها تاني.');
    return;
  }
  const idempotencyKey =
    str(body.idempotencyKey ?? body.idempotency_key, 160) ||
    (reference ? `ref:${code}:${reference}` : '');
  const data = await loadCouponData(cfg);
  if (!data.schemaReady) {
    fail(
      res, 503, 'schema_not_ready',
      'جدول الصرف لسه مش في قاعدة البيانات — شغّل supabase/affiliate-coupons-system.sql الأول.',
    );
    return;
  }
  if (idempotencyKey) {
    const dup = await supabaseRest(
      cfg,
      `promo_coupon_payouts?idempotency_key=eq.${encodeURIComponent(idempotencyKey)}&select=id,promo_code,amount,method,reference,paid_at&limit=1`,
      {},
      8000,
    ).catch(() => null);
    const dupRow = dup?.ok && Array.isArray(dup.data) && dup.data.length
      ? (dup.data[0] as Record<string, unknown>)
      : null;
    // Reference-derived fallback pre-SQL: same code+reference already paid.
    const refDup = !dupRow && reference
      ? (data.payoutsByCode.get(code) ?? []).find((x) => x.reference === reference)
      : null;
    const existingPayout = dupRow
      ? {
          id: str(dupRow.id, 60) || null,
          promoCode: str(dupRow.promo_code, 60),
          amount: Number(dupRow.amount) || 0,
          method: str(dupRow.method, 40),
          reference: str(dupRow.reference, 160),
          paidAt: str(dupRow.paid_at, 60),
        }
      : refDup
        ? { id: refDup.id, promoCode: code, amount: refDup.amount, method: refDup.method, reference: refDup.reference, paidAt: refDup.paidAt }
        : null;
    if (existingPayout) {
      const analytics = aggregateCouponAnalytics(
        code,
        data.ordersByCode.get(code) ?? [],
        data.payoutsByCode.get(code) ?? [],
      );
      res.status(200).json({ ok: true, duplicate: true, payout: existingPayout, analytics });
      return;
    }
  }
  const coupon = data.coupons.find((c) => c.code === code);
  if (!coupon) {
    fail(res, 404, 'coupon_not_found', 'الكوبون ده مش موجود.');
    return;
  }
  const before = aggregateCouponAnalytics(
    code,
    data.ordersByCode.get(code) ?? [],
    data.payoutsByCode.get(code) ?? [],
  );
  // Overpay prevention (server-side, authoritative): a payout may
  // never exceed earned - already paid for THIS coupon.
  if (amount > before.remaining) {
    fail(
      res, 409, 'payout_exceeds_remaining',
      `مبلغ الصرف أكبر من المتبقي المستحق (${before.remaining} ج.م).`,
      { analytics: before },
    );
    return;
  }
  const insert = await supabaseRest(
    cfg,
    'promo_coupon_payouts',
    {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        promo_code: code,
        partner_email: coupon.partnerEmail || null,
        partner_name: coupon.partnerName || null,
        amount,
        method,
        reference: reference || null,
        reference_image_path: referenceImagePath || null,
        notes: str(body.notes, 1000) || null,
        paid_at: paidAt,
        created_by: actor,
        ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
      }),
    },
    8000,
  );
  let insertResult = insert;
  if (!insertResult.ok && (JSON.stringify(insertResult.data ?? '').includes('idempotency_key') || JSON.stringify(insertResult.data ?? '').includes('reference_image_path')) && !JSON.stringify(insertResult.data ?? '').includes('23505')) {
    // Pre-SQL column absent: retry without optional columns. The
    // image path is preserved in reference until the column lands.
    insertResult = await supabaseRest(
      cfg,
      'promo_coupon_payouts',
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          promo_code: code,
          partner_email: coupon.partnerEmail || null,
          partner_name: coupon.partnerName || null,
          amount, method,
          reference: reference || referenceImagePath || null,
          notes: str(body.notes, 1000) || null,
          paid_at: paidAt,
          created_by: actor,
        }),
      },
      8000,
    );
  }
  const inserted =
    insertResult.ok && Array.isArray(insertResult.data) && insertResult.data.length
      ? (insertResult.data[0] as Record<string, unknown>)
      : null;
  if (!insertResult.ok && idempotencyKey && JSON.stringify(insertResult.data ?? '').includes('23505')) {
    // Concurrent duplicate won the unique key: return theirs.
    const dup = await supabaseRest(
      cfg,
      `promo_coupon_payouts?idempotency_key=eq.${encodeURIComponent(idempotencyKey)}&select=id,promo_code,amount,method,reference,paid_at&limit=1`,
      {}, 8000,
    ).catch(() => null);
    const dupRow = dup?.ok && Array.isArray(dup.data) && dup.data.length
      ? (dup.data[0] as Record<string, unknown>) : null;
    if (dupRow) {
      const afterData = await loadCouponData(cfg);
      res.status(200).json({
        ok: true, duplicate: true,
        payout: { id: str(dupRow.id, 60) || null, promoCode: code, amount: Number(dupRow.amount) || 0, method: str(dupRow.method, 40), reference: str(dupRow.reference, 160), paidAt: str(dupRow.paid_at, 60) },
        analytics: aggregateCouponAnalytics(code, afterData.ordersByCode.get(code) ?? [], afterData.payoutsByCode.get(code) ?? []),
      });
      return;
    }
  }
  if (!insertResult.ok || !inserted) {
    const errData =
      insertResult.data && typeof insertResult.data === 'object'
        ? (insertResult.data as Record<string, unknown>)
        : {};
    fail(res, 502, 'payout_save_failed', 'تسجيل الصرف فشل — حاول تاني.', {
      dbCode: str(errData.code, 40) || `http_${insertResult.status}`,
    });
    return;
  }
  // Concurrent-payout guard: PostgREST has no transaction here, so
  // re-aggregate after the insert; if a racing payout pushed the
  // coupon over earned, roll back THIS row and answer 409.
  const afterData = await loadCouponData(cfg);
  const after = aggregateCouponAnalytics(
    code,
    afterData.ordersByCode.get(code) ?? [],
    afterData.payoutsByCode.get(code) ?? [],
  );
  if (after.overpaid > 0 && str(inserted.id, 60)) {
    await supabaseRest(
      cfg,
      `promo_coupon_payouts?id=eq.${encodeURIComponent(str(inserted.id, 60))}`,
      { method: 'DELETE', headers: { Prefer: 'return=minimal' } },
      8000,
    ).catch(() => null);
    fail(
      res, 409, 'payout_exceeds_remaining',
      'حصل صرف متزامن وعدّى المستحق — الصرف ده اتلغى، راجع المتبقي وحاول تاني.',
      { analytics: after },
    );
    return;
  }
  const auditLogged = await logAdminAudit(
    ctx.req,
    actor,
    'COUPON_PAYOUT_RECORDED',
    'promo_coupon_payouts',
    str(inserted.id, 60) || code,
    `صرف عمولة ${amount} ج.م للكوبون ${code}`,
    { code, amount, method, remainingAfter: after.remaining },
  );
  await sendSecurityAlert(ctx.req, actor, 'PAYOUT_RECORDED',
    `اتسجّل صرف عمولة ${amount} ج.م لكوبون ${code} بطريقة ${method}.`,
    { code, amount, method, remainingAfter: after.remaining });
  res.status(200).json({
    ok: true,
    payout: {
      id: str(inserted.id, 60) || null,
      promoCode: code,
      amount,
      method,
      reference,
      referenceImagePath,
      paidAt,
    },
    analytics: after,
    auditLogged,
  });
}

async function uploadPayoutReference(ctx: AdminContext, res: ApiResponse): Promise<void> {
  const code = str(ctx.body.code ?? ctx.body.couponCode, 60).toUpperCase().replace(/\s+/g, '');
  if (!CODE_RE.test(code)) {
    fail(res, 400, 'validation_failed', 'كود الكوبون مطلوب لرفع صورة مرجع التحويل.');
    return;
  }
  const decoded = decodeBase64Upload(ctx.body.dataBase64 ?? ctx.body.dataUrl, MAX_RECEIPT_BYTES);
  if (!decoded) {
    fail(res, 400, 'bad_file', 'صورة مرجع التحويل كبيرة أو بصيغة مش سليمة.');
    return;
  }
  const sniffed = sniffReceiptType(decoded.bytes);
  if (!sniffed || sniffed.mime === 'application/pdf') {
    fail(res, 400, 'bad_file_type', 'مرجع التحويل لازم يكون صورة JPG أو PNG أو WebP.');
    return;
  }
  const declared = decoded.declaredMime.replace('image/jpg', 'image/jpeg');
  if (declared && declared !== sniffed.mime) {
    fail(res, 400, 'bad_file_type', 'نوع صورة مرجع التحويل مش مطابق لمحتواها.');
    return;
  }
  const path = uuidObjectPath(`partner-payouts/${code}`, sniffed.ext);
  const uploaded = await supabaseStorageUploadDetailed(ctx.cfg, 'order-receipts', path, decoded.bytes, sniffed.mime);
  if (!uploaded.ok) {
    fail(res, 502, 'upload_failed', 'رفع صورة مرجع التحويل فشل — حاول تاني.');
    return;
  }
  res.status(200).json({ ok: true, referenceImagePath: path, mime: sniffed.mime, size: decoded.bytes.length });
}

export async function analyticsHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const ctx = await adminContext(req, res, {});
  if (ctx) await analytics(ctx, res);
}

export async function upsertHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const body = parseBody(req) ?? {};
  const ctx = await adminContext(req, res, body);
  if (ctx) await upsert(ctx, res);
}

export async function payoutHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const body = parseBody(req) ?? {};
  const ctx = await adminContext(req, res, body);
  if (ctx) await payout(ctx, res);
}

export async function uploadPayoutReferenceHandler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const body = parseBody(req) ?? {};
  const ctx = await adminContext(req, res, body);
  if (ctx) await uploadPayoutReference(ctx, res);
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'GET') {
    await analyticsHandler(req, res);
    return;
  }
  if (method !== 'POST') {
    res.setHeader('Cache-Control', 'no-store');
    fail(res, 405, 'method_not_allowed', 'طريقة الطلب مش مدعومة.');
    return;
  }
  const body = parseBody(req);
  if (!body) {
    res.setHeader('Cache-Control', 'no-store');
    fail(res, 400, 'malformed_body', 'بيانات الطلب مش سليمة.');
    return;
  }
  const ctx = await adminContext(req, res, body);
  if (!ctx) return;
  const action = str(body.action, 40).toLowerCase() || 'analytics';
  if (action === 'analytics' || action === 'list') await analytics(ctx, res);
  else if (action === 'upsert' || action === 'save') await upsert(ctx, res);
  else if (action === 'payout') await payout(ctx, res);
  else if (action === 'upload-payout-reference' || action === 'upload_payout_reference') await uploadPayoutReference(ctx, res);
  else fail(res, 400, 'unknown_action', 'الإجراء المطلوب مش معروف.');
}
