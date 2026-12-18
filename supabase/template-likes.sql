-- Sketch Order — Template likes counter (M2, 2026-12-13)
-- ============================================================
-- HOW TO APPLY (Kareem / parent, in the Supabase dashboard):
--   SQL Editor -> New query -> paste this WHOLE file -> Run.
--   DO NOT run from the app. Idempotent: safe to re-run (the seed
--   uses ON CONFLICT DO NOTHING and never overwrites real counts).
--
-- MODEL:
--   template_likes_stats   slug PK, base_likes (seed, see below),
--                          real_likes (true visitor likes), updated_at.
--                          Displayed count = base_likes + real_likes.
--   template_like_events   one row per (slug, visitor_id) like,
--                          UNIQUE(slug, visitor_id). NO direct client
--                          access at all — only the RPC writes here.
--   toggle_template_like(p_slug, p_visitor_id, p_liked)
--                          SECURITY DEFINER. p_liked null = flip;
--                          true/false = set that exact state (the
--                          client passes its desired state so a
--                          pre-existing favorite can never desync).
--                          Returns (liked, base_likes, real_likes,
--                          total_likes) for client reconciliation.
--   RLS: public SELECT on stats only. No public writes anywhere;
--   events have RLS on with zero policies (RPC owner bypasses).
--
-- ============================================================
-- ⚠️⚠️  SEED SECTION — base_likes ARE **NOT REAL LIKES**  ⚠️⚠️
-- The seed at the bottom fills base_likes with a deterministic
-- pseudo-random 24–186 per template so cards do not launch at zero.
-- These numbers are NOT people. Kareem decides: keep / shrink / zero.
--   * ZERO THEM OUT any time:  update public.template_likes_stats
--                                set base_likes = 0;
--   * Or skip seeding entirely: delete/comment the SEED block before
--     running — real_likes then starts honest at 0 for everyone.
--   * Re-running this file never re-seeds existing rows.
-- The app UI never labels the total as real people.
-- ============================================================

