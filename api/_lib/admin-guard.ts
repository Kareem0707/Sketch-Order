// Sketch Order — shared admin guard for the M3 admin endpoints
// (api/admin/change-password.ts, settings.ts, test-email.ts;
// 2026-12-13). Canonical tables only: admin_settings (key/value
// jsonb) and admin_audit_logs — no new tables.
//
// Auth: api/_lib/auth-verify.ts verifyAdminRequest() — HMAC login
// token, Supabase JWT for THE platform admin
// (kelshafie8743@gmail.com only, M3 lock), or the x-admin-session
// shared secret when configured — fail closed either way. If that
// module ever throws, fall back to server.ts verifyAdmin() (the
// same JWT check) rather than failing open or closed on a bug.

import {
  fetchWithTimeout,
  header,
  str,
  supabaseAnonKeyFromEnv,
  supabaseRest,
  supabaseServiceConfig,
  supabaseUrlFromEnv,
  verifyAdmin,
  type ApiRequest,
} from './server.ts';
import { verifyAdminRequest } from './auth-verify.ts';

export function bearerToken(req: ApiRequest): string {
  const auth = header(req, 'authorization');
  return auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
}

/**
 * Verified platform-admin actor for this request
 * (kelshafie8743@gmail.com), or null (no/invalid credentials,
 * non-admin — fail closed either way).
 */
export async function verifyAdminDefensive(req: ApiRequest): Promise<string | null> {
  try {
    const result = await verifyAdminRequest(req);
    if (!result.ok) return null;
    return result.email;
  } catch {
    return verifyAdmin(req);
  }
}

/** 401 when no credential was sent at all; 403 for every other
 *  caller (non-admin email, bad/expired token — M3: /api/admin/*
 *  answers 403 to everyone who is not the platform admin). */
export function adminAuthFailure(req: ApiRequest): { status: number; body: Record<string, unknown> } {
  return bearerToken(req) || header(req, 'x-admin-session').trim()
    ? {
        status: 403,
        body: {
          ok: false,
          errorCode: 'admin_required',
          messageAr: 'الواجهة دي للأدمن بس — سجّل دخول بحساب الأدمن وحاول تاني.',
        },
      }
    : {
        status: 401,
        body: {
          ok: false,
          errorCode: 'admin_session_required',
          messageAr: 'مفيش جلسة أدمن نشطة — سجّل دخول الأدمن الأول وحاول تاني.',
        },
      };
}

// ---------------------------------------------------------------------------
// admin_settings / admin_audit_logs writes. Service role when
// configured; otherwise the caller's own admin session token via
// PostgREST (RLS "admin full access" policies allow exactly the
// one platform admin email) so the endpoints still work before
// SUPABASE_SERVICE_ROLE_KEY lands in Vercel. Never throws.
// ---------------------------------------------------------------------------

export type WriteVia = 'service_role' | 'admin_session' | 'none';

export interface WriteResult {
  ok: boolean;
  via: WriteVia;
  status: number;
  code: string;
}

async function postgrestWrite(
  req: ApiRequest,
  path: string,
  init: RequestInit,
): Promise<WriteResult> {
  const cfg = supabaseServiceConfig();
  if (cfg) {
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
  const url = supabaseUrlFromEnv();
  const token = bearerToken(req);
  const apikey = supabaseAnonKeyFromEnv();
  if (!url || !token || !apikey) return { ok: false, via: 'none', status: 0, code: 'env' };
  try {
    const res = await fetchWithTimeout(
      `${url}/rest/v1/${path}`,
      {
        ...init,
        headers: {
          apikey,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...(init.headers as Record<string, string> | undefined),
        },
      },
      8000,
    );
    let code = '';
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      code = str(data?.code, 40);
    }
    return { ok: res.ok, via: 'admin_session', status: res.status, code };
  } catch {
    return { ok: false, via: 'admin_session', status: 0, code: 'network_timeout' };
  }
}

/** Upsert admin_settings rows by key (canonical key/value table). */
export async function upsertAdminSettings(
  req: ApiRequest,
  rows: { key: string; value: unknown }[],
): Promise<WriteResult> {
  return postgrestWrite(req, 'admin_settings?on_conflict=key', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(rows),
  });
}

/** Read admin_settings values by key. Empty map on any failure. */
export async function readAdminSettings(
  req: ApiRequest,
  keys: string[],
): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>();
  const path = `admin_settings?key=in.(${keys.join(',')})&select=key,value`;
  const cfg = supabaseServiceConfig();
  let rows: unknown = null;
  if (cfg) {
    const result = await supabaseRest(cfg, path, {}, 5000);
    if (result.ok) rows = result.data;
  } else {
    const url = supabaseUrlFromEnv();
    const token = bearerToken(req);
    const apikey = supabaseAnonKeyFromEnv();
    if (url && token && apikey) {
      try {
        const res = await fetchWithTimeout(
          `${url}/rest/v1/${path}`,
          { headers: { apikey, Authorization: `Bearer ${token}` } },
          5000,
        );
        if (res.ok) rows = (await res.json().catch(() => null)) as unknown;
      } catch {
        rows = null;
      }
    }
  }
  if (Array.isArray(rows)) {
    for (const row of rows as { key?: unknown; value?: unknown }[]) {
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
  req: ApiRequest,
  actorEmail: string,
  actionType: string,
  entityType: string,
  entityId: string | null,
  summaryAr: string,
  metadata: Record<string, unknown>,
): Promise<boolean> {
  const result = await postgrestWrite(req, 'admin_audit_logs', {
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
