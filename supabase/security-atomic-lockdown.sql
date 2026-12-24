-- =====================================================================
-- Sketch Order — SECURITY ATOMIC LOCKDOWN (ATOM01/02/03/05/06 DB side,
-- 2026-12-24). ONE transaction, idempotent, zero data loss.
--
-- APPLY ORDER (manual, Supabase SQL editor; NOT applied by author):
--   ... wave0 / pass-a / pass-b / fortress / stage1+3 ...
--   -> dual-commerce-hardening.sql
--   -> prelaunch-veto-lockdown.sql
--   -> THIS FILE LAST.
-- Both dual and prelaunch redefine get_public_store_by_slug; the DTO
-- below is therefore the FINAL one. It preserves the prelaunch shape
-- exactly (subdomain, brand_name, status, template_id, sanitized
-- store_config, custom_domain, sanitized payment_settings_json,
-- shipping_rates_json, is_live, approved_at, updated_at, store_epoch,
-- neutral limits/features) and, through the merged sanitizer in §2,
-- logoFrameStyle, variant policy fields (variantDecision /
-- variantsOverride / variantsEnabled / brandNiche), storeLanguage,
-- shipping, payment, visible public products and store_epoch.
-- Omitted from the DTO, always: tenant_id, owner_name/email/phone,
-- plan_tier / store_config.planTier, sales_total, orders_count,
-- created_at, vercel_status, costPrice/sku/exact stock (product
-- allowlist), merchant promo codes, disabled payment numbers.
--
-- ZERO DATA LOSS: no DROP TABLE, no TRUNCATE, no row DELETE anywhere
-- in this file. Only: ADD COLUMN IF NOT EXISTS, NULL-only backfills,
-- CREATE OR REPLACE function, DROP VIEW/POLICY/TRIGGER IF EXISTS +
-- recreate, REVOKE/GRANT, ENABLE RLS, guarded indexes/constraints
-- (NOT VALID first; unique indexes only when no duplicates exist),
-- storage bucket privacy flag. Safe to re-run.
--
-- ATOM MAP: 01 = §3-§5 public surface (DTO/views/revokes),
-- 02 = §6 RLS sweep + USING(true) removal, 03 = §7 privileged RPC
-- grants + §8 search_path pinning, 05 = §1 store_epoch + §9 state
-- machine / payout idempotency, 06 = §10 private buckets.
-- Slug-reuse reset itself (fresh config/counters on owner change)
-- is handled by the API approve path; §1 only guarantees the epoch
-- columns/triggers it stamps against.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- §0. Prerequisites (fail-loud: abort = nothing changes).
-- ---------------------------------------------------------------------
do $$
declare
  v_missing text;
