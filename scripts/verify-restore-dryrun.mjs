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
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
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
    RAW_TABLE_ORDER_KEYS, RESTORE_TABLE_ORDER, buildSnapshot,
    cleanRawRestoreRow,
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
      support_conversations: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          visitor_id: 'dryrun-visitor-1',
          customer_name: 'Synthetic Support Customer',
          customer_email: 'support1@example.test',
          customer_phone: '+201000000001',
          customer_avatar_url: 'https://example.test/avatar1.png',
          google_sub: 'dryrun-google-sub-1',
          identity_source: 'google',
          status: 'open',
          unread_for_admin: 2,
          unread_for_customer: 0,
          last_message_at: '2026-12-16T10:00:00.000Z',
          last_message_preview: 'synthetic preview one',
          last_sender_type: 'customer',
          page_url: 'https://sketchorder.vercel.app/',
          created_at: '2026-12-16T09:00:00.000Z',
          updated_at: '2026-12-16T10:00:00.000Z',
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          visitor_id: 'dryrun-visitor-2',
          customer_name: null,
          customer_email: null,
          customer_phone: '+201000000002',
          customer_avatar_url: null,
          google_sub: null,
          identity_source: 'guest',
          status: 'closed',
          unread_for_admin: 0,
          unread_for_customer: 1,
          last_message_at: '2026-12-16T11:00:00.000Z',
          last_message_preview: 'synthetic preview two',
          last_sender_type: 'admin',
          page_url: null,
          created_at: '2026-12-16T09:30:00.000Z',
          updated_at: '2026-12-16T11:00:00.000Z',
        },
      ],
      support_messages: [
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          conversation_id: '11111111-1111-4111-8111-111111111111',
          sender_type: 'customer',
          sender_email: 'support1@example.test',
          body: 'synthetic support body one',
          attachments: [
            {
              path: '11111111-1111-4111-8111-111111111111/dryrun-receipt.webp',
              name: 'dryrun-receipt.webp',
              mime: 'image/webp',
              size: 4321,
            },
          ],
          is_read_by_admin: false,
          is_read_by_customer: true,
          created_at: '2026-12-16T09:05:00.000Z',
        },
        {
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          conversation_id: '11111111-1111-4111-8111-111111111111',
          sender_type: 'admin',
          sender_email: 'admin@example.test',
          body: 'synthetic support reply',
          attachments: [],
          is_read_by_admin: true,
          is_read_by_customer: false,
          created_at: '2026-12-16T09:10:00.000Z',
        },
        {
          id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
          conversation_id: '22222222-2222-4222-8222-222222222222',
          sender_type: 'customer',
          sender_email: null,
          body: 'synthetic support body two',
          attachments: [
            {
              path: '22222222-2222-4222-8222-222222222222/dryrun-doc.pdf',
              name: 'dryrun-doc.pdf',
              mime: 'application/pdf',
              size: 9876,
            },
            {
              path: '22222222-2222-4222-8222-222222222222/dryrun-photo.png',
              name: 'dryrun-photo.png',
              mime: 'image/png',
              size: 1234,
            },
          ],
          is_read_by_admin: true,
          is_read_by_customer: true,
          created_at: '2026-12-16T09:35:00.000Z',
        },
      ],
      // Phase 1.6: abuse reports (final-fortress-hardening shape).
      store_abuse_reports: [
        {
          id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          store_subdomain: 'dryrun-test-store',
          store_brand_name: 'Dryrun Store',
          category: 'fraud',
          details: 'synthetic abuse report details one',
          reporter_name: 'Synthetic Reporter',
          reporter_email: 'reporter@example.test',
          reporter_phone: '+201000000003',
          page_url: 'https://sketchorder.vercel.app/#/store/dryrun-test-store',
          status: 'reviewed',
          reviewed_by: 'kelshafie8743@gmail.com',
          reviewed_at: '2026-12-16T12:00:00.000Z',
          resolution_note: 'synthetic resolution',
          created_at: '2026-12-16T11:30:00.000Z',
          updated_at: '2026-12-16T12:00:00.000Z',
        },
        {
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          store_subdomain: 'dryrun-other-store',
          store_brand_name: null,
          category: 'other',
          details: 'synthetic abuse report details two',
          reporter_name: null,
          reporter_email: null,
          reporter_phone: null,
          page_url: null,
          status: 'new',
          reviewed_by: null,
          reviewed_at: null,
          resolution_note: null,
          created_at: '2026-12-16T12:30:00.000Z',
          updated_at: '2026-12-16T12:30:00.000Z',
        },
      ],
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

  // Phase 1.5: support chats must survive backup/restore intact —
  // counts, ids, bodies and attachments identical after the JSON
  // round-trip + validateBackupSnapshot, and both tables wired
  // into every backup/restore registry + the server RPC allowlist.
  check('support rows round-trip identical (counts/ids/body/attachments)', () => {
    assert.equal(validated.ok, true);
    const convs = validated.snapshot.rawTables.support_conversations;
    const msgs = validated.snapshot.rawTables.support_messages;
    assert.equal(convs.length, 2);
    assert.equal(msgs.length, 3);
    assert.equal(validated.snapshot.counts.supportConversations, 2);
    assert.equal(validated.snapshot.counts.supportMessages, 3);
    assert.deepEqual(convs, synthetic.rawTables.support_conversations);
    assert.deepEqual(msgs, synthetic.rawTables.support_messages);
    assert.deepEqual(
      msgs.map((m) => [m.id, m.conversation_id, m.body]),
      synthetic.rawTables.support_messages.map(
        (m) => [m.id, m.conversation_id, m.body],
      ),
    );
    assert.deepEqual(
      msgs.map((m) => m.attachments),
      synthetic.rawTables.support_messages.map((m) => m.attachments),
    );
  });
  check('support tables in BACKUP_RAW_TABLES/RESTORE_TABLE_ORDER/RAW_CONFLICT_KEYS', () => {
    for (const table of ['support_conversations', 'support_messages']) {
      assert.ok(BACKUP_RAW_TABLES.includes(table), `${table} not backed up`);
      assert.ok(RESTORE_TABLE_ORDER.includes(table), `${table} not restored`);
      assert.equal(RAW_CONFLICT_KEYS[table], 'id');
    }
    assert.ok(
      RESTORE_TABLE_ORDER.indexOf('support_conversations')
        < RESTORE_TABLE_ORDER.indexOf('support_messages'),
    );
  });
  check('restore RPC SQL allowlist contains both support tables', () => {
    const rpcSql = readFileSync(
      new URL('../supabase/final-closure-pass-a.sql', import.meta.url), 'utf8',
    );
    const fnAt = rpcSql.indexOf('restore_backup_snapshot');
    assert.ok(fnAt !== -1, 'restore_backup_snapshot not in pass-a SQL');
    const fn = rpcSql.slice(fnAt);
    assert.ok(fn.includes("'support_conversations'"), 'conversations not allowlisted');
    assert.ok(fn.includes("'support_messages'"), 'messages not allowlisted');
    assert.ok(fn.includes('"support_conversations": "id"'), 'conv conflict key missing');
    assert.ok(fn.includes('"support_messages": "id"'), 'msg conflict key missing');
  });
  // Phase 1.6: store_abuse_reports must survive backup/restore
  // intact and be wired into every registry + the phase16 RPC
  // allowlist, with support coverage unchanged (checked above).
  check('abuse report rows round-trip identical (counts/ids/status)', () => {
    assert.equal(validated.ok, true);
    const reports = validated.snapshot.rawTables.store_abuse_reports;
    assert.equal(reports.length, 2);
    assert.deepEqual(reports, synthetic.rawTables.store_abuse_reports);
    assert.deepEqual(
      reports.map((r) => [r.id, r.store_subdomain, r.status]),
      synthetic.rawTables.store_abuse_reports.map(
        (r) => [r.id, r.store_subdomain, r.status],
      ),
    );
    // Counted in the raw-tables total (no dedicated count field).
    assert.equal(
      validated.snapshot.counts.rawTables,
      Object.values(validated.snapshot.rawTables)
        .reduce((n, rows) => n + rows.length, 0),
    );
    assert.equal(validated.snapshot.counts.supportConversations, 2);
    assert.equal(validated.snapshot.counts.supportMessages, 3);
  });
  check('store_abuse_reports in BACKUP/RESTORE/conflict/order registries', () => {
    assert.ok(BACKUP_RAW_TABLES.includes('store_abuse_reports'));
    assert.ok(RESTORE_TABLE_ORDER.includes('store_abuse_reports'));
    assert.equal(RAW_CONFLICT_KEYS.store_abuse_reports, 'id');
    assert.equal(RAW_TABLE_ORDER_KEYS.store_abuse_reports, 'id');
    assert.equal(BACKUP_RAW_TABLES.length, 30);
    assert.equal(RESTORE_TABLE_ORDER.length, 30);
    // Clean row passes through untouched (no generated columns).
    assert.deepEqual(
      cleanRawRestoreRow('store_abuse_reports',
        synthetic.rawTables.store_abuse_reports[0]),
      synthetic.rawTables.store_abuse_reports[0],
    );
  });
  check('phase16 RPC SQL allowlists abuse reports + support, upsert-only', () => {
    const rpcSql = readFileSync(
      new URL('../supabase/phase16-backup-abuse-reports.sql', import.meta.url),
      'utf8',
    );
    const fnAt = rpcSql.indexOf('create or replace function public.restore_backup_snapshot');
    assert.ok(fnAt !== -1, 'restore_backup_snapshot not in phase16 SQL');
    const fn = rpcSql.slice(fnAt);
    assert.ok(fn.includes("'store_abuse_reports'"), 'abuse reports not in order');
    assert.ok(fn.includes('"store_abuse_reports": "id"'), 'abuse conflict key missing');
    assert.ok(fn.includes("'support_conversations'"), 'support conversations dropped');
    assert.ok(fn.includes("'support_messages'"), 'support messages dropped');
    assert.ok(!/delete\s+from/i.test(rpcSql), 'phase16 SQL must never delete');
    assert.ok(fn.includes('on conflict'), 'restore must stay upsert-only');
  });
  check('static: no delete against support tables in src/ + api/', () => {
    const root = new URL('..', import.meta.url).pathname;
    const offenders = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) { walk(path); continue; }
        if (!/\.(ts|tsx|js|mjs)$/.test(name)) continue;
        const text = readFileSync(path, 'utf8');
        if (
          /delete\s+from\s+(public\.)?support_(conversations|messages)/i.test(text)
          || /\.from\(\s*['"]support_(conversations|messages)['"]\s*\)[^;]{0,400}?\.delete\s*\(/s.test(text)
          || /support_(conversations|messages)[^\n]{0,200}method:\s*['"]DELETE['"]/s.test(text)
        ) offenders.push(path.slice(root.length));
      }
    };
    walk(join(root, 'src'));
    walk(join(root, 'api'));
    assert.deepEqual(offenders, []);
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
    const rpc = locked.search(/rpc\(\s*'restore_backup_snapshot'/);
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
