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
// Data merge precedence: website_orders > admin_orders > payload
// for identity fields. MONEY NEVER COMES FROM THE PAYLOAD (SEC-3,
// Wave 1): amount/original/discount are read from the DB rows, or
// re-derived from admin_pricing_plans + a DB-verified promo/
// referral when rebuilding an order that never reached the DB
// (same authoritative helpers as /api/orders/submit, incl. the
// atomic promo claim bound to the rebuilt order). Client-sent
// amountEgp/discountPct/etc. are ignored entirely.
//
// Auth (SEC-3): same-origin AND one of —
//   * platform admin (verifyAdminRequest: the HttpOnly
//     sketch_admin_session cookie ONLY, Stage 1 M5),
//     cooldown-exempt, or
//   * the order owner: Supabase JWT verified via auth.getUser whose
//     email matches the order's owner_email (website_orders.
//     customer_email, else admin_orders.customer_email, else —
//     rebuild only — the payload email the JWT must match).
// No credential / mismatched owner = 401/403, fail closed. There is
// no HMAC order-token infra to accept instead (admin-session HMAC
// is admin-only). Knowing an order code alone grants nothing:
// no receipt replacement (existing receipt is never overwritten),
// no money changes, no email spam (atomic CAS 60s cooldown below).
//
// Receipt: payload receipt may be a data URL (uploaded to the
// PRIVATE buckets, backfill only when the order has none), a
// private-bucket path for THIS order (order-receipts
// SK-XXXXXX/<file> or receipts/<id>/<file>), or an HTTPS URL on
// THIS project's Supabase storage for the order-receipts/receipts
// buckets. Anything else is rejected 400 — arbitrary URLs are
// never mirrored/emailed/fetched.
//
// Cooldown: customer resends claim the slot with an atomic
// conditional UPDATE (CAS on last_resent_at older than 60s or
// null, resend_count compare-and-swap) BEFORE any mutation/email;
// losing the race or a missing last_resent_at column fails closed
// (429 / 503 with a clear Arabic error), never open.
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
import { adminSessionCookieValue } from '../admin-session.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import { enforceTurnstile } from '../turnstile.ts';
import { sanitizeStoreConfigPaymentUrls } from '../payment-url-guard.ts';
import { sanitizeConfigCopyOverrides } from '../../../config/copy-overrides.ts';
import { planAllowsTemplate } from '../../../config/template-tiers.ts';
import { sanitizeImageOverrides } from '../../../config/image-overrides.ts';
import { normalizeStoreConfigContract } from '../../../config/store-config-contract.ts';
import { verifyBrandPreviewImagesInConfig } from '../upload-validation.ts';
import { rejectOversizedStoreConfig } from '../payload.ts';
import { sendAdminOrderEmail } from '../send-admin-order-email.ts';
import {
  createSupabaseAdminClient,
  createSupabaseAnonClient,
} from '../supabase-admin.ts';
import { normalizeEmail } from '../normalize.ts';
import {
  REFERRAL_DISCOUNT_PCT,
  recordReferralForOrder,
  validateReferralCode as validateReferral,
} from '../referral.ts';
import { isReferralCodeShape } from '../../../config/referral.ts';
import {
  isTerminalOrderStatus,
  normalizeGovernorateStrict,
  priceBreakdown,
  slugValidationError,
  templateIdValidationError,
} from '../order-validation.ts';
import {
  authoritativePlanPrice,
  claimPromoUse,
  releasePromoUse,
  type PromoClaim,
} from './orders-submit.ts';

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
  referralCode: string;
  referrerSlug: string;
  referrerOwnerEmail: string;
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

/** Verified Supabase JWT email via auth.getUser (never decode-trust). */
async function jwtEmail(req: ApiRequest): Promise<string> {
  const auth = header(req, 'authorization').trim();
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (bearer.length <= 20) return '';
  const client = createSupabaseAnonClient() ?? createSupabaseAdminClient();
  if (!client) return '';
  try {
    const { data, error } = await client.auth.getUser(bearer);
    if (error) return '';
    return normalizeEmail(data?.user?.email ?? '');
  } catch {
    return '';
  }
}

/**
 * Receipt allowlist (SEC-3). Returns the normalized private-bucket
 * path / own-storage HTTPS URL, '' for empty, or null to reject.
 * Data URLs are handled by the caller (uploaded, never mirrored
 * as a URL). HTTPS must be this project's Supabase storage object
 * URL for the order-receipts or receipts bucket.
 */
