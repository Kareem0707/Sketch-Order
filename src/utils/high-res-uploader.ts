// High-res Studio upload pipeline (HD media spec, 2026-12-12, Layer 3).
//
// Client-picked images are processed in the browser BEFORE they are stored:
// downscaled (never upscaled) to a per-slot cap and re-encoded as WebP, so a
// 8MB phone photo lands in store_config as a few hundred KB instead of
// several MB of base64. Storage itself is unchanged (data URL inside
// store_config JSON) — see research/hd-media-2026-12-12/layer3-report.md
// for the payload implications of that.

export type UploadSlot = 'hero' | 'product' | 'logo';

export interface ProcessedImage {
  blob: Blob;
  width: number;
  height: number;
  mime: string;
  /** True when the original file bytes are returned untouched. */
  skippedReencode: boolean;
}

const MB = 1024 * 1024;

/**
 * Max INPUT file size per slot. Hero raised 2MB -> 8MB (HD spec): the input
 * is downscaled/re-encoded before storage, so input size no longer equals
 * stored size. Product also 8MB for the same reason (phone photos are
 * routinely 3-6MB and were previously rejected outright). Logo keeps the
 * previous 2MB limit — logos are small assets and PNG/SVG pass through
 * losslessly, so input size ~= stored size there.
 */
export const UPLOAD_LIMITS: Record<UploadSlot, number> = {
  hero: 8 * MB,
  product: 8 * MB,
  logo: 2 * MB,
};

interface SlotSpec {
  maxWidth: number;
  quality: number;
}

const SLOT_SPECS: Record<Exclude<UploadSlot, 'logo'>, SlotSpec> = {
  hero: { maxWidth: 2400, quality: 0.92 },
  product: { maxWidth: 1400, quality: 0.9 },
};

const LOGO_MAX_WIDTH = 800;
/** Hero originals at/under this size (and wide enough) skip re-encoding. */
const HERO_SKIP_MAX_BYTES = 1.8 * MB;
const HERO_SKIP_MIN_WIDTH = 1600;
const HERO_SKIP_MIMES = new Set(['image/webp', 'image/png', 'image/jpeg']);

type DecodedImage = ImageBitmap | HTMLImageElement;

function decodedSize(img: DecodedImage): { width: number; height: number } {
  if (img instanceof HTMLImageElement) {
    return { width: img.naturalWidth, height: img.naturalHeight };
  }
  return { width: img.width, height: img.height };
}

/**
 * Decode honouring EXIF orientation (phone photos are usually stored
 * rotated). Falls back to a plain bitmap, then to an <img> element
 * (which applies EXIF orientation itself in modern browsers).
 */
async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      try {
        return await createImageBitmap(file);
      } catch {
        // fall through to <img> decode
      }
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // Safe to revoke after decode: the bitmap is retained by the element.
    URL.revokeObjectURL(url);
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error(`canvas.toBlob failed for ${mime}`))),
      mime,
      quality,
    );
  });
}

/** Draw `img` scaled to `targetWidth` (aspect preserved) and encode. */
async function encodeScaled(
  img: DecodedImage,
  srcWidth: number,
  srcHeight: number,
  targetWidth: number,
  mime: string,
  quality?: number,
): Promise<{ blob: Blob; width: number; height: number; mime: string }> {
  const width = Math.min(targetWidth, srcWidth);
  const height = Math.max(1, Math.round((srcHeight * width) / srcWidth));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  let blob = await canvasToBlob(canvas, mime, quality);
  if (mime === 'image/webp' && blob.type !== 'image/webp') {
    // Browser cannot encode WebP (older Safari): fall back to JPEG.
    // JPEG has no alpha, so flatten onto white first to avoid black
    // fringes where the source was transparent.
    const flat = document.createElement('canvas');
    flat.width = width;
    flat.height = height;
    const flatCtx = flat.getContext('2d');
    if (!flatCtx) throw new Error('Canvas 2D context unavailable');
    flatCtx.fillStyle = '#ffffff';
    flatCtx.fillRect(0, 0, width, height);
    flatCtx.drawImage(canvas, 0, 0);
    blob = await canvasToBlob(flat, 'image/jpeg', quality);
  }
  return { blob, width, height, mime: blob.type || mime };
}

