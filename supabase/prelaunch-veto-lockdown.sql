-- Sketch Order — pre-launch veto lockdown (STEP 1, 2026-12-24).
--
-- APPLY ORDER: run this file ONCE in the Supabase SQL editor
-- BEFORE deploying the matching client/API build (the build no
-- longer reads public_tenant_stores as anon/authenticated, and
-- reads pricing/template catalogs through the neutral views
-- created here). Safe to re-run (idempotent). Do NOT re-run
-- older supabase/*.sql files for this.
--
-- WHAT CHANGES
--   1. public.public_tenant_stores: anon + authenticated SELECT
--      REVOKED (the view allowed enumerating every active store
--      row). service_role keeps SELECT for server-side sitemap
--      listing only; shoppers use the slug RPC below.
--   2. public.get_public_store_by_slug(text): recreated as a
--      MINIMAL DTO. Omitted entirely: tenant_id, owner_name,
--      plan_tier (and store_config.planTier), sales_total,
--      orders_count, created_at, vercel_status. Plan NAME never
--      leaves the DB; instead the DTO carries neutral derived
--      capability limits (catalog caps / AI concierge) so Pro
--      storefronts are not silently economy-capped client-side
--      and economy caps stay enforced. EXECUTE granted to
--      anon + authenticated (+ service_role).
--   3. Neutral public catalog views (no "admin_" surface for
--      anonymous readers):
--        public.public_pricing_plans    (active plans, display
--                                        columns only)
--        public.public_template_catalog (order/visibility/
--                                        featured/niche/layout;
--                                        updated_by omitted)
--      SELECT granted to anon + authenticated. The base
--      admin_pricing_plans / admin_template_overrides tables:
--      anon SELECT revoked and the public-read policies dropped;
--      authenticated keeps its grant so the admin panel (RLS:
--      is_platform_admin) and service_role are untouched.
--
-- PREREQUISITES (fail-loud, whole file is one transaction):
-- tenant_stores + sanitize_public_store_config +
-- sanitize_public_payment_settings (final-closure-pass-a /
-- dual-commerce-hardening) and the admin catalog tables must
-- already exist. If anything is missing the transaction aborts
-- and NOTHING changes — never a half-applied lockdown.

begin;

do $$
begin
  if to_regclass('public.tenant_stores') is null then
    raise exception 'prelaunch-veto: public.tenant_stores missing';
  end if;
  if to_regclass('public.public_tenant_stores') is null then
    raise exception 'prelaunch-veto: public.public_tenant_stores missing (apply pass-a/dual first)';
  end if;
  if to_regprocedure('public.sanitize_public_store_config(jsonb)') is null then
    raise exception 'prelaunch-veto: sanitize_public_store_config missing';
  end if;
  if to_regprocedure('public.sanitize_public_payment_settings(jsonb)') is null then
    raise exception 'prelaunch-veto: sanitize_public_payment_settings missing';
  end if;
  if to_regclass('public.admin_pricing_plans') is null then
    raise exception 'prelaunch-veto: public.admin_pricing_plans missing';
  end if;
  if to_regclass('public.admin_template_overrides') is null then
    raise exception 'prelaunch-veto: public.admin_template_overrides missing';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 1. public_tenant_stores: no anon/authenticated enumeration.
-- ---------------------------------------------------------------------
revoke all on public.public_tenant_stores from public;
revoke all on public.public_tenant_stores from anon;
revoke all on public.public_tenant_stores from authenticated;
grant select on public.public_tenant_stores to service_role;

-- ---------------------------------------------------------------------
-- 2. get_public_store_by_slug: minimal DTO, one slug, active only.
--    Neutral capability limits mirror the client economy caps
--    (40 products / 4 categories; src/lib/storeSanitize.ts) and
--    the AI-concierge plan gate, without naming the plan.
-- ---------------------------------------------------------------------
create or replace function public.get_public_store_by_slug(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
begin
  select to_jsonb(t) into v_row
    from (
      select
        subdomain,
        brand_name,
        status,
        template_id,
        -- Sanitized config with the plan name stripped as well.
        public.sanitize_public_store_config(store_config)
          - 'planTier' as store_config,
        custom_domain,
        public.sanitize_public_payment_settings(payment_settings_json)
          as payment_settings_json,
        shipping_rates_json,
        is_live,
        approved_at,
        updated_at,
        coalesce(store_epoch, 1) as store_epoch,
        jsonb_build_object(
          'products', case
            when lower(coalesce(plan_tier, 'standard'))
                 in ('pro', 'custom', 'custom_3d') then null
            else 40 end,
          'categories', case
            when lower(coalesce(plan_tier, 'standard'))
                 in ('pro', 'custom', 'custom_3d') then null
            else 4 end
        ) as limits,
        jsonb_build_object(
          'ai_concierge',
            lower(coalesce(plan_tier, 'standard'))
              in ('pro', 'custom', 'custom_3d')
        ) as features
      from public.tenant_stores
      where lower(btrim(subdomain)) = lower(btrim(coalesce(p_slug, '')))
        and status = 'active'
      limit 1
    ) t;
  return v_row;
end;
$$;
revoke all on function public.get_public_store_by_slug(text) from public;
grant execute on function public.get_public_store_by_slug(text)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3a. Neutral public pricing view (active plans, display columns).
--     security_invoker=false (explicit): the view owner reads the
--     base table; anon never touches admin_pricing_plans itself.
-- ---------------------------------------------------------------------
drop view if exists public.public_pricing_plans;
create view public.public_pricing_plans
  with (security_invoker = false) as
select
  id, name_ar, name_en, subtitle_ar, badge_ar,
  current_price_egp, compare_at_price_egp, discount_pct,
  show_discount_badge, is_custom_price, custom_price_label_ar,
  shimmer_enabled, cta_text_ar, features_json, highlight_pills_json,
  note_ar, sort_order, is_active
from public.admin_pricing_plans
where is_active = true;
revoke all on public.public_pricing_plans from public;
grant select on public.public_pricing_plans
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3b. Neutral public template catalog view. All rows (hidden ones
--     included: the gallery must know what to exclude), catalog
--     copy only — updated_by / updated_at stay admin-side.
-- ---------------------------------------------------------------------
drop view if exists public.public_template_catalog;
create view public.public_template_catalog
  with (security_invoker = false) as
select
  template_slug, display_order, is_visible, is_featured,
  custom_niche_ar, layout_config
from public.admin_template_overrides;
revoke all on public.public_template_catalog from public;
grant select on public.public_template_catalog
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3c. Base catalog tables: anon out, public-read policies dropped.
--     Authenticated grant + admin RLS policy stay exactly as-is
--     (admin panel / cloud sync keep working); service_role full.
-- ---------------------------------------------------------------------
revoke all on public.admin_pricing_plans from public;
revoke all on public.admin_pricing_plans from anon;
drop policy if exists "public can read active pricing plans"
  on public.admin_pricing_plans;

revoke all on public.admin_template_overrides from public;
revoke all on public.admin_template_overrides from anon;
drop policy if exists "public can read template overrides"
  on public.admin_template_overrides;
drop policy if exists "public can read visible template overrides"
  on public.admin_template_overrides;

-- PostgREST schema cache reload (delivered at COMMIT).
notify pgrst, 'reload schema';

commit;
