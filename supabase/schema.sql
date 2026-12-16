-- Sketch Order — Phase 2 (Supabase) schema
-- ============================================================
-- WAVE 0 (2026-12-16): supabase/wave0-security-lockdown.sql is
-- the FINAL AUTHORITY for policies/grants/guard triggers/RPCs
-- and must run LAST. Admin lists here name kelshafie8743@gmail.com
-- ONLY (SEC-26), but this file still grants anon/authenticated
-- direct order writes; re-running it after Wave 0 re-opens
-- SEC-1/2/4/17/18 —
-- always re-run wave0-security-lockdown.sql afterwards and
-- verify with supabase/verify-wave0-live.sql.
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
  payment_method text not null default 'instapay' check (payment_method in ('instapay', 'vodafone_cash')),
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
-- display_id is the client-facing order number (SK-XXXXXX). It must be
-- unique: the old 4-digit scheme collided, and update/delete used to
-- match on display_id alone. Enforced by unique index (NULLs allowed,
-- Postgres treats them as distinct) — see migration
-- 20261210_order_display_id_unique.sql for the live-DB apply steps.
create unique index if not exists website_orders_display_id_unique_idx on public.website_orders (display_id);

-- The Studio draft config the client ordered with (template, products,
-- accent, colorSchemeId) — added 2026-12-01 so approval can carry the
-- color-scheme choice into the deployed store. Idempotent: safe to re-run
-- the whole schema. Until this line is run on the live DB, the app inserts
-- orders without the column instead (see storePersistence.ts).
alter table public.website_orders add column if not exists store_config jsonb;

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

-- The public storefront read, the customer checkout insert, and all
-- merchant policies live in the STRICT MERCHANT AUTH section below
-- (they are defined once, there, so the two roles never drift apart).

-- ============================================================
-- STRICT MERCHANT AUTH (2026-12-02) — how access works now
-- The merchant portal signs in with Google THROUGH Supabase Auth
-- (supabase.auth.signInWithOAuth), so every request from the portal
-- carries a real JWT whose email is (auth.jwt() ->> 'email'). RLS
-- checks that email against the store's owner_email before any
-- merchant read/write. Google Identity Services (client-side only) is
-- still used for the navbar / order-form identity, but it grants
-- NOTHING in the database anymore.
-- The platform admin is kelshafie8743@gmail.com ONLY (SEC-26;
-- karimo07zsc@gmail.com is a normal merchant/customer account and
-- the Resend owner-copy recipient — not an admin).
--
-- ANON (no session) can still do exactly these public things:
--   - insert website orders + attach receipts (ordering a website)
--   - insert tenant orders (a customer checking out in a live store)
--   - read ACTIVE tenant_stores (the public storefront)
--   - upload receipts to the `receipts` bucket
--   - execute increment_store_counters (checkout counter bump)
-- ANON can NO LONGER:
--   - read ANY tenant_orders — the 2026-12-01 policy "anon can read
--     orders of active stores" is REMOVED below. It let anyone with a
--     store link (store URLs are public) read that store's customer
--     names, phones, governorates, addresses, items and totals.
--   - update tenant_stores or tenant_orders at all
--   - read receipts (admin-only now)
-- AUTHENTICATED (signed in) can additionally:
--   - read ACTIVE stores (a signed-in user must still load a public
--     storefront — anon-only policies do not apply to the
--     `authenticated` role)
--   - read / insert / update ONLY the stores they own (owner_email =
--     JWT email), or ALL stores when the JWT email is a platform admin
--   - read / update ONLY the orders of stores they own (or all, as admin)
--   - insert website orders + attach receipts (ordering while signed in)
-- DASHBOARD PREREQUISITE (not code): Auth → Providers → Google must
-- be enabled with the "Sketch Order Web" OAuth client, and the
-- Redirect URLs must allow https://sketchorder.vercel.app/ (the portal
-- signs in with redirectTo https://sketchorder.vercel.app/?portal=<sub>).
-- ============================================================

-- Customers can place an order inside a live store. Both roles need
-- it: a signed-in merchant testing their own store checks out as
-- `authenticated`, and the anon-only policy would not apply to them.
drop policy if exists "anon can insert tenant orders" on public.tenant_orders;
create policy "anon can insert tenant orders"
  on public.tenant_orders for insert to anon with check (true);
