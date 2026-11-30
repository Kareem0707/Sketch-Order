-- Sketch Order — Phase 2 (Supabase) schema
-- ============================================================
-- HOW TO APPLY (after the Supabase project is created):
--   1. Open the Supabase dashboard → SQL Editor → New query.
--   2. Paste this whole file and run it.
--   3. Create the admin user in Authentication → Users, then
--      replace the placeholder UID in the admin policy below.
--   4. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel
--      (Project → Settings → Environment Variables) and in .env
--      for local development. Never commit real keys.
--
-- TABLES (mirror the TypeScript types in src/types/index.ts):
--   website_orders  ← ClientOrderRequest  (a client buying a website)
--   tenant_stores   ← TenantStoreAccount  (an approved, live client store)
--   tenant_orders   ← TenantCustomerOrder (an order placed inside a live store)
-- Receipt images live in the private `receipts` storage bucket;
-- only the storage path is stored on the order row.
-- ============================================================

-- ---------- website_orders ----------
create table if not exists public.website_orders (
  id uuid primary key default gen_random_uuid(),
  -- Client-facing order number (SK-XXXX). Kept separate because it is not a uuid.
  display_id text,
  created_at timestamptz not null default now(),
  client_name text not null,
  customer_email text,
  is_google_verified boolean not null default false,
  whatsapp_number text not null,
  brand_name text not null,
  subdomain text not null unique,
  selected_plan text not null check (selected_plan in ('standard', 'pro', 'custom')),
  plan_name text not null,
  -- NULL for custom plans, which have no fixed numeric price.
  amount numeric,
  template_id text not null,
  template_name text not null,
  payment_method text not null default 'instapay' check (payment_method = 'instapay'),
  transaction_ref text,
  receipt_path text,
  receipt_name text,
  receipt_uploaded_at timestamptz,
  notes text,
  status text not null default 'pending_review'
    check (status in ('pending_review', 'approved_building', 'deployed_live', 'cancelled')),
  approved_at timestamptz
);
create index if not exists website_orders_subdomain_idx on public.website_orders (subdomain);
create index if not exists website_orders_status_idx on public.website_orders (status);

-- ---------- tenant_stores ----------
create table if not exists public.tenant_stores (
  tenant_id uuid primary key default gen_random_uuid(),
  subdomain text not null unique,
  brand_name text not null,
  owner_name text not null,
  owner_phone text not null,
  owner_email text,
  plan_tier text not null check (plan_tier in ('standard', 'pro', 'custom')),
  status text not null default 'pending'
    check (status in ('active', 'pending', 'suspended')),
  template_id text not null,
  store_config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  sales_total numeric not null default 0,
  orders_count integer not null default 0,
  custom_domain text,
  vercel_status text check (vercel_status in ('verified', 'pending_dns', 'not_registered'))
);
create index if not exists tenant_stores_status_idx on public.tenant_stores (status);

-- ---------- tenant_orders ----------
create table if not exists public.tenant_orders (
  id uuid primary key default gen_random_uuid(),
  -- Client-facing order number (ORD-XXXX). Kept separate because it is not a uuid.
  display_id text,
  tenant_subdomain text not null references public.tenant_stores (subdomain) on delete cascade,
  created_at timestamptz not null default now(),
  customer_name text not null,
  customer_phone text not null,
  customer_governorate text not null,
  customer_address text not null,
  items jsonb not null default '[]'::jsonb,
  total_amount numeric not null,
  payment_method text not null
    check (payment_method in ('cash_on_delivery', 'instapay', 'vodafone_cash')),
  status text not null default 'new'
    check (status in ('new', 'confirmed', 'shipped', 'delivered', 'cancelled')),
  notes text
);
create index if not exists tenant_orders_tenant_idx on public.tenant_orders (tenant_subdomain);

-- ---------- storage bucket for InstaPay receipts ----------
insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

-- ---------- row level security ----------
alter table public.website_orders enable row level security;
alter table public.tenant_stores enable row level security;
alter table public.tenant_orders enable row level security;

-- Clients (anonymous) can submit a website order, but cannot read or change orders.
drop policy if exists "anon can insert website orders" on public.website_orders;
create policy "anon can insert website orders"
  on public.website_orders for insert to anon with check (true);

-- The live storefront is public: anyone can read an active store by subdomain.
drop policy if exists "anon can read active stores" on public.tenant_stores;
create policy "anon can read active stores"
  on public.tenant_stores for select to anon using (status = 'active');

-- Customers can place an order inside a live store.
drop policy if exists "anon can insert tenant orders" on public.tenant_orders;
create policy "anon can insert tenant orders"
  on public.tenant_orders for insert to anon with check (true);

