// Unified client-side image conversion (Pass B, 2026-12-16).
//
// EVERY uploaded image is converted to WebP in the browser BEFORE
// upload/storage — Studio logo/hero/banner/product, portal product,
// support image attachments and all receipt images share this one
// pipeline: decode (EXIF orientation honoured), resize to the slot's
// longest-side cap (never upscale, except SVG logos which are vector),
// canvas.toBlob('image/webp', 0.82), stepping quality/dimension down
// only until the slot byte cap fits. The result is a File named
// `<base>.webp` with MIME `image/webp`, so data URLs, storage keys and
// server magic-byte checks (RIFF/WEBP) all agree.
//
// No passthroughs: small PNG/JPEG/WebP originals, transparent PNG
// logos and SVG logos are re-encoded like everything else (animated
// GIF/AVIF become a still WebP frame). Existing stored images are NOT
// migrated — only new uploads pass through here. PDFs never enter
// this pipeline; receipt/support PDF paths keep the PDF untouched.
//
// Fallbacks, honestly labelled:
// - A browser that cannot ENCODE WebP (very old Safari) produces a
//   JPEG instead, named `.jpg` / `image/jpeg` — never WebP bytes
//   under a false name or vice versa.
// - A file the browser cannot DECODE (HEIC/HEIF on desktop Chrome,
//   corrupt bytes) throws ImageConversionError with a clear Arabic
//   message telling the user to send JPG/PNG or a screenshot. The
//   raw undecodable bytes are never stored.

export type UploadSlot = 'hero' | 'banner' | 'product' | 'logo' | 'support' | 'receipt';

export interface ProcessedImage {
  /** Converted file (`<base>.webp`, MIME image/webp; `.jpg` only on
   *  the no-WebP-encoder fallback). */
  blob: File;
  /** Same as blob.name — for receipt_name / attachment metadata. */
  name: string;
  width: number;
  height: number;
  mime: string;
  /** Always false now (no passthrough); kept for caller compatibility. */
  skippedReencode: boolean;
}

export interface ProcessOverrides {
  maxDimension?: number;
  quality?: number;
  maxBytes?: number;
}

/** WebP encode quality for every slot (byte-cap ladder steps below it). */
export const WEBP_QUALITY = 0.82;

const MB = 1024 * 1024;

/**
 * Max INPUT file size per slot. Inputs are downscaled/re-encoded
 * before storage, so input size no longer equals stored size; the
 * caps only guard against absurd picks decoding in memory.
 */
export const UPLOAD_LIMITS: Record<UploadSlot, number> = {
  hero: 8 * MB,
  banner: 8 * MB,
  product: 8 * MB,
  logo: 8 * MB,
  support: 25 * MB,
  receipt: 15 * MB,
};

interface SlotSpec {
  /** Longest-side resize cap in px (never upscales raster sources). */
  maxDimension: number;
  quality: number;
  /** Output byte cap: encoding steps quality/width down until the
   *  blob is at/under this size (hero+banner+logo together must fit
   *  the 512KB storeConfig budget; receipts stay <180KB). */
  maxBytes: number;
  /** Flatten alpha onto white (receipts: transfer text must never
   *  sit on transparency). Other slots preserve alpha in WebP. */
  matteWhite?: boolean;
}

const SLOT_SPECS: Record<UploadSlot, SlotSpec> = {
  hero: { maxDimension: 2400, quality: WEBP_QUALITY, maxBytes: 170 * 1024 },
  banner: { maxDimension: 1920, quality: WEBP_QUALITY, maxBytes: 170 * 1024 },
  product: { maxDimension: 1400, quality: WEBP_QUALITY, maxBytes: 120 * 1024 },
  logo: { maxDimension: 800, quality: WEBP_QUALITY, maxBytes: 60 * 1024 },
  support: { maxDimension: 1920, quality: WEBP_QUALITY, maxBytes: 1536 * 1024 },
  receipt: { maxDimension: 1400, quality: WEBP_QUALITY, maxBytes: 180 * 1024, matteWhite: true },
};

/** Per-slot OUTPUT caps (bytes of the stored blob). */
export const OUTPUT_LIMITS: Record<UploadSlot, number> = {
  hero: SLOT_SPECS.hero.maxBytes,
  banner: SLOT_SPECS.banner.maxBytes,
  product: SLOT_SPECS.product.maxBytes,
  logo: SLOT_SPECS.logo.maxBytes,
  support: SLOT_SPECS.support.maxBytes,
  receipt: SLOT_SPECS.receipt.maxBytes,
};

