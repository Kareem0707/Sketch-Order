// BUN-02 (Pass A, 2026-12-16) — light cloud-save queue facade.
//
// The entry shell statically imported FloatingBottomNav ->
// favorites -> userSync -> supabase-js, so EVERY route (store,
// track, landing) preloaded the ~54KB-gz Supabase client + the
// 43KB userSync module before first paint, even for anonymous
// shoppers who never sync. This facade is the only thing light
// callers (favorites) import:
//   - stampLocalStateOwner: pure localStorage, synchronous (the
//     CODE-4 owner stamp must land before/with the local save).
//   - queueSaveFavorites: dynamic-imports userSync on first actual
//     save; anonymous toggles still work locally and the cloud
//     write path inside userSync no-ops without an identity,
//     exactly as before.
// userSync re-exports stampLocalStateOwner from here so existing
// importers keep working; this module must NEVER statically import
// userSync or supabase (that re-couples the entry shell).
import { USER_STATE_OWNER_KEY } from './userScope';
import { safeLocalSet, safeJsonParse } from './safe';

const GOOGLE_PROFILE_KEY = 'sketch_customer_google_account';

/**
 * CODE-4 owner stamp for local favorites/draft (moved verbatim from
 * userSync): written on every local save with the then-current
 * profile email, removed when anonymous, so anonymous local state
 * is never merged into whichever account signs in first.
 */
export function stampLocalStateOwner(): void {
  let email = '';
  try {
    const raw = localStorage.getItem(GOOGLE_PROFILE_KEY);
    const profile = raw
      ? (safeJsonParse(raw) as { email?: unknown } | null)
      : null;
    email =
      typeof profile?.email === 'string'
        ? profile.email.trim().toLowerCase()
        : '';
  } catch {
    email = '';
  }
  try {
    if (email) safeLocalSet(USER_STATE_OWNER_KEY, email);
    else localStorage.removeItem(USER_STATE_OWNER_KEY);
  } catch {
    // Stamp is best-effort; hydrate treats unstamped as anonymous.
  }
}

/** Favorite toggle cloud write (replace semantics in userSync). */
export function queueSaveFavorites(favorites: string[]): void {
  void import('./userSync')
    .then((m) => m.queueSaveFavorites(favorites))
    .catch(() => undefined);
}
