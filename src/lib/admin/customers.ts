// Sketch Order — Admin OS M7 CRM data layer (2026-12-13).
//
// Customers are AUTO-SYNCED from orders: loadCustomers() derives them
// from the admin orders (dedupe by email, then normalized phone —
// adminData.loadCustomersDerived), merges them with the stored
// records (admin_customers cloud rows when reachable, else the
// localStorage mirror), writes the merged set back (cloud upsert +
// local mirror), and returns it. Manual fields (status VIP/suspended,
// tags, internal notes, city) survive every sync; derived stats
// (spent = APPROVED orders only, counts, store slugs, first/last
// order) always win. Sync never deletes a customer whose orders are
// not in the current batch.
//
// Matching is email-OR-phone: a stored phone-only record and a
// derived email record for the same person merge into one customer
// instead of duplicating (the Stage A mergeDerivedCustomers keyed on
// email-first only; this module supersedes it for the CRM UI, the
// cloud sync engine keeps its own path).
//
// Fallback contract (same as M6/M8): cloud first, local mirror
// always, honest source reporting. Pre-SQL / signed-out, everything
// still works on this device.
import { supabase, isSupabaseConfigured } from '../supabase';
import {
  adminCustomerToRow,
  customerKey,
  loadCustomersDerived,
  mapAdminCustomerRow,
  normalizePhoneKey,
  parseOrderDate,
} from './adminData';
import type {
  AdminCustomer,
  AdminCustomerRow,
  AdminCustomerStatus,
  AdminOrder,
} from './adminTypes';
import { safeLocalSet, safeJsonParse } from '../safe';
import { fetchAllPaginated, mayReplaceWithRead } from '../paginated';

export const CUSTOMERS_STORAGE_KEY = 'sketch_admin_customers_v1';

export type CustomerSource = 'cloud' | 'local';

export interface LoadCustomersResult {
  customers: AdminCustomer[];
  source: CustomerSource;
  /** True when the merged set was written back to admin_customers. */
  syncedToCloud: boolean;
  errorAr?: string;
}

// ---------------------------------------------------------------------------
// Local mirror
// ---------------------------------------------------------------------------

/** Local CRM mirror (also read by the M9 backup collector). */
export function readLocalCustomers(): AdminCustomer[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CUSTOMERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = safeJsonParse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is AdminCustomer =>
        Boolean(c) && typeof c === 'object' && typeof (c as AdminCustomer).fullName === 'string',
    );
  } catch {
    return [];
  }
}

/** Replace the local CRM mirror wholesale (M9 backup restore). */
export function replaceLocalCustomers(customers: AdminCustomer[]): void {
  writeLocalCustomers(customers);
}

function writeLocalCustomers(customers: AdminCustomer[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      safeLocalSet(CUSTOMERS_STORAGE_KEY, JSON.stringify(customers));
    }
  } catch {
    // Quota/private mode: CRM still works for the session.
  }
}

// ---------------------------------------------------------------------------
// Merge (pure, fixture-tested)
// ---------------------------------------------------------------------------

function samePerson(a: AdminCustomer, b: AdminCustomer): boolean {
  const emailA = a.email?.trim().toLowerCase();
  const emailB = b.email?.trim().toLowerCase();
  if (emailA && emailB && emailA === emailB) return true;
  const phoneA = normalizePhoneKey(a.phoneWhatsapp);
  const phoneB = normalizePhoneKey(b.phoneWhatsapp);
  return Boolean(phoneA && phoneB && phoneA === phoneB);
}

/**
 * Merge stored records (manual edits / cloud rows) with order-derived
 * customers. Derived stats win; stored manual fields (id, status,
 * tags, notes) are preserved; name/city prefer the newest sighting
 * (derived) and fall back to stored. Stored-only customers (manual
 * adds with no orders yet) are kept. Result: last order newest first,
 * manual-only customers after, by name.
 */
export function mergeCustomers(
  stored: AdminCustomer[],
  derived: AdminCustomer[],
): AdminCustomer[] {
  const result: AdminCustomer[] = stored.map((c) => ({ ...c, tags: [...c.tags], storesSlugs: [...c.storesSlugs] }));
  for (const d of derived) {
    const index = result.findIndex((c) => samePerson(c, d));
    if (index === -1) {
      result.push({ ...d });
      continue;
    }
    const prev = result[index];
    result[index] = {
      ...d,
      id: prev.id,
      fullName: d.fullName || prev.fullName,
      email: d.email ?? prev.email,
      phoneWhatsapp: d.phoneWhatsapp ?? prev.phoneWhatsapp,
      city: d.city ?? prev.city,
      status: prev.status,
      tags: prev.tags,
      notes: prev.notes,
      storesSlugs: [...new Set([...prev.storesSlugs, ...d.storesSlugs])],
    };
  }
  return result.sort((a, b) => {
    const byDate = (b.lastOrderAt ?? '').localeCompare(a.lastOrderAt ?? '');
    return byDate !== 0 ? byDate : a.fullName.localeCompare(b.fullName, 'ar');
  });
}

