-- =====================================================================
-- DUAL-COMMERCE HARDENING (2026-12-24) — consolidated STEP1-6.
-- NOT APPLIED by the integrator. Apply manually in Supabase SQL
-- editor AFTER wave0-security-lockdown.sql + final-closure-pass-a/b
-- (it redefines wave0_owns_store, the owner/public tenant-store
-- views, get_public_store_by_slug and the public sanitizers).
--
-- Additive + idempotent: ADD COLUMN/TABLE/INDEX IF NOT EXISTS,
-- CREATE OR REPLACE function/view, DROP POLICY/TRIGGER IF EXISTS
-- before recreate, guarded DO blocks for optional objects. No row
-- deletes. Backfills only fill NULLs. Safe to re-run.
--
-- Review decisions vs the /tmp fragments:
--  * Status matrix = integrator matrix (pending=new):
--    new->confirmed/shipped/cancelled,
--    confirmed->shipped/delivered/cancelled,
--    shipped->delivered/cancelled, delivered/cancelled terminal.
--    (STEP5-6 stepwise/reopen draft superseded everywhere.)
--  * STEP3-4 economy plan-cap trigger marked REVIEW was REMOVED:
--    store_config shape variance (non-array products/categories)
--    could raise inside merchant saves and block the portal;
--    checkout already sells only the first 40 visible economy
--    products and the portal enforces caps in UI. Revisit only
--    with shape-guarded tests against live config samples.
--  * payment_reference envelope backfill uses a safe-jsonb helper
--    (a malformed envelope can no longer abort the migration).
--  * Epoch bump trigger never double-bumps an explicit API epoch.
--  * newsletterPromo/AHLAN10 is opt-in only in both sanitizers
--    (an existing config object no longer defaults it ON).
--  * Public view/RPC expose store_epoch (cart scope) with sales/
--    orders counters stripped to 0; portal tenant_orders RLS is
--    epoch-scoped (admin still sees every epoch).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. Columns + indexes (STEP1-2 + STEP3-4, guarded per table).
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.tenant_stores') is not null then
    execute 'alter table public.tenant_stores
      add column if not exists store_epoch bigint not null default 1';
    execute 'update public.tenant_stores
      set store_epoch = 1 where store_epoch is null or store_epoch < 1';
  end if;
  if to_regclass('public.website_orders') is not null then
    execute $sql$
      alter table public.website_orders
        add column if not exists store_epoch bigint,
        add column if not exists idempotency_fingerprint text,
        add column if not exists admin_email_notified boolean not null default false,
        add column if not exists admin_notified_at timestamptz,
        add column if not exists admin_email_channel text,
        add column if not exists admin_email_error text,
        add column if not exists customer_email_notified boolean not null default false,
        add column if not exists customer_notified_at timestamptz,
        add column if not exists customer_email_channel text,
        add column if not exists customer_email_error text;
      create index if not exists website_orders_slug_epoch_idx
        on public.website_orders (subdomain, store_epoch);
      create index if not exists website_orders_fingerprint_idx
        on public.website_orders (idempotency_fingerprint)
        where idempotency_fingerprint is not null;
    $sql$;
  end if;
  if to_regclass('public.admin_orders') is not null then
    execute $sql$
      alter table public.admin_orders
        add column if not exists admin_email_notified boolean not null default false,
        add column if not exists admin_notified_at timestamptz,
        add column if not exists admin_email_channel text,
        add column if not exists admin_email_error text,
        add column if not exists customer_email_notified boolean not null default false,
        add column if not exists customer_notified_at timestamptz,
        add column if not exists customer_email_channel text,
        add column if not exists customer_email_error text;
    $sql$;
  end if;
  if to_regclass('public.tenant_orders') is not null then
    execute $sql$
      alter table public.tenant_orders
        add column if not exists store_epoch bigint,
        add column if not exists payment_status text,
        add column if not exists idempotency_fingerprint text,
        add column if not exists last_transition_token text;
      create index if not exists tenant_orders_slug_epoch_idx
        on public.tenant_orders (tenant_subdomain, store_epoch, created_at desc);
    $sql$;
    -- payment_status vocabulary check, added once (existing rows
    -- outside the vocabulary keep the constraint unvalidated
    -- rather than aborting the whole migration).
    if not exists (select 1 from pg_constraint
                    where conname = 'tenant_orders_payment_status_check') then
      execute $sql$
        alter table public.tenant_orders
          add constraint tenant_orders_payment_status_check
          check (payment_status is null or payment_status in
            ('cod','pending_verification','awaiting_receipt'))
          not valid;
      $sql$;
      begin
        execute 'alter table public.tenant_orders
          validate constraint tenant_orders_payment_status_check';
      exception when others then
        raise notice 'dual-0: payment_status check left NOT VALID (legacy rows outside vocabulary)';
      end;
    end if;
  end if;
  if to_regclass('public.promo_coupon_payouts') is not null then
    execute $sql$
      alter table public.promo_coupon_payouts
        add column if not exists idempotency_key text;
      create unique index if not exists promo_coupon_payouts_idempotency_uidx
        on public.promo_coupon_payouts (idempotency_key)
        where idempotency_key is not null;
    $sql$;
  end if;
  if to_regclass('public.store_referrals') is not null then
    execute $sql$
      alter table public.store_referrals
        add column if not exists referrer_phone text,
        add column if not exists referred_phone text;
    $sql$;
    if not exists (select 1 from pg_constraint
                    where conname = 'store_referrals_no_self_phone_check') then
      execute $sql$
        alter table public.store_referrals
          add constraint store_referrals_no_self_phone_check
          check (referrer_phone is null or referred_phone is null
                 or referrer_phone <> referred_phone)
          not valid;
      $sql$;
      begin
        execute 'alter table public.store_referrals
          validate constraint store_referrals_no_self_phone_check';
      exception when others then
        raise notice 'dual-0: self-referral check left NOT VALID (existing self rows)';
      end;
    end if;
  end if;
