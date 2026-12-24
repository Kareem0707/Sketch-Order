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
//     ok:true, duplicate:true, no second row, no second promo claim
//     (the duplicate check runs before pricing/promo).
//   - Wave 1 money integrity: price ONLY from admin_pricing_plans
//     (missing/inactive/unpriced plan rejects — SEC-33, no fallback
//     prices); admin promo use claimed by atomic conditional UPDATE
//     bound to this order and released if the write fails
//     (FLOW-2/3); client amount/discountPct never trusted.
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
  verifyUser,
  withTimeoutAbortable,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import { sendAdminOrderEmail } from '../send-admin-order-email.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import { enforceTurnstile } from '../turnstile.ts';
import { sanitizeStoreConfigPaymentUrls } from '../payment-url-guard.ts';
import { rejectOversizedStoreConfig } from '../payload.ts';
import { decodeBase64Upload, sniffReceiptType, verifyBrandPreviewImagesInConfig, MAX_RECEIPT_BYTES } from '../upload-validation.ts';
import { sanitizeImageOverrides } from '../../../config/image-overrides.ts';
import { normalizeStoreConfigContract } from '../../../config/store-config-contract.ts';
import { normalizeLogoFrameStyle } from '../../../config/logo-frame.ts';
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
import { canonicalizeEmail, isReferralCodeShape } from '../../../config/referral.ts';
import { planAllowsTemplate, stripSpecialLockedOverrides } from '../../../config/template-tiers.ts';
import { sanitizeConfigCopyOverrides } from '../../../config/copy-overrides.ts';
import { normalizeBrandPreviewPlanFields } from '../../../src/lib/brandPreviewPlan.ts';
import {
  isTerminalOrderStatus,
  normalizeGovernorateStrict,
  priceBreakdown,
  slugValidationError,
  storeHoldsSlug,
  templateIdValidationError,
} from '../order-validation.ts';
import {
  buildOrderMoneySnapshot,
  normalizeCommissionType,
  type OrderMoneySnapshot,
} from '../coupon-analytics.ts';

// Wave 1 (SEC-33/FLOW-2/3): NO fallback prices anywhere. The charged
// amount derives ONLY from the published admin_pricing_plans row
// (must exist and be active) minus a DB-verified promo/referral.
// A missing/inactive/unpriced plan row rejects the order — selling
// at a stale hardcoded price is never the fallback.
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
  /** Buyer ticked the required terms checkbox (Module 4). */
  termsAccepted: boolean;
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
  const slugError = slugValidationError(subdomain);
  if (slugError) errors.subdomain = slugError;
  const plan = normalizePlan(str(body.selectedPlan ?? body.plan ?? body.plan_id, 40));
  if (!plan) errors.selectedPlan = 'الباقة مش معروفة.';
  const templateId = str(body.templateId ?? body.template_id ?? body.templateSlug, 80).toLowerCase();
  const templateError = templateIdValidationError(templateId);
  if (templateError) errors.templateId = templateError;
  // Kareem 2026-12-18: Special templates are Pro-category only.
  // New orders only — existing stores/orders never re-validated.
  if (plan && !templateError && !planAllowsTemplate(plan, templateId)) {
    errors.selectedPlan = 'قوالب سبيشيال ضمن باقة برو فقط — اختار باقة برو عشان تكمل.';
  }
  // QA: the store config must describe the SAME template being
  // bought. A config claiming another templateId (e.g. a Special
  // design riding an Economy/flexible order, or vice versa) is
  // rejected outright — never silently re-stamped — so the paid
  // template, the stamped config and the live store cannot drift.
  const configRawForTemplate = body.customStoreConfig ?? body.storeConfig ?? body.store_config;
  if (configRawForTemplate && typeof configRawForTemplate === 'object' && !Array.isArray(configRawForTemplate)) {
    const claimed = (configRawForTemplate as Record<string, unknown>).templateId;
    if (claimed !== undefined && claimed !== null && claimed !== '') {
      const claimedId = typeof claimed === 'string' ? claimed.trim().toLowerCase() : '';
      if (!claimedId || claimedId !== templateId) {
        errors.templateId = 'إعدادات المتجر مش مطابقة للقالب المختار — حدّث الصفحة واختار القالب من جديد.';
      }
    }
  }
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

  // Amount is NEVER trusted from the client and NEVER derived here:
  // the handler prices the order from admin_pricing_plans + a
  // DB-verified promo/referral (authoritative, Wave 1). The client's
  // discountPct is kept only as a display claim — if it disagrees
  // with the DB percentage the order is rejected so the charged
  // total can never silently drift from the total the buyer saw.
  const promoCode = str(body.promoCode ?? body.promo_code, 60).toUpperCase().replace(/\s+/g, '');
  const claimedPct = numOrNull(body.discountPct ?? body.discount_pct);
  const discountPct =
    claimedPct && claimedPct > 0 && claimedPct <= 100 ? claimedPct : null;
  const amount: number | null = null;
  const originalAmount: number | null = null;
  // Module 4: terms acceptance is REQUIRED at checkout — the
  // checkbox is not decorative. Server stamps terms_accepted_at;
  // a client-supplied timestamp is never trusted.
  const termsAccepted =
    body.termsAccepted === true || body.terms_accepted === true;
  if (!termsAccepted) {
    errors.termsAccepted = 'لازم توافق على الشروط والأحكام عشان تكمل الطلب.';
  }
  const governorateRaw = str(body.governorate, 80);
  const governorate = normalizeGovernorateStrict(governorateRaw);
  if (!governorate) {
    errors.governorate = 'المحافظة لازم تكون واحدة من محافظات مصر الـ27.';
  }

  if (Object.keys(errors).length || !plan || !paymentMethod) return { order: null, errors };

  const storeConfigRaw = body.customStoreConfig ?? body.storeConfig ?? body.store_config;
  // Dual-tier (Phase 1): a special template's locked design
  // overrides are stripped server-side at submit, so a crafted
  // payload can never restyle a locked-design store. Flexible
  // templates pass through unchanged.
  const storeConfig = stripSpecialLockedOverrides(
    sanitizeConfigCopyOverrides(
    sanitizeStoreConfigPaymentUrls(
      storeConfigRaw && typeof storeConfigRaw === 'object'
        ? { ...(storeConfigRaw as Record<string, unknown>), ...(governorate ? { governorate } : {}) }
        : governorate
          ? { governorate }
          : {},
    ),
    ),
    templateId,
  );
  // QA: imageOverrides are sanitized server-side with the exact
  // shared client rules (config/image-overrides.ts: <=80 entries,
  // https/data:image/relative values only, per-value length cap,
  // invalid entries dropped) — a crafted payload cannot smuggle
  // javascript:/blob:/oversized replacements into the saved order.
  const sanitizedImageOverrides = sanitizeImageOverrides(
    (storeConfig as Record<string, unknown>).imageOverrides,
  );
  const storeConfigClean: Record<string, unknown> = { ...storeConfig };
  if (sanitizedImageOverrides) storeConfigClean.imageOverrides = sanitizedImageOverrides;
  else delete storeConfigClean.imageOverrides;
  const logoFrameStyle = normalizeLogoFrameStyle(storeConfigClean.logoFrameStyle);
  if (logoFrameStyle) storeConfigClean.logoFrameStyle = logoFrameStyle;
  else delete storeConfigClean.logoFrameStyle;
  // Integration G: planner-plan fields whitelist server-side too
  // (same shared normalizer as the client) — a crafted payload
  // cannot persist junk/oversized plan or custom-media entries.
  const planFields = normalizeBrandPreviewPlanFields(storeConfigClean);
  for (const key of [
    'variantsOverride', 'variantsEnabled', 'variantDecision',
    'customNiche', 'customNicheLabel', 'mediaDirective',
    'imageSearchQueries', 'specialTemplatePlans',
    'archetypeCopyVariants', 'brandPreviewPlan',
    'customMediaImages', 'customMediaMeta',
  ] as const) {
    if (planFields[key] !== undefined) storeConfigClean[key] = planFields[key];
    else delete storeConfigClean[key];
  }
  // STEP1-2 customize-buy contract: logoUrl <-> images.logo mirror
  // (blob:/javascript: logos dropped), canvasCleared boolean-true
  // only, background/logo-frame enums — the 22 contract fields
  // otherwise pass through untouched into website_orders.
  const storeConfigContracted = normalizeStoreConfigContract(storeConfigClean);
  const storeConfigOrNull = Object.keys(storeConfigContracted).length
    ? storeConfigContracted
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
      planName: str(body.planName ?? body.plan_name, 120) || (PLAN_NAMES[plan] ?? plan),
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
      storeConfig: storeConfigOrNull,
      promoCode: plan === 'custom' ? '' : promoCode,
      referralCode: '',
      referrerSlug: '',
      referrerOwnerEmail: '',
      originalAmount,
      discountPct: promoCode && plan !== 'custom' ? discountPct : null,
      isGoogleVerified: body.isGoogleVerified === true || body.is_google_verified === true,
      termsAccepted,
    },
  };
}

