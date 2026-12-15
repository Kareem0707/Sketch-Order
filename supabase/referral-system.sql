-- Sketch Order — referral system (2026-12-15)
-- ============================================================
-- HOW TO APPLY (Kareem / parent, in the Supabase dashboard):
--   1. Open https://supabase.com/dashboard/project/lztlwvpkenouovafsvzq
--   2. Left menu -> SQL Editor -> New query
--   3. Paste this WHOLE file and click Run.
--   4. Re-run the VERIFICATION queries at the bottom in a second tab.
--
-- WHAT THIS ADDS (additive + idempotent, NO destructive statements):
--   store_referrals            one row per referred store: who
--                              referred it ({SLUG}SK code), the order
--                              that used the code, pending -> credited
--                              when that order is approved/paid.
--   referral_template_claims   the free 2nd-template claim unlocked
--                              at 2 credited referrals (once per owner).
--   website_orders.referral_code / referrer_slug (nullable, additive)
--                              so the order row names its referral
--                              beside promo_code (which already records
--                              the typed code, referral or admin promo).
--   validate_referral_code()   SECURITY DEFINER public validation
--                              (active referrer store -> 10%).
--   credit_referral_for_order() service-role crediting + a trigger on
--                              website_orders status -> deployed_live /
--                              approved_building, so approval credits
--                              even if the API hook is bypassed.
--
-- PREREQUISITES: supabase/schema.sql (website_orders, tenant_stores).
-- Every statement touching those tables is existence-guarded, so this
-- file still runs if a prerequisite was skipped (the two new tables
-- are created regardless; /api/referral then reports schemaMissing
-- only for the parts that cannot work).
--
-- IDEMPOTENT: safe to re-run. CREATE TABLE/INDEX IF NOT EXISTS,
-- ADD COLUMN IF NOT EXISTS, DROP POLICY/TRIGGER IF EXISTS + CREATE,
-- CREATE OR REPLACE FUNCTION. Re-running never resets credited rows.
--
-- ACCESS MODEL:
--   - anon: NO table access. Public code validation goes through the
--     SECURITY DEFINER RPC (it only ever confirms an active public
--     storefront slug + the fixed 10%).
--   - authenticated owner: SELECT own referral rows (referrer email
--     = JWT email) and own claim. No direct writes — the API writes
--     with the service role after verifying identity.
--   - platform admin (kelshafie8743@gmail.com ONLY, M3 lock): full.
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- shared updated_at trigger (same as master file) ----------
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

-- ============================================================
-- store_referrals — credited-referral tracking.
-- referred_slug UNIQUE: a store can be referred once, ever; a repeat
-- order / retry can never double-credit the referrer. Self-referral
-- is rejected by CHECK as well as by the API.
-- ============================================================
create table if not exists public.store_referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_slug text not null
    check (referrer_slug = lower(btrim(referrer_slug)) and referrer_slug <> ''),
  referrer_owner_email text
    check (referrer_owner_email is null
           or referrer_owner_email = lower(btrim(referrer_owner_email))),
  referred_slug text not null unique
    check (referred_slug = lower(btrim(referred_slug)) and referred_slug <> ''),
  referred_owner_email text
    check (referred_owner_email is null
           or referred_owner_email = lower(btrim(referred_owner_email))),
  referred_order_code text,
  coupon_code text not null,
  discount_pct numeric not null default 10 check (discount_pct = 10),
  status text not null default 'pending'
    check (status in ('pending', 'credited', 'rejected')),
  credited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (referrer_slug <> referred_slug),
  check (referrer_owner_email is null or referred_owner_email is null
         or referrer_owner_email <> referred_owner_email),
  check (status <> 'credited' or credited_at is not null)
);

-- Top up columns if the table pre-existed from an earlier draft.
alter table public.store_referrals add column if not exists referrer_owner_email text;
alter table public.store_referrals add column if not exists referred_owner_email text;
alter table public.store_referrals add column if not exists referred_order_code text;
alter table public.store_referrals add column if not exists coupon_code text;
alter table public.store_referrals
  add column if not exists discount_pct numeric not null default 10;
