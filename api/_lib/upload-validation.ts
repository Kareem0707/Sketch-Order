// Sketch Order — WAVE 3 (SEC11/21/34) server-side upload validation.
//
// Declared mime/extension are attacker-controlled; the BYTES decide.
// Receipts (and support images/PDF) must sniff as JPEG / PNG / WebP
// / PDF by magic bytes, match the declared type, and fit the size
// cap — checked on the server with the service role before any
// object is stored or any message may claim it. Support document
// containers (zip/docx/xlsx = PK zip, doc/xls = OLE) are sniffed
// too; txt must be printable text. Anything else is refused and,
// for already-uploaded support objects, deleted.
import { randomUUID } from 'node:crypto';
import {
  fetchWithTimeout,
  type SupabaseConfig,
} from './server.ts';

export interface SniffedType {
  mime: string;
  ext: string;
}

const startsWith = (bytes: Uint8Array, sig: number[], offset = 0): boolean =>
  sig.every((b, i) => bytes[offset + i] === b);

const ascii = (bytes: Uint8Array, start: number, len: number): string =>
  String.fromCharCode(...bytes.slice(start, start + len));

/** Magic-byte sniff for the receipt allowlist. Null = not allowed. */
export function sniffReceiptType(bytes: Uint8Array): SniffedType | null {
  if (bytes.length < 12) return null;
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { mime: 'image/jpeg', ext: 'jpg' };
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp' };
  }
  if (ascii(bytes, 0, 5) === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  return null;
}

/**
 * Sniff a support attachment against its declared mime. Receipt
 * types use the strict sniffer; gif/avif and document containers
 * check their own signatures; txt must decode as printable text.
 */
export function sniffMatchesDeclared(bytes: Uint8Array, declaredMime: string): boolean {
  const mime = (declaredMime.toLowerCase().split(';')[0] ?? '').trim();
  const receipt = sniffReceiptType(bytes);
  if (receipt) return receipt.mime === mime;
  switch (mime) {
    case 'image/gif':
      return ascii(bytes, 0, 4) === 'GIF8';
    case 'image/avif':
      return ascii(bytes, 4, 4) === 'ftyp' && /avif|avis/.test(ascii(bytes, 8, 4));
    case 'application/zip':
    case 'application/x-zip-compressed':
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]); // PK..
    case 'application/msword':
    case 'application/vnd.ms-excel':
      return startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0]); // OLE compound
    case 'text/plain': {
      // No NUL bytes and valid UTF-8 in the sampled head.
      const head = bytes.slice(0, 4096);
      if (head.includes(0)) return false;
      try {
        new TextDecoder('utf-8', { fatal: true }).decode(head);
        return true;
      } catch {
        return false;
      }
    }
    default:
      return false;
  }
}

export const MAX_RECEIPT_BYTES = 2_500_000; // ~3.3M base64 chars, under Vercel body cap

/** Decode a base64 / data-URL payload with a hard size cap. */
export function decodeBase64Upload(
  raw: unknown,
  maxBytes: number,
): { bytes: Uint8Array; declaredMime: string } | null {
  if (typeof raw !== 'string' || !raw) return null;
  let declaredMime = '';
  let b64 = raw.trim();
  const dataUrl = b64.match(/^data:([^;,]+)?(;base64)?,([\s\S]*)$/);
  if (dataUrl) {
    declaredMime = (dataUrl[1] || '').toLowerCase();
    b64 = (dataUrl[3] ?? '').replace(/\s/g, '');
  }
  // Reject before allocating: base64 expands ~4/3.
  if (b64.length > Math.ceil((maxBytes * 4) / 3) + 8) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  try {
    const bytes = new Uint8Array(Buffer.from(b64, 'base64'));
    if (!bytes.length || bytes.length > maxBytes) return null;
    return { bytes, declaredMime };
  } catch {
    return null;
  }
}

/** UUID object path — client file names never reach storage. */
export function uuidObjectPath(prefix: string, ext: string): string {
  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, '');
  const cleanExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
  return `${cleanPrefix ? `${cleanPrefix}/` : ''}${randomUUID()}.${cleanExt}`;
}

const storageHeaders = (cfg: SupabaseConfig): Record<string, string> => ({
  apikey: cfg.serviceKey,
  Authorization: `Bearer ${cfg.serviceKey}`,
});

const encodePath = (path: string): string =>
  path.split('/').map(encodeURIComponent).join('/');

/** First bytes of a stored object (Range), service role. Null on failure. */
export async function fetchStoredHead(
  cfg: SupabaseConfig,
  bucket: string,
  path: string,
  byteCount = 512,
): Promise<Uint8Array | null> {
  try {
    const res = await fetchWithTimeout(
      `${cfg.url}/storage/v1/object/${bucket}/${encodePath(path)}`,
      { headers: { ...storageHeaders(cfg), Range: `bytes=0-${byteCount - 1}` } },
      8000,
    );
    if (!res.ok && res.status !== 206) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    return buf.length ? buf.slice(0, byteCount) : null;
  } catch {
    return null;
  }
}