// ---------------------------------------------------------------------------
// Receipt storage
// ---------------------------------------------------------------------------

interface ReceiptResult {
  adminReceiptUrl: string;
  websiteReceiptPath: string | null;
  warning?: string;
  /** FLOW-11: receipt supplied but stored NOWHERE — no success. */
  failed?: boolean;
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
  if (!match) return { adminReceiptUrl: '', websiteReceiptPath: null, failed: true, warning: 'صيغة الإيصال غير صالحة.' };
  const mime = match[1] === 'image/jpg' ? 'image/jpeg' : (match[1] ?? 'image/jpeg');
  const ext = mime === 'application/pdf' ? 'pdf' : (mime.split('/')[1] ?? 'jpg');
  const safeName =
    (order.receiptName || `receipt.${ext}`).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) ||
    `receipt.${ext}`;
  const bytes = new Uint8Array(Buffer.from(match[2] ?? '', 'base64'));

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
  if (legacy.ok) {
    // Receipt IS stored (legacy bucket) — success with warning.
    return {
      adminReceiptUrl: legacyPath,
      websiteReceiptPath: legacyPath,
      warning: `رفع الإيصال لـ order-receipts فشل [${primary.code}]: ${primary.message} — اتحفظ في receipts.`,
    };
  }
  // FLOW-11: both buckets failed. A data-URL in a DB column is not
  // durable receipt storage — the order must NOT report success.
  return {
    adminReceiptUrl: '',
    websiteReceiptPath: null,
    failed: true,
    warning: `رفع إيصال التحويل فشل في التخزين الخاص [${primary.code}]: ${primary.message} — الطلب لم يُحفظ، حاول تاني.`,
  };
}

// ---------------------------------------------------------------------------
// Email (non-blocking; shared builder/sender in
// api/_lib/send-admin-order-email.ts — RTL table, top admin CTA,
// WhatsApp button, reply_to customer; sender path: EmailJS primary
// from sketchorder.eg@gmail.com + Resend secondary copy to
// the OWNER_COPY_EMAIL recipient with receipt CID)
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
// Authoritative pricing + atomic promo claim (Wave 1: SEC-33,
// FLOW-2/3, SEC-8). Exported for orders-resend, which must re-derive
// money the same way and never trust client money fields.
// ---------------------------------------------------------------------------

export interface PlanPriceResult {
  ok: boolean;
  /** Published price for fixed plans; null for custom (quoted). */
  price: number | null;
  /** HTTP status to answer when !ok. */
  status: number;
  code: string;
  messageAr: string;
  detail: string;
}

/**
 * The ONLY price source: the admin_pricing_plans row for the plan.
 * Missing row, inactive plan (SEC-33), unreadable table, or a fixed
 * plan with no positive published price all FAIL CLOSED — there is
 * no hardcoded fallback price to sell at.
 */
export async function authoritativePlanPrice(
  cfg: SupabaseConfig,
  plan: 'standard' | 'pro' | 'custom',
): Promise<PlanPriceResult> {
  const fail = (status: number, code: string, messageAr: string, detail: string): PlanPriceResult => ({
    ok: false, price: null, status, code, messageAr, detail,
  });
  const res = await supabaseRest(
    cfg,
    `admin_pricing_plans?id=eq.${ADMIN_PLAN_IDS[plan]}&select=current_price_egp,is_active,is_custom_price&limit=1`,
  );
  if (!res.ok) {
    const err = dbError('admin_pricing_plans_lookup', res);
    console.error(`[orders/submit] pricing ${formatDbError(err)}`);
    return fail(
      502, 'pricing_unavailable',
      'تعذّر التأكد من سعر الباقة من السيرفر — الطلب لم يُحفظ. حاول تاني بعد لحظات.',
      'pricing lookup failed',
    );
  }
  const row = Array.isArray(res.data) && res.data.length
    ? (res.data[0] as Record<string, unknown>)
    : null;
  if (!row) {
    return fail(
      409, 'plan_unavailable',
      'الباقة دي مش متاحة للشراء حالياً — اختار باقة تانية أو كلّمنا واتساب.',
      'plan row not found',
    );
  }
  if (row.is_active === false) {
    return fail(
      409, 'plan_inactive',
      'الباقة دي موقوفة حالياً ومش متاحة للشراء — اختار باقة تانية أو كلّمنا واتساب.',
      `admin_pricing_plans row ${ADMIN_PLAN_IDS[plan]} is_active=false`,
    );
  }
  if (plan === 'custom') {
    return { ok: true, price: null, status: 200, code: '', messageAr: '', detail: '' };
  }
  const price = numOrNull(row.current_price_egp);
  if (!price) {
    return fail(
      409, 'plan_unpriced',
      'سعر الباقة دي مش منشور حالياً — كلّمنا واتساب لإتمام الطلب.',
      `admin_pricing_plans row ${ADMIN_PLAN_IDS[plan]} current_price_egp missing/invalid`,
    );
  }
  return { ok: true, price, status: 200, code: '', messageAr: '', detail: '' };
}

export interface PromoClaim {
  code: string;
  discountPct: number;
  /** used_count value this claim incremented TO (CAS anchor). */
  claimedUsedCount: number;
  /** DB-26: order the redemption row is bound to (idempotent). */
  orderCode?: string;
}

export type PromoClaimResult =
  | { ok: true; claim: PromoClaim }
  | { ok: false; status: number; code: string; messageAr: string; detail: string };

const PROMO_INVALID_AR = 'كود الخصم مش صالح أو منتهي — شيله وحاول تاني.';

/**
 * Atomically claim ONE use of an admin promo code, bound to the
 * order being saved (the caller stores promo_code on the order row
 * and releases the claim if the order write ultimately fails).
 *
 * Mechanism: conditional UPDATE (compare-and-swap on used_count)
 * via PostgREST — PATCH ...?code=eq.X&is_active=eq.true
 * &used_count=eq.<observed>&or=(expires_at.is.null,
 * expires_at.gt.<now>) SET used_count=<observed>+1 with
 * return=representation. Exactly one concurrent claim can win a
 * given observed value; losers re-read (bounded) and either claim
 * the next value or see the code exhausted/inactive/expired.
 * FLOW-3 exhaustion race and FLOW-2 double-redeem (client redeem
 * deleted; idempotent order retry returns before this is reached)
 * are both closed by construction. A DB error fails CLOSED: the
 * order is never saved discounted-but-uncounted.
 *
 * claimedPct (what the buyer saw) must match the DB percentage, so
 * charged total == displayed total; pass null to accept the DB pct.
 */
