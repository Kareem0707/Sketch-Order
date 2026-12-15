-- Sketch Order — referral dual reward (2026-12-15)
-- ============================================================
-- HOW TO APPLY (Kareem / parent, in the Supabase dashboard):
--   1. Apply supabase/referral-system.sql FIRST (if not already).
--   2. Open https://supabase.com/dashboard/project/lztlwvpkenouovafsvzq
--   3. Left menu -> SQL Editor -> New query
--   4. Paste this WHOLE file and click Run.
--   5. Re-run the VERIFICATION queries at the bottom in a second tab.
--
-- WHAT THIS ADDS (additive + idempotent, ZERO destructive statements):
--   referral_template_claims.reward_claimed_type
--       latest milestone reward: 'pro_upgrade' |
--       'second_economy_store' | 'free_template' (legacy claim).
--   referral_template_claims.milestones_claimed
--       milestones spent so far (every 2 credited referrals = 1
--       milestone; milestonesEarned = floor(credited / 2)).
--       Defaults to 1 so a pre-existing legacy claim row counts as
--       the one milestone it already spent.
--   referral_template_claims.reward_history (jsonb array)
--       one entry per milestone: {milestone, rewardType, storeSlug,
--       templateSlug, newStoreSlug, creditedCountAtClaim, claimedAt}.
--       A second_economy_store entry with newStoreSlug null is a
--       saved entitlement the owner fulfils later with a slug.
--
-- The claim row stays ONE per owner (owner_email unique, unchanged):
-- the API reserves a milestone by compare-and-swap on
-- milestones_claimed, so concurrent claims cannot spend one
-- milestone twice. No table/column/constraint is dropped or altered
-- in a destructive way; check constraints are only ADDED when absent.
--
-- Until this file runs, POST /api/referral action 'claim-reward'
-- answers errorCode 'schema_missing' (status.rewardSchemaMissing =
-- true) and grants nothing; the legacy first free-template claim
-- keeps working.
--
-- ACCESS MODEL: unchanged from referral-system.sql — anon revoked,
-- authenticated owner SELECT own row, platform admin
-- (kelshafie8743@gmail.com ONLY) full, writes via service-role API.
-- ============================================================

create extension if not exists pgcrypto;

-- Create the claim table only if referral-system.sql never ran, so
-- this file is safe standalone; otherwise this is a no-op and the
-- ADD COLUMN statements below top the existing table up.
create table if not exists public.referral_template_claims (
  id uuid primary key default gen_random_uuid(),
  owner_email text not null unique
    check (owner_email = lower(btrim(owner_email)) and owner_email like '%@%'),
  store_slug text not null
    check (store_slug = lower(btrim(store_slug)) and store_slug <> ''),
  template_slug text not null check (btrim(template_slug) <> ''),
  credited_count_at_claim integer not null default 0
    check (credited_count_at_claim >= 2),
  claimed_at timestamptz not null default now(),
  reward_claimed_type text
    check (reward_claimed_type is null
           or reward_claimed_type in
              ('pro_upgrade', 'second_economy_store', 'free_template')),
  milestones_claimed integer not null default 1
    check (milestones_claimed >= 0),
  reward_history jsonb not null default '[]'::jsonb
    check (jsonb_typeof(reward_history) = 'array')
);

-- ---------- dual-reward columns (additive) ----------
alter table public.referral_template_claims
  add column if not exists reward_claimed_type text;
alter table public.referral_template_claims
  add column if not exists milestones_claimed integer not null default 1;
alter table public.referral_template_claims
  add column if not exists reward_history jsonb not null default '[]'::jsonb;

