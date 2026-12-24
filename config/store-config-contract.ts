// Sketch Order — customize→buy store-config contract (STEP1-2,
// 2026-12-24). SINGLE SOURCE imported by the frontend (Studio draft,
// sanitize, merge, OrderModal), the /api functions (order submit /
// resend / approval stamp) and plain-Node scripts — same pattern as
// config/template-tiers.ts. No imports from src/; erasable types only.
//
// WHY: 22 merchant-customization fields were silently dropped by the
// public-store SQL allowlist (dual-commerce-hardening's
// sanitize_public_store_config predated them), so a bought store
// rendered the merchant's edits in Studio/portal (owner reads) but
// fell back to defaults for anonymous live shoppers. These 22 fields
// must survive EVERY hop: Studio draft → order payload →
// website_orders.store_config → approval stamp →
// tenant_stores.store_config → public SQL DTO → live store.
// scripts/verify-customize-buy-roundtrip.mjs asserts each hop,
// including that every release SQL definition allowlists all 22.
//
// logoUrl is the media bridge on top of the 22: the canonical slot
// is images.logo (Studio / storefront headers), but brand-preview
// and legacy configs carry a top-level logoUrl. Normalization
// mirrors the two (images.logo wins) so neither spelling can lose
// the merchant's logo, and the public SQL DTO synthesizes logoUrl
// from images.logo for consumers that read the flat field.
// canvasCleared (one of the 22) is boolean-true-only: anything else
// is deleted, never coerced, so a crafted value cannot blank a
// store and a restored canvas cannot resurrect as cleared.

/** The 22 customize→buy contract fields, in contract order. */
export const CUSTOMIZE_BUY_CONTRACT_FIELDS = [
  'canvasCleared',
  'backgroundStyle',
  'backgroundIntensity',
  'copyOverrides',
  'imageOverrides',
  'announcementText',
  'locationText',
  'workingHours',
  'contactEmail',
  'socialLinks',
  'brandNiche',
  'brandSubStyle',
  'nicheBrief',
  'variantsOverride',
  'variantsEnabled',
  'variantDecision',
  'customNiche',
  'customNicheLabel',
  'brandPreviewPlan',
  'customMediaImages',
  'showStoreNameWithLogo',
  'logoFrameStyle',
] as const;

export type CustomizeBuyContractField =
  (typeof CUSTOMIZE_BUY_CONTRACT_FIELDS)[number];

/**
 * Fields whose ABSENCE in an incoming full config is authoritative
 * on merge/stamp (Studio-managed: clearing them must stick instead
 * of resurrecting the live store's old value). The remaining
 * contract fields (copy/image overrides, variant/plan carry-overs)
 * use present-wins: an older writer that predates them must not
 * wipe them by omission.
 */
export const CUSTOMIZE_BUY_AUTHORITATIVE_FIELDS = [
  'canvasCleared',
  'backgroundStyle',
  'backgroundIntensity',
  'announcementText',
  'locationText',
  'workingHours',
  'contactEmail',
  'socialLinks',
  'brandNiche',
  'brandSubStyle',
  'nicheBrief',
  'customNicheLabel',
  'showStoreNameWithLogo',
  'logoFrameStyle',
] as const;

const BACKGROUND_STYLES = new Set(['world', 'glow', 'texture', 'plain']);
const BACKGROUND_INTENSITIES = new Set(['soft', 'medium', 'bold']);
const LOGO_FRAME_STYLES = new Set(['auto', 'soft', 'circle']);

/** Cap for a mirrored logoUrl (data: logos are upload-capped well
 *  below this; anything longer is junk, not a logo). */
export const LOGO_URL_MAX_CHARS = 393_216;

/**
 * A logo/media value that may travel in a persisted config:
 * https, a raster data: URL, or a same-origin relative path.
 * blob: (dead after reload), javascript:, svg data: (scriptable)
 * and protocol-relative URLs never persist.
 */
