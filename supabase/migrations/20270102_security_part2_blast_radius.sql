-- Part 2 tailored blast-radius (2027-01-02). Additive + idempotent.
-- Run ONCE manually in the LIVE project lztlwvpkenouovafsvzq only.
-- Code degrades safely before this runs (zero lockout).
begin;
alter table public.admin_promo_codes
  add column if not exists session_version integer not null default 1;

create table if not exists public.user_security_state (
  email text primary key,
  sessions_valid_after timestamptz not null default '1970-01-01T00:00:00Z',
  account_security_lock boolean not null default false,
  lock_reason text,
  payout_hold_until timestamptz,
  payout_frozen_reason text,
  updated_at timestamptz not null default now()
);
create table if not exists public.step_up_challenges (
  id uuid primary key,
  principal_type text not null, principal_id text not null,
  session_binding text not null, action text not null,
  payload_hash text not null, code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null, consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.step_up_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  principal_type text not null, principal_id text not null,
  session_binding text not null, action text not null,
  payload_hash text not null,
  expires_at timestamptz not null, consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.emergency_action_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  principal_type text not null, principal_id text not null,
  trigger_event text not null, expires_at timestamptz not null,
  used_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.user_known_devices (
  id uuid primary key default gen_random_uuid(),
  principal_type text not null, principal_id text not null,
  device_key_hash text not null, ua_family text, country_code text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique(principal_type, principal_id, device_key_hash)
);
create table if not exists public.security_audit_logs (
  id uuid primary key default gen_random_uuid(),
  event text not null, principal_type text, principal_id_hash text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.security_alert_outbox (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text unique, event text not null,
  principal_id_hash text, status text not null default 'pending',
  created_at timestamptz not null default now()
);
create index if not exists idx_step_up_challenges_principal
  on public.step_up_challenges(principal_type, principal_id, action, created_at desc);
create index if not exists idx_security_audit_event
  on public.security_audit_logs(event, created_at desc);

-- Atomic single-use consumption helpers (service_role only).
create or replace function public.consume_step_up_token(
  p_token_hash text, p_principal_type text, p_principal_id text,
  p_session_binding text, p_action text, p_payload_hash text)
returns uuid language sql security definer set search_path = public as $$
  update public.step_up_tokens set consumed_at = now()
  where token_hash = p_token_hash and principal_type = p_principal_type
    and principal_id = p_principal_id and session_binding = p_session_binding
    and action = p_action and payload_hash = p_payload_hash
    and consumed_at is null and expires_at > now()
  returning id;
$$;
create or replace function public.consume_emergency_freeze_token(p_token_hash text)
returns table(principal_type text, principal_id text)
language sql security definer set search_path = public as $$
  update public.emergency_action_tokens set used_at = now()
  where token_hash = p_token_hash and used_at is null and expires_at > now()
  returning principal_type, principal_id;
$$;

alter table public.user_security_state enable row level security;
alter table public.step_up_challenges enable row level security;
alter table public.step_up_tokens enable row level security;
alter table public.emergency_action_tokens enable row level security;
alter table public.user_known_devices enable row level security;
alter table public.security_audit_logs enable row level security;
alter table public.security_alert_outbox enable row level security;
revoke all on public.user_security_state, public.step_up_challenges,
  public.step_up_tokens, public.emergency_action_tokens,
  public.user_known_devices, public.security_audit_logs,
  public.security_alert_outbox from anon, authenticated;
-- Explicit service_role grants (2027-01-02): without these the API
-- read of user_security_state failed and merchants were locked out.
grant all on public.user_security_state, public.step_up_challenges,
  public.step_up_tokens, public.emergency_action_tokens,
  public.user_known_devices, public.security_audit_logs,
  public.security_alert_outbox to service_role;
revoke all on function public.consume_step_up_token(text,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.consume_emergency_freeze_token(text) from public, anon, authenticated;
grant execute on function public.consume_step_up_token(text,text,text,text,text,text) to service_role;
grant execute on function public.consume_emergency_freeze_token(text) to service_role;
commit;