/** Delete a stored object (magic-mismatch cleanup). Best effort. */
export async function deleteStoredObject(
  cfg: SupabaseConfig,
  bucket: string,
  path: string,
): Promise<void> {
  try {
    await fetchWithTimeout(
      `${cfg.url}/storage/v1/object/${bucket}/${encodePath(path)}`,
      { method: 'DELETE', headers: storageHeaders(cfg) },
      8000,
    );
  } catch {
    // Orphan cleanup is best-effort; the claim is already refused.
  }
}

// ---------------------------------------------------------------------------
// Brand-preview images (QA): the client PUTs brand blobs straight to
// the PUBLIC store-brand-images bucket through a signed ticket, so
// ticket minting never sees the bytes and the declared mime is
// attacker-controlled. Enforcement is claim-time, same pattern as
// support attachments: before an order may claim own-bucket URLs in
// its store config, each object is head-fetched (service role) and
// magic-byte sniffed against its extension. SVG/HTML/text disguised
// as .webp/.jpg/.png sniffs as nothing allowed -> the object is
// DELETED and the claim is refused. A head that cannot be read
// (missing object / storage error) also refuses the claim
// (fail closed, retryable) but deletes nothing.
// ---------------------------------------------------------------------------

export const BRAND_PREVIEW_BUCKET = 'store-brand-images';
export const MAX_BRAND_PREVIEW_CLAIMS = 80;

const BRAND_EXT_MIME: Record<string, string> = {
  webp: 'image/webp',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

/** Own-bucket object paths referenced anywhere inside a config. */
export function brandPreviewPathsInConfig(
  cfg: SupabaseConfig,
  config: unknown,
): string[] {
  let text = '';
  try {
    text = JSON.stringify(config) ?? '';
  } catch {
    return [];
  }
  let ownOrigin = '';
  try {
    ownOrigin = new URL(cfg.url).origin;
  } catch {
    ownOrigin = '';
  }
  const paths = new Set<string>();
  const re =
    /https?:\/\/[^\s"'\\]+\/storage\/v1\/object\/(?:public|sign|authenticated)\/store-brand-images\/([A-Za-z0-9._-]+)/g;
  for (const match of text.matchAll(re)) {
    // Only THIS project's bucket is ours to verify/delete; a
    // same-shaped URL on another host is just an external image.
    try {
      if (ownOrigin && new URL(match[0]).origin !== ownOrigin) continue;
    } catch {
      continue;
    }
    const path = match[1] ?? '';
    if (path && !path.includes('..')) paths.add(path);
  }
  return [...paths];
}

export type BrandPreviewCheck =
  | { ok: true; checked: number }
  | { ok: false; reason: 'mismatch' | 'unavailable' | 'too_many'; path?: string };

/** Magic-byte verify one stored brand object; deletes on mismatch. */
export async function verifyStoredBrandPreviewImage(
  cfg: SupabaseConfig,
  path: string,
): Promise<BrandPreviewCheck> {
  const ext = (path.split('.').pop() ?? '').toLowerCase();
  const expectedMime = BRAND_EXT_MIME[ext];
  if (!expectedMime || path.includes('/') || path.includes('..')) {
    return { ok: false, reason: 'mismatch', path };
  }
  const head = await fetchStoredHead(cfg, BRAND_PREVIEW_BUCKET, path);
  if (!head) return { ok: false, reason: 'unavailable', path };
  const sniffed = sniffReceiptType(head);
  if (!sniffed || sniffed.mime !== expectedMime) {
    await deleteStoredObject(cfg, BRAND_PREVIEW_BUCKET, path);
    return { ok: false, reason: 'mismatch', path };
  }
  return { ok: true, checked: 1 };
}

/** Verify every own-bucket brand URL a config claims. */
export async function verifyBrandPreviewImagesInConfig(
  cfg: SupabaseConfig,
  config: unknown,
): Promise<BrandPreviewCheck> {
  const paths = brandPreviewPathsInConfig(cfg, config);
  if (paths.length > MAX_BRAND_PREVIEW_CLAIMS) {
    return { ok: false, reason: 'too_many' };
  }
  const results: BrandPreviewCheck[] = [];
  for (let i = 0; i < paths.length; i += 10) {
    results.push(
      ...(await Promise.all(
        paths.slice(i, i + 10).map((path) => verifyStoredBrandPreviewImage(cfg, path)),
      )),
    );
  }
  const bad = results.find((r) => !r.ok);
  if (bad && !bad.ok) return bad;
  return { ok: true, checked: paths.length };
}
