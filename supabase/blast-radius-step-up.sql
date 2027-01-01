-- Part 2 future store: NOT applied by code. Run once in correct
-- Supabase project (lztlwvpkenouovafsvzq) only after Kareem approves.
-- Enables atomic single-use step-up tokens, known devices, freeze.
begin;
create table if not exists public.step_up_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  user_id text not null, family_id text not null,
  action text not null, payload_hash text not null,
  expires_at timestamptz not null, consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.emergency_action_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique, user_id text not null,
  trigger_event text not null, expires_at timestamptz not null,
  used_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.user_known_devices (
  id uuid primary key default gen_random_uuid(),
  user_id text not null, device_key_hash text not null,
  ua_fingerprint text, country_code text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(), last_ip text,
  unique(user_id, device_key_hash)
);
alter table public.step_up_tokens enable row level security;
alter table public.emergency_action_tokens enable row level security;
alter table public.user_known_devices enable row level security;
revoke all on public.step_up_tokens, public.emergency_action_tokens, public.user_known_devices from anon, authenticated;
commit;
