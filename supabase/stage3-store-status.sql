-- Stage 3 L2: public store status probe (status + brand only, no PII).
-- Additive/idempotent. Apply live only with Kareem approval, after deploy.
create or replace function public.get_public_store_status(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select jsonb_build_object(
       'status', status,
       'brand_name', case when status in ('suspended','archived') then brand_name end
     )
     from public.tenant_stores
     where lower(btrim(subdomain)) = lower(btrim(coalesce(p_slug, '')))
     limit 1),
    jsonb_build_object('status', 'not_found', 'brand_name', null)
  );
$$;

revoke all on function public.get_public_store_status(text) from public;
grant execute on function public.get_public_store_status(text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
