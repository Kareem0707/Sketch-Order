// Checkout M1 (2026-12-13) — Egyptian WhatsApp validation.
//
// The order form must never ship a placeholder/dummy number to the
// admin: the Studio draft default (01012345678) and the obvious
// filler numbers are rejected outright, and every accepted number is
// normalized to the local 01xxxxxxxxx form before it enters the
// order payload (so +20 / 0020 / spaced / dashed input all land in
// website_orders.whatsapp_number identically).

export const EGYPTIAN_PHONE_RE = /^01[0125]\d{8}$/;

/** Placeholder/filler numbers that must never be accepted as real. */
export const DUMMY_EGYPTIAN_PHONES: ReadonlySet<string> = new Set([
  '01012345678',
  '01000000000',
  '01111111111',
]);

export const PHONE_HELPER_AR =
  'من فضلك أدخل رقم واتساب حقيقي للتواصل وتفعيل متجرك';

const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const EXTENDED_ARABIC_INDIC_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/**
 * Normalize raw user input to the local Egyptian form 01xxxxxxxxx.
 * Accepts +20…, 0020…, 20… (12 digits), spaces, dashes, parentheses
 * and Arabic-Indic digits. Returns null when the result is not a
 * valid Egyptian mobile number (dummy rejection is separate — see
 * validateEgyptianPhone — so callers can tell "not a number" apart
 * from "placeholder number").
 */
export function normalizeEgyptianPhone(raw: string): string | null {
  if (!raw) return null;
  let digits = raw
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(EXTENDED_ARABIC_INDIC_DIGITS.indexOf(d)))
    // Fullwidth digits from some phone keyboards / pasted contacts.
    .replace(/[０-９]/g, (d) => String(d.charCodeAt(0) - 0xff10))
    // BLOCK3-4: dots are a common grouping separator (0101.234.5678)
    // alongside spaces/dashes/parentheses.
    .replace(/[\s\-().]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('0020')) digits = digits.slice(4);
  // International trunk form +20 (0)101…: after the country code a
  // parenthesised 0 is not dialled — drop it (20 + 0 + 10 digits).
  if (digits.startsWith('200') && digits.length === 13) digits = digits.slice(3);
  else if (digits.startsWith('20') && digits.length === 12) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith('1')) digits = `0${digits}`;
  return EGYPTIAN_PHONE_RE.test(digits) ? digits : null;
}

export type EgyptianPhoneValidation =
  | { ok: true; normalized: string }
  | { ok: false; reason: 'empty' | 'invalid' | 'dummy' };

export function validateEgyptianPhone(raw: string): EgyptianPhoneValidation {
  if (!raw.trim()) return { ok: false, reason: 'empty' };
  const normalized = normalizeEgyptianPhone(raw);
  if (!normalized) return { ok: false, reason: 'invalid' };
  if (DUMMY_EGYPTIAN_PHONES.has(normalized)) return { ok: false, reason: 'dummy' };
  return { ok: true, normalized };
}

export function isDummyEgyptianPhone(raw: string): boolean {
  const normalized = normalizeEgyptianPhone(raw);
  return normalized !== null && DUMMY_EGYPTIAN_PHONES.has(normalized);
}
