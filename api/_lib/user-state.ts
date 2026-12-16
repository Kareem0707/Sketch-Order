// Sketch Order — M4 user-state merge rules (2026-12-13, Worker C).
// The cloud row (public.user_state, keyed by normalized email) holds
// profile + favorites + studio drafts so a client who signs in with
// Google on a new device gets مواقعي / favorites / studio back.
//
// MERGE CONTRACT (fixture-covered): merging NEVER lets an empty
// value overwrite a real one — a fresh device with no favorites and
// no draft must not wipe the cloud state, and a stale cloud row must
// not wipe newer local work:
//   profile   field-wise: non-empty incoming wins, empty keeps old
//   favorites union (order: existing first, then new); an explicit
//             replace flag is the ONLY way to shrink the list
//             (un-hearting on purpose) — and even then an empty
//             replace against a non-empty cloud list is refused
//             unless the caller also passes allowEmpty
//   drafts    per-key optimistic concurrency (MT-1): each draft
//             carries a client-minted revision + the baseRevision
//             it was edited from; a save whose baseRevision is not
//             the stored revision is a stale-tab conflict and the
//             stored draft wins (reported, never silently merged).
//             Accepted drafts are re-stamped with SERVER time
//             (savedAt/updatedAt), so a future client clock can
//             never block other tabs/devices. Legacy drafts with
//             no revision fall back to savedAt comparison, still
//             server-stamped on accept. An empty/missing draft
//             never overwrites a real one.
import { normalizeEmail } from './normalize.ts';

export interface UserProfileState {
  name?: string;
  email?: string;
  picture?: string;
  phone?: string;
  governorate?: string;
  [key: string]: unknown;
}

export type DraftMap = Record<string, Record<string, unknown>>;

export interface UserState {
  profile: UserProfileState;
  favorites: string[];
  drafts: DraftMap;
}

export const emptyUserState = (): UserState => ({ profile: {}, favorites: [], drafts: {} });

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);

const nonEmptyString = (v: unknown): string =>
  typeof v === 'string' && v.trim() ? v.trim() : '';

/** Sanitize an untrusted profile blob; email is normalized or dropped. */
export function sanitizeProfile(raw: unknown): UserProfileState {
  if (!isPlainObject(raw)) return {};
  const out: UserProfileState = {};
  for (const key of ['name', 'picture', 'phone', 'governorate'] as const) {
    const v = nonEmptyString(raw[key]).slice(0, 500);
    if (v) out[key] = v;
  }
  const email = normalizeEmail(raw.email);
  if (email) out.email = email;
  return out;
}

/** Sanitize an untrusted favorites blob: unique non-empty id strings. */
export function sanitizeFavorites(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of raw) {
    if (typeof v !== 'string') continue;
    const id = v.trim().slice(0, 120);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 500) break;
  }
  return out;
}

const MAX_DRAFT_BYTES = 900_000;

/**
 * Sanitize an untrusted drafts blob: { <key>: {…draft} }. A draft
 * counts as REAL only when it carries content beyond bookkeeping
 * (templateId / storeConfig / config) — an empty shell never
 * overwrites. Oversized drafts (base64 image payloads) are dropped
 * here rather than bloating the user_state row; the caller reports
 * the drop as a warning.
 */
export function sanitizeDrafts(raw: unknown): { drafts: DraftMap; droppedOversized: string[] } {
  const drafts: DraftMap = {};
  const droppedOversized: string[] = [];
  if (!isPlainObject(raw)) return { drafts, droppedOversized };
  for (const [key, value] of Object.entries(raw)) {
    const cleanKey = key.trim().slice(0, 80);
    if (!cleanKey || !isPlainObject(value)) continue;
    if (!isRealDraft(value)) continue;
    let bytes = 0;
    try {
      bytes = JSON.stringify(value).length;
    } catch {
      continue;
    }
    if (bytes > MAX_DRAFT_BYTES) {
      droppedOversized.push(cleanKey);
      continue;
    }
    drafts[cleanKey] = value;
    if (Object.keys(drafts).length >= 20) break;
  }
  return { drafts, droppedOversized };
}

export function isRealDraft(draft: Record<string, unknown>): boolean {
  if (nonEmptyString(draft.templateId)) return true;
  const cfg = draft.storeConfig ?? draft.config;
  return isPlainObject(cfg) && Object.keys(cfg).length > 0;
}

