// Sketch Order — WAVE 3 (SEC19) merchant URL safety.
//
// Merchant-controlled URLs (logo/hero/product images, payment and
// checkout links, social links) are rendered into href/src. Only
// https:// absolute URLs and same-site relative paths survive;
// javascript:, data:, vbscript:, blob:, http:, protocol-relative
// //host, and control-char smuggling ("java\tscript:") are rejected.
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
