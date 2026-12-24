// Sketch Order — M4 user cloud sync core (2026-12-13, Worker C).
// Shared by POST /api/user/sync and POST /api/user/save-state.
// Canonical tables only: user_state (profile/favorites/drafts),
// tenant_stores (the merchant store table — NO merchant_stores),
// website_orders + admin_orders (order truth + mirror).
import {
  fetchRowsByEmail,
  str,
  supabaseRest,
  type SupabaseConfig,
} from './server.ts';
import {
  emptyUserState,
  mergeUserState,
  sanitizeDrafts,
  sanitizeFavorites,
  sanitizeProfile,
  stateFromRow,
  type UserState,
} from './user-state.ts';
import {
  isCustomerVisible,
  isStoreCustomerVisible,
  sanitizedOrder,
  sanitizedStore,
  type SanitizedOrder,
  type SanitizedStore,
} from './order-view.ts';
import {
  loadPurchasedTemplates,
  mergePurchasedTemplates,
  type PurchasedTemplate,
} from './purchased-templates.ts';

export type { PurchasedTemplate };

type Row = Record<string, unknown>;

export interface IncomingState {
  state: Partial<UserState>;
  favoritesReplace: boolean;
  favoritesAllowEmpty: boolean;
  droppedOversizedDrafts: string[];
  /** True when the payload carried any state field at all. */
  present: boolean;
}

/** Extract + sanitize the state fields from an untrusted body. */
export function incomingStateFromBody(body: Record<string, unknown>): IncomingState {
  const state: Partial<UserState> = {};
  let present = false;
  if (body.profile !== undefined) {
    state.profile = sanitizeProfile(body.profile);
    present = true;
  }
  if (body.favorites !== undefined) {
    state.favorites = sanitizeFavorites(body.favorites);
    present = true;
  }
  const { drafts, droppedOversized } = sanitizeDrafts(body.drafts);
  if (body.drafts !== undefined) {
    state.drafts = drafts;
    present = true;
  }
  return {
    state,
    favoritesReplace: body.favoritesReplace === true,
    favoritesAllowEmpty: body.favoritesAllowEmpty === true,
    droppedOversizedDrafts: droppedOversized,
    present,
  };
}

export interface LoadedState {
  state: UserState;
  /** False when user_state is not deployed yet (pre-migration). */
  tableReady: boolean;
}

const isMissingTable = (status: number, data: unknown): boolean => {
  const code = data && typeof data === 'object' ? str((data as Row).code, 40) : '';
  return status === 404 || code === 'PGRST205' || code === '42P01';
};

export async function loadUserState(cfg: SupabaseConfig, email: string): Promise<LoadedState> {
  const res = await supabaseRest(
    cfg,
    `user_state?select=*&email=eq.${encodeURIComponent(email)}&limit=1`,
  );
  if (!res.ok) {
    return { state: emptyUserState(), tableReady: !isMissingTable(res.status, res.data) };
  }
  const row = Array.isArray(res.data) && res.data.length ? (res.data[0] as Row) : null;
  return { state: stateFromRow(row), tableReady: true };
}

/**
 * Merge incoming state over the stored row and persist it, then
 * read back so the response is the row as actually stored.
 * Pre-migration (no user_state table) the merged state is still
 * returned with saved:false — honest, never a fake cloud save.
 */
export async function mergeAndSaveUserState(
  cfg: SupabaseConfig,
  email: string,
  incoming: IncomingState,
  profileSeed: { name?: string; picture?: string },
): Promise<{
  state: UserState;
  saved: boolean;
  tableReady: boolean;
  /** MT-1: draft keys refused as stale-tab conflicts. */
  draftConflicts: string[];
  /** MT-1: server stamp applied to accepted drafts + the row. */
  serverUpdatedAt: string;
}> {
  const loaded = await loadUserState(cfg, email);
  const seeded: Partial<UserState> = {
    ...incoming.state,
    profile: {
      ...(profileSeed.name ? { name: profileSeed.name } : {}),
      ...(profileSeed.picture ? { picture: profileSeed.picture } : {}),
      ...(incoming.state.profile ?? {}),
      email,
    },
  };
  // MT-1: one server stamp for the whole save — accepted drafts
  // and user_state.updated_at share it; client clocks never win.
  const serverUpdatedAt = new Date().toISOString();
  const merged = mergeUserState(loaded.state, seeded, {
    favoritesReplace: incoming.favoritesReplace,
    favoritesAllowEmpty: incoming.favoritesAllowEmpty,
    serverNow: serverUpdatedAt,
  });
  const draftConflicts = merged.draftConflicts;
  if (!loaded.tableReady) {
    return {
      state: merged,
      saved: false,
      tableReady: false,
      draftConflicts,
      serverUpdatedAt,
    };
  }

  // Google picture -> user_profiles.avatar (support inbox avatar
  // source). Best-effort; never blocks the state save.
  if (profileSeed.picture?.startsWith('https://')) {
    await supabaseRest(cfg, 'user_profiles?on_conflict=email', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        email,
        avatar: profileSeed.picture,
        ...(profileSeed.name ? { name: profileSeed.name } : {}),
        updated_at: serverUpdatedAt,
      }),
    }).catch(() => undefined);
  }

  const upsert = await supabaseRest(cfg, 'user_state?on_conflict=email', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({
      email,
      profile: merged.profile,
      favorites: merged.favorites,
      drafts: merged.drafts,
      updated_at: serverUpdatedAt,
    }),
  });
  if (!upsert.ok) {
    return {
      state: merged,
      saved: false,
      tableReady: !isMissingTable(upsert.status, upsert.data),
      draftConflicts,
      serverUpdatedAt,
    };
  }
  // Readback verify: the returned row must be ours.
  const row =
    Array.isArray(upsert.data) && upsert.data.length ? (upsert.data[0] as Row) : null;
  if (row && str(row.email, 200).toLowerCase() === email) {
    return {
      state: stateFromRow(row),
      saved: true,
      tableReady: true,
      draftConflicts,
      serverUpdatedAt: str(row.updated_at, 80) || serverUpdatedAt,
    };
  }
  const verify = await loadUserState(cfg, email);
  return {
    state: verify.state,
    saved: verify.tableReady,
    tableReady: verify.tableReady,
    draftConflicts,
    serverUpdatedAt,
  };
}