/** Clear Arabic errors for undecodable picks (HEIC called out). */
export const HEIC_ERROR_AR =
  'صيغة الصورة دي (HEIC) مش مدعومة في المتصفح ده — حوّلها JPG أو PNG، أو خد سكرين شوت وارفعها بدلها.';
export const IMAGE_DECODE_ERROR_AR =
  'تعذّرت قراءة الصورة دي في المتصفح — جرّب صورة JPG أو PNG، أو خد سكرين شوت وارفعها بدلها.';

export class ImageConversionError extends Error {
  constructor(messageAr: string) {
    super(messageAr);
    this.name = 'ImageConversionError';
  }
}

const fileExt = (name: string): string =>
  name.includes('.') ? (name.split('.').pop() ?? '').toLowerCase() : '';

export function isHeicFile(file: File): boolean {
  const mime = file.type.toLowerCase();
  return (
    mime === 'image/heic' ||
    mime === 'image/heif' ||
    mime === 'image/heic-sequence' ||
    mime === 'image/heif-sequence' ||
    fileExt(file.name) === 'heic' ||
    fileExt(file.name) === 'heif'
  );
}

/**
 * Image pick test that also accepts HEIC/HEIF files whose MIME the
 * OS/browser left blank — conversion then either succeeds (Safari)
 * or fails with the clear Arabic HEIC error instead of a generic
 * "not an image" rejection.
 */
export function isImageFile(file: File): boolean {
  if (file.type.toLowerCase().startsWith('image/')) return true;
  return ['heic', 'heif', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp', 'svg'].includes(
    fileExt(file.name),
  );
}

/** `<base>.webp` (or `.jpg` on the no-WebP-encoder fallback). */
export function convertedFileName(originalName: string, mime: string): string {
  const base = originalName.replace(/\.[^.]+$/, '').trim() || 'image';
  return `${base}.${mime === 'image/webp' ? 'webp' : 'jpg'}`;
}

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
 * (which applies EXIF orientation itself in modern browsers). SVG
 * goes straight to <img> so viewBox-only files keep their aspect.
 */
