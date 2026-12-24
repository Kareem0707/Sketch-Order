// Sketch Order — M7 mascot support chat client (2026-12-13).
// Talks only to /api/support/* (customer) and /api/admin/support/*
// (admin inbox). The visitor id + conversation id live in
// localStorage so the thread (and the unread badge) survives
// reloads; identity auto-fills from the stored Google profile and
// the server verifies the credential/session when present — the
// profile alone is never trusted server-side.
// Phase 1.6 bundle: no supabase-js here — the only use was reading
// the session Bearer token, which restClient reads (and refreshes)
// from the same stored session. Keeps the supabase vendor chunk
// out of the support widget closure on home/templates.
import { getRestAccessToken } from './restClient';
import { getStoredGoogleProfile } from '../services/googleAuthService';
import { GOOGLE_CREDENTIAL_KEY } from './userScope';
import { safeLocalSet, safeJsonParse } from './safe';
import { notifyAdminUnauthorized } from './adminSession';
// Bundle trim (2026-12-19): high-res-uploader is dynamic-imported
// inside uploadSupportFiles only when an image is actually attached,
// so the support widget on home/templates no longer downloads the
// image-conversion pipeline (~2.2 KB gz) on first visit. Behavior
// is unchanged: conversion still runs before the upload ticket.
const isHeicFile = (file: File): boolean => {
  const mime = file.type.toLowerCase();
  const ext = file.name.includes('.')
    ? (file.name.split('.').pop() ?? '').toLowerCase()
    : '';
  return (
    mime === 'image/heic' ||
    mime === 'image/heif' ||
    mime === 'image/heic-sequence' ||
    mime === 'image/heif-sequence' ||
    ext === 'heic' ||
    ext === 'heif'
  );
};

export const MASCOT_SRC = '/brand/support-mascot.png';
export const MASCOT_FALLBACK_SRC = '/brand/sketch-order-mascot-seal.webp';
export const MAX_ATTACHMENTS = 4;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
// HEIC/HEIF are pickable so Safari can convert them to WebP before
// upload; where the browser cannot decode them, conversion fails
// with a clear Arabic error and nothing is uploaded.
export const ATTACHMENT_ACCEPT =
  'image/png,image/jpeg,image/webp,image/gif,image/avif,image/heic,image/heif,.heic,.heif,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip';
/** Pre-conversion pick cap for images (converted WebP is far smaller). */
export const MAX_IMAGE_PICK_BYTES = 25 * 1024 * 1024;

const VISITOR_KEY = 'sketch_support_visitor_id';
const CONVERSATION_KEY = 'sketch_support_conversation_id';
const IDENTITY_KEY = 'sketch_support_identity';

export type SupportStatus = 'open' | 'pending' | 'closed';

export interface SupportAttachmentView {
  path: string;
  name: string;
  mime: string;
  size: number;
  kind: 'image' | 'file';
  url: string | null;
}

export interface SupportMessageView {
  id: string;
  conversationId: string;
  senderType: 'customer' | 'admin' | 'system';
  senderEmail: string | null;
  body: string;
  attachments: SupportAttachmentView[];
  isReadByAdmin: boolean;
  isReadByCustomer: boolean;
  createdAt: string;
}

export interface SupportConversationView {
  id: string;
  visitorId: string;
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  customerAvatarUrl: string | null;
  identitySource: string;
  status: SupportStatus;
  unreadForAdmin: number;
  unreadForCustomer: number;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  lastSenderType: string | null;
  pageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupportIdentity {
  name: string;
  email: string;
  phone: string;
  /** True when name/email came from the signed-in Google profile. */
  fromGoogle: boolean;
}

export function getVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_KEY);
    if (existing && /^[A-Za-z0-9][A-Za-z0-9\-_]{7,79}$/.test(existing)) return existing;
    const id = crypto.randomUUID(); // F9 crypto-only
    safeLocalSet(VISITOR_KEY, id);
    return id;
  } catch {
    return `v-${Date.now().toString(36)}-${performance.now().toString(36).replace('.', '')}`;
  }
}

export function getStoredConversationId(): string {
  try {
    return localStorage.getItem(CONVERSATION_KEY) ?? '';
  } catch {
    return '';
  }
}