end $$;

-- Safe jsonb parse for envelope backfills (never raises).
create or replace function public.dual_safe_jsonb(p text)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p is null or btrim(p) = '' then return null; end if;
  return p::jsonb;
exception when others then
  return null;
end $$;
revoke all on function public.dual_safe_jsonb(text)
  from public, anon, authenticated;
grant execute on function public.dual_safe_jsonb(text) to service_role;

-- Backfills (NULLs only): tenant order epoch from the store's
-- CURRENT epoch, payment status / fingerprint from the envelope.
-- NOTE: orders placed under a previous owner BEFORE this file is
-- applied cannot be distinguished and inherit the current epoch;
-- slug-reuse isolation is exact from apply time onward.
do $$
begin
  if to_regclass('public.tenant_orders') is not null
     and to_regclass('public.tenant_stores') is not null then
    execute $sql$
      update public.tenant_orders t
         set store_epoch = coalesce(s.store_epoch, 1)
        from public.tenant_stores s
       where s.subdomain = t.tenant_subdomain and t.store_epoch is null;
    $sql$;
  end if;
  if to_regclass('public.tenant_orders') is not null then
    execute $sql$
      update public.tenant_orders
      set payment_status = coalesce(
            payment_status,
            nullif(public.dual_safe_jsonb(payment_reference) ->> 'paymentStatus', ''),
            case
              when payment_method in ('instapay','vodafone_cash')
                then case when payment_receipt_url is not null
                          then 'pending_verification' else 'awaiting_receipt' end
              when payment_method = 'card' then 'pending_verification'
              else 'cod'
            end),
          idempotency_fingerprint = coalesce(
            idempotency_fingerprint,
            nullif(public.dual_safe_jsonb(payment_reference) ->> 'idemFp', ''))
      where payment_status is null or idempotency_fingerprint is null;
    $sql$;
  end if;
end $$;

-- Epoch triggers: stamp new tenant orders with the store's current
-- epoch; bump the epoch on owner change ONLY when the writer did
-- not already set a new epoch explicitly (API approve/revive does).
do $$
begin
  if to_regclass('public.tenant_orders') is not null
     and to_regclass('public.tenant_stores') is not null then
    execute $sql$
      create or replace function public.stamp_tenant_order_epoch()
      returns trigger language plpgsql security definer
      set search_path = public as $fn$
      begin
        if new.store_epoch is null then
          select coalesce(store_epoch, 1) into new.store_epoch
            from public.tenant_stores where subdomain = new.tenant_subdomain;
          new.store_epoch := coalesce(new.store_epoch, 1);
        end if;
        return new;
      end $fn$;
      drop trigger if exists tenant_orders_stamp_epoch on public.tenant_orders;
      create trigger tenant_orders_stamp_epoch
        before insert on public.tenant_orders
        for each row execute function public.stamp_tenant_order_epoch();
      revoke all on function public.stamp_tenant_order_epoch()
        from public, anon, authenticated;
    $sql$;
  end if;
  if to_regclass('public.tenant_stores') is not null then
    execute $sql$
      create or replace function public.bump_store_epoch_on_owner_change()
      returns trigger language plpgsql set search_path = public as $fn$
      begin
        if new.owner_email is distinct from old.owner_email
           and old.owner_email is not null and old.owner_email <> ''
           and new.store_epoch is not distinct from old.store_epoch then
          new.store_epoch := coalesce(old.store_epoch, 1) + 1;
        end if;
        return new;
      end $fn$;
      drop trigger if exists trg_bump_store_epoch on public.tenant_stores;
      create trigger trg_bump_store_epoch
        before update of owner_email on public.tenant_stores
        for each row execute function public.bump_store_epoch_on_owner_change();
      revoke all on function public.bump_store_epoch_on_owner_change()
        from public, anon, authenticated;
    $sql$;
  end if;
