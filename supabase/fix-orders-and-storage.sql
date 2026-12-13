-- Sketch Order — orders + receipt-storage fix (2026-12-13)
-- ============================================================
-- HOW TO APPLY (Kareem / parent, in the Supabase dashboard):
--   1. Open https://supabase.com/dashboard/project/lztlwvpkenouovafsvzq
--   2. Left menu -> SQL Editor -> New query
--   3. Paste this WHOLE file and click Run.
--   4. Re-run the VERIFICATION queries at the bottom in a second tab.
-- Prerequisite: supabase/schema.sql + supabase/admin-schema.sql have
-- already run (website_orders / tenant_stores / admin_orders exist).
-- NOT run by the agent.
--
-- IDEMPOTENT: safe to re-run. Columns/indexes are IF NOT EXISTS,
-- policies are DROP POLICY IF EXISTS + CREATE POLICY, bucket rows
-- are upserted with public=false.
--
-- WHAT THIS ADDS (for POST /api/orders/submit + /api/orders/resend):
--   admin_orders.resend_count / last_resent_at   (resend bookkeeping)
--   website_orders.resend_count / last_resent_at (same, on the truth)
--   admin_orders.email_channel / rejection_reason (if still missing)
--   website_orders promo/store_config/rejection_reason (if missing)
--   tenant_stores.is_live / approved_at / rejection_reason
--   indexes on order_code / display_id / subdomain / slug / status /
--     customer email / last_resent_at
--   receipt buckets `receipts` + `order-receipts` — PRIVATE, always:
--     public=false is ENFORCED here (an existing public bucket is
--     flipped back to private). Reads are admin-email only; the
--     server uploads/downloads with the service-role key (bypasses
--     RLS) and the admin email carries the receipt as a CID
--     attachment — no public or signed URL is ever needed for it.
--     The legacy anon/authenticated INSERT (upload-only) policy on
--     `receipts` is kept so the existing client receipt-attach flow
--     keeps working; upload-only is not read access.
-- ============================================================

-- ---------- resend bookkeeping ----------
alter table public.admin_orders
  add column if not exists resend_count integer not null default 0;
alter table public.admin_orders
  add column if not exists last_resent_at timestamptz;
alter table public.website_orders
  add column if not exists resend_count integer not null default 0;
alter table public.website_orders
  add column if not exists last_resent_at timestamptz;

-- Backfill NULLs if the columns pre-existed without the default.
update public.admin_orders set resend_count = 0 where resend_count is null;
update public.website_orders set resend_count = 0 where resend_count is null;

-- ---------- columns the API writes that may still be missing ----------
alter table public.admin_orders
  add column if not exists email_channel text
  check (email_channel in ('resend', 'emailjs', 'resend+emailjs', 'none'));
alter table public.admin_orders
  add column if not exists rejection_reason text;
alter table public.website_orders
  add column if not exists promo_code text;
alter table public.website_orders
  add column if not exists original_amount numeric;
alter table public.website_orders
  add column if not exists discount_pct numeric;
alter table public.website_orders
  add column if not exists store_config jsonb;
alter table public.website_orders
  add column if not exists rejection_reason text;
alter table public.tenant_stores
  add column if not exists is_live boolean not null default false;
alter table public.tenant_stores
  add column if not exists approved_at timestamptz;
alter table public.tenant_stores
  add column if not exists rejection_reason text;

-- is_live mirrors status (same rule as orders-sync-migration.sql;
-- re-asserted here so this file alone is sufficient).
update public.tenant_stores
   set is_live = (status = 'active')
 where is_live is distinct from (status = 'active');

create or replace function public.tenant_stores_sync_live()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.is_live := (new.status = 'active');
  if new.status = 'active' and new.approved_at is null then
    new.approved_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists tenant_stores_sync_live on public.tenant_stores;
create trigger tenant_stores_sync_live
  before insert or update on public.tenant_stores
  for each row execute function public.tenant_stores_sync_live();

-- ---------- indexes ----------
-- display_id / order_code / subdomain are the join keys between
-- website_orders (truth), admin_orders (mirror) and tenant_stores.
create unique index if not exists website_orders_display_id_unique_idx
  on public.website_orders (display_id);
create index if not exists website_orders_subdomain_idx
  on public.website_orders (subdomain);
create index if not exists website_orders_status_idx
  on public.website_orders (status);
create index if not exists website_orders_customer_email_idx
  on public.website_orders (customer_email);
create index if not exists website_orders_last_resent_at_idx
  on public.website_orders (last_resent_at desc);
-- admin_orders.order_code already carries a UNIQUE constraint from
-- admin-schema.sql; a plain index here is harmless either way.
create index if not exists admin_orders_order_code_idx
  on public.admin_orders (order_code);
create index if not exists admin_orders_store_slug_idx
  on public.admin_orders (store_slug);
create index if not exists admin_orders_status_idx
  on public.admin_orders (status);
create index if not exists admin_orders_customer_email_idx
  on public.admin_orders (customer_email);
create index if not exists admin_orders_last_resent_at_idx
  on public.admin_orders (last_resent_at desc);
