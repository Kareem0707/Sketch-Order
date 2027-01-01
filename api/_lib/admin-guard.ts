// Sketch Order — shared admin guard (Stage 1 M5/S2, 2026-12-21).
// Canonical tables only: admin_settings (key/value jsonb) and
// admin_audit_logs — no new tables.
//
// Auth: api/_lib/auth-verify.ts verifyAdminRequest() — the
// HttpOnly sketch_admin_session cookie ONLY (HMAC + 4h expiry +
// live session_version). No header token, no Supabase JWT, no
// Google credential, no shared secret, and no fallback verifier:
// if verification throws, the answer is "not admin" (fail closed).
//
// Writes are service-role PostgREST only. The old fallback that
// borrowed the caller's Supabase JWT for RLS writes is gone with
// the JWT proof itself; without SUPABASE_SERVICE_ROLE_KEY the
// write honestly reports via:'none' and the caller answers 5xx.
import { createHash } from 'node:crypto';
import {
  env,
  header,
  str,
  supabaseRest,
  supabaseServiceConfig,
  type ApiRequest,
} from './server.ts';
import { verifyAdminRequest } from './auth-verify.ts';
import { trustedClientIp } from './rate-limit.ts';

/**
 * Verified platform-admin actor for this request (the
 * ADMIN_OWNER_EMAIL owner, server-side use only), or null.
 */
export async function verifyAdminDefensive(req: ApiRequest): Promise<string | null> {
  try {
    const result = await verifyAdminRequest(req);
    return result.ok ? result.email : null;
  } catch {
    return null;
  }
}

/** Verified admin email + session claims (step-up freshness). */
export async function verifyAdminWithClaims(req: ApiRequest) {
  try {
    const result = await verifyAdminRequest(req);
    return result.ok ? { email: result.email, claims: result.claims } : null;
  } catch {
    return null;
  }
}

/**
 * Uniform admin-auth failure: 401 for every unauthenticated
 * /api/admin/* call (no cookie, bad/expired/revoked cookie, owner
 * env unset). Stage 1 has no "authenticated but not admin" state
 * on these routes — the cookie either proves the owner or it
 * doesn't — so the frontend treats any 401 here as "back to the
 * gate". The body never names the owner email.
 */
export function adminAuthFailure(
  _req?: ApiRequest,
): { status: number; body: Record<string, unknown> } {
  return {
    status: 401,
    body: {
      ok: false,
      errorCode: 'admin_session_required',
      messageAr: 'مفيش جلسة أدمن نشطة — سجّل دخول الأدمن الأول وحاول تاني.',
    },
  };
}

// ---------------------------------------------------------------------------
// admin_settings / admin_audit_logs writes (service role only).
// ---------------------------------------------------------------------------

export type WriteVia = 'service_role' | 'none';

export interface WriteResult {
  ok: boolean;
  via: WriteVia;
  status: number;
  code: string;
}

async function postgrestWrite(
  path: string,
  init: RequestInit,
): Promise<WriteResult> {
  const cfg = supabaseServiceConfig();
  if (!cfg) return { ok: false, via: 'none', status: 0, code: 'env' };
  const result = await supabaseRest(cfg, path, init, 8000);
  const data =
    result.data && typeof result.data === 'object'
      ? (result.data as Record<string, unknown>)
      : {};
  return {
    ok: result.ok,
    via: 'service_role',
    status: result.status,
    code: str(data.code, 40),
  };
}

/** Upsert admin_settings rows by key (canonical key/value table). */
export async function upsertAdminSettings(
  _req: ApiRequest,
  rows: { key: string; value: unknown }[],
): Promise<WriteResult> {
  return postgrestWrite('admin_settings?on_conflict=key', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(rows),
  });
}

/** Read admin_settings values by key. Empty map on any failure. */
export async function readAdminSettings(
  _req: ApiRequest,
  keys: string[],
): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>();
  const cfg = supabaseServiceConfig();
  if (!cfg) return out;
  const path = `admin_settings?key=in.(${keys.join(',')})&select=key,value`;
  const result = await supabaseRest(cfg, path, {}, 5000);
  if (result.ok && Array.isArray(result.data)) {
    for (const row of result.data as { key?: unknown; value?: unknown }[]) {
      if (typeof row?.key === 'string') out.set(row.key, row.value);
    }
  }
  return out;
}

/**
 * Best-effort admin_audit_logs insert (canonical audit table).
 * Returns whether the row landed; callers surface auditLogged
 * honestly and never fail the main operation on an audit miss.
 * Metadata must never carry secrets (no passwords/hashes/keys).
 */
