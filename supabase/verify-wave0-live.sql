-- Sketch Order — WAVE 0 live verification (2026-12-16)
-- ============================================================
-- READ-ONLY diagnostics. Run AFTER wave0-security-lockdown.sql
-- in the Supabase SQL Editor (or psql). No INSERT/UPDATE/
-- DELETE/DDL/SET ROLE anywhere in this file.
--
-- How to read: query 0 is a one-row-per-check summary with
-- ok = true/false. Every false row is a Wave 0 item that did
-- not land (or a prerequisite table that is missing — detail
-- says which). Queries 1-9 are the raw evidence behind the
-- summary: pg_policies, role_table_grants, column privileges,
-- pg_proc, triggers, views, columns, storage.
-- Supabase SQL Editor shows only the last result set, so run
-- query 0 first on its own, then any evidence query you need.
-- ============================================================

-- ------------------------------------------------------------
-- 0. SUMMARY — expect ok = true on every row.
-- ------------------------------------------------------------
with checks as (
  select 'helpers: is_platform_admin exists' as check_name,
         to_regprocedure('public.is_platform_admin()') is not null as ok,
         'kelshafie8743@gmail.com only, lower(btrim(email))' as detail
  union all select 'tenant_stores table exists',
         to_regclass('public.tenant_stores') is not null, 'prerequisite schema.sql'
  union all select 'tenant_stores RLS enabled',
         coalesce((select relrowsecurity from pg_class
                    where oid = to_regclass('public.tenant_stores')), false),
         'pg_class.relrowsecurity'
  union all select 'tenant_stores guard trigger',
         exists (select 1 from pg_trigger
                  where tgrelid = to_regclass('public.tenant_stores')
                    and tgname = 'aaa_wave0_guard_tenant_stores'
                    and not tgisinternal),
         'SEC-1 privileged-field guard'
  union all select 'anon cannot select tenant_stores.owner_email',
         case when to_regclass('public.tenant_stores') is null
                    or not exists (select 1 from information_schema.columns where table_schema='public' and table_name='tenant_stores' and column_name='owner_email') then false
              else not has_column_privilege('anon', 'public.tenant_stores', 'owner_email', 'select') end,
         'SEC-18 column grant'
  union all select 'anon cannot select tenant_stores.owner_phone',
         case when to_regclass('public.tenant_stores') is null
                    or not exists (select 1 from information_schema.columns where table_schema='public' and table_name='tenant_stores' and column_name='owner_phone') then false
              else not has_column_privilege('anon', 'public.tenant_stores', 'owner_phone', 'select') end,
         'SEC-18 column grant'
  union all select 'anon cannot select tenant_stores.admin_notes',
         case when to_regclass('public.tenant_stores') is null
                    or not exists (select 1 from information_schema.columns where table_schema='public' and table_name='tenant_stores' and column_name='admin_notes') then false
              else not has_column_privilege('anon', 'public.tenant_stores', 'admin_notes', 'select') end,
         'SEC-18 column grant'
  union all select 'authenticated cannot select tenant_stores.owner_email',
         case when to_regclass('public.tenant_stores') is null
                    or not exists (select 1 from information_schema.columns where table_schema='public' and table_name='tenant_stores' and column_name='owner_email') then false
              else not has_column_privilege('authenticated', 'public.tenant_stores', 'owner_email', 'select') end,
         'SEC-18: owner reads move to owner_tenant_stores view'
  union all select 'anon CAN select tenant_stores.store_config (storefront)',
         case when to_regclass('public.tenant_stores') is null
                    or not exists (select 1 from information_schema.columns where table_schema='public' and table_name='tenant_stores' and column_name='store_config') then false
              else has_column_privilege('anon', 'public.tenant_stores', 'store_config', 'select') end,
         'public storefront read keeps working'
  union all select 'anon cannot insert/update tenant_stores',
         case when to_regclass('public.tenant_stores') is null then false
              else not has_table_privilege('anon', 'public.tenant_stores', 'insert')
               and not has_table_privilege('anon', 'public.tenant_stores', 'update') end,
         'SEC-1'
  union all select 'public_tenant_stores view exists + anon select',
         case when to_regclass('public.public_tenant_stores') is null then false
              else has_table_privilege('anon', 'public.public_tenant_stores', 'select') end,
         'Wave 1 public-read target'
  union all select 'owner_tenant_stores view exists, anon revoked',
         case when to_regclass('public.owner_tenant_stores') is null then false
              else not has_table_privilege('anon', 'public.owner_tenant_stores', 'select')
               and has_table_privilege('authenticated', 'public.owner_tenant_stores', 'select') end,
         'Wave 1 owner/admin-read target'
  union all select 'website_orders: anon no insert/update/select',
         case when to_regclass('public.website_orders') is null then false
              else not has_table_privilege('anon', 'public.website_orders', 'insert')
               and not has_table_privilege('anon', 'public.website_orders', 'update')
               and not has_table_privilege('anon', 'public.website_orders', 'select') end,
         'SEC-2 + SEC-17'
  union all select 'website_orders: authenticated no insert/update',
         case when to_regclass('public.website_orders') is null then false
              else not has_table_privilege('authenticated', 'public.website_orders', 'insert')
               and not has_table_privilege('authenticated', 'public.website_orders', 'update') end,
         'SEC-2 + SEC-17 (admin status via RPC)'
  union all select 'website_orders.last_resent_at exists',
         exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'website_orders'
                    and column_name = 'last_resent_at'),
         'CAS cooldown column'
  union all select 'claim_website_order_resend service-only',
         to_regprocedure('public.claim_website_order_resend(text,integer)') is not null
           and not has_function_privilege('anon', to_regprocedure('public.claim_website_order_resend(text,integer)'), 'execute')
           and not has_function_privilege('authenticated', to_regprocedure('public.claim_website_order_resend(text,integer)'), 'execute')
           and has_function_privilege('service_role', to_regprocedure('public.claim_website_order_resend(text,integer)'), 'execute'),
         'atomic resend CAS'
  union all select 'tenant_orders: anon no insert/select/update',
         case when to_regclass('public.tenant_orders') is null then false
              else not has_table_privilege('anon', 'public.tenant_orders', 'insert')
               and not has_table_privilege('anon', 'public.tenant_orders', 'select')
               and not has_table_privilege('anon', 'public.tenant_orders', 'update') end,
         'SEC-4'
  union all select 'tenant_orders: authenticated no insert/delete',
         case when to_regclass('public.tenant_orders') is null then false
              else not has_table_privilege('authenticated', 'public.tenant_orders', 'insert')
               and not has_table_privilege('authenticated', 'public.tenant_orders', 'delete') end,
         'SEC-4: server checkout only'
  union all select 'tenant_orders guard trigger',
         exists (select 1 from pg_trigger
                  where tgrelid = to_regclass('public.tenant_orders')
                    and tgname = 'aaa_wave0_guard_tenant_orders'
                    and not tgisinternal),
         'owner operational-columns only'
  union all select 'tenant_orders stock columns exist',
         (select count(*) = 4 from information_schema.columns
           where table_schema = 'public' and table_name = 'tenant_orders'
             and column_name in ('stock_applied','stock_state','stock_version','stock_updated_at')),
         'inventory state'
  union all select 'inventory_ledger exists + RLS + anon revoked',
         case when to_regclass('public.inventory_ledger') is null then false
              else coalesce((select relrowsecurity from pg_class
                              where oid = to_regclass('public.inventory_ledger')), false)
               and not has_table_privilege('anon', 'public.inventory_ledger', 'select') end,
         'inventory ledger'
  union all select 'transition_store_order_status exists, anon revoked',
         to_regprocedure('public.transition_store_order_status(text,text,text)') is not null
           and not has_function_privilege('anon', to_regprocedure('public.transition_store_order_status(text,text,text)'), 'execute')
           and has_function_privilege('authenticated', to_regprocedure('public.transition_store_order_status(text,text,text)'), 'execute')
           and has_function_privilege('service_role', to_regprocedure('public.transition_store_order_status(text,text,text)'), 'execute'),
         'owner-checked inside the function'
  union all select 'user_profiles guard trigger',
         exists (select 1 from pg_trigger
                  where tgrelid = to_regclass('public.user_profiles')
                    and tgname = 'aaa_wave0_guard_user_profiles'
                    and not tgisinternal),
         'SEC-5 purchased_templates/google_sub/role/is_admin'
  union all select 'user_profiles: anon no access',
         case when to_regclass('public.user_profiles') is null then false
              else not has_table_privilege('anon', 'public.user_profiles', 'select')
               and not has_table_privilege('anon', 'public.user_profiles', 'insert')
               and not has_table_privilege('anon', 'public.user_profiles', 'update') end,
         'SEC-5'
  union all select 'admin_promo_codes: no anon/authenticated select',
         case when to_regclass('public.admin_promo_codes') is null then false
              else not has_table_privilege('anon', 'public.admin_promo_codes', 'select')
               and not has_table_privilege('authenticated', 'public.admin_promo_codes', 'select') end,
         'SEC-32 no enumeration'
  union all select 'redeem_promo_code service-only',
         to_regprocedure('public.redeem_promo_code(text)') is not null
           and not has_function_privilege('anon', to_regprocedure('public.redeem_promo_code(text)'), 'execute')
           and not has_function_privilege('authenticated', to_regprocedure('public.redeem_promo_code(text)'), 'execute')
           and has_function_privilege('service_role', to_regprocedure('public.redeem_promo_code(text)'), 'execute'),
         'SEC-8'
  union all select 'redeem_promo_code_for_order service-only',
         to_regprocedure('public.redeem_promo_code_for_order(text,text)') is not null
           and not has_function_privilege('anon', to_regprocedure('public.redeem_promo_code_for_order(text,text)'), 'execute')
           and not has_function_privilege('authenticated', to_regprocedure('public.redeem_promo_code_for_order(text,text)'), 'execute')
           and has_function_privilege('service_role', to_regprocedure('public.redeem_promo_code_for_order(text,text)'), 'execute'),
         'atomic order-bound promo increment'
  union all select 'validate_promo_code still anon-executable',
         to_regprocedure('public.validate_promo_code(text)') is not null
           and has_function_privilege('anon', to_regprocedure('public.validate_promo_code(text)'), 'execute'),
         'exact-code checkout validation keeps working'
  union all select 'increment_store_counters service-only',
         to_regprocedure('public.increment_store_counters(text,numeric)') is not null
           and not has_function_privilege('anon', to_regprocedure('public.increment_store_counters(text,numeric)'), 'execute')
           and not has_function_privilege('authenticated', to_regprocedure('public.increment_store_counters(text,numeric)'), 'execute')
           and has_function_privilege('service_role', to_regprocedure('public.increment_store_counters(text,numeric)'), 'execute'),
         'SEC-30'
  union all select 'admin_orders: anon no insert/select',
         case when to_regclass('public.admin_orders') is null then false
              else not has_table_privilege('anon', 'public.admin_orders', 'insert')
               and not has_table_privilege('anon', 'public.admin_orders', 'select') end,
         'SEC-2 mirror leg'
  union all select 'admin_settings: anon no select (password hash row)',
         case when to_regclass('public.admin_settings') is null then false
              else not has_table_privilege('anon', 'public.admin_settings', 'select') end,
         'grant revoked, not just RLS'
  union all select 'no policy names karimo07zsc as admin',
         not exists (select 1 from pg_policies
                      where schemaname in ('public','storage')
                        and (coalesce(qual,'') ilike '%karimo07zsc%'
                             or coalesce(with_check,'') ilike '%karimo07zsc%')),
         'SEC-26 policy sweep'
  union all select 'no client-executable function names karimo07zsc',
         not exists (
           select 1 from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and p.prosrc ilike '%karimo07zsc%'
             and (has_function_privilege('anon', p.oid, 'execute')
                  or has_function_privilege('authenticated', p.oid, 'execute'))),
         'SEC-26 function sweep (revoked legacy functions may still exist)'
  union all select 'no receipt-attach using(true) policy remains',
         not exists (select 1 from pg_policies
                      where schemaname = 'public'
                        and tablename = 'website_orders'
                        and policyname ilike '%attach receipt%'),
         'SEC-17'
  union all select 'receipt buckets private',
         not exists (select 1 from storage.buckets
                      where id in ('receipts','order-receipts','support-attachments')
                        and public = true),
         'storage.buckets.public = false (missing bucket = pass here, see query 9)'
)
select check_name, ok, detail from checks order by ok, check_name;

