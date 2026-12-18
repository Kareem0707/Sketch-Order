// Merchant image overrides: original image URL -> replacement
// (data:image WebP from Studio upload, or https URL). Content, not
// design: allowed on Special templates. Key matching ignores the
// query string so the same photo at w=1200 and w=2048 is one slot.
export const IMAGE_OVERRIDE_MAX_ENTRIES = 80;
export const IMAGE_OVERRIDE_MAX_VALUE_LENGTH = 420_000;

export function imageOverrideKey(src: string): string {
  if (!src || src.startsWith('data:')) return src;
  try {
    const u = new URL(src, 'https://sketchorder.vercel.app');
    return u.origin + u.pathname;
  } catch { return src.split('?')[0] ?? src; }
}

export function sanitizeImageOverrides(input: unknown): Record<string, string> | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const out: Record<string, string> = {};
  let n = 0;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (n >= IMAGE_OVERRIDE_MAX_ENTRIES) break;
    if (typeof v !== 'string' || !k || k.length > 600) continue;
    const ok = v.startsWith('data:image/') || /^https:\/\//.test(v) || v.startsWith('/');
    if (!ok || v.length > IMAGE_OVERRIDE_MAX_VALUE_LENGTH) continue;
    const key = imageOverrideKey(k);
    if (out[key]) continue;
    out[key] = v; n++;
  }
  return n ? out : undefined;
}
