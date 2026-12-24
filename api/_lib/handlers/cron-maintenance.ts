// Sketch Order — scheduled maintenance (Module 4, 2026-12-16).
//   GET|POST /api/cron/maintenance   (vercel.json cron: 0 3 * * *)
// AUTH: Vercel Cron sends `Authorization: Bearer $CRON_SECRET`
// when the env var is set — compared with timingSafeEqual over
// SHA-256 digests (never ===, never length-leaking). The
// platform admin session (the ADMIN_OWNER_EMAIL owner) is the manual
// path from Admin OS → الأمان والصيانة. Nobody else.
//
// dryRun: body { dryRun: true } or ?dryRun=1. Cron GET runs for
// real; an admin GET defaults to dry-run. A real run is audit-
// logged (MAINTENANCE_RUN) with the full summary as metadata.
//
// STEP5-6 (2026-12-24): hard 18s budget for the whole run (jobs
// share one deadline, ~1.5s reserved for audit+response; a job
// that cannot start in budget reports skipped, never overruns),
// missing-table detection covers Postgres 42P01 / PostgREST
// PGRST205 (isSchemaError only knew missing COLUMN), and every
// deletion rechecks its evidence immediately before deleting
// (orphans: fresh reference rescan; row prunes: the DELETE itself
// re-asserts the expiry predicate).
//
// Jobs (each reports ok/skipped/failed — one failure never hides
// the others, and nothing is deleted on incomplete evidence):
//  1. Orphan storage objects >48h in receipts / order-receipts /
//     support-attachments, cap 200 deletions/run. Referenced
//     paths are paginated from every table that can point at an
//     object; if any reference source reads incompletely the
//     deletion is SKIPPED (candidates still reported).
//  2. Expired api_rate_limits rows (prune RPC when present).
//  3. Error-log tables (client_error_logs / error_logs) >30d,
//     when such a table exists (telemetry is log-sink only
//     today, so this normally reports skipped).
//  4. Audit/abuse/suspension summary (read-only).
import { createHash, timingSafeEqual } from 'node:crypto';
import {
  createDeadline,
  env,
  envNotConfiguredBody,
  fetchWithTimeout,
  header,
  isSameOrigin,
  parseBody,
  str,
  supabaseRest,
  supabaseRestAllPages,
  supabaseServiceConfig,
  type ApiRequest,
  type Deadline,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import { logAdminAudit, verifyAdminDefensive } from '../admin-guard.ts';

type Row = Record<string, unknown>;

const ORPHAN_MIN_AGE_MS = 48 * 60 * 60 * 1000;
const ORPHAN_DELETE_CAP = 200;
const ERROR_LOG_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const BUCKETS = ['receipts', 'order-receipts', 'support-attachments'] as const;
/** Whole-run budget; jobs get BUDGET - reserve (audit + response). */
const CRON_BUDGET_MS = 18_000;
const CRON_RESERVE_MS = 1_500;
/** A job/sub-call needs at least this much budget to start. */
const MIN_SLICE_MS = 750;

/** Missing table OR column: 42P01/PGRST205 (table) and
 *  42703/PGRST204 (column). server.ts isSchemaError covers only
 *  the column pair, so a not-yet-applied table (store_orders,
 *  api_rate_limits, error logs…) used to read as an incomplete
 *  scan and block orphan deletion / report failure instead of
 *  'absent'. Message fallback for PostgREST variants. */
function isMissingTableOrColumn(result: {
  data: unknown;
  status: number;
}): boolean {
  const d =
    result.data && typeof result.data === 'object'
      ? (result.data as Record<string, unknown>)
      : {};
  const code = str(d.code, 40);
  if (['42P01', 'PGRST205', '42703', 'PGRST204'].includes(code)) return true;
  const message = str(d.message, 500).toLowerCase();
  return (
    /relation .* does not exist/.test(message) ||
    message.includes('could not find the table') ||
    (message.includes('could not find the') && message.includes('column'))
  );
}

/** Timeout for one sub-call: its own cap, never past the budget. */
const sliceMs = (deadline: Deadline, cap: number): number =>
  Math.max(0, Math.min(cap, deadline.remainingMs()));
type Bucket = (typeof BUCKETS)[number];

function secretMatches(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

function cronAuthorized(req: ApiRequest): boolean {
  const secret = (env().CRON_SECRET || '').trim();
  if (!secret) return false;
  const auth = header(req, 'authorization');
  const bearer = auth.toLowerCase().startsWith('bearer ')
    ? auth.slice(7).trim()
    : '';
  return (
    secretMatches(bearer, secret) ||
    secretMatches(header(req, 'x-cron-secret').trim(), secret)
  );
}

// ---------------------------------------------------------------------------
// Referenced storage paths
// ---------------------------------------------------------------------------

function addRef(refs: Map<Bucket, Set<string>>, bucket: Bucket, raw: string): void {
  const path = raw.trim().replace(/^\/+/, '');
  if (!path || path.startsWith('data:')) return;
  const set = refs.get(bucket);
  if (!set) return;
  set.add(path);
  // Receipt path spellings drifted historically (receipts/<uuid>/…
  // inside the receipts bucket vs the bare <uuid>/…): keep both
  // variants referenced — keeping an extra object is safe,
  // deleting a referenced receipt is not.
  if (bucket === 'receipts') {
    if (path.startsWith('receipts/')) set.add(path.slice('receipts/'.length));
    else set.add(`receipts/${path}`);
  }
}

function classifyReceiptRef(
  refs: Map<Bucket, Set<string>>,
  raw: string,
): void {
  const value = raw.trim();
  if (!value || value.startsWith('data:')) return;
  if (value.startsWith('receipts:')) {
    addRef(refs, 'receipts', value.slice('receipts:'.length));
    return;
  }
  const urlMatch =
    /\/storage\/v1\/object\/(?:public|sign|authenticated)\/(receipts|order-receipts|support-attachments)\/(.+?)(?:\?|$)/.exec(
      value,
    );
  if (urlMatch) {
    let path = urlMatch[2] ?? '';
    try {
      path = decodeURIComponent(path);
    } catch {
      // keep raw path
    }
    addRef(refs, urlMatch[1] as Bucket, path);
    return;
  }
  if (/^https?:\/\//i.test(value)) return; // external URL, not our storage
  if (value.startsWith('receipts/')) addRef(refs, 'receipts', value);
  else addRef(refs, 'order-receipts', value);
}

interface ReferenceScan {
  refs: Map<Bucket, Set<string>>;
  complete: boolean;
  sources: Record<string, string>;
}

async function scanReferences(
  cfg: SupabaseConfig,
  deadline: Deadline,
): Promise<ReferenceScan> {
  const refs = new Map<Bucket, Set<string>>(
    BUCKETS.map((b) => [b, new Set<string>()]),
  );
  const sources: Record<string, string> = {};
  let complete = true;

  const scan = async (
    table: string,
    select: string,
    order: string,
    apply: (row: Row) => void,
  ): Promise<void> => {
    const page = await supabaseRestAllPages(
      cfg,
      `${table}?select=${select}`,
      { order, pageSize: 1000, deadlineMs: sliceMs(deadline, 6000) },
    );
    if (!page.complete) {
      if (isMissingTableOrColumn(page.result)) {
        // Table/column absent => it cannot reference anything.
        sources[table] = 'absent';
        return;
      }
      complete = false;
      sources[table] = `incomplete (${page.rows.length} rows read)`;
    } else {
      sources[table] = `${page.rows.length} rows`;
    }
    for (const row of page.rows) apply(row);
  };

  await scan('website_orders', 'id,receipt_path', 'id.asc', (row) =>
    addRef(refs, 'receipts', str(row.receipt_path, 1000)),
  );
  await scan('admin_orders', 'id,receipt_url', 'id.asc', (row) =>
    classifyReceiptRef(refs, str(row.receipt_url, 2000)),
  );
  await scan('plan_upgrade_requests', 'id,receipt_url', 'id.asc', (row) =>
    classifyReceiptRef(refs, str(row.receipt_url, 2000)),
  );
  await scan('tenant_orders', 'id,payment_receipt_url', 'id.asc', (row) =>
    classifyReceiptRef(refs, str(row.payment_receipt_url, 2000)),
  );
  await scan('store_orders', 'id,payment_receipt_url', 'id.asc', (row) =>
    classifyReceiptRef(refs, str(row.payment_receipt_url, 2000)),
  );
  await scan('support_messages', 'id,attachments', 'id.asc', (row) => {
    const attachments = Array.isArray(row.attachments) ? row.attachments : [];
    for (const item of attachments) {
      if (item && typeof item === 'object') {
        addRef(
          refs,
          'support-attachments',
          str((item as Row).path, 1000),
        );
      }
    }
  });

  return { refs, complete, sources };
}

// ---------------------------------------------------------------------------
// Storage listing (recursive, paginated) + deletion
// ---------------------------------------------------------------------------

interface StorageObject {
  bucket: Bucket;
  path: string;
  createdAtMs: number | null;
}

async function listBucket(
  cfg: SupabaseConfig,
  bucket: Bucket,
  deadlineMs: number,
): Promise<{ objects: StorageObject[]; complete: boolean; error?: string }> {
  const deadline = createDeadline(deadlineMs);
  const objects: StorageObject[] = [];
  const queue: string[] = [''];
  let folders = 0;
  try {
    while (queue.length) {
      if (deadline.expired() || folders > 3000 || objects.length > 10000) {
        return { objects, complete: false, error: 'scan cap reached' };
      }
      const prefix = queue.shift() as string;
      folders += 1;
      for (let offset = 0; ; offset += 100) {
        if (deadline.expired()) {
          return { objects, complete: false, error: 'scan deadline' };
        }
        let res: Response;
        try {
          res = await fetchWithTimeout(
            `${cfg.url}/storage/v1/object/list/${bucket}`,
            {
              method: 'POST',
              headers: {
                apikey: cfg.serviceKey,
                Authorization: `Bearer ${cfg.serviceKey}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                prefix,
                limit: 100,
                offset,
                sortBy: { column: 'name', order: 'asc' },
              }),
            },
            Math.max(250, Math.min(8000, deadline.remainingMs())),
          );
        } catch {
          return { objects, complete: false, error: 'list network error' };
        }
        if (!res.ok) {
          return {
            objects,
            complete: false,
            error: `list http ${res.status}`,
          };
        }
        const items = (await res.json().catch(() => null)) as Row[] | null;
        if (!Array.isArray(items)) {
          return { objects, complete: false, error: 'list malformed' };
        }
        for (const item of items) {
          const name = str(item.name, 500);
          if (!name || name === '.emptyFolderPlaceholder') continue;
          const path = prefix ? `${prefix}/${name}` : name;
          const isFolder = !item.id && !item.metadata;
          if (isFolder) {
            queue.push(path);
          } else {
            const created = Date.parse(
              str(item.created_at, 60) || str(item.updated_at, 60),
            );
            objects.push({
              bucket,
              path,
              createdAtMs: Number.isFinite(created) ? created : null,
            });
          }
        }
        if (items.length < 100) break;
      }
    }
    return { objects, complete: true };
  } finally {
    deadline.dispose();
  }
}

async function deleteObjects(
  cfg: SupabaseConfig,
  bucket: Bucket,
  paths: string[],
  deadline: Deadline,
): Promise<number> {
  let deleted = 0;
  for (let i = 0; i < paths.length; i += 50) {
    if (deadline.remainingMs() < MIN_SLICE_MS) break;
    const batch = paths.slice(i, i + 50);
    try {
      const res = await fetchWithTimeout(
        `${cfg.url}/storage/v1/object/${bucket}`,
        {
          method: 'DELETE',
          headers: {
            apikey: cfg.serviceKey,
            Authorization: `Bearer ${cfg.serviceKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ prefixes: batch }),
        },
        sliceMs(deadline, 8000),
      );
      if (!res.ok) continue;
      const data = (await res.json().catch(() => null)) as unknown;
      deleted += Array.isArray(data) ? data.length : batch.length;
    } catch {
      // Batch failed: counted as not deleted, next run retries.
    }
  }
  return deleted;
}

async function orphanJob(
  cfg: SupabaseConfig,
  dryRun: boolean,
  deadline: Deadline,
): Promise<Record<string, unknown>> {
  const scan = await scanReferences(cfg, deadline);
  const now = Date.now();
  const candidates: StorageObject[] = [];
  const perBucket: Record<string, Record<string, unknown>> = {};
  let scanned = 0;
  let listingComplete = true;

  for (const bucket of BUCKETS) {
    const listed = await listBucket(cfg, bucket, sliceMs(deadline, 6000));
    scanned += listed.objects.length;
    if (!listed.complete) listingComplete = false;
    const referenced = scan.refs.get(bucket) ?? new Set<string>();
    let bucketCandidates = 0;
    for (const obj of listed.objects) {
      if (referenced.has(obj.path)) continue;
      // Unknown age => keep. Only provably-old orphans qualify.
      if (obj.createdAtMs === null) continue;
      if (now - obj.createdAtMs < ORPHAN_MIN_AGE_MS) continue;
      candidates.push(obj);
      bucketCandidates += 1;
    }
    perBucket[bucket] = {
      scanned: listed.objects.length,
      referencedPaths: referenced.size,
      candidates: bucketCandidates,
      listingComplete: listed.complete,
      ...(listed.error ? { listingError: listed.error } : {}),
    };
  }

  candidates.sort(
    (a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0),
  );
  const capped = candidates.slice(0, ORPHAN_DELETE_CAP);
  const sample = capped
    .slice(0, 20)
    .map((c) => `${c.bucket}/${c.path}`);

  if (dryRun) {
    return {
      status: 'ok', dryRun: true, scanned,
      referenceSources: scan.sources,
      referencesComplete: scan.complete,
      listingComplete,
      candidateCount: candidates.length,
      wouldDelete: capped.length,
      cap: ORPHAN_DELETE_CAP,
      perBucket, sample,
    };
  }
  if (!scan.complete) {
    return {
      status: 'skipped', dryRun: false, scanned,
      referenceSources: scan.sources,
      referencesComplete: false,
      listingComplete,
      candidateCount: candidates.length,
      deleted: 0,
      reason:
        'reference scan incomplete — deletion skipped so a referenced receipt can never be removed',
      perBucket, sample,
    };
  }

  // RECHECK BEFORE DELETE (STEP5-6): the reference scan above can
  // be stale by the time listing finishes — an order placed
  // meanwhile may now reference a candidate receipt. Rescan every
  // reference source immediately before deleting and drop any
  // candidate that became referenced (or whose age no longer
  // qualifies). An incomplete recheck deletes NOTHING.
  if (deadline.remainingMs() < MIN_SLICE_MS) {
    return {
      status: 'skipped', dryRun: false, scanned,
      referenceSources: scan.sources,
      referencesComplete: true,
      listingComplete,
      candidateCount: candidates.length,
      deleted: 0,
      reason: 'budget exhausted before the pre-delete recheck — nothing deleted',
      perBucket, sample,
    };
  }
  const recheck = await scanReferences(cfg, deadline);
  if (!recheck.complete) {
    return {
      status: 'skipped', dryRun: false, scanned,
      referenceSources: recheck.sources,
      referencesComplete: false,
      listingComplete,
      candidateCount: candidates.length,
      deleted: 0,
      reason:
        'pre-delete reference recheck incomplete — deletion skipped so a newly referenced receipt can never be removed',
      perBucket, sample,
    };
  }
  const recheckNow = Date.now();
  const confirmed = capped.filter((c) => {
    const referenced = recheck.refs.get(c.bucket) ?? new Set<string>();
    return (
      !referenced.has(c.path) &&
      c.createdAtMs !== null &&
      recheckNow - c.createdAtMs >= ORPHAN_MIN_AGE_MS
    );
  });

  let deleted = 0;
  for (const bucket of BUCKETS) {
    const paths = confirmed.filter((c) => c.bucket === bucket).map((c) => c.path);
    if (paths.length) deleted += await deleteObjects(cfg, bucket, paths, deadline);
  }
  return {
    status: 'ok', dryRun: false, scanned,
    referenceSources: recheck.sources,
    referencesComplete: true,
    recheckedBeforeDelete: true,
    listingComplete,
    candidateCount: candidates.length,
    confirmedAfterRecheck: confirmed.length,
    deleted,
    cap: ORPHAN_DELETE_CAP,
    perBucket, sample,
  };
}

// ---------------------------------------------------------------------------
// Prune jobs
// ---------------------------------------------------------------------------

async function rateLimitJob(
  cfg: SupabaseConfig,
  dryRun: boolean,
  deadline: Deadline,
): Promise<Record<string, unknown>> {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const expired = await supabaseRestAllPages(
    cfg,
    `api_rate_limits?select=key&expires_at=lt.${encodeURIComponent(cutoff)}`,
    { order: 'key.asc', pageSize: 1000, deadlineMs: sliceMs(deadline, 4000) },
  );
  if (!expired.complete && isMissingTableOrColumn(expired.result)) {
    return { status: 'skipped', reason: 'api_rate_limits table absent' };
  }
  if (dryRun) {
    return {
      status: 'ok', dryRun: true,
      expiredCount: expired.rows.length,
      countComplete: expired.complete,
      wouldDelete: Math.min(expired.rows.length, 5000),
    };
  }
  // Preferred: the bounded prune RPC (final-closure-pass-b).
  const rpc = await supabaseRest(
    cfg,
    'rpc/prune_api_rate_limits',
    { method: 'POST', body: JSON.stringify({ p_batch: 5000 }) },
    sliceMs(deadline, 5000),
  );
  if (rpc.ok && typeof rpc.data === 'number') {
    return { status: 'ok', dryRun: false, deleted: rpc.data, via: 'rpc' };
  }
  // Fallback: delete the expired keys we just read, in batches.
  const keys = expired.rows
    .map((r) => str(r.key, 200))
    .filter(Boolean)
    .slice(0, 5000);
  let deleted = 0;
  for (let i = 0; i < keys.length; i += 200) {
    if (deadline.remainingMs() < MIN_SLICE_MS) break;
    const batch = keys.slice(i, i + 200);
    const inList = batch.map((k) => `"${k.replace(/"/g, '')}"`).join(',');
    const del = await supabaseRest(
      cfg,
      // Recheck in the DELETE itself: a key refreshed (new expiry)
      // since the scan no longer matches and survives.
      `api_rate_limits?key=in.(${encodeURIComponent(inList)})` +
        `&expires_at=lt.${encodeURIComponent(cutoff)}`,
      { method: 'DELETE', headers: { Prefer: 'return=representation' } },
      sliceMs(deadline, 5000),
    );
    if (del.ok && Array.isArray(del.data)) deleted += del.data.length;
  }
  return {
    status: 'ok', dryRun: false, deleted, via: 'direct',
    expiredCount: expired.rows.length,
  };
}

async function errorLogJob(
  cfg: SupabaseConfig,
  dryRun: boolean,
  deadline: Deadline,
): Promise<Record<string, unknown>> {
  const cutoff = new Date(Date.now() - ERROR_LOG_RETENTION_MS).toISOString();
  const tables: Record<string, unknown> = {};
  let anyTable = false;
  for (const table of ['client_error_logs', 'error_logs']) {
    const old = await supabaseRestAllPages(
      cfg,
      `${table}?select=id&created_at=lt.${encodeURIComponent(cutoff)}`,
      { order: 'id.asc', pageSize: 1000, deadlineMs: sliceMs(deadline, 4000) },
    );
    if (!old.complete && isMissingTableOrColumn(old.result)) {
      tables[table] = 'absent';
      continue;
    }
    anyTable = true;
    if (dryRun) {
      tables[table] = {
        oldCount: old.rows.length,
        countComplete: old.complete,
        wouldDelete: Math.min(old.rows.length, 1000),
      };
      continue;
    }
    const ids = old.rows.map((r) => str(r.id, 60)).filter(Boolean).slice(0, 1000);
    let deleted = 0;
    for (let i = 0; i < ids.length; i += 200) {
      if (deadline.remainingMs() < MIN_SLICE_MS) break;
      const batch = ids.slice(i, i + 200);
      // Recheck in the DELETE itself (age predicate re-asserted).
      const del = await supabaseRest(
        cfg,
        `${table}?id=in.(${batch.map(encodeURIComponent).join(',')})` +
          `&created_at=lt.${encodeURIComponent(cutoff)}`,
        { method: 'DELETE', headers: { Prefer: 'return=representation' } },
        sliceMs(deadline, 5000),
      );
      if (del.ok && Array.isArray(del.data)) deleted += del.data.length;
    }
    tables[table] = { oldCount: old.rows.length, deleted };
  }
  return anyTable
    ? { status: 'ok', dryRun, retentionDays: 30, tables }
    : {
        status: 'skipped',
        reason: 'no error-log table (telemetry is a platform-log sink)',
        tables,
      };
}

async function summaryJob(
  cfg: SupabaseConfig,
  deadline: Deadline,
): Promise<Record<string, unknown>> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const audit = await supabaseRestAllPages(
    cfg,
    `admin_audit_logs?select=action_type&created_at=gte.${encodeURIComponent(since)}`,
    { order: 'created_at.desc,id.desc', pageSize: 1000, deadlineMs: sliceMs(deadline, 4000) },
  );
  const byAction = new Map<string, number>();
  for (const row of audit.rows) {
    const action = str(row.action_type, 80) || 'unknown';
    byAction.set(action, (byAction.get(action) ?? 0) + 1);
  }
  const abuse = await supabaseRest(
    cfg,
    'store_abuse_reports?status=eq.new&select=id&limit=1000',
    {},
    sliceMs(deadline, 4000),
  );
  const suspended = await supabaseRest(
    cfg,
    'tenant_stores?status=eq.suspended&select=subdomain&limit=1000',
    {},
    sliceMs(deadline, 4000),
  );
  return {
    status: 'ok',
    auditLast24h: {
      total: audit.rows.length,
      complete: audit.complete,
      byAction: Object.fromEntries(
        [...byAction.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10),
      ),
    },
    abuseReportsNew: abuse.ok && Array.isArray(abuse.data)
      ? abuse.data.length
      : null,
    abuseReportsTableMissing: !abuse.ok && isMissingTableOrColumn(abuse),
    suspendedStores:
      suspended.ok && Array.isArray(suspended.data)
        ? suspended.data.length
        : null,
  };
}

// ---------------------------------------------------------------------------

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  const method = (req.method ?? '').toUpperCase();
  if (method !== 'GET' && method !== 'POST') {
    res.status(405).json({
      ok: false, errorCode: 'method_not_allowed',
      messageAr: 'طريقة الطلب مش مدعومة.',
    });
    return;
  }

  const isCron = cronAuthorized(req);
  // Cookie-authenticated manual runs are state-changing: CSRF
  // origin allowlist required. The CRON_SECRET bearer path is
  // not a cookie and stays exempt (Vercel cron sends no Origin).
  if (!isCron && !isSameOrigin(req)) {
    res.status(403).json({
      ok: false, errorCode: 'cross_origin',
      messageAr: 'طلب من مصدر غير مسموح.',
    });
    return;
  }
  const adminActor = isCron ? null : await verifyAdminDefensive(req);
  if (!isCron && !adminActor) {
    res.status(401).json({
      ok: false, errorCode: 'cron_or_admin_required',
      messageAr:
        'الصيانة بتشتغل بمفتاح CRON_SECRET أو بجلسة الأدمن بس.',
    });
    return;
  }
  const actor = isCron ? 'vercel-cron' : (adminActor as string);

  const cfg = supabaseServiceConfig();
  if (!cfg) {
    res.status(503).json(envNotConfiguredBody());
    return;
  }

  const body = method === 'POST' ? (parseBody(req) ?? {}) : {};
  const queryDry = str(
    Array.isArray(req.query?.dryRun) ? req.query.dryRun[0] : req.query?.dryRun,
    10,
  ).toLowerCase();
  const dryRun =
    typeof body.dryRun === 'boolean'
      ? body.dryRun
      : queryDry
        ? queryDry === '1' || queryDry === 'true'
        : method === 'GET' && !isCron;

  const startedAt = new Date().toISOString();
  const startedMs = Date.now();
  // One shared deadline for all jobs; the reserve keeps the audit
  // write + response inside the 18s whole-run budget.
  const deadline = createDeadline(CRON_BUDGET_MS - CRON_RESERVE_MS);
  const jobs: Record<string, Record<string, unknown>> = {};
  const run = async (
    name: string,
    fn: () => Promise<Record<string, unknown>>,
  ): Promise<void> => {
    if (deadline.remainingMs() < MIN_SLICE_MS) {
      jobs[name] = {
        status: 'skipped',
        reason: `18s budget exhausted before ${name} could start`,
      };
      return;
    }
    try {
      jobs[name] = await fn();
    } catch {
      jobs[name] = { status: 'failed', reason: 'unexpected error (see server logs)' };
    }
  };

  try {
    await run('orphanStorage', () => orphanJob(cfg, dryRun, deadline));
    await run('rateLimits', () => rateLimitJob(cfg, dryRun, deadline));
    await run('errorLogs', () => errorLogJob(cfg, dryRun, deadline));
    await run('summary', () => summaryJob(cfg, deadline));
  } finally {
    deadline.dispose();
  }

  const failed = Object.values(jobs).some((j) => j.status === 'failed');
  const summary = {
    ok: !failed,
    dryRun,
    actor: isCron ? 'cron' : 'admin',
    startedAt,
    finishedAt: new Date().toISOString(),
    budgetMs: CRON_BUDGET_MS,
    elapsedMs: Date.now() - startedMs,
    jobs,
  };

  let auditLogged = false;
  if (!dryRun) {
    auditLogged = await logAdminAudit(
      req,
      actor,
      'MAINTENANCE_RUN',
      'platform',
      null,
      `تشغيل صيانة دورية (${isCron ? 'cron' : 'يدوي'}) — ` +
        `أيتام تخزين محذوفة: ${String(jobs.orphanStorage?.deleted ?? 0)}، ` +
        `rate-limit محذوفة: ${String(jobs.rateLimits?.deleted ?? 0)}`,
      summary as unknown as Record<string, unknown>,
    );
  }

  res.status(failed ? 207 : 200).json({
    ...summary,
    auditLogged,
    messageAr: dryRun
      ? 'دي معاينة بس (dry-run) — مفيش حاجة اتحذفت.'
      : 'خلصت الصيانة — التفاصيل في الملخص.',
  });
}
