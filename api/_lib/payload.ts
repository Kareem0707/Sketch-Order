// VER-01 (Pass A) — server storeConfig size gate.
// Answers a structured Arabic 413 BEFORE rate-limit/DB work when
// the submitted customStoreConfig exceeds 512KB, instead of the
// order dying later as a raw platform 413 / bloated DB row.
import {
  MAX_STORE_CONFIG_BYTES,
  STORE_CONFIG_TOO_LARGE_AR,
  jsonByteLength,
} from '../../config/payload-limits.ts';
import type { ApiResponse } from './server.ts';

/** The config object a submit/resend body carries, if any. */
export function storeConfigFromBody(
  body: Record<string, unknown>,
): unknown {
  return body.customStoreConfig ?? body.storeConfig ?? body.store_config;
}

/**
 * True (and response already sent) when the body's storeConfig is
 * over the cap. Callers return immediately.
 */
export function rejectOversizedStoreConfig(
  body: Record<string, unknown>,
  res: ApiResponse,
): boolean {
  const config = storeConfigFromBody(body);
  if (!config || typeof config !== 'object') return false;
  const bytes = jsonByteLength(config);
  if (bytes <= MAX_STORE_CONFIG_BYTES) return false;
  res.status(413).json({
    ok: false,
    stage: 'payload',
    code: 'store_config_too_large',
    details: `storeConfigBytes=${bytes} limit=${MAX_STORE_CONFIG_BYTES}`,
    errorCode: 'payload_too_large',
    messageAr: STORE_CONFIG_TOO_LARGE_AR,
  });
  return true;
}
