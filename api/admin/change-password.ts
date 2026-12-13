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
import { PLATFORM_ADMIN_EMAIL } from '../../config/admin-auth.ts';
import {
  dbErrorBody,
  envNotConfiguredBody,
  isSameOrigin,
  parseBody,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/server.ts';
import {
  adminAuthFailure,
  logAdminAudit,
  verifyAdminDefensive,
} from '../_lib/admin-guard.ts';
import {
  ADMIN_PASSWORD_MAX_BYTES,
  ADMIN_PASSWORD_MIN_LENGTH,
} from '../_lib/admin-password.ts';
import {
  syncSupabaseAuthAdminUser,
  writeAdminCredentials,
} from '../_lib/admin-credentials.ts';

// Best-effort in-memory throttle (warm-instance burst brake; the
// real gate is the verified admin credential).
const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const attempts = new Map<string, number[]>();

function rateLimited(actorEmail: string): boolean {
  const now = Date.now();
  const recent = (attempts.get(actorEmail) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  recent.push(now);
  attempts.set(actorEmail, recent);
  return recent.length > RATE_LIMIT_MAX;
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
  if (rateLimited(adminEmail)) {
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
