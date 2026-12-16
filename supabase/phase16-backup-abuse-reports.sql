-- Sketch Order — Phase 1.6 backup completeness (2026-12-16)
-- ============================================================
-- For Kareem to run in the Supabase SQL editor. Additive,
-- idempotent, zero data loss: create-or-replace function +
-- one grant; no table/row dropped or deleted, support chats
-- and backups untouched. Safe to re-run.
--
-- Why: store_abuse_reports (final-fortress-hardening.sql,
-- «إبلاغ عن مخالفة» reports) was the only user-data table
-- absent from BOTH the backup export (BACKUP_RAW_TABLES in
-- src/lib/admin/backups.ts, now 30 tables) and this restore
-- RPC's allowlist. Phase 1.6 adds it to both together:
-- backup collect reads it as the platform admin (existing
-- select grant + "admin manages store_abuse_reports"
-- policy), and this file replaces restore_backup_snapshot
-- with the identical final-closure-pass-a.sql (Pass A
-- section 2) body plus store_abuse_reports in the FK-safe
-- order array and conflict-key map ("id", its uuid PK).
-- Restore stays upsert-only: rows absent from a snapshot are
-- never deleted, security setting keys never restored, any
-- failure rolls the whole restore back.
--
-- IMPORTANT ordering: until this file runs, restoring a NEW
-- backup that contains abuse-report rows via the OLD RPC is
-- refused whole (unknown_table, nothing applied, pre-restore
-- backup already taken) — fail-closed, no data loss, but run
-- this before relying on restore of post-Phase-1.6 backups.
-- Backups themselves work without it.
--
-- Also grants INSERT to authenticated on store_abuse_reports
-- (it had select+update only): the existing RLS policy
-- restricts every operation to the one platform-admin email,
-- and the grant lets the staged client-restore fallback
-- upsert reports when the RPC is unavailable. Anon/public
-- still get nothing.
-- ============================================================

-- ---------- staged-restore insert grant (admin policy gates) ----------
do $$
begin
  if to_regclass('public.store_abuse_reports') is not null then
    execute 'grant insert on public.store_abuse_reports to authenticated';
  else
    raise notice 'phase16: store_abuse_reports missing (run final-fortress-hardening.sql first); grant skipped, RPC still installed';
  end if;
end $$;

-- ---------- restore_backup_snapshot (replaced, + abuse reports) ----------
create or replace function public.restore_backup_snapshot(
  p_snapshot jsonb,
  p_allow_partial boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_role text := coalesce(auth.role(), '');
  v_raw jsonb := coalesce(p_snapshot -> 'rawTables', '{}'::jsonb);
  v_partial jsonb := coalesce(p_snapshot -> 'partial_error', '[]'::jsonb);
  -- FK-safe order: parents before children. tenant_stores before
  -- tenant_orders/store_*; tenant_orders before store_orders;
  -- support_conversations before support_messages.
  v_order text[] := array[
    'user_profiles', 'user_state',
    'admin_pricing_plans', 'admin_promo_codes',
    'admin_template_overrides',
    'template_likes_stats', 'template_like_events',
    'tenant_stores', 'website_orders',
    'admin_orders', 'admin_customers', 'admin_custom_quotes',
    'plan_upgrade_requests', 'admin_settings',
    'tenant_orders', 'store_categories', 'store_products',
    'store_orders', 'inventory_logs', 'inventory_ledger',
    'store_expenses',
    'support_conversations', 'support_messages',
    -- Phase 1.6: no FK (store_subdomain is plain text).
    'store_abuse_reports',
    'store_referrals', 'merchant_referrals',
    'referral_template_claims',
    'promo_redemptions', 'api_rate_limits', 'admin_audit_logs'
  ];
  -- table -> conflict key(s), comma-separated. Aligned 1:1 with
  -- RAW_CONFLICT_KEYS in src/lib/admin/backups.ts. Nullable-unique
  -- natural keys use the PK id (ON CONFLICT on NULL never matches).
  v_keys jsonb := '{
    "website_orders": "id",
    "tenant_stores": "subdomain",
    "tenant_orders": "id",
    "admin_orders": "id",
    "admin_customers": "id",
    "admin_pricing_plans": "id",
    "admin_promo_codes": "code",
    "admin_template_overrides": "template_slug",
    "admin_settings": "key",
    "admin_custom_quotes": "id",
    "plan_upgrade_requests": "request_code",
    "admin_audit_logs": "id",
    "support_conversations": "id",
    "support_messages": "id",
    "user_profiles": "email",
    "user_state": "email",
    "template_likes_stats": "slug",
    "template_like_events": "slug,visitor_id",
    "store_products": "id",
    "store_categories": "id",
    "store_orders": "id",
    "inventory_logs": "id",
    "inventory_ledger": "id",
    "store_expenses": "id",
    "store_referrals": "referred_slug",
    "merchant_referrals": "id",
    "referral_template_claims": "owner_email",
    "promo_redemptions": "id",
    "api_rate_limits": "key",
    "store_abuse_reports": "id"
  }'::jsonb;
  v_table text;
  v_key_list text[];
  v_rows jsonb;
  v_row jsonb;
  v_cols text;
  v_updates text;
  v_conflict text;
  v_count integer;
  v_table_count integer;
  v_skipped_security integer := 0;
  v_result jsonb := '{}'::jsonb;
