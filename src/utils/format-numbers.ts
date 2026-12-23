// Sketch Order — Western (Latin) numerals everywhere (M1, 2026-12-13).
//
// Kareem's rule: every number the site shows — prices, KPIs, charts,
// badges, dates, order counts — uses Western digits (0-9), never
// Arabic-Indic digits, even inside Arabic copy. This module is the
// ONE place numbers/dates are formatted; call sites must not use
// locale formatting with an Arabic locale (which yields Arabic-Indic
// digits) or bare locale formatting (which inherits the visitor's
// browser locale and can do the same).
//
// Arabic month/weekday names and the Arabic percent sign are kept —
// only the digits are Western.
//
// TZ-1/2 (Pass B): dates/times render in Africa/Cairo wall time
// regardless of the viewer's device zone, and legacy Arabic display
// strings parse as Cairo wall time (src/lib/cairoTime.ts). Stored
// timestamps are ISO-8601 UTC; this module is display-only.
import { cairoParts, parseOrderTimestamp } from '../lib/cairoTime';

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const EXTENDED_ARABIC_INDIC = '۰۱۲۳۴۵۶۷۸۹';

/**
 * Convert any Arabic-Indic / Extended Arabic-Indic digits in a value
 * to Western digits. Also normalises the Arabic decimal separator
 * (٫) and thousands separator (٬). Null/undefined become ''.
 * Use for legacy stored strings (e.g. order timestamps saved before
 * M1) that are rendered raw.
 */
export function toLatinDigits(
  input: string | number | null | undefined,
): string {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(EXTENDED_ARABIC_INDIC.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');
}

function finiteOrZero(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/**
 * Grouped Western number: formatNum(12500) -> "12,500".
 * Null/undefined/NaN render as "0" (never "undefined"/"NaN" in UI).
 */
export function formatNum(
  value: number | null | undefined,
  options?: Intl.NumberFormatOptions,
): string {
  return finiteOrZero(value).toLocaleString('en-US', options);
}

/**
 * EGP amount: formatCurrencyEGP(1250) -> "1,250 ج.م".
 * Does NOT round — callers that want whole pounds round first
 * (admin fmtEgp does), so invoice totals keep their piasters.
 */
export function formatCurrencyEGP(
  value: number | null | undefined,
  options?: Intl.NumberFormatOptions,
): string {
  return formatCurrency(value, 'ar', options);
}

/**
 * UX24 unified currency: Arabic "1,250 ج.م", English "EGP 1,250",
 * Western digits in both. Platform chrome must use this (with the
 * platform language) instead of ad-hoc `ج.م` suffixes; merchant
 * storefront currency labels stay merchant-owned.
 */
export function formatCurrency(
  value: number | null | undefined,
  lang: 'ar' | 'en' = 'ar',
  options?: Intl.NumberFormatOptions,
): string {
  const amount = formatNum(value, options);
  return lang === 'en' ? `EGP ${amount}` : `${amount} ج.م`;
}

export interface FormatPercentOptions extends Intl.NumberFormatOptions {
  /**
   * true when `value` is a ratio (0.25 -> "25٪"); default false,
   * i.e. `value` is already in percent points (25 -> "25٪").
   */
  isRatio?: boolean;
}

/** Percent with Western digits: formatPercent(12.5) -> "12.5٪". */
export function formatPercent(
  value: number | null | undefined,
  options?: FormatPercentOptions,
): string {
  const { isRatio, maximumFractionDigits = 1, ...rest } = options ?? {};
  const points = finiteOrZero(value) * (isRatio ? 100 : 1);
  return `${formatNum(points, { maximumFractionDigits, ...rest })}٪`;
}

const MONTHS_AR = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

const WEEKDAYS_AR = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

export interface FormatDateArLatinOptions {
  weekday?: 'long' | 'short';
  day?: 'numeric' | '2-digit';
  month?: 'numeric' | '2-digit' | 'short' | 'long';
  year?: 'numeric' | '2-digit';
  hour?: 'numeric' | '2-digit';
  minute?: 'numeric' | '2-digit';
  second?: 'numeric' | '2-digit';
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function toDate(value: Date | string | number): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  return parseOrderTimestamp(value);
}

/**
 * Arabic date/time with Western digits.
 *
 * No options -> the numeric display shape, Western digits, Cairo
 * wall time: "13/12/2026, 6:05:09 م". Display only — storage is
 * ISO-8601 UTC (TZ-2); parseOrderTimestamp still reads this shape
 * back as Cairo wall time for legacy rows.
 *
 * With options, the requested parts render in Arabic order, e.g.
 * { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric',
 *   minute: '2-digit' } -> "13 ديسمبر 2026، 6:05 م", and
 * { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
 * -> "الأحد، 13 ديسمبر 2026".
 *
 * An unparseable string is returned with its digits Westernised
 * (legacy raw timestamps stay readable); an invalid Date/number
 * returns ''.
 */
export function formatDateArLatin(
  value: Date | string | number | null | undefined,
  options?: FormatDateArLatinOptions,
): string {
  if (value === null || value === undefined || value === '') return '';
  const d = toDate(value);
  if (!d) return typeof value === 'string' ? toLatinDigits(value) : '';

  const parts = cairoParts(d);
  if (!options) {
    const hour24 = parts.hour;
    const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
    const meridiem = hour24 < 12 ? 'ص' : 'م';
    return `${parts.day}/${parts.month}/${parts.year}, ${hour12}:${pad2(parts.minute)}:${pad2(parts.second)} ${meridiem}`;
  }

  const dateParts: string[] = [];
  if (options.weekday) dateParts.push(`${WEEKDAYS_AR[parts.weekday]}،`);
  const numericDate =
    (options.day ?? 'numeric') !== undefined &&
    (options.month === undefined || options.month === 'numeric' || options.month === '2-digit') &&
    options.weekday === undefined;
  if (options.day || options.month || options.year) {
    if (numericDate && options.month && options.year) {
      const day = options.day === '2-digit' ? pad2(parts.day) : String(parts.day);
      const month =
        options.month === '2-digit' ? pad2(parts.month) : String(parts.month);
      const year =
        options.year === '2-digit'
          ? pad2(parts.year % 100)
          : String(parts.year);
      dateParts.push(`${day}/${month}/${year}`);
    } else {
      if (options.day) {
        dateParts.push(options.day === '2-digit' ? pad2(parts.day) : String(parts.day));
      }
      if (options.month) {
        dateParts.push(
          options.month === 'numeric'
            ? String(parts.month)
            : options.month === '2-digit'
              ? pad2(parts.month)
              : MONTHS_AR[parts.month - 1],
        );
      }
      if (options.year) {
        dateParts.push(
          options.year === '2-digit'
            ? pad2(parts.year % 100)
            : String(parts.year),
        );
      }
    }
  }

  let timePart = '';
  if (options.hour || options.minute || options.second) {
    const hour24 = parts.hour;
    const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
    const hour = options.hour === '2-digit' ? pad2(hour12) : String(hour12);
    const minute = pad2(parts.minute);
    timePart =
      options.second !== undefined
        ? `${hour}:${minute}:${pad2(parts.second)} ${hour24 < 12 ? 'ص' : 'م'}`
        : `${hour}:${minute} ${hour24 < 12 ? 'ص' : 'م'}`;
  }

  const datePart = dateParts.join(' ');
  if (datePart && timePart) return `${datePart}، ${timePart}`;
  return datePart || timePart;
}

/** Time only, Western digits: "6:05:09 م" (seconds kept, as before). */
export function formatTimeArLatin(
  value: Date | string | number | null | undefined,
): string {
  return formatDateArLatin(value, {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
}
