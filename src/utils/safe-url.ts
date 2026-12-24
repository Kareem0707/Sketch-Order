// Sketch Order — WAVE 3 (SEC19) merchant URL safety.
//
// Merchant-controlled URLs (logo/hero/product images, payment and
// checkout links, social links) are rendered into href/src. Only
// https:// absolute URLs and same-site relative paths survive;
// javascript:, data:, vbscript:, blob:, http:, protocol-relative
// //host (incl. backslash smuggling /\\host), and control-char
// smuggling ("java\tscript:") are rejected.
// Returns the cleaned URL or '' — callers render nothing for ''.

const CONTROL_CHARS = /[\u0000-\u0020\u007f]/g;

/**
 * Clean a merchant URL for href/src use.
 * opts.allowDataImage: permit data:image/(png|jpeg|webp|gif) for
 * image slots that legitimately carry compressed uploads as data
 * URLs (logo/hero/product). Never for links.
 */
export function safeUrl(
  raw: unknown,
  opts: { allowDataImage?: boolean } = {},
): string {
  if (typeof raw !== 'string') return '';
  const value = raw.replace(CONTROL_CHARS, '').trim();
  if (!value) return '';
  // Backslash smuggling: browsers treat \\ as / in special-scheme
  // URLs, so '/\\evil.example' resolves protocol-relative to
  // evil.example. No legitimate merchant URL needs a backslash.
  if (value.includes('\\')) return '';
  if (opts.allowDataImage && /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value)) {
    return value;
  }
  // Same-origin object URLs (upload previews) — image slots only.
  if (opts.allowDataImage && value.startsWith('blob:')) return value;
  // Relative same-site paths and hash routes.
  if (
    (value.startsWith('/') && !value.startsWith('//')) ||
    value.startsWith('#/') ||
    value.startsWith('./') ||
    value.startsWith('../')
  ) {
    return value;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return '';
    if (!parsed.hostname || parsed.username || parsed.password) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

/** Image-slot variant: https / relative / compressed data image. */
export const safeImageUrl = (raw: unknown): string =>
  safeUrl(raw, { allowDataImage: true });

export const isSafeUrl = (raw: unknown): boolean => safeUrl(raw) !== '';

/**
 * mailto: href for a customer/merchant email. The address is
 * stripped of whitespace/control and header-injection characters
 * (?, &, #, quotes, angle brackets) so a stored email can never
 * smuggle ?bcc=/subject headers; subject/body are encoded.
 * Returns '' for anything that is not a plausible single address.
 */
export function safeMailtoHref(
  raw: unknown,
  opts: { subject?: string; body?: string } = {},
): string {
  if (typeof raw !== 'string') return '';
  const email = raw.replace(/[\u0000-\u0020\u007f?&#"'<>\\]/g, '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return '';
  const params = [
    opts.subject ? `subject=${encodeURIComponent(opts.subject)}` : '',
    opts.body ? `body=${encodeURIComponent(opts.body)}` : '',
  ].filter(Boolean);
  return `mailto:${email}${params.length ? `?${params.join('&')}` : ''}`;
}

/**
 * tel: href for a merchant phone: digits and one leading + only,
 * so a stored number can never carry ;params or other URI tricks.
 * Returns '' when fewer than 7 digits remain.
 */
export function safeTelHref(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 7) return '';
  return `tel:${raw.trim().startsWith('+') ? '+' : ''}${digits}`;
}
