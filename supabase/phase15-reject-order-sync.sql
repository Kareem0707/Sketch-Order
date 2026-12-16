-- Sketch Order — Phase 1.5 reject_order_sync fix (2026-12-16)
-- ============================================================
-- For Kareem to run in the Supabase SQL editor. Additive
-- create-or-replace only: no table/row dropped or deleted, no
-- support chat / backup / order data touched. The server
-- fallback in api/_lib/handlers/admin-orders.ts already handles
-- all of this without this file; this makes the atomic RPC path
-- correct too.
--
-- Fixes vs final-closure-pass-b.sql reject_order_sync:
--   1. Case-insensitive order-code match: upper(display_id) =
--      upper(p_order_code) (a case-variant code no longer
--      verdicts not_found).
--   2. Pending spellings: status in ('pending_review','pending')
--      (legacy 'pending' rows are rejectable; genuinely
--      non-pending still verdicts not_pending).
--   3. Mirror-only branch (like archive_order_sync): no
--      website_orders row but an admin_orders mirror exists ->
--      mirror -> rejected + reason, store suspended (owner
--      guard), returns ok with mirror_only:true instead of
--      not_found. A non-pending mirror verdicts not_pending.
-- ============================================================

do $$
begin
  if to_regclass('public.website_orders') is null
     or to_regclass('public.admin_orders') is null
     or to_regclass('public.tenant_stores') is null then
    raise notice 'phase15 reject_order_sync: core tables missing, skipping';
    return;
  end if;

  execute $sql$
    create or replace function public.reject_order_sync(
      p_order_code text,
      p_reason text default null
    ) returns jsonb
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    declare
      o public.website_orders%rowtype;
      m public.admin_orders%rowtype;
    begin
      select * into o from public.website_orders
       where upper(display_id) = upper(p_order_code) for update;
      if not found then
        -- Mirror-only: admin_orders row without a website_orders
        -- row (e.g. legacy/imported mirror). Reject the mirror.
        select * into m from public.admin_orders
         where upper(order_code) = upper(p_order_code) for update;
        if not found then
          return jsonb_build_object('ok', false, 'error', 'not_found');
        end if;
        if m.status not in ('pending_review', 'pending') then
          return jsonb_build_object('ok', false, 'error', 'not_pending',
                                    'status', m.status,
                                    'store_slug', m.store_slug,
                                    'mirror_only', true);
        end if;
        update public.admin_orders
           set status = 'rejected',
               rejection_reason = p_reason,
               updated_at = now()
         where id = m.id and status in ('pending_review', 'pending');
        -- DB-09 owner-epoch guard (same as the main branch).
        if m.store_slug is not null then
          update public.tenant_stores
             set status = 'suspended', is_live = false,
                 rejection_reason = p_reason
           where subdomain = m.store_slug and status <> 'active'
             and (
               coalesce(btrim(m.customer_email), '') = ''
               or public.canonical_email(owner_email)
                  = public.canonical_email(m.customer_email)
             );
        end if;
        return jsonb_build_object('ok', true, 'order_code', m.order_code,
                                  'store_slug', m.store_slug,
                                  'status', 'rejected',
                                  'mirror_only', true);
      end if;
      if o.status not in ('pending_review', 'pending') then
        return jsonb_build_object('ok', false, 'error', 'not_pending',
                                  'status', o.status,
                                  'store_slug', o.subdomain);
      end if;
      update public.website_orders
         set status = 'rejected', rejection_reason = p_reason
       where id = o.id and status in ('pending_review', 'pending');
      insert into public.admin_orders (
        order_code, customer_name, customer_email, customer_phone,
        store_name, store_slug, plan_id, template_slug, amount_egp,
        payment_method, status, rejection_reason
      ) values (
        o.display_id, o.client_name, o.customer_email, o.whatsapp_number,
        o.brand_name, o.subdomain,
        case o.selected_plan when 'standard' then 'economy'
             when 'pro' then 'pro' else 'custom_3d' end,
        o.template_id, o.amount, o.payment_method, 'rejected', p_reason
      )
      on conflict (order_code) do update
        set status = 'rejected',
            rejection_reason = excluded.rejection_reason,
            updated_at = now();
      -- DB-09 owner-epoch guard.
      update public.tenant_stores
         set status = 'suspended', is_live = false,
             rejection_reason = p_reason
       where subdomain = o.subdomain and status <> 'active'
         and (
           coalesce(btrim(o.customer_email), '') = ''
           or public.canonical_email(owner_email)
              = public.canonical_email(o.customer_email)
         );
      return jsonb_build_object('ok', true, 'order_code', o.display_id,
                                'store_slug', o.subdomain,
                                'status', 'rejected');
    end;
    $fn$;
    revoke all on function public.reject_order_sync(text, text)
      from public, anon, authenticated;
    grant execute on function public.reject_order_sync(text, text)
      to service_role;
  $sql$;
end $$;
