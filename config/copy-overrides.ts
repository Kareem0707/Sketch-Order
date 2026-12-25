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
/** Reserved copy-override slots for the labeled Hero controls. They
 * travel inside copyOverrides (already public-DTO allowlisted), so
 * headline/CTA edits survive Studio -> order -> live without a new
 * config field or SQL allowlist change. */
export const HERO_HEADLINE_OVERRIDE_KEY = '__sketch_hero_headline__';
export const HERO_CTA_OVERRIDE_KEY = '__sketch_hero_cta__';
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

export interface RepeatedCopyText {
  /** One marquee sentence, without the loop separator/ornament. */
  unit: string;
  repeat: number;
  /** Exact text between two units in the rendered track. */
  separator: string;
  /** True when the rendered text also ends with the separator
   *  (possibly trimmed by textContent.trim() at the field edge). */
  trailingSeparator: boolean;
}

const REPEAT_SEPARATORS = [
  ' ✦ ',
  ' • ',
  ' · ',
  ' | ',
  ' — ',
  ' – ',
  ' - ',
  ' ✦',
  '✦ ',
  ' •',
  '• ',
  ' ·',
  '· ',
  ' |',
  '| ',
  '\n',
  ' ',
  '✦',
  '•',
  '·',
  '|',
] as const;

function repeatedFromRawUnit(
  rawUnit: string,
  repeat: number,
  trailingSeparator: boolean,
): RepeatedCopyText | null {
  const unit = rawUnit
    .trim()
    .replace(/[\s✦•·|]+$/u, '')
    .trim();
  if (!unit) return null;
  // The separator is whatever the loop put after the sentence:
  // a space, " ✦", "✦ ", " • ", … Recover it verbatim so a
  // replacement can be re-expanded into the identical loop.
  const at = rawUnit.indexOf(unit);
  const separator = at >= 0 ? rawUnit.slice(at + unit.length) : '';
  return { unit, repeat, separator, trailingSeparator };
}

/**
 * Detect a marquee/ticker field whose visible text is one sentence
 * repeated for the seamless loop ("جملة جملة جملة", "جملة ✦جملة ✦",
 * "DROP • DROP •", two clone halves of three, …) and return the
 * SINGLE sentence. The copy key must be that sentence — keying the
 * whole repeated track made the editor show the sentence 3–6 times
 * and a saved replacement collapsed the loop to one copy.
 *
 * Conservative: 2–8 exact repeats of a unit at least
 * `minUnitLength` chars (default 12, so an ordinary repeated short
 * phrase in static copy is never collapsed by sanitize; the inline
 * editor passes a smaller floor only inside a known track).
 */
export function normalizeRepeatedCopyText(
  input: string,
  minUnitLength = 12,
): RepeatedCopyText | null {
  const text = input.trim();
  if (text.length < minUnitLength * 2 || text.length > 3200) return null;
  // Cheap gate for the boundary's per-element scan: the unit's
  // opening must recur inside the first half of the text.
  const probe = text.slice(0, Math.min(16, Math.floor(text.length / 4)));
  if (probe && text.indexOf(probe, minUnitLength) === -1) return null;
  // Largest repeat first = smallest unit = the single sentence
  // (a whole track is two halves × three repeats = six).
  for (let repeat = 8; repeat >= 2; repeat -= 1) {
    // Exact period: unit.repeat(repeat) === text. The raw unit may
    // carry its trailing separator ("sentence ", "tagline ✦").
    if (text.length % repeat === 0) {
      const rawUnit = text.slice(0, text.length / repeat);
      if (
        rawUnit.trim().length >= minUnitLength &&
        rawUnit.repeat(repeat) === text
      ) {
        const found = repeatedFromRawUnit(rawUnit, repeat, true);
        if (found && found.unit.length >= minUnitLength) return found;
      }
    }
    // Trimmed period: (unit + separator).repeat(n) with the final
    // separator trimmed off the field text ("sentence sentence
    // sentence" from `${s} `.repeat(3), "DROP • DROP •" likewise).
    for (let missing = 1; missing <= 3; missing += 1) {
      if ((text.length + missing) % repeat !== 0) continue;
      const period = (text.length + missing) / repeat;
      if (period < minUnitLength) continue;
      const rawUnit = text.slice(0, period);
      const rebuilt = rawUnit.repeat(repeat);
      if (
        rebuilt.slice(0, text.length) === text &&
        /^[\s✦•·|]+$/u.test(rebuilt.slice(text.length))
      ) {
        const found = repeatedFromRawUnit(rawUnit, repeat, true);
        if (found && found.unit.length >= minUnitLength) return found;
      }
    }
    // Joined period: unit + separator + unit + … with no trailing
    // separator (clone spans joined by a flex gap read this way).
    for (const separator of REPEAT_SEPARATORS) {
      const rest = text.length - (repeat - 1) * separator.length;
      if (rest <= 0 || rest % repeat !== 0) continue;
      const unitLength = rest / repeat;
      if (unitLength < minUnitLength) continue;
      const unit = text.slice(0, unitLength);
      if (unit.trim() !== unit) continue;
      let ok = true;
      for (let i = 1; i < repeat; i += 1) {
        const at = i * (unitLength + separator.length);
        if (
          text.slice(at - separator.length, at) !== separator ||
          text.slice(at, at + unitLength) !== unit
        ) {
          ok = false;
          break;
        }
      }
      if (ok) {
        return { unit, repeat, separator, trailingSeparator: false };
      }
    }
  }
  return null;
}

