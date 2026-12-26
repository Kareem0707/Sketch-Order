// Sketch Order — Studio draft store (STEP1 customize-buy,
// 2026-12-24): localStorage + IndexedDB autosave.
//
// Before: the draft lived ONLY in localStorage. A merchant who
// uploaded a few data:-URL images blew the ~5MB quota, safeLocalSet
// returned false, and the autosave silently kept nothing — reload
// lost the whole customization (manual save at least said so).
//
// Now both layers are written on every autosave:
//  - localStorage (sketch_studio_draft_v1): synchronous mirror, so
//    first paint / App's template restore / cross-tab storage
//    events keep working exactly as before. When the full draft
//    does not fit, a META-ONLY record (templateId + revision +
//    savedAt + draftStorage:'indexeddb') is written instead, so
//    the template choice and the revision stamp survive even then.
//    A meta-only record is never mistaken for a draft (no
//    storeConfig) and never sent to the cloud (userSync guards).
//  - IndexedDB (sketch_studio_draft_idb_v1): the full draft,
//    data:-URL images included. Read back asynchronously on Studio
//    mount; the newer of local/IDB (savedAt, then revision) wins,
//    applied only before the merchant's first edit.
//
// Account safety: wipeUserScopedStorage (userScope) clears this
// store on sign-out/switch via clearStudioDraftStore, and a clear
// epoch makes a put that started before the wipe drop its result
// instead of resurrecting the previous account's draft — same
// pattern as previewMediaIdb. blob: URLs are stripped by the
// caller before saving (brand-preview slots re-resolve from their
// own IDB); this store persists exactly what it is given.
//
// Bundle: imported by FullPageStoreStudio (already the heavy Studio
// chunk) and dynamically by userScope/userSync paths — never by
// the entry shell (App reads only the local meta record).

import { safeJsonParse, safeLocalSet } from './safe';
import { normalizeStoreConfigContract } from '../../config/store-config-contract';
import type { CustomStoreConfig, TemplateId } from '../types';

/** localStorage key — unchanged from the pre-IDB draft so existing
 *  drafts, cross-tab events and the userScope registry keep working. */
export const STUDIO_DRAFT_KEY = 'sketch_studio_draft_v1';
export const studioDraftKeyForTemplate = (templateId: string) => `${STUDIO_DRAFT_KEY}:${templateId}`;

const DB_NAME = 'sketch_studio_media_v1';
const DB_VERSION = 2;
const STORE_NAME = 'drafts';
const PRECLEAR_STORE = 'preclear';
const DRAFT_ID = 'current';

export interface StudioDraft {
  templateId: TemplateId;
  storeConfig: CustomStoreConfig;
  selectedFont?: string;
  colorSchemeId?: string;
  savedAt?: string;
  revision?: string;
  baseRevision?: string;
  brandPreviewBlobPaths?: string[];
}

/** Meta-only local record written when the full draft exceeds the
 *  localStorage quota; the full draft is in IndexedDB. */
export interface StudioDraftMeta {
  templateId: TemplateId;
  selectedFont?: string;
  colorSchemeId?: string;
  savedAt?: string;
  revision?: string;
  baseRevision?: string;
  draftStorage: 'indexeddb';
}

