-- ============================================================
-- Sketch Order — WAVE 2+3 SECURITY HARDENING (merged, run ONCE)
-- Identity/session/portal/referral (Wave 2) + public-endpoint
-- abuse, private-bucket and storage-policy hardening (Wave 3).
-- The two child fragments were deduped here: api_rate_limits and
-- check_api_rate_limit exist exactly ONCE (unified superset shape).
--
-- Idempotent + additive/policy only (zero data loss): no table
-- drops, no truncates, no row deletions. Re-running is safe.
-- Old referral/order rows are never backfilled as server-verified
-- (no proof exists for them); canonical-email backfill is identity
-- math only.
--
-- HOW TO RUN (Kareem / coordinator, in this order):
--   1. Deploy the Wave 2+3 code FIRST (or at the same time). In
--      particular the client receipt rewire
--      (POST /api/orders/upload-receipt) must be live before the
--      storage anon-insert policies below are dropped, or legacy
--      direct browser receipt uploads will be denied.
--   2. Set GOOGLE_CLIENT_ID in Vercel env (server-side, same value
--      as VITE_GOOGLE_CLIENT_ID) and redeploy. SEC-6 fails closed
--      without it — Google credential sign-in stops.
--   3. Supabase Dashboard -> SQL Editor -> New query -> paste this
--      whole file -> Run. (Prerequisite: Wave 0/1 lockdown SQL and
--      master-cloud-sync.sql already applied.)
--   4. AFTER this SQL succeeds, set DURABLE_RATE_LIMIT_REQUIRED=1
--      in Vercel env and redeploy, so admin login /
--      change-password fail closed if the rate-limit RPC is ever
--      unreachable (until then they degrade to per-instance).
--   5. Rotate VITE_VERCEL_TOKEN if it was ever set in Vercel
--      (CODE-7: it would have been bundled into the client).
--   6. orders-submit stamps website_orders.server_verified=true
--      only after verifyUser() email matches the order email;
--      until a buyer submits signed-in, new referral credit stays
--      pending by design (SEC-9/24).
-- ============================================================

-- ---------- canonical email (SEC-9) ----------
-- Mirrors config/referral.ts canonicalizeEmail: Gmail/Googlemail
-- dots + plus-tags collapse; other domains keep dots/plus.
create or replace function public.canonical_email(p_email text)
returns text
language sql
immutable
as $$
  select case
    when p_email is null or btrim(p_email) = '' then null
    when split_part(lower(btrim(p_email)), '@', 2) in ('gmail.com', 'googlemail.com')
      then replace(split_part(split_part(lower(btrim(p_email)), '@', 1), '+', 1), '.', '')
           || '@gmail.com'
    else lower(btrim(p_email))
  end;
$$;
revoke all on function public.canonical_email(text) from public;
revoke all on function public.canonical_email(text) from anon, authenticated;
grant execute on function public.canonical_email(text) to service_role;

-- ---------- durable rate limit (SEC-10/22/29, unified) ----------
-- ONE table + ONE RPC for both waves. Superset of the two fragment
-- shapes (updated_at from Wave 2, expires_at from Wave 3); the API
-- client (api/_lib/durable-rate-limit.ts) accepts this row shape.
-- No row deletion anywhere: expired windows are simply reset in
-- place on the next hit for that key.
create table if not exists public.api_rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hit_count integer not null default 0 check (hit_count >= 0),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default now()
);
-- If either fragment's table shape already exists, converge it.
alter table public.api_rate_limits
  add column if not exists updated_at timestamptz not null default now();
alter table public.api_rate_limits
  add column if not exists expires_at timestamptz not null default now();
create index if not exists api_rate_limits_expires_idx
  on public.api_rate_limits (expires_at);
alter table public.api_rate_limits enable row level security;
-- No policies: service role only (RLS bypass); anon/authenticated
-- get nothing even if they learn a key name.
revoke all on public.api_rate_limits from public, anon, authenticated;
grant all on public.api_rate_limits to service_role;

