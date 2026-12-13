// Sketch Order — admin test email (sender path Kareem 23:03).
//   POST /api/admin/test-email { to? }
//        -> 200 { ok, provider, deliveredTo, copyDeliveredTo,
//                 emailjs:{...}, resend:{...}, senderPath, messageAr }
//        -> 502/503 exact provider verdicts when nothing delivered
//        -> 400 / 401 / 403 / 405.
//
// EXACT ORDER, mirroring admin notifications:
//   1. PRIMARY EmailJS from sketchorder.eg@gmail.com (from_name
//      'Sketch Order') to the recipient (explicit `to`, else saved
//      notification email, else sketchorder.eg@gmail.com).
//   2. SECONDARY Resend copy to karimo07zsc@gmail.com ONLY (until
//      a domain is verified; then Resend also falls back to the
//      primary if EmailJS failed). Resend verdict reported exactly
//      (403/422 = unverified domain guidance).
// Admin session required (test-send = spam vector otherwise).
// Audit: SETTINGS_TEST_EMAIL. Cache-Control: no-store.

import {
  EMAIL_RE,
  env,
  fetchWithTimeout,
  isSameOrigin,
  parseBody,
  str,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/server.ts';
import {
  adminAuthFailure,
  logAdminAudit,
  readAdminSettings,
  verifyAdminDefensive,
} from '../_lib/admin-guard.ts';
import {
  adminNotificationEmail,
  resendDomainVerified,
  resendFrom,
  senderPath,
  OWNER_COPY_EMAIL,
  PRIMARY_SENDER_EMAIL,
  SENDER_FROM_NAME,
} from '../_lib/email.ts';

const DEFAULT_EMAILJS_SERVICE_ID = 'service_2a9qka8';
const DEFAULT_EMAILJS_TEMPLATE_ID = 'template_kq9qd4e';

const SUBJECT = 'Sketch Order — إيميل تجريبي من لوحة الأدمن';
const TEXT =
  'ده إيميل تجريبي من لوحة أدمن Sketch Order. لو وصلك، إشعارات طلبات المتاجر الجديدة شغالة على العنوان ده.';
const HTML = `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8">
<h2>إيميل تجريبي — Sketch Order</h2>
<p>ده إيميل تجريبي من لوحة أدمن Sketch Order. لو وصلك، إشعارات طلبات المتاجر الجديدة شغالة على العنوان ده.</p>
<p><a href="https://sketchorder.vercel.app/#secret-admin">فتح لوحة الأدمن</a></p>
</div>`;

interface ProviderVerdict {
  attempted: boolean;
  ok: boolean;
  status: number;
  errorCode: string;
  messageAr: string;
  guidanceAr?: string;
  providerMessage?: string;
}

const DOMAIN_GUIDANCE_AR =
  'الحل: وثّق دومين تملكه فعلاً في Resend (Domains → Add Domain → ضيف سجلات DNS اللي هيطلبها SPF/DKIM عند مسجّل الدومين واستنى حالة Verified)، وبعدين حط RESEND_FROM في Vercel على عنوان من الدومين ده (مثال: Sketch Order <orders@your-domain>) واعمل Redeploy. لحد ما ده يحصل، المرسل التجريبي onboarding@resend.dev بيوصّل بس لإيميل صاحب حساب Resend نفسه.';

function resendFailureAr(status: number, providerMessage: string): { errorCode: string; messageAr: string; guidanceAr?: string } {
  if (status === 403) {
    return {
      errorCode: 'resend_forbidden_domain',
      messageAr:
        'Resend رفض الإرسال (403) — غالباً الدومين المرسل منه مش موثّق، أو المرسل التجريبي onboarding@resend.dev بيحاول يبعت لعنوان غير صاحب حساب Resend.',
      guidanceAr: DOMAIN_GUIDANCE_AR,
    };
  }
  if (status === 422) {
    return {
      errorCode: 'resend_validation_domain',
      messageAr:
        'Resend رفض الإرسال (422) — بيانات الإرسال مش مقبولة، وأشهر سبب إن عنوان المرسل (RESEND_FROM) من دومين مش موثّق في حساب Resend.',
      guidanceAr: DOMAIN_GUIDANCE_AR,
    };
  }
  if (status === 401) {
    return {
      errorCode: 'resend_unauthorized',
      messageAr: 'Resend رفض المفتاح (401) — RESEND_API_KEY في Vercel غلط أو اتلغى، حدّثه واعمل Redeploy.',
    };
  }
  if (status === 429) {
    return {
      errorCode: 'resend_rate_limited',
      messageAr: 'Resend وقّف الإرسال مؤقتاً (429 — حد المعدل) — استنى شوية وحاول تاني.',
    };
  }
  if (status === 0) {
    return {
      errorCode: 'resend_network',
      messageAr: 'الاتصال بـ Resend قطع أو أخد وقت طويل — حاول تاني.',
    };
  }
  return {
    errorCode: `resend_http_${status}`,
    messageAr: `Resend رفض الإرسال (${status})${providerMessage ? ` — ${providerMessage}` : ''}.`,
  };
}

async function sendViaResendDetailed(to: string): Promise<ProviderVerdict> {
  const e = env();
  if (!e.RESEND_API_KEY) {
    return {
      attempted: false,
      ok: false,
      status: 0,
      errorCode: 'resend_not_configured',
      messageAr: 'RESEND_API_KEY مش موجود في إعدادات Vercel.',
    };
  }
  try {
    const res = await fetchWithTimeout('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${e.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: resendFrom(),
        to: [to],
        subject: SUBJECT,
        html: HTML,
        text: TEXT,
      }),
    });
    if (res.ok) {
      return { attempted: true, ok: true, status: res.status, errorCode: '', messageAr: 'Resend وصّل الإيميل.' };
    }
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const providerMessage = str(data?.message ?? data?.name, 200);
    return {
      attempted: true,
      ok: false,
      status: res.status,
      ...resendFailureAr(res.status, providerMessage),
      ...(providerMessage ? { providerMessage } : {}),
    };
  } catch {
    return { attempted: true, ok: false, status: 0, ...resendFailureAr(0, '') };
  }
}

