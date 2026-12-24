// Sketch Order — admin support inbox list derivation, SINGLE SOURCE
// imported by the API handler (api/_lib/handlers/
// admin-support-conversations.ts) AND the inbox UI
// (src/components/admin/SupportInboxModule.tsx) so the list the
// server returns and the list/counts the DOM renders can never be
// derived by two different rules again (the 1-of-4 inbox bug:
// counts said 4 while one conversation rendered).
//
// Invariants enforced here, in order:
//   1. DEDUPE by conversation id. A row whose id is missing/blank
//      (legacy/guest shape) falls back to visitorId+createdAt, and
//      finally to its own position — never to a shared '' key that
//      would collapse every guest into one row / one React key.
//      On a duplicate id the NEWEST copy wins (pagination overlap
//      or a stale cached copy must not overwrite fresher state).
//   2. SEARCH + STATUS filter on the deduped array only.
//   3. ORDER by parsed activity time (lastMessageAt, else
//      updatedAt, else createdAt) descending — epoch comparison,
//      not string comparison, so '+00:00' vs 'Z' vs offset forms
//      of the same instant order correctly. Deterministic
//      tiebreak: createdAt desc, then id desc.
//   4. COUNTS ARE COMPUTED FROM THE RETURNED ARRAY (after dedupe,
//      search, status filter, ordering and limit) — never from a
//      second query or a pre-filter total. counts.all therefore
//      always equals conversations.length, and the status chips
//      always sum to the rows actually shown.

export type SupportInboxStatus = 'open' | 'pending' | 'closed';

export interface SupportInboxItem {
  id?: string | null;
  visitorId?: string | null;
  customerName?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;
  identitySource?: string | null;
  status?: string | null;
  unreadForAdmin?: number | null;
  lastMessageAt?: string | null;
  lastMessagePreview?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface SupportInboxCounts {
  all: number;
  open: number;
  pending: number;
  closed: number;
  unread: number;
}

const clean = (v: string | null | undefined): string =>
  typeof v === 'string' ? v.trim() : '';

/** Unknown/legacy status values render as open, never vanish. */
export function normalizeSupportInboxStatus(
  v: string | null | undefined,
): SupportInboxStatus {
  const s = clean(v).toLowerCase();
  return s === 'pending' || s === 'closed' ? s : 'open';
}

/**
 * Stable identity for dedupe + React key: the conversation id when
 * present; guest/legacy fallback visitorId+createdAt; last resort
 * the row's own index (unique per row, collapses nothing).
 */
export function supportConversationKey(
  item: SupportInboxItem,
  index = 0,
): string {
  const id = clean(item.id);
  if (id) return `id:${id}`;
  const visitor = clean(item.visitorId);
  if (visitor) return `visitor:${visitor}:${clean(item.createdAt)}`;
  return `row:${index}`;
}

/** Display name with guest fallback: name -> email -> phone -> زائر. */
export function supportDisplayName(item: SupportInboxItem): string {
  return (
    clean(item.customerName) ||
    clean(item.customerEmail) ||
    clean(item.customerPhone) ||
    'زائر'
  );
}

const epoch = (v: string | null | undefined): number => {
  const t = Date.parse(clean(v));
  return Number.isFinite(t) ? t : Number.NEGATIVE_INFINITY;
};

/** Activity instant used for ordering + duplicate freshness. */
export function supportActivityEpoch(item: SupportInboxItem): number {
  const last = epoch(item.lastMessageAt);
  if (last !== Number.NEGATIVE_INFINITY) return last;
  const updated = epoch(item.updatedAt);
  if (updated !== Number.NEGATIVE_INFINITY) return updated;
  return epoch(item.createdAt);
}

export function compareSupportConversations(
  a: SupportInboxItem,
  b: SupportInboxItem,
): number {
  const activityA = supportActivityEpoch(a);
  const activityB = supportActivityEpoch(b);
  if (activityA !== activityB) return activityB - activityA;
  const createdA = epoch(a.createdAt);
  const createdB = epoch(b.createdAt);
  if (createdA !== createdB) return createdB - createdA;
  return clean(b.id).localeCompare(clean(a.id));
}

/** Dedupe by supportConversationKey, newest copy of an id wins. */
export function dedupeSupportConversations<T extends SupportInboxItem>(
  items: readonly T[],
): T[] {
  const byKey = new Map<string, T>();
  items.forEach((item, index) => {
    const key = supportConversationKey(item, index);
    const existing = byKey.get(key);
    if (
      !existing ||
      supportActivityEpoch(item) > supportActivityEpoch(existing)
    ) {
      byKey.set(key, item);
    }
  });
  return [...byKey.values()];
}

export function deriveSupportInbox<T extends SupportInboxItem>(
  items: readonly T[],
  opts: {
    query?: string;
    status?: SupportInboxStatus | 'all' | null;
    limit?: number;
  } = {},
): { conversations: T[]; counts: SupportInboxCounts; unreadTotal: number } {
  const q = clean(opts.query).toLowerCase();
  const status =
    opts.status && opts.status !== 'all'
      ? normalizeSupportInboxStatus(opts.status)
      : null;
  const limit =
    opts.limit == null || !Number.isFinite(opts.limit)
      ? Number.POSITIVE_INFINITY
      : Math.max(0, Math.floor(opts.limit));

  const conversations = dedupeSupportConversations(items)
    .filter(
      (item) =>
        !q ||
        [item.customerName, item.customerEmail, item.customerPhone, item.lastMessagePreview]
          .map((v) => clean(v).toLowerCase())
          .some((v) => v.includes(q)),
    )
    .filter(
      (item) => !status || normalizeSupportInboxStatus(item.status) === status,
    )
    .sort(compareSupportConversations)
    .slice(0, limit);

  // Counts from the RETURNED array only — see header invariant 4.
  const counts: SupportInboxCounts = {
    all: conversations.length,
    open: 0,
    pending: 0,
    closed: 0,
    unread: 0,
  };
  for (const item of conversations) {
    counts[normalizeSupportInboxStatus(item.status)] += 1;
    const unread =
      typeof item.unreadForAdmin === 'number' &&
      Number.isFinite(item.unreadForAdmin)
        ? Math.max(0, Math.floor(item.unreadForAdmin))
        : 0;
    counts.unread += unread;
  }
  return { conversations, counts, unreadTotal: counts.unread };
}