end $$;

-- Merchant-settings sanitizer: pass-a body with AHLAN10 opt-in fix.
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
        'enabled', (v_news ->> 'enabled') = 'true',
        'code', case when (v_news ->> 'enabled') = 'true'
                     then coalesce(v_news ->> 'code', 'AHLAN10') end,
        'percent', case when (v_news ->> 'enabled') = 'true'
                        then coalesce(v_news -> 'percent', '10'::jsonb) end)
      end,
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
grant execute on function public.sanitize_public_merchant_settings(jsonb)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 1. Portal canonical email: RLS agrees with the portal gate.
--    Gmail dots/+tag + googlemail collapse (canonical_email);
--    other domains trim+lower only. wave0_owns_store drives
--    tenant_orders + merchant-os (inventory_logs) policies, so
--    redefining it canonical fixes orders/log reads for an alias
--    owner; tenant_stores policies + owner view follow.
--    NOTE: wave0_guard_tenant_stores INSERT still compares the raw
--    spelling — a brand-new store inserted with an alias spelling
--    of the JWT email is still guard-rejected (existing-store
--    updates are unaffected: the guard only requires owner_email
--    unchanged). Integrator may canonicalize that one comparison.
-- ---------------------------------------------------------------------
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
  if to_regprocedure('public.wave0_jwt_email()') is null
     or to_regclass('public.tenant_stores') is null then
    raise notice 'dual-1: wave0 helpers/tenant_stores missing, skipping canonical RLS';
    return;
  end if;

  -- Boolean-only helper for policies (canonical_email itself stays
  -- service-role-only; this reveals nothing but the caller's match).
  execute $sql$
    create or replace function public.dual_jwt_matches_owner(p_owner_email text)
    returns boolean
    language sql
    stable
    security definer
    set search_path = public
    as $fn$
      select public.wave0_jwt_email() <> ''
         and public.canonical_email(p_owner_email) is not null
         and public.canonical_email(p_owner_email)
             = public.canonical_email(public.wave0_jwt_email());
    $fn$;
    revoke all on function public.dual_jwt_matches_owner(text) from public, anon;
    grant execute on function public.dual_jwt_matches_owner(text)
      to authenticated, service_role;
  $sql$;

  execute $sql$
    create or replace function public.wave0_owns_store(p_store_slug text)
    returns boolean
    language plpgsql
    stable
    security definer
    set search_path = public
    as $fn$
    begin
      if public.wave0_jwt_email() = '' then
        return false;
      end if;
      return exists (
        select 1 from public.tenant_stores s
         where s.subdomain = p_store_slug
           and public.canonical_email(s.owner_email) is not null
           and public.canonical_email(s.owner_email)
               = public.canonical_email(public.wave0_jwt_email())
      );
    exception when others then
      return false;
    end;
    $fn$;
    revoke all on function public.wave0_owns_store(text) from public, anon;
    grant execute on function public.wave0_owns_store(text)
      to authenticated, service_role;
  $sql$;

  -- Owner view (portal store list) canonical.
  execute $sql$
    create or replace view public.owner_tenant_stores as
    select *
    from public.tenant_stores
    where public.is_platform_admin()
       or public.dual_jwt_matches_owner(owner_email);
    revoke all on public.owner_tenant_stores from public, anon;
    grant select on public.owner_tenant_stores to authenticated, service_role;
  $sql$;

  -- tenant_stores owner policies canonical (names from wave0 §4).
  execute $sql$
    drop policy if exists "owner or admin can read tenant stores" on public.tenant_stores;
    create policy "owner or admin can read tenant stores"
      on public.tenant_stores for select to authenticated
      using (
        public.is_platform_admin()
        or public.dual_jwt_matches_owner(owner_email)
      );
    drop policy if exists "owner read own tenant_stores" on public.tenant_stores;
    create policy "owner read own tenant_stores"
      on public.tenant_stores for select to authenticated
      using (public.dual_jwt_matches_owner(owner_email));
    drop policy if exists "owner or admin can insert tenant stores" on public.tenant_stores;
    create policy "owner or admin can insert tenant stores"
      on public.tenant_stores for insert to authenticated
      with check (
        public.is_platform_admin()
        or public.dual_jwt_matches_owner(owner_email)
      );
    drop policy if exists "owner or admin can update tenant stores" on public.tenant_stores;
    create policy "owner or admin can update tenant stores"
      on public.tenant_stores for update to authenticated
      using (
        public.is_platform_admin()
        or public.dual_jwt_matches_owner(owner_email)
      )
      with check (
        public.is_platform_admin()
        or public.dual_jwt_matches_owner(owner_email)
      );
  $sql$;
end $$;

-- ---------------------------------------------------------------------
-- 2. Strict order-status matrix on EVERY write path (integrator
--    matrix, 2026-12-24 — supersedes the STEP5-6 stepwise draft).
--    'new' is the stored spelling of pending:
--      pending(new) -> confirmed | shipped | cancelled
--      confirmed    -> shipped | delivered | cancelled
--      shipped      -> delivered | cancelled
--      delivered    -> terminal
--      cancelled    -> terminal (no reopen; a new order is created)
--    Same-status = idempotent no-op. Enforced by BEFORE UPDATE
--    trigger so the transition RPC, the API CAS fallback and any
--    direct owner update all obey it (pass-b's stricter direct-
--    writer guard still applies on top for non-privileged writers).
--    Data-repair escape: postgres session only, explicit GUC:
--      set local app.order_status_override = 'on';
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.tenant_orders') is null then
    raise notice 'dual-2: tenant_orders missing, skipping status matrix';
    return;
  end if;
  execute $sql$
    create or replace function public.dual_guard_order_status()
    returns trigger
    language plpgsql
    set search_path = public
    as $fn$
    declare
      v_from text := lower(btrim(coalesce(old.status, '')));
      v_to   text := lower(btrim(coalesce(new.status, '')));
      v_allowed boolean;
    begin
      if v_from = 'pending' then v_from := 'new'; end if;
      if v_from = v_to then
        return new;
      end if;
      if current_user::text = 'postgres'
         and coalesce(current_setting('app.order_status_override', true), '') = 'on' then
        return new;
      end if;
      v_allowed := case v_from
        when 'new'       then v_to in ('confirmed', 'shipped', 'cancelled')
        when 'confirmed' then v_to in ('shipped', 'delivered', 'cancelled')
        when 'shipped'   then v_to in ('delivered', 'cancelled')
        when 'delivered' then false
        when 'cancelled' then false
        else false
      end;
      if not v_allowed then
        raise exception 'order status transition % -> % is not allowed', v_from, v_to
          using errcode = '23514',
                hint = 'dual-commerce matrix: pending->confirmed/shipped/cancelled, confirmed->shipped/delivered/cancelled, shipped->delivered/cancelled, delivered/cancelled terminal';
      end if;
      return new;
    end;
    $fn$;
    revoke all on function public.dual_guard_order_status()
      from public, anon, authenticated;
    drop trigger if exists dual_guard_order_status on public.tenant_orders;
    create trigger dual_guard_order_status
      before update of status on public.tenant_orders
      for each row execute function public.dual_guard_order_status();
    -- Retire the STEP5-6 draft trigger if a fragment was ever applied.
    drop trigger if exists step56_guard_order_status on public.tenant_orders;
  $sql$;
end $$;

-- ---------------------------------------------------------------------
-- 3. Owner new-order email log + retry trace.
--    One row per (store, order, kind): queued -> sent | failed,
--    attempts + last_error_code + next_retry_at (exponential
--    backoff via the claim function). Owner reads own trace (RLS
--    via wave0_owns_store); only service_role writes/claims.
--    WIRING STILL NEEDED (sender outside this batch): store-checkout
--    must insert/claim a row before sendNotificationEmail and mark
--    sent/failed after; a retry runner (cron) calls
--    claim_owner_email_retries + resends. Portal already renders
--    failed/queued chips from this table when present.
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.tenant_stores') is null then
    raise notice 'dual-3: tenant_stores missing, skipping email log';
    return;
  end if;
  execute $sql$
    create table if not exists public.owner_email_notifications (
      id uuid primary key default gen_random_uuid(),
      store_subdomain text not null
        references public.tenant_stores (subdomain) on delete cascade,
      tenant_order_id uuid,
      order_display_id text not null,
      kind text not null default 'new_order'
        check (kind in ('new_order')),
      recipient_canonical_email text,
      status text not null default 'queued'
        check (status in ('queued', 'sent', 'failed')),
      attempts integer not null default 0 check (attempts >= 0),
      provider text,
      last_error_code text,
      next_retry_at timestamptz,
      sent_at timestamptz,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      unique (store_subdomain, order_display_id, kind)
    );
    create index if not exists owner_email_notifications_retry_idx
      on public.owner_email_notifications (status, next_retry_at)
      where status in ('queued', 'failed');
    create index if not exists owner_email_notifications_store_idx
      on public.owner_email_notifications (store_subdomain, updated_at desc);
    alter table public.owner_email_notifications enable row level security;
    drop policy if exists "owner or admin read email trace"
      on public.owner_email_notifications;
    create policy "owner or admin read email trace"
      on public.owner_email_notifications for select to authenticated
      using (
        public.is_platform_admin()
        or public.wave0_owns_store(owner_email_notifications.store_subdomain)
      );
    revoke all on public.owner_email_notifications from public, anon;
    revoke all on public.owner_email_notifications from authenticated;
    grant select on public.owner_email_notifications to authenticated;
    grant all on public.owner_email_notifications to postgres, service_role;
  $sql$;

  -- Claim due retries: increments attempts, pushes next_retry_at
  -- out exponentially (2^attempts minutes, cap 6h), returns rows
  -- to resend. SKIP LOCKED so overlapping runners never double-send
  -- the same claim; the sender then marks sent/failed.
  execute $sql$
    create or replace function public.claim_owner_email_retries(p_limit integer default 20)
    returns setof public.owner_email_notifications
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    begin
      return query
      update public.owner_email_notifications n
         set attempts = n.attempts + 1,
             status = 'queued',
             next_retry_at = now() + make_interval(
               mins => least(360, power(2, least(n.attempts + 1, 9))::integer)),
             updated_at = now()
       where n.id in (
         select id from public.owner_email_notifications
          where status in ('queued', 'failed')
            and attempts < 8
            and (next_retry_at is null or next_retry_at <= now())
          order by coalesce(next_retry_at, created_at)
          limit greatest(1, least(coalesce(p_limit, 20), 100))
          for update skip locked
       )
      returning n.*;
    end;
    $fn$;
    revoke all on function public.claim_owner_email_retries(integer)
      from public, anon, authenticated;
    grant execute on function public.claim_owner_email_retries(integer)
      to service_role;
  $sql$;
end $$;

-- ---------------------------------------------------------------------
-- 4. Server inventory log readable by the owner (portal merge).
--    Creates inventory_logs if merchant-os-schema.sql was never
--    applied (same shape + wave0 stock columns); if it exists,
--    only re-asserts owner-read RLS (canonical via §1) + grants.
--    Writes stay service-role / security-definer RPC only.
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.tenant_stores') is null then
    raise notice 'dual-4: tenant_stores missing, skipping inventory log';
    return;
  end if;
  execute $sql$
    create table if not exists public.inventory_logs (
      id uuid primary key default gen_random_uuid(),
      store_subdomain text not null
        references public.tenant_stores (subdomain) on delete cascade,
      product_key text not null,
      variant_key text not null default '',
      delta integer not null,
      balance_after integer,
      reason text not null
        check (reason in ('order_deduct', 'order_restore', 'manual_adjust')),
      order_display_id text,
      tenant_order_id uuid,
      stock_state text,
      stock_version integer,
      created_at timestamptz not null default now()
    );
    alter table public.inventory_logs
      add column if not exists tenant_order_id uuid;
    alter table public.inventory_logs
      add column if not exists stock_state text;
    alter table public.inventory_logs
      add column if not exists stock_version integer;
    create index if not exists inventory_logs_store_idx
      on public.inventory_logs (store_subdomain, created_at desc);
    alter table public.inventory_logs enable row level security;
    drop policy if exists "owner or admin merchant os" on public.inventory_logs;
    create policy "owner or admin merchant os"
      on public.inventory_logs for select to authenticated
      using (
        public.is_platform_admin()
        or public.wave0_owns_store(inventory_logs.store_subdomain)
      );
    revoke all on public.inventory_logs from public, anon;
    revoke all on public.inventory_logs from authenticated;
    grant select on public.inventory_logs to authenticated;
    grant all on public.inventory_logs to postgres, service_role;
  $sql$;
end $$;

-- ---------------------------------------------------------------------
-- 5. Public store: counters stripped, logoFrame + variant
--    availability allowlisted.
--    - sales_total / orders_count: business counters, owner-only.
--      Returned as 0 (shape kept: existing client selects name
--      both columns; dropping them would 400 the storefront read
--      until every select is updated).
--    - logoFrameStyle: validated auto|soft|circle (was missing
--      from the allowlist, so the public store lost the owner's
--      chosen frame).
--    - variants: colorVariants[].available + variantAvailability
--      booleans derived from tracked stock WITHOUT exact counts
--      (stock/variantStock numbers stay stripped).
--    Bodies = final-closure-pass-a sanitizers + the above only.
-- ---------------------------------------------------------------------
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
                 'images', v -> 'images',
                 -- availability boolean only, never the count
                 'available', case
                   when jsonb_typeof(v -> 'stock') = 'number'
                   then to_jsonb((v ->> 'stock')::numeric > 0)
                   end))), '[]'::jsonb)
          from jsonb_array_elements(p -> 'colorVariants') v)
      end,
    'variantAvailability', case
      when jsonb_typeof(p -> 'variantStock') = 'object' then (
        select coalesce(jsonb_object_agg(kv.key,
                 to_jsonb(jsonb_typeof(kv.value) = 'number'
                          and (kv.value)::text::numeric > 0)),
               '{}'::jsonb)
          from jsonb_each(p -> 'variantStock') kv)
      end,
    'stockStatus', p -> 'stockStatus',
    'promoBadge', p -> 'promoBadge'
  ));
