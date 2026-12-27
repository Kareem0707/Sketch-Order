-- Sketch Order — partner payout details + transfer-reference image.
-- Additive/idempotent. Code also falls back to partner_notes encoding
-- and promo_coupon_payouts.reference path before this is applied.
begin;

alter table public.admin_promo_codes
  add column if not exists partner_payout_method text;
alter table public.admin_promo_codes
  add column if not exists partner_payout_number text;
alter table public.promo_coupon_payouts
  add column if not exists reference_image_path text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'admin_promo_codes_partner_payout_method_check'
      and conrelid = 'public.admin_promo_codes'::regclass
  ) then
    alter table public.admin_promo_codes
      add constraint admin_promo_codes_partner_payout_method_check
      check (partner_payout_method is null or partner_payout_method in ('instapay', 'vodafone_cash'));
  end if;
end $$;

commit;
notify pgrst, 'reload schema';
