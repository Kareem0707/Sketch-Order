// Checkout M3 frontend (2026-12-13) — POST /api/orders/submit client.
//
// Reliability contract (full spec:
// research/checkout-reliability-2026-12-13/workerA-contract.md):
//   - Success is ONLY HTTP 2xx with JSON { ok: true,
//     savedToCloud: true }. Anything else — non-2xx, ok:false,
//     savedToCloud missing/false, malformed JSON, network failure,
//     15s timeout — is an error carrying the EXACT reason, shown in
//     the red error card with retry + WhatsApp fallback.
//   - There is NO localStorage fallback and NO fake success: an
//     order that did not reach the cloud is never presented as sent.
//   - Retries reuse the same order id (idempotencyKey), so the
//     server can dedupe a retry after an ambiguous timeout.
import type { ClientOrderRequest } from '../../types';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';

export const ORDER_SUBMIT_TIMEOUT_MS = 15_000;
export const ORDER_SUBMIT_URL = '/api/orders/submit';

export interface CheckoutReceiptPayload {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Raw base64 (no data: prefix) of the compressed receipt image. */
  dataBase64: string;
}

export interface CheckoutSubmitPayload {
  /** SK-XXXXXX display id; also the idempotency key for retries. */
  idempotencyKey: string;
  /** Structured order fields — template/slug/phone are fields of
   *  their own, never buried in notes. Mirrors ClientOrderRequest
   *  (the website_orders row shape) plus the explicit aliases. */
  order: ClientOrderRequest & {
    storeName: string;
    slug: string;
    ownerPhone: string;
    /** English one-word template display name (Kareem's rule). */
    templateNameEn: string;
    storeType: string;
  };
  receipt: CheckoutReceiptPayload;
}

export interface CheckoutSubmitSuccess {
  orderId: string;
  raw: Record<string, unknown>;
}

export class OrderSubmitError extends Error {
  readonly status: number | null;
  /** Raw server detail (errorCode / detail{httpStatus,dbCode,dbMessage}
   *  / per-field errors) for the «التفاصيل التقنية» collapsible. */
  readonly detail: string;
  constructor(message: string, status: number | null = null, detail = '') {
    super(message);
    this.name = 'OrderSubmitError';
    this.status = status;
    this.detail = detail;
  }
}

/** Flatten whatever technical detail the server sent into plain lines.
 *  Exported for the FIX4 fixtures (exact-detail rendering). */
export function serverDetail(
  body: Record<string, unknown> | null,
  status: number | null,
  rawText = '',
): string {
  const lines: string[] = [];
  if (status !== null) lines.push(`HTTP ${status}`);
  if (body) {
    // FIX4: the exact server error — stage + Postgres/PostgREST
    // code/message/details/hint verbatim, so «التفاصيل التقنية»
    // shows the real cause (missing table/column/constraint/…),
    // never a paraphrase.
    for (const key of ['stage', 'code', 'message', 'details', 'hint', 'errorCode']) {
      const value = body[key];
      if (typeof value === 'string' && value.trim()) {
        lines.push(`${key}: ${value.trim()}`);
      }
    }
    if (Array.isArray(body.missing) && body.missing.length) {
      lines.push(`missing: ${body.missing.join(', ')}`);
    }
    if (Array.isArray(body.warnings)) {
      for (const warning of body.warnings) {
        if (typeof warning === 'string' && warning.trim()) {
          lines.push(`warning: ${warning.trim()}`);
        }
      }
    }
    const detail = body.detail;
    if (typeof detail === 'string' && detail.trim()) {
      lines.push(detail.trim());
    } else if (detail && typeof detail === 'object') {
      for (const [k, v] of Object.entries(detail as Record<string, unknown>)) {
        if (v !== null && v !== undefined && String(v).trim()) {
          lines.push(`${k}: ${String(v).trim()}`);
        }
      }
    }
    const errors = body.errors;
    if (errors && typeof errors === 'object') {
      for (const [k, v] of Object.entries(errors as Record<string, unknown>)) {
        if (typeof v === 'string' && v.trim()) lines.push(`${k}: ${v.trim()}`);
      }
    }
    if (typeof body.savedToCloud === 'boolean') {
      lines.push(`savedToCloud: ${body.savedToCloud}`);
    }
  } else if (rawText.trim()) {
    lines.push(rawText.trim().slice(0, 500));
  }
  return lines.join('\n');
}

