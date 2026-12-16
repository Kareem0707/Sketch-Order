// ---------------------------------------------------------------------------
// Store background depth (Phase 1.5, 2026-12-16).
//
// The merchant picks a background treatment + intensity in the Studio
// colours panel. The choice travels in CustomStoreConfig
// (backgroundStyle / backgroundIntensity) through the whole persistence
// path exactly like buttonStyle: Studio draft -> order -> approval ->
// tenant_stores.store_config -> TenantLiveStore. mergeStoreConfigs
// guards both fields so an editor whose config predates them cannot
// strip another editor's pick. No schema change: they ride inside
// store_config JSON.
//
// Semantics:
//  - backgroundStyle absent/unknown -> 'world' (the design-world recipe:
//    accent glow + the world's pattern). Existing stores and gallery
//    covers gain the same depth the Studio preview shows, with no
//    migration — cover == preview == live by construction.
//  - backgroundIntensity absent/unknown -> 'soft'.
//  - 'plain' -> no background-image at all (the pre-module flat look).
//
// Rendering: resolveStoreBackground() -> { className, vars } applied to
// the storefront root next to the dw-<world> class (TenantLiveStore
// root + paradigm wrapper, Studio preview root + paradigm wrapper,
// templateCardComposition MiniStorefront root + paradigm cover
// wrapper). The recipes live in src/storefront.css (.store-bg*): layered
// STATIC gradients only — no blur/filter/animation — tinted from
// var(--acc) and var(--bg-ink, currentColor) via color-mix, so they
// adapt to light/dark stores and any accent with no colour tokens of
// their own. Alpha steps arrive as --bg-a1/a2/a3 percentage vars
// (derived from --bg-intensity here, in JS, because calc() inside
// color-mix percentages is not reliable on older Safari).
//
// This module is lite/catalog-free on purpose: TenantLiveStore imports
// it directly and must never pull the 144-template catalog into the
// store chunk (same rule as storeLayoutLite.ts).
//
// Labels are carried here (ar + en), same pattern as button-styles.ts,
// so the Studio picker needs no i18n locale-file edits.
// ---------------------------------------------------------------------------

export const BACKGROUND_STYLE_IDS = ['world', 'glow', 'texture', 'plain'] as const;
export type BackgroundStyleId = (typeof BACKGROUND_STYLE_IDS)[number];

export const BACKGROUND_INTENSITY_IDS = ['soft', 'medium', 'bold'] as const;
export type BackgroundIntensityId = (typeof BACKGROUND_INTENSITY_IDS)[number];

export const DEFAULT_BACKGROUND_STYLE: BackgroundStyleId = 'world';
export const DEFAULT_BACKGROUND_INTENSITY: BackgroundIntensityId = 'soft';

export interface BackgroundStyleOption {
  id: BackgroundStyleId;
  labelAr: string;
  labelEn: string;
  descAr: string;
  descEn: string;
}

export const BACKGROUND_STYLES: BackgroundStyleOption[] = [
  {
    id: 'world',
    labelAr: 'حسب النمط',
    labelEn: 'Design world',
    descAr: 'توهّج بلون الهوية + نقشة نمط تصميم متجرك',
    descEn: 'Accent glow plus your design-world pattern',
  },
  {
    id: 'glow',
    labelAr: 'توهّج',
    labelEn: 'Glow',
    descAr: 'توهّج ناعم بلون الهوية بس، من غير نقشة',
    descEn: 'Soft accent glow only, no pattern',
  },
  {
    id: 'texture',
    labelAr: 'نقشة',
    labelEn: 'Texture',
    descAr: 'نقشة نمط التصميم بس، من غير توهّج',
    descEn: 'Design-world pattern only, no glow',
  },
  {
    id: 'plain',
    labelAr: 'سادة',
    labelEn: 'Plain',
    descAr: 'خلفية سادة من غير أي عمق',
    descEn: 'Flat background, no depth layers',
  },
];

export interface BackgroundIntensityOption {
  id: BackgroundIntensityId;
  labelAr: string;
  labelEn: string;
}

export const BACKGROUND_INTENSITIES: BackgroundIntensityOption[] = [
  { id: 'soft', labelAr: 'هادي', labelEn: 'Soft' },
  { id: 'medium', labelAr: 'متوسط', labelEn: 'Medium' },
  { id: 'bold', labelAr: 'واضح', labelEn: 'Bold' },
];

/** Alpha steps per intensity: a1 = hairlines/dots, a2 = pattern ink,
 *  a3 = glow core. Percentages feed color-mix() in storefront.css. */
const INTENSITY_VARS: Record<BackgroundIntensityId, Record<string, string>> = {
  soft: { '--bg-intensity': '0.55', '--bg-a1': '4%', '--bg-a2': '7%', '--bg-a3': '11%' },
  medium: { '--bg-intensity': '1', '--bg-a1': '7%', '--bg-a2': '12%', '--bg-a3': '18%' },
  bold: { '--bg-intensity': '1.6', '--bg-a1': '11%', '--bg-a2': '18%', '--bg-a3': '27%' },
};

export function isBackgroundStyleId(v: unknown): v is BackgroundStyleId {
  return typeof v === 'string' && (BACKGROUND_STYLE_IDS as readonly string[]).includes(v);
}

export function isBackgroundIntensityId(v: unknown): v is BackgroundIntensityId {
  return typeof v === 'string' && (BACKGROUND_INTENSITY_IDS as readonly string[]).includes(v);
}

export interface ResolvedStoreBackground {
  style: BackgroundStyleId;
  intensity: BackgroundIntensityId;
  /** Root classes: `store-bg store-bg-<style>` (plain still carries
   *  them; the CSS paints nothing for it). */
  className: string;
  /** Inline CSS vars for the root style object. */
  vars: Record<string, string>;
}

/** Resolve a config's background pick (absent/unknown -> world/soft).
 *  Structural param on purpose: no import from types/, so types/index.ts
 *  can import the id unions from here without a cycle. */
export function resolveStoreBackground(
  config:
    | { backgroundStyle?: unknown; backgroundIntensity?: unknown }
    | null
    | undefined,
): ResolvedStoreBackground {
  const style = isBackgroundStyleId(config?.backgroundStyle)
    ? config.backgroundStyle
    : DEFAULT_BACKGROUND_STYLE;
  const intensity = isBackgroundIntensityId(config?.backgroundIntensity)
    ? config.backgroundIntensity
    : DEFAULT_BACKGROUND_INTENSITY;
  return {
    style,
    intensity,
    className: `store-bg store-bg-${style}`,
    vars: { ...INTENSITY_VARS[intensity] },
  };
}
