-- Sketch Order — WAVE 0 security lockdown (2026-12-16)
-- ============================================================
-- FINAL AUTHORITY for RLS policies, table/column grants, guard
-- triggers and the RPCs named below. Run this file LAST, after
-- schema.sql / admin-schema.sql / merchant-os-schema.sql /
-- referral*.sql / merchant-payments-migration.sql /
-- plan-upgrade-requests.sql / master-cloud-sync.sql.
-- Re-running any older file after this one can re-widen access
-- (older files name karimo07zsc@gmail.com as admin and grant
-- anon/authenticated direct writes); if that ever happens,
-- re-run this file and then supabase/verify-wave0-live.sql.
--
-- Closes (FULL_ATOMIC_AUDIT_REPORT.md): SEC-1, SEC-2, SEC-4,
-- SEC-5, SEC-8, SEC-17, SEC-18, SEC-26, SEC-30, SEC-32
-- (and the tenant_orders owner-update breadth next to SEC-30).
-- Adds: inventory columns + inventory_ledger,
-- transition_store_order_status(), promo_redemptions +
-- redeem_promo_code_for_order(), website_orders/admin_orders
-- last_resent_at CAS helper claim_website_order_resend().
--
-- IDEMPOTENT + ADDITIVE / POLICY-REPLACING ONLY:
--   * No DROP TABLE, no TRUNCATE, no DELETE of rows.
--   * DROP POLICY IF EXISTS / DROP TRIGGER IF EXISTS, REVOKE,
--     CREATE OR REPLACE FUNCTION/VIEW, ADD COLUMN IF NOT EXISTS
--     and CREATE TABLE IF NOT EXISTS (new ledger tables only).
--   * Every statement that touches an optional table/column is
--     guarded by to_regclass()/information_schema checks inside
--     DO blocks, so the file still runs if a prerequisite SQL
--     file was skipped on the live DB. A skipped prerequisite
--     means that table simply has nothing to lock down yet;
--     verify-wave0-live.sql reports what is missing.
--   * The only row UPDATEs are: (a) flipping the two receipt
--     buckets back to private if they were made public, and
--     (b) NONE for order/store data — in particular existing
--     tenant_orders are NOT backfilled to stock_applied=true
--     (see the inventory note at transition_store_order_status).
--
-- ============================================================
-- ORDER OF OPERATIONS — READ BEFORE APPLYING TO LIVE
-- ============================================================
-- This file intentionally breaks direct-browser write paths
-- that Wave 1 replaces with server endpoints. Applying it
-- before the Wave 1 code lands breaks, in order of impact:
--   1. Storefront checkout (SEC-4): anon/authenticated INSERT
--      into tenant_orders/store_orders is revoked and
--      increment_store_counters becomes service-role only.
--      There is NO server tenant-checkout endpoint yet, so
--      shopper orders would fall back to shopper-device
--      localStorage (merchant never sees them) until Wave 1
--      ships POST /api/store-checkout (service role) that
--      inserts the order, bumps counters and redeems promos.
--      => Land Wave 1 server checkout FIRST, or accept a
--         checkout outage window.
--   2. Website-order browser fallback (SEC-2/17): direct
--      INSERT/UPDATE (incl. receipt attach) on website_orders
--      and the admin_orders mirror insert are revoked. The
--      primary /api/orders/submit service path is unaffected;
--      only the fallbackDirectOrderSubmit leg dies (by design).
--   3. Owner/admin direct tenant_stores reads (SEC-18):
--      anon AND authenticated column grants exclude
--      owner_email/owner_phone/admin_notes (+ referral/reward
--      columns). Current client select('*') reads
--      (loadTenantStores/loadTenantStore/loadTenantStoresByOwnerEmail,
--      referral owner_email lookup, cloudSyncEngine owner_email,
--      admin backups) will return rows WITHOUT those columns
--      (or 42501 where a query filters/selects them explicitly),
--      so portal saves that upsert the whole row back will be
--      rejected by the guard trigger when owner_email would
--      change to NULL. Wave 1 must switch owner/admin reads to
--      public.owner_tenant_stores (full columns, owner-or-admin
--      filtered view created below) or a service-role API, and
--      public storefront reads to public.public_tenant_stores
--      with an explicit column list, and portal/admin store
--      saves must omit owner_email/owner_phone/privileged
--      columns from the upsert payload (excluded.* references
--      need SELECT on those columns) or move server-side.
--      After that switch, a
--      follow-up can revoke base-table SELECT from anon/
--      authenticated entirely (store_config JSONB is still
--      readable through the column grant until then — the view
--      strips known private keys, the base column cannot).
--   4. Promo admin UI + client redeem (SEC-8/32):
--      admin_promo_codes has no anon/authenticated SELECT and
--      redeem_promo_code is service-role only. Checkout
--      validation still works via validate_promo_code (exact
--      code RPC); the SELECT fallback and the browser redeem
--      die, and the admin promo list/save-return breaks until
--      Wave 1 moves promo admin + redeem into the API
--      (redeem_promo_code_for_order is ready for submit).
--   5. Admin backup restore (direct authenticated inserts
--      into website_orders/tenant_orders/store_orders and
--      promo select) breaks; backup READ of most tables still
--      works for the platform admin, tenant_stores read loses
--      owner columns per (3). Wave 1/4: server-side backup.
-- What keeps working unchanged: public storefront SELECT of
-- active stores (public columns), owner portal order-status
-- updates (status/notes only), deduct_stock/restore_stock
-- (owner-checked), validate_promo_code /
-- validate_referral_code, admin panel reads/writes on
-- admin_* tables as kelshafie8743@gmail.com, support chat
-- API (service role), referral/plan-upgrade APIs (service).
--
-- Platform admin is kelshafie8743@gmail.com ONLY
-- (lower(btrim(email)) comparison everywhere via
-- public.is_platform_admin()). karimo07zsc@gmail.com keeps
-- ordinary owner/customer access to its own rows only.
-- ============================================================

-- ============================================================
-- 1. Identity helpers (no table references; safe anywhere)
-- ============================================================
-- Claims are read from request.jwt.claims first (what PostgREST
-- sets), falling back to auth.jwt()/auth.role() when present.
-- Both are wrapped so a missing/blank setting can never raise
-- inside a policy or guard trigger (fail closed: no email,
-- role = current_user, is_platform_admin() = false).
create or replace function public.wave0_jwt_claims()
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_raw text := current_setting('request.jwt.claims', true);
  v_claims jsonb;
begin
  if v_raw is not null and btrim(v_raw) <> '' then
    begin
      v_claims := v_raw::jsonb;
      if jsonb_typeof(v_claims) = 'object' then
        return v_claims;
      end if;
    exception when others then
      null; -- malformed claims: fall through to auth.jwt()
    end;
  end if;
  begin
    return coalesce(auth.jwt(), '{}'::jsonb);
  exception when others then
    return '{}'::jsonb;
  end;
end;
$$;

create or replace function public.wave0_jwt_email()
returns text
language sql
stable
set search_path = public
as $$
  select lower(btrim(coalesce(public.wave0_jwt_claims() ->> 'email', '')));
$$;

create or replace function public.wave0_jwt_role()
returns text
language plpgsql
stable
set search_path = public
as $$
declare
  v_role text := lower(btrim(coalesce(public.wave0_jwt_claims() ->> 'role', '')));
begin
  if v_role <> '' then
    return v_role;
  end if;
  begin
    v_role := lower(btrim(coalesce(auth.role(), '')));
  exception when others then
    v_role := '';
  end;
  if v_role <> '' then
    return v_role;
  end if;
  return current_user::text;
end;
$$;

-- THE platform-admin predicate. Single email, case/space-proof.
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
set search_path = public
as $$
  select public.wave0_jwt_email() = 'kelshafie8743@gmail.com';
$$;

create or replace function public.wave0_is_service_role()
returns boolean
language sql
stable
set search_path = public
as $$
  select public.wave0_jwt_role() = 'service_role'
      or current_user::text = 'service_role';
$$;

-- Privileged writer for guard triggers: the service role (API),
-- the DB owner / SQL editor (postgres, supabase_admin), any
-- SECURITY DEFINER function owned by postgres (current_user
-- becomes the function owner inside it — those functions must
-- do their own authorization, and every such function is
-- re-asserted or swept in sections 10-12 below), or the
-- platform admin signed in as authenticated (admin approval
-- stamping still writes tenant_stores directly from the
-- browser until Wave 1 moves it server-side).
create or replace function public.wave0_is_privileged()
returns boolean
language sql
stable
set search_path = public
as $$
  select public.wave0_is_service_role()
      or current_user::text in ('postgres', 'supabase_admin', 'supabase_auth_admin')
      or session_user::text in ('postgres', 'supabase_admin')
      or public.is_platform_admin();
$$;

-- Policies/triggers evaluate these as the querying role, so
-- anon/authenticated need EXECUTE. They only ever reveal the
-- caller's own claims / a boolean.
revoke all on function public.wave0_jwt_claims() from public;
revoke all on function public.wave0_jwt_email() from public;
revoke all on function public.wave0_jwt_role() from public;
revoke all on function public.is_platform_admin() from public;
revoke all on function public.wave0_is_service_role() from public;
revoke all on function public.wave0_is_privileged() from public;
grant execute on function public.wave0_jwt_claims() to anon, authenticated, service_role;
grant execute on function public.wave0_jwt_email() to anon, authenticated, service_role;
grant execute on function public.wave0_jwt_role() to anon, authenticated, service_role;
grant execute on function public.is_platform_admin() to anon, authenticated, service_role;
grant execute on function public.wave0_is_service_role() to anon, authenticated, service_role;
grant execute on function public.wave0_is_privileged() to anon, authenticated, service_role;