function serverReason(body: Record<string, unknown> | null): string | null {
  if (!body) return null;
  for (const key of ['messageAr', 'errorAr', 'error', 'message', 'reason']) {
    const value = body[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

export async function postOrderSubmit(
  payload: CheckoutSubmitPayload,
  timeoutMs: number = ORDER_SUBMIT_TIMEOUT_MS,
): Promise<CheckoutSubmitSuccess> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(ORDER_SUBMIT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload.order, orderCode: payload.idempotencyKey, receiptDataUrl: `data:${payload.receipt.mimeType};base64,${payload.receipt.dataBase64}`, receiptName: payload.receipt.fileName }),
      signal: ctrl.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new OrderSubmitError(
        `انتهت مهلة إرسال الطلب (${Math.round(timeoutMs / 1000)} ثانية) — لم يصل تأكيد الحفظ من الخادم.`,
        null,
        `POST ${ORDER_SUBMIT_URL} timeout after ${timeoutMs}ms (AbortError)`,
      );
    }
    throw new OrderSubmitError(
      `تعذّر الاتصال بالخادم لإرسال الطلب${err instanceof Error && err.message ? `: ${err.message}` : ''}`,
      null,
      `POST ${ORDER_SUBMIT_URL} network error: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`,
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text().catch(() => '');
  let body: Record<string, unknown> | null = null;
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    body = null;
  }

  if (!res.ok) {
    throw new OrderSubmitError(
      serverReason(body) ??
        `رفض الخادم حفظ الطلب (HTTP ${res.status})${text.trim() ? `: ${text.trim().slice(0, 200)}` : ''}`,
      res.status,
      serverDetail(body, res.status, text),
    );
  }
  if (!body || body.ok !== true || body.savedToCloud !== true) {
    throw new OrderSubmitError(
      serverReason(body) ??
        'لم يؤكد الخادم حفظ الطلب سحابياً (savedToCloud) — لم يُعتبر الطلب مُرسلاً.',
      res.status,
      serverDetail(body, res.status, text),
    );
  }

  const orderId =
    (typeof body.orderId === 'string' && body.orderId) ||
    (typeof body.orderCode === 'string' && body.orderCode) ||
    payload.idempotencyKey;
  return { orderId, raw: body };
}

/** Strip the data: prefix — the API takes raw base64. */
export function dataUrlToBase64(dataUrl: string): string {
  const comma = dataUrl.indexOf(',');
  return comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
}

// ---------------------------------------------------------------------------
// M1 frontend fallback (2026-12-13): when POST /api/orders/submit fails
// (e.g. missing service-role key -> 503), the browser tries BOTH
//   1. a direct Supabase upsert into website_orders (anon INSERT policy;
//      ignoreDuplicates on display_id = ON CONFLICT DO NOTHING, so it
//      stays insert-only under RLS and a retry never duplicates), plus
//      the receipt upload to the private `receipts` bucket and a
//      best-effort admin_orders mirror, and
//   2. POST /api/notify-admin-order with the full order payload.
// The red error card shows ONLY if both fail. If the upsert saved but
// the email failed (or vice versa) the caller shows the success screen
// with an honest amber warning naming which leg failed.
// ---------------------------------------------------------------------------

export interface OrderFallbackResult {
  orderId: string;
  /** website_orders row saved (or already existed under this code). */
  savedToCloud: boolean;
  /** Admin notification email accepted by /api/notify-admin-order. */
  emailNotified: boolean;
  receiptPath: string | null;
  warnings: string[];
  /** Technical detail lines for «التفاصيل التقنية» when both legs fail. */
  detail: string;
}

const ADMIN_PLAN_IDS: Record<string, string> = {
  standard: 'economy',
  pro: 'pro',
  custom: 'custom_3d',
};

function pgDetail(error: unknown): string {
  if (!error || typeof error !== 'object') return String(error ?? '');
  const e = error as Record<string, unknown>;
  return ['code', 'message', 'details', 'hint', 'status']
    .filter((k) => e[k] !== null && e[k] !== undefined && String(e[k]).trim())
    .map((k) => `${k}: ${String(e[k]).trim()}`)
    .join(' · ');
}

