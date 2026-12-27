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
  verifyAdminDefensive,
} from '../admin-guard.ts';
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
  generatePartnerPin,
  hashPartnerPin,
  loadCouponByCode,
  loadCouponData,
  normalizeCommissionType,
  round2,
  sumAnalytics,
  type CouponAnalytics,
  type CouponRecord,
  type PayoutRecord,
} from '../coupon-analytics.ts';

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
  const actor = await verifyAdminDefensive(req);
  if (!actor) {
    const failure = adminAuthFailure(req);
    res.status(failure.status).json(failure.body);
    return null;
  }
  const cfg = getAdminSupabase();
  if (!cfg) {
    res.status(503).json(envNotConfiguredBody());
    return null;
  }
  return { req, actor, cfg, body };
}

function couponAnalyticsView(
  coupon: CouponRecord,
  orders: Parameters<typeof aggregateCouponAnalytics>[1],
  payouts: PayoutRecord[],
): Record<string, unknown> {
  return {
    ...coupon,
    analytics: aggregateCouponAnalytics(coupon.code, orders, payouts),
    payouts,
  };
}

async function analytics(ctx: AdminContext, res: ApiResponse): Promise<void> {
  const data = await loadCouponData(ctx.cfg);
  const coupons = data.coupons.map((coupon) =>
    couponAnalyticsView(
      coupon,
      data.ordersByCode.get(coupon.code) ?? [],
      data.payoutsByCode.get(coupon.code) ?? [],
    ),
  );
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
    partner_notes: str(body.partnerNotes ?? body.partner_notes, 1000) || null,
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
  const write = existing.coupon
    ? await supabaseRest(
        cfg,
        `admin_promo_codes?code=eq.${encodeURIComponent(code)}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify(row),
        },
        8000,
      )
    : await supabaseRest(
        cfg,
        'admin_promo_codes',
        {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify(row),
        },
        8000,
      );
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
  const code = str(body.code ?? body.promoCode ?? body.promo_code, 60)
    .toUpperCase()
    .replace(/\s+/g, '');
  const amount = round2(numOrNull(body.amount) ?? 0);
  if (!CODE_RE.test(code) || amount <= 0) {
    fail(res, 400, 'validation_failed', 'الكود ومبلغ الصرف (أكبر من صفر) مطلوبين.');
    return;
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
        notes: str(body.notes, 1000) || null,
        paid_at: paidAt,
        created_by: actor,
        ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
      }),
    },
    8000,
  );
  let insertResult = insert;
  if (!insertResult.ok && idempotencyKey && JSON.stringify(insertResult.data ?? '').includes('idempotency_key') && !JSON.stringify(insertResult.data ?? '').includes('23505')) {
    // Pre-SQL column absent: retry without it (reference pre-check
    // above still guards the common retry).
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
          reference: reference || null,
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
  res.status(200).json({
    ok: true,
    payout: {
      id: str(inserted.id, 60) || null,
      promoCode: code,
      amount,
      method,
      reference: str(body.reference, 160),
      paidAt,
    },
    analytics: after,
    auditLogged,
  });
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
  else fail(res, 400, 'unknown_action', 'الإجراء المطلوب مش معروف.');
}
