-- Vodafone Cash orders were recorded as 'instapay' because website_orders
-- only allowed 'instapay' (check constraint) and the app hardcoded it.
-- Run this ONCE on the live Supabase DB (SQL Editor) while Kareem is
-- present, BEFORE pushing the code fix — otherwise the new code's
-- 'vodafone_cash' inserts will be rejected by the old constraint.
-- Existing rows are all 'instapay', so nothing already stored changes.
alter table public.website_orders
  drop constraint if exists website_orders_payment_method_check;
alter table public.website_orders
  add constraint website_orders_payment_method_check
  check (payment_method in ('instapay', 'vodafone_cash'));
