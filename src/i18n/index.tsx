import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { safeLocalSet } from '../lib/safe';
import { parseRoute } from '../lib/routing';
import { hasExplicitPreviewParam } from '../lib/previewChrome';

// Task A code splitting (2026-12-16): en/fr/de/es are lazy chunks.
// Pass B: Arabic is lazy too — the 200KB-source dictionary was the
// biggest single item in the entry every store visitor downloads.
// The root provider holds a theme shell until the platform
// dictionary lands (no key flash), EXCEPT on a store landing, where
// the platform dictionary is never loaded at all: the storefront's
// handful of t() keys are covered by STORE_T_FALLBACK below (st()
// carries the rest), and navigating store -> platform loads the
// dictionary on the hash change. BUN-03: en is NOT prewarmed on
// store/demo/studio/templates routes either.

/**
 * L1 (Stage 3): public languages are Arabic + English ONLY.
 * fr/de/es dictionaries stay in ./locales for parity/future use but
 * are never offered, never lazy-loaded (no import() references them,
 * so they drop out of the bundle entirely), and any legacy
 * ?lang=fr|de|es or stored fr|de|es choice maps to English.
 */
export type Language = 'ar' | 'en';
/** Legacy codes that may still arrive via URL/storage; all map to en. */
export type LegacyLanguage = Language | 'fr' | 'de' | 'es';
export type LocaleDict = Record<string, string>;
export type TFunction = (key: string, vars?: Record<string, string | number | undefined>) => string;

export const LANGUAGES: { code: Language; nativeName: string; dir: 'rtl' | 'ltr' }[] = [
  { code: 'ar', nativeName: 'العربية', dir: 'rtl' },
  { code: 'en', nativeName: 'English', dir: 'ltr' },
];

/** Normalize any incoming language value to a public language:
 *  ar stays ar; en/fr/de/es (legacy) become en; anything else null. */
export function normalizeLanguage(
  v: string | null | undefined,
): Language | null {
  if (v === 'ar') return 'ar';
  if (v === 'en' || v === 'fr' || v === 'de' || v === 'es') return 'en';
  return null;
}

const loadedDicts: Partial<Record<Language, LocaleDict>> = {};
const pendingDicts: Partial<Record<Language, Promise<LocaleDict>>> = {};

/**
 * The only t() keys storefront chrome (BottomBarSystem /
 * StorefrontHeader) reads. Inlined so a store visit downloads NO
 * platform dictionary in either store language; values mirror
 * locales/ar.ts + locales/en.ts — keep in sync when editing those.
 */
const STORE_T_FALLBACK: Partial<Record<Language, LocaleDict>> = {
  ar: {
    'studio.027': 'سلة التسوق',
    'storefrontHeader.search': 'ابحث في المتجر...',
    'mockup.008': 'بحث',
    'bottomBar.checkoutNow': 'إتمام الطلب الآن',
    'storeLayout.menu': 'القائمة',
    // BottomBarSystem aria-labels (bottomBar.<style>) render on
    // public stores where no platform dictionary is downloaded —
    // without these they showed the raw dot-key to screen readers.
    'bottomBar.appleLiquidGlass': 'زجاج سائل (آبل)',
    'bottomBar.splitDynamicIsland': 'جزيرة ديناميكية منفصلة',
    'bottomBar.centerFabDock': 'رصيف زر عائم وسط',
    'bottomBar.darkObsidianPill': 'كبسولة أوبسيديان داكنة',
    'bottomBar.morphingPillTabs': 'تبويبات كبسولة متحولة',
    'bottomBar.checkoutCommandBar': 'شريط أوامر إتمام الشراء',
    'bottomBar.editorialInkRule': 'شريط تحريري بحبر',
    'bottomBar.frostedEdgeSheet': 'لوح زجاجي مثلج',
    'bottomBar.curvedCradleDock': 'رصيف منحني بمهد',
    'bottomBar.minimalGestureStrip': 'شريط إيماءات بسيط',
  },
  en: {
    'studio.027': 'Shopping cart',
    'storefrontHeader.search': 'Search the store...',
    'mockup.008': 'Search',
    'bottomBar.checkoutNow': 'Checkout now',
    'storeLayout.menu': 'Menu',
    'bottomBar.appleLiquidGlass': 'Apple liquid glass',
    'bottomBar.splitDynamicIsland': 'Split dynamic island',
    'bottomBar.centerFabDock': 'Center FAB dock',
    'bottomBar.darkObsidianPill': 'Dark obsidian pill',
    'bottomBar.morphingPillTabs': 'Morphing pill tabs',
    'bottomBar.checkoutCommandBar': 'Checkout command bar',
    'bottomBar.editorialInkRule': 'Editorial ink rule',
    'bottomBar.frostedEdgeSheet': 'Frosted edge sheet',
    'bottomBar.curvedCradleDock': 'Curved cradle dock',
    'bottomBar.minimalGestureStrip': 'Minimal gesture strip',
  },
};