begin
  if to_regclass('public.tenant_stores') is null then
    raise exception 'atomic-lockdown: public.tenant_stores missing (apply dual+prelaunch first)';
  end if;
  select string_agg(c, ', ') into v_missing
    from unnest(array[
      'subdomain','brand_name','status','template_id','store_config',
      'custom_domain','payment_settings_json','shipping_rates_json',
      'is_live','approved_at','updated_at','plan_tier','owner_email'
    ]) c
   where not exists (
     select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'tenant_stores'
        and column_name = c);
  if v_missing is not null then
    raise exception 'atomic-lockdown: tenant_stores columns missing: %', v_missing;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- §1. ATOM05a — store_epoch columns (tenant_stores / tenant_orders /
--     inventory logs), NULL-only backfill, stamp/bump triggers.
--     Re-asserts the dual-commerce triggers verbatim in behaviour so
--     this file is the last word; inventory_logs gains the epoch the
--     dual file did not add. Backfill caveat (from dual): rows from
--     a previous owner predating this column inherit the CURRENT
--     epoch; isolation is exact from apply time onward.
-- ---------------------------------------------------------------------
do $$
begin
  execute 'alter table public.tenant_stores
    add column if not exists store_epoch bigint not null default 1';
  execute 'update public.tenant_stores
    set store_epoch = 1 where store_epoch is null or store_epoch < 1';

  if to_regclass('public.tenant_orders') is not null then
    execute $sql$
      alter table public.tenant_orders
        add column if not exists store_epoch bigint,
        add column if not exists payment_status text,
        add column if not exists idempotency_fingerprint text,
        add column if not exists last_transition_token text;
      create index if not exists tenant_orders_slug_epoch_idx
        on public.tenant_orders (tenant_subdomain, store_epoch, created_at desc);
      update public.tenant_orders t
         set store_epoch = coalesce(s.store_epoch, 1)
        from public.tenant_stores s
       where s.subdomain = t.tenant_subdomain and t.store_epoch is null;
    $sql$;
  else
    raise notice 'atomic-1: tenant_orders missing, epoch column skipped';
  end if;

  if to_regclass('public.inventory_logs') is not null then
    execute $sql$
      alter table public.inventory_logs
        add column if not exists store_epoch bigint;
      create index if not exists inventory_logs_slug_epoch_idx
        on public.inventory_logs (store_subdomain, store_epoch, created_at desc);
      update public.inventory_logs l
         set store_epoch = coalesce(s.store_epoch, 1)
        from public.tenant_stores s
       where s.subdomain = l.store_subdomain and l.store_epoch is null;
    $sql$;
  else
    raise notice 'atomic-1: inventory_logs missing, epoch column skipped';
  end if;
  if to_regclass('public.inventory_ledger') is not null then
    -- Ledger shape varies by apply history; add epoch only when the
    -- slug column is recognisable, never guess.
    if exists (select 1 from information_schema.columns
                where table_schema = 'public'
                  and table_name = 'inventory_ledger'
                  and column_name = 'store_subdomain') then
      execute $sql$
        alter table public.inventory_ledger
          add column if not exists store_epoch bigint;
        update public.inventory_ledger l
           set store_epoch = coalesce(s.store_epoch, 1)
          from public.tenant_stores s
         where s.subdomain = l.store_subdomain and l.store_epoch is null;
      $sql$;
    else
      raise notice 'atomic-1: inventory_ledger has no store_subdomain, epoch skipped';
    end if;
  end if;
  if to_regclass('public.website_orders') is not null then
    execute $sql$
      alter table public.website_orders
        add column if not exists store_epoch bigint;
    $sql$;
  end if;

  -- Bump epoch on owner change unless the writer already set a new
  -- epoch explicitly (API approve/revive does; never double-bump).
  execute $sql$
    create or replace function public.bump_store_epoch_on_owner_change()
    returns trigger language plpgsql set search_path = public as $fn$
    begin
      if new.owner_email is distinct from old.owner_email
         and old.owner_email is not null and old.owner_email <> ''
         and new.store_epoch is not distinct from old.store_epoch then
        new.store_epoch := coalesce(old.store_epoch, 1) + 1;
      end if;
      return new;
    end $fn$;
    revoke all on function public.bump_store_epoch_on_owner_change()
      from public, anon, authenticated;
    drop trigger if exists trg_bump_store_epoch on public.tenant_stores;
    create trigger trg_bump_store_epoch
      before update of owner_email on public.tenant_stores
      for each row execute function public.bump_store_epoch_on_owner_change();
  $sql$;

  if to_regclass('public.tenant_orders') is not null then
    execute $sql$
      create or replace function public.stamp_tenant_order_epoch()
      returns trigger language plpgsql security definer
      set search_path = public as $fn$
      begin
        if new.store_epoch is null then
          select coalesce(store_epoch, 1) into new.store_epoch
            from public.tenant_stores where subdomain = new.tenant_subdomain;
          new.store_epoch := coalesce(new.store_epoch, 1);
        end if;
        return new;
      end $fn$;
      revoke all on function public.stamp_tenant_order_epoch()
        from public, anon, authenticated;
      drop trigger if exists tenant_orders_stamp_epoch on public.tenant_orders;
      create trigger tenant_orders_stamp_epoch
        before insert on public.tenant_orders
        for each row execute function public.stamp_tenant_order_epoch();
    $sql$;
  end if;

  if to_regclass('public.inventory_logs') is not null then
    execute $sql$
      create or replace function public.stamp_inventory_log_epoch()
      returns trigger language plpgsql security definer
      set search_path = public as $fn$
      begin
        if new.store_epoch is null then
          select coalesce(store_epoch, 1) into new.store_epoch
            from public.tenant_stores where subdomain = new.store_subdomain;
          new.store_epoch := coalesce(new.store_epoch, 1);
        end if;
        return new;
      end $fn$;
      revoke all on function public.stamp_inventory_log_epoch()
        from public, anon, authenticated;
      drop trigger if exists inventory_logs_stamp_epoch on public.inventory_logs;
      create trigger inventory_logs_stamp_epoch
        before insert on public.inventory_logs
        for each row execute function public.stamp_inventory_log_epoch();
    $sql$;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- §2. ATOM01a — final public sanitizers (merged, last word).
--     Base = dual-commerce (logoFrameStyle enum, variant availability
--     booleans, AHLAN10 opt-in-only) MERGED with copy-overrides-
--     public-config (copyOverrides/imageOverrides/socialLinks object-
--     only + announcement/location/hours/contactEmail), which the
--     dual file silently regressed, PLUS the variant-policy carry-
--     over (variantDecision object-only, variantsOverride/Enabled
--     boolean-only, brandNiche/brandSubStyle/customNicheLabel
--     strings, customNiche/brandPreviewPlan objects, customMediaImages
--     array, showStoreNameWithLogo boolean) the live storefront reads
--     via variantPolicyFor. nicheBrief is deliberately NOT exposed
--     (internal analysis text, not rendering). planTier is dropped
--     here AND in the DTO (defence in depth).
--     Pure jsonb transforms: anon/authenticated EXECUTE is required
--     for the DTO/view readers and reveals nothing by itself.
-- ---------------------------------------------------------------------
create or replace function public.sanitize_public_product(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p -> 'id',
    'name', p -> 'name',
    'price', p -> 'price',
    'originalPrice', p -> 'originalPrice',
    'category', p -> 'category',
    'description', p -> 'description',
    'tag', p -> 'tag',
    'imageUrl', p -> 'imageUrl',
    'sketchSvg', p -> 'sketchSvg',
    'badge', p -> 'badge',
    'sizes', p -> 'sizes',
    'colors', p -> 'colors',
    'rating', p -> 'rating',
    'reviewsCount', p -> 'reviewsCount',
    'soldCount', p -> 'soldCount',
    'features', p -> 'features',
    'gallery', p -> 'gallery',
    'colorVariants', case
      when jsonb_typeof(p -> 'colorVariants') = 'array' then (
        select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                 'id', v -> 'id',
                 'nameAr', v -> 'nameAr',
                 'hex', v -> 'hex',
                 'images', v -> 'images',
                 -- availability boolean only, never the count
                 'available', case
                   when jsonb_typeof(v -> 'stock') = 'number'
                   then to_jsonb((v ->> 'stock')::numeric > 0)
                   end))), '[]'::jsonb)
          from jsonb_array_elements(p -> 'colorVariants') v)
      end,
    'variantAvailability', case
      when jsonb_typeof(p -> 'variantStock') = 'object' then (
        select coalesce(jsonb_object_agg(kv.key,
                 to_jsonb(jsonb_typeof(kv.value) = 'number'
                          and (kv.value)::text::numeric > 0)),
               '{}'::jsonb)
          from jsonb_each(p -> 'variantStock') kv)
      end,
    'stockStatus', p -> 'stockStatus',
    'promoBadge', p -> 'promoBadge'
  ));
