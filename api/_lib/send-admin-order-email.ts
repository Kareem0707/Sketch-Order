// Sketch Order — shared admin new-order / resend email (M3,
// 2026-12-13). ONE builder + sender used by POST /api/orders/submit
// and POST /api/orders/resend so the admin always gets the same
// complete RTL Arabic email:
//
//   - Subject:  طلب متجر جديد #SK-XXXXXX — <brand> (<amount>)
//               إعادة إرسال طلب متجر #SK-XXXXXX — <brand> (<amount>)
//   - Top CTA (above the table): فتح الطلب في لوحة الأدمن ->
//     <SITE_URL>/secret-admin?tab=orders&order=CODE
//     plus a WhatsApp button for the customer.
//   - Full field table (customer, whatsapp, email, governorate,
//     store + slug + store URL, plan, template, payment, amount /
//     original / discount / promo, transaction ref, receipt, notes,
//     status, date, resend count on resends).
//   - Transfer receipt as a Resend CID inline attachment
//     (content_id 'transfer-receipt', <img src="cid:transfer-receipt">)
//     — NEVER a data: URI img (mail clients strip those) and NEVER a
//     public bucket URL (receipt buckets stay private; callers pass
//     the bytes they already hold or downloaded server-side).
//   - reply_to = the customer email, so replying reaches the buyer.
//   - Delivery (Kareem 23:03 sender path, api/_lib/email.ts):
//     PRIMARY EmailJS from sketchorder.eg@gmail.com (from_name
//     'Sketch Order', reply_to customer) to the admin notification
//     email, template variables carrying receipt link/details;
//     SECONDARY Resend copy to the OWNER_COPY_EMAIL recipient ONLY until a
//     domain is verified, receipt CID attached, reply_to customer.
//
// buildAdminOrderEmail() is pure (fixture-tested); only
// sendAdminOrderEmail() touches the network. Email failure NEVER
// fails an order — callers record result.ok / result.provider.

import {
  adminNotificationEmail,
  sendNotificationEmail,
  senderPath,
  type EmailAttachment,
  type EmailResult,
} from './email.ts';
import { adminOrderUrl, esc, str, waLink } from './server.ts';
import { getStoreUrl, siteUrl } from './siteUrl.ts';

export const RECEIPT_CONTENT_ID = 'transfer-receipt';

export interface AdminOrderReceiptInput {
  /** data:image/...;base64,... or data:application/pdf;base64,... */
  dataUrl?: string;
  /** Raw base64 (no data: prefix) + its mime type. */
  base64?: string;
  contentType?: string;
  filename?: string;
}

export interface AdminOrderEmailInput {
  orderCode: string;
  clientName: string;
  customerEmail?: string;
  whatsapp: string;
  governorate?: string;
  brandName: string;
  subdomain?: string;
  planName: string;
  templateName: string;
  paymentMethod: string; // instapay | vodafone_cash | label
  amount?: number | null;
  originalAmount?: number | null;
  discountPct?: number | null;
  promoCode?: string;
  transactionRef?: string;
  notes?: string;
  status?: string;
  createdAt?: string;
  receipt?: AdminOrderReceiptInput | null;
  /** True for POST /api/orders/resend (subject + heading say إعادة إرسال). */
  resend?: boolean;
  resendCount?: number;
  /** VER-02 deadline budget forwarded to the email layer. */
  signal?: AbortSignal;
  deadlineAt?: number;
}

export interface BuiltAdminOrderEmail {
  subject: string;
  html: string;
  text: string;
  adminUrl: string;
  whatsappUrl: string;
  attachment: EmailAttachment | null;
  emailJsParams: Record<string, string>;
}

const RECEIPT_DATA_URL_RE =
  /^data:(image\/(?:png|jpeg|jpg|webp|gif)|application\/pdf);base64,([A-Za-z0-9+/=\s]+)$/;
const MAX_RECEIPT_BASE64_CHARS = 4_000_000; // ~3MB binary; client compresses first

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

function amountLabel(amount: number | null | undefined): string {
  return amount && Number.isFinite(amount) && amount > 0
    ? `${amount.toLocaleString('en-US')} ج.م`
    : 'سعر مخصص';
}

