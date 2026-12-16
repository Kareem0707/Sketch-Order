-- Sketch Order — Final closure Pass B (2026-12-16)
-- ============================================================
-- MODULE2 Pass B security/business: F1 F2/DB-19 F3 F6 F7 F9 F10
-- DB-09 DB-10 DB-11 DB-13 DB-15 DB-16 DB-17 DB-18 DB-20 DB-21
-- DB-22 DB-26 DB-27.
-- Idempotent, additive, zero data loss: no table/row dropped or
-- deleted (expired rate-limit rows are pruned by design, DB-19).
-- Run AFTER final-closure-pass-a.sql. Code for this pass must be
-- deployed with/before this file (likes API, canonical claim).
-- ============================================================

-- ============================================================
-- DB-09: archive/reject must not kill a slug-reused new store.
-- Tenant update is bound to the order's canonical owner; a store
-- now owned by someone else is left untouched.
-- ============================================================
do $$
begin
  if to_regclass('public.website_orders') is null
     or to_regclass('public.tenant_stores') is null then
    raise notice 'pass-b DB-09: core tables missing, skipping';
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
    begin
      select * into o from public.website_orders
       where display_id = p_order_code for update;
      if not found then
        return jsonb_build_object('ok', false, 'error', 'not_found');
      end if;
      if o.status <> 'pending_review' then
        return jsonb_build_object('ok', false, 'error', 'not_pending',
                                  'status', o.status,
                                  'store_slug', o.subdomain);
      end if;
      update public.website_orders
         set status = 'rejected', rejection_reason = p_reason
       where id = o.id and status = 'pending_review';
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

  execute $sql$
    create or replace function public.archive_order_sync(p_order_code text)
    returns jsonb
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    declare
      o public.website_orders%rowtype;
      v_store_touched boolean := false;
    begin
      select * into o from public.website_orders
       where display_id = p_order_code for update;
      if not found then
        update public.admin_orders
           set status = 'archived', updated_at = now()
         where order_code = p_order_code and status <> 'archived';
        if found then
          return jsonb_build_object('ok', true, 'order_code', p_order_code,
                                    'status', 'archived',
                                    'mirror_only', true);
        end if;
        if exists (select 1 from public.admin_orders
                    where order_code = p_order_code) then
          return jsonb_build_object('ok', true, 'order_code', p_order_code,
                                    'status', 'archived',
                                    'already_archived', true);
        end if;
        return jsonb_build_object('ok', false, 'error', 'not_found');
      end if;
      if o.status = 'archived' then
        return jsonb_build_object('ok', true, 'order_code', o.display_id,
                                  'store_slug', o.subdomain,
                                  'status', 'archived',
                                  'already_archived', true);
      end if;
      update public.website_orders set status = 'archived'
       where id = o.id and status <> 'archived';
      update public.admin_orders
         set status = 'archived', updated_at = now()
       where order_code = o.display_id;
      -- DB-09 owner-epoch guard: never archive a reused slug's
      -- new owner's store when archiving the old owner's order.
      update public.tenant_stores
         set status = 'archived', is_live = false
       where subdomain = o.subdomain
         and (
           coalesce(btrim(o.customer_email), '') = ''
           or public.canonical_email(owner_email)
              = public.canonical_email(o.customer_email)
         );
      v_store_touched := found;
      return jsonb_build_object('ok', true, 'order_code', o.display_id,
                                'store_slug', o.subdomain,
                                'status', 'archived',
                                'store_touched', v_store_touched);
    end;
    $fn$;
    revoke all on function public.archive_order_sync(text)
      from public, anon, authenticated;
    grant execute on function public.archive_order_sync(text)
      to service_role;
  $sql$;
end $$;

