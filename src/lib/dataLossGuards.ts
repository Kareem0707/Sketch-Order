import { safeJsonParse } from './safe';
// Sketch Order — Module 5 zero-data-loss guards (2026-12-15, Worker W4).
//
// Pure, dependency-free helpers shared by the sync engine, backups,
// store persistence and the boot-time localStorage migrator:
//
//   * mergeByKey / mergeRecordMaps — union two record collections by
//     id / order_code / slug; the record with the newer updated_at
//     wins, ties keep the existing (canonical/cloud) copy. A merge
//     NEVER shrinks the existing collection.
//   * isEmptyOverwrite — the one question every write path must ask
//     before replacing a collection: "would this empty value wipe a
//     non-empty one?"
//   * migrateLegacyLocalStorage — boot-time, non-destructive union of
//     legacy localStorage keys (sketch_backups*, sketch_support*,
//     sketch_orders*, sketch_stores*) into the canonical keys.
//     Legacy keys are never deleted and a newer canonical record is
//     never overwritten by an older legacy one.
//   * BUILD_VERSION + upgrade-snapshot bookkeeping — when the build
//     version changes and real data exists on this device, the app
//     takes an automatic pre-upgrade backup snapshot
//     (trigger_type 'auto_upgrade_guard', see lib/admin/backups.ts).
//     Bump BUILD_VERSION on every release that ships data-shape or
//     sync changes so the guard fires.
//
// Everything here is storage-injectable and side-effect free except
// the two functions that explicitly take a Storage-like object, so
// the merge/migrator logic is unit-testable under plain node.

/** Bump on every release; a change triggers the upgrade snapshot. */
export const BUILD_VERSION = '2026.12.15-w4';
export const BUILD_VERSION_KEY = 'sketch_build_version_seen';

// Canonical localStorage keys (single source of truth for the
// migrator; the owning modules keep their own literals in sync).
export const CANONICAL_BACKUPS_KEY = 'sketch_admin_backups_v1';
export const CANONICAL_ORDERS_KEY = 'sketch_order_client_requests';
export const CANONICAL_STORES_KEY = 'sketch_tenant_stores';
/** Archive for legacy support-conversation dumps (the live support
 *  chat keeps only scalar identity keys; old array-shaped dumps land
 *  here instead of being lost). */
export const CANONICAL_SUPPORT_KEY = 'sketch_support_conversations_v1';

/** Current (non-legacy) support keys: scalars owned by supportChat. */
const CURRENT_SUPPORT_KEYS = new Set([
  'sketch_support_visitor_id',
  'sketch_support_conversation_id',
  'sketch_support_identity',
  CANONICAL_SUPPORT_KEY,
]);

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Record identity + freshness
// ---------------------------------------------------------------------------

const KEY_FIELDS = [
  'id',
  'order_code',
  'orderCode',
  'display_id',
  'displayId',
  'slug',
  'subdomain',
  'template_slug',
  'templateSlug',
  'email',
  'code',
  'key',
] as const;

