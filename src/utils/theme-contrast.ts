// Theme contrast utilities (Module 3, 2026-12-14).
//
// Single source of truth for turning a raw template / colour-scheme /
// merchant palette { accent, bgPage, cardBg, textColor } into a SAFE
// palette whose every text/surface pairing clears its WCAG floor:
//
//   text          >= 7:1   on cardBg AND bgPage   (body / titles)
//   muted         >= 4.5:1 on cardBg AND bgPage   (secondary text —
//                          replaces `opacity-50/60` on textColor, which
//                          failed 4.5:1 on 114/143 templates)
//   accentInk     black/white picked by luminance ratio (whichever of
//                 #FFFFFF / #111111 contrasts more with the accent)
//   accentStrong  accent walked toward black/white until accentInk
//                 clears 7:1 on it (CTA / chip / badge surfaces — raw
//                 accent + best ink failed 7:1 on 89/143, 4.5:1 on 4)
//   accentText    accent walked until it clears 4.5:1 as TEXT on
//                 cardBg AND bgPage (active nav / links / rating)
//   priceColor    accent walked until it clears 7:1 as text on cardBg
//   border        >= 1.5:1 on cardBg AND bgPage (card delineation —
//                 the old textColor@14% border failed 1.5:1 on
//                 127/143, and 50/143 cards sit on a near-identical
//                 page background, so the border is what separates
//                 them; decorative hairlines may stay lighter)
//   borderStrong  >= 3:1   on cardBg AND bgPage (interactive /
//                 active-state boundaries, WCAG non-text floor)
//
// Audit: scripts/audit-template-contrast.mjs runs this over all 143
// template palettes + 47 colour schemes and fails on any regression.
// The low-level helpers (hexLuminance / contrastTextOn / contrastRatio
// / ensureContrast / withAlpha) moved here verbatim from
// templateCardComposition.tsx, which re-exports them so existing
// importers keep working unchanged.

/** Relative luminance (0..1) of a #RRGGBB colour; unknown values read as light. */
export function hexLuminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  const srgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

/**
 * Readable text colour on top of a background hex: whichever of white /
 * near-black gives the better WCAG contrast ratio wins. A fixed luminance
 * threshold gets this wrong for mid-tone accents (e.g. white on #F59E0B
 * amber is 2.15:1 while #111111 on it is 8.79:1; white on #A3E635 lime is
 * 1.51:1 while #111111 is 12.52:1).
 */
export function contrastTextOn(hex: string): string {
  const bg = hexLuminance(hex);
  const whiteRatio = 1.05 / (bg + 0.05);
  const darkRatio = (bg + 0.05) / (hexLuminance('#111111') + 0.05);
  return whiteRatio >= darkRatio ? '#FFFFFF' : '#111111';
}

/** Append an alpha byte to a #RRGGBB hex (#RRGGBBAA); other values pass through unchanged. */
export function withAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `#${m[1]}${a}`;
}

