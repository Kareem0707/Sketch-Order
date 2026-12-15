-- Sketch Order — non-destructive guard (Module 5, 2026-12-15, Worker W4)
-- ======================================================================
-- POLICY (zero data loss):
--   * This file is ADDITIVE ONLY. It contains no table-dropping, no
--     truncating, and no row-deleting statements, and no overwriting
--     upserts. Every statement is one of:
--       CREATE TABLE / INDEX IF NOT EXISTS
--       ADD COLUMN IF NOT EXISTS (existence-guarded)
--       INSERT ... ON CONFLICT DO NOTHING
--     so it is safe and idempotent: running it twice, or running it
--     before/after the other files, changes nothing the second time
--     and never modifies or removes existing rows.
--   * supabase/master-cloud-sync.sql is the SOURCE OF TRUTH for the
--     live schema. Older files (schema.sql, admin-schema.sql,
--     merchant-os-schema.sql, orders-sync-migration.sql,
--     fix-orders-and-storage.sql, cloud-sync-m4-m5-migration.sql,
--     support-chat-schema.sql, template-likes.sql, migrations/*)
--     must NOT be re-run after it: several re-assert older, wider RLS
--     policies (master header, "M3 SINGLE-ADMIN LOCK"), and
--     cloud-sync-m4-m5-migration.sql defines the service-role-only
--     hard-delete function delete_order_sync — re-running old files
--     is a policy regression even though none of them drops tables.
--   * Future schema changes follow the same rule: additive columns /
--     tables / indexes only, seeds with ON CONFLICT DO NOTHING, and
--     any genuinely destructive change needs Kareem's explicit word
--     plus a fresh admin backup first (Admin -> النسخ الاحتياطية).
--
-- WHAT THIS FILE DOES:
--   1. Ensures the admin_backups table exists (same shape as
--      admin-schema.sql) so pre-upgrade / pre-sync snapshots always
--      have somewhere to land. If it already exists, untouched.
--      NOTE: its trigger_type check still lists
--      ('manual', 'auto', 'pre_sync'); the app stores the
--      'auto_upgrade_guard' snapshot with trigger_type 'auto' in the
--      row while the snapshot JSON keeps the precise trigger, so no
--      constraint change is needed here. Widening that check is a
--      future, separately-approved change — not done in this file.
--   2. Adds updated_at (ADD COLUMN IF NOT EXISTS) to the core sync
--      tables that might predate it, so last-write-wins merges in
--      the client always have a freshness column to compare.
--      Existence-guarded: a missing table is skipped, never created
--      half-shaped and never an error.
--   3. Adds non-unique lookup indexes IF NOT EXISTS on the merge
--      keys (order_code / subdomain / display_id / conversation_id).
--      Non-unique on purpose: creating them can never fail on, or
--      delete, duplicate legacy rows.
--   4. Seeds a data_loss_guard_version marker in admin_settings with
--      ON CONFLICT DO NOTHING (an existing marker/admin edit wins).
--
-- HOW TO APPLY (optional; nothing breaks if it is never run):
--   Supabase dashboard -> SQL Editor -> paste whole file -> Run.
--   Safe to re-run. Verification queries are at the bottom.

-- ----------------------------------------------------------------------
-- 1. admin_backups (snapshot landing table; shape mirrors admin-schema)
-- ----------------------------------------------------------------------
create table if not exists public.admin_backups (
  id uuid primary key default gen_random_uuid(),
  label text,
  trigger_type text not null default 'manual'
    check (trigger_type in ('manual', 'auto', 'pre_sync')),
  size_bytes bigint,
  tables_summary jsonb,
  snapshot_data jsonb,
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists admin_backups_created_at_idx
  on public.admin_backups (created_at desc);

-- ----------------------------------------------------------------------
-- 2. updated_at on core sync tables (additive, existence-guarded)
-- ----------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'admin_orders',
    'admin_customers',
    'tenant_stores',
    'website_orders',
    'tenant_orders',
    'support_conversations',
    'support_messages',
    'user_profiles'
  ]
  loop
    if exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = t
    ) then
      execute format(
        'alter table public.%I add column if not exists updated_at timestamptz not null default now()',
        t
      );
    end if;
  end loop;
end $$;

-- ----------------------------------------------------------------------
-- 3. Merge-key lookup indexes (non-unique, existence-guarded)
-- ----------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'admin_orders'
  ) then
    execute 'create index if not exists admin_orders_order_code_idx '
         || 'on public.admin_orders (order_code)';
  end if;

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'tenant_stores'
  ) then
    execute 'create index if not exists tenant_stores_subdomain_idx '
         || 'on public.tenant_stores (subdomain)';
  end if;

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'website_orders'
  ) then
    execute 'create index if not exists website_orders_display_id_idx '
         || 'on public.website_orders (display_id)';
  end if;

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'support_messages'
  ) then
    execute 'create index if not exists support_messages_conversation_idx '
         || 'on public.support_messages (conversation_id)';
  end if;
end $$;

-- ----------------------------------------------------------------------
-- 4. Guard marker (seed only; never overwrites an existing value)
-- ----------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'admin_settings'
  ) then
    insert into public.admin_settings (key, value)
    values ('data_loss_guard_version', '"2026-12-15-w4"'::jsonb)
    on conflict (key) do nothing;
  end if;
end $$;

-- VERIFICATION (read-only; run separately after applying):
--
-- select key, value from public.admin_settings
--  where key = 'data_loss_guard_version';
--
-- select table_name, column_name from information_schema.columns
--  where table_schema = 'public' and column_name = 'updated_at'
--  order by table_name;
--
-- select count(*) as backup_rows from public.admin_backups;
