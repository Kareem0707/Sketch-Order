// Sketch Order — WAVE 3 (SEC10) durable rate limiting, extended
// Stage 1 (2026-12-21) with count/reset reporting, peek (read
// without counting), reset, and a strict fail-closed variant for
// admin login.
//
// Backend precedence:
//   1. Upstash Redis REST (UPSTASH_REDIS_REST_URL + _TOKEN) when set.
//   2. Postgres RPC check_api_rate_limit(p_key, p_limit,
//      p_window_sec) via the service role (table api_rate_limits).
//   3. In-process fixed-window fallback (per serverless instance).
//      A floor, not the guarantee; `backend` says honestly which
//      layer answered. Public endpoints degrade to it; admin login
//      uses checkDurableRateLimitStrict and fails CLOSED instead.
//
// Keys are SHA-256 hashed before they leave the process, so raw
// IPs / emails / phones / order codes are never stored in Redis or
// Postgres. The plain check never throws.
import { createHash } from 'node:crypto';
import {
  env,
  fetchWithTimeout,
  supabaseRest,
  supabaseServiceConfig,
} from './server.ts';
import { isProductionEnv } from './admin-owner.ts';

export interface RateLimitResult {
  allowed: boolean;
  /** Requests left in the window (best effort; -1 when unknown). */
  remaining: number;
  /** Hits counted in the current window (-1 when unknown). */
  count: number;
  /** Seconds until the window resets (0 when allowed). */
  retryAfterSec: number;
  /** Epoch seconds when the window resets (best effort). */
  resetAtSec: number;
  backend: 'upstash' | 'postgres' | 'memory';
}

const hashKey = (key: string): string =>
  `rl:${createHash('sha256').update(key).digest('hex')}`;

const nowSec = (): number => Math.floor(Date.now() / 1000);

// --- in-process fallback -------------------------------------------------
const memoryWindows = new Map<string, { count: number; resetAt: number }>();

function memoryCheck(key: string, limit: number, windowSec: number): RateLimitResult {
  const now = Date.now();
  // Opportunistic sweep so a long-lived instance cannot grow forever.
  if (memoryWindows.size > 5000) {
    for (const [k, v] of memoryWindows) if (v.resetAt <= now) memoryWindows.delete(k);
  }
  const entry = memoryWindows.get(key);
  if (!entry || entry.resetAt <= now) {
    const resetAt = now + windowSec * 1000;
    memoryWindows.set(key, { count: 1, resetAt });
    return {
      allowed: limit >= 1,
      remaining: Math.max(0, limit - 1),
      count: 1,
      retryAfterSec: limit >= 1 ? 0 : windowSec,
      resetAtSec: Math.ceil(resetAt / 1000),
      backend: 'memory',
    };
  }
  entry.count += 1;
  const allowed = entry.count <= limit;
  return {
    allowed,
    remaining: Math.max(0, limit - entry.count),
    count: entry.count,
    retryAfterSec: allowed ? 0 : Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    resetAtSec: Math.ceil(entry.resetAt / 1000),
    backend: 'memory',
  };
}

function memoryPeek(key: string): { count: number; resetAtSec: number } {
  const entry = memoryWindows.get(key);
  if (!entry || entry.resetAt <= Date.now()) return { count: 0, resetAtSec: 0 };
  return { count: entry.count, resetAtSec: Math.ceil(entry.resetAt / 1000) };
}

// --- Upstash Redis REST ----------------------------------------------------

