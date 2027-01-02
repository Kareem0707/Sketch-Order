// Sketch Order — shared admin-notification email layer (M3/M4,
// 2026-12-13). Used by api/orders/submit.ts, api/notify-admin-order.ts
// and api/custom-quote-inquiry.ts so the delivery rules live in ONE
// place. No SDK dependencies; Resend + EmailJS over REST.
//
// LIVE SETUP: EmailJS service connected to sketchorder.eg@gmail.com;
// RESEND_API_KEY set in Vercel; ADMIN_NOTIFICATION_EMAIL defaults to
// sketchorder.eg@gmail.com. (kasedkarim.com is NOT Kareem's domain —
// never configure it as a Resend sender.)
//
// EXACT SENDER PATH (Kareem 2026-12-13 23:03, admin notifications
// + test email + support):
//   1. PRIMARY — EmailJS: sender account sketchorder.eg@gmail.com
//      (the connected EmailJS service), from_name 'Sketch Order',
//      to the admin notification email, reply_to = customer.
//      Template variables carry order + receipt link/details
//      (EmailJS cannot attach the receipt file).
//   2. SECONDARY COPY — Resend to the OWNER_COPY_EMAIL recipient ONLY,
//      from 'Sketch Order <onboarding@resend.dev>' (or RESEND_FROM),
//      receipt as CID inline attachment, reply_to = customer.
//      Until a domain is verified in Resend (RESEND_FROM set to a
//      non-onboarding address) Resend NEVER sends to the primary;
//      after verification it is also the primary fallback when
//      EmailJS fails.
//
// email_notified must reflect ACTUAL delivery: callers record
// result.ok / result.provider from here, never assume success.
// Email failure NEVER fails an order — callers treat this as
// non-blocking and surface the channel honestly.

import { EMAIL_RE, env, fetchWithTimeout, str } from './server.ts';

export const DEFAULT_NOTIFICATION_EMAIL = 'sketchorder.eg@gmail.com';
/** Primary sender account (EmailJS service) + default recipient. */
export const PRIMARY_SENDER_EMAIL = 'sketchorder.eg@gmail.com';
export const SENDER_FROM_NAME = 'Sketch Order';
/**
 * Resend secondary-copy recipient, from env ONLY (Stage 1 S3):
 * OWNER_COPY_EMAIL first (set it in Vercel to the Resend account
 * owner's address — the sandbox sender only delivers there),
 * else ADMIN_OWNER_EMAIL. No hardcoded fallback: both unset =
 * '' and the copy is skipped (primary delivery unaffected).
 * ⚠️ ENV FLAG: set OWNER_COPY_EMAIL in Vercel before/with this
 * deploy to keep the Resend owner copy flowing.
 */
export function ownerCopyEmail(): string {
  const e = env();
  for (const raw of [e.OWNER_COPY_EMAIL, e.ADMIN_OWNER_EMAIL]) {
    const value = str(raw, 200).toLowerCase();
    if (EMAIL_RE.test(value)) return value;
  }
  return '';
}
const DEFAULT_RESEND_FROM = 'Sketch Order <onboarding@resend.dev>';
// Existing EmailJS account (see src/lib/emailNotifications.ts).
const DEFAULT_EMAILJS_SERVICE_ID = 'service_2a9qka8';
const DEFAULT_EMAILJS_TEMPLATE_ID = 'template_kq9qd4e';

export type EmailProvider = 'resend' | 'emailjs' | 'none';
export type EmailChannel = 'resend' | 'emailjs' | 'resend+emailjs' | 'none';

export interface EmailResult {
  /** True ONLY when the primary recipient got it (owner copy alone = false). */
  ok: boolean;
  /** Actual delivery channel(s) — record this, don't assume. */
  provider: EmailChannel;
  channels: EmailProvider[];
  deliveredTo: string[];
  adminDelivered: boolean;
  ownerCopyDelivered: boolean;
  errorAr?: string;
  providerStatus?: number;
  providerError?: string;
  /** Exact sender path (primary EmailJS / secondary Resend copy). */
  senderPath: SenderPath;
}

