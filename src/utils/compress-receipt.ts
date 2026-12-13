// Checkout M3 frontend (2026-12-13) — payment-receipt compression.
//
// A phone screenshot of an InstaPay / Vodafone Cash transfer is often
// 2–8MB of PNG. Shipping that raw made order submits slow and
// failure-prone, so the receipt is re-encoded in the browser before
// it ever leaves the device:
//   - longest side capped at 1200px (transfer text stays legible),
//   - WebP at quality 0.78 when the browser encodes it, JPEG else,
//   - quality/dimension stepped down until the blob is < 180KB
//     (target; the floor is quality 0.5 / 800px so we never destroy
//     legibility chasing the last kilobytes).
// Applied on pick (OrderModal) and re-checked on submit.

export interface CompressedReceipt {
  /** The file to upload (compressed, or the original when smaller). */
  file: File;
  /** data: URL preview of `file`. */
  dataUrl: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  mimeType: string;
  /** False when the original was kept as-is (already small, or the
   *  browser could not decode it — e.g. HEIC in desktop Chrome). */
  wasCompressed: boolean;
}

export interface CompressReceiptOptions {
  maxDimension?: number;
  quality?: number;
  targetBytes?: number;
}

export const RECEIPT_MAX_DIMENSION = 1200;
export const RECEIPT_QUALITY = 0.78;
export const RECEIPT_TARGET_BYTES = 180 * 1024;

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('تعذّرت قراءة صورة التحويل'));
    reader.readAsDataURL(blob);
  });
}

async function decodeImage(
  file: File,
): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      // Fall through to the <img> decoder (some formats/browsers).
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('تعذّر فتح صورة التحويل في المتصفح'));
      img.src = url;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      close: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function compressReceiptImage(
  file: File,
  options: CompressReceiptOptions = {},
): Promise<CompressedReceipt> {
  const maxDimension = options.maxDimension ?? RECEIPT_MAX_DIMENSION;
  const startQuality = options.quality ?? RECEIPT_QUALITY;
  const targetBytes = options.targetBytes ?? RECEIPT_TARGET_BYTES;

  let decoded: Awaited<ReturnType<typeof decodeImage>>;
  try {
    decoded = await decodeImage(file);
  } catch {
    // Undecodable here (HEIC on desktop Chrome, …): keep the original
    // bytes rather than blocking a paid order — the server still gets
    // the real receipt. Preview may not render; size is the caller's
    // max-bytes gate.
    return {
      file,
      dataUrl: await readAsDataUrl(file),
      width: 0,
      height: 0,
      originalBytes: file.size,
      compressedBytes: file.size,
      mimeType: file.type || 'application/octet-stream',
      wasCompressed: false,
    };
  }

  try {
    const { source, width, height } = decoded;
    // Already small AND within the dimension cap: keep original bytes.
    if (file.size <= targetBytes && Math.max(width, height) <= maxDimension) {
      return {
        file,
        dataUrl: await readAsDataUrl(file),
        width,
        height,
        originalBytes: file.size,
        compressedBytes: file.size,
        mimeType: file.type || 'image/jpeg',
        wasCompressed: false,
      };
    }

    let dimension = maxDimension;
    let quality = startQuality;
    let best: { blob: Blob; width: number; height: number } | null = null;

    // Step down quality first, then dimension, until under target.
    for (let attempt = 0; attempt < 8; attempt++) {
      const scale = Math.min(1, dimension / Math.max(width, height));
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('تعذّر ضغط صورة التحويل في هذا المتصفح');
      // White matte: JPEG has no alpha, transparent PNG regions would
      // otherwise turn black and bury the transfer text.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(source, 0, 0, w, h);

      let blob = await canvasToBlob(canvas, 'image/webp', quality);
      if (!blob || blob.type !== 'image/webp') {
        blob = await canvasToBlob(canvas, 'image/jpeg', quality);
      }
      if (!blob) throw new Error('تعذّر ضغط صورة التحويل في هذا المتصفح');
      if (!best || blob.size < best.blob.size) best = { blob, width: w, height: h };
      if (blob.size <= targetBytes) break;
      if (quality > 0.52) quality = Math.max(0.5, quality - 0.09);
      else if (dimension > 800) dimension = Math.max(800, Math.round(dimension * 0.85));
      else break;
    }

    if (!best) throw new Error('تعذّر ضغط صورة التحويل في هذا المتصفح');
    // Never ship something bigger than what the client picked.
    if (best.blob.size >= file.size) {
      return {
        file,
        dataUrl: await readAsDataUrl(file),
        width,
        height,
        originalBytes: file.size,
        compressedBytes: file.size,
        mimeType: file.type || 'image/jpeg',
        wasCompressed: false,
      };
    }

    const ext = best.blob.type === 'image/webp' ? 'webp' : 'jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'receipt';
    const compressedFile = new File([best.blob], `${baseName}.${ext}`, {
      type: best.blob.type,
      lastModified: Date.now(),
    });
    return {
      file: compressedFile,
      dataUrl: await readAsDataUrl(compressedFile),
      width: best.width,
      height: best.height,
      originalBytes: file.size,
      compressedBytes: compressedFile.size,
      mimeType: compressedFile.type,
      wasCompressed: true,
    };
  } finally {
    decoded.close();
  }
}