export async function claimPromoUse(
  cfg: SupabaseConfig,
  rawCode: string,
  claimedPct: number | null,
  orderCode?: string,
  buyer?: { email?: string; phone?: string },
): Promise<PromoClaimResult> {
  const code = rawCode.trim().toUpperCase();
  // STEP1 partner self-use: the coupon's own partner (canonical
  // email OR Egyptian mobile) can never redeem it on their own
  // order and earn commission on themselves. Checked before any
  // claim/RPC so a self-use burns nothing. Pre-affiliate-SQL the
  // partner columns are absent and the check is inert (no partner
  // coupons exist yet either).
  if (buyer?.email || buyer?.phone) {
    const pre = await supabaseRest(
      cfg,
      `admin_promo_codes?code=eq.${encodeURIComponent(code)}&select=partner_email,partner_phone&limit=1`,
      {},
      5000,
    ).catch(() => null);
    const prow = (pre?.ok && Array.isArray(pre.data) ? pre.data[0] : null) as
      | Record<string, unknown>
      | null;
    if (prow) {
      const partnerEmail = canonicalizeEmail(str(prow.partner_email, 200));
      const buyerEmail = canonicalizeEmail(buyer.email ?? '');
      const partnerPhone = normalizePhoneEg(str(prow.partner_phone, 40));
      const buyerPhone = normalizePhoneEg(buyer.phone ?? '');
      if (
        (partnerEmail && buyerEmail && partnerEmail === buyerEmail) ||
        (partnerPhone && buyerPhone && partnerPhone === buyerPhone)
      ) {
        return {
          ok: false, status: 400, code: 'partner_self_use',
          messageAr: 'ما ينفعش تستخدم كود الشريك بتاعك على طلبك نفسه — شيله وحاول تاني.',
          detail: `promo ${code} partner self-use`,
        };
      }
    }
  }
  // DB-26 idempotent claim: redeem_promo_code_for_order binds the
  // use to this order in one transaction (promo_redemptions unique
  // order_code). A timeout is ambiguous — probe the redemption row
  // before declaring failure, so a landed claim is recognised as
  // ours instead of burning a use with no order.
  if (orderCode) {
    if (claimedPct !== null) {
      const pre = await supabaseRest(
        cfg,
        `admin_promo_codes?code=eq.${encodeURIComponent(code)}&select=discount_pct&limit=1`,
        {},
        5000,
      );
      const prow = (
        Array.isArray(pre.data) ? pre.data[0] : null
      ) as Record<string, unknown> | null;
      const ppct = numOrNull(prow?.discount_pct);
      if (pre.ok && ppct && ppct !== claimedPct) {
        return {
          ok: false, status: 400, code: 'promo_changed',
          messageAr: 'نسبة خصم الكود اتغيّرت — راجع الإجمالي الجديد وحاول تاني.',
          detail: `promo ${code} db pct ${ppct} != claimed ${claimedPct}`,
        };
      }
    }
    const rpc = await supabaseRest(
      cfg,
      'rpc/redeem_promo_code_for_order',
      {
        method: 'POST',
        body: JSON.stringify({ p_code: code, p_order_code: orderCode }),
      },
      8000,
    );
    const row = (
      Array.isArray(rpc.data) ? rpc.data[0] : rpc.data
    ) as Record<string, unknown> | null;
    const status = str(row?.status, 40);
    const pct = numOrNull(row?.discount_pct);
    if (rpc.ok && (status === 'ok' || status === 'already_redeemed') && pct) {
      if (claimedPct !== null && claimedPct !== pct) {
        return {
          ok: false, status: 400, code: 'promo_changed',
          messageAr: 'نسبة خصم الكود اتغيّرت — راجع الإجمالي الجديد وحاول تاني.',
          detail: 'promo pct changed',
        };
      }
      return {
        ok: true,
        claim: { code, discountPct: pct, claimedUsedCount: -1, orderCode },
      };
    }
    if (rpc.ok && status && status !== 'ok') {
      return {
        ok: false, status: 400, code: 'promo_invalid',
        messageAr: PROMO_INVALID_AR,
        detail: `promo ${code} redeem status ${status}`,
      };
    }
    if (!rpc.ok) {
      // Ambiguous (timeout/5xx): did the redemption land?
      const probe = await supabaseRest(
        cfg,
        `promo_redemptions?order_code=eq.${encodeURIComponent(orderCode)}&select=promo_code,discount_pct&limit=1`,
        {},
        5000,
      );
      const prow = (
        Array.isArray(probe.data) ? probe.data[0] : null
      ) as Record<string, unknown> | null;
      const ppct = numOrNull(prow?.discount_pct);
      if (
        probe.ok &&
        prow &&
        str(prow.promo_code, 60).toUpperCase() === code &&
        ppct
      ) {
        return {
          ok: true,
          claim: { code, discountPct: ppct, claimedUsedCount: -1, orderCode },
        };
      }
      // RPC genuinely unavailable (pre-SQL): fall through to CAS.
    }
  }
  const fail = (status: number, errCode: string, messageAr: string, detail: string): PromoClaimResult => ({
    ok: false, status, code: errCode, messageAr, detail,
  });
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const read = await supabaseRest(
      cfg,
      `admin_promo_codes?code=eq.${encodeURIComponent(code)}&select=discount_pct,is_active,expires_at,max_uses,used_count&limit=1`,
    );
    if (!read.ok) {
      const err = dbError('admin_promo_codes_lookup', read);
      console.error(`[orders/submit] promo lookup ${formatDbError(err)}`);
      return fail(
        502, 'promo_unavailable',
        'تعذّر التأكد من كود الخصم من السيرفر — الطلب لم يُحفظ. حاول تاني بعد لحظات.',
        'promo lookup failed',
      );
    }
    const promo = Array.isArray(read.data) && read.data.length
      ? (read.data[0] as Record<string, unknown>)
      : null;
    const pct = promo ? numOrNull(promo.discount_pct) : null;
    const expired = promo?.expires_at
      ? new Date(String(promo.expires_at)).getTime() <= Date.now()
      : false;
    const usedCount = Math.max(0, Math.floor(Number(promo?.used_count ?? 0)) || 0);
    const maxUses = promo?.max_uses == null ? null : Number(promo.max_uses);
    const exhausted = maxUses != null && Number.isFinite(maxUses) && usedCount >= maxUses;
    if (!promo || promo.is_active === false || expired || exhausted || !pct || pct > 100) {
      return fail(400, 'promo_invalid', PROMO_INVALID_AR, 'promo not claimable');
    }
    if (claimedPct !== null && claimedPct !== pct) {
      return fail(
        400, 'promo_changed',
        'نسبة خصم الكود اتغيّرت — راجع الإجمالي الجديد وحاول تاني.',
        'promo pct changed',
      );
    }
    const nowIso = new Date().toISOString();
    const patch = await supabaseRest(
      cfg,
      `admin_promo_codes?code=eq.${encodeURIComponent(code)}` +
        `&is_active=eq.true&used_count=eq.${usedCount}` +
        `&or=(expires_at.is.null,expires_at.gt.${encodeURIComponent(nowIso)})`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ used_count: usedCount + 1 }),
      },
    );
    if (!patch.ok) {
      const err = dbError('admin_promo_codes_claim', patch);
      console.error(`[orders/submit] promo claim ${formatDbError(err)}`);
      return fail(
        502, 'promo_unavailable',
        'تعذّر تسجيل استخدام كود الخصم — الطلب لم يُحفظ. حاول تاني بعد لحظات.',
        'promo claim failed',
      );
    }
    if (Array.isArray(patch.data) && patch.data.length === 1) {
      return { ok: true, claim: { code, discountPct: pct, claimedUsedCount: usedCount + 1 } };
    }
    // 0 rows: a concurrent claim/edit won this used_count value.
    // Re-read and retry against the fresh value (bounded above).
  }
  return fail(
    409, 'promo_busy',
    'كود الخصم عليه ضغط حالياً — حاول تاني بعد لحظات.',
    `promo ${code} CAS contention after 5 attempts`,
  );
}