const TIME_FIELDS = [
  'updated_at',
  'updatedAt',
  'configUpdatedAt',
  'savedAt',
  'created_at',
  'createdAt',
  'last_order_at',
  'lastOrderAt',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Stable identity for a record across every domain shape in the app:
 * id first, then order_code/orderCode/display_id, then slug/subdomain,
 * then email/code/key. Backup records ({entry, snapshot}) key on
 * entry.id. Returns null for keyless records (kept, deduped by JSON).
 */
export function recordKey(record: unknown): string | null {
  if (!isRecord(record)) return null;
  if (isRecord(record.entry) && typeof record.entry.id === 'string' && record.entry.id) {
    return `backup:${record.entry.id}`;
  }
  for (const field of KEY_FIELDS) {
    const value = record[field];
    if (typeof value === 'string' && value.trim()) return `${field}:${value.trim()}`;
    if (typeof value === 'number' && Number.isFinite(value)) return `${field}:${value}`;
  }
  return null;
}

/** Newest parseable timestamp on a record, epoch ms; 0 when unknown. */
export function recordUpdatedAt(record: unknown): number {
  if (!isRecord(record)) return 0;
  if (isRecord(record.entry)) {
    const fromEntry = recordUpdatedAt(record.entry);
    if (fromEntry) return fromEntry;
  }
  if (isRecord(record.snapshot)) {
    const fromSnapshot = recordUpdatedAt(record.snapshot);
    if (fromSnapshot) return fromSnapshot;
  }
  for (const field of TIME_FIELDS) {
    const value = record[field];
    if (typeof value === 'string' && value) {
      const parsed = Date.parse(value);
      if (Number.isFinite(parsed)) return parsed;
    }
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Merges (union; newer wins; never shrink)
// ---------------------------------------------------------------------------

export interface MergeStats {
  added: number;
  updated: number;
  kept: number;
}

/**
 * Union `incoming` into `existing` by recordKey. A key present on
 * both sides keeps the newer record (recordUpdatedAt); ties keep the
 * existing copy, so a stale incoming list can never clobber fresher
 * canonical/cloud data. Keyless records are all kept (exact-JSON
 * duplicates collapsed). Result length is always >= existing length
 * minus exact duplicates — a merge never deletes.
 */
export function mergeByKey<T>(
  existing: readonly T[],
  incoming: readonly T[],
): { merged: T[]; stats: MergeStats } {
  const stats: MergeStats = { added: 0, updated: 0, kept: 0 };
  const byKey = new Map<string, T>();
  const order: string[] = [];
  const keylessSeen = new Set<string>();

  const place = (item: T, isIncoming: boolean) => {
    const key = recordKey(item);
    if (key === null) {
      let fingerprint: string;
      try {
        fingerprint = JSON.stringify(item) ?? String(item);
      } catch {
        fingerprint = String(item);
      }
      if (keylessSeen.has(fingerprint)) return;
      keylessSeen.add(fingerprint);
      const slot = `keyless:${order.length}:${fingerprint.length}`;
      byKey.set(slot, item);
      order.push(slot);
      if (isIncoming) stats.added += 1;
      else stats.kept += 1;
      return;
    }
    const prev = byKey.get(key);
    if (prev === undefined) {
      byKey.set(key, item);
      order.push(key);
      if (isIncoming) stats.added += 1;
      else stats.kept += 1;
      return;
    }
    if (isIncoming && recordUpdatedAt(item) > recordUpdatedAt(prev)) {
      byKey.set(key, item);
      stats.updated += 1;
    } else if (isIncoming) {
      stats.kept += 1;
    }
  };

  for (const item of existing) place(item, false);
  for (const item of incoming) place(item, true);
  return { merged: order.map((key) => byKey.get(key) as T), stats };
}

/**
 * Union two key->record maps (e.g. tenant stores keyed by subdomain).
 * Same freshness rule as mergeByKey; ties keep the existing record.
 */
export function mergeRecordMaps<T>(
  existing: Record<string, T>,
  incoming: Record<string, T>,
): { merged: Record<string, T>; stats: MergeStats } {
  const stats: MergeStats = { added: 0, updated: 0, kept: 0 };
  const merged: Record<string, T> = { ...existing };
  for (const [key, value] of Object.entries(incoming)) {
    if (!(key in merged)) {
      merged[key] = value;
      stats.added += 1;
    } else if (recordUpdatedAt(value) > recordUpdatedAt(merged[key])) {
      merged[key] = value;
      stats.updated += 1;
    } else {
      stats.kept += 1;
    }
  }
  return { merged, stats };
}

/** True when writing `incoming` over `existing` would wipe real data. */
export function isEmptyOverwrite(
  existingCount: number,
  incomingCount: number,
): boolean {
  return existingCount > 0 && incomingCount === 0;
}

// ---------------------------------------------------------------------------
// Legacy localStorage migrator
// ---------------------------------------------------------------------------

export interface MigrationEntry {
  legacyKey: string;
  canonicalKey: string;
  added: number;
  updated: number;
}

export interface MigrationReport {
  merged: MigrationEntry[];
  /** Legacy keys left untouched (scalar, unparseable, or canonical
   *  value corrupt — in every case both copies survive as-is). */
  skipped: string[];
}

/** Which canonical key a legacy key feeds, or null when not legacy. */
export function canonicalKeyForLegacy(key: string): string | null {
  if (key === CANONICAL_BACKUPS_KEY || key === CANONICAL_ORDERS_KEY ||
      key === CANONICAL_STORES_KEY || key === CANONICAL_SUPPORT_KEY) {
    return null;
  }
  if (key.startsWith('sketch_backups') || key.startsWith('sketch_admin_backups')) {
    return CANONICAL_BACKUPS_KEY;
  }
  if (
    key.startsWith('sketch_orders') ||
    key.startsWith('sketch_order_requests') ||
    key.startsWith('sketch_client_requests')
  ) {
    return CANONICAL_ORDERS_KEY;
  }
  if (key.startsWith('sketch_stores') || key.startsWith('sketch_tenant_stores_')) {
    return CANONICAL_STORES_KEY;
  }
  if (key.startsWith('sketch_support') && !CURRENT_SUPPORT_KEYS.has(key)) {
    return CANONICAL_SUPPORT_KEY;
  }
  return null;
}

function parseJson(raw: string | null): { ok: boolean; value: unknown } {
  if (raw === null) return { ok: true, value: undefined };
  const INVALID = Symbol('invalid-json');
  const value = safeJsonParse<unknown>(raw, INVALID);
  return value === INVALID
    ? { ok: false, value: undefined }
    : { ok: true, value };
}

/** Normalize a parsed value to a record list (map -> its values). */
function toRecordList(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (isRecord(value)) return Object.values(value);
  return null;
}

/** Normalize a parsed value to a key->record map (list -> by slug/id). */
function toRecordMap(value: unknown): Record<string, unknown> | null {
  if (isRecord(value)) return value;
  if (Array.isArray(value)) {
    const map: Record<string, unknown> = {};
    for (const item of value) {
      if (!isRecord(item)) continue;
      const slug =
        (typeof item.subdomain === 'string' && item.subdomain) ||
        (typeof item.slug === 'string' && item.slug) ||
        (typeof item.id === 'string' && item.id) ||
        '';
      if (slug) map[slug] = item;
    }
    return map;
  }
  return null;
}

/**
 * Boot-time migrator: union every legacy key into its canonical key.
 * Non-destructive by construction:
 *   - legacy keys are NEVER deleted or modified;
 *   - a canonical value that exists but does not parse is NEVER
 *     overwritten (the legacy copy stays as the recovery source);
 *   - per record, the newer updated_at wins; ties keep canonical;
 *   - the canonical key is only written when the merge actually
 *     added or refreshed records.
 * Safe to run on every boot (idempotent: a second run adds nothing).
 * Never throws.
 */
export function migrateLegacyLocalStorage(
  storage: StorageLike | null = defaultStorage(),
): MigrationReport {
  const report: MigrationReport = { merged: [], skipped: [] };
  if (!storage) return report;
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key) keys.push(key);
    }
    for (const legacyKey of keys) {
      const canonicalKey = canonicalKeyForLegacy(legacyKey);
      if (!canonicalKey) continue;
      try {
        const legacy = parseJson(storage.getItem(legacyKey));
        if (!legacy.ok || legacy.value === undefined) {
          report.skipped.push(legacyKey);
          continue;
        }
        const canonicalRaw = storage.getItem(canonicalKey);
        const canonical = parseJson(canonicalRaw);
        if (!canonical.ok) {
          // Corrupt canonical: preserve both, overwrite neither.
          report.skipped.push(legacyKey);
          continue;
        }

        if (canonicalKey === CANONICAL_STORES_KEY) {
          const legacyMap = toRecordMap(legacy.value);
          const canonicalMap =
            canonical.value === undefined ? {} : toRecordMap(canonical.value);
          if (!legacyMap || !canonicalMap) {
            report.skipped.push(legacyKey);
            continue;
          }
          const { merged, stats } = mergeRecordMaps(canonicalMap, legacyMap);
          if (stats.added > 0 || stats.updated > 0 || canonicalRaw === null) {
            storage.setItem(canonicalKey, JSON.stringify(merged));
            report.merged.push({ legacyKey, canonicalKey, ...stats });
          }
          continue;
        }

        const legacyList = toRecordList(legacy.value);
        const canonicalList =
          canonical.value === undefined ? [] : toRecordList(canonical.value);
        if (!legacyList || !canonicalList) {
          // Scalar legacy value (e.g. an old support identity string):
          // nothing to union; leave it exactly where it is.
          report.skipped.push(legacyKey);
          continue;
        }
        const { merged, stats } = mergeByKey(canonicalList, legacyList);
        if (stats.added > 0 || stats.updated > 0 || canonicalRaw === null) {
          storage.setItem(canonicalKey, JSON.stringify(merged));
          report.merged.push({ legacyKey, canonicalKey, ...stats });
        }
      } catch {
        report.skipped.push(legacyKey);
      }
    }
  } catch {
    // Migrator must never break boot.
  }
  return report;
}

