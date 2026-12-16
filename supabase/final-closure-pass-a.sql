-- Sketch Order — Final closure Pass A (2026-12-16)
-- ============================================================
-- Delimited sections, one per pass section. Append new sections
-- BEFORE the final NOTIFY. Idempotent, additive, zero data loss:
-- no table/row is dropped or deleted anywhere in this file.
-- ============================================================

-- ============================================================
-- PASS A SECTION 2 BEGIN — DB-08 / BAK-1 / BAK-2 / MT-1 / MT-2
-- (backup persistence truth, restore RPC, multi-tab concurrency)
--
-- DB-08: restore_backup_snapshot REPLACED. The wave4 version
--   * pointed template_likes_stats at template_slug (real PK:
--     slug) and api_rate_limits at id (real PK: key), so those
--     tables silently skipped while returning ok:true;
--   * iterated jsonb_each(v_allow) in arbitrary order, so FK
--     children (tenant_orders, store_*, support_messages) could
--     land before their parents and abort mid-restore;
--   * inserted generated columns (tenant_stores.
--     owner_canonical_email, template_like_events identity id),
--     which Postgres rejects outright;
--   * used jsonb_populate_recordset, so a partial row (older
--     backup missing newer columns) nulled those columns on
--     update and overrode column defaults on insert;
--   * restored admin_session_version, resurrecting revoked
--     admin sessions (admin_credentials was already excluded).
-- This version: FK-safe table order, aligned conflict keys
-- (1:1 with RAW_CONFLICT_KEYS in src/lib/admin/backups.ts),
-- generated/identity columns excluded via information_schema,
-- per-row inserts carrying only the keys the row actually has
-- (defaults apply), ON CONFLICT updates coalesce-preserve
-- (a NULL in the snapshot never erases a live value), security
-- setting keys never restored, and ANY failure — unknown
-- table, missing table, missing conflict key, constraint or
-- FK violation — rolls the whole restore back and returns
-- {ok:false,...}. Partial success is never reported as ok.
-- Never deletes rows absent from the snapshot.
--
-- BAK-2 enabler: template_like_events and api_rate_limits were
-- unreadable by the admin client (revoke all, no policy), so
-- every backup was permanently partial and the presync /
-- pre-upgrade markers could never legitimately stamp. Grant
-- platform-admin-only SELECT so a complete backup is possible.
--
-- MT-2 enabler: tenant_stores.updated_at guaranteed + touched
-- on every update, so the portal's CAS (WHERE updated_at = the
-- value it loaded) has a server-maintained token.
-- ============================================================

-- ---------- BAK-2: admin-only read of backup-only tables ----------
do $$
begin
  if to_regclass('public.template_like_events') is not null then
    execute 'alter table public.template_like_events enable row level security';
    execute 'grant select on public.template_like_events to authenticated';
    execute 'drop policy if exists "admin read template_like_events"
               on public.template_like_events';
    execute $sql$
      create policy "admin read template_like_events"
        on public.template_like_events for select to authenticated
        using ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
    $sql$;
  end if;
  if to_regclass('public.api_rate_limits') is not null then
    execute 'alter table public.api_rate_limits enable row level security';
    execute 'grant select on public.api_rate_limits to authenticated';
    execute 'drop policy if exists "admin read api_rate_limits"
               on public.api_rate_limits';
    execute $sql$
      create policy "admin read api_rate_limits"
        on public.api_rate_limits for select to authenticated
        using ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
    $sql$;
  end if;
end $$;

-- ---------- MT-2: tenant_stores.updated_at CAS token ----------
do $$
begin
  if to_regclass('public.tenant_stores') is not null then
    execute 'alter table public.tenant_stores
               add column if not exists updated_at timestamptz
               not null default now()';
    execute $sql$
      create or replace function public.tenant_stores_touch_updated_at()
      returns trigger
      language plpgsql
      set search_path = public
      as $fn$
      begin
        new.updated_at := now();
        return new;
      end;
      $fn$
    $sql$;
    execute 'drop trigger if exists tenant_stores_touch_updated_at
               on public.tenant_stores';
    execute 'create trigger tenant_stores_touch_updated_at
               before update on public.tenant_stores
               for each row
               execute function public.tenant_stores_touch_updated_at()';
  end if;
end $$;

-- ---------- DB-08: restore_backup_snapshot (replaced) ----------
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
    "api_rate_limits": "key"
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

