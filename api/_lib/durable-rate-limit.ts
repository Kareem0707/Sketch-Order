// Sketch Order — WAVE 3 (SEC10) durable rate limiting.
//
// Backend precedence:
//   1. Upstash Redis REST (UPSTASH_REDIS_REST_URL + _TOKEN) when set.
//   2. Postgres RPC check_api_rate_limit(p_key, p_limit,
//      p_window_sec) via the service role (table api_rate_limits;
//      SQL fragment shipped with Wave 3 — coordinator merges it).
//   3. In-process fixed-window fallback (per serverless instance).
//      This is a floor, not the guarantee: it keeps a single hot
//      instance from being hammered before the SQL/env lands, and
//      it is what local dev uses. `backend` in the result says
//      honestly which layer answered.
//
// Keys are SHA-256 hashed before they leave the process, so raw
// IPs / emails / phones / order codes are never stored in Redis or
// Postgres. Never throws: a limiter outage degrades to the memory
// layer instead of taking public endpoints down with it.
import { createHash } from 'node:crypto';
import {
  env,
  fetchWithTimeout,
  supabaseRest,
  supabaseServiceConfig,
} from './server.ts';

export interface RateLimitResult {
  allowed: boolean;
  /** Requests left in the window (best effort; -1 when unknown). */
  remaining: number;
  /** Seconds until the window resets (0 when allowed). */
  retryAfterSec: number;
  backend: 'upstash' | 'postgres' | 'memory';
}

const hashKey = (key: string): string =>
  `rl:${createHash('sha256').update(key).digest('hex')}`;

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
    memoryWindows.set(key, { count: 1, resetAt: now + windowSec * 1000 });
    return { allowed: limit >= 1, remaining: Math.max(0, limit - 1), retryAfterSec: 0, backend: 'memory' };
  }
  entry.count += 1;
  const allowed = entry.count <= limit;
  return {
    allowed,
    remaining: Math.max(0, limit - entry.count),
    retryAfterSec: allowed ? 0 : Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    backend: 'memory',
  };
}

// --- Upstash Redis REST ----------------------------------------------------
async function upstashCheck(
  key: string,
  limit: number,
  windowSec: number,
): Promise<RateLimitResult | null> {
  const e = env();
  const url = (e.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
  const token = (e.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token) return null;
  try {
    const res = await fetchWithTimeout(
      `${url}/pipeline`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify([
          ['INCR', key],
          ['EXPIRE', key, String(windowSec), 'NX'],
          ['TTL', key],
        ]),
      },
      3000,
    );
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as
      | { result?: unknown }[]
      | null;
    if (!Array.isArray(data)) return null;
    const count = Number(data[0]?.result);
    const ttl = Number(data[2]?.result);
    if (!Number.isFinite(count)) return null;
    const allowed = count <= limit;
    return {
      allowed,
      remaining: Math.max(0, limit - count),
      retryAfterSec: allowed
        ? 0
        : Number.isFinite(ttl) && ttl > 0
          ? ttl
          : windowSec,
      backend: 'upstash',
    };
  } catch {
    return null;
  }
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
        retryAfterSec: raw ? 0 : windowSec,
        backend: 'postgres',
      };
    }
    if (raw && typeof raw === 'object') {
      const row = raw as Record<string, unknown>;
      const allowed = row.allowed === true;
      const remaining = Number(row.remaining);
      const retry = Number(row.retry_after_sec ?? row.retryAfterSec);
      return {
        allowed,
        remaining: Number.isFinite(remaining) ? remaining : -1,
        retryAfterSec: allowed ? 0 : Number.isFinite(retry) && retry > 0 ? retry : windowSec,
        backend: 'postgres',
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Count one hit against `key` and report whether it is within
 * `limit` per `windowSec`. Callers compose keys as
 * `<bucket>:<identity>` (identity is hashed here, never stored raw).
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
