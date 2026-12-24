// Sketch Order — merchant brand-preview image upload (client).
//
// Order submission must never carry base64 image data in the order
// payload: brand-preview blobs are uploaded to the public
// store-brand-images bucket through signed tickets from
// POST /api/brand-preview/upload (bytes go straight to Supabase
// Storage, never through the serverless function), and only the
// returned public https URLs travel in the store config.
//
// Keep this module OUT of the entry bundle: only OrderModal imports
// it (at order submit), so home/templates never pay for it.

const MAX_FILES_PER_REQUEST = 15; // server cap per ticket request
const MAX_FILE_BYTES = 1_048_576; // 1MB, matches the bucket limit
const EXT_BY_MIME: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

interface UploadTicket {
  uploadUrl: string;
  publicUrl: string;
  path: string;
}

const FAIL_AR = 'رفع صور البراند فشل — اتأكد من النت وحاول تاني.';
const TURNSTILE_FAIL_AR =
  'تعذّر إتمام التحقق الأمني — اضغط «إعادة المحاولة» أو حدّث الصفحة للمتابعة';
/** Mints a fresh single-use brand_preview_upload token per chunk. */
export type BrandUploadTokenProvider = () => Promise<string | null>;

/** Blob mime normalized to the server allowlist ('' = WebP preview). */
function blobMime(blob: Blob): string {
  const mime = (blob.type || '').toLowerCase().split(';')[0]?.trim() ?? '';
  return mime || 'image/webp';
}

async function requestTickets(
  items: { blob: Blob; mime: string }[],
  turnstileToken: string,
): Promise<UploadTicket[]> {
  let res: Response;
  try {
    res = await fetch('/api/brand-preview/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        turnstileToken,
        files: items.map((item, i) => ({
          name: `brand-preview-${i + 1}.${EXT_BY_MIME[item.mime]}`,
          mime: item.mime,
          size: item.blob.size,
          kind: 'brand-preview',
        })),
      }),
    });
  } catch {
    throw new Error(FAIL_AR);
  }
  const data = (await res.json().catch(() => null)) as
    | { ok?: boolean; messageAr?: string; uploads?: UploadTicket[] }
    | null;
  if (!res.ok || !data || data.ok === false || !Array.isArray(data.uploads)) {
    throw new Error(data?.messageAr || FAIL_AR);
  }
  if (data.uploads.length !== items.length) throw new Error(FAIL_AR);
  for (const ticket of data.uploads) {
    if (
      !ticket ||
      typeof ticket.uploadUrl !== 'string' ||
      !/^https?:\/\//.test(ticket.uploadUrl) ||
      typeof ticket.publicUrl !== 'string' ||
      !ticket.publicUrl.startsWith('https://')
    ) {
      throw new Error(FAIL_AR);
    }
  }
  return data.uploads;
}

async function putBlob(ticket: UploadTicket, blob: Blob, mime: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(ticket.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': mime, 'x-upsert': 'false' },
      body: blob,
    });
  } catch {
    throw new Error(FAIL_AR);
  }
  if (!res.ok) throw new Error(FAIL_AR);
}

/**
 * Upload brand-preview blobs and map each item id to its public
 * https URL. Throws an Arabic Error on any failure — the caller
 * must not submit the order with blob:/base64 image values.
 * Requests are chunked at the server's 15-file cap.
 */