/**
 * Release a claim whose order write ultimately failed, so a failed
 * submit never burns a promo use. CAS on the claimed value: if a
 * later claim already moved used_count past it, this decrement is
 * still exact only when our value is current — otherwise we retry
 * against the fresh value a bounded number of times (decrement by
 * one, never below 0). Best-effort with exact logging; the order
 * failure response is never masked by a release failure.
 */
export async function releasePromoUse(
  cfg: SupabaseConfig,
  claim: PromoClaim,
): Promise<boolean> {
  // DB-26: bound claim — remove its redemption row so a retry of
  // the same order can claim again; decrement below restores count.
  if (claim.orderCode) {
    await supabaseRest(
      cfg,
      `promo_redemptions?order_code=eq.${encodeURIComponent(claim.orderCode)}`,
      { method: 'DELETE', headers: { Prefer: 'return=minimal' } },
      5000,
    ).catch(() => null);
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const read = await supabaseRest(
      cfg,
      `admin_promo_codes?code=eq.${encodeURIComponent(claim.code)}&select=used_count&limit=1`,
    );
    if (!read.ok || !Array.isArray(read.data) || !read.data.length) return false;
    const current = Math.max(
      0,
      Math.floor(Number((read.data[0] as Record<string, unknown>).used_count ?? 0)) || 0,
    );
    if (current === 0) return true;
    const patch = await supabaseRest(
      cfg,
      `admin_promo_codes?code=eq.${encodeURIComponent(claim.code)}&used_count=eq.${current}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ used_count: current - 1 }),
      },
    );
    if (patch.ok && Array.isArray(patch.data) && patch.data.length === 1) return true;
    if (!patch.ok) {
      const err = dbError('admin_promo_codes_release', patch);
      console.error(`[promo] release failed code=${claim.code} ${formatDbError(err)}`);
      return false;
    }
  }
  console.error(`[promo] release contention code=${claim.code}`);
  return false;
}

// STEP1 idempotency fingerprint: same orderCode + DIFFERENT payload
// is a conflict, not a duplicate success. Hash covers identity,
// money-shaping fields and the ordered config (volatile timestamps
// stripped); receipt form (data URL vs uploaded path) is excluded
// so a legitimate retry that re-uploads still dedupes.
function stableStringify(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  const entries = Object.entries(v as Record<string, unknown>)
    .filter(([k]) => k !== 'configUpdatedAt')
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, val]) => `${JSON.stringify(k)}:${stableStringify(val)}`).join(',')}}`;
}
async function orderFingerprint(order: OrderInput): Promise<string> {
  const canonical = stableStringify({
    email: canonicalizeEmail(order.customerEmail),
    phone: order.whatsapp,
    slug: order.subdomain,
    plan: order.plan,
    templateId: order.templateId,
    brandName: order.brandName.trim().toLowerCase(),
    paymentMethod: order.paymentMethod,
    promoCode: order.promoCode,
    governorate: order.governorate,
    storeConfig: order.storeConfig,
  });
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(canonical),
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ---------------------------------------------------------------------------
// Handler — zero unhandled 500s: the whole body is wrapped and every
// failure answers structured JSON { ok:false, stage, code, details,
// messageAr } with the exact DB/provider reason.
// ---------------------------------------------------------------------------

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  let orderCodeForError = '';
  // Set once a promo use is claimed; the outer catch releases it if
  // an unexpected failure escapes after the claim (order-absent
  // probe inside decides — a landed order keeps its claim).
  let releaseClaimOnFailure: (() => Promise<void>) | null = null;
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
    // VER-01: storeConfig >512KB -> structured Arabic 413 before
    // rate-limit/DB work (never a raw platform 413 / bloated row).
    if (rejectOversizedStoreConfig(body, res)) return;
    // WAVE 3 (SEC10): durable rate limit before any DB/email work.
    if (
      !(await enforceRateLimit(req, res, {
        bucket: 'orders-submit',
        limit: 10,
        windowSec: 600,
        identity: str(body.customerEmail ?? body.email ?? body.customer_email, 200).toLowerCase() || undefined,
      }))
    ) {
      return;
    }
    // Module 1: Turnstile before validation/DB/email work.
    if (
      !(await enforceTurnstile(req, res, body, 'order_submit', {
        stage: 'captcha',
        code: 'captcha_failed',
      }))
    ) {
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
    // SEC-9/24: server_verified is stamped ONLY when a verified
    // identity (Supabase JWT / Google credential) matches the order
    // email canonically. A client-claimed isGoogleVerified never
    // sets it; guests simply stay unverified (referral pending).
    const verifiedIdentity = await verifyUser(req, body).catch(() => null);
    const identityServerVerified = Boolean(
      verifiedIdentity &&
        canonicalizeEmail(verifiedIdentity.email) &&
        canonicalizeEmail(verifiedIdentity.email) ===
          canonicalizeEmail(order.customerEmail),
    );
    // WAVE 3 (SEC11/21/34): receipt bytes must sniff as
    // JPEG/PNG/WebP/PDF and match the declared data-URL mime.
    if (order.receiptDataUrl) {
      const decoded = decodeBase64Upload(order.receiptDataUrl, MAX_RECEIPT_BYTES);
      const sniffed = decoded ? sniffReceiptType(decoded.bytes) : null;
      const declared = (decoded?.declaredMime ?? '').replace('image/jpg', 'image/jpeg');
      if (!sniffed || (declared && declared !== sniffed.mime)) {
        res.status(400).json({
          ok: false, stage: 'validation', code: 'bad_receipt_type',
          errorCode: 'validation',
          messageAr: 'الإيصال لازم يكون صورة JPG أو PNG أو WebP أو ملف PDF سليم.',
          orderCode: order.orderCode,
        });
        return;
      }
    }

    const cfg = getAdminSupabase();
    if (!cfg) {
      // Honest failure — NEVER fake success. Exact 503 { stage:'env' }
      // naming the missing variables (values never exposed).
      res.status(503).json(envNotConfiguredBody({ orderCode: order.orderCode }));
      return;
    }

    const warnings: string[] = [];

    // Idempotent retry FIRST (FLOW-2): a retry of an already-saved
    // order returns duplicate:true before pricing/promo, so it can
    // never re-claim a promo use, re-price, or double-write — even
    // if the promo has since been exhausted/deactivated or the plan
    // price changed after the original save.
    const byCode = await supabaseRest(
      cfg,
      `website_orders?display_id=eq.${encodeURIComponent(order.orderCode)}&select=*&limit=1`,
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
      // DB-03: a duplicate orderCode is an idempotent retry ONLY
      // when slug AND owner email (canonical) match the existing
      // row. Code+slug alone used to stamp server_verified from
      // the SUBMITTER's identity onto a victim's order and heal
      // its referral as verified (referral farming). Mismatch =
      // generic 409, no stamp, no heal, no breakdown leak.
      const ownerMatches =
        canonicalizeEmail(str(existingByCode.customer_email, 200)) !== '' &&
        canonicalizeEmail(str(existingByCode.customer_email, 200)) ===
          canonicalizeEmail(order.customerEmail);
      const fingerprint = await orderFingerprint(order);
      const storedFingerprint = str(existingByCode.idempotency_fingerprint, 128);
      const legacyMismatch =
        str(existingByCode.selected_plan, 40) !== order.plan ||
        str(existingByCode.template_id, 80).toLowerCase() !== order.templateId ||
        normalizePhoneEg(str(existingByCode.whatsapp_number, 40)) !== order.whatsapp ||
        str(existingByCode.payment_method, 40) !== order.paymentMethod;
      if (
        str(existingByCode.subdomain) === order.subdomain &&
        ownerMatches &&
        ((storedFingerprint && storedFingerprint !== fingerprint) ||
          (!storedFingerprint && legacyMismatch))
      ) {
        res.status(409).json({
          ok: false, savedToCloud: false, stage: 'idempotency',
          code: 'idempotency_conflict', errorCode: 'idempotency_conflict',
          messageAr: 'رقم الطلب ده اتستخدم قبل كده ببيانات مختلفة — ابدأ طلب جديد برقم جديد.',
          orderCode: order.orderCode,
        });
        return;
      }
      if (str(existingByCode.subdomain) === order.subdomain && ownerMatches) {
        // Heal a referral row whose recording failed on the first
        // attempt (unique on referred slug/code — safe to replay).
        const existingReferral = str(existingByCode.referral_code, 60);
        const existingReferrer = str(existingByCode.referrer_slug, 80);
        if (existingReferral && existingReferrer) {
          await recordReferralForOrder(cfg, {
            orderCode: order.orderCode,
            referredSlug: order.subdomain,
            referredOwnerEmail: str(existingByCode.customer_email, 200) || order.customerEmail,
            referrerSlug: existingReferrer,
            referrerOwnerEmail: '',
            couponCode: existingReferral,
            serverVerified: identityServerVerified,
          }).catch(() => null);
        }
        if (
          identityServerVerified &&
          verifiedIdentity &&
          canonicalizeEmail(verifiedIdentity.email) ===
            canonicalizeEmail(str(existingByCode.customer_email, 200))
        ) {
          // Heal the stamp on an idempotent retry that now carries
          // proof FOR THE EXISTING OWNER (best-effort; pre-Wave-2-SQL
          // the column is absent).
          await supabaseRest(
            cfg,
            `website_orders?display_id=eq.${encodeURIComponent(order.orderCode)}`,
            {
              method: 'PATCH',
              headers: { Prefer: 'return=minimal' },
              body: JSON.stringify({ server_verified: true }),
            },
            8000,
          ).catch(() => null);
        }
        // Heal a missing terms stamp on an idempotent retry
        // (validate() already required termsAccepted=true above;
        // only fills when still null, never overwrites).
        await supabaseRest(
          cfg,
          `website_orders?display_id=eq.${encodeURIComponent(order.orderCode)}&terms_accepted_at=is.null`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ terms_accepted_at: new Date().toISOString() }),
          },
          8000,
        ).catch(() => null);
        const dupConfig = existingByCode.store_config as Record<string, unknown> | null;
        res.status(200).json({
          ok: true,
          savedToCloud: true,
          duplicate: true,
          orderCode: order.orderCode,
          orderId: order.orderCode,
          sync: { websiteOrders: true },
          breakdown: priceBreakdown({
            plan: str(existingByCode.selected_plan, 40) || order.plan,
            originalAmount: numOrNull(existingByCode.original_amount),
            discountPct: numOrNull(existingByCode.discount_pct),
            amount: numOrNull(existingByCode.amount),
            promoCode: str(existingByCode.promo_code, 60),
            referralCode: existingReferral,
            governorate: str(dupConfig?.governorate, 80) || order.governorate,
            slug: order.subdomain,
            orderCode: order.orderCode,
            status: str(existingByCode.status, 40) || 'pending_review',
          }),
          warnings: ['الطلب ده كان محفوظ قبل كده بنفس الرقم — ما اتعملش نسخة تانية.'],
        });
        return;
      }
      res.status(409).json({
        ok: false, savedToCloud: false, stage: 'website_orders_lookup',
        code: 'order_code_taken',
        errorCode: 'order_code_taken',
        messageAr: 'رقم الطلب مستخدم لطلب تاني — جرّب تاني.',
        orderCode: order.orderCode,
      });
      return;
    }

    // QA (brand-preview magic bytes): brand images were PUT
    // straight to the public store-brand-images bucket through a
    // signed ticket, so their bytes never passed this server.
    // Before the order may claim them, every own-bucket URL in the
    // config is head-fetched and magic-byte sniffed against its
    // extension; a disguised non-image (SVG/HTML/…) is deleted
    // from storage and the order is rejected. Runs after the
    // idempotent-duplicate return (a saved order stays saved) and
    // before pricing/promo claim (a rejection burns nothing).
    if (order.storeConfig) {
      const brandCheck = await verifyBrandPreviewImagesInConfig(cfg, order.storeConfig);
      if (!brandCheck.ok) {
        res.status(brandCheck.reason === 'unavailable' ? 502 : 400).json({
          ok: false, savedToCloud: false, stage: 'validation',
          code: brandCheck.reason === 'unavailable' ? 'brand_image_unavailable' : 'bad_brand_image',
          errorCode: 'validation',
          messageAr: brandCheck.reason === 'unavailable'
            ? 'تعذّر التأكد من صور البراند من السيرفر — الطلب لم يُحفظ، حاول تاني بعد لحظات.'
            : 'في صورة من صور البراند مش صورة سليمة (WebP أو JPEG أو PNG) — ارفعها من جديد وحاول تاني.',
          orderCode: order.orderCode,
        });
        return;
      }
    }

    // Authoritative pricing (Wave 1, SEC-33): admin_pricing_plans is
    // the only price source; missing/inactive/unpriced plan rejects.
    // Promo/referral percentages come from the DB, never the client.
    // The promo use itself is claimed atomically AFTER the slug
    // check, immediately before the order write, and released if
    // that write ultimately fails (see claimPromoUse).
    let promoClaim: PromoClaim | null = null;
    let promoClaimSettled = false;
    const releaseClaimIfOrderAbsent = async (): Promise<void> => {
      if (!promoClaim || promoClaimSettled) return;
      promoClaimSettled = true;
      // Ambiguous write outcomes: if the order row actually landed,
      // the claim belongs to it and must NOT be released.
      const probe = await supabaseRest(
        cfg,
        `website_orders?display_id=eq.${encodeURIComponent(order.orderCode)}&select=id&limit=1`,
        {},
        10000,
      ).catch(() => null);
      const landed =
        probe?.ok && Array.isArray(probe.data) && probe.data.length > 0;
      if (!landed) await releasePromoUse(cfg, promoClaim);
    };
    releaseClaimOnFailure = releaseClaimIfOrderAbsent;
    const pricing = await authoritativePlanPrice(cfg, order.plan);
    if (!pricing.ok) {
      res.status(pricing.status).json({
        ok: false, savedToCloud: false, stage: 'pricing', code: pricing.code,
        errorCode: pricing.code,
        messageAr: pricing.messageAr, orderCode: order.orderCode,
      });
      return;
    }
    if (order.plan !== 'custom') {
      const basePrice = pricing.price as number;
      if (!order.promoCode) {
        order.amount = basePrice;
        order.originalAmount = null;
        order.discountPct = null;
      } else {
        // Admin promo first (a created code ending in SK keeps its
        // own discount); referral shape is the fallback. We only
        // PEEK here to decide which path prices the order — the
        // authoritative claim (admin) / validation (referral) runs
        // after the slug check so a slug rejection burns nothing.
        const peek = await supabaseRest(
          cfg,
          `admin_promo_codes?code=eq.${encodeURIComponent(order.promoCode)}&select=code&limit=1`,
        );
        if (!peek.ok) {
          const err = dbError('admin_promo_codes_lookup', peek);
          console.error(`[orders/submit] promo lookup failed ${formatDbError(err)}`);
          res.status(502).json({
            ok: false, savedToCloud: false, errorCode: 'promo_unavailable',
            messageAr: 'تعذّر التأكد من كود الخصم من السيرفر — الطلب لم يُحفظ. حاول تاني بعد لحظات.',
            orderCode: order.orderCode,
          });
          return;
        }
        const isAdminPromo = Array.isArray(peek.data) && peek.data.length > 0;
        if (!isAdminPromo && isReferralCodeShape(order.promoCode)) {
          const referral = await validateReferral(cfg, order.promoCode, {
            slug: order.subdomain,
            email: order.customerEmail,
            phone: order.whatsapp,
          });
          if (
            !referral.valid ||
            (order.discountPct !== null && order.discountPct !== REFERRAL_DISCOUNT_PCT)
          ) {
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
          order.discountPct = REFERRAL_DISCOUNT_PCT;
          order.originalAmount = basePrice;
          order.amount = Math.max(
            0,
            Math.round(basePrice * (1 - REFERRAL_DISCOUNT_PCT / 100)),
          );
        } else if (isAdminPromo) {
          // Priced at claim time below (DB pct, CAS-incremented).
          order.originalAmount = basePrice;
        } else {
          res.status(400).json({
            ok: false, savedToCloud: false, stage: 'validation', code: 'promo_invalid',
            errorCode: 'promo_invalid',
            messageAr: 'كود الخصم مش صالح أو منتهي — شيله وحاول تاني.',
            orderCode: order.orderCode,
          });
          return;
        }
      }
    } else {
      // Custom = quoted later; no promo, no amount (validate()
      // already strips promoCode for custom).
      order.amount = null;
      order.originalAmount = null;
      order.discountPct = null;
    }

    // FLOW-7: rejected/cancelled/archived orders do NOT hold the
    // slug forever; an active/pending tenant store does. (The DB
    // partial unique index in wave4-data-safety.sql enforces the
    // same rule; pre-SQL the old unique(subdomain) may still 23505,
    // surfaced honestly as slug_taken below.)
    const bySlug = await supabaseRest(
      cfg,
      `website_orders?subdomain=eq.${encodeURIComponent(order.subdomain)}&select=display_id,status&limit=50`,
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
    const slugOrders = bySlug.ok && Array.isArray(bySlug.data)
      ? (bySlug.data as Record<string, unknown>[])
      : [];
    if (slugOrders.some((r) => !isTerminalOrderStatus(str(r.status, 40)))) {
      res.status(409).json({
        ok: false, savedToCloud: false, stage: 'website_orders_lookup',
        code: 'slug_taken', details: 'slug taken',
        errorCode: 'slug_taken',
        messageAr: 'رابط المتجر ده محجوز لطلب تاني — اختار رابط مختلف.',
        orderCode: order.orderCode,
      });
      return;
    }
    let byStore = await supabaseRest(
      cfg,
      `tenant_stores?subdomain=eq.${encodeURIComponent(order.subdomain)}&select=subdomain,status,owner_email,store_epoch&limit=1`,
    );
    if (!byStore.ok) {
      // Pre-epoch SQL: owner still readable, epoch treated as 1.
      byStore = await supabaseRest(
        cfg,
        `tenant_stores?subdomain=eq.${encodeURIComponent(order.subdomain)}&select=subdomain,status,owner_email&limit=1`,
      );
    }
    const existingStore = byStore.ok && Array.isArray(byStore.data) && byStore.data.length
      ? (byStore.data[0] as Record<string, unknown>)
      : null;
    if (existingStore && storeHoldsSlug(str(existingStore.status, 40))) {
      res.status(409).json({
        ok: false, savedToCloud: false, stage: 'tenant_stores_lookup',
        code: 'slug_taken', details: 'slug taken',
        errorCode: 'slug_taken',
        messageAr: 'رابط المتجر ده مستخدم لمتجر موجود — اختار رابط مختلف.',
        orderCode: order.orderCode,
      });
      return;
    }
    const reusableStore = Boolean(existingStore);
    // STEP1 slug epoch: reuse by a DIFFERENT canonical owner starts
    // a new epoch; same-owner re-register keeps it. The epoch rides
    // the order + store rows so approval can detect the change even
    // after submit overwrites owner_email (the old DB-09 hole), and
    // tenant data can be scoped per epoch (SQL fragment).
    const prevStoreEpoch = Math.max(
      1,
      Math.floor(Number(existingStore?.store_epoch)) || 1,
    );
    const slugOwnerChanged = Boolean(
      existingStore &&
        canonicalizeEmail(str(existingStore.owner_email, 200)) &&
        canonicalizeEmail(order.customerEmail) &&
        canonicalizeEmail(str(existingStore.owner_email, 200)) !==
          canonicalizeEmail(order.customerEmail),
    );
    const slugEpoch = existingStore
      ? prevStoreEpoch + (slugOwnerChanged ? 1 : 0)
      : 1;

    // Atomic promo claim (FLOW-2/3), bound to this order: from here
    // every failure return must release the claim (unless the order
    // row landed) and success keeps it — used_count moves exactly
    // once per saved discounted order.
    if (order.plan !== 'custom' && order.promoCode && !order.referralCode) {
      const claimed = await claimPromoUse(cfg, order.promoCode, order.discountPct, order.orderCode, { email: order.customerEmail, phone: order.whatsapp });
      if (!claimed.ok) {
        res.status(claimed.status).json({
          ok: false, savedToCloud: false, stage: 'promo', code: claimed.code,
          errorCode: claimed.code,
          messageAr: claimed.messageAr, orderCode: order.orderCode,
        });
        return;
      }
      promoClaim = claimed.claim;
      order.discountPct = claimed.claim.discountPct;
      order.amount = Math.max(
        0,
        Math.round((order.originalAmount ?? 0) * (1 - claimed.claim.discountPct / 100)),
      );
    }

    // Module 3 (affiliate coupons): server-side money snapshot.
    // Gross/net are the authoritative amounts just derived above
    // (client amounts are never trusted); commission terms are
    // read from the ACTIVE admin coupon row at submit time, so a
    // later terms edit never rewrites this order's commission.
    // Referral coupons snapshot gross/discount with commission
    // 'none' (they are not partner coupons). Pre-SQL the terms
    // read fails and commission snapshots as 'none' with a
    // warning — the order itself is never blocked by analytics.
    let moneySnapshot: OrderMoneySnapshot | null = null;
    if (
      order.plan !== 'custom' &&
      order.promoCode &&
      order.amount !== null &&
      order.originalAmount !== null
    ) {
      let commissionType: OrderMoneySnapshot['partnerCommissionType'] = 'none';
      let commissionValue = 0;
      if (promoClaim) {
        const terms = await supabaseRest(
          cfg,
          `admin_promo_codes?code=eq.${encodeURIComponent(promoClaim.code)}&select=commission_type,commission_value&limit=1`,
          {},
          5000,
        ).catch(() => null);
        const termRow =
          terms?.ok && Array.isArray(terms.data) && terms.data.length
            ? (terms.data[0] as Record<string, unknown>)
            : null;
        if (termRow) {
          commissionType =
            normalizeCommissionType(termRow.commission_type) ?? 'none';
          const rawValue = Number(termRow.commission_value);
          commissionValue = Number.isFinite(rawValue) ? rawValue : 0;
        } else {
          warnings.push(
            'عمولة الشريك ما اتسجلتش على الطلب (أعمدة العمولات لسه مش في قاعدة البيانات — مايجريشن affiliate-coupons-system محتاج يشتغل).',
          );
        }
      }
      moneySnapshot = buildOrderMoneySnapshot({
        gross: order.originalAmount,
        net: order.amount,
        commissionType,
        commissionValue,
      });
    }

    const rowUuid = globalThis.crypto.randomUUID();
    // FLOW-11: receipt failure = no success. A supplied receipt that
    // stored nowhere (or a pre-uploaded path that does not exist)
    // aborts BEFORE the order write and releases the promo claim.
    let receipt: ReceiptResult;
    try {
      receipt = await storeReceipt(cfg, order, rowUuid);
    } catch (err) {
      receipt = {
        adminReceiptUrl: '',
        websiteReceiptPath: null,
        failed: Boolean(order.receiptDataUrl),
        warning: `رفع إيصال التحويل فشل (${err instanceof Error ? err.message : 'خطأ تخزين'}) — الطلب لم يُحفظ، حاول تاني.`,
      };
    }
    if (!order.receiptDataUrl && order.receiptPath) {
      const bucket = order.receiptPath.startsWith('receipts/') ? 'receipts' : 'order-receipts';
      const objectPath = order.receiptPath.startsWith('receipts/')
        ? order.receiptPath.slice('receipts/'.length)
        : order.receiptPath;
      const exists = await supabaseStorageDownloadBase64(cfg, bucket, objectPath).catch(() => null);
      if (!exists) {
        receipt = {
          ...receipt,
          failed: true,
          warning: 'إيصال التحويل المرفوع مش موجود في التخزين — ارفعه تاني وحاول.',
        };
      }
    }
    if (receipt.failed) {
      await releaseClaimIfOrderAbsent();
      res.status(502).json({
        ok: false, savedToCloud: false, stage: 'receipt_storage',
        code: 'receipt_storage_failed', errorCode: 'receipt_storage_failed',
        messageAr: receipt.warning ?? 'رفع إيصال التحويل فشل — الطلب لم يُحفظ، حاول تاني.',
        orderCode: order.orderCode,
        warnings: [receipt.warning].filter(Boolean),
      });
      return;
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
      // Module 3 money snapshot (sequential path; the atomic RPC
      // ignores unknown keys, so the post-readback PATCH below
      // stamps the same values on that path).
      ...(moneySnapshot
        ? {
            gross_amount: moneySnapshot.grossAmount,
            promo_discount_amount: moneySnapshot.promoDiscountAmount,
            partner_commission_type: moneySnapshot.partnerCommissionType,
            partner_commission_rate: moneySnapshot.partnerCommissionRate,
            partner_commission_amount: moneySnapshot.partnerCommissionAmount,
          }
        : {}),
      status: 'pending_review',
      store_config: order.storeConfig,
      // Module 4: server-stamped terms acceptance. The atomic
      // submit_order_sync RPC writes a fixed column list and
      // ignores this key; the post-readback PATCH below stamps it
      // on that path (same pattern as server_verified).
      terms_accepted_at: new Date().toISOString(),
      idempotency_fingerprint: await orderFingerprint(order),
      store_epoch: slugEpoch,
      // Only ever true with verified-identity proof (above); omitted
      // otherwise so the column default (false) stands.
      ...(identityServerVerified ? { server_verified: true } : {}),
    };
    // Minimal core payload (original schema.sql columns only) for the
    // schema-resilient retry when the live DB is behind the code.
    // STEP1: minimal = ORIGINAL schema columns only, but ALL of
    // them — store_config/notes/receipt fields are base columns and
    // must never be dropped by the resilient retry.
    const websiteMinimal: Record<string, unknown> = {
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
      status: 'pending_review',
      store_config: order.storeConfig,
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
      is_live: false,
      template_id: order.templateId,
      store_config: order.storeConfig ?? {},
      store_epoch: slugEpoch,
      sales_total: 0,
      orders_count: 0,
    };
    const storeMinimal: Record<string, unknown> = {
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
      referral: false, promo: Boolean(promoClaim),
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
        await releaseClaimIfOrderAbsent();
        res.status(409).json(
          dbErrorBody(rpcErr, {
            savedToCloud: false,
            errorCode: 'slug_taken',
            messageAr: 'رابط المتجر أو رقم الطلب محجوز — اختار رابط مختلف وحاول تاني.',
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
        await releaseClaimIfOrderAbsent();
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
            // TEL-2: friendly Arabic only; exact cause is logged
            // server-side by dbErrorBody.
            messageAr: conflict
              ? 'رابط المتجر أو رقم الطلب محجوز — اختار رابط مختلف وحاول تاني.'
              : paymentConstraint
                ? 'طريقة الدفع المختارة مش مقبولة — جرّب طريقة الدفع التانية أو كلّمنا واتساب.'
                : err.messageAr,
            orderCode: order.orderCode,
          }),
        );
        return;
      }
      sync.websiteOrders = true;
      if (usedMinimal) {
        // STEP1: backfill every non-minimal field column-by-column
        // (promo/referral/money/terms/fingerprint/epoch). Columns
        // that truly do not exist yet are NAMED in the warning —
        // never a silent config/commission loss.
        const lost: string[] = [];
        for (const [col, val] of Object.entries(websiteRow)) {
          if (col in websiteMinimal || val === undefined) continue;
          const bf = await supabaseRest(
            cfg,
            `website_orders?id=eq.${encodeURIComponent(rowUuid)}`,
            { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ [col]: val }) },
            8000,
          ).catch(() => null);
          if (!bf?.ok) lost.push(col);
        }
        if (lost.length) {
          warnings.push(`أعمدة لسه مش في قاعدة البيانات وما اتسجلتش على الطلب: ${lost.join(', ')} — شغّل مايجريشن STEP1.`);
        }
      }

      // Mirrors. The order is saved; failures here are warnings,
      // never a lost order and never a fake all-synced claim.
      const adminUpsert = await supabaseInsertResilient(
        cfg, 'admin_orders?on_conflict=order_code', adminFull, adminMinimal,
        { prefer: 'resolution=merge-duplicates,return=minimal' },
      );
      sync.adminOrders = adminUpsert.result.ok;
      if (!sync.adminOrders) {
        const err = dbError('admin_orders_upsert', adminUpsert.result);
        console.error(`[orders/submit] admin mirror ${formatDbError(err)}`);
        warnings.push('نسخة الطلب في لوحة الأدمن ما اتحفظتش — الطلب الأساسي محفوظ.');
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
        console.error(`[orders/submit] tenant store ${formatDbError(err)}`);
        warnings.push('سجل المتجر المعلّق ما اتعملش — هيتعمل وقت الاعتماد.');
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
      // Release only when no row with OUR id landed; a row under a
      // different id is someone else's order and must not keep (or
      // be charged) this claim.
      if (!savedRow || str(savedRow.id, 60) !== rowUuid) {
        promoClaimSettled = true;
        if (promoClaim) await releasePromoUse(cfg, promoClaim);
      }
      console.error(
        `[orders/submit] readback verify failed order=${order.orderCode} http=${readback.status}`,
      );
      res.status(502).json({
        ok: false,
        savedToCloud: false,
        stage: 'readback_verify',
        code: 'readback_mismatch',
        message: `display_id ${order.orderCode} did not read back with id ${rowUuid} (readback HTTP ${readback.status})`,
        details: 'order readback mismatch',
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

    // Module 4: stamp terms_accepted_at on the atomic-RPC path
    // (the sequential insert already carried it; is.null keeps the
    // original stamp). Pre-fortress-SQL the column is absent and
    // the buyer is told honestly via warnings.
    // STEP1: fingerprint + epoch stamps on the atomic-RPC path
    // (fixed column list ignores them; is.null keeps originals).
    for (const [col, val] of [
      ['idempotency_fingerprint', websiteRow.idempotency_fingerprint],
      ['store_epoch', slugEpoch],
    ] as const) {
      await supabaseRest(
        cfg,
        `website_orders?id=eq.${encodeURIComponent(rowUuid)}&${col}=is.null`,
        { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ [col]: val }) },
        8000,
      ).catch(() => null);
    }
    const termsStamp = await supabaseRest(
      cfg,
      `website_orders?id=eq.${encodeURIComponent(rowUuid)}&terms_accepted_at=is.null`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ terms_accepted_at: new Date().toISOString() }),
      },
      8000,
    ).catch(() => null);
    if (!termsStamp?.ok) {
      warnings.push(
        'موافقتك على الشروط اتسجلت مع الطلب، بس عمود terms_accepted_at لسه مش في قاعدة البيانات (مايجريشن final-fortress-hardening محتاج يشتغل).',
      );
    }

    // Module 3: stamp the money snapshot on the atomic-RPC path
    // (fixed column list ignores the keys; sequential insert
    // already carried them). gross_amount is.null keeps the
    // original stamp on any replay; pre-SQL the columns are
    // absent and the buyer/admin is told honestly via warnings.
    if (moneySnapshot) {
      const snapshotStamp = await supabaseRest(
        cfg,
        `website_orders?id=eq.${encodeURIComponent(rowUuid)}&gross_amount=is.null`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            gross_amount: moneySnapshot.grossAmount,
            promo_discount_amount: moneySnapshot.promoDiscountAmount,
            partner_commission_type: moneySnapshot.partnerCommissionType,
            partner_commission_rate: moneySnapshot.partnerCommissionRate,
            partner_commission_amount: moneySnapshot.partnerCommissionAmount,
          }),
        },
        8000,
      ).catch(() => null);
      if (!snapshotStamp?.ok) {
        warnings.push(
          'لقطة الفلوس (إجمالي/خصم/عمولة شريك) ما اتسجلتش على الطلب — أعمدة affiliate-coupons-system لسه مش في قاعدة البيانات.',
        );
      }
    }

    if (identityServerVerified) {
      // The atomic submit_order_sync RPC writes a fixed column list
      // and ignores server_verified in the jsonb payload, so stamp
      // it explicitly now that the row is readback-verified.
      // Best-effort: pre-Wave-2-SQL the column does not exist yet
      // and referral credit stays pending by design.
      await supabaseRest(
        cfg,
        `website_orders?id=eq.${encodeURIComponent(rowUuid)}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ server_verified: true }),
        },
        8000,
      ).catch(() => null);
    }

    if (reusableStore) {
      // STEP1 slug reuse reset: the suspended/archived row becomes
      // THIS order's pending store. A different owner inherits
      // NOTHING — payment/shipping/domain/counters/approval are
      // cleared and the epoch bumps; same owner keeps their own
      // payment/shipping. Guarded to non-live statuses so a racing
      // activation is never downgraded; missing columns are
      // stripped one by one (pre-SQL) with the reset still applied
      // to every column that exists.
      const reviveRow: Record<string, unknown> = {
        brand_name: order.brandName,
        owner_name: order.clientName,
        owner_phone: order.whatsapp,
        owner_email: order.customerEmail || null,
        plan_tier: order.plan,
        status: 'pending',
        is_live: false,
        template_id: order.templateId,
        store_config: order.storeConfig ?? {},
        store_epoch: slugEpoch,
        approved_at: null,
        rejection_reason: null,
        ...(slugOwnerChanged
          ? {
              payment_settings_json: null,
              shipping_rates_json: null,
              sales_total: 0,
              orders_count: 0,
              custom_domain: null,
              vercel_status: null,
            }
          : {}),
      };
      let revive = await supabaseRest(
        cfg,
        `tenant_stores?subdomain=eq.${encodeURIComponent(order.subdomain)}&status=neq.active&status=neq.pending`,
        { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(reviveRow) },
      ).catch(() => null);
      for (const col of ['store_epoch','is_live','approved_at','rejection_reason','payment_settings_json','shipping_rates_json','custom_domain','vercel_status']) {
        if (revive?.ok || !JSON.stringify(revive?.data ?? '').includes(col)) continue;
        delete reviveRow[col];
        revive = await supabaseRest(
          cfg,
          `tenant_stores?subdomain=eq.${encodeURIComponent(order.subdomain)}&status=neq.active&status=neq.pending`,
          { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(reviveRow) },
        ).catch(() => null);
      }
      if (revive?.ok && Array.isArray(revive.data) && revive.data.length === 1) {
        sync.merchantStore = true;
        if (slugOwnerChanged) {
          warnings.push('الرابط كان لمالك مختلف — إعدادات الدفع/الشحن والدومين والعدادات اتصفّرت وبدأ epoch جديد.');
        }
      } else {
        warnings.push('سجل المتجر القديم (الموقوف) ما اتفعّلش كمعلّق للطلب الجديد — هيتعمل وقت الاعتماد.');
      }
    } else if (sync.merchantStore) {
      // Fresh store (atomic RPC ignores store_epoch): stamp it.
      await supabaseRest(
        cfg,
        `tenant_stores?subdomain=eq.${encodeURIComponent(order.subdomain)}&store_epoch=is.null`,
        { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ store_epoch: slugEpoch }) },
        8000,
      ).catch(() => null);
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
        serverVerified: identityServerVerified,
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
    const email = await withTimeoutAbortable(
      async (deadline) =>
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
          signal: deadline.signal,
          deadlineAt: deadline.deadlineAt,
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
        'admin_orders', 'order_code', order.orderCode, email.ok, email.provider, emailError, 'admin',
      );
    }
    await markEmailNotified(
      'website_orders', 'display_id', order.orderCode, email.ok, email.provider, emailError, 'admin',
    );
    if (!email.ok && email.errorAr) warnings.push(email.errorAr);

    res.status(200).json({
      ok: true,
      savedToCloud: true,
      orderCode: order.orderCode,
      // STEP1: client-facing id is the SK code (tracking rejects UUIDs).
      orderId: order.orderCode,
      slug: order.subdomain,
      atomic,
      verified: true,
      sync,
      ...(promoClaim
        ? {
            promo: {
              code: promoClaim.code,
              discountPct: promoClaim.discountPct,
              usedCount: promoClaim.claimedUsedCount,
            },
          }
        : {}),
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
      breakdown: priceBreakdown({
        plan: order.plan,
        originalAmount: order.originalAmount,
        discountPct: order.discountPct,
        amount: order.amount,
        promoCode: order.promoCode,
        referralCode: order.referralCode,
        governorate: order.governorate,
        slug: order.subdomain,
        orderCode: order.orderCode,
        status: 'pending_review',
      }),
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
    if (releaseClaimOnFailure) {
      await releaseClaimOnFailure().catch(() => null);
    }
    try {
      res.status(502).json({
        ok: false,
        savedToCloud: false,
        stage: 'submit',
        code: 'unexpected_error',
        errorCode: 'save_failed',
        messageAr: 'حصلت مشكلة أثناء حفظ الطلب على السيرفر — حاول تاني.',
        ...(orderCodeForError ? { orderCode: orderCodeForError } : {}),
      });
    } catch {
      // Response already sent — nothing safe left to do.
    }
  }
}
