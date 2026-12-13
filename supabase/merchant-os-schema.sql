-- Sketch Order — M5 Merchant OS schema (2026-12-13)
-- ============================================================
-- HOW TO APPLY (Kareem, after review — NOT run by the agent):
--   Supabase dashboard -> SQL Editor -> paste this file -> Run.
-- Idempotent: safe to re-run.
--
-- WHAT THIS ADDS (nothing existing is altered or dropped):
--   store_categories / store_products  normalized catalog (mirror of
--     tenant_stores.store_config products/categories)
--   store_orders        mirror of tenant_orders + COGS/net-profit freeze
--   inventory_logs      every stock movement (deduct/restore/manual)
--   store_expenses      merchant expenses (net-profit reporting)
--   deduct_stock() / restore_stock()  atomic SECURITY DEFINER RPCs:
--     stock + sold_count + inventory_logs + COGS freeze in ONE txn.
--
-- UNTIL THIS RUNS: the app uses the config-based fallback
-- (store_config products/orders + localStorage logs) — live stores
-- are unaffected. See src/lib/merchantOsSync.ts.
--
-- ACCESS: store-scoped owner-email or platform admin, same rule as
-- tenant_orders (strict merchant auth, schema.sql). Anon: NO access
-- to any merchant-os table (public storefront keeps reading
-- tenant_stores.store_config). RPCs check the JWT email themselves.
-- ============================================================

-- ---------- store_categories ----------
create table if not exists public.store_categories (
  id uuid primary key default gen_random_uuid(),
  store_subdomain text not null references public.tenant_stores (subdomain) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (store_subdomain, name)
);

-- ---------- store_products ----------
create table if not exists public.store_products (
  id uuid primary key default gen_random_uuid(),
  store_subdomain text not null references public.tenant_stores (subdomain) on delete cascade,
  -- Catalog product id from store_config (CustomProduct.id).
  product_key text not null,
  name text not null,
  category text,
  price numeric not null default 0,
  cost_price numeric,
  stock_quantity integer,               -- null = untracked (unlimited)
  variant_stock jsonb not null default '{}'::jsonb,  -- {"size|color": qty}
  sold_count integer not null default 0,
  visible boolean not null default true,
  product jsonb not null default '{}'::jsonb,        -- full CustomProduct snapshot
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_subdomain, product_key)
);
create index if not exists store_products_store_idx on public.store_products (store_subdomain);

-- ---------- store_orders (mirror of tenant_orders + freeze) ----------
create table if not exists public.store_orders (
  id uuid primary key default gen_random_uuid(),
  store_subdomain text not null references public.tenant_stores (subdomain) on delete cascade,
  tenant_order_id uuid references public.tenant_orders (id) on delete set null,
  display_id text not null,
  status text not null default 'new'
    check (status in ('new', 'confirmed', 'shipped', 'delivered', 'cancelled')),
  -- Items with frozen unit_cost/cogs/net_profit per line (JSONB).
  items jsonb not null default '[]'::jsonb,
  total_amount numeric not null default 0,
  cogs_total numeric,
  net_profit numeric,
  stock_applied boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_subdomain, display_id)
);
create index if not exists store_orders_store_idx on public.store_orders (store_subdomain);

-- ---------- inventory_logs ----------
create table if not exists public.inventory_logs (
  id uuid primary key default gen_random_uuid(),
  store_subdomain text not null references public.tenant_stores (subdomain) on delete cascade,
  product_key text not null,
  variant_key text not null default '',
  delta integer not null,               -- signed: -deduct / +restore
  balance_after integer,
  reason text not null check (reason in ('order_deduct', 'order_restore', 'manual_adjust')),
  order_display_id text,
  created_at timestamptz not null default now()
);
create index if not exists inventory_logs_store_idx
  on public.inventory_logs (store_subdomain, created_at desc);