-- Verification (run manually after applying; not executed here):
-- select public.restore_backup_snapshot(
--   '{"schemaVersion":"2.2","rawTables":{},
--     "partial_error":[{"table":"x"}]}'::jsonb, false);
--   -- expect partial_snapshot refusal, ok:false
-- select public.restore_backup_snapshot(
--   '{"schemaVersion":"2.2","rawTables":{"nope":[{"id":1}]},
--     "partial_error":[]}'::jsonb, false);
--   -- expect unknown_table, ok:false, nothing applied
-- select public.restore_backup_snapshot(
--   '{"schemaVersion":"2.2",
--     "rawTables":{"admin_settings":[
--       {"key":"admin_session_version","value":{"version":0}}]},
--     "partial_error":[]}'::jsonb, false);
--   -- expect ok:true, skipped_security_keys=1, version untouched

-- ============================================================
-- PASS A SECTION 2 END
-- ============================================================

-- ============================================================
-- PASS A SECTION 1 BEGIN — DB-01..07, DB-12*, DB-14, TEL-2*
-- (money/PII closure; *DB-12/TEL-2 are code-only:
--  config/bundle-pricing.ts, api/_lib/server.ts dbErrorBody)
-- Dedupe-sensitive unique indexes are created only when
-- existing data already satisfies them; legacy duplicates
-- RAISE a NOTICE with the count and stay untouched (zero
-- data loss) while the API guards enforce new writes.
-- ============================================================

-- ------------------------------------------------------------
-- DB-01: sanitized public store reads.
-- Anon/authenticated lose base-table SELECT on tenant_stores
-- (raw store_config held costPrice, hidden products, stock,
-- SKU, merchant promoCodes, private payment details). Public
-- reads go through get_public_store_by_slug() / the redefined
-- public_tenant_stores view, both allowlist-sanitized below.
-- Owner/admin reads keep owner_tenant_stores (unchanged).
-- ------------------------------------------------------------

-- Core tables (create-if-missing only, schema.sql shapes) so the
-- view/RPC definitions below can never fail on a fresh DB. On the
-- live DB every one of these is a no-op.
create table if not exists public.tenant_stores (
  tenant_id uuid primary key default gen_random_uuid(),
  subdomain text not null unique,
  brand_name text not null default '',
  owner_name text not null default '',
  owner_phone text not null default '',
  owner_email text,
  plan_tier text not null default 'standard',
  status text not null default 'pending',
  template_id text not null default '',
  store_config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  sales_total numeric not null default 0,
  orders_count integer not null default 0,
  custom_domain text,
  vercel_status text
);
create table if not exists public.tenant_orders (
  id uuid primary key default gen_random_uuid(),
  display_id text,
  tenant_subdomain text not null,
  created_at timestamptz not null default now(),
  customer_name text not null default '',
  customer_phone text not null default '',
  customer_governorate text not null default '',
  customer_address text not null default '',
  items jsonb not null default '[]'::jsonb,
  total_amount numeric not null default 0,
  payment_method text not null default 'cash_on_delivery',
  status text not null default 'new',
  notes text
);
create table if not exists public.store_referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_slug text not null,
  referrer_owner_email text,
  referred_slug text not null unique,
  referred_owner_email text,
  referred_order_code text,
  coupon_code text not null default '',
  discount_pct numeric not null default 10,
  status text not null default 'pending',
  credited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.tenant_stores enable row level security;
alter table public.tenant_orders enable row level security;
alter table public.store_referrals enable row level security;

-- Columns the public view/RPC reference (additive top-ups so the
-- view creation cannot fail on a pre-wave DB).
do $$
begin
  if to_regclass('public.tenant_stores') is not null then
    execute $sql$
      alter table public.tenant_stores
        add column if not exists payment_settings_json jsonb default '{}'::jsonb;
      alter table public.tenant_stores
        add column if not exists shipping_rates_json jsonb;
      alter table public.tenant_stores
        add column if not exists is_live boolean not null default false;
      alter table public.tenant_stores
        add column if not exists approved_at timestamptz;
      alter table public.tenant_stores
        add column if not exists updated_at timestamptz not null default now();
    $sql$;
  end if;
end $$;

