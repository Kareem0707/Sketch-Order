// Admin OS light/dark theme (2026-12-15).
//
// The admin panel has its OWN theme, independent of the platform
// storefront dark mode (html.dark): the old top-bar moon button was
// wired to the platform toggle, which changed nothing visible inside
// the hardcoded-light admin — it looked dead. This hook owns the
// admin theme instead:
//
//   - persisted in localStorage under 'sketch_admin_theme'
//   - default 'light' (the established Admin OS palette)
//   - applied as data-admin-theme="light|dark" on the admin root
//     (gate + shell + sibling modals) and styled by the scoped
//     stylesheet ./adminTheme.css, imported by AdminShell. Nothing
//     here touches html.dark, so storefront/platform dark mode is
//     completely unaffected in either direction.
import { useCallback, useEffect, useState } from 'react';

export type AdminTheme = 'light' | 'dark';

export const ADMIN_THEME_STORAGE_KEY = 'sketch_admin_theme';

export function readStoredAdminTheme(): AdminTheme {
  try {
    return window.localStorage.getItem(ADMIN_THEME_STORAGE_KEY) === 'dark'
      ? 'dark'
      : 'light';
  } catch {
    return 'light';
  }
}

export function useAdminTheme(): {
  adminTheme: AdminTheme;
  toggleAdminTheme: () => void;
} {
  // Lazy init from storage so a dark-admin reload paints dark on the
  // first frame (no white flash through the light gate/shell).
  const [adminTheme, setAdminTheme] = useState<AdminTheme>(readStoredAdminTheme);

  useEffect(() => {
    try {
      window.localStorage.setItem(ADMIN_THEME_STORAGE_KEY, adminTheme);
    } catch {
      // Storage unavailable (private mode): theme still applies for
      // this session, it just will not persist.
    }
  }, [adminTheme]);

  // Keep two open admin tabs in step.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === ADMIN_THEME_STORAGE_KEY) {
        setAdminTheme(e.newValue === 'dark' ? 'dark' : 'light');
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const toggleAdminTheme = useCallback(() => {
    setAdminTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  return { adminTheme, toggleAdminTheme };
}