-- Merchant writes without a merchant-auth system (Phase 2 tradeoff):
-- the merchant portal logs in by subdomain only, so anonymous writes are
-- limited to exactly the fields a merchant needs, on active stores only.
-- Supabase grants anon broad table privileges by default, so the broad
-- UPDATE grant is revoked first and only these columns are re-granted.
-- Customer PII in website_orders stays protected: only the signed-in admin
-- can read or change website orders (see admin policies below).
revoke update on public.tenant_stores from anon;
grant update (store_config, sales_total, orders_count) on public.tenant_stores to anon;
drop policy if exists "anon can update active store fields" on public.tenant_stores;
create policy "anon can update active store fields"
  on public.tenant_stores for update to anon
  using (status = 'active') with check (status = 'active');

revoke update on public.tenant_orders from anon;
grant update (status) on public.tenant_orders to anon;
drop policy if exists "anon can update tenant order status" on public.tenant_orders;
create policy "anon can update tenant order status"
  on public.tenant_orders for update to anon
  using (true) with check (true);

-- Website-order receipt attach (bug found 2026-11-30 by live test):
-- the order submit flow inserts the row, uploads the receipt, then updates
-- the row with the receipt path — but anon had no UPDATE grant on
-- website_orders, so that update was denied, the row was deleted and the
-- order fell back to localStorage (table stayed empty). Same pattern as
-- above: revoke broad UPDATE, grant only the receipt columns.
revoke update on public.website_orders from anon;
grant update (receipt_path, receipt_name, receipt_uploaded_at) on public.website_orders to anon;
drop policy if exists "anon can attach receipt to website order" on public.website_orders;
create policy "anon can attach receipt to website order"
  on public.website_orders for update to anon
  using (true) with check (true);

-- Admin: full access for signed-in users.
-- TODO after creating the admin user in Supabase Auth:
-- replace `auth.uid() is not null` with `auth.uid() = '<ADMIN_USER_UUID>'`
-- for a single-admin setup.
drop policy if exists "admin full access website_orders" on public.website_orders;
create policy "admin full access website_orders"
  on public.website_orders for all to authenticated using (auth.uid() is not null);
drop policy if exists "admin full access tenant_stores" on public.tenant_stores;
create policy "admin full access tenant_stores"
  on public.tenant_stores for all to authenticated using (auth.uid() is not null);
drop policy if exists "admin full access tenant_orders" on public.tenant_orders;
create policy "admin full access tenant_orders"
  on public.tenant_orders for all to authenticated using (auth.uid() is not null);

-- Receipts: anyone can upload a receipt while ordering; only signed-in admin can read them.
drop policy if exists "anon can upload receipts" on storage.objects;
create policy "anon can upload receipts"
  on storage.objects for insert to anon with check (bucket_id = 'receipts');
-- Uploads with upsert:true run ON CONFLICT DO UPDATE, which needs an UPDATE
-- policy too (bug found 2026-11-30: the receipt upload failed even with the
-- INSERT policy and full storage grants). The code now uploads with
-- upsert:false, but this policy keeps upserts possible for future callers.
drop policy if exists "anon can update receipts" on storage.objects;
create policy "anon can update receipts"
  on storage.objects for update to anon
  using (bucket_id = 'receipts') with check (bucket_id = 'receipts');
drop policy if exists "admin can read receipts" on storage.objects;
create policy "admin can read receipts"
  on storage.objects for select to authenticated using (bucket_id = 'receipts');

-- ---------- table grants (bug found 2026-11-30 by live test) ----------
-- This Supabase project grants anon/authenticated only REFERENCES, TRIGGER
-- and TRUNCATE on these tables by default, so the RLS policies above were
-- not enough on their own: every Supabase call was denied with 42501
-- (permission denied) before any policy was evaluated. Grant exactly the
-- privileges each role needs; the RLS policies still decide WHICH rows
-- each role can touch. Safe to re-run: grants are idempotent.
-- website_orders: anon inserts orders and attaches receipts; admin does everything.
grant insert on public.website_orders to anon;
grant update (receipt_path, receipt_name, receipt_uploaded_at) on public.website_orders to anon;
grant select, insert, update, delete on public.website_orders to authenticated;
-- tenant_stores: anon reads active stores (public storefront) and updates the
-- merchant columns; admin does everything.
grant select on public.tenant_stores to anon;
grant update (store_config, sales_total, orders_count) on public.tenant_stores to anon;
grant select, insert, update, delete on public.tenant_stores to authenticated;
-- tenant_orders: anon inserts customer orders and updates status; admin does everything.
grant insert on public.tenant_orders to anon;
grant update (status) on public.tenant_orders to anon;
grant select, insert, update, delete on public.tenant_orders to authenticated;

-- Storage grants (same missing-grants issue as the tables): anon and
-- authenticated also need DML privileges on storage.objects for receipt
-- uploads and signed-URL reads; the RLS policies above still restrict
-- uploads to the receipts bucket and reads to the signed-in admin.
grant select, insert, update, delete on storage.objects to anon;
grant select, insert, update, delete on storage.objects to authenticated;
