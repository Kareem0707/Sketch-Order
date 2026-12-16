-- Sketch Order — Wave 4 data safety (2026-12-16)
-- ============================================================
-- ADDITIVE ONLY: no table/row is dropped or deleted. The two
-- constraint changes below only WIDEN what is allowed:
--   * admin_backups.trigger_type gains 'pre_restore' +
--     'auto_upgrade_guard' (FLOW-56).
--   * website_orders slug uniqueness becomes a PARTIAL unique
--     index over ACTIVE statuses, so a rejected/cancelled/
--     archived order no longer blocks slug reuse forever
--     (FLOW-7). Existing rows are untouched.
--
-- Adds:
--   merchant_referrals table (FLOW-55 backup completeness —
--     the app backs it up; it did not exist before).
--   tenant_stores.shipping_rates_json column (FLOW-41: server
--     checkout already reads it; client now maps it too).
--   restore_backup_snapshot(jsonb, boolean) RPC (FLOW-56):
--     transactional, allowlisted raw-table upserts, partial
--     snapshots refused unless explicitly allowed, admin
--     credentials never restored. Platform-admin JWT or
--     service_role only. The client takes the pre_restore
--     snapshot before calling it (lib/admin/backups.ts).
--   delete_order_sync() REPLACED with soft-archive (CODE-23):
--     order + store archived, tenant_orders NEVER deleted.
--
-- Idempotent: safe to re-run.
-- ============================================================

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ------------------------------------------------------------
-- merchant_referrals (mirror of store_referrals shape)
-- ------------------------------------------------------------
create table if not exists public.merchant_referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_slug text,
  referrer_owner_email text,
  referred_slug text unique,
  referred_owner_email text,
  referred_order_code text,
  coupon_code text,
  discount_pct numeric not null default 10,
  status text not null default 'pending'
    check (status in ('pending', 'credited', 'rejected')),
  credited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists merchant_referrals_referred_slug_unique_idx
  on public.merchant_referrals (referred_slug)
  where referred_slug is not null;
create index if not exists merchant_referrals_referrer_idx
  on public.merchant_referrals (referrer_slug, status);
create index if not exists merchant_referrals_order_code_idx
  on public.merchant_referrals (referred_order_code)
  where referred_order_code is not null;

drop trigger if exists merchant_referrals_set_updated_at
  on public.merchant_referrals;
create trigger merchant_referrals_set_updated_at
  before insert or update on public.merchant_referrals
  for each row execute function public.set_updated_at();

alter table public.merchant_referrals enable row level security;
revoke all on public.merchant_referrals from anon;
grant select, insert, update, delete
  on public.merchant_referrals to authenticated;

drop policy if exists "owner read own merchant_referrals"
  on public.merchant_referrals;
create policy "owner read own merchant_referrals"
  on public.merchant_referrals
  for select to authenticated
  using (lower(btrim(coalesce(referrer_owner_email, '')))
         = lower(coalesce(auth.jwt() ->> 'email', '')));

drop policy if exists "admin full access merchant_referrals"
  on public.merchant_referrals;
create policy "admin full access merchant_referrals"
  on public.merchant_referrals
  for all to authenticated
  using ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com');

-- ------------------------------------------------------------
-- tenant_stores.shipping_rates_json (FLOW-41)
-- Public shipping fees only (same data the storefront shows);
-- column-level SELECT grant for anon/authenticated.
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('public.tenant_stores') is not null then
    execute 'alter table public.tenant_stores
               add column if not exists shipping_rates_json jsonb';
    execute 'grant select (shipping_rates_json)
               on public.tenant_stores to anon, authenticated';
  end if;
end $$;

-- ------------------------------------------------------------
-- admin_backups.trigger_type: allow pre_restore (FLOW-56)
-- ------------------------------------------------------------
do $$
declare
  v_con text;
