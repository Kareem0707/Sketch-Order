-- Sketch Order — M3/M5 orders-sync migration (2026-12-13)
-- ============================================================
-- HOW TO APPLY (Kareem / parent, in the Supabase dashboard):
--   1. Open https://supabase.com/dashboard/project/lztlwvpkenouovafsvzq
--   2. Left menu -> SQL Editor -> New query
--   3. Paste this WHOLE file and click Run.
--   4. Re-run the VERIFICATION queries at the bottom in a second tab.
-- Prerequisite: supabase/schema.sql + supabase/admin-schema.sql have
-- already run (website_orders / tenant_stores / admin_orders /
-- admin_customers exist). NOT run by the agent.
--
-- IDEMPOTENT: safe to re-run. Columns/indexes are IF NOT EXISTS,
-- policies are DROP POLICY IF EXISTS + CREATE POLICY, functions are
-- CREATE OR REPLACE, the bucket insert is ON CONFLICT DO NOTHING.
--
-- DECISION — merchant_stores vs tenant_stores: tenant_stores IS the
-- merchant store table (schema.sql; merchant-os-schema.sql FKs point
-- at tenant_stores.subdomain; the merchant portal + public storefront
-- read it). A separate merchant_stores table would split the source
-- of truth, so M3/M5 maps onto tenant_stores:
--   pending merchant store  = tenant_stores row, status='pending',
--                             is_live=false (inserted by
--                             POST /api/orders/submit, ignore-on-
--                             conflict so a live store never drops)
--   approved / live store   = status='active', is_live=true
--                             (POST /api/admin/orders approve, or the
--                             existing client approval stamping)
-- is_live is kept in sync from status by trigger, so the existing
-- client approval flow (which only writes status) stays correct.
--
-- WHAT THIS ADDS:
--   tenant_stores.is_live / approved_at + sync trigger + owner index
--   admin_orders.email_channel / admin_customers email index
--     (email_channel records ACTUAL delivery: resend / emailjs /
--      resend+emailjs / none — see api/_lib/email.ts; the Resend
--      onboarding sender only reaches karimo07zsc@gmail.com until a
--      custom domain is verified. kasedkarim.com is NOT Kareem's —
--      no domain is configured here or anywhere in this batch.)
--   order-receipts private storage bucket + admin-only policies
--     (server uploads with the service-role key, which bypasses RLS;
--     the legacy `receipts` bucket + policies are untouched)
--   upsert_admin_customer()  atomic customer upsert (service only)
--   approve_order_sync()     atomic approve across admin_orders +
--                            website_orders + tenant_stores
--                            (service only; full store_config
--                            stamping stays in the admin client)
-- ============================================================

-- ---------- tenant_stores: is_live / approved_at ----------
alter table public.tenant_stores
  add column if not exists is_live boolean not null default false;
alter table public.tenant_stores
  add column if not exists approved_at timestamptz;

-- Backfill from the existing status source of truth.
update public.tenant_stores
   set is_live = (status = 'active')
 where is_live is distinct from (status = 'active');

create or replace function public.tenant_stores_sync_live()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- status is the source of truth; is_live always mirrors it, even
  -- when the existing client approval only writes status='active'.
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

-- ---------- indexes (owner_email / store_slug / status) ----------
create index if not exists tenant_stores_owner_email_idx
  on public.tenant_stores (owner_email);
create index if not exists tenant_stores_status_idx
  on public.tenant_stores (status);
-- tenant_stores.subdomain is already UNIQUE (schema.sql).
create index if not exists admin_orders_store_slug_idx
  on public.admin_orders (store_slug);
create index if not exists admin_orders_status_idx
  on public.admin_orders (status);
create index if not exists admin_orders_customer_email_idx
  on public.admin_orders (customer_email);
create index if not exists website_orders_customer_email_idx
  on public.website_orders (customer_email);
create index if not exists admin_customers_email_idx
  on public.admin_customers (email);

-- ---------- email_channel (actual delivery channel) ----------
alter table public.admin_orders
  add column if not exists email_channel text
  check (email_channel in ('resend', 'emailjs', 'resend+emailjs', 'none'));
alter table public.admin_custom_quotes
  add column if not exists email_channel text
  check (email_channel in ('resend', 'emailjs', 'resend+emailjs', 'none'));

