-- Sketch Order — Sketch AI Agent OS upgrade (backend only).
-- ============================================================
-- HOW TO APPLY (Kareem / parent, in the Supabase dashboard):
--   1. Open https://supabase.com/dashboard/project/lztlwvpkenouovafsvzq
--   2. Left menu -> SQL Editor -> New query
--   3. Paste this WHOLE file and click Run.
--   4. Re-run the VERIFICATION queries at the bottom in a second tab.
--
-- ADDITIVE + IDEMPOTENT: safe to re-run. Creates ai_usage_logs,
-- seeds the admin_settings 'ai_config' row (ON CONFLICT DO
-- NOTHING — re-running never resets the kill switch/quotas the
-- admin set), adds two tenant_stores concierge columns, and two
-- service-role-only RPCs. It deletes nothing and touches no
-- existing policy except adding its own distinctly-named ones.
--
-- PRE-SQL BEHAVIOUR: api/_lib/ai-agent.ts works before this file
-- is applied — ai_config falls back to code defaults, quota uses
-- in-memory counters, telemetry reports available:false. This
-- file makes quota/telemetry durable and exact; it is not a
-- launch blocker.
--
-- PRIVACY BY DESIGN: ai_usage_logs stores NO prompts, NO answers,
-- NO emails, NO IPs. identity_hash is a truncated SHA-256 of the
-- caller identity (email / store slug / IP) computed server-side;
-- it exists only so daily quotas can count per identity.
--
-- ACCESS MODEL (same pattern as admin-schema.sql):
--   - Admin = JWT email 'kelshafie8743@gmail.com' ONLY.
--   - The API writes/reads usage with the service role.
--   - anon gets nothing; authenticated non-admins match no policy
--     and see nothing.
-- ============================================================

-- ---------- ai_usage_logs ----------
create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  -- vision | studio | merchant | platform | concierge
  feature text not null
    check (feature in ('vision', 'studio', 'merchant', 'platform', 'concierge')),
  -- Truncated SHA-256 of the caller identity; never a raw email/IP.
  identity_hash text not null,
  store_slug text,
  -- gemini = model answered (quota-bearing), cache = served from
  -- the in-process cache, local = deterministic fallback,
  -- blocked = refused before any answer.
  source text not null default 'local'
    check (source in ('gemini', 'cache', 'local', 'blocked')),
  model text,
  ok boolean not null default true,
  error_code text,
  latency_ms integer,
  prompt_tokens integer,
  output_tokens integer,
  total_tokens integer,
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists ai_usage_logs_created_at_idx
  on public.ai_usage_logs (created_at desc);
create index if not exists ai_usage_logs_feature_created_idx
  on public.ai_usage_logs (feature, created_at desc);
create index if not exists ai_usage_logs_identity_created_idx
  on public.ai_usage_logs (identity_hash, feature, created_at desc);
create index if not exists ai_usage_logs_store_created_idx
  on public.ai_usage_logs (store_slug, created_at desc)
  where store_slug is not null;

alter table public.ai_usage_logs enable row level security;

