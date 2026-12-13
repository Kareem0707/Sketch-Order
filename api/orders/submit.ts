// Sketch Order — M3 reliable order submit (2026-12-13).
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
//   - No SUPABASE_SERVICE_ROLE_KEY -> 503
//     { ok:false, errorCode:'missing_service_role', messageAr }.
//     NEVER a fake success; the client must show its fallback.
//   - Validation failure -> 400 with per-field errors.
//   - website_orders insert failure -> 502/409, ok:false.
//   - Mirror/customer/store sync failures after website_orders lands
//     -> ok:true (the order IS saved) with sync:{...} + warnings.
//   - Email is non-blocking (shared helper: Resend admin + owner
//     copy, EmailJS fallback); email_notified reflects actual
//     delivery. See api/_lib/email.ts for the Resend sandbox limit.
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
// discountPct?, isGoogleVerified? }
// -> 200 { ok:true, savedToCloud:true, orderCode, duplicate?,
//          sync:{websiteOrders,adminOrders,merchantStore,customer},
//          email:{notified,provider,deliveredTo}, warnings[] }

import {
  ADMIN_PANEL_URL,
  EMAIL_RE,
  ORDER_CODE_RE,
  SITE_URL,
  esc,
  isSameOrigin,
  markEmailNotified,
  parseBody,
  str,
  supabaseRest,
  supabaseServiceConfig,
  supabaseStorageUpload,
  waLink,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../_lib/server.ts';
import { sendNotificationEmail } from '../_lib/email.ts';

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
  originalAmount: number | null;
  discountPct: number | null;
  isGoogleVerified: boolean;
}

/** Redacted PostgREST error code/message for logs + client detail. */
function supabaseErrorDetail(result: { status: number; data: unknown }): {
  code: string;
  message: string;
} {
  const d =
    result.data && typeof result.data === 'object'
      ? (result.data as Record<string, unknown>)
      : {};
  return {
    code: str(d.code, 40) || (result.status === 0 ? 'network_timeout' : `http_${result.status}`),
    message: str(d.message ?? d.details ?? d.hint, 300),
  };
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

function validate(body: Record<string, unknown>): {
  order: OrderInput | null;
  errors: Record<string, string>;
} {
  const errors: Record<string, string> = {};
  const rawCode = str(body.orderCode ?? body.id ?? body.display_id, 40).toUpperCase();
  if (rawCode && !ORDER_CODE_RE.test(rawCode)) errors.orderCode = 'رقم الطلب لازم يكون بصيغة SK-XXXXXX.';
  const clientName = str(body.clientName ?? body.customerName ?? body.customer_name, 120);
  if (clientName.length < 2) errors.clientName = 'الاسم مطلوب.';
  const customerEmail = str(body.customerEmail ?? body.email ?? body.customer_email, 200).toLowerCase();
  if (customerEmail && !EMAIL_RE.test(customerEmail)) errors.customerEmail = 'الإيميل مش بصيغة صحيحة.';
  const whatsapp = str(body.whatsappNumber ?? body.whatsapp ?? body.customerPhone ?? body.whatsapp_number, 32);
  if (whatsapp.replace(/\D/g, '').length < 11) errors.whatsapp = 'رقم الواتساب مطلوب بصيغة صحيحة.';
  const brandName = str(body.brandName ?? body.storeName ?? body.brand_name ?? body.store_name, 120);
  if (brandName.length < 2) errors.brandName = 'اسم المتجر مطلوب.';
  const subdomain = str(body.subdomain ?? body.storeSlug ?? body.slug, 63)
    .toLowerCase()
    .replace(/\.sketchorder\.(com|store)$/, '')
    .replace(/\.store$/, '');
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain)) {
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
      amount: numOrNull(body.amount ?? body.amountEgp) ?? PLAN_PRICES[plan],
      templateId,
      templateName: str(body.templateName ?? body.template_name, 80) || templateId,
      paymentMethod,
      transactionRef: str(body.transactionRef ?? body.transaction_ref, 120),
      receiptDataUrl,
      receiptPath: receiptPath.startsWith('data:') ? '' : receiptPath,
      receiptName: str(body.receiptName ?? body.receiptImageName ?? body.receipt_name, 160),
      notes: str(body.notes, 1000),
      governorate,
      storeConfig,
      promoCode: str(body.promoCode ?? body.promo_code, 60),
      originalAmount: numOrNull(body.originalAmount ?? body.original_amount),
      discountPct: numOrNull(body.discountPct ?? body.discount_pct),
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
  const [primaryOk, legacyOk] = await Promise.all([
    supabaseStorageUpload(cfg, 'order-receipts', orderReceiptsPath, bytes, mime),
    supabaseStorageUpload(cfg, 'receipts', legacyPath, bytes, mime),
  ]);
  if (primaryOk) {
    return {
      adminReceiptUrl: orderReceiptsPath,
      websiteReceiptPath: legacyOk ? legacyPath : null,
      ...(legacyOk
        ? {}
        : { warning: 'الإيصال اتحفظ في order-receipts بس نسخة receipts القديمة فشلت.' }),
    };
  }
  // Storage unavailable (bucket not created yet / upload rejected):
  // keep the compressed data URL on the admin mirror so the receipt
  // survives; the legacy viewer simply has no signed URL for it.
  return {
    adminReceiptUrl: order.receiptDataUrl,
    websiteReceiptPath: legacyOk ? legacyPath : null,
    warning: 'رفع الإيصال للتخزين فشل — اتحفظت نسخة مضغوطة مع الطلب في لوحة الأدمن.',
  };
}

