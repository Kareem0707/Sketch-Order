// Template likes counter (M2, 5-module production upgrade 2026-12-13).
//
// Source of truth when live: Supabase template_likes_stats
// (base_likes + real_likes) + toggle_template_like RPC — see
// supabase/template-likes.sql. Until that SQL is applied (or when
// Supabase is unconfigured / unreachable), counts fall back to a
// deterministic local seed persisted in localStorage, so the pill
// never breaks and the visitor's own like still counts on their
// device.
//
// ⚠️ SEEDED COUNTS ARE NOT REAL LIKES. base_likes (24–186 per
// template) is a configurable seed in the SQL file, clearly marked
// there with a zero-out switch; the local fallback mirrors the same
// range. Nothing in the UI claims these numbers are real people —
// the pill shows a plain heart + count with a like/unlike label.
// Whether to keep, shrink, or zero the seed is Kareem's decision
// (flagged in the batch report).
//
// The like IS the favorites heart (احببته): TemplateLikeButton
// toggles useFavorites() and this store together, so the favorites
// filter, the dock badge, and the counter never disagree.

import { useEffect, useState } from 'react';
import { isSupabaseConfigured } from './supabaseConfig';
import { restSelect } from './restClient';
import { safeLocalSet, safeJsonParse } from './safe';
import { fetchAllPaginated } from './paginated';

const VISITOR_KEY = 'sketch-visitor-id';
const LOCAL_KEY = 'sketch-template-likes-v1';
const CHANGED_EVENT = 'sketch-template-likes-changed';

interface LocalLikes {
  /** slug -> total shown on this device (seed + own delta). */
  counts: Record<string, number>;
  /** slugs this visitor liked (mirrors favorites for liked ones). */
  liked: string[];
  /** slug -> seeded baseline last confirmed by the server
   *  (base_likes), so the un-like floor survives reload even when
   *  the server base differs from the local seed hash. */
  bases?: Record<string, number>;
}

/** Deterministic seed in [24, 186] — mirrors the SQL seed range. */
export function seededBaseLikes(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 24 + (Math.abs(h) % 163);
}

export function getVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_KEY);
    if (existing && existing.length >= 8) return existing;
    // F9: crypto-only. A Math.random/shared-ephemeral fallback made
    // visitor ids guessable/colliding (like + support identity).
    const id = crypto.randomUUID();
    safeLocalSet(VISITOR_KEY, id);
    return id;
  } catch {
    // No crypto/storage: unique-per-call id, never a shared constant.
    return `v-${Date.now().toString(36)}-${performance.now().toString(36).replace('.', '')}`;
  }
}

function loadLocal(): LocalLikes {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return { counts: {}, liked: [], bases: {} };
    const parsed = safeJsonParse(raw) as Partial<LocalLikes>;
    return {
      counts:
        parsed.counts && typeof parsed.counts === 'object' ? parsed.counts : {},
      liked: Array.isArray(parsed.liked)
        ? parsed.liked.filter((v): v is string => typeof v === 'string')
        : [],
      bases:
        parsed.bases && typeof parsed.bases === 'object' ? parsed.bases : {},
    };
  } catch {
    return { counts: {}, liked: [], bases: {} };
  }
}

function saveLocal(local: LocalLikes): void {
  try {
    safeLocalSet(LOCAL_KEY, JSON.stringify(local));
  } catch {
    // Private mode: counts just don't persist.
  }
}

// --- shared in-memory store (one fetch for the whole gallery) ------
type StatsMap = Record<string, { base: number; real: number }>;
let remoteStats: StatsMap | null = null;
let remoteFailed = false;
/** Supabase env absent: the API toggle can never work, skip it.
 *  A transient stats-read failure is NOT this — the toggle API may
 *  still answer, so un-liking must still reach the server. */
let remoteUnconfigured = false;
let fetchStarted = false;
const listeners = new Set<() => void>();

/** Slugs toggled this session -> latest known entry (optimistic or
 *  API-reconciled). The one-shot stats fetch starts on first card
 *  mount; a tap landing before it resolves must not be clobbered by
 *  its pre-toggle snapshot when it lands (the count bounced back
 *  and un-liking looked broken). */
const sessionToggles = new Map<string, { base: number; real: number }>();
/** Per-slug toggle sequence: only the LATEST toggle's API response
 *  may reconcile — a slow like response landing after a fast
 *  unlike must not resurrect the liked total. */
const toggleSeq = new Map<string, number>();

function emit(): void {
  listeners.forEach((fn) => fn());
  try {
    window.dispatchEvent(new CustomEvent(CHANGED_EVENT));
  } catch {
    // ignore
  }
}

async function fetchRemoteStats(): Promise<void> {
  if (fetchStarted) return;
  fetchStarted = true;
  if (!isSupabaseConfigured) {
    remoteFailed = true;
    remoteUnconfigured = true;
    emit();
    return;
  }
  try {
    // Phase 1.5: PostgREST directly (restClient) instead of
    // supabase-js — same table/columns/order/range/pagination, so
    // seeds and counts are identical; the toggle already went
    // through /api/template-like.
    const read = await fetchAllPaginated<{
      slug: string;
      base_likes: number;
      real_likes: number;
    }>((from, to, signal) =>
      restSelect('template_likes_stats', 'slug, base_likes, real_likes')
        .order('slug', { ascending: true })
        .range(from, to)
        .abortSignal(signal)
        .then((r) => ({
          data: (r.data ?? null) as
            | { slug: string; base_likes: number; real_likes: number }[]
            | null,
          error: r.error,
        })),
    );
    if (!read.complete) throw new Error(read.error?.message ?? 'no data');
    const map: StatsMap = {};
    for (const row of read.rows) {
      map[row.slug] = { base: row.base_likes ?? 0, real: row.real_likes ?? 0 };
    }
    // Session toggles are fresher than this snapshot (it may have
    // been read before their RPC landed): overlay them.
    for (const [slug, entry] of sessionToggles) map[slug] = entry;
    remoteStats = map;
    remoteFailed = false;
  } catch {
    // Table not applied yet / offline: local fallback counts apply.
    remoteFailed = true;
  }
  emit();
}

