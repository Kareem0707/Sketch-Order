// Sketch Order — Navbar identity chunk (Phase 1.6 bundle).
//
// Everything identity-heavy behind the header — useMyStores
// (supabase-js + userSync + realtime), the MyStoreCard lifecycle
// UI, unsynced-order notices, the Google sign-in button and the
// account menu — lives in this module so the Navbar shell paints
// without it. The shell (Navbar.tsx) renders logo / مواقعي /
// language / theme / account / CTA from localStorage hints
// (stored Google profile + badge-count hint below), then loads
// this chunk: immediately after mount when a signed-in hint
// exists, at idle when signed out, and instantly on first
// dropdown interaction either way. Signed-in behaviour (badge,
// dropdown, account menu, sign-out, account switch) is unchanged
// once loaded; before load the dropdowns show the same loading
// copy they already showed while fetching.
import React, { useEffect, useRef } from 'react';
import { useMyStores, type MyStoreEntry } from '../hooks/useMyStores';
import type { UnsyncedLocalOrder } from '../lib/userSync';

export { MyStoreCard } from './merchant/MyStoreLifecycle';
export { UnsyncedLocalOrderNotices } from './merchant/UnsyncedLocalOrderNotice';
export {
  ClientGoogleSignIn,
  signOutClientGoogleAccount,
  switchGoogleAccount,
} from './ClientGoogleSignIn';
export { AccountMenuContent } from './MobileMenuDrawer';

export interface NavbarIdentityData {
  entries: MyStoreEntry[];
  unsyncedLocalOrders: UnsyncedLocalOrder[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/** Badge-count hint the shell paints before this chunk loads. */
export const MY_STORES_BADGE_HINT_KEY = 'sketch_my_stores_badge_hint_v1';

/**
 * Mounts the real useMyStores hook and reports its state up to the
 * shell. Renders nothing. Also persists the badge hint (keyed by
 * identity email) so the next visit's shell paints the right count
 * immediately instead of flashing 0.
 */
export const MyStoresBridge: React.FC<{
  onData: (data: NavbarIdentityData) => void;
}> = ({ onData }) => {
  const { entries, unsyncedLocalOrders, loading, error, identity, refresh } =
    useMyStores();

  // Stable refresh identity for the shell (the hook's own callback
  // may change identity; the shell compares reported fields).
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const stableRefreshRef = useRef<() => Promise<void>>(() =>
    refreshRef.current(),
  );

  const onDataRef = useRef(onData);
  onDataRef.current = onData;
  useEffect(() => {
    onDataRef.current({
      entries,
      unsyncedLocalOrders,
      loading,
      error,
      refresh: stableRefreshRef.current,
    });
  }, [entries, unsyncedLocalOrders, loading, error]);

  useEffect(() => {
    if (loading) return;
    try {
      localStorage.setItem(
        MY_STORES_BADGE_HINT_KEY,
        JSON.stringify({ email: identity.email ?? '', count: entries.length }),
      );
    } catch {
      // Hint is best-effort paint only.
    }
  }, [loading, entries.length, identity.email]);

  return null;
};
