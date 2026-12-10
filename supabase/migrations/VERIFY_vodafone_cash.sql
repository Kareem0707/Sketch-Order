-- VERIFY ONLY — read-only check, NOT a migration. Do NOT "apply" this
-- as a schema change: it only reads the live database and reports.
-- It confirms the Vodafone Cash migration
-- (supabase/migrations/20261207_payment_method_vodafone_cash.sql) really
-- landed on the live DB: the website_orders payment_method check
-- constraint must allow 'vodafone_cash', otherwise new Vodafone Cash
-- orders are rejected by the database.
--
-- HOW TO RUN (parent / Kareem, in the Supabase dashboard):
--   1. Open https://supabase.com/dashboard/project/lztlwvpkenouovafsvzq
--   2. Left menu -> SQL Editor -> New query
--   3. Paste this whole file and click Run.
--   4. Read the two result tables and compare with EXPECTED below.
-- Nothing is written, updated or deleted by this script.

-- (1) The check-constraint definition on website_orders.payment_method.
--     EXPECTED: 1 row, check_clause reads
--     "payment_method IN ('instapay', 'vodafone_cash')" (or the
--     equivalent "(payment_method = 'instapay' OR payment_method =
--     'vodafone_cash')"). If it only lists 'instapay', the 2026-12-07
--     migration was never applied — run that migration file first.
select conname as constraint_name,
       pg_get_constraintdef(oid) as check_clause
  from pg_constraint
 where conrelid = 'public.website_orders'::regclass
   and contype = 'c'
   and conname = 'website_orders_payment_method_check';

-- (2) Count of website orders by payment_method.
--     EXPECTED: one row per method present. 'vodafone_cash' rows prove
--     the new method is actually being stored; zero rows for it only
--     means no client has picked it yet, NOT that the constraint is
--     wrong — check (1) is the decisive one.
select payment_method, count(*) as orders
  from public.website_orders
 group by payment_method
 order by payment_method;

-- (3) Same check for tenant_orders (customer orders inside a live
--     store), for completeness.
--     EXPECTED: check_clause lists 'cash_on_delivery', 'instapay' and
--     'vodafone_cash'.
select conname as constraint_name,
       pg_get_constraintdef(oid) as check_clause
  from pg_constraint
 where conrelid = 'public.tenant_orders'::regclass
   and contype = 'c'
   and pg_get_constraintdef(oid) ilike '%payment_method%';
