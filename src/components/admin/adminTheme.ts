// Admin OS theme = the single global platform theme (2026-12-15).
// No separate admin toggle/key: changing light/dark once in the main
// website header applies here identically. Kept as a thin adapter so
// AdminShell/OwnerAdminPage keep their existing props.
import { usePlatformTheme, type PlatformTheme } from '../../lib/platformTheme';

export type AdminTheme = PlatformTheme;
export const ADMIN_THEME_STORAGE_KEY = 'sketch_platform_theme';

export function readStoredAdminTheme(): AdminTheme {
  try {
    return window.localStorage.getItem(ADMIN_THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch { return 'light'; }
}

export function useAdminTheme(): { adminTheme: AdminTheme; toggleAdminTheme: () => void } {
  const { theme, toggleTheme } = usePlatformTheme();
  return { adminTheme: theme, toggleAdminTheme: toggleTheme };
}
