// Sketch Order — Universal Brand Preview media storage (2026-12-19).
//
// Preview images (logo / hero / secondary / product) live as Blobs in
// IndexedDB — never as base64 in localStorage (quota + the meta JSON
// stays tiny). Every pick is validated (JPEG/PNG/WebP/AVIF only, by
// MIME *and* magic bytes, so an SVG/HTML file renamed to .jpg is
// rejected) and compressed through the shared processImageForSlot
// pipeline with preview-specific caps before it is stored.
//
// This module statically imports high-res-uploader, so callers in
// light chunks (template cards, gallery) must reach it ONLY through
// dynamic import() — GlobalBrandPreviewContext does exactly that on
// boot-resolve / upload / clear, never at module load.
//
// Object URLs are registered per image id so the same blob is never
// minted twice; delete/clear revoke them.

import {
  processImageForSlot,
  type ProcessOverrides,
  type UploadSlot,
} from './high-res-uploader';

export type PreviewMediaKind = 'logo' | 'hero' | 'secondary' | 'product';

const DB_NAME = 'sketch_brand_preview_media_v1';
const DB_VERSION = 1;
const STORE_NAME = 'blobs';

export const PREVIEW_MEDIA_TYPE_ERROR_AR =
  'الصورة دي مش مدعومة — ارفع صورة JPG أو PNG أو WebP أو AVIF.';
export const PREVIEW_MEDIA_STORAGE_ERROR_AR =
  'المتصفح مش قادر يحفظ الصورة محلياً دلوقتي — جرّب تاني أو استخدم متصفح تاني.';

export class PreviewMediaError extends Error {
  constructor(messageAr: string) {
    super(messageAr);
    this.name = 'PreviewMediaError';
  }
}

/** Compression per preview slot (overrides on the shared pipeline). */
const SLOT_CONFIG: Record<
  PreviewMediaKind,
  { slot: UploadSlot; overrides: ProcessOverrides }
> = {
  logo: { slot: 'logo', overrides: { maxDimension: 512, maxBytes: 120 * 1024 } },
  hero: {
    slot: 'hero',
    overrides: { maxDimension: 1400, quality: 0.82, maxBytes: 280 * 1024 },
  },
  secondary: {
    slot: 'banner',
    overrides: { maxDimension: 1400, quality: 0.82, maxBytes: 280 * 1024 },
  },
  product: {
    slot: 'product',
    overrides: { maxDimension: 900, quality: 0.8, maxBytes: 160 * 1024 },
  },
};

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
};

const fileExt = (name: string): string =>
  name.includes('.') ? (name.split('.').pop() ?? '').toLowerCase() : '';

/**
 * Magic-byte sniff: the declared MIME/extension can lie (an SVG or
 * HTML payload renamed .jpg), the leading bytes cannot. Returns the
 * sniffed MIME or '' when the bytes match none of the allowed types.
 */
async function sniffImageMime(file: File): Promise<string> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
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
  if (head.length >= 12 && ascii(4, 8) === 'ftyp' && ['avif', 'avis'].includes(ascii(8, 12))) {
    return 'image/avif';
  }
  return '';
}

/**
 * Reject anything that is not a real JPEG/PNG/WebP/AVIF raster.
 * SVG (scriptable) and HTML are blocked even when renamed or served
 * with a spoofed image MIME. Throws PreviewMediaError (Arabic).
 */
export async function assertPreviewMediaFile(file: File): Promise<void> {
  const declared = file.type.toLowerCase();
  const byExt = EXT_TO_MIME[fileExt(file.name)] ?? '';
  // A declared non-image type (image/svg+xml, text/html, ...) is an
  // immediate reject; a blank type falls back to the extension.
  if (declared && !ALLOWED_MIME.has(declared)) {
    throw new PreviewMediaError(PREVIEW_MEDIA_TYPE_ERROR_AR);
  }
  if (!declared && !byExt) {
    throw new PreviewMediaError(PREVIEW_MEDIA_TYPE_ERROR_AR);
  }
  const sniffed = await sniffImageMime(file);
  if (!sniffed || !ALLOWED_MIME.has(sniffed)) {
    throw new PreviewMediaError(PREVIEW_MEDIA_TYPE_ERROR_AR);
  }
}