-- Payment settings: enabled methods only. A disabled method's
-- account/wallet number is private and never leaves the server.
-- '{}' stays '{}' so the store_config mirror fallback keeps working.
create or replace function public.sanitize_public_payment_settings(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_cod jsonb := coalesce(p -> 'cod', '{}'::jsonb);
  v_ip  jsonb := coalesce(p -> 'instapay', '{}'::jsonb);
  v_vc  jsonb := coalesce(p -> 'vodafoneCash', '{}'::jsonb);
  v_og  jsonb := coalesce(p -> 'onlineGateway', '{}'::jsonb);
begin
  if p is null or jsonb_typeof(p) <> 'object' or p = '{}'::jsonb then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'cod', case when coalesce(v_cod ->> 'enabled', 'true') <> 'false'
      then jsonb_strip_nulls(jsonb_build_object(
        'enabled', true,
        'extraFeeEgp', coalesce(v_cod -> 'extraFeeEgp', '0'::jsonb),
        'noteAr', v_cod -> 'noteAr'))
      else jsonb_build_object('enabled', false, 'extraFeeEgp', 0) end,
    'instapay', case when v_ip ->> 'enabled' = 'true'
      then jsonb_strip_nulls(jsonb_build_object(
        'enabled', true,
        'accountValue', coalesce(v_ip ->> 'accountValue', ''),
        'accountName', v_ip -> 'accountName',
        'paymentLink', v_ip -> 'paymentLink',
        'requireReceipt', coalesce(v_ip ->> 'requireReceipt', 'true') <> 'false',
        'discountPct', coalesce(v_ip -> 'discountPct', '0'::jsonb)))
      else jsonb_build_object(
        'enabled', false, 'accountValue', '',
        'requireReceipt', true, 'discountPct', 0) end,
    'vodafoneCash', case when v_vc ->> 'enabled' = 'true'
      then jsonb_build_object(
        'enabled', true,
        'walletNumber', coalesce(v_vc ->> 'walletNumber', ''),
        'requireReceipt', coalesce(v_vc ->> 'requireReceipt', 'true') <> 'false',
        'discountPct', coalesce(v_vc -> 'discountPct', '0'::jsonb))
      else jsonb_build_object(
        'enabled', false, 'walletNumber', '',
        'requireReceipt', true, 'discountPct', 0) end,
    'onlineGateway', case when v_og ->> 'enabled' = 'true'
      then jsonb_strip_nulls(jsonb_build_object(
        'enabled', true,
        'provider', coalesce(v_og ->> 'provider', 'paymob'),
        'checkoutUrl', v_og -> 'checkoutUrl',
        'publicKeyOrMerchantId', v_og -> 'publicKeyOrMerchantId',
        'acceptedCards', coalesce(v_og -> 'acceptedCards',
          '["visa","mastercard","meeza"]'::jsonb)))
      else jsonb_build_object(
        'enabled', false, 'provider', 'paymob',
        'acceptedCards', '["visa","mastercard","meeza"]'::jsonb) end
  );
end;
$$;
revoke all on function public.sanitize_public_payment_settings(jsonb) from public;
-- Pure jsonb transforms (no table access): view readers need
-- EXECUTE or selecting from public_tenant_stores fails 42501.
grant execute on function public.sanitize_public_payment_settings(jsonb)
  to anon, authenticated, service_role;

-- Merchant settings: shipping + newsletter promo are public by
-- design; promoCodes are NOT (codes/discounts are merchant-private,
-- server validates the typed code). A single placeholder entry
-- preserves the storefront's "show promo input" signal without
-- revealing any code. Legacy payments numbers only when enabled.
create or replace function public.sanitize_public_merchant_settings(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_pay jsonb := coalesce(p -> 'payments', '{}'::jsonb);
  v_news jsonb := p -> 'newsletterPromo';
  v_has_active_promo boolean := exists (
    select 1
      from jsonb_array_elements(
             case when jsonb_typeof(p -> 'promoCodes') = 'array'
                  then p -> 'promoCodes' else '[]'::jsonb end) c
     where c ->> 'active' = 'true'
  );
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return null;
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'shippingFeeDefault', p -> 'shippingFeeDefault',
    'shippingFees', p -> 'shippingFees',
    'freeShippingThreshold', p -> 'freeShippingThreshold',
    'newsletterPromo', case when v_news is null then null
      else jsonb_build_object(
        'enabled', coalesce(v_news ->> 'enabled', 'true') <> 'false',
        'code', coalesce(v_news ->> 'code', 'AHLAN10'),
        'percent', coalesce(v_news -> 'percent', '10'::jsonb)) end,
    'payments', case when p -> 'payments' is null then null
      else jsonb_strip_nulls(jsonb_build_object(
        'cod', coalesce(v_pay ->> 'cod', 'true') <> 'false',
        'instapay', v_pay ->> 'instapay' = 'true',
        'instapayNumber', case
          when v_pay ->> 'instapay' = 'true'
          then v_pay -> 'instapayNumber' end,
        'vodafoneCash', v_pay ->> 'vodafoneCash' = 'true',
        'vodafoneNumber', case
          when v_pay ->> 'vodafoneCash' = 'true'
          then v_pay -> 'vodafoneNumber' end)) end,
    'promoCodes', case when v_has_active_promo
      then '[{"code":"","discountPct":0,"active":true}]'::jsonb
      else '[]'::jsonb end
  ));
