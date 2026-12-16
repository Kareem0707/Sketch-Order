// TZ-1..4 (Pass B, 2026-12-16): Africa/Cairo is THE business timezone.
//
// Before this, analytics bucketed by the VIEWER's local day/hour (an
// admin travelling, or a merchant phone set to another zone, saw
// orders shift days), order timestamps were stored as Arabic display
// strings and reparsed viewer-local, and CSV filenames used the UTC
// date (wrong for the first 2 hours of every Cairo day).
//
// Contract now: store ISO-8601 UTC; parse legacy Arabic display
// strings as CAIRO WALL TIME (that is what they were when written on
// an Egyptian device); bucket/format in Africa/Cairo via Intl, which
// carries Egypt's DST rules (UTC+2, UTC+3 late Apr–late Oct).

export const CAIRO_TZ = 'Africa/Cairo';

export interface CairoParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number;
  second: number;
  /** 0 = Sunday … 6 = Saturday, in Cairo. */
  weekday: number;
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
};

const partsFormatter = new Intl.DateTimeFormat('en-GB-u-nu-latn', {
  timeZone: CAIRO_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
  weekday: 'short',
});

/** Wall-clock parts of an instant in Africa/Cairo. */
export function cairoParts(date: Date): CairoParts {
  const raw: Record<string, string> = {};
  for (const part of partsFormatter.formatToParts(date)) {
    if (part.type !== 'literal') raw[part.type] = part.value;
  }
  return {
    year: Number(raw.year),
    month: Number(raw.month),
    day: Number(raw.day),
    hour: Number(raw.hour) % 24,
    minute: Number(raw.minute),
    second: Number(raw.second),
    weekday: WEEKDAY_INDEX[raw.weekday] ?? 0,
  };
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** yyyy-mm-dd of an instant in Cairo (analytics bucket / CSV name). */
export function cairoDateKey(date: Date = new Date()): string {
  const p = cairoParts(date);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** yyyy-mm of an instant in Cairo. */
export function cairoMonthKey(date: Date): string {
  const p = cairoParts(date);
  return `${p.year}-${pad2(p.month)}`;
}

export function cairoHour(date: Date): number {
  return cairoParts(date).hour;
}

/** Pure yyyy-mm-dd arithmetic (no timezone involved). */
export function shiftDateKey(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`;
}

/** Weekday (0=Sun) of a yyyy-mm-dd calendar date. */
export function weekdayOfDateKey(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Monday (yyyy-mm-dd) of the week containing a Cairo date key. */
export function mondayOfDateKey(key: string): string {
  return shiftDateKey(key, -((weekdayOfDateKey(key) + 6) % 7));
}

/**
 * Instant whose Cairo wall clock reads the given parts. Iterates the
 * Intl offset twice so DST transition days resolve correctly.
 */
export function cairoWallToDate(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): Date {
  let guess = Date.UTC(year, month - 1, day, hour, minute, second);
  for (let i = 0; i < 3; i += 1) {
    const p = cairoParts(new Date(guess));
    const seenAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const wantedAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
    const diff = wantedAsUtc - seenAsUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const EXTENDED_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
function normalizeDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(EXTENDED_DIGITS.indexOf(d)))
    .replace(/[‏‎]/g, '');
}

/**
 * Parse a stored timestamp to an instant:
 *  - ISO-8601 with offset/Z: native, unambiguous.
 *  - Naive "yyyy-mm-dd[ T]hh:mm[:ss]" and date-only: Cairo wall time.
 *  - Legacy Arabic display "d/m/yyyy, h:mm:ss ص|م" (and Arabic-Indic
 *    digits): Cairo wall time — never viewer-local (TZ-2/3).
 * Returns null when unparseable; callers must not guess.
 */
export function parseOrderTimestamp(
  value: string | number | null | undefined,
): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const trimmed = normalizeDigits(value.trim());
  // ISO with an explicit zone designator.
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  // Naive ISO / date-only: Cairo wall time.
  const iso = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (iso) {
    return cairoWallToDate(
      Number(iso[1]), Number(iso[2]), Number(iso[3]),
      Number(iso[4] ?? 0), Number(iso[5] ?? 0), Number(iso[6] ?? 0),
    );
  }
  // Legacy Arabic display string: day/month/year[, h:mm[:ss] ص|م].
  const legacy = trimmed.replace(/،/g, ',').match(
    /(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(ص|م|AM|PM)?)?/i,
  );
  if (legacy) {
    let hour = legacy[4] ? Number(legacy[4]) : 0;
    const meridiem = legacy[7];
    if (meridiem === 'م' || /^pm$/i.test(meridiem ?? '')) {
      if (hour < 12) hour += 12;
    } else if (meridiem === 'ص' || /^am$/i.test(meridiem ?? '')) {
      if (hour === 12) hour = 0;
    }
    return cairoWallToDate(
      Number(legacy[3]), Number(legacy[2]), Number(legacy[1]),
      hour, Number(legacy[5] ?? 0), Number(legacy[6] ?? 0),
    );
  }
  const fallback = new Date(trimmed);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

/** Normalize any stored timestamp to ISO-8601 UTC ('' when unknown). */
export function toIsoTimestamp(
  value: string | number | null | undefined,
): string {
  const d = parseOrderTimestamp(value);
  return d ? d.toISOString() : '';
}
