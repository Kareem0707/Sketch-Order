// Single global platform theme (2026-12-15): ONE source of truth for
// home, templates, Studio chrome, merchant portal, Admin OS, modals.
// Toggle lives ONLY in the main website header. Store-appearance
// light/dark inside Studio is customer-store design, unrelated.
import { useCallback, useEffect, useState } from 'react';
import { safeLocalSet } from './safe';

export type PlatformTheme = 'light' | 'dark';
export const PLATFORM_THEME_KEY = 'sketch_platform_theme';
const LEGACY_KEYS = ['sketch_order_theme', 'sketch_admin_theme'];
export const PLATFORM_THEME_EVENT = 'sketch:platform-theme';

export function readPlatformTheme(): PlatformTheme {
  try {
    const v = window.localStorage.getItem(PLATFORM_THEME_KEY);
    if (v === 'dark' || v === 'light') return v;
    for (const k of LEGACY_KEYS) {
      const legacy = window.localStorage.getItem(k);
      if (legacy === 'dark' || legacy === 'light') return legacy;
    }
  } catch { /* storage unavailable */ }
  return 'light';
}

export function applyPlatformTheme(theme: PlatformTheme): void {
  const el = document.documentElement;
  el.dataset.theme = theme;
  el.dataset.adminTheme = theme;
  el.setAttribute('data-admin-theme', theme);
  el.classList.toggle('dark', theme === 'dark');
  try {
    safeLocalSet(PLATFORM_THEME_KEY, theme);
    // Keep legacy keys in sync so any not-yet-migrated reader agrees.
    for (const k of LEGACY_KEYS) safeLocalSet(k, theme);
  } catch { /* session-only */ }
  window.dispatchEvent(new CustomEvent(PLATFORM_THEME_EVENT, { detail: theme }));
}

export function usePlatformTheme(): {
  theme: PlatformTheme;
  isDarkMode: boolean;
  toggleTheme: () => void;
  setTheme: (t: PlatformTheme) => void;
} {
  const [theme, setThemeState] = useState<PlatformTheme>(readPlatformTheme);
  useEffect(() => { applyPlatformTheme(theme); }, [theme]);
  // F13: if html.dark is enabled directly (audit/devtools), sync
  // React state so isDarkMode-driven cards/sections flip too —
  // otherwise inline light colours sit on dark surfaces.
  useEffect(() => {
    const el = document.documentElement;
    const sync = () => {
      const next: PlatformTheme = el.classList.contains('dark') ? 'dark' : 'light';
      setThemeState((prev) => (prev === next ? prev : next));
    };
    const obs = new MutationObserver(sync);
    obs.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  useEffect(() => {
    const onEvent = (e: Event) => {
      const v = (e as CustomEvent).detail;
      if (v === 'dark' || v === 'light') setThemeState((p) => (p === v ? p : v));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === PLATFORM_THEME_KEY && (e.newValue === 'dark' || e.newValue === 'light')) {
        setThemeState(e.newValue);
      }
    };
    window.addEventListener(PLATFORM_THEME_EVENT, onEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(PLATFORM_THEME_EVENT, onEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const setTheme = useCallback((t: PlatformTheme) => setThemeState(t), []);
  const toggleTheme = useCallback(
    () => setThemeState((p) => (p === 'dark' ? 'light' : 'dark')),
    [],
  );
  return { theme, isDarkMode: theme === 'dark', toggleTheme, setTheme };
}
