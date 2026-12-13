// Sketch Order — shared admin-notification email layer (M3/M4,
// 2026-12-13). Used by api/orders/submit.ts, api/notify-admin-order.ts
// and api/custom-quote-inquiry.ts so the delivery rules live in ONE
// place. No SDK dependencies; Resend + EmailJS over REST.
//
// LIVE SETUP (2026-12-13): RESEND_API_KEY is set in Vercel and
// ADMIN_NOTIFICATION_EMAIL=sketchorder.eg@gmail.com.
// LIMITATION: until a custom domain is verified in Resend, the sender
// is onboarding@resend.dev, which Resend only delivers to the Resend
// account owner's email (karimo07zsc@gmail.com). A send to
// sketchorder.eg@gmail.com is REJECTED by Resend in that state.
// (kasedkarim.com is NOT Kareem's domain — never configure it.)
//
// Delivery strategy for admin notifications, in order:
//   1. Resend to the admin notification email (separate call).
//   2. Resend copy to karimo07zsc@gmail.com (separate call, so a
//      sandbox rejection of recipient #1 cannot sink the copy).
//   3. If the admin email was NOT delivered by Resend, EmailJS
//      fallback to the admin email (EmailJS can reach it today).
// email_notified must reflect ACTUAL delivery: callers record
// result.ok / result.provider from here, never assume success.
// Email failure NEVER fails an order — callers treat this as
// non-blocking and surface the channel honestly.

import { EMAIL_RE, env, fetchWithTimeout, str } from './server.ts';

export const DEFAULT_NOTIFICATION_EMAIL = 'sketchorder.eg@gmail.com';
/** Resend account owner — the only address onboarding@resend.dev reaches. */
export const OWNER_COPY_EMAIL = 'karimo07zsc@gmail.com';
const DEFAULT_RESEND_FROM = 'Sketch Order <onboarding@resend.dev>';
// Existing EmailJS account (see src/lib/emailNotifications.ts).
const DEFAULT_EMAILJS_SERVICE_ID = 'service_2a9qka8';
const DEFAULT_EMAILJS_TEMPLATE_ID = 'template_kq9qd4e';

export type EmailProvider = 'resend' | 'emailjs' | 'none';
export type EmailChannel = 'resend' | 'emailjs' | 'resend+emailjs' | 'none';

export interface EmailResult {
  /** True when at least one recipient actually got the email. */
  ok: boolean;
  /** Actual delivery channel(s) — record this, don't assume. */
  provider: EmailChannel;
  channels: EmailProvider[];
  deliveredTo: string[];
  adminDelivered: boolean;
  ownerCopyDelivered: boolean;
  errorAr?: string;
}

export function configuredProviders(): EmailProvider[] {
  const e = env();
  const list: EmailProvider[] = [];
  if (e.RESEND_API_KEY) list.push('resend');
  if (e.EMAILJS_PUBLIC_KEY || e.VITE_EMAILJS_PUBLIC_KEY) list.push('emailjs');
  return list;
}

export function adminNotificationEmail(): string {
  const fromEnv = str(env().ADMIN_NOTIFICATION_EMAIL, 200);
  return EMAIL_RE.test(fromEnv) ? fromEnv : DEFAULT_NOTIFICATION_EMAIL;
}

/** Inline/regular attachment (Resend). `content` is base64; set
 *  `contentId` to reference it from the HTML as `cid:<contentId>`
 *  (receipts ride this way — never as a data: URI <img>, which mail
 *  clients strip, and never via a public bucket URL). */
export interface EmailAttachment {
  filename: string;
  content: string;
  contentType?: string;
  contentId?: string;
}

