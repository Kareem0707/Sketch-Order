// Sketch Order — customer decision emails (Kareem 2026-12-13 23:06).
//
// Fired by POST /api/admin/orders on approve / reject, NON-BLOCKING
// (the admin action already landed; failure is recorded on
// email_notified/email_error + returned as a warning, never a
// failed approval).
//
// Sender path: PRIMARY EmailJS from sketchorder.eg@gmail.com
// (from_name 'Sketch Order') to the customer; Resend SECONDARY —
// for customer mail that means fallback to the customer only after
// a Resend domain is verified (sandbox onboarding@resend.dev
// cannot reach customers, and no copy goes to the owner-copy address for
// customer mail). reply_to = sketchorder.eg@gmail.com so the
// customer replies to the shop inbox. Arabic RTL branded HTML for
// the Resend path; EmailJS template variables carry every link.
//
//   approve -> congrats + live store link + dashboard (portal)
//              link + order code
//   reject  -> rejection reason + re-upload receipt / track link
//              (#/track?q=SK-XXXXXX) + order code
import {
  PRIMARY_SENDER_EMAIL,
  SENDER_FROM_NAME,
  sendNotificationEmail,
  senderPath,
  type EmailResult,
} from './email.ts';
import { EMAIL_RE, esc, str } from './server.ts';
import {
  getPortalUrl,
  getStoreUrl,
  getTrackUrl,
  siteUrl,
} from './siteUrl.ts';

export interface CustomerDecisionInput {
  decision: 'approved' | 'rejected';
  orderCode: string;
  clientName: string;
  customerEmail: string;
  brandName: string;
  storeSlug: string;
  planName?: string;
  /** Reject only; empty -> generic reason line. */
  rejectionReason?: string;
  /** VER-02 deadline budget forwarded to the email layer. */
  signal?: AbortSignal;
  deadlineAt?: number;
}

export interface BuiltCustomerDecisionEmail {
  subject: string;
  html: string;
  text: string;
  storeUrl: string;
  dashboardUrl: string;
  trackUrl: string;
  emailJsParams: Record<string, string>;
}