function base64ToBlob(dataBase64: string, mimeType: string): Blob {
  const binary = atob(dataBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
}

export async function fallbackDirectOrderSubmit(
  payload: CheckoutSubmitPayload,
): Promise<OrderFallbackResult> {
  const order = payload.order;
  const warnings: string[] = [];
  const details: string[] = [];
  let savedToCloud = false;
  let emailNotified = false;
  let receiptPath: string | null = null;

  // --- Leg 1: direct Supabase upsert -----------------------------------
  if (!isSupabaseConfigured || !supabase) {
    details.push('fallback upsert: Supabase غير مهيأ في المتصفح (VITE_SUPABASE_URL / ANON_KEY).');
  } else {
    const rowUuid = crypto.randomUUID();
    // Receipt first (same order as the legacy client flow): the row is
    // created with receipt_path already set. Upload failure does not
    // block the order row — it becomes a warning + technical detail.
    try {
      const safeName = payload.receipt.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      receiptPath = `receipts/${rowUuid}/${safeName}`;
      const { error: uploadError } = await supabase.storage
        .from('receipts')
        .upload(receiptPath, base64ToBlob(payload.receipt.dataBase64, payload.receipt.mimeType), {
          upsert: false,
          contentType: payload.receipt.mimeType,
        });
      if (uploadError) throw uploadError;
    } catch (err) {
      details.push(`fallback receipt upload: ${pgDetail(err)}`);
      warnings.push('صورة الإيصال ما اترفعتش مع الحفظ المباشر — ابعتها واتساب للتأكيد.');
      receiptPath = null;
    }

    const numericAmount = typeof order.amount === 'number' ? order.amount : Number(order.amount);
    const row: Record<string, unknown> = {
      id: rowUuid,
      display_id: payload.idempotencyKey,
      client_name: order.clientName,
      customer_email: order.customerEmail ?? null,
      is_google_verified: order.isGoogleVerified ?? false,
      whatsapp_number: order.whatsappNumber,
      brand_name: order.brandName,
      subdomain: order.subdomain,
      selected_plan: order.selectedPlan,
      plan_name: order.planName,
      amount: Number.isFinite(numericAmount) ? numericAmount : null,
      template_id: order.templateId,
      template_name: order.templateName,
      payment_method: order.paymentMethod,
      transaction_ref: order.transactionRef ?? null,
      receipt_path: receiptPath,
      receipt_name: payload.receipt.fileName,
      receipt_uploaded_at: order.receiptUploadedAt ?? new Date().toISOString(),
      notes: order.notes ?? null,
      promo_code: order.promoCode ?? null,
      // Referral attribution must survive the fallback path too —
      // approval credits the referrer from these columns.
      referral_code: order.referralCode ?? null,
      referrer_slug: order.referrerSlug ?? null,
      original_amount: order.originalAmount ?? null,
      discount_pct: order.discountPct ?? null,
      status: 'pending_review',
      store_config: order.customStoreConfig
        ? { ...order.customStoreConfig, governorate: order.governorate ?? order.customStoreConfig.governorate }
        : null,
    };
    const upsertRow = (r: Record<string, unknown>) =>
      supabase!
        .from('website_orders')
        .upsert(r, { onConflict: 'display_id', ignoreDuplicates: true });
    let { error } = await upsertRow(row);
    if (error && ['42703', 'PGRST204'].includes((error as { code?: string }).code ?? '')) {
      // Pre-migration DB: retry without the optional columns.
      const {
        store_config: _sc,
        promo_code: _pc,
        referral_code: _rc,
        referrer_slug: _rs,
        original_amount: _oa,
        discount_pct: _dp,
        ...core
      } = row;
      ({ error } = await upsertRow(core));
      if (!error) warnings.push('الطلب اتحفظ من غير أعمدة البرومو/إعدادات الاستوديو.');
    }
    if (error) {
      details.push(`fallback website_orders upsert: ${pgDetail(error)}`);
    } else {
      savedToCloud = true;
      // Best-effort admin mirror so the order is visible in مواقعي /
      // the admin inbox even when the server path is down. Anon may
      // INSERT pending admin_orders; failure here never unsaves.
      const { error: mirrorError } = await supabase
        .from('admin_orders')
        .upsert(
          {
            order_code: payload.idempotencyKey,
            customer_name: order.clientName,
            customer_email: order.customerEmail ?? null,
            customer_phone: order.whatsappNumber,
            store_name: order.brandName,
            store_slug: order.subdomain,
            plan_id: ADMIN_PLAN_IDS[order.selectedPlan] ?? order.selectedPlan,
            template_slug: order.templateId,
            amount_egp: Number.isFinite(numericAmount) ? numericAmount : null,
            original_amount_egp: order.originalAmount ?? null,
            discount_pct: order.discountPct ?? null,
            payment_method: order.paymentMethod,
            receipt_url: receiptPath,
            status: 'pending',
            email_notified: false,
          },
          { onConflict: 'order_code', ignoreDuplicates: true },
        );
      if (mirrorError) {
        details.push(`fallback admin_orders mirror: ${pgDetail(mirrorError)}`);
      }
    }
  }

  // --- Leg 2: admin notification email ---------------------------------
  // Attempted regardless of leg 1: if the DB save failed, the email is
  // the admin's only copy of the order; if it saved, this is the alert.
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ORDER_SUBMIT_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch('/api/notify-admin-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order: {
            orderCode: payload.idempotencyKey,
            customerName: order.clientName,
            customerEmail: order.customerEmail ?? '',
            whatsapp: order.whatsappNumber,
            storeName: order.brandName,
            storeSlug: order.subdomain,
            planName: order.selectedPlan,
            templateName: order.templateNameEn,
            paymentMethod: order.paymentMethod,
            amount: order.amount,
            receiptName: payload.receipt.fileName,
            // CID receipt on the Resend copy even on the fallback leg.
            receiptDataUrl: `data:${payload.receipt.mimeType};base64,${payload.receipt.dataBase64}`,
            governorate: order.governorate ?? '',
            notes: order.notes ?? '',
          },
        }),
        signal: ctrl.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text().catch(() => '');
    let body: Record<string, unknown> | null = null;
    try {
      body = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      body = null;
    }
    emailNotified = res.ok && body?.ok === true;
    if (!emailNotified) {
      details.push(
        `fallback notify-admin-order: ${serverDetail(body, res.status, text) || `HTTP ${res.status}`}`,
      );
      if (body && typeof body.errorAr === 'string' && body.errorAr) {
        warnings.push(body.errorAr);
      }
    }
  } catch (err) {
    details.push(
      `fallback notify-admin-order network: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`,
    );
  }

  return {
    orderId: payload.idempotencyKey,
    savedToCloud,
    emailNotified,
    receiptPath,
    warnings,
    detail: details.join('\n'),
  };
}
