// Sketch Order — M4/M5 input normalization (2026-12-13, Worker C).
// ONE canonical spelling per identifier, applied at every server
// boundary (submit, user sync, tracking, admin actions) so the same
// order/store/customer is never split by case, a leading '#', a
// pasted URL, or a phone written three different ways:
//   order code  '#sk-abc123' / 'SKABC123'      -> 'SK-ABC123'
//   email       '  Foo@Bar.COM '               -> 'foo@bar.com'
//   slug        'https://…/#/store/My Shop_x'  -> 'my-shop-x'
//   phone (EG)  '01012345678' / '0020101…'      -> '+201012345678'
// Pure functions, fixture-covered (research/cloud-sync-overhaul-
// 2026-12-13/workerC/fixtures.mjs).

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Arabic-Indic / Eastern digits -> ASCII, everything else kept. */
export function asciiDigits(raw: string): string {
  return raw.replace(/[٠-٩۰-۹]/g, (c) => {
    const a = ARABIC_DIGITS.indexOf(c);
    if (a >= 0) return String(a);
    return String(EASTERN_DIGITS.indexOf(c));
  });
}

/**
 * Canonical order code: upper-case, no leading '#', no spaces.
 * A bare suffix ('ABC123') gains the SK- prefix; 'SKABC123' too.
 * Returns '' when the input cannot be an order code.
 */
export function normalizeOrderCode(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  let s = asciiDigits(String(raw)).trim().toUpperCase();
  // Pasted link / deep link: pull the code out of ?order= or /SK-…
  // Dash required here so 'sketchorder' in a pasted URL never
  // masquerades as a code ('SK-ETCHORDER').
  const inUrl = s.match(/(?<![A-Z0-9])SK-([A-Z0-9]{4,12})(?![A-Z0-9])/);
  s = s.replace(/^#+/, '').replace(/[\s_]+/g, '');
  if (/^SK-[A-Z0-9]{4,12}$/.test(s)) return s;
  if (/^SK[A-Z0-9]{4,12}$/.test(s)) return `SK-${s.slice(2)}`;
  if (/^[A-Z0-9]{4,12}$/.test(s) && /[A-Z]/.test(s) && /\d/.test(s)) return `SK-${s}`;
  if (inUrl) return `SK-${inUrl[1]}`;
  return '';
}

/** Canonical email: trimmed + lower-case. '' when not email-shaped. */
export function normalizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const s = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : '';
}

/**
 * Canonical store slug from anything a client might paste: bare slug,
 * 'My Shop', 'my_shop', a full store URL (hash route or subdomain),
 * or 'slug.<site-host>'. Returns '' when nothing slug-like
 * survives. Never invents characters: spaces/underscores become '-',
 * other punctuation is dropped, runs of '-' collapse.
 */
export function normalizeSlug(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let s = raw.trim().toLowerCase();
  if (!s) return '';
  // Clean or legacy hash store link anywhere inside a pasted URL/text.
  const inPath = s.match(/(?:#)?\/store\/(.+)$/);
  if (inPath) s = (inPath[1] ?? '').split(/[?#]/)[0] ?? '';
  else {
    s = s.replace(/^https?:\/\//, '');
    // subdomain form: <slug>.sketchorder.* / <slug>.store
    const sub = s.match(/^([a-z0-9-]+)\.(?:sketchorder\.(?:com|store|vercel\.app)|store)(?:[/?#]|$)/);
    if (sub) s = sub[1] ?? '';
    else s = s.split(/[/?#]/)[0] ?? '';
  }
  try {
    s = decodeURIComponent(s);
  } catch {
    // Keep the raw segment; the charset filter below still applies.
  }
  s = s
    .replace(/\.sketchorder\.(com|store)$/, '')
    .replace(/\.store$/, '')
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    // 63 = parse ceiling for EXISTING slugs in pasted links; new
    // slugs are capped at 50 by slugValidationError (order-validation).
    .slice(0, 63)
    .replace(/-+$/, '');
  return /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(s) ? s : '';
}

/**
 * Canonical Egyptian phone in E.164 ('+20…'). Accepts 01xxxxxxxxx,
 * 1xxxxxxxxx, 201xxxxxxxxx, +201xxxxxxxxx, 00201xxxxxxxxx, with any
 * spacing/dashes/Arabic digits. Strict Egyptian mobile only
 * (010/011/012/015 + 8 digits); dummy/filler numbers are rejected
 * (QA Stage2 — mirrors checkout/egyptian-phone.ts so a direct API
 * call cannot bypass the client dummy rejection). Returns '' for
 * anything else, non-Egyptian numbers included.
 */
const DUMMY_EG_PHONES = new Set(['01012345678', '01000000000', '01111111111']);

export function normalizePhoneEg(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  const text = asciiDigits(String(raw)).trim();
  let digits = text.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0020')) digits = digits.slice(2); // -> 20…
  let local = '';
  if (digits.startsWith('20') && digits.length === 12) local = `0${digits.slice(2)}`;
  else if (digits.startsWith('01') && digits.length === 11) local = digits;
  else if (digits.startsWith('1') && digits.length === 10) local = `0${digits}`;
  if (!/^01[0125]\d{8}$/.test(local) || DUMMY_EG_PHONES.has(local)) return '';
  return `+20${local.slice(1)}`;
}

/**
 * Every spelling a stored phone might have, for equality lookups
 * against legacy rows written before normalization (+20…, 20…,
 * 01…, 1…). Canonical form first.
 */
export function phoneVariants(raw: unknown): string[] {
  const canonical = normalizePhoneEg(raw);
  if (!canonical) return [];
  const out = [canonical];
  if (canonical.startsWith('+20') && canonical.length === 13) {
    const national = canonical.slice(3); // 1xxxxxxxxx
    out.push(`20${national}`, `0${national}`, national);
  }
  return [...new Set(out)];
}

/** Mask an email for public tracking output: ka•••@gmail.com */
export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at < 1) return '';
  const head = email.slice(0, Math.min(2, at));
  return `${head}•••${email.slice(at)}`;
}

/** Mask a phone for public tracking output: +20•••••678 */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 6) return '';
  return `+${digits.slice(0, 2)}•••••${digits.slice(-3)}`;
}
