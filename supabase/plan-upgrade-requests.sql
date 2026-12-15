-- Sketch Order — plan upgrade requests (economy -> Pro), 2026-12-15.
-- ============================================================
-- ADDITIVE + IDEMPOTENT: creates ONE new table + indexes + RLS +
-- one approve RPC. Touches no existing table, row, or policy.
-- Safe to re-run.
--
-- Flow: merchant portal «ترقية للباقة الاحترافية» ->
-- POST /api/plan-upgrade/submit (owner JWT verified server-side,
-- amount = published Pro price - published Economy price, receipt
-- in the PRIVATE order-receipts bucket) -> admin approves in
-- لوحة الأدمن -> طلبات المتاجر -> طلبات الترقية ->
-- POST /api/admin/plan-upgrades {action:'approve'} ->
-- approve_plan_upgrade() flips tenant_stores.plan_tier to 'pro'
-- (and store_config.planTier when present) + marks the request
-- approved, atomically. Reject only marks the request rejected;
-- the store is never touched.
--
-- ACCESS: RLS on. The ONLY client policy is platform-admin
-- (kelshafie8743@gmail.com) full access — that is what lets the
-- admin backup collect this table like every other platform
-- table. Owners never read/write it directly: submit/status go
-- through the API with the service role after owner verification,
-- so a merchant can never forge an approval or read another
-- store's receipt path. anon gets nothing.
--
-- APPLY: Supabase dashboard -> SQL Editor -> paste whole file ->
-- Run. Until then the API answers honestly that the table is
-- missing (no fake success, no plan change).
-- ============================================================

create table if not exists public.plan_upgrade_requests (
  id uuid primary key default gen_random_uuid(),
  request_code text not null unique,
  store_subdomain text not null,
  store_name text,
  owner_email text not null,
  owner_name text,
  owner_phone text,
  from_plan text not null default 'standard',
  to_plan text not null default 'pro',
  -- Server-derived at submit time from admin_pricing_plans
  -- (pro - economy; 2400 - 1250 = 1150 with the live seed).
  -- The client amount is never trusted.
  amount_egp integer not null check (amount_egp > 0),
  economy_price_egp integer,
  pro_price_egp integer,
  payment_method text not null check (payment_method in ('instapay', 'vodafone_cash')),
  transaction_ref text,
  -- Private order-receipts bucket path (plan-upgrades/<code>/<file>),
  -- or the compressed data URL fallback when storage upload failed
  -- (same contract as admin_orders.receipt_url). Never public.
  receipt_url text,
  receipt_name text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  rejection_reason text,
  decided_at timestamptz,
  decided_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists plan_upgrade_requests_status_idx
  on public.plan_upgrade_requests (status, created_at desc);
create index if not exists plan_upgrade_requests_store_idx
  on public.plan_upgrade_requests (store_subdomain, created_at desc);
-- One open request per store: a second submit while one is pending
-- is a 409, never a duplicate charge review.
create unique index if not exists plan_upgrade_requests_one_pending_idx
  on public.plan_upgrade_requests (store_subdomain)
  where status = 'pending';

alter table public.plan_upgrade_requests enable row level security;

drop policy if exists "platform admin manages plan upgrade requests"
  on public.plan_upgrade_requests;
create policy "platform admin manages plan upgrade requests"
  on public.plan_upgrade_requests for all to authenticated
  using ((auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'));

revoke all on public.plan_upgrade_requests from anon;
grant select, insert, update, delete
  on public.plan_upgrade_requests to authenticated;

-- Atomic approve: request pending -> approved AND the store's plan
-- -> pro in one transaction. store_config.planTier is patched only
-- when the key already exists (portal reads plan_tier first, but a
-- stale config value must never resurrect economy after a save).
-- Returns jsonb verdict; service-role only (revoked from clients).
create or replace function public.approve_plan_upgrade(p_request_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.plan_upgrade_requests%rowtype;
  v_store_count integer;
begin
  select * into v_req
    from public.plan_upgrade_requests
   where request_code = upper(btrim(p_request_code))
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if v_req.status = 'approved' then
    return jsonb_build_object('ok', true, 'already', true,
      'store_slug', v_req.store_subdomain);
  end if;
  if v_req.status <> 'pending' then
    return jsonb_build_object('ok', false, 'error', 'not_pending',
      'status', v_req.status);
  end if;

  update public.tenant_stores
     set plan_tier = 'pro',
         store_config = case
           when store_config ? 'planTier'
             then jsonb_set(store_config, '{planTier}', '"pro"'::jsonb)
           else store_config
         end
   where subdomain = v_req.store_subdomain;
  get diagnostics v_store_count = row_count;
  if v_store_count = 0 then
    return jsonb_build_object('ok', false, 'error', 'store_not_found',
      'store_slug', v_req.store_subdomain);
  end if;

  update public.plan_upgrade_requests
     set status = 'approved',
         decided_at = now(),
         decided_by = 'platform_admin',
         updated_at = now()
   where id = v_req.id;

  return jsonb_build_object('ok', true, 'already', false,
    'store_slug', v_req.store_subdomain);
end;
$$;

revoke all on function public.approve_plan_upgrade(text) from public;
revoke all on function public.approve_plan_upgrade(text) from anon;
revoke all on function public.approve_plan_upgrade(text) from authenticated;

-- Verification (run after applying):
-- select request_code, store_subdomain, amount_egp, status
--   from public.plan_upgrade_requests order by created_at desc limit 5;
-- select proname from pg_proc where proname = 'approve_plan_upgrade';
