// Motion effects LIGHT registry (STEP 4 pre-launch veto): ids,
// preset lists and resolve/sanitize helpers only. The Arabic
// name/description defs (MOTION_EFFECTS) stay in motion-effects.ts
// for the Studio picker — a live store never downloads them.
// motion-effects.ts re-exports everything here.
export const MOTION_EFFECT_IDS = [
  // Group A — إيفيكتات عادية واحترافية
  'scroll-reveal-fade',
  'stagger-product-grid',
  'image-hover-zoom',
  'card-elevation-lift',
  'button-tactile-press',
  'sticky-glass-navbar',
  'smooth-category-morph',
  'skeleton-shimmer-load',
  'cart-badge-bounce',
  'scroll-progress-bar',
  // Group B — إيفيكتات مميزة وعالمية
  'magnetic-cta-buttons',
  'card-3d-tilt-glare',
  'button-liquid-sheen',
  'hero-depth-parallax',
  'masked-headline-reveal',
  'ambient-spotlight-glow',
  'infinite-smooth-marquee',
  'floating-hero-badge',
  'add-to-cart-spark',
  'section-blur-focus',
  // Group C — إيفيكتات الجيل الجديد (21-30, 2026-12-13)
  'bento-border-beam',
  'kinetic-scroll-skew',
  'clip-path-image-wipe',
  'split-word-blur-reveal',
  'ambient-mesh-aurora',
  'elastic-cart-drawer',
  'hover-product-angle-swap',
  'price-number-roll',
  'checkout-celebration-burst',
  'adaptive-accent-backdrop',
] as const;

export type MotionEffectId = (typeof MOTION_EFFECT_IDS)[number];

/** هادئ (4): the quiet essentials — reveal, zoom, tactile, glass header. */
export const CALM_MOTION_EFFECTS: readonly MotionEffectId[] = [
  'scroll-reveal-fade',
  'image-hover-zoom',
  'button-tactile-press',
  'sticky-glass-navbar',
];

/**
 * متوازن (8) — default stamped explicitly on NEW stores
 * (buildInitialStoreConfig). Old balanced 6 + skeleton shimmer +
 * cart-badge bounce: entrance, hover depth, touch feedback, glass
 * chrome, loading polish, cart feedback. No pointer-tracking/loops.
 */
export const BALANCED_MOTION_EFFECTS: readonly MotionEffectId[] = [
  'scroll-reveal-fade',
  'stagger-product-grid',
  'image-hover-zoom',
  'card-elevation-lift',
  'button-tactile-press',
  'sticky-glass-navbar',
  'skeleton-shimmer-load',
  'cart-badge-bounce',
];

/**
 * Pre-2026-12-13 balanced set (6). Stores whose config predates the
 * module (motionEffects === undefined) keep resolving to exactly this —
 * existing stamped/unstamped sets are unchanged by the 21-30 expansion;
 * only new stores get the 8-effect balanced default stamped.
 */
export const LEGACY_DEFAULT_MOTION_EFFECTS: readonly MotionEffectId[] = [
  'scroll-reveal-fade',
  'stagger-product-grid',
  'image-hover-zoom',
  'card-elevation-lift',
  'button-tactile-press',
  'sticky-glass-navbar',
];

/** إبداعي (15): balanced + progress/sheen/headline/float + beam, wipe, price roll. */
export const CREATIVE_MOTION_EFFECTS: readonly MotionEffectId[] = [
  ...BALANCED_MOTION_EFFECTS,
  'scroll-progress-bar',
  'button-liquid-sheen',
  'masked-headline-reveal',
  'floating-hero-badge',
  'bento-border-beam',
  'clip-path-image-wipe',
  'price-number-roll',
];

/** @deprecated alias — إبداعي replaced فخم (2026-12-13). */
export const LUXE_MOTION_EFFECTS = CREATIVE_MOTION_EFFECTS;

export interface MotionPresetDef {
  id: 'calm' | 'balanced' | 'creative' | 'all' | 'off';
  /** i18n key for the preset label (motion.preset.<id>). */
  labelKey: string;
  effects: readonly MotionEffectId[];
}

export const MOTION_PRESETS: readonly MotionPresetDef[] = [
  { id: 'calm', labelKey: 'motion.preset.calm', effects: CALM_MOTION_EFFECTS },
  { id: 'balanced', labelKey: 'motion.preset.balanced', effects: BALANCED_MOTION_EFFECTS },
  { id: 'creative', labelKey: 'motion.preset.creative', effects: CREATIVE_MOTION_EFFECTS },
  { id: 'all', labelKey: 'motion.preset.all', effects: MOTION_EFFECT_IDS },
  { id: 'off', labelKey: 'motion.preset.off', effects: [] },
];

const KNOWN = new Set<string>(MOTION_EFFECT_IDS);

/** FIX2 (14-point): THE single source of truth for effect gating.
 *  Every surface (Hero/Header/Grid/Card/Detail/Cart/BottomBar) asks
 *  hasFx — never a local boolean, never a hardcoded animation class. */
export function hasFx(
  effects: readonly MotionEffectId[] | null | undefined,
  id: MotionEffectId,
): boolean {
  return !!effects && effects.includes(id);
}

/** data-fx map for a storefront root: every id -> on/off, so CSS and
 *  headless probes can read the full gating state from one place. */
export function fxMap(
  effects: readonly MotionEffectId[],
): Record<MotionEffectId, boolean> {
  const on = new Set(effects);
  return Object.fromEntries(MOTION_EFFECT_IDS.map((id) => [id, on.has(id)])) as Record<
    MotionEffectId,
    boolean
  >;
}

/** Validate + dedupe an untrusted config value, preserving registry order. */
export function sanitizeMotionEffects(value: unknown): MotionEffectId[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const picked = new Set(value.filter((v): v is MotionEffectId => typeof v === 'string' && KNOWN.has(v)));
  return MOTION_EFFECT_IDS.filter((id) => picked.has(id));
}

/**
 * The effects a storefront should actually run:
 * undefined (pre-module config) -> legacy balanced 6 (unchanged); [] -> none;
 * otherwise the sanitized explicit list.
 */
export function resolveMotionEffects(
  config: { motionEffects?: readonly MotionEffectId[] } | null | undefined,
): MotionEffectId[] {
  if (!config || config.motionEffects === undefined) return [...LEGACY_DEFAULT_MOTION_EFFECTS];
  return sanitizeMotionEffects(config.motionEffects) ?? [...LEGACY_DEFAULT_MOTION_EFFECTS];
}

/** True when the list exactly matches a named preset (for Studio chips). */
export function motionPresetFor(effects: readonly MotionEffectId[]): MotionPresetDef['id'] | null {
  const key = [...effects].sort().join(',');
  for (const preset of MOTION_PRESETS) {
    if ([...preset.effects].sort().join(',') === key) return preset.id;
  }
  return null;
}

