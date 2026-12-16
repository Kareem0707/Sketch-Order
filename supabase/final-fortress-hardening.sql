-- Sketch Order — Final fortress hardening (Module 3+4, 2026-12-16)
-- ============================================================
-- Kill-switch suspension columns, store abuse reports, checkout
-- terms acceptance, and Realtime publication tightening.
--
-- Additive + idempotent + zero data loss: no table or row is
-- dropped or deleted anywhere in this file. The only removal is
-- taking sensitive tables OUT of the supabase_realtime
-- publication (a delivery setting, not data).
--
-- Run AFTER final-closure-pass-a.sql + final-closure-pass-b.sql.
-- Safe to re-run. The API code for this module is schema-
-- resilient: it deploys BEFORE this file runs (kill-switch falls
-- back to status/is_live only, abuse reports answer an honest
-- 503, terms stamping warns) and picks the new columns/table up
-- automatically once this file has run.
-- ============================================================

-- ============================================================
-- 1. tenant_stores suspension columns (kill switch)
--    status='suspended' + is_live=false remain the enforcement
--    (public_tenant_stores / get_public_store_by_slug already
--    filter status='active'); these columns record WHO/WHEN/WHY
--    and which status to restore on reactivate, so a store that
--    was suspended by the kill switch can never be confused
--    with a legacy rejected-order suspension (which must go
--    through the order flow, never a blind reactivate).
-- ============================================================
do $$
begin
  if to_regclass('public.tenant_stores') is null then
    raise notice 'fortress: tenant_stores missing, skipping suspension columns';
    return;
  end if;

  execute $sql$
    alter table public.tenant_stores
      add column if not exists suspended_at timestamptz;
    alter table public.tenant_stores
      add column if not exists suspended_by text;
    alter table public.tenant_stores
      add column if not exists suspension_reason text;
    alter table public.tenant_stores
      add column if not exists status_before_suspension text;
    alter table public.tenant_stores
      add column if not exists reactivated_at timestamptz;
    alter table public.tenant_stores
      add column if not exists reactivated_by text;
  $sql$;

  -- status_before_suspension vocabulary (drop+add keeps re-runs
  -- convergent; existing rows hold null or a valid value only).
  execute 'alter table public.tenant_stores
             drop constraint if exists tenant_stores_status_before_suspension_check';
  execute $sql$
    alter table public.tenant_stores
      add constraint tenant_stores_status_before_suspension_check
      check (status_before_suspension is null
             or status_before_suspension in ('active', 'pending'))
  $sql$;

  execute 'create index if not exists tenant_stores_suspended_idx
             on public.tenant_stores (suspended_at desc)
             where suspended_at is not null';

  -- Suspension columns are server-managed: a store owner using
  -- the portal's authenticated UPDATE must not clear their own
  -- suspension record (status itself is already pinned by the
  -- wave0 guard; this pins the kill-switch bookkeeping too).
  -- Privileged = service_role / postgres / the one platform
  -- admin email (kelshafie8743@gmail.com).
  execute $sql$
    create or replace function public.fortress_guard_tenant_suspension()
    returns trigger
    language plpgsql
    set search_path = public
    as $fn$
    declare
      v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
    begin
      if current_user in ('postgres', 'service_role', 'supabase_admin')
         or v_email = 'kelshafie8743@gmail.com' then
        return new;
      end if;
      if tg_op = 'INSERT' then
        if new.suspended_at is not null
           or new.suspended_by is not null
           or new.suspension_reason is not null
           or new.status_before_suspension is not null
           or new.reactivated_at is not null
           or new.reactivated_by is not null then
          raise exception 'tenant_stores: suspension fields are server-managed'
            using errcode = '42501';
        end if;
        return new;
      end if;
      if new.suspended_at is distinct from old.suspended_at
         or new.suspended_by is distinct from old.suspended_by
         or new.suspension_reason is distinct from old.suspension_reason
         or new.status_before_suspension is distinct from old.status_before_suspension
         or new.reactivated_at is distinct from old.reactivated_at
         or new.reactivated_by is distinct from old.reactivated_by then
        raise exception 'tenant_stores: suspension fields are server-managed'
          using errcode = '42501';
      end if;
      return new;
    end;
    $fn$;
    revoke all on function public.fortress_guard_tenant_suspension()
      from public, anon, authenticated;
    drop trigger if exists aab_fortress_guard_tenant_suspension
      on public.tenant_stores;
    create trigger aab_fortress_guard_tenant_suspension
      before insert or update on public.tenant_stores
      for each row execute function public.fortress_guard_tenant_suspension();
  $sql$;
end $$;

