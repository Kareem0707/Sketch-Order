-- Migration: freeze template_id post-purchase + Special requires
-- Pro/Custom (QA, 2026-12-19). ADDITIVE ONLY: two trigger
-- functions + two triggers. No data is read for rewriting, no
-- rows are updated/deleted, no constraint is validated against
-- existing rows — grandfathered stores/orders (e.g. a pre-rule
-- Economy+Special row) keep working and can still be updated;
-- only a CHANGE of template_id/plan into a forbidden combination,
-- or a non-privileged template switch, is refused.
--
-- PROBLEM: wave0_guard_tenant_stores pins plan_tier/status/owner
-- for non-privileged callers but NOT template_id, so a merchant
-- who bought an Economy flexible store could UPDATE
-- tenant_stores.template_id directly (authenticated owner policy)
-- to a Special template (inferno/monolith/…) after purchase,
-- bypassing the Pro-only Special rule enforced at order submit.
-- The same switch on website_orders.template_id is frozen too.
--
-- FIX:
--   1. Non-privileged UPDATE may not change template_id (nor
--      smuggle a different store_config->>'templateId' on
--      tenant_stores). Privileged = postgres / service_role /
--      supabase_admin / the one platform admin email
--      kelshafie8743@gmail.com (same definition as
--      final-fortress-hardening.sql).
--   2. INSERT, or an UPDATE that changes template_id or the plan
--      column, must satisfy: Special template id =>
--      plan in ('pro','custom','custom_3d'). This binds EVERYONE
--      (including service-role rebuilds) for new/changed rows,
--      while unchanged grandfathered rows are never re-checked.
--      Upsert subtlety (same as wave0): BEFORE INSERT fires for
--      INSERT ... ON CONFLICT even when the row exists, so the
--      insert arm skips the check when the slug/code already
--      exists — the UPDATE arm (or DO NOTHING) is the real gate
--      and a resend/re-approval of a grandfathered row cannot
--      break on the insert arm.
--
-- Special ids mirror config/template-tiers.ts SPECIAL_TEMPLATE_IDS
-- exactly: inferno, monolith, atelier, stride, nexus, aether,
-- chrono, void-raw, kutla-studio, noise-street. Keep in sync when
-- a Special template is added.
--
-- HOW TO APPLY (parent / Kareem — this file is NOT applied by the
-- code change; nothing in the app depends on it, it only hardens
-- the DB):
--   1. Open https://supabase.com/dashboard/project/lztlwvpkenouovafsvzq
--   2. Left menu -> SQL Editor -> New query
--   3. Paste this whole file and click Run.
--   4. Run the VERIFICATION queries at the bottom in a second tab.
-- Safe to re-run: CREATE OR REPLACE + DROP TRIGGER IF EXISTS.