-- ---------- store_expenses ----------
create table if not exists public.store_expenses (
  id uuid primary key default gen_random_uuid(),
  store_subdomain text not null references public.tenant_stores (subdomain) on delete cascade,
  label text not null,
  amount numeric not null check (amount >= 0),
  spent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists store_expenses_store_idx on public.store_expenses (store_subdomain);

-- ---------- RLS: owner-email or platform admin, store-scoped ----------
alter table public.store_categories enable row level security;
alter table public.store_products enable row level security;
alter table public.store_orders enable row level security;
alter table public.inventory_logs enable row level security;
alter table public.store_expenses enable row level security;

-- One policy per table; the EXISTS check is the same owner rule as
-- tenant_orders. Admin emails match schema.sql exactly.
do $$
declare t text;
begin
  foreach t in array array['store_categories','store_products','store_orders','inventory_logs','store_expenses']
  loop
    execute format('drop policy if exists "owner or admin merchant os" on public.%I', t);
    execute format($f$
      create policy "owner or admin merchant os" on public.%I
        for all to authenticated
        using (exists (
          select 1 from public.tenant_stores s
          where s.subdomain = %I.store_subdomain
            and (s.owner_email = (auth.jwt() ->> 'email')
                 or (auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'))
        ))
        with check (exists (
          select 1 from public.tenant_stores s
          where s.subdomain = %I.store_subdomain
            and (s.owner_email = (auth.jwt() ->> 'email')
                 or (auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'))
        ))
    $f$, t, t, t);
  end loop;
end $$;

-- Grants: authenticated only (RLS decides rows). Anon gets nothing.
grant select, insert, update, delete on public.store_categories to authenticated;
grant select, insert, update, delete on public.store_products to authenticated;
grant select, insert, update, delete on public.store_orders to authenticated;
grant select, insert, update, delete on public.inventory_logs to authenticated;
grant select, insert, update, delete on public.store_expenses to authenticated;
revoke all on public.store_categories from anon;
revoke all on public.store_products from anon;
revoke all on public.store_orders from anon;
revoke all on public.inventory_logs from anon;
revoke all on public.store_expenses from anon;

-- ---------- atomic stock RPCs ----------
-- Shared guard: caller must own the store (or be platform admin).
create or replace function public.merchant_os_assert_owner(p_store_subdomain text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.tenant_stores s
    where s.subdomain = p_store_subdomain
      and (s.owner_email = (auth.jwt() ->> 'email')
           or (auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'))
  ) then
    raise exception 'not store owner';
  end if;
end;
$$;
revoke execute on function public.merchant_os_assert_owner(text) from public;

-- deduct_stock: ONE transaction — variant/product stock decrement
-- (floor 0), sold_count increment, inventory_logs rows, and the
-- COGS/net-profit freeze on store_orders. Idempotent per order:
-- a second call for an order with stock_applied = true is a no-op
-- returning false. p_items: [{product_id, variant_key, qty,
-- unit_cost, unit_price}]. Products missing from store_products
-- (not yet backfilled) are logged with balance null, never error.
create or replace function public.deduct_stock(
  p_store_subdomain text,
  p_order_display_id text,
  p_items jsonb
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  v_balance integer;
  v_cogs numeric := 0;
  v_profit numeric := 0;
  v_any_cost boolean := false;
  v_frozen jsonb := '[]'::jsonb;
begin
  perform public.merchant_os_assert_owner(p_store_subdomain);

  insert into public.store_orders (store_subdomain, display_id, items)
  values (p_store_subdomain, p_order_display_id, p_items)
  on conflict (store_subdomain, display_id) do nothing;

  -- Idempotency gate: claim the deduction atomically.
  update public.store_orders
     set stock_applied = true, updated_at = now()
   where store_subdomain = p_store_subdomain
     and display_id = p_order_display_id
     and stock_applied = false;
  if not found then
    return false;  -- already deducted
  end if;

  for item in select * from jsonb_array_elements(p_items)
  loop
    v_balance := null;
    if coalesce(item ->> 'variant_key', '') <> '' then
      update public.store_products sp
         set variant_stock = jsonb_set(
               sp.variant_stock,
               array[item ->> 'variant_key'],
               to_jsonb(greatest(0,
                 coalesce((sp.variant_stock ->> (item ->> 'variant_key'))::integer, 0)
                 - (item ->> 'qty')::integer))),
             sold_count = sp.sold_count + (item ->> 'qty')::integer,
             updated_at = now()
       where sp.store_subdomain = p_store_subdomain
         and sp.product_key = item ->> 'product_id'
         and sp.variant_stock ? (item ->> 'variant_key')
      returning (sp.variant_stock ->> (item ->> 'variant_key'))::integer into v_balance;
    end if;
    if v_balance is null then
      update public.store_products sp
         set stock_quantity = case when sp.stock_quantity is null then null
                                   else greatest(0, sp.stock_quantity - (item ->> 'qty')::integer) end,
             sold_count = sp.sold_count + (item ->> 'qty')::integer,
             updated_at = now()
       where sp.store_subdomain = p_store_subdomain
         and sp.product_key = item ->> 'product_id'
      returning sp.stock_quantity into v_balance;
    end if;

    insert into public.inventory_logs
      (store_subdomain, product_key, variant_key, delta, balance_after, reason, order_display_id)
    values (p_store_subdomain, item ->> 'product_id', coalesce(item ->> 'variant_key', ''),
            -(item ->> 'qty')::integer, v_balance, 'order_deduct', p_order_display_id);

    -- COGS freeze (unit cost snapshot at deduction time).
    if item ->> 'unit_cost' is not null then
      v_any_cost := true;
      v_cogs := v_cogs + (item ->> 'unit_cost')::numeric * (item ->> 'qty')::integer;
      v_profit := v_profit
        + ((item ->> 'unit_price')::numeric - (item ->> 'unit_cost')::numeric)
          * (item ->> 'qty')::integer;
      v_frozen := v_frozen || jsonb_build_object(
        'product_id', item ->> 'product_id',
        'variant_key', coalesce(item ->> 'variant_key', ''),
        'qty', (item ->> 'qty')::integer,
        'unit_price', (item ->> 'unit_price')::numeric,
        'unit_cost', (item ->> 'unit_cost')::numeric,
        'cogs', (item ->> 'unit_cost')::numeric * (item ->> 'qty')::integer,
        'net_profit', ((item ->> 'unit_price')::numeric - (item ->> 'unit_cost')::numeric)
                      * (item ->> 'qty')::integer);
    else
      v_frozen := v_frozen || item;
    end if;
  end loop;

  update public.store_orders
     set items = v_frozen,
         cogs_total = case when v_any_cost then v_cogs else null end,
         net_profit = case when v_any_cost then v_profit else null end,
         updated_at = now()
   where store_subdomain = p_store_subdomain and display_id = p_order_display_id;
  return true;
end;
$$;
revoke execute on function public.deduct_stock(text, text, jsonb) from public;
grant execute on function public.deduct_stock(text, text, jsonb) to authenticated;

-- restore_stock: exact inverse (cancel). No-op returning false when
-- the order was never deducted. Frozen COGS stays on the row for
-- audit; status becomes 'cancelled'.
create or replace function public.restore_stock(
  p_store_subdomain text,
  p_order_display_id text,
  p_items jsonb
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
  v_balance integer;
begin
  perform public.merchant_os_assert_owner(p_store_subdomain);

  update public.store_orders
     set stock_applied = false, status = 'cancelled', updated_at = now()
   where store_subdomain = p_store_subdomain
     and display_id = p_order_display_id
     and stock_applied = true;
  if not found then
    return false;  -- never deducted (or already restored)
  end if;

  for item in select * from jsonb_array_elements(p_items)
  loop
    v_balance := null;
    if coalesce(item ->> 'variant_key', '') <> '' then
      update public.store_products sp
         set variant_stock = jsonb_set(
               sp.variant_stock,
               array[item ->> 'variant_key'],
               to_jsonb(coalesce((sp.variant_stock ->> (item ->> 'variant_key'))::integer, 0)
                        + (item ->> 'qty')::integer)),
             sold_count = greatest(0, sp.sold_count - (item ->> 'qty')::integer),
             updated_at = now()
       where sp.store_subdomain = p_store_subdomain
         and sp.product_key = item ->> 'product_id'
         and sp.variant_stock ? (item ->> 'variant_key')
      returning (sp.variant_stock ->> (item ->> 'variant_key'))::integer into v_balance;
    end if;
    if v_balance is null then
      update public.store_products sp
         set stock_quantity = case when sp.stock_quantity is null then null
                                   else sp.stock_quantity + (item ->> 'qty')::integer end,
             sold_count = greatest(0, sp.sold_count - (item ->> 'qty')::integer),
             updated_at = now()
       where sp.store_subdomain = p_store_subdomain
         and sp.product_key = item ->> 'product_id'
      returning sp.stock_quantity into v_balance;
    end if;

    insert into public.inventory_logs
      (store_subdomain, product_key, variant_key, delta, balance_after, reason, order_display_id)
    values (p_store_subdomain, item ->> 'product_id', coalesce(item ->> 'variant_key', ''),
            (item ->> 'qty')::integer, v_balance, 'order_restore', p_order_display_id);
  end loop;
  return true;
end;
$$;
revoke execute on function public.restore_stock(text, text, jsonb) from public;
grant execute on function public.restore_stock(text, text, jsonb) to authenticated;

-- Verification (run manually after apply):
--   select count(*) from information_schema.tables
--    where table_schema = 'public'
--      and table_name in ('store_categories','store_products','store_orders',
--                         'inventory_logs','store_expenses');  -- expect 5