end;
$$;
revoke all on function public.sanitize_public_merchant_settings(jsonb) from public;
-- Pure jsonb transforms (no table access): view readers need
-- EXECUTE or selecting from public_tenant_stores fails 42501.
grant execute on function public.sanitize_public_merchant_settings(jsonb)
  to anon, authenticated, service_role;

-- One product: display allowlist only. Stripped: costPrice, sku,
-- stockQuantity, variantStock, colorVariants[].stock, visible
-- (hidden products are filtered out by the config sanitizer).
-- stockStatus stays (sold-out/low display); exact counts do not.
create or replace function public.sanitize_public_product(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p -> 'id',
    'name', p -> 'name',
    'price', p -> 'price',
    'originalPrice', p -> 'originalPrice',
    'category', p -> 'category',
    'description', p -> 'description',
    'tag', p -> 'tag',
    'imageUrl', p -> 'imageUrl',
    'sketchSvg', p -> 'sketchSvg',
    'badge', p -> 'badge',
    'sizes', p -> 'sizes',
    'colors', p -> 'colors',
    'rating', p -> 'rating',
    'reviewsCount', p -> 'reviewsCount',
    'soldCount', p -> 'soldCount',
    'features', p -> 'features',
    'gallery', p -> 'gallery',
    'colorVariants', case
      when jsonb_typeof(p -> 'colorVariants') = 'array' then (
        select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                 'id', v -> 'id',
                 'nameAr', v -> 'nameAr',
                 'hex', v -> 'hex',
                 'images', v -> 'images'))), '[]'::jsonb)
          from jsonb_array_elements(p -> 'colorVariants') v)
      end,
    'stockStatus', p -> 'stockStatus',
    'promoBadge', p -> 'promoBadge'
  ));
$$;
revoke all on function public.sanitize_public_product(jsonb) from public;
-- Pure jsonb transforms (no table access): view readers need
-- EXECUTE or selecting from public_tenant_stores fails 42501.
grant execute on function public.sanitize_public_product(jsonb)
  to anon, authenticated, service_role;