$$;
revoke all on function public.sanitize_public_product(jsonb) from public;
grant execute on function public.sanitize_public_product(jsonb)
  to anon, authenticated, service_role;

do $$
begin
  if to_regprocedure('public.sanitize_public_merchant_settings(jsonb)') is null
     or to_regprocedure('public.sanitize_public_payment_settings(jsonb)') is null then
    raise notice 'dual-5: pass-a sanitizers missing, skipping config/view/RPC';
    return;
  end if;

  execute $sql$
    create or replace function public.sanitize_public_store_config(p jsonb)
    returns jsonb
    language plpgsql
    immutable
    set search_path = ''
    as $fn$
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
        'layoutOverrides','motionEffects','buttonStyle',
        'announcementText','locationText','workingHours','contactEmail',
        'brandNiche','brandSubStyle','nicheBrief','customNicheLabel'
      ] loop
        if p ? v_key then
          v_out := v_out || jsonb_build_object(v_key, p -> v_key);
        end if;
      end loop;
      -- logoFrameStyle: enum-validated (config/logo-frame.ts).
      if p ->> 'logoFrameStyle' in ('auto', 'soft', 'circle') then
        v_out := v_out || jsonb_build_object(
          'logoFrameStyle', p -> 'logoFrameStyle');
      end if;
      -- Object-only rendering carry-overs (crafted non-objects dropped).
      foreach v_key in array array[
        'copyOverrides','imageOverrides','socialLinks',
        'variantDecision','customNiche','brandPreviewPlan'
      ] loop
        if jsonb_typeof(p -> v_key) = 'object' then
          v_out := v_out || jsonb_build_object(v_key, p -> v_key);
        end if;
      end loop;
      if jsonb_typeof(p -> 'customMediaImages') = 'array' then
        v_out := v_out || jsonb_build_object(
          'customMediaImages', p -> 'customMediaImages');
      end if;
      -- Boolean-only variant/logo toggles.
      foreach v_key in array array[
        'variantsOverride','variantsEnabled','showStoreNameWithLogo'
      ] loop
        if jsonb_typeof(p -> v_key) = 'boolean' then
          v_out := v_out || jsonb_build_object(v_key, p -> v_key);
        end if;
      end loop;
      -- STEP1-2 customize-buy contract (22 fields + logoUrl bridge):
      -- canvasCleared is boolean-true only; background enums validated;
      -- logoUrl mirrors images.logo (either spelling wins, https/raster
      -- data:/relative only, capped) so the bought store's logo and
      -- cleared-canvas state reach anonymous live shoppers.
      if (p -> 'canvasCleared') = 'true'::jsonb then
        v_out := v_out || jsonb_build_object('canvasCleared', 'true'::jsonb);
      end if;
      if p ->> 'backgroundStyle' in ('world', 'glow', 'texture', 'plain') then
        v_out := v_out || jsonb_build_object(
          'backgroundStyle', p -> 'backgroundStyle');
      end if;
      if p ->> 'backgroundIntensity' in ('soft', 'medium', 'bold') then
        v_out := v_out || jsonb_build_object(
          'backgroundIntensity', p -> 'backgroundIntensity');
      end if;
      declare
        v_slot text := nullif(p -> 'images' ->> 'logo', '');
        v_flat text := nullif(p ->> 'logoUrl', '');
        v_logo text;
      begin
        -- images.logo wins when persistable; an unpersistable slot
        -- (blob:/javascript:/oversized) falls back to a valid flat
        -- logoUrl instead of shadowing it (TS contract parity).
        v_logo := case
          when v_slot is not null and length(v_slot) <= 393216 and (
            v_slot like 'https://%'
            or v_slot ~ '^data:image/(png|jpe?g|webp|avif|gif);base64,'
            or (v_slot not like '//%' and v_slot !~ '^[a-zA-Z][a-zA-Z0-9+.-]*:')
          ) then v_slot
          when v_flat is not null and length(v_flat) <= 393216 and (
            v_flat like 'https://%'
            or v_flat ~ '^data:image/(png|jpe?g|webp|avif|gif);base64,'
            or (v_flat not like '//%' and v_flat !~ '^[a-zA-Z][a-zA-Z0-9+.-]*:')
          ) then v_flat
        end;
        if v_logo is not null then
          v_out := v_out || jsonb_build_object('logoUrl', v_logo);
          v_out := v_out || jsonb_build_object('images',
            (case when jsonb_typeof(v_out -> 'images') = 'object'
                  then v_out -> 'images' else '{}'::jsonb end)
            || jsonb_build_object('logo', v_logo));
        elsif v_out ? 'images' then
          -- Neither spelling persistable: strip the slot too, so a
          -- crafted javascript:/blob: logo never reaches shoppers
          -- through the verbatim 'images' allowlist copy.
          v_out := case
            when jsonb_typeof(v_out -> 'images') = 'object'
              then v_out || jsonb_build_object(
                     'images', (v_out -> 'images') - 'logo')
            else v_out - 'images'
          end;
        end if;
      end;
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
            -- AHLAN10 is opt-in ONLY: a merchantSettings/config
            -- object that merely exists must never enable it.
            'enabled', (p -> 'newsletterPromo' ->> 'enabled') = 'true',
            'code', case when (p -> 'newsletterPromo' ->> 'enabled') = 'true'
                         then coalesce(p -> 'newsletterPromo' ->> 'code', 'AHLAN10') end,
            'percent', case when (p -> 'newsletterPromo' ->> 'enabled') = 'true'
                            then coalesce(p -> 'newsletterPromo' -> 'percent', '10'::jsonb) end)
          end
      );
      return jsonb_strip_nulls(v_out);
    end;
    $fn$;
    revoke all on function public.sanitize_public_store_config(jsonb) from public;
    grant execute on function public.sanitize_public_store_config(jsonb)
      to anon, authenticated, service_role;
  $sql$;

  if to_regclass('public.tenant_stores') is null then
    raise notice 'dual-5: tenant_stores missing, skipping public view/RPC';
    return;
  end if;

  execute $sql$
    drop view if exists public.public_tenant_stores;
    create view public.public_tenant_stores as
    select
      tenant_id, subdomain, brand_name, owner_name, plan_tier,
      status, template_id,
      public.sanitize_public_store_config(store_config) as store_config,
      created_at,
      0::numeric as sales_total,   -- stripped: owner-only counter
      0::integer as orders_count,  -- stripped: owner-only counter
      custom_domain,
      vercel_status,
      public.sanitize_public_payment_settings(payment_settings_json)
        as payment_settings_json,
      shipping_rates_json, is_live, approved_at, updated_at,
      coalesce(store_epoch, 1) as store_epoch
    from public.tenant_stores
    where status = 'active';
    revoke all on public.public_tenant_stores from public;
    grant select on public.public_tenant_stores
      to anon, authenticated, service_role;
  $sql$;

  execute $sql$
    create or replace function public.get_public_store_by_slug(p_slug text)
    returns jsonb
    language plpgsql
    stable
    security definer
    set search_path = ''
    as $fn$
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
            created_at,
            0::numeric as sales_total,
            0::integer as orders_count,
            custom_domain,
            vercel_status,
            public.sanitize_public_payment_settings(payment_settings_json)
              as payment_settings_json,
            shipping_rates_json, is_live, approved_at, updated_at,
            coalesce(store_epoch, 1) as store_epoch
          from public.tenant_stores
          where lower(btrim(subdomain)) = lower(btrim(coalesce(p_slug, '')))
            and status = 'active'
          limit 1
        ) t;
      return v_row;
    end;
    $fn$;
    revoke all on function public.get_public_store_by_slug(text) from public;
    grant execute on function public.get_public_store_by_slug(text)
      to anon, authenticated, service_role;
  $sql$;