export interface SenderPath {
  primary: { provider: 'emailjs'; fromName: string; fromEmail: string; to: string };
  secondary: {
    provider: 'resend';
    from: string;
    copyTo: string;
    domainVerified: boolean;
    receipt: 'cid-attachment';
  };
  replyTo: string;
}

/** Resend From with the Sketch Order display name enforced. */
export function resendFrom(): string {
  const raw = str(env().RESEND_FROM, 200);
  if (!raw) return DEFAULT_RESEND_FROM;
  return raw.includes('<') ? raw : `${SENDER_FROM_NAME} <${raw}>`;
}

/** True once RESEND_FROM names a verified custom domain. */
export function resendDomainVerified(): boolean {
  const raw = str(env().RESEND_FROM, 200).toLowerCase();
  return Boolean(raw) && !raw.includes('onboarding@resend.dev');
}

export function senderPath(primaryTo: string, replyTo = ''): SenderPath {
  return {
    primary: {
      provider: 'emailjs',
      fromName: SENDER_FROM_NAME,
      fromEmail: PRIMARY_SENDER_EMAIL,
      to: primaryTo,
    },
    secondary: {
      provider: 'resend',
      from: resendFrom(),
      copyTo: ownerCopyEmail(),
      domainVerified: resendDomainVerified(),
      receipt: 'cid-attachment',
    },
    replyTo,
  };
}

