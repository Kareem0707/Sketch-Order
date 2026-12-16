// Sketch Order — Admin OS Stage A (Worker 3): client side of the
// admin new-order email notification.
//
// Decision (no double email): the existing client EmailJS sends are
// (a) store-activation email to the CLIENT on approval and (b)
// new-tenant-order email to the STORE OWNER (template_kq9qd4e) —
// neither notifies the platform admin about a new website order.
// So the API route is the single admin notification path; nothing
// was removed. Demo/tenant checkout never calls this module.
//
// Everything here is fire-and-forget safe: it never throws and never
// blocks an order submit. The result is mirrored into a local
// email_notified map so the admin badge/retry works even before the
// admin_orders table exists; the server also stamps
// admin_orders.email_notified when a service-role key is configured.
import type { ClientOrderRequest } from '../types';
import { safeLocalSet, safeJsonParse } from './safe';

/** Public contact address; server env/settings can override it. */
export const DEFAULT_ADMIN_NOTIFICATION_EMAIL = 'sketchorder.eg@gmail.com';

export const ADMIN_NOTIFICATION_EMAIL_KEY = 'sketch_admin_notification_email';
export const ADMIN_AUTO_NOTIFY_KEY = 'sketch_admin_auto_notify';
export const ADMIN_EMAIL_NOTIFIED_KEY = 'sketch_admin_email_notified';

export interface AdminOrderNotifyPayload {
  orderCode: string;
  customerName: string;
  customerEmail?: string;
  whatsapp: string;
  storeName: string;
  storeSlug: string;
  planName: string;
  /** English one-word template display name (never Arabic). */
  templateName: string;
  paymentMethod: string;
  amount: number | string;
  receiptUrl?: string;
  receiptName?: string;
  governorate?: string;
  transactionRef?: string;
  notes?: string;
}

export interface AdminNotifyResult {
  ok: boolean;
  provider: 'resend' | 'emailjs' | 'none' | 'unknown';
  errorAr?: string;
  skipped?: boolean;
}

function storageGet(key: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    safeLocalSet(key, value);
  } catch {
    // Blocked/full storage: notification still fires, badge just
    // stays "غير مؤكد" until the cloud mirror lands.
  }
}

/** Local admin-settings mirror (cloud copy lives in admin_settings). */
export function readLocalNotificationSettings(): { email: string; autoNotify: boolean } {
  const email = storageGet(ADMIN_NOTIFICATION_EMAIL_KEY)?.trim() || DEFAULT_ADMIN_NOTIFICATION_EMAIL;
  return { email, autoNotify: storageGet(ADMIN_AUTO_NOTIFY_KEY) !== 'false' };
}

export function writeLocalNotificationSettings(email: string, autoNotify: boolean): void {
  storageSet(ADMIN_NOTIFICATION_EMAIL_KEY, email.trim());
  storageSet(ADMIN_AUTO_NOTIFY_KEY, autoNotify ? 'true' : 'false');
}

/** orderCode -> notified? (this device's view, for badge + retry). */
export function readEmailNotifiedMap(): Record<string, boolean> {
  try {
    const raw = storageGet(ADMIN_EMAIL_NOTIFIED_KEY);
    const parsed = raw ? (safeJsonParse(raw) as Record<string, boolean>) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function markEmailNotifiedLocal(orderCode: string, notified: boolean): void {
  if (!orderCode) return;
  const map = readEmailNotifiedMap();
  map[orderCode] = notified;
  storageSet(ADMIN_EMAIL_NOTIFIED_KEY, JSON.stringify(map));
}

/**
 * Build the notify payload from a website order. `templateNameEn`
 * must be the English one-word display name — callers resolve it
 * from the catalog (templateDisplayName) so Arabic store/template
 * names never leak into the admin email.
 */
export function buildAdminNotifyPayload(
  order: ClientOrderRequest,
  templateNameEn: string,
): AdminOrderNotifyPayload {
  return {
    orderCode: order.id,
    customerName: order.clientName,
    customerEmail: order.customerEmail,
    whatsapp: order.whatsappNumber,
    storeName: order.brandName,
    storeSlug: order.subdomain,
    planName: order.selectedPlan,
    templateName: templateNameEn || order.templateId,
    paymentMethod: order.paymentMethod,
    amount: order.amount,
    receiptUrl: order.receiptImageUrl,
    receiptName: order.receiptImageName,
    governorate: order.governorate,
    transactionRef: order.transactionRef,
    notes: order.notes,
  };
}

/**
 * POST the order to /api/notify-admin-order. Never throws; a failure
 * (offline, unconfigured provider, local dev without the function)
 * returns ok:false and marks the local badge unconfirmed so the
 * admin can retry from the orders inbox.
 */
export async function notifyAdminNewOrder(
  payload: AdminOrderNotifyPayload,
): Promise<AdminNotifyResult> {
  if (storageGet(ADMIN_AUTO_NOTIFY_KEY) === 'false') {
    markEmailNotifiedLocal(payload.orderCode, false);
    return {
      ok: false,
      provider: 'unknown',
      skipped: true,
      errorAr: 'الإشعار التلقائي بالإيميل متوقف من إعدادات الأدمن.',
    };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch('/api/notify-admin-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderCode: payload.orderCode, order: payload }),
      signal: ctrl.signal,
    });
    const data = (await res.json().catch(() => null)) as AdminNotifyResult | null;
    const ok = Boolean(res.ok && data?.ok);
    markEmailNotifiedLocal(payload.orderCode, ok);
    return {
      ok,
      provider: data?.provider ?? 'unknown',
      errorAr: data?.errorAr,
      skipped: data?.skipped,
    };
  } catch {
    markEmailNotifiedLocal(payload.orderCode, false);
    return {
      ok: false,
      provider: 'unknown',
      errorAr: 'خدمة إشعارات الإيميل مش متاحة دلوقتي — الطلب محفوظ وسليم.',
    };
  } finally {
    clearTimeout(timer);
  }
}