export type StudioDraftSaveResult = {
  /** Full draft fits in localStorage. */
  localSaved: boolean;
  /** Meta-only record written (full draft is IDB-only). */
  metaSaved: boolean;
  /** IndexedDB write outcome (async). */
  idbSaved: Promise<boolean>;
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Shape guard shared by local/IDB/cloud reads: a real draft has a
 *  template id AND a config with product/category arrays (a
 *  quota-truncated or hand-edited record must never crash Studio). */
export function isStudioDraft(value: unknown): value is StudioDraft {
  if (!isRecord(value)) return false;
  if (typeof value.templateId !== 'string' || !value.templateId) return false;
  const config = value.storeConfig;
  if (!isRecord(config)) return false;
  return Array.isArray(config.products) && Array.isArray(config.categories);
}

export function isStudioDraftMeta(value: unknown): value is StudioDraftMeta {
  return (
    isRecord(value) &&
    typeof value.templateId === 'string' &&
    value.draftStorage === 'indexeddb' &&
    !isRecord(value.storeConfig)
  );
}

/** Synchronous local read (full draft only; meta-only → null). */
export function readStudioDraftSync(templateId?: string): StudioDraft | null {
  try {
    const raw =
      typeof localStorage === 'undefined'
        ? null
        : localStorage.getItem(templateId ? studioDraftKeyForTemplate(templateId) : STUDIO_DRAFT_KEY) ?? (templateId ? localStorage.getItem(STUDIO_DRAFT_KEY) : null);
    if (!raw) return null;
    const parsed = safeJsonParse<unknown>(raw, null);
    return isStudioDraft(parsed) && (!templateId || parsed.templateId === templateId) ? parsed : null;
  } catch {
    return null;
  }
}

/** Synchronous local meta read (template/stamp even when the full
 *  draft is IDB-only). Works for full drafts too. */
export function readStudioDraftMetaSync(): StudioDraftMeta | null {
  try {
    const raw =
      typeof localStorage === 'undefined'
        ? null
        : localStorage.getItem(STUDIO_DRAFT_KEY);
    if (!raw) return null;
    const parsed = safeJsonParse<unknown>(raw, null);
    if (!isRecord(parsed) || typeof parsed.templateId !== 'string') return null;
    return {
      templateId: parsed.templateId as TemplateId,
      selectedFont:
        typeof parsed.selectedFont === 'string' ? parsed.selectedFont : undefined,
      colorSchemeId:
        typeof parsed.colorSchemeId === 'string'
          ? parsed.colorSchemeId
          : undefined,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : undefined,
      revision: typeof parsed.revision === 'string' ? parsed.revision : undefined,
      baseRevision:
        typeof parsed.baseRevision === 'string' ? parsed.baseRevision : undefined,
      draftStorage: 'indexeddb',
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// IndexedDB plumbing (promisified, one cached connection)
// ---------------------------------------------------------------------------

let dbPromise: Promise<IDBDatabase> | null = null;
/** Clear epoch: a put/get that started before a wipe must not
 *  resurrect (or return) the previous account's draft. */
let draftEpoch = 0;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('indexedDB unavailable'));
  }
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
        // v2 (BLOCK3-4): clear-canvas restore snapshots. They were
        // localStorage-only, so a quota-sized config (data:-URL
        // images) lost its one-tap restore on reload.
        if (!db.objectStoreNames.contains(PRECLEAR_STORE)) {
          db.createObjectStore(PRECLEAR_STORE, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () =>
        reject(request.error ?? new Error('indexedDB open failed'));
      request.onblocked = () => reject(new Error('indexedDB blocked'));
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
  storeName: string = STORE_NAME,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const request = run(tx.objectStore(storeName));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
          reject(request.error ?? new Error('indexedDB request failed'));
        tx.onerror = () =>
          reject(tx.error ?? new Error('indexedDB transaction failed'));
      }),
  );
}

interface StoredDraft {
  id: string;
  draft: StudioDraft;
}

async function idbPutDraft(draft: StudioDraft): Promise<boolean> {
  const epoch = draftEpoch;
  try {
    // Structured-clone through JSON first: the draft is plain data
    // by contract, and this drops undefined keys exactly like the
    // localStorage/cloud round-trips, so all three copies agree.
    const clean = JSON.parse(JSON.stringify(draft)) as StudioDraft;
    if (epoch !== draftEpoch) return false;
    await runTx('readwrite', (store) =>
      store.put({ id: clean.templateId, draft: clean } satisfies StoredDraft),
    );
    await runTx('readwrite', (store) =>
      store.put({ id: DRAFT_ID, draft: clean } satisfies StoredDraft),
    );
    return epoch === draftEpoch;
  } catch {
    return false;
  }
}

async function idbGetDraft(templateId?: string): Promise<StudioDraft | null> {
  const epoch = draftEpoch;
  try {
    const row = await runTx<StoredDraft | undefined>('readonly', (store) =>
      store.get(templateId ?? DRAFT_ID),
    );
    if (epoch !== draftEpoch) return null;
    if (row && isStudioDraft(row.draft) && (!templateId || row.draft.templateId === templateId)) return row.draft;
    if (!templateId) return null;
    const legacy = await runTx<StoredDraft | undefined>('readonly', (store) => store.get(DRAFT_ID));
    return legacy && isStudioDraft(legacy.draft) && legacy.draft.templateId === templateId ? legacy.draft : null;
  } catch {
    return null;
  }
}

/** Newer draft wins: savedAt first, revision as tie-breaker. */
function newerDraft(
  a: StudioDraft | null,
  b: StudioDraft | null,
): StudioDraft | null {
  if (!a) return b;
  if (!b) return a;
  const aAt = Date.parse(a.savedAt ?? '') || 0;
  const bAt = Date.parse(b.savedAt ?? '') || 0;
  if (aAt !== bAt) return aAt > bAt ? a : b;
  return (a.revision ?? '') >= (b.revision ?? '') ? a : b;
}