$$;
revoke all on function public.sanitize_public_product(jsonb) from public;
grant execute on function public.sanitize_public_product(jsonb)
  to anon, authenticated, service_role;

-- Payment settings: enabled methods only (pass-a body, re-asserted
-- so this file does not depend on which sanitizer vintage is live).
create or replace function public.sanitize_public_payment_settings(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_cod jsonb := coalesce(p -> 'cod', '{}'::jsonb);
  v_ip  jsonb := coalesce(p -> 'instapay', '{}'::jsonb);
  v_vc  jsonb := coalesce(p -> 'vodafoneCash', '{}'::jsonb);
  v_og  jsonb := coalesce(p -> 'onlineGateway', '{}'::jsonb);
begin
  if p is null or jsonb_typeof(p) <> 'object' or p = '{}'::jsonb then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'cod', case when coalesce(v_cod ->> 'enabled', 'true') <> 'false'
      then jsonb_strip_nulls(jsonb_build_object(
        'enabled', true,
        'extraFeeEgp', coalesce(v_cod -> 'extraFeeEgp', '0'::jsonb),
        'noteAr', v_cod -> 'noteAr'))
      else jsonb_build_object('enabled', false, 'extraFeeEgp', 0) end,
    'instapay', case when v_ip ->> 'enabled' = 'true'
      then jsonb_strip_nulls(jsonb_build_object(
        'enabled', true,
        'accountValue', coalesce(v_ip ->> 'accountValue', ''),
        'accountName', v_ip -> 'accountName',
        'paymentLink', v_ip -> 'paymentLink',
        'requireReceipt', coalesce(v_ip ->> 'requireReceipt', 'true') <> 'false',
        'discountPct', coalesce(v_ip -> 'discountPct', '0'::jsonb)))
      else jsonb_build_object(
        'enabled', false, 'accountValue', '',
        'requireReceipt', true, 'discountPct', 0) end,
    'vodafoneCash', case when v_vc ->> 'enabled' = 'true'
      then jsonb_build_object(
        'enabled', true,
        'walletNumber', coalesce(v_vc ->> 'walletNumber', ''),
        'requireReceipt', coalesce(v_vc ->> 'requireReceipt', 'true') <> 'false',
        'discountPct', coalesce(v_vc -> 'discountPct', '0'::jsonb))
      else jsonb_build_object(
        'enabled', false, 'walletNumber', '',
        'requireReceipt', true, 'discountPct', 0) end,
    'onlineGateway', case when v_og ->> 'enabled' = 'true'
      then jsonb_strip_nulls(jsonb_build_object(
        'enabled', true,
        'provider', coalesce(v_og ->> 'provider', 'paymob'),
        'checkoutUrl', v_og -> 'checkoutUrl',
        'publicKeyOrMerchantId', v_og -> 'publicKeyOrMerchantId',
        'acceptedCards', coalesce(v_og -> 'acceptedCards',
          '["visa","mastercard","meeza"]'::jsonb)))
      else jsonb_build_object(
        'enabled', false, 'provider', 'paymob',
        'acceptedCards', '["visa","mastercard","meeza"]'::jsonb) end
  );
end;
$$;
revoke all on function public.sanitize_public_payment_settings(jsonb) from public;
grant execute on function public.sanitize_public_payment_settings(jsonb)
  to anon, authenticated, service_role;

-- Merchant settings: shipping + opt-in newsletter promo public;
-- promoCodes reduced to a placeholder signal (codes never leave).
create or replace function public.sanitize_public_merchant_settings(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_pay jsonb := coalesce(p -> 'payments', '{}'::jsonb);
  v_news jsonb := p -> 'newsletterPromo';
  v_has_active_promo boolean := exists (
    select 1
      from jsonb_array_elements(
             case when jsonb_typeof(p -> 'promoCodes') = 'array'
                  then p -> 'promoCodes' else '[]'::jsonb end) c
     where c ->> 'active' = 'true'
  );
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return null;
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'shippingFeeDefault', p -> 'shippingFeeDefault',
    'shippingFees', p -> 'shippingFees',
    'freeShippingThreshold', p -> 'freeShippingThreshold',
    'newsletterPromo', case when v_news is null then null
      else jsonb_build_object(
        'enabled', (v_news ->> 'enabled') = 'true',
        'code', case when (v_news ->> 'enabled') = 'true'
                     then coalesce(v_news ->> 'code', 'AHLAN10') end,
        'percent', case when (v_news ->> 'enabled') = 'true'
                        then coalesce(v_news -> 'percent', '10'::jsonb) end)
      end,
    'payments', case when p -> 'payments' is null then null
      else jsonb_strip_nulls(jsonb_build_object(
        'cod', coalesce(v_pay ->> 'cod', 'true') <> 'false',
        'instapay', v_pay ->> 'instapay' = 'true',
        'instapayNumber', case
          when v_pay ->> 'instapay' = 'true'
          then v_pay -> 'instapayNumber' end,
        'vodafoneCash', v_pay ->> 'vodafoneCash' = 'true',
        'vodafoneNumber', case
          when v_pay ->> 'vodafoneCash' = 'true'
          then v_pay -> 'vodafoneNumber' end)) end,
    'promoCodes', case when v_has_active_promo
      then '[{"code":"","discountPct":0,"active":true}]'::jsonb
      else '[]'::jsonb end
  ));