// ---------------------------------------------------------------------------
// Email (non-blocking; shared helper handles Resend copy + EmailJS)
// ---------------------------------------------------------------------------

function orderEmail(order: OrderInput, receiptUrl: string) {
  const storeUrl = `${SITE_URL}/#/store/${order.subdomain}`;
  const amountLabel = order.amount ? `${order.amount.toLocaleString('en-US')} ج.م` : 'سعر مخصص';
  const paymentLabel = order.paymentMethod === 'vodafone_cash' ? 'Vodafone Cash' : 'InstaPay';
  const wa = waLink(order.whatsapp);
  const rows: [string, string][] = [
    ['رقم الطلب', order.orderCode],
    ['العميل', order.clientName],
    ['واتساب العميل', wa ? `${order.whatsapp} — ${wa}` : order.whatsapp],
    ['إيميل العميل', order.customerEmail || '—'],
    ['المحافظة', order.governorate || '—'],
    ['اسم المتجر', order.brandName],
    ['رابط المتجر', storeUrl],
    ['الباقة', order.planName],
    ['القالب', order.templateName],
    ['طريقة الدفع', paymentLabel],
    ['المبلغ', amountLabel],
    ...(order.transactionRef ? [['رقم العملية', order.transactionRef] as [string, string]] : []),
    ['إيصال التحويل', receiptUrl.startsWith('https://') ? receiptUrl : 'موجود في لوحة الأدمن'],
    ...(order.notes ? [['ملاحظات العميل', order.notes] as [string, string]] : []),
  ];
  const html = `<!DOCTYPE html><html dir="rtl" lang="ar"><body style="margin:0;padding:24px;background:#FAF9F6;font-family:Tahoma,Arial,sans-serif">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1.5px solid #141517;border-radius:16px;overflow:hidden">
<div style="background:#141517;color:#ffffff;padding:18px 24px">
<div dir="ltr" style="font-weight:900;letter-spacing:2px;font-size:15px;text-align:left">SKETCH <span style="color:#F97316">ORDER</span></div>
<h1 style="margin:10px 0 0;font-size:20px">طلب متجر جديد #${esc(order.orderCode)}</h1>
<p style="margin:6px 0 0;color:#D6D3CD;font-size:13px">${esc(order.brandName)} — ${esc(amountLabel)}</p>
</div>
<table style="width:100%;border-collapse:collapse;font-size:14px">${rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:8px 12px;border-bottom:1px solid #E6E3DC;color:#5A5E68;font-weight:700;white-space:nowrap">${esc(k)}</td><td style="padding:8px 12px;border-bottom:1px solid #E6E3DC;color:#141517;font-weight:700;word-break:break-word">${esc(v)}</td></tr>`,
    )
    .join('')}</table>
