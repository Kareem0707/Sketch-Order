-- ============================================================
-- Sketch Order — Stage 1 admin fortress (2026-12-21)
-- Additive + idempotent. Safe to re-run. No drops of tables,
-- rows, buckets, or storage policies; no truncates.
--
-- What it does:
--   1. admin_audit_logs: hashed_ip / user_agent / method /
--      outcome columns (login-attempt audit, S2b) + indexes.
--   2. admin_settings: seed 'admin_session_version' =
--      {"version":0} ONLY if absent (never resets a live
--      version — that would resurrect revoked sessions).
--   3. api_rate_limits: expires_at index if missing.
--   4. SECURITY DEFINER backup/admin RPCs: EXECUTE for
--      service_role only (revoke PUBLIC/anon/authenticated),
--      resolved by name + argument types via pg_proc so a
--      missing/renamed overload can never fail the migration.
--   5. Buckets order-receipts / support-attachments (and the
--      sibling receipts bucket): public=false IF they exist.
--      Buckets are NOT created here; storage policies are NOT
--      touched (signed URLs keep working).
--
-- APPLY ORDER (live, Kareem/parent gate — not run locally):
--   Deploy the Stage 1 server code FIRST (admin ops move
--   behind /api/admin/* with the service role), THEN apply
--   this file. Section 4 revokes `authenticated` EXECUTE on
--   restore_backup_snapshot + admin_update_website_order_
--   status, which the OLD browser client still calls directly
--   (src/lib/admin/backups.ts rpc('restore_backup_snapshot')).
--   Applying this before that code ships breaks client-side
--   backup restore + website-order status updates for the
--   signed-in admin. Everything else is safe in any order.
-- ============================================================

-- ------------------------------------------------------------
-- 1. admin_audit_logs — login-attempt audit columns
--    Existing shape (admin-schema.sql:253): id, actor_email,
--    action_type, entity_type, entity_id, summary_ar,
--    metadata, created_at. The four columns below are new.
-- ------------------------------------------------------------
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_email text,
  action_type text not null,
  entity_type text,
  entity_id text,
  summary_ar text,
  metadata jsonb,
  created_at timestamptz not null default now()
);

alter table public.admin_audit_logs
  add column if not exists hashed_ip text;
alter table public.admin_audit_logs
  add column if not exists user_agent text;
alter table public.admin_audit_logs
  add column if not exists method text;
alter table public.admin_audit_logs
  add column if not exists outcome text;

alter table public.admin_audit_logs enable row level security;

create index if not exists admin_audit_logs_created_at_idx
  on public.admin_audit_logs (created_at desc);
create index if not exists admin_audit_logs_outcome_created_idx
  on public.admin_audit_logs (outcome, created_at desc);
create index if not exists admin_audit_logs_hashed_ip_created_idx
  on public.admin_audit_logs (hashed_ip, created_at desc);

-- ------------------------------------------------------------
-- 2. admin_settings + session_version seed
--    Existing shape (admin-schema.sql:267): key text PK,
--    value jsonb, updated_at; master-cloud-sync added
--    updated_by. bump_admin_session_version() (wave2-3) is
--    SECURITY DEFINER, already service_role-only; section 4
--    re-asserts that.
--    ON CONFLICT DO NOTHING is load-bearing: an existing
--    version must never be reset to 0.
-- ------------------------------------------------------------
create table if not exists public.admin_settings (
  key text primary key,
  value jsonb,
  updated_at timestamptz not null default now()
);

alter table public.admin_settings enable row level security;

insert into public.admin_settings (key, value)
values ('admin_session_version', '{"version": 0}'::jsonb)
on conflict (key) do nothing;

-- ------------------------------------------------------------
-- 3. api_rate_limits — index if missing
--    Existing shape (wave2-3:64): key text PK, window_start,
--    hit_count, updated_at, expires_at; RLS on, no policies,
--    service_role only — except final-closure-pass-a granted
--    SELECT to authenticated + an admin-read policy (BAK-2).
--    That grant is deliberately NOT revoked here (admin UI
--    read path); only the prune/lookup index is ensured.
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('public.api_rate_limits') is null then
    raise notice 'stage1: api_rate_limits missing — index skipped (run wave2-3-security-hardening.sql first)';
    return;
  end if;
  execute 'create index if not exists api_rate_limits_expires_idx
             on public.api_rate_limits (expires_at)';
end $$;

-- ------------------------------------------------------------
-- 4. Backup/admin SECURITY DEFINER RPCs -> service_role only
--    Explicit allowlist (name + argument types). Public-by-
--    design SECURITY DEFINER RPCs are NOT in this list and
--    keep their grants: validate_promo_code, redeem_promo_
--    code, toggle_template_like, validate_referral_code,
--    get_public_store_by_slug, get_store_slug_status,
--    increment_store_counters, is_platform_admin + wave0_*
--    policy helpers, deduct_stock/restore_stock (merchant
--    owner-checked), submit_order_sync / create_tenant_
--    order_atomic (checkout), qa_* freeze helpers.
--    Lookup is by pg_proc name + proargtypes so overloads,
--    defaults, and missing functions cannot fail the run;
--    every hit/miss is raised as a NOTICE for the apply log.
-- ------------------------------------------------------------
do $$
declare
  target record;
  fn record;
  arg_types text;
begin
  for target in
    select * from (values
      -- backup restore: was PUBLIC/anon revoked but
      -- authenticated GRANTED (wave4 / pass-a / phase16)
      ('restore_backup_snapshot',        'jsonb,boolean'),
      -- admin order status: was authenticated GRANTED (wave0)
      ('admin_update_website_order_status', 'uuid,text,timestamp with time zone'),
      -- already service_role-only; re-asserted
      ('upsert_admin_customer',          'text,text,text,text,numeric,text'),
      ('bump_admin_session_version',     ''),
      ('approve_plan_upgrade',           'text'),
      ('approve_order_sync',             'text'),
      ('reject_order_sync',              'text,text'),
      ('archive_order_sync',             'text'),
      ('delete_order_sync',              'text'),
      -- internal rate-limit controls, already service-only
      ('check_api_rate_limit',           'text,integer,integer'),
      ('prune_api_rate_limits',          'integer')
    ) as t(proname, argtypes)
  loop
    select p.oid, p.proname, p.prosecdef,
           coalesce((
             select string_agg(format_type(u.t, null), ',' order by u.ord)
             from unnest(p.proargtypes) with ordinality as u(t, ord)
           ), '') as types
      into fn
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = target.proname
       and coalesce((
             select string_agg(format_type(u.t, null), ',' order by u.ord)
             from unnest(p.proargtypes) with ordinality as u(t, ord)
           ), '') = target.argtypes
     limit 1;

    if not found then
      raise notice 'stage1: %.%(%) not found — skipped',
        'public', target.proname, target.argtypes;
      continue;
    end if;

    arg_types := fn.types;
    execute format(
      'revoke all on function public.%I(%s) from public, anon, authenticated',
      fn.proname, arg_types);
    execute format(
      'grant execute on function public.%I(%s) to service_role',
      fn.proname, arg_types);
    raise notice 'stage1: public.%(%) security_definer=% -> service_role only',
      fn.proname, arg_types, fn.prosecdef;
  end loop;
end $$;

-- ------------------------------------------------------------
-- 5. Private buckets (only if they already exist)
--    Created private by orders-sync / support-chat / wave2-3
--    with size+mime limits; wave0 already forced public=false
--    once. This re-asserts it. No bucket creation, no policy
--    changes: admin/owner SELECT policies stay, so signed
--    URLs (createSignedUrl in src/lib/storePersistence.ts)
--    keep working. 'receipts' included as the sibling
--    receipt bucket wave0/wave2-3 treat the same way.
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'stage1: storage.buckets missing — bucket privacy skipped';
    return;
  end if;
  update storage.buckets
     set public = false
   where id in ('order-receipts', 'support-attachments', 'receipts')
     and public = true;
end $$;

-- Make PostgREST pick up the new columns immediately.
notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- Verification (run manually after applying; not executed):
-- select column_name from information_schema.columns
--  where table_schema = 'public' and table_name = 'admin_audit_logs'
--    and column_name in ('hashed_ip','user_agent','method','outcome');
-- select value from public.admin_settings
--  where key = 'admin_session_version';  -- version unchanged
-- select p.proname, pg_get_function_identity_arguments(p.oid),
--        has_function_privilege('anon', p.oid, 'execute') as anon_exec,
--        has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
--        has_function_privilege('service_role', p.oid, 'execute') as svc_exec
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'public'
--    and p.proname in ('restore_backup_snapshot',
--      'admin_update_website_order_status','upsert_admin_customer',
--      'bump_admin_session_version','approve_plan_upgrade',
--      'approve_order_sync','reject_order_sync','archive_order_sync',
--      'delete_order_sync','check_api_rate_limit','prune_api_rate_limits');
--   -- expect anon_exec=false, auth_exec=false, svc_exec=true
-- select id, public from storage.buckets
--  where id in ('order-receipts','support-attachments','receipts');
--   -- expect public=false for every row that exists
-- ------------------------------------------------------------