export async function logAdminAudit(
  _req: ApiRequest,
  actorEmail: string,
  actionType: string,
  entityType: string,
  entityId: string | null,
  summaryAr: string,
  metadata: Record<string, unknown>,
): Promise<boolean> {
  const result = await postgrestWrite('admin_audit_logs', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      actor_email: actorEmail,
      action_type: actionType,
      entity_type: entityType,
      entity_id: entityId,
      summary_ar: summaryAr,
      metadata,
    }),
  });
  return result.ok;
}

// ---------------------------------------------------------------------------
// Login-attempt audit (Stage 1 S2b): EVERY POST /api/admin/login
// attempt — success, bad credentials, Turnstile failure, rate
// limit, lockout, malformed, cross-origin, server error — lands
// one row with hashed_ip / user_agent / method / outcome.
// ---------------------------------------------------------------------------

export type AdminLoginMethod = 'google' | 'password';
export type AdminLoginOutcome =
  | 'success'
  | 'invalid_credentials'
  | 'turnstile_failed'
  | 'rate_limited'
  | 'locked_out'
  | 'rejected'
  | 'error';

/**
 * Salted SHA-256 of the caller IP (hex). Salt precedence:
 * ADMIN_AUDIT_IP_SALT, else the existing ADMIN_SESSION_SECRET /
 * ADMIN_API_SECRET, else a fixed domain string (still hashed,
 * but rainbow-tableable over the IPv4 space — set
 * ADMIN_AUDIT_IP_SALT in Vercel; rotating it re-keys future rows).
 */
export function hashAuditIp(ip: string): string {
  const e = env();
  const salt =
    (e.ADMIN_AUDIT_IP_SALT || '').trim() ||
    (e.ADMIN_SESSION_SECRET || '').trim() ||
    (e.ADMIN_API_SECRET || '').trim() ||
    'sketch-order-admin-audit';
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex');
}

/** Salted hash for correlating an attempted email without storing it. */
export function hashAuditEmail(email: string): string {
  const e = env();
  const salt =
    (e.ADMIN_AUDIT_IP_SALT || '').trim() ||
    (e.ADMIN_SESSION_SECRET || '').trim() ||
    (e.ADMIN_API_SECRET || '').trim() ||
    'sketch-order-admin-audit';
  return createHash('sha256')
    .update(`${salt}:email:${email.trim().toLowerCase()}`)
    .digest('hex');
}

export interface AdminLoginAuditInput {
  method: AdminLoginMethod | null;
  outcome: AdminLoginOutcome;
  /** Owner email when the attempt is the owner's / succeeded; else null. */
  actorEmail?: string | null;
  /** Attempted email (hashed into metadata, never stored raw). */
  attemptedEmail?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Insert one login-attempt audit row. Pre/post-migration safe:
 * the Stage 1 columns (hashed_ip, user_agent, method, outcome)
 * are written as real columns AND mirrored into metadata; if
 * PostgREST rejects the insert for a schema reason (columns not
 * migrated yet: PGRST204 / 42703 / "column … does not exist"),
 * retry once with canonical columns only so the attempt is still
 * recorded. created_at is the table default. Never throws;
 * returns whether a row landed.
 */
export async function logAdminLoginAudit(
  req: ApiRequest,
  input: AdminLoginAuditInput,
): Promise<boolean> {
  const hashedIp = hashAuditIp(trustedClientIp(req));
  const userAgent = header(req, 'user-agent').slice(0, 512);
  const metadata: Record<string, unknown> = {
    hashed_ip: hashedIp,
    user_agent: userAgent,
    method: input.method,
    outcome: input.outcome,
    ...(input.attemptedEmail
      ? { attempted_email_hash: hashAuditEmail(input.attemptedEmail) }
      : {}),
    ...(input.metadata ?? {}),
  };
  const canonical = {
    actor_email: input.actorEmail ?? null,
    action_type: 'ADMIN_LOGIN_ATTEMPT',
    entity_type: 'settings',
    entity_id: 'admin_login',
    summary_ar:
      input.outcome === 'success'
        ? 'تسجيل دخول الأدمن'
        : 'محاولة تسجيل دخول أدمن لم تنجح',
    metadata,
  };
  const withColumns = await postgrestWrite('admin_audit_logs', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      ...canonical,
      hashed_ip: hashedIp,
      user_agent: userAgent,
      method: input.method,
      outcome: input.outcome,
    }),
  });
  if (withColumns.ok) return true;
  const schemaMiss =
    withColumns.code === 'PGRST204' || withColumns.code === '42703';
  if (!schemaMiss) return false;
  const fallback = await postgrestWrite('admin_audit_logs', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify(canonical),
  });
  return fallback.ok;
}