function receiptAttachment(
  receipt: AdminOrderReceiptInput | null | undefined,
  orderCode: string,
): EmailAttachment | null {
  if (!receipt) return null;
  let base64 = '';
  let contentType = str(receipt.contentType, 80).toLowerCase();
  if (receipt.dataUrl) {
    const match = RECEIPT_DATA_URL_RE.exec(receipt.dataUrl.trim());
    if (!match) return null;
    contentType = match[1] === 'image/jpg' ? 'image/jpeg' : (match[1] ?? '');
    base64 = (match[2] ?? '').replace(/\s/g, '');
  } else if (receipt.base64) {
    base64 = receipt.base64.replace(/\s/g, '');
    if (!/^[A-Za-z0-9+/=]+$/.test(base64)) return null;
    if (contentType === 'image/jpg') contentType = 'image/jpeg';
    if (!/^(image\/(png|jpeg|webp|gif)|application\/pdf)$/.test(contentType)) return null;
  } else {
    return null;
  }
  if (!base64 || base64.length > MAX_RECEIPT_BASE64_CHARS) return null;
  const ext = contentType === 'application/pdf' ? 'pdf' : contentType.split('/')[1];
  const rawName = str(receipt.filename, 120).replace(/[^a-zA-Z0-9._-]/g, '_');
  const filename =
    rawName && rawName.toLowerCase().endsWith(`.${ext}`)
      ? rawName
      : `transfer-receipt-${orderCode}.${ext}`;
  return { filename, content: base64, contentType, contentId: RECEIPT_CONTENT_ID };
}