-- ------------------------------------------------------------
-- 1. Policies on every Wave 0 table (pg_policies).
--    Expect: no karimo07zsc anywhere; admin policies use
--    is_platform_admin(); no anon INSERT/UPDATE policy on
--    website_orders/tenant_orders; no public promo SELECT.
-- ------------------------------------------------------------
select schemaname, tablename, policyname, cmd, roles, qual, with_check
  from pg_policies
 where schemaname in ('public', 'storage')
 order by schemaname, tablename, policyname;

-- ------------------------------------------------------------
-- 2. Table grants (information_schema.role_table_grants).
--    Expect: anon rows ONLY for admin_pricing_plans SELECT,
--    admin_template_overrides SELECT, public_tenant_stores
--    SELECT (views appear here too) — tenant_stores anon
--    access is column-level, see query 3.
-- ------------------------------------------------------------
select table_name, grantee, privilege_type
  from information_schema.role_table_grants
 where table_schema = 'public'
   and grantee in ('anon', 'authenticated', 'service_role')
 order by table_name, grantee, privilege_type;

-- ------------------------------------------------------------
-- 3. Column privileges on tenant_stores / tenant_orders /
--    store_orders. Expect tenant_stores anon+authenticated
--    SELECT only on the public column list (no owner_email,
--    owner_phone, admin_notes, rejection_reason, plan_id,
--    referral_code, credited_referrals_count,
--    bonus_template_unlocked, reward_claimed_type) and
--    tenant_orders authenticated UPDATE only on
--    status/notes/payment_receipt_url/payment_reference.
-- ------------------------------------------------------------
select table_name, column_name, grantee, privilege_type
  from information_schema.column_privileges
 where table_schema = 'public'
   and table_name in ('tenant_stores', 'tenant_orders', 'store_orders')
   and grantee in ('anon', 'authenticated')
 order by table_name, grantee, privilege_type, column_name;

