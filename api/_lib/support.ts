// Sketch Order — M7 mascot support chat shared server logic
// (2026-12-13). Used by api/support/{send,upload,messages}.ts and
// api/admin/support/{conversations,reply}.ts so the ownership,
// attachment and admin rules live in ONE place.
//
// PRIVACY MODEL:
//   * support_conversations / support_messages have RLS with NO
//     anon policy (supabase/support-chat-schema.sql) — guests can
//     never read a thread through PostgREST/Realtime directly.
//     Every guest read/write goes through these endpoints with the
//     service-role key, scoped to the caller's OWN visitor_id
//     (browser uuid) or verified email (Supabase JWT / Google
//     credential via server.ts verifyUser — a bare email in the
//     body is contact info, never proof of ownership).
//   * support-attachments is a PRIVATE bucket. There is no public
//     URL: uploads use signed upload URLs, downloads use
//     short-lived signed URLs, both minted here only after the
//     ownership/admin check. Attachment paths are namespaced
//     v/<visitorId>/… (customer) or admin/<conversationId>/…
//     (admin) and re-validated against the stored object
//     (existence, size, content-type) before a message may
//     reference them — a client cannot attach someone else's file
//     or lie about size/mime.
//   * Admin side is kelshafie8743@gmail.com ONLY (the authorized
//     owner email from the secret gate), verified through
//     auth-verify.ts verifyAdminRequest (Supabase JWT or the
//     x-admin-session secret naming that email), with the Google
//     credential from the gate session as a second proof of the
//     same email. The other platform admin email does NOT pass.
import { randomUUID } from 'node:crypto';
import {
  EMAIL_RE,
  SITE_URL,
  dbError,
  esc,
  fetchWithTimeout,
  header,
  str,
  supabaseRest,
  verifyUser,
  withTimeoutAbortable,
  type ApiRequest,
  type SupabaseConfig,
} from './server.ts';
import { verifyAdminRequest } from './auth-verify.ts';
import { sendNotificationEmail } from './email.ts';

export const SUPPORT_BUCKET = 'support-attachments';
export const SUPPORT_ADMIN_EMAIL = 'kelshafie8743@gmail.com';
export const MAX_ATTACHMENTS = 4;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10MB, matches bucket limit
export const MAX_BODY_CHARS = 4000;
export const SIGNED_URL_TTL_SECONDS = 3600;
export const SUPPORT_AUTO_ACK_AR =
  'وصلتنا رسالتك! فريق Sketch Order هيرد عليك هنا في أقرب وقت — تقدر تتابع الرد من نفس النافذة في أي وقت.';

export type SupportStatus = 'open' | 'pending' | 'closed';
export type SenderType = 'customer' | 'admin' | 'system';
export type Row = Record<string, unknown>;

export interface SupportAttachment {
  path: string;
  name: string;
  mime: string;
  size: number;
  kind: 'image' | 'file';
  /** Short-lived signed download URL (private bucket). Response-only. */
  url?: string | null;
}

// ---------------------------------------------------------------------------
// Attachment allowlist: images + pdf/doc/docx/xls/xlsx/txt/zip.
// Extension AND mime must agree (browsers report a few aliases for
// zip/txt; both are listed). Anything else is refused before a
// signed upload URL is minted, and again when the message claims
// the uploaded object.
// ---------------------------------------------------------------------------
export const ATTACHMENT_TYPES: Record<string, { mimes: string[]; kind: 'image' | 'file' }> = {
  png: { mimes: ['image/png'], kind: 'image' },
  jpg: { mimes: ['image/jpeg'], kind: 'image' },
  jpeg: { mimes: ['image/jpeg'], kind: 'image' },
  webp: { mimes: ['image/webp'], kind: 'image' },
  gif: { mimes: ['image/gif'], kind: 'image' },
  avif: { mimes: ['image/avif'], kind: 'image' },
  pdf: { mimes: ['application/pdf'], kind: 'file' },
  doc: { mimes: ['application/msword'], kind: 'file' },
  docx: {
    mimes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    kind: 'file',
  },
  xls: { mimes: ['application/vnd.ms-excel'], kind: 'file' },
  xlsx: {
    mimes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    kind: 'file',
  },
  txt: { mimes: ['text/plain'], kind: 'file' },
  zip: { mimes: ['application/zip', 'application/x-zip-compressed'], kind: 'file' },
};

