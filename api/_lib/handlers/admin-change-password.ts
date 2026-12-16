// Sketch Order — M4 admin password change (2026-12-13).
//   POST /api/admin/change-password { newPassword, confirmPassword }
//        -> 200 { ok, method:'cloud_credentials', degraded,
//                 targetEmail, hashStored, authSynced, authAction,
//                 auditLogged, messageAr, warnings }
//        -> 400 validation (Arabic) / 401 no credential / 403
//           non-admin or cross-origin / 405 / 429 / 500 exact
//           (stage/code/message/details/hint) when the cloud write
//           or its readback fails — mandatory, never fake success.
//
// CLOUD SINGLE SOURCE: the new password is written to
// admin_settings.admin_credentials { email: kelshafie8743@gmail.com,
// password_hash: '<saltHex>:<scryptHex>', updated_at } with upsert
// + READBACK verification. Only after that lands is the Supabase
// Auth user for the same email updated (or created) so the panel
// session uses the same password; Auth sync failure is degraded
// (login still follows the cloud hash). Audit: PASSWORD_CHANGED
// (metadata carries method/target only — never password or hash).
// Caller must be THE platform admin (HMAC login token or Supabase
// JWT for kelshafie8743@gmail.com — M3 lock).
// Cache-Control: no-store on everything.
import { PLATFORM_ADMIN_EMAIL } from '../../../config/admin-auth.ts';
import {
  dbErrorBody,
  env,
  envNotConfiguredBody,
  header,
  isSameOrigin,
  parseBody,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { createHash, timingSafeEqual } from 'node:crypto';
import { bumpAdminSessionVersion } from '../admin-session.ts';
import { checkDurableRateLimit } from '../durable-rate-limit.ts';
import {
  adminAuthFailure,
  logAdminAudit,
  verifyAdminDefensive,
} from '../admin-guard.ts';
import {
  ADMIN_PASSWORD_MAX_BYTES,
  ADMIN_PASSWORD_MIN_LENGTH,
  verifyAdminPasswordHash,
} from '../admin-password.ts';
import {
  readAdminCredentials,
  supabaseAdminPasswordSignIn,
  syncSupabaseAuthAdminUser,
  writeAdminCredentials,
} from '../admin-credentials.ts';

// SEC-22/29 (Wave 2): durable cross-instance throttle, checked
// BEFORE the current-password scrypt verify. Trusted IP only
// (x-vercel-forwarded-for); fail-closed when
// DURABLE_RATE_LIMIT_REQUIRED=1 and the RPC is unreachable.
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
  if (newPassword.length < ADMIN_PASSWORD_MIN_LENGTH) {
    res.status(400).json({
      ok: false,
      errorCode: 'password_too_short',
      messageAr: 'كلمة السر الجديدة لازم تكون 8 حروف على الأقل.',
    });
    return;
  }
  if (Buffer.byteLength(newPassword, 'utf8') > ADMIN_PASSWORD_MAX_BYTES) {
    res.status(400).json({
      ok: false,
      errorCode: 'password_too_long',
      messageAr: 'كلمة السر طويلة زيادة — الحد الأقصى 72 بايت (Supabase بيقصّ اللي بعد كده).',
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
  if (currentPassword === newPassword) {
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
  const throttle = await checkDurableRateLimit(
    `admin-change-password:${trustedIp(req)}:${adminEmail}`,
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
      'PASSWORD_CHANGED',
      'settings',
      'admin_credentials',
      degraded
        ? 'تغيير كلمة سر الأدمن في السحابة (مزامنة Supabase Auth فشلت)'
        : 'تغيير كلمة سر حساب الأدمن',
      {
        method: 'cloud_credentials',
        targetEmail: PLATFORM_ADMIN_EMAIL,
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

    res.status(200).json({
      ok: true,
      method: 'cloud_credentials',
      degraded,
      targetEmail: PLATFORM_ADMIN_EMAIL,
      hashStored: true,
      sessionsRevoked: bumped.ok,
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
