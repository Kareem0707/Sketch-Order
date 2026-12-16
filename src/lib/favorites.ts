// Shared Favorites store (Item 8, 2026-12-07).
//
// One source of truth for liked templates, persisted in localStorage under
// 'sketch-favorites' (array of template ids). Every consumer — the heart on
// TemplateCardComposition, the like button on the templates page, the
// favorites filter — reads through useFavorites() so they stay in sync
// within the tab (custom event) and across tabs (the 'storage' event).
// First visit starts EMPTY: the old showcase page pre-liked two templates
// in memory only, which was demo data, not the user's choice.

import { useCallback, useEffect, useRef, useState } from 'react';
// BUN-02: light facade — statically importing userSync here pulled
// supabase-js into the entry shell via FloatingBottomNav.
import { queueSaveFavorites, stampLocalStateOwner } from './cloudQueue';
import { ACCOUNT_SWITCHED_EVENT } from './userScope';
import { safeLocalSet, safeJsonParse } from './safe';

export const FAVORITES_STORAGE_KEY = 'sketch-favorites';

const FAVORITES_CHANGED_EVENT = 'sketch-favorites-changed';

/** Fired on every heart tap (add or remove) so the dock's احببته badge
    can do its celebratory micro-bounce (Worker F, 2026-12-10).
    detail: { id, added }. Dispatched from toggleFavorite — the single
    choke point every heart in the app goes through. */
export const FAVORITE_TOGGLED_EVENT = 'sketch:favorite-toggled';

// --- stale cloud-response guard -------------------------------------
// A signed-in un-heart writes locally at once, but a cloud sync/save
// response that was already in flight (hydrate on sign-in/boot, or
// the debounced save-state) carries the pre-toggle list and
// applyMergedState (userSync) writes it straight back over
// localStorage — the removed favorite resurrects seconds later and
// un-liking looks broken. Remember each local toggle briefly; a
// sync that contradicts a recent deliberate toggle is corrected
// (and re-saved, which re-pushes the un-heart to the cloud).
// Account switch/sign-out clears the memory so the next account's
// restored favorites are never fought.
const RECENT_TOGGLE_MS = 15_000;
const recentToggles = new Map<string, { added: boolean; at: number }>();

export function noteFavoriteToggle(id: string, added: boolean): void {
  recentToggles.set(id, { added, at: Date.now() });
}

/** Apply still-fresh local toggles over an externally written list
 *  (cloud response / other tab). Returns `loaded` unchanged when
 *  nothing contradicts a recent toggle. */
export function reconcileExternalFavorites(
  loaded: string[],
  now: number = Date.now(),
): string[] {
  let out = loaded;
  for (const [id, toggle] of recentToggles) {
    if (now - toggle.at > RECENT_TOGGLE_MS) {
      recentToggles.delete(id);
      continue;
    }
    if (toggle.added && !out.includes(id)) out = [...out, id];
    if (!toggle.added && out.includes(id)) out = out.filter((f) => f !== id);
  }
  return out;
}

export function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = safeJsonParse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === 'string');
  } catch {
    return [];
  }
}

function saveFavorites(ids: string[]): void {
  // CODE-4: stamp whose favorites these are ('' = anonymous, never
  // merged into the next account that signs in).
  stampLocalStateOwner();
  try {
    safeLocalSet(FAVORITES_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Private mode / full storage: favorites just don't persist.
  }
  // M4: cloud save-state (signed-in only, debounced). Replace mode
  // so a deliberate un-heart shrinks the cloud list too.
  queueSaveFavorites(ids);
  // The 'storage' event only fires in OTHER tabs, so notify this tab's
  // other hook instances directly.
  try {
    window.dispatchEvent(new CustomEvent(FAVORITES_CHANGED_EVENT));
  } catch {
    // Ignore — the toggling instance already updated its own state.
  }
}

export function useFavorites() {
  const [favorites, setFavorites] = useState<string[]>(() => loadFavorites());

  useEffect(() => {
    const sync = () => {
      const loaded = loadFavorites();
      const corrected = reconcileExternalFavorites(loaded);
      if (corrected !== loaded) {
        // Stale external write contradicted a deliberate toggle:
        // persist the correction (also re-pushes it to the cloud).
        // saveFavorites re-dispatches the changed event; the
        // corrected list no longer contradicts, so this terminates.
        saveFavorites(corrected);
      }
      setFavorites(corrected);
    };
    const clearRecent = () => recentToggles.clear();
    window.addEventListener('storage', sync);
    window.addEventListener(FAVORITES_CHANGED_EVENT, sync);
    window.addEventListener(ACCOUNT_SWITCHED_EVENT, clearRecent);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(FAVORITES_CHANGED_EVENT, sync);
      window.removeEventListener(ACCOUNT_SWITCHED_EVENT, clearRecent);
    };
  }, []);

  // PERF-01: toggleFavorite has a STABLE identity (ref-read latest
  // list) so memoised template cards don't all re-render on every
  // heart tap just because the callback identity changed. Reading
  // through the ref (updated synchronously below) also closes the
  // stale-closure toggle loss when two hearts tap in one tick.
  const favoritesRef = useRef(favorites);
  favoritesRef.current = favorites;
  const toggleFavorite = useCallback((id: string) => {
    const current = favoritesRef.current;
    const added = !current.includes(id);
    const next = added ? [...current, id] : current.filter((f) => f !== id);
    noteFavoriteToggle(id, added);
    favoritesRef.current = next;
    saveFavorites(next);
    setFavorites(next);
    try {
      window.dispatchEvent(
        new CustomEvent(FAVORITE_TOGGLED_EVENT, { detail: { id, added } }),
      );
    } catch {
      // Ignore — the favorite itself is already saved.
    }
  }, []);

  const isFavorite = useCallback((id: string) => favorites.includes(id), [favorites]);

  return { favorites, toggleFavorite, isFavorite };
}
