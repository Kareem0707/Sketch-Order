// Sketch Order — M3 admin password change (2026-12-13).
//   POST /api/admin/change-password { newPassword, confirmPassword }
//        -> 200 { ok, method:'supabase_auth'|'scrypt_fallback',
//                 degraded, targetEmail, hashStored, auditLogged,
//                 messageAr, warnings }
//        -> 400 validation (Arabic) / 401 no session / 403 non-admin
//           or cross-origin / 405 / 429 / 502 both paths failed.
//
// Primary path: Supabase Auth admin API with the service-role key —
// listUsers, match karimo07zsc@gmail.com (the platform owner account
// whose password the panel manages), updateUserById. Fallback /
// companion record: a scrypt hash in admin_settings key
// 'admin_password_hash' (see api/_lib/admin-password.ts), written on
// every change — as the ONLY record when the Auth admin API cannot
// run (no service key, user not found, Auth API error), in which
// case the response is degraded:true and messageAr says plainly
// that the Supabase login password itself did NOT change.
// Every landed change writes an admin_audit_logs row
// (PASSWORD_CHANGED; metadata carries method only — never the
// password or its hash). Cache-Control: no-store on everything.

import {
  fetchWithTimeout,
  isSameOrigin,
  parseBody,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../_lib/server.ts';
import {
  adminAuthFailure,
  logAdminAudit,
  upsertAdminSettings,
  verifyAdminDefensive,
} from '../_lib/admin-guard.ts';
import {
  ADMIN_PASSWORD_HASH_KEY,
  ADMIN_PASSWORD_MAX_BYTES,
  ADMIN_PASSWORD_MIN_LENGTH,
  hashAdminPassword,
} from '../_lib/admin-password.ts';

/** The account whose password this endpoint manages. */
const TARGET_EMAIL = 'karimo07zsc@gmail.com';

// Best-effort in-memory throttle (serverless instances are
// ephemeral, so this only slows bursts on a warm instance — the
// real gate is the verified admin session).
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

interface AuthUpdateResult {
  ok: boolean;
  status: number;
  reason: 'updated' | 'no_service_role' | 'user_not_found' | 'list_failed' | 'update_failed';
}

async function updateSupabaseAuthPassword(
  cfg: SupabaseConfig | null,
  newPassword: string,
): Promise<AuthUpdateResult> {
  if (!cfg) return { ok: false, status: 0, reason: 'no_service_role' };
  const headers = {
    apikey: cfg.serviceKey,
    Authorization: `Bearer ${cfg.serviceKey}`,
    'Content-Type': 'application/json',
  };
  // listUsers (paginated) -> match the owner email exactly.
  let userId = '';
  for (let page = 1; page <= 10 && !userId; page += 1) {
    let res: Response;
    try {
      res = await fetchWithTimeout(
        `${cfg.url}/auth/v1/admin/users?page=${page}&per_page=200`,
        { headers },
        8000,
      );
    } catch {
      return { ok: false, status: 0, reason: 'list_failed' };
    }
    if (!res.ok) return { ok: false, status: res.status, reason: 'list_failed' };
    const data = (await res.json().catch(() => null)) as {
      users?: { id?: unknown; email?: unknown }[];
    } | null;
    const users = Array.isArray(data?.users) ? data.users : [];
    for (const user of users) {
      if (
        typeof user.email === 'string' &&
        user.email.toLowerCase() === TARGET_EMAIL &&
        typeof user.id === 'string'
      ) {
        userId = user.id;
        break;
      }
    }
    if (users.length < 200) break;
  }
  if (!userId) return { ok: false, status: 404, reason: 'user_not_found' };

  // updateUserById
  try {
    const res = await fetchWithTimeout(
      `${cfg.url}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
      { method: 'PUT', headers, body: JSON.stringify({ password: newPassword }) },
      8000,
    );
    return res.ok
      ? { ok: true, status: res.status, reason: 'updated' }
      : { ok: false, status: res.status, reason: 'update_failed' };
  } catch {
    return { ok: false, status: 0, reason: 'update_failed' };
  }
}

const FALLBACK_REASON_AR: Record<AuthUpdateResult['reason'], string> = {
  updated: '',
  no_service_role:
    'مفتاح SUPABASE_SERVICE_ROLE_KEY مش موجود في إعدادات Vercel، فالسيرفر ما يقدرش يغيّر كلمة سر Supabase مباشرة.',
  user_not_found: `حساب ${TARGET_EMAIL} مش موجود في Supabase Auth.`,
  list_failed: 'الاتصال بواجهة Supabase Auth الإدارية فشل أثناء البحث عن الحساب.',
  update_failed: 'Supabase Auth رفض تحديث كلمة السر.',
};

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
      messageAr: 'كلمة السر الجديدة لازم تكون ٨ حروف على الأقل.',
    });
    return;
  }
  if (Buffer.byteLength(newPassword, 'utf8') > ADMIN_PASSWORD_MAX_BYTES) {
    res.status(400).json({
      ok: false,
      errorCode: 'password_too_long',
      messageAr: 'كلمة السر طويلة زيادة — الحد الأقصى ٧٢ بايت (Supabase بيقصّ اللي بعد كده).',
    });
    return;
  }
  if (confirmPassword !== null && confirmPassword !== newPassword) {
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
    const auth = await updateSupabaseAuthPassword(cfg, newPassword);

    // Companion/fallback scrypt hash — always attempted so the
    // admin_settings record never lags the real password.
    const hashWrite = await upsertAdminSettings(req, [
      { key: ADMIN_PASSWORD_HASH_KEY, value: hashAdminPassword(newPassword) },
    ]);

    if (!auth.ok && !hashWrite.ok) {
      res.status(502).json({
        ok: false,
        errorCode: 'password_change_failed',
        authStatus: auth.status,
        authReason: auth.reason,
        messageAr: `تغيير كلمة السر فشل بالكامل — ${FALLBACK_REASON_AR[auth.reason]} وحفظ الهاش الاحتياطي في admin_settings فشل كمان. كلمة السر الحالية زي ما هي.`,
      });
      return;
    }

    const degraded = !auth.ok;
    const warnings: string[] = [];
    if (auth.ok && !hashWrite.ok) {
      warnings.push('كلمة سر Supabase اتغيّرت، بس حفظ الهاش الاحتياطي (admin_password_hash) فشل.');
    }
    const auditLogged = await logAdminAudit(
      req,
      adminEmail,
      'PASSWORD_CHANGED',
      'settings',
      'admin_password',
      degraded
        ? 'تغيير كلمة سر الأدمن (هاش احتياطي بس — Supabase ما اتغيّرش)'
        : 'تغيير كلمة سر حساب الأدمن',
      {
        method: degraded ? 'scrypt_fallback' : 'supabase_auth',
        targetEmail: TARGET_EMAIL,
        hashStored: hashWrite.ok,
        ...(degraded ? { authReason: auth.reason, authStatus: auth.status } : {}),
      },
    );

    res.status(200).json({
      ok: true,
      method: degraded ? 'scrypt_fallback' : 'supabase_auth',
      degraded,
      targetEmail: TARGET_EMAIL,
      hashStored: hashWrite.ok,
      auditLogged,
      warnings,
      messageAr: degraded
        ? `اتحفظت كلمة السر الجديدة كهاش احتياطي في admin_settings، لكن كلمة سر دخول Supabase نفسها ما اتغيّرتش — ${FALLBACK_REASON_AR[auth.reason]} صلّح السبب وغيّرها تاني عشان تسجيل الدخول يبقى بالجديدة.`
        : 'اتغيّرت كلمة سر حساب الأدمن — استخدم الجديدة في تسجيل الدخول الجاي.',
    });
  } catch {
    res.status(502).json({
      ok: false,
      errorCode: 'server_error',
      messageAr: 'حصلت مشكلة على السيرفر أثناء تغيير كلمة السر — حاول تاني.',
    });
  }
}
