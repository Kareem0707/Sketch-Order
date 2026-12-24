// STEP 4: store theme tokens split from dynamic-fonts.ts so the
// live store's first paint skips the Google-font axes table (the
// font loader itself is dynamic-imported in an effect).
import { contrastTextOn, withAlpha } from './theme-contrast';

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

