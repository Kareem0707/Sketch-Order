// Sketch Order — POST /api/admin/data (Stage 1 worker F,
// 2026-12-21). Tightly whitelisted service-role gateway that
// replaces the admin panel's direct Supabase (anon/authenticated
// PostgREST) access, so the browser never needs table grants.
//
// AUTH: HttpOnly sketch_admin_session cookie ONLY, via
// auth-verify verifyAdminRequest (owner = ADMIN_OWNER_EMAIL env;
// fail closed). Same-origin required. Uniform 401
// { errorCode:'admin_session_required' } for every auth failure;
// the owner address is never returned.
//
// CONTRACT (body -> response):
//   { op:'select'|'insert'|'update'|'delete'|'upsert',
//     table, columns?: string|string[],           // default '*'
//     filters?: [{ col, op:'eq'|'neq'|'in'|'gte'|'lte'|'gt'|
//                        'lt'|'is'|'ilike', value }],
//     order?: { col, ascending?, nullsFirst? } |
//             Array<{ col, ascending?, nullsFirst? }>,
//     limit?, offset?, count?: boolean, head?: boolean,
//     values?: object|object[], onConflict?: string }
//   { op:'rpc', rpc, args?: object }
//   { op:'signed-url', bucket, path, expiresIn? }  // <= 3600
//   { op:'storage-list', bucket, prefix?, limit?, offset?,
//     sortBy?: { column, order } }      // limit <= 1000
//   -> { ok:true, data, count? }        (signed-url: { ok, url };
//      storage-list: data = [{ name, id, updated_at, created_at,
//      last_accessed_at, metadata }], folders have id/metadata
//      null, exactly as the Storage API returns them)
//   -> { ok:false, errorCode, messageAr, dbCode?, dbMessage? }
//
// ALLOWLISTS (discovered from the admin frontend: src/lib/admin,
// src/components/OwnerAdminPage.tsx, src/components/admin,
// src/lib/storePersistence.ts — literal .from()/.rpc() calls plus
// the dynamic BACKUP_RAW_TABLES / ADMIN_TABLES / QueuedMutation
// table sets and the owner_tenant_stores backup view):
//   tables: ADMIN_DATA_TABLES below (31) + owner_tenant_stores
//           (SELECT only — it is a view).
//   rpcs:   restore_backup_snapshot, admin_update_website_order_status
//           (argument names whitelisted per RPC).
//   buckets: order-receipts, support-attachments, receipts.
// Anything else is refused before any DB call.
//
// SAFETY:
//   * Identifiers (table/column/filter/order/onConflict/value
//     keys/RPC arg names) must match /^[a-z_][a-z0-9_]*$/ — no
//     embeds, no JSON-path operators, no raw PostgREST syntax.
//   * Filter values are encodeURIComponent'd scalar-by-scalar;
//     objects are refused, so a value can never inject extra
//     PostgREST parameters or path segments.
//   * limit is capped at 1000 (default 1000); values capped at
//     1000 rows; update/delete REQUIRE at least one filter.
//   * admin_settings security rows (admin_credentials,
//     admin_session_version) are never readable or writable
//     through this gateway: selects redact their value, and
//     mutations touching them are refused. Password/session
//     changes keep their dedicated endpoints.
//   * Mutations (signed-url mints and storage-list reads too)
//     are audit-logged
//     best-effort to admin_audit_logs as admin_data_<op> with
//     the table/bucket as entity and NO values/PII in metadata.
//     Direct inserts into admin_audit_logs skip the self-audit
//     (the insert itself is the audit row).
import {
  fetchWithTimeout,
  isSameOrigin,
  parseBody,
  str,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import { verifyAdminRequest } from '../auth-verify.ts';
import { adminAuthFailure, logAdminAudit } from '../admin-guard.ts';
import { checkStepUpFreshness, stepUpRequiredBody } from '../step-up.ts';
import { sendSecurityAlert } from '../security-alert.ts';

/** Tables the admin frontend actually uses (see header). */
export const ADMIN_DATA_TABLES = [
  'website_orders',
  'tenant_stores',
  'tenant_orders',
  'admin_orders',
  'admin_customers',
  'admin_pricing_plans',
  'admin_promo_codes',
  'promo_coupon_payouts',
  'admin_template_overrides',
  'admin_settings',
  'admin_custom_quotes',
  'plan_upgrade_requests',
  'admin_audit_logs',
  'admin_backups',
  'support_conversations',
  'support_messages',
  'user_profiles',
  'user_state',
  'template_likes_stats',
  'template_like_events',
  'store_products',
  'store_categories',
  'store_orders',
  'inventory_logs',
  'inventory_ledger',
  'store_expenses',
  'store_referrals',
  'merchant_referrals',
  'referral_template_claims',
  'promo_redemptions',
  'api_rate_limits',
  'store_abuse_reports',
] as const;

/** Read-only view the backup collector reads tenant_stores via. */
const SELECT_ONLY_TABLES = new Set(['owner_tenant_stores']);

const TABLE_ALLOWLIST = new Set<string>([
  ...ADMIN_DATA_TABLES,
  ...SELECT_ONLY_TABLES,
]);

/** RPCs the admin frontend calls, with whitelisted arg names. */
const RPC_ALLOWLIST: Record<string, readonly string[]> = {
  restore_backup_snapshot: ['p_snapshot', 'p_allow_partial'],
  admin_update_website_order_status: ['p_order_id', 'p_status', 'p_approved_at'],
};

const BUCKET_ALLOWLIST = new Set([
  'order-receipts',
  'support-attachments',
  'receipts',
]);

/** admin_settings keys that must never cross this gateway. */
const isSecuritySettingKey = (k: string): boolean =>
  SECURITY_SETTING_KEYS.has(k) || k.startsWith('step_up_');
const SECURITY_SETTING_KEYS = new Set([
  'admin_credentials',
  'admin_session_version',
]);

const IDENT_RE = /^[a-z_][a-z0-9_]*$/;
const FILTER_OPS = new Set([
  'eq', 'neq', 'in', 'gte', 'lte', 'gt', 'lt', 'is', 'ilike',
]);
const MAX_LIMIT = 1000;
const MAX_OFFSET = 1_000_000;
const MAX_FILTERS = 20;
const MAX_IN_ITEMS = 500;
const MAX_VALUE_ROWS = 1000;

type Row = Record<string, unknown>;

function fail(
  res: ApiResponse,
  status: number,
  errorCode: string,
  messageAr: string,
  extra: Row = {},
): void {
  res.status(status).json({ ok: false, errorCode, messageAr, ...extra });
}

const validationFail = (res: ApiResponse, messageAr: string): void =>
  fail(res, 400, 'validation', messageAr);

function isRecord(v: unknown): v is Row {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isScalar(v: unknown): v is string | number | boolean {
  return (
    typeof v === 'string' ||
    typeof v === 'boolean' ||
    (typeof v === 'number' && Number.isFinite(v))
  );
}

/** Parse `columns` (string "a,b" or string[]) into a select list. */
function parseColumns(raw: unknown): string[] | null {
  if (raw === undefined || raw === null || raw === '') return ['*'];
  const parts = Array.isArray(raw)
    ? raw.map((c) => str(c, 80))
    : typeof raw === 'string'
      ? raw.split(',').map((c) => c.trim())
      : null;
  if (!parts || parts.length === 0 || parts.length > 200) return null;
  for (const col of parts) {
    if (col !== '*' && !IDENT_RE.test(col)) return null;
  }
  return parts;
}

interface ParsedFilter {
  col: string;
  op: string;
  value: unknown;
}

function parseFilters(raw: unknown): ParsedFilter[] | null {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > MAX_FILTERS) return null;
  const out: ParsedFilter[] = [];
  for (const item of raw) {
    if (!isRecord(item)) return null;
    const col = str(item.col, 80);
    const op = str(item.op, 10).toLowerCase();
    if (!IDENT_RE.test(col) || !FILTER_OPS.has(op)) return null;
    const value = item.value;
    if (op === 'in') {
      if (!Array.isArray(value) || value.length === 0 || value.length > MAX_IN_ITEMS) {
        return null;
      }
      if (!value.every(isScalar)) return null;
    } else if (op === 'is') {
      if (value !== null && value !== true && value !== false) return null;
    } else if (!isScalar(value) && value !== null) {
      return null;
    }
    out.push({ col, op, value });
  }
  return out;
}

/** Encode one filter as a PostgREST query pair (value-escaped). */
function encodeFilter(f: ParsedFilter): string {
  if (f.op === 'in') {
    const items = (f.value as unknown[])
      .map((v) => encodeURIComponent(String(v)))
      .join(',');
    return `${f.col}=in.(${items})`;
  }
  if (f.op === 'is' || f.value === null) {
    const v = f.value === null ? 'null' : String(f.value);
    return `${f.col}=is.${v}`;
  }
  return `${f.col}=${f.op}.${encodeURIComponent(String(f.value))}`;
}

function parseOrder(raw: unknown): string | null {
  if (raw === undefined || raw === null) return '';
  const list = Array.isArray(raw) ? raw : [raw];
  if (list.length === 0 || list.length > 4) return null;
  const parts: string[] = [];
  for (const item of list) {
    if (!isRecord(item)) return null;
    const col = str(item.col, 80);
    if (!IDENT_RE.test(col)) return null;
    const dir = item.ascending === false ? 'desc' : 'asc';
    const nulls =
      item.nullsFirst === true
        ? '.nullsfirst'
        : item.nullsFirst === false
          ? '.nullslast'
          : '';
    parts.push(`${col}.${dir}${nulls}`);
  }
  return parts.join(',');
}

function parseValues(
  raw: unknown,
  singleObjectOnly: boolean,
): Row[] | null {
  const rows = Array.isArray(raw) ? raw : isRecord(raw) ? [raw] : null;
  if (!rows || rows.length === 0 || rows.length > MAX_VALUE_ROWS) return null;
  if (singleObjectOnly && (Array.isArray(raw) || rows.length !== 1)) return null;
  for (const row of rows) {
    if (!isRecord(row) || Object.keys(row).length === 0) return null;
    for (const key of Object.keys(row)) {
      if (!IDENT_RE.test(key)) return null;
    }
  }
  return rows;
}

/**
 * admin_settings guard: mutations may not read/write the security
 * rows. Insert/upsert rows naming a security key are refused;
 * update/delete must be scoped by a key eq/in filter naming only
 * non-security keys (so a broad filter can never sweep them).
 */
function settingsMutationAllowed(
  op: string,
  values: Row[] | null,
  filters: ParsedFilter[],
): boolean {
  if (values) {
    for (const row of values) {
      if (typeof row.key === 'string' && isSecuritySettingKey(row.key)) {
        return false;
      }
    }
  }
  if (op === 'update' || op === 'delete') {
    const keyFilter = filters.find((f) => f.col === 'key' && (f.op === 'eq' || f.op === 'in'));
    if (!keyFilter) return false;
    const keys = Array.isArray(keyFilter.value)
      ? keyFilter.value
      : [keyFilter.value];
    if (keys.some((k) => typeof k !== 'string' || isSecuritySettingKey(k))) {
      return false;
    }
  }
  return true;
}

interface RestOutcome {
  ok: boolean;
  status: number;
  data: unknown;
  count: number | null;
}

/** Service-role PostgREST call; captures Content-Range count. */
async function restCall(
  cfg: SupabaseConfig,
  path: string,
  init: RequestInit,
  ms: number,
): Promise<RestOutcome> {
  try {
    const res = await fetchWithTimeout(
      `${cfg.url}/rest/v1/${path}`,
      {
        ...init,
        headers: {
          apikey: cfg.serviceKey,
          Authorization: `Bearer ${cfg.serviceKey}`,
          'Content-Type': 'application/json',
          ...(init.headers as Record<string, string> | undefined),
        },
      },
      ms,
    );
    const range = res.headers.get('content-range') ?? '';
    const total = range.includes('/') ? range.split('/')[1] : '';
    const count =
      total && total !== '*' && Number.isFinite(Number(total))
        ? Number(total)
        : null;
    const text = await res.text().catch(() => '');
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text) as unknown;
      } catch {
        data = text;
      }
    }
    return { ok: res.ok, status: res.status, data, count };
  } catch {
    return { ok: false, status: 0, data: null, count: null };
  }
}

