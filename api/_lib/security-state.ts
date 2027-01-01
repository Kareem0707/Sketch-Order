// Degradable security state (Part 2 tailored). Every read treats a
// missing table/column (migration not yet applied by Kareem) as
// "feature absent" and allows the pre-existing flow — zero lockout
// before SQL/env. Once the migration lands, the same code enforces.
import { createHash, createHmac, randomBytes } from 'node:crypto';
import {
  env, str, supabaseRest, supabaseServiceConfig,
  type ApiRequest, type SupabaseConfig,
} from './server.ts';
import { bindingFor, parseUaFamily } from './session-binding.ts';
import { header } from './server.ts';

export const sha256Hex = (v: string): string =>
  createHash('sha256').update(v).digest('hex');

const isSchemaMiss = (status: number, data: unknown): boolean => {
  if (status === 404) return true;
  const code = data && typeof data === 'object'
    ? str((data as Record<string, unknown>).code, 20) : '';
  return ['PGRST204', 'PGRST205', '42703', '42P01'].includes(code);
};

export interface UserSecurityState {
  email: string;
  sessionsValidAfterMs: number;
  locked: boolean;
  payoutHoldUntilMs: number;
}

/** null = table absent/unreadable (degrade) or no row (defaults). */
export async function readUserSecurityState(
  email: string,
): Promise<UserSecurityState | null> {
  const cfg = supabaseServiceConfig();
  const key = email.trim().toLowerCase();
  if (!cfg || !key) return null;
  const res = await supabaseRest(cfg,
    `user_security_state?email=eq.${encodeURIComponent(key)}&select=email,sessions_valid_after,account_security_lock,payout_hold_until&limit=1`,
    {}, 4000);
  if (!res.ok) {
    // Zero-lockout invariant (2027-01-02 regression): a read error
    // (missing grant, transient DB, schema miss) must NEVER lock a
    // merchant out of My Stores / portal. Only an explicit
    // account_security_lock=true row locks. The earlier fail-closed
    // branch turned a missing service_role grant on the new table
    // into a 401 on /api/user/sync for every signed-in merchant.
    return null;
  }
  const row = Array.isArray(res.data) ? res.data[0] as Record<string, unknown> | undefined : undefined;
  if (!row) return { email: key, sessionsValidAfterMs: 0, locked: false, payoutHoldUntilMs: 0 };
  return {
    email: key,
    sessionsValidAfterMs: Date.parse(str(row.sessions_valid_after, 60)) || 0,
    locked: row.account_security_lock === true,
    payoutHoldUntilMs: Date.parse(str(row.payout_hold_until, 60)) || 0,
  };
}

export async function upsertUserSecurityState(
  email: string,
  patch: Record<string, unknown>,
): Promise<boolean> {
  const cfg = supabaseServiceConfig();
  const key = email.trim().toLowerCase();
  if (!cfg || !key) return false;
  const res = await supabaseRest(cfg, 'user_security_state?on_conflict=email', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ email: key, ...patch, updated_at: new Date().toISOString() }),
  }, 5000);
  return res.ok;
}

/** Merchant verdict: 'ok' | 'locked'(423) | 'revoked'(401). */
export function merchantStateVerdict(
  state: UserSecurityState | null,
  tokenIatSec: number | undefined,
): 'ok' | 'locked' | 'revoked' {
  if (!state) return 'ok';
  if (state.locked) return 'locked';
  if (state.sessionsValidAfterMs > 0 && tokenIatSec !== undefined &&
      tokenIatSec * 1000 < state.sessionsValidAfterMs) return 'revoked';
  return 'ok';
}

// --- Partner session_version (column on admin_promo_codes) --------
// Pre-SQL: column absent -> version 1 for everyone, legacy cookies
// (no sv claim) accepted. Post-SQL: live compare on dashboard use.
export async function readPartnerSessionVersion(
  cfg: SupabaseConfig, email: string,
): Promise<number | null> {
  const res = await supabaseRest(cfg,
    `admin_promo_codes?partner_email=ilike.${encodeURIComponent(email.replace(/([%_\\])/g, '\\$1'))}&select=session_version&limit=50`,
    {}, 4000);
  if (!res.ok) return isSchemaMiss(res.status, res.data) ? null : -1; // transient: mismatch = reject
  const rows = Array.isArray(res.data) ? res.data as Record<string, unknown>[] : [];
  const versions = rows.map((r) => Number(r.session_version)).filter(Number.isFinite);
  return versions.length ? Math.max(...versions) : 1;
}

