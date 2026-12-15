// Sketch Order — reliable order submit (M3 2026-12-13; M1/M3
// hardening same day: flexible env + exact {stage,code,details,
// messageAr} errors + schema-resilient minimal-payload retry on
// PGRST204/42703 + shared admin email with CID receipt attachment;
// zero unhandled 500s — every failure is structured JSON).
// POST /api/orders/submit — Vercel serverless function, service-role
// only. The browser checkout posts here instead of inserting with the
// anon key, so one server call lands the order in EVERY place the
// platform reads it from:
//
//   1. website_orders  — existing source of truth (exact columns from
//      supabase/schema.sql); current admin panel + client-side
//      approval stamping keep working unchanged.
//   2. admin_orders    — admin working mirror (admin-schema.sql),
//      keyed by order_code = website_orders.display_id.
//   3. tenant_stores   — the merchant store table (merchant-os FKs
//      point here, so there is deliberately NO separate
//      merchant_stores table), inserted status='pending' /
//      is_live=false until approval. Insert-ignore on subdomain: a
//      live store is never downgraded by a repeat order.
//   4. admin_customers — upsert by email (atomic RPC when the
//      orders-sync migration has run, plain upsert before that).
//   5. user_profiles   — seed/refresh by email (name/phone/
//      governorate only; favorites/drafts/avatar never touched).
// FIX4 (2026-12-13): writes go through getAdminSupabase() (service
// role only — an anon key in the service slot is rejected as
// unconfigured), and every DB failure answers the exact
// { stage, code, message, details, hint, messageAr } with the
// Arabic message naming the exact cause; «صلاحيات قاعدة البيانات»
// appears ONLY for 42501/RLS (see _lib/server.ts dbError).
//
// Receipt: compressed base64 data URL in the payload -> uploaded to
// the private `order-receipts` bucket (admin_orders.receipt_url =
// storage path) AND to the legacy private `receipts` bucket at
// receipts/<row-uuid>/<file> so website_orders.receipt_path keeps
// working with the current admin signed-URL viewer. If storage
// upload fails, admin_orders.receipt_url falls back to the compressed
// data URL itself — the receipt is never silently dropped.
//
// Honesty rules:
//   - Missing Supabase env (any accepted name — see _lib/server.ts)
//     -> 503 { ok:false, stage:'env', code:'env_not_configured',
//     details, missing:[names], messageAr }.
//     NEVER a fake success; the client must show its fallback.
//   - Validation failure -> 400 with per-field errors.
//   - website_orders insert failure -> 502/409, ok:false.
//   - Mirror/customer/store sync failures after website_orders lands
//     -> ok:true (the order IS saved) with sync:{...} + warnings.
//   - Email is awaited with a 6s cap (shared helper: Resend admin +
//     owner copy, EmailJS fallback, CID receipt); email_notified +
//     email_error saved on admin_orders/website_orders reflect the
//     actual outcome. See api/_lib/email.ts for the sandbox limit.
//   - Write is atomic via submit_order_sync RPC when the M4/M5
//     migration has run (sequential fallback, atomic:false stated),
//     and the saved row is readback-verified by id before success.
//   - Idempotent retry: same orderCode + subdomain already saved ->
//     ok:true, duplicate:true, no second row.
//
// Payload (aliases accepted): { orderCode?/id?, clientName/
// customerName, customerEmail/email, whatsappNumber/whatsapp,
// brandName/storeName, subdomain/storeSlug, selectedPlan/plan
// (standard|economy|pro|custom|custom_3d), planName?, amount?,
// templateId, templateName?, paymentMethod (instapay|
// vodafone_cash), transactionRef?, receiptDataUrl/receiptImageUrl
// (data: URL) or receiptPath/receiptUrl (already uploaded),
// receiptName/receiptImageName, notes?, governorate?,
// customStoreConfig/storeConfig?, promoCode?, originalAmount?,
// discountPct?, isGoogleVerified? } — a promoCode shaped {SLUG}SK
// that is not an admin promo is validated as a referral coupon
// (10%, active referrer store, no self-referral) and tracked in
// store_referrals pending -> credited on approval.
// -> 200 { ok:true, savedToCloud:true, orderCode, duplicate?,
//          sync:{websiteOrders,adminOrders,merchantStore,customer},
//          email:{notified,provider,deliveredTo}, warnings[] }