/** Pure builder — no network, no env. Fixture-tested. */
export function buildAdminOrderEmail(input: AdminOrderEmailInput): BuiltAdminOrderEmail {
  const orderCode = str(input.orderCode, 40).toUpperCase();
  const brandName = str(input.brandName, 120) || 'متجر جديد';
  const subdomain = str(input.subdomain, 63).toLowerCase();
  const storeUrl = subdomain ? getStoreUrl(subdomain) : siteUrl();
  const adminUrl = adminOrderUrl(orderCode);
  const whatsappUrl = waLink(input.whatsapp || '');
  const amount = amountLabel(input.amount);
  const payment = paymentLabel(str(input.paymentMethod, 40));
  const attachment = receiptAttachment(input.receipt, orderCode);
  const isImageReceipt = Boolean(attachment?.contentType?.startsWith('image/'));
  const receiptLabel = attachment
    ? isImageReceipt
      ? 'مرفق تحت في الإيميل (صورة التحويل)'
      : 'مرفق مع الإيميل (ملف PDF)'
    : 'موجود في لوحة الأدمن';
  const heading = input.resend
    ? `إعادة إرسال طلب متجر #${orderCode}`
    : `طلب متجر جديد #${orderCode}`;
  const subject = `${heading} — ${brandName} (${amount})`;

  const rows: [string, string][] = [
    ['رقم الطلب', orderCode],
    ...(input.createdAt ? [['تاريخ الطلب', str(input.createdAt, 60)] as [string, string]] : []),
    ...(input.status ? [['حالة الطلب', str(input.status, 60)] as [string, string]] : []),
    ['العميل', str(input.clientName, 120) || '—'],
    ['واتساب العميل', whatsappUrl ? `${input.whatsapp} — ${whatsappUrl}` : input.whatsapp || '—'],
    ['إيميل العميل', str(input.customerEmail, 200) || '—'],
    ['المحافظة', str(input.governorate, 80) || '—'],
    ['اسم المتجر', brandName],
    ['رابط المتجر (slug)', subdomain || '—'],
    ['رابط المتجر', storeUrl],
    ['الباقة', str(input.planName, 120) || '—'],
    ['القالب', str(input.templateName, 80) || '—'],
    ['طريقة الدفع', payment],
    ['المبلغ المدفوع', amount],
    ...(input.originalAmount
      ? [['المبلغ قبل الخصم', amountLabel(input.originalAmount)] as [string, string]]
      : []),
    ...(input.discountPct
      ? [['نسبة الخصم', `${input.discountPct}%`] as [string, string]]
      : []),
    ...(input.promoCode ? [['كود الخصم', str(input.promoCode, 60)] as [string, string]] : []),
    ...(input.transactionRef
      ? [['رقم العملية', str(input.transactionRef, 120)] as [string, string]]
      : []),
    ['إيصال التحويل', receiptLabel],
    ...(input.resend
      ? [['عدد مرات إعادة الإرسال', String(input.resendCount ?? 1)] as [string, string]]
      : []),
    ...(input.notes ? [['ملاحظات العميل', str(input.notes, 1000)] as [string, string]] : []),
  ];

  const tableRows = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:8px 12px;border-bottom:1px solid #E6E3DC;color:#5A5E68;font-weight:700;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:8px 12px;border-bottom:1px solid #E6E3DC;color:#141517;font-weight:700;word-break:break-word">${esc(v)}</td></tr>`,
    )
    .join('');

  const html = `<!DOCTYPE html><html dir="rtl" lang="ar"><body style="margin:0;padding:24px;background:#FAF9F6;font-family:Tahoma,Arial,sans-serif">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1.5px solid #141517;border-radius:16px;overflow:hidden">
<div style="background:#141517;color:#ffffff;padding:18px 24px">
<div dir="ltr" style="font-weight:900;letter-spacing:2px;font-size:15px;text-align:left">SKETCH <span style="color:#F97316">ORDER</span></div>
<h1 style="margin:10px 0 0;font-size:20px">${esc(heading)}</h1>
<p style="margin:6px 0 0;color:#D6D3CD;font-size:13px">${esc(brandName)} — ${esc(amount)} — ${esc(payment)}</p>
</div>
<div style="padding:18px 24px 6px;text-align:center">
<a href="${esc(adminUrl)}" style="display:inline-block;background:#F97316;color:#ffffff;text-decoration:none;font-weight:900;padding:13px 30px;border-radius:12px;border:1.5px solid #141517;font-size:15px">فتح الطلب في لوحة الأدمن</a>
${
  whatsappUrl
    ? `<div style="margin-top:12px"><a href="${esc(whatsappUrl)}" style="display:inline-block;background:#25D366;color:#ffffff;text-decoration:none;font-weight:900;padding:11px 26px;border-radius:12px;border:1.5px solid #141517">مراسلة العميل على واتساب</a></div>`
    : ''
}
</div>
<table dir="rtl" style="width:100%;border-collapse:collapse;font-size:14px;margin-top:12px">${tableRows}</table>
${
  isImageReceipt
    ? `<div style="padding:18px 24px 4px"><div style="font-weight:900;color:#141517;margin-bottom:10px">إيصال التحويل</div><img src="cid:${RECEIPT_CONTENT_ID}" alt="إيصال التحويل لطلب ${esc(orderCode)}" style="display:block;max-width:100%;height:auto;border:1.5px solid #141517;border-radius:12px"></div>`
    : attachment
      ? `<div style="padding:18px 24px 4px;color:#141517;font-weight:700;font-size:14px">إيصال التحويل مرفق مع الإيميل كملف PDF (${esc(attachment.filename)}).</div>`
      : `<div style="padding:18px 24px 4px;color:#5A5E68;font-weight:700;font-size:14px">إيصال التحويل موجود في لوحة الأدمن مع الطلب.</div>`
}
<div style="padding:18px 24px 22px;text-align:center">
<a href="${esc(adminUrl)}" style="color:#C2410C;font-weight:900;text-decoration:none">مراجعة الطلب واعتماده من لوحة الأدمن ←</a>
<p style="margin:14px 0 0;color:#8A8F98;font-size:11px;line-height:1.7">الإشعار الأساسي بيتبعت عبر EmailJS من sketchorder.eg@gmail.com، ودي نسخة Resend الثانوية على عنوان نسخة المالك لحد ما يتوثق دومين إرسال خاص في Resend.</p>
</div>
</div></body></html>`;

  const text = [
    heading,
    ...rows.map(([k, v]) => `${k}: ${v}`),
    `فتح الطلب في لوحة الأدمن: ${adminUrl}`,
    ...(whatsappUrl ? [`واتساب العميل: ${whatsappUrl}`] : []),
  ].join('\n');

  return {
    subject,
    html,
    text,
    adminUrl,
    whatsappUrl,
    attachment,
    emailJsParams: {
      // Sender identity + reply path (enforced again in email.ts).
      from_name: 'Sketch Order',
      from_email: 'sketchorder.eg@gmail.com',
      sender_email: 'sketchorder.eg@gmail.com',
      owner_name: 'Sketch Order',
      store_name: brandName,
      store_slug: subdomain || '—',
      order_id: orderCode,
      order_code: orderCode,
      customer_name: str(input.clientName, 120),
      customer_email: str(input.customerEmail, 200) || '—',
      customer_phone: input.whatsapp || '—',
      customer_whatsapp: whatsappUrl || input.whatsapp || '—',
      customer_address: str(input.governorate, 80) || '—',
      governorate: str(input.governorate, 80) || '—',
      plan_name: str(input.planName, 120),
      template_name: str(input.templateName, 80),
      payment_method: payment,
      amount: amount,
      transaction_ref: str(input.transactionRef, 120) || '—',
      // Receipt: EmailJS cannot attach files, so the variables
      // carry the link + details (CID attachment rides Resend copy).
      receipt_link: adminUrl,
      receipt_url: adminUrl,
      receipt_details: `${receiptLabel} — فتح الطلب والإيصال: ${adminUrl}`,
      receipt_status: attachment ? 'مرفق CID في نسخة Resend الثانوية' : 'موجود في لوحة الأدمن',
      admin_order_link: adminUrl,
      items: [
        `الباقة: ${str(input.planName, 120)}`,
        `القالب: ${str(input.templateName, 80)}`,
        `رابط المتجر: ${storeUrl}`,
        `إيصال التحويل: ${receiptLabel} — ${adminUrl}`,
        `طريقة الدفع: ${payment}`,
        ...(input.transactionRef ? [`رقم العملية: ${str(input.transactionRef, 120)}`] : []),
      ].join('\n'),
      total: amount,
      order_link: storeUrl,
      portal_link: adminUrl,
      reply_to: str(input.customerEmail, 200),
    },
  };
}

