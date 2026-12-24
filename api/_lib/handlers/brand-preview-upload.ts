// Sketch Order — merchant brand-preview image upload tickets.
// POST /api/brand-preview/upload
//   { files: [{ name, mime, size, kind }] } (max 15)
//   -> { ok, uploads: [{ uploadUrl, publicUrl, path }] }
//
// Order submission must never carry base64 image data in the order
// payload: the client PUTs each brand-preview WebP blob straight to
// the PUBLIC store-brand-images bucket through the signed upload URL
// minted here (same ticket pattern as support-upload /
// support.ts createSignedUpload), then submits only the returned
// public https URLs in the store config. The bucket is public
// because these images are storefront branding (logo/hero/product
// previews) rendered to every visitor — unlike the private
// support-attachments bucket. Mime and size are validated
// server-side BEFORE a ticket is minted (webp/jpeg/png, 1MB each),
// the bucket enforces the same limit/mime list, and storage paths
// are bare UUIDs — no client name/kind ever reaches the key.
//
// QA (magic bytes): ticket minting cannot see the bytes (direct
// PUT), so a declared image/webp could hide SVG/HTML. Two server
// checks close that: (1) if a ticket request carries the file head
// (headBase64/dataUrl/base64) it is sniffed BEFORE minting and a
// mismatch is rejected; (2) POST { action:'verify', paths:[...] }
// head-fetches already-uploaded objects, sniffs them against their
// extension and DELETES + rejects any disguised non-image. The
// order submit path runs the same verification claim-time before
// an order may reference these URLs (orders-submit.ts), so a
// disguised object can never end up claimed by a store.
import { randomUUID } from 'node:crypto';
import {
  envNotConfiguredBody,
  fetchWithTimeout,
  isSameOrigin,
  parseBody,
  str,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import { enforceRateLimit, safeApiError } from '../rate-limit.ts';
import { enforceTurnstile } from '../turnstile.ts';
import {
  decodeBase64Upload,
  sniffReceiptType,
  verifyStoredBrandPreviewImage,
} from '../upload-validation.ts';

const BUCKET = 'store-brand-images';
const MAX_FILES = 15;
const MAX_FILE_BYTES = 1_048_576; // 1MB, matches the bucket file_size_limit
const ALLOWED_MIME_TYPES = ['image/webp', 'image/jpeg', 'image/png'] as const;
// Extension is derived from the validated mime ONLY — never from the
// client-supplied file name.
const EXT_BY_MIME: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

type Row = Record<string, unknown>;

function storageHeaders(cfg: SupabaseConfig): Record<string, string> {
  return { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` };
}

// Idempotent bucket ensure, cached per warm instance once it has
// succeeded (created or already existed). A transient failure is
// NOT cached, so the next request retries the ensure.
let bucketEnsured = false;
let bucketEnsuring: Promise<boolean> | null = null;

async function ensureBucket(cfg: SupabaseConfig): Promise<boolean> {
  if (bucketEnsured) return true;
  bucketEnsuring ??= (async () => {
    try {
      const res = await fetchWithTimeout(
        `${cfg.url}/storage/v1/bucket`,
        {
          method: 'POST',
          headers: { ...storageHeaders(cfg), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: BUCKET,
            name: BUCKET,
            public: true,
            file_size_limit: MAX_FILE_BYTES,
            allowed_mime_types: [...ALLOWED_MIME_TYPES],
          }),
        },
        8000,
      );
      if (res.ok) return true;
      // Already-exists is success (idempotent ensure): Supabase
      // answers 400/409 with an "already exists" / duplicate message.
      const data = (await res.json().catch(() => null)) as Row | null;
      const message = `${str(data?.message, 300)} ${str(data?.error, 300)}`.toLowerCase();
      return /already exists|duplicate/.test(message);
    } catch {
      return false;
    }
  })();
  try {
    bucketEnsured = await bucketEnsuring;
    return bucketEnsured;
  } finally {
    bucketEnsuring = null;
  }
}

/** Signed upload URL for one UUID object (client PUTs bytes directly). */
async function createSignedUpload(
  cfg: SupabaseConfig,
  path: string,
): Promise<string | null> {
  try {
    const res = await fetchWithTimeout(
      `${cfg.url}/storage/v1/object/upload/sign/${BUCKET}/${encodeURIComponent(path)}`,
      {
        method: 'POST',
        headers: { ...storageHeaders(cfg), 'Content-Type': 'application/json' },
        body: '{}',
      },
      8000,
    );
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as Row | null;
    const signed = str(data?.url, 2000);
    if (!signed) return null;
    return signed.startsWith('http')
      ? signed
      : `${cfg.url}/storage/v1${signed.startsWith('/') ? '' : '/'}${signed}`;
  } catch {
    return null;
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    if (req.method !== 'POST') {
      res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'الطريقة دي مش مدعومة.' });
      return;
    }
    if (!isSameOrigin(req)) {
      res.status(403).json({ ok: false, errorCode: 'cross_origin', messageAr: 'الطلب ده من مصدر غير مسموح.' });
      return;
    }
    const cfg = supabaseServiceConfig();
    if (!cfg) {
      res.status(503).json(envNotConfiguredBody());
      return;
    }
    const body = parseBody(req);
    if (!body) {
      res.status(400).json({ ok: false, errorCode: 'bad_body', messageAr: 'بيانات الرفع مش صالحة — حاول تاني.' });
      return;
    }

    if (
      !(await enforceRateLimit(req, res, {
        bucket: 'brand-preview-upload',
        limit: 20,
        windowSec: 600,
      }))
    ) {
      return;
    }

    // Post-upload verification: sniff stored objects, delete and
    // reject disguised non-images (SVG/HTML/…). Paths are the bare
    // UUID names this handler minted — anything else is refused.
    if (str(body.action, 40).toLowerCase() === 'verify') {
      const rawPaths = Array.isArray(body.paths)
        ? body.paths
        : Array.isArray(body.uploads)
          ? (body.uploads as Row[]).map((u) => (u && typeof u === 'object' ? u.path : u))
          : [];
      const paths = rawPaths.map((v) => str(v, 200).trim()).filter(Boolean);
      if (!paths.length || paths.length > MAX_FILES) {
        res.status(400).json({ ok: false, errorCode: 'bad_file', messageAr: 'مفيش صور للتحقق منها.' });
        return;
      }
      for (const path of paths) {
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|jpeg|png)$/i.test(path)) {
          res.status(400).json({ ok: false, errorCode: 'bad_file', messageAr: 'مسار صورة من الصور مش صالح — حاول تاني.' });
          return;
        }
        const check = await verifyStoredBrandPreviewImage(cfg, path);
        if (!check.ok) {
          res.status(check.reason === 'unavailable' ? 502 : 400).json({
            ok: false,
            errorCode: check.reason === 'unavailable' ? 'brand_image_unavailable' : 'bad_brand_image',
            messageAr: check.reason === 'unavailable'
              ? 'تعذّر التأكد من صورة من الصور — حاول تاني بعد لحظات.'
              : 'في صورة مش صورة سليمة (WebP أو JPEG أو PNG) واتشالت — ارفعها من جديد.',
          });
          return;
        }
      }
      res.status(200).json({ ok: true, verified: paths.length });
      return;
    }

    // Stage 1: ticket MINTING is Turnstile-protected (action
    // 'brand_preview_upload', distinct from brand_preview_analyze;
    // tokens are single-use). The post-upload {action:'verify'}
    // branch above is deliberately not captcha-gated: it mints
    // nothing and the mint token is already consumed by then.
    if (!(await enforceTurnstile(req, res, body, 'brand_preview_upload'))) {
      return;
    }

    const files = Array.isArray(body.files) ? (body.files as Row[]) : [];
    if (!files.length) {
      res.status(400).json({ ok: false, errorCode: 'no_files', messageAr: 'مفيش صور للرفع.' });
      return;
    }
    if (files.length > MAX_FILES) {
      res.status(400).json({
        ok: false,
        errorCode: 'too_many_files',
        messageAr: `أقصى عدد صور في الرفعة الواحدة ${MAX_FILES} صورة.`,
      });
      return;
    }

    const mimes: string[] = [];
    for (const file of files) {
      if (!file || typeof file !== 'object' || Array.isArray(file)) {
        res.status(400).json({ ok: false, errorCode: 'bad_file', messageAr: 'بيانات صورة من الصور مش صالحة — حاول تاني.' });
        return;
      }
      const mime = str(file.mime, 120).toLowerCase().split(';')[0]?.trim() ?? '';
      const size = typeof file.size === 'number' ? file.size : Number(file.size);
      if (!EXT_BY_MIME[mime]) {
        res.status(400).json({
          ok: false,
          errorCode: 'bad_file',
          messageAr: 'نوع صورة من الصور مش مدعوم — المسموح WebP و JPEG و PNG بس.',
        });
        return;
      }
      if (!Number.isFinite(size) || size <= 0) {
        res.status(400).json({ ok: false, errorCode: 'bad_file', messageAr: 'في صورة فاضية أو حجمها مش معروف — حاول تاني.' });
        return;
      }
      if (size > MAX_FILE_BYTES) {
        res.status(400).json({ ok: false, errorCode: 'bad_file', messageAr: 'في صورة أكبر من 1MB — صغّرها وحاول تاني.' });
        return;
      }
      // Optional inline head/full bytes: when the client sends
      // them, the BYTES decide — a declared image mime whose magic
      // bytes are SVG/HTML/anything else never gets a ticket.
      const inline = file.headBase64 ?? file.dataUrl ?? file.base64;
      if (inline !== undefined && inline !== null && inline !== '') {
        const decoded = decodeBase64Upload(inline, MAX_FILE_BYTES);
        const sniffed = decoded ? sniffReceiptType(decoded.bytes) : null;
        if (!sniffed || sniffed.mime !== mime) {
          res.status(400).json({
            ok: false,
            errorCode: 'bad_brand_image',
            messageAr: 'في صورة مش صورة سليمة (WebP أو JPEG أو PNG) — ارفعها من جديد.',
          });
          return;
        }
      }
      mimes.push(mime);
    }

    // Ensure the public bucket exists before minting tickets. If the
    // ensure fails for a reason other than already-exists, minting
    // is still attempted — it is the authoritative check (the bucket
    // may exist with an equivalent config the ensure could not see),
    // and its failure answers the same honest 502 below.
    await ensureBucket(cfg);

    const uploads: { uploadUrl: string; publicUrl: string; path: string }[] = [];
    for (const mime of mimes) {
      const path = `${randomUUID()}.${EXT_BY_MIME[mime]}`;
      const uploadUrl = await createSignedUpload(cfg, path);
      if (!uploadUrl) {
        res.status(502).json({
          ok: false,
          errorCode: 'upload_ticket_failed',
          messageAr: 'رفع صور البراند مش متاح دلوقتي — حاول تاني بعد شوية.',
        });
        return;
      }
      uploads.push({
        uploadUrl,
        publicUrl: `${cfg.url}/storage/v1/object/public/${BUCKET}/${path}`,
        path,
      });
    }

    res.status(200).json({ ok: true, uploads });
  } catch (err) {
    safeApiError(err, res, { scope: 'brand-preview/upload', status: 502 });
  }
}