async function decodeImage(file: File): Promise<DecodedImage> {
  const isSvg = file.type.toLowerCase() === 'image/svg+xml' || fileExt(file.name) === 'svg';
  if (!isSvg && typeof createImageBitmap === 'function') {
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

/** SVG aspect from viewBox when the file has no intrinsic size. */
async function svgViewBoxSize(file: File): Promise<{ width: number; height: number } | null> {
  try {
    const text = await file.slice(0, 8192).text();
    const match = text.match(/viewBox\s*=\s*["']\s*[\d.eE+-]+\s+[\d.eE+-]+\s+([\d.eE+-]+)\s+([\d.eE+-]+)/);
    if (!match) return null;
    const width = Number(match[1]);
    const height = Number(match[2]);
    return width > 0 && height > 0 ? { width, height } : null;
  } catch {
    return null;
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

/** Draw `img` scaled so its longest side is <= `maxDimension`, encode WebP. */
async function encodeScaled(
  img: DecodedImage,
  srcWidth: number,
  srcHeight: number,
  maxDimension: number,
  quality: number,
  matteWhite: boolean,
  allowUpscale = false,
): Promise<{ blob: Blob; width: number; height: number; mime: string }> {
  const scale = allowUpscale
    ? maxDimension / Math.max(srcWidth, srcHeight)
    : Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
  const width = Math.max(1, Math.round(srcWidth * scale));
  const height = Math.max(1, Math.round(srcHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  if (matteWhite) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  let blob = await canvasToBlob(canvas, 'image/webp', quality);
  if (blob.type !== 'image/webp') {
    // Browser cannot encode WebP (older Safari): fall back to JPEG.
    // JPEG has no alpha, so flatten onto white first to avoid black
    // fringes where the source was transparent. The caller names the
    // file .jpg — the fallback is never disguised as WebP.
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
  return { blob, width, height, mime: blob.type || 'image/webp' };
}

/**
 * Encode at the slot spec (WebP q0.82), then step quality down (then
 * dimension) until the blob fits the slot byte cap. Returns the
 * first fit, else the smallest attempt (callers surface the cap).
 */
async function encodeToCap(
  img: DecodedImage,
  srcWidth: number,
  srcHeight: number,
  spec: SlotSpec,
  allowUpscale = false,
): Promise<{ blob: Blob; width: number; height: number; mime: string }> {
  const dimensions = [1, 0.8, 0.66, 0.53, 0.42, 0.33].map((f) =>
    Math.max(320, Math.round(spec.maxDimension * f)),
  );
  const qualities = [spec.quality, 0.74, 0.66, 0.58, 0.5].filter(
    (q, i, arr) => q <= spec.quality && arr.indexOf(q) === i,
  );
  let smallest: { blob: Blob; width: number; height: number; mime: string } | null = null;
  for (const dimension of dimensions) {
    for (const quality of qualities) {
      const out = await encodeScaled(
        img,
        srcWidth,
        srcHeight,
        dimension,
        quality,
        Boolean(spec.matteWhite),
        allowUpscale && dimension === dimensions[0],
      );
      if (!smallest || out.blob.size < smallest.blob.size) smallest = out;
      if (out.blob.size <= spec.maxBytes) return out;
    }
  }
  // dimensions/qualities are non-empty, so an attempt always ran.
  return smallest as unknown as { blob: Blob; width: number; height: number; mime: string };
}

/**
 * Convert a client-picked image for its slot — always WebP q0.82
 * (JPEG only when the browser cannot encode WebP), resized to the
 * slot cap, byte-capped per slot. Throws ImageConversionError with
 * a clear Arabic message when the browser cannot decode the file
 * (HEIC on desktop Chrome, corrupt bytes).
 */
export async function processImageForSlot(
  file: File,
  slot: UploadSlot,
  overrides: ProcessOverrides = {},
): Promise<ProcessedImage> {
  const spec: SlotSpec = {
    ...SLOT_SPECS[slot],
    ...(overrides.maxDimension ? { maxDimension: overrides.maxDimension } : {}),
    ...(overrides.quality ? { quality: overrides.quality } : {}),
    ...(overrides.maxBytes ? { maxBytes: overrides.maxBytes } : {}),
  };
  const isSvg = file.type.toLowerCase() === 'image/svg+xml' || fileExt(file.name) === 'svg';

  let img: DecodedImage;
  try {
    img = await decodeImage(file);
  } catch {
    throw new ImageConversionError(isHeicFile(file) ? HEIC_ERROR_AR : IMAGE_DECODE_ERROR_AR);
  }
  try {
    let { width: srcWidth, height: srcHeight } = decodedSize(img);
    if ((!srcWidth || !srcHeight) && isSvg) {
      const viewBox = await svgViewBoxSize(file);
      if (viewBox) ({ width: srcWidth, height: srcHeight } = viewBox);
    }
    if (!srcWidth || !srcHeight) {
      throw new ImageConversionError(isHeicFile(file) ? HEIC_ERROR_AR : IMAGE_DECODE_ERROR_AR);
    }
    // SVG is vector: rasterise at the full slot cap for sharpness.
    const out = await encodeToCap(img, srcWidth, srcHeight, spec, isSvg);
    const name = convertedFileName(file.name, out.mime);
    const converted = new File([out.blob], name, {
      type: out.mime,
      lastModified: Date.now(),
    });
    return {
      blob: converted,
      name,
      width: out.width,
      height: out.height,
      mime: out.mime,
      skippedReencode: false,
    };
  } finally {
    if (img instanceof ImageBitmap) img.close();
  }
}

/** Convert any uploaded image to a WebP File for its slot. */
export async function convertImageToWebP(
  file: File,
  slot: UploadSlot,
  overrides: ProcessOverrides = {},
): Promise<File> {
  return (await processImageForSlot(file, slot, overrides)).blob;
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
      labelAr: 'دقة متوسطة/طولية — تم تفعيل العرض المنقسم الذكي تلقائياً لمنع البكسلة',
    };
  }
  if (width >= 1600) {
    return { level: 'excellent', labelAr: 'دقة فائقة (HD/4K) — مثالية للهيرو الكامل' };
  }
  return { level: 'good', labelAr: 'دقة جيدة — عرض واضح' };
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