export function storeConversationId(id: string): void {
  try {
    if (id) safeLocalSet(CONVERSATION_KEY, id);
    else localStorage.removeItem(CONVERSATION_KEY);
  } catch {
    // Private mode: the thread still works for this session.
  }
}

/** Google profile first (auto), else the saved guest identity. */
export function readSupportIdentity(): SupportIdentity {
  const google = getStoredGoogleProfile();
  if (google?.email) {
    return {
      name: google.name ?? '',
      email: google.email,
      phone: '',
      fromGoogle: true,
    };
  }
  try {
    const raw = localStorage.getItem(IDENTITY_KEY);
    if (raw) {
      const parsed = safeJsonParse(raw) as Partial<SupportIdentity>;
      return {
        name: parsed.name ?? '',
        email: parsed.email ?? '',
        phone: parsed.phone ?? '',
        fromGoogle: false,
      };
    }
  } catch {
    // fall through to empty
  }
  return { name: '', email: '', phone: '', fromGoogle: false };
}

export function saveGuestIdentity(identity: SupportIdentity): void {
  try {
    safeLocalSet(
      IDENTITY_KEY,
      JSON.stringify({ name: identity.name, email: identity.email, phone: identity.phone }),
    );
  } catch {
    // non-fatal
  }
}

/** Proof headers: Supabase session JWT and/or Google credential. */
async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  try {
    const credential = sessionStorage.getItem(GOOGLE_CREDENTIAL_KEY);
    if (credential) headers['x-google-credential'] = credential;
  } catch {
    // ignore
  }
  try {
    const accessToken = await getRestAccessToken();
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
  } catch {
    // guest flow continues without a session
  }
  return headers;
}

export interface SupportApiError extends Error {
  status: number;
  errorCode: string;
}

