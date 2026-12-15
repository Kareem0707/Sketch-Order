// Dynamic store fonts + accent tokens (Module 4, 2026-12-15).
//
// The Studio font picker (FullPageStoreStudio FONT_FAMILIES) and the
// template metas name CSS font-family stacks such as
// "'Almarai', 'Cairo', sans-serif". index.html preloads the common
// families in one combined Google Fonts link, but a bought store /
// Studio preview must not depend on that link staying complete:
// ensureGoogleFontLoaded() injects a per-family CSS2 <link> for any
// known family in a stack that is not already loaded, idempotently
// (a family already present via index.html's combined link or a
// previous injection is never injected twice).
//
// storeThemeVars() is the single binding every storefront root
// (Studio preview generic + paradigm, TenantLiveStore generic +
// paradigm + product page) spreads into its root style:
//   fontFamily              var(--store-font-family) — descendants
//                           inherit the merchant/template font
//   --store-font-family     the resolved stack itself
//   --store-font            legacy alias (index.css heading rule and
//                           older components read this name)
//   --store-accent          config.accentColor (raw, as picked)
//   --store-accent-ink      readable text colour on --store-accent
//   --store-accent-soft     --store-accent at 12% alpha (washes)
//   --store-accent-secondary{,-ink,-soft}
//                           only when a secondary accent is supplied;
//                           consumers fall back to --store-accent
//                           (e.g. Inferno's basil slots).
// Per-word TextHighlightRule fontFamily overrides are NOT touched by
// this: they are inline styles on the styled phrase and keep winning
// over the inherited store font, by design.

import { contrastTextOn, withAlpha } from './theme-contrast';

const css2 = (family: string, axis: string): string =>
  `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:${axis}&display=swap`;

/**
 * Canonical family name -> Google Fonts CSS2 URL. Covers every Studio
 * picker font plus the display families template metas / highlight
 * rules use (Amiri, Playfair Display, Plus Jakarta Sans). Weights
 * mirror index.html's combined link so a dynamically injected family
 * renders identically to the preloaded one.
 */
export const DYNAMIC_FONT_CSS2: Record<string, string> = {
  Cairo: css2('Cairo', 'wght@400;600;700;800;900'),
  Tajawal: css2('Tajawal', 'wght@400;500;700;800'),
  Almarai: css2('Almarai', 'wght@400;700;800'),
  Alexandria: css2('Alexandria', 'wght@400;600;700;800'),
  'Readex Pro': css2('Readex Pro', 'wght@400;500;600;700'),
  Marhey: css2('Marhey', 'wght@500;700'),
  'Noto Naskh Arabic': css2('Noto Naskh Arabic', 'wght@400;500;600;700'),
  'Noto Kufi Arabic': css2('Noto Kufi Arabic', 'wght@400;600;700;800'),
  'El Messiri': css2('El Messiri', 'wght@400;500;600;700'),
  'IBM Plex Sans Arabic': css2('IBM Plex Sans Arabic', 'wght@400;500;600;700'),
  'Baloo Bhaijaan 2': css2('Baloo Bhaijaan 2', 'wght@500;600;700;800'),
  Changa: css2('Changa', 'wght@600;700;800'),
  Amiri: css2('Amiri', 'ital,wght@0,400;0,700;1,400;1,700'),
  'Playfair Display': css2(
    'Playfair Display',
    'ital,wght@0,500;0,600;0,700;0,800;1,500;1,600;1,700',
  ),
  'Plus Jakarta Sans': css2('Plus Jakarta Sans', 'wght@400;500;600;700;800'),
  // Latin display families template metas + design worlds name as the
  // FIRST stack entry (Archivo/Inter/Poppins/Jost/Anton/Cormorant/
  // Quicksand) and the platform heading fallbacks (Caveat/Lalezar,
  // index.css). Audit C (2026-12-15): these nine were missing, so a
  // bought store depended solely on index.html's combined link.
  Archivo: css2('Archivo', 'wght@400;500;600;700;800;900'),
  Inter: css2('Inter', 'wght@400;500;600;700;800'),
  Poppins: css2('Poppins', 'wght@400;500;600;700;800'),
  Jost: css2('Jost', 'wght@400;500;600;700'),
  Anton: css2('Anton', 'wght@400'),
  'Cormorant Garamond': css2('Cormorant Garamond', 'wght@500;600;700'),
  Quicksand: css2('Quicksand', 'wght@400;500;600;700'),
  Caveat: css2('Caveat', 'wght@600;700'),
  Lalezar: css2('Lalezar', 'wght@400'),
};