-- ============================================================
-- DB-11: canonical sole claim identity.
-- owner_canonical_email on referral_template_claims, backfilled,
-- unique (one claim row per canonical owner). Existing duplicate
-- alias rows: keep the row with the most milestones_claimed as
-- canonical owner_email; others keep their data but lose the
-- canonical key (never deleted — zero data loss) so the unique
-- index can build and no second reward can be minted.
-- ============================================================
do $$
begin
  if to_regclass('public.referral_template_claims') is null then
    raise notice 'pass-b DB-11: referral_template_claims missing';
    return;
  end if;
  execute 'alter table public.referral_template_claims
             add column if not exists owner_canonical_email text';
  execute $sql$
    update public.referral_template_claims
       set owner_canonical_email = public.canonical_email(owner_email)
     where owner_canonical_email is null
       and public.canonical_email(owner_email) is not null
  $sql$;
  -- De-duplicate canonical keys without deleting rows.
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'referral_template_claims'
       and column_name = 'milestones_claimed'
  ) then
    execute $sql$
      with ranked as (
        select ctid,
               row_number() over (
                 partition by owner_canonical_email
                 order by coalesce(milestones_claimed, 1) desc,
                          claimed_at desc nulls last
               ) as rn
          from public.referral_template_claims
         where owner_canonical_email is not null
      )
      update public.referral_template_claims c
         set owner_canonical_email = null
        from ranked r
       where c.ctid = r.ctid and r.rn > 1
    $sql$;
  else
    execute $sql$
      with ranked as (
        select ctid,
               row_number() over (
                 partition by owner_canonical_email
                 order by claimed_at desc nulls last
               ) as rn
          from public.referral_template_claims
         where owner_canonical_email is not null
      )
      update public.referral_template_claims c
         set owner_canonical_email = null
        from ranked r
       where c.ctid = r.ctid and r.rn > 1
    $sql$;
  end if;
  execute 'create unique index if not exists
             referral_template_claims_owner_canonical_unique_idx
             on public.referral_template_claims (owner_canonical_email)
             where owner_canonical_email is not null';
end $$;

-- ============================================================
-- F2 / DB-19: rate-limit prune. Expired rows are deleted
-- opportunistically inside check_api_rate_limit (bounded batch,
-- indexed by expires_at) plus a callable prune function.
-- ============================================================
do $$
begin
  if to_regclass('public.api_rate_limits') is null then
    raise notice 'pass-b DB-19: api_rate_limits missing';
    return;
  end if;
  execute 'create index if not exists api_rate_limits_expires_idx
             on public.api_rate_limits (expires_at)';
  execute $sql$
    create or replace function public.prune_api_rate_limits(
      p_batch integer default 5000
    ) returns integer
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    declare
      v_deleted integer;
    begin
      delete from public.api_rate_limits
       where key in (
         select key from public.api_rate_limits
          where expires_at < now() - interval '1 day'
          limit greatest(1, least(coalesce(p_batch, 5000), 50000))
       );
      get diagnostics v_deleted = row_count;
      return v_deleted;
    end;
    $fn$;
    revoke all on function public.prune_api_rate_limits(integer)
      from public, anon, authenticated;
    grant execute on function public.prune_api_rate_limits(integer)
      to service_role;
  $sql$;
end $$;

-- check_api_rate_limit: same contract, plus bounded prune.
do $$
begin
  if to_regclass('public.api_rate_limits') is null then
    return;
  end if;
  execute $sql$
    create or replace function public.check_api_rate_limit(
      p_key text,
      p_limit integer,
      p_window_sec integer
    )
    returns table (allowed boolean, remaining integer, retry_after_sec integer)
    language plpgsql
    security definer
    set search_path = public
    as $fn$
    declare
      v_now timestamptz := now();
      v_count integer;
      v_start timestamptz;
    begin
      if p_key is null or btrim(p_key) = ''
         or p_limit < 1 or p_window_sec < 1 then
        return query select false, 0, greatest(p_window_sec, 1);
        return;
      end if;
      -- DB-19 opportunistic prune (~1/256 calls, bounded).
      if (abs(hashtext(p_key)) % 256) = 0 then
        delete from public.api_rate_limits
         where key in (
           select key from public.api_rate_limits
            where expires_at < v_now - interval '1 day'
            limit 1000
         );
      end if;
      insert into public.api_rate_limits as rl
        (key, window_start, hit_count, updated_at, expires_at)
      values (p_key, v_now, 1, v_now,
              v_now + make_interval(secs => p_window_sec))
      on conflict (key) do update
        set hit_count = case
              when rl.window_start + make_interval(secs => p_window_sec) <= v_now then 1
              else rl.hit_count + 1
            end,
            window_start = case
              when rl.window_start + make_interval(secs => p_window_sec) <= v_now then v_now
              else rl.window_start
            end,
            expires_at = case
              when rl.window_start + make_interval(secs => p_window_sec) <= v_now
                then v_now + make_interval(secs => p_window_sec)
              else rl.expires_at
            end,
            updated_at = v_now
      returning rl.hit_count, rl.window_start into v_count, v_start;
      return query select
        v_count <= p_limit,
        greatest(p_limit - v_count, 0),
        case when v_count <= p_limit then 0
             else greatest(
               1,
               ceil(extract(epoch from
                 (v_start + make_interval(secs => p_window_sec) - v_now)
               ))::integer
             )
        end;
    end;
    $fn$;
    revoke all on function public.check_api_rate_limit(text, integer, integer)
      from public, anon, authenticated;
    grant execute on function public.check_api_rate_limit(text, integer, integer)
      to service_role;
  $sql$;
