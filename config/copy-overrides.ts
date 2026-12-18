// Sketch Order — merchant copy overrides (text editability,
// 2026-12-18). SINGLE SOURCE imported by the frontend
// (storeSanitize, Studio panel caps) AND the /api functions
// (orders-submit, admin-orders stamp, orders-resend) so the caps
// and cleaning rules can never drift between layers (same pattern
// as config/template-tiers.ts). No imports from src/ — this file
// must stay loadable by both bundles and by plain Node
// (scripts/copy-overrides-fixtures.mjs).
//
// Architecture (Kareem's mandate): config.copyOverrides is a flat
// Record<string,string> keyed by the EXACT default visible string
// as rendered (Arabic and English defaults are separate keys).
// CopyOverrideBoundary (src/components/storefront/) replaces
// exact trimmed text-node / placeholder / aria-label / title
// matches at render time. Absent/empty = every default renders
// byte-identically to before. Layout/geometry/typography/motion
// stay locked on Special templates — copyOverrides is CONTENT,
// never a locked key (see config/template-tiers.ts).
//
// Values are plain text only: they land in text nodes and
// attributes via DOM APIs, never innerHTML, so markup could not
// execute anyway — tags/control chars are still stripped here so
// a crafted payload cannot smuggle invisible or oversized text
// into a store config (512KB store_config cap, payload-limits).

/** Max edited strings kept per store config. 1200 covers every
 *  registry field of the largest template (1029 slots, paradigm)
 *  so literally every text can be edited; the 512KB config cap
 *  still bounds total payload. */
export const COPY_OVERRIDE_MAX_ENTRIES = 1200;
/** Max length of one default-string key. */
export const COPY_OVERRIDE_MAX_KEY_LENGTH = 800;
/** Max length of one merchant replacement value. */
export const COPY_OVERRIDE_MAX_VALUE_LENGTH = 800;

// HTML tags + C0/C1 control chars (tab/newline kept: a merchant
// may legitimately break a long line; the boundary preserves
// surrounding whitespace and CSS decides how it collapses).
const TAG_RE = /<[^>]*>/g;
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

function cleanCopyText(value: string): string {
  return value.replace(TAG_RE, '').replace(CONTROL_RE, '');
}

/**
 * Clean an untrusted copyOverrides value.
 *
 * - non-object / array / null -> undefined (absent)
 * - keys: trimmed exact default strings, 1..MAX_KEY_LENGTH,
 *   no tags/control chars; anything else dropped
 * - values: strings only, tags/control stripped, capped at
 *   MAX_VALUE_LENGTH; empty or identical-to-key values dropped
 *   (empty input in Studio = reset to default, never a blank)
 * - at most MAX_ENTRIES entries (first wins, insertion order)
 * - returns undefined when nothing survives, so clean configs
 *   carry no copyOverrides key at all
 *
 * Pure; never mutates the input.
 */
export function sanitizeCopyOverrides(
  input: unknown,
): Record<string, string> | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return undefined;
  }
  const out: Record<string, string> = {};
  let count = 0;
  for (const [rawKey, rawValue] of Object.entries(
    input as Record<string, unknown>,
  )) {
    if (count >= COPY_OVERRIDE_MAX_ENTRIES) break;
    if (typeof rawValue !== 'string') continue;
    const key = cleanCopyText(rawKey).trim();
    if (!key || key.length > COPY_OVERRIDE_MAX_KEY_LENGTH) continue;
    // A key that cleaning changed (tags/control inside) can never
    // match a rendered default exactly — drop rather than guess.
    if (key !== rawKey.trim()) continue;
    const value = cleanCopyText(rawValue).slice(
      0,
      COPY_OVERRIDE_MAX_VALUE_LENGTH,
    );
    if (!value.trim() || value === key) continue;
    if (Object.prototype.hasOwnProperty.call(out, key)) continue;
    out[key] = value;
    count += 1;
  }
  return count > 0 ? out : undefined;
}

/**
 * Return a shallow copy of `config` with copyOverrides replaced
 * by its sanitized form (key deleted when nothing survives).
 * Configs without the key pass through as the SAME reference —
 * zero behavior change for every existing store/order.
 */
export function sanitizeConfigCopyOverrides<
  T extends Record<string, unknown>,
>(config: T): T;
export function sanitizeConfigCopyOverrides<
  T extends Record<string, unknown>,
>(config: T | null | undefined): T | null | undefined;
export function sanitizeConfigCopyOverrides<
  T extends Record<string, unknown>,
>(config: T | null | undefined): T | null | undefined {
  if (!config || !('copyOverrides' in config)) return config;
  const cleaned = sanitizeCopyOverrides(config.copyOverrides);
  if (cleaned === undefined) {
    if (config.copyOverrides === undefined) return config;
    const next: Record<string, unknown> = { ...config };
    delete next.copyOverrides;
    return next as T;
  }
  return { ...config, copyOverrides: cleaned };
}