/** Bump every coupon row of the partner (best-effort, pre-SQL no-op). */
export async function bumpPartnerSessionVersion(
  cfg: SupabaseConfig, email: string,
): Promise<boolean> {
  const current = await readPartnerSessionVersion(cfg, email);
  if (current === null) return false;
  const res = await supabaseRest(cfg,
    `admin_promo_codes?partner_email=ilike.${encodeURIComponent(email.replace(/([%_\\])/g, '\\$1'))}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ session_version: current + 1 }),
    }, 5000);
  return res.ok;
}

// --- Audit (security_audit_logs; absent table = silent no-op) -----
export async function logSecurityEvent(
  event: string,
  principalType: string,
  principalId: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  const cfg = supabaseServiceConfig();
  if (!cfg) return;
  await supabaseRest(cfg, 'security_audit_logs', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      event, principal_type: principalType,
      principal_id_hash: sha256Hex(principalId.trim().toLowerCase()),
      metadata,
    }),
  }, 4000).catch(() => undefined);
}

// --- Known devices -------------------------------------------------
export type DeviceVerdict = 'known' | 'new' | 'absent';
export async function noteKnownDevice(
  req: ApiRequest, principalType: string, principalId: string,
): Promise<DeviceVerdict> {
  const cfg = supabaseServiceConfig();
  if (!cfg) return 'absent';
  const e = env();
  const pepper = (e.DEVICE_PEPPER || e.ADMIN_SESSION_SECRET || '').trim();
  if (!pepper) return 'absent';
  const uaFamily = parseUaFamily(header(req, 'user-agent'));
  const { cc } = bindingFor(req);
  const deviceKeyHash = createHmac('sha256', pepper)
    .update(`${principalType}:${principalId.trim().toLowerCase()}:${uaFamily}:${cc}`)
    .digest('hex');
  const existing = await supabaseRest(cfg,
    `user_known_devices?principal_type=eq.${principalType}&principal_id=eq.${encodeURIComponent(principalId.trim().toLowerCase())}&device_key_hash=eq.${deviceKeyHash}&select=id&limit=1`,
    {}, 4000);
  if (!existing.ok) return 'absent';
  if (Array.isArray(existing.data) && existing.data.length) {
    const id = str((existing.data[0] as Record<string, unknown>).id, 60);
    if (id) {
      await supabaseRest(cfg, `user_known_devices?id=eq.${id}`, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ last_seen_at: new Date().toISOString() }),
      }, 4000).catch(() => undefined);
    }
    return 'known';
  }
  const insert = await supabaseRest(cfg, 'user_known_devices', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      principal_type: principalType,
      principal_id: principalId.trim().toLowerCase(),
      device_key_hash: deviceKeyHash,
      ua_family: uaFamily, country_code: cc || null,
    }),
  }, 4000);
  return insert.ok ? 'new' : 'absent';
}

// --- Emergency freeze tokens ---------------------------------------
const freezePepper = (): string => {
  const e = env();
  return (e.FREEZE_TOKEN_PEPPER || e.STEP_UP_PEPPER || e.ADMIN_SESSION_SECRET || '').trim();
};
export const freezeTokenHash = (raw: string): string =>
  createHmac('sha256', freezePepper() || 'unconfigured').update(raw).digest('hex');

/** Mint + store hashed freeze token; null pre-SQL/no pepper. */
export async function mintFreezeToken(
  principalType: string, principalId: string, triggerEvent: string,
): Promise<string | null> {
  const cfg = supabaseServiceConfig();
  if (!cfg || !freezePepper()) return null;
  const raw = randomBytes(32).toString('base64url');
  const res = await supabaseRest(cfg, 'emergency_action_tokens', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      token_hash: freezeTokenHash(raw),
      principal_type: principalType,
      principal_id: principalId.trim().toLowerCase(),
      trigger_event: triggerEvent,
      expires_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    }),
  }, 5000);
  return res.ok ? raw : null;
}

export { isSchemaMiss };