-- ---------- helpers ----------
create or replace function public.qa_is_special_template_id(p_template_id text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(btrim(coalesce(p_template_id, ''))) in (
    'inferno', 'monolith', 'atelier', 'stride', 'nexus', 'aether',
    'chrono', 'void-raw', 'kutla-studio', 'noise-street'
  );
$$;

create or replace function public.qa_plan_allows_template(p_plan text, p_template_id text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select not public.qa_is_special_template_id(p_template_id)
      or lower(btrim(coalesce(p_plan, ''))) in ('pro', 'custom', 'custom_3d');
$$;

-- Privileged = service-role JWT, the platform-admin JWT, or a
-- direct DB-owner session (SQL editor, no JWT claims). The guard
-- triggers below are SECURITY DEFINER (their existence probe must
-- bypass the revoked base-table SELECT, same reason as
-- wave0_store_slug_exists), so current_user inside them is the
-- function owner and must NOT be trusted when JWT claims exist —
-- the claims decide; current/session user only counts claim-free.
create or replace function public.qa_template_guard_privileged()
returns boolean
language plpgsql
stable
set search_path = public
as $$
declare
  v_role text := '';
  v_email text := '';
begin
  begin
    v_role := lower(btrim(coalesce(auth.jwt() ->> 'role', '')));
    v_email := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
  exception when others then
    v_role := '';
    v_email := '';
  end;
  if v_role <> '' or v_email <> '' then
    return v_role = 'service_role' or v_email = 'kelshafie8743@gmail.com';
  end if;
  return session_user in ('postgres', 'supabase_admin', 'service_role')
      or current_user in ('postgres', 'supabase_admin', 'service_role');
end;
$$;

revoke all on function public.qa_is_special_template_id(text) from public;
revoke all on function public.qa_plan_allows_template(text, text) from public;
revoke all on function public.qa_template_guard_privileged() from public;
grant execute on function public.qa_is_special_template_id(text) to anon, authenticated, service_role;
grant execute on function public.qa_plan_allows_template(text, text) to anon, authenticated, service_role;
grant execute on function public.qa_template_guard_privileged() to anon, authenticated, service_role;

-- ---------- tenant_stores ----------
do $$
begin
  if to_regclass('public.tenant_stores') is null then
    raise notice 'qa freeze: tenant_stores missing, skipping';
    return;
  end if;

  execute $sql$
    create or replace function public.qa_guard_tenant_template()
    returns trigger
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    begin
      if tg_op = 'INSERT' then
        -- Upsert insert arm for an existing slug: the UPDATE arm
        -- (or DO NOTHING) decides; never break grandfathered rows.
        if exists (select 1 from public.tenant_stores t where t.subdomain = new.subdomain) then
          return new;
        end if;
        if not public.qa_plan_allows_template(new.plan_tier, new.template_id) then
          raise exception 'tenant_stores: special templates require the pro plan'
            using errcode = '42501';
        end if;
        return new;
      end if;

      -- UPDATE: template switch is server-managed for owners.
      if not public.qa_template_guard_privileged() then
        if new.template_id is distinct from old.template_id then
          raise exception 'tenant_stores: template_id is frozen after purchase'
            using errcode = '42501';
        end if;
        -- The config may not claim a different template than the
        -- frozen row (absent/empty config templateId stays fine).
        if coalesce(new.store_config ->> 'templateId', '') <> ''
           and lower(btrim(new.store_config ->> 'templateId'))
               <> lower(btrim(coalesce(new.template_id, ''))) then
          raise exception 'tenant_stores: store_config templateId must match template_id'
            using errcode = '42501';
        end if;
      end if;

      -- New/changed combination must satisfy Special => Pro/Custom
      -- for everyone; unchanged grandfathered rows pass untouched.
      if (new.template_id is distinct from old.template_id
          or new.plan_tier is distinct from old.plan_tier)
         and not public.qa_plan_allows_template(new.plan_tier, new.template_id) then
        raise exception 'tenant_stores: special templates require the pro plan'
          using errcode = '42501';
      end if;
      return new;
    end;
    $fn$;
    revoke all on function public.qa_guard_tenant_template()
      from public, anon, authenticated;
    drop trigger if exists aac_qa_guard_tenant_template on public.tenant_stores;
    create trigger aac_qa_guard_tenant_template
      before insert or update on public.tenant_stores
      for each row execute function public.qa_guard_tenant_template();
  $sql$;
end $$;

-- ---------- website_orders ----------
do $$
begin
  if to_regclass('public.website_orders') is null then
    raise notice 'qa freeze: website_orders missing, skipping';
    return;
  end if;

  execute $sql$
    create or replace function public.qa_guard_order_template()
    returns trigger
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    begin
      if tg_op = 'INSERT' then
        if new.display_id is not null
           and exists (select 1 from public.website_orders o where o.display_id = new.display_id) then
          return new;
        end if;
        if not public.qa_plan_allows_template(new.selected_plan, new.template_id) then
          raise exception 'website_orders: special templates require the pro plan'
            using errcode = '42501';
        end if;
        return new;
      end if;

      if not public.qa_template_guard_privileged()
         and new.template_id is distinct from old.template_id then
        raise exception 'website_orders: template_id is frozen after purchase'
          using errcode = '42501';
      end if;

      if (new.template_id is distinct from old.template_id
          or new.selected_plan is distinct from old.selected_plan)
         and not public.qa_plan_allows_template(new.selected_plan, new.template_id) then
        raise exception 'website_orders: special templates require the pro plan'
          using errcode = '42501';
      end if;
      return new;
    end;
    $fn$;
    revoke all on function public.qa_guard_order_template()
      from public, anon, authenticated;
    drop trigger if exists aac_qa_guard_order_template on public.website_orders;
    create trigger aac_qa_guard_order_template
      before insert or update on public.website_orders
      for each row execute function public.qa_guard_order_template();
  $sql$;
end $$;

-- ---------------------------------------------------------------------------
-- VERIFICATION (run separately in the SQL Editor after applying):
--
-- -- (a) Both triggers exist.
-- select event_object_table, trigger_name, action_timing, event_manipulation
--   from information_schema.triggers
--  where trigger_schema = 'public'
--    and trigger_name in ('aac_qa_guard_tenant_template', 'aac_qa_guard_order_template')
--  order by event_object_table, event_manipulation;
-- -- EXPECTED: 4 rows (INSERT+UPDATE on each table).
--
-- -- (b) Helper truth table.
-- select public.qa_plan_allows_template('standard', 'inferno') as economy_special,
--        public.qa_plan_allows_template('pro', 'inferno')      as pro_special,
--        public.qa_plan_allows_template('custom', 'void-raw')  as custom_special,
--        public.qa_plan_allows_template('standard', 'teko')    as economy_flexible;
-- -- EXPECTED: false, true, true, true.
--
-- -- (c) Smoke (do NOT run against a real store): in a transaction,
-- -- pick a throwaway slug, then ROLLBACK.
-- -- begin;
-- -- insert into public.tenant_stores (subdomain, brand_name, owner_name, owner_phone, plan_tier, status, template_id)
-- -- values ('qa-freeze-probe', 'QA', 'QA', '01000000000', 'standard', 'pending', 'inferno');
-- -- EXPECTED: ERROR 42501 special templates require the pro plan.
-- -- rollback;
-- ---------------------------------------------------------------------------
