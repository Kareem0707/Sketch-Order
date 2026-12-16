-- ============================================================
-- Sketch Order — fix-my-stores.sql (2026-12-16)
-- Bug: signed-in owner (kelshafie8743@gmail.com) sees an empty
-- "متاجرك" page although tenant_stores has nbt/active owned by
-- that email.
--
-- Root cause: public.owner_tenant_stores was created in Wave 0
-- with `select *`, which freezes the column list at creation
-- time. Columns added afterwards — shipping_rates_json
-- (Pass A top-up) and owner_canonical_email (Pass B generated
-- column) — never entered the view. The client owner read
-- (TENANT_STORE_OWNER_COLUMNS) selects shipping_rates_json and
-- the by-owner lookup filters owner_canonical_email, so every
-- owner-view query failed with 42703 (verified live via anon
-- probe: "column owner_tenant_stores.shipping_rates_json does
-- not exist"), fell through to the sanitized public view
-- (no owner_email), and the portal filtered everything out.
--
-- Fix: recreate the view so `select *` re-expands over the
-- CURRENT tenant_stores columns. View-only change: no table,
-- row, or policy is touched (zero data loss). Idempotent.
-- ============================================================

do $$
begin
  if to_regclass('public.tenant_stores') is null then
    raise notice 'fix-my-stores: tenant_stores missing, skipping';
    return;
  end if;

  -- Columns the client owner read selects / filters on. Additive
  -- top-ups only, mirroring Pass A / Pass B, so the recreated
  -- view always exposes them.
  execute $sql$
    alter table public.tenant_stores
      add column if not exists shipping_rates_json jsonb;
    alter table public.tenant_stores
      add column if not exists payment_settings_json jsonb default '{}'::jsonb;
    alter table public.tenant_stores
      add column if not exists is_live boolean not null default false;
    alter table public.tenant_stores
      add column if not exists approved_at timestamptz;
    alter table public.tenant_stores
      add column if not exists updated_at timestamptz not null default now();
    alter table public.tenant_stores
      add column if not exists rejection_reason text;
  $sql$;

  if to_regprocedure('public.canonical_email(text)') is not null then
    begin
      execute $sql$
        alter table public.tenant_stores
          add column if not exists owner_canonical_email text
          generated always as
            (public.canonical_email(owner_email)) stored;
      $sql$;
    exception when others then
      raise notice 'fix-my-stores: owner_canonical_email: %', sqlerrm;
    end;
  end if;

  -- Recreate the owner/admin view (same gate as Wave 0: platform
  -- admin sees all, otherwise only rows whose owner_email matches
  -- the JWT email). DROP + CREATE is required: CREATE OR REPLACE
  -- cannot change a view's column list shape reliably when the
  -- underlying `select *` expansion grew. Nothing depends on the
  -- view except PostgREST reads.
  execute 'drop view if exists public.owner_tenant_stores';
  execute $sql$
    create view public.owner_tenant_stores as
    select *
    from public.tenant_stores
    where public.is_platform_admin()
       or (public.wave0_jwt_email() <> ''
           and lower(btrim(coalesce(owner_email, ''))) = public.wave0_jwt_email());
    revoke all on public.owner_tenant_stores from public, anon;
    grant select on public.owner_tenant_stores to authenticated, service_role;
  $sql$;
end $$;

notify pgrst, 'reload schema';
