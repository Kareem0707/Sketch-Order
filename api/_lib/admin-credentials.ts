// Sketch Order — admin credentials cloud record (M4, 2026-12-13).
//
// Single source: admin_settings key 'admin_credentials' =
// { email, password_hash: '<saltHex>:<scryptHex>', updated_at }.
// All access is service-role PostgREST (the login endpoint has no
// caller session to borrow, and change-password must work with the
// HMAC session token alone). Every write is upsert + READBACK: the
// row must come back with the exact email/hash we wrote, or the
// caller answers 500 with the exact stage/code — never a fake
// "password changed".
//
// The Supabase Auth user for the ADMIN_OWNER_EMAIL owner is kept in sync
// (update, or create with email_confirm when absent) so the admin
// panel's RLS session signs in with the same password. Auth sync
// failure is reported honestly as degraded — the cloud hash above
// remains the login truth either way.
import { adminOwnerEmail } from './admin-owner.ts';
import {
  dbError,
  fetchWithTimeout,
  str,
  supabaseAnonKeyFromEnv,
  supabaseRest,
  type DbError,
  type SupabaseConfig,
} from './server.ts';
import {
  ADMIN_CREDENTIALS_KEY,
  hashAdminPassword,
  parseAdminCredentials,
  type AdminCredentialsRecord,
} from './admin-password.ts';

export type CredentialsRead =
  | { state: 'present'; record: AdminCredentialsRecord }
  | { state: 'absent' }
  | { state: 'corrupt'; detail: string }
  | { state: 'error'; error: DbError };

/** Read the admin_credentials row. Distinguishes absent (bootstrap
 *  allowed) from unreadable/corrupt (fail closed, no fallback). */
export async function readAdminCredentials(
  cfg: SupabaseConfig,
): Promise<CredentialsRead> {
  const res = await supabaseRest(
    cfg,
    `admin_settings?key=eq.${ADMIN_CREDENTIALS_KEY}&select=key,value&limit=1`,
    {},
    8000,
  );
  if (!res.ok) {
    return { state: 'error', error: dbError('admin_credentials_read', res) };
  }
  const rows = Array.isArray(res.data) ? (res.data as Record<string, unknown>[]) : [];
  if (!rows.length) return { state: 'absent' };
  const record = parseAdminCredentials(rows[0]?.value);
  if (!record) {
    return { state: 'corrupt', detail: 'admin_credentials value is not {email,password_hash,updated_at}' };
  }
  if (!adminOwnerEmail() || record.email !== adminOwnerEmail()) {
    return { state: 'corrupt', detail: 'admin_credentials email does not match ADMIN_OWNER_EMAIL' };
  }
  return { state: 'present', record };
}

export type CredentialsWrite =
  | { ok: true; record: AdminCredentialsRecord }
  | { ok: false; stage: 'admin_credentials_upsert' | 'admin_credentials_readback'; error: DbError };

/**
 * Upsert a fresh hash for `password` and READ IT BACK. Mandatory:
 * any upsert failure, readback failure, or hash mismatch is
 * { ok:false, stage, error } with the exact DB error for the 500.
 */
export async function writeAdminCredentials(
  cfg: SupabaseConfig,
  password: string,
): Promise<CredentialsWrite> {
  const record: AdminCredentialsRecord = {
    email: adminOwnerEmail(),
    password_hash: hashAdminPassword(password),
    updated_at: new Date().toISOString(),
  };
  const upsert = await supabaseRest(cfg, 'admin_settings?on_conflict=key', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ key: ADMIN_CREDENTIALS_KEY, value: record }),
  }, 8000);
  if (!upsert.ok) {
    return { ok: false, stage: 'admin_credentials_upsert', error: dbError('admin_credentials_upsert', upsert) };
  }
  const readback = await readAdminCredentials(cfg);
  if (readback.state !== 'present') {
    const error: DbError =
      readback.state === 'error'
        ? readback.error
        : {
            stage: 'admin_credentials_readback',
            code: readback.state === 'absent' ? 'readback_absent' : 'readback_corrupt',
            message:
              readback.state === 'absent'
                ? 'admin_credentials row did not read back after upsert'
                : readback.detail,
            details: '',
            hint: '',
            messageAr: 'حفظ بيانات الأدمن في السحابة ما اتأكدش بالقراءة الراجعة — كلمة السر ما اتغيّرتش بشكل مؤكد، حاول تاني.',
            httpStatus: 500,
            isPermission: false,
          };
    return { ok: false, stage: 'admin_credentials_readback', error };
  }
  if (
    readback.record.email !== record.email ||
    readback.record.password_hash !== record.password_hash
  ) {
    return {
      ok: false,
      stage: 'admin_credentials_readback',
      error: {
        stage: 'admin_credentials_readback',
        code: 'readback_mismatch',
        message: 'admin_credentials readback hash does not match the hash just written',
        details: '',
        hint: '',
        messageAr: 'القراءة الراجعة لبيانات الأدمن مش مطابقة للي اتكتب — تغيير كلمة السر ما اتأكدش، حاول تاني.',
        httpStatus: 500,
        isPermission: false,
      },
    };
  }
  return { ok: true, record: readback.record };
}

