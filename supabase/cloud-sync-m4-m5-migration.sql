-- Sketch Order — M4/M5 cloud-sync migration (2026-12-13, Worker C)
-- ============================================================
-- HOW TO APPLY (Kareem / parent, in the Supabase dashboard):
--   1. Open https://supabase.com/dashboard/project/lztlwvpkenouovafsvzq
--   2. Left menu -> SQL Editor -> New query
--   3. Paste this WHOLE file and click Run.
--   4. Re-run the VERIFICATION queries at the bottom in a second tab.
-- Prerequisites: supabase/schema.sql + supabase/admin-schema.sql +
-- supabase/orders-sync-migration.sql already run. NOT run by agent.
-- IDEMPOTENT: safe to re-run.
--
-- Canonical tables only — website_orders / admin_orders /
-- tenant_stores (tenant_stores IS the merchant store table; there
-- is deliberately NO merchant_stores). Receipts stay in the PRIVATE
-- buckets and ride email as CID attachments (existing flow).
--
-- WHAT THIS ADDS:
--   user_state            M4 profile/favorites/drafts per normalized
--                         email (Google sign-in hydrate/save-state)
--   email_notified/error  on website_orders + email_error on
--                         admin_orders (submit saves the real email
--                         outcome, incl. the 6s-timeout error)
--   status vocabulary     website_orders +rejected/archived,
--                         tenant_stores +archived (archive excludes
--                         the order/store from customer lists)
--   submit_order_sync()   atomic website+admin+tenant write
--   reject_order_sync()   atomic reject (+reason)
--   archive_order_sync()  atomic archive (is_live=false)
--   delete_order_sync()   atomic hard delete for E2E test cleanup
--                         (frees the slug + order code for reuse)
-- All RPCs are service-role only; the API verifies the admin/user
-- token before calling them.
-- ============================================================

-- ---------- M4: user_state ----------
create table if not exists public.user_state (
  email text primary key check (email = lower(email)),
  profile jsonb not null default '{}'::jsonb,
  favorites jsonb not null default '[]'::jsonb,
  drafts jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.user_state enable row level security;

-- Owner (authenticated, email match) full access to own row; admin
-- read for support. The API writes with the service role (bypasses
-- RLS) after verifying the Google/Supabase token server-side.
drop policy if exists "owner manages own user_state" on public.user_state;
create policy "owner manages own user_state" on public.user_state
  for all to authenticated
  using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')))
  with check (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
drop policy if exists "admin reads user_state" on public.user_state;
create policy "admin reads user_state" on public.user_state
  for select to authenticated
  using ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));

-- ---------- email outcome columns ----------
alter table public.admin_orders add column if not exists email_error text;
alter table public.website_orders add column if not exists email_notified boolean not null default false;
alter table public.website_orders add column if not exists email_channel text
  check (email_channel in ('resend', 'emailjs', 'resend+emailjs', 'none'));
alter table public.website_orders add column if not exists email_error text;
-- Columns the submit RPC writes (may already exist from earlier files).
alter table public.website_orders add column if not exists promo_code text;
alter table public.website_orders add column if not exists original_amount numeric;
alter table public.website_orders add column if not exists discount_pct numeric;
alter table public.website_orders add column if not exists store_config jsonb;
alter table public.website_orders add column if not exists rejection_reason text;
alter table public.admin_orders add column if not exists rejection_reason text;
alter table public.tenant_stores add column if not exists rejection_reason text;
alter table public.tenant_stores add column if not exists is_live boolean not null default false;
alter table public.tenant_stores add column if not exists approved_at timestamptz;

-- ---------- status vocabulary: rejected / archived ----------
alter table public.website_orders drop constraint if exists website_orders_status_check;
alter table public.website_orders add constraint website_orders_status_check
  check (status in ('pending_review', 'approved_building', 'deployed_live',
                    'rejected', 'cancelled', 'archived'));
alter table public.tenant_stores drop constraint if exists tenant_stores_status_check;
alter table public.tenant_stores add constraint tenant_stores_status_check
  check (status in ('active', 'pending', 'suspended', 'archived'));
-- admin_orders already allows pending/approved/rejected/archived.

-- is_live always mirrors status (archived/suspended/pending = false).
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

