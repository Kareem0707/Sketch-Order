// Blast-radius step-up (Part 2, 2027-01-02). No TOTP/OTP exists in
// this codebase (Part 1 map), so the honest second factor available
// today is a FRESH explicit admin-gate login: password or Google
// gate within STEP_UP_FRESH_MS. Silent google_sso bridge sessions
// and legacy tokens without auth_method never satisfy step-up —
// a stolen long-lived cookie alone cannot move money or restore.
import { createHash } from 'node:crypto';
import type { AdminSessionClaims } from './admin-session.ts';

export const STEP_UP_FRESH_MS = 30 * 60 * 1000;

export type CriticalAction =
  | 'ADMIN_CHANGE_PASSWORD'
  | 'ADMIN_PARTNER_CREDENTIAL_MUTATION'
  | 'ADMIN_GLOBAL_SETTINGS_MUTATION'
  | 'STORE_CRITICAL_MUTATION'
  | 'PAYOUT_DESTINATION_UPDATE'
  | 'PAYOUT_WITHDRAWAL_REQUEST'
  | 'BULK_DATA_EXPORT'
  | 'TEAM_ADMIN_MUTATION'
  | 'PRIMARY_IDENTITY_CHANGE'
  | 'MFA_SECURITY_CHANGE'
  | 'API_CREDENTIAL_MUTATION'
  | 'BACKUP_RESTORE';

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

export const payloadHash = (action: CriticalAction, payload: unknown): string =>
  createHash('sha256').update(`${action}:${canonicalJson(payload)}`).digest('hex');

export type StepUpVerdict =
  | { ok: true }
  | { ok: false; reason: 'sso_session' | 'stale_session' | 'future_session' };

export function checkStepUpFreshness(
  claims: AdminSessionClaims,
  now: number = Date.now(),
): StepUpVerdict {
  if (claims.auth_method !== 'password' && claims.auth_method !== 'google_gate') {
    return { ok: false, reason: 'sso_session' };
  }
  const ageMs = now - claims.iat * 1000;
  if (ageMs < -60_000) return { ok: false, reason: 'future_session' };
  if (ageMs > STEP_UP_FRESH_MS) return { ok: false, reason: 'stale_session' };
  return { ok: true };
}

export const stepUpRequiredBody = (action: CriticalAction, payload?: unknown) => ({
  ...(payload !== undefined ? { payload_hash: payloadHash(action, payload) } : {}),
  ok: false,
  errorCode: 'step_up_required',
  code: 'STEP_UP_REQUIRED',
  action,
  preferred_method: 'email_otp',
  method: 'email_otp',
  messageAr:
    'الإجراء ده حساس ومحتاج تسجيل دخول أدمن حديث من بوابة الأدمن (كلمة السر أو Google) خلال آخر 30 دقيقة — سجّل خروج ودخول تاني من /secret-admin وحاول تاني.',
});

// --- Email-OTP step-up (atomic, degradable pre-SQL) ---------------
// Challenge/token rows live in step_up_challenges/step_up_tokens.
// Until Kareem applies the migration + STEP_UP_PEPPER, endpoints
// answer 503 step_up_unavailable and the freshness gate above stays
// the enforced control — never a fake OTP.
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { env, str, supabaseRest, supabaseServiceConfig } from './server.ts';

export const CRITICAL_ACTIONS: readonly CriticalAction[] = [
  'ADMIN_CHANGE_PASSWORD', 'ADMIN_PARTNER_CREDENTIAL_MUTATION',
  'ADMIN_GLOBAL_SETTINGS_MUTATION', 'STORE_CRITICAL_MUTATION',
  'PAYOUT_DESTINATION_UPDATE', 'PAYOUT_WITHDRAWAL_REQUEST',
  'BULK_DATA_EXPORT', 'TEAM_ADMIN_MUTATION',
  'PRIMARY_IDENTITY_CHANGE', 'MFA_SECURITY_CHANGE',
  'API_CREDENTIAL_MUTATION', 'BACKUP_RESTORE',
];
export const isCriticalAction = (v: string): v is CriticalAction =>
  (CRITICAL_ACTIONS as readonly string[]).includes(v);

const stepUpPepper = (): string => (env().STEP_UP_PEPPER || '').trim();
export const stepUpConfigured = (): boolean => stepUpPepper().length >= 16;
export const generateOtpCode = (): string =>
  String(randomInt(100000, 1000000));
export const otpHash = (principalId: string, challengeId: string, code: string): string =>
  createHmac('sha256', stepUpPepper() || 'unconfigured')
    .update(`${principalId}:${challengeId}:${code}`).digest('hex');
export const stepUpTokenHash = (raw: string): string =>
  createHmac('sha256', stepUpPepper() || 'unconfigured').update(raw).digest('hex');
export const newStepUpToken = (): string => randomBytes(32).toString('base64url');

export function constantTimeHexEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8'); const bb = Buffer.from(b, 'utf8');
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/**
 * Atomically consume a step-up token bound to principal+session+
 * action+payload. Conditional PATCH ... consumed_at IS NULL is the
 * atomic transition (PostgREST single UPDATE); 0 rows = reject.
 * Returns 'ok' | 'rejected' | 'absent' (pre-SQL/no pepper).
 */
export async function consumeStepUpToken(input: {
  rawToken: string; principalType: string; principalId: string;
  sessionBinding: string; action: CriticalAction; payload: unknown;
}): Promise<'ok' | 'rejected' | 'absent'> {
  const cfg = supabaseServiceConfig();
  if (!cfg || !stepUpConfigured()) return 'absent';
  const hash = stepUpTokenHash(input.rawToken);
  const expectedPayload = payloadHash(input.action, input.payload);
  const nowIso = new Date().toISOString();
  const q = [
    `token_hash=eq.${hash}`,
    `principal_type=eq.${encodeURIComponent(input.principalType)}`,
    `principal_id=eq.${encodeURIComponent(input.principalId)}`,
    `session_binding=eq.${encodeURIComponent(input.sessionBinding)}`,
    `action=eq.${input.action}`,
    `payload_hash=eq.${expectedPayload}`,
    'consumed_at=is.null',
    `expires_at=gt.${encodeURIComponent(nowIso)}`,
  ].join('&');
  const res = await supabaseRest(cfg, `step_up_tokens?${q}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ consumed_at: nowIso }),
  }, 5000);
  if (res.ok && Array.isArray(res.data) && res.data.length === 1) return 'ok';
  // Fallback token store (admin_settings) when table grants lag live.
  const key = `step_up_token_${hash}`;
  const read = await supabaseRest(cfg,
    `admin_settings?key=eq.${encodeURIComponent(key)}&select=value&limit=1`, {}, 4000);
  const row = read.ok && Array.isArray(read.data)
    ? (read.data[0] as Record<string, unknown> | undefined)?.value as Record<string, unknown> | undefined
    : undefined;
  if (!row || row.consumed_at || row.principal_type !== input.principalType
    || row.principal_id !== input.principalId
    || row.session_binding !== input.sessionBinding
    || row.action !== input.action || row.payload_hash !== expectedPayload
    || Date.parse(str(row.expires_at, 60)) <= Date.now()) return 'rejected';
  const cas = await supabaseRest(cfg,
    `admin_settings?key=eq.${encodeURIComponent(key)}&value=eq.${encodeURIComponent(JSON.stringify(row))}`,
    { method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ value: { ...row, consumed_at: nowIso } }) }, 4000);
  return cas.ok && Array.isArray(cas.data) && cas.data.length === 1 ? 'ok' : 'rejected';
}
