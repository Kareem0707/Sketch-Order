// Smart colour-token engine for SPECIAL-tier templates (Phase 1
// Dual-Tier Templates, 2026-12-16).
//
// A special template owns its whole viewport and its designed
// surfaces (Inferno: near-black #080808 page / #121214 card), but the
// merchant may pick ANY accent — white, pure blue, neon yellow —
// and every accent-as-text / text-on-accent pairing must stay
// readable without the template hard-coding per-accent fixes. This
// derives the full token set from one raw accent + the template's
// two surfaces, reusing the theme-contrast helpers (the same code
// deriveSafePalette uses for standard templates):
//
//   accent        normalised raw accent (decorative use: dots,
//                 bars, glows — never text, never a text surface)
//   accentText    accent walked until >= 4.5:1 as TEXT on bg AND
//                 card (headline spans, icons, links, prices)
//   accentInk     black/white ink for accent surfaces, picked by
//                 luminance ratio (contrastTextOn)
//   accentStrong  accent surface colour: accentInk clears >= 4.5:1
//                 on it (CTA / badge / toggle backgrounds)
//   glow          accent at 45% over transparent (halos, shadows)
//   surfaceTint   accent washed 12% into the page bg (tinted panels)
//   hairline      accent at 32% (quiet accent-tinted borders)
//   hairlineStrong accent at 55% (interactive/active boundaries)
//   mutedText     secondary text >= 4.5:1 on bg AND card, seeded
//                 from the surface ink so it follows polarity
//                 (near-white wash on dark, near-black on light)
//
// accentStrong floor note: deriveSafePalette walks its CTA surface
// to 7:1, but for a special template's signature accent that walk
// destroys the brand colour — Inferno's default crimson #E63926
// (ink #111111, raw ratio 4.48:1) would have to lighten to a
// salmon (#EF8074) to clear 7:1, so the default look would no
// longer be crimson. The floor here is therefore the WCAG AA 4.5:1
// (one 8% blend step for the default: #E84938, visually identical),
// and accents that already clear 7:1 raw keep that ratio untouched
// because ensureContrast returns them unchanged. Flip
// ACCENT_STRONG_MIN to 7 if AAA CTA surfaces ever outrank brand
// fidelity. Probe: scripts/special-color-probe.mjs.

import {
  blendHex,
  contrastTextOn,
  ensureContrast,
  ensureContrastOnAll,
} from './theme-contrast';

/** Fallback accent when the merchant value is missing/invalid —
 *  Inferno's signature crimson, the first special template. */
export const SPECIAL_ACCENT_FALLBACK = '#E63926';

/** Default special-template surfaces (Inferno's dark ground). */
export const SPECIAL_DEFAULT_BG = '#080808';
export const SPECIAL_DEFAULT_CARD = '#121214';

/** WCAG AA floor for ink on the accentStrong surface (see header). */
const ACCENT_STRONG_MIN = 4.5;

export interface SpecialAccentTokens {
  /** Normalised raw accent — decorative only. */
  accent: string;
  /** Accent surface colour; accentInk clears >= 4.5:1 on it. */
  accentStrong: string;
  /** Ink (text/icon colour) on accentStrong surfaces. */
  accentInk: string;
  /** Accent as text: >= 4.5:1 on bg and card. */
  accentText: string;
  /** color-mix glow: accent 45% over transparent. */
  glow: string;
  /** color-mix tint: accent 12% washed into the page bg. */
  surfaceTint: string;
  /** color-mix hairline border: accent 32% over transparent. */
  hairline: string;
  /** color-mix strong border: accent 55% over transparent. */
  hairlineStrong: string;
  /** Secondary text: >= 4.5:1 on bg and card, polarity-aware. */
  mutedText: string;
}

/** Normalise #RGB / #RRGGBB (with or without #) to uppercase
 *  #RRGGBB; anything else returns null. */
function normalizeHex(raw: string | null | undefined): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((raw ?? '').trim());
  if (!m) return null;
  const h =
    m[1].length === 3
      ? m[1]
          .split('')
          .map((c) => c + c)
          .join('')
      : m[1];
  return `#${h.toUpperCase()}`;
}

/**
 * Derive the special-tier token set for one merchant accent on a
 * template's surfaces. Pure and deterministic — safe per render.
 * Invalid accent falls back to SPECIAL_ACCENT_FALLBACK; invalid
 * surfaces fall back to the dark defaults individually.
 */
export function deriveSpecialAccentTokens(
  accent: string,
  surfaces?: { bg?: string; card?: string },
): SpecialAccentTokens {
  const raw = normalizeHex(accent) ?? SPECIAL_ACCENT_FALLBACK;
  const bg = normalizeHex(surfaces?.bg) ?? SPECIAL_DEFAULT_BG;
  const card = normalizeHex(surfaces?.card) ?? SPECIAL_DEFAULT_CARD;
  const both = [bg, card];

  const accentInk = contrastTextOn(raw);
  // Muted seed mirrors deriveSafePalette: a 62% wash of the surface
  // ink toward the card, then walked until 4.5:1 holds on both.
  const mutedSeed = blendHex(contrastTextOn(bg), card, 0.38);

  return {
    accent: raw,
    accentStrong: ensureContrast(raw, accentInk, ACCENT_STRONG_MIN),
    accentInk,
    accentText: ensureContrastOnAll(raw, both, 4.5),
    glow: `color-mix(in srgb, ${raw} 45%, transparent)`,
    surfaceTint: `color-mix(in srgb, ${raw} 12%, ${bg})`,
    hairline: `color-mix(in srgb, ${raw} 32%, transparent)`,
    hairlineStrong: `color-mix(in srgb, ${raw} 55%, transparent)`,
    mutedText: ensureContrastOnAll(mutedSeed, both, 4.5),
  };
}

/** CSS custom properties for a token set, bound on the special
 *  template's root so cover / preview / live share one derivation:
 *    --special-accent         raw accent, decorative only
 *    --special-accent-strong  accent surface (ink-safe)
 *    --special-accent-ink     text on --special-accent-strong
 *    --special-accent-text    accent as text (>= 4.5)
 *    --special-glow           45% accent glow
 *    --special-surface-tint   12% accent wash over the page bg
 *    --special-hairline       32% accent border
 *    --special-hairline-strong 55% accent border */
export function specialAccentVars(
  tokens: SpecialAccentTokens,
): Record<string, string> {
  return {
    '--special-accent': tokens.accent,
    '--special-accent-strong': tokens.accentStrong,
    '--special-accent-ink': tokens.accentInk,
    '--special-accent-text': tokens.accentText,
    '--special-glow': tokens.glow,
    '--special-surface-tint': tokens.surfaceTint,
    '--special-hairline': tokens.hairline,
    '--special-hairline-strong': tokens.hairlineStrong,
  };
}
