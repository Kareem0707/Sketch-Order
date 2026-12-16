// Sketch Order — WAVE 3 (SEC13) safe API errors.
//
// One shape for unexpected failures: the client gets a stable
// errorCode + Arabic message and NOTHING internal (no stack, no
// PostgREST detail, no env names/values, no provider payload). The
// real error is logged server-side only, truncated, so Vercel logs
// still carry the cause for debugging.
import type { ApiResponse } from './server.ts';

export interface SafeApiErrorOptions {
  status?: number;
  errorCode?: string;
  messageAr?: string;
  /** Extra SAFE fields to merge (ids the client already knows). */
  extra?: Record<string, unknown>;
  /** Log scope label, e.g. 'orders/track'. */
  scope?: string;
}

export function safeApiError(
  err: unknown,
  res: ApiResponse,
  opts: SafeApiErrorOptions = {},
): void {
  const errorCode = opts.errorCode ?? 'server_error';
  try {
    const detail =
      err instanceof Error ? `${err.name}: ${err.message}` : String(err ?? 'unknown');
    console.error(`[api${opts.scope ? ` ${opts.scope}` : ''}] ${errorCode} ${detail.slice(0, 300)}`);
  } catch {
    // Logging must never break the response.
  }
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.status(opts.status ?? 500).json({
    ok: false,
    errorCode,
    messageAr: opts.messageAr ?? 'حصلت مشكلة على السيرفر — حاول تاني بعد شوية.',
    ...(opts.extra ?? {}),
  });
}