async function sendViaEmailJsDetailed(to: string): Promise<ProviderVerdict> {
  const e = env();
  const publicKey = e.EMAILJS_PUBLIC_KEY || e.VITE_EMAILJS_PUBLIC_KEY || '';
  if (!publicKey) {
    return {
      attempted: false,
      ok: false,
      status: 0,
      errorCode: 'emailjs_not_configured',
      messageAr: 'مفاتيح EmailJS مش موجودة في إعدادات Vercel.',
    };
  }
  try {
    const res = await fetchWithTimeout('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: e.EMAILJS_SERVICE_ID || e.VITE_EMAILJS_SERVICE_ID || DEFAULT_EMAILJS_SERVICE_ID,
        template_id:
          e.EMAILJS_ADMIN_TEMPLATE_ID || e.EMAILJS_TEMPLATE_ID || DEFAULT_EMAILJS_TEMPLATE_ID,
        user_id: publicKey,
        ...(e.EMAILJS_PRIVATE_KEY ? { accessToken: e.EMAILJS_PRIVATE_KEY } : {}),
        template_params: {
          to_email: to,
          subject: SUBJECT,
          from_name: SENDER_FROM_NAME,
          from_email: PRIMARY_SENDER_EMAIL,
          sender_email: PRIMARY_SENDER_EMAIL,
          reply_to: PRIMARY_SENDER_EMAIL,
          owner_name: SENDER_FROM_NAME,
          store_name: 'إيميل تجريبي',
          order_id: 'TEST',
          order_code: 'TEST',
          customer_name: 'اختبار من لوحة الأدمن',
          customer_email: to,
          customer_phone: '—',
          customer_address: '—',
          items: TEXT,
          message: TEXT,
          receipt_link: 'https://sketchorder.vercel.app/#secret-admin',
          receipt_url: 'https://sketchorder.vercel.app/#secret-admin',
          receipt_details: 'إيميل تجريبي — مفيش إيصال تحويل؛ في الطلبات الحقيقية الإيصال بيبقى CID في نسخة Resend ورابطه هنا.',
          receipt_status: 'test',
          admin_order_link: 'https://sketchorder.vercel.app/#secret-admin',
        },
      }),
    });
    if (res.ok) {
      return { attempted: true, ok: true, status: res.status, errorCode: '', messageAr: 'EmailJS وصّل الإيميل.' };
    }
    const providerMessage = str(await res.text().catch(() => ''), 200);
    return {
      attempted: true,
      ok: false,
      status: res.status,
      errorCode: `emailjs_http_${res.status}`,
      messageAr: `EmailJS رفض الإرسال (${res.status})${providerMessage ? ` — ${providerMessage}` : ''}.`,
      ...(providerMessage ? { providerMessage } : {}),
    };
  } catch {
    return {
      attempted: true,
      ok: false,
      status: 0,
      errorCode: 'emailjs_network',
      messageAr: 'الاتصال بـ EmailJS قطع أو أخد وقت طويل — حاول تاني.',
    };
  }
}