// ---------------------------------------------------------------------------
// IndexedDB plumbing (promisified, one cached connection)
// ---------------------------------------------------------------------------

interface StoredPreviewMedia {
  id: string;
  kind: PreviewMediaKind;
  blob: Blob;
  mime: string;
  createdAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new PreviewMediaError(PREVIEW_MEDIA_STORAGE_ERROR_AR));
  }
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        // Another tab upgrading/deleting the DB must not wedge us.
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () =>
        reject(request.error ?? new PreviewMediaError(PREVIEW_MEDIA_STORAGE_ERROR_AR));
      request.onblocked = () =>
        reject(new PreviewMediaError(PREVIEW_MEDIA_STORAGE_ERROR_AR));
    }).catch((error: unknown) => {
      dbPromise = null; // allow a later retry
      throw error;
    });
  }
  return dbPromise;
}

function runTx<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode);
        const request = run(tx.objectStore(STORE_NAME));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
          reject(request.error ?? new PreviewMediaError(PREVIEW_MEDIA_STORAGE_ERROR_AR));
        tx.onerror = () =>
          reject(tx.error ?? new PreviewMediaError(PREVIEW_MEDIA_STORAGE_ERROR_AR));
      }),
  );
}

// ---------------------------------------------------------------------------
// Object URL registry: one live URL per image id, revoked on
// delete/clear/replace so preview blobs never leak for the session.
// ---------------------------------------------------------------------------

const urlRegistry = new Map<string, string>();
const pendingResolves = new Map<string, Promise<string | null>>();

/**
 * Wipe epoch + per-id tombstones. A resolve that started before a
 * clearAll/delete must not mint (and register) an object URL after
 * the wipe revoked everything — that leaked a live URL to the
 * previous account's blob and could resurrect it in the registry.
 * clearAll bumps the epoch; delete bumps that id's version; a
 * resolve/put that observes a change after its async work drops
 * its result instead of registering/storing it.
 */
let mediaEpoch = 0;
const idVersions = new Map<string, number>();
const bumpIdVersion = (id: string): void => {
  idVersions.set(id, (idVersions.get(id) ?? 0) + 1);
};

/** The already-minted object URL for an id, if any (no IDB read). */
export function getRegisteredPreviewMediaUrl(id: string): string | undefined {
  return urlRegistry.get(id);
}

export function revokePreviewMediaUrl(id: string): void {
  const url = urlRegistry.get(id);
  if (url) {
    URL.revokeObjectURL(url);
    urlRegistry.delete(id);
  }
  pendingResolves.delete(id);
}

export function revokeAllPreviewMediaUrls(): void {
  for (const url of urlRegistry.values()) URL.revokeObjectURL(url);
  urlRegistry.clear();
  pendingResolves.clear();
}

function registerUrl(id: string, blob: Blob): string {
  const existing = urlRegistry.get(id);
  if (existing) return existing;
  const url = URL.createObjectURL(blob);
  urlRegistry.set(id, url);
  return url;
}

// ---------------------------------------------------------------------------
// Public API: put / get / delete / clearAll + resolve
// ---------------------------------------------------------------------------