/**
 * True when the current URL is a public live-store landing.
 * M1: resolved through the single route parser (an explicit hash
 * wins over legacy query params, so /?store=x#/templates is a
 * platform page that MUST load its dictionary — the old prefix
 * checks left it rendering raw keys). An explicit ?preview=1
 * opt-in is not a bare store landing either: the preview toolbar
 * it reveals is platform chrome and needs the full dictionary.
 */
function isStoreLanding(): boolean {
  try {
    const { hash, search, pathname } = window.location;
    if (hasExplicitPreviewParam(search || '', hash || '')) return false;
    return parseRoute(hash || '', search || '', pathname || '/').kind === 'store';
  } catch {
    return false;
  }
}

/** DEV-only missing-key warning, once per key (prod stays silent
 *  and t() returns '' — never the raw dot-key). */
const warnedMissingKeys = new Set<string>();
function warnMissingKey(key: string, lang: Language): void {
  if (!import.meta.env.DEV || warnedMissingKeys.has(key)) return;
  warnedMissingKeys.add(key);
  console.warn(`[i18n] missing key "${key}" for lang "${lang}"`);
}

/** Load (once) and cache a locale dictionary. */
export function loadLocale(lang: Language): Promise<LocaleDict> {
  const cached = loadedDicts[lang];
  if (cached) return Promise.resolve(cached);
  const pending = pendingDicts[lang];
  if (pending) return pending;
  const loaders: Record<Language, () => Promise<{ [k: string]: LocaleDict }>> = {
    ar: () => import('./locales/ar'),
    en: () => import('./locales/en'),
    // fr/de/es: intentionally no loader (L1) — files kept for parity,
    // zero bundle cost, unreachable from the public UI.
  };
  const promise = loaders[lang]()
    .then((mod) => {
      const dict = mod[lang];
      // BUN-04: a chunk that resolves without its dictionary is a
      // failure, not Arabic — never cache ar under another language.
      if (!dict || Object.keys(dict).length === 0) {
        throw new Error(`locale chunk missing dictionary: ${lang}`);
      }
      loadedDicts[lang] = dict;
      return dict;
    })
    .catch(() => loadedDicts.ar ?? {})
    .finally(() => {
      // BUN-04: clear the pending slot either way. On failure the
      // caller still gets the Arabic fallback for THIS attempt, but
      // the next loadLocale(lang) retries the chunk instead of
      // serving the cached failure as Arabic forever.
      if (pendingDicts[lang] === promise) delete pendingDicts[lang];
    });
  pendingDicts[lang] = promise;
  return promise;
}

export const LANG_STORAGE_KEY = 'sketch-lang';

/** LOC-1 + L1: ?lang= wins (shareable), then the saved device choice.
 *  Legacy fr/de/es in either place map to en; the provider effect
 *  then rewrites storage + URL to the normalized value. */
