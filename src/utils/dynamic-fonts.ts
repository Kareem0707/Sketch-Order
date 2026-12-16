// Dynamic store fonts + accent tokens (Module 4, 2026-12-15;
// Task B font trim, 2026-12-16).
//
// index.html now loads ONLY the core families (Cairo + IBM Plex Sans
// Arabic, with preconnect). Every other family — Studio picker fonts,
// template-meta stacks, catalog display fonts (Amiri / El Messiri /
// Reem Kufi / Lalezar / Changa / Marhey), design-world display fonts,
// TextHighlightRule overrides, platform .font-curly (Marhey) — loads
// ON DEMAND through ensureGoogleFontLoaded() when its surface mounts:
//   card      ScaledFirstFoldStage IntersectionObserver (400px margin,
//             same trigger that lazy-mounts the cover canvas)
//   preview   TemplateLiveStorefront (modal + demo route)
//   studio    FullPageStoreStudio effect (+ picker families on mount)
//   store     TenantLiveStore effect
//   headline  StyledRichHeadline rule fonts
//
// Batching: calls made in the same tick (one commit's effects, one
// IntersectionObserver callback mounting several cards) are coalesced
// into ONE combined CSS2 <link> flushed on a microtask, families
// sorted alphabetically (CSS2 rejects unsorted family lists). A
// family already loaded — index.html core link, a previous batch, or
// still queued — is never requested twice. The woff2 files themselves
// stay browser-lazy: @font-face downloads only when a glyph renders.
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

/**
 * Canonical family name -> CSS2 axis spec. Covers every Studio picker
 * font, every template-meta / design-world / catalog-display family
 * and the platform display fallbacks. Weights mirror the pre-trim
 * index.html combined link so an on-demand family renders identically
 * to the old preloaded one. Reem Kufi (catalog display font for
 * 18/144 templates) was missing here before Task B — it only ever
 * arrived via that combined link.
 */
export const DYNAMIC_FONT_AXES: Record<string, string> = {
  Cairo: 'wght@400;500;700;800;900',
  Tajawal: 'wght@400;500;700;800',
  Almarai: 'wght@400;700;800',
  Alexandria: 'wght@400;600;700;800',
  'Readex Pro': 'wght@400;500;600;700',
  Marhey: 'wght@500;700',
  'Noto Naskh Arabic': 'wght@400;500;600;700',
  'Noto Kufi Arabic': 'wght@400;600;700;800',
  'El Messiri': 'wght@400;500;600;700',
  'IBM Plex Sans Arabic': 'wght@400;500;600;700',
  'Baloo Bhaijaan 2': 'wght@500;600;700;800',
  Changa: 'wght@600;700;800',
  'Reem Kufi': 'wght@500;700',
  Amiri: 'ital,wght@0,400;0,700;1,400;1,700',
  'Playfair Display': 'ital,wght@0,500;0,600;0,700;0,800;1,500;1,600;1,700',
  'Plus Jakarta Sans': 'wght@400;500;600;700;800',
  Archivo: 'wght@400;500;600;700;800;900',
  Inter: 'wght@400;500;600;700;800',
  Poppins: 'wght@400;500;600;700;800',
  Jost: 'wght@400;500;600;700',
  Anton: 'wght@400',
  'Cormorant Garamond': 'wght@500;600;700',
  Quicksand: 'wght@400;500;600;700',
  Caveat: 'wght@600;700',
  Lalezar: 'wght@400',
};

const familyParam = (family: string): string =>
  `family=${family.replace(/ /g, '+')}:${DYNAMIC_FONT_AXES[family]}`;

/** Combined CSS2 URL for a set of families (alphabetical = CSS2 rule). */
export function googleFontsCss2Url(families: readonly string[]): string {
  const params = [...new Set(families)]
    .filter((family) => family in DYNAMIC_FONT_AXES)
    .sort((a, b) => a.localeCompare(b))
    .map(familyParam);
  return `https://fonts.googleapis.com/css2?${params.join('&')}&display=swap`;
}

/** Canonical family name -> single-family CSS2 URL (compat export). */
export const DYNAMIC_FONT_CSS2: Record<string, string> = Object.fromEntries(
  Object.keys(DYNAMIC_FONT_AXES).map((family) => [family, googleFontsCss2Url([family])]),
);

/** Lower-cased lookup incl. the short names specs/copy use. */
const CANONICAL_BY_LOWER: Record<string, string> = {
  ...Object.fromEntries(Object.keys(DYNAMIC_FONT_AXES).map((name) => [name.toLowerCase(), name])),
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

// --- Batched on-demand loading -------------------------------------
// `queuedOrLoaded` is marked synchronously at request time so repeat
// calls in the same tick (or any later tick) never re-queue a family;
// `pendingBatch` accumulates until the microtask flush emits one link.
const queuedOrLoaded = new Set<string>();
let pendingBatch = new Set<string>();
let flushScheduled = false;

/** Families a stylesheet already in the document provides (index.html
 *  core link or a previous batch), detected by family= token. The
 *  token check is boundary-aware: `family=Cairo:` must not match a
 *  hypothetical `family=CairoFoo:`, and `family=IBM+Plex+Sans+Arabic:`
 *  is matched whole. */
function familiesAlreadyInDocument(): Set<string> {
  const found = new Set<string>();
  const hrefs = Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
    (link) => link.getAttribute('href') ?? '',
  );
  for (const family of Object.keys(DYNAMIC_FONT_AXES)) {
    const token = `family=${family.replace(/ /g, '+')}:`;
    const bare = `family=${family.replace(/ /g, '+')}&`;
    if (hrefs.some((href) => href.includes(token) || href.includes(bare))) {
      found.add(family);
    }
  }
  return found;
}

function flushFontBatch(): void {
  flushScheduled = false;
  const batch = [...pendingBatch];
  pendingBatch = new Set<string>();
  if (batch.length === 0 || typeof document === 'undefined') return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = googleFontsCss2Url(batch);
  link.dataset.dynamicFonts = batch.slice().sort((a, b) => a.localeCompare(b)).join(',');
  document.head.appendChild(link);
}

/**
 * Ensure every known family in each stack has a Google Fonts
 * stylesheet on its way. Idempotent and batched (see header): safe to
 * call on every render/effect/viewport entry. Returns the canonical
 * family names recognised across the stacks. No-ops outside browser.
 */
export function ensureGoogleFontsLoaded(
  ...stacks: readonly (string | null | undefined)[]
): string[] {
  const families = [
    ...new Set(
      stacks.flatMap((stack) =>
        parseFontStack(stack)
          .map(canonicalFontFamily)
          .filter((name): name is string => name !== null),
      ),
    ),
  ];
  if (families.length === 0 || typeof document === 'undefined') return families;

  // Seed from the document once per call is O(links x families) with
  // both tiny; it also covers a core link swapped in after first use.
  for (const family of familiesAlreadyInDocument()) queuedOrLoaded.add(family);

  let queuedAny = false;
  for (const family of families) {
    if (queuedOrLoaded.has(family)) continue;
    queuedOrLoaded.add(family);
    pendingBatch.add(family);
    queuedAny = true;
  }
  if (queuedAny && !flushScheduled) {
    flushScheduled = true;
    if (typeof queueMicrotask === 'function') queueMicrotask(flushFontBatch);
    else setTimeout(flushFontBatch, 0);
  }
  return families;
}

/** Single-stack variant kept for existing call sites. */
export function ensureGoogleFontLoaded(
  stackOrFamily: string | null | undefined,
): string[] {
  return ensureGoogleFontsLoaded(stackOrFamily);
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
