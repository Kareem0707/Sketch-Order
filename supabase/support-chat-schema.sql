-- Sketch Order — M7 mascot support chat schema (2026-12-13)
-- ============================================================
-- HOW TO APPLY (Kareem / parent, in the Supabase dashboard):
--   1. Open https://supabase.com/dashboard/project/lztlwvpkenouovafsvzq
--   2. Left menu -> SQL Editor -> New query
--   3. Paste this WHOLE file and click Run.
-- (The same statements are merged into supabase/master-cloud-sync.sql,
--  so applying the master file alone is enough.)
--
-- WHAT THIS ADDS:
--   support_conversations — one row per visitor support thread.
--     visitor_id is the anonymous browser identity (uuid kept in
--     localStorage); customer_* is the captured guest identity, or
--     the verified Google identity when identity_source='google'.
--     status: 'open' (needs admin) | 'pending' (admin replied,
--     waiting on the customer) | 'closed'.
--   support_messages — thread messages. sender_type:
--     'customer' | 'admin' | 'system' (the auto-ack). attachments
--     is a jsonb array of {path,name,mime,size,kind} pointing into
--     the PRIVATE support-attachments bucket (max 4 files, 10MB
--     each — enforced server-side in api/_lib/support.ts and by
--     the bucket file_size_limit below).
--   support-attachments storage bucket — PRIVATE (public=false),
--     enforced on re-run. There is NO public URL for an attachment:
--     the API mints short-lived signed URLs (download) and signed
--     upload URLs (upload) with the service-role key, after
--     checking the caller owns the conversation (customer) or is
--     the support admin (kelshafie8743@gmail.com).
--
-- PRIVACY / RLS:
--   RLS is enabled and anon gets NOTHING (no policy, privileges
--   revoked) — a guest can never read another visitor's thread
--   through PostgREST or Realtime; guest access goes only through
--   /api/support/*, which scopes every query to the caller's own
--   visitor_id / verified email with the service-role key.
--   The only authenticated policy is the support admin
--   (kelshafie8743@gmail.com) — that is what lets the admin inbox
--   receive Realtime events. service_role bypasses RLS by design
--   (server endpoints only).
--
-- IDEMPOTENT: safe to re-run. CREATE TABLE/INDEX IF NOT EXISTS,
-- ADD COLUMN IF NOT EXISTS, DROP POLICY IF EXISTS + CREATE POLICY,
-- bucket upsert that ENFORCES public=false, realtime adds guarded
-- by pg_publication_tables. Re-running never deletes messages.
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
  add column if not exists customer_avatar_url text;
-- Backfill Google avatar for existing conversations.
update public.support_conversations c set customer_avatar_url = u.avatar
from public.user_profiles u
where c.customer_avatar_url is null and u.avatar is not null
  and lower(c.customer_email) = u.email;
alter table public.support_conversations
  add column if not exists customer_email text;
alter table public.support_conversations
  add column if not exists customer_phone text;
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
-- VERIFICATION (run separately in the SQL Editor after applying):
--
-- -- (a) Tables + RLS on.
-- select relname, relrowsecurity from pg_class
--  where relname in ('support_conversations', 'support_messages');
-- -- EXPECTED: both rows, relrowsecurity = true.
--
-- -- (b) Bucket is PRIVATE with the 10MB limit.
-- select id, public, file_size_limit from storage.buckets
--  where id = 'support-attachments';
-- -- EXPECTED: public = false, file_size_limit = 10485760.
--
-- -- (c) Policies: support admin only, nothing for anon.
-- select tablename, policyname, roles from pg_policies
--  where tablename in ('support_conversations', 'support_messages')
--     or (tablename = 'objects' and policyname like 'support admin%');
-- -- EXPECTED: 2 table policies + 4 storage policies, all
-- -- roles = {authenticated}; no anon policy anywhere.
--
-- -- (d) Realtime publication carries both tables.
-- select tablename from pg_publication_tables
--  where pubname = 'supabase_realtime'
--    and tablename in ('support_conversations', 'support_messages');
-- -- EXPECTED: both tables.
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
