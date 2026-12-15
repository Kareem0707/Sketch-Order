// Transfer-receipt compression (Module 2): shrink a shopper's receipt
// screenshot to a JPEG under 180KB before upload to private storage.
// Canvas re-encode with descending quality / dimensions; returns the
// original file untouched when it is already small enough or when the
// browser cannot decode it (upload then decides).
export async function compressReceiptImage(file: File, maxBytes = 180 * 1024): Promise<Blob> {
  if (file.size <= maxBytes && /image\/(jpeg|jpg|png|webp)/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    let width = bitmap.width;
    let height = bitmap.height;
    const maxDim = 1400;
    if (Math.max(width, height) > maxDim) {
      const scale = maxDim / Math.max(width, height);
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * Math.pow(0.8, attempt)));
      canvas.height = Math.max(1, Math.round(height * Math.pow(0.8, attempt)));
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const quality = Math.max(0.45, 0.85 - attempt * 0.1);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality),
      );
      if (blob && blob.size <= maxBytes) return blob;
      if (blob && attempt === 5) return blob;
    }
  } catch {
    // Undecodable (e.g. HEIC on some browsers): hand the file through.
  }
  return file;
}