function upstashConfig(): { url: string; token: string } | null {
  const e = env();
  const url = (e.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
  const token = (e.UPSTASH_REDIS_REST_TOKEN || '').trim();
  return url && token ? { url, token } : null;
}

async function upstashPipeline(
  commands: string[][],
): Promise<{ result?: unknown }[] | null> {
  const cfg = upstashConfig();
  if (!cfg) return null;
  try {
    const res = await fetchWithTimeout(
      `${cfg.url}/pipeline`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(commands),
      },
      3000,
    );
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { result?: unknown }[] | null;
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

async function upstashCheck(
  key: string,
  limit: number,
  windowSec: number,
): Promise<RateLimitResult | null> {
  if (!upstashConfig()) return null;
  const data = await upstashPipeline([
    ['INCR', key],
    ['EXPIRE', key, String(windowSec), 'NX'],
    ['TTL', key],
  ]);
  if (!data) return null;
  const count = Number(data[0]?.result);
  const ttl = Number(data[2]?.result);
  if (!Number.isFinite(count)) return null;
  const allowed = count <= limit;
  const ttlSec = Number.isFinite(ttl) && ttl > 0 ? ttl : windowSec;
  return {
    allowed,
    remaining: Math.max(0, limit - count),
    count,
    retryAfterSec: allowed ? 0 : ttlSec,
    resetAtSec: nowSec() + ttlSec,
    backend: 'upstash',
  };
}

async function upstashPeek(
  key: string,
): Promise<{ count: number; resetAtSec: number } | null> {
  if (!upstashConfig()) return null;
  const data = await upstashPipeline([
    ['GET', key],
    ['TTL', key],
  ]);
  if (!data) return null;
  const count = Number(data[0]?.result ?? 0);
  const ttl = Number(data[1]?.result);
  if (!Number.isFinite(count)) return null;
  return {
    count,
    resetAtSec: count > 0 && Number.isFinite(ttl) && ttl > 0 ? nowSec() + ttl : 0,
  };
}

// --- Postgres RPC ------------------------------------------------------------

async function postgresCheck(
  key: string,
  limit: number,
  windowSec: number,
): Promise<RateLimitResult | null> {
  const cfg = supabaseServiceConfig();
  if (!cfg) return null;
  try {
    const res = await supabaseRest(
      cfg,
      'rpc/check_api_rate_limit',
      {
        method: 'POST',
        body: JSON.stringify({ p_key: key, p_limit: limit, p_window_sec: windowSec }),
      },
      3000,
    );
    if (!res.ok) return null; // RPC not merged yet -> memory floor
    // Accepted shapes: boolean, [boolean], [{allowed,remaining,
    // retry_after_sec}], or {allowed,...} (function returning a row).
    const raw: unknown = Array.isArray(res.data) ? res.data[0] : res.data;
    if (typeof raw === 'boolean') {
      return {
        allowed: raw,
        remaining: -1,
        count: -1,
        retryAfterSec: raw ? 0 : windowSec,
        resetAtSec: nowSec() + windowSec,
        backend: 'postgres',
      };
    }
    if (raw && typeof raw === 'object') {
      const row = raw as Record<string, unknown>;
      const allowed = row.allowed === true;
      const remaining = Number(row.remaining);
      const retry = Number(row.retry_after_sec ?? row.retryAfterSec);
      const retryAfterSec = allowed
        ? 0
        : Number.isFinite(retry) && retry > 0
          ? retry
          : windowSec;
      return {
        allowed,
        remaining: Number.isFinite(remaining) ? remaining : -1,
        count: Number.isFinite(remaining) ? Math.max(0, limit - remaining) : -1,
        retryAfterSec,
        // The RPC reports retry_after only once blocked; while
        // allowed the reset is at most one window out (the window
        // started at or before now), so now+window is the honest
        // upper bound for X-RateLimit-Reset.
        resetAtSec: nowSec() + (allowed ? windowSec : retryAfterSec),
        backend: 'postgres',
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function postgresPeek(
  key: string,
  windowSec: number,
): Promise<{ count: number; resetAtSec: number } | null> {
  const cfg = supabaseServiceConfig();
  if (!cfg) return null;
  try {
    const res = await supabaseRest(
      cfg,
      `api_rate_limits?key=eq.${encodeURIComponent(key)}&select=hit_count,window_start,expires_at&limit=1`,
      {},
      3000,
    );
    if (!res.ok) return null;
    const rows = Array.isArray(res.data) ? (res.data as Record<string, unknown>[]) : [];
    if (!rows.length) return { count: 0, resetAtSec: 0 };
    const row = rows[0] ?? {};
    const windowStartMs = Date.parse(String(row.window_start ?? ''));
    const expiresMs = Date.parse(String(row.expires_at ?? ''));
    const resetMs = Number.isFinite(windowStartMs)
      ? windowStartMs + windowSec * 1000
      : expiresMs;
    if (!Number.isFinite(resetMs) || resetMs <= Date.now()) {
      return { count: 0, resetAtSec: 0 };
    }
    const count = Number(row.hit_count);
    return {
      count: Number.isFinite(count) ? count : 0,
      resetAtSec: Math.ceil(resetMs / 1000),
    };
  } catch {
    return null;
  }
}

// --- public API --------------------------------------------------------------

/**
 * Count one hit against `key` and report whether it is within
 * `limit` per `windowSec`. Callers compose keys as
 * `<bucket>:<identity>` (identity is hashed here, never stored raw).
 * Degrades to the in-memory floor when no durable store answers.
 */
export async function checkDurableRateLimit(
  key: string,
  limit: number,
  windowSec: number,
): Promise<RateLimitResult> {
  const safeLimit = Math.max(1, Math.floor(limit) || 1);
  const safeWindow = Math.max(1, Math.floor(windowSec) || 60);
  const hashed = hashKey(key.slice(0, 300));
  return (
    (await upstashCheck(hashed, safeLimit, safeWindow)) ??
    (await postgresCheck(hashed, safeLimit, safeWindow)) ??
    memoryCheck(hashed, safeLimit, safeWindow)
  );
}

export type StrictRateLimitResult =
  | { ok: true; result: RateLimitResult }
  | { ok: false; result: RateLimitResult };

/**
 * Admin-login variant: the hit MUST land in a durable store
 * (Upstash or Postgres api_rate_limits). When neither answers,
 * ok:false and the caller fails closed (503) instead of trusting
 * per-instance memory. The single escape hatch is local dev:
 * ADMIN_LOGIN_ALLOW_MEMORY_RATE_LIMIT=1 outside production.
 * The hit is still counted in memory on the ok:false path so
 * repeated probes in one instance keep honest headers.
 */
export async function checkDurableRateLimitStrict(
  key: string,
  limit: number,
  windowSec: number,
): Promise<StrictRateLimitResult> {
  const result = await checkDurableRateLimit(key, limit, windowSec);
  if (result.backend !== 'memory') return { ok: true, result };
  const devEscape =
    !isProductionEnv() &&
    (env().ADMIN_LOGIN_ALLOW_MEMORY_RATE_LIMIT || '').trim() === '1';
  return { ok: devEscape, result };
}

export interface RateLimitPeek {
  count: number;
  resetAtSec: number;
  backend: 'upstash' | 'postgres' | 'memory';
}

/**
 * Read a bucket WITHOUT counting a hit (lockout checks, header
 * values on early rejects). Null = no durable store answered and
 * the dev memory escape is off — strict callers fail closed.
 */
export async function peekDurableRateLimit(
  key: string,
  windowSec: number,
): Promise<RateLimitPeek | null> {
  const safeWindow = Math.max(1, Math.floor(windowSec) || 60);
  const hashed = hashKey(key.slice(0, 300));
  const upstash = await upstashPeek(hashed);
  if (upstash) return { ...upstash, backend: 'upstash' };
  const postgres = await postgresPeek(hashed, safeWindow);
  if (postgres) return { ...postgres, backend: 'postgres' };
  const devEscape =
    !isProductionEnv() &&
    (env().ADMIN_LOGIN_ALLOW_MEMORY_RATE_LIMIT || '').trim() === '1';
  if (!devEscape) return null;
  return { ...memoryPeek(hashed), backend: 'memory' };
}

/**
 * Clear a bucket (successful login wipes its IP failure counter).
 * Best-effort across every configured layer; never throws.
 */
export async function resetDurableRateLimit(key: string): Promise<void> {
  const hashed = hashKey(key.slice(0, 300));
  memoryWindows.delete(hashed);
  if (upstashConfig()) {
    await upstashPipeline([['DEL', hashed]]);
  }
  const cfg = supabaseServiceConfig();
  if (cfg) {
    await supabaseRest(
      cfg,
      `api_rate_limits?key=eq.${encodeURIComponent(hashed)}`,
      { method: 'DELETE', headers: { Prefer: 'return=minimal' } },
      3000,
    ).catch(() => null);
  }
}