export const ACCEPTED_EXTENSIONS = Object.keys(ATTACHMENT_TYPES);

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase().trim() : '';
}

/** Pure validation of one declared file. Returns an Arabic reason or null. */
export function validateDeclaredFile(file: {
  name?: unknown;
  mime?: unknown;
  size?: unknown;
}): string | null {
  const name = str(file.name, 200);
  const mime = str(file.mime, 120).toLowerCase().split(';')[0]?.trim() ?? '';
  const size = typeof file.size === 'number' ? file.size : Number(file.size);
  if (!name) return 'في ملف من غير اسم — اختار الملف تاني.';
  const spec = ATTACHMENT_TYPES[fileExtension(name)];
  if (!spec) {
    return `نوع الملف «${name}» مش مدعوم — المسموح صور و PDF و Word و Excel و TXT و ZIP.`;
  }
  if (!spec.mimes.includes(mime)) {
    return `نوع الملف «${name}» مش مطابق لامتداده — جرّب ملف تاني.`;
  }
  if (!Number.isFinite(size) || size <= 0) return `الملف «${name}» فاضي أو حجمه مش معروف.`;
  if (size > MAX_ATTACHMENT_BYTES) return `الملف «${name}» أكبر من 10MB — صغّره وحاول تاني.`;
  return null;
}

export function attachmentKind(name: string, mime: string): 'image' | 'file' {
  const spec = ATTACHMENT_TYPES[fileExtension(name)];
  if (spec) return spec.kind;
  return mime.toLowerCase().startsWith('image/') ? 'image' : 'file';
}