function newMediaId(kind: PreviewMediaKind): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${kind}-${random}`;
}

export interface PutPreviewMediaResult {
  id: string;
  /** Registered object URL for immediate display. */
  url: string;
  mime: string;
  size: number;
}

/**
 * Validate + compress + store a picked preview image. Returns the
 * new image id (persist this in the preview meta) and a live object
 * URL. Throws PreviewMediaError / ImageConversionError with an
 * Arabic message on a bad pick — nothing is stored in that case.
 */
export async function putPreviewMedia(
  kind: PreviewMediaKind,
  file: File,
): Promise<PutPreviewMediaResult> {
  const epochAtStart = mediaEpoch;
  await assertPreviewMediaFile(file);
  const { slot, overrides } = SLOT_CONFIG[kind];
  const processed = await processImageForSlot(file, slot, overrides);
  const id = newMediaId(kind);
  const record: StoredPreviewMedia = {
    id,
    kind,
    blob: processed.blob,
    mime: processed.mime,
    createdAt: Date.now(),
  };
  await runTx('readwrite', (store) => store.put(record));
  if (epochAtStart !== mediaEpoch) {
    // A wipe (account switch / clear) landed while this upload was
    // processing/storing: the blob belongs to the previous profile.
    // Remove the just-stored record and fail instead of handing the
    // caller an id/url it could commit over the wiped state.
    bumpIdVersion(id);
    try {
      await runTx('readwrite', (store) => store.delete(id));
    } catch {
      // The wipe's clear already removed it.
    }
    throw new PreviewMediaError(
      'اتبدّل الحساب أو اتمسحت البيانات أثناء رفع الصورة — ارفعها تاني.',
    );
  }
  return {
    id,
    url: registerUrl(id, processed.blob),
    mime: processed.mime,
    size: processed.blob.size,
  };
}

/** The stored blob for an id, or null (missing / IDB unavailable). */
export async function getPreviewMediaBlob(id: string): Promise<Blob | null> {
  if (!id) return null;
  try {
    const record = await runTx<StoredPreviewMedia | Blob | undefined>(
      'readonly',
      (store) => store.get(id) as IDBRequest<StoredPreviewMedia | Blob | undefined>,
    );
    if (!record) return null;
    if (record instanceof Blob) return record;
    return record.blob instanceof Blob ? record.blob : null;
  } catch {
    return null;
  }
}

/**
 * Object URL for an id: registry hit first, else one IDB read.
 * Concurrent resolves for the same id share a single read/mint.
 * Resolves null when the blob is gone (stale meta, wiped IDB).
 */
export function resolvePreviewMediaUrl(id: string): Promise<string | null> {
  if (!id) return Promise.resolve(null);
  const registered = urlRegistry.get(id);
  if (registered) return Promise.resolve(registered);
  const pending = pendingResolves.get(id);
  if (pending) return pending;
  const epochAtStart = mediaEpoch;
  const versionAtStart = idVersions.get(id) ?? 0;
  const promise: Promise<string | null> = getPreviewMediaBlob(id)
    .then((blob) => {
      // Wiped/deleted mid-read: never mint or register a URL for a
      // blob the wipe already revoked/cleared.
      if (epochAtStart !== mediaEpoch) return null;
      if ((idVersions.get(id) ?? 0) !== versionAtStart) return null;
      return blob ? registerUrl(id, blob) : null;
    })
    .finally(() => {
      // Only clear our own entry: a post-wipe resolve for the same
      // id may already have replaced it.
      if (pendingResolves.get(id) === promise) pendingResolves.delete(id);
    });
  pendingResolves.set(id, promise);
  return promise;
}

/** Delete one blob and revoke its object URL. Missing id = no-op. */
export async function deletePreviewMedia(id: string): Promise<void> {
  if (!id) return;
  bumpIdVersion(id);
  revokePreviewMediaUrl(id);
  try {
    await runTx('readwrite', (store) => store.delete(id));
  } catch {
    // IDB unavailable: the URL is revoked and the meta no longer
    // references the id, so nothing can render it again.
  }
}

/** Wipe every preview blob and revoke every registered URL. */
export async function clearAllPreviewMedia(): Promise<void> {
  mediaEpoch += 1;
  revokeAllPreviewMediaUrls();
  try {
    await runTx('readwrite', (store) => store.clear());
  } catch {
    // As above: URLs revoked + meta wiped by the caller.
  }
}