function detectInitialLang(): Language {
  try {
    const fromUrl = normalizeLanguage(
      new URLSearchParams(window.location.search).get('lang'),
    );
    if (fromUrl) return fromUrl;
  } catch {}
  try {
    const saved = normalizeLanguage(localStorage.getItem(LANG_STORAGE_KEY));
    if (saved) return saved;
  } catch {}
  return 'ar';
}

// LOC-2: document title + meta/OG localize with the platform
// language (ar/en; L1). Synced on every lang change for platform
// surfaces; store landings own their title/meta (see effect below).
export const LOCALE_META: Record<
  Language,
  { title: string; description: string; ogLocale: string }
> = {
  ar: {
    title: 'سكتش أوردر • متجرك مرسوم بقلمك',
    description:
      'تقسيمة عصرية بتجمع بين روح الرسم اليدوي وفيديو تفاعلي حي. ودّع زحمة رسائل الواتس واستلم متجرك المستقل باللينك الخاص في أقل من 15 دقيقة!',
    ogLocale: 'ar_EG',
  },
  en: {
    title: 'Sketch Order • Your store, drawn by your pen',
    description:
      'Own your independent online store with your own link in under 15 minutes — one payment, no monthly subscription, InstaPay and Vodafone Cash ready.',
    ogLocale: 'en_US',
  },
};

function applyLocaleMeta(lang: Language): void {
  try {
    const meta = LOCALE_META[lang];
    document.title = meta.title;
    const set = (selector: string, value: string) => {
      document.querySelector(selector)?.setAttribute('content', value);
    };
    set('meta[name="description"]', meta.description);
    set('meta[property="og:title"]', meta.title);
    set('meta[property="og:description"]', meta.description);
    set('meta[property="og:locale"]', meta.ogLocale);
    set('meta[name="twitter:title"]', meta.title);
    set('meta[name="twitter:description"]', meta.description);
  } catch {}
}

/** LOC-1: keep ?lang= in the URL (replaceState — no history spam,
 *  hash route preserved) so links share in the chosen language. */
function syncLangToUrl(lang: Language): void {
  try {
    const url = new URL(window.location.href);
    if (lang === 'ar') url.searchParams.delete('lang');
    else url.searchParams.set('lang', lang);
    window.history.replaceState(null, '', url.toString());
  } catch {}
}