const cleanSlug = (raw: string): string =>
  str(raw, 80)
    .toLowerCase()
    .replace(/^#\/store\//, '')
    .replace(/\.sketchorder\.(com|store)$/, '')
    .replace(/\.store$/, '')
    .replace(/\/$/, '');

/** Pure builder — no network, no env. Fixture-tested. */
export function buildCustomerDecisionEmail(
  input: CustomerDecisionInput,
): BuiltCustomerDecisionEmail {
  const orderCode = str(input.orderCode, 40).toUpperCase();
  const clientName = str(input.clientName, 120) || 'عميلنا العزيز';
  const brandName = str(input.brandName, 120) || 'متجرك';
  const slug = cleanSlug(input.storeSlug);
  const storeUrl = slug ? getStoreUrl(slug) : siteUrl();
  const dashboardUrl = getPortalUrl(slug || undefined);
  const trackUrl = getTrackUrl(orderCode);
  const planName = str(input.planName, 120);
  const reason =
    str(input.rejectionReason, 500) ||
    'إيصال التحويل مش واضح أو البيانات محتاجة مراجعة — ارفع الإيصال من جديد وهنراجع طلبك على طول.';
  const approved = input.decision === 'approved';

  const subject = approved
    ? `مبروك! متجرك ${brandName} بقى لايف 🎉 — طلب #${orderCode}`
    : `طلبك #${orderCode} محتاج خطوة أخيرة — إعادة رفع إيصال التحويل`;

  const heading = approved
    ? `مبروك يا ${clientName}! 🎉`
    : `أهلاً ${clientName}، طلبك محتاج خطوة أخيرة`;
  const intro = approved
    ? `متجرك «${brandName}» اتفعّل وبقى لايف دلوقتي. ده رابط متجرك اللي تقدر تبعته لعملائك، ولوحة تحكمك اللي تدير منها منتجاتك وطلباتك.`
    : `راجعنا طلب متجرك «${brandName}» (#${orderCode}) ولسه ما قدرناش نفعّله. السبب: ${reason} ارفع إيصال التحويل من جديد من رابط المتابعة وهنراجع طلبك فوراً.`;

  const ctas = approved
    ? [
        { href: storeUrl, label: 'افتح متجرك اللايف', bg: '#F97316' },
        { href: dashboardUrl, label: 'افتح لوحة تحكم متجرك', bg: '#141517' },
      ]
    : [
        { href: trackUrl, label: 'إعادة رفع الإيصال ومتابعة الطلب', bg: '#F97316' },
      ];

  const rows: [string, string][] = [
    ['رقم الطلب', orderCode],
    ['المتجر', brandName],
    ...(planName ? [['الباقة', planName] as [string, string]] : []),
    ...(approved
      ? [
          ['رابط المتجر', storeUrl] as [string, string],
          ['لوحة التحكم', dashboardUrl] as [string, string],
        ]
      : [
          ['سبب الرفض', reason] as [string, string],
          ['رابط المتابعة وإعادة الرفع', trackUrl] as [string, string],
        ]),
  ];
  const tableRows = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:8px 12px;border-bottom:1px solid #E6E3DC;color:#5A5E68;font-weight:700;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:8px 12px;border-bottom:1px solid #E6E3DC;color:#141517;font-weight:700;word-break:break-word">${esc(v)}</td></tr>`,
    )
    .join('');
  const ctaHtml = ctas
    .map(
      (cta) =>
        `<div style="margin-top:12px"><a href="${esc(cta.href)}" style="display:inline-block;background:${cta.bg};color:#ffffff;text-decoration:none;font-weight:900;padding:13px 30px;border-radius:12px;border:1.5px solid #141517;font-size:15px">${esc(cta.label)}</a></div>`,
    )
    .join('');

  const html = `<!DOCTYPE html><html dir="rtl" lang="ar"><body style="margin:0;padding:24px;background:#FAF9F6;font-family:Tahoma,Arial,sans-serif">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1.5px solid #141517;border-radius:16px;overflow:hidden">
<div style="background:#141517;color:#ffffff;padding:18px 24px">
<div dir="ltr" style="font-weight:900;letter-spacing:2px;font-size:15px;text-align:left">SKETCH <span style="color:#F97316">ORDER</span></div>
<h1 style="margin:10px 0 0;font-size:20px">${esc(heading)}</h1>
</div>
<div style="padding:18px 24px 6px">
<p style="margin:0;color:#141517;font-size:15px;line-height:1.9;font-weight:700">${esc(intro)}</p>
<div style="text-align:center">${ctaHtml}</div>
</div>
<table dir="rtl" style="width:100%;border-collapse:collapse;font-size:14px;margin-top:12px">${tableRows}</table>
<div style="padding:18px 24px 22px;text-align:center">
<p style="margin:0;color:#5A5E68;font-size:13px;line-height:1.8">لو عندك أي سؤال رد على الإيميل ده وهيوصلك فريق Sketch Order.</p>
<p style="margin:8px 0 0;color:#8A8F98;font-size:11px">Sketch Order — متجرك على الإنترنت في دقائق</p>
</div>
</div></body></html>`;

  const text = [
    heading,
    intro,
    ...rows.map(([k, v]) => `${k}: ${v}`),
  ].join('\n');

  return {
    subject,
    html,
    text,
    storeUrl,
    dashboardUrl,
    trackUrl,
    emailJsParams: {
      from_name: SENDER_FROM_NAME,
      from_email: PRIMARY_SENDER_EMAIL,
      sender_email: PRIMARY_SENDER_EMAIL,
      owner_name: SENDER_FROM_NAME,
      client_name: clientName,
      customer_name: clientName,
      customer_email: str(input.customerEmail, 200),
      store_name: brandName,
      store_slug: slug,
      store_link: storeUrl,
      portal_link: dashboardUrl,
      dashboard_link: dashboardUrl,
      track_link: trackUrl,
      reupload_link: trackUrl,
      order_id: orderCode,
      order_code: orderCode,
      plan_name: planName || '—',
      decision: input.decision,
      rejection_reason: approved ? '' : reason,
      message: intro,
      items: rows.map(([k, v]) => `${k}: ${v}`).join('\n'),
      reply_to: PRIMARY_SENDER_EMAIL,
    },
  };
}

export interface CustomerDecisionResult extends EmailResult {
  subject: string;
}

/**
 * Build + send to the customer. EmailJS primary from
 * sketchorder.eg@gmail.com; Resend secondary fallback (domain
 * verified only, via sendNotificationEmail). No owner copy.
 * Never throws; invalid customer email = honest not-sent result.
 */
export async function sendCustomerDecisionEmail(
  input: CustomerDecisionInput,
): Promise<CustomerDecisionResult> {
  const built = buildCustomerDecisionEmail(input);
  const to = str(input.customerEmail, 200).toLowerCase();
  if (!EMAIL_RE.test(to)) {
    return {
      ok: false,
      provider: 'none',
      channels: [],
      deliveredTo: [],
      adminDelivered: false,
      ownerCopyDelivered: false,
      senderPath: senderPath(to, PRIMARY_SENDER_EMAIL),
      errorAr: 'إيميل العميل مش موجود أو مش سليم — إيميل القرار ما اتبعتش.',
      subject: built.subject,
    };
  }
  try {
    const result = await sendNotificationEmail({
      to,
      copyToOwner: false,
      fromName: SENDER_FROM_NAME,
      subject: built.subject,
      html: built.html,
      text: built.text,
      replyTo: PRIMARY_SENDER_EMAIL,
      emailJsParams: built.emailJsParams,
      signal: input.signal,
      deadlineAt: input.deadlineAt,
    });
    return { ...result, subject: built.subject };
  } catch {
    return {
      ok: false,
      provider: 'none',
      channels: [],
      deliveredTo: [],
      adminDelivered: false,
      ownerCopyDelivered: false,
      senderPath: senderPath(to, PRIMARY_SENDER_EMAIL),
      errorAr: 'إرسال إيميل القرار للعميل فشل — القرار نفسه اتسجل في لوحة الأدمن.',
      subject: built.subject,
    };
  }
}
