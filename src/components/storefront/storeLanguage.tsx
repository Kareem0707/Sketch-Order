// ---------------------------------------------------------------------------
// Storefront language (ar | en) — the merchant-chosen language of the
// BOUGHT storefront, independent of the Sketch Order platform language.
//
// Config: CustomStoreConfig.storeLanguage ('ar' | 'en', absent -> 'ar',
// so every existing store renders exactly as before). It travels
// Studio draft -> order (customStoreConfig, wholesale JSON in
// website_orders.store_config) -> approval stamp (OwnerAdminPage) ->
// tenant_stores.store_config -> TenantLiveStore, exactly like
// layoutPreset / motionEffects. No schema change, no API change
// (orders-submit spreads the config wholesale).
//
// Rendering: StoreLanguageProvider wraps a storefront root. It
//   1. nests a forced LanguageProvider (i18n) so every existing t()
//      string inside the storefront (Studio preview, demo
//      TemplateLiveStorefront, StorefrontHeader, BottomBarSystem)
//      renders in the STORE language, not the platform language;
//   2. provides st() for the hardcoded-Arabic storefront surfaces
//      (TenantLiveStore, StoreProductPage, CartCheckoutSheet,
//      QuickViewDrawer). st() is keyed by the Arabic source string:
//      st('أضف للسلة') -> 'Add to cart' in en, the Arabic itself in ar
//      (and for any string with no EN entry — merchant data like
//      category / product names passes through untouched).
// The root element itself gets dir/lang/data-store-language from
// storeLangAttrs() (or the provider's render-prop-free helpers below):
// en -> LTR layout, ar -> RTL (today's behaviour).
//
// Mixed-direction text (brand / product names inside a sentence of the
// other language) is isolated with <Bdi> (the <bdi> element), so an
// Arabic product name in an English store (or vice versa) never
// reorders the surrounding punctuation/numbers.
// ---------------------------------------------------------------------------

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { LanguageProvider } from '../../i18n';

export type StoreLanguage = 'ar' | 'en';

/** Resolve the config field; anything but explicit 'en' is Arabic. */
export function resolveStoreLanguage(
  config?: { storeLanguage?: string } | null,
): StoreLanguage {
  return config?.storeLanguage === 'en' ? 'en' : 'ar';
}

export function storeDir(lang: StoreLanguage): 'rtl' | 'ltr' {
  return lang === 'en' ? 'ltr' : 'rtl';
}

/** Root-element attributes for a storefront in `lang`. */
export function storeLangAttrs(lang: StoreLanguage): {
  dir: 'rtl' | 'ltr';
  lang: StoreLanguage;
  'data-store-language': StoreLanguage;
} {
  return { dir: storeDir(lang), lang, 'data-store-language': lang };
}

// STORE_EN (the EN dictionary) lives in ./storeLanguageEn.ts and is
// lazy-loaded only for English stores (bundle trim 2026-12-23): an
// Arabic store never downloads it. English surfaces preload it
// before first en render — TenantLiveStore during its async store
// load, the pill/toggle before flipping — and StoreLanguageProvider
// loads + re-renders as a safety net, so en copy is identical to
// the old static dictionary (no parity change, no Arabic flash on
// the live store).
let storeEnDict: Record<string, string> | null = null;
let storeEnPromise: Promise<Record<string, string>> | null = null;

/** Load (once) the EN dictionary chunk; resolves to the dictionary. */
export function loadStoreEn(): Promise<Record<string, string>> {
  if (storeEnDict) return Promise.resolve(storeEnDict);
  storeEnPromise ??= import('./storeLanguageEn')
    .then((m) => {
      storeEnDict = m.STORE_EN;
      return storeEnDict;
    })
    .catch(() => {
      // Chunk failed (offline / stale deploy): st() falls back to
      // the Arabic source, exactly like a missing dictionary entry.
      // Clear the promise so a later flip retries.
      storeEnPromise = null;
      return {};
    });
  return storeEnPromise;
}

/** True once the EN dictionary chunk has landed. */
export function isStoreEnLoaded(): boolean {
  return storeEnDict !== null;
}

export type StoreTFunction = (arabicSource: string) => string;

/** Currency label for the store language: ج.م <-> EGP, anything else
 *  (merchant-set currency text) passes through untouched. */
export function storeCurrencyLabel(currency: string, lang: StoreLanguage): string {
  if (lang === 'en' && currency.trim() === 'ج.م') return 'EGP';
  if (lang === 'ar' && currency.trim() === 'EGP') return 'ج.م';
  return currency;
}

/** Localize the currency token inside an already-formatted price
 *  string (formatPrice props built from storeConfig.currency). */
export function localizeCurrencyText(text: string, lang: StoreLanguage): string {
  return lang === 'en' ? text.split('ج.م').join('EGP') : text;
}

/** st() for a known language, for components that own the config and
 *  render the provider around their children (TenantLiveStore). */
export function storeT(lang: StoreLanguage): StoreTFunction {
  return (arabicSource) =>
    lang === 'en' ? storeEnDict?.[arabicSource] ?? arabicSource : arabicSource;
}

interface StoreLanguageContextValue {
  lang: StoreLanguage;
  dir: 'rtl' | 'ltr';
  /** Translate a hardcoded-Arabic storefront string; ar = identity. */
  st: StoreTFunction;
}

const StoreLanguageContext = createContext<StoreLanguageContextValue | null>(null);

/**
 * Wrap a storefront root. `lang` comes from
 * resolveStoreLanguage(config) (Studio preview / live store) or a
 * local toggle state (demo route). Also nests the forced platform
 * LanguageProvider so t() strings follow the store language.
 */
