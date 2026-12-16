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
import { safeLocalSet, safeJsonParse } from './safe';

export const FAVORITES_STORAGE_KEY = 'sketch-favorites';

const FAVORITES_CHANGED_EVENT = 'sketch-favorites-changed';

/** Fired on every heart tap (add or remove) so the dock's احببته badge
    can do its celebratory micro-bounce (Worker F, 2026-12-10).
    detail: { id, added }. Dispatched from toggleFavorite — the single
    choke point every heart in the app goes through. */
export const FAVORITE_TOGGLED_EVENT = 'sketch:favorite-toggled';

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
    const sync = () => setFavorites(loadFavorites());
    window.addEventListener('storage', sync);
    window.addEventListener(FAVORITES_CHANGED_EVENT, sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(FAVORITES_CHANGED_EVENT, sync);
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
