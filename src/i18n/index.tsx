import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ar } from './locales/ar';
import { safeLocalSet } from '../lib/safe';

// Task A code splitting (2026-12-16): Arabic (the default) ships in the
// entry; en/fr/de/es are lazy chunks loaded on demand. Returning
// non-Arabic users get a brief theme shell instead of an Arabic flash;
// switching language loads the dictionary first, then flips, so the UI
// never shows a half-translated mix. Storefront forced providers
// (ar|en) read the module cache synchronously once loaded and trigger
// the load otherwise (t() falls back to Arabic until it lands — App
// preloads en on store/demo/studio routes so this is normally warm).

export type Language = 'ar' | 'en' | 'fr' | 'de' | 'es';
export type LocaleDict = Record<string, string>;
export type TFunction = (key: string, vars?: Record<string, string | number | undefined>) => string;

export const LANGUAGES: { code: Language; nativeName: string; dir: 'rtl' | 'ltr' }[] = [
  { code: 'ar', nativeName: 'العربية', dir: 'rtl' },
  { code: 'en', nativeName: 'English', dir: 'ltr' },
  { code: 'fr', nativeName: 'Français', dir: 'ltr' },
  { code: 'de', nativeName: 'Deutsch', dir: 'ltr' },
  { code: 'es', nativeName: 'Español', dir: 'ltr' },
];

const loadedDicts: Partial<Record<Language, LocaleDict>> = { ar };
const pendingDicts: Partial<Record<Language, Promise<LocaleDict>>> = {};

/** Load (once) and cache a locale dictionary. Arabic is always ready. */
export function loadLocale(lang: Language): Promise<LocaleDict> {
  const cached = loadedDicts[lang];
  if (cached) return Promise.resolve(cached);
  const pending = pendingDicts[lang];
  if (pending) return pending;
  const loaders: Record<Exclude<Language, 'ar'>, () => Promise<{ [k: string]: LocaleDict }>> = {
    en: () => import('./locales/en'),
    fr: () => import('./locales/fr'),
    de: () => import('./locales/de'),
    es: () => import('./locales/es'),
  };
  const promise = loaders[lang as Exclude<Language, 'ar'>]()
    .then((mod) => {
      const dict = mod[lang] ?? ar;
      loadedDicts[lang] = dict;
      return dict;
    })
    .catch(() => ar);
  pendingDicts[lang] = promise;
  return promise;
}

export const LANG_STORAGE_KEY = 'sketch-lang';

function detectInitialLang(): Language {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved && (saved === 'ar' || saved === 'en' || saved === 'fr' || saved === 'de' || saved === 'es')) {
      return saved;
    }
  } catch {}
  return 'ar';
}

interface LanguageContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: TFunction;
  /** True when the key has no translation in the current language nor in Arabic (t() returned the key itself). */
  hasKey: (key: string) => boolean;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export const LanguageProvider: React.FC<{
  children: React.ReactNode;
  /** Nested storefront scope (storeLanguage.tsx): pin t() to the STORE
   *  language (ar|en) regardless of the platform language. A forced
   *  provider never touches document lang/dir or localStorage — the
   *  outer platform provider keeps owning those. */
  forcedLang?: Language;
}> = ({ children, forcedLang }) => {
  const [ownLang, setLangState] = useState<Language>(detectInitialLang);
  const lang = forcedLang ?? ownLang;
  // Bump when a lazy dictionary lands so t()/hasKey re-read the cache.
  const [, setDictVersion] = useState(0);
  // Root provider only: hold first paint (theme shell) until a saved
  // non-Arabic dictionary is ready — no Arabic flash for returning
  // en/fr/de/es users. Forced (storefront) providers never block.
  const [initialReady, setInitialReady] = useState<boolean>(
    () => Boolean(forcedLang) || Boolean(loadedDicts[detectInitialLang()]),
  );

  useEffect(() => {
    if (loadedDicts[lang]) {
      setInitialReady(true);
      return;
    }
    let cancelled = false;
    void loadLocale(lang).then(() => {
      if (cancelled) return;
      setDictVersion((v) => v + 1);
      setInitialReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [lang]);

  useEffect(() => {
    if (forcedLang) return;
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    try {
      safeLocalSet(LANG_STORAGE_KEY, lang);
    } catch {}
  }, [lang, forcedLang]);

  const setLang = useCallback((next: Language) => {
    if (loadedDicts[next]) {
      setLangState(next);
      return;
    }
    // Load first, flip after: the UI stays fully in the old language
    // until the new dictionary is ready (no mixed-language flash).
    void loadLocale(next).then(() => {
      setDictVersion((v) => v + 1);
      setLangState(next);
    });
  }, []);

  const dict = loadedDicts[lang];

  const t = useCallback(
    (key: string, vars?: Record<string, string | number | undefined>): string => {
      let value = dict?.[key] ?? ar[key];
      if (value == null) return key;
      if (vars) {
        for (const [name, v] of Object.entries(vars)) {
          value = value.split(`{${name}}`).join(v == null ? '' : String(v));
        }
      }
      return value;
    },
    [dict],
  );

  const hasKey = useCallback(
    (key: string) => dict?.[key] != null || ar[key] != null,
    [dict],
  );

  const value = useMemo(
    () => ({ lang, setLang, t, hasKey }),
    [lang, setLang, t, hasKey],
  );

  if (!initialReady) {
    return (
      <div
        aria-hidden="true"
        className="min-h-screen bg-[#FAF9F6] dark:bg-[#0D0F12]"
      />
    );
  }

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    // Fallback for components rendered outside the provider (should not
    // happen once main.tsx wraps <App/>): Arabic strings, no-op setLang.
    const fallbackT: TFunction = (key, vars) => {
      let value = ar[key] ?? key;
      if (vars) {
        for (const [name, v] of Object.entries(vars)) {
          value = value.split(`{${name}}`).join(v == null ? '' : String(v));
        }
      }
      return value;
    };
    return { lang: 'ar', setLang: () => {}, t: fallbackT, hasKey: (k) => ar[k] != null };
  }
  return ctx;
}