/** Lower-cased lookup incl. the short names specs/copy use. */
const CANONICAL_BY_LOWER: Record<string, string> = {
  ...Object.fromEntries(Object.keys(DYNAMIC_FONT_CSS2).map((name) => [name.toLowerCase(), name])),
  playfair: 'Playfair Display',
  'plus jakarta': 'Plus Jakarta Sans',
  'noto naskh': 'Noto Naskh Arabic',
  'noto kufi': 'Noto Kufi Arabic',
  baloo: 'Baloo Bhaijaan 2',
  'baloo bhaijaan': 'Baloo Bhaijaan 2',
  cormorant: 'Cormorant Garamond',
};

/** Canonical Google Fonts family for a stack entry, or null when the
 *  entry is a generic/system family or a font we do not load. */
export function canonicalFontFamily(entry: string): string | null {
  const cleaned = entry.replace(/['"]/g, '').trim().toLowerCase();
  return CANONICAL_BY_LOWER[cleaned] ?? null;
}

/** Split a CSS font-family stack into its entries (quotes stripped). */
export function parseFontStack(stack: string | null | undefined): string[] {
  if (!stack) return [];
  return stack
    .split(',')
    .map((entry) => entry.replace(/['"]/g, '').trim())
    .filter(Boolean);
}

/** CSS2 URL for one family name (aliases resolved), or null. */
export function googleFontCss2Url(family: string): string | null {
  const canonical = canonicalFontFamily(family);
  return canonical ? DYNAMIC_FONT_CSS2[canonical] : null;
}

/**
 * Ensure every known family in `stackOrFamily` (a full CSS stack or a
 * single family name) has a Google Fonts stylesheet in the document.
 * Idempotent: families already loaded — via index.html's combined
 * link (detected by the `family=Name` token in its href) or a prior
 * injection (data-dynamic-font marker) — are skipped, so calling this
 * on every preview render / font change never duplicates links.
 * Returns the canonical family names that are loaded after the call.
 * No-ops outside the browser.
 */
export function ensureGoogleFontLoaded(
  stackOrFamily: string | null | undefined,
): string[] {
  const families = [
    ...new Set(
      parseFontStack(stackOrFamily)
        .map(canonicalFontFamily)
        .filter((name): name is string => name !== null),
    ),
  ];
  if (families.length === 0 || typeof document === 'undefined') return families;

  const existingHrefs = Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
    (link) => link.getAttribute('href') ?? '',
  );
  for (const family of families) {
    const token = `family=${family.replace(/ /g, '+')}`;
    const alreadyLoaded =
      document.querySelector(`link[data-dynamic-font="${family}"]`) !== null ||
      existingHrefs.some((href) => href.includes(token));
    if (alreadyLoaded) continue;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = DYNAMIC_FONT_CSS2[family];
    link.dataset.dynamicFont = family;
    document.head.appendChild(link);
  }
  return families;
}

export interface StoreThemeInput {
  /** Merchant-picked (config.fontFamily) or template-meta stack. */
  fontFamily?: string | null;
  /** config.accentColor as picked in the Studio. */
  accentColor?: string | null;
  /** Optional secondary accent; absent -> consumers fall back to
   *  --store-accent (no --store-accent-secondary is emitted). */
  accentSecondary?: string | null;
}

/**
 * Root style tokens binding the Studio font + accent to a storefront.
 * Spread into the root element's style (cast to CSSProperties at the
 * call site, like the existing --acc tokens). Empty inputs emit
 * nothing, preserving today's rendering for configs without them.
 */
export function storeThemeVars(input: StoreThemeInput): Record<string, string> {
  const vars: Record<string, string> = {};
  const fontFamily = input.fontFamily?.trim();
  if (fontFamily) {
    vars['--store-font-family'] = fontFamily;
    vars['--store-font'] = fontFamily;
    vars.fontFamily = 'var(--store-font-family)';
  }
  const accent = input.accentColor?.trim();
  if (accent) {
    vars['--store-accent'] = accent;
    vars['--store-accent-ink'] = contrastTextOn(accent);
    vars['--store-accent-soft'] = withAlpha(accent, 0.12);
  }
  const secondary = input.accentSecondary?.trim();
  if (secondary) {
    vars['--store-accent-secondary'] = secondary;
    vars['--store-accent-secondary-ink'] = contrastTextOn(secondary);
    vars['--store-accent-secondary-soft'] = withAlpha(secondary, 0.12);
  }
  return vars;
}

/**
 * Imperative variant for non-React roots: load the font, then set the
 * same tokens storeThemeVars() returns directly on an element.
 */
export function applyStoreTheme(el: HTMLElement, input: StoreThemeInput): void {
  ensureGoogleFontLoaded(input.fontFamily);
  for (const [name, value] of Object.entries(storeThemeVars(input))) {
    if (name === 'fontFamily') el.style.fontFamily = value;
    else el.style.setProperty(name, value);
  }
}
