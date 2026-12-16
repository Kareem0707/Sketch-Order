// Sketch Order — Admin OS Stage A (Worker 3): new website-order email
// notification to the platform admin. Vercel serverless function
// (Vite + Vercel auto-detects /api/*.ts; no vercel.json needed and no
// SPA rewrite — the app uses hash routing).
//
// Contract:
//   GET  /api/notify-admin-order
//        -> 200 { ok, provider: 'resend'|'emailjs'|'none', configured,
//                 autoNotify, notificationEmailSource }   (no secrets)
//   POST /api/notify-admin-order { orderCode }            (resend; order
//        details are fetched from website_orders when a Supabase
//        service-role key is configured server-side)
//   POST /api/notify-admin-order { order: { ... } }       (full payload
//        from the order submit flow / admin resend — preferred)
//   POST /api/notify-admin-order { test: true, to? }      (test email)
//        -> 200 { ok: true, provider } on send
//        -> 200 { ok: false, provider, errorAr } when unconfigured or
//           the provider failed — NEVER a 500 crash, never keys leaked.
//        -> 400 only for a malformed payload, 403 cross-origin,
//           405 wrong method.
//
// Sender path (Kareem 23:03): EmailJS PRIMARY from
// sketchorder.eg@gmail.com; Resend SECONDARY copy to
// karimo07zsc@gmail.com only until a domain is verified
// (service/template/public-key from
// EMAILJS_* env, falling back to the existing VITE_EMAILJS_* env vars
// Vercel also exposes to functions, and to the known service/template
// ids service_2a9qka8 / template_kq9qd4e). No SDK dependencies.
//
// Recipient precedence: admin_settings.notification_email (read via
// Supabase REST, needs SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
// server-side) > ADMIN_NOTIFICATION_EMAIL env > the public contact
// sketchorder.eg@gmail.com. The client payload can NEVER choose the
// recipient for a real order (only test mode takes `to`).
//
// Plain req/res typing on purpose: @vercel/node is not a dependency
// and Stage A adds none.

import {
  configuredProviders,
  sendNotificationEmail,
  type EmailChannel,
} from '../email.ts';
import { adminOrderUrl, markEmailNotified } from '../server.ts';
import { verifyAdminRequest } from '../auth-verify.ts';
import { enforceRateLimit } from '../rate-limit.ts';

interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const env = (): Record<string, string | undefined> =>
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