/** Re-expand a replacement sentence into the rendered loop shape. */
export function expandRepeatedCopyText(
  value: string,
  repeated: RepeatedCopyText,
): string {
  const { repeat, separator, trailingSeparator } = repeated;
  if (repeat <= 1) return value;
  const joined = Array.from({ length: repeat }, () => value).join(separator);
  return trailingSeparator ? `${joined}${separator}`.trimEnd() : joined;
}

const AMOUNT =
  '[+\\-−]?\\s*\\d{1,3}(?:[,٬.]\\d{3})+(?:\\.\\d{1,2})?|[+\\-−]?\\s*\\d+(?:\\.\\d{1,2})?';
const CURRENCY = '(?:ج\\.م|جنيه(?:اً|ا)?|EGP|LE|L\\.E\\.|£|€|\\$|ر\\.س|SAR|AED|د\\.إ)';
const PURE_AMOUNT_RE = new RegExp(
  `^(?:${AMOUNT})\\s*${CURRENCY}(?:\\s*(?:بدون خصم|قبل الخصم|بعد الخصم|🎁))?$`,
  'iu',
);
const AMOUNT_PAIR_RE = new RegExp(
  `^(?:${AMOUNT})\\s*${CURRENCY}\\s*(?:بدل|بدلاً من|was)\\s*(?:${AMOUNT})(?:\\s*${CURRENCY})?$`,
  'iu',
);
const TOTAL_LABEL_AMOUNT_RE = new RegExp(
  `^(?:الإجمالي|المجموع(?: الفرعي)?|إجمالي الطلب|المبلغ المستحق|الشحن|رسوم الشحن|رسوم الدفع عند الاستلام|الخصم|Subtotal|Grand total|Total|Shipping|Delivery|Discount|COD fee)\\s*[:：\\-—]?\\s*(?:${AMOUNT})(?:\\s*${CURRENCY})?$`,
  'iu',
);

/**
 * A field that IS a live amount (product price, cart/checkout
 * total, shipping/discount line) rather than merchant copy. Such
 * strings change with the cart/product, and an override keyed by
 * one amount would bleed onto every product/total showing it, so
 * they are locked everywhere (inline editor, boundary, sanitize).
 * Deliberately narrow: a sentence merely CONTAINING an amount
 * ("شحن مجاني فوق 999 ج.م"), a bare spec number ("92") and a
 * total LABEL alone ("الإجمالي") stay editable copy.
 */
export function isDynamicCopyText(input: string): boolean {
  const text = input.trim();
  if (!text || text.length > 80) return false;
  return (
    PURE_AMOUNT_RE.test(text) ||
    AMOUNT_PAIR_RE.test(text) ||
    TOTAL_LABEL_AMOUNT_RE.test(text) ||
    // Computed discount badge ("خصم 18%", "-18%", "18% off").
    /^(?:خصم|وفّر|وفر|save|discount)\s*-?\d+(?:\.\d+)?%$/iu.test(text) ||
    /^-\d+(?:\.\d+)?%$/.test(text) ||
    /^\d+(?:\.\d+)?%\s*(?:خصم|off)$/iu.test(text)
  );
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
    const cleanedKey = cleanCopyText(rawKey).trim();
    if (!cleanedKey) continue;
    // A key that cleaning changed (tags/control inside) can never
    // match a rendered default exactly — drop rather than guess.
    if (cleanedKey !== rawKey.trim()) continue;
    // Legacy marquee keys saved as the whole repeated track (the
    // sentence 3–6 times, often past the key cap) collapse to the
    // single sentence; the boundary re-expands the replacement
    // into the loop. A likewise-repeated value collapses too.
    const repeatedKey = normalizeRepeatedCopyText(cleanedKey);
    const key = repeatedKey ? repeatedKey.unit : cleanedKey;
    if (!key || key.length > COPY_OVERRIDE_MAX_KEY_LENGTH) continue;
    // Live amounts (price/total) are data, not copy — an override
    // keyed by one amount bleeds onto every equal amount.
    if (isDynamicCopyText(key)) continue;
    const cleanedValue = cleanCopyText(rawValue);
    const repeatedValue = repeatedKey
      ? normalizeRepeatedCopyText(cleanedValue.trim())
      : null;
    const value = (repeatedValue ? repeatedValue.unit : cleanedValue).slice(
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