/**
 * Write a draft to BOTH layers. localStorage is attempted first
 * (sync mirror); on quota failure a meta-only record replaces it
 * so template/stamp survive. IndexedDB always gets the full draft.
 * Never throws.
 */
export function writeStudioDraft(input: StudioDraft): StudioDraftSaveResult {
  // Contract-normalize on save: logoUrl mirrors images.logo and
  // canvasCleared is boolean-true only in every persisted copy.
  const draft: StudioDraft = {
    ...input,
    storeConfig: normalizeStoreConfigContract(
      input.storeConfig as unknown as Record<string, unknown>,
    ) as unknown as CustomStoreConfig,
  };
  let localSaved = false;
  let metaSaved = false;
  try {
    localSaved = safeLocalSet(studioDraftKeyForTemplate(draft.templateId), JSON.stringify(draft));
    if (localSaved) safeLocalSet(STUDIO_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    localSaved = false;
  }
  if (!localSaved) {
    const meta: StudioDraftMeta = {
      templateId: draft.templateId,
      selectedFont: draft.selectedFont,
      colorSchemeId: draft.colorSchemeId,
      savedAt: draft.savedAt,
      revision: draft.revision,
      baseRevision: draft.baseRevision,
      draftStorage: 'indexeddb',
    };
    try {
      metaSaved = safeLocalSet(studioDraftKeyForTemplate(draft.templateId), JSON.stringify(meta));
      if (metaSaved) safeLocalSet(STUDIO_DRAFT_KEY, JSON.stringify(meta));
    } catch {
      metaSaved = false;
    }
  }
  return { localSaved, metaSaved, idbSaved: idbPutDraft(draft) };
}

/**
 * Async load: the newer of the local mirror and the IndexedDB
 * draft. This is the reload path for quota-sized drafts (local
 * holds meta only) and for a local copy an older tab left behind.
 */
export async function loadStudioDraftAsync(templateId?: string): Promise<StudioDraft | null> {
  const local = readStudioDraftSync(templateId);
  const idb = await idbGetDraft(templateId);
  return newerDraft(local, idb);
}

// ---------------------------------------------------------------------------
// Clear-canvas restore snapshots (per template, IndexedDB)
// ---------------------------------------------------------------------------

export async function writePreclearSnapshot(
  templateId: string,
  config: CustomStoreConfig,
): Promise<boolean> {
  const epoch = draftEpoch;
  try {
    const clean = JSON.parse(JSON.stringify(config)) as CustomStoreConfig;
    if (epoch !== draftEpoch) return false;
    await runTx(
      'readwrite',
      (store) => store.put({ id: templateId, config: clean }),
      PRECLEAR_STORE,
    );
    return epoch === draftEpoch;
  } catch {
    return false;
  }
}

export async function readPreclearSnapshot(
  templateId: string,
): Promise<CustomStoreConfig | null> {
  const epoch = draftEpoch;
  try {
    const row = await runTx<{ id: string; config: CustomStoreConfig } | undefined>(
      'readonly',
      (store) => store.get(templateId),
      PRECLEAR_STORE,
    );
    if (epoch !== draftEpoch) return null;
    const config = row?.config;
    return config && Array.isArray(config.products) && Array.isArray(config.categories)
      ? config
      : null;
  } catch {
    return null;
  }
}

export async function deletePreclearSnapshot(templateId: string): Promise<void> {
  try {
    await runTx('readwrite', (store) => store.delete(templateId), PRECLEAR_STORE);
  } catch {
    // IDB unavailable: nothing persisted to delete.
  }
}

/** Wipe both layers (sign-out / account switch). The epoch bump
 *  invalidates any in-flight put/get from before the wipe. */
export async function clearStudioDraftStore(): Promise<void> {
  draftEpoch += 1;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STUDIO_DRAFT_KEY);
      for (let i = localStorage.length - 1; i >= 0; i -= 1) { const k = localStorage.key(i); if (k?.startsWith(`${STUDIO_DRAFT_KEY}:`)) localStorage.removeItem(k); }
      // BLOCK3-4: preclear snapshots hold the merchant's whole
      // config — they were never wiped on account switch.
      for (let i = localStorage.length - 1; i >= 0; i -= 1) {
        const key = localStorage.key(i);
        if (key?.startsWith('sketch_preclear_')) localStorage.removeItem(key);
      }
    }
  } catch {
    // Private mode: nothing persisted to remove.
  }
  try {
    await runTx('readwrite', (store) => store.clear());
    await runTx('readwrite', (store) => store.clear(), PRECLEAR_STORE);
  } catch {
    // IDB unavailable: local wipe above is the best we can do.
  }
}
