// Shopper transfer-receipt conversion (Pass B, 2026-12-16): convert
// to WebP (q0.82, longest side <=1400px, <180KB target) via the
// shared pipeline before upload to private storage. Throws
// ImageConversionError with a clear Arabic message when the browser
// cannot decode the pick (e.g. HEIC on desktop Chrome) — the raw
// bytes are never uploaded. A PDF stays a PDF.

export async function compressReceiptImage(file: File, maxBytes = 180 * 1024): Promise<File> {
  if (file.type.toLowerCase() === 'application/pdf') return file;
  // Lazy (bundle diet): the converter only runs when a shopper
  // actually attaches a receipt, never on store first paint.
  const { convertImageToWebP } = await import('../utils/high-res-uploader');
  return convertImageToWebP(file, 'receipt', { maxBytes });
}