async function sendViaResend(
  to: string,
  subject: string,
  html: string,
  text: string,
  replyTo: string,
  attachments: EmailAttachment[] = [],
): Promise<boolean> {
  const e = env();
  if (!e.RESEND_API_KEY) return false;
  try {
    const res = await fetchWithTimeout('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${e.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: e.RESEND_FROM || DEFAULT_RESEND_FROM,
        to: [to],
        subject,
        html,
        text,
        ...(replyTo ? { reply_to: replyTo } : {}),
        ...(attachments.length
          ? {
              attachments: attachments.map((a) => ({
                filename: a.filename,
                content: a.content,
                ...(a.contentType ? { content_type: a.contentType } : {}),
                ...(a.contentId ? { content_id: a.contentId } : {}),
              })),
            }
          : {}),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function sendViaEmailJs(
  to: string,
  subject: string,
  templateParams: Record<string, string>,
): Promise<boolean> {
  const e = env();
  const publicKey = e.EMAILJS_PUBLIC_KEY || e.VITE_EMAILJS_PUBLIC_KEY || '';
  if (!publicKey) return false;
  try {
    const res = await fetchWithTimeout('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: e.EMAILJS_SERVICE_ID || e.VITE_EMAILJS_SERVICE_ID || DEFAULT_EMAILJS_SERVICE_ID,
        template_id:
          e.EMAILJS_ADMIN_TEMPLATE_ID || e.EMAILJS_TEMPLATE_ID || DEFAULT_EMAILJS_TEMPLATE_ID,
        user_id: publicKey,
        // EmailJS blocks non-browser API calls unless the account
        // allows them or the private key rides as accessToken.
        ...(e.EMAILJS_PRIVATE_KEY ? { accessToken: e.EMAILJS_PRIVATE_KEY } : {}),
        template_params: { ...templateParams, to_email: to, subject },
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface SendEmailOptions {
  subject: string;
  html: string;
  text: string;
  /** Primary recipient. Defaults to the admin notification email. */
  to?: string;
  /**
   * Also send a Resend copy to the account owner
   * (karimo07zsc@gmail.com). True for admin notifications; false for
   * customer-facing mail (confirmations, explicit test recipients).
   */
  copyToOwner?: boolean;
  replyTo?: string;
  /** EmailJS template params (to_email/subject are set by the helper). */
  emailJsParams?: Record<string, string>;
  /**
   * Resend attachments (e.g. the transfer receipt as CID inline).
   * EmailJS cannot carry attachments — the fallback email notes the
   * receipt lives in the admin panel instead.
   */
  attachments?: EmailAttachment[];
}

export async function sendNotificationEmail(opts: SendEmailOptions): Promise<EmailResult> {
  const primary = (opts.to && EMAIL_RE.test(opts.to) ? opts.to : adminNotificationEmail())
    .toLowerCase();
  const copyToOwner = opts.copyToOwner ?? primary === adminNotificationEmail().toLowerCase();
  const replyTo = opts.replyTo && EMAIL_RE.test(opts.replyTo) ? opts.replyTo : '';
  const deliveredTo: string[] = [];
  const channels: EmailProvider[] = [];
  const note = (channel: EmailProvider, to: string) => {
    if (!deliveredTo.includes(to)) deliveredTo.push(to);
    if (!channels.includes(channel)) channels.push(channel);
  };

  if (!configuredProviders().length) {
    return {
      ok: false,
      provider: 'none',
      channels,
      deliveredTo,
      adminDelivered: false,
      ownerCopyDelivered: false,
      errorAr:
        'خدمة إشعارات الإيميل مش مهيأة لسه — ضيف RESEND_API_KEY أو مفاتيح EmailJS في إعدادات Vercel. الطلب نفسه محفوظ وسليم.',
    };
  }

  // 1+2. Resend: primary, then owner copy — separate calls so the
  // onboarding@resend.dev sandbox rejection of one recipient cannot
  // sink the other.
  let primaryDelivered = false;
  if (
    await sendViaResend(primary, opts.subject, opts.html, opts.text, replyTo, opts.attachments)
  ) {
    primaryDelivered = true;
    note('resend', primary);
  }
  let ownerCopyDelivered = primaryDelivered && primary === OWNER_COPY_EMAIL;
  if (copyToOwner && primary !== OWNER_COPY_EMAIL) {
    if (
      await sendViaResend(
        OWNER_COPY_EMAIL,
        opts.subject,
        opts.html,
        opts.text,
        replyTo,
        opts.attachments,
      )
    ) {
      ownerCopyDelivered = true;
      note('resend', OWNER_COPY_EMAIL);
    }
  }

  // 3. EmailJS fallback for the primary recipient when Resend did
  // not reach it (the expected path for sketchorder.eg@gmail.com
  // until a Resend domain is verified).
  if (!primaryDelivered) {
    if (await sendViaEmailJs(primary, opts.subject, opts.emailJsParams ?? {})) {
      primaryDelivered = true;
      note('emailjs', primary);
    }
  }

  const provider: EmailChannel =
    channels.length === 2 ? 'resend+emailjs' : (channels[0] ?? 'none');
  return {
    ok: deliveredTo.length > 0,
    provider,
    channels,
    deliveredTo,
    adminDelivered: primaryDelivered,
    ownerCopyDelivered,
    ...(deliveredTo.length
      ? {}
      : {
          errorAr:
            'إرسال إشعار الإيميل فشل من مزوّد الخدمة — الطلب محفوظ، جرّب إعادة الإرسال من لوحة الأدمن.',
        }),
  };
}
