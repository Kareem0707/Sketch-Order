// Shared Favorites store (Item 8, 2026-12-07).
//
// One source of truth for liked templates, persisted in localStorage under
// 'sketch-favorites' (array of template ids). Every consumer — the heart on
// TemplateCardComposition, the like button on the templates page, the
// favorites filter — reads through useFavorites() so they stay in sync
// within the tab (custom event) and across tabs (the 'storage' event).
// First visit starts EMPTY: the old showcase page pre-liked two templates
// in memory only, which was demo data, not the user's choice.

import { useCallback, useEffect, useState } from 'react';

export const FAVORITES_STORAGE_KEY = 'sketch-favorites';

const FAVORITES_CHANGED_EVENT = 'sketch-favorites-changed';

export function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === 'string');
  } catch {
    return [];
  }
}

function saveFavorites(ids: string[]): void {
  try {
    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Private mode / full storage: favorites just don't persist.
  }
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

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id];
      saveFavorites(next);
      return next;
    });
  }, []);

  const isFavorite = useCallback((id: string) => favorites.includes(id), [favorites]);

  return { favorites, toggleFavorite, isFavorite };
}