/** Orders belonging to a customer (email or phone match), newest first. */
export function ordersForCustomer(
  customer: AdminCustomer,
  orders: AdminOrder[],
): AdminOrder[] {
  const email = customer.email?.trim().toLowerCase();
  const phone = normalizePhoneKey(customer.phoneWhatsapp);
  return orders
    .filter((order) => {
      if (email && order.customerEmail?.trim().toLowerCase() === email) return true;
      const orderPhone = normalizePhoneKey(order.customerPhone);
      return Boolean(phone && orderPhone && phone === orderPhone);
    })
    .sort((a, b) => {
      const da = parseOrderDate(a.createdAt)?.getTime() ?? 0;
      const db = parseOrderDate(b.createdAt)?.getTime() ?? 0;
      return db - da;
    });
}

// ---------------------------------------------------------------------------
// Filter / sort / search (pure)
// ---------------------------------------------------------------------------

export type CustomerFilter = 'all' | AdminCustomerStatus;
export type CustomerSort = 'top_spenders' | 'newest';

export const CUSTOMER_FILTERS: { id: CustomerFilter; labelAr: string }[] = [
  { id: 'all', labelAr: 'الكل' },
  { id: 'active', labelAr: 'نشط' },
  { id: 'vip', labelAr: 'VIP' },
  { id: 'suspended', labelAr: 'موقوف' },
];

export const CUSTOMER_SORTS: { id: CustomerSort; labelAr: string }[] = [
  { id: 'top_spenders', labelAr: 'الأكثر إنفاقاً' },
  { id: 'newest', labelAr: 'الأحدث' },
];

export function filterCustomers(
  customers: AdminCustomer[],
  filter: CustomerFilter,
  sort: CustomerSort,
  query: string,
): AdminCustomer[] {
  const q = query.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  const filtered = customers.filter((c) => {
    if (filter !== 'all' && c.status !== filter) return false;
    if (!q) return true;
    const haystack = [
      c.fullName,
      c.email ?? '',
      c.city ?? '',
      c.storesSlugs.join(' '),
      c.tags.join(' '),
    ]
      .join(' ')
      .toLowerCase();
    if (haystack.includes(q)) return true;
    return Boolean(
      qDigits && (c.phoneWhatsapp ?? '').replace(/\D/g, '').includes(qDigits),
    );
  });
  return [...filtered].sort((a, b) => {
    if (sort === 'top_spenders') {
      return (
        b.totalSpentEgp - a.totalSpentEgp ||
        b.ordersCount - a.ordersCount ||
        (b.lastOrderAt ?? '').localeCompare(a.lastOrderAt ?? '')
      );
    }
    return (b.lastOrderAt ?? '').localeCompare(a.lastOrderAt ?? '');
  });
}

/** Stable identity for list keys / selection before a cloud id exists. */
export function customerIdentity(customer: AdminCustomer): string {
  return (
    customer.id ??
    customerKey(customer.email, customer.phoneWhatsapp) ??
    `name:${customer.fullName}`
  );
}

// ---------------------------------------------------------------------------
// Cloud write-back
// ---------------------------------------------------------------------------

async function writeCustomersToCloud(customers: AdminCustomer[]): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase) return false;
  const withEmail = customers.filter((c) => c.email).map(adminCustomerToRow);
  const phoneOnly = customers.filter((c) => !c.email);
  if (withEmail.length > 0) {
    const { error } = await supabase
      .from('admin_customers')
      .upsert(withEmail, { onConflict: 'email' });
    if (error) throw error;
  }
  for (const customer of phoneOnly) {
    const row = adminCustomerToRow(customer);
    if (customer.id) {
      const { error } = await supabase
        .from('admin_customers')
        .update(row)
        .eq('id', customer.id);
      if (error) throw error;
    } else if (customer.phoneWhatsapp) {
      const { error } = await supabase.from('admin_customers').insert(row);
      if (error) throw error;
    }
  }
  return true;
}

/**
 * Load + auto-sync customers. Derived-from-orders merged with stored
 * (cloud when reachable, else local), written back to both. Never
 * throws; the Arabic error explains a local-only result.
 */
