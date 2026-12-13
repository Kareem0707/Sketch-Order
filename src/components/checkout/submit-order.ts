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
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = 'OrderSubmitError';
    this.status = status;
  }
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
      );
    }
    throw new OrderSubmitError(
      `تعذّر الاتصال بالخادم لإرسال الطلب${err instanceof Error && err.message ? `: ${err.message}` : ''}`,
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
    );
  }
  if (!body || body.ok !== true || body.savedToCloud !== true) {
    throw new OrderSubmitError(
      serverReason(body) ??
        'لم يؤكد الخادم حفظ الطلب سحابياً (savedToCloud) — لم يُعتبر الطلب مُرسلاً.',
      res.status,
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
