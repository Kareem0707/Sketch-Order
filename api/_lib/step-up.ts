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

export const stepUpRequiredBody = (action: CriticalAction) => ({
  ok: false,
  errorCode: 'step_up_required',
  code: 'STEP_UP_REQUIRED',
  action,
  preferred_method: 'fresh_admin_login',
  messageAr:
    'الإجراء ده حساس ومحتاج تسجيل دخول أدمن حديث من بوابة الأدمن (كلمة السر أو Google) خلال آخر 30 دقيقة — سجّل خروج ودخول تاني من /secret-admin وحاول تاني.',
});