const ADMIN_PANEL_URL = 'https://sketchorder.vercel.app/#secret-admin';
const SITE_URL = 'https://sketchorder.vercel.app';
const DEFAULT_NOTIFICATION_EMAIL = 'sketchorder.eg@gmail.com';
// Existing EmailJS account (see src/lib/emailNotifications.ts): the
// new-order template's params are mapped onto the admin order below.
// M3 single-admin lock (config/admin-auth.ts): test-mode auth is
// kelshafie8743@gmail.com ONLY. (The Resend owner copy to
// karimo07zsc@gmail.com elsewhere is email delivery, not access.)
const ADMIN_EMAILS = ['kelshafie8743@gmail.com'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ORDER_CODE_RE = /^SK-[A-Z0-9]{4,12}$/i;

type Provider = EmailChannel;

interface AdminOrderPayload {
  orderCode: string;
  customerName: string;
  customerEmail: string;
  whatsapp: string;
  storeName: string;
  storeSlug: string;
  storeUrl: string;
  planLabel: string;
  templateName: string;
  paymentLabel: string;
  amountLabel: string;
  amountValue: number | null;
  receiptUrl: string;
  receiptName: string;
  receiptDataUrl: string;
  governorate: string;
  transactionRef: string;
  notes: string;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const str = (v: unknown, max = 300): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : v == null ? '' : String(v).trim().slice(0, max);

const esc = (v: string): string =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function header(req: ApiRequest, name: string): string {
  const v = req.headers[name] ?? req.headers[name.toLowerCase()];
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
}

/** Same-origin guard: reject when Origin/Referer host != Host. */
function isSameOrigin(req: ApiRequest): boolean {
  const host = header(req, 'host').toLowerCase();
  if (!host) return true;
  for (const name of ['origin', 'referer']) {
    const raw = header(req, name);
    if (!raw) continue;
    try {
      if (new URL(raw).host.toLowerCase() !== host) return false;
    } catch {
      return false;
    }
  }
  return true;
}

async function fetchWithTimeout(url: string, init: RequestInit, ms = 8000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

function planLabel(raw: string): string {
  switch (raw.toLowerCase()) {
    case 'standard':
    case 'economy':
      return 'الأساسية (Standard)';
    case 'pro':
      return 'الاحترافية (Pro)';
    case 'custom':
    case 'custom_3d':
      return 'المخصصة (Custom)';
    default:
      return raw || '—';
  }
}

function paymentLabel(raw: string): string {
  switch (raw.toLowerCase()) {
    case 'instapay':
      return 'InstaPay';
    case 'vodafone_cash':
      return 'Vodafone Cash';
    case 'cash_on_delivery':
      return 'الدفع عند الاستلام';
    default:
      return raw || '—';
  }
}

function amountInfo(raw: unknown): { label: string; value: number | null } {
  const n = typeof raw === 'number' ? raw : Number(str(raw).replace(/[^\d.]/g, ''));
  if (Number.isFinite(n) && n > 0) {
    return { label: `${n.toLocaleString('en-US')} ج.م`, value: n };
  }
  return { label: 'سعر مخصص', value: null };
}

function waLink(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0020')) digits = digits.slice(2);
  if (digits.startsWith('01') && digits.length === 11) digits = `20${digits.slice(1)}`;
  return digits.length >= 10 ? `https://wa.me/${digits}` : '';
}

function normalizeOrder(input: Record<string, unknown>): AdminOrderPayload | null {
  const orderCode = str(input.orderCode ?? input.id ?? input.display_id, 40).toUpperCase();
  if (!ORDER_CODE_RE.test(orderCode)) return null;
  const storeSlug = str(input.storeSlug ?? input.subdomain ?? input.slug, 80)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');
  const rawStoreUrl = str(input.storeUrl ?? input.store_url, 300);
  const storeUrl = rawStoreUrl.startsWith('https://')
    ? rawStoreUrl
    : storeSlug
      ? `${SITE_URL}/#/store/${storeSlug}`
      : SITE_URL;
  const rawReceipt = str(input.receiptUrl ?? input.receiptImageUrl ?? input.receipt_url, 1000);
  const rawReceiptData = str(input.receiptDataUrl ?? input.receipt_data_url, 3_000_001);
  const receiptDataUrl = /^data:(image\/(?:png|jpeg|jpg|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/.test(rawReceiptData) && rawReceiptData.length <= 3_000_000 ? rawReceiptData : '';
  const amount = amountInfo(input.amount ?? input.amountEgp ?? input.amount_egp);
  const customerEmail = str(input.customerEmail ?? input.customer_email, 200);
  return {
    orderCode,
    customerName: str(input.customerName ?? input.clientName ?? input.customer_name, 120),
    customerEmail: EMAIL_RE.test(customerEmail) ? customerEmail : '',
    whatsapp: str(input.whatsapp ?? input.whatsappNumber ?? input.customerPhone ?? input.whatsapp_number, 40),
    storeName: str(input.storeName ?? input.brandName ?? input.store_name ?? input.brand_name, 120),
    storeSlug,
    storeUrl,
    planLabel: planLabel(str(input.planName ?? input.selectedPlan ?? input.plan ?? input.plan_id, 80)),
    // English one-word template name (Kareem 2026-12-12); slug fallback.
    templateName: str(input.templateName ?? input.templateId ?? input.template_slug ?? input.template_id, 80),
    paymentLabel: paymentLabel(str(input.paymentMethod ?? input.payment_method, 40)),
    amountLabel: amount.label,
    amountValue: amount.value,
    receiptUrl: rawReceipt.startsWith('https://') ? rawReceipt : '',
    receiptName: str(input.receiptName ?? input.receiptImageName ?? input.receipt_name, 160),
    receiptDataUrl,
    governorate: str(input.governorate, 80),
    transactionRef: str(input.transactionRef ?? input.transaction_ref, 120),
    notes: str(input.notes, 600),
  };
}

// ---------------------------------------------------------------------------
// Supabase REST (optional; service-role key stays server-side only)
// ---------------------------------------------------------------------------

function supabaseConfig(): { url: string; serviceKey: string } | null {
  const e = env();
  const url = (e.SUPABASE_URL || e.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const serviceKey = e.SUPABASE_SERVICE_ROLE_KEY || '';
  return url && serviceKey ? { url, serviceKey } : null;
}

async function supabaseRest(path: string, init: RequestInit = {}): Promise<Response | null> {
  const cfg = supabaseConfig();
  if (!cfg) return null;
  try {
    return await fetchWithTimeout(`${cfg.url}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: cfg.serviceKey,
        Authorization: `Bearer ${cfg.serviceKey}`,
        'Content-Type': 'application/json',
        ...(init.headers as Record<string, string> | undefined),
      },
    }, 5000);
  } catch {
    return null;
  }
}

interface AdminSettings {
  notificationEmail: string;
  autoNotify: boolean | null;
}

async function readAdminSettings(): Promise<AdminSettings> {
  const out: AdminSettings = { notificationEmail: '', autoNotify: null };
  const res = await supabaseRest(
    'admin_settings?key=in.(notification_email,auto_notify_admin_email)&select=key,value',
  );
  if (!res || !res.ok) return out;
  try {
    const rows = (await res.json()) as { key: string; value: unknown }[];
    for (const row of rows) {
      if (row.key === 'notification_email') {
        const v =
          typeof row.value === 'string'
            ? row.value
            : str((row.value as { email?: unknown } | null)?.email, 200);
        if (EMAIL_RE.test(v)) out.notificationEmail = v;
      }
      if (row.key === 'auto_notify_admin_email') {
        out.autoNotify =
          typeof row.value === 'boolean'
            ? row.value
            : row.value === 'true'
              ? true
              : row.value === 'false'
                ? false
                : null;
      }
    }
  } catch {
    // Settings are an override layer only — defaults still apply.
  }
  return out;
}

async function fetchWebsiteOrder(orderCode: string): Promise<AdminOrderPayload | null> {
  const res = await supabaseRest(
    `website_orders?display_id=eq.${encodeURIComponent(orderCode)}&select=*&limit=1`,
  );
  if (!res || !res.ok) return null;
  try {
    const rows = (await res.json()) as Record<string, unknown>[];
    if (!rows.length) return null;
    const row = rows[0] ?? {};
    const cfg = (row.store_config ?? {}) as { governorate?: string };
    return normalizeOrder({ ...row, governorate: cfg.governorate ?? '' });
  } catch {
    return null;
  }
}


/**
 * Test mode guard: when the caller sends a Supabase session token and
 * the project URL is known, the token must belong to a platform admin.
 * No token = same-origin only (Stage A residual, documented).
 */
async function testModeAuthorized(req: ApiRequest): Promise<boolean> {
  // QA Stage2: test mode can email an arbitrary `to` — platform
  // admin proof required, same-origin alone never suffices.
  if ((await verifyAdminRequest(req as never)).ok) return true;
  const auth = header(req, 'authorization');
  if (!auth.toLowerCase().startsWith('bearer ')) return false;
  const e = env();
  const url = (e.SUPABASE_URL || e.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const anon = e.SUPABASE_ANON_KEY || e.VITE_SUPABASE_ANON_KEY || e.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !anon) return true;
  try {
    const res = await fetchWithTimeout(`${url}/auth/v1/user`, {
      headers: { apikey: anon, Authorization: auth },
    }, 5000);
    if (!res.ok) return false;
    const user = (await res.json()) as { email?: string };
    return Boolean(user.email && ADMIN_EMAILS.includes(user.email.toLowerCase()));
  } catch {
    return false;
  }
}


// ---------------------------------------------------------------------------
// WAVE 3 (SEC10): existence + CAS notification claim.
// The client payload is NEVER trusted for order details any more:
// the order must exist in website_orders/admin_orders and the
// email is built from the stored row. Sending is claimed with a
// compare-and-swap on admin_notified_at (email_notified=false CAS
// as the pre-SQL fallback), so concurrent/replayed calls send at
// most once. A verified platform admin (resend button) may force.
// ---------------------------------------------------------------------------
interface NotifyClaim {
  state: 'claimed' | 'already' | 'missing' | 'unavailable';
  table: 'admin_orders' | 'website_orders' | '';
  keyColumn: 'order_code' | 'display_id' | '';
  claimedAt: string;
  via: 'admin_notified_at' | 'email_notified' | '';
  adminRow: Record<string, unknown> | null;
}

async function fetchRowByCode(
  table: 'admin_orders' | 'website_orders',
  keyColumn: 'order_code' | 'display_id',
  code: string,
): Promise<Record<string, unknown> | null> {
  const res = await supabaseRest(
    `${table}?${keyColumn}=eq.${encodeURIComponent(code)}&select=*&limit=1`,
  );
  if (!res || !res.ok) return null;
  try {
    const rows = (await res.json()) as Record<string, unknown>[];
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

async function casPatch(
  table: string,
  keyColumn: string,
  code: string,
  condition: string,
  patch: Record<string, unknown>,
): Promise<'claimed' | 'already' | 'error'> {
  const res = await supabaseRest(
    `${table}?${keyColumn}=eq.${encodeURIComponent(code)}${condition}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(patch),
    },
  );
  if (!res || !res.ok) return 'error';
  try {
    const rows = (await res.json()) as unknown[];
    return Array.isArray(rows) && rows.length > 0 ? 'claimed' : 'already';
  } catch {
    return 'error';
  }
}

async function claimNotification(code: string, force: boolean): Promise<NotifyClaim> {
  const base: NotifyClaim = {
    state: 'unavailable', table: '', keyColumn: '', claimedAt: '', via: '', adminRow: null,
  };
  if (!supabaseConfig()) return base;
  const [adminRow, websiteRow] = await Promise.all([
    fetchRowByCode('admin_orders', 'order_code', code),
    fetchRowByCode('website_orders', 'display_id', code),
  ]);
  if (!adminRow && !websiteRow) return { ...base, state: 'missing' };
  const table = adminRow ? 'admin_orders' : 'website_orders';
  const keyColumn = adminRow ? 'order_code' : 'display_id';
  const row = (adminRow ?? websiteRow) as Record<string, unknown>;
  const claimedAt = new Date().toISOString();
  const claim: NotifyClaim = {
    ...base, table, keyColumn, claimedAt, adminRow,
  };
  if (!force && (row.admin_notified_at || row.email_notified === true)) {
    return { ...claim, state: 'already' };
  }
  // Primary CAS: admin_notified_at IS NULL -> now.
  const primary = await casPatch(
    table, keyColumn, code,
    force ? '' : '&admin_notified_at=is.null',
    { admin_notified_at: claimedAt },
  );
  if (primary !== 'error') {
    return { ...claim, state: primary, via: 'admin_notified_at' };
  }
  // Pre-SQL fallback CAS: email_notified = false -> true.
  const fallback = await casPatch(
    table, keyColumn, code,
    force ? '' : '&email_notified=eq.false',
    { email_notified: true },
  );
  if (fallback !== 'error') {
    return { ...claim, state: fallback, via: 'email_notified' };
  }
  return { ...claim, state: 'unavailable' };
}

async function releaseClaim(claim: NotifyClaim, code: string): Promise<void> {
  if (claim.state !== 'claimed' || !claim.table || !claim.keyColumn) return;
  if (claim.via === 'admin_notified_at') {
    await casPatch(
      claim.table, claim.keyColumn, code,
      `&admin_notified_at=eq.${encodeURIComponent(claim.claimedAt)}`,
      { admin_notified_at: null },
    );
  } else if (claim.via === 'email_notified') {
    await casPatch(claim.table, claim.keyColumn, code, '', { email_notified: false });
  }
}

// ---------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------


function emailSubject(order: AdminOrderPayload): string {
  return `طلب متجر جديد #${order.orderCode} — ${order.storeName || 'متجر جديد'} (${order.amountLabel})`;
}

function orderRows(order: AdminOrderPayload): [string, string][] {
  const wa = waLink(order.whatsapp);
  return [
    ['رقم الطلب', order.orderCode],
    ['العميل', order.customerName || '—'],
    ['واتساب العميل', wa ? `${order.whatsapp} — ${wa}` : order.whatsapp || '—'],
    ['إيميل العميل', order.customerEmail || '—'],
    ['المحافظة', order.governorate || '—'],
    ['اسم المتجر', order.storeName || '—'],
    ['رابط المتجر', order.storeUrl],
    ['الباقة', order.planLabel],
    ['القالب', order.templateName || '—'],
    ['طريقة الدفع', order.paymentLabel],
    ['المبلغ', order.amountLabel],
    ...(order.transactionRef ? [['رقم العملية', order.transactionRef] as [string, string]] : []),
    [
      'إيصال التحويل',
      order.receiptUrl ||
        (order.receiptName
          ? `${order.receiptName} (موجود في لوحة الأدمن)`
          : 'موجود في لوحة الأدمن'),
    ],
    ...(order.notes ? [['ملاحظات العميل', order.notes] as [string, string]] : []),
  ];
}

function orderHtml(order: AdminOrderPayload): string {
  const wa = waLink(order.whatsapp);
  const rows = orderRows(order)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:8px 12px;border-bottom:1px solid #E6E3DC;color:#5A5E68;font-weight:700;white-space:nowrap">${esc(k)}</td><td style="padding:8px 12px;border-bottom:1px solid #E6E3DC;color:#141517;font-weight:700;word-break:break-word">${esc(v)}</td></tr>`,
    )
    .join('');
  return `<!DOCTYPE html><html dir="rtl" lang="ar"><body style="margin:0;padding:24px;background:#FAF9F6;font-family:Tahoma,Arial,sans-serif">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1.5px solid #141517;border-radius:16px;overflow:hidden">
<div style="background:#141517;color:#ffffff;padding:18px 24px">
<div dir="ltr" style="font-weight:900;letter-spacing:2px;font-size:15px;text-align:left">SKETCH <span style="color:#F97316">ORDER</span></div>
<h1 style="margin:10px 0 0;font-size:20px">طلب متجر جديد #${esc(order.orderCode)}</h1>
<p style="margin:6px 0 0;color:#D6D3CD;font-size:13px">${esc(order.storeName || 'متجر جديد')} — ${esc(order.amountLabel)}</p>
</div>
<table style="width:100%;border-collapse:collapse;font-size:14px">${rows}</table>
<div style="padding:20px 24px;text-align:center">
<a href="${adminOrderUrl(order.orderCode)}" style="display:inline-block;background:#F97316;color:#ffffff;text-decoration:none;font-weight:900;padding:12px 28px;border-radius:12px;border:1.5px solid #141517">فتح الطلب في لوحة الأدمن</a>
${order.receiptDataUrl ? `<div style="margin-top:12px"><img src="cid:transfer-receipt" alt="إيصال التحويل" style="max-width:100%;border-radius:12px"></div>` : ''}
${wa ? `<div style="margin-top:12px"><a href="${wa}" style="color:#C2410C;font-weight:900;text-decoration:none">مراسلة العميل على واتساب</a></div>` : ''}
${order.receiptUrl ? `<div style="margin-top:8px"><a href="${esc(order.receiptUrl)}" style="color:#C2410C;font-weight:900;text-decoration:none">عرض إيصال التحويل</a></div>` : ''}
</div>
</div></body></html>`;
}

function orderText(order: AdminOrderPayload): string {
  return [
    `طلب متجر جديد #${order.orderCode}`,
    ...orderRows(order).map(([k, v]) => `${k}: ${v}`),
    `لوحة الأدمن: ${adminOrderUrl(order.orderCode)}`,
  ].join('\n');
}

function testHtml(): string {
  return `<!DOCTYPE html><html dir="rtl" lang="ar"><body style="margin:0;padding:24px;background:#FAF9F6;font-family:Tahoma,Arial,sans-serif">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1.5px solid #141517;border-radius:16px;padding:24px">
<div dir="ltr" style="font-weight:900;letter-spacing:2px;font-size:15px">SKETCH <span style="color:#F97316">ORDER</span></div>
<h1 style="font-size:19px;color:#141517">إيميل تجريبي — إشعارات الأدمن شغالة</h1>
<p style="color:#5A5E68;font-size:14px;line-height:1.8">ده إيميل اختبار من لوحة أدمن Sketch Order. لو وصلك، يبقى إشعارات طلبات المتاجر الجديدة هتوصلك على العنوان ده.</p>
<a href="${ADMIN_PANEL_URL}" style="display:inline-block;background:#F97316;color:#ffffff;text-decoration:none;font-weight:900;padding:12px 28px;border-radius:12px;border:1.5px solid #141517">فتح لوحة الأدمن</a>
</div></body></html>`;
}

interface SendResult {
  ok: boolean;
  provider: Provider;
  errorAr?: string;
}

/**
 * Delegates to the shared email layer (api/_lib/email.ts): EmailJS
 * primary from sketchorder.eg@gmail.com to the admin email +
 * Resend secondary copy to karimo07zsc@gmail.com only until a
 * domain is verified. Test mode: no owner copy.
 */
async function sendEmail(
  to: string,
  subject: string,
  html: string,
  text: string,
  order: AdminOrderPayload | null,
  copyToOwner = true,
): Promise<SendResult> {
  const items = order
    ? [
        `الباقة: ${order.planLabel}`,
        `القالب: ${order.templateName || '—'}`,
        `رابط المتجر: ${order.storeUrl}`,
        `إيصال التحويل: ${order.receiptUrl || 'موجود في لوحة الأدمن'}`,
        `طريقة الدفع: ${order.paymentLabel}`,
      ].join('\n')
    : 'إيميل تجريبي من لوحة أدمن Sketch Order — إشعارات الطلبات شغالة.';
  const receiptMatch = order?.receiptDataUrl.match(/^data:([^;]+);base64,(.+)$/);
  const result = await sendNotificationEmail({
    to,
    copyToOwner,
    attachments: receiptMatch ? [{ filename: order?.receiptName || 'transfer-receipt.webp', content: receiptMatch[2] ?? '', contentType: receiptMatch[1] ?? 'application/octet-stream', contentId: 'transfer-receipt' }] : [],
    subject,
    html,
    text,
    replyTo: order?.customerEmail ?? '',
    emailJsParams: {
      owner_name: 'Sketch Order',
      store_name: order?.storeName || 'Sketch Order',
      order_id: order?.orderCode || 'TEST',
      customer_name: order?.customerName || 'إيميل تجريبي',
      customer_phone: order?.whatsapp || '—',
      customer_address: order?.governorate || '—',
      items,
      total: order?.amountLabel || '—',
      order_link: order?.storeUrl || SITE_URL,
      portal_link: order ? adminOrderUrl(order.orderCode) : ADMIN_PANEL_URL,
      from_name: 'Sketch Order',
      from_email: 'sketchorder.eg@gmail.com',
      customer_email: order?.customerEmail || '—',
      receipt_link: order ? adminOrderUrl(order.orderCode) : ADMIN_PANEL_URL,
      receipt_url: order?.receiptUrl || (order ? adminOrderUrl(order.orderCode) : ADMIN_PANEL_URL),
      receipt_details: order?.receiptUrl
        ? `إيصال التحويل: ${order.receiptUrl}`
        : 'إيصال التحويل موجود في لوحة الأدمن (وCID في نسخة Resend).',
      admin_order_link: order ? adminOrderUrl(order.orderCode) : ADMIN_PANEL_URL,
      reply_to: order?.customerEmail || 'sketchorder.eg@gmail.com',
    },
  });
  return {
    ok: result.ok,
    provider: result.provider,
    ...(result.errorAr ? { errorAr: result.errorAr } : {}),
  };
}

async function resolveRecipient(
  settings: AdminSettings,
): Promise<{ email: string; source: 'settings' | 'env' | 'default' }> {
  if (settings.notificationEmail) return { email: settings.notificationEmail, source: 'settings' };
  const fromEnv = str(env().ADMIN_NOTIFICATION_EMAIL, 200);
  if (EMAIL_RE.test(fromEnv)) return { email: fromEnv, source: 'env' };
  return { email: DEFAULT_NOTIFICATION_EMAIL, source: 'default' };
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!isSameOrigin(req)) {
      res.status(403).json({ ok: false, provider: 'none', errorAr: 'طلب من مصدر غير مسموح.' });
      return;
    }

    if (req.method === 'GET') {
      if (!(await enforceRateLimit(req as never, res as never, { bucket: 'notify-admin-order-status', limit: 60, windowSec: 60 }))) return;
      const providers = configuredProviders();
      const fromEnv = str(env().ADMIN_NOTIFICATION_EMAIL, 200);
      res.status(200).json({
        ok: true,
        provider: providers[0] ?? 'none',
        configured: providers.length > 0,
        providers,
        autoNotify: env().ADMIN_AUTO_NOTIFY !== 'false',
        notificationEmailSource: EMAIL_RE.test(fromEnv) ? 'env' : 'default',
        settingsReadable: Boolean(supabaseConfig()),
      });
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).json({ ok: false, provider: 'none', errorAr: 'طريقة الطلب مش مدعومة.' });
      return;
    }

    let body: Record<string, unknown> = {};
    if (typeof req.body === 'string') {
      try {
        body = JSON.parse(req.body) as Record<string, unknown>;
      } catch {
        res.status(400).json({ ok: false, provider: 'none', errorAr: 'بيانات الطلب مش سليمة.' });
        return;
      }
    } else if (req.body && typeof req.body === 'object') {
      body = req.body as Record<string, unknown>;
    } else {
      res.status(400).json({ ok: false, provider: 'none', errorAr: 'بيانات الطلب مش سليمة.' });
      return;
    }

    const settings = await readAdminSettings();
    const recipient = await resolveRecipient(settings);

    // --- Test mode ---------------------------------------------------
    if (body.test === true) {
      if (!(await enforceRateLimit(req as never, res as never, { bucket: 'notify-admin-order-test', limit: 5, windowSec: 600 }))) return;
      if (!(await testModeAuthorized(req))) {
        res.status(403).json({ ok: false, provider: 'none', errorAr: 'الإيميل التجريبي للأدمن بس.' });
        return;
      }
      const toRaw = str(body.to, 200);
      if (toRaw && !EMAIL_RE.test(toRaw)) {
        res.status(400).json({ ok: false, provider: 'none', errorAr: 'عنوان الإيميل التجريبي مش سليم.' });
        return;
      }
      const result = await sendEmail(
        toRaw || recipient.email,
        'إيميل تجريبي — إشعارات أدمن Sketch Order',
        testHtml(),
        `إيميل تجريبي من لوحة أدمن Sketch Order. لوحة الأدمن: ${ADMIN_PANEL_URL}`,
        null,
        !toRaw,
      );
      res.status(200).json({ ...result, test: true });
      return;
    }

    // --- Real order --------------------------------------------------
    const autoNotify =
      settings.autoNotify ?? (env().ADMIN_AUTO_NOTIFY === 'false' ? false : true);
    if (!autoNotify) {
      res.status(200).json({
        ok: false,
        provider: configuredProviders()[0] ?? 'none',
        skipped: true,
        errorAr: 'الإشعار التلقائي بالإيميل متوقف من إعدادات الأدمن.',
      });
      return;
    }

    // WAVE 3: code only from the client; details come from the DB.
    const rawOrder =
      body.order && typeof body.order === 'object'
        ? (body.order as Record<string, unknown>)
        : body;
    const code = str(body.orderCode ?? rawOrder.orderCode ?? rawOrder.id, 40).toUpperCase();
    if (!ORDER_CODE_RE.test(code)) {
      res.status(400).json({
        ok: false,
        provider: 'none',
        errorAr: 'رقم الطلب مش سليم — لازم يكون بصيغة SK-XXXXXX.',
      });
      return;
    }
    if (
      !(await enforceRateLimit(req as never, res as never, {
        bucket: 'notify-admin-order',
        limit: 10,
        windowSec: 600,
        identity: code,
      }))
    ) {
      return;
    }
    const isAdmin = (await verifyAdminRequest(req as never).catch(() => null))?.ok === true;
    const claim = await claimNotification(code, isAdmin);
    if (claim.state === 'missing') {
      res.status(404).json({
        ok: false,
        provider: 'none',
        errorCode: 'order_not_found',
        errorAr: 'الطلب ده مش موجود على السيرفر — مش هنبعت إشعار لطلب غير مسجل.',
      });
      return;
    }
    if (claim.state === 'unavailable') {
      res.status(503).json({
        ok: false,
        provider: 'none',
        errorCode: 'notify_unavailable',
        errorAr: 'خدمة الإشعارات مش متاحة دلوقتي — الطلب محفوظ وسليم.',
      });
      return;
    }
    if (claim.state === 'already') {
      res.status(200).json({
        ok: true,
        provider: configuredProviders()[0] ?? 'none',
        skipped: true,
        alreadyNotified: true,
        orderCode: code,
      });
      return;
    }
    const order =
      (await fetchWebsiteOrder(code)) ??
      (claim.adminRow ? normalizeOrder(claim.adminRow) : null);
    if (!order) {
      await releaseClaim(claim, code);
      res.status(502).json({
        ok: false,
        provider: 'none',
        errorAr: 'مش قادر أجيب تفاصيل الطلب من السيرفر — جرّب إعادة الإرسال من لوحة الأدمن.',
      });
      return;
    }
    const result = await sendEmail(
      recipient.email,
      emailSubject(order),
      orderHtml(order),
      orderText(order),
      order,
    );
    if (!result.ok) await releaseClaim(claim, code);
    await markEmailNotified('admin_orders', 'order_code', order.orderCode, result.ok, result.provider);
    res.status(200).json({ ...result, orderCode: order.orderCode });
  } catch {
    // Graceful by contract: an email failure must never look like a
    // crashed order submit. No internals, no keys, no 500.
    res.status(200).json({
      ok: false,
      provider: configuredProviders()[0] ?? 'none',
      errorAr: 'حصلت مشكلة أثناء إرسال إشعار الإيميل — الطلب محفوظ وسليم.',
    });
  }
}