/**
 * Process a client-picked image for its slot:
 * - hero:    cap 2400px wide, WebP q0.92. Skips re-encode entirely when the
 *            original is already <=1.8MB, >=1600px wide and webp/png/jpeg.
 * - product: cap 1400px wide, WebP q0.90.
 * - logo:    never lossy for transparent formats — SVG passes through
 *            untouched; PNG stays PNG (downscaled to 800px max, lossless);
 *            jpeg/webp logos cap at 800px as WebP q0.92. Logos already
 *            <=800px wide pass through untouched whatever the format.
 * Never upscales; aspect ratio preserved; EXIF orientation applied.
 */
export async function processImageForSlot(file: File, slot: UploadSlot): Promise<ProcessedImage> {
  const mime = file.type.toLowerCase();

  // SVG logo: vector, passes through untouched (rasterising it would only
  // lose quality). Dimensions are best-effort for callers that display them.
  if (slot === 'logo' && mime === 'image/svg+xml') {
    let width = 0;
    let height = 0;
    try {
      const img = await decodeImage(file);
      ({ width, height } = decodedSize(img));
      if (img instanceof ImageBitmap) img.close();
    } catch {
      // Dimensions unknown; the file itself is still usable as-is.
    }
    return { blob: file, width, height, mime, skippedReencode: true };
  }

  const img = await decodeImage(file);
  try {
    const { width: srcWidth, height: srcHeight } = decodedSize(img);
    if (!srcWidth || !srcHeight) throw new Error('Could not read image dimensions');

    if (slot === 'logo') {
      if (srcWidth <= LOGO_MAX_WIDTH) {
        return { blob: file, width: srcWidth, height: srcHeight, mime, skippedReencode: true };
      }
      if (mime === 'image/png') {
        const out = await encodeScaled(img, srcWidth, srcHeight, LOGO_MAX_WIDTH, 'image/png');
        return { ...out, skippedReencode: false };
      }
      const out = await encodeScaled(img, srcWidth, srcHeight, LOGO_MAX_WIDTH, 'image/webp', 0.92);
      return { ...out, skippedReencode: false };
    }

    if (
      slot === 'hero' &&
      file.size <= HERO_SKIP_MAX_BYTES &&
      srcWidth >= HERO_SKIP_MIN_WIDTH &&
      HERO_SKIP_MIMES.has(mime)
    ) {
      return { blob: file, width: srcWidth, height: srcHeight, mime, skippedReencode: true };
    }

    const spec = SLOT_SPECS[slot];
    const out = await encodeScaled(img, srcWidth, srcHeight, spec.maxWidth, 'image/webp', spec.quality);
    return { ...out, skippedReencode: false };
  } finally {
    if (img instanceof ImageBitmap) img.close();
  }
}

export type HeroQualityLevel = 'excellent' | 'good' | 'split';

/**
 * Classify a hero image by its natural dimensions so the Studio can tell
 * the merchant how it will be displayed (full-bleed vs smart split).
 */
export function classifyHeroQuality(
  width: number,
  height: number,
): { level: HeroQualityLevel; labelAr: string } {
  if (width < 1200 || width <= height) {
    return {
      level: 'split',
      labelAr: '⚡ دقة متوسطة/طولية — تم تفعيل العرض المنقسم الذكي تلقائياً لمنع البكسلة',
    };
  }
  if (width >= 1600) {
    return { level: 'excellent', labelAr: '✓ دقة فائقة (HD/4K) — مثالية للهيرو الكامل' };
  }
  return { level: 'good', labelAr: '✓ دقة جيدة — عرض واضح' };
}

/** Read a processed blob as a data URL (the current store_config format). */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('FileReader did not return a data URL'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });
}