drop policy if exists "authenticated can insert tenant orders" on public.tenant_orders;
create policy "authenticated can insert tenant orders"
  on public.tenant_orders for insert to authenticated with check (true);

-- Merchant reads: ONLY the store owner or a platform admin. The JWT
-- email comes from the Supabase Google sign-in — RLS itself enforces
-- ownership, so no client-side check is trusted for the data.
-- The open-read policy from 2026-12-01 is REMOVED here, with its grant.
drop policy if exists "anon can read orders of active stores" on public.tenant_orders;
revoke select on public.tenant_orders from anon;
drop policy if exists "owner or admin can read tenant orders" on public.tenant_orders;
create policy "owner or admin can read tenant orders"
  on public.tenant_orders for select to authenticated using (
    exists (
      select 1 from public.tenant_stores s
      where s.subdomain = tenant_orders.tenant_subdomain
        and (
          s.owner_email = (auth.jwt() ->> 'email')
          or (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com')
        )
    )
  );

-- Merchant writes: ONLY the store owner or a platform admin may change
-- an order's status (the old anon USING (true) policy is removed).
revoke update on public.tenant_orders from anon;
grant update (status) on public.tenant_orders to authenticated;
drop policy if exists "anon can update tenant order status" on public.tenant_orders;
drop policy if exists "owner or admin can update tenant order status" on public.tenant_orders;
create policy "owner or admin can update tenant order status"
  on public.tenant_orders for update to authenticated
  using (
    exists (
      select 1 from public.tenant_stores s
      where s.subdomain = tenant_orders.tenant_subdomain
        and (
          s.owner_email = (auth.jwt() ->> 'email')
          or (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com')
        )
    )
  )
  with check (
    exists (
      select 1 from public.tenant_stores s
      where s.subdomain = tenant_orders.tenant_subdomain
        and (
          s.owner_email = (auth.jwt() ->> 'email')
          or (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com')
        )
    )
  );

-- The live storefront is public: anyone can read an active store.
-- Signed-in users need the same rule under the `authenticated` role
-- (anon-only policies do not apply to them), otherwise a merchant
-- signed in to the portal could not load any public storefront.
drop policy if exists "anon can read active stores" on public.tenant_stores;
create policy "anon can read active stores"
  on public.tenant_stores for select to anon using (status = 'active');
drop policy if exists "authenticated can read active stores" on public.tenant_stores;
create policy "authenticated can read active stores"
  on public.tenant_stores for select to authenticated using (status = 'active');

-- Owner/admin reads: the owner sees their own stores in ANY status (a
-- pending store must still appear in their portal list); the admin
-- sees every store.
drop policy if exists "owner or admin can read tenant stores" on public.tenant_stores;
create policy "owner or admin can read tenant stores"
  on public.tenant_stores for select to authenticated using (
    owner_email = (auth.jwt() ->> 'email')
    or (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com')
  );

-- Merchant writes: ONLY owner/admin, via the authenticated role. The
-- old anon UPDATE grant/policy is removed — anon can no longer rewrite
-- a store's config, counters or anything else.
revoke update on public.tenant_stores from anon;
drop policy if exists "anon can update active store fields" on public.tenant_stores;
drop policy if exists "owner or admin can update tenant stores" on public.tenant_stores;
create policy "owner or admin can update tenant stores"
  on public.tenant_stores for update to authenticated
  using (
    owner_email = (auth.jwt() ->> 'email')
    or (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com')
  )
  with check (
    owner_email = (auth.jwt() ->> 'email')
    or (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com')
  );

-- The merchant portal upserts the whole store row (saveTenantStore),
-- which needs INSERT privilege + an INSERT policy for the owner's own
-- rows (the admin inserts new stores under the admin policy below).
drop policy if exists "owner or admin can insert tenant stores" on public.tenant_stores;
create policy "owner or admin can insert tenant stores"
  on public.tenant_stores for insert to authenticated
  with check (
    owner_email = (auth.jwt() ->> 'email')
    or (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com')
  );

-- A signed-in user ordering a website checks out as `authenticated`.
drop policy if exists "authenticated can insert website orders" on public.website_orders;
create policy "authenticated can insert website orders"
  on public.website_orders for insert to authenticated with check (true);
drop policy if exists "authenticated can attach receipt to website order" on public.website_orders;
create policy "authenticated can attach receipt to website order"
  on public.website_orders for update to authenticated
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

-- Admin: full access ONLY for the platform admin email.
-- SECURITY FIX (2026-12-02): this used to be `auth.uid() is not null`,
-- which matched ANY signed-in user. Once merchants sign in via Google
-- OAuth they are `authenticated` too — under the old clause any
-- merchant could have read every website order, store and receipt.
-- The admin signs in via Google OAuth as kelshafie8743@gmail.com
-- (the only platform admin, SEC-26).
drop policy if exists "admin full access website_orders" on public.website_orders;
create policy "admin full access website_orders"
  on public.website_orders for all to authenticated
  using ((auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'));
drop policy if exists "admin full access tenant_stores" on public.tenant_stores;
create policy "admin full access tenant_stores"
  on public.tenant_stores for all to authenticated
  using ((auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'));
drop policy if exists "admin full access tenant_orders" on public.tenant_orders;
create policy "admin full access tenant_orders"
  on public.tenant_orders for all to authenticated
  using ((auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'));

-- Receipts: anyone can upload a receipt while ordering; only the
-- platform admin can read them. Both roles need the upload policies:
-- a signed-in user ordering a website uploads as `authenticated`.
drop policy if exists "anon can upload receipts" on storage.objects;
create policy "anon can upload receipts"
  on storage.objects for insert to anon with check (bucket_id = 'receipts');
drop policy if exists "authenticated can upload receipts" on storage.objects;
create policy "authenticated can upload receipts"
  on storage.objects for insert to authenticated with check (bucket_id = 'receipts');
-- Uploads with upsert:true run ON CONFLICT DO UPDATE, which needs an UPDATE
-- policy too (bug found 2026-11-30: the receipt upload failed even with the
-- INSERT policy and full storage grants). The code now uploads with
-- upsert:false, but this policy keeps upserts possible for future callers.
drop policy if exists "anon can update receipts" on storage.objects;
create policy "anon can update receipts"
  on storage.objects for update to anon
  using (bucket_id = 'receipts') with check (bucket_id = 'receipts');
drop policy if exists "authenticated can update receipts" on storage.objects;
create policy "authenticated can update receipts"
  on storage.objects for update to authenticated
  using (bucket_id = 'receipts') with check (bucket_id = 'receipts');
-- SECURITY FIX (2026-12-02): receipt reads used to be open to ANY
-- authenticated user. Merchants are authenticated now, so that would
-- have let any merchant read every client's InstaPay receipt. Admin
-- emails only — the admin panel creates the signed URLs while signed
-- in as the admin.
drop policy if exists "admin can read receipts" on storage.objects;
create policy "admin can read receipts"
  on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'));

-- ---------- checkout counter bump (SECURITY DEFINER) ----------
-- The customer checkout bumps a store's sales_total/orders_count, but
-- anon may no longer UPDATE tenant_stores under strict merchant auth
-- (and the checkout runs as anon). The bump lives in this SECURITY
-- DEFINER function instead: it runs with the function owner's rights
-- and bypasses RLS. It only bumps ACTIVE stores, and only when a
-- matching customer order landed in the last 10 minutes — an anonymous
-- caller cannot inflate a store's counters out of thin air. The
-- counters are display figures only (Analytics derives from the
-- orders table), and the function returns false when nothing bumped so
-- the caller can report it without losing the order itself. The bump
-- is also atomic: the old read-modify-write in the app could lose a
-- bump when two customers checked out at the same moment.
create or replace function public.increment_store_counters(p_subdomain text, p_amount numeric)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.tenant_stores s
     set sales_total = coalesce(s.sales_total, 0) + p_amount,
         orders_count = coalesce(s.orders_count, 0) + 1
   where s.subdomain = p_subdomain
     and s.status = 'active'
     and exists (
       select 1 from public.tenant_orders o
        where o.tenant_subdomain = p_subdomain
          and o.total_amount = p_amount
          and o.created_at > now() - interval '10 minutes'
     );
  return found;
end;
$$;
revoke execute on function public.increment_store_counters(text, numeric) from public;
grant execute on function public.increment_store_counters(text, numeric) to anon, authenticated;

-- ---------- admin website-order status update (SECURITY DEFINER) ----------
-- Added 2026-12-10 with the column-restricted UPDATE grant above: the
-- admin panel approves/cancels website orders (status + approved_at),
-- but the admin signs in as `authenticated` — the same role merchants
-- hold — so no table UPDATE grant can let the admin update status
-- without also letting every merchant do it. This function runs with
-- the owner's rights (bypasses RLS and the column grant) and refuses
-- anyone whose JWT email is not the platform admin email.
-- updateWebsiteOrderStatus in src/lib/storePersistence.ts calls it;
-- it falls back to a direct UPDATE until this migration is applied.
create or replace function public.admin_update_website_order_status(p_order_id uuid, p_status text, p_approved_at timestamptz default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if (auth.jwt() ->> 'email') not in ('kelshafie8743@gmail.com') then
    raise exception 'not admin';
  end if;
  update public.website_orders
     set status = p_status,
         approved_at = coalesce(p_approved_at, approved_at)
   where id = p_order_id;
  return found;
end;
$$;
revoke execute on function public.admin_update_website_order_status(uuid, text, timestamptz) from public;
grant execute on function public.admin_update_website_order_status(uuid, text, timestamptz) to authenticated;

-- ---------- table grants (bug found 2026-11-30 by live test) ----------
-- This Supabase project grants anon/authenticated only REFERENCES, TRIGGER
-- and TRUNCATE on these tables by default, so the RLS policies above were
-- not enough on their own: every Supabase call was denied with 42501
-- (permission denied) before any policy was evaluated. Grant exactly the
-- privileges each role needs; the RLS policies still decide WHICH rows
-- each role can touch. Safe to re-run: grants are idempotent.
-- website_orders: anon inserts orders and attaches receipts; a signed-in
-- user ordering a website does the same as `authenticated`.
grant insert on public.website_orders to anon;
grant update (receipt_path, receipt_name, receipt_uploaded_at) on public.website_orders to anon;
-- SECURITY FIX (2026-12-10): `authenticated` used to hold a BROAD UPDATE
-- grant on website_orders, and the "authenticated can attach receipt"
-- policy above is using(true) — so ANY signed-in merchant could rewrite
-- ANY website order (status, amount, subdomain, ...), not just attach a
-- receipt. Same column-restricted pattern as anon above: revoke the broad
-- UPDATE, grant only the three receipt columns. The admin full-access
-- POLICY above is untouched (RLS still gates rows to the admin
-- email), but a grant is role-wide and the admin signs in as
-- `authenticated` too — so the admin's own status updates (approve /
-- cancel) can no longer go through a direct UPDATE. They go through the
-- SECURITY DEFINER function `admin_update_website_order_status` below,
-- which checks the caller's JWT email against the admin email.
revoke update on public.website_orders from authenticated;
grant select, insert, delete on public.website_orders to authenticated;
grant update (receipt_path, receipt_name, receipt_uploaded_at) on public.website_orders to authenticated;
-- tenant_stores: anon reads active stores (public storefront) ONLY —
-- no anon UPDATE anymore (strict merchant auth). Authenticated
-- owners/admins read/insert/update their own/all rows (RLS policies
-- decide which); admin does everything.
grant select on public.tenant_stores to anon;
grant select, insert, update, delete on public.tenant_stores to authenticated;
-- tenant_orders: anon inserts customer orders ONLY — NO anon SELECT and
-- NO anon UPDATE anymore (strict merchant auth; the old grants are
-- revoked here). Authenticated owners/admins read/update their own/all
-- orders; admin does everything.
grant insert on public.tenant_orders to anon;
revoke select on public.tenant_orders from anon;
revoke update on public.tenant_orders from anon;
grant select, insert, update, delete on public.tenant_orders to authenticated;

-- Storage grants (same missing-grants issue as the tables): anon and
-- authenticated also need DML privileges on storage.objects for receipt
-- uploads and signed-URL reads; the RLS policies above still restrict
-- uploads to the receipts bucket and reads to the signed-in admin.
grant select, insert, update, delete on storage.objects to anon;
grant select, insert, update, delete on storage.objects to authenticated;
