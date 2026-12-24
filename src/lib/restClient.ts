// Minimal PostgREST client (Pass B bundle, BUN-01/02): the storefront
// read path (tenantStoreReads) and shopper order reads talk to
// PostgREST directly with fetch instead of downloading
// @supabase/supabase-js (~54KB gz) on every store visit. Only the
// operations those paths use are implemented: select with
// eq/ilike/or/order/range/limit/maybeSingle/single + RPC. Writes,
// auth flows, realtime and storage stay on supabase-js in the
// platform/portal/admin chunks that already load it.
//
// Auth: the session supabase-js persisted (sb-<ref>-auth-token in
// localStorage) is read directly; an expired access token is
// refreshed through the same GoTrue endpoint supabase-js uses and
// persisted back in the same shape, so owner reads keep working
// across token expiry without the client library. Any failure here
// degrades to the anon key — the public sanitized reads still work,
// exactly like an anonymous supabase-js session.

import {
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  isSupabaseConfigured,
} from './supabaseConfig';

export interface RestResult {
  data: unknown;
  error: { code?: string; message?: string; status?: number } | null;
}

interface StoredSession {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  [key: string]: unknown;
}

const sessionStorageKey = (): string | null => {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && /^sb-.+-auth-token$/.test(key)) return key;
    }
  } catch {
    // Private mode: no session.
  }
  return null;
};

const readStoredSession = (): { key: string; session: StoredSession } | null => {
  const key = sessionStorageKey();
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    return parsed && typeof parsed === 'object' ? { key, session: parsed } : null;
  } catch {
    return null;
  }
};

let refreshInFlight: Promise<string | null> | null = null;

async function refreshAccessToken(
  key: string,
  session: StoredSession,
): Promise<string | null> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !session.refresh_token) return null;
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const res = await fetch(
        `${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`,
        {
          method: 'POST',
          headers: {
            apikey: SUPABASE_ANON_KEY,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ refresh_token: session.refresh_token }),
        },
      );
      if (!res.ok) return null;
      const next = (await res.json()) as StoredSession;
      if (!next.access_token) return null;
      try {
        // Persist in the supabase-js shape so its next boot (portal /
        // platform) reads the refreshed session, not the expired one.
        localStorage.setItem(key, JSON.stringify({ ...session, ...next }));
      } catch {
        // Non-persistent is fine for this page load.
      }
      return next.access_token;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

/** Current access token (refreshed if expired), or null when anonymous. */
export async function getRestAccessToken(): Promise<string | null> {
  const stored = readStoredSession();
  if (!stored?.session.access_token) return null;
  const expiresAt = stored.session.expires_at ?? 0;
  // 60s skew, same margin supabase-js uses before auto-refresh.
  if (expiresAt && expiresAt * 1000 > Date.now() + 60_000) {
    return stored.session.access_token;
  }
  if (!expiresAt) return stored.session.access_token;
  return refreshAccessToken(stored.key, stored.session);
}

export async function hasRestSession(): Promise<boolean> {
  return (await getRestAccessToken()) !== null;
}

async function restHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const token = await getRestAccessToken();
  return {
    apikey: SUPABASE_ANON_KEY ?? '',
    Authorization: `Bearer ${token ?? SUPABASE_ANON_KEY ?? ''}`,
    ...extra,
  };
}

const parseError = async (
  res: Response,
): Promise<{ code?: string; message?: string; status?: number }> => {
  try {
    const body = (await res.json()) as { code?: string; message?: string };
    return {
      code: body.code,
      message: body.message ?? res.statusText,
      status: res.status,
    };
  } catch {
    return { code: String(res.status), message: res.statusText, status: res.status };
  }
};

/**
 * Chainable select builder with the exact surface tenantStoreReads
 * callers use (TenantStoreQueryBuilder). Thenable like PostgREST's.
 */
export class RestQuery implements PromiseLike<RestResult> {
  private params = new URLSearchParams();
  private orders: string[] = [];
  private signal: AbortSignal | undefined;
  private singleMode: 'maybe' | 'single' | null = null;

  private source: string;

  constructor(source: string, columns: string) {
    this.source = source;
    this.params.set('select', columns);
  }

  eq(column: string, value: string): this {
    this.params.append(column, `eq.${value}`);
    return this;
  }

  ilike(column: string, pattern: string): this {
    this.params.append(column, `ilike.${pattern}`);
    return this;
  }

  or(filters: string): this {
    this.params.append('or', `(${filters})`);
    return this;
  }

  order(column: string, opts: { ascending: boolean }): this {
    this.orders.push(`${column}.${opts.ascending ? 'asc' : 'desc'}`);
    return this;
  }

  range(from: number, to: number): this {
    this.params.set('offset', String(from));
    this.params.set('limit', String(to - from + 1));
    return this;
  }

  limit(count: number): this {
    this.params.set('limit', String(count));
    return this;
  }

  abortSignal(signal: AbortSignal): this {
    this.signal = signal;
    return this;
  }

  maybeSingle(): PromiseLike<RestResult> {
    this.singleMode = 'maybe';
    return this;
  }

  single(): PromiseLike<RestResult> {
    this.singleMode = 'single';
    return this;
  }

