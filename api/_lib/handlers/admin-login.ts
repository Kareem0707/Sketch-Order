// Sketch Order — admin login (Stage 1 S2/S3/M5, 2026-12-21).
//   POST /api/admin/login { credential, turnstileToken }  (Google)
//   POST /api/admin/login { email, password, turnstileToken }
//        -> 200 { ok, authenticated, isAdmin, method, expiresAt }
//           + Set-Cookie: sketch_admin_session=…; HttpOnly; Secure;
//             SameSite=Strict; Path=/api; Max-Age=14400
//           (NO token and NO email in the JSON body, ever.)
//        -> 401 { ok:false, code:'invalid_credentials',
//                 messageAr:'بيانات الدخول غير صحيحة.' }
//           for EVERY credential failure: empty fields, wrong
//           password, non-owner email, invalid/non-owner Google
//           token — indistinguishable by design (S3).
//        -> 403 turnstile_failed (Turnstile) / cross_origin
//        -> 429 rate_limited / admin_login_locked + Retry-After
//        -> 503 rate_limit_unavailable (durable store down: the
//           login fails CLOSED rather than trusting memory)
//        -> 500 env/session/credentials misconfiguration (named)
//
// Rate limiting (S2a): TWO durable buckets, 5 attempts / 15 min
// each — per trusted IP and global — counted on every POST
// (success included) before Turnstile/credential work; the 6th
// attempt in either bucket is 429. X-RateLimit-Limit/Remaining/
// Reset ride on EVERY login response (200/400/401/403/429/500/
// 503); Retry-After on 429. Credential failures additionally
// wait a progressive delay (500ms, then 1000ms, then 2000ms cap)
// before the 401 is sent.
//
// Lockout (S2a): a separate durable FAILURE counter per IP and
// global (10 / 15 min sliding fixed window) records credential
// failures, Turnstile failures, AND rate-limited/locked attempts
// — counting the 429s is what makes 10 reachable when the attempt
// buckets stop credential checks at 5. Reaching 10 sets a hard
// 15-minute lock (admin_login_locked) that outlives the attempt
// window. A successful login clears the IP failure/lock buckets
// (the global counter is left for other attackers).
//
// Audit (S2b): every POST attempt writes one admin_audit_logs row
// (hashed_ip, user_agent, method google|password, outcome) via
// logAdminLoginAudit — awaited, pre/post-migration safe.
//
// Owner: ADMIN_OWNER_EMAIL env only (api/_lib/admin-owner.ts);
// unset => 500 admin_owner_not_configured, nobody logs in.
// Password truth stays the cloud admin_credentials scrypt hash;
// bootstrap (Supabase Auth / ADMIN_BOOTSTRAP_PASSWORD) only when
// no credentials row exists, exactly as before.
import { createHash, timingSafeEqual } from 'node:crypto';
import {
  dbErrorBody,
  env,
  envNotConfiguredBody,
  isSameOrigin,
  parseBody,
  str,
  supabaseServiceConfig,
  verifyGoogleIdToken,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { adminOwnerConfigured, adminOwnerEmail, isAdminOwnerEmail } from '../admin-owner.ts';
import { verifyAdminPasswordHash } from '../admin-password.ts';
import {
  readAdminCredentials,
  supabaseAdminPasswordSignIn,
  syncSupabaseAuthAdminUser,
  writeAdminCredentials,
} from '../admin-credentials.ts';
import {
  adminSessionCookieHeaders,
  mintAdminSessionToken,
  readAdminSessionVersion,
} from '../admin-session.ts';
import {
  checkDurableRateLimit,
  checkDurableRateLimitStrict,
  peekDurableRateLimit,
  resetDurableRateLimit,
  type RateLimitResult,
} from '../durable-rate-limit.ts';
import { trustedClientIp } from '../rate-limit.ts';
import {
  logAdminLoginAudit,
  type AdminLoginMethod,
  type AdminLoginOutcome,
} from '../admin-guard.ts';
import { TURNSTILE_FAILED_AR, verifyTurnstileToken } from '../turnstile.ts';
import { bindingFor } from '../session-binding.ts';
import { logSecurityEvent, noteKnownDevice } from '../security-state.ts';

const ATTEMPT_LIMIT = 5;
const ATTEMPT_WINDOW_SEC = 15 * 60;
const FAILURE_LIMIT = 10;
const FAILURE_WINDOW_SEC = 15 * 60;
const LOCK_WINDOW_SEC = 15 * 60;
const GENERIC_401 = {
  ok: false,
  code: 'invalid_credentials',
  errorCode: 'invalid_credentials',
  messageAr: 'بيانات الدخول غير صحيحة.',
} as const;
// Well-formed dummy scrypt record so non-owner/empty attempts pay
// the same verify cost as a wrong owner password (timing parity).
const DUMMY_PASSWORD_HASH = `${'00'.repeat(16)}:${'00'.repeat(64)}`;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Length-hiding constant-time compare for the bootstrap secret. */
function secretEquals(presented: string, expected: string): boolean {
  if (!presented || !expected) return false;
  const a = createHash('sha256').update(presented).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

function setRateHeaders(
  res: ApiResponse,
  ip: RateLimitResult | null,
  global: RateLimitResult | null,
  fallbackRemaining: number,
): void {
  const remainingOf = (r: RateLimitResult | null): number =>
    r && r.remaining >= 0 ? Math.min(ATTEMPT_LIMIT, r.remaining) : fallbackRemaining;
  const ipRemaining = remainingOf(ip);
  const globalRemaining = remainingOf(global);
  const binding = ipRemaining <= globalRemaining ? ip : global;
  res.setHeader('X-RateLimit-Limit', String(ATTEMPT_LIMIT));
  res.setHeader('X-RateLimit-Remaining', String(Math.min(ipRemaining, globalRemaining)));
  res.setHeader(
    'X-RateLimit-Reset',
    String(
      binding && binding.resetAtSec > 0
        ? binding.resetAtSec
        : Math.floor(Date.now() / 1000) + ATTEMPT_WINDOW_SEC,
    ),
  );
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  // Rate headers on EVERY response: defaults now, exact counted
  // values overwrite them once the buckets are hit.
  setRateHeaders(res, null, null, ATTEMPT_LIMIT);
  const ip = trustedClientIp(req);

  const audit = async (
    method: AdminLoginMethod | null,
    outcome: AdminLoginOutcome,
    extra: {
      actorEmail?: string | null;
      attemptedEmail?: string | null;
      metadata?: Record<string, unknown>;
    } = {},
  ): Promise<boolean> =>
    logAdminLoginAudit(req, { method, outcome, ...extra }).catch(() => false);

  if (req.method !== 'POST') {
    setRateHeaders(res, null, null, ATTEMPT_LIMIT);
    res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'طريقة الطلب مش مدعومة.' });
    return;
  }
  if (!isSameOrigin(req)) {
    setRateHeaders(res, null, null, ATTEMPT_LIMIT);
    await audit(null, 'rejected', { metadata: { reason: 'cross_origin' } });
    res.status(403).json({ ok: false, errorCode: 'cross_origin', messageAr: 'طلب من مصدر غير مسموح.' });
    return;
  }

  const body = parseBody(req);
  const credential = body
    ? str(body.credential ?? body.googleCredential ?? body.idToken, 4000)
    : '';
  const method: AdminLoginMethod = credential ? 'google' : 'password';
  const attemptedEmail = body ? str(body.email, 200).toLowerCase() : '';
  // Split buckets per path: password spraying can NEVER lock out
  // the Google owner path (and vice versa).
  const bucket = method === 'google' ? 'admin_login_google' : 'admin_login_password';
  const ipAttemptKey = `${bucket}:attempt:ip:${ip}`;
  const globalAttemptKey = `${bucket}:attempt:global`;
  const ipFailureKey = `${bucket}:fail:ip:${ip}`;
  const globalFailureKey = `${bucket}:fail:global`;
  const ipLockKey = `${bucket}:lock:ip:${ip}`;
  const globalLockKey = `${bucket}:lock:global`;

  // Record a failure in both counters; reaching FAILURE_LIMIT in
  // either scope sets that scope's hard lock. Returns the binding
  // failure count (drives the progressive delay) and lock state.
  const recordFailure = async (): Promise<{ count: number; lockRetryAfterSec: number }> => {
    const [ipFail, globalFail] = await Promise.all([
      checkDurableRateLimit(ipFailureKey, FAILURE_LIMIT, FAILURE_WINDOW_SEC),
      checkDurableRateLimit(globalFailureKey, FAILURE_LIMIT, FAILURE_WINDOW_SEC),
    ]);
    const countOf = (r: RateLimitResult): number =>
      r.count >= 0 ? r.count : r.remaining >= 0 ? FAILURE_LIMIT - r.remaining : FAILURE_LIMIT + 1;
    let lockRetryAfterSec = 0;
    const scopes: [RateLimitResult, string][] = [
      [ipFail, ipLockKey],
      [globalFail, globalLockKey],
    ];
    for (const [result, lockKey] of scopes) {
      if (countOf(result) >= FAILURE_LIMIT) {
        const lock = await checkDurableRateLimit(lockKey, 1, LOCK_WINDOW_SEC);
        const retry =
          lock.resetAtSec > 0
            ? Math.max(1, lock.resetAtSec - Math.floor(Date.now() / 1000))
            : LOCK_WINDOW_SEC;
        lockRetryAfterSec = Math.max(lockRetryAfterSec, retry);
      }
    }
    return { count: Math.max(countOf(ipFail), countOf(globalFail)), lockRetryAfterSec };
  };

  try {
    // --- Lockout peek + dual attempt buckets (durable, strict) ---
    const [ipLock, globalLock] = await Promise.all([
      peekDurableRateLimit(ipLockKey, LOCK_WINDOW_SEC),
      peekDurableRateLimit(globalLockKey, LOCK_WINDOW_SEC),
    ]);
    const [ipAttempt, globalAttempt] = await Promise.all([
      checkDurableRateLimitStrict(ipAttemptKey, ATTEMPT_LIMIT, ATTEMPT_WINDOW_SEC),
      checkDurableRateLimitStrict(globalAttemptKey, ATTEMPT_LIMIT, ATTEMPT_WINDOW_SEC),
    ]);
    if (!ipLock || !globalLock || !ipAttempt.ok || !globalAttempt.ok) {
      // Durable store unavailable: fail closed, never memory-only.
      setRateHeaders(res, ipAttempt.result, globalAttempt.result, 0);
      await audit(method, 'error', {
        attemptedEmail: attemptedEmail || null,
        metadata: { reason: 'rate_limit_unavailable' },
      });
      res.status(503).json({
        ok: false,
        code: 'rate_limit_unavailable',
        errorCode: 'rate_limit_unavailable',
        messageAr: 'خدمة حماية تسجيل الدخول مش متاحة دلوقتي — حاول تاني بعد شوية.',
      });
      return;
    }
    setRateHeaders(res, ipAttempt.result, globalAttempt.result, ATTEMPT_LIMIT);

    const nowSec = Math.floor(Date.now() / 1000);
    const lockRetryAfterSec = Math.min(
      LOCK_WINDOW_SEC,
      Math.max(
        ipLock.count >= 1 ? ipLock.resetAtSec - nowSec : 0,
        globalLock.count >= 1 ? globalLock.resetAtSec - nowSec : 0,
      ),
    );
    if (lockRetryAfterSec > 0) {
      await recordFailure();
      await audit(method, 'locked_out', { attemptedEmail: attemptedEmail || null });
      res.setHeader('Retry-After', String(lockRetryAfterSec));
      res.status(429).json({
        ok: false,
        code: 'admin_login_locked',
        errorCode: 'admin_login_locked',
        messageAr: 'تسجيل دخول الأدمن مقفول مؤقتاً بعد محاولات فاشلة كتير — استنى وحاول تاني.',
        retryAfterSec: lockRetryAfterSec,
      });
      return;
    }
    if (!ipAttempt.result.allowed || !globalAttempt.result.allowed) {
      const failure = await recordFailure();
      await audit(method, 'rate_limited', {
        attemptedEmail: attemptedEmail || null,
        metadata: { failureCount: failure.count },
      });
      const retryAfterSec = Math.max(
        1,
        ipAttempt.result.retryAfterSec,
        globalAttempt.result.retryAfterSec,
        failure.lockRetryAfterSec,
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        ok: false,
        code: failure.lockRetryAfterSec > 0 ? 'admin_login_locked' : 'rate_limited',
        errorCode: failure.lockRetryAfterSec > 0 ? 'admin_login_locked' : 'rate_limited',
        messageAr: 'محاولات تسجيل دخول كتير في وقت قصير — استنى شوية وحاول تاني.',
        retryAfterSec,
      });
      return;
    }

    if (!body) {
      await audit(null, 'rejected', { metadata: { reason: 'malformed_body' } });
      res.status(400).json({ ok: false, errorCode: 'malformed', messageAr: 'بيانات الطلب مش سليمة.' });
      return;
    }
    if (!adminOwnerConfigured()) {
      await audit(method, 'error', { metadata: { reason: 'admin_owner_not_configured' } });
      res.status(500).json({
        ok: false,
        stage: 'env',
        code: 'admin_owner_not_configured',
        errorCode: 'admin_owner_not_configured',
        missing: ['ADMIN_OWNER_EMAIL'],
        messageAr: 'تسجيل دخول الأدمن مش مهيأ على السيرفر — متغير ADMIN_OWNER_EMAIL ناقص في إعدادات Vercel.',
      });
      return;
    }

    // --- Turnstile before any credential work ---------------------
    const turnstile = await verifyTurnstileToken(req, body, 'admin_login');
    if (!turnstile.ok) {
      await recordFailure();
      await audit(method, 'turnstile_failed', {
        attemptedEmail: attemptedEmail || null,
        metadata: { reason: turnstile.reason.slice(0, 80) },
      });
      res.status(403).json({
        ok: false,
        code: 'turnstile_failed',
        errorCode: 'turnstile_failed',
        messageAr: TURNSTILE_FAILED_AR,
      });
      return;
    }

    if (method === 'password' &&
        (env().ADMIN_PASSWORD_LOGIN_ENABLED || '').trim().toLowerCase() === 'false') {
      await logSecurityEvent('ADMIN_PASSWORD_PATH_DISABLED', 'admin', adminOwnerEmail(), {});
      await audit(method, 'rejected', { metadata: { reason: 'password_path_disabled' } });
      await sleep(500);
      res.status(401).json({ ...GENERIC_401 });
      return;
    }

    const failCredentials = async (emailForAudit: string | null): Promise<void> => {
      const failure = await recordFailure();
      await audit(method, 'invalid_credentials', {
        attemptedEmail: emailForAudit,
        actorEmail: isAdminOwnerEmail(emailForAudit) ? adminOwnerEmail() : null,
        metadata: { failureCount: failure.count },
      });
      // Progressive delay: 500 / 1000 / 2000ms cap by failure count.
      await sleep(failure.count <= 1 ? 500 : failure.count === 2 ? 1000 : 2000);
      res.status(401).json({ ...GENERIC_401 });
    };

    const succeed = async (
      via: 'cloud' | 'bootstrap_supabase' | 'bootstrap_env' | 'google',
      extra: Record<string, unknown> = {},
    ): Promise<void> => {
      const version = await readAdminSessionVersion();
      const minted = version.ok ? mintAdminSessionToken(version.version, Date.now(), undefined, method === 'google' ? 'google_gate' : 'password', bindingFor(req)) : null;
      if (!minted) {
        await audit(method, 'error', {
          actorEmail: adminOwnerEmail(),
          metadata: { reason: 'session_mint_failed', via },
        });
        res.status(500).json({
          ok: false,
          stage: 'admin_session',
          code: 'session_secret_missing',
          errorCode: 'session_secret_missing',
          missing: ['ADMIN_SESSION_SECRET'],
          messageAr: 'تسجيل الدخول نجح بس إنشاء جلسة الأدمن فشل — لازم ADMIN_SESSION_SECRET مخصص (32 حرف على الأقل) في إعدادات السيرفر.',
        });
        return;
      }
      await Promise.all([
        resetDurableRateLimit(ipFailureKey),
        resetDurableRateLimit(ipLockKey),
      ]).catch(() => undefined);
      const auditLogged = await audit(method, 'success', {
        actorEmail: adminOwnerEmail(),
        metadata: { via },
      });
      void noteKnownDevice(req, 'admin', adminOwnerEmail()).then(async (verdict) => {
        if (verdict === 'new') {
          const m = await import('../security-alert.ts');
          await m.sendSecurityAlert(req, adminOwnerEmail(), 'NEW_DEVICE_LOGIN',
            'تسجيل دخول أدمن من جهاز/دولة جديدة.', { principalType: 'admin', principalId: adminOwnerEmail() });
        }
      }).catch(() => undefined);
      res.setHeader('Set-Cookie', adminSessionCookieHeaders(req, minted.token));
      res.status(200).json({
        ok: true,
        authenticated: true,
        isAdmin: true,
        method,
        expiresAt: minted.expiresAt,
        auditLogged,
        ...extra,
      });
    };

    // --- Google credential path -----------------------------------
    if (credential) {
      const user = await verifyGoogleIdToken(credential).catch(() => null);
      if (!user || !isAdminOwnerEmail(user.email)) {
        await failCredentials(user?.email ?? null);
        return;
      }
      await succeed('google');
      return;
    }

    // --- Email + password path -------------------------------------
    const email = attemptedEmail;
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !password || !isAdminOwnerEmail(email)) {
      // Same scrypt cost + same generic 401 as a wrong password.
      verifyAdminPasswordHash(password || 'empty', DUMMY_PASSWORD_HASH);
      await failCredentials(email || null);
      return;
    }

    const cfg = supabaseServiceConfig();
    if (!cfg) {
      await audit(method, 'error', {
        actorEmail: adminOwnerEmail(),
        metadata: { reason: 'supabase_not_configured' },
      });
      res.status(500).json(envNotConfiguredBody({ stage: 'env' }));
      return;
    }
    const credentials = await readAdminCredentials(cfg);
    if (credentials.state === 'error') {
      await audit(method, 'error', {
        actorEmail: adminOwnerEmail(),
        metadata: { reason: 'credentials_read_failed' },
      });
      res.status(500).json(dbErrorBody(credentials.error, { errorCode: 'credentials_read_failed' }));
      return;
    }
    if (credentials.state === 'corrupt') {
      await audit(method, 'error', {
        actorEmail: adminOwnerEmail(),
        metadata: { reason: 'credentials_corrupt' },
      });
      res.status(500).json({
        ok: false,
        stage: 'admin_credentials_read',
        code: 'credentials_corrupt',
        errorCode: 'credentials_corrupt',
        messageAr: 'سجل بيانات الأدمن في السحابة مش سليم — تسجيل الدخول موقوف لحد ما يتصلّح، ومفيش دخول بديل.',
      });
      return;
    }
    if (credentials.state === 'present') {
      if (!verifyAdminPasswordHash(password, credentials.record.password_hash)) {
        await failCredentials(email);
        return;
      }
      await succeed('cloud');
      return;
    }

    // --- Bootstrap: ONLY when no credentials row exists ------------
    const viaSupabase = await supabaseAdminPasswordSignIn(cfg, password);
    const bootstrapPassword = (env().ADMIN_BOOTSTRAP_PASSWORD || '').trim();
    const viaEnv = !viaSupabase && secretEquals(password, bootstrapPassword);
    if (!viaSupabase && !viaEnv) {
      await failCredentials(email);
      return;
    }
    const seeded = await writeAdminCredentials(cfg, password);
    const authSync = await syncSupabaseAuthAdminUser(cfg, password);
    const warnings: string[] = [];
    if (!seeded.ok) {
      warnings.push('تسجيل الدخول نجح، بس حفظ كلمة السر في السحابة (admin_credentials) ما اتأكدش — هيتحاول تاني في الدخول الجاي.');
    }
    if (!authSync.ok) {
      warnings.push('مزامنة حساب Supabase Auth للأدمن فشلت — الدخول بالسحابة شغال، بس جلسة اللوحة ممكن تحتاج تغيير كلمة السر من الإعدادات.');
    }
    await succeed(viaSupabase ? 'bootstrap_supabase' : 'bootstrap_env', {
      seeded: seeded.ok,
      authSynced: authSync.ok,
      ...(warnings.length ? { warnings } : {}),
    });
  } catch {
    await audit(method, 'error', {
      attemptedEmail: attemptedEmail || null,
      metadata: { reason: 'server_error' },
    });
    res.status(500).json({
      ok: false,
      stage: 'admin_login',
      code: 'server_error',
      errorCode: 'server_error',
      messageAr: 'حصلت مشكلة على السيرفر أثناء تسجيل دخول الأدمن — حاول تاني.',
    });
  }
}