create or replace function public.check_api_rate_limit(
  p_key text,
  p_limit integer,
  p_window_sec integer
)
returns table (allowed boolean, remaining integer, retry_after_sec integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_count integer;
  v_start timestamptz;
begin
  if p_key is null or btrim(p_key) = '' or p_limit < 1 or p_window_sec < 1 then
    return query select false, 0, greatest(p_window_sec, 1);
    return;
  end if;

  insert into public.api_rate_limits as rl
    (key, window_start, hit_count, updated_at, expires_at)
  values (p_key, v_now, 1, v_now, v_now + make_interval(secs => p_window_sec))
  on conflict (key) do update set
    hit_count = case
      when rl.window_start + make_interval(secs => p_window_sec) <= v_now then 1
      else rl.hit_count + 1
    end,
    window_start = case
      when rl.window_start + make_interval(secs => p_window_sec) <= v_now then v_now
      else rl.window_start
    end,
    expires_at = case
      when rl.window_start + make_interval(secs => p_window_sec) <= v_now
        then v_now + make_interval(secs => p_window_sec)
      else rl.expires_at
    end,
    updated_at = v_now
  returning rl.hit_count, rl.window_start into v_count, v_start;

  return query select
    v_count <= p_limit,
    greatest(p_limit - v_count, 0),
    case when v_count <= p_limit then 0
         else greatest(1, ceil(extract(epoch from
           (v_start + make_interval(secs => p_window_sec) - v_now)))::integer)
    end;
end;
$$;
revoke all on function public.check_api_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.check_api_rate_limit(text, integer, integer)
  to service_role;

-- ---------- admin session_version (SEC-7/29) ----------
insert into public.admin_settings (key, value)
values ('admin_session_version', '{"version": 0}'::jsonb)
on conflict (key) do nothing;

create or replace function public.bump_admin_session_version()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next integer;
begin
  insert into public.admin_settings as s (key, value, updated_at)
  values ('admin_session_version', '{"version": 1}'::jsonb, now())
  on conflict (key) do update
    set value = jsonb_build_object(
          'version',
          coalesce((s.value ->> 'version')::integer, 0) + 1
        ),
        updated_at = now()
  returning (value ->> 'version')::integer into v_next;
  return v_next;
end;
$$;
revoke all on function public.bump_admin_session_version() from public;
revoke all on function public.bump_admin_session_version() from anon, authenticated;
grant execute on function public.bump_admin_session_version() to service_role;

-- ---------- referral server verification (SEC-9/24) ----------
alter table public.website_orders
  add column if not exists server_verified boolean not null default false;
alter table public.store_referrals
  add column if not exists server_verified boolean not null default false;
alter table public.store_referrals
  add column if not exists referrer_canonical_email text;
alter table public.store_referrals
  add column if not exists referred_canonical_email text;

-- Canonical backfill is identity math, not verification: safe.
update public.store_referrals
   set referrer_canonical_email = public.canonical_email(referrer_owner_email),
       referred_canonical_email = public.canonical_email(referred_owner_email)
 where referrer_canonical_email is null
    or referred_canonical_email is null;

create index if not exists store_referrals_referrer_canonical_idx
  on public.store_referrals (referrer_canonical_email);
create index if not exists store_referrals_referred_canonical_idx
  on public.store_referrals (referred_canonical_email);

-- Alias self-referral can never be recorded/credited. NOT VALID so
-- a legacy violating row (if any) cannot block the migration; new
-- writes are still enforced. Coordinator may VALIDATE after audit.
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'store_referrals_canonical_not_self'
       and conrelid = 'public.store_referrals'::regclass
  ) then
    alter table public.store_referrals
      add constraint store_referrals_canonical_not_self
      check (referrer_canonical_email is null
             or referred_canonical_email is null
             or referrer_canonical_email <> referred_canonical_email)
      not valid;
  end if;
end $$;

-- Canonical owner lookup for referral status (Gmail alias sign-in).
alter table public.tenant_stores
  add column if not exists owner_canonical_email text
  generated always as (public.canonical_email(owner_email)) stored;
create index if not exists tenant_stores_owner_canonical_idx
  on public.tenant_stores (owner_canonical_email);