create table if not exists public.template_likes_stats (
  slug text primary key check (char_length(slug) between 1 and 120),
  base_likes integer not null default 0 check (base_likes >= 0),
  real_likes integer not null default 0 check (real_likes >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.template_like_events (
  id bigint generated always as identity primary key,
  slug text not null check (char_length(slug) between 1 and 120),
  visitor_id text not null check (char_length(visitor_id) between 8 and 128),
  created_at timestamptz not null default now(),
  unique (slug, visitor_id)
);

create index if not exists template_like_events_slug_idx
  on public.template_like_events (slug);

alter table public.template_likes_stats enable row level security;
alter table public.template_like_events enable row level security;

-- Public read of the aggregate counts only (both roles: a signed-in
-- merchant is `authenticated`, anon-only policies would miss them).
drop policy if exists "public can read template likes stats" on public.template_likes_stats;
create policy "public can read template likes stats"
  on public.template_likes_stats for select to anon, authenticated
  using (true);

-- No policies on template_like_events: nobody reads/writes events
-- directly. The SECURITY DEFINER RPC below is the only door.

revoke all on public.template_likes_stats from anon, authenticated;
revoke all on public.template_like_events from anon, authenticated;
grant select on public.template_likes_stats to anon, authenticated;

create or replace function public.toggle_template_like(
  p_slug text,
  p_visitor_id text,
  p_liked boolean default null
)
returns table(liked boolean, base_likes integer, real_likes integer, total_likes integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text := lower(trim(coalesce(p_slug, '')));
  v_visitor text := trim(coalesce(p_visitor_id, ''));
  v_exists boolean;
  v_liked boolean;
  v_base integer;
  v_real integer;
begin
  if char_length(v_slug) < 1 or char_length(v_slug) > 120
     or v_slug !~ '^[a-z0-9][a-z0-9-]*$' then
    raise exception 'invalid slug';
  end if;
  if char_length(v_visitor) < 8 or char_length(v_visitor) > 128 then
    raise exception 'invalid visitor';
  end if;

  insert into public.template_likes_stats (slug) values (v_slug)
  on conflict (slug) do nothing;

  select exists (
    select 1 from public.template_like_events
     where slug = v_slug and visitor_id = v_visitor
  ) into v_exists;

  v_liked := coalesce(p_liked, not v_exists);

  if v_liked and not v_exists then
    insert into public.template_like_events (slug, visitor_id)
    values (v_slug, v_visitor)
    on conflict (slug, visitor_id) do nothing;
  elsif not v_liked and v_exists then
    delete from public.template_like_events
     where slug = v_slug and visitor_id = v_visitor;
  end if;

  -- real_likes is always the true event count (self-healing).
  update public.template_likes_stats s
     set real_likes = (
           select count(*)::integer from public.template_like_events e
            where e.slug = v_slug
         ),
         updated_at = now()
   where s.slug = v_slug
  returning s.base_likes, s.real_likes into v_base, v_real;

  return query select v_liked, v_base, v_real, v_base + v_real;
end;
$$;

revoke all on function public.toggle_template_like(text, text, boolean) from public;
grant execute on function public.toggle_template_like(text, text, boolean)
  to anon, authenticated;

-- ============================================================
-- ⚠️ SEED (OPTIONAL, NOT REAL — see warning at the top) ⚠️
-- Deterministic 24–186 base_likes for the current 150 templates
-- (Inferno added 2026-12-15; re-running this file seeds only the
-- missing row — ON CONFLICT DO NOTHING never touches real counts.
-- Without it Inferno's first real like created a base_likes=0 row
-- and its displayed count collapsed from the local seed to ~1).
-- Delete this whole block to launch with honest zeros, or zero it
-- later with: update public.template_likes_stats set base_likes = 0;
-- ============================================================
insert into public.template_likes_stats (slug, base_likes, real_likes)
select slug, 24 + (abs(hashtext(slug)) % 163), 0
  from (values
    ('naseem-perfume'),
    ('inferno'),
    ('monolith'),
    ('sitra-modest'),
    ('kicks'),
    ('codebase-dev'),
    ('nabta-plants'),
    ('sketch-order'),
    ('quantum-trade'),
    ('payflow-tech'),
    ('aura-store'),
    ('cinehome'),
    ('all-store'),
    ('volt-sport'),
    ('bayti-living'),
    ('electra-ev'),
    ('sanaa-handmade'),
    ('palette-studio'),
    ('daftar-paper'),
    ('playzone-gaming'),
    ('roast-coffee'),
    ('decora-home'),
    ('frame'),
    ('kaset'),
    ('set'),
    ('cero'),
    ('mada'),
    ('kode'),
    ('volt'),
    ('teko'),
    ('athar'),
    ('diya'),
    ('madar'),
    ('nawah'),
    ('port'),
    ('meter'),
    ('safo'),
    ('rashfa'),
    ('nada'),
    ('hal'),
    ('naseej'),
    ('chroma'),
    ('ard'),
    ('numo'),
    ('voltlab'),
    ('mihwar'),
    ('nasaq'),
    ('kadr'),
    ('sabk'),
    ('fariq'),
    ('riwaq'),
    ('sarh'),
    ('oversized-tees'),
    ('hoodie-store'),
    ('joggers-pants'),
    ('cargo-pants'),
    ('basic-tees'),
    ('youth-shirts'),
    ('summer-shorts'),
    ('bomber-jackets'),
    ('tracksuits'),
    ('graphic-tees'),
    ('clean-boutique'),
    ('warm-basics'),
    ('active-wear'),
    ('kaira-fashion'),
    ('stardesign-fashion'),
    ('sneaker-soul'),
    ('gloria-fashion'),
    ('swanky-fashion'),
    ('denim-store'),
    ('stylish-shoes'),
    ('modimal-fashion'),
    ('ourfit-streetwear'),
    ('kiddo-fashion'),
    ('ultras-fashion'),
    ('watch-studio'),
    ('electronics-eshop'),
    ('cryonix-saas'),
    ('yousuf-beauty'),
    ('restaurant-dscode'),
    ('3legant-furniture'),
    ('kids-toys-figma'),
    ('baby-toys'),
    ('protein-mart'),
    ('chilso-jewelers'),
    ('shopery-grocery'),
    ('beanie-coffee'),
    ('monito-pets'),
    ('coldrose-perfume'),
    ('plantly-plants'),
    ('delicious-bakery'),
    ('booksaw-books'),
    ('glowy-skincare'),
    ('skate-store'),
    ('pedalhub-bikes'),
    ('wingtea-tea'),
    ('ceramic-pottery'),
    ('vaso-decor'),
    ('faucet-fixtures'),
    ('flower-delivery'),
    ('shoplite-store'),
    ('handmade-craft'),
    ('pet-world'),
    ('rose-beauty'),
    ('burger-house'),
    ('home-atelier'),
    ('shawarma-spot'),
    ('sushi-asian'),
    ('oriental-sweets'),
    ('juice-smoothie'),
    ('ecomus'),
    ('glowify'),
    ('mariela'),
    ('toystore'),
    ('store-starter'),
    ('lens'),
    ('sveltekit-commerce-vercel'),
    ('nuxt-commerce-vercel'),
    ('blazity-ecommerce-vercel'),
    ('catalyst-bigcommerce-vercel'),
    ('wix-events-vercel'),
    ('wamjewelry-ui8'),
    ('kardone'),
    ('goemart'),
    ('magicmart'),
    ('detailed-car-care'),
    ('focal-point'),
    ('movers-framer'),
    ('helexa'),
    ('cluster-webflow'),
    ('woodland'),
    ('massively'),
    ('stellar'),
    ('mosaic-lite'),
    ('felix-cruip'),
    ('argon-cruip'),
    ('podcast-cruip'),
    ('pocket-tailwindplus'),
    ('compass-tailwindplus'),
    ('transmit-tailwindplus'),
    ('flexi-ui8'),
    ('swiper-fintech-ui8'),
    ('synctra-ui8'),
    ('darb-bikes')
  ) as seed(slug)
on conflict (slug) do nothing;

-- 2026-12-17 Special five: explicit base_likes matching the client
-- seed (seededBaseLikes FNV-1a in src/lib/templateLikes.ts) so the
-- applied value equals the displayed seed. ON CONFLICT DO NOTHING:
-- existing rows / real counts are never touched.
insert into public.template_likes_stats (slug, base_likes, real_likes) values
  ('atelier', 150, 0),
  ('stride', 162, 0),
  ('nexus', 29, 0),
  ('aether', 181, 0),
  ('chrono', 60, 0)
on conflict (slug) do nothing;

-- 2026-12-18 Special streetwear trio: explicit base_likes matching
-- the client seed (seededBaseLikes FNV-1a in src/lib/templateLikes.ts):
-- void-raw 139, kutla-studio 93, noise-street 120.
-- ON CONFLICT DO NOTHING: existing rows / real counts never touched.
insert into public.template_likes_stats (slug, base_likes, real_likes) values
  ('void-raw', 139, 0),
  ('kutla-studio', 93, 0),
  ('noise-street', 120, 0)
on conflict (slug) do nothing;

-- ============================================================
-- VERIFICATION (run separately after applying):
-- select count(*) as templates,
--        min(base_likes) as min_base, max(base_likes) as max_base,
--        sum(real_likes) as real_total
--   from public.template_likes_stats;
-- -- EXPECTED (seeded): 153 rows, min_base >= 24, max_base <= 186,
-- -- real_total = 0 until real visitors like something.
-- select * from public.toggle_template_like('naseem-perfume', 'verify-visitor-1', true);
-- select * from public.toggle_template_like('naseem-perfume', 'verify-visitor-1', false);
-- -- EXPECTED: liked true then false; real_likes 1 then 0.
-- ============================================================