-- SECURITY DEFINER existence/ownership probes for policies and
-- guard triggers. They exist because column grants (SEC-18/32)
-- deliberately remove SELECT on owner_email / admin_promo_codes
-- from authenticated, so an RLS policy or guard trigger that
-- subqueries those columns as the invoking user would die with
-- 42501 and break legitimate owner reads/writes. Each probe
-- answers one boolean about the caller's own identity or a
-- slug/code whose existence is already public (storefront slug
-- check, validate_promo_code); none returns row data.
create or replace function public.wave0_owns_store(p_store_slug text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.wave0_jwt_email() = '' then
    return false;
  end if;
  return exists (
    select 1 from public.tenant_stores s
     where s.subdomain = p_store_slug
       and lower(btrim(coalesce(s.owner_email, ''))) = public.wave0_jwt_email()
  );
exception when others then
  return false;
end;
$$;

create or replace function public.wave0_store_slug_exists(p_store_slug text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return exists (select 1 from public.tenant_stores s
                  where s.subdomain = p_store_slug);
exception when others then
  return false;
end;
$$;

create or replace function public.wave0_profile_exists(p_email text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return exists (select 1 from public.user_profiles p
                  where p.email = lower(btrim(coalesce(p_email, ''))));
exception when others then
  return false;
end;
$$;

create or replace function public.wave0_promo_code_exists(p_code text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return exists (select 1 from public.admin_promo_codes c
                  where upper(c.code) = upper(btrim(coalesce(p_code, ''))));
exception when others then
  return false;
end;
$$;

revoke all on function public.wave0_owns_store(text) from public, anon;
revoke all on function public.wave0_store_slug_exists(text) from public, anon;
revoke all on function public.wave0_profile_exists(text) from public, anon;
revoke all on function public.wave0_promo_code_exists(text) from public, anon;
grant execute on function public.wave0_owns_store(text) to authenticated, service_role;
grant execute on function public.wave0_store_slug_exists(text) to authenticated, service_role;
grant execute on function public.wave0_profile_exists(text) to authenticated, service_role;
grant execute on function public.wave0_promo_code_exists(text) to authenticated, service_role;

-- ============================================================
-- 2. Additive columns (guarded per table)
-- ============================================================
do $$
begin
  -- tenant_stores: privileged columns the guard pins. plan_id /
  -- referral_code / credited_referrals_count /
  -- bonus_template_unlocked / reward_claimed_type / admin_notes
  -- do not exist in any earlier SQL file (reward state lives on
  -- referral_template_claims, plan on plan_tier); they are added
  -- nullable/defaulted so the guard and the public-column grant
  -- have something concrete to exclude, and Wave 1 can start
  -- writing them server-side without another migration.
  if to_regclass('public.tenant_stores') is not null then
    execute $sql$
      alter table public.tenant_stores add column if not exists plan_id text;
      alter table public.tenant_stores add column if not exists referral_code text;
      alter table public.tenant_stores
        add column if not exists credited_referrals_count integer not null default 0;
      alter table public.tenant_stores
        add column if not exists bonus_template_unlocked boolean not null default false;
      alter table public.tenant_stores add column if not exists reward_claimed_type text;
      alter table public.tenant_stores add column if not exists admin_notes text;
      alter table public.tenant_stores
        add column if not exists payment_settings_json jsonb default '{}'::jsonb;
      alter table public.tenant_stores
        add column if not exists is_live boolean not null default false;
      alter table public.tenant_stores add column if not exists approved_at timestamptz;
      alter table public.tenant_stores add column if not exists rejection_reason text;
      alter table public.tenant_stores
        add column if not exists updated_at timestamptz not null default now();
    $sql$;
  end if;

  -- CAS cooldown columns (SEC-3 groundwork). master-cloud-sync
  -- already adds these; re-asserted so Wave 0 is self-sufficient.
  -- The null backfill is load-bearing: if the column pre-existed
  -- as nullable, add-if-not-exists no-ops and NULL rows survive —
  -- and the resend handler's CAS (resend_count = <prev>) never
  -- matches NULL, so those orders could never be resent. UPDATE
  -- touches NULL rows only (additive); last_resent_at NULL means
  -- "never resent" and is deliberately left alone.
  if to_regclass('public.website_orders') is not null then
    execute $sql$
      alter table public.website_orders
        add column if not exists resend_count integer not null default 0;
      alter table public.website_orders
        add column if not exists last_resent_at timestamptz;
      update public.website_orders set resend_count = 0
       where resend_count is null;
      alter table public.website_orders
        alter column resend_count set default 0;
    $sql$;
  end if;
  if to_regclass('public.admin_orders') is not null then
    execute $sql$
      alter table public.admin_orders
        add column if not exists resend_count integer not null default 0;
      alter table public.admin_orders
        add column if not exists last_resent_at timestamptz;
      update public.admin_orders set resend_count = 0
       where resend_count is null;
      alter table public.admin_orders
        alter column resend_count set default 0;
    $sql$;
  end if;

  -- user_profiles: privileged columns the guard pins. role /
  -- is_admin do not exist yet; added defaulted so no client can
  -- ever mint them and Wave 1 can rely on their presence.
  if to_regclass('public.user_profiles') is not null then
    execute $sql$
      alter table public.user_profiles add column if not exists google_sub text;
      alter table public.user_profiles
        add column if not exists purchased_templates jsonb not null default '[]'::jsonb;
      alter table public.user_profiles
        add column if not exists role text not null default 'customer';
      alter table public.user_profiles
        add column if not exists is_admin boolean not null default false;
    $sql$;
  end if;

  -- Inventory state on the real shopper-order table.
  -- Vocabulary (aligned with checkout + merchant-order-status):
  --   'deducted' — quantities are out of the catalog (checkout
  --                deducts at placement and stamps this);
  --   'restored' — a cancel put them back, exactly once;
  --   'none'     — recorded as never deducted;
  --   NULL       — legacy row, no recorded state: readers treat it
  --                as deducted iff confirmed/shipped/delivered or
  --                stock_applied (the old portal deducted on
  --                confirm). Deliberately NO default and NO blind
  --                backfill — stamping legacy rows would phantom-
  --                restore/deduct orders whose real stock history
  --                is unknown.
  if to_regclass('public.tenant_orders') is not null then
    execute $sql$
      alter table public.tenant_orders
        add column if not exists stock_applied boolean not null default false;
      alter table public.tenant_orders
        add column if not exists stock_state text;
      alter table public.tenant_orders
        alter column stock_state drop default;
      alter table public.tenant_orders
        alter column stock_state drop not null;
      alter table public.tenant_orders
        add column if not exists stock_version integer not null default 0;
      alter table public.tenant_orders
        add column if not exists stock_updated_at timestamptz;
      alter table public.tenant_orders add column if not exists payment_receipt_url text;
      alter table public.tenant_orders add column if not exists payment_reference text;
      alter table public.tenant_orders add column if not exists notes text;
    $sql$;
    -- Translate the pre-alignment vocabulary if an earlier draft of
    -- this file ever ran; 'not_applied' meant "unknown", so it
    -- becomes NULL (legacy), never a guessed state.
    execute $sql$
      update public.tenant_orders set stock_state = 'deducted'
       where stock_state = 'applied';
      update public.tenant_orders set stock_state = null
       where stock_state = 'not_applied';
      alter table public.tenant_orders
        drop constraint if exists tenant_orders_stock_state_check;
      alter table public.tenant_orders
        add constraint tenant_orders_stock_state_check
        check (stock_state is null
               or stock_state in ('deducted', 'restored', 'none'));
    $sql$;
  end if;

  -- Same inventory state on the Merchant-OS mirror (it already
  -- has stock_applied from merchant-os-schema.sql).
  if to_regclass('public.store_orders') is not null then
    execute $sql$
      alter table public.store_orders
        add column if not exists stock_applied boolean not null default false;
      alter table public.store_orders
        add column if not exists stock_state text;
      alter table public.store_orders
        alter column stock_state drop default;
      alter table public.store_orders
        alter column stock_state drop not null;
      alter table public.store_orders
        add column if not exists stock_version integer not null default 0;
      alter table public.store_orders
        add column if not exists stock_updated_at timestamptz;
      alter table public.store_orders add column if not exists payment_receipt_url text;
      alter table public.store_orders add column if not exists payment_reference text;
    $sql$;
    execute $sql$
      update public.store_orders set stock_state = 'deducted'
       where stock_state = 'applied';
      update public.store_orders set stock_state = null
       where stock_state = 'not_applied';
      alter table public.store_orders
        drop constraint if exists store_orders_stock_state_check;
      alter table public.store_orders
        add constraint store_orders_stock_state_check
        check (stock_state is null
               or stock_state in ('deducted', 'restored', 'none'));
    $sql$;
  end if;

  -- Ledger columns on the existing Merchant-OS log table so
  -- transition_store_order_status can mirror into it.
  if to_regclass('public.inventory_logs') is not null then
    execute $sql$
      alter table public.inventory_logs add column if not exists tenant_order_id uuid;
      alter table public.inventory_logs add column if not exists stock_state text;
      alter table public.inventory_logs add column if not exists stock_version integer;
    $sql$;
  end if;
end $$;

-- ============================================================
-- 3. New ledger tables (additive; RLS on from birth)
-- ============================================================
-- inventory_ledger: one row per product/variant per stock
-- transition, written ONLY by transition_store_order_status
-- (security definer). delta is the ACTUAL applied delta after
-- clamping at zero, so a later restore returns exactly what
-- was taken (FLOW-44 phantom-stock fix). The unique key makes
-- a retried transition for the same stock_version a no-op at
-- the ledger level as well as the order-row level.
create table if not exists public.inventory_ledger (
  id uuid primary key default gen_random_uuid(),
  store_slug text not null,
  tenant_order_id uuid,
  order_display_id text,
  product_key text not null,
  variant_key text not null default '',
  direction text not null check (direction in ('deduct', 'restore')),
  qty_requested integer not null default 0,
  delta integer not null default 0,
  balance_after integer,
  stock_version integer not null default 0,
  created_at timestamptz not null default now(),
  unique (store_slug, order_display_id, stock_version, product_key, variant_key)
);
create index if not exists inventory_ledger_store_idx
  on public.inventory_ledger (store_slug, created_at desc);
create index if not exists inventory_ledger_order_idx
  on public.inventory_ledger (store_slug, order_display_id, stock_version);

alter table public.inventory_ledger enable row level security;
revoke all on public.inventory_ledger from anon;
revoke insert, update, delete on public.inventory_ledger from authenticated;
grant select on public.inventory_ledger to authenticated;
grant all on public.inventory_ledger to postgres, service_role;
drop policy if exists "owner or admin read inventory_ledger" on public.inventory_ledger;
do $$
begin
  if to_regclass('public.tenant_stores') is not null then
    execute $sql$
      create policy "owner or admin read inventory_ledger"
        on public.inventory_ledger for select to authenticated
        using (
          public.is_platform_admin()
          or public.wave0_owns_store(inventory_ledger.store_slug)
        )
    $sql$;
  else
    execute $sql$
      create policy "owner or admin read inventory_ledger"
        on public.inventory_ledger for select to authenticated
        using (public.is_platform_admin())
    $sql$;
  end if;
end $$;

-- promo_redemptions: one row per (order) promo redemption.
-- redeem_promo_code_for_order claims the row and increments
-- admin_promo_codes.used_count in the same transaction, so a
-- retried submit can never double-spend a use (FLOW-2/3).
create table if not exists public.promo_redemptions (
  id uuid primary key default gen_random_uuid(),
  promo_code text not null,
  order_code text not null unique,
  discount_pct numeric,
  redeemed_at timestamptz not null default now()
);
create index if not exists promo_redemptions_code_idx
  on public.promo_redemptions (upper(promo_code), redeemed_at desc);

alter table public.promo_redemptions enable row level security;
revoke all on public.promo_redemptions from anon;
revoke insert, update, delete on public.promo_redemptions from authenticated;
grant select on public.promo_redemptions to authenticated;
grant all on public.promo_redemptions to postgres, service_role;
drop policy if exists "admin read promo_redemptions" on public.promo_redemptions;
create policy "admin read promo_redemptions"
  on public.promo_redemptions for select to authenticated
  using (public.is_platform_admin());

-- ============================================================
-- 4. tenant_stores — SEC-1 (self-activate Pro) + SEC-18
--    (anon enumeration of owner_email/owner_phone/config)
-- ============================================================
-- Guard trigger: non-privileged writers (owner authenticated,
-- anon) may edit operational fields only. Privileged fields
-- must arrive at safe defaults on INSERT and must not CHANGE
-- on UPDATE (unchanged whole-row upserts from the portal keep
-- working). Counters may not decrease (stale-save protection);
-- increasing them is display-only and left to the merge logic.
-- Upsert subtlety: BEFORE INSERT fires for INSERT ... ON
-- CONFLICT DO UPDATE even when the row exists, so the insert
-- arm first checks whether the subdomain already exists — if
-- it does, the UPDATE arm below is the real gate (privileged
-- values must match the stored row); if it does not, safe
-- defaults are enforced. A plain INSERT of an existing slug
-- still dies on the unique constraint as before.
do $$
begin
  if to_regclass('public.tenant_stores') is null then
    raise notice 'wave0: tenant_stores missing, skipping section 4';
    return;
  end if;

  execute $sql$
    create or replace function public.wave0_guard_tenant_stores()
    returns trigger
    language plpgsql
    set search_path = public
    as $fn$
    begin
      if public.wave0_is_privileged() then
        return new;
      end if;

      if tg_op = 'INSERT' then
        -- Existing slug => this is the insert arm of an upsert;
        -- the update arm will compare against the stored row.
        if public.wave0_store_slug_exists(new.subdomain) then
          return new;
        end if;
        if lower(btrim(coalesce(new.owner_email, ''))) <> public.wave0_jwt_email()
           or public.wave0_jwt_email() = '' then
          raise exception 'tenant_stores: owner_email must match the signed-in owner'
            using errcode = '42501';
        end if;
        if coalesce(new.status, 'pending') <> 'pending'
           or coalesce(new.plan_tier, 'standard') <> 'standard'
           or new.plan_id is not null
           or coalesce(new.is_live, false) <> false
           or new.approved_at is not null
           or new.rejection_reason is not null
           or new.admin_notes is not null
           or new.referral_code is not null
           or coalesce(new.credited_referrals_count, 0) <> 0
           or coalesce(new.bonus_template_unlocked, false) <> false
           or new.reward_claimed_type is not null
           or coalesce(new.sales_total, 0) <> 0
           or coalesce(new.orders_count, 0) <> 0 then
          raise exception 'tenant_stores: privileged fields are server-managed'
            using errcode = '42501';
        end if;
        return new;
      end if;

      -- UPDATE: privileged fields are immutable for owners.
      if new.subdomain is distinct from old.subdomain
         or new.tenant_id is distinct from old.tenant_id
         or new.status is distinct from old.status
         or new.plan_tier is distinct from old.plan_tier
         or new.plan_id is distinct from old.plan_id
         or lower(btrim(coalesce(new.owner_email, '')))
              is distinct from lower(btrim(coalesce(old.owner_email, '')))
         or new.is_live is distinct from old.is_live
         or new.approved_at is distinct from old.approved_at
         or new.rejection_reason is distinct from old.rejection_reason
         or new.admin_notes is distinct from old.admin_notes
         or new.referral_code is distinct from old.referral_code
         or new.credited_referrals_count is distinct from old.credited_referrals_count
         or new.bonus_template_unlocked is distinct from old.bonus_template_unlocked
         or new.reward_claimed_type is distinct from old.reward_claimed_type
         or new.created_at is distinct from old.created_at then
        raise exception 'tenant_stores: privileged fields are server-managed'
          using errcode = '42501';
      end if;
      if coalesce(new.sales_total, 0) < coalesce(old.sales_total, 0)
         or coalesce(new.orders_count, 0) < coalesce(old.orders_count, 0) then
        raise exception 'tenant_stores: sales counters cannot decrease'
          using errcode = '42501';
      end if;
      return new;
    end;
    $fn$;
    revoke all on function public.wave0_guard_tenant_stores() from public, anon, authenticated;
    -- aaa_ prefix: BEFORE triggers fire alphabetically, so the
    -- guard runs before tenant_stores_sync_live derives is_live.
    drop trigger if exists aaa_wave0_guard_tenant_stores on public.tenant_stores;
    create trigger aaa_wave0_guard_tenant_stores
      before insert or update on public.tenant_stores
      for each row execute function public.wave0_guard_tenant_stores();
  $sql$;

  execute $sql$
    alter table public.tenant_stores enable row level security;

    drop policy if exists "anon can read active stores" on public.tenant_stores;
    create policy "anon can read active stores"
      on public.tenant_stores for select to anon
      using (status = 'active');
    drop policy if exists "authenticated can read active stores" on public.tenant_stores;
    create policy "authenticated can read active stores"
      on public.tenant_stores for select to authenticated
      using (status = 'active');
    drop policy if exists "owner or admin can read tenant stores" on public.tenant_stores;
    create policy "owner or admin can read tenant stores"
      on public.tenant_stores for select to authenticated
      using (
        public.is_platform_admin()
        or (public.wave0_jwt_email() <> ''
            and lower(btrim(coalesce(owner_email, ''))) = public.wave0_jwt_email())
      );
    drop policy if exists "owner read own tenant_stores" on public.tenant_stores;
    create policy "owner read own tenant_stores"
      on public.tenant_stores for select to authenticated
      using (
        public.wave0_jwt_email() <> ''
        and lower(btrim(coalesce(owner_email, ''))) = public.wave0_jwt_email()
      );
    drop policy if exists "owner or admin can insert tenant stores" on public.tenant_stores;
    create policy "owner or admin can insert tenant stores"
      on public.tenant_stores for insert to authenticated
      with check (
        public.is_platform_admin()
        or (public.wave0_jwt_email() <> ''
            and lower(btrim(coalesce(owner_email, ''))) = public.wave0_jwt_email())
      );
    drop policy if exists "owner or admin can update tenant stores" on public.tenant_stores;
    create policy "owner or admin can update tenant stores"
      on public.tenant_stores for update to authenticated
      using (
        public.is_platform_admin()
        or (public.wave0_jwt_email() <> ''
            and lower(btrim(coalesce(owner_email, ''))) = public.wave0_jwt_email())
      )
      with check (
        public.is_platform_admin()
        or (public.wave0_jwt_email() <> ''
            and lower(btrim(coalesce(owner_email, ''))) = public.wave0_jwt_email())
      );
    drop policy if exists "anon can update active store fields" on public.tenant_stores;
    drop policy if exists "admin full access tenant_stores" on public.tenant_stores;
    create policy "admin full access tenant_stores"
      on public.tenant_stores for all to authenticated
      using (public.is_platform_admin())
      with check (public.is_platform_admin());
  $sql$;

  -- Column grants (SEC-18): public columns only for anon AND
  -- authenticated. Excluded: owner_email, owner_phone,
  -- admin_notes, rejection_reason, plan_id, referral_code,
  -- credited_referrals_count, bonus_template_unlocked,
  -- reward_claimed_type. INSERT/UPDATE/DELETE stay table-level
  -- for authenticated (RLS + guard trigger decide); anon gets
  -- nothing but the public-column SELECT. NOTE: store_config
  -- and payment_settings_json stay readable — the storefront
  -- renders from them and checkout needs the merchant payment
  -- numbers; private keys inside store_config are stripped by
  -- public_tenant_stores below, and Wave 1 should move public
  -- reads to that view and then revoke base SELECT entirely.
  execute 'revoke all on public.tenant_stores from anon';
  execute 'revoke all on public.tenant_stores from authenticated';
  declare
    v_col text;
  begin
    foreach v_col in array array[
      'tenant_id','subdomain','brand_name','owner_name','plan_tier',
      'status','template_id','store_config','created_at','sales_total',
      'orders_count','custom_domain','vercel_status',
      'payment_settings_json','is_live','approved_at','updated_at'
    ] loop
      if exists (select 1 from information_schema.columns
                  where table_schema = 'public'
                    and table_name = 'tenant_stores'
                    and column_name = v_col) then
        execute format(
          'grant select (%I) on public.tenant_stores to anon, authenticated', v_col);
      end if;
    end loop;
  end;
  execute 'grant insert, update, delete on public.tenant_stores to authenticated';
  execute 'grant all on public.tenant_stores to postgres, service_role';

  -- Public storefront view: active stores, public columns,
  -- known private store_config keys stripped. Wave 1 target
  -- for loadTenantStore/loadTenantStores (explicit columns).
  execute $sql$
    create or replace view public.public_tenant_stores as
    select
      tenant_id, subdomain, brand_name, owner_name, plan_tier,
      status, template_id,
      (coalesce(store_config, '{}'::jsonb)
        - 'ownerEmail' - 'owner_email' - 'ownerPhone' - 'owner_phone'
        - 'adminNotes' - 'admin_notes') as store_config,
      created_at, sales_total, orders_count, custom_domain,
      vercel_status, payment_settings_json, is_live, approved_at,
      updated_at
    from public.tenant_stores
    where status = 'active';
    revoke all on public.public_tenant_stores from public;
    grant select on public.public_tenant_stores to anon, authenticated, service_role;
  $sql$;

  -- Owner/admin view: full row, filtered to the caller's own
  -- stores (platform admin sees all). Runs with the view
  -- owner's rights (security_invoker off, the default) so the
  -- base-table column grants do not apply; the WHERE clause is
  -- the gate. Wave 1 target for portal/admin/referral reads.
  execute $sql$
    create or replace view public.owner_tenant_stores as
    select *
    from public.tenant_stores
    where public.is_platform_admin()
       or (public.wave0_jwt_email() <> ''
           and lower(btrim(coalesce(owner_email, ''))) = public.wave0_jwt_email());
    revoke all on public.owner_tenant_stores from public, anon;
    grant select on public.owner_tenant_stores to authenticated, service_role;
  $sql$;
end $$;

-- ============================================================
-- 5. website_orders / admin_orders / admin_custom_quotes
--    SEC-2 (client-forged orders) + SEC-17 (receipt-column
--    overwrite policy using(true))
-- ============================================================
-- Direct browser INSERT/UPDATE is revoked for anon AND
-- authenticated. Orders are created/updated by the service
-- role through /api/orders/* only. Authenticated keeps SELECT
-- (owner-read own + admin full via RLS) and DELETE (admin
-- policy only — owners match no delete policy).
do $$
begin
  if to_regclass('public.website_orders') is not null then
    execute $sql$
      alter table public.website_orders enable row level security;
      drop policy if exists "anon can insert website orders" on public.website_orders;
      drop policy if exists "authenticated can insert website orders" on public.website_orders;
      drop policy if exists "anon can attach receipt to website order" on public.website_orders;
      drop policy if exists "authenticated can attach receipt to website order" on public.website_orders;
      drop policy if exists "owner read own website_orders" on public.website_orders;
      create policy "owner read own website_orders"
        on public.website_orders for select to authenticated
        using (
          public.wave0_jwt_email() <> ''
          and lower(btrim(coalesce(customer_email, ''))) = public.wave0_jwt_email()
        );
      drop policy if exists "admin full access website_orders" on public.website_orders;
      create policy "admin full access website_orders"
        on public.website_orders for all to authenticated
        using (public.is_platform_admin())
        with check (public.is_platform_admin());
      revoke all on public.website_orders from anon;
      revoke insert, update on public.website_orders from authenticated;
      grant select, delete on public.website_orders to authenticated;
      grant all on public.website_orders to postgres, service_role;
    $sql$;
  end if;

  if to_regclass('public.admin_orders') is not null then
    execute $sql$
      alter table public.admin_orders enable row level security;
      drop policy if exists "public can insert pending admin orders" on public.admin_orders;
      drop policy if exists "owner read own admin_orders" on public.admin_orders;
      create policy "owner read own admin_orders"
        on public.admin_orders for select to authenticated
        using (
          public.wave0_jwt_email() <> ''
          and lower(btrim(coalesce(customer_email, ''))) = public.wave0_jwt_email()
        );
      drop policy if exists "admin full access admin_orders" on public.admin_orders;
      create policy "admin full access admin_orders"
        on public.admin_orders for all to authenticated
        using (public.is_platform_admin())
        with check (public.is_platform_admin());
      revoke all on public.admin_orders from anon;
      grant select, insert, update, delete on public.admin_orders to authenticated;
      grant all on public.admin_orders to postgres, service_role;
    $sql$;
  end if;

  if to_regclass('public.admin_custom_quotes') is not null then
    execute $sql$
      alter table public.admin_custom_quotes enable row level security;
      drop policy if exists "public can insert pending custom quotes" on public.admin_custom_quotes;
      drop policy if exists "admin full access admin_custom_quotes" on public.admin_custom_quotes;
      create policy "admin full access admin_custom_quotes"
        on public.admin_custom_quotes for all to authenticated
        using (public.is_platform_admin())
        with check (public.is_platform_admin());
      revoke all on public.admin_custom_quotes from anon;
      grant select, insert, update, delete on public.admin_custom_quotes to authenticated;
      grant all on public.admin_custom_quotes to postgres, service_role;
    $sql$;
  end if;
end $$;

-- Atomic resend-cooldown claim (SEC-3 groundwork): a single
-- UPDATE ... WHERE last_resent_at is old enough is the CAS —
-- two concurrent resends cannot both win, and a missing order
-- or an active cooldown both return false (fail closed).
-- Service-role only; Wave 1 resend must claim BEFORE rebuilding
-- or emailing anything. Mirrors the stamp onto admin_orders.
create or replace function public.claim_website_order_resend(
  p_order_code text,
  p_cooldown_seconds integer default 300
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := btrim(coalesce(p_order_code, ''));
  v_cooldown integer := greatest(0, coalesce(p_cooldown_seconds, 300));
  v_claimed boolean := false;
begin
  if v_code = '' or to_regclass('public.website_orders') is null then
    return false;
  end if;
  update public.website_orders
     set last_resent_at = now(),
         resend_count = coalesce(resend_count, 0) + 1
   where display_id = v_code
     and (last_resent_at is null
          or last_resent_at < now() - make_interval(secs => v_cooldown));
  v_claimed := found;
  if v_claimed and to_regclass('public.admin_orders') is not null then
    update public.admin_orders
       set last_resent_at = now(),
           resend_count = coalesce(resend_count, 0) + 1
     where order_code = v_code;
  end if;
  return v_claimed;
end;
$$;
revoke all on function public.claim_website_order_resend(text, integer)
  from public, anon, authenticated;
grant execute on function public.claim_website_order_resend(text, integer)
  to service_role;

-- Admin website-order status RPC, re-asserted with the single
-- platform admin (SEC-26: older copies named karimo07zsc too).
-- Authenticated may execute; the body refuses non-admins.
do $$
begin
  if to_regclass('public.website_orders') is not null then
    execute $sql$
      create or replace function public.admin_update_website_order_status(
        p_order_id uuid,
        p_status text,
        p_approved_at timestamptz default null
      ) returns boolean
      language plpgsql
      security definer
      set search_path = public
      as $fn$
      begin
        if not public.is_platform_admin() then
          raise exception 'not admin' using errcode = '42501';
        end if;
        update public.website_orders
           set status = p_status,
               approved_at = coalesce(p_approved_at, approved_at)
         where id = p_order_id;
        return found;
      end;
      $fn$;
      revoke all on function public.admin_update_website_order_status(uuid, text, timestamptz)
        from public, anon;
      grant execute on function public.admin_update_website_order_status(uuid, text, timestamptz)
        to authenticated, service_role;
    $sql$;
  end if;
end $$;

-- ============================================================
-- 6. tenant_orders / store_orders / Merchant-OS tables
--    SEC-4 (client-priced checkout insert) + owner-update breadth
-- ============================================================
-- Shopper INSERT is revoked for anon AND authenticated:
-- orders enter through the Wave 1 service-role checkout only.
-- Owners keep SELECT (own store) and UPDATE of operational
-- columns only (status, notes, payment receipt/reference),
-- enforced by column grants AND a guard trigger (defence in
-- depth if a later grant widens). Money/items/customer/stock
-- fields are immutable for non-privileged writers. Direct
-- status updates remain possible for the owner but do NOT move
-- stock — Wave 1 portal must call
-- transition_store_order_status() instead (section 11).
do $$
begin
  if to_regclass('public.tenant_orders') is not null
     and to_regclass('public.tenant_stores') is not null then
    execute $sql$
      create or replace function public.wave0_guard_tenant_orders()
      returns trigger
      language plpgsql
      set search_path = public
      as $fn$
      begin
        if public.wave0_is_privileged() then
          return new;
        end if;
        if tg_op = 'INSERT' then
          raise exception 'tenant_orders: orders are created by the server checkout'
            using errcode = '42501';
        end if;
        if new.id is distinct from old.id
           or new.display_id is distinct from old.display_id
           or new.tenant_subdomain is distinct from old.tenant_subdomain
           or new.created_at is distinct from old.created_at
           or new.customer_name is distinct from old.customer_name
           or new.customer_phone is distinct from old.customer_phone
           or new.customer_governorate is distinct from old.customer_governorate
           or new.customer_address is distinct from old.customer_address
           or new.items is distinct from old.items
           or new.total_amount is distinct from old.total_amount
           or new.payment_method is distinct from old.payment_method
           or new.stock_applied is distinct from old.stock_applied
           or new.stock_state is distinct from old.stock_state
           or new.stock_version is distinct from old.stock_version
           or new.stock_updated_at is distinct from old.stock_updated_at then
          raise exception 'tenant_orders: only status/notes/payment fields are owner-editable'
            using errcode = '42501';
        end if;
        return new;
      end;
      $fn$;
      revoke all on function public.wave0_guard_tenant_orders() from public, anon, authenticated;
      drop trigger if exists aaa_wave0_guard_tenant_orders on public.tenant_orders;
      create trigger aaa_wave0_guard_tenant_orders
        before insert or update on public.tenant_orders
        for each row execute function public.wave0_guard_tenant_orders();

      alter table public.tenant_orders enable row level security;
      drop policy if exists "anon can insert tenant orders" on public.tenant_orders;
      drop policy if exists "authenticated can insert tenant orders" on public.tenant_orders;
      drop policy if exists "anon can read orders of active stores" on public.tenant_orders;
      drop policy if exists "anon can update tenant order status" on public.tenant_orders;
      drop policy if exists "owner or admin can read tenant orders" on public.tenant_orders;
      create policy "owner or admin can read tenant orders"
        on public.tenant_orders for select to authenticated
        using (
          public.is_platform_admin()
          or public.wave0_owns_store(tenant_orders.tenant_subdomain)
        );
      drop policy if exists "owner or admin can update tenant order status" on public.tenant_orders;
      create policy "owner or admin can update tenant order status"
        on public.tenant_orders for update to authenticated
        using (
          public.is_platform_admin()
          or public.wave0_owns_store(tenant_orders.tenant_subdomain)
        )
        with check (
          public.is_platform_admin()
          or public.wave0_owns_store(tenant_orders.tenant_subdomain)
        );
      drop policy if exists "admin full access tenant_orders" on public.tenant_orders;
      create policy "admin full access tenant_orders"
        on public.tenant_orders for all to authenticated
        using (public.is_platform_admin())
        with check (public.is_platform_admin());

      revoke all on public.tenant_orders from anon;
      revoke all on public.tenant_orders from authenticated;
      grant select on public.tenant_orders to authenticated;
      grant update (status, notes, payment_receipt_url, payment_reference)
        on public.tenant_orders to authenticated;
      grant all on public.tenant_orders to postgres, service_role;
    $sql$;
  end if;

  if to_regclass('public.store_orders') is not null
     and to_regclass('public.tenant_stores') is not null then
    execute $sql$
      create or replace function public.wave0_guard_store_orders()
      returns trigger
      language plpgsql
      set search_path = public
      as $fn$
      begin
        if public.wave0_is_privileged() then
          return new;
        end if;
        if tg_op = 'INSERT' then
          raise exception 'store_orders: mirror rows are created by the server'
            using errcode = '42501';
        end if;
        if new.id is distinct from old.id
           or new.store_subdomain is distinct from old.store_subdomain
           or new.tenant_order_id is distinct from old.tenant_order_id
           or new.display_id is distinct from old.display_id
           or new.items is distinct from old.items
           or new.total_amount is distinct from old.total_amount
           or new.cogs_total is distinct from old.cogs_total
           or new.net_profit is distinct from old.net_profit
           or new.stock_applied is distinct from old.stock_applied
           or new.stock_state is distinct from old.stock_state
           or new.stock_version is distinct from old.stock_version
           or new.stock_updated_at is distinct from old.stock_updated_at
           or new.created_at is distinct from old.created_at then
          raise exception 'store_orders: only status/payment fields are owner-editable'
            using errcode = '42501';
        end if;
        return new;
      end;
      $fn$;
      revoke all on function public.wave0_guard_store_orders() from public, anon, authenticated;
      drop trigger if exists aaa_wave0_guard_store_orders on public.store_orders;
      create trigger aaa_wave0_guard_store_orders
        before insert or update on public.store_orders
        for each row execute function public.wave0_guard_store_orders();
    $sql$;
  end if;

  -- Merchant-OS tables: owner-or-admin (single admin), anon
  -- nothing. inventory_logs becomes read-only for owners (the
  -- stock RPCs write it as security definer); store_orders
  -- owner writes narrow to operational columns.
  declare
    v_table text;
  begin
    foreach v_table in array array[
      'store_categories','store_products','store_orders',
      'inventory_logs','store_expenses'
    ] loop
      if to_regclass('public.' || v_table) is not null
         and to_regclass('public.tenant_stores') is not null then
        execute format('alter table public.%I enable row level security', v_table);
        execute format(
          'drop policy if exists "owner or admin merchant os" on public.%I', v_table);
        execute format($f$
          create policy "owner or admin merchant os" on public.%I
            for all to authenticated
            using (
              public.is_platform_admin()
              or public.wave0_owns_store(%I.store_subdomain)
            )
            with check (
              public.is_platform_admin()
              or public.wave0_owns_store(%I.store_subdomain)
            )
        $f$, v_table, v_table, v_table);
        execute format('revoke all on public.%I from anon', v_table);
        execute format('grant all on public.%I to postgres, service_role', v_table);
        if v_table = 'inventory_logs' then
          execute 'revoke all on public.inventory_logs from authenticated';
          execute 'grant select on public.inventory_logs to authenticated';
        elsif v_table = 'store_orders' then
          execute 'revoke all on public.store_orders from authenticated';
          execute 'grant select on public.store_orders to authenticated';
          execute $g$
            grant update (status, payment_receipt_url, payment_reference)
              on public.store_orders to authenticated
          $g$;
        else
          execute format(
            'grant select, insert, update, delete on public.%I to authenticated', v_table);
        end if;
      end if;
    end loop;
  end;
end $$;

-- ============================================================
-- 7. user_profiles / user_state — SEC-5 (forge
--    purchased_templates / google_sub / role / is_admin)
-- ============================================================
-- Owners may edit their own profile fields (name, avatar,
-- phone, governorate, niche, favorites, drafts,
-- last_active_template) but privileged fields must arrive at
-- safe defaults on INSERT and must not CHANGE on UPDATE.
-- Same upsert subtlety as tenant_stores: an existing email
-- means the update arm is the gate.
do $$
begin
  if to_regclass('public.user_profiles') is not null then
    execute $sql$
      create or replace function public.wave0_guard_user_profiles()
      returns trigger
      language plpgsql
      set search_path = public
      as $fn$
      begin
        if public.wave0_is_privileged() then
          return new;
        end if;
        if tg_op = 'INSERT' then
          if public.wave0_profile_exists(new.email) then
            return new;
          end if;
          if lower(btrim(new.email)) <> public.wave0_jwt_email()
             or public.wave0_jwt_email() = '' then
            raise exception 'user_profiles: email must match the signed-in owner'
              using errcode = '42501';
          end if;
          if new.google_sub is not null
             or coalesce(new.purchased_templates, '[]'::jsonb) <> '[]'::jsonb
             or coalesce(new.role, 'customer') <> 'customer'
             or coalesce(new.is_admin, false) <> false then
            raise exception 'user_profiles: privileged fields are server-managed'
              using errcode = '42501';
          end if;
          return new;
        end if;
        if lower(btrim(new.email)) is distinct from lower(btrim(old.email))
           or new.google_sub is distinct from old.google_sub
           or new.purchased_templates is distinct from old.purchased_templates
           or new.role is distinct from old.role
           or new.is_admin is distinct from old.is_admin
           or new.created_at is distinct from old.created_at then
          raise exception 'user_profiles: privileged fields are server-managed'
            using errcode = '42501';
        end if;
        return new;
      end;
      $fn$;
      revoke all on function public.wave0_guard_user_profiles() from public, anon, authenticated;
      drop trigger if exists aaa_wave0_guard_user_profiles on public.user_profiles;
      create trigger aaa_wave0_guard_user_profiles
        before insert or update on public.user_profiles
        for each row execute function public.wave0_guard_user_profiles();

      alter table public.user_profiles enable row level security;
      drop policy if exists "owner read own profile" on public.user_profiles;
      create policy "owner read own profile" on public.user_profiles
        for select to authenticated
        using (public.wave0_jwt_email() <> '' and email = public.wave0_jwt_email());
      drop policy if exists "owner insert own profile" on public.user_profiles;
      create policy "owner insert own profile" on public.user_profiles
        for insert to authenticated
        with check (public.wave0_jwt_email() <> '' and email = public.wave0_jwt_email());
      drop policy if exists "owner update own profile" on public.user_profiles;
      create policy "owner update own profile" on public.user_profiles
        for update to authenticated
        using (public.wave0_jwt_email() <> '' and email = public.wave0_jwt_email())
        with check (public.wave0_jwt_email() <> '' and email = public.wave0_jwt_email());
      drop policy if exists "admin full access user_profiles" on public.user_profiles;
      create policy "admin full access user_profiles" on public.user_profiles
        for all to authenticated
        using (public.is_platform_admin())
        with check (public.is_platform_admin());
      revoke all on public.user_profiles from anon;
      revoke delete on public.user_profiles from authenticated;
      grant select, insert, update on public.user_profiles to authenticated;
      grant all on public.user_profiles to postgres, service_role;
    $sql$;
  end if;

  if to_regclass('public.user_state') is not null then
    execute $sql$
      alter table public.user_state enable row level security;
      drop policy if exists "owner manages own user_state" on public.user_state;
      create policy "owner manages own user_state" on public.user_state
        for all to authenticated
        using (public.wave0_jwt_email() <> ''
               and lower(btrim(email)) = public.wave0_jwt_email())
        with check (public.wave0_jwt_email() <> ''
                    and lower(btrim(email)) = public.wave0_jwt_email());
      drop policy if exists "admin reads user_state" on public.user_state;
      create policy "admin reads user_state" on public.user_state
        for select to authenticated
        using (public.is_platform_admin());
      revoke all on public.user_state from anon;
      grant select, insert, update, delete on public.user_state to authenticated;
      grant all on public.user_state to postgres, service_role;
    $sql$;
  end if;
end $$;

-- ============================================================
-- 8. Promo codes + store counters — SEC-8, SEC-30, SEC-32
-- ============================================================
-- Real table name is admin_promo_codes (there is no
-- promo_codes table). No anon/authenticated SELECT: codes are
-- validated by exact-code RPC only, never enumerated.
-- Authenticated keeps INSERT/UPDATE/DELETE grants but the only
-- policy is platform-admin, so merchants cannot write either;
-- the admin UI's list/returning-select breaks until Wave 1
-- (see header). used_count may only move via the service-role
-- redeem RPCs — even the admin browser cannot rewrite it
-- (FLOW-54 stale-save overwrite), it must stay unchanged on
-- admin upserts and 0 on admin inserts.
do $$
begin
  if to_regclass('public.admin_promo_codes') is not null then
    execute $sql$
      create or replace function public.wave0_guard_admin_promo_codes()
      returns trigger
      language plpgsql
      set search_path = public
      as $fn$
      begin
        if public.wave0_is_service_role()
           or current_user::text in ('postgres', 'supabase_admin', 'supabase_auth_admin')
           or session_user::text in ('postgres', 'supabase_admin') then
          return new;
        end if;
        if tg_op = 'INSERT' then
          if public.wave0_promo_code_exists(new.code) then
            return new; -- upsert arm; update guard is the gate
          end if;
          if coalesce(new.used_count, 0) <> 0 then
            raise exception 'admin_promo_codes: used_count is server-managed'
              using errcode = '42501';
          end if;
          return new;
        end if;
        if new.used_count is distinct from old.used_count then
          raise exception 'admin_promo_codes: used_count is server-managed'
            using errcode = '42501';
        end if;
        return new;
      end;
      $fn$;
      revoke all on function public.wave0_guard_admin_promo_codes()
        from public, anon, authenticated;
      drop trigger if exists aaa_wave0_guard_admin_promo_codes on public.admin_promo_codes;
      create trigger aaa_wave0_guard_admin_promo_codes
        before insert or update on public.admin_promo_codes
        for each row execute function public.wave0_guard_admin_promo_codes();

      alter table public.admin_promo_codes enable row level security;
      drop policy if exists "public can read active promo codes" on public.admin_promo_codes;
      drop policy if exists "admin full access admin_promo_codes" on public.admin_promo_codes;
      create policy "admin full access admin_promo_codes"
        on public.admin_promo_codes for all to authenticated
        using (public.is_platform_admin())
        with check (public.is_platform_admin());
      revoke all on public.admin_promo_codes from anon;
      revoke select on public.admin_promo_codes from authenticated;
      grant insert, update, delete on public.admin_promo_codes to authenticated;
      grant all on public.admin_promo_codes to postgres, service_role;
    $sql$;

    -- validate: exact-code verdict only, safe for anon.
    execute $sql$
      create or replace function public.validate_promo_code(p_code text)
      returns table(status text, discount_pct numeric)
      language plpgsql
      security definer
      set search_path = public
      as $fn$
      declare
        r public.admin_promo_codes%rowtype;
      begin
        select * into r
          from public.admin_promo_codes
         where upper(code) = upper(btrim(coalesce(p_code, '')));
        if not found then
          return query select 'not_found'::text, null::numeric;
        elsif not r.is_active then
          return query select 'inactive'::text, null::numeric;
        elsif r.expires_at is not null and r.expires_at <= now() then
          return query select 'expired'::text, null::numeric;
        elsif r.max_uses is not null and r.used_count >= r.max_uses then
          return query select 'exhausted'::text, null::numeric;
        else
          return query select 'ok'::text, r.discount_pct;
        end if;
      end;
      $fn$;
      revoke all on function public.validate_promo_code(text) from public;
      grant execute on function public.validate_promo_code(text)
        to anon, authenticated, service_role;
    $sql$;

    -- redeem: atomic increment, SERVICE ROLE ONLY (SEC-8).
    execute $sql$
      create or replace function public.redeem_promo_code(p_code text)
      returns table(status text, discount_pct numeric)
      language plpgsql
      security definer
      set search_path = public
      as $fn$
      declare
        v_discount numeric;
      begin
        update public.admin_promo_codes
           set used_count = used_count + 1
         where upper(code) = upper(btrim(coalesce(p_code, '')))
           and is_active = true
           and (expires_at is null or expires_at > now())
           and (max_uses is null or used_count < max_uses)
        returning discount_pct into v_discount;
        if v_discount is null then
          return query select 'not_redeemable'::text, null::numeric;
        else
          return query select 'ok'::text, v_discount;
        end if;
      end;
      $fn$;
      revoke all on function public.redeem_promo_code(text)
        from public, anon, authenticated;
      grant execute on function public.redeem_promo_code(text) to service_role;
    $sql$;

    -- redeem bound to an order: claim + increment in ONE
    -- transaction under the promo row lock. A retry for the
    -- same order_code returns 'already_redeemed' and does not
    -- increment again. Wave 1 submit calls this with the
    -- server-derived order code after pricing the order.
    execute $sql$
      create or replace function public.redeem_promo_code_for_order(
        p_code text,
        p_order_code text
      ) returns table(status text, discount_pct numeric)
      language plpgsql
      security definer
      set search_path = public
      as $fn$
      declare
        r public.admin_promo_codes%rowtype;
        v_order text := btrim(coalesce(p_order_code, ''));
        v_claimed text;
        v_existing_discount numeric;
      begin
        if v_order = '' then
          return query select 'missing_order_code'::text, null::numeric;
          return;
        end if;
        select * into r
          from public.admin_promo_codes
         where upper(code) = upper(btrim(coalesce(p_code, '')))
         for update;
        if not found then
          return query select 'not_found'::text, null::numeric;
          return;
        end if;
        -- Already redeemed for this order? Idempotent success,
        -- no second increment, even if the code has since
        -- expired/been exhausted by other orders.
        select pr.discount_pct into v_existing_discount
          from public.promo_redemptions pr
         where pr.order_code = v_order
           and upper(pr.promo_code) = upper(r.code);
        if found then
          return query select 'already_redeemed'::text, v_existing_discount;
          return;
        end if;
        if not r.is_active then
          return query select 'inactive'::text, null::numeric;
          return;
        end if;
        if r.expires_at is not null and r.expires_at <= now() then
          return query select 'expired'::text, null::numeric;
          return;
        end if;
        if r.max_uses is not null and r.used_count >= r.max_uses then
          return query select 'exhausted'::text, null::numeric;
          return;
        end if;
        insert into public.promo_redemptions (promo_code, order_code, discount_pct)
        values (r.code, v_order, r.discount_pct)
        on conflict (order_code) do nothing
        returning order_code into v_claimed;
        if v_claimed is null then
          -- Same order redeemed a different code first.
          return query select 'already_redeemed'::text, null::numeric;
          return;
        end if;
        update public.admin_promo_codes
           set used_count = used_count + 1
         where id = r.id;
        return query select 'ok'::text, r.discount_pct;
      end;
      $fn$;
      revoke all on function public.redeem_promo_code_for_order(text, text)
        from public, anon, authenticated;
      grant execute on function public.redeem_promo_code_for_order(text, text)
        to service_role;
    $sql$;
  end if;

  -- Store counters: SERVICE ROLE ONLY (SEC-30). The old anon
  -- version could be replayed against any recent order amount.
  if to_regclass('public.tenant_stores') is not null then
    execute $sql$
      create or replace function public.increment_store_counters(
        p_subdomain text,
        p_amount numeric
      ) returns boolean
      language plpgsql
      security definer
      set search_path = public
      as $fn$
      begin
        if p_amount is null or p_amount <= 0
           or btrim(coalesce(p_subdomain, '')) = '' then
          return false;
        end if;
        update public.tenant_stores s
           set sales_total = coalesce(s.sales_total, 0) + p_amount,
               orders_count = coalesce(s.orders_count, 0) + 1
         where lower(btrim(s.subdomain)) = lower(btrim(p_subdomain))
           and s.status = 'active';
        return found;
      end;
      $fn$;
      revoke all on function public.increment_store_counters(text, numeric)
        from public, anon, authenticated;
      grant execute on function public.increment_store_counters(text, numeric)
        to service_role;
    $sql$;
  end if;
end $$;

-- ============================================================
-- 9. Admin / referral / plan-upgrade / support tables +
--    storage policies — SEC-26 (single platform admin)
-- ============================================================
do $$
declare
  v_table text;
begin
  -- Admin-only tables: platform-admin policy, no anon access
  -- at all (admin_settings included — it holds the admin
  -- password hash row; master-cloud-sync granted anon SELECT
  -- relying on RLS alone, that grant is revoked here).
  foreach v_table in array array[
    'admin_customers','admin_backups','admin_audit_logs',
    'admin_settings','support_conversations','support_messages',
    'plan_upgrade_requests'
  ] loop
    if to_regclass('public.' || v_table) is not null then
      execute format('alter table public.%I enable row level security', v_table);
      execute format(
        'drop policy if exists "admin full access %s" on public.%I', v_table, v_table);
      execute format($f$
        create policy "admin full access %s" on public.%I
          for all to authenticated
          using (public.is_platform_admin())
          with check (public.is_platform_admin())
      $f$, v_table, v_table);
      execute format('revoke all on public.%I from anon', v_table);
      execute format(
        'grant select, insert, update, delete on public.%I to authenticated', v_table);
      execute format('grant all on public.%I to postgres, service_role', v_table);
    end if;
  end loop;
  -- Legacy policy names for the same tables (older files).
  if to_regclass('public.support_conversations') is not null then
    execute 'drop policy if exists "support admin full access conversations" on public.support_conversations';
  end if;
  if to_regclass('public.support_messages') is not null then
    execute 'drop policy if exists "support admin full access messages" on public.support_messages';
  end if;
  if to_regclass('public.plan_upgrade_requests') is not null then
    execute 'drop policy if exists "platform admin manages plan upgrade requests" on public.plan_upgrade_requests';
  end if;

  -- Public catalog reads that must stay public: pricing plans
  -- (active only) and template overrides (all rows, so hidden
  -- templates can be excluded client-side; catalog copy only).
  if to_regclass('public.admin_pricing_plans') is not null then
    execute $sql$
      alter table public.admin_pricing_plans enable row level security;
      drop policy if exists "public can read active pricing plans" on public.admin_pricing_plans;
      create policy "public can read active pricing plans"
        on public.admin_pricing_plans for select to anon, authenticated
        using (is_active = true);
      drop policy if exists "admin full access admin_pricing_plans" on public.admin_pricing_plans;
      create policy "admin full access admin_pricing_plans"
        on public.admin_pricing_plans for all to authenticated
        using (public.is_platform_admin())
        with check (public.is_platform_admin());
      revoke insert, update, delete on public.admin_pricing_plans from anon;
      grant select on public.admin_pricing_plans to anon;
      grant select, insert, update, delete on public.admin_pricing_plans to authenticated;
      grant all on public.admin_pricing_plans to postgres, service_role;
    $sql$;
  end if;
  if to_regclass('public.admin_template_overrides') is not null then
    execute $sql$
      alter table public.admin_template_overrides enable row level security;
      drop policy if exists "public can read visible template overrides" on public.admin_template_overrides;
      drop policy if exists "public can read template overrides" on public.admin_template_overrides;
      create policy "public can read template overrides"
        on public.admin_template_overrides for select to anon, authenticated
        using (true);
      drop policy if exists "admin full access admin_template_overrides" on public.admin_template_overrides;
      create policy "admin full access admin_template_overrides"
        on public.admin_template_overrides for all to authenticated
        using (public.is_platform_admin())
        with check (public.is_platform_admin());
      revoke insert, update, delete on public.admin_template_overrides from anon;
      grant select on public.admin_template_overrides to anon;
      grant select, insert, update, delete on public.admin_template_overrides to authenticated;
      grant all on public.admin_template_overrides to postgres, service_role;
    $sql$;
  end if;

  -- Referral tables: owner SELECT own, admin full, writes via
  -- service-role API only.
  if to_regclass('public.store_referrals') is not null then
    execute $sql$
      alter table public.store_referrals enable row level security;
      drop policy if exists "owner read own store_referrals" on public.store_referrals;
      create policy "owner read own store_referrals" on public.store_referrals
        for select to authenticated
        using (public.wave0_jwt_email() <> ''
               and lower(btrim(coalesce(referrer_owner_email, '')))
                   = public.wave0_jwt_email());
      drop policy if exists "admin full access store_referrals" on public.store_referrals;
      create policy "admin full access store_referrals" on public.store_referrals
        for all to authenticated
        using (public.is_platform_admin())
        with check (public.is_platform_admin());
      revoke all on public.store_referrals from anon;
      revoke insert, update, delete on public.store_referrals from authenticated;
      grant select on public.store_referrals to authenticated;
      grant all on public.store_referrals to postgres, service_role;
    $sql$;
  end if;
  if to_regclass('public.referral_template_claims') is not null then
    execute $sql$
      alter table public.referral_template_claims enable row level security;
      drop policy if exists "owner read own referral claim" on public.referral_template_claims;
      create policy "owner read own referral claim" on public.referral_template_claims
        for select to authenticated
        using (public.wave0_jwt_email() <> ''
               and lower(btrim(owner_email)) = public.wave0_jwt_email());
      drop policy if exists "admin full access referral_template_claims" on public.referral_template_claims;
      create policy "admin full access referral_template_claims" on public.referral_template_claims
        for all to authenticated
        using (public.is_platform_admin())
        with check (public.is_platform_admin());
      revoke all on public.referral_template_claims from anon;
      revoke insert, update, delete on public.referral_template_claims from authenticated;
      grant select on public.referral_template_claims to authenticated;
      grant all on public.referral_template_claims to postgres, service_role;
    $sql$;
  end if;
end $$;

-- Storage: receipt buckets stay PRIVATE; upload-only INSERT
-- for shoppers (receipt attach / tenant checkout receipt),
-- read/update/delete platform-admin only (tenant receipt read
-- also for the store owner, as merchant-payments set up).
-- Anon/authenticated UPDATE on receipts (overwrite) is gone.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    update storage.buckets set public = false
     where id in ('receipts', 'order-receipts', 'support-attachments')
       and public = true;
  end if;
  if to_regclass('storage.objects') is null then
    return;
  end if;

  execute $sql$
    drop policy if exists "anon can upload receipts" on storage.objects;
    create policy "anon can upload receipts"
      on storage.objects for insert to anon
      with check (bucket_id = 'receipts');
    drop policy if exists "authenticated can upload receipts" on storage.objects;
    create policy "authenticated can upload receipts"
      on storage.objects for insert to authenticated
      with check (bucket_id = 'receipts');
    drop policy if exists "anon can update receipts" on storage.objects;
    drop policy if exists "authenticated can update receipts" on storage.objects;
    drop policy if exists "admin can read receipts" on storage.objects;
    create policy "admin can read receipts"
      on storage.objects for select to authenticated
      using (bucket_id = 'receipts' and public.is_platform_admin());
    drop policy if exists "admin can update receipts" on storage.objects;
    create policy "admin can update receipts"
      on storage.objects for update to authenticated
      using (bucket_id = 'receipts' and public.is_platform_admin())
      with check (bucket_id = 'receipts' and public.is_platform_admin());
    drop policy if exists "admin can delete receipts" on storage.objects;
    create policy "admin can delete receipts"
      on storage.objects for delete to authenticated
      using (bucket_id = 'receipts' and public.is_platform_admin());

    drop policy if exists "admin can read order receipts" on storage.objects;
    create policy "admin can read order receipts"
      on storage.objects for select to authenticated
      using (bucket_id = 'order-receipts' and public.is_platform_admin());
    drop policy if exists "admin can write order receipts" on storage.objects;
    create policy "admin can write order receipts"
      on storage.objects for insert to authenticated
      with check (bucket_id = 'order-receipts' and public.is_platform_admin());
    drop policy if exists "admin can update order receipts" on storage.objects;
    create policy "admin can update order receipts"
      on storage.objects for update to authenticated
      using (bucket_id = 'order-receipts' and public.is_platform_admin())
      with check (bucket_id = 'order-receipts' and public.is_platform_admin());
    drop policy if exists "admin can delete order receipts" on storage.objects;
    create policy "admin can delete order receipts"
      on storage.objects for delete to authenticated
      using (bucket_id = 'order-receipts' and public.is_platform_admin());

    drop policy if exists "shoppers can upload tenant order receipts" on storage.objects;
    create policy "shoppers can upload tenant order receipts"
      on storage.objects for insert to anon, authenticated
      with check (bucket_id = 'order-receipts' and name like 'tenant-orders/%');
  $sql$;

  if to_regclass('public.tenant_stores') is not null then
    execute $sql$
      drop policy if exists "store owner can read tenant order receipts" on storage.objects;
      create policy "store owner can read tenant order receipts"
        on storage.objects for select to authenticated
        using (
          bucket_id = 'order-receipts'
          and (
            public.is_platform_admin()
            or public.wave0_owns_store(split_part(name, '/', 2))
          )
        );
    $sql$;
  end if;

  execute $sql$
    drop policy if exists "support admin can read attachments" on storage.objects;
    create policy "support admin can read attachments"
      on storage.objects for select to authenticated
      using (bucket_id = 'support-attachments' and public.is_platform_admin());
    drop policy if exists "support admin can write attachments" on storage.objects;
    create policy "support admin can write attachments"
      on storage.objects for insert to authenticated
      with check (bucket_id = 'support-attachments' and public.is_platform_admin());
    drop policy if exists "support admin can update attachments" on storage.objects;
    create policy "support admin can update attachments"
      on storage.objects for update to authenticated
      using (bucket_id = 'support-attachments' and public.is_platform_admin())
      with check (bucket_id = 'support-attachments' and public.is_platform_admin());
    drop policy if exists "support admin can delete attachments" on storage.objects;
    create policy "support admin can delete attachments"
      on storage.objects for delete to authenticated
      using (bucket_id = 'support-attachments' and public.is_platform_admin());

    revoke select, update, delete on storage.objects from anon;
    grant insert on storage.objects to anon;
    grant select, insert, update, delete on storage.objects to authenticated;
  $sql$;
end $$;

-- ============================================================
-- 10. Function EXECUTE re-assertion + merchant owner check
-- ============================================================
do $$
begin
  if to_regclass('public.tenant_stores') is not null then
    execute $sql$
      create or replace function public.merchant_os_assert_owner(p_store_subdomain text)
      returns void
      language plpgsql
      security definer
      set search_path = public
      as $fn$
      begin
        if public.wave0_is_service_role() or public.is_platform_admin() then
          return;
        end if;
        if not exists (
          select 1 from public.tenant_stores s
           where s.subdomain = p_store_subdomain
             and public.wave0_jwt_email() <> ''
             and lower(btrim(coalesce(s.owner_email, ''))) = public.wave0_jwt_email()
        ) then
          raise exception 'not store owner' using errcode = '42501';
        end if;
      end;
      $fn$;
      revoke all on function public.merchant_os_assert_owner(text)
        from public, anon, authenticated;
      grant execute on function public.merchant_os_assert_owner(text) to service_role;
    $sql$;
  end if;
end $$;

-- Re-assert EXECUTE by function name (signature-agnostic, so
-- overloads are covered; missing functions are skipped).
do $$
declare
  r record;
begin
  -- Service-role only: money/order/referral/plan mutations.
  for r in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in (
         'submit_order_sync','reject_order_sync','archive_order_sync',
         'delete_order_sync','approve_order_sync','upsert_admin_customer',
         'credit_referral_for_order','approve_plan_upgrade',
         'redeem_promo_code','redeem_promo_code_for_order',
         'increment_store_counters','claim_website_order_resend'
       )
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
    execute format('grant execute on function %s to service_role', r.sig);
  end loop;

  -- Owner-checked stock RPCs: authenticated (body asserts the
  -- caller owns the store or is platform admin) + service.
  for r in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('deduct_stock','restore_stock')
  loop
    execute format('revoke all on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated, service_role', r.sig);
  end loop;

  -- Exact-code public validators + template likes.
  for r in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in (
         'validate_promo_code','validate_referral_code','toggle_template_like'
       )
  loop
    execute format('revoke all on function %s from public', r.sig);
    execute format(
      'grant execute on function %s to anon, authenticated, service_role', r.sig);
  end loop;
end $$;

-- Future functions created by postgres in public should not be
-- world-executable by default; grant EXECUTE explicitly.
do $$
begin
  begin
    execute 'alter default privileges for role postgres in schema public '
         || 'revoke execute on functions from public';
  exception when others then
    raise notice 'wave0: could not set default function privileges: %', sqlerrm;
  end;
end $$;

-- ============================================================
-- 11. SEC-26 sweep: any remaining policy/function that still
--     names karimo07zsc@gmail.com as admin
-- ============================================================
-- Known policies/functions were re-asserted above with the
-- single platform admin. Anything left over is from an older
-- or unknown SQL file: policies are dropped and replaced with
-- a platform-admin-only policy for the same command (owner
-- arms on unknown tables are NOT guessed — if verify shows a
-- replacement here, re-create the intended owner policy by
-- hand); functions lose anon/authenticated EXECUTE until a
-- human reviews them. Nothing is dropped but policies.
do $$
declare
  r record;
  v_policy text;
begin
  for r in
    select schemaname, tablename, policyname, cmd
      from pg_policies
     where schemaname in ('public', 'storage')
       and (coalesce(qual, '') ilike '%karimo07zsc%'
            or coalesce(with_check, '') ilike '%karimo07zsc%')
  loop
    execute format('drop policy if exists %I on %I.%I',
                   r.policyname, r.schemaname, r.tablename);
    raise notice 'wave0 sweep: dropped legacy-admin policy % on %.% (%)',
      r.policyname, r.schemaname, r.tablename, r.cmd;
    if r.schemaname = 'public' then
      v_policy := 'admin full access ' || r.tablename;
      if not exists (
        select 1 from pg_policies
         where schemaname = 'public' and tablename = r.tablename
           and policyname = v_policy
      ) then
        execute format($f$
          create policy %I on public.%I
            for all to authenticated
            using (public.is_platform_admin())
            with check (public.is_platform_admin())
        $f$, v_policy, r.tablename);
      end if;
    end if;
  end loop;

  for r in
    select p.oid::regprocedure as sig, p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prosrc ilike '%karimo07zsc%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
    raise notice 'wave0 sweep: revoked client EXECUTE on legacy-admin function %', r.sig;
  end loop;
end $$;

-- ============================================================
-- 12. transition_store_order_status — atomic inventory
--     (FLOW-43/44/46 groundwork)
-- ============================================================
-- One transaction, row locks in a fixed order (tenant_stores
-- -> tenant_orders -> store_products mirror). Stock semantics
-- mirror checkout + POST /api/merchant/order-status exactly:
-- checkout deducts at placement (stock_state='deducted'), so
-- the desired state is DEDUCTED for every status except
-- 'cancelled':
--   cancel            => restore once (stock_state='restored')
--   un-cancel         => re-deduct once ('deducted'); raises
--                        when the catalog no longer covers it —
--                        no clamp-at-zero phantom stock (FLOW-44),
--                        same refusal as the handler fallback
--   any other move    => status only
-- Repeating the same transition is an idempotent no-op.
-- Stock truth today is tenant_stores.store_config.products[]
-- (stockQuantity / variantStock["size|color"] / colorVariants
-- stock / soldCount), so that JSONB is updated under the store
-- row lock; store_products + inventory_logs are mirrored when
-- the Merchant-OS tables exist, and every movement lands in
-- inventory_ledger with the exact delta. A restore returns at
-- most what the ledger says was deducted in the last deduct
-- cycle when a ledger cycle exists (no phantom stock); a
-- checkout deduction has no ledger cycle, so its cancel
-- restores the full ordered quantity.
-- Caller must be the store owner (JWT email), the platform
-- admin, or the service role. p_order_id accepts the
-- tenant_orders uuid or its display_id (ORD-XXXXXX).
--
-- LEGACY ORDERS: rows predating stock tracking have
-- stock_state NULL and are deliberately NOT backfilled
-- (additive-only file; a blind backfill would phantom-restore
-- or double-deduct). They are read the old way — deducted iff
-- confirmed/shipped/delivered or stock_applied=true, because
-- the old portal deducted on confirm, never at placement — so
-- cancelling a legacy confirmed order restores, confirming a
-- legacy 'new' order deducts, and the first transition stamps
-- a real stock_state. Identical reading in the handler.
do $$
begin
  if to_regclass('public.tenant_stores') is null
     or to_regclass('public.tenant_orders') is null then
    raise notice 'wave0: tenant_stores/tenant_orders missing, skipping transition RPC';
    return;
  end if;

  execute $sql$
    create or replace function public.transition_store_order_status(
      p_store_slug text,
      p_order_id text,
      p_new_status text
    ) returns jsonb
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    declare
      v_slug text := lower(btrim(coalesce(p_store_slug, '')));
      v_order_ref text := btrim(coalesce(p_order_id, ''));
      v_status text := lower(btrim(coalesce(p_new_status, '')));
      v_store public.tenant_stores%rowtype;
      v_order public.tenant_orders%rowtype;
      v_matches integer;
      v_desired boolean;
      v_current boolean;
      v_final_state text;
      v_direction text;
      v_sign integer;
      v_version integer;
      v_products jsonb;
      v_new_products jsonb;
      v_item record;
      v_idx integer;
      v_product jsonb;
      v_effective_qty integer;
      v_ledger_qty integer;
      v_has_ledger boolean;
      v_sold integer;
      v_before integer;
      v_after integer;
      v_delta integer;
      v_balance integer;
      v_stock_kind text;
      v_color text;
      v_variants jsonb;
      v_variant jsonb;
      v_new_variants jsonb;
      v_ledger_ref text;
    begin
      if v_status not in ('new','confirmed','shipped','delivered','cancelled') then
        raise exception 'invalid order status: %', p_new_status
          using errcode = '22023';
      end if;
      if v_slug = '' or v_order_ref = '' then
        raise exception 'store slug and order id are required'
          using errcode = '22023';
      end if;

      select * into v_store
        from public.tenant_stores
       where lower(btrim(subdomain)) = v_slug
       for update;
      if not found then
        raise exception 'store not found: %', v_slug using errcode = 'P0002';
      end if;

      if not (
        public.wave0_is_service_role()
        or public.is_platform_admin()
        or session_user::text in ('postgres', 'supabase_admin')
        or (public.wave0_jwt_email() <> ''
            and lower(btrim(coalesce(v_store.owner_email, '')))
                = public.wave0_jwt_email())
      ) then
        raise exception 'not store owner' using errcode = '42501';
      end if;

      select count(*) into v_matches
        from public.tenant_orders
       where tenant_subdomain = v_store.subdomain
         and (id::text = v_order_ref or display_id = v_order_ref);
      if v_matches = 0 then
        raise exception 'order not found: %', v_order_ref using errcode = 'P0002';
      elsif v_matches > 1 then
        raise exception 'order id is ambiguous for store %: %', v_slug, v_order_ref
          using errcode = '22023';
      end if;

      select * into v_order
        from public.tenant_orders
       where tenant_subdomain = v_store.subdomain
         and (id::text = v_order_ref or display_id = v_order_ref)
       for update;

      v_desired := v_status <> 'cancelled';
      v_current := case
        when v_order.stock_state in ('deducted', 'applied') then true
        when v_order.stock_state in ('restored', 'none') then false
        -- Legacy (NULL / 'not_applied' / unknown): old-portal reading.
        else coalesce(v_order.stock_applied, false)
             or v_order.status in ('confirmed', 'shipped', 'delivered')
      end;
      v_final_state := case when v_desired then 'deducted' else 'restored' end;
      v_direction := case
        when v_desired and not v_current then 'deduct'
        when not v_desired and v_current then 'restore'
        else 'none'
      end;

      if v_direction = 'none' and v_order.status = v_status then
        return jsonb_build_object(
          'ok', true, 'idempotent', true,
          'store_slug', v_store.subdomain,
          'order_id', v_order.id, 'display_id', v_order.display_id,
          'previous_status', v_order.status, 'status', v_status,
          'stock_applied', coalesce(v_order.stock_applied, false),
          'stock_state', v_order.stock_state,
          'stock_version', coalesce(v_order.stock_version, 0),
          'direction', 'none');
      end if;

      v_version := coalesce(v_order.stock_version, 0)
                   + case when v_direction = 'none' then 0 else 1 end;
      v_ledger_ref := coalesce(v_order.display_id, v_order.id::text);

      if v_direction <> 'none' then
        v_sign := case when v_direction = 'deduct' then -1 else 1 end;
        v_products := case
          when jsonb_typeof(v_store.store_config -> 'products') = 'array'
            then v_store.store_config -> 'products'
          else '[]'::jsonb
        end;
        v_new_products := v_products;

        for v_item in
          select product_key, variant_key, sum(qty)::integer as qty
            from (
              select
                coalesce(nullif(btrim(item ->> 'id'), ''),
                         nullif(btrim(item ->> 'product_id'), ''),
                         nullif(btrim(item ->> 'productId'), '')) as product_key,
                coalesce(
                  nullif(btrim(item ->> 'variant_key'), ''),
                  btrim(coalesce(item ->> 'selectedSize', ''))
                    || '|' || btrim(coalesce(item ->> 'selectedColor', ''))
                ) as variant_key,
                greatest(0, floor(case
                  when coalesce(item ->> 'quantity', item ->> 'qty', '')
                       ~ '^-?[0-9]+(\.[0-9]+)?$'
                    then coalesce(item ->> 'quantity', item ->> 'qty')::numeric
                  else 0
                end))::integer as qty
                from jsonb_array_elements(
                  case when jsonb_typeof(v_order.items) = 'array'
                       then v_order.items else '[]'::jsonb end
                ) as item
            ) parsed
           where product_key is not null and qty > 0
           group by product_key, variant_key
           order by product_key, variant_key
        loop
          -- Restore at most what the last deduct cycle actually
          -- took (ledger delta), never the raw requested qty.
          v_effective_qty := v_item.qty;
          if v_direction = 'restore' then
            select count(*) > 0,
                   coalesce(sum(abs(delta)), 0)::integer
              into v_has_ledger, v_ledger_qty
              from public.inventory_ledger
             where store_slug = v_store.subdomain
               and order_display_id = v_ledger_ref
               and product_key = v_item.product_key
               and variant_key = v_item.variant_key
               and direction = 'deduct'
               and stock_version = (
                 select max(stock_version)
                   from public.inventory_ledger
                  where store_slug = v_store.subdomain
                    and order_display_id = v_ledger_ref
                    and direction = 'deduct'
               );
            if v_has_ledger then
              v_effective_qty := least(v_item.qty, v_ledger_qty);
            end if;
          end if;

          select (ord - 1)::integer, elem
            into v_idx, v_product
            from jsonb_array_elements(v_new_products)
                 with ordinality as t(elem, ord)
           where elem ->> 'id' = v_item.product_key
           limit 1;

          v_delta := 0;
          v_balance := null;
          v_stock_kind := 'untracked';

          if v_product is not null then
            -- soldCount moves by the full order qty both ways.
            v_sold := coalesce(
              nullif(regexp_replace(
                coalesce(v_product ->> 'soldCount', '0'),
                '[^0-9]', '', 'g'), '')::integer, 0);
            v_sold := greatest(0, v_sold - v_sign * v_item.qty);
            if v_sold > 0 then
              v_product := jsonb_set(
                v_product, '{soldCount}', to_jsonb(v_sold::text));
            else
              v_product := v_product - 'soldCount';
            end if;

            v_color := split_part(v_item.variant_key, '|', 2);
            if jsonb_typeof(v_product -> 'variantStock') = 'object'
               and (v_product -> 'variantStock') ? v_item.variant_key
               and coalesce(v_product -> 'variantStock' ->> v_item.variant_key, '')
                   ~ '^-?[0-9]+$' then
              v_stock_kind := 'variant';
              v_before := (v_product -> 'variantStock' ->> v_item.variant_key)::integer;
              if v_direction = 'deduct' and v_effective_qty > v_before then
                raise exception '«%» %', coalesce(v_product ->> 'name', v_item.product_key),
                  case when v_before <= 0 then 'نفذت الكمية'
                       else 'متبقي ' || v_before || ' فقط' end
                  using errcode = 'P0001';
              end if;
              v_after := v_before + v_sign * v_effective_qty;
              v_delta := v_after - v_before;
              v_balance := v_after;
              v_product := jsonb_set(
                v_product,
                array['variantStock', v_item.variant_key],
                to_jsonb(v_after));
            elsif v_color <> ''
                  and jsonb_typeof(v_product -> 'colorVariants') = 'array'
                  and exists (
                    select 1
                      from jsonb_array_elements(v_product -> 'colorVariants') cv
                     where (cv ->> 'nameAr' = v_color
                            or lower(coalesce(cv ->> 'hex', '')) = lower(v_color))
                       and coalesce(cv ->> 'stock', '') ~ '^-?[0-9]+$'
                  ) then
              v_stock_kind := 'color';
              v_new_variants := '[]'::jsonb;
              for v_variant in
                select value from jsonb_array_elements(v_product -> 'colorVariants')
              loop
                if (v_variant ->> 'nameAr' = v_color
                    or lower(coalesce(v_variant ->> 'hex', '')) = lower(v_color))
                   and coalesce(v_variant ->> 'stock', '') ~ '^-?[0-9]+$'
                   and v_balance is null then
                  v_before := (v_variant ->> 'stock')::integer;
                  if v_direction = 'deduct' and v_effective_qty > v_before then
                    raise exception '«%» %', coalesce(v_product ->> 'name', v_item.product_key),
                      case when v_before <= 0 then 'نفذت الكمية'
                           else 'متبقي ' || v_before || ' فقط' end
                      using errcode = 'P0001';
                  end if;
                  v_after := v_before + v_sign * v_effective_qty;
                  v_delta := v_after - v_before;
                  v_balance := v_after;
                  v_variant := jsonb_set(v_variant, '{stock}', to_jsonb(v_after));
                end if;
                v_new_variants := v_new_variants || jsonb_build_array(v_variant);
              end loop;
              v_product := jsonb_set(
                v_product, '{colorVariants}', v_new_variants);
            elsif coalesce(v_product ->> 'stockQuantity', '') ~ '^-?[0-9]+$' then
              v_stock_kind := 'quantity';
              v_before := (v_product ->> 'stockQuantity')::integer;
              if v_direction = 'deduct' and v_effective_qty > v_before then
                raise exception '«%» %', coalesce(v_product ->> 'name', v_item.product_key),
                  case when v_before <= 0 then 'نفذت الكمية'
                       else 'متبقي ' || v_before || ' فقط' end
                  using errcode = 'P0001';
              end if;
              v_after := v_before + v_sign * v_effective_qty;
              v_delta := v_after - v_before;
              v_balance := v_after;
              v_product := jsonb_set(
                v_product, '{stockQuantity}', to_jsonb(v_after));
              if v_after = 0 then
                v_product := jsonb_set(
                  v_product, '{stockStatus}', '"sold-out"'::jsonb);
              elsif v_direction = 'restore'
                    and coalesce(v_product ->> 'stockStatus', '') = 'sold-out' then
                v_product := jsonb_set(
                  v_product, '{stockStatus}',
                  to_jsonb(case when v_after <= 5
                                then 'low-stock' else 'in-stock' end));
              elsif v_direction = 'deduct' and v_after <= 5 then
                v_product := jsonb_set(
                  v_product, '{stockStatus}', '"low-stock"'::jsonb);
              end if;
            end if;

            v_new_products := jsonb_set(
              v_new_products, array[v_idx::text], v_product);
          end if;

          insert into public.inventory_ledger (
            store_slug, tenant_order_id, order_display_id,
            product_key, variant_key, direction,
            qty_requested, delta, balance_after, stock_version
          ) values (
            v_store.subdomain, v_order.id, v_ledger_ref,
            v_item.product_key, v_item.variant_key, v_direction,
            v_item.qty, v_delta, v_balance, v_version
          )
          on conflict (store_slug, order_display_id, stock_version,
                       product_key, variant_key)
          do nothing;

          -- Merchant-OS mirrors, when those tables exist.
          if to_regclass('public.store_products') is not null then
            update public.store_products sp
               set sold_count = greatest(0, sp.sold_count - v_sign * v_item.qty),
                   stock_quantity = case
                     when sp.stock_quantity is null then null
                     when v_stock_kind in ('quantity','color')
                       then greatest(0, sp.stock_quantity + v_delta)
                     else sp.stock_quantity
                   end,
                   variant_stock = case
                     when v_stock_kind = 'variant'
                          and sp.variant_stock ? v_item.variant_key
                       then jsonb_set(sp.variant_stock,
                                      array[v_item.variant_key],
                                      to_jsonb(v_balance))
                     else sp.variant_stock
                   end,
                   updated_at = now()
             where sp.store_subdomain = v_store.subdomain
               and sp.product_key = v_item.product_key;
          end if;
          if to_regclass('public.inventory_logs') is not null
             and (v_delta <> 0 or v_balance is not null) then
            insert into public.inventory_logs (
              store_subdomain, product_key, variant_key, delta,
              balance_after, reason, order_display_id,
              tenant_order_id, stock_state, stock_version
            ) values (
              v_store.subdomain, v_item.product_key, v_item.variant_key,
              v_delta, v_balance,
              case when v_direction = 'deduct'
                   then 'order_deduct' else 'order_restore' end,
              v_order.display_id, v_order.id,
              case when v_direction = 'deduct' then 'deducted' else 'restored' end,
              v_version
            );
          end if;

          v_product := null;
          v_idx := null;
        end loop;

        if jsonb_typeof(v_store.store_config -> 'products') = 'array' then
          update public.tenant_stores
             set store_config = jsonb_set(
                   coalesce(store_config, '{}'::jsonb),
                   '{products}', v_new_products)
           where subdomain = v_store.subdomain;
        end if;
      end if;

      update public.tenant_orders
         set status = v_status,
             stock_applied = v_desired,
             stock_state = v_final_state,
             stock_version = v_version,
             stock_updated_at = case
               when v_direction = 'none' then stock_updated_at
               else now()
             end
       where id = v_order.id;

      if to_regclass('public.store_orders') is not null
         and v_order.display_id is not null then
        insert into public.store_orders (
          store_subdomain, tenant_order_id, display_id, status,
          items, total_amount, stock_applied, stock_state,
          stock_version, stock_updated_at
        ) values (
          v_store.subdomain, v_order.id, v_order.display_id, v_status,
          v_order.items, v_order.total_amount, v_desired,
          v_final_state,
          v_version,
          case when v_direction = 'none' then v_order.stock_updated_at
               else now() end
        )
        on conflict (store_subdomain, display_id) do update
           set tenant_order_id = excluded.tenant_order_id,
               status = excluded.status,
               stock_applied = excluded.stock_applied,
               stock_state = excluded.stock_state,
               stock_version = excluded.stock_version,
               stock_updated_at = excluded.stock_updated_at,
               updated_at = now();
      end if;

      return jsonb_build_object(
        'ok', true, 'idempotent', false,
        'store_slug', v_store.subdomain,
        'order_id', v_order.id, 'display_id', v_order.display_id,
        'previous_status', v_order.status, 'status', v_status,
        'stock_applied', v_desired,
        'stock_state', v_final_state,
        'stock_version', v_version,
        'direction', v_direction);
    end;
    $fn$;
    revoke all on function public.transition_store_order_status(text, text, text)
      from public, anon;
    grant execute on function public.transition_store_order_status(text, text, text)
      to authenticated, service_role;
  $sql$;
end $$;

-- Make PostgREST pick up new tables/views/functions/grants.
notify pgrst, 'reload schema';