begin
  if to_regclass('public.admin_backups') is not null then
    select conname into v_con
      from pg_constraint
     where conrelid = 'public.admin_backups'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%trigger_type%'
     limit 1;
    if v_con is not null then
      execute format(
        'alter table public.admin_backups drop constraint %I', v_con);
    end if;
    execute $sql$
      alter table public.admin_backups
        add constraint admin_backups_trigger_type_check
        check (trigger_type in
          ('manual', 'auto', 'pre_sync', 'pre_restore',
           'auto_upgrade_guard'))
    $sql$;
  end if;
end $$;

-- ------------------------------------------------------------
-- website_orders slug: partial unique over ACTIVE statuses
-- (FLOW-7). Rejected/cancelled/archived rows keep their slug
-- in history but no longer block a new order reusing it.
-- ------------------------------------------------------------
do $$
declare
  v_con text;
begin
  if to_regclass('public.website_orders') is not null then
    -- Drop the plain unique(subdomain) constraint if present.
    select conname into v_con
      from pg_constraint
     where conrelid = 'public.website_orders'::regclass
       and contype = 'u'
       and pg_get_constraintdef(oid) ilike '%(subdomain)%'
     limit 1;
    if v_con is not null then
      execute format(
        'alter table public.website_orders drop constraint %I', v_con);
    end if;
    execute $sql$
      create unique index if not exists
        website_orders_active_subdomain_unique_idx
        on public.website_orders (subdomain)
        where status in
          ('pending_review', 'approved_building', 'deployed_live')
    $sql$;
    execute $sql$
      create index if not exists website_orders_subdomain_status_idx
        on public.website_orders (subdomain, status)
    $sql$;
  end if;
end $$;

-- ------------------------------------------------------------
-- restore_backup_snapshot (FLOW-56)
-- Transactional (single function call = single transaction):
-- either every allowlisted table upserts or nothing does.
-- Never deletes rows absent from the snapshot. Never restores
-- admin_credentials. Partial snapshots refused unless
-- p_allow_partial. Caller (admin UI) MUST have taken the
-- pre_restore snapshot first — lib/admin/backups.ts enforces.
-- ------------------------------------------------------------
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
  -- table -> conflict key (allowlist; anything else is ignored)
  v_allow jsonb := '{
    "website_orders": "id",
    "tenant_stores": "subdomain",
    "tenant_orders": "id",
    "admin_orders": "order_code",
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
    "template_likes_stats": "template_slug",
    "template_like_events": "id",
    "store_products": "id",
    "store_categories": "id",
    "store_orders": "id",
    "inventory_logs": "id",
    "inventory_ledger": "id",
    "store_expenses": "id",
    "store_referrals": "referred_slug",
    "merchant_referrals": "referred_slug",
    "referral_template_claims": "owner_email",
    "promo_redemptions": "id",
    "api_rate_limits": "id"
  }'::jsonb;
  v_table text;
  v_key text;
  v_rows jsonb;
  v_cols text;
  v_updates text;
  v_count integer;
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
  if jsonb_typeof(v_partial) = 'array'
     and jsonb_array_length(v_partial) > 0
     and not coalesce(p_allow_partial, false) then
    return jsonb_build_object(
      'ok', false, 'error', 'partial_snapshot',
      'partial_error', v_partial,
      'message', 'partial backup refused without allow_partial');
  end if;

  for v_table, v_key in
    select key, value #>> '{}' from jsonb_each(v_allow)
  loop
    v_rows := v_raw -> v_table;
    if v_rows is null or jsonb_typeof(v_rows) <> 'array'
       or jsonb_array_length(v_rows) = 0 then
      continue;
    end if;
    if to_regclass('public.' || v_table) is null then
      v_result := v_result || jsonb_build_object(
        v_table, jsonb_build_object('skipped', 'table_missing'));
      continue;
    end if;
    -- Intersect snapshot keys with real columns (strict allowlist:
    -- snapshot keys can never inject columns or SQL).
    select string_agg(quote_ident(c.column_name), ', '),
           string_agg(
             format('%I = excluded.%I', c.column_name, c.column_name),
             ', ')
             filter (where c.column_name <> v_key)
      into v_cols, v_updates
      from information_schema.columns c
     where c.table_schema = 'public'
       and c.table_name = v_table
       and exists (
         select 1 from jsonb_array_elements(v_rows) r
          where r ? c.column_name
       );
    if v_cols is null or position(quote_ident(v_key) in v_cols) = 0 then
      v_result := v_result || jsonb_build_object(
        v_table, jsonb_build_object('skipped', 'no_usable_columns'));
      continue;
    end if;
    execute format(
      'insert into public.%I (%s)
         select %s from jsonb_populate_recordset(
           null::public.%I, $1)
        %s
       on conflict (%I) do update set %s',
      v_table, v_cols, v_cols, v_table,
      case when v_table = 'admin_settings'
           then 'where key <> ''admin_credentials'''
           else '' end,
      v_key,
      coalesce(v_updates, format('%I = excluded.%I', v_key, v_key))
    ) using v_rows;
    get diagnostics v_count = row_count;
    v_result := v_result || jsonb_build_object(
      v_table, jsonb_build_object('upserted', v_count));
  end loop;

  return jsonb_build_object(
    'ok', true,
    'tables', v_result,
    'partial', jsonb_typeof(v_partial) = 'array'
               and jsonb_array_length(v_partial) > 0);
