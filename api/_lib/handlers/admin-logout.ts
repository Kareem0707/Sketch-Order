// Sketch Order — admin logout = sign-out-all (Stage 1 M5b,
// 2026-12-21).
//   POST /api/admin/logout   (sketch_admin_session cookie)
// Bumps admin_settings session_version, revoking EVERY
// outstanding admin cookie on every device, clears this
// browser's cookie (both spellings), and audits ADMIN_LOGOUT.
// An unauthenticated call still clears the local cookie but
// answers 401 and never bumps on a guess. Cache-Control: no-store.
import {
  envNotConfiguredBody,
  isSameOrigin,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import {
  adminSessionClearCookieHeaders,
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
    res.setHeader('Set-Cookie', adminSessionClearCookieHeaders(req));
    const failure = adminAuthFailure(req);
    res.status(failure.status).json({ ...failure.body, signedOut: false });
    return;
  }
  const cfg = supabaseServiceConfig();
  if (!cfg) {
    res.setHeader('Set-Cookie', adminSessionClearCookieHeaders(req));
    res.status(500).json(envNotConfiguredBody({ stage: 'env' }));
    return;
  }
  const bumped = await bumpAdminSessionVersion(cfg);
  res.setHeader('Set-Cookie', adminSessionClearCookieHeaders(req));
  if (!bumped.ok) {
    res.status(500).json({
      ok: false,
      signedOut: false,
      errorCode: 'session_revoke_failed',
      messageAr: 'تسجيل الخروج من السيرفر فشل — الجلسة المحلية اتمسحت، حاول تاني عشان تلغي كل الجلسات.',
    });
    return;
  }
  const auditLogged = await logAdminAudit(
    req,
    adminEmail,
    'ADMIN_LOGOUT',
    'settings',
    'admin_session',
    'تسجيل خروج الأدمن وإلغاء كل الجلسات',
    { sessionVersion: bumped.version },
  );
  res.status(200).json({
    ok: true,
    signedOut: true,
    sessionVersion: bumped.version,
    auditLogged,
    messageAr: 'تم تسجيل الخروج وإلغاء كل جلسات الأدمن.',
  });
}