export function contrastRatio(a: string, b: string): number {
  const la = hexLuminance(a);
  const lb = hexLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function parseHex(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Blend `fg` toward `bg` by t (0 = fg, 1 = bg). */
export function blendHex(fg: string, bg: string, t: number): string {
  const a = parseHex(fg);
  const b = parseHex(bg);
  return (
    '#' +
    a
      .map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/** Walk `fg` toward black/white (whichever direction gains contrast
 *  on `bg`) until it clears `min` (default 7:1). */
export function ensureContrast(fg: string, bg: string, min = 7): string {
  if (contrastRatio(fg, bg) >= min) return fg;
  const target =
    contrastRatio('#000000', bg) >= contrastRatio('#FFFFFF', bg) ? '#000000' : '#FFFFFF';
  for (let t = 0.08; t <= 1.001; t += 0.04) {
    const c = blendHex(fg, target, Math.min(1, t));
    if (contrastRatio(c, bg) >= min) return c;
  }
  return target;
}

/** Like ensureContrast, but the result must clear `min` on EVERY
 *  surface in `bgs` (card + page). Walks in the direction that gains
 *  contrast on the worst surface; if the surfaces straddle (one very
 *  light, one very dark) no single colour can clear a high floor on
 *  both, so it settles for the best achievable worst-case ratio. */
export function ensureContrastOnAll(fg: string, bgs: string[], min: number): string {
  const worst = (c: string) => Math.min(...bgs.map((bg) => contrastRatio(c, bg)));
  if (worst(fg) >= min) return fg;
  let best = fg;
  let bestWorst = worst(fg);
  for (const target of ['#000000', '#FFFFFF']) {
    for (let t = 0.04; t <= 1.001; t += 0.04) {
      const c = blendHex(fg, target, Math.min(1, t));
      const w = worst(c);
      if (w > bestWorst) {
        best = c;
        bestWorst = w;
      }
      if (w >= min) return c;
    }
  }
  return best;
}

export interface RawPalette {
  accent: string;
  bgPage: string;
  cardBg: string;
  textColor: string;
}

export interface SafePalette {
  /** Raw inputs, echoed for decorative use (gradients, dots, glows). */
  accent: string;
  bgPage: string;
  cardBg: string;
  /** True when the page background is dark. */
  dark: boolean;
  /** Body/title text: >= 7:1 on cardBg and bgPage. */
  text: string;
  /** textColor walked to 7:1 on cardBg only (cover text band). */
  textOnCard: string;
  /** textColor walked to 7:1 on bgPage only. */
  textOnPage: string;
  /** Secondary text: >= 4.5:1 on cardBg and bgPage. Use instead of
   *  opacity-50/60 on textColor. */
  muted: string;
  /** Ink for accent surfaces, picked by luminance ratio. */
  accentInk: string;
  /** Accent surface colour: accentInk clears 7:1 on it. Use for
   *  CTA / chip / badge backgrounds instead of the raw accent. */
  accentStrong: string;
  /** Accent as text: >= 4.5:1 on cardBg and bgPage. */
  accentText: string;
  /** Accent as price text: >= 7:1 on cardBg. */
  priceColor: string;
  /** Card delineation border: >= 1.5:1 on cardBg and bgPage. */
  border: string;
  /** Interactive/active boundary: >= 3:1 on cardBg and bgPage. */
  borderStrong: string;
}

/** Derive the contrast-safe token set for one raw palette. Pure and
 *  deterministic — safe to call per render / per template. */
export function deriveSafePalette(raw: RawPalette): SafePalette {
  const { accent, bgPage, cardBg, textColor } = raw;
  const surfaces = [cardBg, bgPage];
  const accentInk = contrastTextOn(accent);
  // Muted starts as a 62% text wash (visually secondary) and is then
  // walked until 4.5:1 holds on both surfaces.
  const mutedSeed = blendHex(textColor, cardBg, 0.38);
  // Border seeds: a visible-but-quiet 28% text wash, strong at 55%.
  const borderSeed = blendHex(textColor, cardBg, 0.72);
  const borderStrongSeed = blendHex(textColor, cardBg, 0.45);
  return {
    accent,
    bgPage,
    cardBg,
    dark: hexLuminance(bgPage) < 0.4,
    text: ensureContrastOnAll(textColor, surfaces, 7),
    textOnCard: ensureContrast(textColor, cardBg),
    textOnPage: ensureContrast(textColor, bgPage),
    muted: ensureContrastOnAll(mutedSeed, surfaces, 4.5),
    accentInk,
    accentStrong: ensureContrast(accent, accentInk),
    accentText: ensureContrastOnAll(accent, surfaces, 4.5),
    priceColor: ensureContrast(accent, cardBg),
    border: ensureContrastOnAll(borderSeed, surfaces, 1.5),
    borderStrong: ensureContrastOnAll(borderStrongSeed, surfaces, 3),
  };
}

/** CSS custom properties for a safe palette, for component-level
 *  token use (no global stylesheet needed):
 *    --sf-bg / --sf-card          surfaces
 *    --sf-text / --sf-muted       text (>=7 / >=4.5)
 *    --sf-accent                  accent SURFACE (ink-safe, = accentStrong)
 *    --sf-accent-raw              raw accent, decorative only
 *    --sf-accent-ink              text on --sf-accent
 *    --sf-accent-text             accent as text (>=4.5)
 *    --sf-price                   accent price text (>=7 on card)
 *    --sf-border / --sf-border-strong */
export function safePaletteVars(p: SafePalette): Record<string, string> {
  return {
    '--sf-bg': p.bgPage,
    '--sf-card': p.cardBg,
    '--sf-text': p.text,
    '--sf-muted': p.muted,
    '--sf-accent': p.accentStrong,
    '--sf-accent-raw': p.accent,
    '--sf-accent-ink': p.accentInk,
    '--sf-accent-text': p.accentText,
    '--sf-price': p.priceColor,
    '--sf-border': p.border,
    '--sf-border-strong': p.borderStrong,
  };
}

/** Storefront colour mode (Studio dark/light toggle, 2026-12-14).
 *  Stored in config.colorMode; absent -> the template's (or chosen
 *  colour scheme's) native tone, so old drafts/orders/stores render
 *  byte-for-byte as before. */
export type ColorMode = 'light' | 'dark';

/** Native mode of a raw palette, from its page background luminance
 *  (same threshold SafePalette.dark uses). */
export function nativeColorMode(raw: Pick<RawPalette, 'bgPage'>): ColorMode {
  return hexLuminance(raw.bgPage) < 0.4 ? 'dark' : 'light';
}

/** Effective mode: the merchant's explicit pick, else native. */
export function resolveColorMode(
  raw: Pick<RawPalette, 'bgPage'>,
  mode?: ColorMode | null,
): ColorMode {
  return mode === 'light' || mode === 'dark' ? mode : nativeColorMode(raw);
}

/**
 * Apply a colour mode to a raw palette. Same-as-native (or absent)
 * returns the palette UNCHANGED — the template keeps its exact
 * designed colours. Flipping derives opposite surfaces tinted by the
 * palette's own accent (so a cream/orange store goes warm-charcoal,
 * not generic grey; a neon-dark store goes tinted off-white), keeps
 * the accent itself, and seeds near-white / near-black text. The
 * result is meant to feed deriveSafePalette, whose tokens then clear
 * the same WCAG floors in both modes (audited for every template +
 * scheme, both directions, by scripts/audit-template-contrast.mjs).
 * The flipped raw text/surfaces also clear 7:1 directly, because
 * many storefront branches still read textColor/cardBg raw.
 */
export function applyColorMode(
  raw: RawPalette,
  mode?: ColorMode | null,
): RawPalette & { dark: boolean; mode: ColorMode } {
  const effective = resolveColorMode(raw, mode);
  if (effective === nativeColorMode(raw)) {
    return { ...raw, dark: effective === 'dark', mode: effective };
  }
  if (effective === 'dark') {
    return {
      accent: raw.accent,
      // Accent-tinted charcoal page, one step lighter card so cards
      // still delineate from the page before borders are derived.
      bgPage: blendHex(blendHex(raw.bgPage, raw.accent, 0.18), '#0B0B0F', 0.94),
      cardBg: blendHex(blendHex(raw.cardBg, raw.accent, 0.22), '#1E1E24', 0.87),
      textColor: blendHex('#FFFFFF', raw.accent, 0.05),
      dark: true,
      mode: effective,
    };
  }
  return {
    accent: raw.accent,
    // Tinted off-white page, near-white card (card stays the lighter
    // surface, mirroring the dark flip).
    bgPage: blendHex(blendHex(raw.bgPage, raw.accent, 0.1), '#FAFAF7', 0.96),
    cardBg: blendHex(blendHex(raw.cardBg, raw.accent, 0.06), '#FFFFFF', 0.97),
    textColor: blendHex('#141414', raw.accent, 0.1),
    dark: false,
    mode: effective,
  };
}