async function apiJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  // Stage 1 M5: admin inbox calls are cookie-only
  // (credentials:'include', NO Authorization/x-admin-session/
  // Google-credential headers); customer calls keep their proof
  // headers. A 401 on an admin call returns the panel to the gate.
  const isAdminCall = url.startsWith('/api/admin/');
  const res = await fetch(url, {
    ...init,
    // Admin inbox answers are never HTTP-cached client-side either
    // (router + vercel.json already send no-store; a stale cached
    // list is how conversations appear to vanish).
    ...(isAdminCall
      ? { credentials: 'include' as const, cache: 'no-store' as const }
      : {}),
    headers: {
      'Content-Type': 'application/json',
      ...(isAdminCall ? {} : await authHeaders()),
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  if (isAdminCall && res.status === 401) notifyAdminUnauthorized();
  const data = (await res.json().catch(() => null)) as
    | (T & {
        ok?: boolean;
        messageAr?: string;
        errorCode?: string;
        code?: string;
      })
    | null;
  if (
    isAdminCall &&
    res.status === 403 &&
    (data?.code === 'admin_required' || data?.errorCode === 'admin_required')
  ) {
    notifyAdminUnauthorized();
  }
  if (!res.ok || !data || data.ok === false) {
    const err = new Error(
      data?.messageAr ?? 'حصلت مشكلة في الاتصال — حاول تاني بعد شوية.',
    ) as SupportApiError;
    err.status = res.status;
    err.errorCode = data?.errorCode ?? 'network';
    throw err;
  }
  return data;
}

// ---------------------------------------------------------------------------
// Customer API
// ---------------------------------------------------------------------------
export interface SendResult {
  conversation: SupportConversationView;
  message: SupportMessageView;
  ack: SupportMessageView | null;
  isNewConversation: boolean;
  emailNotified: boolean;
}

export function sendSupportMessage(input: {
  visitorId: string;
  conversationId?: string;
  identity: SupportIdentity;
  body: string;
  attachments: { path: string; name: string; mime: string; size: number }[];
  /** Honeypot value from the hidden sk_hp_website field (SEC10). */
  honeypot?: string;
  /** Turnstile token (support_guest_send). Fail-closed: guests
   *  must present a fresh token; the server accepts either a
   *  verified identity or a valid token, never neither. */
  turnstileToken?: string;
  signal?: AbortSignal;
}): Promise<SendResult> {
  return apiJson<SendResult>('/api/support/send', {
    method: 'POST',
    signal: input.signal,
    body: JSON.stringify({
      visitorId: input.visitorId,
      conversationId: input.conversationId || undefined,
      identity: {
        name: input.identity.name,
        email: input.identity.email,
        phone: input.identity.phone,
      },
      body: input.body,
      attachments: input.attachments,
      sk_hp_website: input.honeypot ?? '',
      turnstileToken: input.turnstileToken,
      pageUrl: typeof window !== 'undefined' ? window.location.href : undefined,
    }),
  });
}

export interface ThreadResult {
  conversation: SupportConversationView | null;
  messages: SupportMessageView[];
  unreadForCustomer: number;
}

export function fetchSupportThread(
  visitorId: string,
  conversationId?: string,
  signal?: AbortSignal,
): Promise<ThreadResult> {
  const params = new URLSearchParams({ visitorId });
  if (conversationId) params.set('conversationId', conversationId);
  return apiJson<ThreadResult>(`/api/support/messages?${params.toString()}`, { signal });
}

export function markSupportThreadRead(
  visitorId: string,
  conversationId: string,
  signal?: AbortSignal,
): Promise<{ conversation: SupportConversationView; unreadForCustomer: number }> {
  return apiJson('/api/support/messages', {
    method: 'POST',
    signal,
    body: JSON.stringify({ visitorId, conversationId, action: 'markRead' }),
  });
}

// ---------------------------------------------------------------------------
// Attachments: ticket -> direct PUT to the private bucket (progress
// via XHR) -> claim in send/reply. Shared by widget + admin inbox;
// admin uploads pass conversationId instead of visitorId.
// ---------------------------------------------------------------------------
export interface UploadedAttachment {
  path: string;
  name: string;
  mime: string;
  size: number;
  kind: 'image' | 'file';
}

interface UploadTicket extends UploadedAttachment {
  uploadUrl: string;
}

export async function uploadSupportFiles(
  owner: { visitorId: string } | { conversationId: string },
  pickedFiles: File[],
  onProgress?: (fileIndex: number, percent: number) => void,
  turnstileToken?: string,
): Promise<UploadedAttachment[]> {
  // Stage 1 fail-closed: support_upload token required on BOTH the
  // guest (visitorId) and admin-conversation paths.
  if (!turnstileToken) {
    throw new Error(
      'تعذّر إتمام التحقق الأمني — اضغط «إعادة المحاولة» أو حدّث الصفحة للمتابعة',
    );
  }
  // Pass B: every image attachment is converted to WebP client-side
  // (q0.82, <=1920px) BEFORE the upload ticket is minted, so the
  // ticket, storage key, name and MIME are all `.webp`/`image/webp`
  // and the server magic check sees RIFF/WEBP bytes. PDFs and
  // documents upload untouched. An undecodable image (HEIC on
  // desktop Chrome) throws a clear Arabic error; nothing uploads.
  const files: File[] = [];
  let convertImageToWebP:
    | ((file: File, slot: 'support') => Promise<File>)
    | null = null;
  for (const file of pickedFiles) {
    const isImage =
      file.type.toLowerCase().startsWith('image/') || isHeicFile(file);
    if (isImage && !convertImageToWebP) {
      convertImageToWebP = (await import('../utils/high-res-uploader'))
        .convertImageToWebP;
    }
    files.push(
      isImage && convertImageToWebP
        ? await convertImageToWebP(file, 'support')
        : file,
    );
  }
  const { uploads } = await apiJson<{ uploads: UploadTicket[] }>('/api/support/upload', {
    method: 'POST',
    body: JSON.stringify({
      ...owner,
      files: files.map((f) => ({ name: f.name, mime: f.type, size: f.size })),
      turnstileToken,
    }),
  });
  const done: UploadedAttachment[] = [];
  for (let i = 0; i < files.length; i += 1) {
    const ticket = uploads[i];
    await putWithProgress(ticket.uploadUrl, files[i], (pct) => onProgress?.(i, pct));
    done.push({
      path: ticket.path,
      name: ticket.name,
      mime: ticket.mime,
      size: ticket.size,
      kind: ticket.kind,
    });
  }
  return done;
}

function putWithProgress(
  url: string,
  file: File,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`رفع «${file.name}» فشل — حاول تاني.`));
      }
    };
    xhr.onerror = () => reject(new Error(`رفع «${file.name}» فشل — اتأكد من النت وحاول تاني.`));
    xhr.send(file);
  });
}