begin
  if v_role <> 'service_role'
     and v_email <> 'kelshafie8743@gmail.com' then
    return jsonb_build_object(
      'ok', false, 'error', 'forbidden',
      'message', 'platform admin only');
  end if;
  if p_snapshot is null
     or coalesce(p_snapshot ->> 'schemaVersion', '')
        not in ('2.0', '2.1', '2.2') then
    return jsonb_build_object(
      'ok', false, 'error', 'invalid_snapshot',
      'message', 'schemaVersion must be 2.0/2.1/2.2');
  end if;
  if jsonb_typeof(v_raw) <> 'object' then
    return jsonb_build_object(
      'ok', false, 'error', 'invalid_snapshot',
      'message', 'rawTables must be an object');
  end if;
  if jsonb_typeof(v_partial) = 'array'
     and jsonb_array_length(v_partial) > 0
     and not coalesce(p_allow_partial, false) then
    return jsonb_build_object(
      'ok', false, 'error', 'partial_snapshot',
      'partial_error', v_partial,
      'message', 'partial backup refused without allow_partial');
  end if;

  -- Pre-flight (no writes yet): an unknown or missing table that
  -- carries rows is a FAILURE, never a silent skip with ok:true.
  for v_table in select jsonb_object_keys(v_raw) loop
    v_rows := v_raw -> v_table;
    if v_rows is null or jsonb_typeof(v_rows) <> 'array'
       or jsonb_array_length(v_rows) = 0 then
      continue;
    end if;
    if not (v_keys ? v_table) then
      return jsonb_build_object(
        'ok', false, 'error', 'unknown_table', 'table', v_table,
        'message', 'table not in restore allowlist; nothing applied');
    end if;
    if to_regclass('public.' || v_table) is null then
      return jsonb_build_object(
        'ok', false, 'error', 'table_missing', 'table', v_table,
        'message', 'table does not exist; nothing applied');
    end if;
  end loop;

  -- All writes inside one subtransaction: any exception rolls
  -- every table back and returns ok:false (partial = failure).
  begin
    foreach v_table in array v_order loop
      v_rows := v_raw -> v_table;
      if v_rows is null or jsonb_typeof(v_rows) <> 'array'
         or jsonb_array_length(v_rows) = 0 then
        continue;
      end if;
      v_key_list := string_to_array(v_keys ->> v_table, ',');
      v_conflict := (
        select string_agg(quote_ident(k), ', ')
          from unnest(v_key_list) as k
      );
      v_table_count := 0;
      for v_row in select value from jsonb_array_elements(v_rows) loop
        if jsonb_typeof(v_row) <> 'object' then
          raise exception 'restore: non-object row in %', v_table;
        end if;
        -- Security state is never restored: admin_credentials
        -- (password rollback) and admin_session_version (revoked
        -- session resurrection) are skipped, counted, reported.
        if v_table = 'admin_settings'
           and (v_row ->> 'key') in
               ('admin_credentials', 'admin_session_version') then
          v_skipped_security := v_skipped_security + 1;
          continue;
        end if;
        -- Conflict key must be present and non-null in the row.
        if exists (
          select 1 from unnest(v_key_list) as k
           where not (v_row ? k)
              or v_row -> k = 'null'::jsonb
        ) then
          raise exception
            'restore: row in % missing conflict key %',
            v_table, v_keys ->> v_table;
        end if;
        -- Columns: real table columns present in THIS row only
        -- (partial rows keep column defaults on insert and keep
        -- live values on update), excluding generated columns
        -- and GENERATED ALWAYS identity columns, which Postgres
        -- refuses to write. Snapshot keys can never inject
        -- columns or SQL: identifiers come from the catalog and
        -- are quote_ident'ed.
        select string_agg(quote_ident(c.column_name), ', '),
               string_agg(
                 format('%I = coalesce(excluded.%I, %I.%I)',
                        c.column_name, c.column_name,
                        v_table, c.column_name),
                 ', ')
                 filter (where not (c.column_name = any (v_key_list)))
          into v_cols, v_updates
          from information_schema.columns c
         where c.table_schema = 'public'
           and c.table_name = v_table
           and coalesce(c.is_generated, 'NEVER') <> 'ALWAYS'
           and coalesce(c.identity_generation, '') <> 'ALWAYS'
           and v_row ? c.column_name;
        if v_cols is null then
          raise exception 'restore: no usable columns in %', v_table;
        end if;
        execute format(
          'insert into public.%I (%s)
             select %s from jsonb_populate_record(null::public.%I, $1)
            on conflict (%s) %s',
          v_table, v_cols, v_cols, v_table, v_conflict,
          case when v_updates is null
               then 'do nothing'
               else 'do update set ' || v_updates end
        ) using v_row;
        get diagnostics v_count = row_count;
        v_table_count := v_table_count + v_count;
      end loop;
      v_result := v_result || jsonb_build_object(
        v_table, jsonb_build_object('upserted', v_table_count));
    end loop;
  exception when others then
    -- Subtransaction rollback: nothing from this restore persists.
    return jsonb_build_object(
      'ok', false, 'error', 'restore_failed',
      'sqlstate', sqlstate, 'message', sqlerrm,
      'rolled_back', true);
  end;

  return jsonb_build_object(
    'ok', true,
    'tables', v_result,
    'skipped_security_keys', v_skipped_security,
    'partial', jsonb_typeof(v_partial) = 'array'
               and jsonb_array_length(v_partial) > 0);
end;
$$;

revoke all on function public.restore_backup_snapshot(jsonb, boolean)
  from public, anon;
grant execute on function public.restore_backup_snapshot(jsonb, boolean)
  to authenticated, service_role;

-- Make PostgREST pick up the replaced function immediately.
notify pgrst, 'reload schema';

-- Verification (run manually after applying; not executed here):
-- select public.restore_backup_snapshot(
--   '{"schemaVersion":"2.2","rawTables":{"store_abuse_reports":[]},
--     "partial_error":[]}'::jsonb, false);
--   -- as platform admin / service_role: expect ok:true
--   -- (empty array = no-op; a synthetic row would upsert by id)
-- select public.restore_backup_snapshot(
--   '{"schemaVersion":"2.2","rawTables":{"nope":[{"id":1}]},
--     "partial_error":[]}'::jsonb, false);
--   -- expect unknown_table, ok:false, nothing applied
-- select has_table_privilege('authenticated',
--   'public.store_abuse_reports', 'insert');
--   -- expect true (RLS policy still admin-email-only)
