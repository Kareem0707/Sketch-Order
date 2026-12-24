-- Sketch Order — STEP1-2 customize-buy contract (2026-12-24).
--
-- WHY: 22 merchant-customization fields (config/store-config-
-- contract.ts CUSTOMIZE_BUY_CONTRACT_FIELDS) were missing from the
-- public-store SQL allowlist, so a bought store rendered the
-- merchant's edits in Studio/portal (owner reads) but fell back to
-- defaults for anonymous live shoppers: canvasCleared (cleared
-- canvas resurrected demo categories/products), backgroundStyle/
-- backgroundIntensity, copy/image overrides, announcement/location/
-- hours/contact/social, brand niche copy, variant/plan carry-overs,
-- custom media, showStoreNameWithLogo and logoFrameStyle. The
-- logoUrl media bridge was missing too: a config carrying only the
-- flat logoUrl (brand-preview/legacy) lost its logo publicly.
--
-- WHAT: additive + idempotent. Recreates
-- public.sanitize_public_store_config with the SAME allowlist,
-- products/merchant/payment/newsletter handling and grants as
-- security-atomic-lockdown.sql, adding ONLY the 22 contract fields
-- (type/enum/boolean-validated) and the logoUrl <-> images.logo
-- mirror (https / raster data: / relative only, length-capped).
-- dual-commerce-hardening.sql, security-atomic-lockdown.sql and
-- FINAL_PRELAUNCH_ALL_IN_ONE.sql carry the same definition, so a
-- fresh release in the approved order needs nothing extra.
--
-- APPLY: run once in the Supabase SQL editor AFTER
-- security-atomic-lockdown.sql (safe to re-run). No table/view/
-- policy changes: public_tenant_stores and get_public_store_by_slug
-- call this function and pick the new definition up immediately.
-- Requires sanitize_public_product / sanitize_public_merchant_
-- settings / sanitize_public_payment_settings (atomic/pass-a).

begin;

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

-- Verification: the contract fields survive the public DTO and a
-- flat logoUrl bridges into images.logo. Raises (rolling back) on
-- any miss, so a green run is proof, not hope.
do $$
declare
  v jsonb := public.sanitize_public_store_config(jsonb_build_object(
    'storeName', 'Contract Probe',
    'canvasCleared', true,
    'backgroundStyle', 'glow',
    'backgroundIntensity', 'bold',
    'copyOverrides', jsonb_build_object('a', 'b'),
    'imageOverrides', jsonb_build_object('a', 'https://example.com/a.webp'),
    'announcementText', 'announce',
    'locationText', 'Cairo',
    'workingHours', '9-5',
    'contactEmail', 'shop@example.com',
    'socialLinks', jsonb_build_object('instagram', 'https://instagram.com/x'),
    'brandNiche', 'fashion',
    'brandSubStyle', 'street',
    'nicheBrief', 'brief',
    'variantsOverride', true,
    'variantsEnabled', true,
    'variantDecision', jsonb_build_object('enabled', true),
    'customNiche', jsonb_build_object('label', 'niche'),
    'customNicheLabel', 'niche',
    'brandPreviewPlan', jsonb_build_object('version', 1),
    'customMediaImages', jsonb_build_array('https://example.com/m.webp'),
    'showStoreNameWithLogo', false,
    'logoFrameStyle', 'circle',
    'logoUrl', 'https://example.com/logo.webp',
    'products', '[]'::jsonb
  ));
  v_key text;
begin
  foreach v_key in array array[
    'canvasCleared','backgroundStyle','backgroundIntensity',
    'copyOverrides','imageOverrides','announcementText',
    'locationText','workingHours','contactEmail','socialLinks',
    'brandNiche','brandSubStyle','nicheBrief','variantsOverride',
    'variantsEnabled','variantDecision','customNiche',
    'customNicheLabel','brandPreviewPlan','customMediaImages',
    'showStoreNameWithLogo','logoFrameStyle','logoUrl'
  ] loop
    if not (v ? v_key) then
      raise exception 'customize-buy contract: % dropped by sanitize_public_store_config', v_key;
    end if;
  end loop;
  if v -> 'images' ->> 'logo' <> 'https://example.com/logo.webp' then
    raise exception 'customize-buy contract: logoUrl did not bridge into images.logo';
  end if;
  if (v -> 'canvasCleared') <> 'true'::jsonb then
    raise exception 'customize-buy contract: canvasCleared not true';
  end if;
  -- images.logo-only synthesizes the flat logoUrl.
  v := public.sanitize_public_store_config(jsonb_build_object(
    'images', jsonb_build_object('logo', 'https://example.com/slot.webp'),
    'products', '[]'::jsonb));
  if v ->> 'logoUrl' <> 'https://example.com/slot.webp'
     or v -> 'images' ->> 'logo' <> 'https://example.com/slot.webp' then
    raise exception 'customize-buy contract: images.logo did not synthesize logoUrl';
  end if;
  -- Unpersistable slot falls back to a valid flat logoUrl.
  v := public.sanitize_public_store_config(jsonb_build_object(
    'images', jsonb_build_object('logo', 'blob:https://example.com/dead'),
    'logoUrl', 'https://example.com/flat.webp',
    'products', '[]'::jsonb));
  if v ->> 'logoUrl' <> 'https://example.com/flat.webp'
     or v -> 'images' ->> 'logo' <> 'https://example.com/flat.webp' then
    raise exception 'customize-buy contract: blob: slot shadowed valid logoUrl';
  end if;
  -- Crafted values are dropped, never coerced or passed through.
  v := public.sanitize_public_store_config(jsonb_build_object(
    'canvasCleared', 'yes',
    'images', jsonb_build_object('logo', 'javascript:alert(1)'),
    'logoUrl', 'javascript:alert(1)',
    'products', '[]'::jsonb));
  if v ? 'canvasCleared' or v ? 'logoUrl'
     or coalesce(v -> 'images' ->> 'logo', '') <> '' then
    raise exception 'customize-buy contract: crafted canvasCleared/logo survived';
  end if;
  -- Grants: anon/authenticated/service_role execute, PUBLIC does not.
  if not has_function_privilege('anon',
       'public.sanitize_public_store_config(jsonb)', 'execute')
     or not has_function_privilege('authenticated',
       'public.sanitize_public_store_config(jsonb)', 'execute')
     or not has_function_privilege('service_role',
       'public.sanitize_public_store_config(jsonb)', 'execute') then
    raise exception 'customize-buy contract: sanitize EXECUTE grant missing';
  end if;
  if exists (
    select 1
      from pg_catalog.pg_proc pr
      join pg_catalog.pg_namespace n on n.oid = pr.pronamespace
     where n.nspname = 'public'
       and pr.proname = 'sanitize_public_store_config'
       and (pr.proacl is null or exists (
              select 1 from pg_catalog.aclexplode(pr.proacl) a
               where a.grantee = 0))) then
    raise exception 'customize-buy contract: sanitize still executable by PUBLIC';
  end if;
end;
$$;

commit;