-- Whole store_config: top-level allowlist (rendering keys only),
-- products = visible + sanitized, merchant/payment settings via
-- the sanitizers above. Unknown/private keys never pass.
create or replace function public.sanitize_public_store_config(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_key text;
  v_out jsonb := '{}'::jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return '{}'::jsonb;
  end if;
  foreach v_key in array array[
    'storeName','tagline','niche','templateId','themeId','accentColor',
    'colorSchemeId','colorMode','fontFamily','sizeGuide','soundsEnabled',
    'storeLanguage','textHighlights','offerEndsAt','configUpdatedAt',
    'deletedProductIds','customDomain','currency','whatsappNumber',
    'governorate','sections','sectionOrder','categories','images',
    'planTier','layoutPreset','heroArchetype','designWorld',
    'layoutOverrides','motionEffects','buttonStyle'
  ] loop
    if p ? v_key then
      v_out := v_out || jsonb_build_object(v_key, p -> v_key);
    end if;
  end loop;
  v_out := v_out || jsonb_build_object(
    'products', coalesce((
      select jsonb_agg(public.sanitize_public_product(prod)
                       order by ord)
        from jsonb_array_elements(
               case when jsonb_typeof(p -> 'products') = 'array'
                    then p -> 'products' else '[]'::jsonb end)
             with ordinality as t(prod, ord)
       where coalesce(prod ->> 'visible', 'true') <> 'false'
    ), '[]'::jsonb),
    'merchantSettings',
      public.sanitize_public_merchant_settings(p -> 'merchantSettings'),
    'paymentSettings',
      public.sanitize_public_payment_settings(p -> 'paymentSettings'),
    'newsletterPromo', case
      when p -> 'newsletterPromo' is null then null
      else jsonb_build_object(
        'enabled', coalesce(p -> 'newsletterPromo' ->> 'enabled', 'true') <> 'false',
        'code', coalesce(p -> 'newsletterPromo' ->> 'code', 'AHLAN10'),
        'percent', coalesce(p -> 'newsletterPromo' -> 'percent', '10'::jsonb))
      end
  );
  return jsonb_strip_nulls(v_out);
end;
$$;
revoke all on function public.sanitize_public_store_config(jsonb) from public;
-- Pure jsonb transforms (no table access): view readers need
-- EXECUTE or selecting from public_tenant_stores fails 42501.
grant execute on function public.sanitize_public_store_config(jsonb)
  to anon, authenticated, service_role;

do $$
begin
  if to_regclass('public.tenant_stores') is not null then
    -- Redefined sanitized public view (list reads). Runs with the
    -- view owner's rights; the WHERE + sanitizers are the gate.
    execute $sql$
      drop view if exists public.public_tenant_stores;
      create view public.public_tenant_stores as
      select
        tenant_id, subdomain, brand_name, owner_name, plan_tier,
        status, template_id,
        public.sanitize_public_store_config(store_config) as store_config,
        created_at, sales_total, orders_count, custom_domain,
        vercel_status,
        public.sanitize_public_payment_settings(payment_settings_json)
          as payment_settings_json,
        shipping_rates_json, is_live, approved_at, updated_at
      from public.tenant_stores
      where status = 'active';
      revoke all on public.public_tenant_stores from public;
      grant select on public.public_tenant_stores
        to anon, authenticated, service_role;
    $sql$;

    -- DB-01 core: no base-table SELECT for anon/authenticated.
    -- Authenticated keeps INSERT/UPDATE/DELETE (portal upsert/
    -- delete of OWN store, RLS + guard trigger decide); owner
    -- reads go through owner_tenant_stores.
    execute 'revoke select on public.tenant_stores from anon, authenticated';
    execute 'revoke all on public.tenant_stores from anon';
    execute 'grant insert, update, delete on public.tenant_stores to authenticated';
    execute 'grant all on public.tenant_stores to postgres, service_role';
  end if;
end $$;

-- One active store by slug, sanitized (the storefront read).
create or replace function public.get_public_store_by_slug(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
begin
  if to_regclass('public.tenant_stores') is null then
    return null;
  end if;
  select to_jsonb(t) into v_row
    from (
      select
        tenant_id, subdomain, brand_name, owner_name, plan_tier,
        status, template_id,
        public.sanitize_public_store_config(store_config) as store_config,
        created_at, sales_total, orders_count, custom_domain,
        vercel_status,
        public.sanitize_public_payment_settings(payment_settings_json)
          as payment_settings_json,
        shipping_rates_json, is_live, approved_at, updated_at
      from public.tenant_stores
      where lower(btrim(subdomain)) = lower(btrim(coalesce(p_slug, '')))
        and status = 'active'
      limit 1
    ) t;
  return v_row;
end;
$$;
revoke all on function public.get_public_store_by_slug(text) from public;
grant execute on function public.get_public_store_by_slug(text)
  to anon, authenticated, service_role;

-- Slug availability without base SELECT: 'taken' when an
-- active/pending store holds it, else 'free'. Reveals nothing
-- beyond what the public storefront URL already reveals.
create or replace function public.get_store_slug_status(p_slug text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if to_regclass('public.tenant_stores') is null then
    return 'free';
  end if;
  return case when exists (
    select 1 from public.tenant_stores
     where lower(btrim(subdomain)) = lower(btrim(coalesce(p_slug, '')))
       and status in ('active', 'pending')
  ) then 'taken' else 'free' end;
end;
$$;
revoke all on function public.get_store_slug_status(text) from public;
grant execute on function public.get_store_slug_status(text)
  to anon, authenticated, service_role;

-- ------------------------------------------------------------
-- DB-02/06/04: tenant_orders idempotency + uniqueness.
-- display_id is server-minted; (tenant_subdomain, display_id)
-- unique, (tenant_subdomain, idempotency_key_hash) unique
-- partial, payment_receipt_url unique partial (single-claim).
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('public.tenant_orders') is not null then
    execute $sql$
      alter table public.tenant_orders
        add column if not exists idempotency_key_hash text;
      alter table public.tenant_orders
        add column if not exists stock_applied boolean not null default false;
      alter table public.tenant_orders
        add column if not exists stock_state text;
      alter table public.tenant_orders
        add column if not exists payment_receipt_url text;
      alter table public.tenant_orders
        add column if not exists payment_reference text;
      alter table public.tenant_orders
        add column if not exists shipping_fee numeric;
      alter table public.tenant_orders
        add column if not exists promo_code text;
      alter table public.tenant_orders
        add column if not exists discount_amount numeric;
      alter table public.tenant_orders
        add column if not exists subtotal_amount numeric;
      alter table public.tenant_orders
        add column if not exists cogs_total numeric;
      alter table public.tenant_orders
        add column if not exists net_profit numeric;
    $sql$;
  end if;
end $$;

do $$
declare
  v_dupes bigint;
begin
  if to_regclass('public.tenant_orders') is null then
    raise notice 'pass-a S1: tenant_orders missing, skipping DB-02/04/06 indexes';
    return;
  end if;

  select count(*) into v_dupes from (
    select 1 from public.tenant_orders
     where display_id is not null
     group by tenant_subdomain, display_id
    having count(*) > 1
  ) d;
  if v_dupes = 0 then
    execute 'create unique index if not exists tenant_orders_subdomain_display_unique_idx '
         || 'on public.tenant_orders (tenant_subdomain, display_id) '
         || 'where display_id is not null';
  else
    raise notice 'pass-a S1 DB-06: % duplicate (subdomain,display_id) groups exist — unique index NOT created, data untouched; resolve manually then re-run', v_dupes;
  end if;

  select count(*) into v_dupes from (
    select 1 from public.tenant_orders
     where idempotency_key_hash is not null
     group by tenant_subdomain, idempotency_key_hash
    having count(*) > 1
  ) d;
  if v_dupes = 0 then
    execute 'create unique index if not exists tenant_orders_idempotency_unique_idx '
         || 'on public.tenant_orders (tenant_subdomain, idempotency_key_hash) '
         || 'where idempotency_key_hash is not null';
  else
    raise notice 'pass-a S1 DB-02: % duplicate idempotency groups exist — unique index NOT created, data untouched', v_dupes;
  end if;

  select count(*) into v_dupes from (
    select 1 from public.tenant_orders
     where payment_receipt_url is not null
       and btrim(payment_receipt_url) <> ''
     group by payment_receipt_url
    having count(*) > 1
  ) d;
  if v_dupes = 0 then
    execute 'create unique index if not exists tenant_orders_receipt_unique_idx '
         || 'on public.tenant_orders (payment_receipt_url) '
         || 'where payment_receipt_url is not null and btrim(payment_receipt_url) <> ''''';
  else
    raise notice 'pass-a S1 DB-04: % duplicate receipt paths exist — single-claim index NOT created, data untouched; API claim check still guards new orders', v_dupes;
  end if;
end $$;

-- ------------------------------------------------------------
-- DB-05: atomic checkout. One transaction: lock store row,
-- re-check idempotency + receipt single-claim + CAS stamp,
-- deduct stock (next_config), bump counters, insert order.
-- A timeout can no longer double-deduct or phantom-restore:
-- the caller probes by idempotency hash on retry.
-- Service-role only.
-- ------------------------------------------------------------
create or replace function public.create_tenant_order_atomic(
  p_subdomain text,
  p_order jsonb,
  p_next_config jsonb,
  p_expected_orders_count integer,
  p_expected_config_stamp text,
  p_sales_delta numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store public.tenant_stores%rowtype;
  v_order public.tenant_orders%rowtype;
  v_existing public.tenant_orders%rowtype;
  v_hash text := nullif(btrim(coalesce(p_order ->> 'idempotency_key_hash', '')), '');
  v_receipt text := nullif(btrim(coalesce(p_order ->> 'payment_receipt_url', '')), '');
begin
  if p_subdomain is null or btrim(p_subdomain) = ''
     or p_order is null or jsonb_typeof(p_order) <> 'object'
     or p_next_config is null or jsonb_typeof(p_next_config) <> 'object' then
    raise exception 'create_tenant_order_atomic: invalid arguments'
      using errcode = '22023';
  end if;

  select * into v_store
    from public.tenant_stores
   where subdomain = p_subdomain
   for update;
  if not found or v_store.status <> 'active' then
    return jsonb_build_object('outcome', 'store_not_live');
  end if;

  if v_hash is not null then
    select * into v_existing
      from public.tenant_orders
     where tenant_subdomain = p_subdomain
       and idempotency_key_hash = v_hash
     limit 1;
    if found then
      return jsonb_build_object(
        'outcome', 'duplicate', 'order', to_jsonb(v_existing));
    end if;
  end if;

  if v_receipt is not null and exists (
    select 1 from public.tenant_orders
     where payment_receipt_url = v_receipt
  ) then
    return jsonb_build_object('outcome', 'receipt_claimed');
  end if;

  if coalesce(v_store.orders_count, 0) <> coalesce(p_expected_orders_count, -1)
     or coalesce(v_store.store_config ->> 'configUpdatedAt', '')
        <> coalesce(p_expected_config_stamp, '') then
    return jsonb_build_object('outcome', 'conflict');
  end if;

  v_order := jsonb_populate_record(null::public.tenant_orders, p_order);
  v_order.id := coalesce(v_order.id, gen_random_uuid());
  v_order.created_at := coalesce(v_order.created_at, now());
  v_order.tenant_subdomain := p_subdomain;
  v_order.stock_applied := true;
  v_order.stock_state := 'deducted';

  begin
    update public.tenant_stores
       set store_config = p_next_config,
           sales_total = greatest(0, coalesce(sales_total, 0)
                                     + coalesce(p_sales_delta, 0)),
           orders_count = coalesce(orders_count, 0) + 1,
           updated_at = now()
     where subdomain = p_subdomain;

    insert into public.tenant_orders values (v_order.*)
    returning * into v_order;
  exception when unique_violation then
    -- Subtransaction rollback undoes the stock deduction too.
    if v_hash is not null then
      select * into v_existing
        from public.tenant_orders
       where tenant_subdomain = p_subdomain
         and idempotency_key_hash = v_hash
       limit 1;
      if found then
        return jsonb_build_object(
          'outcome', 'duplicate', 'order', to_jsonb(v_existing));
      end if;
    end if;
    if v_receipt is not null and exists (
      select 1 from public.tenant_orders
       where payment_receipt_url = v_receipt
    ) then
      return jsonb_build_object('outcome', 'receipt_claimed');
    end if;
    return jsonb_build_object('outcome', 'display_collision');
  end;

  return jsonb_build_object('outcome', 'created', 'order', to_jsonb(v_order));
end;
$$;
revoke all on function public.create_tenant_order_atomic(
  text, jsonb, jsonb, integer, text, numeric) from public, anon, authenticated;
grant execute on function public.create_tenant_order_atomic(
  text, jsonb, jsonb, integer, text, numeric) to service_role;

-- ------------------------------------------------------------
-- DB-07: referral crediting gates. The approval trigger
-- credited ANY approved order (rejected -> credited, no
-- server_verified, no canonical-alias check) — Gmail-alias
-- self-referral farmed milestones. Kill the trigger; replace
-- credit_referral_for_order with the API's canonical gates
-- (api/_lib/referral.ts creditReferralForOrder). Crediting now
-- happens only through the service-role API / this gated RPC.
-- ------------------------------------------------------------
create or replace function public.canonical_email(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_email is null or btrim(p_email) = '' then null
    when split_part(lower(btrim(p_email)), '@', 2)
           in ('gmail.com', 'googlemail.com')
      then replace(split_part(split_part(lower(btrim(p_email)), '@', 1),
                              '+', 1), '.', '')
           || '@gmail.com'
    else lower(btrim(p_email))
  end;
$$;
revoke all on function public.canonical_email(text)
  from public, anon, authenticated;
grant execute on function public.canonical_email(text) to service_role;

do $$
begin
  if to_regclass('public.website_orders') is not null then
    execute $sql$
      alter table public.website_orders
        add column if not exists server_verified boolean not null default false;
      alter table public.website_orders
        add column if not exists referral_code text;
      alter table public.website_orders
        add column if not exists referrer_slug text;
      alter table public.website_orders
        add column if not exists promo_code text;
    $sql$;
    execute 'drop trigger if exists website_orders_credit_referral '
         || 'on public.website_orders';
  end if;
  if to_regclass('public.store_referrals') is not null then
    execute $sql$
      alter table public.store_referrals
        add column if not exists server_verified boolean not null default false;
      alter table public.store_referrals
        add column if not exists referrer_canonical_email text;
      alter table public.store_referrals
        add column if not exists referred_canonical_email text;
      update public.store_referrals
         set referrer_canonical_email =
               public.canonical_email(referrer_owner_email),
             referred_canonical_email =
               public.canonical_email(referred_owner_email)
       where referrer_canonical_email is null
          or referred_canonical_email is null;
    $sql$;
  end if;
end $$;

create or replace function public.credit_referral_for_order(p_order_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(btrim(coalesce(p_order_code, '')));
  v_order record;
  v_row public.store_referrals%rowtype;
  v_referrer_slug text;
  v_coupon text;
  v_referrer_email text;
  v_referred_canonical text;
  v_referrer_canonical text;
  v_verified boolean;
begin
  if to_regclass('public.website_orders') is null
     or to_regclass('public.store_referrals') is null then
    return jsonb_build_object('ok', true, 'credited', false);
  end if;

  select * into v_order
    from public.website_orders
   where display_id = v_code
   limit 1;
  if not found
     or v_order.status not in ('deployed_live', 'approved_building') then
    return jsonb_build_object('ok', true, 'credited', false);
  end if;

  v_coupon := upper(regexp_replace(
    btrim(coalesce(v_order.referral_code, v_order.promo_code, '')),
    '\s+', '', 'g'));
  v_referrer_slug := lower(btrim(coalesce(v_order.referrer_slug, '')));
  if v_referrer_slug = ''
     and v_coupon ~ '^[A-Z0-9]([A-Z0-9-]*[A-Z0-9])?SK$' then
    v_referrer_slug := lower(left(v_coupon, length(v_coupon) - 2));
  end if;
  if v_referrer_slug = ''
     or v_referrer_slug = lower(btrim(v_order.subdomain)) then
    return jsonb_build_object('ok', true, 'credited', false);
  end if;
  if v_coupon = '' then
    v_coupon := upper(v_referrer_slug) || 'SK';
  end if;

  select lower(btrim(s.owner_email)) into v_referrer_email
    from public.tenant_stores s
   where lower(btrim(s.subdomain)) = v_referrer_slug
   limit 1;

  -- Canonical-alias gate: Gmail dots/plus self-referral never credits.
  v_referred_canonical := public.canonical_email(v_order.customer_email);
  v_referrer_canonical := public.canonical_email(v_referrer_email);
  if v_referred_canonical is not null
     and v_referrer_canonical is not null
     and v_referred_canonical = v_referrer_canonical then
    return jsonb_build_object('ok', true, 'credited', false);
  end if;

  select * into v_row
    from public.store_referrals
   where referred_order_code = v_code
      or referred_slug = lower(btrim(v_order.subdomain))
   limit 1;
  if found and v_row.status = 'credited' then
    return jsonb_build_object(
      'ok', true, 'credited', false, 'referrer_slug', v_referrer_slug);
  end if;
  -- A rejected row is never flipped by approval alone.
  if found and v_row.status = 'rejected' then
    return jsonb_build_object('ok', true, 'credited', false);
  end if;

  -- Server-verified gate (mirrors the API): order stamp, or the
  -- tracking row's stamp together with the Google-verified flag.
  -- A client-claimed flag alone never credits.
  v_verified := coalesce(v_order.server_verified, false)
    or (found and coalesce(v_row.server_verified, false)
        and coalesce(v_order.is_google_verified, false));
  if not v_verified then
    return jsonb_build_object('ok', true, 'credited', false);
  end if;

  if found then
    update public.store_referrals
       set status = 'credited',
           credited_at = coalesce(credited_at, now()),
           referred_order_code = v_code
     where id = v_row.id
       and status = 'pending'
    returning * into v_row;
    return jsonb_build_object(
      'ok', true, 'credited', found,
      'referrer_slug', v_referrer_slug);
  end if;

  begin
    insert into public.store_referrals (
      referrer_slug, referrer_owner_email, referred_slug,
      referred_owner_email, referred_order_code, coupon_code,
      discount_pct, status, credited_at, server_verified,
      referrer_canonical_email, referred_canonical_email
    ) values (
      v_referrer_slug, v_referrer_email,
      lower(btrim(v_order.subdomain)),
      lower(btrim(v_order.customer_email)),
      v_code, v_coupon, 10, 'credited', now(), true,
      v_referrer_canonical, v_referred_canonical
    )
    on conflict (referred_slug) do nothing
    returning * into v_row;
  exception when others then
    return jsonb_build_object('ok', true, 'credited', false);
  end;
  return jsonb_build_object(
    'ok', true, 'credited', v_row.id is not null,
    'referrer_slug', v_referrer_slug);
end;
$$;
revoke all on function public.credit_referral_for_order(text)
  from public, anon, authenticated;
grant execute on function public.credit_referral_for_order(text)
  to service_role;

-- The trigger function itself is dead weight once the trigger is
-- dropped; revoke execute so nothing can re-arm it silently.
do $$
begin
  if exists (
    select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'website_orders_credit_referral'
  ) then
    execute 'revoke all on function public.website_orders_credit_referral() '
         || 'from public, anon, authenticated, service_role';
  end if;
end $$;

-- ------------------------------------------------------------
-- DB-14: admin promo CRUD. Wave 0 granted authenticated
-- INSERT/UPDATE/DELETE but no SELECT, so the admin UI list +
-- RETURNING reads died 42501. Grant SELECT; RLS (platform-admin
-- policy) still decides who sees rows — non-admin authenticated
-- and anon get nothing.
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('public.admin_promo_codes') is not null then
    execute $sql$
      alter table public.admin_promo_codes enable row level security;
      drop policy if exists "admin select admin_promo_codes"
        on public.admin_promo_codes;
      create policy "admin select admin_promo_codes"
        on public.admin_promo_codes for select to authenticated
        using (public.is_platform_admin());
      revoke all on public.admin_promo_codes from anon;
      grant select, insert, update, delete
        on public.admin_promo_codes to authenticated;
      grant all on public.admin_promo_codes to postgres, service_role;
    $sql$;
  end if;
end $$;

-- ============================================================
-- PASS A SECTION 1 END
-- ============================================================


notify pgrst, 'reload schema';
