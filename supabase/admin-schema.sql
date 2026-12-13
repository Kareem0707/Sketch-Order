-- Sketch Order — Admin OS Stage A schema (2026-12-13)
-- ============================================================
-- HOW TO APPLY (Kareem / parent, in the Supabase dashboard):
--   1. Open https://supabase.com/dashboard/project/lztlwvpkenouovafsvzq
--   2. Left menu -> SQL Editor -> New query
--   3. Paste this WHOLE file and click Run.
--   4. Re-run the VERIFICATION queries at the bottom in a second tab.
--
-- IDEMPOTENT: safe to re-run. Tables are CREATE TABLE IF NOT EXISTS,
-- policies are DROP POLICY IF EXISTS + CREATE POLICY, indexes are
-- CREATE INDEX IF NOT EXISTS, grants/revokes repeat harmlessly, and
-- the pricing seed is ON CONFLICT DO NOTHING (re-running never
-- overwrites prices/features the admin edited in the panel).
--
-- This file ADDS admin_* tables, plus (M8) three nullable promo
-- columns on website_orders (promo_code / original_amount /
-- discount_pct — amount stays the discounted total actually paid)
-- and the two promo RPCs. It does NOT touch tenant_stores /
-- tenant_orders, any existing policy, or any existing flow (see
-- supabase/schema.sql for those). The checkout insert retries
-- without the promo columns until this file is (re-)run.
--
-- ACCESS MODEL (same pattern as schema.sql STRICT MERCHANT AUTH):
--   - Admin = JWT email in ('karimo07zsc@gmail.com',
--     'kelshafie8743@gmail.com') -> full access to every admin_* table.
--     (auth.jwt() ->> 'email') comes from the Supabase session; no
--     client-side check is trusted for the data.
--   - Public (anon + authenticated non-admin) can ONLY:
--       * SELECT active admin_pricing_plans        (pricing section)
--       * SELECT admin_template_overrides          (gallery order/hide;
--         hidden rows MUST be readable or the public site cannot know
--         to exclude them — M6 fix, layout_config is catalog copy only)
--       * SELECT active, unexpired admin_promo_codes (checkout check)
--       * INSERT admin_orders with status='pending' (order submit)
--       * INSERT admin_custom_quotes with status='pending' (M4 quote
--         request from the custom pricing card; reads stay admin-only)
--   - Everything else (customers, backups, audit logs, settings, and
--     all writes) is admin-email only.
--   NOTE on promo codes: public SELECT means anyone can list active
--   codes, not just validate one. M8 adds SECURITY DEFINER RPCs
--   (validate_promo_code / redeem_promo_code, below): validation
--   distinguishes inactive/expired/exhausted (the public SELECT
--   policy hides those rows), and redeem increments used_count
--   atomically — anon has no UPDATE grant on the table. Checkout
--   prefers the RPCs and falls back to SELECT + local mirror until
--   this file is (re-)run.
--
-- TEMPLATE NAMES: admin_template_overrides deliberately has NO
-- custom_name_ar column — template display names stay English one-word
-- everywhere (Kareem, 2026-12-12). Overrides control order/visibility/
-- featured/niche/layout only.
-- ============================================================

-- ---------- updated_at trigger ----------
create or replace function public.admin_set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------- admin_orders ----------
-- Admin-side mirror of website orders (synced from website_orders by
-- order_code = website_orders.display_id) plus admin-only fields
-- (discount, notes, email_notified, archived). website_orders stays
-- the intake table; this is the admin working copy.
create table if not exists public.admin_orders (
  id uuid primary key default gen_random_uuid(),
  order_code text unique,
  customer_name text,
  customer_email text,
  customer_phone text,
  store_name text,
  store_slug text,
  -- economy | pro | custom_3d (admin_pricing_plans.id). Free text, no
  -- FK: a mirrored order must never fail because a plan row was renamed.
  plan_id text,
  template_slug text,
  amount_egp numeric,
  original_amount_egp numeric,
  discount_pct numeric,
  payment_method text check (payment_method in ('vodafone_cash', 'instapay', 'other')),
  -- Receipt storage path (receipts bucket) or URL, as recorded.
  receipt_url text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'archived')),
  admin_notes text,
  email_notified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists admin_orders_status_idx on public.admin_orders (status);
