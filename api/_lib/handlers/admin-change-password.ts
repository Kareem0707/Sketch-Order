// Sketch Order — admin password change (Stage 1 I4, 2026-12-21).
//   POST /api/admin/change-password
//        { currentPassword, newPassword, confirmPassword,
//          turnstileToken }
//        -> 200 { ok, method:'cloud_credentials', degraded,
//                 hashStored, sessionsRevoked, reauthRequired,
//                 authSynced, authAction, auditLogged,
//                 warnings, messageAr } + cleared session cookie
//        -> 400 validation (Arabic) / 401 no cookie session or
//           wrong current password / 403 cross-origin or
//           turnstile_failed / 405 / 429 / 500 / 503 exact
//
// Requirements: live sketch_admin_session cookie (cookie-only
// auth) + current-password re-auth (scrypt) + Turnstile. The
// Turnstile action is 'admin_login' (the existing enforced
// action; a dedicated action is worker A's call — frontend must
// mint the widget token with action admin_login for this form).
// New password policy: >= 16 chars, <= 72 bytes, >= 3 of
// {lower, upper, digit, symbol} (validateAdminPassword).
//
// CLOUD SINGLE SOURCE: the new password is written to
// admin_settings.admin_credentials (scrypt hash, upsert +
// READBACK), the Supabase Auth owner user is synced, then
// session_version is bumped — every admin cookie everywhere
// (including this one) dies and the owner logs in again.
// Audit: ADMIN_PASSWORD_CHANGED (never password/hash/email in
// metadata or response). Cache-Control: no-store.
import {
  dbErrorBody,
  env,
  envNotConfiguredBody,
  isSameOrigin,
  parseBody,
  str,
  supabaseRest,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { createHash, timingSafeEqual } from 'node:crypto';
import {
  adminSessionClearCookieHeaders,
  bumpAdminSessionVersion,
} from '../admin-session.ts';
import { checkDurableRateLimitStrict } from '../durable-rate-limit.ts';
import { trustedClientIp } from '../rate-limit.ts';
import { TURNSTILE_FAILED_AR, verifyTurnstileToken } from '../turnstile.ts';
import {
  adminAuthFailure,
  logAdminAudit,
  verifyAdminDefensive,
} from '../admin-guard.ts';
import {
  validateAdminPassword,
  verifyAdminPasswordHash,
} from '../admin-password.ts';
import { checkPasswordNotBreached } from '../breached-password.ts';
import {
  readAdminCredentials,
  supabaseAdminPasswordSignIn,
  syncSupabaseAuthAdminUser,
  writeAdminCredentials,
} from '../admin-credentials.ts';

// Durable cross-instance throttle, checked BEFORE the
// current-password scrypt verify; strict (fail closed 503 when
// the durable store is unreachable, same as admin login).
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_SEC = 15 * 60;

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
  const newPassword =
    typeof body.newPassword === 'string'
      ? body.newPassword
      : typeof body.password === 'string'
        ? body.password
        : '';
  const confirmPassword =
    typeof body.confirmPassword === 'string'
      ? body.confirmPassword
      : typeof body.confirm_password === 'string'
        ? body.confirm_password
        : null;
  const policy = validateAdminPassword(newPassword);
  if (!policy.ok) {
    res.status(400).json({
      ok: false,
      errorCode: policy.errorCode,
      messageAr: policy.messageAr,
    });
    return;
  }
  // SEC-7/58 (Wave 2): re-authentication — the CURRENT password is
  // required and verified (scrypt + timingSafeEqual) before any
  // change. A stolen session token alone can no longer rotate the
  // password and lock the owner out.
  const currentPassword =
    typeof body.currentPassword === 'string'
      ? body.currentPassword
      : typeof body.current_password === 'string'
        ? body.current_password
        : '';
  if (!currentPassword) {
    res.status(400).json({
      ok: false,
      errorCode: 'current_password_required',
      messageAr: 'اكتب كلمة السر الحالية الأول عشان تأكد التغيير.',
    });
    return;
  }
  if (currentPassword.normalize('NFKC') === newPassword.normalize('NFKC')) {
    res.status(400).json({
      ok: false,
      errorCode: 'password_unchanged',
      messageAr: 'كلمة السر الجديدة زي الحالية — اختار واحدة مختلفة.',
    });
    return;
  }
  if (confirmPassword === null || confirmPassword !== newPassword) {
    res.status(400).json({
      ok: false,
      errorCode: 'password_mismatch',
      messageAr: 'كلمة السر وتأكيدها مش متطابقين — راجعهم وحاول تاني.',
    });
    return;
  }

  const adminEmail = await verifyAdminDefensive(req);
  if (!adminEmail) {
    const failure = adminAuthFailure(req);
    res.status(failure.status).json(failure.body);
    return;
  }
  const strictThrottle = await checkDurableRateLimitStrict(
    `admin-change-password:${trustedClientIp(req)}`,
    RATE_LIMIT_MAX,
    RATE_LIMIT_WINDOW_SEC,
  );
  const throttle = strictThrottle.result;
  if (!strictThrottle.ok) {
    res.status(503).json({
      ok: false,
      errorCode: 'rate_limit_unavailable',
      messageAr: 'خدمة حماية تغيير كلمة السر مش متاحة دلوقتي — حاول تاني بعد شوية.',
    });
    return;
  }
  if (!throttle.allowed) {
    res.setHeader('Retry-After', String(Math.max(1, throttle.retryAfterSec)));
    res.status(429).json({
      ok: false,
      errorCode: 'rate_limited',
      messageAr: 'محاولات تغيير كلمة السر كتير في وقت قصير — استنى شوية وحاول تاني.',
    });
    return;
  }

  // Stage 1 I4: Turnstile (action admin_login — see header)
  // before the current-password scrypt verify.
  const turnstile = await verifyTurnstileToken(req, body, 'admin_login');
  if (!turnstile.ok) {
    res.status(403).json({
      ok: false,
      code: 'turnstile_failed',
      errorCode: 'turnstile_failed',
      messageAr: TURNSTILE_FAILED_AR,
    });
    return;
  }

  try {
    const cfg = supabaseServiceConfig();
    if (!cfg) {
      // The cloud record is the single source — without the service
      // key there is nowhere honest to write it. Exact 500.
      res.status(500).json(envNotConfiguredBody({ stage: 'env' }));
      return;
    }

    // 0) Re-auth: verify the current password against the cloud
    // hash (scrypt + timingSafeEqual). Bootstrap state (no row yet)
    // verifies against Supabase Auth / bootstrap env, exactly like
    // login; corrupt/unreadable rows fail closed.
    const credentials = await readAdminCredentials(cfg);
    if (credentials.state === 'error') {
      res.status(500).json(dbErrorBody(credentials.error, { errorCode: 'credentials_read_failed' }));
      return;
    }
    if (credentials.state === 'corrupt') {
      res.status(500).json({
        ok: false,
        errorCode: 'credentials_corrupt',
        messageAr: 'سجل بيانات الأدمن في السحابة مش سليم — تغيير كلمة السر موقوف لحد ما يتصلّح.',
      });
      return;
    }
    const currentOk =
      credentials.state === 'present'
        ? verifyAdminPasswordHash(currentPassword, credentials.record.password_hash)
        : (await supabaseAdminPasswordSignIn(cfg, currentPassword)) ||
          secretEquals(currentPassword, (env().ADMIN_BOOTSTRAP_PASSWORD || '').trim());
    if (!currentOk) {
      res.status(401).json({
        ok: false,
        errorCode: 'current_password_wrong',
        messageAr: 'كلمة السر الحالية غلط — تغيير كلمة السر ما تمش.',
      });
      return;
    }

    // Breached-password rejection (HIBP k-anonymity + padding),
    // only after session + Turnstile + current-password re-auth:
    // never an unauthenticated oracle. HIBP_FAIL_MODE=strict also
    // rejects when HIBP itself is unreachable.
    const breached = await checkPasswordNotBreached(newPassword);
    if (!breached.ok) {
      res.status(400).json({
        ok: false,
        errorCode:
          breached.reason === 'breached'
            ? 'password_breached'
            : 'password_breach_check_unavailable',
        messageAr:
          breached.reason === 'breached'
            ? 'كلمة السر دي ظهرت في تسريبات بيانات معروفة ومش هينفع تستخدمها — اختار كلمة سر مختلفة تمامًا.'
            : 'خدمة فحص تسريبات كلمات السر مش متاحة دلوقتي — حاول تاني بعد شوية.',
      });
      return;
    }

    // Password history (Part 3): reject reuse of last 5 hashes.
    // Degrades pre-SQL (table absent -> no rows -> allow).
    const hist = await supabaseRest(cfg,
      'password_history?principal_type=eq.admin&principal_id=eq.platform-admin&select=password_hash&order=created_at.desc&limit=5',
      {}, 4000).catch(() => null);
    if (hist?.ok && Array.isArray(hist.data)) {
      for (const row of hist.data as Record<string, unknown>[]) {
        if (verifyAdminPasswordHash(newPassword, str(row.password_hash, 500))) {
          res.status(400).json({ ok: false, errorCode: 'password_reused',
            messageAr: 'كلمة السر دي استخدمتها قبل كده — اختار واحدة جديدة تمامًا.' });
          return;
        }
      }
    }

    // 1) Cloud credentials: upsert + mandatory readback.
    const written = await writeAdminCredentials(cfg, newPassword);
    if (!written.ok) {
      res.status(500).json(
        dbErrorBody(written.error, {
          stage: written.stage,
          errorCode: 'password_change_failed',
        }),
      );
      return;
    }

    // Record new hash in history (best-effort, pre-SQL no-op).
    const after = await readAdminCredentials(cfg).catch(() => null);
    if (after?.state === 'present') {
      await supabaseRest(cfg, 'password_history', {
        method: 'POST', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ principal_type: 'admin', principal_id: 'platform-admin',
          password_hash: after.record.password_hash }),
      }, 4000).catch(() => undefined);
    }

    // 2) Supabase Auth user (same email): update or create.
    const authSync = await syncSupabaseAuthAdminUser(cfg, newPassword);
    const degraded = !authSync.ok;
    const warnings: string[] = [];
    if (degraded) {
      warnings.push(
        `كلمة السر اتحفظت في السحابة (admin_credentials) وهي دي اللي تسجيل الدخول بيتحقق منها، بس مزامنة حساب Supabase Auth فشلت (${authSync.reason}${authSync.status ? ` HTTP ${authSync.status}` : ''}) — غيّرها تاني بعد إصلاح السبب عشان جلسة اللوحة تبقى بنفس كلمة السر.`,
      );
    }

    // 2b) SEC-7/29: revoke every outstanding admin token.
    const bumped = await bumpAdminSessionVersion(cfg);
    if (!bumped.ok) {
      warnings.push('كلمة السر اتغيّرت، بس إلغاء جلسات الأدمن القديمة فشل — اعمل تسجيل خروج يدوياً من كل الأجهزة.');
    }

    // 3) Audit (never carries password/hash).
    const auditLogged = await logAdminAudit(
      req,
      adminEmail,
      'ADMIN_PASSWORD_CHANGED',
      'settings',
      'admin_credentials',
      degraded
        ? 'تغيير كلمة سر الأدمن في السحابة (مزامنة Supabase Auth فشلت)'
        : 'تغيير كلمة سر حساب الأدمن',
      {
        method: 'cloud_credentials',
        hashStored: true,
        sessionsRevoked: bumped.ok,
        authSynced: authSync.ok,
        authAction: authSync.action,
        ...(degraded ? { authReason: authSync.reason, authStatus: authSync.status } : {}),
      },
    );
    if (!auditLogged) {
      warnings.push('كلمة السر اتغيّرت، بس تسجيل العملية في سجل التدقيق (admin_audit_logs) فشل.');
    }

    // session_version bumped: this cookie is dead too — clear it
    // and send the owner back through the gate.
    res.setHeader('Set-Cookie', adminSessionClearCookieHeaders(req));
    res.status(200).json({
      ok: true,
      method: 'cloud_credentials',
      degraded,
      hashStored: true,
      sessionsRevoked: bumped.ok,
      reauthRequired: true,
      authSynced: authSync.ok,
      authAction: authSync.action,
      auditLogged,
      warnings,
      messageAr: degraded
        ? 'اتغيّرت كلمة سر الأدمن في السحابة — استخدم الجديدة في تسجيل الدخول الجاي. (مزامنة Supabase Auth لسه محتاجة إصلاح، شوف التحذير.)'
        : 'اتغيّرت كلمة سر حساب الأدمن — استخدم الجديدة في تسجيل الدخول الجاي.',
    });
  } catch {
    res.status(500).json({
      ok: false,
      stage: 'admin_change_password',
      code: 'server_error',
      message: 'Unexpected failure during admin password change',
      details: '',
      hint: '',
      messageAr: 'حصلت مشكلة على السيرفر أثناء تغيير كلمة السر — حاول تاني.',
    });
  }
}