export const StoreLanguageProvider: React.FC<{
  lang: StoreLanguage;
  children: React.ReactNode;
}> = ({ lang, children }) => {
  // Safety net for surfaces that mount already-English without a
  // preload (Studio preview / demo): load the dictionary chunk and
  // re-render once it lands. Live-store + pill flips preload first,
  // so this is a no-op there.
  const [, setEnReadyTick] = useState(0);
  useEffect(() => {
    if (lang !== 'en' || isStoreEnLoaded()) return;
    let cancelled = false;
    void loadStoreEn().then(() => {
      if (!cancelled) setEnReadyTick((t) => t + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [lang]);
  const enLoaded = isStoreEnLoaded();
  const st = useCallback<StoreTFunction>(
    (arabicSource) =>
      lang === 'en' ? storeEnDict?.[arabicSource] ?? arabicSource : arabicSource,
    // enLoaded in deps: st identity flips when the chunk lands so
    // context consumers re-render with translated copy.
    [lang, enLoaded],
  );
  const value = useMemo<StoreLanguageContextValue>(
    () => ({ lang, dir: storeDir(lang), st }),
    [lang, st],
  );
  return (
    <StoreLanguageContext.Provider value={value}>
      <LanguageProvider forcedLang={lang}>{children}</LanguageProvider>
    </StoreLanguageContext.Provider>
  );
};

/** Default (no provider) = Arabic, identity st — existing surfaces unchanged. */
export function useStoreLanguage(): StoreLanguageContextValue {
  const ctx = useContext(StoreLanguageContext);
  if (ctx) return ctx;
  return { lang: 'ar', dir: 'rtl', st: (s) => s };
}

/** Bidi isolation for mixed-direction merchant text (brand/product names). */
export const Bdi: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className,
}) => <bdi className={className}>{children}</bdi>;

/**
 * Single compact language pill (Module 3 mobile headers): one 28px
 * button labelled with the OTHER language (EN while Arabic, ع while
 * English) — tapping flips ar<->en. Replaces the dual segmented pill
 * inside storefront headers / preview bars, where عربي|English ate
 * ~110px of a 390px row and pushed brand/cart/menu into overflow.
 */
export const StoreLanguagePill: React.FC<{
  value: StoreLanguage;
  onChange?: (lang: StoreLanguage) => void;
  dark?: boolean;
  className?: string;
  style?: React.CSSProperties;
}> = ({ value, onChange, dark, className = '', style }) => {
  const next: StoreLanguage = value === 'ar' ? 'en' : 'ar';
  const cls = `flex h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded-full border px-2 text-[11px] leading-none font-black whitespace-nowrap transition-colors ${
    dark
      ? 'border-white/25 bg-white/10 text-white hover:border-white/50'
      : 'border-black/15 bg-black/5 hover:border-black/35'
  } ${className}`;
  // No onChange (static cover / scaled desktop stage): decorative span,
  // never a dead button a visitor can tap with nothing happening.
  if (!onChange) {
    return (
      <span aria-hidden="true" data-store-language-pill={value} className={cls} style={style}>
        {next === 'en' ? 'EN' : 'AR'}
      </span>
    );
  }
  return (
    <button
      type="button"
      data-store-language-pill={value}
      aria-label={next === 'en' ? 'Switch to English' : 'التبديل إلى العربية'}
      onClick={() => {
        // Preload the EN dictionary before flipping so the store
        // never flashes Arabic chrome in LTR (chunk is small/local).
        if (next === 'en' && !isStoreEnLoaded()) {
          void loadStoreEn().then(() => onChange(next));
        } else {
          onChange(next);
        }
      }}
      className={cls}
      style={style}
    >
      {next === 'en' ? 'EN' : 'AR'}
    </button>
  );
};

/**
 * Segmented عربي | English switcher. Used in the Studio settings panel
 * (writes config.storeLanguage) and on the demo route (local state).
 * Labels are intentionally NOT translated: each option names itself.
 */
export const StoreLanguageToggle: React.FC<{
  value: StoreLanguage;
  onChange: (lang: StoreLanguage) => void;
  dark?: boolean;
  /** Platform UI language for the option labels: an English Studio
   *  shows Arabic/English (zero Arabic), an Arabic Studio عربي/English. */
  uiLang?: StoreLanguage;
}> = ({ value, onChange, dark, uiLang = 'ar' }) => (
  <div
    role="group"
    aria-label={uiLang === 'en' ? 'Store language' : 'لغة المتجر'}
    data-store-language-toggle
    className={`inline-flex shrink-0 items-center rounded-full border-2 p-0.5 ${
      dark ? 'border-white/25 bg-white/10' : 'border-black/15 bg-black/5'
    }`}
  >
    {(
      [
        ['ar', uiLang === 'en' ? 'Arabic' : 'عربي'],
        ['en', 'English'],
      ] as [StoreLanguage, string][]
    ).map(([code, label]) => (
      <button
        key={code}
        type="button"
        data-store-language-option={code}
        aria-pressed={value === code}
        onClick={() => {
          if (code === 'en' && !isStoreEnLoaded()) {
            void loadStoreEn().then(() => onChange(code));
          } else {
            onChange(code);
          }
        }}
        className={`min-h-11 rounded-full px-3 py-1 text-[11px] leading-none font-black whitespace-nowrap transition-colors ${
          value === code
            ? 'bg-[#D9722B] text-white'
            : dark
              ? 'text-white/80 hover:text-white'
              : 'text-black/70 hover:text-black'
        }`}
      >
        {label}
      </button>
    ))}
  </div>
);