/** Client-side mirror of the server allowlist (fast feedback only;
 *  the server re-validates mime/size and the stored object). */
export function validateClientFile(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const allowed = [
    'png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'heic', 'heif',
    'pdf', 'doc', 'docx', 'xls', 'xlsx', 'txt', 'zip',
  ];
  if (!allowed.includes(ext)) {
    return `نوع الملف «${file.name}» مش مدعوم — المسموح صور و PDF و Word و Excel و TXT و ZIP.`;
  }
  // Images convert to WebP before upload, so the pick may be larger
  // than the 10MB stored-attachment cap; documents may not.
  const isImage = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'heic', 'heif'].includes(ext);
  const limit = isImage ? MAX_IMAGE_PICK_BYTES : MAX_ATTACHMENT_BYTES;
  if (file.size > limit) {
    return `الملف «${file.name}» أكبر من ${Math.round(limit / (1024 * 1024))}MB — صغّره وحاول تاني.`;
  }
  if (!file.size) return `الملف «${file.name}» فاضي.`;
  return null;
}

export const formatFileSize = (bytes: number): string => {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

// ---------------------------------------------------------------------------
// Admin API (owner-cookie only, enforced server-side)
// ---------------------------------------------------------------------------
export interface AdminConversationsResult {
  conversations: SupportConversationView[];
  unreadTotal: number;
  counts: { all: number; open: number; pending: number; closed: number; unread: number };
}

export function fetchAdminConversations(
  status: SupportStatus | 'all',
  q: string,
): Promise<AdminConversationsResult> {
  const params = new URLSearchParams();
  // Ask for the server cap explicitly: counts are derived from the
  // returned array, so the page size is the inbox ceiling — never
  // let the default page silently truncate the list under its count.
  params.set('limit', '500');
  if (status !== 'all') params.set('status', status);
  if (q.trim()) params.set('q', q.trim());
  const qs = params.toString();
  return apiJson<AdminConversationsResult>(
    `/api/admin/support/conversations${qs ? `?${qs}` : ''}`,
  );
}

export function fetchAdminThread(
  id: string,
  markRead = true,
): Promise<{ conversation: SupportConversationView; messages: SupportMessageView[] }> {
  const params = new URLSearchParams({ id });
  if (markRead) params.set('markRead', '1');
  return apiJson(`/api/admin/support/conversations?${params.toString()}`);
}

export function setAdminConversationStatus(
  id: string,
  status: SupportStatus,
): Promise<{ conversation: SupportConversationView }> {
  return apiJson('/api/admin/support/conversations', {
    method: 'POST',
    body: JSON.stringify({ action: 'status', id, status }),
  });
}

export function replyAdminSupport(input: {
  conversationId: string;
  body: string;
  attachments: { path: string; name: string; mime: string; size: number }[];
}): Promise<{ conversation: SupportConversationView; message: SupportMessageView }> {
  return apiJson('/api/admin/support/reply', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}


export interface SupportCustomerProfile {
  name: string; email: string | null; phone: string | null;
  orders: { code: string|null; brandName: string; slug: string; templateName: string; plan: string; status: string; amount: number|null; createdAt: string }[];
  stores: { slug: string; brandName: string; plan: string; status: string; templateId: string; createdAt: string; ordersCount: number; url: string }[];
  purchasedTemplates: { orderCode?: string; storeSlug?: string; storeName?: string; templateSlug?: string; planId?: string; status?: string; purchasedAt?: string }[];
  supportConversations: number;
}
export function fetchAdminCustomerProfile(conversationId: string): Promise<{ profile: SupportCustomerProfile }> {
  return apiJson(`/api/admin/support/conversations?profile=${encodeURIComponent(conversationId)}`);
}