function allowlistedReceiptRef(
  cfg: SupabaseConfig,
  raw: string,
  orderCode: string,
): string | null {
  const value = raw.trim();
  if (!value) return '';
  if (value.length > 500) return null;
  if (value.startsWith('https://')) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    let base: URL;
    try {
      base = new URL(cfg.url);
    } catch {
      return null;
    }
    if (url.origin !== base.origin) return null;
    const m = /^\/storage\/v1\/object\/(?:public|sign|authenticated)\/(order-receipts|receipts)\/(.+)$/.exec(
      url.pathname,
    );
    if (!m) return null;
    const objectPath = decodeURIComponent(m[2] ?? '');
    // Order-receipts objects are keyed by order code; a receipt URL
    // for a DIFFERENT order is not this order's receipt.
    if (m[1] === 'order-receipts' && !objectPath.startsWith(`${orderCode}/`)) return null;
    if (objectPath.includes('..')) return null;
    return value;
  }
  if (value.startsWith('http://') || value.startsWith('//') || value.includes('://')) {
    return null;
  }
  // Private-bucket paths: order-receipts SK-XXXXXX/<file> (this
  // order only) or legacy receipts/<id>/<file>.
  if (new RegExp(`^${orderCode}/[A-Za-z0-9._-]+$`).test(value)) return value;
  if (/^receipts\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(value)) return value;
  return null;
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
    // Authz runs AFTER the order rows load (owner match needs the
    // stored owner_email) and BEFORE any mutation/email. See the
    // SEC-3 block below the row loads.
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
    // VER-01: same 512KB storeConfig cap as submit (Arabic 413).
    if (rejectOversizedStoreConfig(payload, res)) return;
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
    // WAVE 3 (SEC10): durable rate limit before row loads/emails.
    if (
      !(await enforceRateLimit(req, res, {
        bucket: 'orders-resend',
        limit: 10,
        windowSec: 600,
        identity: orderCode,
      }))
    ) {
      return;
    }

    // Module 1: Turnstile before row loads/mutation/email (the
    // manual resend buttons render the widget; see MyStoreLifecycle
    // + UnsyncedLocalOrderNotice).
    if (
      !(await enforceTurnstile(req, res, body, 'order_resend', {
        stage: 'captcha',
        code: 'captcha_failed',
        orderCode,
      }))
    ) {
      return;
    }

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
      console.error(`[orders/resend] admin read ${formatDbError(err)}`);
      warnings.push('قراءة نسخة لوحة الأدمن فشلت — هنكمل من الطلب الأساسي.');
    }
    const w = website.row;
    const a = admin.row;

    // --- Authz (SEC-3): admin OR verified order owner -------------
    const payloadEmail = normalizeEmail(
      str(payload.customerEmail ?? payload.email ?? payload.customer_email, 200),
    );
    const ownerEmail =
      normalizeEmail(str(w?.customer_email, 200)) ||
      normalizeEmail(str(a?.customer_email, 200)) ||
      // Rebuild only: no stored row, so the payload email is the
      // claimed owner and the JWT must match it exactly.
      payloadEmail;
    // Stage 1 M5: the admin exemption rides the session cookie
    // ONLY; Authorization is the order-owner (merchant) proof.
    const hasAdminCookie = Boolean(adminSessionCookieValue(req));
    const hasCredential = Boolean(header(req, 'authorization')) || hasAdminCookie;
    const isAdminResend =
      hasAdminCookie && (await verifyAdminRequest(req).catch(() => null))?.ok === true;
    let isOwnerResend = false;
    if (!isAdminResend) {
      const email = await jwtEmail(req);
      isOwnerResend = Boolean(email && ownerEmail && email === ownerEmail);
    }
    if (!isAdminResend && !isOwnerResend) {
      res.status(hasCredential ? 403 : 401).json({
        ok: false, stage: 'auth',
        code: hasCredential ? 'not_owner' : 'auth_required',
        details: hasCredential
          ? 'Credential is neither the platform admin nor the order owner'
          : 'No Authorization credential sent',
        errorCode: hasCredential ? 'not_owner' : 'auth_required',
        messageAr: hasCredential
          ? 'إعادة الإرسال متاحة لصاحب الطلب بس — سجّل دخولك بنفس إيميل الطلب وحاول تاني.'
          : 'لازم تسجّل دخولك بنفس إيميل الطلب عشان تعيد إرساله.',
        orderCode,
      });
      return;
    }

    // --- Merge: website_orders > admin_orders > payload ------------
    const storeConfigRaw =
      w?.store_config ?? payload.customStoreConfig ?? payload.storeConfig ?? payload.studioConfig;
    const storeConfigSanitized =
      storeConfigRaw && typeof storeConfigRaw === 'object'
        ? sanitizeConfigCopyOverrides(
            sanitizeStoreConfigPaymentUrls(storeConfigRaw as Record<string, unknown>),
          )
        : null;
    // QA: same server-side imageOverrides rules as submit (shared
    // config/image-overrides.ts caps) — a rebuild payload cannot
    // smuggle invalid/oversized replacements into the rebuilt row.
    const storeConfig = storeConfigSanitized
      ? (() => {
          const clean: Record<string, unknown> = { ...storeConfigSanitized };
          const overrides = sanitizeImageOverrides(clean.imageOverrides);
          if (overrides) clean.imageOverrides = overrides;
          else delete clean.imageOverrides;
          // STEP1-2 contract (same as submit): logoUrl bridge +
          // canvasCleared/enum normalization on the rebuilt row.
          return normalizeStoreConfigContract(clean);
        })()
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
      // SEC-3: money fields are DB-only. Payload amount/amountEgp/
      // originalAmount/discountPct are never read. Null here means
      // "re-derive from admin_pricing_plans" in the money block
      // below (rebuild, or an existing row that never stored one).
      amount: numOrNull(w?.amount ?? a?.amount_egp),
      originalAmount: numOrNull(w?.original_amount ?? a?.original_amount_egp),
      discountPct: numOrNull(w?.discount_pct ?? a?.discount_pct),
      // Existing order: promo identity is whatever was saved with
      // it. Rebuild: the payload code is a claim to validate
      // authoritatively below, never a discount by itself.
      promoCode: str(
        w?.promo_code ?? (w || a ? '' : payload.promoCode ?? payload.promo_code),
        60,
      ).toUpperCase(),
      referralCode: str(w?.referral_code, 60).toUpperCase(),
      referrerSlug: str(w?.referrer_slug, 80),
      referrerOwnerEmail: '',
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
    order.governorate = normalizeGovernorateStrict(order.governorate) || order.governorate;
    // FLOW-21: a rejected/cancelled order resubmitted by its owner
    // returns to pending with the NEW receipt — matched strictly by
    // order_code (the lookups above), never by subdomain.
    // DB-10: ONLY the truth row's terminal state flips back to
    // pending. A stale terminal admin mirror must never flip a
    // live/approved website order back to pending_review.
    // STEP1: ARCHIVED is final (soft-delete) — resend must never
    // resurrect it. Only rejected/cancelled resubmit to pending.
    const truthStatus = str(w?.status ?? a?.status, 40).toLowerCase();
    if ((w || a) && truthStatus === 'archived') {
      res.status(409).json({
        ok: false, stage: 'lookup', code: 'order_archived',
        errorCode: 'order_archived',
        messageAr: 'الطلب ده مؤرشف ومش متاح لإعادة الإرسال — ابدأ طلب جديد.',
        orderCode,
      });
      return;
    }
    const isRejectedResubmit = ['rejected', 'cancelled', 'canceled'].includes(truthStatus);
    if (order.plan === 'custom') {
      order.promoCode = '';
      order.referralCode = '';
      order.referrerSlug = '';
    }
    if (order.customerEmail && !EMAIL_RE.test(order.customerEmail)) order.customerEmail = '';

    const rebuildable =
      order.clientName.length >= 2 &&
      order.brandName.length >= 2 &&
      !slugValidationError(order.subdomain) &&
      Boolean(order.plan) &&
      !templateIdValidationError(order.templateId.toLowerCase()) &&
      Boolean(normalizeGovernorateStrict(order.governorate)) &&
      order.whatsapp.replace(/\D/g, '').length >= 11;
    if (!w && !a && !rebuildable) {
      res.status(404).json({
        ok: false, stage: 'lookup', code: 'order_not_found',
        details: 'order not rebuildable',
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

    // QA: Special templates are Pro-only — the rebuild path must
    // not bypass it. When this resend would CREATE the truth row
    // (no website_orders row) from a plan/template that did not
    // both come from the existing admin mirror, the merged
    // plan+template must pass planAllowsTemplate exactly like
    // submit. An existing order (truth row present, or a mirror
    // that already carries both fields) is grandfathered and
    // never re-validated — resending it stays possible.
    const planFromMirror = normalizePlan(str(a?.plan_id));
    const templateFromMirror = str(a?.template_slug, 80);
    const grandfatheredMirror = Boolean(a && planFromMirror && templateFromMirror);
    if (
      !w &&
      rebuildable &&
      !grandfatheredMirror &&
      !planAllowsTemplate(order.plan, order.templateId)
    ) {
      res.status(400).json({
        ok: false, stage: 'validation', code: 'special_requires_pro',
        details: 'plan/template mismatch',
        errorCode: 'special_requires_pro',
        messageAr: 'قوالب سبيشيال ضمن باقة برو فقط — اختار باقة برو عشان تكمل.',
        orderCode,
      });
      return;
    }

    // QA: a rebuild config claiming a different templateId than
    // the rebuilt order's template is rejected, same as submit.
    if (!w && rebuildable && storeConfig) {
      const claimed = storeConfig.templateId;
      if (claimed !== undefined && claimed !== null && claimed !== '') {
        const claimedId = typeof claimed === 'string' ? claimed.trim().toLowerCase() : '';
        if (!claimedId || claimedId !== order.templateId.trim().toLowerCase()) {
          res.status(400).json({
            ok: false, stage: 'validation', code: 'template_config_mismatch',
            errorCode: 'validation',
            messageAr: 'إعدادات المتجر مش مطابقة للقالب المختار — حدّث الصفحة واختار القالب من جديد.',
            orderCode,
          });
          return;
        }
      }
    }

    // QA (brand-preview magic bytes): a rebuild claiming own-
    // bucket brand URLs in its payload config gets the same
    // claim-time sniff + delete-on-mismatch as submit, before any
    // money/cooldown/receipt work. Existing orders are untouched.
    if (!w && rebuildable && storeConfig) {
      const brandCheck = await verifyBrandPreviewImagesInConfig(cfg, storeConfig);
      if (!brandCheck.ok) {
        res.status(brandCheck.reason === 'unavailable' ? 502 : 400).json({
          ok: false, stage: 'validation',
          code: brandCheck.reason === 'unavailable' ? 'brand_image_unavailable' : 'bad_brand_image',
          errorCode: 'validation',
          messageAr: brandCheck.reason === 'unavailable'
            ? 'تعذّر التأكد من صور البراند من السيرفر — إعادة الإرسال لم تتم، حاول تاني بعد لحظات.'
            : 'في صورة من صور البراند مش صورة سليمة (WebP أو JPEG أو PNG) — ارفعها من جديد وحاول تاني.',
          orderCode,
        });
        return;
      }
    }

    // --- Money re-derivation (SEC-3) -------------------------------
    // Existing order with a stored amount: DB amount stands (the
    // historical charged price — never re-priced, never payload).
    // Rebuild (no DB row) or amount-less row: derive from
    // admin_pricing_plans; a rebuild promo is validated/claimed
    // authoritatively exactly like submit. Custom stays null.
    const isRebuild = !w && !a;
    let promoClaim: PromoClaim | null = null;
    if (order.plan && order.plan !== 'custom' && order.amount === null) {
      const pricing = await authoritativePlanPrice(
        cfg,
        order.plan as 'standard' | 'pro' | 'custom',
      );
      if (!pricing.ok) {
        if (isRebuild) {
          // Cannot create an order without an authoritative amount.
          res.status(pricing.status).json({
            ok: false, stage: 'pricing', code: pricing.code,
            details: pricing.detail, errorCode: pricing.code,
            messageAr: pricing.messageAr, orderCode,
          });
          return;
        }
        warnings.push(
          'مبلغ الطلب مش متسجل ومش قادرين نشتقه من أسعار الباقات حالياً — الإيميل هيتبعت من غير مبلغ مؤكد.',
        );
      } else {
        const basePrice = pricing.price as number;
        if (isRebuild && order.promoCode) {
          const peek = await supabaseRest(
            cfg,
            `admin_promo_codes?code=eq.${encodeURIComponent(order.promoCode)}&select=code&limit=1`,
          );
          if (!peek.ok) {
            const err = dbError('admin_promo_codes_lookup', peek);
            res.status(502).json({
              ok: false, stage: 'promo', code: 'promo_unavailable',
              details: (console.error(`[orders/resend] promo ${formatDbError(err)}`), 'promo lookup failed'), errorCode: 'promo_unavailable',
              messageAr: 'تعذّر التأكد من كود الخصم من السيرفر — الطلب لم يُحفظ. حاول تاني بعد لحظات.',
              orderCode,
            });
            return;
          }
          const isAdminPromo = Array.isArray(peek.data) && peek.data.length > 0;
          if (isAdminPromo) {
            // Claim is deferred until after slug + cooldown checks
            // (below, just before the rebuild insert) so a rejected
            // resend burns nothing; price with the DB pct now via a
            // read, claim re-validates it atomically.
            const read = await supabaseRest(
              cfg,
              `admin_promo_codes?code=eq.${encodeURIComponent(order.promoCode)}&select=discount_pct,is_active,expires_at,max_uses,used_count&limit=1`,
            );
            const promo = read.ok && Array.isArray(read.data) && read.data.length
              ? (read.data[0] as Record<string, unknown>)
              : null;
            const pct = promo ? numOrNull(promo.discount_pct) : null;
            const expired = promo?.expires_at
              ? new Date(String(promo.expires_at)).getTime() <= Date.now()
              : false;
            const exhausted =
              promo?.max_uses != null &&
              Number(promo.used_count ?? 0) >= Number(promo.max_uses);
            if (!promo || promo.is_active === false || expired || exhausted || !pct) {
              res.status(400).json({
                ok: false, stage: 'validation', code: 'promo_invalid',
                errorCode: 'promo_invalid',
                messageAr: 'كود الخصم مش صالح أو منتهي — شيله وحاول تاني.',
                orderCode,
              });
              return;
            }
            order.discountPct = pct;
            order.originalAmount = basePrice;
            order.amount = Math.max(0, Math.round(basePrice * (1 - pct / 100)));
          } else if (isReferralCodeShape(order.promoCode)) {
            const referral = await validateReferral(cfg, order.promoCode, {
              slug: order.subdomain,
              email: order.customerEmail,
              phone: order.whatsapp,
            });
            if (!referral.valid) {
              res.status(400).json({
                ok: false, stage: 'validation', code: 'referral_invalid',
                errorCode: 'referral_invalid',
                messageAr:
                  referral.reason === 'self_referral'
                    ? 'ما ينفعش تستخدم كود إحالة متجرك على طلبك نفسه — شيله وحاول تاني.'
                    : referral.reason === 'store_not_active'
                      ? 'كود الإحالة ده لمتجر مش مفعّل حالياً — شيله وحاول تاني.'
                      : 'كود الخصم مش صالح أو منتهي — شيله وحاول تاني.',
                orderCode,
              });
              return;
            }
            order.referralCode = referral.code;
            order.referrerSlug = referral.referrerSlug;
            order.referrerOwnerEmail = referral.referrerOwnerEmail;
            order.discountPct = REFERRAL_DISCOUNT_PCT;
            order.originalAmount = basePrice;
            order.amount = Math.max(
              0,
              Math.round(basePrice * (1 - REFERRAL_DISCOUNT_PCT / 100)),
            );
          } else {
            res.status(400).json({
              ok: false, stage: 'validation', code: 'promo_invalid',
              errorCode: 'promo_invalid',
              messageAr: 'كود الخصم مش صالح أو منتهي — شيله وحاول تاني.',
              orderCode,
            });
            return;
          }
        } else {
          // No (new) promo to price: stored discount fields, if any,
          // already came from the DB; amount is the plan price less
          // a DB-stored discount pct when one exists.
          order.originalAmount = order.discountPct ? basePrice : order.originalAmount;
          order.amount = order.discountPct
            ? Math.max(0, Math.round(basePrice * (1 - order.discountPct / 100)))
            : basePrice;
        }
      }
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
    if (
      payloadReceiptDataUrl &&
      !/^data:(image\/(?:png|jpeg|jpg|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/.test(
        payloadReceiptDataUrl,
      )
    ) {
      res.status(400).json({
        ok: false, stage: 'validation', code: 'receipt_invalid',
        errorCode: 'receipt_invalid',
        messageAr: 'صورة الإيصال لازم تكون صورة أو PDF بصيغة base64.',
        orderCode,
      });
      return;
    }
    // SEC-3 allowlist: non-data receipt refs must be a private-
    // bucket path for this order or an own-Supabase-storage HTTPS
    // URL for the order-receipts/receipts buckets. Anything else
    // (arbitrary https, other projects, other orders) is rejected,
    // never mirrored/emailed.
    const receiptRef = payloadReceiptDataUrl
      ? ''
      : allowlistedReceiptRef(cfg, payloadReceiptRaw, orderCode);
    if (receiptRef === null) {
      res.status(400).json({
        ok: false, stage: 'validation', code: 'receipt_not_allowlisted',
        errorCode: 'receipt_not_allowlisted',
        messageAr: 'رابط الإيصال مش مقبول — ارفع صورة الإيصال نفسها وحاول تاني.',
        orderCode,
      });
      return;
    }
    // DB-10 submit-grade rebuild: recreating the truth row requires
    // a receipt (payload or existing mirror), same as submit —
    // a receipt-less rebuild must not mint a pending paid order.
    const hasAnyReceipt = Boolean(
      payloadReceiptDataUrl ||
        receiptRef ||
        str(w?.receipt_path, 500) ||
        str(a?.receipt_url, 500),
    );
    if (!w && rebuildable && order.plan !== 'custom' && !hasAnyReceipt) {
      res.status(400).json({
        ok: false, stage: 'validation', code: 'receipt_required',
        errorCode: 'receipt_required',
        messageAr: 'إعادة بناء الطلب محتاجة صورة إيصال التحويل — ارفعها وحاول تاني.',
        orderCode,
      });
      return;
    }
    // STEP1: rejected resubmit REQUIRES a NEW receipt in this
    // payload — resending the old (rejected) receipt unchanged
    // must not flip the order back to pending.
    if (isRejectedResubmit && order.plan !== 'custom' && !payloadReceiptDataUrl && !receiptRef) {
      res.status(400).json({
        ok: false, stage: 'validation', code: 'new_receipt_required',
        errorCode: 'new_receipt_required',
        messageAr: 'الطلب اترفض قبل كده — ارفع إيصال تحويل جديد عشان يرجع للمراجعة.',
        orderCode,
      });
      return;
    }
    const payloadReceiptPath =
      receiptRef && !receiptRef.startsWith('https://') ? receiptRef : '';
    const payloadReceiptHttps =
      receiptRef && receiptRef.startsWith('https://') ? receiptRef : '';
    // --- Atomic 60s cooldown claim (SEC-3, customer resends) -------
    // Conditional UPDATE (CAS): only succeeds when last_resent_at is
    // null or older than 60s AND resend_count still equals the value
    // we read. Two concurrent resends: exactly one wins; the loser
    // gets 429. Missing last_resent_at/resend_count column (wave-0
    // SQL not applied) FAILS CLOSED with a clear 503 — cooldown is
    // never silently skipped. Platform admin is exempt (healing).
    // Rebuild (no row yet): the insert itself stamps last_resent_at,
    // and a concurrent duplicate rebuild hits the unique code/slug.
    const prevCount = Math.max(
      Number(w?.resend_count) || 0,
      Number(a?.resend_count) || 0,
    );
    const resendCount = prevCount + 1;
    const lastResentAt = new Date().toISOString();
    let cooldownClaimedOn: 'website_orders' | 'admin_orders' | null = null;
    if (!isAdminResend && (w || a)) {
      const table = w ? 'website_orders' : 'admin_orders';
      const keyCol = w ? 'display_id' : 'order_code';
      const rowPrevCount = Number((w ?? a)?.resend_count) || 0;
      const cutoff = new Date(Date.now() - 60_000).toISOString();
      const claim = await supabaseRest(
        cfg,
        `${table}?${keyCol}=eq.${encodeURIComponent(orderCode)}` +
          `&resend_count=eq.${rowPrevCount}` +
          `&or=(last_resent_at.is.null,last_resent_at.lt.${encodeURIComponent(cutoff)})`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            resend_count: rowPrevCount + 1,
            last_resent_at: lastResentAt,
          }),
        },
      );
      if (!claim.ok) {
        const err = dbError(`${table}_cooldown_claim`, claim);
        const columnMissing = ['PGRST204', '42703'].includes(err.code);
        res.status(columnMissing ? 503 : 502).json({
          ok: false, stage: 'cooldown',
          code: columnMissing ? 'cooldown_schema_missing' : 'cooldown_claim_failed',
          details: (console.error(`[orders/resend] cooldown ${formatDbError(err)}`), 'cooldown claim failed'),
          errorCode: columnMissing ? 'cooldown_schema_missing' : 'resend_failed',
          messageAr: columnMissing
            ? 'إعادة الإرسال متوقفة مؤقتاً لحد ما تحديث قاعدة البيانات (عمود last_resent_at) يتطبق — كلّمنا واتساب وهنساعدك فوراً.'
            : 'تعذّر حجز إعادة الإرسال من السيرفر — حاول تاني بعد لحظات.',
          orderCode,
        });
        return;
      }
      if (!Array.isArray(claim.data) || claim.data.length !== 1) {
        // Lost the race or still inside the 60s window: fresh read
        // for an honest retryAfter, then 429 fail-closed.
        const fresh = await fetchOne(
          cfg,
          `${table}?${keyCol}=eq.${encodeURIComponent(orderCode)}&select=last_resent_at&limit=1`,
        );
        const lastMs = Date.parse(str(fresh.row?.last_resent_at, 40)) || Date.now();
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((lastMs + 60_000 - Date.now()) / 1000),
        );
        res.status(429).json({
          ok: false, stage: 'cooldown', code: 'resend_cooldown',
          errorCode: 'resend_cooldown', orderCode, retryAfterSeconds,
          messageAr: `إعادة الإرسال متاحة بعد ${retryAfterSeconds} ثانية.`,
        });
        return;
      }
      cooldownClaimedOn = table;
    }

    // Existing receipt is never replaced by a plain resend (SEC-3);
    // a REJECTED order's resubmit is the exception — replacing the
    // receipt is the whole point (FLOW-21).
    const existingReceiptRef =
      str(w?.receipt_path, 500) ||
      (str(a?.receipt_url, 500) && !str(a?.receipt_url, 500).startsWith('data:')
        ? str(a?.receipt_url, 500)
        : '');
    const hasExistingReceipt = Boolean(
      existingReceiptRef || str(a?.receipt_url, 20).startsWith('data:'),
    );
    // Payload receipt refs are usable ONLY as backfill.
    const mayReplaceReceipt = isRejectedResubmit || !hasExistingReceipt;
    const usablePayloadDataUrl = mayReplaceReceipt ? payloadReceiptDataUrl : '';
    const usablePayloadPath = mayReplaceReceipt ? payloadReceiptPath : '';
    const usablePayloadHttps = mayReplaceReceipt ? payloadReceiptHttps : '';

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
    if (receiptMatch && mayReplaceReceipt) {
      const mime = receiptMatch[1] === 'image/jpg' ? 'image/jpeg' : (receiptMatch[1] ?? 'image/jpeg');
      const ext = mime === 'application/pdf' ? 'pdf' : (mime.split('/')[1] ?? 'jpg');
      const safeName =
        (order.receiptName || `receipt.${ext}`).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) ||
        `receipt.${ext}`;
      const bytes = new Uint8Array(Buffer.from(receiptMatch[2] ?? '', 'base64'));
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

    // FLOW-11: a supplied receipt that stored nowhere = no success,
    // especially on rejected resubmit where it is the correction.
    if (
      payloadReceiptDataUrl &&
      mayReplaceReceipt &&
      !uploadedReceiptPath &&
      !uploadedLegacyPath
    ) {
      res.status(502).json({
        ok: false, stage: 'receipt_storage', code: 'receipt_storage_failed',
        errorCode: 'receipt_storage_failed',
        messageAr: 'رفع إيصال التحويل فشل في التخزين الخاص — إعادة الإرسال لم تتم، حاول تاني.',
        orderCode, warnings,
      });
      return;
    }

    const sync = {
      websiteOrders: false, adminOrders: false, tenantStore: false,
      customer: false, userProfile: false,
    };
    let statusFlipped = false;
    let resendCountPersisted = false;

    // --- 1. website_orders (truth) ---------------------------------
    if (w) {
      // Patch ONLY the resend bookkeeping; status/fields untouched.
      // Customer resends already claimed it atomically in the CAS
      // cooldown above — patching again would double-count.
      const patch = cooldownClaimedOn === 'website_orders'
        ? { ok: true, status: 200, data: null }
        : await supabaseRest(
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
          (console.error(`[orders/resend] counter ${formatDbError(err)}`), 'عدّاد إعادة الإرسال ما اتسجلش في الطلب الأساسي.'),
        );
      }
      if (isRejectedResubmit) {
        // FLOW-21: rejected/cancelled -> pending_review, matched by
        // display_id=orderCode only, new receipt linked, reason cleared.
        const flipBody: Record<string, unknown> = {
          status: 'pending_review',
          rejection_reason: null,
          ...(uploadedLegacyPath
            ? { receipt_path: uploadedLegacyPath, receipt_name: order.receiptName || null }
            : {}),
        };
        // DB-10 conditional flip: still terminal at write time.
        const flipGuard =
          '&status=in.(rejected,cancelled,canceled)';
        let flip = await supabaseRest(
          cfg,
          `website_orders?display_id=eq.${encodeURIComponent(orderCode)}${flipGuard}`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify(flipBody),
          },
        );
        if (!flip.ok) {
          // rejection_reason column may not exist pre-migration.
          delete flipBody.rejection_reason;
          flip = await supabaseRest(
            cfg,
            `website_orders?display_id=eq.${encodeURIComponent(orderCode)}${flipGuard}`,
            {
              method: 'PATCH',
              headers: { Prefer: 'return=representation' },
              body: JSON.stringify(flipBody),
            },
          );
        }
        if (flip.ok && Array.isArray(flip.data) && flip.data.length === 1) {
          statusFlipped = true;
          order.status = 'pending_review';
        } else {
          const err = dbError('website_orders_status_flip', flip);
          console.error(`[orders/resend] revert ${formatDbError(err)}`);
          warnings.push('إرجاع الطلب لحالة المراجعة فشل.');
        }
      }
      // Backfill/replace the legacy receipt path (replace only on
      // rejected resubmit — handled in the flip patch above).
      if (uploadedLegacyPath && !str(w.receipt_path, 500) && !isRejectedResubmit) {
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
          console.error(`[orders/resend] receipt link ${formatDbError(err)}`);
          warnings.push('ربط الإيصال بالطلب الأساسي فشل — الإيصال محفوظ.');
        }
      }
    } else if (rebuildable) {
      // Slug owned by a DIFFERENT order? Never steal it.
      const slugOwners = await supabaseRest(
        cfg,
        `website_orders?subdomain=eq.${encodeURIComponent(order.subdomain)}&select=display_id,status&limit=50`,
      );
      const activeOwner = slugOwners.ok && Array.isArray(slugOwners.data)
        ? (slugOwners.data as Record<string, unknown>[]).find(
            (r) =>
              str(r.display_id).toUpperCase() !== orderCode &&
              !isTerminalOrderStatus(str(r.status, 40)),
          )
        : null;
      if (activeOwner) {
        res.status(409).json({
          ok: false, stage: 'website_orders_lookup', code: 'slug_taken',
          details: 'slug owned by another order',
          errorCode: 'slug_taken',
          messageAr: 'رابط المتجر ده محجوز لطلب تاني — ما ينفعش إعادة بناء الطلب عليه.',
          orderCode,
        });
        return;
      }
      // Atomic promo claim bound to the rebuilt order (same helper
      // as submit); released below if the insert fails. Referral
      // orders claim nothing — tracking row recorded after insert.
      if (order.promoCode && !order.referralCode) {
        const claimed = await claimPromoUse(cfg, order.promoCode, order.discountPct, orderCode, { email: order.customerEmail, phone: order.whatsapp });
        if (!claimed.ok) {
          res.status(claimed.status).json({
            ok: false, stage: 'promo', code: claimed.code,
            details: claimed.detail, errorCode: claimed.code,
            messageAr: claimed.messageAr, orderCode,
          });
          return;
        }
        promoClaim = claimed.claim;
        order.discountPct = claimed.claim.discountPct;
        if (order.originalAmount) {
          order.amount = Math.max(
            0,
            Math.round(order.originalAmount * (1 - claimed.claim.discountPct / 100)),
          );
        }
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
        referral_code: order.referralCode || null,
        referrer_slug: order.referrerSlug || null,
        original_amount: order.originalAmount,
        discount_pct: order.discountPct,
        status: 'pending_review',
        store_config: order.storeConfig,
        resend_count: resendCount,
        last_resent_at: lastResentAt,
      };
      // STEP1 minimal = all ORIGINAL schema columns (config kept).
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
        transaction_ref: order.transactionRef || null,
        receipt_path: uploadedLegacyPath || null,
        receipt_name: order.receiptName || null,
        notes: order.notes || null,
        status: 'pending_review',
        store_config: order.storeConfig,
      };
      const inserted = await supabaseInsertResilient(cfg, 'website_orders', full, minimal, {
        timeoutMs: 20000,
      });
      sync.websiteOrders = inserted.result.ok;
      if (inserted.result.ok && !inserted.usedMinimal) resendCountPersisted = true;
      if (inserted.usedMinimal) {
        warnings.push('الطلب الأساسي اتعاد بناؤه بالبيانات الأساسية بس (المايجريشن لسه ما اتطبقش).');
        // STEP1 backfill non-minimal fields column-by-column; name losses.
        const lost: string[] = [];
        for (const [col, val] of Object.entries(full)) {
          if (col in minimal || val === undefined) continue;
          const bf = await supabaseRest(
            cfg,
            `website_orders?display_id=eq.${encodeURIComponent(orderCode)}`,
            { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ [col]: val }) },
            8000,
          ).catch(() => null);
          if (!bf?.ok) lost.push(col);
        }
        if (lost.length) warnings.push(`أعمدة ما اتسجلتش على الطلب المعاد بناؤه: ${lost.join(', ')} — شغّل مايجريشن STEP1.`);
      }
      if (!inserted.result.ok) {
        // Rebuilt order did not land: release the promo claim so a
        // failed resend never burns a use.
        if (promoClaim) await releasePromoUse(cfg, promoClaim);
        const err = dbError('website_orders_insert', inserted.result);
        console.error(`[orders/resend] website_orders rebuild failed order=${orderCode} code=${err.code} details=${err.details}`);
        res.status(inserted.result.status === 409 || err.code === '23505' ? 409 : 502).json(
          dbErrorBody(err, { errorCode: 'resend_failed', orderCode }),
        );
        return;
      }
    }

    // Referral tracking for a rebuilt order (pending; credited on
    // approval). Existing orders already recorded theirs at submit.
    if (isRebuild && sync.websiteOrders && order.referralCode && order.referrerSlug) {
      const recorded = await recordReferralForOrder(cfg, {
        orderCode,
        referredSlug: order.subdomain,
        referredOwnerEmail: order.customerEmail,
        referrerSlug: order.referrerSlug,
        referrerOwnerEmail: order.referrerOwnerEmail,
        couponCode: order.referralCode,
      });
      if (recorded.warningAr) warnings.push(recorded.warningAr);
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
      // Existing receipt wins — a resend never replaces it (SEC-3).
      // Payload receipt (uploaded path / allowlisted ref / data-URL
      // fallback when storage upload failed) only backfills.
      receipt_url: isRejectedResubmit
        ? uploadedReceiptPath ||
          uploadedLegacyPath ||
          usablePayloadHttps ||
          usablePayloadPath ||
          (adminReceiptUrl && adminReceiptUrl.length <= 500 ? adminReceiptUrl : '') ||
          null
        : (adminReceiptUrl && adminReceiptUrl.length <= 500 ? adminReceiptUrl : '') ||
          uploadedReceiptPath ||
          usablePayloadHttps ||
          usablePayloadPath ||
          usablePayloadDataUrl ||
          adminReceiptUrl ||
          null,
      // Preserve workflow status, EXCEPT rejected resubmit -> pending.
      ...(isRejectedResubmit ? { status: 'pending', rejection_reason: null } : a ? {} : { status: 'pending' }),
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
      ...(isRejectedResubmit ? { status: 'pending' } : a ? {} : { status: 'pending' }),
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
      console.error(`[orders/resend] admin mirror ${formatDbError(err)}`);
      warnings.push('نسخة الطلب في لوحة الأدمن ما اتحدّثتش — الطلب الأساسي سليم.');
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
      if (isRejectedResubmit && sync.tenantStore) {
        // Suspended/archived store from the rejected order returns
        // to pending; an active store is never downgraded.
        await supabaseRest(
          cfg,
          `tenant_stores?subdomain=eq.${encodeURIComponent(order.subdomain)}&status=in.(suspended,archived)&owner_email=ilike.${encodeURIComponent(order.customerEmail.replace(/([%_\\])/g, '\\$1'))}`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ status: 'pending' }),
          },
        ).catch(() => null);
      }
      if (!sync.tenantStore) {
        const err = dbError('tenant_stores_upsert', storeUpsert.result);
        console.error(`[orders/resend] tenant store ${formatDbError(err)}`);
        warnings.push('سجل المتجر ما اتأكدش — هيتعمل وقت الاعتماد.');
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

    if (isRejectedResubmit) {
      // STEP1 truthful status: read back the actual status; never
      // report pending unless the DB says pending.
      const rb = await fetchOne(
        cfg,
        w
          ? `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&select=status&limit=1`
          : `admin_orders?order_code=eq.${encodeURIComponent(orderCode)}&select=status&limit=1`,
      );
      const actual = str(rb.row?.status, 40);
      if (!['pending_review', 'pending'].includes(actual)) {
        res.status(502).json({
          ok: false, stage: 'resend_status', code: 'status_flip_failed',
          errorCode: 'resend_failed',
          messageAr: 'إعادة الإرسال ما رجّعتش الطلب لحالة المراجعة — حاول تاني أو كلّمنا واتساب.',
          orderCode, sync, warnings, status: actual || order.status,
        });
        return;
      }
      statusFlipped = true;
      order.status = 'pending_review';
    }

    // --- 5. Receipt bytes for the CID attachment -------------------
    let receipt: { dataUrl?: string; base64?: string; contentType?: string; filename?: string } | null =
      null;
    if (usablePayloadDataUrl.startsWith('data:')) {
      receipt = { dataUrl: usablePayloadDataUrl, filename: order.receiptName || undefined };
    } else if (adminReceiptUrl.startsWith('data:')) {
      receipt = { dataUrl: adminReceiptUrl, filename: order.receiptName || undefined };
    } else {
      const candidates: [string, string][] = [];
      if (usablePayloadPath) {
        // Allowlisted private-bucket path (order-receipts keyed by
        // order code, or legacy receipts/<id>/<file>).
        candidates.push(['order-receipts', usablePayloadPath]);
        candidates.push(['receipts', usablePayloadPath]);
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
        email.ok ? null : email.errorAr || 'email_failed', 'admin',
      );
    }
    if (sync.websiteOrders) {
      await markEmailNotified(
        'website_orders', 'display_id', orderCode, email.ok, email.provider,
        email.ok ? null : email.errorAr || 'email_failed', 'admin',
      );
    }
    if (!email.ok && email.errorAr) warnings.push(email.errorAr);

    res.status(200).json({
      ok: true,
      auth: isAdminResend ? 'admin' : 'owner',
      orderCode,
      orderId: orderCode,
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
      status: isRejectedResubmit ? 'pending_review' : order.status,
      resubmitted: isRejectedResubmit && statusFlipped,
      breakdown: priceBreakdown({
        plan: order.plan ?? '',
        originalAmount: order.originalAmount,
        discountPct: order.discountPct,
        amount: order.amount,
        promoCode: order.promoCode,
        referralCode: order.referralCode,
        governorate: order.governorate,
        slug: order.subdomain,
        orderCode,
        status: isRejectedResubmit ? 'pending_review' : order.status,
      }),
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
        errorCode: 'resend_failed',
        messageAr: 'حصلت مشكلة أثناء إعادة إرسال الطلب — حاول تاني.',
        ...(orderCodeForError ? { orderCode: orderCodeForError } : {}),
      });
    } catch {
      // Response already sent — nothing safe left to do.
    }
  }
}
