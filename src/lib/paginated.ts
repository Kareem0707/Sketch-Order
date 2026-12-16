// Wave 4 (CODE-27) + MODULE3 Pass B (BAK-3/4, DB-23): PostgREST
// silently truncates unpaginated reads at 1000 rows, and range
// pagination WITHOUT a deterministic order can duplicate/skip rows
// between pages. Every bulk read that feeds a cache replace, a
// sync, a backup, or analytics must page through ALL rows in a
// stable (primary-key or created_at+id) order — and a partial or
// deadline-expired read must never shrink/overwrite a fuller local
// copy or be labelled complete.

export interface PageResult<T> {
  data: T[] | null;
  error: { code?: string; message?: string } | null;
}

export interface PaginatedResult<T> {
  rows: T[];
  /** True only when every page was read (a short final page seen). */
  complete: boolean;
  error: { code?: string; message?: string } | null;
  pages: number;
  /** True when the read stopped on its deadline/abort signal. */
  timedOut: boolean;
}

export const PAGE_SIZE = 1000;
/** Default per-read deadline: a hung page must not hang a backup/sync. */
export const PAGINATED_DEADLINE_MS = 30_000;

export interface PaginatedOptions {
  pageSize?: number;
  /** Overall deadline for the whole paginated read (ms). */
  deadlineMs?: number;
  /** External abort (e.g. the backup/restore overall deadline). */
  signal?: AbortSignal;
  onProgress?: (rowsSoFar: number, pages: number) => void;
}

/** Minimal structural shape of a PostgREST filter builder. */
export interface OrderableQuery<Q> {
  order: (column: string, opts: { ascending: boolean }) => Q;
}

/**
 * Apply a deterministic multi-column order (e.g. created_at DESC,
 * id DESC — created_at alone ties constantly and PostgREST may
 * return tied rows in a different order per page, duplicating or
 * skipping rows across range boundaries).
 */
export function applyStableOrder<Q extends OrderableQuery<Q>>(
  query: Q,
  columns: readonly (readonly [column: string, ascending: boolean])[],
): Q {
  let q = query;
  for (const [column, ascending] of columns) {
    q = q.order(column, { ascending });
  }
  return q;
}

/** created_at newest-first with the PK as tiebreak (DB-23). */
export const CREATED_AT_ID_ORDER = [
  ['created_at', false],
  ['id', false],
] as const;

/**
 * Fetch all rows via range pages. `fetchPage(from, to, signal)`
 * must apply `.range(from, to)` (inclusive) with a stable order
 * (see applyStableOrder) and should forward `signal` to
 * `.abortSignal(signal)` so a deadline actually cancels the HTTP
 * request. Stops on the first short page; an error or deadline
 * mid-way returns the rows so far with complete:false so callers
 * can refuse to shrink local state / must mark partial.
 */
export async function fetchAllPaginated<T>(
  fetchPage: (
    from: number,
    to: number,
    signal: AbortSignal,
  ) => PromiseLike<PageResult<T>>,
  options: number | PaginatedOptions = {},
): Promise<PaginatedResult<T>> {
  const opts: PaginatedOptions =
    typeof options === 'number' ? { pageSize: options } : options;
  const pageSize = Math.max(1, Math.floor(opts.pageSize ?? PAGE_SIZE));
  const deadlineMs = opts.deadlineMs ?? PAGINATED_DEADLINE_MS;
  const ctrl = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => { timedOut = true; ctrl.abort(); };
  if (opts.signal) {
    if (opts.signal.aborted) onExternalAbort();
    else opts.signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = deadlineMs > 0 && Number.isFinite(deadlineMs)
    ? setTimeout(() => { timedOut = true; ctrl.abort(); }, deadlineMs)
    : undefined;
  const rows: T[] = [];
  let pages = 0;
  const partial = (error: { code?: string; message?: string }): PaginatedResult<T> =>
    ({ rows, complete: false, error, pages, timedOut });
  const deadlineError = { code: 'deadline_exceeded', message: 'انتهت مهلة القراءة قبل اكتمالها' };
  try {
    for (let from = 0; ; from += pageSize) {
      if (ctrl.signal.aborted) return partial(deadlineError);
      let page: PageResult<T>;
      try {
        // Race the abort signal as well as forwarding it: even a
        // fetchPage that ignores the signal cannot hang the caller
        // past the deadline (reported partial, never complete).
        page = await Promise.race([
          Promise.resolve(fetchPage(from, from + pageSize - 1, ctrl.signal)),
          new Promise<never>((_resolve, reject) => {
            if (ctrl.signal.aborted) { reject(new Error('deadline_exceeded')); return; }
            ctrl.signal.addEventListener('abort', () => reject(new Error('deadline_exceeded')), { once: true });
          }),
        ]);
      } catch (err) {
        if (timedOut || ctrl.signal.aborted) return partial(deadlineError);
        return partial({ message: err instanceof Error ? err.message : 'network error' });
      }
      pages += 1;
      if (page.error) {
        return partial(timedOut || ctrl.signal.aborted ? deadlineError : page.error);
      }
      const data = page.data ?? [];
      rows.push(...data);
      try { opts.onProgress?.(rows.length, pages); } catch { /* progress never breaks the read */ }
      if (data.length < pageSize) {
        return { rows, complete: true, error: null, pages, timedOut: false };
      }
    }
  } finally {
    if (timer) clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Partial-shrink guard: a read may replace local state only when it
 * is complete, or when it is at least as large as what it replaces.
 * An incomplete read that is also smaller is exactly the truncation
 * that used to erase caches/customers.
 */
export function mayReplaceWithRead(
  previousCount: number,
  nextCount: number,
  complete: boolean,
): boolean {
  if (complete) return true;
  return nextCount >= previousCount;
}