import {
  dbError,
  dbErrorBody,
  envNotConfiguredBody,
  formatDbError,
  getAdminSupabase,
  isSameOrigin,
  markEmailNotified,
  parseBody,
  str,
  supabaseInsertResilient,
  supabaseRest,
  supabaseStorageDownloadBase64,
  supabaseStorageUploadDetailed,
  syncCustomerRecords,
  withTimeout,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import { sendAdminOrderEmail } from '../send-admin-order-email.ts';
import { adminNotificationEmail, senderPath } from '../email.ts';
import {
  normalizeEmail,
  normalizeOrderCode,
  normalizePhoneEg,
  normalizeSlug,
} from '../normalize.ts';
import {
  REFERRAL_DISCOUNT_PCT,
  recordReferralForOrder,
  validateReferralCode as validateReferral,
} from '../referral.ts';
import { isReferralCodeShape } from '../../../config/referral.ts';

// Known live pricing (admin_pricing_plans seed): used only when the
// client omits amount for a fixed-price plan. Custom = null amount.
const PLAN_PRICES: Record<string, number | null> = { standard: 1250, pro: 2400, custom: null };
const PLAN_NAMES: Record<string, string> = {
  standard: 'الأساسية (Standard)',
  pro: 'الاحترافية (Pro)',
  custom: 'المخصصة (Custom)',
};
// admin_orders.plan_id uses the pricing-plan ids (admin-schema.sql).
const ADMIN_PLAN_IDS: Record<string, string> = {
  standard: 'economy',
  pro: 'pro',
  custom: 'custom_3d',
};
const MAX_RECEIPT_DATA_URL_CHARS = 3_000_000; // ~2.2MB binary, compressed client-side
const RECEIPT_DATA_URL_RE =
  /^data:(image\/(?:png|jpeg|jpg|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/;

interface OrderInput {
  orderCode: string;
  clientName: string;
  customerEmail: string;
  whatsapp: string;
  brandName: string;
  subdomain: string;
  plan: 'standard' | 'pro' | 'custom';
  planName: string;
  amount: number | null;
  templateId: string;
  templateName: string;
  paymentMethod: 'instapay' | 'vodafone_cash';
  transactionRef: string;
  receiptDataUrl: string;
  receiptPath: string;
  receiptName: string;
  notes: string;
  governorate: string;
  storeConfig: Record<string, unknown> | null;
  promoCode: string;
  /** Referral coupon ({SLUG}SK) when the promo code is one; filled
   *  by the handler's authoritative validation, never trusted raw. */
  referralCode: string;
  referrerSlug: string;
  referrerOwnerEmail: string;
  originalAmount: number | null;
  discountPct: number | null;
  isGoogleVerified: boolean;
}

function mintOrderCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  return `SK-${Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')}`;
}

function normalizePlan(raw: string): OrderInput['plan'] | null {
  switch (raw.toLowerCase()) {
    case 'standard':
    case 'economy':
      return 'standard';
    case 'pro':
      return 'pro';
    case 'custom':
    case 'custom_3d':
      return 'custom';
    default:
      return null;
  }
}

function numOrNull(v: unknown): number | null {
  const n = typeof v === 'number' ? v : Number(str(v).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function validate(body: Record<string, unknown>): {
  order: OrderInput | null;
  errors: Record<string, string>;
} {
  const errors: Record<string, string> = {};
  // M5 normalization: '#sk-abc123' / 'SKABC123' -> 'SK-ABC123'.
  const rawCodeInput = str(body.orderCode ?? body.id ?? body.display_id, 80);
  const rawCode = normalizeOrderCode(rawCodeInput);
  if (rawCodeInput && !rawCode) errors.orderCode = 'رقم الطلب لازم يكون بصيغة SK-XXXXXX.';
  const clientName = str(body.clientName ?? body.customerName ?? body.customer_name, 120);
  if (clientName.length < 2) errors.clientName = 'الاسم مطلوب.';
  const rawEmail = str(body.customerEmail ?? body.email ?? body.customer_email, 200);
  const customerEmail = normalizeEmail(rawEmail);
  // Email is required (decision emails + purchased-template binding
  // key on it) — the client form already enforces this.
  if (!customerEmail) errors.customerEmail = 'الإيميل مطلوب بصيغة صحيحة.';
  // Phone canonical form is E.164 '+20…' whatever spelling arrived.
  const whatsapp = normalizePhoneEg(
    str(body.whatsappNumber ?? body.whatsapp ?? body.customerPhone ?? body.whatsapp_number, 32),
  );
  if (!whatsapp) errors.whatsapp = 'رقم الواتساب مطلوب بصيغة صحيحة.';
  const brandName = str(body.brandName ?? body.storeName ?? body.brand_name ?? body.store_name, 120);
  if (brandName.length < 2) errors.brandName = 'اسم المتجر مطلوب.';
  // Slug canonical form: lower-case, spaces/underscores -> '-',
  // pasted store URLs unwrapped (see _lib/normalize.ts).
  const subdomain = normalizeSlug(str(body.subdomain ?? body.storeSlug ?? body.slug, 300));
  if (!subdomain) {
    errors.subdomain = 'رابط المتجر لازم حروف إنجليزية صغيرة وأرقام وشرطات بس.';
  }
  const plan = normalizePlan(str(body.selectedPlan ?? body.plan ?? body.plan_id, 40));
  if (!plan) errors.selectedPlan = 'الباقة مش معروفة.';
  const templateId = str(body.templateId ?? body.template_id ?? body.templateSlug, 80);
  if (!templateId) errors.templateId = 'القالب مطلوب.';
  const paymentRaw = str(body.paymentMethod ?? body.payment_method, 40).toLowerCase();
  const paymentMethod =
    paymentRaw === 'vodafone_cash' ? 'vodafone_cash' : paymentRaw === 'instapay' ? 'instapay' : null;
  if (!paymentMethod) errors.paymentMethod = 'طريقة الدفع لازم InstaPay أو Vodafone Cash.';

  const receiptDataUrl = str(body.receiptDataUrl ?? body.receiptImageUrl ?? body.receipt_data_url, MAX_RECEIPT_DATA_URL_CHARS + 1);
  const receiptPath = str(body.receiptPath ?? body.receipt_path ?? body.receiptUrl ?? body.receipt_url, 500);
  if (receiptDataUrl) {
    if (receiptDataUrl.length > MAX_RECEIPT_DATA_URL_CHARS) {
      errors.receipt = 'صورة الإيصال كبيرة — اضغطها وحاول تاني.';
    } else if (!RECEIPT_DATA_URL_RE.test(receiptDataUrl)) {
      errors.receipt = 'صورة الإيصال لازم تكون صورة أو PDF بصيغة base64.';
    }
  } else if (plan && plan !== 'custom' && !receiptPath) {
    // Prepaid plans: no receipt, no order — the admin cannot verify
    // payment. Custom-plan orders are quoted first, receipt optional.
    errors.receipt = 'إيصال التحويل مطلوب لإتمام الطلب.';
  }
  // An already-uploaded receipt may only name a PRIVATE bucket object
  // (receipts/<uuid>/<file> or SK-XXXXXX/<file> in order-receipts).
  // An arbitrary https URL is not a receipt (QA Stage2 bypass).
  const safeReceiptPath =
    /^(receipts\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+|SK-[A-Z0-9]{4,12}\/[A-Za-z0-9._-]+)$/.test(receiptPath)
      ? receiptPath
      : '';
  if (!receiptDataUrl && receiptPath && !safeReceiptPath) {
    errors.receipt = 'إيصال التحويل لازم يترفع كصورة — رابط خارجي مش مقبول.';
  }

  // Amount is NEVER trusted from the client (QA Stage2): fixed plans
  // derive from PLAN_PRICES here; the handler re-derives from the
  // published admin_pricing_plans price + a DB-verified promo before
  // saving. A promo claim must at least be arithmetically consistent
  // with the plan price, else it is rejected outright.
  const promoCode = str(body.promoCode ?? body.promo_code, 60).toUpperCase().replace(/\s+/g, '');
  const discountPct = numOrNull(body.discountPct ?? body.discount_pct);
  let amount: number | null = plan ? PLAN_PRICES[plan] : null;
  let originalAmount: number | null = null;
  if (plan && plan !== 'custom' && promoCode) {
    if (!discountPct || discountPct <= 0 || discountPct > 100) {
      errors.promoCode = 'كود الخصم مش صالح.';
    } else {
      originalAmount = PLAN_PRICES[plan];
      amount = Math.max(0, Math.round((originalAmount ?? 0) * (1 - discountPct / 100)));
    }
  }

  if (Object.keys(errors).length || !plan || !paymentMethod) return { order: null, errors };

  const storeConfigRaw = body.customStoreConfig ?? body.storeConfig ?? body.store_config;
  const governorate = str(body.governorate, 80);
  const storeConfig =
    storeConfigRaw && typeof storeConfigRaw === 'object'
      ? { ...(storeConfigRaw as Record<string, unknown>), ...(governorate ? { governorate } : {}) }
      : governorate
        ? { governorate }
        : null;

  return {
    errors,
    order: {
      orderCode: rawCode || mintOrderCode(),
      clientName,
      customerEmail,
      whatsapp,
      brandName,
      subdomain,
      plan,
      planName: str(body.planName ?? body.plan_name, 120) || PLAN_NAMES[plan],
      amount,
      templateId,
      templateName: str(body.templateName ?? body.template_name, 80) || templateId,
      paymentMethod,
      transactionRef: str(body.transactionRef ?? body.transaction_ref, 120),
      receiptDataUrl,
      receiptPath: safeReceiptPath,
      receiptName: str(body.receiptName ?? body.receiptImageName ?? body.receipt_name, 160),
      notes: str(body.notes, 1000),
      governorate,
      storeConfig,
      promoCode: plan === 'custom' ? '' : promoCode,
      referralCode: '',
      referrerSlug: '',
      referrerOwnerEmail: '',
      originalAmount,
      discountPct: promoCode && plan !== 'custom' ? discountPct : null,
      isGoogleVerified: body.isGoogleVerified === true || body.is_google_verified === true,
    },
  };
}

// ---------------------------------------------------------------------------
// Receipt storage
// ---------------------------------------------------------------------------

interface ReceiptResult {
  /** admin_orders.receipt_url: order-receipts path, https URL, or data-URL fallback. */
  adminReceiptUrl: string;
  /** website_orders.receipt_path: legacy receipts-bucket path, or null. */
  websiteReceiptPath: string | null;
  warning?: string;
}

async function storeReceipt(
  cfg: SupabaseConfig,
  order: OrderInput,
  rowUuid: string,
): Promise<ReceiptResult> {
  if (!order.receiptDataUrl) {
    // Already-uploaded receipt (path or https URL) or custom-plan
    // order without one: record as given, upload nothing.
    return {
      adminReceiptUrl: order.receiptPath,
      websiteReceiptPath: order.receiptPath.startsWith('receipts/') ? order.receiptPath : null,
    };
  }
  const match = RECEIPT_DATA_URL_RE.exec(order.receiptDataUrl);
  if (!match) return { adminReceiptUrl: order.receiptDataUrl, websiteReceiptPath: null };
  const mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const ext = mime === 'application/pdf' ? 'pdf' : mime.split('/')[1];
  const safeName =
    (order.receiptName || `receipt.${ext}`).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) ||
    `receipt.${ext}`;
  const bytes = new Uint8Array(Buffer.from(match[2], 'base64'));

  const orderReceiptsPath = `${order.orderCode}/${safeName}`;
  const legacyPath = `receipts/${rowUuid}/${safeName}`;
  // Both buckets are PRIVATE (public=false in every migration);
  // uploads use the service-role key, reads are signed-URL / CID only.
  const [primary, legacy] = await Promise.all([
    supabaseStorageUploadDetailed(cfg, 'order-receipts', orderReceiptsPath, bytes, mime),
    supabaseStorageUploadDetailed(cfg, 'receipts', legacyPath, bytes, mime),
  ]);
  if (primary.ok) {
    return {
      adminReceiptUrl: orderReceiptsPath,
      websiteReceiptPath: legacy.ok ? legacyPath : null,
      ...(legacy.ok
        ? {}
        : {
            warning: `الإيصال اتحفظ في order-receipts بس نسخة receipts القديمة فشلت [${legacy.code}]: ${legacy.message}`,
          }),
    };
  }
  // Storage unavailable (bucket not created yet / upload rejected):
  // keep the compressed data URL on the admin mirror so the receipt
  // survives; the legacy viewer simply has no signed URL for it.
  // The warning carries the EXACT storage error (e.g. Bucket not
  // found) — never a blanket permissions claim.
  return {
    adminReceiptUrl: order.receiptDataUrl,
    websiteReceiptPath: legacy.ok ? legacyPath : null,
    warning: `رفع الإيصال للتخزين الخاص (order-receipts) فشل [${primary.code}]: ${primary.message} — اتحفظت نسخة مضغوطة مع الطلب في لوحة الأدمن.`,
  };
}

// ---------------------------------------------------------------------------
// Email (non-blocking; shared builder/sender in
// api/_lib/send-admin-order-email.ts — RTL table, top admin CTA,
// WhatsApp button, reply_to customer; sender path: EmailJS primary
// from sketchorder.eg@gmail.com + Resend secondary copy to
// karimo07zsc@gmail.com with receipt CID)
// ---------------------------------------------------------------------------

/**
 * Receipt bytes for the email attachment: the payload data URL when
 * we have it; otherwise download from the PRIVATE bucket the receipt
 * already lives in (never a public URL). Non-fatal: null just means
 * the email points at the admin panel.
 */
async function receiptForEmail(
  cfg: SupabaseConfig,
  order: OrderInput,
  receipt: ReceiptResult,
): Promise<{ dataUrl?: string; base64?: string; contentType?: string; filename?: string } | null> {
  if (order.receiptDataUrl) {
    return { dataUrl: order.receiptDataUrl, filename: order.receiptName || undefined };
  }
  const candidates: [string, string][] = [];
  if (receipt.adminReceiptUrl && !receipt.adminReceiptUrl.startsWith('data:') && !receipt.adminReceiptUrl.startsWith('https://')) {
    candidates.push(['order-receipts', receipt.adminReceiptUrl]);
  }
  if (receipt.websiteReceiptPath) candidates.push(['receipts', receipt.websiteReceiptPath]);
  for (const [bucket, path] of candidates) {
    const file = await supabaseStorageDownloadBase64(cfg, bucket, path);
    if (file) {
      return {
        base64: file.base64,
        contentType: file.contentType,
        filename: order.receiptName || path.split('/').pop(),
      };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Handler — zero unhandled 500s: the whole body is wrapped and every
// failure answers structured JSON { ok:false, stage, code, details,
// messageAr } with the exact DB/provider reason.
// ---------------------------------------------------------------------------

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  let orderCodeForError = '';
  try {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOrigin(req)) {
      res.status(403).json({
        ok: false, stage: 'origin', code: 'cross_origin', details: 'Origin/Referer host mismatch',
        errorCode: 'cross_origin', messageAr: 'طلب من مصدر غير مسموح.',
      });
      return;
    }
    if (req.method !== 'POST') {
      res.status(405).json({
        ok: false, stage: 'method', code: 'method_not_allowed', details: `method=${req.method ?? ''}`,
        errorCode: 'method_not_allowed', messageAr: 'طريقة الطلب مش مدعومة.',
      });
      return;
    }
    const body = parseBody(req);
    if (!body) {
      res.status(400).json({
        ok: false, stage: 'parse', code: 'malformed_body', details: 'Body is not a JSON object',
        errorCode: 'malformed', messageAr: 'بيانات الطلب مش سليمة.',
      });
      return;
    }
    const { order, errors } = validate(body);
    if (!order) {
      res.status(400).json({
        ok: false,
        stage: 'validation',
        code: 'validation_failed',
        details: Object.entries(errors).map(([k, v]) => `${k}: ${v}`).join(' | '),
        errorCode: 'validation',
        messageAr: 'في بيانات ناقصة أو مش صحيحة في الطلب.',
        errors,
      });
      return;
    }
    orderCodeForError = order.orderCode;

    const cfg = getAdminSupabase();
    if (!cfg) {
      // Honest failure — NEVER fake success. Exact 503 { stage:'env' }
      // naming the missing variables (values never exposed).
      res.status(503).json(envNotConfiguredBody({ orderCode: order.orderCode }));
      return;
    }

    const warnings: string[] = [];

    // Authoritative pricing (QA Stage2): published plan price wins
    // over the static fallback, and a promo code must exist in
    // admin_promo_codes (active, unexpired, uses left) with the exact
    // discount claimed — a fabricated code is a 400, never a discount.
    if (order.plan !== 'custom') {
      const planRow = await supabaseRest(
        cfg,
        `admin_pricing_plans?id=eq.${ADMIN_PLAN_IDS[order.plan]}&select=current_price_egp,is_active&limit=1`,
      );
      const published = Array.isArray(planRow.data) ? (planRow.data[0] as Record<string, unknown>) : null;
      const publishedPrice = published && published.is_active !== false
        ? numOrNull(published.current_price_egp)
        : null;
      const basePrice = publishedPrice ?? PLAN_PRICES[order.plan] ?? 0;
      if (order.promoCode) {
        const promoRow = await supabaseRest(
          cfg,
          `admin_promo_codes?code=eq.${encodeURIComponent(order.promoCode)}&select=discount_pct,is_active,expires_at,max_uses,used_count&limit=1`,
        );
        const promo = Array.isArray(promoRow.data) ? (promoRow.data[0] as Record<string, unknown>) : null;
        const pct = promo ? numOrNull(promo.discount_pct) : null;
        const expired = promo?.expires_at ? new Date(String(promo.expires_at)).getTime() <= Date.now() : false;
        const exhausted = promo?.max_uses != null && Number(promo.used_count ?? 0) >= Number(promo.max_uses);
        const adminPromoOk = Boolean(
          promo && promo.is_active !== false && !expired && !exhausted && pct && pct === order.discountPct,
        );
        if (adminPromoOk && pct) {
          order.originalAmount = basePrice;
          order.amount = Math.max(0, Math.round(basePrice * (1 - pct / 100)));
        } else if (isReferralCodeShape(order.promoCode)) {
          // Referral coupon {SLUG}SK: 10% when the referrer store is
          // active and it is not a self-referral (api/_lib/referral).
          // Admin promos win first (above) so a created code ending
          // in SK keeps its own discount.
          const referral = await validateReferral(cfg, order.promoCode, {
            slug: order.subdomain,
            email: order.customerEmail,
          });
          if (!referral.valid || order.discountPct !== REFERRAL_DISCOUNT_PCT) {
            res.status(400).json({
              ok: false, savedToCloud: false, stage: 'validation', code: 'referral_invalid',
              errorCode: 'referral_invalid',
              messageAr:
                referral.reason === 'self_referral'
                  ? 'ما ينفعش تستخدم كود إحالة متجرك على طلبك نفسه — شيله وحاول تاني.'
                  : referral.reason === 'store_not_active'
                    ? 'كود الإحالة ده لمتجر مش مفعّل حالياً — شيله وحاول تاني.'
                    : 'كود الخصم مش صالح أو منتهي — شيله وحاول تاني.',
              orderCode: order.orderCode,
            });
            return;
          }
          order.referralCode = referral.code;
          order.referrerSlug = referral.referrerSlug;
          order.referrerOwnerEmail = referral.referrerOwnerEmail;
          order.originalAmount = basePrice;
          order.amount = Math.max(
            0,
            Math.round(basePrice * (1 - REFERRAL_DISCOUNT_PCT / 100)),
          );
        } else {
          res.status(400).json({
            ok: false, savedToCloud: false, stage: 'validation', code: 'promo_invalid',
            errorCode: 'promo_invalid',
            messageAr: 'كود الخصم مش صالح أو منتهي — شيله وحاول تاني.',
            orderCode: order.orderCode,
          });
          return;
        }
      } else {
        order.amount = basePrice;
        order.originalAmount = null;
        order.discountPct = null;
      }
    }

    // Idempotent retry / slug-taken checks against the source of truth.
    const byCode = await supabaseRest(
      cfg,
      `website_orders?display_id=eq.${encodeURIComponent(order.orderCode)}&select=id,display_id,subdomain,status&limit=1`,
    );
    if (!byCode.ok && byCode.status >= 400) {
      const err = dbError('website_orders_lookup', byCode);
      console.error(`[orders/submit] lookup failed order=${order.orderCode} code=${err.code} details=${err.details}`);
      res.status(502).json(
        dbErrorBody(err, {
          savedToCloud: false, errorCode: 'save_failed', orderCode: order.orderCode,
        }),
      );
      return;
    }
    const existingByCode =
      byCode.ok && Array.isArray(byCode.data) && byCode.data.length
        ? (byCode.data[0] as Record<string, unknown>)
        : null;
    if (existingByCode) {
      if (str(existingByCode.subdomain) === order.subdomain) {
        res.status(200).json({
          ok: true,
          savedToCloud: true,
          duplicate: true,
          orderCode: order.orderCode,
          sync: { websiteOrders: true },
          warnings: ['الطلب ده كان محفوظ قبل كده بنفس الرقم — ما اتعملش نسخة تانية.'],
        });
        return;
      }
      res.status(409).json({
        ok: false, savedToCloud: false, stage: 'website_orders_lookup',
        code: 'order_code_taken', details: `display_id ${order.orderCode} exists for another subdomain`,
        errorCode: 'order_code_taken',
        messageAr: 'رقم الطلب مستخدم لطلب تاني — جرّب تاني.',
        orderCode: order.orderCode,
      });
      return;
    }
    const bySlug = await supabaseRest(
      cfg,
      `website_orders?subdomain=eq.${encodeURIComponent(order.subdomain)}&select=display_id&limit=1`,
    );
    if (!bySlug.ok && bySlug.status >= 400) {
      const err = dbError('website_orders_lookup', bySlug);
      res.status(502).json(
        dbErrorBody(err, {
          savedToCloud: false, errorCode: 'save_failed', orderCode: order.orderCode,
        }),
      );
      return;
    }
    if (bySlug.ok && Array.isArray(bySlug.data) && bySlug.data.length) {
      res.status(409).json({
        ok: false, savedToCloud: false, stage: 'website_orders_lookup',
        code: 'slug_taken', details: `subdomain ${order.subdomain} already has an order`,
        errorCode: 'slug_taken',
        messageAr: 'رابط المتجر ده محجوز لطلب تاني — اختار رابط مختلف.',
        orderCode: order.orderCode,
      });
      return;
    }

    const rowUuid = globalThis.crypto.randomUUID();
    // Receipt upload is NON-FATAL: any storage failure falls back to
    // the compressed data URL on the admin mirror (storeReceipt) and
    // the order still saves.
    let receipt: ReceiptResult;
    try {
      receipt = await storeReceipt(cfg, order, rowUuid);
    } catch {
      receipt = {
        adminReceiptUrl: order.receiptDataUrl || order.receiptPath,
        websiteReceiptPath: null,
        warning: 'رفع الإيصال للتخزين فشل — اتحفظت نسخة مضغوطة مع الطلب في لوحة الأدمن.',
      };
    }
    if (receipt.warning) warnings.push(receipt.warning);

    // 1. website_orders — existing source of truth, exact columns.
    const websiteRow: Record<string, unknown> = {
      id: rowUuid,
      display_id: order.orderCode,
      client_name: order.clientName,
      customer_email: order.customerEmail || null,
      is_google_verified: order.isGoogleVerified,
      whatsapp_number: order.whatsapp,
      brand_name: order.brandName,
      subdomain: order.subdomain,
      selected_plan: order.plan,
      plan_name: order.planName,
      amount: order.amount,
      template_id: order.templateId,
      template_name: order.templateName,
      payment_method: order.paymentMethod,
      transaction_ref: order.transactionRef || null,
      receipt_path: receipt.websiteReceiptPath,
      receipt_name: order.receiptName || null,
      receipt_uploaded_at: order.receiptDataUrl || order.receiptPath ? new Date().toISOString() : null,
      notes: order.notes || null,
      promo_code: order.promoCode || null,
      referral_code: order.referralCode || null,
      referrer_slug: order.referrerSlug || null,
      original_amount: order.originalAmount,
      discount_pct: order.discountPct,
      status: 'pending_review',
      store_config: order.storeConfig,
    };
    // Minimal core payload (original schema.sql columns only) for the
    // schema-resilient retry when the live DB is behind the code.
    const websiteMinimal: Record<string, unknown> = {
      id: rowUuid,
      display_id: order.orderCode,
      client_name: order.clientName,
      customer_email: order.customerEmail || null,
      whatsapp_number: order.whatsapp,
      brand_name: order.brandName,
      subdomain: order.subdomain,
      selected_plan: order.plan,
      plan_name: order.planName,
      amount: order.amount,
      template_id: order.templateId,
      template_name: order.templateName,
      payment_method: order.paymentMethod,
      receipt_path: receipt.websiteReceiptPath,
      status: 'pending_review',
    };
    // Mirror rows are built up-front so the atomic RPC and the
    // sequential fallback write byte-identical payloads.
    const adminFull: Record<string, unknown> = {
      order_code: order.orderCode,
      customer_name: order.clientName,
      customer_email: order.customerEmail || null,
      customer_phone: order.whatsapp,
      store_name: order.brandName,
      store_slug: order.subdomain,
      plan_id: ADMIN_PLAN_IDS[order.plan],
      template_slug: order.templateId,
      amount_egp: order.amount,
      original_amount_egp: order.originalAmount,
      discount_pct: order.discountPct,
      payment_method: order.paymentMethod,
      receipt_url: receipt.adminReceiptUrl || null,
      status: 'pending',
      email_notified: false,
    };
    const adminMinimal: Record<string, unknown> = {
      order_code: order.orderCode,
      customer_name: order.clientName,
      customer_email: order.customerEmail || null,
      customer_phone: order.whatsapp,
      store_name: order.brandName,
      store_slug: order.subdomain,
      plan_id: ADMIN_PLAN_IDS[order.plan],
      template_slug: order.templateId,
      amount_egp: order.amount,
      payment_method: order.paymentMethod,
      receipt_url: receipt.adminReceiptUrl || null,
      status: 'pending',
    };
    const storeFull: Record<string, unknown> = {
      subdomain: order.subdomain,
      brand_name: order.brandName,
      owner_name: order.clientName,
      owner_phone: order.whatsapp,
      owner_email: order.customerEmail || null,
      plan_tier: order.plan,
      status: 'pending',
      template_id: order.templateId,
      store_config: order.storeConfig ?? {},
    };
    const storeMinimal: Record<string, unknown> = {
      subdomain: order.subdomain,
      brand_name: order.brandName,
      owner_name: order.clientName,
      owner_phone: order.whatsapp,
      plan_tier: order.plan,
      status: 'pending',
      template_id: order.templateId,
    };

    // 1-3. ATOMIC write (M5): one RPC transaction lands
    // website_orders + admin_orders + tenant_stores
    // (cloud-sync-m4-m5-migration.sql). Pre-migration the RPC is
    // missing and we fall back to the sequential schema-resilient
    // writes below, saying so via atomic:false + warning. A real
    // conflict (23505) is a 409 either way — never a silent retry
    // that could double-write.
    const sync = {
      websiteOrders: false, adminOrders: false, merchantStore: false,
      customer: false, userProfile: false, purchasedTemplate: false,
      referral: false,
    };
    let atomic = false;
    const rpcWrite = await supabaseRest(
      cfg,
      'rpc/submit_order_sync',
      {
        method: 'POST',
        body: JSON.stringify({ p_website: websiteRow, p_admin: adminFull, p_store: storeFull }),
      },
      20000,
    );
    if (rpcWrite.ok && rpcWrite.data && typeof rpcWrite.data === 'object') {
      const verdict = rpcWrite.data as Record<string, unknown>;
      if (verdict.ok === true && str(verdict.id, 60) === rowUuid) {
        atomic = true;
        sync.websiteOrders = true;
        sync.adminOrders = true;
        sync.merchantStore = true;
      }
    }
    if (!atomic && !rpcWrite.ok) {
      const rpcErr = dbError('submit_order_sync', rpcWrite);
      if (rpcWrite.status === 409 || rpcErr.code === '23505') {
        res.status(409).json(
          dbErrorBody(rpcErr, {
            savedToCloud: false,
            errorCode: 'slug_taken',
            messageAr: `رابط المتجر أو رقم الطلب محجوز — اختار رابط مختلف وحاول تاني. السبب الدقيق ${formatDbError(rpcErr)}`,
            orderCode: order.orderCode,
          }),
        );
        return;
      }
    }

    if (!atomic && (rpcWrite.status === 0 || rpcWrite.status >= 500)) {
      // Ambiguous RPC outcome (timeout/5xx): the transaction may
      // have committed. Probe before any fallback write so we never
      // double-write or report a false slug conflict.
      const probe = await supabaseRest(
        cfg,
        `website_orders?display_id=eq.${encodeURIComponent(order.orderCode)}&select=id&limit=1`,
        {},
        10000,
      );
      const probeRow =
        probe.ok && Array.isArray(probe.data) && probe.data.length
          ? (probe.data[0] as Record<string, unknown>)
          : null;
      if (probeRow && str(probeRow.id, 60) === rowUuid) {
        atomic = true;
        sync.websiteOrders = true;
        sync.adminOrders = true;
        sync.merchantStore = true;
      }
    }

    if (!atomic) {
      warnings.push('الحفظ الذرّي لسه مش مهيأ (مايجريشن المزامنة) — الطلب اتحفظ بخطوات متتابعة.');
      let { result: insert, usedMinimal } = await supabaseInsertResilient(
        cfg, 'website_orders', websiteRow, websiteMinimal, { timeoutMs: 20000 },
      );
      if (!insert.ok && (insert.status === 413 || insert.status === 0)) {
        // Oversized store_config / timeout: one minimal-payload retry.
        const retry = await supabaseRest(
          cfg, 'website_orders',
          { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(websiteMinimal) },
          20000,
        );
        if (retry.ok) usedMinimal = true;
        insert = retry;
      }
      if (usedMinimal) {
        warnings.push('الطلب اتحفظ بالبيانات الأساسية بس (أعمدة البرومو/إعدادات الاستوديو لسه مش في قاعدة البيانات — المايجريشن محتاج يشتغل).');
      }
      if (!insert.ok) {
        const err = dbError('website_orders_insert', insert);
        // Redacted: PostgREST code/details only, never keys or payload.
        console.error(
          `[orders/submit] website_orders insert failed order=${order.orderCode} http=${insert.status} code=${err.code} details=${err.details}`,
        );
        const conflict = insert.status === 409 || err.code === '23505';
        const paymentConstraint = err.code === '23514' && /payment_method/.test(err.message + err.details);
        res.status(conflict ? 409 : 502).json(
          dbErrorBody(err, {
            savedToCloud: false,
            errorCode: conflict
              ? 'slug_taken'
              : paymentConstraint
                ? 'payment_method_constraint'
                : 'save_failed',
            // Friendly head-line + the exact DB cause, always.
            messageAr: conflict
              ? `رابط المتجر أو رقم الطلب محجوز — اختار رابط مختلف وحاول تاني. السبب الدقيق ${formatDbError(err)}`
              : paymentConstraint
                ? `قاعدة البيانات رفضت طريقة الدفع المختارة — جرّب طريقة الدفع التانية أو كلّمنا واتساب. السبب الدقيق ${formatDbError(err)}`
                : err.messageAr,
            orderCode: order.orderCode,
          }),
        );
        return;
      }
      sync.websiteOrders = true;

      // Mirrors. The order is saved; failures here are warnings,
      // never a lost order and never a fake all-synced claim.
      const adminUpsert = await supabaseInsertResilient(
        cfg, 'admin_orders?on_conflict=order_code', adminFull, adminMinimal,
        { prefer: 'resolution=merge-duplicates,return=minimal' },
      );
      sync.adminOrders = adminUpsert.result.ok;
      if (!sync.adminOrders) {
        const err = dbError('admin_orders_upsert', adminUpsert.result);
        warnings.push(`نسخة الطلب في لوحة الأدمن (admin_orders) ما اتحفظتش ${formatDbError(err)} — الطلب الأساسي محفوظ.`);
      }

      // tenant_stores pending. resolution=ignore-duplicates: an
      // existing (possibly live) store row is NEVER downgraded.
      const storeUpsert = await supabaseInsertResilient(
        cfg, 'tenant_stores?on_conflict=subdomain', storeFull, storeMinimal,
        { prefer: 'resolution=ignore-duplicates,return=minimal' },
      );
      sync.merchantStore = storeUpsert.result.ok;
      if (!sync.merchantStore) {
        const err = dbError('tenant_stores_upsert', storeUpsert.result);
        warnings.push(`سجل المتجر المعلّق (tenant_stores) ما اتعملش ${formatDbError(err)} — هيتعمل وقت الاعتماد.`);
      }
    }

    // READBACK VERIFY (M5): the row we claim saved must read back
    // with OUR id + code + slug. A missing/mismatched row is an
    // honest failure (retry is idempotent via the duplicate check),
    // never a fake success.
    const readback = await supabaseRest(
      cfg,
      `website_orders?display_id=eq.${encodeURIComponent(order.orderCode)}&select=id,display_id,subdomain,status&limit=1`,
      {},
      10000,
    );
    const savedRow =
      readback.ok && Array.isArray(readback.data) && readback.data.length
        ? (readback.data[0] as Record<string, unknown>)
        : null;
    const verified = Boolean(
      savedRow &&
        str(savedRow.id, 60) === rowUuid &&
        str(savedRow.display_id, 40).toUpperCase() === order.orderCode &&
        str(savedRow.subdomain, 80) === order.subdomain,
    );
    if (!verified) {
      console.error(
        `[orders/submit] readback verify failed order=${order.orderCode} http=${readback.status}`,
      );
      res.status(502).json({
        ok: false,
        savedToCloud: false,
        stage: 'readback_verify',
        code: 'readback_mismatch',
        message: `display_id ${order.orderCode} did not read back with id ${rowUuid} (readback HTTP ${readback.status})`,
        details: `display_id ${order.orderCode} did not read back with id ${rowUuid}`,
        hint: 'Retry is idempotent: the duplicate check dedupes by order code.',
        errorCode: 'save_failed',
        messageAr: 'حفظ الطلب ما اتأكدش من السيرفر — حاول تاني، ولو الطلب كان اتحفظ مش هيتكرر.',
        orderCode: order.orderCode,
        atomic,
        verified: false,
        warnings,
      });
      return;
    }

    // admin_customers (counters bumped — this is a NEW order) +
    // user_profiles seed, by email. Failures are exact warnings;
    // the verified order above never depends on them.
    const customerSync = await syncCustomerRecords(
      cfg,
      {
        name: order.clientName,
        email: order.customerEmail,
        phone: order.whatsapp,
        governorate: order.governorate,
        amount: order.amount,
        storeSlug: order.subdomain,
        // M5: purchased_templates append (pending; approve updates
        // the same orderCode entry to approved, deduped).
        purchasedTemplate: {
          orderCode: order.orderCode,
          storeSlug: order.subdomain,
          storeName: order.brandName,
          templateSlug: order.templateId,
          planId: order.plan,
          status: 'pending',
          purchasedAt: new Date().toISOString(),
        },
      },
      { countOrder: true },
    );
    sync.customer = customerSync.customer;
    sync.userProfile = customerSync.userProfile;
    sync.purchasedTemplate = customerSync.purchasedTemplate;
    warnings.push(...customerSync.warnings);

    // Referral tracking: pending row now, credited on approval
    // (admin approve hook + SQL trigger). Best-effort — pre-SQL the
    // code still sits in promo_code for later reconciliation.
    if (order.referralCode && order.referrerSlug) {
      const recorded = await recordReferralForOrder(cfg, {
        orderCode: order.orderCode,
        referredSlug: order.subdomain,
        referredOwnerEmail: order.customerEmail,
        referrerSlug: order.referrerSlug,
        referrerOwnerEmail: order.referrerOwnerEmail,
        couponCode: order.referralCode,
      });
      sync.referral = recorded.recorded;
      if (recorded.warningAr) warnings.push(recorded.warningAr);
    }

    // Email (shared M3 builder: CID receipt, top admin CTA,
    // WhatsApp button, reply_to customer) — AWAITED with a hard 6s
    // cap (M5): the response never hangs on a slow provider, and
    // the ACTUAL outcome (notified / channel / error, incl.
    // 'email_timeout_6s') is saved on admin_orders + website_orders
    // before responding. The order itself is already verified saved;
    // email failure is a warning, never a lost order.
    const emailTimeoutResult = {
      ok: false,
      provider: 'none' as const,
      channels: [] as never[],
      deliveredTo: [] as string[],
      adminDelivered: false,
      ownerCopyDelivered: false,
      senderPath: senderPath(adminNotificationEmail(), order.customerEmail),
      errorAr: 'إشعار الإيميل أخد وقت أطول من 6 ثواني — الطلب محفوظ، جرّب إعادة الإرسال من لوحة الأدمن.',
      subject: '',
      adminUrl: '',
      receiptAttached: false,
    };
    const email = await withTimeout(
      sendAdminOrderEmail({
        orderCode: order.orderCode,
        clientName: order.clientName,
        customerEmail: order.customerEmail,
        whatsapp: order.whatsapp,
        governorate: order.governorate,
        brandName: order.brandName,
        subdomain: order.subdomain,
        planName: order.planName,
        templateName: order.templateName,
        paymentMethod: order.paymentMethod,
        amount: order.amount,
        originalAmount: order.originalAmount,
        discountPct: order.discountPct,
        promoCode: order.promoCode,
        transactionRef: order.transactionRef,
        notes: order.notes,
        status: 'pending_review',
        receipt: await receiptForEmail(cfg, order, receipt),
      }),
      6000,
      emailTimeoutResult,
    );
    const emailError = email.ok
      ? null
      : email === emailTimeoutResult
        ? 'email_timeout_6s'
        : email.errorAr || 'email_failed';
    if (sync.adminOrders) {
      await markEmailNotified(
        'admin_orders', 'order_code', order.orderCode, email.ok, email.provider, emailError,
      );
    }
    await markEmailNotified(
      'website_orders', 'display_id', order.orderCode, email.ok, email.provider, emailError,
    );
    if (!email.ok && email.errorAr) warnings.push(email.errorAr);

    res.status(200).json({
      ok: true,
      savedToCloud: true,
      orderCode: order.orderCode,
      orderId: rowUuid,
      slug: order.subdomain,
      atomic,
      verified: true,
      sync,
      ...(order.referralCode
        ? {
            referral: {
              code: order.referralCode,
              referrerSlug: order.referrerSlug,
              discountPct: REFERRAL_DISCOUNT_PCT,
              tracked: sync.referral,
            },
          }
        : {}),
      email: {
        notified: email.ok,
        provider: email.provider,
        deliveredTo: email.deliveredTo,
        receiptAttached: email.receiptAttached,
        error: emailError,
      },
      warnings,
    });
  } catch (err) {
    // Last-resort guard: structured JSON, never an unhandled 500.
    console.error(
      `[orders/submit] unexpected failure order=${orderCodeForError}: ${err instanceof Error ? err.message : 'unknown'}`,
    );
    try {
      res.status(502).json({
        ok: false,
        savedToCloud: false,
        stage: 'submit',
        code: 'unexpected_error',
        details: err instanceof Error ? err.message.slice(0, 300) : 'unknown error',
        errorCode: 'save_failed',
        messageAr: 'حصلت مشكلة أثناء حفظ الطلب على السيرفر — حاول تاني.',
        ...(orderCodeForError ? { orderCode: orderCodeForError } : {}),
      });
    } catch {
      // Response already sent — nothing safe left to do.
    }
  }
}