interface LanguageContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: TFunction;
  /** True when the key resolves through the t() fallback chain
   *  (active -> ar -> en -> store fallback). Missing keys make t()
   *  return '' in prod, never the raw dot-key. */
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
  // English users. Forced (storefront) providers never block.
  const [initialReady, setInitialReady] = useState<boolean>(
    () =>
      Boolean(forcedLang) ||
      isStoreLanding() ||
      Boolean(loadedDicts[detectInitialLang()]),
  );

  useEffect(() => {
    // Forced storefront scope: never download a platform dictionary
    // for the store's five t() keys (STORE_T_FALLBACK covers them;
    // an already-loaded platform dict is still read via t()).
    if (forcedLang) return;
    // Store landing: the platform dictionary loads only if the
    // visitor navigates into the platform (hashchange below).
    if (isStoreLanding() && !loadedDicts[lang]) return;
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
  }, [lang, forcedLang]);

  // Store -> platform navigation in the same tab: load the platform
  // dictionary then (it was deliberately skipped on the store).
  useEffect(() => {
    if (forcedLang) return;
    const onHash = () => {
      if (isStoreLanding()) return;
      // Leaving a public store for the platform: platform title/meta
      // and ?lang= sync resume (they are skipped on the store, where
      // the store's own title owns the tab).
      applyLocaleMeta(lang);
      syncLangToUrl(lang);
      if (loadedDicts[lang]) return;
      void loadLocale(lang).then(() => setDictVersion((v) => v + 1));
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [lang, forcedLang]);

  useEffect(() => {
    if (forcedLang) return;
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    // M1: on a public store landing the store owns title/meta and
    // its URL — platform meta + ?lang= rewriting raced the store
    // title effect and mutated shared store links.
    if (!isStoreLanding()) {
      applyLocaleMeta(lang);
      syncLangToUrl(lang);
    }
    try {
      safeLocalSet(LANG_STORAGE_KEY, lang);
    } catch {}
  }, [lang, forcedLang]);

  // LOC-1: cross-tab sync — switching language in one tab flips the
  // others (storage event fires only in OTHER tabs, so no loop).
  useEffect(() => {
    if (forcedLang) return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== LANG_STORAGE_KEY) return;
      const next = normalizeLanguage(event.newValue);
      if (!next) return;
      void loadLocale(next).then(() => {
        setDictVersion((v) => v + 1);
        setLangState(next);
      });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [forcedLang]);

  // BUN-04: monotonic request id — only the LATEST setLang may flip.
  // Picking en then ar quickly (or back to a loaded language) must not
  // let the slower chunk land last and override the user's choice.
  const langRequestRef = useRef(0);
  const setLang = useCallback((rawNext: Language) => {
    const next = normalizeLanguage(rawNext) ?? 'ar';
    const request = ++langRequestRef.current;
    if (loadedDicts[next]) {
      setLangState(next);
      return;
    }
    // Load first, flip after: the UI stays fully in the old language
    // until the new dictionary is ready (no mixed-language flash).
    // On load failure loadLocale resolves the Arabic fallback and
    // clears its pending slot; flipping to `next` then renders the
    // Arabic fallback under that lang (t() falls back per-key) and a
    // later setLang(next) retries the chunk.
    void loadLocale(next).then(() => {
      if (langRequestRef.current !== request) return;
      setDictVersion((v) => v + 1);
      setLangState(next);
    });
  }, []);

  const dict = loadedDicts[lang];

  const t = useCallback(
    (key: string, vars?: Record<string, string | number | undefined>): string => {
      // M1 lookup chain: active -> ar -> en -> inlined store
      // fallback -> ''. A missing key NEVER renders its raw
      // dot-key in prod (DEV warns once per key instead).
      let value =
        dict?.[key] ??
        loadedDicts.ar?.[key] ??
        loadedDicts.en?.[key] ??
        STORE_T_FALLBACK[lang]?.[key] ??
        STORE_T_FALLBACK.ar?.[key] ??
        STORE_T_FALLBACK.en?.[key];
      if (value == null) {
        warnMissingKey(key, lang);
        return '';
      }
      if (vars) {
        for (const [name, v] of Object.entries(vars)) {
          value = value.split(`{${name}}`).join(v == null ? '' : String(v));
        }
      }
      return value;
    },
    [dict, lang],
  );

  const hasKey = useCallback(
    (key: string) =>
      dict?.[key] != null ||
      loadedDicts.ar?.[key] != null ||
      loadedDicts.en?.[key] != null ||
      STORE_T_FALLBACK[lang]?.[key] != null ||
      STORE_T_FALLBACK.ar?.[key] != null ||
      STORE_T_FALLBACK.en?.[key] != null,
    [dict, lang],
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
      let value =
        loadedDicts.ar?.[key] ??
        loadedDicts.en?.[key] ??
        STORE_T_FALLBACK.ar?.[key] ??
        STORE_T_FALLBACK.en?.[key];
      if (value == null) {
        warnMissingKey(key, 'ar');
        return '';
      }
      if (vars) {
        for (const [name, v] of Object.entries(vars)) {
          value = value.split(`{${name}}`).join(v == null ? '' : String(v));
        }
      }
      return value;
    };
    return { lang: 'ar', setLang: () => {}, t: fallbackT, hasKey: (k) => loadedDicts.ar?.[k] != null || loadedDicts.en?.[k] != null || STORE_T_FALLBACK.ar?.[k] != null || STORE_T_FALLBACK.en?.[k] != null };
  }
  return ctx;
}
