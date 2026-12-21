// Sketch Order — shared client for the Sketch AI endpoints
// (2026-12-19). Standalone/lazy: nothing imports this from the entry
// chunk; AI surfaces under src/components/ai/ pull it in with their
// own lazy chunk, so shoppers who never open an AI panel never
// download it.
//
// Contract with the server (api/router.ts, single function):
//   POST /api/ai/<surface>   JSON body, JSON reply
//   Authorization: Bearer <supabase access token>  (merchant)
//   /api/ai/admin-ops is cookie-only (Stage 1 M5): credentials
//   include, no Authorization header, 401 returns panel to gate.
//   x-turnstile-token: <token>                     (public surfaces)
// Replies may carry { error: string } / { messageAr: string } on
// failure; every failure path here resolves to an Arabic message the
// UI can show verbatim — never a raw status code or a stack.

import { blobToDataUrl, processImageForSlot } from '../utils/high-res-uploader';
import { notifyAdminUnauthorized } from './adminSession';

/** Longest side (px) any image sent to an AI endpoint may have. */
export const AI_IMAGE_MAX_DIMENSION = 800;
/** Byte cap for the compressed WebP sent to an AI endpoint. */
export const AI_IMAGE_MAX_BYTES = 240 * 1024;
/** Default per-request timeout; vision calls pass a longer one. */
export const AI_DEFAULT_TIMEOUT_MS = 9_000;
export const AI_VISION_TIMEOUT_MS = 12_000;

export type AiErrorKind =
  | 'timeout'
  | 'network'
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'rate-limited'
  | 'quota'
  | 'disabled'
  | 'bad-response'
  | 'server'
  | 'aborted';

/** Egyptian-Arabic fallback copy, one line per failure kind. */
export const AI_FALLBACK_AR: Record<AiErrorKind, string> = {
  timeout: 'الطلب خد وقت أطول من اللازم. جرّب تاني، ولو اتكررت قلّل حجم الصورة أو اختصر طلبك.',
  network: 'مفيش اتصال دلوقتي. اتأكد من النت وجرّب تاني.',
  unauthorized: 'محتاج تسجّل دخولك الأول عشان تستخدم الميزة دي.',
  forbidden: 'الميزة دي مش متاحة لحسابك الحالي.',
  'not-found': 'الخدمة دي مش جاهزة دلوقتي. جرّب بعد شوية.',
  'rate-limited': 'طلبات كتير في وقت قصير. استنى دقيقة وجرّب تاني.',
  quota: 'وصلت لحد الاستخدام المسموح النهاردة. جرّب بكرة أو كلّم الدعم.',
  disabled: 'خدمات الذكاء الاصطناعي متوقفة مؤقتًا. تقدر تكمل شغلك يدويًا عادي.',
  'bad-response': 'وصلنا رد مش مفهوم من الخدمة. جرّب تاني.',
  server: 'حصلت مشكلة عندنا وإحنا بنجهّز الرد. جرّب تاني بعد لحظة.',
  aborted: 'اتلغى الطلب.',
};

export class AiClientError extends Error {
  readonly kind: AiErrorKind;
  readonly status: number | null;
  readonly code: string | null;
  /** Arabic message safe to render as-is. */
  readonly messageAr: string;

  constructor(kind: AiErrorKind, opts: { status?: number | null; code?: string | null; messageAr?: string } = {}) {
    super(opts.messageAr ?? AI_FALLBACK_AR[kind]);
    this.name = 'AiClientError';
    this.kind = kind;
    this.status = opts.status ?? null;
    this.code = opts.code ?? null;
    this.messageAr = this.message;
  }
}

/** Arabic message for any thrown value (AiClientError or not). */
export function aiErrorMessageAr(error: unknown): string {
  if (error instanceof AiClientError) return error.messageAr;
  if (error instanceof Error && /[\u0600-\u06FF]/.test(error.message)) return error.message;
  return AI_FALLBACK_AR.server;
}

export interface AiRequestOptions {
  /** Supabase access token (merchant/admin surfaces). Never logged. */
  authToken?: string | null;
  /** Fresh Turnstile token (public surfaces). */
  turnstileToken?: string | null;
  timeoutMs?: number;
  signal?: AbortSignal;
}

const kindForStatus = (status: number, code: string | null): AiErrorKind => {
  if (code === 'ai_disabled' || code === 'kill_switch') return 'disabled';
  if (code === 'quota_exceeded' || code === 'daily_quota') return 'quota';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404 || status === 501) return 'not-found';
  if (status === 429) return 'rate-limited';
  if (status === 503) return 'disabled';
  return 'server';
};

