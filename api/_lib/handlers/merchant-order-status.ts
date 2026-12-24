// Sketch Order — WAVE 1 merchant order-status (2026-12-16,
// FLOW-43/44/46).
//   POST /api/merchant/order-status
//   { subdomain, orderId (display id), orderUuid?, status }
//   Authorization: Bearer <Supabase session> and/or { credential }
//   (Google ID token) — verified server-side; the caller must own
//   the store (tenant_stores.owner_email) or be the platform admin.
//
// Stock semantics (checkout deducts at placement):
//   stock_state='deducted'  — quantities are out of the catalog.
//   stock_state='restored'  — a cancel put them back, exactly once.
//   target deducted = status !== 'cancelled'.
// So confirm/ship/deliver/back-to-new never move stock for a
// checkout order, cancel restores once, and un-cancelling
// re-deducts (failing cleanly when stock no longer covers it —
// no clamp-at-zero phantom stock, FLOW-44). Legacy orders without
// stock_state keep the old reading: deducted iff status was
// confirmed/shipped/delivered (or stock_applied=true).
//
// Preferred path: the transition_store_order_status RPC (Wave 0
// SQL, section 12) — one DB transaction, same stock semantics as
// the fallback below (deducted unless cancelled; legacy rows with
// stock_state NULL read as deducted iff confirmed/shipped/
// delivered or stock_applied). Actual SQL signature:
//   transition_store_order_status(
//     p_store_slug text, p_order_id text,  -- uuid or display_id
//     p_new_status text) returns jsonb  -- {ok, ...}
// A deduct the catalog cannot cover raises in the RPC (no clamp),
// exactly like applyStockExact in the fallback.
// When the function does not exist yet (PGRST202/42883), the
// fallback below performs the same transition with service-role
// CAS writes: stock move via conditional store_config update,
// then a conditional order-row update keyed on the previous
// status+stock_state; losing either race compensates and answers
// a conflict with the authoritative order — never a silent
// partial state (FLOW-46). The response always carries the
// authoritative order + catalog products for the portal UI.
import {
  envNotConfiguredBody,
  isPlatformAdminEmail,
  isSameOrigin,
  parseBody,
  str,
  supabaseRest,
  supabaseServiceConfig,
  verifyUser,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import { canonicalizeEmail } from '../../../config/referral.ts';
import {
  applyStockExact,
  appendInventoryLogs,
  casUpdateStore,
  configStampOfRow,
  fetchStoreRow,
  fetchTenantOrder,
  orderEpochMatchesStore,
  freshConfigStamp,
  isAmbiguousRestFailure,
  isEconomyRow,
  obj,
  orderRowToClient,
  probeCasStamp,
  probeTenantOrder,
  productsOf,
  type InventoryLog,
  type OrderLineInput,
  type Row,
} from '../store-order-core.ts';

const STATUSES = ['new', 'confirmed', 'shipped', 'delivered', 'cancelled'];
// Integrator matrix (2026-12-24), mirrored in src/lib/merchantOs.ts
// and supabase/dual-commerce-hardening.sql. 'new' = pending.
const TRANSITIONS: Record<string, readonly string[]> = {
  new: ['confirmed', 'shipped', 'cancelled'],
  confirmed: ['shipped', 'delivered', 'cancelled'],
  shipped: ['delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
};
const canTransition = (from: string, to: string): boolean =>
  from === to || (TRANSITIONS[from]?.includes(to) ?? false);
const LEGACY_DEDUCTED = ['confirmed', 'shipped', 'delivered'];

const fail = (
  res: ApiResponse,
  status: number,
  errorCode: string,
  messageAr: string,
  extra: Row = {},
): void => {
  res.status(status).json({ ok: false, errorCode, messageAr, ...extra });
};

const linesOf = (orderRow: Row): OrderLineInput[] =>
  (Array.isArray(orderRow.items) ? orderRow.items : [])
    .map((raw) => {
      const item = obj(raw);
      const quantity = Number(item.quantity);
      return {
        productId: str(item.id ?? item.productId, 160),
        quantity: Number.isInteger(quantity) && quantity > 0 ? quantity : 0,
        selectedSize: str(item.selectedSize, 80) || undefined,
        selectedColor: str(item.selectedColor, 80) || undefined,
      };
    })
    .filter((line) => line.productId && line.quantity > 0);

const isDeducted = (orderRow: Row): boolean => {
  const state = str(orderRow.stock_state, 20);
  // 'applied' is the pre-alignment Wave 0 vocabulary for 'deducted'.
  if (state === 'deducted' || state === 'applied') return true;
  if (state === 'restored' || state === 'none') return false;
  // Legacy row (stock_state NULL / 'not_applied' / unknown): no
  // recorded stock state, so read it the old way — the old portal
  // deducted on confirm, never at placement.
  if (orderRow.stock_applied === true) return true;
  return LEGACY_DEDUCTED.includes(str(orderRow.status, 40));
};

async function authoritative(
  cfg: SupabaseConfig,
  subdomain: string,
  displayId: string,
): Promise<{ order: Row | null; products: Row[] }> {
  const [orderRow, storeRow] = await Promise.all([
    fetchTenantOrder(cfg, subdomain, { displayId }),
    fetchStoreRow(cfg, subdomain),
  ]);
  return {
    order:
      orderRow && orderEpochMatchesStore(orderRow, storeRow)
        ? orderRowToClient(orderRow)
        : null,
    products: storeRow ? (productsOf(storeRow) as Row[]) : [],
  };
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (!isSameOrigin(req)) {
    fail(res, 403, 'cross_origin', 'طلب من مصدر غير مسموح.');
    return;
  }
  if (req.method !== 'POST') {
    fail(res, 405, 'method_not_allowed', 'طريقة الطلب مش مدعومة.');
    return;
  }
  const cfg = supabaseServiceConfig();
  if (!cfg) {
    res.status(503).json(envNotConfiguredBody());
    return;
  }
  const body = parseBody(req);
  if (!body) {
    fail(res, 400, 'malformed', 'بيانات الطلب مش سليمة.');
    return;
  }
  const subdomain = str(body.subdomain ?? body.storeSlug ?? body.slug, 80).toLowerCase();
  const orderId = str(body.orderId ?? body.displayId, 60);
  const orderUuid = str(body.orderUuid ?? body.uuid, 60);
  const newStatus = str(body.status ?? body.newStatus, 40);
  if (!subdomain || (!orderId && !orderUuid) || !STATUSES.includes(newStatus)) {
    fail(res, 400, 'validation', 'بيانات تغيير حالة الطلب مش سليمة.');
    return;
  }

  try {
    const user = await verifyUser(req, body);
    if (!user) {
      fail(res, 401, 'auth_required', 'سجّل دخولك بحساب صاحب المتجر الأول.');
      return;
    }
    if (!(await enforceRateLimit(req, res, { bucket: 'merchant-order-status', limit: 120, windowSec: 60, identity: user.email }))) return;
    const storeRow = await fetchStoreRow(cfg, subdomain);
    if (!storeRow) {
      fail(res, 404, 'store_not_found', 'المتجر ده مش موجود.');
      return;
    }
    const ownerEmail = str(storeRow.owner_email, 200).toLowerCase();
    if (
      canonicalizeEmail(user.email) !== canonicalizeEmail(ownerEmail) &&
      !isPlatformAdminEmail(user.email)
    ) {
      fail(res, 403, 'not_store_owner', 'الحساب ده مش صاحب المتجر — تغيير حالة الطلبات لصاحب المتجر بس.');
      return;
    }
    const orderRow = await fetchTenantOrder(
      cfg,
      subdomain,
      { displayId: orderId || undefined, uuid: orderUuid || undefined },
      storeRow,
    );
    if (!orderRow) {
      fail(res, 404, 'order_not_found', 'الطلب ده مش موجود في المتجر.');
      return;
    }
    const displayId = str(orderRow.display_id, 60) || orderId;
    // Matrix guard BEFORE the RPC/fallback: an illegal transition
    // never moves stock and never reaches the DB trigger as a 500.
    const prevStatus = str(orderRow.status, 40) === 'pending'
      ? 'new'
      : str(orderRow.status, 40);
    if (!canTransition(prevStatus, newStatus)) {
      fail(
        res,
        409,
        'transition_not_allowed',
        'تغيير حالة الطلب ده مش مسموح من الحالة الحالية — حدّث الصفحة وشوف الحالة الحالية.',
        { order: orderRowToClient(orderRow) },
      );
      return;
    }

    // ---- Preferred: atomic RPC (Wave 0 SQL section 12) ----
    // Parameter names must match the SQL function exactly —
    // PostgREST resolves by name, and a mismatch answers PGRST202,
    // which would silently route every transition to the fallback.
    const rpc = await supabaseRest(cfg, 'rpc/transition_store_order_status', {
      method: 'POST',
      body: JSON.stringify({
        p_store_slug: subdomain,
        p_order_id: displayId,
        p_new_status: newStatus,
      }),
    });
    const rpcCode = str(obj(rpc.data).code, 40);
    const rpcMissing =
      rpc.status === 404 || rpcCode === 'PGRST202' || rpcCode === '42883';
    if (!rpcMissing) {
      const verdict = obj(rpc.data);
      if (rpc.ok && verdict.ok !== false) {
        const fresh = await authoritative(cfg, subdomain, displayId);
        res.status(200).json({
          ok: true,
          via: 'rpc',
          order: fresh.order,
          products: fresh.products,
        });
        return;
      }
      if (!rpc.ok && isAmbiguousRestFailure(rpc.status)) {
        // Response lost: the RPC transaction may have COMMITTED.
        // Probe before answering — never fall back (double stock
        // move) and never claim refusal on a guess.
        const probe = await probeTenantOrder(cfg, subdomain, { displayId });
        if (probe.readable && probe.row && str(probe.row.status, 40) === newStatus) {
          const fresh = await authoritative(cfg, subdomain, displayId);
          res.status(200).json({
            ok: true,
            via: 'rpc-probe',
            order: fresh.order,
            products: fresh.products,
          });
          return;
        }
        fail(
          res,
          502,
          'transition_unknown',
          'حالة الطلب مش مؤكدة — التغيير ممكن يكون اتسجل. حدّث الصفحة وشوف الحالة الحالية قبل ما تحاول تاني.',
          { unknown: true, order: probe.row ? orderRowToClient(probe.row) : orderRowToClient(orderRow) },
        );
        return;
      }
      // The RPC exists and refused (business rule / insufficient
      // stock): surface it with the FRESH order, never retry
      // through the fallback.
      const freshRefused = await authoritative(cfg, subdomain, displayId);
      fail(
        res,
        409,
        str(verdict.error, 60) || 'transition_refused',
        str(verdict.messageAr, 300) ||
          str(obj(rpc.data).message, 300) ||
          'تغيير حالة الطلب اترفض — حدّث الصفحة وحاول تاني.',
        { order: freshRefused.order ?? orderRowToClient(orderRow), products: freshRefused.products },
      );
      return;
    }

    // ---- Fallback: service-role CAS transition ----
    // Probe-before-compensate (STEP3-4): an ambiguous write (lost
    // response) is probed for its unique stamp / target state
    // before any inverse stock move. Compensating a write that
    // actually landed corrupts stock; refusing to compensate a
    // write that definitively did not land does the same. Unknown
    // outcomes answer transition_unknown with NO compensation.
    const targetDeducted = newStatus !== 'cancelled';
    const currentDeducted = isDeducted(orderRow);
    const nextState = targetDeducted ? 'deducted' : 'restored';
    const lines = linesOf(orderRow);
    const economy = isEconomyRow(storeRow);
    let logs: InventoryLog[] = [];
    let movedProducts: Row[] | null = null;
    let stockMovedHere = false;

    const finishSuccess = async (via: string, schemaMissing = false) => {
      await appendInventoryLogs(cfg, subdomain, logs);
      const fresh = await authoritative(cfg, subdomain, displayId);
      res.status(200).json({
        ok: true,
        via,
        ...(schemaMissing ? { schemaMissing: true } : {}),
        order: fresh.order ?? orderRowToClient(orderRow),
        products: movedProducts ?? fresh.products,
        logs,
      });
    };

    const compensate = async (): Promise<'restored' | 'unknown' | 'not_needed'> => {
      if (!stockMovedHere) return 'not_needed';
      const inverse = targetDeducted ? 'restore' : 'deduct';
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const freshStore = await fetchStoreRow(cfg, subdomain);
        if (!freshStore) return 'unknown';
        const back = applyStockExact(productsOf(freshStore), lines, inverse, displayId, { economy });
        if ('errorAr' in back) return 'unknown';
        const stamp = freshConfigStamp();
        const undo = await casUpdateStore(
          cfg,
          freshStore,
          {
            ...obj(freshStore.store_config),
            products: back.products,
            configUpdatedAt: stamp,
            lastStockTransition: { orderId: displayId, target: 'compensated', at: stamp },
          },
          { salesDelta: 0, ordersDelta: 0 },
        );
        if (undo.ok) return 'restored';
        if (undo.conflict) continue;
        if (undo.ambiguous) {
          const verdict = await probeCasStamp(
            cfg, subdomain, stamp, configStampOfRow(freshStore),
          );
          if (verdict === 'landed') return 'restored';
          if (verdict === 'absent') continue;
          return 'unknown';
        }
        return 'unknown';
      }
      return 'unknown';
    };

    if (targetDeducted !== currentDeducted && lines.length > 0) {
      // Idempotent retry: an earlier ambiguous attempt may already
      // have moved stock (marker in the same CAS config write) but
      // lost the order flip. Skip the move, just flip the order.
      const marker = obj(obj(storeRow.store_config).lastStockTransition);
      const alreadyMoved =
        str(marker.orderId, 60) === displayId && str(marker.target, 20) === nextState;
      if (alreadyMoved) {
        movedProducts = productsOf(storeRow) as Row[];
      } else {
        const direction = targetDeducted ? 'deduct' : 'restore';
        let applied = false;
        for (let attempt = 0; attempt < 5 && !applied; attempt += 1) {
          const freshStore = attempt === 0 ? storeRow : await fetchStoreRow(cfg, subdomain);
          if (!freshStore) break;
          const moved = applyStockExact(productsOf(freshStore), lines, direction, displayId, { economy });
          if ('errorAr' in moved) {
            fail(res, 409, 'insufficient_stock', moved.errorAr, {
              order: orderRowToClient(orderRow),
            });
            return;
          }
          const stamp = freshConfigStamp();
          const cas = await casUpdateStore(
            cfg,
            freshStore,
            {
              ...obj(freshStore.store_config),
              products: moved.products,
              configUpdatedAt: stamp,
              lastStockTransition: { orderId: displayId, target: nextState, at: stamp },
            },
            { salesDelta: 0, ordersDelta: 0 },
          );
          if (cas.conflict) continue;
          if (!cas.ok) {
            if (cas.ambiguous) {
              const verdict = await probeCasStamp(
                cfg, subdomain, stamp, configStampOfRow(freshStore),
              );
              if (verdict === 'landed') {
                applied = true;
                stockMovedHere = true;
                logs = moved.logs;
                movedProducts = moved.products as Row[];
                break;
              }
              if (verdict === 'unknown') {
                fail(res, 502, 'transition_unknown',
                  'حفظ المخزون مش مؤكد — حدّث الصفحة وشوف حالة الطلب والمخزون قبل ما تحاول تاني.',
                  { unknown: true, order: orderRowToClient(orderRow) });
                return;
              }
              // 'absent': write definitively did not land.
            }
            fail(res, 502, 'stock_update_failed', cas.errorAr ?? 'حفظ مخزون المتجر فشل — حالة الطلب ما اتغيرتش.');
            return;
          }
          applied = true;
          stockMovedHere = true;
          logs = moved.logs;
          movedProducts = moved.products as Row[];
        }
        if (!applied) {
          fail(res, 409, 'transition_conflict', 'حصل تغيير متزامن على المتجر — حدّث الصفحة وحاول تاني.', {
            order: orderRowToClient(orderRow),
          });
          return;
        }
      }
    }

    // Conditional order-row flip: only from the exact previous
    // status+stock_state we based the stock move on.
    const prevState = str(orderRow.stock_state, 20);
    const stateFilter = prevState
      ? `&stock_state=eq.${encodeURIComponent(prevState)}`
      : '&stock_state=is.null';
    const orderFilter =
      `tenant_orders?tenant_subdomain=eq.${encodeURIComponent(subdomain)}` +
      `&display_id=eq.${encodeURIComponent(displayId)}` +
      `&status=eq.${encodeURIComponent(str(orderRow.status, 40))}${stateFilter}`;
    let update = await supabaseRest(cfg, orderFilter, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        status: newStatus,
        stock_applied: targetDeducted,
        stock_state: nextState,
      }),
    });
    let schemaMissing = false;
    if (!update.ok && !isAmbiguousRestFailure(update.status) && /stock_applied|stock_state/.test(JSON.stringify(update.data ?? ''))) {
      // Pre-SQL: status-only flip (legacy reading keeps working);
      // the stock move above already landed exactly once.
      schemaMissing = true;
      update = await supabaseRest(
        cfg,
        `tenant_orders?tenant_subdomain=eq.${encodeURIComponent(subdomain)}` +
          `&display_id=eq.${encodeURIComponent(displayId)}` +
          `&status=eq.${encodeURIComponent(str(orderRow.status, 40))}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ status: newStatus }),
        },
      );
    }
    const updatedRows = update.ok && Array.isArray(update.data) ? (update.data as Row[]) : [];
    if (update.ok && updatedRows.length > 0) {
      await finishSuccess('fallback', schemaMissing);
      return;
    }
    if (!update.ok && isAmbiguousRestFailure(update.status)) {
      // Flip may have committed. Probe BEFORE compensating.
      const probe = await probeTenantOrder(cfg, subdomain, { displayId });
      const probedStatus = probe.row ? str(probe.row.status, 40) : '';
      const probedState = probe.row ? str(probe.row.stock_state, 20) : '';
      if (
        probe.readable && probe.row &&
        probedStatus === newStatus &&
        (schemaMissing || probedState === nextState || !probedState)
      ) {
        await finishSuccess('fallback-probe', schemaMissing);
        return;
      }
      if (!(probe.readable && probe.row && probedStatus === str(orderRow.status, 40))) {
        // Other status or unreadable: do NOT compensate on a guess.
        fail(res, 502, 'transition_unknown',
          'حالة الطلب مش مؤكدة — التغيير ممكن يكون اتسجل. حدّث الصفحة وشوف الحالة الحالية قبل ما تحاول تاني.',
          {
            unknown: true,
            order: probe.row ? orderRowToClient(probe.row) : orderRowToClient(orderRow),
          });
        return;
      }
      // Probe proves the flip did not land: compensation is safe.
      const restored = await compensate();
      fail(res, 502, 'status_update_failed',
        restored === 'restored' || restored === 'not_needed'
          ? 'حفظ حالة الطلب فشل — المخزون رجع زي ما كان، حاول تاني.'
          : 'حفظ حالة الطلب فشل وإرجاع المخزون مش مؤكد — راجع مخزون المنتجات دي يدوياً.',
        { order: orderRowToClient(probe.row as Row), stockRestored: restored === 'restored' });
      return;
    }
    // Deterministic outcome: CAS lost (0 rows — another transition
    // owns the order now) or a 4xx refusal. Our stock move is the
    // extra one; compensate it exactly once.
    const restored = await compensate();
    const fresh = await authoritative(cfg, subdomain, displayId);
    fail(
      res,
      update.ok ? 409 : 502,
      update.ok ? 'transition_conflict' : 'status_update_failed',
      update.ok
        ? 'حالة الطلب اتغيرت من مكان تاني — دي الحالة الحالية، راجعها وحاول تاني لو لسه عايز تغيّرها.'
        : restored === 'restored' || restored === 'not_needed'
          ? 'حفظ حالة الطلب فشل — المخزون رجع زي ما كان، حاول تاني.'
          : 'حفظ حالة الطلب فشل وإرجاع المخزون مش مؤكد — راجع مخزون المنتجات دي يدوياً.',
      { order: fresh.order, products: fresh.products, stockRestored: restored === 'restored' },
    );
    return;
  } catch {
    fail(res, 502, 'server_error', 'حصلت مشكلة على السيرفر — حالة الطلب ما اتأكدتش، حدّث الصفحة وحاول تاني.');
  }
}
