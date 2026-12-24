// Sketch Order — merchant plan upgrade submit/status (2026-12-15).
//   POST /api/plan-upgrade/submit
//     { storeSlug, paymentMethod: instapay|vodafone_cash,
//       transactionRef?, receiptDataUrl, receiptName? }
//     Authorization: Bearer <Supabase session> (or Google credential)
//     -> owner-verified against tenant_stores.owner_email; amount
//        derived server-side (published Pro - Economy = 1150 EGP
//        with the live seed); receipt -> PRIVATE order-receipts
//        bucket; row in plan_upgrade_requests (pending) for the
//        admin panel; admin notified by email (non-blocking).
//   GET /api/plan-upgrade/submit?storeSlug=<slug>
//     -> { pricing, storePlan, latest } for the owner only, so the
//        portal modal shows the real difference + pending state.
//
// A bare email in the body is NEVER trusted (verifyUser), the
// platform admin cannot submit for someone else's store, and a
// missing table/env is an honest error — never a fake success.
import {
  dbError,
  dbErrorBody,
  envNotConfiguredBody,
  esc,
  getAdminSupabase,
  isSameOrigin,
  isSchemaError,
  parseBody,
  str,
  supabaseRest,
  verifyUser,
  withTimeoutAbortable,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { normalizeSlug } from '../normalize.ts';
import { canonicalizeEmail } from '../../../config/referral.ts';
import {
  UPGRADE_SQL_HINT,
  UPGRADE_TABLE,
  isAlreadyPro,
  latestUpgradeForStore,
  loadStoreForUpgrade,
  mintUpgradeCode,
  storeUpgradeReceipt,
  upgradePricing,
  upgradeRequestView,
  validateUpgradeReceipt,
} from '../plan-upgrade.ts';
import { sendNotificationEmail } from '../email.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import { platformPaymentSettings } from '../platform-payment-settings.ts';
import { getAdminGateUrl } from '../siteUrl.ts';

// Stage 2 M2: numbers from server env only, no hardcoded fallback.
const paymentLabel = (method: string): string => {
  const s = platformPaymentSettings();
  if (method === 'instapay') return `InstaPay${s.instapayNumber ? ` — ${s.instapayNumber}` : ''}`;
  if (method === 'vodafone_cash') return `Vodafone Cash${s.vodafoneCashNumber ? ` — ${s.vodafoneCashNumber}` : ''}`;
  return method;
};

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!isSameOrigin(req)) {
      res.status(403).json({ ok: false, errorCode: 'cross_origin', messageAr: 'طلب من مصدر غير مسموح.' });
      return;
    }
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'طريقة الطلب مش مدعومة.' });
      return;
    }
    const body = req.method === 'POST' ? parseBody(req) : null;
    if (req.method === 'POST' && !body) {
      res.status(400).json({ ok: false, errorCode: 'malformed', messageAr: 'بيانات الطلب مش سليمة.' });
      return;
    }

    const user = await verifyUser(req, body);
    if (!user) {
      res.status(401).json({
        ok: false, errorCode: 'owner_login_required',
        messageAr: 'سجّل دخول بحساب جوجل صاحب المتجر عشان تطلب الترقية.',
      });
      return;
    }

    // WAVE 3 (SEC10): durable rate limit — submits carry a receipt
    // upload + admin email, status reads are cheap but bounded.
    if (
      !(await enforceRateLimit(req, res, {
        bucket: req.method === 'POST' ? 'plan-upgrade-submit' : 'plan-upgrade-status',
        limit: req.method === 'POST' ? 5 : 30,
        windowSec: req.method === 'POST' ? 600 : 60,
        identity: user.email,
      }))
    ) {
      return;
    }

    const cfg = getAdminSupabase();
    if (!cfg) {
      res.status(503).json(envNotConfiguredBody());
      return;
    }

    const rawSlug = body?.storeSlug ?? body?.subdomain ?? req.query?.storeSlug ?? req.query?.subdomain;
    const slug = normalizeSlug(str(rawSlug, 300));
    if (!slug) {
      res.status(400).json({ ok: false, errorCode: 'validation', messageAr: 'رابط المتجر مطلوب.' });
      return;
    }

    const { store } = await loadStoreForUpgrade(cfg, slug);
    if (!store) {
      res.status(404).json({ ok: false, errorCode: 'store_not_found', messageAr: 'المتجر ده مش موجود على السيرفر.' });
      return;
    }
    // Owner security: verified email must own THIS store.
    if (
      !store.ownerEmail ||
      (canonicalizeEmail(store.ownerEmail) || store.ownerEmail.toLowerCase()) !==
        (canonicalizeEmail(user.email) || user.email.toLowerCase())
    ) {
      res.status(403).json({
        ok: false, errorCode: 'not_store_owner',
        messageAr: 'طلب الترقية لازم ييجي من حساب صاحب المتجر نفسه.',
      });
      return;
    }

    const pricing = await upgradePricing(cfg);
    const { view: latest, tableMissing } = await latestUpgradeForStore(cfg, slug);

    if (req.method === 'GET') {
      res.status(200).json({
        ok: true,
        storeSlug: slug,
        storeName: store.brandName,
        storePlan: store.planTier || 'standard',
        alreadyPro: isAlreadyPro(store.planTier),
        pricing,
        latest,
        ...(tableMissing ? { warningAr: UPGRADE_SQL_HINT } : {}),
      });
      return;
    }

    // ---- POST submit ----
    if (store.status !== 'active') {
      res.status(409).json({
        ok: false, errorCode: 'store_not_active',
        messageAr: 'متجرك لسه مش مفعّل — الترقية بعد تفعيل المتجر.',
        storePlan: store.planTier,
      });
      return;
    }
    if (isAlreadyPro(store.planTier)) {
      res.status(409).json({
        ok: false, errorCode: 'already_pro',
        messageAr: 'متجرك على الباقة الاحترافية أصلاً — مفيش ترقية مطلوبة.',
        storePlan: store.planTier,
      });
      return;
    }
    if (!pricing) {
      // DB-18 fail-closed: no published economy+pro pair, no charge.
      res.status(503).json({
        ok: false, errorCode: 'pricing_unavailable',
        messageAr: 'أسعار الباقات مش منشورة حالياً — الترقية واقفة مؤقتاً، كلّم الدعم.',
        pricing: null,
      });
      return;
    }
    if (pricing.diffEgp <= 0) {
      res.status(409).json({
        ok: false, errorCode: 'pricing_invalid',
        messageAr: 'أسعار الباقات الحالية مفيهاش فرق ترقية — كلّم الدعم.',
        pricing,
      });
      return;
    }
    if (tableMissing) {
      res.status(503).json({ ok: false, errorCode: 'upgrade_table_missing', messageAr: UPGRADE_SQL_HINT });
      return;
    }
    if (latest?.status === 'pending') {
      res.status(409).json({
        ok: false, errorCode: 'upgrade_pending',
        messageAr: `في طلب ترقية ${latest.requestCode} بانتظار مراجعة الإدارة أصلاً — مش محتاج تبعت تاني.`,
        latest,
      });
      return;
    }

    const paymentRaw = str(body?.paymentMethod ?? body?.payment_method, 40).toLowerCase();
    const paymentMethod =
      paymentRaw === 'vodafone_cash' ? 'vodafone_cash'
      : paymentRaw === 'instapay' ? 'instapay'
      : null;
    if (!paymentMethod) {
      res.status(400).json({
        ok: false, errorCode: 'validation',
        messageAr: 'طريقة الدفع لازم InstaPay أو Vodafone Cash.',
        errors: { paymentMethod: 'طريقة الدفع لازم InstaPay أو Vodafone Cash.' },
      });
      return;
    }
    const receipt = validateUpgradeReceipt(body ?? {});
    if (!receipt.ok) {
      res.status(400).json({
        ok: false, errorCode: 'validation', messageAr: receipt.errorAr,
        errors: { receipt: receipt.errorAr },
      });
      return;
    }

    const requestCode = mintUpgradeCode();
    const stored = await storeUpgradeReceipt(cfg, requestCode, receipt);
    const warnings: string[] = stored.warning ? [stored.warning] : [];

    const insert = await supabaseRest(cfg, UPGRADE_TABLE, {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        request_code: requestCode,
        store_subdomain: slug,
        store_name: store.brandName,
        owner_email: store.ownerEmail,
        owner_name: store.ownerName || user.name || '',
        owner_phone: store.ownerPhone,
        from_plan: store.planTier || 'standard',
        to_plan: 'pro',
        amount_egp: pricing.diffEgp,
        economy_price_egp: pricing.economyEgp,
        pro_price_egp: pricing.proEgp,
        payment_method: paymentMethod,
        transaction_ref: str(body?.transactionRef ?? body?.transaction_ref, 120) || null,
        receipt_url: stored.receiptUrl,
        receipt_name: receipt.name || null,
        status: 'pending',
      }),
    }, 15000);
    if (!insert.ok) {
      if (isSchemaError(insert) || ['PGRST205','42P01'].includes(String((insert.data as Record<string,unknown>|null)?.code ?? ''))) {
        res.status(503).json({ ok: false, errorCode: 'upgrade_table_missing', messageAr: UPGRADE_SQL_HINT });
        return;
      }
      const err = dbError('plan_upgrade_insert', insert);
      const conflict = insert.status === 409 || err.code === '23505';
      res.status(conflict ? 409 : 502).json(
        dbErrorBody(err, {
          errorCode: conflict ? 'upgrade_pending' : 'save_failed',
          messageAr: conflict
            ? 'في طلب ترقية بانتظار المراجعة لمتجرك أصلاً — مش محتاج تبعت تاني.'
            : err.messageAr,
        }),
      );
      return;
    }
    const savedRow = Array.isArray(insert.data) && insert.data.length
      ? (insert.data[0] as Record<string, unknown>)
      : null;
    const view = savedRow ? upgradeRequestView(savedRow) : null;

    // Admin email (non-blocking, 6s cap): the panel is the source
    // of truth; a failed email is a warning, never a lost request.
    const receiptBase64 = receipt.dataUrl.split(',')[1] ?? '';
    const receiptMime = receipt.dataUrl.slice(5, receipt.dataUrl.indexOf(';')) || 'image/jpeg';
    const email = await withTimeoutAbortable(
      (deadline) =>
        sendNotificationEmail({
        subject: `طلب ترقية للباقة الاحترافية #${requestCode} — ${store.brandName} (${pricing.diffEgp} ج.م)`,
        html:
          `<div dir="rtl" style="font-family:Arial,sans-serif">` +
          `<h2>طلب ترقية جديد للباقة الاحترافية Pro</h2>` +
          `<p>المتجر: <b>${esc(store.brandName)}</b> (${esc(slug)})</p>` +
          `<p>المالك: ${esc(store.ownerName)} — ${esc(store.ownerEmail)} — ${esc(store.ownerPhone)}</p>` +
          `<p>فرق الترقية: <b>${pricing.diffEgp} ج.م</b> (الاحترافية ${pricing.proEgp} − الاقتصادية ${pricing.economyEgp})</p>` +
          `<p>الدفع: ${esc(paymentLabel(paymentMethod))}</p>` +
          `<p>راجع الإيصال واعتمد من لوحة الأدمن ← طلبات المتاجر ← طلبات الترقية. ` +
          `<a href="${getAdminGateUrl()}">فتح لوحة الأدمن</a></p></div>`,
        text:
          `طلب ترقية ${requestCode} — ${store.brandName} (${slug}) — ` +
          `${pricing.diffEgp} ج.م عبر ${paymentLabel(paymentMethod)}. ` +
          `راجع واعتمد من لوحة الأدمن: ${getAdminGateUrl()}`,
        replyTo: store.ownerEmail,
        attachments: receiptBase64
          ? [{
              filename: receipt.name || `${requestCode}-receipt.jpg`,
              content: receiptBase64,
              contentType: receiptMime,
            }]
          : [],
          signal: deadline.signal,
          deadlineAt: deadline.deadlineAt,
        }),
      6000,
      null,
    );
    if (!email?.ok) {
      warnings.push('طلب الترقية محفوظ وهيظهر للإدارة للمراجعة.');
    }

    res.status(200).json({
      ok: true,
      savedToCloud: true,
      requestCode,
      pricing,
      latest: view,
      email: { notified: Boolean(email?.ok), provider: email?.provider ?? 'none' },
      messageAr: `طلب الترقية ${requestCode} اتبعت للإدارة — أول ما الإيصال يتراجع ويتعتمد، باقتك هتبقى الاحترافية Pro.`,
      warnings,
    });
  } catch (err) {
    console.error(
      `[plan-upgrade/submit] unexpected: ${err instanceof Error ? err.message : 'unknown'}`,
    );
    try {
      res.status(502).json({
        ok: false, errorCode: 'save_failed',
        messageAr: 'حصلت مشكلة أثناء إرسال طلب الترقية — حاول تاني.',
      });
    } catch { /* response already sent */ }
  }
}