function dbFail(res: ApiResponse, outcome: RestOutcome): void {
  const err = isRecord(outcome.data) ? outcome.data : {};
  fail(res, 502, 'db_error', 'عملية قاعدة البيانات فشلت — حاول تاني بعد شوية.', {
    // PostgREST code/message only (admin-authenticated caller;
    // the panel classifies missing-table vs permission from the
    // code). details/hint are omitted: they can echo row values.
    dbCode: str(err.code, 40) || `http_${outcome.status}`,
    dbMessage: str(err.message, 300),
  });
}

async function audit(
  req: ApiRequest,
  actorEmail: string,
  op: string,
  entity: string,
  metadata: Row,
): Promise<void> {
  // Best-effort: an audit miss never fails the operation.
  await logAdminAudit(
    req,
    actorEmail,
    `admin_data_${op}`,
    entity,
    null,
    `عملية بيانات أدمن (${op}) على ${entity}`,
    metadata,
  ).catch(() => false);
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (!isSameOrigin(req)) {
    fail(res, 403, 'cross_origin', 'طلب من مصدر غير مسموح.');
    return;
  }
  if ((req.method ?? '').toUpperCase() !== 'POST') {
    fail(res, 405, 'method_not_allowed', 'طريقة الطلب مش مدعومة.');
    return;
  }
  const auth = await verifyAdminRequest(req).catch(() => null);
  if (!auth?.ok) {
    const failure = adminAuthFailure(req);
    res.status(failure.status).json(failure.body);
    return;
  }
  const body = parseBody(req);
  if (!body) {
    validationFail(res, 'بيانات الطلب مش سليمة.');
    return;
  }
  const cfg = supabaseServiceConfig();
  if (!cfg) {
    fail(
      res,
      503,
      'missing_service_role',
      'بوابة بيانات الأدمن مش مهيأة لسه — متغيرات Supabase ناقصة في إعدادات السيرفر.',
    );
    return;
  }

  const op = str(body.op, 20).toLowerCase();

  // ---- signed-url -------------------------------------------------
  if (op === 'signed-url') {
    const bucket = str(body.bucket, 60);
    const path = str(body.path, 1024).replace(/^\/+/, '');
    if (!BUCKET_ALLOWLIST.has(bucket)) {
      fail(res, 403, 'bucket_not_allowed', 'الباكت ده مش مسموح من بوابة الأدمن.');
      return;
    }
    const segments = path.split('/');
    if (
      !path ||
      path.includes('\\') ||
      segments.some((s) => !s || s === '.' || s === '..') ||
      // eslint-disable-next-line no-control-regex
      /[\u0000-\u001F\u007F]/.test(path)
    ) {
      validationFail(res, 'مسار الملف مش سليم.');
      return;
    }
    const rawExpires = Number(body.expiresIn);
    const expiresIn = Number.isFinite(rawExpires)
      ? Math.max(60, Math.min(3600, Math.floor(rawExpires)))
      : 3600;
    try {
      const signRes = await fetchWithTimeout(
        `${cfg.url}/storage/v1/object/sign/${bucket}/${segments.map(encodeURIComponent).join('/')}`,
        {
          method: 'POST',
          headers: {
            apikey: cfg.serviceKey,
            Authorization: `Bearer ${cfg.serviceKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ expiresIn }),
        },
        10_000,
      );
      const data = (await signRes.json().catch(() => null)) as Row | null;
      const signed = data ? str(data.signedURL ?? data.signedUrl, 4000) : '';
      if (!signRes.ok || !signed) {
        fail(res, 502, 'sign_failed', 'فتح الملف فشل — حاول تاني.');
        return;
      }
      const url = signed.startsWith('http')
        ? signed
        : `${cfg.url}/storage/v1${signed.startsWith('/') ? '' : '/'}${signed}`;
      await audit(req, auth.email, op, bucket, { op, bucket, expiresIn });
      res.status(200).json({ ok: true, url, expiresIn });
    } catch {
      fail(res, 502, 'sign_failed', 'فتح الملف فشل — حاول تاني.');
    }
    return;
  }

  // ---- storage-list -----------------------------------------------
  if (op === 'storage-list') {
    const bucket = str(body.bucket, 60);
    if (!BUCKET_ALLOWLIST.has(bucket)) {
      fail(res, 403, 'bucket_not_allowed', 'الباكت ده مش مسموح من بوابة الأدمن.');
      return;
    }
    // prefix: optional folder path inside the bucket. Leading /
    // trailing slashes are stripped; traversal ('..', '.'),
    // empty segments ('//'), backslashes and control chars are
    // refused — the value only ever reaches the Storage API as a
    // JSON field, never as a URL path segment.
    let prefix = '';
    if (body.prefix !== undefined && body.prefix !== null && body.prefix !== '') {
      if (typeof body.prefix !== 'string' || body.prefix.length > 1024) {
        validationFail(res, 'مسار المجلد مش سليم.');
        return;
      }
      prefix = body.prefix.replace(/^\/+|\/+$/g, '');
      const segments = prefix.split('/');
      if (
        !prefix ||
        prefix.includes('\\') ||
        segments.some((seg) => !seg || seg === '.' || seg === '..') ||
        // eslint-disable-next-line no-control-regex
        /[\u0000-\u001F\u007F]/.test(prefix)
      ) {
        validationFail(res, 'مسار المجلد مش سليم.');
        return;
      }
    }
    const rawLimit = Number(body.limit);
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(MAX_LIMIT, Math.floor(rawLimit)))
      : MAX_LIMIT;
    const rawOffset = Number(body.offset);
    const offset = Number.isFinite(rawOffset)
      ? Math.max(0, Math.min(MAX_OFFSET, Math.floor(rawOffset)))
      : 0;
    let sortBy: { column: string; order: string } = {
      column: 'name',
      order: 'asc',
    };
    if (body.sortBy !== undefined && body.sortBy !== null) {
      const rawSort = isRecord(body.sortBy) ? body.sortBy : null;
      const column = rawSort ? str(rawSort.column, 40) : '';
      const order = rawSort ? str(rawSort.order, 10).toLowerCase() : '';
      if (
        !['name', 'created_at', 'updated_at', 'last_accessed_at'].includes(column) ||
        !['asc', 'desc'].includes(order)
      ) {
        validationFail(res, 'ترتيب القائمة مش سليم.');
        return;
      }
      sortBy = { column, order };
    }
    try {
      const listRes = await fetchWithTimeout(
        `${cfg.url}/storage/v1/object/list/${bucket}`,
        {
          method: 'POST',
          headers: {
            apikey: cfg.serviceKey,
            Authorization: `Bearer ${cfg.serviceKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ prefix, limit, offset, sortBy }),
        },
        15_000,
      );
      const data = (await listRes.json().catch(() => null)) as unknown;
      if (!listRes.ok || !Array.isArray(data)) {
        fail(res, 502, 'storage_list_failed', 'قراءة قائمة الملفات فشلت — حاول تاني.');
        return;
      }
      const entries = data.filter(isRecord).map((entry) => ({
        name: str(entry.name, 1024),
        id: typeof entry.id === 'string' ? entry.id : null,
        updated_at:
          typeof entry.updated_at === 'string' ? entry.updated_at : null,
        created_at:
          typeof entry.created_at === 'string' ? entry.created_at : null,
        last_accessed_at:
          typeof entry.last_accessed_at === 'string'
            ? entry.last_accessed_at
            : null,
        metadata: isRecord(entry.metadata) ? entry.metadata : null,
      }));
      // Audit like signed-url: bucket + paging only, never the
      // prefix (paths can carry customer identifiers).
      await audit(req, auth.email, op, bucket, {
        op,
        bucket,
        limit,
        offset,
        count: entries.length,
      });
      res.status(200).json({ ok: true, data: entries });
    } catch {
      fail(res, 502, 'storage_list_failed', 'قراءة قائمة الملفات فشلت — حاول تاني.');
    }
    return;
  }

  // ---- rpc --------------------------------------------------------
  if (op === 'rpc') {
    const rpc = str(body.rpc, 80);
    const allowedArgs = RPC_ALLOWLIST[rpc];
    if (!allowedArgs) {
      fail(res, 403, 'rpc_not_allowed', 'الدالة دي مش مسموحة من بوابة الأدمن.');
      return;
    }
    const args = body.args === undefined ? {} : body.args;
    if (!isRecord(args)) {
      validationFail(res, 'وسائط الدالة مش سليمة.');
      return;
    }
    for (const key of Object.keys(args)) {
      if (!allowedArgs.includes(key)) {
        validationFail(res, 'وسائط الدالة مش سليمة.');
        return;
      }
    }
    if (rpc === 'restore_backup_snapshot' && !checkStepUpFreshness(auth.claims).ok) {
      await sendSecurityAlert(req, auth.email, 'STEP_UP_REJECTED', 'اترفضت استعادة نسخة احتياطية من غير تسجيل دخول أدمن حديث.', { action: 'BACKUP_RESTORE' });
      res.status(403).json(stepUpRequiredBody('BACKUP_RESTORE'));
      return;
    }
    const outcome = await restCall(
      cfg,
      `rpc/${rpc}`,
      { method: 'POST', body: JSON.stringify(args) },
      25_000,
    );
    if (!outcome.ok) {
      dbFail(res, outcome);
      return;
    }
    await audit(req, auth.email, op, rpc, { op, rpc });
    if (rpc === 'restore_backup_snapshot') {
      await sendSecurityAlert(req, auth.email, 'BACKUP_RESTORE_EXECUTED', 'اتنفذت استعادة نسخة احتياطية من لوحة الأدمن.', { rpc });
    }
    res.status(200).json({ ok: true, data: outcome.data });
    return;
  }

  // ---- table ops --------------------------------------------------
  if (!['select', 'insert', 'update', 'delete', 'upsert'].includes(op)) {
    validationFail(res, 'نوع العملية مش مدعوم.');
    return;
  }
  const table = str(body.table, 80);
  if (!TABLE_ALLOWLIST.has(table)) {
    fail(res, 403, 'table_not_allowed', 'الجدول ده مش مسموح من بوابة الأدمن.');
    return;
  }
  if (op !== 'select' && SELECT_ONLY_TABLES.has(table)) {
    fail(res, 403, 'table_read_only', 'الجدول ده للقراءة بس من بوابة الأدمن.');
    return;
  }
  const columns = parseColumns(body.columns);
  if (!columns) {
    validationFail(res, 'أعمدة الطلب مش سليمة.');
    return;
  }
  const filters = parseFilters(body.filters);
  if (!filters) {
    validationFail(res, 'فلاتر الطلب مش سليمة.');
    return;
  }
  const order = parseOrder(body.order);
  if (order === null) {
    validationFail(res, 'ترتيب الطلب مش سليم.');
    return;
  }
  // Bulk-export guard: order/customer tables page at max 100 rows
  // so one GET cannot dump the database (master rollout).
  const pageCap = ['website_orders','admin_orders','tenant_orders','customers','user_profiles'].includes(table) ? 100 : MAX_LIMIT;
  const rawLimit = Number(body.limit);
  const limit = Number.isFinite(rawLimit)
    ? Math.max(1, Math.min(pageCap, Math.floor(rawLimit)))
    : pageCap;
  const rawOffset = Number(body.offset);
  const offset = Number.isFinite(rawOffset)
    ? Math.max(0, Math.min(MAX_OFFSET, Math.floor(rawOffset)))
    : 0;
  const wantCount = body.count === true;
  const headOnly = op === 'select' && body.head === true;

  let values: Row[] | null = null;
  if (op === 'insert' || op === 'upsert' || op === 'update') {
    values = parseValues(body.values, op === 'update');
    if (!values) {
      validationFail(res, 'قيم العملية مش سليمة أو فاضية.');
      return;
    }
  }
  if ((op === 'update' || op === 'delete') && filters.length === 0) {
    validationFail(res, 'العملية دي لازم تكون مقيدة بفلتر — التعديل/الحذف الشامل مرفوض.');
    return;
  }
  if (
    table === 'admin_settings' &&
    op !== 'select' &&
    !settingsMutationAllowed(op, values, filters)
  ) {
    fail(
      res,
      403,
      'protected_setting',
      'إعدادات الأمان دي مش قابلة للتعديل من بوابة البيانات.',
    );
    return;
  }

  // admin_settings select: always fetch `key` so security rows can
  // be redacted even when the caller asked only for `value`.
  const stripKeyAfter =
    table === 'admin_settings' &&
    op === 'select' &&
    !columns.includes('*') &&
    !columns.includes('key');
  const selectCols = stripKeyAfter ? ['key', ...columns] : columns;

  // Query string is built by hand: identifiers are regex-proven
  // safe to embed, filter values are encodeURIComponent'd in
  // encodeFilter, and nothing client-supplied reaches the path.
  const queryParts: string[] = [`select=${selectCols.join(',')}`];
  for (const f of filters) queryParts.push(encodeFilter(f));
  if (op === 'select') {
    if (order) queryParts.push(`order=${order}`);
    queryParts.push(`limit=${limit}`);
    if (offset > 0) queryParts.push(`offset=${offset}`);
  }
  if (op === 'upsert' && body.onConflict !== undefined) {
    const onConflict = str(body.onConflict, 200);
    const parts = onConflict.split(',').map((c) => c.trim());
    if (!parts.length || parts.some((c) => !IDENT_RE.test(c))) {
      validationFail(res, 'هدف التعارض مش سليم.');
      return;
    }
    queryParts.push(`on_conflict=${parts.join(',')}`);
  }

  const prefer: string[] = [];
  if (op !== 'select') prefer.push('return=representation');
  if (op === 'upsert') prefer.push('resolution=merge-duplicates');
  if (wantCount || headOnly) prefer.push('count=exact');

  const method =
    op === 'select'
      ? headOnly
        ? 'HEAD'
        : 'GET'
      : op === 'update'
        ? 'PATCH'
        : op === 'delete'
          ? 'DELETE'
          : 'POST';
  const outcome = await restCall(
    cfg,
    `${table}?${queryParts.join('&')}`,
    {
      method,
      ...(prefer.length ? { headers: { Prefer: prefer.join(',') } } : {}),
      ...(values
        ? { body: JSON.stringify(op === 'update' ? values[0] : values) }
        : {}),
    },
    15_000,
  );
  if (!outcome.ok) {
    dbFail(res, outcome);
    return;
  }

  let data: unknown = headOnly ? [] : outcome.data;
  if (table === 'admin_settings' && op === 'select' && Array.isArray(data)) {
    data = (data as Row[]).map((row) => {
      if (!isRecord(row)) return row;
      const out = { ...row };
      if (typeof out.key === 'string' && isSecuritySettingKey(out.key)) {
        if ('value' in out) out.value = { redacted: true };
      }
      if (stripKeyAfter) delete out.key;
      return out;
    });
  }

  if (op !== 'select' && table !== 'admin_audit_logs') {
    await audit(req, auth.email, op, table, {
      op,
      table,
      rows: Array.isArray(data) ? data.length : values?.length ?? 0,
      filterCols: filters.map((f) => f.col),
    });
  }

  res.status(200).json({
    ok: true,
    data,
    ...(wantCount || headOnly ? { count: outcome.count } : {}),
  });
}