/** In sender-path order: EmailJS primary, Resend secondary. */
export function configuredProviders(): EmailProvider[] {
  // Kareem (repeated): ALL mail sends via sketchorder.eg@gmail.com
  // (EmailJS service) only — Resend/onboarding@resend.dev never sends.
  const e = env();
  return e.EMAILJS_PUBLIC_KEY || e.VITE_EMAILJS_PUBLIC_KEY ? ['emailjs'] : [];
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

interface EmailBudget {
  signal?: AbortSignal;
  deadlineAt: number;
}

const budgetTimeoutMs = (budget: EmailBudget): number =>
  Math.min(8000, budget.deadlineAt - Date.now());

async function sendViaResend(
  to: string,
  subject: string,
  html: string,
  text: string,
  replyTo: string,
  attachments: EmailAttachment[] = [],
  fromName = '',
  budget: EmailBudget = { deadlineAt: Date.now() + 8000 },
): Promise<boolean> {
  if (budgetTimeoutMs(budget) <= 0 || budget.signal?.aborted) return false;
  const e = env();
  if (!e.RESEND_API_KEY) return false;
  // From-name override keeps the configured address: 'Name <addr>'
  // with the name swapped, or 'Name <bare-addr>'.
  const configuredFrom = e.RESEND_FROM || DEFAULT_RESEND_FROM;
  const from = fromName
    ? configuredFrom.includes('<')
      ? configuredFrom.replace(/^[^<]*/, `${fromName} `)
      : `${fromName} <${configuredFrom.trim()}>`
    : configuredFrom;
  try {
    const res = await fetchWithTimeout('https://api.resend.com/emails', {
      method: 'POST',
      signal: budget.signal,
      headers: {
        Authorization: `Bearer ${e.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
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
    }, budgetTimeoutMs(budget));
    return res.ok;
  } catch {
    return false;
  }
}

async function sendViaEmailJs(
  to: string,
  subject: string,
  templateParams: Record<string, string>,
  fromName = '',
  replyTo = '',
  budget: EmailBudget = { deadlineAt: Date.now() + 8000 },
): Promise<{ ok: boolean; status: number; error: string }> {
  if (budgetTimeoutMs(budget) <= 0 || budget.signal?.aborted) return { ok: false, status: 0, error: 'deadline' };
  const e = env();
  const publicKey = e.EMAILJS_PUBLIC_KEY || e.VITE_EMAILJS_PUBLIC_KEY || '';
  if (!publicKey) return { ok: false, status: 0, error: 'emailjs_not_configured' };
  try {
    const res = await fetchWithTimeout('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      signal: budget.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: e.EMAILJS_SERVICE_ID || e.VITE_EMAILJS_SERVICE_ID || DEFAULT_EMAILJS_SERVICE_ID,
        template_id:
          e.EMAILJS_ADMIN_TEMPLATE_ID || e.EMAILJS_TEMPLATE_ID || DEFAULT_EMAILJS_TEMPLATE_ID,
        user_id: publicKey,
        // EmailJS blocks non-browser API calls unless the account
        // allows them or the private key rides as accessToken.
        ...(e.EMAILJS_PRIVATE_KEY ? { accessToken: e.EMAILJS_PRIVATE_KEY } : {}),
        template_params: {
          ...templateParams,
          to_email: to,
          subject,
          from_name: fromName || SENDER_FROM_NAME,
          from_email: PRIMARY_SENDER_EMAIL,
          sender_email: PRIMARY_SENDER_EMAIL,
          owner_name: templateParams.owner_name || SENDER_FROM_NAME,
          reply_to: replyTo || templateParams.reply_to || PRIMARY_SENDER_EMAIL,
        },
      }),
    }, budgetTimeoutMs(budget));
    const detail = res.ok ? '' : (await res.text().catch(() => '')).replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 240);
    if (!res.ok) console.error(JSON.stringify({ event: 'EMAILJS_SEND_FAILED', status: res.status, detail }));
    return { ok: res.ok, status: res.status, error: detail };
  } catch (err) {
    const detail = err instanceof Error ? err.message.slice(0, 240) : 'network';
    console.error(JSON.stringify({ event: 'EMAILJS_SEND_FAILED', status: 0, detail }));
    return { ok: false, status: 0, error: detail };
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
   * (the OWNER_COPY_EMAIL recipient). True for admin notifications; false for
   * customer-facing mail (confirmations, explicit test recipients).
   */
  copyToOwner?: boolean;
  replyTo?: string;
  /** Display From name (EmailJS from_name + Resend From name). */
  fromName?: string;
  /**
   * Sender path. Default AND 'emailjs-primary' (Kareem 23:03):
   * EmailJS primary from sketchorder.eg@gmail.com, Resend ONLY as
   * the secondary copy to the OWNER_COPY_EMAIL recipient (plus primary
   * fallback after Resend domain verification). 'default' is the
   * legacy Resend-first chain, kept only if explicitly requested.
   */
  delivery?: 'default' | 'emailjs-primary';
  /** EmailJS template params (to_email/subject are set by the helper). */
  emailJsParams?: Record<string, string>;
  /**
   * Resend attachments (transfer receipt CID inline on the
   * secondary copy). EmailJS cannot attach — its template
   * variables carry the receipt link/details instead.
   */
  attachments?: EmailAttachment[];
  /**
   * VER-02 deadline budget: sequential provider calls (EmailJS ->
   * Resend copy -> Resend fallback) share ONE budget; each call's
   * timeout is the remaining budget and `signal` aborts in-flight
   * requests. Default: 12s total even when the caller sets no cap
   * (the old unwrapped paths could run 3x8s=24s).
   */
  signal?: AbortSignal;
  deadlineAt?: number;
}

export async function sendNotificationEmail(opts: SendEmailOptions): Promise<EmailResult> {
  const primary = (opts.to && EMAIL_RE.test(opts.to) ? opts.to : adminNotificationEmail())
    .toLowerCase();
  const ownerCopy = ownerCopyEmail();
  const copyToOwner = false; // EmailJS-only sender rule (see above)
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
      senderPath: senderPath(primary, replyTo),
      errorAr:
        'خدمة إشعارات الإيميل مش مهيأة لسه — ضيف RESEND_API_KEY أو مفاتيح EmailJS في إعدادات Vercel. الطلب نفسه محفوظ وسليم.',
    };
  }

  // Header-injection guard: merchant-controlled brand names reach
  // subject/from_name — CR/LF/control chars never reach a provider.
  const cleanHeader = (v: string, max: number): string =>
    v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  const subject = cleanHeader(opts.subject ?? '', 300) || 'Sketch Order';
  const fromName = cleanHeader(opts.fromName ?? '', 120) || SENDER_FROM_NAME;
  const budget: EmailBudget = {
    signal: opts.signal,
    deadlineAt: opts.deadlineAt ?? Date.now() + 12_000,
  };

  if (true) { // EmailJS-only: legacy Resend chain below is unreachable
    // 1. PRIMARY: EmailJS to the admin notification email, sent
    //    from the sketchorder.eg@gmail.com-connected service with
    //    from_name + reply_to (customer) as template params.
    let primaryDelivered = false;
    const emailJsVerdict = await sendViaEmailJs(primary, subject, opts.emailJsParams ?? {}, fromName, replyTo, budget);
    if (emailJsVerdict.ok) {
      primaryDelivered = true;
      note('emailjs', primary);
    }
    // 2. SECONDARY: Resend copy to the OWNER_COPY_EMAIL recipient ONLY —
    //    no Resend attempt to the primary recipient.
    let ownerCopyDelivered = false;
    if (copyToOwner && ownerCopy !== '' && primary !== ownerCopy) {
      if (
        await sendViaResend(
          ownerCopy,
          subject,
          opts.html,
          opts.text,
          replyTo,
          opts.attachments,
          fromName,
          budget,
        )
      ) {
        ownerCopyDelivered = true;
        note('resend', ownerCopy);
      }
    }
    // Domain verified + EmailJS missed: Resend may reach primary.
    if (false && !primaryDelivered && resendDomainVerified()) {
      if (
        await sendViaResend(
          primary, subject, opts.html, opts.text, replyTo, opts.attachments, fromName, budget,
        )
      ) {
        primaryDelivered = true;
        note('resend', primary);
      }
    }
    const provider: EmailChannel =
      channels.length === 2 ? 'resend+emailjs' : (channels[0] ?? 'none');
    return {
      ok: primaryDelivered, // STEP1: owner copy alone != notified
      provider,
      channels,
      deliveredTo,
      adminDelivered: primaryDelivered,
      ownerCopyDelivered,
      senderPath: senderPath(primary, replyTo),
      providerStatus: emailJsVerdict.status,
      providerError: emailJsVerdict.error,
      ...(primaryDelivered
        ? {}
        : {
            errorAr:
              'إرسال إشعار الإيميل فشل من مزوّد الخدمة — الطلب/الرسالة محفوظة في لوحة الأدمن.',
          }),
    };
  }

  // 1+2. Resend: primary, then owner copy — separate calls so the
  // onboarding@resend.dev sandbox rejection of one recipient cannot
  // sink the other.
  let primaryDelivered = false;
  if (
    await sendViaResend(primary, subject, opts.html, opts.text, replyTo, opts.attachments, fromName, budget)
  ) {
    primaryDelivered = true;
    note('resend', primary);
  }
  let ownerCopyDelivered = primaryDelivered && ownerCopy !== '' && primary === ownerCopy;
  if (copyToOwner && ownerCopy !== '' && primary !== ownerCopy) {
    if (
      await sendViaResend(
        ownerCopy,
        subject,
        opts.html,
        opts.text,
        replyTo,
        opts.attachments,
        fromName,
        budget,
      )
    ) {
      ownerCopyDelivered = true;
      note('resend', ownerCopy);
    }
  }

  // 3. EmailJS fallback for the primary recipient when Resend did
  // not reach it (the expected path for sketchorder.eg@gmail.com
  // until a Resend domain is verified).
  if (!primaryDelivered) {
    if ((await sendViaEmailJs(primary, subject, opts.emailJsParams ?? {}, fromName, replyTo, budget)).ok) {
      primaryDelivered = true;
      note('emailjs', primary);
    }
  }

  const provider: EmailChannel =
    channels.length === 2 ? 'resend+emailjs' : (channels[0] ?? 'none');
  return {
    ok: primaryDelivered, // STEP1: owner copy alone != notified
    provider,
    channels,
    deliveredTo,
    adminDelivered: primaryDelivered,
    ownerCopyDelivered,
    senderPath: senderPath(primary, replyTo),
    ...(primaryDelivered
      ? {}
      : {
          errorAr:
            'إرسال إشعار الإيميل فشل من مزوّد الخدمة — الطلب محفوظ، جرّب إعادة الإرسال من لوحة الأدمن.',
        }),
  };
}