/** Displayed count for a slug (remote base+real, else local seed). */
export function likeCountFor(slug: string): number {
  if (remoteStats && remoteStats[slug]) {
    return remoteStats[slug].base + remoteStats[slug].real;
  }
  const local = loadLocal();
  if (typeof local.counts[slug] === 'number') return local.counts[slug];
  return seededBaseLikes(slug) + (local.liked.includes(slug) ? 1 : 0);
}

export function useTemplateLikeCount(slug: string): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    listeners.add(bump);
    window.addEventListener(CHANGED_EVENT, bump);
    void fetchRemoteStats();
    return () => {
      listeners.delete(bump);
      window.removeEventListener(CHANGED_EVENT, bump);
    };
  }, []);
  return likeCountFor(slug);
}

/**
 * Optimistic like/unlike. `liked` is the DESIRED state and
 * `wasFavorite` the heart state BEFORE the tap (the favorites heart
 * already flipped). Updates the displayed count immediately,
 * persists the local fallback, then reconciles with the RPC total
 * when the backend is live. Never throws.
 *
 * The delta comes from the heart TRANSITION, not from the local
 * likes mirror alone: the mirror (sketch-template-likes-v1) is
 * wiped on sign-out/account-switch/hydrate while cloud favorites
 * are restored, and the homepage's pre-arm fallback heart flips
 * favorites without touching this store — in both cases the heart
 * is filled but the mirror is empty, and mirror-derived delta made
 * un-liking decrement by 0 (Kareem, 2026-12-16). The mirror still
 * guards the like side: if this device's like is already counted,
 * re-liking must not add a second +1. Un-liking is floored at the
 * seeded baseline (remote base_likes when known, else the local
 * seed) so a favorite that was never counted can never push the
 * count below baseline — seeded likes are never modified.
 */
export async function setTemplateLiked(
  slug: string,
  liked: boolean,
  wasFavorite: boolean = !liked,
): Promise<void> {
  const seq = (toggleSeq.get(slug) ?? 0) + 1;
  toggleSeq.set(slug, seq);

  const local = loadLocal();
  const mirrorLiked = local.liked.includes(slug);
  const current = likeCountFor(slug);
  // Baseline: server base when known (live or last reconciled);
  // else the local seed — unless a stored total below the seed
  // proves the count came from a lower server base, in which case
  // flooring at the seed would block the decrement entirely.
  const seed = seededBaseLikes(slug);
  const baseline =
    remoteStats?.[slug]?.base ??
    local.bases?.[slug] ??
    (typeof local.counts[slug] === 'number' && local.counts[slug] < seed
      ? 0
      : seed);
  const delta =
    wasFavorite === liked ? 0 : liked ? (mirrorLiked ? 0 : 1) : -1;
  const optimistic =
    delta < 0
      ? Math.max(Math.min(baseline, current), current + delta)
      : current + delta;

  local.liked = liked
    ? Array.from(new Set([...local.liked, slug]))
    : local.liked.filter((s) => s !== slug);
  local.counts[slug] = optimistic;
  saveLocal(local);

  const entryBase = Math.min(baseline, optimistic);
  const entry = { base: entryBase, real: optimistic - entryBase };
  sessionToggles.set(slug, entry);
  if (remoteStats) {
    remoteStats = { ...remoteStats, [slug]: entry };
  }
  emit();

  if (remoteUnconfigured) return;
  try {
    // DB-20: API-only toggle (rate-limited, catalog-gated, visitor
    // identity bound server-side). Direct anon RPC is revoked.
    const res = await fetch('/api/template-like', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug, visitorId: getVisitorId(), liked }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      baseLikes?: number;
      realLikes?: number;
      totalLikes?: number;
    } | null;
    if (!res.ok || !data?.ok) throw new Error('like failed');
    // A newer tap on this slug superseded this response.
    if (toggleSeq.get(slug) !== seq) return;
    if (typeof data.totalLikes === 'number') {
      const reconciled = {
        base: data.baseLikes ?? 0,
        real: data.realLikes ?? 0,
      };
      sessionToggles.set(slug, reconciled);
      remoteStats = { ...(remoteStats ?? {}), [slug]: reconciled };
      const after = loadLocal();
      after.counts[slug] = data.totalLikes;
      after.bases = { ...(after.bases ?? {}), [slug]: reconciled.base };
      saveLocal(after);
      emit();
    }
  } catch {
    // Backend unreachable / rate-limited: the optimistic local
    // count stays, and the NEXT tap retries the API — one failure
    // must not poison the whole session (it left un-likes unsynced
    // and re-likes inflating the local count).
    if (toggleSeq.get(slug) === seq) emit();
  }
}

/** Test/headless introspection (also handy in the console). */
export const __likesDebug = {
  get remoteFailed() {
    return remoteFailed;
  },
  get remoteLoaded() {
    return remoteStats !== null;
  },
  fetchRemoteStats,
};