create index if not exists tenant_stores_owner_email_idx
  on public.tenant_stores (owner_email);
create index if not exists tenant_stores_status_idx
  on public.tenant_stores (status);

-- ---------- receipt buckets: PRIVATE, enforced ----------
-- on conflict ... do update flips an accidentally-public bucket back
-- to private. NEVER set public=true on either bucket.
insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do update set public = false;
insert into storage.buckets (id, name, public)
values ('order-receipts', 'order-receipts', false)
on conflict (id) do update set public = false;

-- order-receipts: admin-email only for every operation. No anon
-- policy at all (server-side service-role uploads/downloads only).
drop policy if exists "admin can read order receipts" on storage.objects;
create policy "admin can read order receipts"
  on storage.objects for select to authenticated
  using (bucket_id = 'order-receipts'
         and (auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));
drop policy if exists "admin can write order receipts" on storage.objects;
create policy "admin can write order receipts"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'order-receipts'
              and (auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));
drop policy if exists "admin can update order receipts" on storage.objects;
create policy "admin can update order receipts"
  on storage.objects for update to authenticated
  using (bucket_id = 'order-receipts'
         and (auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'))
  with check (bucket_id = 'order-receipts'
              and (auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));
drop policy if exists "admin can delete order receipts" on storage.objects;
create policy "admin can delete order receipts"
  on storage.objects for delete to authenticated
  using (bucket_id = 'order-receipts'
         and (auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));

-- receipts (legacy): reads/updates/deletes admin-email only. The
-- upload-only INSERT policies for anon/authenticated are the
-- existing client receipt-attach flow (schema.sql) — re-asserted,
-- not widened: INSERT grants no read access to anyone.
drop policy if exists "admin can read receipts" on storage.objects;
create policy "admin can read receipts"
  on storage.objects for select to authenticated
  using (bucket_id = 'receipts'
         and (auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));
drop policy if exists "admin can update receipts" on storage.objects;
create policy "admin can update receipts"
  on storage.objects for update to authenticated
  using (bucket_id = 'receipts'
         and (auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'))
  with check (bucket_id = 'receipts'
              and (auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));
drop policy if exists "admin can delete receipts" on storage.objects;
create policy "admin can delete receipts"
  on storage.objects for delete to authenticated
  using (bucket_id = 'receipts'
         and (auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));
drop policy if exists "anon can upload receipts" on storage.objects;
create policy "anon can upload receipts"
  on storage.objects for insert to anon
  with check (bucket_id = 'receipts');
drop policy if exists "authenticated can upload receipts" on storage.objects;
create policy "authenticated can upload receipts"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts');
-- The old broad update policies let anyone rewrite any receipt;
-- admin-only update above replaces them.
drop policy if exists "anon can update receipts" on storage.objects;
drop policy if exists "authenticated can update receipts" on storage.objects;

-- ============================================================
-- VERIFICATION (run separately in the SQL Editor after applying):
--
-- -- (a) Resend + API columns exist.
-- select table_name, column_name from information_schema.columns
--  where table_schema = 'public'
--    and ((table_name = 'admin_orders'
--          and column_name in ('resend_count', 'last_resent_at', 'email_channel', 'rejection_reason'))
--      or (table_name = 'website_orders'
--          and column_name in ('resend_count', 'last_resent_at', 'promo_code',
--                              'original_amount', 'discount_pct', 'store_config', 'rejection_reason'))
--      or (table_name = 'tenant_stores'
--          and column_name in ('is_live', 'approved_at', 'rejection_reason')))
--  order by table_name, column_name;
-- -- EXPECTED: 14 rows.
--
-- -- (b) BOTH receipt buckets are private. MUST be public=false.
-- select id, public from storage.buckets
--  where id in ('receipts', 'order-receipts') order by id;
-- -- EXPECTED: 2 rows, public = false for both.
--
-- -- (c) No public read on receipts: every SELECT policy on
-- --     storage.objects for these buckets is admin-email gated,
-- --     and no anon SELECT policy exists.
-- select policyname, cmd, roles from pg_policies
--  where schemaname = 'storage' and tablename = 'objects'
--    and (qual like '%receipts%' or with_check like '%receipts%')
--  order by policyname;
-- -- EXPECTED: admin read/write/update/delete rows mention the two
-- -- admin emails; the only anon row is "anon can upload receipts"
-- -- (INSERT). No anon/authenticated SELECT without the email check.
--
-- -- (d) Indexes landed.
-- select indexname from pg_indexes
--  where schemaname = 'public'
--    and indexname in ('website_orders_display_id_unique_idx',
--                      'website_orders_last_resent_at_idx',
--                      'admin_orders_order_code_idx',
--                      'admin_orders_last_resent_at_idx',
--                      'tenant_stores_owner_email_idx')
--  order by indexname;
-- -- EXPECTED: 5 rows.
--
-- -- (e) Resend counters default to 0, never NULL.
-- select count(*) as null_counts from public.admin_orders
--  where resend_count is null;
-- select count(*) as null_counts from public.website_orders
--  where resend_count is null;
-- -- EXPECTED: 0 and 0.
-- ============================================================