-- ---------- order-receipts bucket (private) ----------
-- Receipts uploaded by POST /api/orders/submit (service role).
-- admin_orders.receipt_url holds the object path
-- (<order_code>/<file>); when upload fails it holds the compressed
-- data URL instead. The legacy `receipts` bucket stays as-is for
-- website_orders.receipt_path + the current admin signed-URL viewer.
insert into storage.buckets (id, name, public)
values ('order-receipts', 'order-receipts', false)
on conflict (id) do nothing;

-- Admin-only reads/writes for signed-in admins. No anon policy at
-- all: the public never uploads or reads here (server-side only).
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

-- RLS note: tenant_stores / admin_orders / admin_customers policies
-- already match the API columns (schema.sql strict merchant auth:
-- anon reads ACTIVE stores only, owner/admin otherwise;
-- admin-schema.sql: admin full access + public pending insert).
-- The API writes with the service-role key, which bypasses RLS;
-- nothing public gains new access from this file.

-- ---------- atomic customer upsert (service role only) ----------
create or replace function public.upsert_admin_customer(
  p_full_name text,
  p_email text,
  p_phone_whatsapp text,
  p_city text,
  p_amount_egp numeric,
  p_store_slug text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.admin_customers (
    full_name, email, phone_whatsapp, city, total_spent_egp,
    orders_count, stores_slugs, first_order_at, last_order_at
  ) values (
    p_full_name, lower(p_email), p_phone_whatsapp, p_city,
    coalesce(p_amount_egp, 0), 1,
    case when p_store_slug is null then '{}'::text[] else array[p_store_slug] end,
    now(), now()
  )
  on conflict (email) do update set
    full_name = coalesce(excluded.full_name, public.admin_customers.full_name),
    phone_whatsapp = coalesce(excluded.phone_whatsapp, public.admin_customers.phone_whatsapp),
    city = coalesce(excluded.city, public.admin_customers.city),
    total_spent_egp = public.admin_customers.total_spent_egp + coalesce(p_amount_egp, 0),
    orders_count = public.admin_customers.orders_count + 1,
    stores_slugs = case
      when p_store_slug is null
        or p_store_slug = any (public.admin_customers.stores_slugs)
        then public.admin_customers.stores_slugs
      else public.admin_customers.stores_slugs || p_store_slug
    end,
    first_order_at = coalesce(public.admin_customers.first_order_at, now()),
    last_order_at = now(),
    updated_at = now();
end;
$$;
revoke all on function public.upsert_admin_customer(text, text, text, text, numeric, text) from public;
revoke all on function public.upsert_admin_customer(text, text, text, text, numeric, text) from anon, authenticated;
grant execute on function public.upsert_admin_customer(text, text, text, text, numeric, text) to service_role;

-- ---------- atomic approve (service role only) ----------
-- One transaction: admin_orders approved (+ mirror created if it was
-- missing), website_orders deployed_live, tenant_stores active /
-- is_live (pending row flipped, or created from the order). Full
-- store_config stamping (products/categories/layout/images) stays
-- in the admin client — this flips statuses only.
create or replace function public.approve_order_sync(p_order_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.website_orders%rowtype;
begin
  select * into o
    from public.website_orders
   where display_id = p_order_code
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  insert into public.admin_orders (
    order_code, customer_name, customer_email, customer_phone,
    store_name, store_slug, plan_id, template_slug, amount_egp,
    original_amount_egp, discount_pct, payment_method, receipt_url,
    status
  ) values (
    o.display_id, o.client_name, o.customer_email, o.whatsapp_number,
    o.brand_name, o.subdomain,
    case o.selected_plan
      when 'standard' then 'economy'
      when 'pro' then 'pro'
      else 'custom_3d'
    end,
    o.template_id, o.amount, o.original_amount, o.discount_pct,
    o.payment_method, o.receipt_path, 'approved'
  )
  on conflict (order_code) do update
    set status = 'approved', updated_at = now();

  update public.website_orders
     set status = 'deployed_live',
         approved_at = coalesce(approved_at, now())
   where id = o.id;

  insert into public.tenant_stores (
    subdomain, brand_name, owner_name, owner_phone, owner_email,
    plan_tier, status, is_live, approved_at, template_id, store_config
  ) values (
    o.subdomain, o.brand_name, o.client_name, o.whatsapp_number,
    o.customer_email, o.selected_plan, 'active', true, now(),
    o.template_id, coalesce(o.store_config, '{}'::jsonb)
  )
  on conflict (subdomain) do update
    set status = 'active',
        is_live = true,
        approved_at = coalesce(public.tenant_stores.approved_at, now());

  return jsonb_build_object(
    'ok', true,
    'order_code', o.display_id,
    'store_slug', o.subdomain
  );
end;
$$;
revoke all on function public.approve_order_sync(text) from public;
revoke all on function public.approve_order_sync(text) from anon, authenticated;
grant execute on function public.approve_order_sync(text) to service_role;

-- ============================================================

-- ============================================================
-- M4 additions: customer owner-read + rejection reason + realtime
-- ============================================================
alter table public.admin_orders add column if not exists rejection_reason text;
alter table public.website_orders add column if not exists rejection_reason text;
alter table public.tenant_stores add column if not exists rejection_reason text;

-- Owner can read own orders/stores (authenticated, email match)
drop policy if exists "owner read own admin_orders" on public.admin_orders;
create policy "owner read own admin_orders" on public.admin_orders
  for select to authenticated
  using (lower(customer_email) = lower(coalesce(auth.jwt()->>'email','')));
drop policy if exists "owner read own website_orders" on public.website_orders;
create policy "owner read own website_orders" on public.website_orders
  for select to authenticated
  using (lower(customer_email) = lower(coalesce(auth.jwt()->>'email','')));
drop policy if exists "owner read own tenant_stores" on public.tenant_stores;
create policy "owner read own tenant_stores" on public.tenant_stores
  for select to authenticated
  using (lower(owner_email) = lower(coalesce(auth.jwt()->>'email','')));

-- Realtime publication (idempotent guard)
do $$ begin
  alter publication supabase_realtime add table public.admin_orders;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.tenant_stores;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.website_orders;
exception when duplicate_object then null; end $$;

-- VERIFICATION (run separately in the SQL Editor after applying):
--
-- -- (a) New columns exist.
-- select table_name, column_name from information_schema.columns
--  where table_schema = 'public'
--    and ((table_name = 'tenant_stores' and column_name in ('is_live', 'approved_at'))
--      or (table_name = 'admin_orders' and column_name = 'email_channel')
--      or (table_name = 'admin_custom_quotes' and column_name = 'email_channel'))
--  order by table_name, column_name;
-- -- EXPECTED: 4 rows.
--
-- -- (b) is_live mirrors status everywhere (trigger + backfill).
-- select count(*) as mismatched from public.tenant_stores
--  where is_live is distinct from (status = 'active');
-- -- EXPECTED: 0.
--
-- -- (c) Private order-receipts bucket + admin-only policies.
-- select id, public from storage.buckets where id = 'order-receipts';
-- -- EXPECTED: 1 row, public = false.
-- select policyname, cmd, roles from pg_policies
--  where schemaname = 'storage' and tablename = 'objects'
--    and policyname like '%order receipts%'
--  order by policyname;
-- -- EXPECTED: 4 rows, roles = {authenticated}, every qual mentions
-- -- karimo07zsc@gmail.com and kelshafie8743@gmail.com. No anon rows.
--
-- -- (d) Indexes landed.
-- select indexname from pg_indexes
--  where schemaname = 'public'
--    and indexname in ('tenant_stores_owner_email_idx',
--                      'tenant_stores_status_idx',
--                      'admin_orders_store_slug_idx',
--                      'admin_orders_status_idx',
--                      'admin_orders_customer_email_idx',
--                      'website_orders_customer_email_idx',
--                      'admin_customers_email_idx')
--  order by indexname;
-- -- EXPECTED: 7 rows.
--
-- -- (e) RPCs exist and are NOT executable by anon/authenticated.
-- select proname,
--        has_function_privilege('anon', oid, 'execute') as anon_exec,
--        has_function_privilege('authenticated', oid, 'execute') as auth_exec,
--        has_function_privilege('service_role', oid, 'execute') as service_exec
--   from pg_proc
--  where pronamespace = 'public'::regnamespace
--    and proname in ('approve_order_sync', 'upsert_admin_customer')
--  order by proname;
-- -- EXPECTED: 2 rows, anon_exec = false, auth_exec = false,
-- -- service_exec = true.
--
-- -- (f) Approve verdict for an unknown code (no side effects).
-- -- Run as service role / SQL editor only:
-- select public.approve_order_sync('SK-NOPE00');
-- -- EXPECTED: {"ok": false, "error": "not_found"}.
-- ============================================================
