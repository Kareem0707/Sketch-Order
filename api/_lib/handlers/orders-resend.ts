// Sketch Order — order resend / re-sync (M2, 2026-12-13).
// POST /api/orders/resend — Vercel serverless function, service-role
// only. The admin panel's "إعادة إرسال" button calls this to heal an
// order that may exist in only some of the places the platform reads
// it from, and to re-send the admin email:
//
//   1. website_orders  — source of truth. Existing row: only
//      resend_count+1 / last_resent_at are patched (status and every
//      other field are NEVER overwritten). Missing row (order lived
//      only in the admin mirror / payload): inserted from the merged
//      data, schema-resilient minimal retry on PGRST204/42703.
//   2. admin_orders    — mirror upsert by order_code with
//      resend_count+1 + last_resent_at. An existing status
//      (approved/rejected/archived) is preserved, never reset.
//   3. tenant_stores   — insert-ignore pending store; a live store
//      is never downgraded.
//   4. admin_customers + user_profiles — merge upsert by email
//      WITHOUT bumping order counters (a resend is not a new order).
//   A payload receipt data URL is uploaded to the PRIVATE
//   order-receipts (+ legacy receipts) buckets, not just mirrored.
// FIX4 (2026-12-13): writes go through getAdminSupabase() (service
// role only) and every DB failure answers the exact
// { stage, code, message, details, hint, messageAr }; «صلاحيات
// قاعدة البيانات» appears ONLY for 42501/RLS (see _lib/server.ts).
//   5. Admin email     — shared M3 builder, subject/heading say
//      إعادة إرسال, receipt as CID attachment (payload data URL, or
//      downloaded server-side from the PRIVATE receipt buckets —
//      never a public URL), reply_to customer, top CTA deep-links
//      to the order in the admin panel.
//
// Data merge precedence: website_orders > admin_orders > payload.
// A bare { orderCode } works when the order is in the DB; a full
// payload (same aliases as /api/orders/submit) can resurrect an
// order that never reached the DB.
//
// Auth: same-origin; when an Authorization bearer token is sent it
// must belong to THE platform admin (verifyAdminRequest) or 403.
// (No token = same-origin only, same residual as notify-admin-order;
// the frontend should send the admin session token when it has one.)
//
// Contract:
//   POST { orderCode, order?: {...submit aliases}, receiptDataUrl? }
//   Flat payloads are equally accepted (the مواقعي ResendOrderButton
//   sends one): { orderCode, storeName, storeSlug, templateSlug,
//   planId, amountEgp, paymentMethod, customerName, customerEmail,
//   customerPhone, receiptUrl, notes, studioConfig } where
//   receiptUrl may be a data URL, a private-bucket storage path, or
//   a short https URL (mirror only — never emailed / fetched).
//   -> 200 { ok:true, orderCode, resendCount, lastResentAt,
//            resendCountPersisted, sync:{websiteOrders,adminOrders,
//            tenantStore}, email:{notified,provider,deliveredTo,
//            receiptAttached}, emailSent (= email.notified alias),
//            messageAr, warnings[] }
//        (ok:true = re-synced; email.notified says whether the
//         email actually went out — check it, not just ok)
//   -> 400 malformed/validation, 403 cross-origin/non-admin token,
//      404 order not found anywhere + payload too thin to rebuild,
//      409 slug owned by a different order, 502 exact DB error
//      { stage, code, details, messageAr }, 503 { stage:'env', ... }.
//   Zero unhandled 500s.

