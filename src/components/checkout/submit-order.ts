// Checkout M3 frontend (2026-12-13) — POST /api/orders/submit client.
//
// Reliability contract (full spec:
// research/checkout-reliability-2026-12-13/workerA-contract.md):
//   - Success is ONLY HTTP 2xx with JSON { ok: true,
//     savedToCloud: true }. Anything else — non-2xx, ok:false,
//     savedToCloud missing/false, malformed JSON, network failure,
//     15s timeout — is an error carrying the EXACT reason, shown in
//     the red error card with retry + WhatsApp fallback.
//   - There is NO localStorage fallback, NO direct browser write to
//     website_orders/tenant_stores/admin_orders (FLOW-4/SEC-2: the
//     old M1 fallback upsert bypassed server pricing/promo/referral
//     validation and was deleted in Wave 1), and NO fake success: an
//     order that did not reach the cloud is never presented as sent.
//     Failure = clear retryable Arabic error; retry reuses the same
//     order id so the server dedupes (idempotent).
//   - Retries reuse the same order id (idempotencyKey), so the
//     server can dedupe a retry after an ambiguous timeout.
import type { ClientOrderRequest } from '../../types';
import {
  MAX_ORDER_PAYLOAD_BYTES,
  PAYLOAD_TOO_LARGE_AR,
} from '../../../config/payload-limits';
import { supabase } from '../../lib/supabase';
import { TURNSTILE_FAILED_AR } from '../../utils/turnstile-loader';
import { safeJsonParse } from '../../lib/safe';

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
    /** Required terms checkbox (Module 4) — server rejects false. */
    termsAccepted: boolean;
  };
  receipt: CheckoutReceiptPayload;
  /** Stage 1 Turnstile token (order_submit), required fail-closed. */
  turnstileToken?: string;
}

export interface OrderPriceBreakdown {
  plan: string;
  originalAmount: number | null;
  discountPct: number | null;
  amount: number | null;
  promoCode: string | null;
  referralCode: string | null;
  governorate: string;
  slug: string;
  orderCode: string;
  status: string;
}

export interface CheckoutSubmitSuccess {
  orderId: string;
  raw: Record<string, unknown>;
  /** FLOW-10: every server warning, surfaced to the buyer. */
  warnings: string[];
  /** FLOW-12: authoritative charged breakdown from the server. */
  breakdown: OrderPriceBreakdown | null;
}

export class OrderSubmitError extends Error {
  readonly status: number | null;
  /** True when retrying the SAME payload/order id can succeed
   *  (network, timeout, 429, 5xx). Definitive rejections
   *  (400/403/409) are not retryable without changing the order. */
  readonly retryable: boolean;
  /** Raw server detail (errorCode / detail{httpStatus,dbCode,dbMessage}
   *  / per-field errors) for the «تفاصيل إضافية عن الخطأ» collapsible. */
  readonly detail: string;
  constructor(message: string, status: number | null = null, detail = '') {
    super(message);
    this.name = 'OrderSubmitError';
    this.status = status;
    this.retryable = status === null || status === 429 || status >= 500;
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
  if (status !== null) lines.push(`رمز الاستجابة: ${status}`);
  if (body) {
    // FIX4: the exact server error — stage + Postgres/PostgREST
    // code/message/details/hint verbatim, so «تفاصيل إضافية عن الخطأ»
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
      lines.push(`تأكيد الحفظ: ${body.savedToCloud ? 'نعم' : 'لا'}`);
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

/** Identity proof headers (SEC-9/24): Supabase session JWT and/or
 *  the stored Google credential, when signed in. The server stamps
 *  website_orders.server_verified only when this identity's email
 *  matches the order email — guests submit exactly as before. */
async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  try {
    const credential = sessionStorage.getItem('sketch_google_credential');
    if (credential) headers['x-google-credential'] = credential;
  } catch {
    // ignore
  }
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        headers.Authorization = `Bearer ${data.session.access_token}`;
      }
    } catch {
      // guest checkout continues without a session
    }
  }
  return headers;
}

