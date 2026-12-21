// Sketch Order — admin data gateway client (Stage 1 G).
//
// ALL admin table/RPC/signed-url access goes through
// POST /api/admin/data with the HttpOnly admin cookie
// (adminApiFetch, credentials:'include'). There is NO direct
// Supabase table access from admin surfaces any more: no anon
// reads, no authenticated-JWT PII reads, no fallback when the
// gateway fails — failures surface as { error } (or a thrown
// AdminDataError from adminDataRequest) so callers show them.
//
// Contract (backend worker F):
//   POST /api/admin/data
//   { op:'select'|'insert'|'update'|'delete'|'upsert'|'rpc'|
//        'signed-url'|'storage-list',
//     table, columns, filters:[{col,op,value}],
//     order:[{col,ascending}], limit, offset, head?,
//     values, onConflict, rpc, args, bucket, path, prefix,
//     expiresIn }
//   -> { ok, data, count?, url? }
//   storage-list: { bucket, prefix, limit, offset }
//     -> { ok, data: [{ name, id, metadata, updated_at }] }
//     (folder entries carry id/metadata null, supabase-style).
// 31 tables allowlisted server-side (+ owner_tenant_stores
// select-only); RPCs restore_backup_snapshot /
// admin_update_website_order_status; signed-url + storage-list
// buckets order-receipts / support-attachments / receipts.
// NOT covered by the gateway: Realtime — reported partial /
// polling, never direct anon/authenticated fallbacks (see
// OwnerAdminPage polling).
//
// The builder below mirrors the supabase-js surface the admin
// modules already use (from().select().eq().order().range(),
// insert/update/delete/upsert, single/maybeSingle, count/head)
// so call sites keep their { data, error, count } handling.

import { adminApiFetch } from '../adminSession';

export interface AdminDataErrorShape {
  message: string;
  code?: string;
  status?: number;
}

export interface AdminDataResult<T = any> {
  data: T | null;
  error: AdminDataErrorShape | null;
  count: number | null;
}

export class AdminDataError extends Error {
  readonly code?: string;
  readonly status?: number;
  constructor(shape: AdminDataErrorShape) {
    super(shape.message);
    this.name = 'AdminDataError';
    this.code = shape.code;
    this.status = shape.status;
  }
}

export interface AdminDataRequestBody {
  op:
    | 'select'
    | 'insert'
    | 'update'
    | 'delete'
    | 'upsert'
    | 'rpc'
    | 'signed-url'
    | 'storage-list';
  table?: string;
  columns?: string;
  filters?: Array<{ col: string; op: string; value: unknown }>;
  order?: Array<{ col: string; ascending: boolean }>;
  limit?: number;
  offset?: number;
  head?: boolean;
  values?: unknown;
  onConflict?: string;
  rpc?: string;
  args?: Record<string, unknown>;
  bucket?: string;
  path?: string;
  prefix?: string;
  expiresIn?: number;
  [key: string]: unknown;
}

const GATEWAY_FAIL_AR =
  'بوابة بيانات الأدمن مش متاحة دلوقتي — مفيش قراءة مباشرة بديلة. جرّب تاني.';

/**
 * Raw gateway call. Throws AdminDataError on any failure
 * (network, non-2xx, ok:false) — never falls back to direct
 * Supabase access.
 */
