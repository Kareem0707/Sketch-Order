// Sketch Order — admin logout (Wave 2, SEC-7/29).
//   POST /api/admin/logout   (x-admin-session token or Supabase JWT)
// Bumps admin_settings session_version, revoking EVERY outstanding
// admin HMAC token on every device, and audits ADMIN_LOGOUT.
// Cache-Control: no-store. A caller with no valid admin credential
// gets the standard 401/403 — logout never bumps on a guess.
import { PLATFORM_ADMIN_EMAIL } from '../../../config/admin-auth.ts';
import {
  envNotConfiguredBody,
  isSameOrigin,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import {
  adminSessionClearCookieHeader,
  bumpAdminSessionVersion,
} from '../admin-session.ts';
import {
  adminAuthFailure,
  logAdminAudit,
  verifyAdminDefensive,
} from '../admin-guard.ts';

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
  const adminEmail = await verifyAdminDefensive(req);
  if (!adminEmail) {
    const failure = adminAuthFailure(req);
    res.status(failure.status).json(failure.body);
    return;
  }
  const cfg = supabaseServiceConfig();
  if (!cfg) {
    res.status(500).json(envNotConfiguredBody({ stage: 'env' }));
    return;
  }
  const bumped = await bumpAdminSessionVersion(cfg);
  if (!bumped.ok) {
    res.status(500).json({
      ok: false,
      errorCode: 'session_revoke_failed',
      messageAr: 'تسجيل الخروج من السيرفر فشل — الجلسة المحلية اتمسحت، حاول تاني عشان تلغي كل الجلسات.',
    });
    return;
  }
  const auditLogged = await logAdminAudit(
    req,
    PLATFORM_ADMIN_EMAIL,
    'ADMIN_LOGOUT',
    'settings',
    'admin_session',
    'تسجيل خروج الأدمن وإلغاء كل الجلسات',
    { sessionVersion: bumped.version },
  );
  res.setHeader('Set-Cookie', adminSessionClearCookieHeader());
  res.status(200).json({
    ok: true,
    sessionVersion: bumped.version,
    auditLogged,
    messageAr: 'تم تسجيل الخروج وإلغاء كل جلسات الأدمن.',
  });
}