async function aiFetch<T>(
  path: string,
  init: { method: 'GET' | 'POST'; body?: unknown },
  options: AiRequestOptions,
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? AI_DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  try {
    const isAdminOps = path.includes('/api/ai/admin-ops');
    const res = await fetch(path, {
      method: init.method,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(!isAdminOps && options.authToken
          ? { Authorization: `Bearer ${options.authToken}` }
          : {}),
        ...(options.turnstileToken ? { 'x-turnstile-token': options.turnstileToken } : {}),
      },
      ...(init.method === 'POST'
        ? {
            body: JSON.stringify(
              options.turnstileToken &&
                init.body &&
                typeof init.body === 'object' &&
                !Array.isArray(init.body)
                ? { ...(init.body as Record<string, unknown>), turnstileToken: options.turnstileToken }
                : (init.body ?? {}),
            ),
          }
        : {}),
      signal: controller.signal,
    });
    if (isAdminOps && res.status === 401) notifyAdminUnauthorized();
    const payload = (await res.json().catch(() => null)) as unknown;
    if (!res.ok) {
      const record = asRecord(payload);
      const code = pickString(record, ['code', 'errorCode']);
      const serverAr = pickString(record, ['messageAr', 'errorAr']);
      throw new AiClientError(kindForStatus(res.status, code), {
        status: res.status,
        code,
        // Trust only an Arabic server message; English internals stay hidden.
        messageAr: serverAr && /[\u0600-\u06FF]/.test(serverAr) ? serverAr : undefined,
      });
    }
    if (payload === null || typeof payload !== 'object') {
      throw new AiClientError('bad-response', { status: res.status });
    }
    return payload as T;
  } catch (error) {
    if (error instanceof AiClientError) throw error;
    if (timedOut) throw new AiClientError('timeout');
    if (controller.signal.aborted) throw new AiClientError('aborted');
    throw new AiClientError('network');
  } finally {
    window.clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

/** POST JSON to an /api/ai/* endpoint; throws AiClientError (Arabic). */
export function postAiJson<T = Record<string, unknown>>(
  path: string,
  body: unknown,
  options: AiRequestOptions = {},
): Promise<T> {
  return aiFetch<T>(path, { method: 'POST', body }, options);
}

/** GET JSON from an /api/ai/* endpoint; throws AiClientError (Arabic). */
export function getAiJson<T = Record<string, unknown>>(
  path: string,
  options: AiRequestOptions = {},
): Promise<T> {
  return aiFetch<T>(path, { method: 'GET' }, options);
}

// ---------------------------------------------------------------------------
// Image compression for vision calls: longest side <= 800px, WebP.
// Reuses the shared upload pipeline (EXIF-aware decode, quality ladder)
// through the 'support' slot so a large phone photo is accepted as
// input, then capped hard by the overrides below.
// ---------------------------------------------------------------------------

export interface AiCompressedImage {
  file: File;
  /** data: URL preview (also usable as the product/logo image). */
  dataUrl: string;
  /** Raw base64 payload without the data: prefix, for the API body. */
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  bytes: number;
}

export async function compressImageForAi(
  file: File,
  options: { maxDimension?: number; quality?: number; maxBytes?: number } = {},
): Promise<AiCompressedImage> {
  if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|gif|heic|heif|avif)$/i.test(file.name)) {
    throw new AiClientError('bad-response', {
      messageAr: 'الملف ده مش صورة. اختار صورة JPG أو PNG أو WebP.',
    });
  }
  const maxDimension = Math.min(
    AI_IMAGE_MAX_DIMENSION,
    Math.max(64, Math.round(options.maxDimension ?? AI_IMAGE_MAX_DIMENSION)),
  );
  let processed;
  try {
    processed = await processImageForSlot(file, 'support', {
      maxDimension,
      quality: options.quality ?? 0.8,
      maxBytes: options.maxBytes ?? AI_IMAGE_MAX_BYTES,
    });
  } catch (error) {
    // The pipeline already throws clear Arabic decode errors.
    throw new AiClientError('bad-response', { messageAr: aiErrorMessageAr(error) });
  }
  const dataUrl = await blobToDataUrl(processed.blob);
  return {
    file: processed.blob,
    dataUrl,
    base64: dataUrl.slice(dataUrl.indexOf(',') + 1),
    mimeType: processed.mime,
    width: processed.width,
    height: processed.height,
    bytes: processed.blob.size,
  };
}

// ---------------------------------------------------------------------------
// Defensive payload readers. Server payloads are `unknown` until read
// through these; components accept the documented field names plus the
// common aliases so a backend rename degrades instead of crashing.
// ---------------------------------------------------------------------------

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function pickString(
  record: Record<string, unknown>,
  keys: readonly string[],
  maxLength = 4000,
): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return sanitizeAiText(value).slice(0, maxLength);
    }
  }
  return null;
}

export function pickNumber(
  record: Record<string, unknown>,
  keys: readonly string[],
): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return null;
}

export function pickStringArray(
  record: Record<string, unknown>,
  keys: readonly string[],
  maxItems = 12,
  maxLength = 200,
): string[] {
  for (const key of keys) {
    const value = record[key];
    if (Array.isArray(value)) {
      const out = value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => sanitizeAiText(item).slice(0, maxLength))
        .filter(Boolean)
        .slice(0, maxItems);
      if (out.length) return out;
    }
  }
  return [];
}

export function pickRecordArray(
  record: Record<string, unknown>,
  keys: readonly string[],
  maxItems = 24,
): Record<string, unknown>[] {
  for (const key of keys) {
    const value = record[key];
    if (Array.isArray(value)) {
      const out = value
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
        .slice(0, maxItems);
      if (out.length) return out;
    }
  }
  return [];
}

// ---------------------------------------------------------------------------
// Banned-label guard for AI-generated copy. The platform purged these
// labels from every surface (2026-12-18/19); model output must never
// reintroduce them into a store, a card, or a chat bubble.
// ---------------------------------------------------------------------------

const BANNED_AI_TEXT_RE =
  /م[ًٌَُِّْ]*حتشم[ةه]?|م[ًٌَُِّْ]*كيّ?ف لمجالك|MosaicLite/gi;

export function containsBannedAiText(value: string): boolean {
  BANNED_AI_TEXT_RE.lastIndex = 0;
  return BANNED_AI_TEXT_RE.test(value);
}

/** Strip banned labels and control chars; collapse the gaps left. */
export function sanitizeAiText(value: string): string {
  return value
    .replace(BANNED_AI_TEXT_RE, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([،.!؟:؛])/g, '$1')
    .trim();
}

/** Clipboard with a textarea fallback (older iOS Safari). */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  }
}