  then<TResult1 = RestResult, TResult2 = never>(
    onfulfilled?: ((value: RestResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  private async execute(): Promise<RestResult> {
    if (!isSupabaseConfigured || !SUPABASE_URL) {
      return {
        data: null,
        error: { code: 'unconfigured', message: 'Supabase not configured' },
      };
    }
    if (this.orders.length > 0) this.params.set('order', this.orders.join(','));
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/${this.source}?${this.params.toString()}`,
        {
          headers: await restHeaders(
            this.singleMode
              ? { Accept: 'application/vnd.pgrst.object+json' }
              : undefined,
          ),
          signal: this.signal,
        },
      );
      if (!res.ok) {
        // maybeSingle on zero rows: PostgREST answers 406 PGRST116;
        // supabase-js maps that to { data: null, error: null }.
        if (this.singleMode === 'maybe' && res.status === 406) {
          return { data: null, error: null };
        }
        return { data: null, error: await parseError(res) };
      }
      const data: unknown = await res.json().catch(() => null);
      return { data: data ?? null, error: null };
    } catch (err) {
      return {
        data: null,
        error: { message: err instanceof Error ? err.message : 'REST read failed' },
      };
    }
  }
}

export function restSelect(source: string, columns: string): RestQuery {
  return new RestQuery(source, columns);
}

export async function restRpc(
  fn: string,
  args: Record<string, unknown>,
  opts?: { timeoutMs?: number },
): Promise<RestResult> {
  if (!isSupabaseConfigured || !SUPABASE_URL) {
    return {
      data: null,
      error: { code: 'unconfigured', message: 'Supabase not configured' },
    };
  }
  // Optional hard timeout: a hung RPC must surface as an honest
  // error (code 'timeout') inside the caller's budget, never as
  // an endless skeleton. No timeout = previous behaviour.
  const controller =
    opts?.timeoutMs && opts.timeoutMs > 0 ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), opts!.timeoutMs)
    : null;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: await restHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(args),
      signal: controller?.signal,
    });
    if (!res.ok) return { data: null, error: await parseError(res) };
    const data: unknown = await res.json().catch(() => null);
    return { data: data ?? null, error: null };
  } catch (err) {
    if (controller?.signal.aborted) {
      return {
        data: null,
        error: { code: 'timeout', message: `RPC ${fn} timed out` },
      };
    }
    return {
      data: null,
      error: { message: err instanceof Error ? err.message : 'RPC failed' },
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Single-table writes for modules on the store/platform first-paint
 * path (templateOverrides): insert / CAS update / upsert / delete with
 * eq filters and optional returning columns, same { data, error }
 * shape and error codes (e.g. 23505) as supabase-js.
 */
export interface RestWriteOptions {
  /** eq filters: column -> value. */
  filters?: Record<string, string>;
  /** Returning columns (Prefer: return=representation + select). */
  select?: string;
  /** Upsert conflict target column. */
  onConflict?: string;
  /** Upsert: keep the existing row on conflict (ignoreDuplicates). */
  ignoreDuplicates?: boolean;
}

async function restWrite(
  method: 'POST' | 'PATCH' | 'DELETE',
  table: string,
  body: Record<string, unknown> | null,
  opts: RestWriteOptions = {},
): Promise<RestResult> {
  if (!isSupabaseConfigured || !SUPABASE_URL) {
    return {
      data: null,
      error: { code: 'unconfigured', message: 'Supabase not configured' },
    };
  }
  const params = new URLSearchParams();
  for (const [column, value] of Object.entries(opts.filters ?? {})) {
    params.append(column, `eq.${value}`);
  }
  if (opts.onConflict) params.set('on_conflict', opts.onConflict);
  if (opts.select) params.set('select', opts.select);
  const prefer = [
    opts.select ? 'return=representation' : 'return=minimal',
    ...(opts.onConflict
      ? [
          opts.ignoreDuplicates
            ? 'resolution=ignore-duplicates'
            : 'resolution=merge-duplicates',
        ]
      : []),
  ].join(',');
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/${table}?${params.toString()}`,
      {
        method,
        headers: await restHeaders({
          'Content-Type': 'application/json',
          Prefer: prefer,
        }),
        body: body === null ? undefined : JSON.stringify(body),
      },
    );
    if (!res.ok) return { data: null, error: await parseError(res) };
    const data: unknown = opts.select
      ? await res.json().catch(() => null)
      : null;
    return { data: data ?? null, error: null };
  } catch (err) {
    return {
      data: null,
      error: { message: err instanceof Error ? err.message : 'REST write failed' },
    };
  }
}

export function restInsert(
  table: string,
  row: Record<string, unknown>,
  opts: RestWriteOptions = {},
): Promise<RestResult> {
  return restWrite('POST', table, row, opts);
}

export function restUpsert(
  table: string,
  row: Record<string, unknown>,
  onConflict: string,
  opts: RestWriteOptions = {},
): Promise<RestResult> {
  return restWrite('POST', table, row, { ...opts, onConflict });
}

export function restUpdate(
  table: string,
  row: Record<string, unknown>,
  opts: RestWriteOptions = {},
): Promise<RestResult> {
  return restWrite('PATCH', table, row, opts);
}

export function restDelete(
  table: string,
  opts: RestWriteOptions = {},
): Promise<RestResult> {
  return restWrite('DELETE', table, null, opts);
}