end;
$$;

revoke all on function public.restore_backup_snapshot(jsonb, boolean)
  from public, anon;
grant execute on function public.restore_backup_snapshot(jsonb, boolean)
  to authenticated, service_role;

-- ------------------------------------------------------------
-- delete_order_sync: SOFT-ARCHIVE (CODE-23)
-- Replaces the hard-delete version. Tenant (customer) orders
-- and the store row are preserved; statuses archive only.
-- ------------------------------------------------------------
create or replace function public.delete_order_sync(
  p_order_code text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_found boolean := false;
begin
  if to_regclass('public.website_orders') is not null then
    update public.website_orders
       set status = 'archived'
     where display_id = p_order_code
     returning subdomain into v_slug;
    v_found := found;
  end if;
  if to_regclass('public.admin_orders') is not null then
    update public.admin_orders
       set status = 'archived'
     where order_code = p_order_code
     returning store_slug into v_slug;
    v_found := v_found or found;
  end if;
  if not v_found then
    return jsonb_build_object(
      'ok', false, 'error', 'not_found', 'order_code', p_order_code);
  end if;
  if v_slug is not null
     and to_regclass('public.tenant_stores') is not null then
    -- Archive the store; is_live column may not exist pre-migration.
    begin
      execute
        'update public.tenant_stores
            set status = ''archived'', is_live = false
          where subdomain = $1'
        using v_slug;
    exception when undefined_column then
      update public.tenant_stores
         set status = 'archived'
       where subdomain = v_slug;
    end;
  end if;
  return jsonb_build_object(
    'ok', true,
    'order_code', p_order_code,
    'store_slug', v_slug,
    'status', 'archived',
    'soft_archive', true);
end;
$$;

revoke all on function public.delete_order_sync(text)
  from public, anon, authenticated;
grant execute on function public.delete_order_sync(text)
  to service_role;

-- ------------------------------------------------------------
-- Verification (run manually after applying; not executed here)
-- ------------------------------------------------------------
-- select to_regclass('public.merchant_referrals');
-- select column_name from information_schema.columns
--  where table_name = 'tenant_stores'
--    and column_name = 'shipping_rates_json';
-- select indexname from pg_indexes
--  where indexname = 'website_orders_active_subdomain_unique_idx';
-- select public.restore_backup_snapshot(
--   '{"schemaVersion":"2.2","rawTables":{},
--     "partial_error":[{"table":"x"}]}'::jsonb, false);
--   -- expect partial_snapshot refusal
-- select proname from pg_proc
--  where proname in ('restore_backup_snapshot','delete_order_sync');
