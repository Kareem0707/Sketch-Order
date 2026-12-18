// Sketch Order — dual-tier templates (Phase 1, 2026-12-16).
// SINGLE SOURCE imported by the frontend (studioData meta,
// storeSanitize) AND the /api functions (orders-submit,
// admin-orders stamp) so the tier of a template and the locked
// config keys can never drift between layers (same pattern as
// config/referral.ts / config/template-catalog.ts). No imports
// from src/ — this file must stay loadable by both bundles and
// by plain Node (scripts/special-tier-probe.mjs).
//
// Two tiers:
//   'flexible' — the default for every catalog template. The
//     merchant may restyle the store freely in Studio/portal
//     (layout, hero, sections, fonts, motion, colours, ...).
//   'special'  — a hand-built flagship whose design IS the
//     product. Its structure/design overrides are LOCKED: any
//     locked key found in a store config is stripped on
//     load/save/merge (client sanitize) and again server-side
//     at order submit and at approval stamp, so a special store
//     can never be restyled away from its authored design —
//     not by the UI, not by a crafted payload, not by bleed
//     from another template's config.
//
// SPECIAL_EDITABLE (what a special-template merchant CAN still
// change — never stripped): store identity and content —
// storeName, tagline, niche, templateId, accentColor, colorMode,
// storeLanguage, categories, products, images (logo/hero/banner),
// whatsappNumber, governorate, customDomain, currency,
// copyOverrides (merchant text replacements keyed by exact
// default string — content, edited in Studio «النصوص» even on
// Special; layout/geometry/typography/motion stay locked),
// deletedProductIds, offerEndsAt, planTier, merchantSettings,
// paymentSettings, newsletterPromo, configUpdatedAt. Everything
// structural/visual beyond accent + light/dark is locked below.
//
// Additive + backward compatible: absent tier = 'flexible', and
// stripping only ever deletes keys from special configs, so the
// 143 flexible templates behave byte-identically to before.

export type TemplateTierKind = 'flexible' | 'special';

/**
 * Template ids on the 'special' (locked-design) tier. Phase 1 shipped 'inferno'; Phase 3 adds 'monolith'. Adding a special template =
 * add its slug here in the same change that stamps
 * `tier: 'special'` on its studioData meta entry.
 */
export const SPECIAL_TEMPLATE_IDS: ReadonlySet<string> = new Set([
  'inferno', 'monolith', 'atelier', 'stride', 'nexus', 'aether', 'chrono',
  'void-raw', 'kutla-studio', 'noise-street',
]);

/**
 * 2026-12-18 streetwear trio exception: Void / Kutla / Noise keep
 * the Special lock on layout/geometry/motion/scheme, but the
 * merchant MAY edit the store font (fontFamily) and inline word
 * styling (textHighlights) — Kareem's explicit spec for these
 * three. The other 7 Special templates keep both keys locked.
 */
export const FONT_HIGHLIGHT_OPEN_SPECIAL_IDS: ReadonlySet<string> = new Set([
  'void-raw', 'kutla-studio', 'noise-street',
]);

export function isFontHighlightOpenSpecialTemplate(
  templateId: string | null | undefined,
): boolean {
  return typeof templateId === 'string' &&
    FONT_HIGHLIGHT_OPEN_SPECIAL_IDS.has(templateId.trim().toLowerCase());
}

/**
 * The tier of a template id. Unknown / empty / non-string ids
 * are 'flexible' (the historical default for the whole
 * catalog); matching is trim + case tolerant so ' Inferno '
 * cannot slip past the lock.
 */
export function templateTierKind(
  templateId: string | null | undefined,
): TemplateTierKind {
  return typeof templateId === 'string' &&
    SPECIAL_TEMPLATE_IDS.has(templateId.trim().toLowerCase())
    ? 'special'
    : 'flexible';
}

/** True when the template is on the locked-design tier. */
export function isSpecialTemplate(
  templateId: string | null | undefined,
): boolean {
  return templateTierKind(templateId) === 'special';
}

/**
 * Kareem 2026-12-18: Special templates are a PRO-category product.
 * Buying one requires the Pro merchant plan ('pro', or 'custom'
 * quote which includes Pro features); Economy/Standard cannot
 * order a Special template. Existing stores/orders are untouched
 * (this gates NEW orders only — approval/stamp never downgrades
 * or re-prices a store that already exists).
 */
export function requiredPlanForTemplate(
  templateId: string | null | undefined,
): 'pro' | null {
  return isSpecialTemplate(templateId) ? 'pro' : null;
}

export function planAllowsTemplate(
  plan: string | null | undefined,
  templateId: string | null | undefined,
): boolean {
  if (!isSpecialTemplate(templateId)) return true;
  const p = typeof plan === 'string' ? plan.trim().toLowerCase() : '';
  return p === 'pro' || p === 'custom';
}

/**
 * CustomStoreConfig keys that carry a merchant's structural /
 * design overrides. For a special template these are deleted
 * from the config wherever it is loaded, saved, merged,
 * submitted or stamped — the template's authored design (meta +
 * component) is the only source for them. Keep in sync with
 * src/types/index.ts CustomStoreConfig field names.
 */
export const LOCKED_SPECIAL_CONFIG_KEYS: readonly string[] = [
  'layoutPreset',
  'layoutOverrides',
  'heroArchetype',
  'designWorld',
  'sections',
  'sectionOrder',
  'fontFamily',
  'motionEffects',
  'buttonStyle',
  'backgroundStyle',
  'backgroundIntensity',
  'colorSchemeId',
  'themeId',
  'textHighlights',
  'soundsEnabled',
  'sizeGuide',
];

/**
 * Strip locked design overrides from a store config when (and
 * only when) its template is special.
 *
 * - flexible template, or null/undefined config: returned
 *   unchanged (same reference) — zero behavior change for the
 *   143 flexible templates.
 * - special template: a shallow copy with every
 *   LOCKED_SPECIAL_CONFIG_KEYS entry deleted; editable keys
 *   (identity, content, products, images, accent, colorMode,
 *   language, payment/merchant settings — see SPECIAL_EDITABLE
 *   above) are preserved as-is. The input is never mutated.
 *
 * Pure. Note `sections` is required in the CustomStoreConfig
 * type; at runtime a special config simply has no sections key
 * and consumers fall back to the template's authored sections.
 */
export function stripSpecialLockedOverrides<T extends Record<string, unknown>>(
  config: T,
  templateId: string | null | undefined,
): T;
export function stripSpecialLockedOverrides<T extends Record<string, unknown>>(
  config: T | null | undefined,
  templateId: string | null | undefined,
): T | null | undefined;
export function stripSpecialLockedOverrides<T extends Record<string, unknown>>(
  config: T | null | undefined,
  templateId: string | null | undefined,
): T | null | undefined {
  if (!config || !isSpecialTemplate(templateId)) return config;
  const next: Record<string, unknown> = { ...config };
  const fontHighlightOpen = isFontHighlightOpenSpecialTemplate(templateId);
  for (const key of LOCKED_SPECIAL_CONFIG_KEYS) {
    if (fontHighlightOpen && (key === 'fontFamily' || key === 'textHighlights')) continue;
    delete next[key];
  }
  return next as T;
}
