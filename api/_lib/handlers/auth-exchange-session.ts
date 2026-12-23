// Sketch Order — seamless Google SSO -> admin bridge exchange.
//   POST /api/auth/exchange-session
//        { idToken }        (GIS credential), or
//        { accessToken }    (Supabase Google session), or the
//        same proofs in x-google-credential /
//        x-supabase-access-token / Authorization: Bearer headers
//        -> 200 { ok:true, isAdmin, isPartner, minted, expiresAt }
//           owner: + Set-Cookie sketch_admin_session (HttpOnly;
//           Secure; SameSite=Strict; Path=/api; Max-Age=14400,
//           auth_method=google_sso, bound to session_version)
//           non-owner: stale admin cookie cleared, isAdmin:false
//        -> 401 { ok:false, isAdmin:false, isPartner:false }
//           no verifiable Google proof (forged/expired/wrong
//           audience/unconfirmed/non-Google Supabase account)
//        -> 403 cross_origin (Origin/Referer not allowlisted)
//        -> 429 rate_limited (20 / 15 min per trusted IP)
//        -> 503 rate_limit_unavailable (durable store down)
// Cache-Control: no-store always. No email in any response.
import {
  parseBody,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import {
  applySsoBridge,
  isAllowlistedOrigin,
  resolveSsoIdentity,
} from '../admin-sso-bridge.ts';
import { checkDurableRateLimitStrict } from '../durable-rate-limit.ts';
import { trustedClientIp } from '../rate-limit.ts';

const LIMIT = 20;
const WINDOW_SEC = 15 * 60;

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('CDN-Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({
      ok: false,
      isAdmin: false,
      isPartner: false,
      errorCode: 'method_not_allowed',
      messageAr: 'طريقة الطلب مش مدعومة.',
    });
    return;
  }
  if (!isAllowlistedOrigin(req)) {
    res.status(403).json({
      ok: false,
      isAdmin: false,
      isPartner: false,
      errorCode: 'cross_origin',
      messageAr: 'طلب من مصدر غير مسموح.',
    });
    return;
  }

  const rate = await checkDurableRateLimitStrict(
    `auth-exchange:ip:${trustedClientIp(req)}`,
    LIMIT,
    WINDOW_SEC,
  );
  res.setHeader('X-RateLimit-Limit', String(LIMIT));
  if (rate.result.remaining >= 0) {
    res.setHeader('X-RateLimit-Remaining', String(rate.result.remaining));
  }
  if (rate.result.resetAtSec > 0) {
    res.setHeader('X-RateLimit-Reset', String(rate.result.resetAtSec));
  }
  if (!rate.ok) {
    res.status(503).json({
      ok: false,
      isAdmin: false,
      isPartner: false,
      errorCode: 'rate_limit_unavailable',
      messageAr: 'خدمة التحقق مش متاحة دلوقتي — حاول تاني بعد شوية.',
    });
    return;
  }
  if (!rate.result.allowed) {
    res.setHeader('Retry-After', String(Math.max(1, rate.result.retryAfterSec)));
    res.status(429).json({
      ok: false,
      isAdmin: false,
      isPartner: false,
      errorCode: 'rate_limited',
      messageAr: 'طلبات كتير في وقت قصير — استنى شوية وحاول تاني.',
      retryAfterSec: rate.result.retryAfterSec,
    });
    return;
  }

  const body = parseBody(req);
  const identity = await resolveSsoIdentity(req, body).catch(() => null);
  if (!identity) {
    res.status(401).json({
      ok: false,
      isAdmin: false,
      isPartner: false,
      errorCode: 'invalid_credentials',
      messageAr: 'بيانات الدخول غير صحيحة.',
    });
    return;
  }

  const bridge = await applySsoBridge(req, res, identity).catch(() => null);
  if (!bridge) {
    res.status(500).json({
      ok: false,
      isAdmin: false,
      isPartner: false,
      errorCode: 'session_mint_failed',
      messageAr: 'إنشاء جلسة الأدمن فشل — حاول تاني بعد شوية.',
    });
    return;
  }
  res.status(200).json({
    ok: true,
    isAdmin: bridge.isAdmin,
    isPartner: bridge.isPartner,
    minted: bridge.minted,
    expiresAt: bridge.expiresAt,
  });
}