export interface OwnerData {
  stores: SanitizedStore[];
  orders: SanitizedOrder[];
  /** M5: deduped purchased templates (profile column reconciled
   *  with the owner's orders, so status is always current). */
  purchasedTemplates: PurchasedTemplate[];
  purchasedSchemaMissing: boolean;
}

/**
 * The owner's stores + orders by normalized email across the
 * canonical tables. Archived rows are excluded (E2E cleanup /
 * admin archive must disappear from customer lists). Store config
 * and receipts never leave the server here.
 */
export async function loadOwnerStoresAndOrders(
  cfg: SupabaseConfig,
  email: string,
): Promise<OwnerData> {
  const [storeRows, websiteRows, adminRows] = await Promise.all([
    fetchRowsByEmail(cfg, 'tenant_stores', 'owner_email', email, {
      select: 'tenant_id,subdomain,brand_name,status,is_live,plan_tier,template_id,created_at,approved_at',
      fallbackSelect: 'tenant_id,subdomain,brand_name,status,created_at',
      idKey: 'tenant_id',
    }),
    fetchRowsByEmail(cfg, 'website_orders', 'customer_email', email, {
      select:
        'id,display_id,subdomain,brand_name,status,selected_plan,plan_name,template_id,template_name,amount,payment_method,created_at,approved_at,rejection_reason',
      fallbackSelect: 'id,display_id,subdomain,brand_name,status,created_at',
    }),
    fetchRowsByEmail(cfg, 'admin_orders', 'customer_email', email, {
      select:
        'id,order_code,store_slug,store_name,status,plan_id,template_slug,amount_egp,payment_method,created_at,rejection_reason',
      fallbackSelect: 'id,order_code,store_slug,store_name,status,created_at',
    }),
  ]);

  // Dedupe stores by slug (legacy duplicate tenant rows for one
  // slug must hydrate as ONE store; live row wins).
  const storeBySlugDedupe = new Map<string, SanitizedStore>();
  for (const store of storeRows
    .map(sanitizedStore)
    .filter((s): s is SanitizedStore => Boolean(s))
    .filter(isStoreCustomerVisible)) {
    const key = store.slug.trim().toLowerCase();
    const prior = storeBySlugDedupe.get(key);
    if (!prior || (store.isLive && !prior.isLive)) storeBySlugDedupe.set(key, store);
  }
  const stores = [...storeBySlugDedupe.values()];
  const storeBySlug = new Map(storeRows.map((r) => [str(r.subdomain, 80).toLowerCase(), r]));
  const adminByCode = new Map(
    adminRows.map((r) => [str(r.order_code, 40).toUpperCase(), r]),
  );

  const orders: SanitizedOrder[] = [];
  const seenCodes = new Set<string>();
  for (const w of websiteRows) {
    const code = str(w.display_id, 40).toUpperCase();
    if (code) seenCodes.add(code);
    const order = sanitizedOrder(
      w,
      code ? (adminByCode.get(code) ?? null) : null,
      storeBySlug.get(str(w.subdomain, 80).toLowerCase()) ?? null,
    );
    if (order) orders.push(order);
  }
  // Mirror-only orders (legacy/manual) still belong to the owner.
  for (const a of adminRows) {
    const code = str(a.order_code, 40).toUpperCase();
    if (!code || seenCodes.has(code)) continue;
    const order = sanitizedOrder(
      null,
      a,
      storeBySlug.get(str(a.store_slug, 80).toLowerCase()) ?? null,
    );
    if (order) orders.push(order);
  }
  orders.sort((x, y) => (y.createdAt ?? '').localeCompare(x.createdAt ?? ''));
  const visibleOrders = orders.filter(isCustomerVisible);
  // Dedupe orders by code (mirror twins already merged above; this
  // also collapses any duplicate website rows for one code).
  const orderByCode = new Map<string, SanitizedOrder>();
  for (const order of visibleOrders) {
    const key = order.orderCode.trim().toUpperCase() || `${order.slug}|${order.createdAt ?? ''}`;
    if (!orderByCode.has(key)) orderByCode.set(key, order);
  }
  const dedupedOrders = [...orderByCode.values()];

  // M5 purchased_templates: stored profile entries reconciled with
  // entries derived from the owner's orders — deduped by orderCode,
  // order-derived status wins (approve/reject/archive stay current
  // even if an append was missed), earliest purchasedAt kept.
  // Archived purchases drop out with their orders.
  const stored = await loadPurchasedTemplates(cfg, email);
  const derived = dedupedOrders.map((order) => ({
    orderCode: order.orderCode,
    storeSlug: order.slug,
    storeName: order.brandName,
    templateSlug: order.templateId,
    planId: order.plan,
    status: order.status,
    purchasedAt: order.createdAt ?? order.approvedAt ?? '',
  }));
  const purchasedTemplates = mergePurchasedTemplates(stored.entries, derived).filter(
    (entry) => entry.status !== 'archived',
  );
  return {
    stores,
    orders: dedupedOrders,
    purchasedTemplates,
    purchasedSchemaMissing: stored.schemaMissing,
  };
}
