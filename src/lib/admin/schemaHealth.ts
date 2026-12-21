// Sketch Order — Admin OS schema health check (2026-12-13, Worker 1 M2).
//
// Probes every admin_* table (select + exact count, limit 1, via
// the existing Supabase client) and reports per-table ok / missing
// / error with Arabic,
// actionable messages. NEVER throws: a missing table, a permission
// denial, or an unconfigured client all come back as data the admin
// UI can render (with the copy-SQL button fed by ADMIN_SCHEMA_SQL).
//
// Stage 1 G: ADMIN_SCHEMA_SQL is placeholder instructions only —
// the SQL file is NOT bundled into the client (a ?raw import
// leaked owner-email literals into dist).
import { adminDb } from './adminDataApi';
import {
  ADMIN_TABLES,
  ADMIN_TABLE_LABELS_AR,
  isMissingTableError,
  isPermissionError,
  type AdminTableName,
} from './adminTypes';

export { isMissingTableError, isPermissionError };

export const ADMIN_SCHEMA_SQL: string =
  '-- تعليمات فقط (الكود نفسه مش مضمّن في الموقع):\n' +
  '-- 1) افتح ملف supabase/admin-schema.sql من نسخة المشروع عندك.\n' +
  '-- 2) انسخ محتواه كامل والصقه في Supabase Dashboard ← SQL Editor ← New query.\n' +
  '-- 3) اضغط Run (الكود آمن للتكرار)، وبعدين ارجع هنا واضغط إعادة الفحص.';

export const ADMIN_SCHEMA_INSTRUCTIONS_AR =
  'افتح ملف supabase/admin-schema.sql من نسخة المشروع عندك، انسخ محتواه كامل ' +
  'والصقه في Supabase Dashboard ← SQL Editor ← New query واضغط Run. ' +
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
  try {
    // Stage 1 G: probe via POST /api/admin/data head:true
    // count-only (backend F) — no direct table read, no row data
    // crosses to the client for a health check.
    const { count, error } = await adminDb
      .from(table)
      .select('*', { count: 'exact', head: true })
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
    const errorHint = (error as { hint?: string }).hint || undefined;
    const errorDetails = (error as { details?: string }).details || undefined;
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
    configured: true, // gateway probe itself is the configuration check
    checkedAt: new Date().toISOString(),
    tables,
    summaryAr,
    instructionsAr: ADMIN_SCHEMA_INSTRUCTIONS_AR,
  };
}
