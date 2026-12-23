// Sketch Order — admin logout (Stage 1 M5b, 2026-12-21;
// device scope added Worker D Module 2, 2026-12-23).
//   POST /api/admin/logout   (sketch_admin_session cookie)
// Default (panel logout): sign-out-all — bumps admin_settings
// session_version, revoking EVERY outstanding admin cookie on
// every device, clears this browser's cookie (both spellings),
// audits ADMIN_LOGOUT.
//   POST /api/admin/logout { scope:'device' }
// Google sign-out / account switch: clears THIS browser's
// cookie only, no version bump (the owner's other devices keep
// their sessions; the next owner Google sign-in re-mints via
// the SSO bridge). Still requires a live admin cookie to answer
// 200 — an unauthenticated call clears the local cookie but
// answers 401 and never bumps on a guess. Cache-Control: no-store.
import {
  envNotConfiguredBody,
  isSameOrigin,
  parseBody,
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
  if (parseBody(req)?.scope === 'device') {
    res.setHeader('Set-Cookie', adminSessionClearCookieHeaders(req));
    const auditLogged = await logAdminAudit(
      req,
      adminEmail,
      'ADMIN_LOGOUT_DEVICE',
      'settings',
      'admin_session',
      'تسجيل خروج الأدمن من الجهاز ده بس (تبديل/خروج حساب جوجل)',
      { scope: 'device' },
    ).catch(() => false);
    res.status(200).json({
      ok: true,
      signedOut: true,
      scope: 'device',
      auditLogged,
      messageAr: 'تم تسجيل الخروج من الجهاز ده.',
    });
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