export async function uploadBrandPreviewBlobs(
  items: { id: string; blob: Blob }[],
  getTurnstileToken?: BrandUploadTokenProvider,
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (!items.length) return out;

  // Dedupe by id (last wins) and validate before any ticket is minted.
  const byId = new Map<string, { id: string; blob: Blob; mime: string }>();
  for (const item of items) {
    const mime = blobMime(item.blob);
    if (!EXT_BY_MIME[mime]) {
      throw new Error('نوع صورة من صور البراند مش مدعوم — المسموح WebP و JPEG و PNG بس.');
    }
    if (!item.blob.size) {
      throw new Error('في صورة من صور البراند فاضية — اختارها تاني وحاول.');
    }
    if (item.blob.size > MAX_FILE_BYTES) {
      throw new Error('في صورة من صور البراند أكبر من 1MB — صغّرها وحاول تاني.');
    }
    byId.set(item.id, { id: item.id, blob: item.blob, mime });
  }
  const unique = [...byId.values()];

  for (let start = 0; start < unique.length; start += MAX_FILES_PER_REQUEST) {
    const chunk = unique.slice(start, start + MAX_FILES_PER_REQUEST);
    // Stage 1 fail-closed: every mint chunk needs a fresh
    // brand_preview_upload token; no provider/token, no mint call.
    const turnstileToken = getTurnstileToken
      ? await getTurnstileToken()
      : null;
    if (!turnstileToken) throw new Error(TURNSTILE_FAIL_AR);
    const tickets = await requestTickets(chunk, turnstileToken);
    await Promise.all(
      chunk.map(async (item, i) => {
        const ticket = tickets[i] as UploadTicket;
        await putBlob(ticket, item.blob, item.mime);
        out[item.id] = ticket.publicUrl;
      }),
    );
  }
  return out;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

const DATA_IMAGE_RE = /^data:image\/(?:webp|jpe?g|png);base64,/i;

/** True when a config carries an image the media bridge must upload
 *  (blob: brand-preview slots or data:-URL Studio uploads). The
 *  OrderModal uses this to mount the brand-upload Turnstile widget
 *  before submit, so the token provider never waits on a widget
 *  that was never rendered. */
export function configNeedsMediaBridge(config: unknown): boolean {
  return /blob:|data:image\/(?:webp|jpe?g|png);base64,/i.test(
    JSON.stringify(config ?? ''),
  );
}

/**
 * Deep-walk a store config (plain objects/arrays), upload every
 * string value starting with 'blob:' OR a raster 'data:image/…'
 * URL and return a NEW config with those values replaced by public
 * https URLs. The input is never mutated; non-plain values (Date,
 * File, …) pass through as-is. Used at order submit so no
 * blob:/base64 image reaches the payload — Studio uploads are
 * data: URLs, and leaving them inline blew the 512KB store_config
 * cap / 2.5MB payload cap for image-heavy customizations (STEP1-2
 * media bridge; logoUrl/images.logo included). Throws an Arabic
 * Error if an image can no longer be read or an upload fails.
 */
export async function replaceBlobUrlsInConfig<T>(
  config: T,
  getTurnstileToken?: BrandUploadTokenProvider,
): Promise<T> {
  const blobUrls = new Set<string>();
  const seen = new WeakSet<object>();
  const collect = (value: unknown): void => {
    if (typeof value === 'string') {
      if (value.startsWith('blob:') || DATA_IMAGE_RE.test(value)) {
        blobUrls.add(value);
      }
      return;
    }
    if (Array.isArray(value)) {
      if (seen.has(value)) return;
      seen.add(value);
      for (const entry of value) collect(entry);
      return;
    }
    if (isPlainObject(value)) {
      if (seen.has(value)) return;
      seen.add(value);
      for (const entry of Object.values(value)) collect(entry);
    }
  };
  collect(config);

  const replacements = new Map<string, string>();
  if (blobUrls.size) {
    const items: { id: string; blob: Blob }[] = [];
    for (const url of blobUrls) {
      let blob: Blob;
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(FAIL_AR);
        blob = await res.blob();
      } catch {
        throw new Error('في صورة من صور البراند ما اتقرتش — اختارها تاني وحاول.');
      }
      items.push({ id: url, blob });
    }
    const uploaded = await uploadBrandPreviewBlobs(items, getTurnstileToken);
    for (const [url, publicUrl] of Object.entries(uploaded)) {
      replacements.set(url, publicUrl);
    }
  }

  const clones = new WeakMap<object, unknown>();
  const rebuild = (value: unknown): unknown => {
    if (typeof value === 'string') return replacements.get(value) ?? value;
    if (Array.isArray(value)) {
      const existing = clones.get(value);
      if (existing) return existing;
      const copy: unknown[] = [];
      clones.set(value, copy);
      for (const entry of value) copy.push(rebuild(entry));
      return copy;
    }
    if (isPlainObject(value)) {
      const existing = clones.get(value);
      if (existing) return existing;
      const copy: Record<string, unknown> = {};
      clones.set(value, copy);
      for (const [key, entry] of Object.entries(value)) copy[key] = rebuild(entry);
      return copy;
    }
    return value;
  };
  return rebuild(config) as T;
}