end $$;

-- ============================================================
-- DB-20: template likes are API-only. Revoke direct anon/
-- authenticated EXECUTE on toggle_template_like; the service
-- role (POST /api/template-like) is the only caller. Stats stay
-- publicly readable (aggregate counts only).
-- ============================================================
do $$
begin
  if to_regprocedure('public.toggle_template_like(text,text,boolean)')
       is not null then
    execute 'revoke all on function
               public.toggle_template_like(text, text, boolean)
               from public, anon, authenticated';
    execute 'grant execute on function
               public.toggle_template_like(text, text, boolean)
               to service_role';
  end if;
end $$;

-- ============================================================
-- DB-21: merchant_referrals empty-email policy hole. An empty
-- JWT email must never match empty-owner rows; admin arm uses
-- is_platform_admin() (single-email predicate).
-- ============================================================
do $$
begin
  if to_regclass('public.merchant_referrals') is null then
    raise notice 'pass-b DB-21: merchant_referrals missing';
    return;
  end if;
  execute 'alter table public.merchant_referrals
             enable row level security';
  execute 'revoke all on public.merchant_referrals from anon';
  execute 'drop policy if exists "owner read own merchant_referrals"
             on public.merchant_referrals';
  execute $sql$
    create policy "owner read own merchant_referrals"
      on public.merchant_referrals
      for select to authenticated
      using (
        coalesce(btrim(auth.jwt() ->> 'email'), '') <> ''
        and lower(btrim(coalesce(referrer_owner_email, '')))
            = lower(btrim(auth.jwt() ->> 'email'))
      )
  $sql$;
  execute 'drop policy if exists "admin full access merchant_referrals"
             on public.merchant_referrals';
  execute $sql$
    create policy "admin full access merchant_referrals"
      on public.merchant_referrals
      for all to authenticated
      using (public.is_platform_admin())
      with check (public.is_platform_admin())
  $sql$;
end $$;

-- ============================================================
-- DB-22: direct owner status PATCH cannot bypass transitions,
-- legacy stock RPCs are service-only, counters reverse on cancel.
-- ============================================================
do $$
begin
  if to_regclass('public.tenant_orders') is null then
    raise notice 'pass-b DB-22: tenant_orders missing';
    return;
  end if;

  -- Status graph for non-privileged (owner direct) writers:
  -- forward only; cancel/un-cancel go through the API (stock +
  -- counters). Privileged = service role / platform admin.
  execute $sql$
    create or replace function public.passb_guard_tenant_order_status()
    returns trigger
    language plpgsql
    set search_path = public
    as $fn$
    begin
      if new.status is not distinct from old.status then
        return new;
      end if;
      if public.wave0_is_privileged() then
        return new;
      end if;
      if (old.status = 'new' and new.status = 'confirmed')
         or (old.status = 'confirmed' and new.status = 'shipped')
         or (old.status = 'shipped' and new.status = 'delivered') then
        return new;
      end if;
      raise exception
        'tenant_orders: status transition % -> % must go through the merchant order-status API',
        old.status, new.status
        using errcode = '42501';
    end;
    $fn$;
    revoke all on function public.passb_guard_tenant_order_status()
      from public, anon, authenticated;
    drop trigger if exists passb_guard_tenant_order_status
      on public.tenant_orders;
    create trigger passb_guard_tenant_order_status
      before update of status on public.tenant_orders
      for each row
      execute function public.passb_guard_tenant_order_status();
  $sql$;

  -- Counters: cancel reverses exactly once, un-cancel re-adds.
  -- SECURITY DEFINER so the tenant_stores counter guard (which
  -- forbids owner decreases) sees a privileged writer.
  if to_regclass('public.tenant_stores') is not null then
    execute $sql$
      create or replace function public.passb_sync_store_counters()
      returns trigger
      language plpgsql
      security definer
      set search_path = public
      as $fn$
      begin
        if old.status is distinct from 'cancelled'
           and new.status = 'cancelled' then
          update public.tenant_stores
             set orders_count = greatest(coalesce(orders_count, 0) - 1, 0),
                 sales_total = greatest(
                   coalesce(sales_total, 0) - coalesce(new.total_amount, 0), 0)
           where subdomain = new.tenant_subdomain;
        elsif old.status = 'cancelled'
              and new.status is distinct from 'cancelled' then
          update public.tenant_stores
             set orders_count = coalesce(orders_count, 0) + 1,
                 sales_total = coalesce(sales_total, 0)
                               + coalesce(new.total_amount, 0)
           where subdomain = new.tenant_subdomain;
        end if;
        return new;
      end;
      $fn$;
      revoke all on function public.passb_sync_store_counters()
        from public, anon, authenticated;
      drop trigger if exists passb_sync_store_counters
        on public.tenant_orders;
      create trigger passb_sync_store_counters
        after update of status on public.tenant_orders
        for each row
        execute function public.passb_sync_store_counters();
    $sql$;
  end if;
