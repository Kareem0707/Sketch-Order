-- Migration: close the website_orders RLS hole (2026-12-10).
--
-- PROBLEM: `authenticated` held a BROAD UPDATE grant on website_orders
-- and the "authenticated can attach receipt to website order" policy is
-- using(true) — so ANY signed-in merchant could rewrite ANY website
-- order (status, amount, subdomain, ...), not just attach a receipt.
--
-- FIX (matches the anon pattern already in schema.sql): revoke the broad
-- authenticated UPDATE grant and grant only the three receipt columns.
-- The admin full-access POLICY is untouched (RLS still gates rows to the
-- two admin emails), but a grant is role-wide and the admin signs in as
-- `authenticated` too — so the admin's own approve/cancel updates go
-- through the SECURITY DEFINER function below instead of a direct
-- UPDATE. The app code (updateWebsiteOrderStatus) calls that function
-- and falls back to a direct UPDATE until this migration is applied, so
-- apply this BEFORE pushing code that depends on it — or any time, since
-- the fallback keeps the old path working until then.
--
-- HOW TO APPLY (parent / Kareem, in the Supabase dashboard):
--   1. Open https://supabase.com/dashboard/project/lztlwvpkenouovafsvzq
--   2. Left menu -> SQL Editor -> New query
--   3. Paste this whole file and click Run.
--   4. Re-run the VERIFICATION queries at the bottom of this file in a
--      second query tab and confirm the expected output (see comments).
-- Safe to re-run: every statement is idempotent (REVOKE / GRANT /
-- CREATE OR REPLACE are safe to repeat; there is no DROP of live data).

-- 1) Column-restricted UPDATE for `authenticated` (receipt attach only).
revoke update on public.website_orders from authenticated;
grant select, insert, delete on public.website_orders to authenticated;
grant update (receipt_path, receipt_name, receipt_uploaded_at) on public.website_orders to authenticated;

-- 2) Admin-only status updates via SECURITY DEFINER function.
--    Bypasses RLS + the column grant; refuses non-admin JWT emails.
create or replace function public.admin_update_website_order_status(p_order_id uuid, p_status text, p_approved_at timestamptz default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if (auth.jwt() ->> 'email') not in ('karimo07zsc@gmail.com', 'kelshafie8743@gmail.com') then
    raise exception 'not admin';
  end if;
  update public.website_orders
     set status = p_status,
         approved_at = coalesce(p_approved_at, approved_at)
   where id = p_order_id;
  return found;
end;
$$;
revoke execute on function public.admin_update_website_order_status(uuid, text, timestamptz) from public;
grant execute on function public.admin_update_website_order_status(uuid, text, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- VERIFICATION (run separately in the SQL Editor after applying):
--
-- -- (a) The authenticated UPDATE grant must list ONLY the 3 receipt
-- --     columns (no row with privilege_type = 'UPDATE' and
-- --     column_name IS NULL for grantee = 'authenticated').
-- select grantee, privilege_type, column_name
--   from information_schema.role_column_grants
--  where table_schema = 'public'
--    and table_name = 'website_orders'
--    and grantee = 'authenticated'
--    and privilege_type = 'UPDATE'
--  order by column_name;
-- -- EXPECTED: exactly 3 rows — receipt_name, receipt_path,
-- -- receipt_uploaded_at. If a row with column_name NULL appears, the
-- -- broad UPDATE grant is still there: re-run step 1 above.
--
-- -- (b) The admin function exists and is executable by authenticated.
-- select p.proname, p.prosecdef as is_security_definer
--   from pg_proc p
--   join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'public'
--    and p.proname = 'admin_update_website_order_status';
-- -- EXPECTED: 1 row, is_security_definer = true.
--
-- -- (c) The admin full-access policy is still there, email-checked.
-- select policyname, cmd, qual, with_check
--   from pg_policies
--  where schemaname = 'public'
--    and tablename = 'website_orders'
--    and policyname = 'admin full access website_orders';
-- -- EXPECTED: 1 row, cmd = 'ALL', qual/with_check mention
-- -- karimo07zsc@gmail.com and kelshafie8743@gmail.com.
--
-- -- (d) Smoke test (admin only): after applying, approve/cancel one
-- --     website order from the admin panel and confirm the status
-- --     changes; a signed-in merchant must NOT be able to change
-- --     another order's status (their update is denied).
-- ---------------------------------------------------------------------------
