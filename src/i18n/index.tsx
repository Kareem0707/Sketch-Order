import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ar } from './locales/ar';
import { en } from './locales/en';
import { fr } from './locales/fr';
import { de } from './locales/de';
import { es } from './locales/es';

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

const LOCALES: Record<Language, LocaleDict> = { ar, en, fr, de, es };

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

  useEffect(() => {
    if (forcedLang) return;
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {}
  }, [lang, forcedLang]);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
  }, []);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number | undefined>): string => {
      const dict = LOCALES[lang];
      let value = dict[key] ?? ar[key];
      if (value == null) return key;
      if (vars) {
        for (const [name, v] of Object.entries(vars)) {
          value = value.split(`{${name}}`).join(v == null ? '' : String(v));
        }
      }
      return value;
    },
    [lang],
  );

  const hasKey = useCallback(
    (key: string) => LOCALES[lang][key] != null || ar[key] != null,
    [lang],
  );

  const value = useMemo(
    () => ({ lang, setLang, t, hasKey }),
    [lang, setLang, t, hasKey],
  );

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