alter table public.store_referrals
  add column if not exists status text not null default 'pending';
alter table public.store_referrals add column if not exists credited_at timestamptz;
alter table public.store_referrals
  add column if not exists created_at timestamptz not null default now();
alter table public.store_referrals
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists store_referrals_referred_slug_unique_idx
  on public.store_referrals (referred_slug);
create unique index if not exists store_referrals_order_code_unique_idx
  on public.store_referrals (referred_order_code)
  where referred_order_code is not null;
create index if not exists store_referrals_referrer_slug_idx
  on public.store_referrals (referrer_slug, status);
create index if not exists store_referrals_referrer_email_norm_idx
  on public.store_referrals (lower(btrim(referrer_owner_email)));
create index if not exists store_referrals_status_created_idx
  on public.store_referrals (status, created_at desc);

drop trigger if exists store_referrals_set_updated_at on public.store_referrals;
create trigger store_referrals_set_updated_at
  before insert or update on public.store_referrals
  for each row execute function public.set_updated_at();

-- ============================================================
-- referral_template_claims — free 2nd template, once per owner.
-- ============================================================
create table if not exists public.referral_template_claims (
  id uuid primary key default gen_random_uuid(),
  owner_email text not null unique
    check (owner_email = lower(btrim(owner_email)) and owner_email like '%@%'),
  store_slug text not null
    check (store_slug = lower(btrim(store_slug)) and store_slug <> ''),
  template_slug text not null check (btrim(template_slug) <> ''),
  credited_count_at_claim integer not null default 0
    check (credited_count_at_claim >= 2),
  claimed_at timestamptz not null default now()
);

alter table public.referral_template_claims
  add column if not exists credited_count_at_claim integer not null default 0;
alter table public.referral_template_claims
  add column if not exists claimed_at timestamptz not null default now();

create unique index if not exists referral_template_claims_owner_unique_idx
  on public.referral_template_claims (owner_email);
create index if not exists referral_template_claims_store_idx
  on public.referral_template_claims (store_slug);

-- ============================================================
-- website_orders: name the referral on the order row (additive).
-- promo_code already carries the typed code; these two columns make
-- the referral explicit for admin/reporting and for reconciliation.
-- ============================================================
do $$
begin
  if to_regclass('public.website_orders') is not null then
    execute $sql$
      alter table public.website_orders
        add column if not exists referral_code text;
      alter table public.website_orders
        add column if not exists referrer_slug text;
      create index if not exists website_orders_referrer_slug_idx
        on public.website_orders (lower(btrim(referrer_slug)))
        where referrer_slug is not null;
    $sql$;
  end if;
end $$;

-- ============================================================
-- RLS: owner-read + single-admin full; anon revoked outright.
-- Writes happen only through the service-role API.
-- ============================================================
alter table public.store_referrals enable row level security;
alter table public.referral_template_claims enable row level security;

drop policy if exists "owner read own store_referrals" on public.store_referrals;
create policy "owner read own store_referrals" on public.store_referrals
  for select to authenticated
  using (lower(btrim(referrer_owner_email))
         = lower(coalesce(auth.jwt() ->> 'email', '')));

drop policy if exists "admin full access store_referrals" on public.store_referrals;
create policy "admin full access store_referrals" on public.store_referrals
  for all to authenticated
  using ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com');

drop policy if exists "owner read own referral claim" on public.referral_template_claims;
create policy "owner read own referral claim" on public.referral_template_claims
  for select to authenticated
  using (owner_email = lower(coalesce(auth.jwt() ->> 'email', '')));

drop policy if exists "admin full access referral_template_claims"
  on public.referral_template_claims;
create policy "admin full access referral_template_claims"
  on public.referral_template_claims
  for all to authenticated
  using ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com');