-- ---------- check constraints, added only when absent ----------
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'referral_template_claims_reward_type_check'
       and conrelid = 'public.referral_template_claims'::regclass
  ) then
    alter table public.referral_template_claims
      add constraint referral_template_claims_reward_type_check
      check (reward_claimed_type is null
             or reward_claimed_type in
                ('pro_upgrade', 'second_economy_store', 'free_template'));
  end if;

  if not exists (
    select 1 from pg_constraint
     where conname = 'referral_template_claims_milestones_check'
       and conrelid = 'public.referral_template_claims'::regclass
  ) then
    alter table public.referral_template_claims
      add constraint referral_template_claims_milestones_check
      check (milestones_claimed >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
     where conname = 'referral_template_claims_history_check'
       and conrelid = 'public.referral_template_claims'::regclass
  ) then
    alter table public.referral_template_claims
      add constraint referral_template_claims_history_check
      check (jsonb_typeof(reward_history) = 'array');
  end if;
end $$;

-- ---------- backfill legacy rows (idempotent) ----------
-- A pre-dual row is one spent 'free_template' milestone. Only rows
-- still missing a type / history are touched, so re-running after
-- real dual-reward claims changes nothing.
update public.referral_template_claims
   set reward_claimed_type = 'free_template'
 where reward_claimed_type is null;

update public.referral_template_claims
   set reward_history = jsonb_build_array(jsonb_build_object(
         'milestone', 1,
         'rewardType', 'free_template',
         'storeSlug', store_slug,
         'templateSlug', template_slug,
         'newStoreSlug', null,
         'creditedCountAtClaim', credited_count_at_claim,
         'claimedAt', claimed_at
       ))
 where reward_history = '[]'::jsonb
   and reward_claimed_type = 'free_template';

-- ---------- indexes (additive) ----------
create unique index if not exists referral_template_claims_owner_unique_idx
  on public.referral_template_claims (owner_email);
create index if not exists referral_template_claims_reward_type_idx
  on public.referral_template_claims (reward_claimed_type);

-- ---------- RLS: same policies as referral-system.sql ----------
alter table public.referral_template_claims enable row level security;

drop policy if exists "owner read own referral claim"
  on public.referral_template_claims;
create policy "owner read own referral claim"
  on public.referral_template_claims
  for select to authenticated
  using (owner_email = lower(coalesce(auth.jwt() ->> 'email', '')));

drop policy if exists "admin full access referral_template_claims"
  on public.referral_template_claims;
create policy "admin full access referral_template_claims"
  on public.referral_template_claims
  for all to authenticated
  using ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'kelshafie8743@gmail.com');

revoke all on public.referral_template_claims from anon;
grant select on public.referral_template_claims to authenticated;
grant all on public.referral_template_claims to postgres, service_role;

-- Make PostgREST pick up the new columns immediately.
notify pgrst, 'reload schema';

-- ============================================================
-- VERIFICATION (run separately in the SQL Editor after applying):
--
-- -- (a) Dual-reward columns landed with defaults.
-- select column_name, data_type, column_default
--   from information_schema.columns
--  where table_schema = 'public'
--    and table_name = 'referral_template_claims'
--    and column_name in
--        ('reward_claimed_type', 'milestones_claimed', 'reward_history')
--  order by column_name;
-- -- EXPECTED: 3 rows (text / integer default 1 / jsonb default '[]').
--
-- -- (b) No legacy row left untyped; milestones never negative.
-- select count(*) as untyped_rows
--   from public.referral_template_claims
--  where reward_claimed_type is null or milestones_claimed < 0;
-- -- EXPECTED: 0.
--
-- -- (c) Reward mix + milestones spent (admin view).
-- select reward_claimed_type, count(*) as owners,
--        sum(milestones_claimed) as milestones_spent
--   from public.referral_template_claims
--  group by reward_claimed_type order by reward_claimed_type;
--
-- -- (d) Saved second-store entitlements awaiting a slug.
-- select owner_email, milestones_claimed, reward_history
--   from public.referral_template_claims
--  where reward_claimed_type = 'second_economy_store';
-- -- Entries with "newStoreSlug": null are unfulfilled entitlements.
-- ============================================================