/** Storage-safe file name: keep the extension, strip everything risky. */
export function sanitizeFileName(name: string): string {
  const ext = fileExtension(name);
  const base = name
    .slice(0, ext ? name.length - ext.length - 1 : name.length)
    .replace(/[^\w\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);
  return `${base || 'file'}${ext ? `.${ext}` : ''}`;
}

export const VISITOR_ID_RE = /^[A-Za-z0-9][A-Za-z0-9\-_]{7,79}$/;
export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidVisitorId(v: unknown): v is string {
  return typeof v === 'string' && VISITOR_ID_RE.test(v.trim());
}

export function normalizeStatus(v: unknown): SupportStatus | null {
  const s = str(v, 20).toLowerCase();
  return s === 'open' || s === 'pending' || s === 'closed' ? s : null;
}

/** Deep link into the admin support inbox, focused on one thread. */
export const adminSupportUrl = (conversationId: string): string =>
  `${SITE_URL}/#/secret-admin?tab=support&conv=${encodeURIComponent(conversationId)}`;

// ---------------------------------------------------------------------------
// Admin gate: kelshafie8743@gmail.com ONLY.
// ---------------------------------------------------------------------------
export type SupportAdminResult =
  | { ok: true; email: string; via: string }
  | { ok: false; status: number; errorCode: string; messageAr: string };

export async function verifySupportAdmin(
  req: ApiRequest,
  body?: Record<string, unknown> | null,
): Promise<SupportAdminResult> {
  // 1) Canonical path: auth-verify verifyAdminRequest (Supabase JWT
  //    for a platform admin, or x-admin-session naming the admin).
  //    Support narrows it to the ONE authorized owner email.
  try {
    const result = await verifyAdminRequest(req);
    if (result.ok && result.email === SUPPORT_ADMIN_EMAIL) {
      return { ok: true, email: result.email, via: result.via };
    }
    if (result.ok && result.email && result.email !== SUPPORT_ADMIN_EMAIL) {
      // A real platform admin, but not the support owner. Still try
      // the Google proof below — Kareem may hold the Supabase
      // session under one email and the gate Google session under
      // kelshafie8743 — before refusing.
    }
  } catch {
    // Fall through to the Google proof; never fail open.
  }

  // 2) Google credential from the secret-gate session (header or
  //    body), verified against Google tokeninfo by verifyUser.
  //    The Authorization header is stripped for this check so a
  //    Supabase JWT for the other admin email cannot shadow it.
  const credential =
    header(req, 'x-google-credential') ||
    str(body?.credential ?? body?.googleCredential, 4000);
  if (credential) {
    const googleOnlyReq: ApiRequest = {
      method: req.method,
      headers: { ...req.headers, authorization: '', 'x-google-credential': credential },
      query: req.query,
    };
    const user = await verifyUser(googleOnlyReq, { credential }).catch(() => null);
    if (user && user.email === SUPPORT_ADMIN_EMAIL) {
      return { ok: true, email: user.email, via: 'google-credential' };
    }
  }

  const hasCredentials = Boolean(
    header(req, 'authorization') || header(req, 'x-admin-session') || credential,
  );
  return hasCredentials
    ? {
        ok: false,
        status: 403,
        errorCode: 'support_admin_required',
        messageAr: `رسائل الدعم متاحة لحساب ${SUPPORT_ADMIN_EMAIL} بس — سجّل دخول الأدمن بالحساب ده وحاول تاني.`,
      }
    : {
        ok: false,
        status: 401,
        errorCode: 'admin_session_required',
        messageAr: 'مفيش جلسة أدمن نشطة — سجّل دخول الأدمن الأول وحاول تاني.',
      };
}

// ---------------------------------------------------------------------------
// Conversation lookup / ownership
// ---------------------------------------------------------------------------
const CONVERSATION_SELECT =
  'id,visitor_id,customer_name,customer_email,customer_phone,customer_avatar_url,google_sub,identity_source,status,unread_for_admin,unread_for_customer,last_message_at,last_message_preview,last_sender_type,page_url,created_at,updated_at';

export async function fetchConversation(
  cfg: SupabaseConfig,
  conversationId: string,
): Promise<Row | null> {
  if (!UUID_RE.test(conversationId)) return null;
  const res = await supabaseRest(
    cfg,
    `support_conversations?id=eq.${encodeURIComponent(conversationId)}&select=${CONVERSATION_SELECT}&limit=1`,
  );
  return res.ok && Array.isArray(res.data) && res.data.length
    ? (res.data[0] as Row)
    : null;
}

/** Latest non-closed conversation for a visitor (thread reuse). */
export async function fetchOpenConversationForVisitor(
  cfg: SupabaseConfig,
  visitorId: string,
): Promise<Row | null> {
  const res = await supabaseRest(
    cfg,
    `support_conversations?visitor_id=eq.${encodeURIComponent(visitorId)}&status=neq.closed&select=${CONVERSATION_SELECT}&order=last_message_at.desc.nullslast,created_at.desc&limit=1`,
  );
  return res.ok && Array.isArray(res.data) && res.data.length
    ? (res.data[0] as Row)
    : null;
}

/**
 * Ownership: the conversation is the caller's own when the
 * visitor_id matches, or a VERIFIED identity email matches the
 * conversation email (same person, new browser). A body-claimed
 * email never counts.
 */
export function ownsConversation(
  conversation: Row,
  visitorId: string,
  verifiedEmail: string | null,
): boolean {
  if (visitorId && str(conversation.visitor_id, 80) === visitorId) return true;
  const email = str(conversation.customer_email, 200).toLowerCase();
  return Boolean(verifiedEmail && email && email === verifiedEmail.toLowerCase());
}

// ---------------------------------------------------------------------------
// Storage: signed upload/download URLs + object re-validation.
// All calls use the service-role key against the PRIVATE bucket.
// ---------------------------------------------------------------------------
function storageHeaders(cfg: SupabaseConfig): Record<string, string> {
  return { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` };
}

const encodePath = (path: string): string =>
  path.split('/').map(encodeURIComponent).join('/');

/** Signed upload URL for one object (client PUTs the bytes directly,
 *  so 10MB files never pass through the serverless body limit). */
export async function createSignedUpload(
  cfg: SupabaseConfig,
  path: string,
): Promise<{ uploadUrl: string; token: string } | null> {
  try {
    const res = await fetchWithTimeout(
      `${cfg.url}/storage/v1/object/upload/sign/${SUPPORT_BUCKET}/${encodePath(path)}`,
      { method: 'POST', headers: { ...storageHeaders(cfg), 'Content-Type': 'application/json' }, body: '{}' },
      8000,
    );
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as Row | null;
    const signed = str(data?.url, 2000);
    const token = str(data?.token, 2000);
    if (!signed) return null;
    const uploadUrl = signed.startsWith('http')
      ? signed
      : `${cfg.url}/storage/v1${signed.startsWith('/') ? '' : '/'}${signed}`;
    return { uploadUrl, token };
  } catch {
    return null;
  }
}

/** Batch signed download URLs. Missing/failed paths map to null. */
export async function signAttachmentUrls(
  cfg: SupabaseConfig,
  paths: string[],
): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const unique = [...new Set(paths.filter(Boolean))];
  for (const p of unique) out.set(p, null);
  if (!unique.length) return out;
  try {
    const res = await fetchWithTimeout(
      `${cfg.url}/storage/v1/object/sign/${SUPPORT_BUCKET}`,
      {
        method: 'POST',
        headers: { ...storageHeaders(cfg), 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn: SIGNED_URL_TTL_SECONDS, paths: unique }),
      },
      8000,
    );
    if (!res.ok) return out;
    const data = (await res.json().catch(() => null)) as unknown;
    if (!Array.isArray(data)) return out;
    for (const item of data as Row[]) {
      const path = str(item.path, 500);
      const signed = str(item.signedURL ?? item.signedUrl, 4000);
      if (!path || !signed) continue;
      out.set(
        path,
        signed.startsWith('http')
          ? signed
          : `${cfg.url}/storage/v1${signed.startsWith('/') ? '' : '/'}${signed}`,
      );
    }
  } catch {
    // Signed URLs are best-effort per message render; the client
    // re-polls and gets fresh ones. Never fail the thread on this.
  }
  return out;
}

/** HEAD the stored object: real size + content-type, or null. */
export async function storedObjectMeta(
  cfg: SupabaseConfig,
  path: string,
): Promise<{ size: number; mime: string } | null> {
  try {
    const res = await fetchWithTimeout(
      `${cfg.url}/storage/v1/object/${SUPPORT_BUCKET}/${encodePath(path)}`,
      { method: 'HEAD', headers: storageHeaders(cfg) },
      8000,
    );
    if (!res.ok) return null;
    const size = Number(res.headers.get('content-length'));
    const mime = (res.headers.get('content-type') ?? '').split(';')[0]?.trim() ?? ''.toLowerCase();
    if (!Number.isFinite(size) || size <= 0) return null;
    return { size, mime };
  } catch {
    return null;
  }
}

/**
 * Validate attachments a message wants to claim: count, declared
 * type/size, path namespace ownership, and the STORED object's
 * real size/mime. Returns normalized attachments or an Arabic error.
 * `allowedPrefixes` e.g. [`v/<visitorId>/`] or [`admin/<convId>/`].
 */
export async function validateClaimedAttachments(
  cfg: SupabaseConfig,
  raw: unknown,
  allowedPrefixes: string[],
): Promise<{ ok: true; attachments: SupportAttachment[] } | { ok: false; messageAr: string }> {
  if (raw == null) return { ok: true, attachments: [] };
  if (!Array.isArray(raw)) return { ok: false, messageAr: 'المرفقات بصيغة مش صالحة — حاول تاني.' };
  if (raw.length > MAX_ATTACHMENTS) {
    return { ok: false, messageAr: `أقصى عدد مرفقات في الرسالة الواحدة ${MAX_ATTACHMENTS} ملفات.` };
  }
  const attachments: SupportAttachment[] = [];
  for (const item of raw as Row[]) {
    const path = str(item?.path, 500);
    const name = str(item?.name, 200);
    const mime = str(item?.mime, 120).toLowerCase().split(';')[0]?.trim() ?? '';
    const size = typeof item?.size === 'number' ? item.size : Number(item?.size);
    const declaredError = validateDeclaredFile({ name, mime, size });
    if (declaredError) return { ok: false, messageAr: declaredError };
    if (!path || path.includes('..') || !allowedPrefixes.some((p) => path.startsWith(p))) {
      return { ok: false, messageAr: 'في مرفق مش تابع للمحادثة دي — ارفع الملف تاني من نفس المحادثة.' };
    }
    const meta = await storedObjectMeta(cfg, path);
    if (!meta) {
      return { ok: false, messageAr: `المرفق «${name}» ما وصلش للسيرفر — ارفعه تاني.` };
    }
    if (meta.size > MAX_ATTACHMENT_BYTES) {
      return { ok: false, messageAr: `الملف «${name}» أكبر من 10MB — صغّره وحاول تاني.` };
    }
    const spec = ATTACHMENT_TYPES[fileExtension(name)];
    if (meta.mime && spec && !spec.mimes.includes(meta.mime)) {
      return { ok: false, messageAr: `نوع الملف «${name}» المخزّن مش مطابق لامتداده — جرّب ملف تاني.` };
    }
    attachments.push({
      path,
      name,
      mime: meta.mime || mime,
      size: meta.size,
      kind: attachmentKind(name, meta.mime || mime),
    });
  }
  return { ok: true, attachments };
}

/** New attachment path inside the caller's namespace. */
export function newAttachmentPath(prefix: string, name: string): string {
  return `${prefix}${randomUUID()}-${sanitizeFileName(name)}`;
}

// ---------------------------------------------------------------------------
// Row -> API shapes (signed URLs attached for attachments)
// ---------------------------------------------------------------------------
export function conversationView(row: Row): Record<string, unknown> {
  return {
    id: str(row.id, 60),
    visitorId: str(row.visitor_id, 80),
    customerName: str(row.customer_name, 120) || null,
    customerEmail: str(row.customer_email, 200) || null,
    customerPhone: str(row.customer_phone, 40) || null,
    customerAvatarUrl: str(row.customer_avatar_url, 500) || null,
    identitySource: str(row.identity_source, 20) || 'guest',
    status: normalizeStatus(row.status) ?? 'open',
    unreadForAdmin: typeof row.unread_for_admin === 'number' ? row.unread_for_admin : 0,
    unreadForCustomer:
      typeof row.unread_for_customer === 'number' ? row.unread_for_customer : 0,
    lastMessageAt: str(row.last_message_at, 60) || null,
    lastMessagePreview: str(row.last_message_preview, 200) || null,
    lastSenderType: str(row.last_sender_type, 20) || null,
    pageUrl: str(row.page_url, 500) || null,
    createdAt: str(row.created_at, 60),
    updatedAt: str(row.updated_at, 60),
  };
}

export async function messageViews(
  cfg: SupabaseConfig,
  rows: Row[],
): Promise<Record<string, unknown>[]> {
  const paths: string[] = [];
  const parsed = rows.map((row) => {
    const raw = Array.isArray(row.attachments) ? (row.attachments as Row[]) : [];
    const attachments: SupportAttachment[] = raw.map((a) => {
      const path = str(a.path, 500);
      if (path) paths.push(path);
      return {
        path,
        name: str(a.name, 200),
        mime: str(a.mime, 120),
        size: typeof a.size === 'number' ? a.size : Number(a.size) || 0,
        kind: a.kind === 'image' ? 'image' : 'file',
      };
    });
    return { row, attachments };
  });
  const signed = await signAttachmentUrls(cfg, paths);
  return parsed.map(({ row, attachments }) => ({
    id: str(row.id, 60),
    conversationId: str(row.conversation_id, 60),
    senderType: (str(row.sender_type, 20) || 'customer') as SenderType,
    senderEmail: str(row.sender_email, 200) || null,
    body: typeof row.body === 'string' ? row.body : '',
    attachments: attachments.map((a) => ({ ...a, url: signed.get(a.path) ?? null })),
    isReadByAdmin: row.is_read_by_admin === true,
    isReadByCustomer: row.is_read_by_customer === true,
    createdAt: str(row.created_at, 60),
  }));
}

export async function fetchMessages(
  cfg: SupabaseConfig,
  conversationId: string,
  opts: { after?: string; limit?: number } = {},
): Promise<Row[] | null> {
  const limit = Math.min(Math.max(opts.limit ?? 200, 1), 500);
  let path =
    `support_messages?conversation_id=eq.${encodeURIComponent(conversationId)}` +
    `&select=id,conversation_id,sender_type,sender_email,body,attachments,is_read_by_admin,is_read_by_customer,created_at` +
    `&order=created_at.asc&limit=${limit}`;
  if (opts.after && !Number.isNaN(Date.parse(opts.after))) {
    path += `&created_at=gt.${encodeURIComponent(opts.after)}`;
  }
  const res = await supabaseRest(cfg, path);
  return res.ok && Array.isArray(res.data) ? (res.data as Row[]) : null;
}

/** Insert one message; returns the stored row or a DbError-shaped failure. */
export async function insertMessage(
  cfg: SupabaseConfig,
  input: {
    conversationId: string;
    senderType: SenderType;
    senderEmail?: string | null;
    body: string;
    attachments: SupportAttachment[];
    readByAdmin: boolean;
    readByCustomer: boolean;
  },
): Promise<{ ok: true; row: Row } | { ok: false; messageAr: string; code: string }> {
  const res = await supabaseRest(cfg, 'support_messages', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      conversation_id: input.conversationId,
      sender_type: input.senderType,
      sender_email: input.senderEmail || null,
      body: input.body.slice(0, MAX_BODY_CHARS),
      attachments: input.attachments.map(({ path, name, mime, size, kind }) => ({
        path,
        name,
        mime,
        size,
        kind,
      })),
      is_read_by_admin: input.readByAdmin,
      is_read_by_customer: input.readByCustomer,
    }),
  });
  if (!res.ok || !Array.isArray(res.data) || !res.data.length) {
    const err = dbError('support_message_insert', res, 'الرسالة ما اتبعتتش — حاول تاني.');
    return { ok: false, messageAr: err.messageAr, code: err.code };
  }
  return { ok: true, row: res.data[0] as Row };
}

export async function patchConversation(
  cfg: SupabaseConfig,
  conversationId: string,
  patch: Record<string, unknown>,
): Promise<boolean> {
  const res = await supabaseRest(
    cfg,
    `support_conversations?id=eq.${encodeURIComponent(conversationId)}`,
    { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) },
  );
  return res.ok;
}

export const messagePreview = (body: string, attachments: SupportAttachment[]): string => {
  const text = body.trim().replace(/\s+/g, ' ').slice(0, 140);
  if (text) return text;
  if (attachments.length) return `📎 ${attachments[0]?.name ?? 'ملف'}${attachments.length > 1 ? ` +${attachments.length - 1}` : ''}`;
  return '';
};

// ---------------------------------------------------------------------------
// Admin email notification (non-blocking: a mail failure never
// fails the customer's send; the result is reported honestly).
// Sent on a new conversation and on the unread 0 -> 1 transition
// so a chatty thread does not spam the inbox per message.
//
// SENDER PATH (Kareem 2026-12-13 23:03, exact):
//   PRIMARY   EmailJS -> ADMIN_NOTIFICATION_EMAIL (default
//             sketchorder.eg@gmail.com), sent FROM the EmailJS
//             service connected to sketchorder.eg@gmail.com,
//             from_name 'Sketch Order', reply_to the customer
//             email when valid.
//   SECONDARY Resend copy -> karimo07zsc@gmail.com ONLY (no
//             Resend attempt to the primary), From name
//             'Sketch Order', reply_to the customer when valid.
// ---------------------------------------------------------------------------
export async function notifyAdminSupportMessage(input: {
  conversationId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  body: string;
  attachmentCount: number;
  isNewConversation: boolean;
}): Promise<boolean> {
  const link = adminSupportUrl(input.conversationId);
  const who = input.customerName || input.customerEmail || input.customerPhone || 'زائر';
  const subject = input.isNewConversation
    ? `Sketch Order – رسالة دعم جديدة من ${who}`
    : `Sketch Order – رد جديد في محادثة دعم من ${who}`;
  const preview = input.body.trim().slice(0, 500) || '(مرفقات بس)';
  const html = [
    '<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.8">',
    `<h2>${esc(subject)}</h2>`,
    `<p><b>العميل:</b> ${esc(who)}${input.customerEmail ? ` — ${esc(input.customerEmail)}` : ''}${input.customerPhone ? ` — ${esc(input.customerPhone)}` : ''}</p>`,
    `<p style="white-space:pre-wrap">${esc(preview)}</p>`,
    input.attachmentCount ? `<p>📎 ${input.attachmentCount} مرفق في الرسالة (بيتفتح من لوحة الأدمن بس).</p>` : '',
    `<p><a href="${esc(link)}">افتح المحادثة في لوحة الأدمن</a></p>`,
    '</div>',
  ].join('');
  const text = `${subject}\n${preview}\n${link}`;
  try {
    const result = await withTimeoutAbortable(
      (deadline) =>
        sendNotificationEmail({
        subject,
        html,
        text,
        delivery: 'emailjs-primary',
        fromName: 'Sketch Order',
        copyToOwner: true,
        replyTo: EMAIL_RE.test(input.customerEmail) ? input.customerEmail : undefined,
        emailJsParams: {
          customer_name: who,
          customer_email: input.customerEmail,
          message: preview,
            admin_link: link,
          },
          signal: deadline.signal,
          deadlineAt: deadline.deadlineAt,
        }),
      6000,
      null,
    );
    return Boolean(result?.ok);
  } catch {
    return false;
  }
}