end $$;

-- Legacy deduct/restore_stock: arbitrary/negative qty phantom
-- stock for authenticated callers. Service-role only now; the
-- portal stock flow is the merchant order-status API. (The
-- best-effort merchantOsSync RPC call degrades to 'failed'/local
-- reporting — it never blocked the status flow.)
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('deduct_stock', 'restore_stock')
  loop
    execute format(
      'revoke all on function %s from public, anon, authenticated', r.sig);
    execute format('grant execute on function %s to service_role', r.sig);
  end loop;
end $$;

-- ============================================================
-- DB-26: promo redemption idempotency is enforced by the unique
-- order_code (already present) — re-assert + service-only RPC.
-- ============================================================
do $$
begin
  if to_regclass('public.promo_redemptions') is not null then
    execute 'create unique index if not exists
               promo_redemptions_order_code_unique_idx
               on public.promo_redemptions (order_code)';
  end if;
  if to_regprocedure('public.redeem_promo_code_for_order(text,text)')
       is not null then
    execute 'revoke all on function
               public.redeem_promo_code_for_order(text, text)
               from public, anon, authenticated';
    execute 'grant execute on function
               public.redeem_promo_code_for_order(text, text)
               to service_role';
  end if;
end $$;

-- ============================================================
-- DB-27: canonical_email search_path pinned, trigger functions
-- not client-executable, default privileges tightened.
-- ============================================================
do $$
begin
  if to_regprocedure('public.canonical_email(text)') is not null then
    execute 'alter function public.canonical_email(text)
               set search_path = public, pg_temp';
    execute 'revoke all on function public.canonical_email(text)
               from public, anon, authenticated';
    execute 'grant execute on function public.canonical_email(text)
               to service_role';
  end if;
end $$;

-- Trigger functions (return type trigger) are never API surface:
-- revoke client EXECUTE on every one in public.
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prorettype = 'pg_catalog.trigger'::regtype
  loop
    execute format(
      'revoke all on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;

-- Future postgres-created functions/tables in public are not
-- world-accessible by default; grant explicitly per migration.
do $$
begin
  begin
    execute 'alter default privileges for role postgres in schema public
               revoke execute on functions from public';
  exception when others then
    raise notice 'pass-b DB-27: default function privileges: %', sqlerrm;
  end;
  begin
    execute 'alter default privileges for role postgres in schema public
               revoke all on tables from public';
  exception when others then
    raise notice 'pass-b DB-27: default table privileges: %', sqlerrm;
  end;
end $$;

-- ============================================================
-- DB-15 enabler: owner_canonical_email readable through the
-- owner view is Pass A territory; ensure the generated column +
-- index exist on the base table for canonical owner lookups.
-- ============================================================
do $$
begin
  if to_regclass('public.tenant_stores') is not null then
    begin
      execute 'alter table public.tenant_stores
                 add column if not exists owner_canonical_email text
                 generated always as
                   (public.canonical_email(owner_email)) stored';
    exception when others then
      raise notice 'pass-b DB-15: owner_canonical_email: %', sqlerrm;
    end;
    execute 'create index if not exists
               tenant_stores_owner_canonical_idx
               on public.tenant_stores (owner_canonical_email)';
  end if;
end $$;

notify pgrst, 'reload schema';
