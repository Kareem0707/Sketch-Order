-- =====================================================================
-- Sketch Order - FINAL PRELAUNCH ALL-IN-ONE (FIX1, 2026-12-24).
--
-- ONE file, ONE transaction: a single BEGIN ... COMMIT, then one
-- NOTIFY pgrst, 'reload schema'. If anything fails, NOTHING is
-- applied (no half-applied lockdown). Idempotent: safe to re-run
-- whole (ADD COLUMN/TABLE/INDEX IF NOT EXISTS, CREATE OR REPLACE,
-- DROP VIEW/POLICY/TRIGGER IF EXISTS + recreate, guarded DO blocks,
-- REVOKE/GRANT re-asserts, NULL-only backfills). Zero data loss:
-- no DROP TABLE, no TRUNCATE, no row DELETE.
--
-- HOW TO APPLY (manual, Kareem): take a backup first, then paste
-- this whole file ONCE into the Supabase SQL editor and run it.
-- Do NOT also run the three source files separately, and do NOT
-- re-run older supabase/*.sql files. This file is NOT applied by
-- its author.
--
-- COMBINES, IN ORDER (parts 1-3 verbatim except their outer
-- begin;/commit;/notify wrappers, which this file replaces):
--   PART 1  supabase/dual-commerce-hardening.sql
--   PART 2  supabase/prelaunch-veto-lockdown.sql
--   PART 3  supabase/security-atomic-lockdown.sql
--   PART 4  FINAL OVERRIDES (this file, last word):
--     4a. public.create_tenant_order_atomic(...) verbatim from
--         supabase/final-closure-pass-a.sql (DB-05; service_role
--         EXECUTE only). Defined here so the checkout RPC exists
--         even if pass-a was never applied; Part 3 section 7's
--         "defined in no local .sql file" comment is superseded.
--     4b. public.get_public_store_by_slug(text) final DTO
--         (Part 3 section 3 shape + blank-slug NULL guard).
--     4c. Neutral public views + base-surface revokes (below).
--     4d. In-transaction privilege + customize-buy contract
--         self-check (fail = rollback): privilege matrix, sanitize
--         EXECUTE grants (anon/authenticated/service_role, never
--         PUBLIC), all 22 contract fields + logoUrl/images.logo
--         bridge + canvasCleared boolean-true gate probed through
--         the final sanitize_public_store_config definition.
--
-- PREREQUISITES (fail-loud, whole file aborts if missing):
-- wave0 / pass-a / pass-b / fortress / stage1+3 era schema, i.e.
-- public.tenant_stores (+ the columns Part 3 section 0 lists),
-- public.tenant_orders, public.admin_pricing_plans and
-- public.admin_template_overrides must already exist.
--
-- SUPERSEDED COMMENTS INSIDE PARTS 1-3 (kept verbatim for audit):
--   * Part 1 section 5 grants anon/authenticated SELECT on
--     public_tenant_stores and Part 2/3 comments say authenticated
--     keeps its grant on admin_pricing_plans /
--     admin_template_overrides "so the admin panel keeps working".
--     PART 4c OVERRIDES BOTH, inside the same transaction, so the
--     intermediate grants are never visible outside it. Final
--     state: public_tenant_stores, admin_pricing_plans and
--     admin_template_overrides are REVOKED from public, anon AND
--     authenticated; service_role is intact (SELECT on the view,
--     ALL on the two admin tables).
--   * Why revoking authenticated is safe (verified in code,
--     2026-12-24): the admin panel has NO direct Supabase table
--     access. Every admin read/write of these tables (pricing
--     publish/load, template-override publish/reset, cloud sync,
--     backups) goes through src/lib/admin/adminDataApi.ts ->
--     POST /api/admin/data (api/_lib/handlers/admin-data.ts),
--     a cookie-authenticated gateway that queries PostgREST with
--     the SERVICE key. Public pricing/template reads use the
--     neutral views below; the sitemap reads public_tenant_stores
--     with the service key only; shoppers use the slug DTO RPC.
--     Owner/portal reads (owner_tenant_stores, /api/portal/stores)
--     are untouched by this file.
--
-- PUBLIC SURFACE AFTER THIS FILE:
--   * Views public.public_pricing_plans,
--     public.public_template_catalog and
--     public.public_template_overrides (security_invoker=false,
--     display columns only): SELECT to anon + authenticated
--     (+ service_role), nothing to PUBLIC.
--   * public.get_public_store_by_slug(text): minimal DTO, one
--     ACTIVE store, EXECUTE to anon + authenticated
--     (+ service_role). Safe fields only: subdomain, brand_name,
--     status, template_id, sanitized store_config (planTier
--     stripped), custom_domain, sanitized payment_settings_json,
--     shipping_rates_json, is_live, approved_at, updated_at,
--     store_epoch, neutral limits/features. Never tenant_id,
--     owner_name/email/phone, plan_tier, sales_total,
--     orders_count, created_at or vercel_status. Through the
--     Part 3 section 2 sanitizer the config preserves
--     logoFrameStyle (enum auto|soft|circle), the variant-policy
--     fields variantDecision / variantsOverride / variantsEnabled
--     / brandNiche, and storeLanguage. Unknown, blank or
--     non-active slug (e.g. 'kutla' / 'kutla-studio' when no such
--     active tenant store exists) returns SQL NULL cleanly - no
--     error, no partial row, no enumeration.
-- =====================================================================

begin;

-- =====================================================================
-- PART 1 - supabase/dual-commerce-hardening.sql (verbatim; outer begin/commit/notify
-- removed, replaced by this file's single transaction).
-- =====================================================================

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


-- PostgREST schema cache reload (new columns/RPC shapes visible
-- without waiting for the periodic refresh).

-- =====================================================================
-- PART 2 - supabase/prelaunch-veto-lockdown.sql (verbatim; outer begin/commit/notify
-- removed, replaced by this file's single transaction).
-- =====================================================================

-- Sketch Order — pre-launch veto lockdown (STEP 1, 2026-12-24).
--
-- APPLY ORDER: run this file ONCE in the Supabase SQL editor
-- BEFORE deploying the matching client/API build (the build no
-- longer reads public_tenant_stores as anon/authenticated, and
-- reads pricing/template catalogs through the neutral views
-- created here). Safe to re-run (idempotent). Do NOT re-run
-- older supabase/*.sql files for this.
--
-- WHAT CHANGES
--   1. public.public_tenant_stores: anon + authenticated SELECT
--      REVOKED (the view allowed enumerating every active store
--      row). service_role keeps SELECT for server-side sitemap
--      listing only; shoppers use the slug RPC below.
--   2. public.get_public_store_by_slug(text): recreated as a
--      MINIMAL DTO. Omitted entirely: tenant_id, owner_name,
--      plan_tier (and store_config.planTier), sales_total,
--      orders_count, created_at, vercel_status. Plan NAME never
--      leaves the DB; instead the DTO carries neutral derived
--      capability limits (catalog caps / AI concierge) so Pro
--      storefronts are not silently economy-capped client-side
--      and economy caps stay enforced. EXECUTE granted to
--      anon + authenticated (+ service_role).
--   3. Neutral public catalog views (no "admin_" surface for
--      anonymous readers):
--        public.public_pricing_plans    (active plans, display
--                                        columns only)
--        public.public_template_catalog (order/visibility/
--                                        featured/niche/layout;
--                                        updated_by omitted)
--      SELECT granted to anon + authenticated. The base
--      admin_pricing_plans / admin_template_overrides tables:
--      anon SELECT revoked and the public-read policies dropped;
--      authenticated keeps its grant so the admin panel (RLS:
--      is_platform_admin) and service_role are untouched.
--
-- PREREQUISITES (fail-loud, whole file is one transaction):
-- tenant_stores + sanitize_public_store_config +
-- sanitize_public_payment_settings (final-closure-pass-a /
-- dual-commerce-hardening) and the admin catalog tables must
-- already exist. If anything is missing the transaction aborts
-- and NOTHING changes — never a half-applied lockdown.


do $$
begin
  if to_regclass('public.tenant_stores') is null then
    raise exception 'prelaunch-veto: public.tenant_stores missing';
  end if;
  if to_regclass('public.public_tenant_stores') is null then
    raise exception 'prelaunch-veto: public.public_tenant_stores missing (apply pass-a/dual first)';
  end if;
  if to_regprocedure('public.sanitize_public_store_config(jsonb)') is null then
    raise exception 'prelaunch-veto: sanitize_public_store_config missing';
  end if;
  if to_regprocedure('public.sanitize_public_payment_settings(jsonb)') is null then
    raise exception 'prelaunch-veto: sanitize_public_payment_settings missing';
  end if;
  if to_regclass('public.admin_pricing_plans') is null then
    raise exception 'prelaunch-veto: public.admin_pricing_plans missing';
  end if;
  if to_regclass('public.admin_template_overrides') is null then
    raise exception 'prelaunch-veto: public.admin_template_overrides missing';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 1. public_tenant_stores: no anon/authenticated enumeration.
-- ---------------------------------------------------------------------
revoke all on public.public_tenant_stores from public;
revoke all on public.public_tenant_stores from anon;
revoke all on public.public_tenant_stores from authenticated;
grant select on public.public_tenant_stores to service_role;

-- ---------------------------------------------------------------------
-- 2. get_public_store_by_slug: minimal DTO, one slug, active only.
--    Neutral capability limits mirror the client economy caps
--    (40 products / 4 categories; src/lib/storeSanitize.ts) and
--    the AI-concierge plan gate, without naming the plan.
-- ---------------------------------------------------------------------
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
  select to_jsonb(t) into v_row
    from (
      select
        subdomain,
        brand_name,
        status,
        template_id,
        -- Sanitized config with the plan name stripped as well.
        public.sanitize_public_store_config(store_config)
          - 'planTier' as store_config,
        custom_domain,
        public.sanitize_public_payment_settings(payment_settings_json)
          as payment_settings_json,
        shipping_rates_json,
        is_live,
        approved_at,
        updated_at,
        coalesce(store_epoch, 1) as store_epoch,
        jsonb_build_object(
          'products', case
            when lower(coalesce(plan_tier, 'standard'))
                 in ('pro', 'custom', 'custom_3d') then null
            else 40 end,
          'categories', case
            when lower(coalesce(plan_tier, 'standard'))
                 in ('pro', 'custom', 'custom_3d') then null
            else 4 end
        ) as limits,
        jsonb_build_object(
          'ai_concierge',
            lower(coalesce(plan_tier, 'standard'))
              in ('pro', 'custom', 'custom_3d')
        ) as features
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

-- ---------------------------------------------------------------------
-- 3a. Neutral public pricing view (active plans, display columns).
--     security_invoker=false (explicit): the view owner reads the
--     base table; anon never touches admin_pricing_plans itself.
-- ---------------------------------------------------------------------
drop view if exists public.public_pricing_plans;
create view public.public_pricing_plans
  with (security_invoker = false) as
select
  id, name_ar, name_en, subtitle_ar, badge_ar,
  current_price_egp, compare_at_price_egp, discount_pct,
  show_discount_badge, is_custom_price, custom_price_label_ar,
  shimmer_enabled, cta_text_ar, features_json, highlight_pills_json,
  note_ar, sort_order, is_active
from public.admin_pricing_plans
where is_active = true;
revoke all on public.public_pricing_plans from public;
grant select on public.public_pricing_plans
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3b. Neutral public template catalog view. All rows (hidden ones
--     included: the gallery must know what to exclude), catalog
--     copy only — updated_by / updated_at stay admin-side.
-- ---------------------------------------------------------------------
drop view if exists public.public_template_catalog;
create view public.public_template_catalog
  with (security_invoker = false) as
select
  template_slug, display_order, is_visible, is_featured,
  custom_niche_ar, layout_config
from public.admin_template_overrides;
revoke all on public.public_template_catalog from public;
grant select on public.public_template_catalog
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3c. Base catalog tables: anon out, public-read policies dropped.
--     Authenticated grant + admin RLS policy stay exactly as-is
--     (admin panel / cloud sync keep working); service_role full.
-- ---------------------------------------------------------------------
revoke all on public.admin_pricing_plans from public;
revoke all on public.admin_pricing_plans from anon;
drop policy if exists "public can read active pricing plans"
  on public.admin_pricing_plans;

revoke all on public.admin_template_overrides from public;
revoke all on public.admin_template_overrides from anon;
drop policy if exists "public can read template overrides"
  on public.admin_template_overrides;
drop policy if exists "public can read visible template overrides"
  on public.admin_template_overrides;

-- =====================================================================
-- PART 3 - supabase/security-atomic-lockdown.sql (verbatim; outer begin/commit/notify
-- removed, replaced by this file's single transaction).
-- =====================================================================

-- =====================================================================
-- Sketch Order — SECURITY ATOMIC LOCKDOWN (ATOM01/02/03/05/06 DB side,
-- 2026-12-24). ONE transaction, idempotent, zero data loss.
--
-- APPLY ORDER (manual, Supabase SQL editor; NOT applied by author):
--   ... wave0 / pass-a / pass-b / fortress / stage1+3 ...
--   -> dual-commerce-hardening.sql
--   -> prelaunch-veto-lockdown.sql
--   -> THIS FILE LAST.
-- Both dual and prelaunch redefine get_public_store_by_slug; the DTO
-- below is therefore the FINAL one. It preserves the prelaunch shape
-- exactly (subdomain, brand_name, status, template_id, sanitized
-- store_config, custom_domain, sanitized payment_settings_json,
-- shipping_rates_json, is_live, approved_at, updated_at, store_epoch,
-- neutral limits/features) and, through the merged sanitizer in §2,
-- logoFrameStyle, variant policy fields (variantDecision /
-- variantsOverride / variantsEnabled / brandNiche), storeLanguage,
-- shipping, payment, visible public products and store_epoch.
-- Omitted from the DTO, always: tenant_id, owner_name/email/phone,
-- plan_tier / store_config.planTier, sales_total, orders_count,
-- created_at, vercel_status, costPrice/sku/exact stock (product
-- allowlist), merchant promo codes, disabled payment numbers.
--
-- ZERO DATA LOSS: no DROP TABLE, no TRUNCATE, no row DELETE anywhere
-- in this file. Only: ADD COLUMN IF NOT EXISTS, NULL-only backfills,
-- CREATE OR REPLACE function, DROP VIEW/POLICY/TRIGGER IF EXISTS +
-- recreate, REVOKE/GRANT, ENABLE RLS, guarded indexes/constraints
-- (NOT VALID first; unique indexes only when no duplicates exist),
-- storage bucket privacy flag. Safe to re-run.
--
-- ATOM MAP: 01 = §3-§5 public surface (DTO/views/revokes),
-- 02 = §6 RLS sweep + USING(true) removal, 03 = §7 privileged RPC
-- grants + §8 search_path pinning, 05 = §1 store_epoch + §9 state
-- machine / payout idempotency, 06 = §10 private buckets.
-- Slug-reuse reset itself (fresh config/counters on owner change)
-- is handled by the API approve path; §1 only guarantees the epoch
-- columns/triggers it stamps against.
-- =====================================================================


-- ---------------------------------------------------------------------
-- §0. Prerequisites (fail-loud: abort = nothing changes).
-- ---------------------------------------------------------------------
do $$
declare
  v_missing text;
begin
  if to_regclass('public.tenant_stores') is null then
    raise exception 'atomic-lockdown: public.tenant_stores missing (apply dual+prelaunch first)';
  end if;
  select string_agg(c, ', ') into v_missing
    from unnest(array[
      'subdomain','brand_name','status','template_id','store_config',
      'custom_domain','payment_settings_json','shipping_rates_json',
      'is_live','approved_at','updated_at','plan_tier','owner_email'
    ]) c
   where not exists (
     select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'tenant_stores'
        and column_name = c);
  if v_missing is not null then
    raise exception 'atomic-lockdown: tenant_stores columns missing: %', v_missing;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- §1. ATOM05a — store_epoch columns (tenant_stores / tenant_orders /
--     inventory logs), NULL-only backfill, stamp/bump triggers.
--     Re-asserts the dual-commerce triggers verbatim in behaviour so
--     this file is the last word; inventory_logs gains the epoch the
--     dual file did not add. Backfill caveat (from dual): rows from
--     a previous owner predating this column inherit the CURRENT
--     epoch; isolation is exact from apply time onward.
-- ---------------------------------------------------------------------
do $$
begin
  execute 'alter table public.tenant_stores
    add column if not exists store_epoch bigint not null default 1';
  execute 'update public.tenant_stores
    set store_epoch = 1 where store_epoch is null or store_epoch < 1';

  if to_regclass('public.tenant_orders') is not null then
    execute $sql$
      alter table public.tenant_orders
        add column if not exists store_epoch bigint,
        add column if not exists payment_status text,
        add column if not exists idempotency_fingerprint text,
        add column if not exists last_transition_token text;
      create index if not exists tenant_orders_slug_epoch_idx
        on public.tenant_orders (tenant_subdomain, store_epoch, created_at desc);
      update public.tenant_orders t
         set store_epoch = coalesce(s.store_epoch, 1)
        from public.tenant_stores s
       where s.subdomain = t.tenant_subdomain and t.store_epoch is null;
    $sql$;
  else
    raise notice 'atomic-1: tenant_orders missing, epoch column skipped';
  end if;

  if to_regclass('public.inventory_logs') is not null then
    execute $sql$
      alter table public.inventory_logs
        add column if not exists store_epoch bigint;
      create index if not exists inventory_logs_slug_epoch_idx
        on public.inventory_logs (store_subdomain, store_epoch, created_at desc);
      update public.inventory_logs l
         set store_epoch = coalesce(s.store_epoch, 1)
        from public.tenant_stores s
       where s.subdomain = l.store_subdomain and l.store_epoch is null;
    $sql$;
  else
    raise notice 'atomic-1: inventory_logs missing, epoch column skipped';
  end if;
  if to_regclass('public.inventory_ledger') is not null then
    -- Ledger shape varies by apply history; add epoch only when the
    -- slug column is recognisable, never guess.
    if exists (select 1 from information_schema.columns
                where table_schema = 'public'
                  and table_name = 'inventory_ledger'
                  and column_name = 'store_subdomain') then
      execute $sql$
        alter table public.inventory_ledger
          add column if not exists store_epoch bigint;
        update public.inventory_ledger l
           set store_epoch = coalesce(s.store_epoch, 1)
          from public.tenant_stores s
         where s.subdomain = l.store_subdomain and l.store_epoch is null;
      $sql$;
    else
      raise notice 'atomic-1: inventory_ledger has no store_subdomain, epoch skipped';
    end if;
  end if;
  if to_regclass('public.website_orders') is not null then
    execute $sql$
      alter table public.website_orders
        add column if not exists store_epoch bigint;
    $sql$;
  end if;

  -- Bump epoch on owner change unless the writer already set a new
  -- epoch explicitly (API approve/revive does; never double-bump).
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
    revoke all on function public.bump_store_epoch_on_owner_change()
      from public, anon, authenticated;
    drop trigger if exists trg_bump_store_epoch on public.tenant_stores;
    create trigger trg_bump_store_epoch
      before update of owner_email on public.tenant_stores
      for each row execute function public.bump_store_epoch_on_owner_change();
  $sql$;

  if to_regclass('public.tenant_orders') is not null then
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
      revoke all on function public.stamp_tenant_order_epoch()
        from public, anon, authenticated;
      drop trigger if exists tenant_orders_stamp_epoch on public.tenant_orders;
      create trigger tenant_orders_stamp_epoch
        before insert on public.tenant_orders
        for each row execute function public.stamp_tenant_order_epoch();
    $sql$;
  end if;

  if to_regclass('public.inventory_logs') is not null then
    execute $sql$
      create or replace function public.stamp_inventory_log_epoch()
      returns trigger language plpgsql security definer
      set search_path = public as $fn$
      begin
        if new.store_epoch is null then
          select coalesce(store_epoch, 1) into new.store_epoch
            from public.tenant_stores where subdomain = new.store_subdomain;
          new.store_epoch := coalesce(new.store_epoch, 1);
        end if;
        return new;
      end $fn$;
      revoke all on function public.stamp_inventory_log_epoch()
        from public, anon, authenticated;
      drop trigger if exists inventory_logs_stamp_epoch on public.inventory_logs;
      create trigger inventory_logs_stamp_epoch
        before insert on public.inventory_logs
        for each row execute function public.stamp_inventory_log_epoch();
    $sql$;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- §2. ATOM01a — final public sanitizers (merged, last word).
--     Base = dual-commerce (logoFrameStyle enum, variant availability
--     booleans, AHLAN10 opt-in-only) MERGED with copy-overrides-
--     public-config (copyOverrides/imageOverrides/socialLinks object-
--     only + announcement/location/hours/contactEmail), which the
--     dual file silently regressed, PLUS the variant-policy carry-
--     over (variantDecision object-only, variantsOverride/Enabled
--     boolean-only, brandNiche/brandSubStyle/customNicheLabel
--     strings, customNiche/brandPreviewPlan objects, customMediaImages
--     array, showStoreNameWithLogo boolean) the live storefront reads
--     via variantPolicyFor. nicheBrief is deliberately NOT exposed
--     (internal analysis text, not rendering). planTier is dropped
--     here AND in the DTO (defence in depth).
--     Pure jsonb transforms: anon/authenticated EXECUTE is required
--     for the DTO/view readers and reveals nothing by itself.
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

-- Payment settings: enabled methods only (pass-a body, re-asserted
-- so this file does not depend on which sanitizer vintage is live).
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
grant execute on function public.sanitize_public_payment_settings(jsonb)
  to anon, authenticated, service_role;

-- Merchant settings: shipping + opt-in newsletter promo public;
-- promoCodes reduced to a placeholder signal (codes never leave).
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
    'layoutPreset','heroArchetype','designWorld',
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
        -- AHLAN10 opt-in ONLY (dual fix; never defaults ON).
        'enabled', (p -> 'newsletterPromo' ->> 'enabled') = 'true',
        'code', case when (p -> 'newsletterPromo' ->> 'enabled') = 'true'
                     then coalesce(p -> 'newsletterPromo' ->> 'code', 'AHLAN10') end,
        'percent', case when (p -> 'newsletterPromo' ->> 'enabled') = 'true'
                        then coalesce(p -> 'newsletterPromo' -> 'percent', '10'::jsonb) end)
      end
  );
  return jsonb_strip_nulls(v_out);
end;
$$;
revoke all on function public.sanitize_public_store_config(jsonb) from public;
grant execute on function public.sanitize_public_store_config(jsonb)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- §3. ATOM01b — FINAL strict DTO, one slug, active only.
--     Shape = prelaunch-veto-lockdown verbatim. SECURITY DEFINER,
--     search_path pinned to '' (all references schema-qualified).
-- ---------------------------------------------------------------------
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
  select to_jsonb(t) into v_row
    from (
      select
        subdomain,
        brand_name,
        status,
        template_id,
        public.sanitize_public_store_config(store_config)
          - 'planTier' as store_config,
        custom_domain,
        public.sanitize_public_payment_settings(payment_settings_json)
          as payment_settings_json,
        shipping_rates_json,
        is_live,
        approved_at,
        updated_at,
        coalesce(store_epoch, 1) as store_epoch,
        jsonb_build_object(
          'products', case
            when lower(coalesce(plan_tier, 'standard'))
                 in ('pro', 'custom', 'custom_3d') then null
            else 40 end,
          'categories', case
            when lower(coalesce(plan_tier, 'standard'))
                 in ('pro', 'custom', 'custom_3d') then null
            else 4 end
        ) as limits,
        jsonb_build_object(
          'ai_concierge',
            lower(coalesce(plan_tier, 'standard'))
              in ('pro', 'custom', 'custom_3d')
        ) as features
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

-- ---------------------------------------------------------------------
-- §4. ATOM01c — public_tenant_stores: no anon/authenticated
--     enumeration. View itself is kept (service_role sitemap listing
--     reads subdomain/updated_at/approved_at); only grants change.
--     Guarded: if the view is absent we do NOT recreate the wide
--     dual shape — the DTO above is the public read path.
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.public_tenant_stores') is null then
    raise notice 'atomic-4: public_tenant_stores absent, nothing to revoke';
    return;
  end if;
  execute 'revoke all on public.public_tenant_stores from public';
  execute 'revoke all on public.public_tenant_stores from anon';
  execute 'revoke all on public.public_tenant_stores from authenticated';
  execute 'grant select on public.public_tenant_stores to service_role';
end $$;

-- ---------------------------------------------------------------------
-- §5. ATOM01d — neutral public catalog views + base-table lockdown.
--     public_pricing_plans (prelaunch shape) and BOTH template view
--     names: public_template_catalog (what src/lib/templateOverrides
--     reads) and public_template_overrides (neutral alias, same
--     display columns). security_invoker=false explicit: the view
--     owner reads the base table; anon never touches admin_*.
--     Base tables: anon + PUBLIC revoked, public-read policies
--     dropped. authenticated grant + admin RLS policy stay (admin
--     panel reads/writes as authenticated; RLS is_platform_admin
--     gates rows) — revoking authenticated here would break admin.
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.admin_pricing_plans') is not null then
    execute $sql$
      drop view if exists public.public_pricing_plans;
      create view public.public_pricing_plans
        with (security_invoker = false) as
      select
        id, name_ar, name_en, subtitle_ar, badge_ar,
        current_price_egp, compare_at_price_egp, discount_pct,
        show_discount_badge, is_custom_price, custom_price_label_ar,
        shimmer_enabled, cta_text_ar, features_json, highlight_pills_json,
        note_ar, sort_order, is_active
      from public.admin_pricing_plans
      where is_active = true;
      revoke all on public.public_pricing_plans from public;
      grant select on public.public_pricing_plans
        to anon, authenticated, service_role;
      revoke all on public.admin_pricing_plans from public;
      revoke all on public.admin_pricing_plans from anon;
      drop policy if exists "public can read active pricing plans"
        on public.admin_pricing_plans;
    $sql$;
  else
    raise notice 'atomic-5: admin_pricing_plans missing, pricing view skipped';
  end if;

  if to_regclass('public.admin_template_overrides') is not null then
    execute $sql$
      drop view if exists public.public_template_catalog;
      create view public.public_template_catalog
        with (security_invoker = false) as
      select
        template_slug, display_order, is_visible, is_featured,
        custom_niche_ar, layout_config
      from public.admin_template_overrides;
      revoke all on public.public_template_catalog from public;
      grant select on public.public_template_catalog
        to anon, authenticated, service_role;
      drop view if exists public.public_template_overrides;
      create view public.public_template_overrides
        with (security_invoker = false) as
      select
        template_slug, display_order, is_visible, is_featured,
        custom_niche_ar, layout_config
      from public.admin_template_overrides;
      revoke all on public.public_template_overrides from public;
      grant select on public.public_template_overrides
        to anon, authenticated, service_role;
      revoke all on public.admin_template_overrides from public;
      revoke all on public.admin_template_overrides from anon;
      drop policy if exists "public can read template overrides"
        on public.admin_template_overrides;
      drop policy if exists "public can read visible template overrides"
        on public.admin_template_overrides;
    $sql$;
  else
    raise notice 'atomic-5: admin_template_overrides missing, template views skipped';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- §6. ATOM02 — RLS enable sweep over every known public table
--     (guarded per table) + anon grant lockdown + USING(true)
--     permissive-policy removal.
--     Anon keeps exactly one table grant: SELECT template_likes_stats
--     (public like counts, src/lib/templateLikes.ts). Every other
--     anon path is an RPC (§3, validate_*, slug/status) or a neutral
--     view (§5); all writes go through the service-role API. This
--     also kills the admin_promo_codes anon SELECT fallback
--     (select * leaked partner/commission columns; validate_promo_code
--     RPC is authoritative).
--     USING(true) sweep: drops PERMISSIVE policies in schema public
--     whose qual (row-visibility predicate) is exactly 'true',
--     EXCEPT template_likes_stats SELECT (intentional public counts).
--     WITH CHECK(true)-only INSERT policies are deliberately KEPT:
--     the signed-in buyer direct-insert fallback
--     (src/lib/storePersistence.ts website_orders insert) still rides
--     one, and anon INSERT is already dead via the grant revoke
--     above — dropping them is not "safely identifiable" until that
--     fallback is removed. The qual-true set is the schema.sql-era
--     receipt-update (anyone overwrites any order's receipt columns)
--     and the template-overrides public read; every legitimate
--     visibility policy in supabase/*.sql carries a real predicate
--     (owner/admin/status).
--     Restrictive policies are never touched. Each drop is NOTICE'd.
--     authenticated grants are NOT mass-revoked: owner/admin RLS
--     policies gate them (portal + admin panel depend on it).
-- ---------------------------------------------------------------------
do $$
declare
  v_table text;
  r record;
begin
  foreach v_table in array array[
    'admin_audit_logs','admin_backups','admin_custom_quotes',
    'admin_customers','admin_orders','admin_pricing_plans',
    'admin_promo_codes','admin_settings','admin_template_overrides',
    'ai_usage_logs','api_rate_limits','inventory_ledger',
    'inventory_logs','merchant_referrals','owner_email_notifications',
    'plan_upgrade_requests','promo_coupon_payouts','promo_redemptions',
    'referral_template_claims','store_abuse_reports','store_categories',
    'store_expenses','store_orders','store_products','store_referrals',
    'support_conversations','support_messages','template_like_events',
    'template_likes_stats','tenant_orders','tenant_stores',
    'user_profiles','user_state','website_orders'
  ] loop
    if to_regclass('public.' || v_table) is not null then
      execute format('alter table public.%I enable row level security', v_table);
      execute format('revoke all on public.%I from public', v_table);
      execute format('revoke all on public.%I from anon', v_table);
      execute format('grant all on public.%I to postgres, service_role', v_table);
    else
      raise notice 'atomic-6: public.% missing, RLS sweep skipped it', v_table;
    end if;
  end loop;

  -- The one intentional anon table read (public like counts).
  if to_regclass('public.template_likes_stats') is not null then
    execute 'grant select on public.template_likes_stats to anon, authenticated';
  end if;
  -- Owner-read traces (dual §3/§4): authenticated SELECT, RLS-scoped.
  if to_regclass('public.owner_email_notifications') is not null then
    execute 'revoke all on public.owner_email_notifications from authenticated';
    execute 'grant select on public.owner_email_notifications to authenticated';
  end if;
  if to_regclass('public.inventory_logs') is not null then
    execute 'revoke all on public.inventory_logs from authenticated';
    execute 'grant select on public.inventory_logs to authenticated';
  end if;
  if to_regclass('public.promo_coupon_payouts') is not null then
    -- Payout ledger: service-role only (affiliate file intent).
    execute 'revoke all on public.promo_coupon_payouts from authenticated';
  end if;

  for r in
    select tablename, policyname, cmd, roles
      from pg_policies
     where schemaname = 'public'
       and permissive = 'PERMISSIVE'
       and qual = 'true'
       and not (tablename = 'template_likes_stats' and cmd = 'SELECT')
  loop
    raise notice 'atomic-6: dropping USING(true) policy % on public.% (%)',
      r.policyname, r.tablename, r.cmd;
    execute format('drop policy if exists %I on public.%I',
      r.policyname, r.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- §7. ATOM03a — privileged RPCs: service_role only.
--     Discovered by NAME in pg_proc (any signature, guarded — absent
--     functions are skipped with a notice, never an abort). Covers
--     restore/approval/session/payout-adjacent/order-sync/rate-limit/
--     AI-usage RPCs named across supabase/*.sql + api callers
--     (create_tenant_order_atomic is called by store-order-core but
--     defined in no local .sql file — locked here if it exists live).
--     transition_store_order_status becomes service-only: the API
--     handler verifies ownership then calls it with the service key;
--     no client calls it directly. (verify-wave0-live.sql expects
--     authenticated EXECUTE — that expectation is superseded.)
--     Deliberately NOT service-only:
--       get_public_store_by_slug / get_public_store_status /
--       get_store_slug_status / validate_promo_code /
--       validate_referral_code / toggle_template_like (public,
--       rate-limited/Turnstile at the API edge where applicable),
--       sanitizers (§2, pure transforms),
--       is_platform_admin / wave0_* helpers / wave0_owns_store /
--       dual_jwt_matches_owner (RLS policy evaluation),
--       deduct_stock / restore_stock (authenticated merchant RPC,
--       owner-asserted inside; anon/public revoked below).
-- ---------------------------------------------------------------------
do $$
declare
  v_name text;
  r record;
  v_found boolean;
begin
  foreach v_name in array array[
    'restore_backup_snapshot',
    'transition_store_order_status',
    'create_tenant_order_atomic',
    'approve_order_sync','reject_order_sync',
    'archive_order_sync','delete_order_sync',
    'approve_plan_upgrade',
    'bump_admin_session_version',
    'claim_owner_email_retries','claim_website_order_resend',
    'redeem_promo_code','redeem_promo_code_for_order',
    'increment_store_counters',
    'credit_referral_for_order','reserve_referral_milestone',
    'submit_order_sync',
    'admin_update_website_order_status','upsert_admin_customer',
    'check_api_rate_limit','prune_api_rate_limits',
    'ai_usage_logs_prune','ai_usage_summary','ai_usage_today',
    'merchant_os_assert_owner','canonical_email','dual_safe_jsonb'
  ] loop
    v_found := false;
    for r in
      select p.oid::regprocedure as sig
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = v_name
    loop
      v_found := true;
      execute format('revoke all on function %s from public, anon, authenticated', r.sig);
      execute format('grant execute on function %s to service_role', r.sig);
    end loop;
    if not v_found then
      raise notice 'atomic-7: function public.% absent, grant lockdown skipped', v_name;
    end if;
  end loop;

  -- Authenticated merchant stock RPCs: anon/public out, owner check
  -- inside the function stays the gate.
  foreach v_name in array array['deduct_stock','restore_stock'] loop
    for r in
      select p.oid::regprocedure as sig
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = v_name
    loop
      execute format('revoke all on function %s from public, anon', r.sig);
      execute format('grant execute on function %s to authenticated, service_role', r.sig);
    end loop;
  end loop;

  -- Public RPCs re-asserted (explicit minimal grant, never PUBLIC).
  foreach v_name in array array[
    'get_public_store_status','get_store_slug_status',
    'validate_promo_code','validate_referral_code','toggle_template_like'
  ] loop
    for r in
      select p.oid::regprocedure as sig
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = v_name
    loop
      execute format('revoke all on function %s from public', r.sig);
      execute format('grant execute on function %s to anon, authenticated, service_role', r.sig);
    end loop;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- §8. ATOM03b — pin search_path on SECURITY DEFINER functions that
--     have none. Pinned to (public, pg_temp): '' would break bodies
--     with unqualified public references, while bare `public` still
--     searches pg_temp FIRST for relations; listing pg_temp last
--     closes the temp-table hijack. Functions already carrying any
--     search_path config ('' sanitizers/DTO, `public` wave0/dual)
--     are left exactly as authored. Per-function exception guard:
--     an owner mismatch NOTICE-skips, never aborts the lockdown.
-- ---------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig, p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prosecdef
       and p.prokind = 'f'
       and not exists (
         select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) cfg
          where cfg like 'search_path=%')
  loop
    begin
      execute format(
        'alter function %s set search_path = public, pg_temp', r.sig);
      raise notice 'atomic-8: pinned search_path on %', r.sig;
    exception when others then
      raise notice 'atomic-8: could not pin % (%)', r.sig, sqlerrm;
    end;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- §9. ATOM05b — state-machine + payout/order idempotency constraints,
--     guarded and duplicate-safe. Checks are added NOT VALID then
--     validated in an exception guard (legacy rows outside the
--     vocabulary leave the check NOT VALID + NOTICE, never abort,
--     never rewrite rows). Unique indexes are created only when a
--     duplicate probe proves they can build; otherwise NOTICE-skip
--     for manual cleanup (zero data loss beats a failed lockdown).
--     The transition MATRIX itself stays the dual trigger
--     (dual_guard_order_status) + API mirror; this section adds the
--     vocabulary floor under every write path.
-- ---------------------------------------------------------------------
do $$
begin
  -- store_epoch floor.
  if not exists (select 1 from pg_constraint
                  where conname = 'tenant_stores_store_epoch_check') then
    execute 'alter table public.tenant_stores
      add constraint tenant_stores_store_epoch_check
      check (store_epoch >= 1) not valid';
    begin
      execute 'alter table public.tenant_stores
        validate constraint tenant_stores_store_epoch_check';
    exception when others then
      raise notice 'atomic-9: store_epoch check left NOT VALID';
    end;
  end if;

  if to_regclass('public.tenant_orders') is not null then
    if not exists (select 1 from pg_constraint
                    where conname = 'tenant_orders_status_check') then
      execute $sql$
        alter table public.tenant_orders
          add constraint tenant_orders_status_check
          check (lower(btrim(coalesce(status, ''))) in
            ('new','pending','confirmed','shipped','delivered','cancelled'))
          not valid;
      $sql$;
      begin
        execute 'alter table public.tenant_orders
          validate constraint tenant_orders_status_check';
      exception when others then
        raise notice 'atomic-9: tenant_orders status check left NOT VALID (legacy status rows)';
      end;
    end if;
    if exists (select 1 from information_schema.columns
                where table_schema = 'public'
                  and table_name = 'tenant_orders'
                  and column_name = 'payment_status')
       and not exists (select 1 from pg_constraint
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
        raise notice 'atomic-9: payment_status check left NOT VALID';
      end;
    end if;
    -- One display_id per store (display ids repeat across stores).
    if exists (select 1 from information_schema.columns
                where table_schema = 'public'
                  and table_name = 'tenant_orders'
                  and column_name = 'display_id') then
      if exists (select 1 from public.tenant_orders
                  where display_id is not null
                  group by tenant_subdomain, display_id
                 having count(*) > 1) then
        raise notice 'atomic-9: duplicate (tenant_subdomain, display_id) rows exist, unique index skipped';
      else
        execute 'create unique index if not exists tenant_orders_store_display_uidx
          on public.tenant_orders (tenant_subdomain, display_id)
          where display_id is not null';
      end if;
    end if;
    -- Checkout idempotency fingerprint: one order per fingerprint.
    if exists (select 1 from public.tenant_orders
                where idempotency_fingerprint is not null
                group by idempotency_fingerprint
               having count(*) > 1) then
      raise notice 'atomic-9: duplicate idempotency_fingerprint rows exist, unique index skipped';
    else
      execute 'create unique index if not exists tenant_orders_idem_fingerprint_uidx
        on public.tenant_orders (idempotency_fingerprint)
        where idempotency_fingerprint is not null';
    end if;
  end if;

  if to_regclass('public.website_orders') is not null
     and exists (select 1 from information_schema.columns
                  where table_schema = 'public'
                    and table_name = 'website_orders'
                    and column_name = 'display_id') then
    if exists (select 1 from public.website_orders
                where display_id is not null
                group by display_id having count(*) > 1) then
      raise notice 'atomic-9: duplicate website_orders display_id rows exist, unique index skipped';
    else
      execute 'create unique index if not exists website_orders_display_id_unique_idx
        on public.website_orders (display_id) where display_id is not null';
    end if;
  end if;

  if to_regclass('public.promo_coupon_payouts') is not null then
    execute 'alter table public.promo_coupon_payouts
      add column if not exists idempotency_key text';
    if exists (select 1 from public.promo_coupon_payouts
                where idempotency_key is not null
                group by idempotency_key having count(*) > 1) then
      raise notice 'atomic-9: duplicate payout idempotency_key rows exist, unique index skipped';
    else
      execute 'create unique index if not exists promo_coupon_payouts_idempotency_uidx
        on public.promo_coupon_payouts (idempotency_key)
        where idempotency_key is not null';
    end if;
    if not exists (select 1 from pg_constraint
                    where conname = 'promo_coupon_payouts_amount_check') then
      execute 'alter table public.promo_coupon_payouts
        add constraint promo_coupon_payouts_amount_check
        check (amount > 0) not valid';
      begin
        execute 'alter table public.promo_coupon_payouts
          validate constraint promo_coupon_payouts_amount_check';
      exception when others then
        raise notice 'atomic-9: payout amount check left NOT VALID';
      end;
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- §10. ATOM06 — private storage buckets. Known buckets only
--      (receipts / order-receipts / support-attachments); an unknown
--      public bucket is left alone (may be intentional media) and
--      surfaced by the verification query in the footer. Signed-URL
--      reads keep working: bucket privacy gates public URLs, not
--      service-role/owner SELECT policies on storage.objects.
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'atomic-10: storage.buckets missing, bucket privacy skipped';
    return;
  end if;
  update storage.buckets
     set public = false
   where id in ('receipts', 'order-receipts', 'support-attachments')
     and public = true;
end $$;

-- =====================================================================
-- PART 4 - FINAL OVERRIDES (last word; see file header).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 4a. create_tenant_order_atomic verbatim from
--     supabase/final-closure-pass-a.sql (DB-05 atomic checkout:
--     lock store row, idempotency + receipt single-claim + CAS
--     stamp, deduct stock via next_config, bump counters, insert
--     order; service_role EXECUTE only). The Part 3 section 1
--     stamp trigger fills tenant_orders.store_epoch on insert when
--     the caller payload leaves it null.
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- 4b. FINAL get_public_store_by_slug DTO. Identical shape to
--     Part 3 section 3, plus an explicit blank-slug NULL guard.
--     No row (unknown / non-active slug, e.g. 'kutla') -> SQL NULL.
--     store_config comes from the Part 3 section 2 sanitizer,
--     which preserves logoFrameStyle, variantDecision,
--     variantsOverride, variantsEnabled, brandNiche and
--     storeLanguage, and drops planTier/costPrice/sku/stock/
--     promo codes. limits.products/categories NULL = uncapped
--     (neutral capability signal, plan name never exposed) - do
--     NOT jsonb_strip_nulls this DTO, that signal is load-bearing
--     (src/lib/storeRowMappers.ts).
-- ---------------------------------------------------------------------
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
  if p_slug is null or btrim(p_slug) = '' then
    return null;
  end if;
  select to_jsonb(t) into v_row
    from (
      select
        subdomain,
        brand_name,
        status,
        template_id,
        public.sanitize_public_store_config(store_config)
          - 'planTier' as store_config,
        custom_domain,
        public.sanitize_public_payment_settings(payment_settings_json)
          as payment_settings_json,
        shipping_rates_json,
        is_live,
        approved_at,
        updated_at,
        coalesce(store_epoch, 1) as store_epoch,
        jsonb_build_object(
          'products', case
            when lower(coalesce(plan_tier, 'standard'))
                 in ('pro', 'custom', 'custom_3d') then null
            else 40 end,
          'categories', case
            when lower(coalesce(plan_tier, 'standard'))
                 in ('pro', 'custom', 'custom_3d') then null
            else 4 end
        ) as limits,
        jsonb_build_object(
          'ai_concierge',
            lower(coalesce(plan_tier, 'standard'))
              in ('pro', 'custom', 'custom_3d')
        ) as features
      from public.tenant_stores
      where lower(btrim(subdomain)) = lower(btrim(p_slug))
        and status = 'active'
      limit 1
    ) t;
  -- No matching active store: v_row stays NULL and is returned
  -- as-is (clean null, never an error or a partial DTO).
  return v_row;
end;
$$;
revoke all on function public.get_public_store_by_slug(text) from public;
grant execute on function public.get_public_store_by_slug(text)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 4c. Neutral public views (re-asserted AFTER the Part 3 section 6
--     RLS/anon sweep, so these grants are the final state) +
--     base-surface revokes. security_invoker=false: the view owner
--     reads the base table; anon/authenticated never touch the
--     admin_* tables themselves.
-- ---------------------------------------------------------------------
drop view if exists public.public_pricing_plans;
create view public.public_pricing_plans
  with (security_invoker = false) as
select
  id, name_ar, name_en, subtitle_ar, badge_ar,
  current_price_egp, compare_at_price_egp, discount_pct,
  show_discount_badge, is_custom_price, custom_price_label_ar,
  shimmer_enabled, cta_text_ar, features_json, highlight_pills_json,
  note_ar, sort_order, is_active
from public.admin_pricing_plans
where is_active = true;
revoke all on public.public_pricing_plans from public;
grant select on public.public_pricing_plans
  to anon, authenticated, service_role;

drop view if exists public.public_template_catalog;
create view public.public_template_catalog
  with (security_invoker = false) as
select
  template_slug, display_order, is_visible, is_featured,
  custom_niche_ar, layout_config
from public.admin_template_overrides;
revoke all on public.public_template_catalog from public;
grant select on public.public_template_catalog
  to anon, authenticated, service_role;

drop view if exists public.public_template_overrides;
create view public.public_template_overrides
  with (security_invoker = false) as
select
  template_slug, display_order, is_visible, is_featured,
  custom_niche_ar, layout_config
from public.admin_template_overrides;
revoke all on public.public_template_overrides from public;
grant select on public.public_template_overrides
  to anon, authenticated, service_role;

-- Base surface: no enumeration / no admin-table access for
-- public, anon or authenticated. service_role intact (sitemap
-- view SELECT; admin gateway ALL on the two admin tables - see
-- header for why the panel does not need authenticated grants).
revoke all on public.public_tenant_stores from public;
revoke all on public.public_tenant_stores from anon;
revoke all on public.public_tenant_stores from authenticated;
grant select on public.public_tenant_stores to service_role;

revoke all on public.admin_pricing_plans from public;
revoke all on public.admin_pricing_plans from anon;
revoke all on public.admin_pricing_plans from authenticated;
grant all on public.admin_pricing_plans to service_role;
drop policy if exists "public can read active pricing plans"
  on public.admin_pricing_plans;

revoke all on public.admin_template_overrides from public;
revoke all on public.admin_template_overrides from anon;
revoke all on public.admin_template_overrides from authenticated;
grant all on public.admin_template_overrides to service_role;
drop policy if exists "public can read template overrides"
  on public.admin_template_overrides;
drop policy if exists "public can read visible template overrides"
  on public.admin_template_overrides;

-- ---------------------------------------------------------------------
-- 4d. In-transaction self-check: the privilege matrix above must
--     hold before COMMIT, otherwise the whole file rolls back.
--     Also probes the customize-buy contract through the FINAL
--     sanitize definition (22 fields + logoUrl/images.logo bridge
--     + canvasCleared) and its EXECUTE grants/revokes, so a
--     definition or grant regression aborts the whole release
--     instead of silently dropping merchant customization for
--     anonymous shoppers.
-- ---------------------------------------------------------------------
do $$
declare
  v jsonb;
  v_key text;
begin
  if has_table_privilege('anon', 'public.public_tenant_stores', 'select')
     or has_table_privilege('authenticated', 'public.public_tenant_stores', 'select')
     or has_table_privilege('anon', 'public.admin_pricing_plans', 'select')
     or has_table_privilege('authenticated', 'public.admin_pricing_plans', 'select')
     or has_table_privilege('anon', 'public.admin_template_overrides', 'select')
     or has_table_privilege('authenticated', 'public.admin_template_overrides', 'select') then
    raise exception 'final-prelaunch: base surface still readable by anon/authenticated';
  end if;
  if not has_table_privilege('anon', 'public.public_pricing_plans', 'select')
     or not has_table_privilege('authenticated', 'public.public_pricing_plans', 'select')
     or not has_table_privilege('anon', 'public.public_template_catalog', 'select')
     or not has_table_privilege('authenticated', 'public.public_template_catalog', 'select')
     or not has_table_privilege('anon', 'public.public_template_overrides', 'select')
     or not has_table_privilege('authenticated', 'public.public_template_overrides', 'select') then
    raise exception 'final-prelaunch: neutral public views not readable by anon/authenticated';
  end if;
  if not has_table_privilege('service_role', 'public.public_tenant_stores', 'select')
     or not has_table_privilege('service_role', 'public.admin_pricing_plans', 'select')
     or not has_table_privilege('service_role', 'public.admin_template_overrides', 'select') then
    raise exception 'final-prelaunch: service_role access broken';
  end if;
  if not has_function_privilege('anon',
       'public.get_public_store_by_slug(text)', 'execute')
     or not has_function_privilege('authenticated',
       'public.get_public_store_by_slug(text)', 'execute') then
    raise exception 'final-prelaunch: DTO RPC not executable by anon/authenticated';
  end if;
  if has_function_privilege('anon',
       'public.create_tenant_order_atomic(text,jsonb,jsonb,integer,text,numeric)',
       'execute')
     or has_function_privilege('authenticated',
       'public.create_tenant_order_atomic(text,jsonb,jsonb,integer,text,numeric)',
       'execute')
     or not has_function_privilege('service_role',
       'public.create_tenant_order_atomic(text,jsonb,jsonb,integer,text,numeric)',
       'execute') then
    raise exception 'final-prelaunch: create_tenant_order_atomic is not service_role-only';
  end if;
  -- Customize-buy contract grants: sanitize is a pure transform
  -- granted to anon/authenticated/service_role, revoked from
  -- PUBLIC (proacl null would mean default PUBLIC execute).
  if not has_function_privilege('anon',
       'public.sanitize_public_store_config(jsonb)', 'execute')
     or not has_function_privilege('authenticated',
       'public.sanitize_public_store_config(jsonb)', 'execute')
     or not has_function_privilege('service_role',
       'public.sanitize_public_store_config(jsonb)', 'execute') then
    raise exception 'final-prelaunch: sanitize EXECUTE grant missing';
  end if;
  if exists (
    select 1
      from pg_catalog.pg_proc pr
      join pg_catalog.pg_namespace n on n.oid = pr.pronamespace
     where n.nspname = 'public'
       and pr.proname in ('sanitize_public_store_config',
                          'get_public_store_by_slug')
       and (pr.proacl is null or exists (
              select 1 from pg_catalog.aclexplode(pr.proacl) a
               where a.grantee = 0))) then
    raise exception 'final-prelaunch: public DTO function still executable by PUBLIC';
  end if;
  -- All 22 contract fields + logoUrl survive the public DTO;
  -- a flat logoUrl bridges into images.logo.
  v := public.sanitize_public_store_config(jsonb_build_object(
    'storeName', 'Contract Probe',
    'canvasCleared', true,
    'backgroundStyle', 'glow',
    'backgroundIntensity', 'bold',
    'copyOverrides', jsonb_build_object('a', 'b'),
    'imageOverrides', jsonb_build_object('a', 'https://example.com/a.webp'),
    'announcementText', 'announce',
    'locationText', 'Cairo',
    'workingHours', '9-5',
    'contactEmail', 'shop@example.com',
    'socialLinks', jsonb_build_object('instagram', 'https://instagram.com/x'),
    'brandNiche', 'fashion',
    'brandSubStyle', 'street',
    'nicheBrief', 'brief',
    'variantsOverride', true,
    'variantsEnabled', true,
    'variantDecision', jsonb_build_object('enabled', true),
    'customNiche', jsonb_build_object('label', 'niche'),
    'customNicheLabel', 'niche',
    'brandPreviewPlan', jsonb_build_object('version', 1),
    'customMediaImages', jsonb_build_array('https://example.com/m.webp'),
    'showStoreNameWithLogo', false,
    'logoFrameStyle', 'circle',
    'logoUrl', 'https://example.com/logo.webp',
    'products', '[]'::jsonb
  ));
  foreach v_key in array array[
    'canvasCleared','backgroundStyle','backgroundIntensity',
    'copyOverrides','imageOverrides','announcementText',
    'locationText','workingHours','contactEmail','socialLinks',
    'brandNiche','brandSubStyle','nicheBrief','variantsOverride',
    'variantsEnabled','variantDecision','customNiche',
    'customNicheLabel','brandPreviewPlan','customMediaImages',
    'showStoreNameWithLogo','logoFrameStyle','logoUrl'
  ] loop
    if not (v ? v_key) then
      raise exception 'final-prelaunch: contract field % dropped by sanitize_public_store_config', v_key;
    end if;
  end loop;
  if v -> 'images' ->> 'logo' <> 'https://example.com/logo.webp' then
    raise exception 'final-prelaunch: logoUrl did not bridge into images.logo';
  end if;
  if (v -> 'canvasCleared') <> 'true'::jsonb then
    raise exception 'final-prelaunch: canvasCleared not boolean true';
  end if;
  -- images.logo-only synthesizes the flat logoUrl.
  v := public.sanitize_public_store_config(jsonb_build_object(
    'images', jsonb_build_object('logo', 'https://example.com/slot.webp'),
    'products', '[]'::jsonb));
  if v ->> 'logoUrl' <> 'https://example.com/slot.webp'
     or v -> 'images' ->> 'logo' <> 'https://example.com/slot.webp' then
    raise exception 'final-prelaunch: images.logo did not synthesize logoUrl';
  end if;
  -- Unpersistable slot falls back to a valid flat logoUrl.
  v := public.sanitize_public_store_config(jsonb_build_object(
    'images', jsonb_build_object('logo', 'blob:https://example.com/dead'),
    'logoUrl', 'https://example.com/flat.webp',
    'products', '[]'::jsonb));
  if v ->> 'logoUrl' <> 'https://example.com/flat.webp'
     or v -> 'images' ->> 'logo' <> 'https://example.com/flat.webp' then
    raise exception 'final-prelaunch: blob: slot shadowed valid logoUrl';
  end if;
  -- Crafted values are dropped, never coerced or passed through.
  v := public.sanitize_public_store_config(jsonb_build_object(
    'canvasCleared', 'yes',
    'images', jsonb_build_object('logo', 'javascript:alert(1)'),
    'logoUrl', 'javascript:alert(1)',
    'products', '[]'::jsonb));
  if v ? 'canvasCleared' or v ? 'logoUrl'
     or coalesce(v -> 'images' ->> 'logo', '') <> '' then
    raise exception 'final-prelaunch: crafted canvasCleared/logo survived sanitize';
  end if;
  raise notice 'final-prelaunch: privilege + customize-buy contract self-check passed';
end $$;

commit;

-- PostgREST schema cache reload (after COMMIT).
notify pgrst, 'reload schema';

-- =====================================================================
-- VERIFICATION (run separately after applying; not executed here):
-- 1. Privilege matrix (expected f,f,f,f,f,f then t,t,t,t,t,t):
--    select has_table_privilege('anon','public.public_tenant_stores','select'),
--           has_table_privilege('authenticated','public.public_tenant_stores','select'),
--           has_table_privilege('anon','public.admin_pricing_plans','select'),
--           has_table_privilege('authenticated','public.admin_pricing_plans','select'),
--           has_table_privilege('anon','public.admin_template_overrides','select'),
--           has_table_privilege('authenticated','public.admin_template_overrides','select'),
--           has_table_privilege('anon','public.public_pricing_plans','select'),
--           has_table_privilege('authenticated','public.public_pricing_plans','select'),
--           has_table_privilege('anon','public.public_template_catalog','select'),
--           has_table_privilege('anon','public.public_template_overrides','select'),
--           has_table_privilege('service_role','public.public_tenant_stores','select'),
--           has_table_privilege('service_role','public.admin_pricing_plans','select');
-- 2. DTO keys for a real active slug (expected exactly:
--    approved_at, brand_name, custom_domain, features, is_live,
--    limits, payment_settings_json, shipping_rates_json, status,
--    store_config, store_epoch, subdomain, template_id,
--    updated_at; store_config has NO planTier and, when set on
--    the store, keeps logoFrameStyle / variantDecision /
--    variantsOverride / variantsEnabled / brandNiche /
--    storeLanguage; products have NO costPrice/sku/stock):
--    select array_agg(k order by k)
--      from jsonb_object_keys(public.get_public_store_by_slug('<slug>')) k;
-- 3. Clean null for unknown/non-active slugs (expected: null,
--    no error - 'kutla'/'kutla-studio' included when they are
--    not active tenant stores):
--    select public.get_public_store_by_slug('kutla'),
--           public.get_public_store_by_slug('kutla-studio'),
--           public.get_public_store_by_slug('');
-- 4. select tablename from pg_tables where schemaname='public'
--      and rowsecurity = false;  -- EXPECTED: 0 known tables
-- 5. select tablename, policyname, cmd from pg_policies
--     where schemaname='public' and permissive='PERMISSIVE'
--       and qual='true';
--    EXPECTED: only template_likes_stats SELECT.
-- 6. select id, public from storage.buckets;
--    -- receipts / order-receipts / support-attachments: false.
-- =====================================================================