end $$;

-- ---------------------------------------------------------------------
-- 6. Reserved slug + <=50 guard for NEW/renamed store slugs.
--    Mirrors api/_lib/order-validation.ts RESERVED_SLUGS +
--    MAX_NEW_SLUG_LENGTH (keep in sync). Existing rows are
--    grandfathered: the trigger fires only on INSERT or when
--    subdomain actually changes, so a legacy >50/reserved slug
--    keeps working and stays editable.
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.tenant_stores') is null then
    raise notice 'dual-6: tenant_stores missing, skipping slug guard';
    return;
  end if;
  execute $sql$
    create or replace function public.dual_guard_store_slug()
    returns trigger
    language plpgsql
    set search_path = public
    as $fn$
    declare
      v_slug text := lower(btrim(coalesce(new.subdomain, '')));
    begin
      if tg_op = 'UPDATE'
         and lower(btrim(coalesce(old.subdomain, ''))) = v_slug then
        return new; -- unchanged slug: grandfathered
      end if;
      if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
         or length(v_slug) < 3
         or length(v_slug) > 50 then
        raise exception 'store slug must be 3-50 chars of [a-z0-9-]'
          using errcode = '23514';
      end if;
      if v_slug = any (array[
        'admin','admin-vault','secret-admin','studio','templates',
        'template','store','stores','portal','partner','demo',
        'favorites','favourites','track','terms','privacy',
        'shipping','returns','api','login','logout','register',
        'signup','auth','callback','oauth','account','profile',
        'settings','dashboard','my-sites','mysites','my-stores',
        'mystores','checkout','cart','order','orders','support',
        'help','contact','about','pricing','faq','blog','news',
        'search','category','categories','product','products',
        'wishlist','www','sketchorder','sketch-order','home','index',
        'sitemap','robots','security','health','cron','webhook',
        'webhooks','static','assets','public','uploads','media',
        'images','files','google','supabase','vercel','merchant',
        'merchants','seller','sellers','client','clients','customer',
        'customers','tenant','tenants','affiliate','affiliates',
        'referral','referrals','coupon','coupons','promo',
        'marketplace','gallery','preview','test','null','undefined',
        'true','false','ar','en'
      ]) then
        raise exception 'store slug % is reserved', v_slug
          using errcode = '23514';
      end if;
      new.subdomain := v_slug;
      return new;
    end;
    $fn$;
    revoke all on function public.dual_guard_store_slug()
      from public, anon, authenticated;
    drop trigger if exists dual_guard_store_slug on public.tenant_stores;
    create trigger dual_guard_store_slug
      before insert or update of subdomain on public.tenant_stores
      for each row execute function public.dual_guard_store_slug();
  $sql$;
