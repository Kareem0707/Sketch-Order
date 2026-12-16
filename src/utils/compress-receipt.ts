// Payment-receipt conversion (Pass B, 2026-12-16).
//
// Every receipt image is converted to WebP client-side before
// upload/storage via the shared pipeline (utils/high-res-uploader,
// slot 'receipt'): longest side capped at 1400px, canvas.toBlob
// image/webp q0.82, quality/dimension stepped down until <180KB,
// white matte so transfer text never sits on transparency. The
// uploaded file is named `<base>.webp` with MIME image/webp
// (`.jpg` only when the browser cannot encode WebP at all).
//
// No raw passthrough: an already-small PNG/JPEG is still converted,
// and an undecodable file (HEIC on desktop Chrome) throws
// ImageConversionError with a clear Arabic message instead of
// shipping bytes the server/admin cannot render. A PDF receipt
// stays a PDF, untouched.
import { blobToDataUrl, processImageForSlot } from './high-res-uploader';

export { isImageFile, ImageConversionError } from './high-res-uploader';

export interface CompressedReceipt {
  /** The file to upload (WebP-converted; PDF receipts unchanged). */
  file: File;
  /** data: URL preview of `file`. */
  dataUrl: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  mimeType: string;
  /** True when the image was converted to WebP (always, for images). */
  wasCompressed: boolean;
}

export interface CompressReceiptOptions {
  maxDimension?: number;
  quality?: number;
  targetBytes?: number;
}

export const RECEIPT_MAX_DIMENSION = 1400;
export const RECEIPT_QUALITY = 0.82;
export const RECEIPT_TARGET_BYTES = 180 * 1024;

export async function compressReceiptImage(
  file: File,
  options: CompressReceiptOptions = {},
): Promise<CompressedReceipt> {
  // PDF support stays PDF — never rasterised, never renamed.
  if (file.type.toLowerCase() === 'application/pdf') {
    return {
      file,
      dataUrl: await blobToDataUrl(file),
      width: 0,
      height: 0,
      originalBytes: file.size,
      compressedBytes: file.size,
      mimeType: 'application/pdf',
      wasCompressed: false,
    };
  }
  const processed = await processImageForSlot(file, 'receipt', {
    maxDimension: options.maxDimension,
    quality: options.quality,
    maxBytes: options.targetBytes,
  });
  return {
    file: processed.blob,
    dataUrl: await blobToDataUrl(processed.blob),
    width: processed.width,
    height: processed.height,
    originalBytes: file.size,
    compressedBytes: processed.blob.size,
    mimeType: processed.mime,
    wasCompressed: true,
  };
}
