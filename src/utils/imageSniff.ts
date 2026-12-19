// Shared magic-byte image sniffing (Area A, 2026-12-19).
//
// One implementation for every upload gate (DragDropImageZone,
// Brand Preview media, Studio): the declared MIME/extension can lie
// — an SVG or HTML payload renamed .jpg with a spoofed image MIME —
// the leading bytes cannot. Returns the sniffed type, including the
// scriptable 'image/svg+xml' / 'text/html' so callers can reject
// them explicitly (Arabic error) instead of treating them as
// "unknown", or '' when the bytes match nothing recognised.

export type SniffedImageMime =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/avif'
  | 'image/svg+xml'
  | 'text/html'
  | '';

export const RASTER_IMAGE_MIME = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
] as const;

const SCRIPTABLE_MARKERS = ['<script', '<svg', '<html', '<!doctype html'];

/**
 * Polyglot guard: a file can carry valid raster magic AND a
 * scriptable payload (appended HTML/SVG after the image data, or
 * markup stuffed in a comment/text chunk) so it renders as an image
 * in one context and executes as a document in another. Scan the
 * head and tail (where appended payloads live) for scriptable
 * markers; XMP/EXIF XML alone is NOT flagged (legit photos carry
 * it) — only script/svg/html markup is.
 */
async function hasScriptablePayload(file: Blob): Promise<boolean> {
  const SCAN = 64 * 1024;
  const slices =
    file.size <= SCAN
      ? [file]
      : [file.slice(0, SCAN), file.slice(file.size - SCAN)];
  for (const slice of slices) {
    const bytes = new Uint8Array(await slice.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) {
      text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    const lower = text.toLowerCase();
    if (SCRIPTABLE_MARKERS.some((m) => lower.includes(m))) return true;
  }
  return false;
}

export async function sniffImageMime(file: Blob): Promise<SniffedImageMime> {
  const raster = await sniffRasterOrMarkup(file);
  if (
    raster !== '' &&
    raster !== 'image/svg+xml' &&
    raster !== 'text/html' &&
    (await hasScriptablePayload(file))
  ) {
    // Raster magic + scriptable payload = polyglot. Report the
    // scriptable class so every gate rejects it.
    return 'text/html';
  }
  return raster;
}

async function sniffRasterOrMarkup(file: Blob): Promise<SniffedImageMime> {
  // 1024 bytes: raster signatures live in the first 12, but SVG/HTML
  // may hide behind an XML prolog, comments or a doctype.
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const ascii = (from: number, to: number): string =>
    String.fromCharCode(...head.slice(from, to));
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    head.length >= 8 &&
    head[0] === 0x89 &&
    ascii(1, 4) === 'PNG' &&
    head[4] === 0x0d &&
    head[5] === 0x0a &&
    head[6] === 0x1a &&
    head[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (head.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    return 'image/webp';
  }
  // AVIF: ISO-BMFF box — bytes 4..8 'ftyp', major brand 'avif'/'avis'.
  if (
    head.length >= 12 &&
    ascii(4, 8) === 'ftyp' &&
    ['avif', 'avis'].includes(ascii(8, 12))
  ) {
    return 'image/avif';
  }
  // Text payloads: strip BOM/whitespace, then look for scriptable
  // markup. An <svg> anywhere in the head (after prolog/comments)
  // is SVG; html/head/body/script/doctype-html is HTML.
  const text = ascii(0, head.length)
    .replace(/^\uFEFF/, '')
    .trimStart()
    .toLowerCase();
  if (text.startsWith('<')) {
    if (/<svg[\s>]/.test(text)) return 'image/svg+xml';
    if (/^<!doctype\s+html|^<html[\s>]|^<head[\s>]|^<body[\s>]|^<script[\s>]/.test(text)) {
      return 'text/html';
    }
    // XML prolog / comments without an <svg> in the head: not a
    // raster we accept — report as HTML-class scriptable markup so
    // gates reject it rather than waving it through as unknown.
    if (text.startsWith('<?xml') || text.startsWith('<!--') || text.startsWith('<!doctype')) {
      return 'text/html';
    }
  }
  return '';
}
