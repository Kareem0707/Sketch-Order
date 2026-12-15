-- Merchant payment gateways (2026-12-15, Module 2) — ADDITIVE ONLY.
-- Zero data loss: adds columns + storage policies, drops nothing,
-- truncates nothing. Safe to re-run (IF NOT EXISTS / drop-policy-if-
-- exists before create, the house pattern).
--
-- Real table names in this project: the merchant store table is
-- public.tenant_stores and shopper orders land in public.tenant_orders
-- (public.store_orders is the Merchant-OS COGS mirror). The spec named
-- store_orders, so the receipt/reference columns are added to BOTH
-- order tables — tenant_orders is the one checkout actually writes.
--
-- Until this runs, the app mirrors settings into
-- store_config.paymentSettings and uploads receipts to the legacy
-- `receipts` bucket (anon insert already allowed there), so nothing
-- breaks pre-SQL.

-- 1) Merchant payment settings on the store row.
alter table public.tenant_stores
  add column if not exists payment_settings_json jsonb default '{}'::jsonb;

-- 2) Transfer receipt + gateway reference on shopper orders.
alter table public.tenant_orders
  add column if not exists payment_receipt_url text;
alter table public.tenant_orders
  add column if not exists payment_reference text;

alter table public.store_orders
  add column if not exists payment_receipt_url text;
alter table public.store_orders
  add column if not exists payment_reference text;

-- 3) Allow the card-gateway method value. The original check only
-- listed cash_on_delivery / instapay / vodafone_cash; widen it to
-- include 'card' (existing rows all satisfy the wider check).
alter table public.tenant_orders
  drop constraint if exists tenant_orders_payment_method_check;
alter table public.tenant_orders
  add constraint tenant_orders_payment_method_check
  check (payment_method in ('cash_on_delivery', 'instapay', 'vodafone_cash', 'card'));

-- 4) Receipt uploads into the PRIVATE order-receipts bucket.
-- Shoppers (anon or signed-in) may INSERT only under tenant-orders/;
-- nobody public can read. The store owner (owner_email match on the
-- slug segment tenant-orders/<slug>/...) and the platform admin can
-- read for the portal lightbox (signed URLs).
insert into storage.buckets (id, name, public)
values ('order-receipts', 'order-receipts', false)
on conflict (id) do nothing;

drop policy if exists "shoppers can upload tenant order receipts" on storage.objects;
create policy "shoppers can upload tenant order receipts"
  on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'order-receipts'
    and name like 'tenant-orders/%'
  );

drop policy if exists "store owner can read tenant order receipts" on storage.objects;
create policy "store owner can read tenant order receipts"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'order-receipts'
    and (
      lower(coalesce(auth.jwt() ->> 'email', '')) = 'kelshafie8743@gmail.com'
      or exists (
        select 1
        from public.tenant_stores ts
        where ts.subdomain = split_part(name, '/', 2)
          and lower(coalesce(ts.owner_email, '')) = lower(coalesce(auth.jwt() ->> 'email', ''))
      )
    )
  );

notify pgrst, 'reload schema';
