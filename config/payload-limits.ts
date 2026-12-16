// VER-01 (Pass A, 2026-12-16) — order payload size contract,
// shared by the browser checkout, the Studio image pipeline and
// the API handlers so all three enforce the SAME numbers.
//
// Before this, customStoreConfig was unbounded: base64 Studio
// images inside the config + a base64 receipt could exceed
// Vercel's ~4.5MB function body limit and the buyer got a raw
// platform 413 with no Arabic explanation and no saved order.
// Now: the client preflights the whole payload at 2.5MB (Arabic
// guidance, nothing sent), the server rejects a storeConfig over
// 512KB with a structured Arabic 413, and Studio uploads are
// compressed to per-slot output caps (high-res-uploader.ts) so a
// normal hero+banner+logo config fits the 512KB budget.

/** Whole POST /api/orders/submit body cap (client preflight). */
export const MAX_ORDER_PAYLOAD_BYTES = Math.floor(2.5 * 1024 * 1024);

/** customStoreConfig JSON cap (server-enforced, HTTP 413). */
export const MAX_STORE_CONFIG_BYTES = 512 * 1024;

export const PAYLOAD_TOO_LARGE_AR =
  'حجم بيانات الطلب كبير زيادة عن اللازم — غالباً بسبب صور الاستوديو. قلّل حجم صور الهيرو والبانر واللوجو أو استبدلها بصور أصغر، وبعدين حاول تاني. الطلب لم يُرسل ولم يُحفظ بعد.';

export const STORE_CONFIG_TOO_LARGE_AR =
  'بيانات تصميم المتجر أكبر من الحد المسموح (512KB) — غالباً بسبب صور مرفوعة كبيرة. قلّل حجم صور الهيرو والبانر واللوجو من الاستوديو وحاول تاني. الطلب لم يُحفظ بعد.';

/** UTF-8 byte length of a JSON-serializable value (0 if not). */
export function jsonByteLength(value: unknown): number {
  try {
    const text = JSON.stringify(value);
    return text ? new TextEncoder().encode(text).length : 0;
  } catch {
    return 0;
  }
}
