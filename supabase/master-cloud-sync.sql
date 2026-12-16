-- Sketch Order — master cloud-sync migration (M2, 2026-12-13)
-- ============================================================
-- WAVE 0 (2026-12-16): supabase/wave0-security-lockdown.sql is
-- the FINAL AUTHORITY for policies/grants/guard triggers/RPCs
-- and must run AFTER this file (this file's broad authenticated
-- grants and anon admin_settings SELECT are narrowed there).
-- Re-running this file after Wave 0 requires re-running
-- wave0-security-lockdown.sql + verify-wave0-live.sql.
-- ============================================================
-- HOW TO APPLY (Kareem / parent, in the Supabase dashboard):
--   1. Open https://supabase.com/dashboard/project/lztlwvpkenouovafsvzq
--   2. Left menu -> SQL Editor -> New query
--   3. Paste this WHOLE file and click Run.
--   4. Re-run the VERIFICATION queries at the bottom in a second tab,
--      then press "إعادة الفحص" in Admin -> التكاملات (GET /api/health).
--
-- PREREQUISITES: supabase/schema.sql + supabase/admin-schema.sql
-- (they create the canonical tables). Canonical tables are:
--   admin_orders / tenant_stores / admin_customers / admin_settings /
--   user_profiles (created by this file) — plus website_orders as a
--   LEGACY-COMPAT member (see below). There is NO merchant_stores
--   table in this system and NO public storage bucket; receipts
--   live in the PRIVATE `receipts` + `order-receipts` buckets.
--
-- LEGACY COMPAT — website_orders: the original website-order table.
-- It is KEPT, probed by /api/health, and covered by the grants at
-- the bottom of this file because existing orders, the receipt
-- attach flow, and owner-read policies still reference it. Do NOT
-- drop or rename it; new admin/sync work targets admin_orders +
-- tenant_stores + user_profiles, and website_orders rows remain
-- readable for compatibility with orders placed before the
-- cloud-sync overhaul.
-- Every canonical-table statement below is existence-guarded, so this
-- file still runs (and creates user_profiles + the buckets) even if a
-- prerequisite was skipped — /api/health then shows exactly which
-- canonical table is still missing.
--
-- IDEMPOTENT: safe to re-run. CREATE TABLE/INDEX IF NOT EXISTS,
-- ADD COLUMN IF NOT EXISTS, DROP POLICY IF EXISTS + CREATE POLICY,
-- bucket upserts that ENFORCE public=false, realtime adds guarded by
-- pg_publication_tables. Re-running never overwrites admin edits.
--
-- WHAT THIS ADDS:
--   user_profiles (email PK, lower-cased) — Google identity, phone,
--     governorate, niche, favorites_slugs, studio_drafts_json,
--     last_active_template, purchased_templates (M5 jsonb array);
--     owner-scoped RLS + admin full access.
--   M3 SINGLE-ADMIN LOCK: every admin policy re-asserted below
--     names kelshafie8743@gmail.com ONLY (karimo07zsc@gmail.com
--     loses platform-admin RLS access; merchant owner policies are
--     untouched). NOTE: re-running the older schema.sql /
--     admin-schema.sql / merchant-os-schema.sql AFTER this file
--     would re-widen those policies — always run this file last.
--   M4: admin_settings key 'admin_credentials' holds the cloud
--     password hash {email,password_hash:'<saltHex>:<scryptHex>',
--     updated_at} written by /api/admin/change-password — no DDL
--     needed (key/value row), and it must NEVER be seeded by hand
--     with a plaintext password.
--   admin_orders / website_orders: resend_count, last_resent_at,
--     email_channel, rejection_reason (+ governorate on admin_orders).
--   tenant_stores: is_live, approved_at, rejection_reason, updated_at
--     (+ status->is_live sync trigger, re-asserted).
--   admin_settings: updated_by + cloud_sync_version marker row.
--     NOTE: the Resend API key is NEVER stored here — it stays in
--     Vercel server env (RESEND_API_KEY) only.
--   M7 support chat: support_conversations / support_messages +
--     PRIVATE support-attachments bucket (signed URLs only;
--     see supabase/support-chat-schema.sql).
--   Normalized (lower(btrim(...))) email/slug indexes, realtime
--     publication for the sync tables, private receipts enforced.
--   Table-privilege GRANTs re-asserted at the bottom (FIX3) +
--     NOTIFY pgrst reload, so a partially-applied prerequisite can
--     no longer leave PostgREST answering 42501 permission-denied
--     for tables that exist.
-- ============================================================

