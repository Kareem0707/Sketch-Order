// Wave 4 (CODE-27): PostgREST silently truncates unpaginated reads
// at 1000 rows. Every bulk read that feeds a cache replace, a sync,
// a backup, or analytics must page through ALL rows — and a partial
// read must never shrink/overwrite a fuller local copy.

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
}

export const PAGE_SIZE = 1000;

/**
 * Fetch all rows via range pages. `fetchPage(from, to)` must apply
 * `.range(from, to)` (inclusive) with a stable order. Stops on the
 * first short page; an error mid-way returns the rows so far with
 * complete:false so callers can refuse to shrink local state.
 */
export async function fetchAllPaginated<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  pageSize: number = PAGE_SIZE,
): Promise<PaginatedResult<T>> {
  const rows: T[] = [];
  let pages = 0;
  for (let from = 0; ; from += pageSize) {
    let page: PageResult<T>;
    try {
      page = await fetchPage(from, from + pageSize - 1);
    } catch (err) {
      return {
        rows,
        complete: false,
        error: { message: err instanceof Error ? err.message : 'network error' },
        pages,
      };
    }
    pages += 1;
    if (page.error) {
      return { rows, complete: false, error: page.error, pages };
    }
    const data = page.data ?? [];
    rows.push(...data);
    if (data.length < pageSize) {
      return { rows, complete: true, error: null, pages };
    }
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