export function isPersistableMediaUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (!v || v.length > LOGO_URL_MAX_CHARS) return false;
  if (v.startsWith('https://')) return true;
  if (/^data:image\/(?:png|jpe?g|webp|avif|gif);base64,/i.test(v)) return true;
  // Same-origin relative path, with or without the leading slash
  // (legacy configs carry bare 'logo.jpg'); never protocol-relative
  // //host and never another scheme (javascript:, blob:, http:).
  if (v.startsWith('//')) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return false;
  return /^[\w\-./~%]+(?:\?[^\s<>"]*)?$/.test(v);
}

type Row = Record<string, unknown>;

const asRow = (v: unknown): Row | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : null;

/**
 * Normalize the media bridge + boolean/enum contract fields of a
 * store config IN A COPY (input never mutated):
 *  - images.logo <-> logoUrl mirrored, images.logo authoritative;
 *    non-persistable values (blob:/javascript:/oversized) dropped
 *    from both spellings and from images.hero/banner;
 *  - canvasCleared / showStoreNameWithLogo / variants* keep only
 *    real booleans (canvasCleared only `true` — absence = not
 *    cleared, so JSON round-trips cannot resurrect it);
 *  - backgroundStyle/backgroundIntensity/logoFrameStyle keep only
 *    known enum ids.
 * Everything else (the other contract fields included) passes
 * through untouched — their own sanitizers (copy/image overrides,
 * brand-preview plan) run on their existing paths.
 */
export function normalizeStoreConfigContract<T extends Row>(config: T): T;
export function normalizeStoreConfigContract<T extends Row>(
  config: T | null | undefined,
): T | null | undefined;
export function normalizeStoreConfigContract<T extends Row>(
  config: T | null | undefined,
): T | null | undefined {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return config;
  }
  const next: Row = { ...config };

  // --- media bridge: images.logo <-> logoUrl ---
  const images = asRow(next.images);
  const cleanImages: Row = images ? { ...images } : {};
  for (const slot of ['logo', 'hero', 'banner'] as const) {
    const v = cleanImages[slot];
    if (v !== undefined && !isPersistableMediaUrl(v)) delete cleanImages[slot];
  }
  const slotLogo = isPersistableMediaUrl(cleanImages.logo)
    ? (cleanImages.logo as string)
    : '';
  const flatLogo = isPersistableMediaUrl(next.logoUrl)
    ? (next.logoUrl as string)
    : '';
  const logo = slotLogo || flatLogo;
  if (logo) {
    cleanImages.logo = logo;
    next.logoUrl = logo;
  } else {
    delete cleanImages.logo;
    delete next.logoUrl;
  }
  if (Object.keys(cleanImages).length > 0) next.images = cleanImages;
  else delete next.images;

  // --- boolean contract fields ---
  if (next.canvasCleared !== true) delete next.canvasCleared;
  for (const key of [
    'showStoreNameWithLogo',
    'variantsOverride',
    'variantsEnabled',
  ] as const) {
    if (typeof next[key] !== 'boolean') delete next[key];
  }

  // --- enum contract fields ---
  if (!BACKGROUND_STYLES.has(next.backgroundStyle as string)) {
    delete next.backgroundStyle;
  }
  if (!BACKGROUND_INTENSITIES.has(next.backgroundIntensity as string)) {
    delete next.backgroundIntensity;
  }
  if (!LOGO_FRAME_STYLES.has(next.logoFrameStyle as string)) {
    delete next.logoFrameStyle;
  }

  return next as T;
}

/**
 * Merge the 22 contract fields from `incoming` over `base` for
 * merge/stamp paths (client mergeStoreConfigs + server
 * mergeStampedConfig share this so the two cannot drift):
 *  - authoritative fields: incoming wins INCLUDING absence
 *    (a cleared canvas / removed announcement sticks);
 *  - present-wins fields: incoming wins only when present
 *    (copy/image overrides even when {}, plan/variant carry-overs
 *    when defined), absence preserves base;
 *  - foreign-template writer: base wins for every field (another
 *    template's customization never bleeds into this store).
 * Returns a new object; inputs are never mutated. Callers run
 * normalizeStoreConfigContract on the merged result.
 */
export function mergeCustomizeBuyContractFields(
  base: Row,
  incoming: Row,
  foreignWriter = false,
): Row {
  const out: Row = {};
  const authoritative = new Set<string>(CUSTOMIZE_BUY_AUTHORITATIVE_FIELDS);
  for (const field of CUSTOMIZE_BUY_CONTRACT_FIELDS) {
    if (foreignWriter) {
      // Explicit undefined too: spread over {...base, ...incoming}
      // must erase a foreign writer's value, not merely omit it.
      out[field] = base[field];
    } else if (authoritative.has(field)) {
      // Explicit undefined: absence is authoritative, and omitting
      // the key would let the {...base} spread resurrect it.
      out[field] = incoming[field];
    } else if (incoming[field] !== undefined) {
      out[field] = incoming[field];
    } else if (base[field] !== undefined) {
      out[field] = base[field];
    }
  }
  // logoUrl rides the same present-wins rule; normalization then
  // mirrors it against the merged images.logo.
  const logoSource = foreignWriter ? base : incoming;
  if (logoSource.logoUrl !== undefined) out.logoUrl = logoSource.logoUrl;
  else if (base.logoUrl !== undefined) out.logoUrl = base.logoUrl;
  return out;
}
