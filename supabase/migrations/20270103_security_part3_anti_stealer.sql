-- Part 3 anti-infostealer (2027-01-02). Additive + idempotent.
-- Run ONCE in the correct project lztlwvpkenouovafsvzq.
-- Code degrades safely before this runs (zero lockout).
begin;

create table if not exists public.bound_session_devices (
  id uuid primary key default gen_random_uuid(),
  principal_type text not null,
  principal_id text not null,
  session_binding text not null default '',
  device_public_jwk jsonb not null,
  jwk_thumbprint text not null,
  country_code text not null default '',
  env_hash text not null default '',
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (principal_type, principal_id, jwk_thumbprint)
);
create index if not exists bound_session_devices_principal_idx
  on public.bound_session_devices (principal_type, principal_id) where revoked_at is null;

create table if not exists public.device_proof_jti (
  jti text primary key,
  jkt text not null default '',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table if not exists public.user_passkeys (
  id uuid primary key default gen_random_uuid(),
  principal_type text not null,
  principal_id text not null,
  credential_id text not null unique,
  public_key jsonb not null,
  sign_count bigint not null default 0,
  transports jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists user_passkeys_principal_idx
  on public.user_passkeys (principal_type, principal_id);

create table if not exists public.webauthn_challenges (
  challenge text primary key,
  principal_type text not null,
  principal_id text not null,
  purpose text not null check (purpose in ('register','auth')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);

create table if not exists public.password_history (
  id uuid primary key default gen_random_uuid(),
  principal_type text not null,
  principal_id text not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists password_history_principal_idx
  on public.password_history (principal_type, principal_id, created_at desc);

alter table public.bound_session_devices enable row level security;
alter table public.device_proof_jti enable row level security;
alter table public.user_passkeys enable row level security;
alter table public.webauthn_challenges enable row level security;
alter table public.password_history enable row level security;

revoke all on public.bound_session_devices, public.device_proof_jti,
  public.user_passkeys, public.webauthn_challenges, public.password_history
  from anon, authenticated;
grant all on public.bound_session_devices, public.device_proof_jti,
  public.user_passkeys, public.webauthn_challenges, public.password_history
  to service_role;

-- Master rollout additions: promo-code RLS + expired cleanup.
do $$ begin
  if to_regclass('public.admin_promo_codes') is not null then
    execute 'alter table public.admin_promo_codes enable row level security';
    execute 'revoke all on public.admin_promo_codes from anon, authenticated';
    execute 'grant all on public.admin_promo_codes to service_role';
  end if;
end $$;

create or replace function public.purge_expired_security_artifacts()
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.device_proof_jti where expires_at < now() - interval '7 days';
  delete from public.webauthn_challenges where expires_at < now() - interval '7 days';
  if to_regclass('public.step_up_challenges') is not null then
    execute 'delete from public.step_up_challenges where expires_at < now() - interval ''7 days''';
  end if;
  if to_regclass('public.step_up_tokens') is not null then
    execute 'delete from public.step_up_tokens where expires_at < now() - interval ''7 days''';
  end if;
  if to_regclass('public.emergency_action_tokens') is not null then
    execute 'delete from public.emergency_action_tokens where expires_at < now() - interval ''7 days''';
  end if;
end $$;
revoke all on function public.purge_expired_security_artifacts() from anon, authenticated;
grant execute on function public.purge_expired_security_artifacts() to service_role;

commit;
notify pgrst, 'reload schema';
