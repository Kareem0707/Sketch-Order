// @ts-nocheck
// Module 5/6 — backup/restore DRY RUN. No production data is read
// or written: a fully synthetic snapshot is built with the REAL
// buildSnapshot/validateBackupSnapshot/cleanRawRestoreRow from
// src/lib/admin/backups.ts (loaded via Vite SSR, Supabase
// unconfigured, localStorage stubbed in memory), round-tripped
// through JSON exactly like an exported backup file, and checked
// for the safety invariants a real restore depends on:
//   * schema/version + required-key validation rejects garbage
//   * security settings (admin_credentials / admin_session_version)
//     are redacted at validate time and dropped at restore time
//   * generated/identity columns are stripped from raw rows
//   * partial backups are labelled partial (never silently complete)
//   * restore order is FK-safe (parents before children) and every
//     raw table has a conflict key
//   * static: restoreSnapshot validates, gates partials behind an
//     explicit allowPartial, and takes a persisted pre_restore
//     snapshot (rollback copy) BEFORE any mutation
// A live restore is deliberately NOT attempted here — that needs
// the admin session + a throwaway Supabase project (see
// FORTRESS_SECURITY_VERIFICATION.md). This proves the dry-run half.
//
// Run: node scripts/verify-restore-dryrun.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const memory = new Map();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k) => (memory.has(k) ? memory.get(k) : null),
    setItem: (k, v) => memory.set(k, String(v)),
    removeItem: (k) => memory.delete(k),
  },
});
// Belt and braces: even if the shell exports VITE_ Supabase vars,
// the dry run must never point at a real project.
for (const k of Object.keys(process.env)) {
  if (/SUPABASE/.test(k)) delete process.env[k];
}

const server = await createServer({
  root: new URL('..', import.meta.url).pathname,
  logLevel: 'error',
  server: { middlewareMode: true },
  appType: 'custom',
});