// ---------------------------------------------------------------------------
// Pre-upgrade snapshot bookkeeping
// ---------------------------------------------------------------------------

export type UpgradeSnapshotState =
  | 'first-boot'
  | 'current'
  | 'upgrade-with-data'
  | 'upgrade-no-data';

/** True when this device holds real user/admin data worth snapshotting. */
export function hasLocalDataWorthSnapshotting(
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    for (const key of [CANONICAL_ORDERS_KEY, CANONICAL_BACKUPS_KEY, CANONICAL_SUPPORT_KEY]) {
      const parsed = parseJson(storage.getItem(key));
      if (parsed.ok && Array.isArray(parsed.value) && parsed.value.length > 0) return true;
    }
    const stores = parseJson(storage.getItem(CANONICAL_STORES_KEY));
    if (stores.ok && isRecord(stores.value) && Object.keys(stores.value).length > 0) {
      return true;
    }
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && key.startsWith('sketch_tenant_orders_')) {
        const parsed = parseJson(storage.getItem(key));
        if (parsed.ok && Array.isArray(parsed.value) && parsed.value.length > 0) return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export function upgradeSnapshotState(
  storage: StorageLike | null = defaultStorage(),
): { state: UpgradeSnapshotState; previousVersion: string | null } {
  if (!storage) return { state: 'current', previousVersion: null };
  let previousVersion: string | null = null;
  try {
    previousVersion = storage.getItem(BUILD_VERSION_KEY);
  } catch {
    return { state: 'current', previousVersion: null };
  }
  if (!previousVersion) return { state: 'first-boot', previousVersion };
  if (previousVersion === BUILD_VERSION) return { state: 'current', previousVersion };
  return {
    state: hasLocalDataWorthSnapshotting(storage)
      ? 'upgrade-with-data'
      : 'upgrade-no-data',
    previousVersion,
  };
}

export function markBuildVersionSeen(
  storage: StorageLike | null = defaultStorage(),
): void {
  try {
    storage?.setItem(BUILD_VERSION_KEY, BUILD_VERSION);
  } catch {
    // Quota/private mode: the guard simply re-checks next boot.
  }
}