<div style="padding:20px 24px;text-align:center">
<a href="${ADMIN_PANEL_URL}" style="display:inline-block;background:#F97316;color:#ffffff;text-decoration:none;font-weight:900;padding:12px 28px;border-radius:12px;border:1.5px solid #141517">فتح لوحة الأدمن</a>
${wa ? `<div style="margin-top:12px"><a href="${wa}" style="color:#C2410C;font-weight:900;text-decoration:none">مراسلة العميل على واتساب</a></div>` : ''}
</div>
</div></body></html>`;
  return {
    subject: `طلب متجر جديد #${order.orderCode} — ${order.brandName} (${amountLabel})`,
    html,
    text: [`طلب متجر جديد #${order.orderCode}`, ...rows.map(([k, v]) => `${k}: ${v}`), `لوحة الأدمن: ${ADMIN_PANEL_URL}`].join('\n'),
    emailJsParams: {
      owner_name: 'Sketch Order',
      store_name: order.brandName,
      order_id: order.orderCode,
      customer_name: order.clientName,
      customer_phone: order.whatsapp,
      customer_address: order.governorate || '—',
      items: [
        `الباقة: ${order.planName}`,
        `القالب: ${order.templateName}`,
        `رابط المتجر: ${storeUrl}`,
        `إيصال التحويل: موجود في لوحة الأدمن`,
        `طريقة الدفع: ${paymentLabel}`,
      ].join('\n'),
      total: amountLabel,
      order_link: storeUrl,
      portal_link: ADMIN_PANEL_URL,
      reply_to: order.customerEmail,
    },
  };
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSameOrigin(req)) {
    res.status(403).json({ ok: false, errorCode: 'cross_origin', messageAr: 'طلب من مصدر غير مسموح.' });
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'طريقة الطلب مش مدعومة.' });
    return;
  }
  const body = parseBody(req);
  if (!body) {
    res.status(400).json({ ok: false, errorCode: 'malformed', messageAr: 'بيانات الطلب مش سليمة.' });
    return;
  }
  const { order, errors } = validate(body);
  if (!order) {
    res.status(400).json({
      ok: false,
      errorCode: 'validation',
      messageAr: 'في بيانات ناقصة أو مش صحيحة في الطلب.',
      errors,
    });
    return;
  }

  const cfg = supabaseServiceConfig();
  if (!cfg) {
    // Honest failure — NEVER fake success. The client keeps its
    // localStorage/WhatsApp fallback until the key is configured.
    res.status(503).json({
      ok: false,
      savedToCloud: false,
      errorCode: 'missing_service_role',
      messageAr:
        'حفظ الطلب على السيرفر مش مهيأ لسه (SUPABASE_SERVICE_ROLE_KEY ناقص في Vercel) — الطلب ما اتحفظش أونلاين.',
      orderCode: order.orderCode,
    });
    return;
  }

  const warnings: string[] = [];
  try {
    // Idempotent retry / slug-taken checks against the source of truth.
    const byCode = await supabaseRest(
      cfg,
      `website_orders?display_id=eq.${encodeURIComponent(order.orderCode)}&select=id,display_id,subdomain,status&limit=1`,
    );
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
        ok: false,
        savedToCloud: false,
        errorCode: 'order_code_taken',
        messageAr: 'رقم الطلب مستخدم لطلب تاني — جرّب تاني.',
      });
      return;
    }
    const bySlug = await supabaseRest(
      cfg,
      `website_orders?subdomain=eq.${encodeURIComponent(order.subdomain)}&select=display_id&limit=1`,
    );
    if (bySlug.ok && Array.isArray(bySlug.data) && bySlug.data.length) {
      res.status(409).json({
        ok: false,
        savedToCloud: false,
        errorCode: 'slug_taken',
        messageAr: 'رابط المتجر ده محجوز لطلب تاني — اختار رابط مختلف.',
      });
      return;
    }

    const rowUuid = globalThis.crypto.randomUUID();
    const receipt = await storeReceipt(cfg, order, rowUuid);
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
      original_amount: order.originalAmount,
      discount_pct: order.discountPct,
      status: 'pending_review',
      store_config: order.storeConfig,
    };
    const insertRow = (row: Record<string, unknown>) =>
      supabaseRest(
        cfg,
        'website_orders',
        { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) },
        20000,
      );
    let insert = await insertRow(websiteRow);
    if (!insert.ok && (insert.status === 400 || insert.status === 413 || insert.status === 0)) {
      // Pre-migration DB (promo/store_config columns absent) or an
      // oversized store_config timing out: retry without the
      // optional columns, same as the client flow. A check-
      // constraint failure (e.g. payment_method) will fail again
      // and surface below with its real code.
      const { store_config: _sc, promo_code: _pc, original_amount: _oa, discount_pct: _dp, ...core } =
        websiteRow;
      const retry = await insertRow(core);
      if (retry.ok) {
        insert = retry;
        warnings.push('الطلب اتحفظ من غير أعمدة البرومو/إعدادات الاستوديو (المايجريشن لسه ما اتطبقش).');
      } else {
        insert = retry;
      }
    }
    if (!insert.ok) {
      const detail = supabaseErrorDetail(insert);
      // Redacted: PostgREST code/message only, never keys or payload.
      console.error(
        `[orders/submit] website_orders insert failed order=${order.orderCode} http=${insert.status} code=${detail.code} message=${detail.message}`,
      );
      const conflict = insert.status === 409;
      const paymentConstraint =
        detail.code === '23514' && /payment_method/.test(detail.message);
      res.status(conflict ? 409 : 502).json({
        ok: false,
        savedToCloud: false,
        errorCode: conflict
          ? 'slug_taken'
          : paymentConstraint
            ? 'payment_method_constraint'
            : 'save_failed',
        messageAr: conflict
          ? 'رابط المتجر أو رقم الطلب محجوز — اختار رابط مختلف وحاول تاني.'
          : paymentConstraint
            ? 'قاعدة البيانات رفضت طريقة الدفع المختارة — جرّب طريقة الدفع التانية أو كلّمنا واتساب.'
            : 'حفظ الطلب على السيرفر فشل — الطلب ما اتحفظش، حاول تاني.',
        orderCode: order.orderCode,
        detail: { httpStatus: insert.status, dbCode: detail.code, dbMessage: detail.message },
      });
      return;
    }

    // 2-4. Mirrors. The order is saved; failures here are warnings,
    // never a lost order and never a fake all-synced claim.
    const sync = { websiteOrders: true, adminOrders: false, merchantStore: false, customer: false };

    const adminInsert = await supabaseRest(
      cfg,
      'admin_orders?on_conflict=order_code',
      {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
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
        }),
      },
    );
    sync.adminOrders = adminInsert.ok;
    if (!adminInsert.ok) warnings.push('نسخة الطلب في لوحة الأدمن (admin_orders) ما اتحفظتش — الطلب الأساسي محفوظ.');

    // tenant_stores pending. resolution=ignore-duplicates: an
    // existing (possibly live) store row is NEVER downgraded.
    const storeInsert = await supabaseRest(
      cfg,
      'tenant_stores?on_conflict=subdomain',
      {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: JSON.stringify({
          subdomain: order.subdomain,
          brand_name: order.brandName,
          owner_name: order.clientName,
          owner_phone: order.whatsapp,
          owner_email: order.customerEmail || null,
          plan_tier: order.plan,
          status: 'pending',
          template_id: order.templateId,
          store_config: order.storeConfig ?? {},
        }),
      },
    );
    sync.merchantStore = storeInsert.ok;
    if (!storeInsert.ok) warnings.push('سجل المتجر المعلّق (tenant_stores) ما اتعملش — هيتعمل وقت الاعتماد.');

    if (order.customerEmail) {
      // Atomic counter/slug merge via RPC when the migration has run;
      // plain upsert (no counter bump) before that.
      const rpc = await supabaseRest(cfg, 'rpc/upsert_admin_customer', {
        method: 'POST',
        body: JSON.stringify({
          p_full_name: order.clientName,
          p_email: order.customerEmail,
          p_phone_whatsapp: order.whatsapp,
          p_city: order.governorate || null,
          p_amount_egp: order.amount,
          p_store_slug: order.subdomain,
        }),
      });
      if (rpc.ok) {
        sync.customer = true;
      } else {
        const upsert = await supabaseRest(cfg, 'admin_customers?on_conflict=email', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({
            full_name: order.clientName,
            email: order.customerEmail,
            phone_whatsapp: order.whatsapp,
            city: order.governorate || null,
            stores_slugs: [order.subdomain],
            last_order_at: new Date().toISOString(),
          }),
        });
        sync.customer = upsert.ok;
        if (upsert.ok) warnings.push('بيانات العميل اتحفظت من غير تحديث العدّادات (مايجريشن المزامنة لسه ما اتطبقش).');
      }
    } else {
      warnings.push('مفيش إيميل للعميل — سجل العميل في لوحة الأدمن ما اتعملش.');
    }
    if (order.customerEmail && !sync.customer) {
      warnings.push('سجل العميل في لوحة الأدمن (admin_customers) ما اتحفظش — الطلب الأساسي محفوظ.');
    }

    // Non-blocking email; flag reflects ACTUAL delivery channel.
    const mail = orderEmail(order, receipt.adminReceiptUrl);
    const email = await sendNotificationEmail({
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      replyTo: order.customerEmail,
      copyToOwner: true,
      emailJsParams: mail.emailJsParams,
    });
    if (sync.adminOrders) {
      await markEmailNotified('admin_orders', 'order_code', order.orderCode, email.ok, email.provider);
    }
    if (!email.ok && email.errorAr) warnings.push(email.errorAr);

    res.status(200).json({
      ok: true,
      savedToCloud: true,
      orderCode: order.orderCode,
      sync,
      email: { notified: email.ok, provider: email.provider, deliveredTo: email.deliveredTo },
      warnings,
    });
  } catch (err) {
    console.error(
      `[orders/submit] unexpected failure order=${order.orderCode}: ${err instanceof Error ? err.message : 'unknown'}`,
    );
    res.status(502).json({
      ok: false,
      savedToCloud: false,
      errorCode: 'save_failed',
      messageAr: 'حصلت مشكلة أثناء حفظ الطلب على السيرفر — حاول تاني.',
      orderCode: order.orderCode,
    });
  }
}