create index if not exists admin_orders_created_at_idx on public.admin_orders (created_at desc);
create index if not exists admin_orders_customer_email_idx on public.admin_orders (customer_email);
create index if not exists admin_orders_store_slug_idx on public.admin_orders (store_slug);

-- ---------- admin_customers ----------
-- Rebuilt/merged from orders by the sync engine (dedupe by email,
-- then phone). email is unique but nullable: phone-only customers
-- exist (Postgres treats NULL emails as distinct).
create table if not exists public.admin_customers (
  id uuid primary key default gen_random_uuid(),
  full_name text,
  email text unique,
  phone_whatsapp text,
  city text,
  status text not null default 'active'
    check (status in ('active', 'vip', 'suspended')),
  total_spent_egp numeric not null default 0,
  orders_count integer not null default 0,
  stores_slugs text[] not null default '{}',
  tags text[] not null default '{}',
  notes text,
  first_order_at timestamptz,
  last_order_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists admin_customers_phone_idx on public.admin_customers (phone_whatsapp);
create index if not exists admin_customers_status_idx on public.admin_customers (status);

-- ---------- admin_pricing_plans ----------
-- The three sellable plans, editable from the admin panel. Seeded
-- below from the live pricing (PricingPackages.tsx + ar locale):
-- economy 1250 EGP, pro 2400 EGP, custom_3d = custom price.
-- compare_at_price_egp stays NULL: no "before" price is invented.
create table if not exists public.admin_pricing_plans (
  id text primary key check (id in ('economy', 'pro', 'custom_3d')),
  name_ar text not null,
  name_en text not null,
  subtitle_ar text,
  badge_ar text,
  current_price_egp numeric,
  compare_at_price_egp numeric,
  discount_pct numeric,
  show_discount_badge boolean not null default false,
  is_custom_price boolean not null default false,
  custom_price_label_ar text,
  shimmer_enabled boolean not null default false,
  cta_text_ar text,
  features_json jsonb not null default '[]'::jsonb,
  highlight_pills_json jsonb not null default '[]'::jsonb,
  note_ar text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Seed (ON CONFLICT DO NOTHING: re-running never clobbers admin edits).
insert into public.admin_pricing_plans (
  id, name_ar, name_en, subtitle_ar, badge_ar,
  current_price_egp, compare_at_price_egp, discount_pct,
  show_discount_badge, is_custom_price, custom_price_label_ar,
  shimmer_enabled, cta_text_ar, features_json, highlight_pills_json,
  note_ar, sort_order, is_active
) values
(
  'economy',
  'الباقة الاقتصادية',
  'Economy Store',
  'مناسبة للمشاريع الناشئة والبدايات البسيطة اللي محتاجة متجر سريع ومنظم لاستقبال الأوردرات بدون تعقيد.',
  null,
  1250, null, null,
  false, false, null,
  false,
  'اختر هذه الباقة واستلم في أقل من 15 دقيقة',
  '["استقبال وتنظيم الأوردرات أوتوماتيك على الواتساب","قاعدة بيانات سريعة (DataBase) لحفظ بيانات الزباين والطلبات","لوحة تحكم سهلة لإضافة وتعديل المنتجات والأسعار","إمكانية إضافة حتى 4 أقسام/تصنيفات فقط","لينك خاص بمتجرك مجاناً","الدفع مرة واحدة فقط والضمان مدى الحياة","تسليم وتفعيل المتجر في أقل من 15 دقيقة"]'::jsonb,
  '["داتابيز للطلبات","لوحة تحكم"]'::jsonb,
  'حد أقصى 4 أقسام داخل المتجر',
  1, true
),
(
  'pro',
  'باقة المحترفين والنمو',
  'Growth & Analytics Pro',
  'الحل الشامل لبراندات الملابس، الكوتشيات، والمطاعم اللي محتاجة سيستم إدارة متكامل وتحليل أرباح احترافي.',
  'الأكثر طلباً واختياراً',
  2400, null, null,
  false, false, null,
  true,
  'اختر هذه الباقة واستلم في أقل من 15 دقيقة',
  '["عدد لا نهائي من إضافة الأقسام والمنتجات والصور بدون أي حدود","سيستم ذكي متكامل لتحليل المبيعات وصافي الأرباح (Analytics Dashboard)","تقارير إجمالي الأرباح، التكاليف، وحساب صافي الربح الحقيقي","معرفة أكثر المنتجات مبيعاً وأوقات الذروة في الأوردرات","ربط الدفع الإلكتروني: إنستاباي، فودافون كاش، وكروت ميزة وفيزا","تحديد مقاسات وألوان ديناميكية مع فحص فوري للمخزون","الدفع مرة واحدة فقط والضمان مدى الحياة لمتجرك","سرعة فائقة في التواصل مع الدعم الفني المباشر","تسليم وتفعيل المتجر في أقل من 15 دقيقة"]'::jsonb,
  '["داتابيز للطلبات","سيستم الأرباح"]'::jsonb,
  null,
  2, true
),
(
  'custom_3d',
  'الباقة المخصصة (Custom 3D)',
  'VIP Custom Experience',
  'تصميم واجهة مخصصة بالكامل لعلامتك التجارية من الصفر مع عناصر 3D تفاعلية وأنيميشن (السعر يختلف على حسب المطلوب ومتطلبات براندك).',
  'واجهة خاصة بالكامل',
  null, null, null,
  false, true, 'سعر مخصص حسب المطلوب',
  false,
  'اطلب عرض سعر لمتجرك المخصص ←',
  '["كل مميزات باقة الـ Pro (أقسام لا نهائية + سيستم الأرباح وDataBase متطورة)","تصميم واجهة مخصصة بالكامل (Custom UI/UX) مش مجرد تيمبليت جاهز","عناصر ثلاثية الأبعاد تفاعلية (3D Interactive Models) للمنتجات","إمكانية دوران المنتج 360 درجة وتفاعل حركي فائق السلاسة","أنيميشن سينمائي مخصص ومؤثرات صوتية فريدة لشخصية براندك","ربط مباشر مع شركات الشحن المصرية (بوالص شحن بنقرة واحدة)","أولوية دعم فني VIP وتحديثات مستمرة لمتجرك","الضمان مدى الحياة وتواصل فوري ومباشر مع الدعم"]'::jsonb,
  '["داتابيز للطلبات","3D تفاعلي مخصص"]'::jsonb,
  'يتم تحديد مدة التنفيذ والسعر حسب تفاصيل مشروعك',
  3, true
)
on conflict (id) do nothing;

-- ---------- admin_promo_codes ----------
create table if not exists public.admin_promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_pct numeric not null check (discount_pct >= 0 and discount_pct <= 100),
  max_uses integer,
  used_count integer not null default 0,
  expires_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists admin_promo_codes_active_idx on public.admin_promo_codes (is_active);

-- ---------- admin_template_overrides ----------
-- Gallery control per template. NO custom_name_ar: display names stay
-- English one-word everywhere (Kareem, 2026-12-12).
create table if not exists public.admin_template_overrides (
  template_slug text primary key,
  display_order integer,
  is_visible boolean not null default true,
  is_featured boolean not null default false,
  custom_niche_ar text,
  layout_config jsonb,
  updated_by text,
  updated_at timestamptz not null default now()
);
create index if not exists admin_template_overrides_visible_idx
  on public.admin_template_overrides (is_visible, display_order);

-- ---------- admin_backups ----------
create table if not exists public.admin_backups (
  id uuid primary key default gen_random_uuid(),
  label text,
  trigger_type text not null default 'manual'
    check (trigger_type in ('manual', 'auto', 'pre_sync')),
  size_bytes bigint,
  tables_summary jsonb,
  snapshot_data jsonb,
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists admin_backups_created_at_idx on public.admin_backups (created_at desc);

-- ---------- admin_audit_logs ----------
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_email text,
  action_type text not null,
  entity_type text,
  entity_id text,
  summary_ar text,
  metadata jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_logs_created_at_idx on public.admin_audit_logs (created_at desc);
create index if not exists admin_audit_logs_entity_idx on public.admin_audit_logs (entity_type, entity_id);

-- ---------- admin_settings ----------
create table if not exists public.admin_settings (
  key text primary key,
  value jsonb,
  updated_at timestamptz not null default now()
);


-- ---------- admin_custom_quotes (M4, 2026-12-13) ----------
-- Custom-plan quote requests (NOT orders: no payment, no receipt).
-- Intake via api/custom-quote-inquiry.ts; the admin panel lists them
-- under طلبات الباقة المخصصة with a status workflow.
create table if not exists public.admin_custom_quotes (
  id uuid primary key default gen_random_uuid(),
  quote_code text not null unique,
  customer_name text not null,
  whatsapp text not null,
  email text not null,
  store_type text,
  template_inspiration text,
  features jsonb not null default '[]'::jsonb,
  budget text,
  timeline text,
  notes text,
  status text not null default 'pending'
    check (status in ('pending', 'contacted', 'quoted', 'accepted', 'rejected', 'archived')),
  admin_notes text,
  email_notified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists admin_custom_quotes_status_idx
  on public.admin_custom_quotes (status);
create index if not exists admin_custom_quotes_created_at_idx
  on public.admin_custom_quotes (created_at desc);

-- ---------- updated_at triggers ----------
drop trigger if exists admin_orders_set_updated_at on public.admin_orders;
create trigger admin_orders_set_updated_at
  before update on public.admin_orders
  for each row execute function public.admin_set_updated_at();
drop trigger if exists admin_customers_set_updated_at on public.admin_customers;
create trigger admin_customers_set_updated_at
  before update on public.admin_customers
  for each row execute function public.admin_set_updated_at();
drop trigger if exists admin_pricing_plans_set_updated_at on public.admin_pricing_plans;
create trigger admin_pricing_plans_set_updated_at
  before update on public.admin_pricing_plans
  for each row execute function public.admin_set_updated_at();
drop trigger if exists admin_promo_codes_set_updated_at on public.admin_promo_codes;
create trigger admin_promo_codes_set_updated_at
  before update on public.admin_promo_codes
  for each row execute function public.admin_set_updated_at();
drop trigger if exists admin_template_overrides_set_updated_at on public.admin_template_overrides;
create trigger admin_template_overrides_set_updated_at
  before update on public.admin_template_overrides
  for each row execute function public.admin_set_updated_at();
drop trigger if exists admin_settings_set_updated_at on public.admin_settings;
create trigger admin_settings_set_updated_at
  before update on public.admin_settings
  for each row execute function public.admin_set_updated_at();
drop trigger if exists admin_custom_quotes_set_updated_at on public.admin_custom_quotes;
create trigger admin_custom_quotes_set_updated_at
  before update on public.admin_custom_quotes
  for each row execute function public.admin_set_updated_at();

-- ---------- row level security ----------
alter table public.admin_orders enable row level security;
alter table public.admin_customers enable row level security;
alter table public.admin_pricing_plans enable row level security;
alter table public.admin_promo_codes enable row level security;
alter table public.admin_template_overrides enable row level security;
alter table public.admin_backups enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.admin_settings enable row level security;
alter table public.admin_custom_quotes enable row level security;

-- Admin: full access ONLY for the two platform admin emails (exact
-- pattern from schema.sql). One policy per table; public policies
-- below are OR-ed with these, so the admin still sees inactive/hidden
-- rows that the public policies filter out.
drop policy if exists "admin full access admin_orders" on public.admin_orders;
create policy "admin full access admin_orders"
  on public.admin_orders for all to authenticated
  using ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));
drop policy if exists "admin full access admin_customers" on public.admin_customers;
create policy "admin full access admin_customers"
  on public.admin_customers for all to authenticated
  using ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));