export async function loadCustomers(orders: AdminOrder[]): Promise<LoadCustomersResult> {
  const derived = loadCustomersDerived(orders);
  const local = readLocalCustomers();

  if (isSupabaseConfigured && supabase) {
    try {
      const client = supabase;
      const read = await fetchAllPaginated<AdminCustomerRow>((from, to, signal) =>
        client.from('admin_customers').select('*').order('id', { ascending: true }).range(from, to).abortSignal(signal),
      );
      if (!read.complete && read.rows.length === 0) {
        throw new Error(read.error?.message ?? 'قراءة العملاء فشلت');
      }
      // Partial-shrink guard: an incomplete cloud read smaller than
      // the local mirror must not replace/write back over it.
      if (!mayReplaceWithRead(local.length, read.rows.length, read.complete)) {
        const mergedLocal = mergeCustomers(local, derived);
        return {
          customers: mergedLocal,
          source: 'local',
          syncedToCloud: false,
          errorAr: 'قراءة عملاء السحابة جزئية وأصغر من النسخة المحلية — اتسابت البيانات المحلية زي ما هي من غير كتابة فوقها.',
        };
      }
      const cloud = read.rows.map(mapAdminCustomerRow);
      // Cloud is the stored truth; local-only manual records (created
      // pre-SQL on this device) join it so nothing is lost.
      const stored = mergeCustomers(cloud, []);
      for (const localCustomer of local) {
        if (!stored.some((c) => samePerson(c, localCustomer))) {
          stored.push(localCustomer);
        }
      }
      const merged = mergeCustomers(stored, derived);
      let syncedToCloud = false;
      try {
        syncedToCloud = await writeCustomersToCloud(merged);
      } catch {
        syncedToCloud = false;
      }
      writeLocalCustomers(merged);
      return { customers: merged, source: 'cloud', syncedToCloud };
    } catch (err) {
      const merged = mergeCustomers(local, derived);
      writeLocalCustomers(merged);
      return {
        customers: merged,
        source: 'local',
        syncedToCloud: false,
        errorAr: `مزامنة العملاء مع السحابة مش شغالة (${err instanceof Error ? err.message : 'خطأ غير معروف'}) — العملاء متجمعين من الطلبات ومحفوظين محلياً على الجهاز ده. شغّل كود SQL وسجّل دخول الأدمن للمزامنة الكاملة.`,
      };
    }
  }

  const merged = mergeCustomers(local, derived);
  writeLocalCustomers(merged);
  return {
    customers: merged,
    source: 'local',
    syncedToCloud: false,
    errorAr: 'Supabase مش متوصّل — العملاء متجمعين من الطلبات ومحفوظين محلياً على الجهاز ده بس.',
  };
}

export interface SaveCustomerResult {
  customer: AdminCustomer;
  cloud: boolean;
  errorAr?: string;
}

/**
 * Save one customer (manual add / edit / status / tags / notes).
 * Updates the local mirror immediately; cloud upsert when reachable
 * (email conflict target, phone-only by id/insert). Returns the saved
 * record with its cloud id when known.
 */
export async function saveCustomer(
  customer: AdminCustomer,
  allCustomers: AdminCustomer[],
): Promise<SaveCustomerResult> {
  const identity = customerIdentity(customer);
  const next = allCustomers.some((c) => customerIdentity(c) === identity)
    ? allCustomers.map((c) => (customerIdentity(c) === identity ? customer : c))
    : [customer, ...allCustomers];
  writeLocalCustomers(next);

  if (!isSupabaseConfigured || !supabase) {
    return {
      customer,
      cloud: false,
      errorAr: 'اتحفظ محلياً — Supabase مش متوصّل.',
    };
  }
  try {
    const row = adminCustomerToRow(customer);
    if (customer.email) {
      const { data, error } = await supabase
        .from('admin_customers')
        .upsert(row, { onConflict: 'email' })
        .select('id')
        .single();
      if (error) throw error;
      const saved = { ...customer, id: data?.id ?? customer.id };
      writeLocalCustomers(
        next.map((c) => (customerIdentity(c) === identity ? saved : c)),
      );
      return { customer: saved, cloud: true };
    }
    if (customer.id) {
      const { error } = await supabase
        .from('admin_customers')
        .update(row)
        .eq('id', customer.id);
      if (error) throw error;
      return { customer, cloud: true };
    }
    const { data, error } = await supabase
      .from('admin_customers')
      .insert(row)
      .select('id')
      .single();
    if (error) throw error;
    const saved = { ...customer, id: data?.id ?? null };
    writeLocalCustomers(next.map((c) => (customerIdentity(c) === identity ? saved : c)));
    return { customer: saved, cloud: true };
  } catch (err) {
    return {
      customer,
      cloud: false,
      errorAr: `اتحفظ محلياً — الحفظ على السحابة فشل (${err instanceof Error ? err.message : 'خطأ غير معروف'}).`,
    };
  }
}
