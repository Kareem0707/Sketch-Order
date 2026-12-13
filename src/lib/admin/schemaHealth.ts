// Sketch Order — Admin OS schema health check (2026-12-13, Worker 1 M2).
//
// Probes every admin_* table (select + exact count, limit 1, via
// the existing Supabase client) and reports per-table ok / missing
// / error with Arabic,
// actionable messages. NEVER throws: a missing table, a permission
// denial, or an unconfigured client all come back as data the admin
// UI can render (with the copy-SQL button fed by ADMIN_SCHEMA_SQL).
//
// ADMIN_SCHEMA_SQL is the verbatim supabase/admin-schema.sql via a
// Vite ?raw import, so the copy button can never drift from the file
// that is the source of truth. Trade-off: importing this module
// bundles the SQL text (~23KB) — acceptable for an admin-only module;
// do not import it from public pages.
import { supabase, isSupabaseConfigured } from '../supabase';
import {
  ADMIN_TABLES,
  ADMIN_TABLE_LABELS_AR,
  isMissingTableError,
  isPermissionError,
  type AdminTableName,
} from './adminTypes';

export { isMissingTableError, isPermissionError };
// eslint-disable-next-line import/no-unresolved -- Vite ?raw asset import
import adminSchemaSql from '../../../supabase/admin-schema.sql?raw';

export const ADMIN_SCHEMA_SQL: string = adminSchemaSql;

export const ADMIN_SCHEMA_INSTRUCTIONS_AR =
  'افتح Supabase Dashboard ← SQL Editor ← New query، الصق كود SQL كامل واضغط Run. ' +
  'الكود آمن للتكرار (idempotent) ومش هيأثر على أي جدول أو طلبات موجودة. ' +
  'بعدها ارجع هنا واضغط إعادة الفحص.';

export type AdminTableHealthStatus = 'ok' | 'missing' | 'error';

export interface AdminTableHealth {
  table: AdminTableName;
  labelAr: string;
  status: AdminTableHealthStatus;
  /** Row count when the probe could read it (RLS may hide rows). */
  count: number | null;
  messageAr: string;
  /** Raw PostgREST/Postgres error code, when there was an error. */
  errorCode?: string;
  /** Exact PostgREST hint, when the probe produced one (FIX2). */
  errorHint?: string;
  /** Exact PostgREST details, when the probe produced them (FIX2). */
  errorDetails?: string;
}

export interface AdminSchemaHealth {
  /** True only when every admin_* table probed ok. */
  ready: boolean;
  configured: boolean;
  checkedAt: string;
  tables: AdminTableHealth[];
  summaryAr: string;
  instructionsAr: string;
}


async function probeTable(table: AdminTableName): Promise<AdminTableHealth> {
  const labelAr = ADMIN_TABLE_LABELS_AR[table];
  if (!isSupabaseConfigured || !supabase) {
    return {
      table,
      labelAr,
      status: 'error',
      count: null,
      messageAr: 'Supabase مش متوصّل أصلاً (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) — الفحص مستحيل دلوقتي.',
    };
  }
  try {
    // FIX2: never head:true — a HEAD response has no body, so the
    // exact PostgREST code/message/hint/details were hidden behind
    // a generic failure (same fix as api/health.ts). Exact count +
    // limit(1) keeps the row count for the UI and returns the full
    // error body; the single row itself is discarded.
    const { count, error } = await supabase
      .from(table)
      .select('*', { count: 'exact' })
      .limit(1);
    if (!error) {
      return {
        table,
        labelAr,
        status: 'ok',
        count: count ?? null,
        messageAr:
          count === null || count === undefined
            ? `جدول ${labelAr} (${table}) موجود وجاهز.`
            : `جدول ${labelAr} (${table}) موجود — ${count} صف.`,
      };
    }
    const errorHint = error.hint || undefined;
    const errorDetails = error.details || undefined;
    if (isMissingTableError(error)) {
      return {
        table,
        labelAr,
        status: 'missing',
        count: null,
        errorCode: error.code,
        errorHint,
        errorDetails,
        messageAr: `جدول ${labelAr} (${table}) لسه مش موجود في قاعدة البيانات — شغّل كود SQL بتاع Admin OS مرة واحدة من SQL Editor.`,
      };
    }
    if (isPermissionError(error)) {
      return {
        table,
        labelAr,
        status: 'error',
        count: null,
        errorCode: error.code,
        errorHint,
        errorDetails,
        messageAr: `جدول ${labelAr} (${table}) موجود غالباً لكن الجلسة الحالية ملهاش صلاحية قراءته — سجّل دخول بحساب الأدمن واعمل إعادة فحص.`,
      };
    }
    return {
      table,
      labelAr,
      status: 'error',
      count: null,
      errorCode: error.code,
      errorHint,
      errorDetails,
      messageAr:
        `فحص جدول ${labelAr} (${table}) فشل: ${error.message ?? 'خطأ غير معروف'}` +
        (error.code ? ` [${error.code}]` : '') +
        (errorDetails ? ` — details: ${errorDetails}` : '') +
        (errorHint ? ` — hint: ${errorHint}` : ''),
    };
  } catch (err) {
    return {
      table,
      labelAr,
      status: 'error',
      count: null,
      messageAr: `فحص جدول ${labelAr} (${table}) فشل: ${err instanceof Error ? err.message : 'خطأ غير معروف'}`,
    };
  }
}

/**
 * Probe all 8 admin_* tables. Never throws. Run it from the admin
 * panel while signed in as an admin email — admin-only tables
 * (customers/backups/audit/settings) report a permission error for
 * anonymous sessions even when they exist.
 */
export async function checkAdminSchema(): Promise<AdminSchemaHealth> {
  const tables: AdminTableHealth[] = [];
  for (const table of ADMIN_TABLES) {
    // Sequential on purpose: 8 tiny limit(1) probes, deterministic order
    // for the UI, no burst against PostgREST.
    tables.push(await probeTable(table));
  }
  const missing = tables.filter((t) => t.status === 'missing');
  const errors = tables.filter((t) => t.status === 'error');
  const ready = missing.length === 0 && errors.length === 0;
  const summaryAr = ready
    ? 'كل جداول Admin OS جاهزة (8/8).'
    : missing.length > 0
      ? `لسه ناقص ${missing.length} جدول (${missing.map((t) => t.table).join('، ')}) — شغّل كود SQL مرة واحدة وبعدين أعد الفحص.`
      : `في ${errors.length} جدول الفحص بتاعه فشل — راجع الرسالة تحت كل جدول.`;
  return {
    ready,
    configured: isSupabaseConfigured,
    checkedAt: new Date().toISOString(),
    tables,
    summaryAr,
    instructionsAr: ADMIN_SCHEMA_INSTRUCTIONS_AR,
  };
}
