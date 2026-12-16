// Sketch Order — M4 admin login (2026-12-13).
//   POST /api/admin/login { email, password }
//        -> 200 { ok, email, token, expiresAt, via }
//   POST /api/admin/login { credential }   (Google GIS ID token)
//        -> 200 same shape, via:'google'
//
// SINGLE-ADMIN LOCK (M3): email must be kelshafie8743@gmail.com —
// every other email (karimo07zsc@gmail.com included) gets 403
// before any password is even checked.
//
// CLOUD SINGLE SOURCE (M4): when admin_settings.admin_credentials
// exists, the password is verified ONLY against its scrypt hash
// (timingSafeEqual) — a wrong password is rejected and NO env /
// bootstrap fallback is consulted, ever. Bootstrap (Supabase Auth
// password sign-in, or ADMIN_BOOTSTRAP_PASSWORD env) runs ONLY
// when no credentials row exists; a successful bootstrap seeds the
// cloud row (+ syncs/creates the Supabase Auth user) so the next
// login is cloud-first. An unreadable/corrupt row fails closed
// with an exact 500 — it never degrades into bootstrap.
//
// Success mints the HMAC-SHA256 session token
// (api/_lib/admin-session.ts) that verifyAdminRequest() checks on
// every /api/admin/* call. Cache-Control: no-store on everything.
import { createHash, timingSafeEqual } from 'node:crypto';
import { PLATFORM_ADMIN_EMAIL, isPlatformAdminEmail } from '../../../config/admin-auth.ts';
import {
  dbErrorBody,
  env,
  envNotConfiguredBody,
  header,
  isSameOrigin,
  parseBody,
  str,
  supabaseServiceConfig,
  verifyUser,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { verifyAdminPasswordHash } from '../admin-password.ts';
import {
  readAdminCredentials,
  supabaseAdminPasswordSignIn,
  syncSupabaseAuthAdminUser,
  writeAdminCredentials,
} from '../admin-credentials.ts';
import {
  adminSessionCookieHeader,
  mintAdminSessionToken,
  readAdminSessionVersion,
} from '../admin-session.ts';
import { checkDurableRateLimit } from '../durable-rate-limit.ts';
import { logAdminAudit } from '../admin-guard.ts';
import { enforceTurnstile } from '../turnstile.ts';

// SEC-22/29 (Wave 2): DURABLE throttle (Postgres RPC, cross-
// instance) checked BEFORE any scrypt work. Identity is the
// trusted Vercel edge IP only (x-vercel-forwarded-for — the plain
// x-forwarded-for header is client-spoofable and never used here).
// Fail policy: RPC unreachable degrades to the helper's in-memory
// window (still enforced per instance); with
// DURABLE_RATE_LIMIT_REQUIRED=1 in env it fails CLOSED (503)
// instead, once the Wave 2 SQL is applied.
const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_SEC = 15 * 60;

function trustedIp(req: ApiRequest): string {
  const raw = header(req, 'x-vercel-forwarded-for').split(',')[0]?.trim() ?? '';
  return /^[0-9a-fA-F:.]{3,45}$/.test(raw) ? raw.toLowerCase() : 'unknown';
}

/** Length-hiding constant-time compare for the bootstrap secret. */
function secretEquals(presented: string, expected: string): boolean {
  if (!presented || !expected) return false;
  const a = createHash('sha256').update(presented).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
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

  const throttle = await checkDurableRateLimit(
    `admin-login:${trustedIp(req)}`,
    RATE_LIMIT_MAX,
    RATE_LIMIT_WINDOW_SEC,
  );
  if (
    throttle.backend === 'memory' &&
    (env().DURABLE_RATE_LIMIT_REQUIRED ?? '').trim() === '1'
  ) {
    res.status(503).json({
      ok: false,
      errorCode: 'rate_limit_unavailable',
      messageAr: 'خدمة حماية تسجيل الدخول مش متاحة دلوقتي — حاول تاني بعد شوية.',
    });
    return;
  }
  if (!throttle.allowed) {
    res.setHeader('Retry-After', String(Math.max(1, throttle.retryAfterSec)));
    res.status(429).json({
      ok: false,
      errorCode: 'rate_limited',
      messageAr: 'محاولات تسجيل دخول كتير في وقت قصير — استنى شوية وحاول تاني.',
    });
    return;
  }

  // Module 1: Turnstile before any credential work (password and
  // Google paths alike). Fail-closed when the secret is configured.
  if (!(await enforceTurnstile(req, res, body, 'admin_login'))) return;

  const succeed = async (
    via: 'cloud' | 'bootstrap_supabase' | 'bootstrap_env' | 'google',
    extra: Record<string, unknown> = {},
  ): Promise<void> => {
    const version = await readAdminSessionVersion();
    const minted = version.ok
      ? mintAdminSessionToken(PLATFORM_ADMIN_EMAIL, version.version)
      : null;
    if (!minted) {
      res.status(500).json({
        ok: false,
        stage: 'admin_session',
        code: 'session_secret_missing',
        message: 'Admin session mint failed: signing secret missing or session_version unreadable',
        details: '',
        hint: 'Set ADMIN_SESSION_SECRET (>=32 chars, dedicated) in Vercel env and redeploy. No service-role fallback (F3).',
        messageAr: 'تسجيل الدخول نجح بس إنشاء جلسة الأدمن فشل — لازم ADMIN_SESSION_SECRET مخصص (32 حرف على الأقل) في إعدادات السيرفر.',
      });
      return;
    }
    void logAdminAudit(
      req,
      PLATFORM_ADMIN_EMAIL,
      'ADMIN_LOGIN',
      'settings',
      'admin_login',
      'تسجيل دخول الأدمن',
      { via },
    ).catch(() => false);
    res.setHeader('Set-Cookie', adminSessionCookieHeader(minted.token));
    res.status(200).json({
      ok: true,
      email: PLATFORM_ADMIN_EMAIL,
      token: minted.token,
      expiresAt: minted.expiresAt,
      via,
      ...extra,
    });
  };

  try {
    // --- Google GIS credential path (gate Google tab) ---------------
    const credential = str(body.credential ?? body.googleCredential ?? body.idToken, 4000);
    if (credential) {
      const user = await verifyUser(req, body);
      if (!user) {
        res.status(401).json({
          ok: false,
          errorCode: 'invalid_credential',
          messageAr: 'تسجيل دخول جوجل ما اتأكدش — حاول تاني.',
        });
        return;
      }
      if (!isPlatformAdminEmail(user.email)) {
        res.status(403).json({
          ok: false,
          errorCode: 'admin_email_required',
          messageAr: `الحساب ${user.email} مش حساب الأدمن — لوحة تحكم المنصة لحساب ${PLATFORM_ADMIN_EMAIL} بس.`,
        });
        return;
      }
      await succeed('google');
      return;
    }

    // --- Email + password path ---------------------------------------
    const email = str(body.email, 200).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    if (!isPlatformAdminEmail(email)) {
      res.status(403).json({
        ok: false,
        errorCode: 'admin_email_required',
        messageAr: `لوحة تحكم المنصة لحساب الأدمن ${PLATFORM_ADMIN_EMAIL} بس — الإيميل ده مش مسموح له بالدخول.`,
      });
      return;
    }
    if (!password) {
      res.status(400).json({
        ok: false,
        errorCode: 'password_required',
        messageAr: 'اكتب كلمة سر الأدمن.',
      });
      return;
    }

    const cfg = supabaseServiceConfig();
    if (!cfg) {
      // Without the service key we cannot know whether a cloud
      // credential exists — answering from env here could resurrect
      // a bootstrap password after one was set. Fail closed, exact.
      res.status(500).json(envNotConfiguredBody({ stage: 'env' }));
      return;
    }

    const credentials = await readAdminCredentials(cfg);
    if (credentials.state === 'error') {
      res.status(500).json(dbErrorBody(credentials.error, { errorCode: 'credentials_read_failed' }));
      return;
    }
    if (credentials.state === 'corrupt') {
      res.status(500).json({
        ok: false,
        stage: 'admin_credentials_read',
        code: 'credentials_corrupt',
        message: credentials.detail,
        details: '',
        hint: 'Fix or delete the admin_settings admin_credentials row, then log in to re-bootstrap.',
        messageAr: 'سجل بيانات الأدمن في السحابة مش سليم — تسجيل الدخول موقوف لحد ما يتصلّح، ومفيش دخول بديل.',
      });
      return;
    }

    if (credentials.state === 'present') {
      // Cloud hash FIRST and ONLY: no env/bootstrap fallback once set.
      if (!verifyAdminPasswordHash(password, credentials.record.password_hash)) {
        res.status(401).json({
          ok: false,
          errorCode: 'invalid_credentials',
          messageAr: 'كلمة سر الأدمن غلط — راجعها وحاول تاني.',
        });
        return;
      }
      await succeed('cloud');
      return;
    }

    // --- Bootstrap: ONLY when no credentials row exists --------------
    const viaSupabase = await supabaseAdminPasswordSignIn(cfg, password);
    const bootstrapPassword = (env().ADMIN_BOOTSTRAP_PASSWORD || '').trim();
    const viaEnv = !viaSupabase && secretEquals(password, bootstrapPassword);
    if (!viaSupabase && !viaEnv) {
      res.status(401).json({
        ok: false,
        errorCode: 'invalid_credentials',
        messageAr: 'كلمة سر الأدمن غلط — راجعها وحاول تاني.',
      });
      return;
    }

    // Converge to the cloud single source: seed admin_credentials
    // (upsert + readback) and make sure the Supabase Auth user
    // exists with this password. Best-effort — the login itself
    // already proved the password; failures are reported, and the
    // next login simply bootstraps again until the seed lands.
    const seeded = await writeAdminCredentials(cfg, password);
    const authSync = await syncSupabaseAuthAdminUser(cfg, password);
    const warnings: string[] = [];
    if (!seeded.ok) {
      warnings.push('تسجيل الدخول نجح، بس حفظ كلمة السر في السحابة (admin_credentials) ما اتأكدش — هيتحاول تاني في الدخول الجاي.');
    }
    if (!authSync.ok) {
      warnings.push(`مزامنة حساب Supabase Auth للأدمن فشلت (${authSync.reason}) — الدخول بالسحابة شغال، بس جلسة اللوحة ممكن تحتاج تغيير كلمة السر من الإعدادات.`);
    }
    await succeed(viaSupabase ? 'bootstrap_supabase' : 'bootstrap_env', {
      seeded: seeded.ok,
      authSynced: authSync.ok,
      ...(warnings.length ? { warnings } : {}),
    });
  } catch {
    res.status(500).json({
      ok: false,
      stage: 'admin_login',
      code: 'server_error',
      message: 'Unexpected failure during admin login',
      details: '',
      hint: '',
      messageAr: 'حصلت مشكلة على السيرفر أثناء تسجيل دخول الأدمن — حاول تاني.',
    });
  }
}
