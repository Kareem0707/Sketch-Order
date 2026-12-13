// Sketch Order — M3 admin email settings (2026-12-13).
//   POST /api/admin/settings
//        { email_notifications: { notificationEmail, autoNotify } }
//        (flat { notificationEmail|email, autoNotify } also accepted)
//        -> 200 { ok, settings:{ notificationEmail, autoNotify },
//                 senderPath, persistedVia, auditLogged, messageAr }
// Sender path (Kareem 23:03): PRIMARY EmailJS from
// sketchorder.eg@gmail.com (from_name 'Sketch Order', reply_to
// customer) to notificationEmail; SECONDARY Resend copy to
// karimo07zsc@gmail.com ONLY until a domain is verified, receipt
// CID attached. This endpoint only saves the recipient/auto flag.
//        -> 400 validation (Arabic) / 401 / 403 / 405 / 502 write
//           failed (exact PostgREST code surfaced, never fake-saved).
//
// Persists to the canonical admin_settings table under key
// 'email_notifications' (object value). The two legacy keys the
// notification path already reads (notification_email /
// auto_notify_admin_email — api/notify-admin-order.ts) are mirrored
// in the SAME upsert so order emails honour the saved settings
// immediately, with no reader change. Writes go through the
// service role when configured, else the caller's verified admin
// session (RLS admin-full-access). Audit: SETTINGS_UPDATED.
// Cache-Control: no-store.

import {
  EMAIL_RE,
  isSameOrigin,
  parseBody,
  str,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/server.ts';
import {
  adminAuthFailure,
  logAdminAudit,
  upsertAdminSettings,
  verifyAdminDefensive,
} from '../_lib/admin-guard.ts';
import { senderPath } from '../_lib/email.ts';

export const EMAIL_NOTIFICATIONS_KEY = 'email_notifications';

interface EmailSettingsInput {
  notificationEmail: string;
  autoNotify: boolean;
}

function parseSettings(body: Record<string, unknown>): EmailSettingsInput | { errorAr: string } {
  const nested =
    body.email_notifications && typeof body.email_notifications === 'object'
      ? (body.email_notifications as Record<string, unknown>)
      : body;
  const notificationEmail = str(
    nested.notificationEmail ?? nested.notification_email ?? nested.email,
    200,
  ).toLowerCase();
  if (!EMAIL_RE.test(notificationEmail)) {
    return { errorAr: 'عنوان إيميل الإشعارات مش سليم — راجعه وحاول تاني.' };
  }
  const rawAuto = nested.autoNotify ?? nested.auto_notify ?? nested.autoNotifyAdminEmail;
  if (rawAuto !== undefined && typeof rawAuto !== 'boolean') {
    return { errorAr: 'قيمة الإشعار التلقائي لازم تكون مفعّل أو موقوف بس.' };
  }
  return { notificationEmail, autoNotify: rawAuto !== false };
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
  const body = parseBody(req);
  if (!body) {
    res.status(400).json({ ok: false, errorCode: 'malformed', messageAr: 'بيانات الطلب مش سليمة.' });
    return;
  }
  const parsed = parseSettings(body);
  if ('errorAr' in parsed) {
    res.status(400).json({ ok: false, errorCode: 'validation', messageAr: parsed.errorAr });
    return;
  }

  const adminEmail = await verifyAdminDefensive(req);
  if (!adminEmail) {
    const failure = adminAuthFailure(req);
    res.status(failure.status).json(failure.body);
    return;
  }

  try {
    const { notificationEmail, autoNotify } = parsed;
    const write = await upsertAdminSettings(req, [
      {
        key: EMAIL_NOTIFICATIONS_KEY,
        value: {
          notificationEmail,
          autoNotify,
          updatedBy: adminEmail,
          updatedAt: new Date().toISOString(),
        },
      },
      // Legacy mirrors — the keys notify-admin-order already reads.
      { key: 'notification_email', value: notificationEmail },
      { key: 'auto_notify_admin_email', value: autoNotify },
    ]);
    if (!write.ok) {
      res.status(502).json({
        ok: false,
        errorCode: 'settings_write_failed',
        code: write.code || `http_${write.status}`,
        messageAr:
          write.via === 'none'
            ? 'حفظ الإعدادات على السيرفر مش مهيأ — متغيرات Supabase ناقصة في Vercel، والإعدادات ما اتحفظتش في السحابة.'
            : 'حفظ إعدادات إشعارات الإيميل في السحابة فشل — الإعدادات ما اتحفظتش، حاول تاني.',
      });
      return;
    }

    const auditLogged = await logAdminAudit(
      req,
      adminEmail,
      'SETTINGS_UPDATED',
      'settings',
      EMAIL_NOTIFICATIONS_KEY,
      `تحديث إعدادات إشعارات الإيميل (الإشعار التلقائي ${autoNotify ? 'مفعّل' : 'موقوف'})`,
      { keys: [EMAIL_NOTIFICATIONS_KEY, 'notification_email', 'auto_notify_admin_email'], autoNotify },
    );

    res.status(200).json({
      ok: true,
      settings: { notificationEmail, autoNotify },
      senderPath: senderPath(notificationEmail),
      persistedVia: write.via,
      auditLogged,
      messageAr:
        'اتحفظت إعدادات إشعارات الإيميل في السحابة. مسار الإرسال: EmailJS أساسي من sketchorder.eg@gmail.com، ونسخة Resend ثانوية على karimo07zsc@gmail.com لحد ما يتوثق دومين.',
    });
  } catch {
    res.status(502).json({
      ok: false,
      errorCode: 'server_error',
      messageAr: 'حصلت مشكلة على السيرفر أثناء حفظ الإعدادات — حاول تاني.',
    });
  }
}