import {
  EMAIL_RE,
  ORDER_CODE_RE,
  dbError,
  dbErrorBody,
  envNotConfiguredBody,
  formatDbError,
  getAdminSupabase,
  header,
  isSameOrigin,
  markEmailNotified,
  parseBody,
  str,
  supabaseInsertResilient,
  supabaseRest,
  supabaseStorageDownloadBase64,
  supabaseStorageUploadDetailed,
  syncCustomerRecords,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import { verifyAdminRequest } from '../auth-verify.ts';
import { sendAdminOrderEmail } from '../send-admin-order-email.ts';

const PLAN_NAMES: Record<string, string> = {
  standard: 'الأساسية (Standard)',
  economy: 'الأساسية (Standard)',
  pro: 'الاحترافية (Pro)',
  custom: 'المخصصة (Custom)',
  custom_3d: 'المخصصة (Custom)',
};
const ADMIN_PLAN_IDS: Record<string, string> = {
  standard: 'economy',
  economy: 'economy',
  pro: 'pro',
  custom: 'custom_3d',
  custom_3d: 'custom_3d',
};

interface MergedOrder {
  orderCode: string;
  clientName: string;
  customerEmail: string;
  whatsapp: string;
  brandName: string;
  subdomain: string;
  plan: string; // standard | pro | custom
  planName: string;
  amount: number | null;
  originalAmount: number | null;
  discountPct: number | null;
  promoCode: string;
  templateId: string;
  templateName: string;
  paymentMethod: string; // instapay | vodafone_cash
  transactionRef: string;
  notes: string;
  governorate: string;
  status: string;
  createdAt: string;
  receiptName: string;
  storeConfig: Record<string, unknown> | null;
}

function numOrNull(v: unknown): number | null {
  const n = typeof v === 'number' ? v : Number(str(v).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function normalizePlan(raw: string): string {
  switch (raw.toLowerCase()) {
    case 'economy':
      return 'standard';
    case 'custom_3d':
      return 'custom';
    case 'standard':
    case 'pro':
    case 'custom':
      return raw.toLowerCase();
    default:
      return '';
  }
}

type Row = Record<string, unknown>;

async function fetchOne(
  cfg: SupabaseConfig,
  path: string,
): Promise<{ row: Row | null; failed: boolean; status: number; data: unknown }> {
  const res = await supabaseRest(cfg, path);
  if (!res.ok) return { row: null, failed: res.status >= 400, status: res.status, data: res.data };
  const row = Array.isArray(res.data) && res.data.length ? (res.data[0] as Row) : null;
  return { row, failed: false, status: res.status, data: res.data };
}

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
    // A sent credential must be THE platform admin's (HMAC login
    // token or kelshafie8743@gmail.com Supabase JWT — M3 lock);
    // no credential = same-origin only (customer resend path).
    const isAdminResend =
      Boolean(header(req, 'authorization') || header(req, 'x-admin-session')) &&
      (await verifyAdminRequest(req)).ok;
    if (
      (header(req, 'authorization') || header(req, 'x-admin-session')) &&
      !isAdminResend
    ) {
      res.status(403).json({
        ok: false, stage: 'auth', code: 'not_admin', details: 'Bearer token is not a platform admin',
        errorCode: 'not_admin', messageAr: 'إعادة الإرسال للأدمن بس.',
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
    const payload: Row =
      body.order && typeof body.order === 'object' ? { ...body, ...(body.order as Row) } : body;
    const orderCode = str(payload.orderCode ?? payload.id ?? payload.display_id, 40).toUpperCase();
    if (!ORDER_CODE_RE.test(orderCode)) {
      res.status(400).json({
        ok: false, stage: 'validation', code: 'invalid_order_code',
        details: 'orderCode must match SK-XXXXXX', errorCode: 'validation',
        messageAr: 'رقم الطلب لازم يكون بصيغة SK-XXXXXX.',
      });
      return;
    }
    orderCodeForError = orderCode;

    const cfg = getAdminSupabase();
    if (!cfg) {
      res.status(503).json(envNotConfiguredBody({ orderCode }));
      return;
    }

    const warnings: string[] = [];

    // --- Load every existing copy (truth first) --------------------
    const website = await fetchOne(
      cfg,
      `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&select=*&limit=1`,
    );
    if (website.failed) {
      const err = dbError('website_orders_lookup', { ok: false, status: website.status, data: website.data });
      res.status(502).json(dbErrorBody(err, { errorCode: 'resend_failed', orderCode }));
      return;
    }
    const admin = await fetchOne(
      cfg,
      `admin_orders?order_code=eq.${encodeURIComponent(orderCode)}&select=*&limit=1`,
    );
    if (admin.failed) {
      const err = dbError('admin_orders_lookup', { ok: false, status: admin.status, data: admin.data });
      warnings.push(`قراءة نسخة لوحة الأدمن (admin_orders) فشلت ${formatDbError(err)} — هنكمل من الطلب الأساسي.`);
    }
    const w = website.row;
    const a = admin.row;

    // Server-side 60s cooldown (QA Stage2 — the client cooldown in
    // MyStoreLifecycle is bypassable by a direct call). Platform
    // admin resends are exempt (healing a stuck order).
    const RESEND_COOLDOWN_MS = 60_000;
    if (!isAdminResend && (w || a)) {
      const lastResentAt = Math.max(
        Date.parse(str(w?.last_resent_at, 40)) || 0,
        Date.parse(str(a?.last_resent_at, 40)) || 0,
      );
      const waitMs = lastResentAt + RESEND_COOLDOWN_MS - Date.now();
      if (lastResentAt > 0 && waitMs > 0) {
        res.status(429).json({
          ok: false, stage: 'cooldown', code: 'resend_cooldown',
          errorCode: 'resend_cooldown', orderCode,
          retryAfterSeconds: Math.ceil(waitMs / 1000),
          messageAr: `إعادة الإرسال متاحة بعد ${Math.ceil(waitMs / 1000)} ثانية.`,
        });
        return;
      }
    }

    // --- Merge: website_orders > admin_orders > payload ------------
    const storeConfigRaw =
      w?.store_config ?? payload.customStoreConfig ?? payload.storeConfig ?? payload.studioConfig;
    const storeConfig =
      storeConfigRaw && typeof storeConfigRaw === 'object'
        ? (storeConfigRaw as Record<string, unknown>)
        : null;
    const plan =
      normalizePlan(str(w?.selected_plan)) ||
      normalizePlan(str(a?.plan_id)) ||
      normalizePlan(str(payload.selectedPlan ?? payload.plan ?? payload.plan_id ?? payload.planId));
    const paymentRaw = str(
      w?.payment_method ?? a?.payment_method ?? payload.paymentMethod ?? payload.payment_method, 40,
    ).toLowerCase();
    const order: MergedOrder = {
      orderCode,
      clientName: str(w?.client_name ?? a?.customer_name ?? payload.clientName ?? payload.customerName ?? payload.customer_name, 120),
      customerEmail: str(w?.customer_email ?? a?.customer_email ?? payload.customerEmail ?? payload.email ?? payload.customer_email, 200).toLowerCase(),
      whatsapp: str(w?.whatsapp_number ?? a?.customer_phone ?? payload.whatsappNumber ?? payload.whatsapp ?? payload.customerPhone ?? payload.whatsapp_number, 32),
      brandName: str(w?.brand_name ?? a?.store_name ?? payload.brandName ?? payload.storeName ?? payload.brand_name ?? payload.store_name, 120),
      subdomain: str(w?.subdomain ?? a?.store_slug ?? payload.subdomain ?? payload.storeSlug ?? payload.slug, 63)
        .toLowerCase()
        .replace(/\.sketchorder\.(com|store)$/, '')
        .replace(/\.store$/, ''),
      plan,
      planName:
        str(w?.plan_name ?? payload.planName ?? payload.plan_name, 120) ||
        PLAN_NAMES[plan] ||
        str(payload.planName, 120),
      amount: numOrNull(w?.amount ?? a?.amount_egp ?? payload.amount ?? payload.amountEgp),
      originalAmount: numOrNull(w?.original_amount ?? a?.original_amount_egp ?? payload.originalAmount),
      discountPct: numOrNull(w?.discount_pct ?? a?.discount_pct ?? payload.discountPct),
      promoCode: str(w?.promo_code ?? payload.promoCode ?? payload.promo_code, 60),
      templateId: str(w?.template_id ?? a?.template_slug ?? payload.templateId ?? payload.template_id ?? payload.templateSlug, 80),
      templateName: str(w?.template_name ?? payload.templateName ?? payload.template_name, 80),
      paymentMethod: paymentRaw === 'vodafone_cash' ? 'vodafone_cash' : 'instapay',
      transactionRef: str(w?.transaction_ref ?? payload.transactionRef ?? payload.transaction_ref, 120),
      notes: str(w?.notes ?? payload.notes, 1000),
      governorate: str(payload.governorate ?? storeConfig?.governorate, 80),
      status: str(w?.status ?? a?.status, 40),
      createdAt: str(w?.created_at ?? a?.created_at, 60),
      receiptName: str(w?.receipt_name ?? payload.receiptName ?? payload.receiptImageName, 160),
      storeConfig,
    };
    if (!order.templateName) order.templateName = order.templateId;
    if (order.customerEmail && !EMAIL_RE.test(order.customerEmail)) order.customerEmail = '';

    const rebuildable =
      order.clientName.length >= 2 &&
      order.brandName.length >= 2 &&
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(order.subdomain) &&
      Boolean(order.plan) &&
      Boolean(order.templateId) &&
      order.whatsapp.replace(/\D/g, '').length >= 11;
    if (!w && !a && !rebuildable) {
      res.status(404).json({
        ok: false, stage: 'lookup', code: 'order_not_found',
        details: `No website_orders/admin_orders row for ${orderCode} and payload lacks the fields to rebuild it`,
        errorCode: 'order_not_found',
        messageAr: 'الطلب مش موجود على السيرفر والبيانات المبعوتة مش كفاية لإعادة بنائه.',
        orderCode,
      });
      return;
    }
    if (!rebuildable && !w) {
      // Mirror exists but is too thin to rebuild the truth row.
      warnings.push('بيانات الطلب ناقصة لإعادة بناء السجل الأساسي — هنحدّث المرآة ونبعت الإيميل بس.');
    }

    // --- Payload receipt: parse + upload to PRIVATE buckets -------
    // receiptUrl (flat frontend) may be a data URL, a private-bucket
    // storage path, or a short https URL; receiptDataUrl is data only.
    const payloadReceiptRaw = str(
      payload.receiptDataUrl ??
        payload.receiptImageUrl ??
        payload.receiptUrl ??
        body.receiptDataUrl ??
        body.receiptUrl,
      3_000_001,
    );
    const payloadReceiptDataUrl = payloadReceiptRaw.startsWith('data:')
      ? payloadReceiptRaw
      : '';
    const payloadReceiptPath =
      payloadReceiptRaw &&
      !payloadReceiptDataUrl &&
      !payloadReceiptRaw.startsWith('https://') &&
      payloadReceiptRaw.length <= 500
        ? payloadReceiptRaw
        : '';
    const payloadReceiptHttps =
      payloadReceiptRaw.startsWith('https://') && payloadReceiptRaw.length <= 500
        ? payloadReceiptRaw
        : '';
    // Upload a fresh payload receipt into the private buckets (same
    // layout as submit) so the mirror stores a storage PATH, not a
    // multi-hundred-KB data URL. Failure is an exact warning; the
    // data URL still rides the mirror + email CID as fallback.
    let uploadedReceiptPath = '';
    let uploadedLegacyPath = '';
    const receiptMatch =
      /^data:(image\/(?:png|jpeg|jpg|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(
        payloadReceiptDataUrl,
      );
    if (receiptMatch) {
      const mime = receiptMatch[1] === 'image/jpg' ? 'image/jpeg' : receiptMatch[1];
      const ext = mime === 'application/pdf' ? 'pdf' : mime.split('/')[1];
      const safeName =
        (order.receiptName || `receipt.${ext}`).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) ||
        `receipt.${ext}`;
      const bytes = new Uint8Array(Buffer.from(receiptMatch[2], 'base64'));
      const primaryPath = `${orderCode}/${safeName}`;
      const legacyPath = `receipts/${orderCode}/${safeName}`;
      const [primary, legacy] = await Promise.all([
        supabaseStorageUploadDetailed(cfg, 'order-receipts', primaryPath, bytes, mime),
        supabaseStorageUploadDetailed(cfg, 'receipts', legacyPath, bytes, mime),
      ]);
      if (primary.ok) uploadedReceiptPath = primaryPath;
      else {
        warnings.push(
          `رفع الإيصال للتخزين الخاص (order-receipts) فشل [${primary.code}]: ${primary.message} — الإيصال هيتحفظ مع مرآة الأدمن وهيتبعت مرفقاً في الإيميل.`,
        );
      }
      if (legacy.ok) uploadedLegacyPath = legacyPath;
      else if (primary.ok) {
        warnings.push(
          `نسخة الإيصال في receipts القديمة فشلت [${legacy.code}]: ${legacy.message} — النسخة الأساسية في order-receipts سليمة.`,
        );
      }
    }

    const prevCount = Math.max(
      Number(w?.resend_count) || 0,
      Number(a?.resend_count) || 0,
    );
    const resendCount = prevCount + 1;
    const lastResentAt = new Date().toISOString();
    const sync = {
      websiteOrders: false, adminOrders: false, tenantStore: false,
      customer: false, userProfile: false,
    };
    let resendCountPersisted = false;

    // --- 1. website_orders (truth) ---------------------------------
    if (w) {
      // Patch ONLY the resend bookkeeping; status/fields untouched.
      const patch = await supabaseRest(
        cfg,
        `website_orders?display_id=eq.${encodeURIComponent(orderCode)}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ resend_count: resendCount, last_resent_at: lastResentAt }),
        },
      );
      sync.websiteOrders = true; // the truth row exists either way
      if (patch.ok) {
        resendCountPersisted = true;
      } else {
        const err = dbError('website_orders_resend_patch', patch);
        warnings.push(
          `عدّاد إعادة الإرسال ما اتسجلش في الطلب الأساسي ${formatDbError(err)} — شغّل supabase/fix-orders-and-storage.sql.`,
        );
      }
      // Backfill the legacy receipt path when this resend brought a
      // receipt the truth row never had (never overwrite an existing
      // one). Best-effort with the exact error as a warning.
      if (uploadedLegacyPath && !str(w.receipt_path, 500)) {
        const receiptPatch = await supabaseRest(
          cfg,
          `website_orders?display_id=eq.${encodeURIComponent(orderCode)}`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({
              receipt_path: uploadedLegacyPath,
              receipt_name: order.receiptName || null,
            }),
          },
        );
        if (!receiptPatch.ok) {
          const err = dbError('website_orders_receipt_patch', receiptPatch);
          warnings.push(`ربط الإيصال بالطلب الأساسي فشل ${formatDbError(err)} — الإيصال محفوظ في order-receipts ومرآة الأدمن.`);
        }
      }
    } else if (rebuildable) {
      // Slug owned by a DIFFERENT order? Never steal it.
      const slugOwner = await fetchOne(
        cfg,
        `website_orders?subdomain=eq.${encodeURIComponent(order.subdomain)}&select=display_id&limit=1`,
      );
      if (slugOwner.row && str(slugOwner.row.display_id).toUpperCase() !== orderCode) {
        res.status(409).json({
          ok: false, stage: 'website_orders_lookup', code: 'slug_taken',
          details: `subdomain ${order.subdomain} belongs to ${str(slugOwner.row.display_id)}`,
          errorCode: 'slug_taken',
          messageAr: 'رابط المتجر ده محجوز لطلب تاني — ما ينفعش إعادة بناء الطلب عليه.',
          orderCode,
        });
        return;
      }
      const full: Row = {
        display_id: orderCode,
        client_name: order.clientName,
        customer_email: order.customerEmail || null,
        whatsapp_number: order.whatsapp,
        brand_name: order.brandName,
        subdomain: order.subdomain,
        selected_plan: order.plan,
        plan_name: order.planName || PLAN_NAMES[order.plan],
        amount: order.amount,
        template_id: order.templateId,
        template_name: order.templateName,
        payment_method: order.paymentMethod,
        transaction_ref: order.transactionRef || null,
        receipt_path: uploadedLegacyPath || null, // private receipts bucket path when uploaded
        receipt_name: order.receiptName || null,
        notes: order.notes || null,
        promo_code: order.promoCode || null,
        original_amount: order.originalAmount,
        discount_pct: order.discountPct,
        status: 'pending_review',
        store_config: order.storeConfig,
        resend_count: resendCount,
        last_resent_at: lastResentAt,
      };
      const minimal: Row = {
        display_id: orderCode,
        client_name: order.clientName,
        customer_email: order.customerEmail || null,
        whatsapp_number: order.whatsapp,
        brand_name: order.brandName,
        subdomain: order.subdomain,
        selected_plan: order.plan,
        plan_name: order.planName || PLAN_NAMES[order.plan],
        amount: order.amount,
        template_id: order.templateId,
        template_name: order.templateName,
        payment_method: order.paymentMethod,
        status: 'pending_review',
      };
      const inserted = await supabaseInsertResilient(cfg, 'website_orders', full, minimal, {
        timeoutMs: 20000,
      });
      sync.websiteOrders = inserted.result.ok;
      if (inserted.result.ok && !inserted.usedMinimal) resendCountPersisted = true;
      if (inserted.usedMinimal) {
        warnings.push('الطلب الأساسي اتعاد بناؤه بالبيانات الأساسية بس (المايجريشن لسه ما اتطبقش).');
      }
      if (!inserted.result.ok) {
        const err = dbError('website_orders_insert', inserted.result);
        console.error(`[orders/resend] website_orders rebuild failed order=${orderCode} code=${err.code} details=${err.details}`);
        res.status(inserted.result.status === 409 || err.code === '23505' ? 409 : 502).json(
          dbErrorBody(err, { errorCode: 'resend_failed', orderCode }),
        );
        return;
      }
    }

    // --- 2. admin_orders mirror (+ resend bookkeeping) -------------
    const adminReceiptUrl = str(a?.receipt_url, 3_000_000);
    const adminFull: Row = {
      order_code: orderCode,
      customer_name: order.clientName || null,
      customer_email: order.customerEmail || null,
      customer_phone: order.whatsapp || null,
      store_name: order.brandName || null,
      store_slug: order.subdomain || null,
      plan_id: ADMIN_PLAN_IDS[order.plan] ?? null,
      template_slug: order.templateId || null,
      amount_egp: order.amount,
      original_amount_egp: order.originalAmount,
      discount_pct: order.discountPct,
      payment_method: order.paymentMethod,
      receipt_url:
        uploadedReceiptPath ||
        (adminReceiptUrl && adminReceiptUrl.length <= 500 ? adminReceiptUrl : '') ||
        payloadReceiptDataUrl ||
        payloadReceiptHttps ||
        adminReceiptUrl ||
        payloadReceiptPath ||
        null,
      // Preserve an existing workflow status; only new mirrors pend.
      ...(a ? {} : { status: 'pending' }),
      resend_count: resendCount,
      last_resent_at: lastResentAt,
    };
    const adminMinimal: Row = {
      order_code: orderCode,
      customer_name: order.clientName || null,
      customer_email: order.customerEmail || null,
      customer_phone: order.whatsapp || null,
      store_name: order.brandName || null,
      store_slug: order.subdomain || null,
      plan_id: ADMIN_PLAN_IDS[order.plan] ?? null,
      template_slug: order.templateId || null,
      amount_egp: order.amount,
      payment_method: order.paymentMethod,
      ...(a ? {} : { status: 'pending' }),
    };
    const adminUpsert = await supabaseInsertResilient(
      cfg, 'admin_orders?on_conflict=order_code', adminFull, adminMinimal,
      { prefer: 'resolution=merge-duplicates,return=minimal' },
    );
    sync.adminOrders = adminUpsert.result.ok;
    if (adminUpsert.result.ok && !adminUpsert.usedMinimal) resendCountPersisted = true;
    if (adminUpsert.usedMinimal) {
      warnings.push('مرآة لوحة الأدمن اتحدّثت من غير عدّاد إعادة الإرسال (أعمدة resend لسه مش في قاعدة البيانات — شغّل supabase/fix-orders-and-storage.sql).');
    }
    if (!sync.adminOrders) {
      const err = dbError('admin_orders_upsert', adminUpsert.result);
      warnings.push(`نسخة الطلب في لوحة الأدمن (admin_orders) ما اتحدّثتش ${formatDbError(err)} — الطلب الأساسي سليم.`);
    }

    // --- 3. tenant_stores (insert-ignore; never downgrade) ---------
    if (order.subdomain && order.plan && order.templateId) {
      const storeFull: Row = {
        subdomain: order.subdomain,
        brand_name: order.brandName || order.subdomain,
        owner_name: order.clientName || order.brandName || order.subdomain,
        owner_phone: order.whatsapp,
        owner_email: order.customerEmail || null,
        plan_tier: order.plan,
        status: 'pending',
        template_id: order.templateId,
        store_config: order.storeConfig ?? {},
      };
      const storeMinimal: Row = {
        subdomain: order.subdomain,
        brand_name: order.brandName || order.subdomain,
        owner_name: order.clientName || order.brandName || order.subdomain,
        owner_phone: order.whatsapp,
        plan_tier: order.plan,
        status: 'pending',
        template_id: order.templateId,
      };
      const storeUpsert = await supabaseInsertResilient(
        cfg, 'tenant_stores?on_conflict=subdomain', storeFull, storeMinimal,
        { prefer: 'resolution=ignore-duplicates,return=minimal' },
      );
      sync.tenantStore = storeUpsert.result.ok;
      if (!sync.tenantStore) {
        const err = dbError('tenant_stores_upsert', storeUpsert.result);
        warnings.push(`سجل المتجر (tenant_stores) ما اتأكدش ${formatDbError(err)} — هيتعمل وقت الاعتماد.`);
      }
    } else {
      warnings.push('بيانات المتجر ناقصة — سجل tenant_stores ما اتأكدش.');
    }

    // --- 4. admin_customers + user_profiles (no counter bump) -----
    const customerSync = await syncCustomerRecords(
      cfg,
      {
        name: order.clientName,
        email: order.customerEmail,
        phone: order.whatsapp,
        governorate: order.governorate,
        amount: order.amount,
        storeSlug: order.subdomain,
      },
      { countOrder: false },
    );
    sync.customer = customerSync.customer;
    sync.userProfile = customerSync.userProfile;
    warnings.push(...customerSync.warnings);

    if (!sync.websiteOrders && !sync.adminOrders) {
      res.status(502).json({
        ok: false, stage: 'resend_sync', code: 'sync_failed',
        message: 'website_orders and admin_orders both failed to sync; exact DB errors are in warnings',
        details: warnings.join(' | '),
        hint: 'Fix the exact DB error named in warnings, then resend again.',
        errorCode: 'resend_failed',
        messageAr: `إعادة مزامنة الطلب فشلت — السبب الدقيق في التحذيرات: ${warnings.join(' | ')}`,
        orderCode, sync, warnings,
      });
      return;
    }

    // --- 5. Receipt bytes for the CID attachment -------------------
    let receipt: { dataUrl?: string; base64?: string; contentType?: string; filename?: string } | null =
      null;
    if (payloadReceiptDataUrl.startsWith('data:')) {
      receipt = { dataUrl: payloadReceiptDataUrl, filename: order.receiptName || undefined };
    } else if (adminReceiptUrl.startsWith('data:')) {
      receipt = { dataUrl: adminReceiptUrl, filename: order.receiptName || undefined };
    } else {
      const candidates: [string, string][] = [];
      if (payloadReceiptPath) {
        // Flat receiptUrl path: bucket unknown (admin mirror uses
        // order-receipts, website_orders.receipt_path uses receipts).
        candidates.push(['order-receipts', payloadReceiptPath]);
        candidates.push(['receipts', payloadReceiptPath]);
      }
      if (adminReceiptUrl && !adminReceiptUrl.startsWith('https://')) {
        candidates.push(['order-receipts', adminReceiptUrl]);
      }
      const legacyPath = str(w?.receipt_path, 500);
      if (legacyPath) candidates.push(['receipts', legacyPath]);
      for (const [bucket, path] of candidates) {
        const file = await supabaseStorageDownloadBase64(cfg, bucket, path);
        if (file) {
          receipt = {
            base64: file.base64,
            contentType: file.contentType,
            filename: order.receiptName || path.split('/').pop(),
          };
          break;
        }
      }
      if (!receipt && candidates.length) {
        warnings.push('الإيصال ما اتجابش من التخزين الخاص — الإيميل هيشاور على لوحة الأدمن.');
      }
    }

    // --- 6. Email (إعادة إرسال) ------------------------------------
    const email = await sendAdminOrderEmail({
      orderCode,
      clientName: order.clientName,
      customerEmail: order.customerEmail,
      whatsapp: order.whatsapp,
      governorate: order.governorate,
      brandName: order.brandName,
      subdomain: order.subdomain,
      planName: order.planName || PLAN_NAMES[order.plan] || order.plan,
      templateName: order.templateName,
      paymentMethod: order.paymentMethod,
      amount: order.amount,
      originalAmount: order.originalAmount,
      discountPct: order.discountPct,
      promoCode: order.promoCode,
      transactionRef: order.transactionRef,
      notes: order.notes,
      status: order.status,
      createdAt: order.createdAt,
      receipt,
      resend: true,
      resendCount,
    });
    if (sync.adminOrders) {
      await markEmailNotified(
        'admin_orders', 'order_code', orderCode, email.ok, email.provider,
        email.ok ? null : email.errorAr || 'email_failed',
      );
    }
    if (sync.websiteOrders) {
      await markEmailNotified(
        'website_orders', 'display_id', orderCode, email.ok, email.provider,
        email.ok ? null : email.errorAr || 'email_failed',
      );
    }
    if (!email.ok && email.errorAr) warnings.push(email.errorAr);

    res.status(200).json({
      ok: true,
      orderCode,
      resendCount,
      lastResentAt,
      resendCountPersisted,
      sync,
      email: {
        notified: email.ok,
        provider: email.provider,
        deliveredTo: email.deliveredTo,
        receiptAttached: email.receiptAttached,
      },
      // Flat aliases the مواقعي ResendOrderButton reads.
      emailSent: email.ok,
      messageAr: email.ok
        ? 'تمت إعادة إرسال الطلب للأدمن بنجاح ✓'
        : 'تمت إعادة مزامنة الطلب، بس إيميل الأدمن ما اتبعتش — جرّب تاني بعد شوية أو كلّمنا واتساب.',
      warnings,
    });
  } catch (err) {
    console.error(
      `[orders/resend] unexpected failure order=${orderCodeForError}: ${err instanceof Error ? err.message : 'unknown'}`,
    );
    try {
      res.status(502).json({
        ok: false,
        stage: 'resend',
        code: 'unexpected_error',
        details: err instanceof Error ? err.message.slice(0, 300) : 'unknown error',
        errorCode: 'resend_failed',
        messageAr: 'حصلت مشكلة أثناء إعادة إرسال الطلب — حاول تاني.',
        ...(orderCodeForError ? { orderCode: orderCodeForError } : {}),
      });
    } catch {
      // Response already sent — nothing safe left to do.
    }
  }
}