revoke all on public.store_referrals from anon;
revoke all on public.referral_template_claims from anon;
grant select on public.store_referrals to authenticated;
grant select on public.referral_template_claims to authenticated;
grant all on public.store_referrals to postgres, service_role;
grant all on public.referral_template_claims to postgres, service_role;

-- ============================================================
-- validate_referral_code(p_code): public checkout validation.
-- {SLUG}SK -> the referrer slug is the code minus the trailing SK.
-- Returns one row: status ok/not_found/inactive + discount 10 +
-- referrer slug/name. SECURITY DEFINER so anon needs no table grant;
-- it reveals only an ACTIVE public storefront's slug + brand name.
-- (The API path POST /api/referral additionally rejects
-- self-referral, which needs the buyer's slug/email.)
-- ============================================================
create or replace function public.validate_referral_code(p_code text)
returns table (
  status text,
  discount_pct numeric,
  referrer_slug text,
  referrer_store_name text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(regexp_replace(btrim(coalesce(p_code, '')), '\s+', '', 'g'));
  v_slug text;
  v_store record;
begin
  if v_code !~ '^[A-Z0-9]([A-Z0-9-]*[A-Z0-9])?SK$' or length(v_code) < 3 then
    return query select 'not_found'::text, null::numeric, null::text, null::text;
    return;
  end if;
  v_slug := lower(left(v_code, length(v_code) - 2));
  if to_regclass('public.tenant_stores') is null then
    return query select 'not_found'::text, null::numeric, v_slug, null::text;
    return;
  end if;
  select s.subdomain, s.brand_name, s.status into v_store
    from public.tenant_stores s
   where lower(btrim(s.subdomain)) = v_slug
   limit 1;
  if not found then
    return query select 'not_found'::text, null::numeric, v_slug, null::text;
  elsif v_store.status <> 'active' then
    return query select 'inactive'::text, null::numeric, v_slug, v_store.brand_name;
  else
    return query select 'ok'::text, 10::numeric, v_slug, v_store.brand_name;
  end if;
end;
$$;

revoke all on function public.validate_referral_code(text) from public;
grant execute on function public.validate_referral_code(text)
  to anon, authenticated, service_role;

-- ============================================================
-- credit_referral_for_order(p_order_code): flip the referral behind
-- an approved/paid order to credited (idempotent; credited_at stamps
-- once). Rebuilds the row from website_orders when the order carried
-- a referral code but tracking was not recorded yet (pre-SQL order).
-- Service-role only — checkout/anon can never credit anyone.
-- ============================================================
create or replace function public.credit_referral_for_order(p_order_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(btrim(coalesce(p_order_code, '')));
  v_row public.store_referrals%rowtype;
  v_order record;
  v_referrer_slug text;
  v_coupon text;
begin
  update public.store_referrals
     set status = 'credited', credited_at = coalesce(credited_at, now())
   where referred_order_code = v_code
     and status <> 'credited'
  returning * into v_row;
  if found then
    return jsonb_build_object('ok', true, 'credited', true,
                              'referrer_slug', v_row.referrer_slug);
  end if;

  if to_regclass('public.website_orders') is null then
    return jsonb_build_object('ok', true, 'credited', false);
  end if;
  select * into v_order
    from public.website_orders
   where display_id = v_code
   limit 1;
  if not found then
    return jsonb_build_object('ok', true, 'credited', false);
  end if;

  v_coupon := upper(regexp_replace(
    btrim(coalesce(v_order.referral_code, v_order.promo_code, '')), '\s+', '', 'g'));
  v_referrer_slug := lower(btrim(coalesce(v_order.referrer_slug, '')));
  if v_referrer_slug = '' and v_coupon ~ '^[A-Z0-9]([A-Z0-9-]*[A-Z0-9])?SK$' then
    v_referrer_slug := lower(left(v_coupon, length(v_coupon) - 2));
  end if;
  if v_referrer_slug = '' or v_referrer_slug = lower(btrim(v_order.subdomain)) then
    return jsonb_build_object('ok', true, 'credited', false);
  end if;
  if v_coupon = '' then
    v_coupon := upper(v_referrer_slug) || 'SK';
  end if;

  begin
  insert into public.store_referrals (
    referrer_slug, referrer_owner_email, referred_slug,
    referred_owner_email, referred_order_code, coupon_code,
    discount_pct, status, credited_at
  )
  select v_referrer_slug,
         (select lower(btrim(s.owner_email)) from public.tenant_stores s
           where lower(btrim(s.subdomain)) = v_referrer_slug limit 1),
         lower(btrim(v_order.subdomain)),
         lower(btrim(v_order.customer_email)),
         v_code, v_coupon, 10, 'credited', now()
  on conflict (referred_slug) do nothing
  returning * into v_row;
  exception when others then
    -- A constraint clash (e.g. legacy self-referral emails) must
    -- never abort the approval that triggered crediting.
    return jsonb_build_object('ok', true, 'credited', false);
  end;
  return jsonb_build_object('ok', true, 'credited', v_row.id is not null,
                            'referrer_slug', v_referrer_slug);
end;
$$;

revoke all on function public.credit_referral_for_order(text) from public;
revoke all on function public.credit_referral_for_order(text)
  from anon, authenticated;
grant execute on function public.credit_referral_for_order(text) to service_role;

-- ============================================================
-- Approval trigger: website_orders status -> deployed_live /
-- approved_building credits the referral in the same transaction,
-- whichever path approved it (API, admin client stamping, SQL).
-- ============================================================
create or replace function public.website_orders_credit_referral()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status in ('deployed_live', 'approved_building')
     and coalesce(old.status, '') not in ('deployed_live', 'approved_building')
     and new.display_id is not null then
    begin
      perform public.credit_referral_for_order(new.display_id);
    exception when others then
      null; -- crediting must never block approval
    end;
  end if;
  return new;
end;
$$;

do $$
begin
  if to_regclass('public.website_orders') is not null then
    execute 'drop trigger if exists website_orders_credit_referral on public.website_orders';
    execute $sql$
      create trigger website_orders_credit_referral
        after update of status on public.website_orders
        for each row execute function public.website_orders_credit_referral()
    $sql$;
  end if;
end $$;

-- Make PostgREST pick up the new tables/functions immediately.
notify pgrst, 'reload schema';

-- ============================================================
-- VERIFICATION (run separately in the SQL Editor after applying):
--
-- -- (a) Both tables exist with RLS on.
-- select tablename, rowsecurity from pg_tables
--  where schemaname = 'public'
--    and tablename in ('store_referrals', 'referral_template_claims')
--  order by tablename;
-- -- EXPECTED: 2 rows, rowsecurity = true for both.
--
-- -- (b) Order referral columns landed.
-- select column_name from information_schema.columns
--  where table_schema = 'public' and table_name = 'website_orders'
--    and column_name in ('referral_code', 'referrer_slug')
--  order by column_name;
-- -- EXPECTED: referral_code, referrer_slug.
--
-- -- (c) Public validation answers (use a real active slug).
-- select * from public.validate_referral_code('NOPE-NOT-A-STORESK');
-- -- EXPECTED: status not_found. With a live slug + SK: ok, 10.
--
-- -- (d) No anon table access; owner/admin policies only.
-- select tablename, policyname, cmd, roles from pg_policies
--  where schemaname = 'public'
--    and tablename in ('store_referrals', 'referral_template_claims')
--  order by tablename, policyname;
-- -- EXPECTED: owner-read + admin-full per table, roles={authenticated}.
--
-- -- (e) Credited counts per referrer (the unlock source).
-- select referrer_slug, count(*) as credited
--   from public.store_referrals where status = 'credited'
--  group by referrer_slug order by credited desc;
-- ============================================================
