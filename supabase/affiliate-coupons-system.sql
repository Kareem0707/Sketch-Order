-- Sketch Order — affiliate partner coupons (Module 3, 2026-12-23).
-- Additive + idempotent: safe to re-run; touches no existing data
-- except NULL-only snapshot backfill on website_orders. Never
-- mutates website_orders.amount (the charged net — there is no
-- final_price column) or status.
--
-- Reality this adapts to (verified in supabase/*.sql):
--   * Coupon table is public.admin_promo_codes (no promo_codes
--     table exists): id, code UNIQUE, discount_pct, max_uses,
--     used_count, expires_at, is_active.
--   * website_orders already has promo_code / original_amount /
--     discount_pct / amount (net) / status in
--     (pending_review, approved_building, deployed_live, rejected,
--     cancelled, archived).
--   * Referral {SLUG}SK codes also land in promo_code; they get
--     gross/discount backfill but commission 'none' (no matching
--     admin_promo_codes row).
--
-- Apply in the Supabase SQL Editor, then the API picks the columns
-- up (schemaReady flips true). Until applied, admin analytics
-- answers from legacy columns with a warning and partner/PIN/
-- payout endpoints refuse honestly.

begin;

-- ------------------------------------------------------------------
-- 1. Partner + commission terms on admin_promo_codes
-- ------------------------------------------------------------------
alter table public.admin_promo_codes
  add column if not exists partner_name text;
alter table public.admin_promo_codes
  add column if not exists partner_email text;
alter table public.admin_promo_codes
  add column if not exists partner_phone text;
alter table public.admin_promo_codes
  add column if not exists partner_notes text;
alter table public.admin_promo_codes
  add column if not exists commission_type text not null default 'none';
alter table public.admin_promo_codes
  add column if not exists commission_value numeric not null default 0;
alter table public.admin_promo_codes
  add column if not exists partner_access_code_hash text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'admin_promo_codes_commission_type_check'
      and conrelid = 'public.admin_promo_codes'::regclass
  ) then
    alter table public.admin_promo_codes
      add constraint admin_promo_codes_commission_type_check
      check (commission_type in ('none', 'percent', 'fixed'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'admin_promo_codes_commission_value_check'
      and conrelid = 'public.admin_promo_codes'::regclass
  ) then
    alter table public.admin_promo_codes
      add constraint admin_promo_codes_commission_value_check
      check (
        commission_value >= 0
        and (commission_type <> 'percent' or commission_value <= 90)
      );
  end if;
end $$;

create index if not exists admin_promo_codes_partner_email_idx
  on public.admin_promo_codes (lower(partner_email))
  where partner_email is not null;

-- The PIN hash is server-only. The admin browser reaches this
-- table only through the service-role /api/admin/data gateway and
-- the dedicated /api/admin/coupons endpoint (which never selects
-- the hash into a response); direct anon/authenticated column
-- access to the hash is revoked so no PostgREST select can leak it.
revoke select (partner_access_code_hash)
  on public.admin_promo_codes from anon, authenticated;

-- ------------------------------------------------------------------
-- 2. Money snapshots on website_orders (stamped server-side at
--    submit from the ACTIVE coupon terms; never client amounts)
-- ------------------------------------------------------------------
alter table public.website_orders
  add column if not exists gross_amount numeric;
alter table public.website_orders
  add column if not exists promo_discount_amount numeric;
alter table public.website_orders
  add column if not exists partner_commission_type text;
alter table public.website_orders
  add column if not exists partner_commission_rate numeric;
alter table public.website_orders
  add column if not exists partner_commission_amount numeric;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'website_orders_money_snapshot_check'
      and conrelid = 'public.website_orders'::regclass
  ) then
    alter table public.website_orders
      add constraint website_orders_money_snapshot_check
      check (
        (gross_amount is null or gross_amount >= 0)
        and (promo_discount_amount is null or promo_discount_amount >= 0)
        and (partner_commission_rate is null or partner_commission_rate >= 0)
        and (partner_commission_amount is null or partner_commission_amount >= 0)
        and (
          partner_commission_type is null
          or partner_commission_type in ('none', 'percent', 'fixed')
        )
        and (
          partner_commission_type is distinct from 'percent'
          or partner_commission_rate is null
          or partner_commission_rate <= 90
        )
      );
  end if;
end $$;

create index if not exists website_orders_promo_code_idx
  on public.website_orders (upper(promo_code))
  where promo_code is not null;

-- Backfill NULL snapshots only, only where a promo was used.
-- Gross = original_amount (fallback: amount when no original was
-- recorded); discount = gross - amount (never negative);
-- commission terms = the coupon's CURRENT terms (historical rows
-- predate snapshots — this is the documented approximation; rows
-- stamped at submit from now on are exact). amount/status are
-- never touched. Re-running only fills rows still NULL.
with terms as (
  select
    o.id as order_id,
    c.commission_type,
    c.commission_value
  from public.website_orders o
  left join public.admin_promo_codes c
    on upper(c.code) = upper(o.promo_code)
  where o.promo_code is not null
    and btrim(o.promo_code) <> ''
)
update public.website_orders o
set
  gross_amount = coalesce(o.gross_amount, o.original_amount, o.amount),
  promo_discount_amount = coalesce(
    o.promo_discount_amount,
    greatest(
      0,
      coalesce(o.original_amount, o.amount, 0) - coalesce(o.amount, 0)
    )
  ),
  partner_commission_type = coalesce(
    o.partner_commission_type,
    coalesce(t.commission_type, 'none')
  ),
  partner_commission_rate = coalesce(
    o.partner_commission_rate,
    case
      when t.commission_type in ('percent', 'fixed')
        then t.commission_value
      else 0
    end
  ),
  partner_commission_amount = coalesce(
    o.partner_commission_amount,
    case
      when t.commission_type = 'percent'
        then round(coalesce(o.amount, 0) * least(t.commission_value, 90) / 100, 2)
      when t.commission_type = 'fixed'
        then least(coalesce(o.amount, 0), t.commission_value)
      else 0
    end
  )
from terms t
where t.order_id = o.id
  and (
    o.gross_amount is null
    or o.promo_discount_amount is null
    or o.partner_commission_type is null
    or o.partner_commission_rate is null
    or o.partner_commission_amount is null
  );

-- ------------------------------------------------------------------
-- 3. Payout ledger (append-only; overpay prevented server-side in
--    /api/admin/coupons against earned - paidOut per coupon)
-- ------------------------------------------------------------------
create table if not exists public.promo_coupon_payouts (
  id uuid primary key default gen_random_uuid(),
  promo_code text not null,
  partner_email text,
  partner_name text,
  amount numeric not null check (amount > 0),
  method text not null default 'other'
    check (method in ('instapay', 'vodafone_cash', 'cash', 'bank_transfer', 'other')),
  reference text,
  notes text,
  paid_at timestamptz not null default now(),
  created_by text,
  created_at timestamptz not null default now()
);

create index if not exists promo_coupon_payouts_code_idx
  on public.promo_coupon_payouts (upper(promo_code), paid_at desc);
create index if not exists promo_coupon_payouts_partner_email_idx
  on public.promo_coupon_payouts (lower(partner_email))
  where partner_email is not null;
create index if not exists promo_coupon_payouts_paid_at_idx
  on public.promo_coupon_payouts (paid_at desc);

-- RLS on, ZERO policies: service role only (API + backup gateway).
alter table public.promo_coupon_payouts enable row level security;
revoke all on public.promo_coupon_payouts from anon, authenticated;
grant all on public.promo_coupon_payouts to postgres, service_role;

commit;

-- PostgREST must see the new columns/table immediately.
notify pgrst, 'reload schema';

-- ==================================================================
-- VERIFICATION (run separately after applying):
-- select column_name from information_schema.columns
--  where table_schema = 'public'
--    and ((table_name = 'admin_promo_codes' and column_name like 'partner_%')
--      or (table_name = 'admin_promo_codes' and column_name like 'commission_%')
--      or (table_name = 'website_orders' and column_name in
--          ('gross_amount','promo_discount_amount','partner_commission_type',
--           'partner_commission_rate','partner_commission_amount')));
-- -- EXPECTED: 7 + 5 = 12 rows.
-- select tablename, rowsecurity from pg_tables
--  where schemaname = 'public' and tablename = 'promo_coupon_payouts';
-- -- EXPECTED: rowsecurity = true; and zero rows in pg_policies for it.
-- select count(*) from public.website_orders
--  where promo_code is not null and gross_amount is null;
-- -- EXPECTED: 0 (backfill filled every promo order).
-- ==================================================================