-- ------------------------------------------------------------
-- 4. Functions (pg_proc): security-definer flag, owner, and
--    who can execute. Expect redeem/increment/claim/order-sync
--    family = service_role only; validate_* = anon ok;
--    transition/deduct/restore = authenticated+service_role.
--    Any prosecdef=true function executable by anon beyond
--    validate_promo_code/validate_referral_code/
--    toggle_template_like needs a human look.
-- ------------------------------------------------------------
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer,
       pg_get_userbyid(p.proowner) as owner,
       has_function_privilege('anon', p.oid, 'execute') as anon_exec,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
       has_function_privilege('service_role', p.oid, 'execute') as service_exec,
       (p.prosrc ilike '%karimo07zsc%') as mentions_legacy_admin
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
 order by p.proname, args;

-- ------------------------------------------------------------
-- 5. Triggers. Expect aaa_wave0_guard_* on tenant_stores,
--    tenant_orders, user_profiles, admin_promo_codes (and
--    store_orders when Merchant-OS tables exist), plus the
--    pre-existing tenant_stores_sync_live / referral /
--    updated_at triggers untouched.
-- ------------------------------------------------------------
select event_object_table as table_name, trigger_name,
       event_manipulation, action_timing
  from information_schema.triggers
 where trigger_schema = 'public'
 order by event_object_table, trigger_name, event_manipulation;