let passed = 0;
let failed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok   - ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : err}`);
  }
}

try {
  const backups = await server.ssrLoadModule('/src/lib/admin/backups.ts');
  const {
    BACKUP_RAW_TABLES, BACKUP_SCHEMA_VERSION, RAW_CONFLICT_KEYS,
    RESTORE_TABLE_ORDER, buildSnapshot, cleanRawRestoreRow,
    snapshotCounts, validateBackupSnapshot,
  } = backups;

  const SYNTHETIC_MARKER = 'synthetic-hash-must-never-survive';
  const synthetic = buildSnapshot({
    label: 'dryrun-synthetic',
    trigger: 'manual',
    orders: [{ id: 'dryrun-order-1', clientName: 'Synthetic Customer' }],
    customers: [{ fullName: 'Synthetic Customer' }],
    stores: [{ subdomain: 'dryrun-test-store', storeConfig: { products: [] } }],
    pricingPlans: [],
    promoCodes: [],
    templateOverrides: [],
    settings: {
      notification_email: 'synthetic@example.test',
      admin_credentials: { passwordHash: SYNTHETIC_MARKER },
      admin_session_version: 7,
    },
    rawTables: {
      admin_settings: [
        { key: 'admin_credentials', value: { passwordHash: SYNTHETIC_MARKER } },
        { key: 'admin_session_version', value: 7 },
        { key: 'notification_email', value: 'synthetic@example.test' },
      ],
      tenant_stores: [{
        subdomain: 'dryrun-test-store',
        owner_email: 'owner@example.test',
        owner_canonical_email: 'owner@example.test',
      }],
      template_like_events: [{ id: 42, slug: 'kicks', visitor_id: 'dryrun' }],
      support_conversations: [{ id: 'dryrun-conv-1' }],
      support_messages: [{ id: 'dryrun-msg-1', conversation_id: 'dryrun-conv-1' }],
    },
    storageManifest: [{
      bucket: 'receipts', path: 'dryrun/receipt.webp',
      size: 123, updatedAt: null, contentType: 'image/webp',
    }],
  });

  check('synthetic snapshot builds with schema version + counts', () => {
    assert.equal(synthetic.schemaVersion, BACKUP_SCHEMA_VERSION);
    assert.equal(synthetic.completeness, 'complete');
    assert.equal(synthetic.counts.orders, 1);
    assert.equal(synthetic.counts.storageObjects, 1);
    assert.deepEqual(snapshotCounts(synthetic), synthetic.counts);
  });

  // Round-trip through JSON like a downloaded/imported backup file.
  const roundTripped = JSON.parse(JSON.stringify(synthetic));
  const validated = validateBackupSnapshot(roundTripped);
  check('exported snapshot re-validates after JSON round-trip', () => {
    assert.equal(validated.ok, true, validated.ok ? '' : validated.errorAr);
  });
  check('security settings redacted at validate time (no hash survives)', () => {
    assert.equal(validated.ok, true);
    const text = JSON.stringify(validated.snapshot);
    assert.ok(!text.includes(SYNTHETIC_MARKER), 'synthetic hash leaked');
    assert.deepEqual(validated.snapshot.settings.admin_credentials, { redacted: true });
    assert.deepEqual(validated.snapshot.settings.admin_session_version, { redacted: true });
  });
  check('non-security settings survive validation', () => {
    assert.equal(validated.ok, true);
    assert.equal(
      validated.snapshot.settings.notification_email,
      'synthetic@example.test',
    );
  });

  check('cleanRawRestoreRow drops security rows entirely', () => {
    assert.equal(cleanRawRestoreRow('admin_settings',
      { key: 'admin_credentials', value: {} }), null);
    assert.equal(cleanRawRestoreRow('admin_settings',
      { key: 'admin_session_version', value: 7 }), null);
    assert.ok(cleanRawRestoreRow('admin_settings',
      { key: 'notification_email', value: 'x@example.test' }));
  });
  check('cleanRawRestoreRow strips generated/identity columns', () => {
    const store = cleanRawRestoreRow('tenant_stores', {
      subdomain: 'dryrun-test-store', owner_canonical_email: 'o@example.test',
    });
    assert.ok(store && !('owner_canonical_email' in store));
    const like = cleanRawRestoreRow('template_like_events',
      { id: 42, slug: 'kicks', visitor_id: 'dryrun' });
    assert.ok(like && !('id' in like) && like.slug === 'kicks');
  });

  check('validator rejects wrong schema / missing keys / non-objects', () => {
    assert.equal(validateBackupSnapshot(null).ok, false);
    assert.equal(validateBackupSnapshot('nope').ok, false);
    assert.equal(validateBackupSnapshot(
      { ...roundTripped, schemaVersion: '9.9' }).ok, false);
    const missing = { ...roundTripped };
    delete missing.orders;
    assert.equal(validateBackupSnapshot(missing).ok, false);
    assert.equal(validateBackupSnapshot(
      { ...roundTripped, settings: [] }).ok, false);
  });
  check('malformed records are dropped, not restored', () => {
    const dirty = {
      ...roundTripped,
      orders: [{ nope: true }, ...roundTripped.orders],
      stores: [{ subdomain: 5 }, ...roundTripped.stores],
    };
    const v = validateBackupSnapshot(dirty);
    assert.equal(v.ok, true);
    assert.equal(v.snapshot.orders.length, 1);
    assert.equal(v.snapshot.stores.length, 1);
  });
  check('partial backup stays labelled partial', () => {
    const partial = buildSnapshot({
      ...synthetic,
      partial_error: [{ table: 'tenant_orders', code: 'x', message: 'dryrun' }],
    });
    assert.equal(partial.completeness, 'partial');
    assert.equal(partial.counts.partialErrors, 1);
    const v = validateBackupSnapshot(JSON.parse(JSON.stringify(partial)));
    assert.equal(v.ok, true);
    assert.equal(v.snapshot.completeness, 'partial');
  });

  check('every raw table has a restore conflict key + order slot', () => {
    for (const table of BACKUP_RAW_TABLES) {
      assert.ok(RAW_CONFLICT_KEYS[table], `no conflict key for ${table}`);
      assert.ok(RESTORE_TABLE_ORDER.includes(table), `${table} not in restore order`);
    }
    assert.equal(RESTORE_TABLE_ORDER.length, BACKUP_RAW_TABLES.length);
  });
  check('restore order is FK-safe (parents before children)', () => {
    const at = (t) => RESTORE_TABLE_ORDER.indexOf(t);
    assert.ok(at('tenant_stores') < at('tenant_orders'));
    assert.ok(at('tenant_stores') < at('store_products'));
    assert.ok(at('tenant_orders') < at('store_orders'));
    assert.ok(at('support_conversations') < at('support_messages'));
  });

  // Static invariants of the real restore path (not executed here:
  // it needs an admin session + Supabase, and must never run
  // against production from a script).
  const src = readFileSync(
    new URL('../src/lib/admin/backups.ts', import.meta.url), 'utf8',
  );
  const locked = src.slice(src.indexOf('async function restoreSnapshotLocked'));
  check('restore validates + gates partials before mutating', () => {
    assert.ok(locked.indexOf('validateBackupSnapshot(snapshot)')
      < locked.indexOf("trigger: 'pre_restore'"));
    assert.ok(locked.includes('partial_error.length && !opts.allowPartial'));
  });
  check('restore takes a persisted pre_restore rollback copy first', () => {
    const pre = locked.indexOf("trigger: 'pre_restore'");
    const rpc = locked.indexOf("rpc('restore_backup_snapshot'");
    assert.ok(pre !== -1 && rpc !== -1 && pre < rpc);
    assert.ok(locked.includes('preRestorePersisted'));
    assert.ok(locked.includes('الاستعادة اتلغت من غير أي تغيير'));
  });
  check('server RPC refusal aborts (no half-apply fallback)', () => {
    assert.ok(locked.includes('data.ok === false'));
    assert.ok(locked.includes('الاستعادة الخادمية اترفضت واتلغت بالكامل'));
  });
} finally {
  await server.close();
}

console.log(`\n${passed} passed, ${failed} failed (dry run only — no live restore attempted)`);
process.exit(failed ? 1 : 0);