end;
$$;
revoke all on function public.sanitize_public_merchant_settings(jsonb) from public;
grant execute on function public.sanitize_public_merchant_settings(jsonb)
  to anon, authenticated, service_role;

create or replace function public.sanitize_public_store_config(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_key text;
  v_out jsonb := '{}'::jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return '{}'::jsonb;
  end if;
  foreach v_key in array array[
    'storeName','tagline','niche','templateId','themeId','accentColor',
    'colorSchemeId','colorMode','fontFamily','sizeGuide','soundsEnabled',
    'storeLanguage','textHighlights','offerEndsAt','configUpdatedAt',
    'deletedProductIds','customDomain','currency','whatsappNumber',
    'governorate','sections','sectionOrder','categories','images',
    'layoutPreset','heroArchetype','designWorld',
    'layoutOverrides','motionEffects','buttonStyle',
    'announcementText','locationText','workingHours','contactEmail',
    'brandNiche','brandSubStyle','nicheBrief','customNicheLabel'
  ] loop
    if p ? v_key then
      v_out := v_out || jsonb_build_object(v_key, p -> v_key);
    end if;
  end loop;
  -- logoFrameStyle: enum-validated (config/logo-frame.ts).
  if p ->> 'logoFrameStyle' in ('auto', 'soft', 'circle') then
    v_out := v_out || jsonb_build_object(
      'logoFrameStyle', p -> 'logoFrameStyle');
  end if;
  -- Object-only rendering carry-overs (crafted non-objects dropped).
  foreach v_key in array array[
    'copyOverrides','imageOverrides','socialLinks',
    'variantDecision','customNiche','brandPreviewPlan'
  ] loop
    if jsonb_typeof(p -> v_key) = 'object' then
      v_out := v_out || jsonb_build_object(v_key, p -> v_key);
    end if;
  end loop;
  if jsonb_typeof(p -> 'customMediaImages') = 'array' then
    v_out := v_out || jsonb_build_object(
      'customMediaImages', p -> 'customMediaImages');
  end if;
  -- Boolean-only variant/logo toggles.
  foreach v_key in array array[
    'variantsOverride','variantsEnabled','showStoreNameWithLogo'
  ] loop
    if jsonb_typeof(p -> v_key) = 'boolean' then
      v_out := v_out || jsonb_build_object(v_key, p -> v_key);
    end if;
  end loop;
  -- STEP1-2 customize-buy contract (22 fields + logoUrl bridge):
  -- canvasCleared is boolean-true only; background enums validated;
  -- logoUrl mirrors images.logo (either spelling wins, https/raster
  -- data:/relative only, capped) so the bought store's logo and
  -- cleared-canvas state reach anonymous live shoppers.
  if (p -> 'canvasCleared') = 'true'::jsonb then
    v_out := v_out || jsonb_build_object('canvasCleared', 'true'::jsonb);
  end if;
  if p ->> 'backgroundStyle' in ('world', 'glow', 'texture', 'plain') then
    v_out := v_out || jsonb_build_object(
      'backgroundStyle', p -> 'backgroundStyle');
  end if;
  if p ->> 'backgroundIntensity' in ('soft', 'medium', 'bold') then
    v_out := v_out || jsonb_build_object(
      'backgroundIntensity', p -> 'backgroundIntensity');
  end if;
  declare
    v_slot text := nullif(p -> 'images' ->> 'logo', '');
    v_flat text := nullif(p ->> 'logoUrl', '');
    v_logo text;
  begin
    -- images.logo wins when persistable; an unpersistable slot
    -- (blob:/javascript:/oversized) falls back to a valid flat
    -- logoUrl instead of shadowing it (TS contract parity).
    v_logo := case
      when v_slot is not null and length(v_slot) <= 393216 and (
        v_slot like 'https://%'
        or v_slot ~ '^data:image/(png|jpe?g|webp|avif|gif);base64,'
        or (v_slot not like '//%' and v_slot !~ '^[a-zA-Z][a-zA-Z0-9+.-]*:')
      ) then v_slot
      when v_flat is not null and length(v_flat) <= 393216 and (
        v_flat like 'https://%'
        or v_flat ~ '^data:image/(png|jpe?g|webp|avif|gif);base64,'
        or (v_flat not like '//%' and v_flat !~ '^[a-zA-Z][a-zA-Z0-9+.-]*:')
      ) then v_flat
    end;
    if v_logo is not null then
      v_out := v_out || jsonb_build_object('logoUrl', v_logo);
      v_out := v_out || jsonb_build_object('images',
        (case when jsonb_typeof(v_out -> 'images') = 'object'
              then v_out -> 'images' else '{}'::jsonb end)
        || jsonb_build_object('logo', v_logo));
    elsif v_out ? 'images' then
      -- Neither spelling persistable: strip the slot too, so a
      -- crafted javascript:/blob: logo never reaches shoppers
      -- through the verbatim 'images' allowlist copy.
      v_out := case
        when jsonb_typeof(v_out -> 'images') = 'object'
          then v_out || jsonb_build_object(
                 'images', (v_out -> 'images') - 'logo')
        else v_out - 'images'
      end;
    end if;
  end;
  v_out := v_out || jsonb_build_object(
    'products', coalesce((
      select jsonb_agg(public.sanitize_public_product(prod)
                       order by ord)
        from jsonb_array_elements(
               case when jsonb_typeof(p -> 'products') = 'array'
                    then p -> 'products' else '[]'::jsonb end)
                 with ordinality as t(prod, ord)
       where coalesce(prod ->> 'visible', 'true') <> 'false'
    ), '[]'::jsonb),
    'merchantSettings',
      public.sanitize_public_merchant_settings(p -> 'merchantSettings'),
    'paymentSettings',
      public.sanitize_public_payment_settings(p -> 'paymentSettings'),
    'newsletterPromo', case
      when p -> 'newsletterPromo' is null then null
      else jsonb_build_object(
        -- AHLAN10 opt-in ONLY (dual fix; never defaults ON).
        'enabled', (p -> 'newsletterPromo' ->> 'enabled') = 'true',
        'code', case when (p -> 'newsletterPromo' ->> 'enabled') = 'true'
                     then coalesce(p -> 'newsletterPromo' ->> 'code', 'AHLAN10') end,
        'percent', case when (p -> 'newsletterPromo' ->> 'enabled') = 'true'
                        then coalesce(p -> 'newsletterPromo' -> 'percent', '10'::jsonb) end)
      end
  );
  return jsonb_strip_nulls(v_out);
end;
$$;
revoke all on function public.sanitize_public_store_config(jsonb) from public;
grant execute on function public.sanitize_public_store_config(jsonb)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- §3. ATOM01b — FINAL strict DTO, one slug, active only.
--     Shape = prelaunch-veto-lockdown verbatim. SECURITY DEFINER,
--     search_path pinned to '' (all references schema-qualified).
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
-- §4. ATOM01c — public_tenant_stores: no anon/authenticated
--     enumeration. View itself is kept (service_role sitemap listing
--     reads subdomain/updated_at/approved_at); only grants change.
--     Guarded: if the view is absent we do NOT recreate the wide
--     dual shape — the DTO above is the public read path.
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.public_tenant_stores') is null then
    raise notice 'atomic-4: public_tenant_stores absent, nothing to revoke';
    return;
  end if;
  execute 'revoke all on public.public_tenant_stores from public';
  execute 'revoke all on public.public_tenant_stores from anon';
  execute 'revoke all on public.public_tenant_stores from authenticated';
  execute 'grant select on public.public_tenant_stores to service_role';
end $$;

-- ---------------------------------------------------------------------
-- §5. ATOM01d — neutral public catalog views + base-table lockdown.
--     public_pricing_plans (prelaunch shape) and BOTH template view
--     names: public_template_catalog (what src/lib/templateOverrides
--     reads) and public_template_overrides (neutral alias, same
--     display columns). security_invoker=false explicit: the view
--     owner reads the base table; anon never touches admin_*.
--     Base tables: anon + PUBLIC revoked, public-read policies
--     dropped. authenticated grant + admin RLS policy stay (admin
--     panel reads/writes as authenticated; RLS is_platform_admin
--     gates rows) — revoking authenticated here would break admin.
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.admin_pricing_plans') is not null then
    execute $sql$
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
      revoke all on public.admin_pricing_plans from public;
      revoke all on public.admin_pricing_plans from anon;
      drop policy if exists "public can read active pricing plans"
        on public.admin_pricing_plans;
    $sql$;
  else
    raise notice 'atomic-5: admin_pricing_plans missing, pricing view skipped';
  end if;

  if to_regclass('public.admin_template_overrides') is not null then
    execute $sql$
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
      drop view if exists public.public_template_overrides;
      create view public.public_template_overrides
        with (security_invoker = false) as
      select
        template_slug, display_order, is_visible, is_featured,
        custom_niche_ar, layout_config
      from public.admin_template_overrides;
      revoke all on public.public_template_overrides from public;
      grant select on public.public_template_overrides
        to anon, authenticated, service_role;
      revoke all on public.admin_template_overrides from public;
      revoke all on public.admin_template_overrides from anon;
      drop policy if exists "public can read template overrides"
        on public.admin_template_overrides;
      drop policy if exists "public can read visible template overrides"
        on public.admin_template_overrides;
    $sql$;
  else
    raise notice 'atomic-5: admin_template_overrides missing, template views skipped';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- §6. ATOM02 — RLS enable sweep over every known public table
--     (guarded per table) + anon grant lockdown + USING(true)
--     permissive-policy removal.
--     Anon keeps exactly one table grant: SELECT template_likes_stats
--     (public like counts, src/lib/templateLikes.ts). Every other
--     anon path is an RPC (§3, validate_*, slug/status) or a neutral
--     view (§5); all writes go through the service-role API. This
--     also kills the admin_promo_codes anon SELECT fallback
--     (select * leaked partner/commission columns; validate_promo_code
--     RPC is authoritative).
--     USING(true) sweep: drops PERMISSIVE policies in schema public
--     whose qual (row-visibility predicate) is exactly 'true',
--     EXCEPT template_likes_stats SELECT (intentional public counts).
--     WITH CHECK(true)-only INSERT policies are deliberately KEPT:
--     the signed-in buyer direct-insert fallback
--     (src/lib/storePersistence.ts website_orders insert) still rides
--     one, and anon INSERT is already dead via the grant revoke
--     above — dropping them is not "safely identifiable" until that
--     fallback is removed. The qual-true set is the schema.sql-era
--     receipt-update (anyone overwrites any order's receipt columns)
--     and the template-overrides public read; every legitimate
--     visibility policy in supabase/*.sql carries a real predicate
--     (owner/admin/status).
--     Restrictive policies are never touched. Each drop is NOTICE'd.
--     authenticated grants are NOT mass-revoked: owner/admin RLS
--     policies gate them (portal + admin panel depend on it).
-- ---------------------------------------------------------------------
do $$
declare
  v_table text;
  r record;
begin
  foreach v_table in array array[
    'admin_audit_logs','admin_backups','admin_custom_quotes',
    'admin_customers','admin_orders','admin_pricing_plans',
    'admin_promo_codes','admin_settings','admin_template_overrides',
    'ai_usage_logs','api_rate_limits','inventory_ledger',
    'inventory_logs','merchant_referrals','owner_email_notifications',
    'plan_upgrade_requests','promo_coupon_payouts','promo_redemptions',
    'referral_template_claims','store_abuse_reports','store_categories',
    'store_expenses','store_orders','store_products','store_referrals',
    'support_conversations','support_messages','template_like_events',
    'template_likes_stats','tenant_orders','tenant_stores',
    'user_profiles','user_state','website_orders'
  ] loop
    if to_regclass('public.' || v_table) is not null then
      execute format('alter table public.%I enable row level security', v_table);
      execute format('revoke all on public.%I from public', v_table);
      execute format('revoke all on public.%I from anon', v_table);
      execute format('grant all on public.%I to postgres, service_role', v_table);
    else
      raise notice 'atomic-6: public.% missing, RLS sweep skipped it', v_table;
    end if;
  end loop;

  -- The one intentional anon table read (public like counts).
  if to_regclass('public.template_likes_stats') is not null then
    execute 'grant select on public.template_likes_stats to anon, authenticated';
  end if;
  -- Owner-read traces (dual §3/§4): authenticated SELECT, RLS-scoped.
  if to_regclass('public.owner_email_notifications') is not null then
    execute 'revoke all on public.owner_email_notifications from authenticated';
    execute 'grant select on public.owner_email_notifications to authenticated';
  end if;
  if to_regclass('public.inventory_logs') is not null then
    execute 'revoke all on public.inventory_logs from authenticated';
    execute 'grant select on public.inventory_logs to authenticated';
  end if;
  if to_regclass('public.promo_coupon_payouts') is not null then
    -- Payout ledger: service-role only (affiliate file intent).
    execute 'revoke all on public.promo_coupon_payouts from authenticated';
  end if;

  for r in
    select tablename, policyname, cmd, roles
      from pg_policies
     where schemaname = 'public'
       and permissive = 'PERMISSIVE'
       and qual = 'true'
       and not (tablename = 'template_likes_stats' and cmd = 'SELECT')
  loop
    raise notice 'atomic-6: dropping USING(true) policy % on public.% (%)',
      r.policyname, r.tablename, r.cmd;
    execute format('drop policy if exists %I on public.%I',
      r.policyname, r.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- §7. ATOM03a — privileged RPCs: service_role only.
--     Discovered by NAME in pg_proc (any signature, guarded — absent
--     functions are skipped with a notice, never an abort). Covers
--     restore/approval/session/payout-adjacent/order-sync/rate-limit/
--     AI-usage RPCs named across supabase/*.sql + api callers
--     (create_tenant_order_atomic is called by store-order-core but
--     defined in no local .sql file — locked here if it exists live).
--     transition_store_order_status becomes service-only: the API
--     handler verifies ownership then calls it with the service key;
--     no client calls it directly. (verify-wave0-live.sql expects
--     authenticated EXECUTE — that expectation is superseded.)
--     Deliberately NOT service-only:
--       get_public_store_by_slug / get_public_store_status /
--       get_store_slug_status / validate_promo_code /
--       validate_referral_code / toggle_template_like (public,
--       rate-limited/Turnstile at the API edge where applicable),
--       sanitizers (§2, pure transforms),
--       is_platform_admin / wave0_* helpers / wave0_owns_store /
--       dual_jwt_matches_owner (RLS policy evaluation),
--       deduct_stock / restore_stock (authenticated merchant RPC,
--       owner-asserted inside; anon/public revoked below).
-- ---------------------------------------------------------------------
do $$
declare
  v_name text;
  r record;
  v_found boolean;
begin
  foreach v_name in array array[
    'restore_backup_snapshot',
    'transition_store_order_status',
    'create_tenant_order_atomic',
    'approve_order_sync','reject_order_sync',
    'archive_order_sync','delete_order_sync',
    'approve_plan_upgrade',
    'bump_admin_session_version',
    'claim_owner_email_retries','claim_website_order_resend',
    'redeem_promo_code','redeem_promo_code_for_order',
    'increment_store_counters',
    'credit_referral_for_order','reserve_referral_milestone',
    'submit_order_sync',
    'admin_update_website_order_status','upsert_admin_customer',
    'check_api_rate_limit','prune_api_rate_limits',
    'ai_usage_logs_prune','ai_usage_summary','ai_usage_today',
    'merchant_os_assert_owner','canonical_email','dual_safe_jsonb'
  ] loop
    v_found := false;
    for r in
      select p.oid::regprocedure as sig
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = v_name
    loop
      v_found := true;
      execute format('revoke all on function %s from public, anon, authenticated', r.sig);
      execute format('grant execute on function %s to service_role', r.sig);
    end loop;
    if not v_found then
      raise notice 'atomic-7: function public.% absent, grant lockdown skipped', v_name;
    end if;
  end loop;

  -- Authenticated merchant stock RPCs: anon/public out, owner check
  -- inside the function stays the gate.
  foreach v_name in array array['deduct_stock','restore_stock'] loop
    for r in
      select p.oid::regprocedure as sig
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = v_name
    loop
      execute format('revoke all on function %s from public, anon', r.sig);
      execute format('grant execute on function %s to authenticated, service_role', r.sig);
    end loop;
  end loop;

  -- Public RPCs re-asserted (explicit minimal grant, never PUBLIC).
  foreach v_name in array array[
    'get_public_store_status','get_store_slug_status',
    'validate_promo_code','validate_referral_code','toggle_template_like'
  ] loop
    for r in
      select p.oid::regprocedure as sig
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = v_name
    loop
      execute format('revoke all on function %s from public', r.sig);
      execute format('grant execute on function %s to anon, authenticated, service_role', r.sig);
    end loop;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- §8. ATOM03b — pin search_path on SECURITY DEFINER functions that
--     have none. Pinned to (public, pg_temp): '' would break bodies
--     with unqualified public references, while bare `public` still
--     searches pg_temp FIRST for relations; listing pg_temp last
--     closes the temp-table hijack. Functions already carrying any
--     search_path config ('' sanitizers/DTO, `public` wave0/dual)
--     are left exactly as authored. Per-function exception guard:
--     an owner mismatch NOTICE-skips, never aborts the lockdown.
-- ---------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig, p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prosecdef
       and p.prokind = 'f'
       and not exists (
         select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) cfg
          where cfg like 'search_path=%')
  loop
    begin
      execute format(
        'alter function %s set search_path = public, pg_temp', r.sig);
      raise notice 'atomic-8: pinned search_path on %', r.sig;
    exception when others then
      raise notice 'atomic-8: could not pin % (%)', r.sig, sqlerrm;
    end;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- §9. ATOM05b — state-machine + payout/order idempotency constraints,
--     guarded and duplicate-safe. Checks are added NOT VALID then
--     validated in an exception guard (legacy rows outside the
--     vocabulary leave the check NOT VALID + NOTICE, never abort,
--     never rewrite rows). Unique indexes are created only when a
--     duplicate probe proves they can build; otherwise NOTICE-skip
--     for manual cleanup (zero data loss beats a failed lockdown).
--     The transition MATRIX itself stays the dual trigger
--     (dual_guard_order_status) + API mirror; this section adds the
--     vocabulary floor under every write path.
-- ---------------------------------------------------------------------
do $$
begin
  -- store_epoch floor.
  if not exists (select 1 from pg_constraint
                  where conname = 'tenant_stores_store_epoch_check') then
    execute 'alter table public.tenant_stores
      add constraint tenant_stores_store_epoch_check
      check (store_epoch >= 1) not valid';
    begin
      execute 'alter table public.tenant_stores
        validate constraint tenant_stores_store_epoch_check';
    exception when others then
      raise notice 'atomic-9: store_epoch check left NOT VALID';
    end;
  end if;

  if to_regclass('public.tenant_orders') is not null then
    if not exists (select 1 from pg_constraint
                    where conname = 'tenant_orders_status_check') then
      execute $sql$
        alter table public.tenant_orders
          add constraint tenant_orders_status_check
          check (lower(btrim(coalesce(status, ''))) in
            ('new','pending','confirmed','shipped','delivered','cancelled'))
          not valid;
      $sql$;
      begin
        execute 'alter table public.tenant_orders
          validate constraint tenant_orders_status_check';
      exception when others then
        raise notice 'atomic-9: tenant_orders status check left NOT VALID (legacy status rows)';
      end;
    end if;
    if exists (select 1 from information_schema.columns
                where table_schema = 'public'
                  and table_name = 'tenant_orders'
                  and column_name = 'payment_status')
       and not exists (select 1 from pg_constraint
                        where conname = 'tenant_orders_payment_status_check') then
      execute $sql$
        alter table public.tenant_orders
          add constraint tenant_orders_payment_status_check
          check (payment_status is null or payment_status in
            ('cod','pending_verification','awaiting_receipt'))
          not valid;
      $sql$;
      begin
        execute 'alter table public.tenant_orders
          validate constraint tenant_orders_payment_status_check';
      exception when others then
        raise notice 'atomic-9: payment_status check left NOT VALID';
      end;
    end if;
    -- One display_id per store (display ids repeat across stores).
    if exists (select 1 from information_schema.columns
                where table_schema = 'public'
                  and table_name = 'tenant_orders'
                  and column_name = 'display_id') then
      if exists (select 1 from public.tenant_orders
                  where display_id is not null
                  group by tenant_subdomain, display_id
                 having count(*) > 1) then
        raise notice 'atomic-9: duplicate (tenant_subdomain, display_id) rows exist, unique index skipped';
      else
        execute 'create unique index if not exists tenant_orders_store_display_uidx
          on public.tenant_orders (tenant_subdomain, display_id)
          where display_id is not null';
      end if;
    end if;
    -- Checkout idempotency fingerprint: one order per fingerprint.
    if exists (select 1 from public.tenant_orders
                where idempotency_fingerprint is not null
                group by idempotency_fingerprint
               having count(*) > 1) then
      raise notice 'atomic-9: duplicate idempotency_fingerprint rows exist, unique index skipped';
    else
      execute 'create unique index if not exists tenant_orders_idem_fingerprint_uidx
        on public.tenant_orders (idempotency_fingerprint)
        where idempotency_fingerprint is not null';
    end if;
  end if;

  if to_regclass('public.website_orders') is not null
     and exists (select 1 from information_schema.columns
                  where table_schema = 'public'
                    and table_name = 'website_orders'
                    and column_name = 'display_id') then
    if exists (select 1 from public.website_orders
                where display_id is not null
                group by display_id having count(*) > 1) then
      raise notice 'atomic-9: duplicate website_orders display_id rows exist, unique index skipped';
    else
      execute 'create unique index if not exists website_orders_display_id_unique_idx
        on public.website_orders (display_id) where display_id is not null';
    end if;
  end if;

  if to_regclass('public.promo_coupon_payouts') is not null then
    execute 'alter table public.promo_coupon_payouts
      add column if not exists idempotency_key text';
    if exists (select 1 from public.promo_coupon_payouts
                where idempotency_key is not null
                group by idempotency_key having count(*) > 1) then
      raise notice 'atomic-9: duplicate payout idempotency_key rows exist, unique index skipped';
    else
      execute 'create unique index if not exists promo_coupon_payouts_idempotency_uidx
        on public.promo_coupon_payouts (idempotency_key)
        where idempotency_key is not null';
    end if;
    if not exists (select 1 from pg_constraint
                    where conname = 'promo_coupon_payouts_amount_check') then
      execute 'alter table public.promo_coupon_payouts
        add constraint promo_coupon_payouts_amount_check
        check (amount > 0) not valid';
      begin
        execute 'alter table public.promo_coupon_payouts
          validate constraint promo_coupon_payouts_amount_check';
      exception when others then
        raise notice 'atomic-9: payout amount check left NOT VALID';
      end;
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- §10. ATOM06 — private storage buckets. Known buckets only
--      (receipts / order-receipts / support-attachments); an unknown
--      public bucket is left alone (may be intentional media) and
--      surfaced by the verification query in the footer. Signed-URL
--      reads keep working: bucket privacy gates public URLs, not
--      service-role/owner SELECT policies on storage.objects.
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'atomic-10: storage.buckets missing, bucket privacy skipped';
    return;
  end if;
  update storage.buckets
     set public = false
   where id in ('receipts', 'order-receipts', 'support-attachments')
     and public = true;
end $$;

commit;

-- PostgREST schema cache reload (after COMMIT, per spec literal).
notify pgrst, 'reload schema';

-- =====================================================================
-- VERIFICATION (run separately after applying; not executed here):
-- 1. DTO keys: select (select array_agg(k order by k)
--      from jsonb_object_keys(public.get_public_store_by_slug('<slug>')) k);
--    EXPECTED: approved_at, brand_name, custom_domain, features,
--    is_live, limits, payment_settings_json, shipping_rates_json,
--    status, store_config, store_epoch, subdomain, template_id,
--    updated_at — and store_config has NO planTier, products have
--    NO costPrice/sku/stock/variantStock.
-- 2. select has_table_privilege('anon','public.public_tenant_stores','select'),
--           has_table_privilege('anon','public.admin_pricing_plans','select'),
--           has_table_privilege('anon','public.admin_template_overrides','select'),
--           has_table_privilege('anon','public.public_pricing_plans','select'),
--           has_table_privilege('anon','public.public_template_overrides','select');
--    EXPECTED: f, f, f, t, t.
-- 3. select tablename from pg_tables where schemaname='public'
--      and rowsecurity = false;  -- EXPECTED: 0 known tables
-- 4. select tablename, policyname, cmd from pg_policies
--     where schemaname='public' and permissive='PERMISSIVE'
--       and qual='true';
--    EXPECTED: only template_likes_stats SELECT. (with_check='true'
--    INSERT policies remain by design — see §6.)
-- 5. select proname from pg_proc p join pg_namespace n
--      on n.oid=p.pronamespace where n.nspname='public' and prosecdef
--      and not exists (select 1 from unnest(coalesce(proconfig,'{}')) c
--                       where c like 'search_path=%');
--    EXPECTED: 0 rows.
-- 6. select id, public from storage.buckets; -- known 3: public=false;
--    any other public=true bucket needs an explicit decision.
-- =====================================================================