drop policy if exists "admin full access admin_pricing_plans" on public.admin_pricing_plans;
create policy "admin full access admin_pricing_plans"
  on public.admin_pricing_plans for all to authenticated
  using ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));
drop policy if exists "admin full access admin_promo_codes" on public.admin_promo_codes;
create policy "admin full access admin_promo_codes"
  on public.admin_promo_codes for all to authenticated
  using ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));
drop policy if exists "admin full access admin_template_overrides" on public.admin_template_overrides;
create policy "admin full access admin_template_overrides"
  on public.admin_template_overrides for all to authenticated
  using ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));
drop policy if exists "admin full access admin_backups" on public.admin_backups;
create policy "admin full access admin_backups"
  on public.admin_backups for all to authenticated
  using ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));
drop policy if exists "admin full access admin_audit_logs" on public.admin_audit_logs;
create policy "admin full access admin_audit_logs"
  on public.admin_audit_logs for all to authenticated
  using ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));
drop policy if exists "admin full access admin_settings" on public.admin_settings;
create policy "admin full access admin_settings"
  on public.admin_settings for all to authenticated
  using ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));
drop policy if exists "admin full access admin_custom_quotes" on public.admin_custom_quotes;
create policy "admin full access admin_custom_quotes"
  on public.admin_custom_quotes for all to authenticated
  using ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'))
  with check ((auth.jwt() ->> 'email') in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'));

-- Public reads. Both roles need them: a signed-in merchant browsing
-- the site is `authenticated`, and anon-only policies do not apply
-- to them (same lesson as tenant_stores in schema.sql).
drop policy if exists "public can read active pricing plans" on public.admin_pricing_plans;
create policy "public can read active pricing plans"
  on public.admin_pricing_plans for select to anon, authenticated
  using (is_active = true);
drop policy if exists "public can read visible template overrides" on public.admin_template_overrides;
drop policy if exists "public can read template overrides" on public.admin_template_overrides;
-- M6 (2026-12-13): using(true), NOT is_visible=true — a hidden
-- template's row filtered out by RLS is indistinguishable from "no
-- override", so the public gallery could never exclude it. The row
-- carries only catalog presentation data (order/visibility/featured/
-- niche/layout copy), no customer or secret data.
create policy "public can read template overrides"
  on public.admin_template_overrides for select to anon, authenticated
  using (true);
drop policy if exists "public can read active promo codes" on public.admin_promo_codes;
create policy "public can read active promo codes"
  on public.admin_promo_codes for select to anon, authenticated
  using (is_active = true and (expires_at is null or expires_at > now()));

-- Public order intake: anyone may INSERT an admin order, but only as
-- 'pending' — a client can never self-approve, and nobody public can
-- read/update/delete admin_orders (no such policy exists).
drop policy if exists "public can insert pending admin orders" on public.admin_orders;
create policy "public can insert pending admin orders"
  on public.admin_orders for insert to anon, authenticated
  with check (status = 'pending');

-- Public quote intake (M4): anyone may INSERT a custom quote, but
-- only as 'pending'; nobody public can read/update/delete quotes.
drop policy if exists "public can insert pending custom quotes" on public.admin_custom_quotes;
create policy "public can insert pending custom quotes"
  on public.admin_custom_quotes for insert to anon, authenticated
  with check (status = 'pending');

-- ---------- promo RPCs (M8) ----------
-- validate: exact-code lookup that can say WHY a code was rejected
-- (not_found / inactive / expired / exhausted / ok + discount).
-- Returns no row data beyond the verdict, so it leaks nothing about
-- other codes. redeem: atomic used_count increment that re-checks
-- active/expiry/max-uses in the same UPDATE — two simultaneous
-- checkouts cannot both spend the last use. Called by the public
-- checkout ONLY after a real website order is saved; the demo
-- checkout simulation never calls it.
create or replace function public.validate_promo_code(p_code text)
returns table(status text, discount_pct numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.admin_promo_codes%rowtype;
begin
  select * into r
    from public.admin_promo_codes
   where upper(code) = upper(trim(p_code));
  if not found then
    return query select 'not_found'::text, null::numeric;
  elsif not r.is_active then
    return query select 'inactive'::text, null::numeric;
  elsif r.expires_at is not null and r.expires_at <= now() then
    return query select 'expired'::text, null::numeric;
  elsif r.max_uses is not null and r.used_count >= r.max_uses then
    return query select 'exhausted'::text, null::numeric;
  else
    return query select 'ok'::text, r.discount_pct;
  end if;
end;
$$;

create or replace function public.redeem_promo_code(p_code text)
returns table(status text, discount_pct numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_discount numeric;
begin
  update public.admin_promo_codes
     set used_count = used_count + 1
   where upper(code) = upper(trim(p_code))
     and is_active = true
     and (expires_at is null or expires_at > now())
     and (max_uses is null or used_count < max_uses)
  returning discount_pct into v_discount;
  if v_discount is null then
    return query select 'not_redeemable'::text, null::numeric;
  else
    return query select 'ok'::text, v_discount;
  end if;
end;
$$;

revoke all on function public.validate_promo_code(text) from public;
revoke all on function public.redeem_promo_code(text) from public;
grant execute on function public.validate_promo_code(text) to anon, authenticated;
grant execute on function public.redeem_promo_code(text) to anon, authenticated;

-- ---------- website_orders promo columns (M8) ----------
alter table public.website_orders
  add column if not exists promo_code text;
alter table public.website_orders
  add column if not exists original_amount numeric;
alter table public.website_orders
  add column if not exists discount_pct numeric;

-- ---------- table grants ----------
-- Same missing-grants lesson as schema.sql (2026-11-30): this project
-- grants anon/authenticated almost nothing by default, so policies
-- alone would 42501. Grant exactly what each role needs; RLS decides
-- WHICH rows. Admin signs in as `authenticated`, so authenticated
-- holds the DML grants and the admin-email policies gate the rows —
-- a signed-in merchant holding the same grants still matches no
-- admin policy and (outside the public reads above) sees nothing.
grant insert on public.admin_orders to anon;
grant select, insert, update, delete on public.admin_orders to authenticated;
grant select, insert, update, delete on public.admin_customers to authenticated;
grant select on public.admin_pricing_plans to anon;
grant select, insert, update, delete on public.admin_pricing_plans to authenticated;
grant select on public.admin_promo_codes to anon;
grant select, insert, update, delete on public.admin_promo_codes to authenticated;
grant select on public.admin_template_overrides to anon;
grant select, insert, update, delete on public.admin_template_overrides to authenticated;
grant select, insert, update, delete on public.admin_backups to authenticated;
grant select, insert, update, delete on public.admin_audit_logs to authenticated;
grant select, insert, update, delete on public.admin_settings to authenticated;
grant insert on public.admin_custom_quotes to anon;
grant select, insert, update, delete on public.admin_custom_quotes to authenticated;

-- ============================================================
-- VERIFICATION (run separately in the SQL Editor after applying):
--
-- -- (a) All 9 tables exist with RLS enabled.
-- select tablename, rowsecurity from pg_tables
--  where schemaname = 'public' and tablename like 'admin\_%'
--  order by tablename;
-- -- EXPECTED: 9 rows, rowsecurity = true for every one.
--
-- -- (b) Pricing seed landed with the live prices, no invented
-- --     before-prices.
-- select id, current_price_egp, compare_at_price_egp, is_custom_price
--   from public.admin_pricing_plans order by sort_order;
-- -- EXPECTED: economy 1250 / null / false,
-- --           pro 2400 / null / false,
-- --           custom_3d null / null / true.
--
-- -- (c) Policies: admin full access on all 8 + 3 public reads +
-- --     1 public insert = 12 policies.
-- select tablename, policyname, cmd, roles from pg_policies
--  where schemaname = 'public' and tablename like 'admin\_%'
--  order by tablename, policyname;
-- -- EXPECTED: 14 rows; every "admin full access ..." qual mentions
-- -- karimo07zsc@gmail.com and kelshafie8743@gmail.com.
--
-- -- (e) Promo RPCs exist and reject an unknown code distinctly.
-- select * from public.validate_promo_code('NOPE-NOT-A-CODE');
-- -- EXPECTED: one row, status = 'not_found', discount_pct null.
-- select column_name from information_schema.columns
--  where table_schema = 'public' and table_name = 'website_orders'
--    and column_name in ('promo_code', 'original_amount', 'discount_pct');
-- -- EXPECTED: 3 rows.
--
-- -- (d) updated_at triggers on the 7 tables that have updated_at.
-- select event_object_table, trigger_name
--   from information_schema.triggers
--  where trigger_schema = 'public'
--    and trigger_name like 'admin\_%\_set\_updated\_at'
--  order by event_object_table;
-- -- EXPECTED: 6 rows (orders, customers, pricing_plans, promo_codes,
-- -- template_overrides, settings).
-- ============================================================