export interface AdminOrderEmailResult extends EmailResult {
  subject: string;
  adminUrl: string;
  /** True when the receipt rode as a CID attachment (Resend path). */
  receiptAttached: boolean;
}

/**
 * Build + send via the 23:03 sender path: EmailJS primary from
 * sketchorder.eg@gmail.com + Resend secondary copy to
 * the OWNER_COPY_EMAIL recipient with receipt CID — see _lib/email.ts.
 * Never throws.
 */
export async function sendAdminOrderEmail(
  input: AdminOrderEmailInput,
): Promise<AdminOrderEmailResult> {
  const built = buildAdminOrderEmail(input);
  try {
    const result = await sendNotificationEmail({
      subject: built.subject,
      html: built.html,
      text: built.text,
      replyTo: str(input.customerEmail, 200),
      copyToOwner: true,
      emailJsParams: built.emailJsParams,
      attachments: built.attachment ? [built.attachment] : [],
      signal: input.signal,
      deadlineAt: input.deadlineAt,
    });
    return {
      ...result,
      subject: built.subject,
      adminUrl: built.adminUrl,
      receiptAttached: Boolean(built.attachment),
    };
  } catch {
    return {
      ok: false,
      provider: 'none',
      channels: [],
      deliveredTo: [],
      adminDelivered: false,
      ownerCopyDelivered: false,
      senderPath: senderPath(adminNotificationEmail(), str(input.customerEmail, 200)),
      errorAr: 'إرسال إشعار الإيميل فشل — الطلب محفوظ، جرّب إعادة الإرسال من لوحة الأدمن.',
      subject: built.subject,
      adminUrl: built.adminUrl,
      receiptAttached: Boolean(built.attachment),
    };
  }
}