async function resolveRecipient(req: ApiRequest, explicit: string): Promise<string> {
  if (explicit) return explicit;
  const settings = await readAdminSettings(req, ['email_notifications', 'notification_email']);
  const nested = settings.get('email_notifications');
  if (nested && typeof nested === 'object') {
    const email = str((nested as Record<string, unknown>).notificationEmail, 200).toLowerCase();
    if (EMAIL_RE.test(email)) return email;
  }
  const legacy = settings.get('notification_email');
  if (typeof legacy === 'string' && EMAIL_RE.test(legacy)) return legacy.toLowerCase();
  return adminNotificationEmail().toLowerCase();
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSameOrigin(req)) {
    res.status(403).json({ ok: false, errorCode: 'cross_origin', messageAr: 'طلب من مصدر غير مسموح.' });
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'طريقة الطلب مش مدعومة.' });
    return;
  }
  const body = parseBody(req) ?? {};
  const explicit = str(body.to ?? body.email, 200).toLowerCase();
  if (explicit && !EMAIL_RE.test(explicit)) {
    res.status(400).json({
      ok: false,
      errorCode: 'validation',
      messageAr: 'عنوان إيميل الإشعارات مش سليم — راجعه وحاول تاني.',
    });
    return;
  }

  const adminEmail = await verifyAdminDefensive(req);
  if (!adminEmail) {
    const failure = adminAuthFailure(req);
    res.status(failure.status).json(failure.body);
    return;
  }

  try {
    const to = await resolveRecipient(req, explicit);
    const path = senderPath(to, PRIMARY_SENDER_EMAIL);

    // 1. PRIMARY: EmailJS from sketchorder.eg@gmail.com.
    const emailjs = await sendViaEmailJsDetailed(to);
    // 2. SECONDARY: Resend copy to karimo07zsc@gmail.com ONLY
    //    (skipped when the recipient already is that address; after
    //    domain verification Resend also retries the primary).
    let resend: ProviderVerdict = {
      attempted: false,
      ok: false,
      status: 0,
      errorCode: 'resend_copy_skipped',
      messageAr: 'نسخة Resend الثانوية ما اتبعتتش (المستلم هو نفسه عنوان النسخة).',
    };
    let copyDeliveredTo: string | null = null;
    if (to !== OWNER_COPY_EMAIL) {
      resend = await sendViaResendDetailed(OWNER_COPY_EMAIL);
      if (resend.ok) copyDeliveredTo = OWNER_COPY_EMAIL;
    }
    let primaryViaResend = false;
    if (!emailjs.ok && resendDomainVerified() && to !== OWNER_COPY_EMAIL) {
      const fallback = await sendViaResendDetailed(to);
      if (fallback.ok) {
        primaryViaResend = true;
        resend = fallback;
      }
    }
    const primaryDelivered = emailjs.ok || primaryViaResend;
    const provider = emailjs.ok
      ? copyDeliveredTo
        ? 'resend+emailjs'
        : 'emailjs'
      : primaryViaResend || copyDeliveredTo
        ? 'resend'
        : 'none';
    const auditLogged = await logAdminAudit(
      req, adminEmail, 'SETTINGS_TEST_EMAIL', 'settings', 'email_notifications',
      primaryDelivered
        ? 'إرسال إيميل تجريبي (EmailJS أساسي + نسخة Resend)'
        : 'فشل إرسال إيميل تجريبي',
      {
        provider,
        to,
        copyTo: OWNER_COPY_EMAIL,
        emailjsStatus: emailjs.status,
        resendStatus: resend.status,
        domainVerified: resendDomainVerified(),
      },
    );

    if (primaryDelivered || copyDeliveredTo) {
      res.status(200).json({
        ok: true,
        provider,
        deliveredTo: primaryDelivered ? to : copyDeliveredTo,
        primaryDelivered,
        copyDeliveredTo,
        emailjs,
        resend,
        senderPath: path,
        auditLogged,
        messageAr: primaryDelivered
          ? `اتبعت إيميل تجريبي على ${to} عبر EmailJS من ${PRIMARY_SENDER_EMAIL} (الأساسي)${copyDeliveredTo ? ` + نسخة Resend على ${OWNER_COPY_EMAIL}` : ''} — شيّك على الإنبوكس (والسبام).`
          : `EmailJS الأساسي ما وصّلش لـ ${to}، بس نسخة Resend الثانوية وصلت ${OWNER_COPY_EMAIL} — راجع إعدادات EmailJS.`,
        ...(!emailjs.ok
          ? { warningAr: `${emailjs.messageAr} ${resend.guidanceAr ?? ''}`.trim() }
          : {}),
      });
      return;
    }

    const nothingConfigured = !emailjs.attempted && !resend.attempted;
    res.status(nothingConfigured ? 503 : 502).json({
      ok: false,
      provider: 'none',
      deliveredTo: null,
      primaryDelivered: false,
      copyDeliveredTo: null,
      emailjs,
      resend,
      senderPath: path,
      auditLogged,
      errorCode: nothingConfigured ? 'email_not_configured' : 'test_email_failed',
      messageAr: nothingConfigured
        ? 'خدمة إشعارات الإيميل مش مهيأة لسه — ضيف مفاتيح EmailJS (الأساسي من sketchorder.eg@gmail.com) وRESEND_API_KEY (النسخة الثانوية) في Vercel واعمل Redeploy.'
        : `الإيميل التجريبي ما اتبعتش على ${to}. EmailJS: ${emailjs.messageAr} Resend (نسخة ${OWNER_COPY_EMAIL}): ${resend.messageAr}`,
      ...(resend.guidanceAr ? { guidanceAr: resend.guidanceAr } : {}),
    });
  } catch {
    res.status(502).json({
      ok: false,
      errorCode: 'server_error',
      messageAr: 'حصلت مشكلة على السيرفر أثناء إرسال الإيميل التجريبي — حاول تاني.',
    });
  }
}