-- ---------- atomic submit (service role only) ----------
-- One transaction: website_orders (source of truth) + admin_orders
-- mirror + tenant_stores pending row (ignore-on-conflict: a live
-- store is never downgraded by a repeat order). Returns the
-- website_orders id so the API can readback-verify it.
create or replace function public.submit_order_sync(
  p_website jsonb,
  p_admin jsonb,
  p_store jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.website_orders (
    id, display_id, client_name, customer_email, is_google_verified,
    whatsapp_number, brand_name, subdomain, selected_plan, plan_name,
    amount, template_id, template_name, payment_method, transaction_ref,
    receipt_path, receipt_name, receipt_uploaded_at, notes,
    promo_code, original_amount, discount_pct, status, store_config
  ) values (
    (p_website ->> 'id')::uuid,
    p_website ->> 'display_id',
    p_website ->> 'client_name',
    p_website ->> 'customer_email',
    coalesce((p_website ->> 'is_google_verified')::boolean, false),
    p_website ->> 'whatsapp_number',
    p_website ->> 'brand_name',
    p_website ->> 'subdomain',
    p_website ->> 'selected_plan',
    p_website ->> 'plan_name',
    (p_website ->> 'amount')::numeric,
    p_website ->> 'template_id',
    p_website ->> 'template_name',
    p_website ->> 'payment_method',
    p_website ->> 'transaction_ref',
    p_website ->> 'receipt_path',
    p_website ->> 'receipt_name',
    (p_website ->> 'receipt_uploaded_at')::timestamptz,
    p_website ->> 'notes',
    p_website ->> 'promo_code',
    (p_website ->> 'original_amount')::numeric,
    (p_website ->> 'discount_pct')::numeric,
    coalesce(p_website ->> 'status', 'pending_review'),
    p_website -> 'store_config'
  )
  returning id into v_id;

  insert into public.admin_orders (
    order_code, customer_name, customer_email, customer_phone,
    store_name, store_slug, plan_id, template_slug, amount_egp,
    original_amount_egp, discount_pct, payment_method, receipt_url,
    status, email_notified
  ) values (
    p_admin ->> 'order_code',
    p_admin ->> 'customer_name',
    p_admin ->> 'customer_email',
    p_admin ->> 'customer_phone',
    p_admin ->> 'store_name',
    p_admin ->> 'store_slug',
    p_admin ->> 'plan_id',
    p_admin ->> 'template_slug',
    (p_admin ->> 'amount_egp')::numeric,
    (p_admin ->> 'original_amount_egp')::numeric,
    (p_admin ->> 'discount_pct')::numeric,
    p_admin ->> 'payment_method',
    p_admin ->> 'receipt_url',
    coalesce(p_admin ->> 'status', 'pending'),
    false
  )
  on conflict (order_code) do update
    set status = excluded.status, updated_at = now();

  insert into public.tenant_stores (
    subdomain, brand_name, owner_name, owner_phone, owner_email,
    plan_tier, status, template_id, store_config
  ) values (
    p_store ->> 'subdomain',
    p_store ->> 'brand_name',
    p_store ->> 'owner_name',
    p_store ->> 'owner_phone',
    p_store ->> 'owner_email',
    p_store ->> 'plan_tier',
    coalesce(p_store ->> 'status', 'pending'),
    p_store ->> 'template_id',
    coalesce(p_store -> 'store_config', '{}'::jsonb)
  )
  on conflict (subdomain) do nothing;

  return jsonb_build_object(
    'ok', true,
    'id', v_id,
    'display_id', p_website ->> 'display_id',
    'subdomain', p_website ->> 'subdomain'
  );
end;
$$;
revoke all on function public.submit_order_sync(jsonb, jsonb, jsonb) from public;
revoke all on function public.submit_order_sync(jsonb, jsonb, jsonb) from anon, authenticated;
grant execute on function public.submit_order_sync(jsonb, jsonb, jsonb) to service_role;

-- ---------- atomic reject (service role only) ----------
create or replace function public.reject_order_sync(
  p_order_code text,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.website_orders%rowtype;
begin
  select * into o from public.website_orders
   where display_id = p_order_code for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  update public.website_orders
     set status = 'rejected', rejection_reason = p_reason
   where id = o.id;

  insert into public.admin_orders (
    order_code, customer_name, customer_email, customer_phone,
    store_name, store_slug, plan_id, template_slug, amount_egp,
    payment_method, status, rejection_reason
  ) values (
    o.display_id, o.client_name, o.customer_email, o.whatsapp_number,
    o.brand_name, o.subdomain,
    case o.selected_plan when 'standard' then 'economy'
         when 'pro' then 'pro' else 'custom_3d' end,
    o.template_id, o.amount, o.payment_method, 'rejected', p_reason
  )
  on conflict (order_code) do update
    set status = 'rejected',
        rejection_reason = excluded.rejection_reason,
        updated_at = now();

  -- Pending store goes suspended (not live, not customer-visible as
  -- approved); receipt re-submission flips the order back to pending.
  update public.tenant_stores
     set status = 'suspended', is_live = false, rejection_reason = p_reason
   where subdomain = o.subdomain and status <> 'active';

  return jsonb_build_object('ok', true, 'order_code', o.display_id,
                            'store_slug', o.subdomain, 'status', 'rejected');
end;
$$;
revoke all on function public.reject_order_sync(text, text) from public;
revoke all on function public.reject_order_sync(text, text) from anon, authenticated;
grant execute on function public.reject_order_sync(text, text) to service_role;

-- ---------- atomic archive (service role only) ----------
-- E2E/test cleanup + admin archive: order archived everywhere,
-- store archived + is_live=false, excluded from customer lists
-- (مواقعي / tracking / user sync) while the rows remain for audit.
create or replace function public.archive_order_sync(p_order_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.website_orders%rowtype;
begin
  select * into o from public.website_orders
   where display_id = p_order_code for update;
  if not found then
    -- Mirror-only order: archive the mirror row alone.
    update public.admin_orders set status = 'archived', updated_at = now()
     where order_code = p_order_code;
    if found then
      return jsonb_build_object('ok', true, 'order_code', p_order_code,
                                'status', 'archived', 'mirror_only', true);
    end if;
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  update public.website_orders set status = 'archived' where id = o.id;
  update public.admin_orders
     set status = 'archived', updated_at = now()
   where order_code = o.display_id;
  update public.tenant_stores
     set status = 'archived', is_live = false
   where subdomain = o.subdomain;

  return jsonb_build_object('ok', true, 'order_code', o.display_id,
                            'store_slug', o.subdomain, 'status', 'archived');
end;
$$;
revoke all on function public.archive_order_sync(text) from public;
revoke all on function public.archive_order_sync(text) from anon, authenticated;
grant execute on function public.archive_order_sync(text) to service_role;

-- ---------- atomic hard delete (service role only) ----------
-- Full E2E cleanup: removes tenant_orders (via FK cascade when the
-- store row goes), tenant_stores, admin_orders and website_orders
-- for one order code, freeing the slug + code for a fresh test.
-- The API requires confirmCode = orderCode before calling this.
create or replace function public.delete_order_sync(p_order_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.website_orders%rowtype;
  v_slug text;
begin
  select * into o from public.website_orders
   where display_id = p_order_code for update;
  if found then
    v_slug := o.subdomain;
  else
    select store_slug into v_slug from public.admin_orders
     where order_code = p_order_code;
    if v_slug is null then
      return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;
  end if;

  delete from public.tenant_orders where tenant_subdomain = v_slug;
  delete from public.tenant_stores where subdomain = v_slug;
  delete from public.admin_orders where order_code = p_order_code;
  delete from public.website_orders where display_id = p_order_code;

  return jsonb_build_object('ok', true, 'order_code', p_order_code,
                            'store_slug', v_slug, 'status', 'deleted');
end;
$$;
revoke all on function public.delete_order_sync(text) from public;
revoke all on function public.delete_order_sync(text) from anon, authenticated;
grant execute on function public.delete_order_sync(text) to service_role;

-- VERIFICATION (run separately after applying):
--
-- -- (a) user_state + email columns exist.
-- select table_name, column_name from information_schema.columns
--  where table_schema = 'public'
--    and ((table_name = 'user_state')
--      or (table_name = 'admin_orders' and column_name = 'email_error')
--      or (table_name = 'website_orders'
--          and column_name in ('email_notified', 'email_error')))
--  order by table_name, column_name;
-- -- EXPECTED: user_state 6 rows + 3 email rows.
--
-- -- (b) RPCs exist, service-role only.
-- select proname,
--        has_function_privilege('anon', oid, 'execute') as anon_exec,
--        has_function_privilege('service_role', oid, 'execute') as service_exec
--   from pg_proc
--  where pronamespace = 'public'::regnamespace
--    and proname in ('submit_order_sync', 'reject_order_sync',
--                    'archive_order_sync', 'delete_order_sync')
--  order by proname;
-- -- EXPECTED: 4 rows, anon_exec = false, service_exec = true.
--
-- -- (c) Unknown-code verdicts (no side effects).
-- select public.reject_order_sync('SK-NOPE00', 'test');
-- select public.archive_order_sync('SK-NOPE00');
-- select public.delete_order_sync('SK-NOPE00');
-- -- EXPECTED: {"ok": false, "error": "not_found"} x3.
-- ============================================================
