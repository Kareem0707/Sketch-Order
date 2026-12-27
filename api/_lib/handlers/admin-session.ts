// Sketch Order — admin session state (Stage 1 M5b, 2026-12-21).
//   GET /api/admin/session   (credentials: 'include')
//        -> 200 { ok:true, authenticated:true, isAdmin:true,
//                 expiresAt }
//        -> 401 { ok:false, authenticated:false, isAdmin:false,
//                 errorCode:'admin_session_required', messageAr }
// The Navbar/gate ask THIS endpoint whether the HttpOnly cookie
// proves the owner — the client never sees the token or the owner
// email. isAdmin is the owner flag (true only for a live cookie
// session; there is no other admin state). Cache-Control:
// no-store; the answer is per-request live session_version state.
import {
  header,
  isSameOrigin,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { verifyAdminRequest } from '../auth-verify.ts';
import { isAdminOwnerEmail } from '../admin-owner.ts';
import { adminSessionClearCookieHeaders } from '../admin-session.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSameOrigin(req)) {
    res.status(403).json({ ok: false, authenticated: false, isAdmin: false, errorCode: 'cross_origin', messageAr: 'طلب من مصدر غير مسموح.' });
    return;
  }
  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, authenticated: false, isAdmin: false, errorCode: 'method_not_allowed', messageAr: 'طريقة الطلب مش مدعومة.' });
    return;
  }
  const profileHint = header(req, 'x-profile-email').trim().toLowerCase();
  if (profileHint && !isAdminOwnerEmail(profileHint)) {
    res.setHeader('Set-Cookie', adminSessionClearCookieHeaders(req));
    res.status(401).json({ ok: false, authenticated: false, isAdmin: false, errorCode: 'admin_session_required', messageAr: 'مفيش جلسة أدمن نشطة — سجّل دخول الأدمن الأول وحاول تاني.' });
    return;
  }
  const auth = await verifyAdminRequest(req).catch(() => null);
  if (!auth?.ok) {
    res.status(401).json({
      ok: false,
      authenticated: false,
      isAdmin: false,
      errorCode: 'admin_session_required',
      messageAr: 'مفيش جلسة أدمن نشطة — سجّل دخول الأدمن الأول وحاول تاني.',
    });
    return;
  }
  res.status(200).json({
    ok: true,
    authenticated: true,
    isAdmin: true,
    expiresAt: new Date(auth.claims.exp * 1000).toISOString(),
  });
}