-- ---------- shared updated_at trigger ----------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================
-- user_profiles — one row per signed-in customer/merchant.
-- email is the PK and is ALWAYS stored lower-cased + trimmed
-- (trigger normalizes, CHECK rejects anything else).
-- studio_drafts_json is a JSON object keyed by template slug:
--   { "<template-slug>": { ...draft config... }, ... }
-- ============================================================
create table if not exists public.user_profiles (
  email text primary key
    check (email = lower(btrim(email)) and email like '%@%'),
  google_sub text,
  name text,
  avatar text,
  phone text,
  governorate text,
  niche text,
  favorites_slugs text[] not null default '{}',
  studio_drafts_json jsonb not null default '{}'::jsonb,
  last_active_template text,
  -- M5: [{orderCode,storeSlug,storeName,templateSlug,planId,
  -- status,purchasedAt}] appended on order submit + admin approve,
  -- deduped by orderCode (api/_lib/purchased-templates.ts).
  purchased_templates jsonb not null default '[]'::jsonb
    check (jsonb_typeof(purchased_templates) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- If the table pre-existed from an earlier draft, top up columns.
alter table public.user_profiles add column if not exists google_sub text;
alter table public.user_profiles add column if not exists name text;
alter table public.user_profiles add column if not exists avatar text;
alter table public.user_profiles add column if not exists phone text;
alter table public.user_profiles add column if not exists governorate text;
alter table public.user_profiles add column if not exists niche text;
alter table public.user_profiles
  add column if not exists favorites_slugs text[] not null default '{}';
alter table public.user_profiles
  add column if not exists studio_drafts_json jsonb not null default '{}'::jsonb;
alter table public.user_profiles add column if not exists last_active_template text;
-- M5 purchased templates (see create-table note above).
alter table public.user_profiles
  add column if not exists purchased_templates jsonb not null default '[]'::jsonb;
update public.user_profiles
   set purchased_templates = '[]'::jsonb
 where purchased_templates is null
    or jsonb_typeof(purchased_templates) <> 'array';
alter table public.user_profiles
  add column if not exists created_at timestamptz not null default now();
alter table public.user_profiles
  add column if not exists updated_at timestamptz not null default now();

create or replace function public.user_profiles_normalize_email()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.email := lower(btrim(new.email));
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists user_profiles_normalize_email on public.user_profiles;
create trigger user_profiles_normalize_email
  before insert or update on public.user_profiles
  for each row execute function public.user_profiles_normalize_email();

-- One Google account = one profile (NULL subs stay distinct).
create unique index if not exists user_profiles_google_sub_unique_idx
  on public.user_profiles (google_sub) where google_sub is not null;
create index if not exists user_profiles_favorites_gin_idx
  on public.user_profiles using gin (favorites_slugs);
create index if not exists user_profiles_niche_idx
  on public.user_profiles (niche);
create index if not exists user_profiles_purchased_templates_gin_idx
  on public.user_profiles using gin (purchased_templates);
create index if not exists user_profiles_updated_at_idx
  on public.user_profiles (updated_at desc);

-- ---------- user_profiles RLS: owner-scoped + admin ----------
alter table public.user_profiles enable row level security;

drop policy if exists "owner read own profile" on public.user_profiles;
create policy "owner read own profile" on public.user_profiles
  for select to authenticated
  using (email = lower(coalesce(auth.jwt() ->> 'email', '')));

drop policy if exists "owner insert own profile" on public.user_profiles;
create policy "owner insert own profile" on public.user_profiles
  for insert to authenticated
  with check (email = lower(coalesce(auth.jwt() ->> 'email', '')));

drop policy if exists "owner update own profile" on public.user_profiles;
create policy "owner update own profile" on public.user_profiles
  for update to authenticated
  using (email = lower(coalesce(auth.jwt() ->> 'email', '')))
  with check (email = lower(coalesce(auth.jwt() ->> 'email', '')));

-- No owner DELETE: a profile is removed by the admin / service role.
drop policy if exists "admin full access user_profiles" on public.user_profiles;
create policy "admin full access user_profiles" on public.user_profiles
  for all to authenticated
  using ((auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'));

revoke all on public.user_profiles from anon;
grant select, insert, update on public.user_profiles to authenticated;
grant all on public.user_profiles to service_role;

-- ============================================================
-- Canonical-table top-ups (existence-guarded per table).
-- ============================================================

-- ---------- admin_orders: resend + email bookkeeping ----------
do $$
begin
  if to_regclass('public.admin_orders') is not null then
    execute $sql$
      alter table public.admin_orders
        add column if not exists resend_count integer not null default 0;
      alter table public.admin_orders
        add column if not exists last_resent_at timestamptz;
      alter table public.admin_orders
        add column if not exists email_channel text
        check (email_channel in ('resend', 'emailjs', 'resend+emailjs', 'none'));
      alter table public.admin_orders
        add column if not exists email_notified boolean not null default false;
      alter table public.admin_orders
        add column if not exists rejection_reason text;
      alter table public.admin_orders
        add column if not exists governorate text;
      update public.admin_orders set resend_count = 0 where resend_count is null;
      alter table public.admin_orders enable row level security;
    $sql$;
  end if;
end $$;

-- ---------- website_orders: same resend bookkeeping on the truth ----------
do $$
begin
  if to_regclass('public.website_orders') is not null then
    execute $sql$
      alter table public.website_orders
        add column if not exists resend_count integer not null default 0;
      alter table public.website_orders
        add column if not exists last_resent_at timestamptz;
      alter table public.website_orders
        add column if not exists rejection_reason text;
      alter table public.website_orders
        add column if not exists store_config jsonb;
      update public.website_orders set resend_count = 0 where resend_count is null;
      alter table public.website_orders enable row level security;
    $sql$;
  end if;
end $$;

-- ---------- tenant_stores: live flag + approval + updated_at ----------
do $$
begin
  if to_regclass('public.tenant_stores') is not null then
    execute $sql$
      alter table public.tenant_stores
        add column if not exists is_live boolean not null default false;
      alter table public.tenant_stores
        add column if not exists approved_at timestamptz;
      alter table public.tenant_stores
        add column if not exists rejection_reason text;
      alter table public.tenant_stores
        add column if not exists updated_at timestamptz not null default now();
      update public.tenant_stores
         set is_live = (status = 'active')
       where is_live is distinct from (status = 'active');
      alter table public.tenant_stores enable row level security;
    $sql$;

    -- status is the source of truth; is_live always mirrors it, even
    -- when the client approval flow only writes status='active'.
    execute $sql$
      create or replace function public.tenant_stores_sync_live()
      returns trigger
      language plpgsql
      set search_path = public
      as $fn$
      begin
        new.is_live := (new.status = 'active');
        if new.status = 'active' and new.approved_at is null then
          new.approved_at := now();
        end if;
        new.updated_at := now();
        return new;
      end;
      $fn$;
      drop trigger if exists tenant_stores_sync_live on public.tenant_stores;
      create trigger tenant_stores_sync_live
        before insert or update on public.tenant_stores
        for each row execute function public.tenant_stores_sync_live();
    $sql$;
  end if;
end $$;

-- ---------- admin_settings: audit column + version marker ----------
-- Settings stay key/value rows (notification_email,
-- auto_notify_admin_email, ...). Secrets (Resend key, service-role
-- key) NEVER go in this table — Vercel server env only. ONE
-- exception by design (M4): key 'admin_credentials' holds the
-- scrypt password HASH (never plaintext) — the login single
-- source, written/read only by the service-role API.
do $$
begin
  if to_regclass('public.admin_settings') is not null then
    execute $sql$
      alter table public.admin_settings
        add column if not exists updated_by text;
      alter table public.admin_settings enable row level security;
      insert into public.admin_settings (key, value)
      values ('cloud_sync_version', '"2026-12-13-master"'::jsonb)
      on conflict (key) do update
        set value = excluded.value, updated_at = now();
    $sql$;
  end if;
end $$;

do $$
begin
  if to_regclass('public.admin_customers') is not null then
    execute 'alter table public.admin_customers enable row level security';
  end if;
end $$;

-- ============================================================
-- Normalized indexes: every email/slug lookup in the sync layer is
-- lower(btrim(...)), so index exactly that expression.
-- ============================================================
do $$
begin
  if to_regclass('public.admin_orders') is not null then
    execute $sql$
      create index if not exists admin_orders_customer_email_norm_idx
        on public.admin_orders (lower(btrim(customer_email)));
      create index if not exists admin_orders_store_slug_norm_idx
        on public.admin_orders (lower(btrim(store_slug)));
      create index if not exists admin_orders_status_created_idx
        on public.admin_orders (status, created_at desc);
      create index if not exists admin_orders_last_resent_at_idx
        on public.admin_orders (last_resent_at desc);
    $sql$;
  end if;

  if to_regclass('public.website_orders') is not null then
    execute $sql$
      create unique index if not exists website_orders_display_id_unique_idx
        on public.website_orders (display_id);
      create index if not exists website_orders_customer_email_norm_idx
        on public.website_orders (lower(btrim(customer_email)));
      create index if not exists website_orders_subdomain_norm_idx
        on public.website_orders (lower(btrim(subdomain)));
      create index if not exists website_orders_status_created_idx
        on public.website_orders (status, created_at desc);
    $sql$;
  end if;

  if to_regclass('public.tenant_stores') is not null then
    execute $sql$
      create index if not exists tenant_stores_owner_email_norm_idx
        on public.tenant_stores (lower(btrim(owner_email)));
      create index if not exists tenant_stores_subdomain_norm_idx
        on public.tenant_stores (lower(btrim(subdomain)));
      create index if not exists tenant_stores_status_live_idx
        on public.tenant_stores (status, is_live);
    $sql$;
  end if;

  if to_regclass('public.admin_customers') is not null then
    -- Non-unique on purpose: legacy rows may differ only by email
    -- case; a unique normalized index would fail the whole run.
    -- Dedupe first, then tighten if ever needed.
    execute $sql$
      create index if not exists admin_customers_email_norm_idx
        on public.admin_customers (lower(btrim(email)));
      create index if not exists admin_customers_phone_idx
        on public.admin_customers (phone_whatsapp);
    $sql$;
  end if;
end $$;

-- ============================================================
-- Owner-scoped read policies (re-asserted; admin policies and the
-- public intake policies stay owned by schema.sql/admin-schema.sql).
-- A signed-in customer/merchant reads ONLY rows whose email is theirs.
-- ============================================================
do $$
begin
  if to_regclass('public.admin_orders') is not null then
    execute $sql$
      drop policy if exists "owner read own admin_orders" on public.admin_orders;
      create policy "owner read own admin_orders" on public.admin_orders
        for select to authenticated
        using (lower(btrim(customer_email)) = lower(coalesce(auth.jwt() ->> 'email', '')));
    $sql$;
  end if;

  if to_regclass('public.website_orders') is not null then
    execute $sql$
      drop policy if exists "owner read own website_orders" on public.website_orders;
      create policy "owner read own website_orders" on public.website_orders
        for select to authenticated
        using (lower(btrim(customer_email)) = lower(coalesce(auth.jwt() ->> 'email', '')));
    $sql$;
  end if;

  if to_regclass('public.tenant_stores') is not null then
    execute $sql$
      drop policy if exists "owner read own tenant_stores" on public.tenant_stores;
      create policy "owner read own tenant_stores" on public.tenant_stores
        for select to authenticated
        using (lower(btrim(owner_email)) = lower(coalesce(auth.jwt() ->> 'email', '')));
    $sql$;
  end if;
end $$;

-- ============================================================
-- Realtime: publish the sync tables (idempotent). REPLICA IDENTITY
-- FULL so UPDATE/DELETE payloads carry the old row; RLS still gates
-- what each subscriber actually receives.
-- ============================================================
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array[
      'user_profiles', 'admin_orders', 'website_orders',
      'tenant_stores', 'admin_customers', 'admin_settings'
    ]
    loop
      if to_regclass('public.' || t) is not null then
        execute format('alter table public.%I replica identity full', t);
        if not exists (
          select 1 from pg_publication_tables
           where pubname = 'supabase_realtime'
             and schemaname = 'public'
             and tablename = t
        ) then
          execute format('alter publication supabase_realtime add table public.%I', t);
        end if;
      end if;
    end loop;
  end if;
end $$;

-- ============================================================
-- Receipt buckets: PRIVATE, enforced. on conflict ... do update
-- flips an accidentally-public bucket back to private. NEVER set
-- public=true on either bucket; there is no public bucket at all.
-- Reads/updates/deletes are admin-email only; the server uploads and
-- downloads with the service-role key (bypasses RLS) and the admin
-- email carries the receipt as a CID attachment. The upload-only
-- INSERT policies on `receipts` are the existing client
-- receipt-attach flow — INSERT grants no read access to anyone.
-- ============================================================
insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do update set public = false;
insert into storage.buckets (id, name, public)
values ('order-receipts', 'order-receipts', false)
on conflict (id) do update set public = false;

-- order-receipts: admin-email only for every operation, no anon.
drop policy if exists "admin can read order receipts" on storage.objects;
create policy "admin can read order receipts"
  on storage.objects for select to authenticated
  using (bucket_id = 'order-receipts'
         and (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'));
drop policy if exists "admin can write order receipts" on storage.objects;
create policy "admin can write order receipts"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'order-receipts'
              and (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'));
drop policy if exists "admin can update order receipts" on storage.objects;
create policy "admin can update order receipts"
  on storage.objects for update to authenticated
  using (bucket_id = 'order-receipts'
         and (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'))
  with check (bucket_id = 'order-receipts'
              and (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'));
drop policy if exists "admin can delete order receipts" on storage.objects;
create policy "admin can delete order receipts"
  on storage.objects for delete to authenticated
  using (bucket_id = 'order-receipts'
         and (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'));

-- receipts (legacy client attach): admin read/update/delete,
-- upload-only insert for anon/authenticated, broad updates dropped.
drop policy if exists "admin can read receipts" on storage.objects;
create policy "admin can read receipts"
  on storage.objects for select to authenticated
  using (bucket_id = 'receipts'
         and (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'));
drop policy if exists "admin can update receipts" on storage.objects;
create policy "admin can update receipts"
  on storage.objects for update to authenticated
  using (bucket_id = 'receipts'
         and (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'))
  with check (bucket_id = 'receipts'
              and (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'));
drop policy if exists "admin can delete receipts" on storage.objects;
create policy "admin can delete receipts"
  on storage.objects for delete to authenticated
  using (bucket_id = 'receipts'
         and (auth.jwt() ->> 'email') in ('kelshafie8743@gmail.com'));
drop policy if exists "anon can upload receipts" on storage.objects;
create policy "anon can upload receipts"
  on storage.objects for insert to anon
  with check (bucket_id = 'receipts');
drop policy if exists "authenticated can upload receipts" on storage.objects;
create policy "authenticated can upload receipts"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts');
drop policy if exists "anon can update receipts" on storage.objects;
drop policy if exists "authenticated can update receipts" on storage.objects;


-- ============================================================
-- M3 SINGLE-ADMIN LOCK (2026-12-13): re-assert every known admin
-- policy with kelshafie8743@gmail.com ONLY. Owner/merchant
-- policies keep their owner_email arm untouched; only the admin
-- arm narrows. Existence-guarded per table; idempotent.
-- ============================================================
do $$
declare t text;
begin
  foreach t in array array[
    'admin_orders','admin_customers','admin_pricing_plans',
    'admin_promo_codes','admin_template_overrides','admin_backups',
    'admin_audit_logs','admin_settings','admin_custom_quotes',
    'website_orders','tenant_stores','tenant_orders','user_profiles'
  ]
  loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I enable row level security', t);
      execute format('drop policy if exists %I on public.%I',
                     'admin full access ' || t, t);
      execute format($f$
        create policy %I on public.%I
          for all to authenticated
          using ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
          with check ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
      $f$, 'admin full access ' || t, t);
    end if;
  end loop;

  -- user_state admin read (cloud-sync-m4-m5-migration.sql).
  if to_regclass('public.user_state') is not null then
    execute 'drop policy if exists "admin reads user_state" on public.user_state';
    execute $f$
      create policy "admin reads user_state" on public.user_state
        for select to authenticated
        using ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
    $f$;
  end if;

  -- Owner-or-admin arms (schema.sql): owner arm unchanged.
  if to_regclass('public.tenant_orders') is not null
     and to_regclass('public.tenant_stores') is not null then
    execute 'drop policy if exists "owner or admin can read tenant orders" on public.tenant_orders';
    execute $f$
      create policy "owner or admin can read tenant orders"
        on public.tenant_orders for select to authenticated using (
          exists (select 1 from public.tenant_stores s
                  where s.subdomain = tenant_orders.tenant_subdomain
                    and (s.owner_email = (auth.jwt() ->> 'email')
                         or (auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')))
    $f$;
    execute 'drop policy if exists "owner or admin can update tenant order status" on public.tenant_orders';
    execute $f$
      create policy "owner or admin can update tenant order status"
        on public.tenant_orders for update to authenticated
        using (exists (select 1 from public.tenant_stores s
                  where s.subdomain = tenant_orders.tenant_subdomain
                    and (s.owner_email = (auth.jwt() ->> 'email')
                         or (auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')))
        with check (exists (select 1 from public.tenant_stores s
                  where s.subdomain = tenant_orders.tenant_subdomain
                    and (s.owner_email = (auth.jwt() ->> 'email')
                         or (auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')))
    $f$;
    execute 'drop policy if exists "owner or admin can read tenant stores" on public.tenant_stores';
    execute $f$
      create policy "owner or admin can read tenant stores"
        on public.tenant_stores for select to authenticated using (
          owner_email = (auth.jwt() ->> 'email')
          or (auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
    $f$;
    execute 'drop policy if exists "owner or admin can update tenant stores" on public.tenant_stores';
    execute $f$
      create policy "owner or admin can update tenant stores"
        on public.tenant_stores for update to authenticated
        using (owner_email = (auth.jwt() ->> 'email')
               or (auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
        with check (owner_email = (auth.jwt() ->> 'email')
               or (auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
    $f$;
    execute 'drop policy if exists "owner or admin can insert tenant stores" on public.tenant_stores';
    execute $f$
      create policy "owner or admin can insert tenant stores"
        on public.tenant_stores for insert to authenticated
        with check (owner_email = (auth.jwt() ->> 'email')
               or (auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
    $f$;
  end if;

  -- Merchant-OS owner-or-admin (merchant-os-schema.sql), if present.
  foreach t in array array[
    'store_categories','store_products','store_orders',
    'inventory_logs','store_expenses'
  ]
  loop
    if to_regclass('public.' || t) is not null
       and to_regclass('public.tenant_stores') is not null then
      execute format('drop policy if exists "owner or admin merchant os" on public.%I', t);
      execute format($f$
        create policy "owner or admin merchant os" on public.%I
          for all to authenticated
          using (exists (select 1 from public.tenant_stores s
                    where s.subdomain = %I.store_subdomain
                      and (s.owner_email = (auth.jwt() ->> 'email')
                           or (auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')))
          with check (exists (select 1 from public.tenant_stores s
                    where s.subdomain = %I.store_subdomain
                      and (s.owner_email = (auth.jwt() ->> 'email')
                           or (auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')))
      $f$, t, t, t);
    end if;
  end loop;
end $$;

-- ============================================================
-- VERIFICATION (run separately in the SQL Editor after applying):
--
-- -- (a) user_profiles shape.
-- select column_name, data_type from information_schema.columns
--  where table_schema = 'public' and table_name = 'user_profiles'
--  order by ordinal_position;
-- -- EXPECTED: email, google_sub, name, avatar, phone, governorate,
-- -- niche, favorites_slugs (ARRAY), studio_drafts_json (jsonb),
-- -- last_active_template, purchased_templates (jsonb, default []),
-- -- created_at, updated_at.
-- --
-- -- (a2) M3 lock: NO policy may name karimo07zsc as admin.
-- select schemaname, tablename, policyname from pg_policies
--  where coalesce(qual,'') || coalesce(with_check,'')
--        like '%karimo07zsc%';
-- -- EXPECTED: 0 rows. (Owner policies match by owner_email value,
-- -- never by that literal.)
--
-- -- (b) Resend / sync columns landed.
-- select table_name, column_name from information_schema.columns
--  where table_schema = 'public'
--    and ((table_name = 'admin_orders'
--          and column_name in ('resend_count', 'last_resent_at',
--                              'email_channel', 'rejection_reason', 'governorate'))
--      or (table_name = 'website_orders'
--          and column_name in ('resend_count', 'last_resent_at', 'rejection_reason'))
--      or (table_name = 'tenant_stores'
--          and column_name in ('is_live', 'approved_at', 'rejection_reason', 'updated_at'))
--      or (table_name = 'admin_settings' and column_name = 'updated_by'))
--  order by table_name, column_name;
-- -- EXPECTED: 13 rows.
--
-- -- (c) BOTH receipt buckets are private. MUST be public=false.
-- select id, public from storage.buckets
--  where id in ('receipts', 'order-receipts') order by id;
-- -- EXPECTED: 2 rows, public = false for both.
--
-- -- (d) Owner-scoped policies exist; no anon policy on user_profiles.
-- select tablename, policyname, cmd, roles from pg_policies
--  where schemaname = 'public'
--    and (tablename = 'user_profiles' or policyname like 'owner read own%')
--  order by tablename, policyname;
-- -- EXPECTED: user_profiles owner read/insert/update + admin full
-- -- access (roles={authenticated}); owner-read rows for admin_orders,
-- -- website_orders, tenant_stores. No anon rows.
--
-- -- (e) Realtime publication carries the sync tables.
-- select tablename from pg_publication_tables
--  where pubname = 'supabase_realtime' and schemaname = 'public'
--    and tablename in ('user_profiles', 'admin_orders', 'website_orders',
--                      'tenant_stores', 'admin_customers', 'admin_settings')
--  order by tablename;
-- -- EXPECTED: 6 rows.
--
-- -- (f) Normalized indexes landed.
-- select indexname from pg_indexes
--  where schemaname = 'public' and indexname like '%\_norm\_idx'
--  order by indexname;
-- -- EXPECTED: admin_customers_email_norm_idx,
-- -- admin_orders_customer_email_norm_idx,
-- -- admin_orders_store_slug_norm_idx,
-- -- tenant_stores_owner_email_norm_idx,
-- -- tenant_stores_subdomain_norm_idx,
-- -- website_orders_customer_email_norm_idx,
-- -- website_orders_subdomain_norm_idx.
-- ============================================================


-- ============================================================
-- M7 mascot support chat (2026-12-13) — merged from
-- supabase/support-chat-schema.sql (keep the two in sync).
-- support_conversations + support_messages + PRIVATE
-- support-attachments bucket (signed URLs only, never public).
-- RLS: support admin kelshafie8743@gmail.com only; guests have
-- NO direct table access (anon revoked) — /api/support/* scopes
-- by visitor_id / verified email with the service-role key.
-- ============================================================
-- pgcrypto for gen_random_uuid() (already present on Supabase,
-- asserted so this file also runs on a bare Postgres).
create extension if not exists pgcrypto;

-- ---------- shared updated_at trigger (same as master file) ----------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================
-- support_conversations
-- ============================================================
create table if not exists public.support_conversations (
  id uuid primary key default gen_random_uuid(),
  visitor_id text not null check (char_length(visitor_id) between 8 and 80),
  customer_name text,
  customer_email text
    check (customer_email is null or customer_email = lower(btrim(customer_email))),
  customer_phone text,
  customer_avatar_url text,
  google_sub text,
  identity_source text not null default 'guest'
    check (identity_source in ('guest', 'google')),
  status text not null default 'open'
    check (status in ('open', 'pending', 'closed')),
  unread_for_admin integer not null default 0 check (unread_for_admin >= 0),
  unread_for_customer integer not null default 0 check (unread_for_customer >= 0),
  last_message_at timestamptz,
  last_message_preview text,
  last_sender_type text check (last_sender_type in ('customer', 'admin', 'system')),
  page_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Top up columns if the table pre-existed from an earlier draft.
alter table public.support_conversations
  add column if not exists customer_name text;
alter table public.support_conversations
  add column if not exists customer_email text;
alter table public.support_conversations
  add column if not exists customer_phone text;
alter table public.support_conversations
  add column if not exists customer_avatar_url text;
update public.support_conversations c set customer_avatar_url = u.avatar
from public.user_profiles u
where c.customer_avatar_url is null and u.avatar is not null
  and lower(c.customer_email) = u.email;
alter table public.support_conversations
  add column if not exists google_sub text;
alter table public.support_conversations
  add column if not exists identity_source text not null default 'guest';
alter table public.support_conversations
  add column if not exists status text not null default 'open';
alter table public.support_conversations
  add column if not exists unread_for_admin integer not null default 0;
alter table public.support_conversations
  add column if not exists unread_for_customer integer not null default 0;
alter table public.support_conversations
  add column if not exists last_message_at timestamptz;
alter table public.support_conversations
  add column if not exists last_message_preview text;
alter table public.support_conversations
  add column if not exists last_sender_type text;
alter table public.support_conversations
  add column if not exists page_url text;
alter table public.support_conversations
  add column if not exists created_at timestamptz not null default now();
alter table public.support_conversations
  add column if not exists updated_at timestamptz not null default now();

create index if not exists support_conversations_visitor_idx
  on public.support_conversations (visitor_id, last_message_at desc);
create index if not exists support_conversations_status_idx
  on public.support_conversations (status, last_message_at desc);
create index if not exists support_conversations_email_idx
  on public.support_conversations (lower(btrim(customer_email)))
  where customer_email is not null;
create index if not exists support_conversations_unread_idx
  on public.support_conversations (unread_for_admin)
  where unread_for_admin > 0;

drop trigger if exists support_conversations_set_updated_at
  on public.support_conversations;
create trigger support_conversations_set_updated_at
  before insert or update on public.support_conversations
  for each row execute function public.set_updated_at();

-- ============================================================
-- support_messages
-- ============================================================
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null
    references public.support_conversations (id) on delete cascade,
  sender_type text not null check (sender_type in ('customer', 'admin', 'system')),
  sender_email text,
  body text not null default '' check (char_length(body) <= 4000),
  attachments jsonb not null default '[]'::jsonb
    check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 4),
  is_read_by_admin boolean not null default false,
  is_read_by_customer boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.support_messages
  add column if not exists sender_email text;
alter table public.support_messages
  add column if not exists body text not null default '';
alter table public.support_messages
  add column if not exists attachments jsonb not null default '[]'::jsonb;
alter table public.support_messages
  add column if not exists is_read_by_admin boolean not null default false;
alter table public.support_messages
  add column if not exists is_read_by_customer boolean not null default false;
alter table public.support_messages
  add column if not exists created_at timestamptz not null default now();

create index if not exists support_messages_conversation_idx
  on public.support_messages (conversation_id, created_at asc);

-- ============================================================
-- RLS: support admin (kelshafie8743@gmail.com) only.
-- Guests/customers have NO direct table access at all — the
-- /api/support/* endpoints scope by visitor_id / verified email
-- and write with the service-role key. Do NOT add an anon policy:
-- it would expose every visitor's thread via PostgREST/Realtime.
-- ============================================================
alter table public.support_conversations enable row level security;
alter table public.support_messages enable row level security;

drop policy if exists "support admin full access conversations"
  on public.support_conversations;
create policy "support admin full access conversations"
  on public.support_conversations
  for all to authenticated
  using ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com');

drop policy if exists "support admin full access messages"
  on public.support_messages;
create policy "support admin full access messages"
  on public.support_messages
  for all to authenticated
  using ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com');

-- Table privileges: RLS filters rows only for roles that hold the
-- privilege. anon is revoked outright; authenticated holds the
-- privilege but the policy above limits it to the support admin
-- (this is also what admin Realtime needs).
revoke all on public.support_conversations from anon;
revoke all on public.support_messages from anon;
grant select, insert, update, delete
  on public.support_conversations to authenticated;
grant select, insert, update, delete
  on public.support_messages to authenticated;
grant all on public.support_conversations to postgres, service_role;
grant all on public.support_messages to postgres, service_role;

-- ============================================================
-- support-attachments bucket: PRIVATE, enforced.
-- on conflict ... do update flips an accidentally-public bucket
-- back to private and re-asserts the 10MB limit + mime allowlist
-- (images + pdf/doc/docx/xls/xlsx/txt/zip — same list the API
-- validates in api/_lib/support.ts). Downloads happen only via
-- short-lived signed URLs minted by the API; uploads only via
-- signed upload URLs. The storage policies below are admin-only
-- defence in depth (signed URLs bypass RLS by design, which is
-- exactly why the API checks ownership before minting one).
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'support-attachments', 'support-attachments', false, 10485760,
  array[
    'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    'application/zip', 'application/x-zip-compressed'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "support admin can read attachments" on storage.objects;
create policy "support admin can read attachments"
  on storage.objects for select to authenticated
  using (bucket_id = 'support-attachments'
         and (auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com');
drop policy if exists "support admin can write attachments" on storage.objects;
create policy "support admin can write attachments"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'support-attachments'
              and (auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com');
drop policy if exists "support admin can update attachments" on storage.objects;
create policy "support admin can update attachments"
  on storage.objects for update to authenticated
  using (bucket_id = 'support-attachments'
         and (auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
  with check (bucket_id = 'support-attachments'
              and (auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com');
drop policy if exists "support admin can delete attachments" on storage.objects;
create policy "support admin can delete attachments"
  on storage.objects for delete to authenticated
  using (bucket_id = 'support-attachments'
         and (auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com');

-- ============================================================
-- Realtime: publish both tables (idempotent). REPLICA IDENTITY
-- FULL so UPDATE payloads carry the old row; RLS still gates
-- delivery — in practice only the support admin's authenticated
-- session receives events, guests poll /api/support/messages.
-- ============================================================
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['support_conversations', 'support_messages']
    loop
      if to_regclass('public.' || t) is not null then
        execute format('alter table public.%I replica identity full', t);
        if not exists (
          select 1 from pg_publication_tables
           where pubname = 'supabase_realtime'
             and schemaname = 'public'
             and tablename = t
        ) then
          execute format('alter publication supabase_realtime add table public.%I', t);
        end if;
      end if;
    end loop;
  end if;
end $$;

-- Make PostgREST pick up the new tables/privileges immediately.
notify pgrst, 'reload schema';

-- ============================================================
-- GRANTS (FIX3, 2026-12-13) — table privileges re-asserted.
--
-- Why: RLS policies only filter rows for roles that already hold
-- the table privilege. If schema.sql / admin-schema.sql were only
-- partially applied, PostgREST answers 42501 "permission denied
-- for table ..." even though the table and its policies exist —
-- which reads exactly like a missing table in diagnostics. These
-- grants make this file self-sufficient; they do NOT bypass RLS
-- (anon/authenticated still see only rows their policies allow;
-- service_role bypasses RLS by design, postgres is the owner).
--
-- Canonical tables covered: admin_orders, tenant_stores,
-- admin_customers, admin_settings, user_profiles — and
-- website_orders, the legacy-compat table (kept for existing
-- orders + receipt attach + owner-read; never drop/rename it).
-- Per-table grants are existence-guarded like the rest of this
-- file, so a skipped prerequisite still cannot fail the whole
-- run; the ALL TABLES / ALL SEQUENCES grants cover every table
-- that does exist, canonical or legacy.
-- ============================================================

-- Schema access for every API role.
grant usage on schema public to postgres, service_role, anon, authenticated;

-- Full access for the owner + the server service role, on all
-- current tables and sequences (identity/serial columns included).
grant all on all tables in schema public to postgres, service_role;
grant all on all sequences in schema public to postgres, service_role;

-- Signed-in owner flows: profile sync, own orders, own stores.
-- RLS owner/admin policies above and in the prerequisite files
-- decide WHICH rows; these grants only allow touching the table.
do $$
begin
  if to_regclass('public.user_profiles') is not null then
    execute 'grant select, insert, update on public.user_profiles to authenticated';
  end if;
  if to_regclass('public.admin_orders') is not null then
    execute 'grant select, insert, update on public.admin_orders to authenticated';
  end if;
  if to_regclass('public.tenant_stores') is not null then
    execute 'grant select, insert, update on public.tenant_stores to authenticated';
  end if;
  -- Settings reads must not 42501 for anon/authenticated probes;
  -- the admin-only RLS policy on admin_settings still decides
  -- which rows (if any) a non-admin session can actually see.
  if to_regclass('public.admin_settings') is not null then
    execute 'grant select on public.admin_settings to anon, authenticated';
  end if;
end $$;

-- Make PostgREST pick up the new privileges / schema immediately
-- instead of waiting for its cache to expire.
notify pgrst, 'reload schema';

-- ============================================================
-- GRANT VERIFICATION (run separately after applying):
--
-- -- (g) Table privileges landed for the canonical + legacy tables.
-- select table_name, grantee, privilege_type
--   from information_schema.role_table_grants
--  where table_schema = 'public'
--    and ((table_name in ('user_profiles', 'admin_orders', 'tenant_stores')
--          and grantee = 'authenticated'
--          and privilege_type in ('SELECT', 'INSERT', 'UPDATE'))
--      or (table_name = 'admin_settings'
--          and grantee in ('anon', 'authenticated')
--          and privilege_type = 'SELECT')
--      or (grantee in ('postgres', 'service_role')
--          and privilege_type = 'SELECT'))
--  order by table_name, grantee, privilege_type;
-- -- EXPECTED: authenticated SELECT/INSERT/UPDATE on user_profiles,
-- -- admin_orders, tenant_stores; anon+authenticated SELECT on
-- -- admin_settings; postgres+service_role rows for every public
-- -- table incl. legacy website_orders.
-- ============================================================

-- Backfill avatars from user_state.profile.picture (where the
-- Google picture actually lands at sign-in sync).
update public.support_conversations c
set customer_avatar_url = u.profile->>'picture'
from public.user_state u
where c.customer_avatar_url is null
  and lower(c.customer_email) = lower(u.email)
  and u.profile->>'picture' like 'https://%';
update public.user_profiles p
set avatar = u.profile->>'picture'
from public.user_state u
where p.avatar is null and lower(p.email) = lower(u.email)
  and u.profile->>'picture' like 'https://%';