export interface AuthSyncResult {
  ok: boolean;
  action: 'updated' | 'created' | 'failed';
  status: number;
  reason: string;
}

/**
 * Update (or create) the Supabase Auth user for the owner email
 * with `password`, via the Auth admin API + service-role key.
 * Never throws; failure is degraded, not fatal (cloud hash rules).
 */
export async function syncSupabaseAuthAdminUser(
  cfg: SupabaseConfig,
  password: string,
): Promise<AuthSyncResult> {
  if (!adminOwnerEmail()) {
    return { ok: false, action: 'failed', status: 0, reason: 'owner_not_configured' };
  }
  const headers = {
    apikey: cfg.serviceKey,
    Authorization: `Bearer ${cfg.serviceKey}`,
    'Content-Type': 'application/json',
  };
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
      return { ok: false, action: 'failed', status: 0, reason: 'list_failed' };
    }
    if (!res.ok) return { ok: false, action: 'failed', status: res.status, reason: 'list_failed' };
    const data = (await res.json().catch(() => null)) as {
      users?: { id?: unknown; email?: unknown }[];
    } | null;
    const users = Array.isArray(data?.users) ? data.users : [];
    for (const user of users) {
      if (
        typeof user.email === 'string' &&
        user.email.trim().toLowerCase() === adminOwnerEmail() &&
        typeof user.id === 'string'
      ) {
        userId = user.id;
        break;
      }
    }
    if (users.length < 200) break;
  }

  try {
    if (userId) {
      const res = await fetchWithTimeout(
        `${cfg.url}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
        { method: 'PUT', headers, body: JSON.stringify({ password }) },
        8000,
      );
      return res.ok
        ? { ok: true, action: 'updated', status: res.status, reason: 'updated' }
        : { ok: false, action: 'failed', status: res.status, reason: 'update_failed' };
    }
    const res = await fetchWithTimeout(`${cfg.url}/auth/v1/admin/users`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        email: adminOwnerEmail(),
        password,
        email_confirm: true,
      }),
    }, 8000);
    return res.ok
      ? { ok: true, action: 'created', status: res.status, reason: 'created' }
      : { ok: false, action: 'failed', status: res.status, reason: 'create_failed' };
  } catch {
    return { ok: false, action: 'failed', status: 0, reason: 'network_timeout' };
  }
}

/**
 * Bootstrap proof (only when NO admin_credentials row exists):
 * password sign-in against Supabase Auth for the admin email.
 * True only when Auth accepts AND the returned user is the admin.
 */
export async function supabaseAdminPasswordSignIn(
  cfg: SupabaseConfig,
  password: string,
): Promise<boolean> {
  const apikey = supabaseAnonKeyFromEnv() || cfg.serviceKey;
  try {
    const res = await fetchWithTimeout(
      `${cfg.url}/auth/v1/token?grant_type=password`,
      {
        method: 'POST',
        headers: { apikey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminOwnerEmail(), password }),
      },
      8000,
    );
    if (!res.ok) return false;
    const data = (await res.json().catch(() => null)) as {
      user?: { email?: unknown };
    } | null;
    return adminOwnerEmail() !== '' && str(data?.user?.email, 200).toLowerCase() === adminOwnerEmail();
  } catch {
    return false;
  }
}