end $$;

-- ---------------------------------------------------------------------
-- 7. Portal epoch scoping: a reused slug's new owner never reads or
--    updates the previous owner's tenant_orders. Platform admin
--    keeps every epoch (separate admin policy + this bypass).
--    NULL-epoch legacy rows stay visible until backfilled above.
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.tenant_orders') is null
     or to_regclass('public.tenant_stores') is null
     or to_regprocedure('public.wave0_owns_store(text)') is null then
    raise notice 'dual-7: prerequisites missing, skipping epoch RLS';
    return;
  end if;
  execute $sql$
    drop policy if exists "owner or admin can read tenant orders"
      on public.tenant_orders;
    create policy "owner or admin can read tenant orders"
      on public.tenant_orders for select to authenticated
      using (
        public.is_platform_admin()
        or (
          public.wave0_owns_store(tenant_orders.tenant_subdomain)
          and (
            tenant_orders.store_epoch is null
            or tenant_orders.store_epoch = (
              select coalesce(s.store_epoch, 1)
                from public.tenant_stores s
               where s.subdomain = tenant_orders.tenant_subdomain)
          )
        )
      );
    drop policy if exists "owner or admin can update tenant order status"
      on public.tenant_orders;
    create policy "owner or admin can update tenant order status"
      on public.tenant_orders for update to authenticated
      using (
        public.is_platform_admin()
        or (
          public.wave0_owns_store(tenant_orders.tenant_subdomain)
          and (
            tenant_orders.store_epoch is null
            or tenant_orders.store_epoch = (
              select coalesce(s.store_epoch, 1)
                from public.tenant_stores s
               where s.subdomain = tenant_orders.tenant_subdomain)
          )
        )
      )
      with check (
        public.is_platform_admin()
        or public.wave0_owns_store(tenant_orders.tenant_subdomain)
      );
  $sql$;
end $$;

commit;

-- PostgREST schema cache reload (new columns/RPC shapes visible
-- without waiting for the periodic refresh).
notify pgrst, 'reload schema';