function draftTime(draft: Record<string, unknown> | undefined): number {
  if (!draft) return 0;
  const t = Date.parse(nonEmptyString(draft.savedAt) || nonEmptyString(draft.updatedAt));
  return Number.isFinite(t) ? t : 0;
}

/** Field-wise profile merge: non-empty incoming wins, empty keeps. */
export function mergeProfile(
  existing: UserProfileState,
  incoming: UserProfileState,
): UserProfileState {
  const out: UserProfileState = { ...existing };
  for (const [key, value] of Object.entries(incoming)) {
    if (typeof value === 'string' && value.trim()) out[key] = value;
  }
  return out;
}

export function mergeFavorites(
  existing: string[],
  incoming: string[],
  opts: { replace?: boolean; allowEmpty?: boolean } = {},
): string[] {
  if (opts.replace) {
    // Deliberate un-heart: shrink allowed, but wiping to empty needs
    // the explicit allowEmpty flag so a buggy/empty client payload
    // can never erase the cloud list by accident.
    if (incoming.length === 0 && existing.length > 0 && !opts.allowEmpty) return existing;
    return incoming;
  }
  const seen = new Set(existing);
  return [...existing, ...incoming.filter((id) => !seen.has(id))];
}

const draftRevision = (draft: Record<string, unknown> | undefined): string =>
  nonEmptyString(draft?.revision).slice(0, 80);

export interface MergeDraftsResult {
  drafts: DraftMap;
  /** Keys refused as stale-tab conflicts (stored draft kept). */
  conflicts: string[];
}

export function mergeDrafts(
  existing: DraftMap,
  incoming: DraftMap,
  serverNow: string = new Date().toISOString(),
): MergeDraftsResult {
  const out: DraftMap = { ...existing };
  const conflicts: string[] = [];
  for (const [key, draft] of Object.entries(incoming)) {
    if (!isRealDraft(draft)) continue; // empty never overwrites
    const prev = out[key];
    const revision = draftRevision(draft);
    // Idempotent retry of the exact draft already stored.
    if (prev && revision && revision === draftRevision(prev)) continue;
    if (prev && draft.baseRevision !== undefined) {
      // Optimistic concurrency: the writer must have edited from
      // the revision currently stored ('' = legacy/no revision).
      const base = nonEmptyString(draft.baseRevision).slice(0, 80);
      if (base !== draftRevision(prev)) {
        conflicts.push(key);
        continue;
      }
    } else if (prev && !revision) {
      // Legacy client (no revision token): savedAt comparison as
      // before, but the accepted stamp below is server time, so a
      // future client clock wins once and then stops blocking.
      if (draftTime(draft) < draftTime(prev)) {
        conflicts.push(key);
        continue;
      }
    } else if (prev && revision && !draftRevision(prev)) {
      // First revisioned save over a legacy stored draft: accept
      // (there is no stored revision to conflict with).
    } else if (prev) {
      conflicts.push(key);
      continue;
    }
    const { baseRevision: _base, ...rest } = draft;
    out[key] = { ...rest, savedAt: serverNow, updatedAt: serverNow };
  }
  return { drafts: out, conflicts };
}

/** Merge a sanitized incoming state over the stored state. */
export function mergeUserState(
  existing: UserState,
  incoming: Partial<UserState>,
  opts: {
    favoritesReplace?: boolean;
    favoritesAllowEmpty?: boolean;
    serverNow?: string;
  } = {},
): UserState & { draftConflicts: string[] } {
  const mergedDrafts = mergeDrafts(
    existing.drafts,
    incoming.drafts ?? {},
    opts.serverNow,
  );
  return {
    profile: mergeProfile(existing.profile, incoming.profile ?? {}),
    favorites: mergeFavorites(existing.favorites, incoming.favorites ?? [], {
      replace: opts.favoritesReplace,
      allowEmpty: opts.favoritesAllowEmpty,
    }),
    drafts: mergedDrafts.drafts,
    draftConflicts: mergedDrafts.conflicts,
  };
}

/** Parse a user_state DB row (or null) into a clean UserState. */
export function stateFromRow(row: Record<string, unknown> | null | undefined): UserState {
  if (!row) return emptyUserState();
  return {
    profile: sanitizeProfile(row.profile),
    favorites: sanitizeFavorites(row.favorites),
    drafts: sanitizeDrafts(row.drafts).drafts,
  };
}