drop policy if exists "admin full access ai_usage_logs" on public.ai_usage_logs;
create policy "admin full access ai_usage_logs"
  on public.ai_usage_logs for all to authenticated
  using ((auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'));

revoke all on public.ai_usage_logs from public, anon;
grant select, insert, update, delete on public.ai_usage_logs to authenticated;
grant all on public.ai_usage_logs to postgres, service_role;

-- ---------- admin_settings ai_config seed ----------
-- admin_settings is the canonical key/value table (admin-schema.sql).
-- Create it if a fresh project somehow lacks it, with the same
-- admin-only access; on the live project this is a no-op and the
-- distinctly-named policy below is OR-ed with the existing one
-- (identical condition, so nothing widens).
create table if not exists public.admin_settings (
  key text primary key,
  value jsonb,
  updated_at timestamptz not null default now()
);
alter table public.admin_settings enable row level security;
drop policy if exists "ai admin full access admin_settings" on public.admin_settings;
create policy "ai admin full access admin_settings"
  on public.admin_settings for all to authenticated
  using ((auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'));
grant select, insert, update, delete on public.admin_settings to authenticated;
grant all on public.admin_settings to postgres, service_role;

-- Kill switch + feature flags + daily quotas. These defaults MUST
-- mirror DEFAULT_AI_CONFIG in api/_lib/ai-agent.ts. ON CONFLICT DO
-- NOTHING: an admin-edited config is never reset by re-running.
insert into public.admin_settings (key, value)
values (
  'ai_config',
  '{
    "enabled": true,
    "killSwitch": false,
    "features": {
      "vision": true, "studio": true, "merchant": true,
      "platform": true, "concierge": true
    },
    "quotas": {
      "vision": 30, "studio": 60, "merchant": 60,
      "platform": 100, "concierge": 200
    },
    "globalDailyQuota": 2000,
    "updatedAt": null,
    "updatedBy": null
  }'::jsonb
)
on conflict (key) do nothing;

-- ---------- tenant_stores concierge opt-in ----------
-- The store concierge is Pro/custom + explicitly enabled. The API
-- also honours store_config.aiConcierge.enabled, so merchants can
-- opt in before this file lands; this column is the durable,
-- queryable form. Default false: nobody gets a concierge they did
-- not ask for. Guarded: tenant_stores must exist (schema.sql).
do $$
begin
  if to_regclass('public.tenant_stores') is not null then
    execute 'alter table public.tenant_stores
      add column if not exists ai_concierge_enabled boolean not null default false';
    execute 'alter table public.tenant_stores
      add column if not exists ai_settings jsonb not null default ''{}''::jsonb';
  end if;
end $$;

-- ---------- quota RPC ----------
-- Exact Gemini-served count today (UTC) for one identity+feature.
-- Called by the API with the service role before a network call
-- (cache hits never reach it). Service-role only: quota state is
-- not public information.
create or replace function public.ai_usage_today(
  p_identity_hash text,
  p_feature text
)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
  from public.ai_usage_logs
  where identity_hash = p_identity_hash
    and feature = p_feature
    and source = 'gemini'
    and created_at >= date_trunc('day', now() at time zone 'utc')
                      at time zone 'utc';
$$;
revoke all on function public.ai_usage_today(text, text)
  from public, anon, authenticated;
grant execute on function public.ai_usage_today(text, text)
  to service_role;

-- ---------- telemetry summary RPC ----------
-- One JSON aggregate for the admin AI panel. Shape mirrors
-- AiTelemetry in api/_lib/ai-agent.ts:
--   { total, by_source:{}, by_feature:{f:{total,gemini,tokens}},
--     total_tokens, avg_latency_ms }
create or replace function public.ai_usage_summary(p_hours integer default 168)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with windowed as (
    select *
    from public.ai_usage_logs
    where created_at >= now() - make_interval(
      hours => greatest(1, least(coalesce(p_hours, 168), 24 * 90))
    )
  )
  select jsonb_build_object(
    'total', (select count(*) from windowed),
    'by_source', coalesce((
      select jsonb_object_agg(source, n)
      from (select source, count(*) as n from windowed group by source) s
    ), '{}'::jsonb),
    'by_feature', coalesce((
      select jsonb_object_agg(feature, jsonb_build_object(
        'total', total, 'gemini', gemini, 'tokens', tokens))
      from (
        select feature,
               count(*) as total,
               count(*) filter (where source = 'gemini') as gemini,
               coalesce(sum(total_tokens), 0) as tokens
        from windowed
        group by feature
      ) f
    ), '{}'::jsonb),
    'total_tokens', (select coalesce(sum(total_tokens), 0) from windowed),
    'avg_latency_ms', (
      select case when count(latency_ms) = 0 then null
                  else round(avg(latency_ms)) end
      from windowed
    )
  );
$$;
revoke all on function public.ai_usage_summary(integer)
  from public, anon, authenticated;
grant execute on function public.ai_usage_summary(integer)
  to service_role;

-- ---------- retention helper ----------
-- Manual/cron pruning only; nothing schedules this automatically.
-- Deletes usage rows older than p_days (default 90) and returns
-- how many went. Service-role only.
create or replace function public.ai_usage_logs_prune(p_days integer default 90)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
begin
  delete from public.ai_usage_logs
  where created_at < now() - make_interval(
    days => greatest(7, coalesce(p_days, 90))
  );
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;
revoke all on function public.ai_usage_logs_prune(integer)
  from public, anon, authenticated;
grant execute on function public.ai_usage_logs_prune(integer)
  to service_role;

-- ============================================================
-- VERIFICATION (run separately in the SQL Editor after applying):
--
-- -- (a) Table exists with RLS on.
-- select tablename, rowsecurity from pg_tables
--  where schemaname = 'public' and tablename = 'ai_usage_logs';
-- -- EXPECTED: 1 row, rowsecurity = true.
--
-- -- (b) ai_config seeded (or the admin's edited value preserved).
-- select key, value -> 'enabled' as enabled,
--        value -> 'killSwitch' as kill_switch,
--        value -> 'quotas' as quotas
--   from public.admin_settings where key = 'ai_config';
-- -- EXPECTED: 1 row; enabled/killSwitch/quotas as configured.
--
-- -- (c) Concierge columns landed, default off.
-- select column_name, column_default from information_schema.columns
--  where table_schema = 'public' and table_name = 'tenant_stores'
--    and column_name in ('ai_concierge_enabled', 'ai_settings');
-- -- EXPECTED: 2 rows; ai_concierge_enabled default false.
--
-- -- (d) RPCs answer (service role / SQL editor context).
-- select public.ai_usage_today('probe', 'vision') as today_count;
-- select public.ai_usage_summary(24) as last_24h;
-- -- EXPECTED: 0 (or a real count) and a JSON object with total.
--
-- -- (e) anon can neither read usage nor execute the RPCs.
-- select has_table_privilege('anon', 'public.ai_usage_logs', 'select')
--        as anon_can_read,
--        has_function_privilege('anon',
--          'public.ai_usage_today(text,text)', 'execute') as anon_can_rpc;
-- -- EXPECTED: false, false.
-- ============================================================