-- ============================================================
-- 2. store_abuse_reports — «إبلاغ عن مخالفة» from the storefront
--    footer. Written ONLY by POST /api/stores/report-abuse with
--    the service role (rate-limited + Turnstile-guarded when
--    configured). RLS: platform-admin / service-role only —
--    anon and authenticated get NO policy and NO grant, so a
--    reporter can never read reports back and a merchant can
--    never see who reported them.
-- ============================================================
create table if not exists public.store_abuse_reports (
  id uuid primary key default gen_random_uuid(),
  store_subdomain text not null
    check (store_subdomain ~ '^[a-z0-9][a-z0-9-]{0,62}$'),
  store_brand_name text,
  category text not null default 'other'
    check (category in (
      'fraud', 'counterfeit', 'prohibited_goods', 'harassment',
      'spam', 'privacy', 'other'
    )),
  details text not null
    check (char_length(btrim(details)) between 10 and 2000),
  reporter_name text,
  reporter_email text,
  reporter_phone text,
  page_url text,
  status text not null default 'new'
    check (status in ('new', 'reviewed', 'actioned', 'dismissed')),
  reviewed_by text,
  reviewed_at timestamptz,
  resolution_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Converge a pre-existing partial shape (additive top-ups only).
alter table public.store_abuse_reports
  add column if not exists store_brand_name text;
alter table public.store_abuse_reports
  add column if not exists reporter_name text;
alter table public.store_abuse_reports
  add column if not exists reporter_email text;
alter table public.store_abuse_reports
  add column if not exists reporter_phone text;
alter table public.store_abuse_reports
  add column if not exists page_url text;
alter table public.store_abuse_reports
  add column if not exists reviewed_by text;
alter table public.store_abuse_reports
  add column if not exists reviewed_at timestamptz;
alter table public.store_abuse_reports
  add column if not exists resolution_note text;
alter table public.store_abuse_reports
  add column if not exists updated_at timestamptz not null default now();

create index if not exists store_abuse_reports_status_created_idx
  on public.store_abuse_reports (status, created_at desc);
create index if not exists store_abuse_reports_store_created_idx
  on public.store_abuse_reports (store_subdomain, created_at desc);

alter table public.store_abuse_reports enable row level security;
revoke all on public.store_abuse_reports from public, anon, authenticated;
grant all on public.store_abuse_reports to postgres, service_role;
-- The admin client (authenticated as the one platform admin)
-- may read/triage directly; everyone else gets nothing.
grant select, update on public.store_abuse_reports to authenticated;
drop policy if exists "admin manages store_abuse_reports"
  on public.store_abuse_reports;
create policy "admin manages store_abuse_reports"
  on public.store_abuse_reports for all to authenticated
  using ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com');

-- ============================================================
-- 3. website_orders.terms_accepted_at — server-stamped when the
--    buyer ticks the required «أوافق على الشروط والأحكام»
--    checkbox at platform checkout (POST /api/orders/submit
--    rejects termsAccepted !== true). Null on legacy orders:
--    they predate the checkbox and are never backfilled with a
--    fabricated acceptance time.
-- ============================================================
do $$
begin
  if to_regclass('public.website_orders') is null then
    raise notice 'fortress: website_orders missing, skipping terms_accepted_at';
    return;
  end if;
  execute 'alter table public.website_orders
             add column if not exists terms_accepted_at timestamptz';
end $$;

-- ============================================================
-- 4. Realtime publication: drop SENSITIVE tables.
--    RLS gates what a subscriber receives, but a table with no
--    legitimate realtime subscriber should not be published at
--    all (defence in depth: a future permissive policy must not
--    instantly become a live feed of credentials/customers/
--    settings/audit). Dropped: credentials, audit, settings,
--    customers, profiles, user state, rate limits, abuse
--    reports, quotes, plan upgrades, promo redemptions, like
--    events, support conversations.
--    KEPT (RLS-gated refresh triggers with real subscribers +
--    polling fallback): website_orders, admin_orders,
--    tenant_stores, support_messages.
-- ============================================================
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication
                  where pubname = 'supabase_realtime') then
    raise notice 'fortress: supabase_realtime publication missing, skipping';
    return;
  end if;
  foreach t in array array[
    'admin_credentials', 'admin_audit_logs', 'admin_settings',
    'admin_customers', 'user_profiles', 'user_state',
    'api_rate_limits', 'store_abuse_reports', 'admin_custom_quotes',
    'plan_upgrade_requests', 'promo_redemptions',
    'template_like_events', 'support_conversations',
    'tenant_orders', 'store_orders', 'store_referrals',
    'merchant_referrals', 'referral_template_claims',
    'admin_promo_codes', 'admin_pricing_plans',
    'admin_template_overrides', 'inventory_logs',
    'inventory_ledger', 'store_expenses'
  ]
  loop
    if exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = t
    ) then
      execute format(
        'alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
end $$;

-- Make PostgREST pick up the new table/columns immediately.
notify pgrst, 'reload schema';

-- ============================================================
-- VERIFICATION (run separately in the SQL Editor):
-- -- (a) suspension + terms columns exist:
-- select table_name, column_name from information_schema.columns
--  where table_schema = 'public'
--    and ((table_name = 'tenant_stores' and column_name like '%suspend%')
--      or (table_name = 'website_orders'
--          and column_name = 'terms_accepted_at'))
--  order by 1, 2;
-- -- (b) abuse reports are admin/service only (one policy, the
-- --     kelshafie8743 one; no anon grant):
-- select policyname, roles, qual from pg_policies
--  where schemaname = 'public' and tablename = 'store_abuse_reports';
-- -- (c) realtime publication carries no sensitive table:
-- select tablename from pg_publication_tables
--  where pubname = 'supabase_realtime' and schemaname = 'public'
--  order by tablename;
-- ============================================================