-- ------------------------------------------------------------
-- 6. RLS enabled + row counts are NOT read (no data access):
--    table existence / RLS flag only.
-- ------------------------------------------------------------
select c.relname as table_name, c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind in ('r', 'p')
 order by c.relname;

-- ------------------------------------------------------------
-- 7. Wave 0 columns landed.
-- ------------------------------------------------------------
select table_name, column_name, data_type, column_default
  from information_schema.columns
 where table_schema = 'public'
   and ((table_name = 'tenant_stores' and column_name in
          ('plan_id','referral_code','credited_referrals_count',
           'bonus_template_unlocked','reward_claimed_type','admin_notes',
           'payment_settings_json','is_live','approved_at','rejection_reason'))
     or (table_name in ('website_orders','admin_orders')
          and column_name in ('resend_count','last_resent_at'))
     or (table_name = 'user_profiles'
          and column_name in ('google_sub','purchased_templates','role','is_admin'))
     or (table_name in ('tenant_orders','store_orders')
          and column_name in ('stock_applied','stock_state','stock_version',
                              'stock_updated_at','payment_receipt_url',
                              'payment_reference')))
 order by table_name, column_name;

-- ------------------------------------------------------------
-- 8. Views: public/owner tenant store views exist with the
--    expected columns (owner view includes owner_email,
--    public view must NOT).
-- ------------------------------------------------------------
select table_name, column_name
  from information_schema.columns
 where table_schema = 'public'
   and table_name in ('public_tenant_stores', 'owner_tenant_stores')
 order by table_name, ordinal_position;

-- ------------------------------------------------------------
-- 9. Storage buckets + objects policies.
--    Expect receipts/order-receipts/support-attachments
--    public=false; no anon UPDATE policy on storage.objects.
-- ------------------------------------------------------------
select id, public, file_size_limit, allowed_mime_types
  from storage.buckets
 order by id;

select policyname, cmd, roles, qual, with_check
  from pg_policies
 where schemaname = 'storage' and tablename = 'objects'
 order by policyname;
