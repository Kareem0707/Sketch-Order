// Wave 4 (CODE-16/17/19): shape-safe JSON parsing, quota-safe
// storage writes, and finite-number guards. Every helper is total:
// corrupt storage, private mode, and quota exhaustion degrade to a
// fallback/false instead of crashing a render or a checkout.

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Parse JSON without ever throwing. Returns `fallback` for
 * null/empty/corrupt input, and — when a validator is supplied —
 * for well-formed JSON of the wrong shape (the CODE-16 crash class:
 * `parsed.foo` on a string/array/null that happened to parse).
 */
export function safeJsonParse<T = unknown>(
  raw: string | null | undefined,
  fallback: T = null as T,
  validate?: (value: unknown) => value is T,
): T {
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (validate && !validate(parsed)) return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}

export const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string');

function safeSet(storage: Storage | undefined, key: string, value: string): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    // Quota / private mode: one retry after dropping our own
    // disposable caches (never user data keys) frees space on
    // devices stuffed with old admin caches.
    try {
      for (const cacheKey of [
        'sketch_admin_presync_snapshot',
        'sketch_admin_pricing_cache',
        'sketch_admin_template_overrides_cache',
        'sketch_admin_settings_cache',
      ]) {
        if (cacheKey !== key) storage.removeItem(cacheKey);
      }
      storage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }
}

/** Quota-safe localStorage write: never throws, reports success. */
export function safeLocalSet(key: string, value: string): boolean {
  try {
    return safeSet(typeof localStorage === 'undefined' ? undefined : localStorage, key, value);
  } catch {
    return false;
  }
}

/** Quota-safe sessionStorage write: never throws, reports success. */
export function safeSessionSet(key: string, value: string): boolean {
  try {
    return safeSet(typeof sessionStorage === 'undefined' ? undefined : sessionStorage, key, value);
  } catch {
    return false;
  }
}

export function safeLocalGet(key: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * CODE-19: a finite, non-negative number or the fallback. Accepts
 * numeric strings (DB numeric columns arrive as strings); NaN,
 * Infinity, negatives, null/undefined/objects all fall back — money,
 * stock, fees and percentages must never propagate NaN into totals.
 */
export function safeFiniteNonNeg(value: unknown, fallback = 0): number {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** Finite number (any sign) or fallback. */
export function safeFinite(value: unknown, fallback = 0): number {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  return Number.isFinite(n) ? n : fallback;
}

/** Percentage clamped to 0–100, NaN-safe. */
export function safePct(value: unknown, fallback = 0): number {
  return Math.min(100, safeFiniteNonNeg(value, fallback));
}