-- Atomic milestone reservation guard (FLOW-33): the handler's
-- compare-and-swap PATCH (milestones_claimed = expected) is the
-- live path; this RPC is the same guard for any future caller.
-- Unique owner row already exists (referral-dual-reward.sql).
create or replace function public.reserve_referral_milestone(
  p_owner_email text,
  p_expected_claimed integer
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows integer;
begin
  update public.referral_template_claims
     set milestones_claimed = milestones_claimed + 1,
         updated_at = now()
   where owner_email = lower(btrim(p_owner_email))
     and milestones_claimed = p_expected_claimed;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;
revoke all on function public.reserve_referral_milestone(text, integer) from public;
revoke all on function public.reserve_referral_milestone(text, integer) from anon, authenticated;
grant execute on function public.reserve_referral_milestone(text, integer) to service_role;

-- ---------- atomic pending transitions (FLOW-49/50) ----------
-- Approve only from pending_review / approved_building (resume).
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
  if o.status not in ('pending_review', 'approved_building') then
    return jsonb_build_object('ok', false, 'error', 'not_pending',
                              'status', o.status,
                              'store_slug', o.subdomain);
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
   where id = o.id
     and status in ('pending_review', 'approved_building');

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

-- Reject only from pending_review. The customer rejection email
-- fires in the API only after this returns ok (EmailJS primary).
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
  if o.status <> 'pending_review' then
    return jsonb_build_object('ok', false, 'error', 'not_pending',
                              'status', o.status,
                              'store_slug', o.subdomain);
  end if;

  update public.website_orders
     set status = 'rejected', rejection_reason = p_reason
   where id = o.id and status = 'pending_review';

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

-- Archive from any non-archived state (incl. approved E2E cleanup);
-- already-archived is an idempotent ok, never a re-transition.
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
    update public.admin_orders set status = 'archived', updated_at = now()
     where order_code = p_order_code and status <> 'archived';
    if found then
      return jsonb_build_object('ok', true, 'order_code', p_order_code,
                                'status', 'archived', 'mirror_only', true);
    end if;
    -- Mirror row exists but already archived: idempotent ok.
    if exists (select 1 from public.admin_orders
                where order_code = p_order_code) then
      return jsonb_build_object('ok', true, 'order_code', p_order_code,
                                'status', 'archived', 'already_archived', true);
    end if;
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if o.status = 'archived' then
    return jsonb_build_object('ok', true, 'order_code', o.display_id,
                              'store_slug', o.subdomain,
                              'status', 'archived',
                              'already_archived', true);
  end if;

  update public.website_orders set status = 'archived'
   where id = o.id and status <> 'archived';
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

-- ---- SEC10: notify-admin CAS claim column ---------------------
alter table if exists public.admin_orders
  add column if not exists admin_notified_at timestamptz;
alter table if exists public.website_orders
  add column if not exists admin_notified_at timestamptz;

-- ---- SEC11/21/34: private buckets, size + mime limits ---------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts', 'receipts', false, 2621440,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'order-receipts', 'order-receipts', false, 2621440,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'support-attachments', 'support-attachments', false, 10485760,
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
    'application/pdf', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain', 'application/zip', 'application/x-zip-compressed'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---- SEC11/21/34: no anon (or generic authenticated) storage
-- insert. Uploads go through the API with the service role
-- (receipts) or signed upload URLs minted server-side (support).
-- Admin-email policies are untouched.
drop policy if exists "anon can upload receipts" on storage.objects;
drop policy if exists "authenticated can upload receipts" on storage.objects;

do $$
declare pol record;
begin
  for pol in
    select policyname
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and cmd = 'INSERT'
      and ('anon' = any (roles) or 'public' = any (roles))
      and coalesce(with_check, '') ~ '(receipts|order-receipts|support-attachments)'
  loop
    execute format('drop policy if exists %I on storage.objects', pol.policyname);
  end loop;
end $$;

-- Reload the PostgREST schema cache so the new columns/RPCs are
-- visible to the API immediately.
notify pgrst, 'reload schema';
