-- Sketch Order — copyOverrides in the public store config
-- (text editability, 2026-12-18).
--
-- WHY: public.sanitize_public_store_config (final-closure-pass-a.sql,
-- the only definition — no later file redefines it) allowlists the
-- top-level store_config keys anon shoppers may read. The new
-- merchant text-editability field config.copyOverrides was not on
-- the list, so a bought store's edited texts would render in
-- Studio/portal (owner reads) but silently fall back to defaults
-- for anonymous live shoppers.
--
-- WHAT: additive + idempotent. Recreates the SAME function with
-- the SAME allowlist, products/merchant/payment/newsletter
-- handling and grants, adding ONLY 'copyOverrides' — passed
-- through only when it is a JSON object (a crafted non-object
-- value is dropped, never echoed). Caps/cleaning of the entries
-- themselves happen client+server in config/copy-overrides.ts on
-- every save/submit/stamp/load path; this function only decides
-- visibility, exactly like the other rendering keys.
--
-- APPLY: run this file once in the Supabase SQL editor (safe to
-- re-run). Do NOT re-run final-closure-pass-a.sql for this.
-- No table/view/policy changes: public_tenant_stores and
-- get_public_store_by_slug call this function and pick the new
-- definition up immediately.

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
    'planTier','layoutPreset','heroArchetype','designWorld',
    'layoutOverrides','motionEffects','buttonStyle',
    'announcementText','locationText','workingHours','contactEmail'
  ] loop
    if p ? v_key then
      v_out := v_out || jsonb_build_object(v_key, p -> v_key);
    end if;
  end loop;
  -- NEW (2026-12-18): merchant copy overrides — object only.
  if jsonb_typeof(p -> 'copyOverrides') = 'object' then
    v_out := v_out || jsonb_build_object(
      'copyOverrides', p -> 'copyOverrides');
  end if;
  if jsonb_typeof(p -> 'imageOverrides') = 'object' then
    v_out := v_out || jsonb_build_object(
      'imageOverrides', p -> 'imageOverrides');
  end if;
  if jsonb_typeof(p -> 'socialLinks') = 'object' then
    v_out := v_out || jsonb_build_object(
      'socialLinks', p -> 'socialLinks');
  end if;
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
        'enabled', coalesce(p -> 'newsletterPromo' ->> 'enabled', 'true') <> 'false',
        'code', coalesce(p -> 'newsletterPromo' ->> 'code', 'AHLAN10'),
        'percent', coalesce(p -> 'newsletterPromo' -> 'percent', '10'::jsonb))
      end
  );
  return jsonb_strip_nulls(v_out);
end;
$$;
revoke all on function public.sanitize_public_store_config(jsonb) from public;
-- Pure jsonb transforms (no table access): view readers need
-- EXECUTE or selecting from public_tenant_stores fails 42501.
grant execute on function public.sanitize_public_store_config(jsonb)
  to anon, authenticated, service_role;