export async function adminDataRequest(
  body: AdminDataRequestBody,
  signal?: AbortSignal,
): Promise<{ data: any; count: number | null; url: string | null }> {
  let res: Response;
  try {
    res = await adminApiFetch('/api/admin/data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
  } catch (err) {
    throw new AdminDataError({
      message:
        err instanceof Error && err.name === 'AbortError'
          ? 'اتلغى الطلب.'
          : GATEWAY_FAIL_AR,
      code: 'admin_data_unreachable',
    });
  }
  const payload = (await res.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!res.ok || !payload || payload.ok === false) {
    const messageAr =
      typeof payload?.messageAr === 'string' && payload.messageAr
        ? payload.messageAr
        : typeof payload?.error === 'string' && payload.error
          ? payload.error
          : GATEWAY_FAIL_AR;
    throw new AdminDataError({
      message: messageAr,
      code:
        typeof payload?.code === 'string'
          ? payload.code
          : typeof payload?.errorCode === 'string'
            ? payload.errorCode
            : 'admin_data_failed',
      status: res.status,
    });
  }
  return {
    data: payload.data ?? null,
    count: typeof payload.count === 'number' ? payload.count : null,
    url: typeof payload.url === 'string' ? payload.url : null,
  };
}

type FilterOp =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'like'
  | 'ilike'
  | 'in'
  | 'is';

/** Thenable supabase-js-shaped query builder over the gateway. */
export class AdminDataQuery implements PromiseLike<AdminDataResult> {
  private op: AdminDataRequestBody['op'] = 'select';
  private columns: string | undefined;
  private filters: Array<{ col: string; op: string; value: unknown }> = [];
  private orders: Array<{ col: string; ascending: boolean }> = [];
  private limitN: number | undefined;
  private offsetN: number | undefined;
  private headOnly = false;
  private values: unknown;
  private onConflict: string | undefined;
  private ignoreDuplicates: boolean | undefined;
  private signal: AbortSignal | undefined;
  private singleMode: 'single' | 'maybe' | null = null;
  private table: string;

  constructor(table: string) {
    this.table = table;
  }

  select(
    columns = '*',
    opts?: { count?: string; head?: boolean },
  ): this {
    // After a mutation, .select() is the returning clause; the
    // op stays insert/update/delete/upsert.
    this.columns = columns;
    if (opts?.head) this.headOnly = true;
    return this;
  }

  insert(values: unknown): this {
    this.op = 'insert';
    this.values = values;
    return this;
  }

  update(values: unknown): this {
    this.op = 'update';
    this.values = values;
    return this;
  }

  delete(): this {
    this.op = 'delete';
    return this;
  }

  upsert(values: unknown, opts?: { onConflict?: string; ignoreDuplicates?: boolean }): this {
    this.op = 'upsert';
    this.values = values;
    this.onConflict = opts?.onConflict;
    this.ignoreDuplicates = opts?.ignoreDuplicates;
    return this;
  }

  private filter(col: string, op: FilterOp, value: unknown): this {
    this.filters.push({ col, op, value });
    return this;
  }
  eq(col: string, value: unknown): this {
    return this.filter(col, 'eq', value);
  }
  neq(col: string, value: unknown): this {
    return this.filter(col, 'neq', value);
  }
  gt(col: string, value: unknown): this {
    return this.filter(col, 'gt', value);
  }
  gte(col: string, value: unknown): this {
    return this.filter(col, 'gte', value);
  }
  lt(col: string, value: unknown): this {
    return this.filter(col, 'lt', value);
  }
  lte(col: string, value: unknown): this {
    return this.filter(col, 'lte', value);
  }
  like(col: string, value: unknown): this {
    return this.filter(col, 'like', value);
  }
  ilike(col: string, value: unknown): this {
    return this.filter(col, 'ilike', value);
  }
  in(col: string, value: unknown[]): this {
    return this.filter(col, 'in', value);
  }
  is(col: string, value: unknown): this {
    return this.filter(col, 'is', value);
  }

  order(col: string, opts?: { ascending?: boolean }): this {
    this.orders.push({ col, ascending: opts?.ascending !== false });
    return this;
  }

  limit(count: number): this {
    this.limitN = count;
    return this;
  }

  range(from: number, to: number): this {
    this.offsetN = from;
    this.limitN = to - from + 1;
    return this;
  }

  abortSignal(signal: AbortSignal): this {
    this.signal = signal;
    return this;
  }

  single(): PromiseLike<AdminDataResult> {
    this.singleMode = 'single';
    return this;
  }

  maybeSingle(): PromiseLike<AdminDataResult> {
    this.singleMode = 'maybe';
    return this;
  }

  then<TResult1 = AdminDataResult, TResult2 = never>(
    onfulfilled?:
      | ((value: AdminDataResult) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  private async execute(): Promise<AdminDataResult> {
    const body: AdminDataRequestBody = {
      op: this.op,
      table: this.table,
      ...(this.columns ? { columns: this.columns } : {}),
      ...(this.filters.length ? { filters: this.filters } : {}),
      ...(this.orders.length ? { order: this.orders } : {}),
      ...(this.limitN !== undefined ? { limit: this.limitN } : {}),
      ...(this.offsetN !== undefined ? { offset: this.offsetN } : {}),
      ...(this.headOnly ? { head: true } : {}),
      ...(this.values !== undefined ? { values: this.values } : {}),
      ...(this.onConflict ? { onConflict: this.onConflict } : {}),
      ...(this.ignoreDuplicates ? { ignoreDuplicates: true } : {}),
    };
    try {
      const { data, count } = await adminDataRequest(body, this.signal);
      if (this.singleMode) {
        const rows = Array.isArray(data) ? data : data == null ? [] : [data];
        if (rows.length === 0) {
          return this.singleMode === 'maybe'
            ? { data: null, error: null, count }
            : {
                data: null,
                error: {
                  message: 'الصف المطلوب مش موجود.',
                  code: 'PGRST116',
                },
                count,
              };
        }
        return { data: rows[0], error: null, count };
      }
      return { data: data ?? null, error: null, count };
    } catch (err) {
      const shape: AdminDataErrorShape =
        err instanceof AdminDataError
          ? { message: err.message, code: err.code, status: err.status }
          : { message: GATEWAY_FAIL_AR, code: 'admin_data_failed' };
      return { data: null, error: shape, count: null };
    }
  }
}

/** One storage-list row (supabase storage list shape). Folder
 *  entries have id === null and metadata === null. */
export interface StorageListEntry {
  name: string;
  id: string | null;
  metadata: Record<string, unknown> | null;
  updated_at: string | null;
}

/**
 * Drop-in admin DB handle: adminDb.from(table)…,
 * adminDb.rpc(name, args), adminDb.signedUrl(bucket, path, secs),
 * adminDb.storageList(bucket, prefix, limit, offset).
 * Every path is the cookie gateway; there is no direct client.
 */
export const adminDb = {
  from(table: string): AdminDataQuery {
    return new AdminDataQuery(table);
  },
  async rpc(
    name: string,
    args: Record<string, unknown> = {},
    signal?: AbortSignal,
  ): Promise<AdminDataResult> {
    try {
      const { data, count } = await adminDataRequest(
        { op: 'rpc', rpc: name, args },
        signal,
      );
      return { data: data ?? null, error: null, count };
    } catch (err) {
      const shape: AdminDataErrorShape =
        err instanceof AdminDataError
          ? { message: err.message, code: err.code, status: err.status }
          : { message: GATEWAY_FAIL_AR, code: 'admin_data_failed' };
      return { data: null, error: shape, count: null };
    }
  },
  /** Signed URL via gateway; shape mirrors supabase storage. */
  async signedUrl(
    bucket: string,
    path: string,
    expiresIn = 3600,
  ): Promise<{
    data: { signedUrl: string } | null;
    error: AdminDataErrorShape | null;
  }> {
    try {
      const { url, data } = await adminDataRequest({
        op: 'signed-url',
        bucket,
        path,
        expiresIn,
      });
      const signedUrl =
        url ??
        (typeof data?.signedUrl === 'string' ? data.signedUrl : null) ??
        (typeof data === 'string' ? data : null);
      if (!signedUrl) {
        return {
          data: null,
          error: { message: GATEWAY_FAIL_AR, code: 'signed_url_missing' },
        };
      }
      return { data: { signedUrl }, error: null };
    } catch (err) {
      const shape: AdminDataErrorShape =
        err instanceof AdminDataError
          ? { message: err.message, code: err.code, status: err.status }
          : { message: GATEWAY_FAIL_AR, code: 'admin_data_failed' };
      return { data: null, error: shape };
    }
  },
  /**
   * Storage list via gateway (backup manifest BFS); shape
   * mirrors supabase storage .list(prefix, { limit, offset }).
   * A non-array payload is an error, never a fake-empty listing.
   */
  async storageList(
    bucket: string,
    prefix = '',
    limit = 1000,
    offset = 0,
    signal?: AbortSignal,
  ): Promise<{
    data: StorageListEntry[] | null;
    error: AdminDataErrorShape | null;
  }> {
    try {
      const { data } = await adminDataRequest(
        { op: 'storage-list', bucket, prefix, limit, offset },
        signal,
      );
      if (!Array.isArray(data)) {
        return {
          data: null,
          error: { message: GATEWAY_FAIL_AR, code: 'storage_list_invalid' },
        };
      }
      const entries: StorageListEntry[] = [];
      for (const row of data as Array<Record<string, unknown>>) {
        if (!row || typeof row.name !== 'string' || !row.name) continue;
        entries.push({
          name: row.name,
          id: typeof row.id === 'string' ? row.id : null,
          metadata:
            row.metadata && typeof row.metadata === 'object'
              ? (row.metadata as Record<string, unknown>)
              : null,
          updated_at:
            typeof row.updated_at === 'string' ? row.updated_at : null,
        });
      }
      return { data: entries, error: null };
    } catch (err) {
      const shape: AdminDataErrorShape =
        err instanceof AdminDataError
          ? { message: err.message, code: err.code, status: err.status }
          : { message: GATEWAY_FAIL_AR, code: 'admin_data_failed' };
      return { data: null, error: shape };
    }
  },
};