export async function postOrderSubmit(
  payload: CheckoutSubmitPayload,
  timeoutMs: number = ORDER_SUBMIT_TIMEOUT_MS,
): Promise<CheckoutSubmitSuccess> {
  if (!payload.turnstileToken) {
    throw new OrderSubmitError(TURNSTILE_FAILED_AR, 403, 'turnstile: no token');
  }
  // VER-01 preflight: serialize ONCE and measure UTF-8 bytes before
  // anything is sent. Over 2.5MB (Studio base64 images + receipt)
  // the platform would 413 with no Arabic explanation — block here
  // with guidance instead. 413 = not retryable as-is.
  const requestBody = JSON.stringify({
    ...payload.order,
    turnstileToken: payload.turnstileToken,
    orderCode: payload.idempotencyKey,
    receiptDataUrl: `data:${payload.receipt.mimeType};base64,${payload.receipt.dataBase64}`,
    receiptName: payload.receipt.fileName,
  });
  const payloadBytes = new TextEncoder().encode(requestBody).length;
  if (payloadBytes > MAX_ORDER_PAYLOAD_BYTES) {
    throw new OrderSubmitError(
      PAYLOAD_TOO_LARGE_AR,
      413,
      `POST ${ORDER_SUBMIT_URL} preflight payloadBytes=${payloadBytes} limit=${MAX_ORDER_PAYLOAD_BYTES}`,
    );
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(ORDER_SUBMIT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: requestBody,
      signal: ctrl.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new OrderSubmitError(
        `انتهت مهلة إرسال الطلب (${Math.round(timeoutMs / 1000)} ثانية) — لم يصلنا تأكيد حفظ الطلب، والطلب لم يُعتبر مُرسلاً. اضغط «إعادة المحاولة» — نفس رقم الطلب هيتستخدم ومش هيتكرر.`,
        null,
        `POST ${ORDER_SUBMIT_URL} timeout after ${timeoutMs}ms (AbortError)`,
      );
    }
    throw new OrderSubmitError(
      `تعذّر إرسال الطلب — الطلب لم يُحفظ بعد. اتأكد من الاتصال واضغط «إعادة المحاولة».`,
      null,
      `POST ${ORDER_SUBMIT_URL} network error: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`,
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text().catch(() => '');
  let body: Record<string, unknown> | null = null;
  try {
    body = text ? (safeJsonParse(text) as Record<string, unknown>) : null;
  } catch {
    body = null;
  }

  if (!res.ok) {
    const retryHint =
      res.status === 429 || res.status >= 500
        ? ' الطلب لم يُحفظ بعد — اضغط «إعادة المحاولة» بعد لحظات، ونفس رقم الطلب هيتستخدم ومش هيتكرر.'
        : '';
    throw new OrderSubmitError(
      (serverReason(body) ??
        `تعذّر حفظ الطلب دلوقتي — جرّب تاني بعد لحظات أو كلّمنا واتساب.`) +
        retryHint,
      res.status,
      serverDetail(body, res.status, text),
    );
  }
  if (!body || body.ok !== true || body.savedToCloud !== true) {
    throw new OrderSubmitError(
      serverReason(body) ??
        'لم يصلنا تأكيد حفظ الطلب — لم يُعتبر الطلب مُرسلاً. اضغط «إعادة المحاولة» — نفس رقم الطلب هيتستخدم ومش هيتكرر.',
      res.status,
      serverDetail(body, res.status, text),
    );
  }

  const orderId =
    (typeof body.orderId === 'string' && body.orderId) ||
    (typeof body.orderCode === 'string' && body.orderCode) ||
    payload.idempotencyKey;
  const warnings = Array.isArray(body.warnings)
    ? body.warnings.filter((w): w is string => typeof w === 'string' && w.trim() !== '')
    : [];
  const rawBreakdown =
    body.breakdown && typeof body.breakdown === 'object'
      ? (body.breakdown as Record<string, unknown>)
      : null;
  const numOrNull = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? v : null;
  const breakdown: OrderPriceBreakdown | null = rawBreakdown
    ? {
        plan: typeof rawBreakdown.plan === 'string' ? rawBreakdown.plan : '',
        originalAmount: numOrNull(rawBreakdown.originalAmount),
        discountPct: numOrNull(rawBreakdown.discountPct),
        amount: numOrNull(rawBreakdown.amount),
        promoCode: typeof rawBreakdown.promoCode === 'string' ? rawBreakdown.promoCode : null,
        referralCode: typeof rawBreakdown.referralCode === 'string' ? rawBreakdown.referralCode : null,
        governorate: typeof rawBreakdown.governorate === 'string' ? rawBreakdown.governorate : '',
        slug: typeof rawBreakdown.slug === 'string' ? rawBreakdown.slug : '',
        orderCode: typeof rawBreakdown.orderCode === 'string' ? rawBreakdown.orderCode : orderId,
        status: typeof rawBreakdown.status === 'string' ? rawBreakdown.status : '',
      }
    : null;
  return { orderId, raw: body, warnings, breakdown };
}

/** Strip the data: prefix — the API takes raw base64. */
export function dataUrlToBase64(dataUrl: string): string {
  const comma = dataUrl.indexOf(',');
  return comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
}
