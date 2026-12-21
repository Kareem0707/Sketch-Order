// Sketch Order — M7 support chat: attachment upload tickets.
// POST /api/support/upload
//   Customer: { visitorId, files:[{name,mime,size}] } (max 4)
//   Admin:    { conversationId, files:[...] } + admin session cookie
//   -> { ok, uploads:[{path, uploadUrl, name, mime, size, kind}] }
//
// The file BYTES never pass through this function (10MB x 4 would
// blow the serverless body limit): the client PUTs each file
// straight to the PRIVATE support-attachments bucket through the
// signed upload URL minted here, with progress from XHR. Mime and
// size are validated server-side BEFORE the ticket is minted
// (allowlist: images + pdf/doc/docx/xls/xlsx/txt/zip, 10MB each),
// the bucket enforces the same limit/mime list, and send/reply
// re-validate the stored object before a message may claim it.
// Paths are namespaced v/<visitorId>/… or admin/<conversationId>/…
// so one visitor can never claim another visitor's upload.
import {
  envNotConfiguredBody,
  isSameOrigin,
  parseBody,
  str,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import {
  MAX_ATTACHMENTS,
  attachmentKind,
  createSignedUpload,
  fetchConversation,
  isValidVisitorId,
  validateDeclaredFile,
  verifySupportAdmin,
  type Row,
} from '../support.ts';
import { enforceRateLimit, safeApiError } from '../rate-limit.ts';
import { enforceTurnstile } from '../turnstile.ts';
import { uuidObjectPath } from '../upload-validation.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'الطريقة دي مش مدعومة.' });
    return;
  }
  if (!isSameOrigin(req)) {
    res.status(403).json({ ok: false, errorCode: 'cross_origin', messageAr: 'الطلب ده من مصدر غير مسموح.' });
    return;
  }
  const cfg = supabaseServiceConfig();
  if (!cfg) {
    res.status(503).json(envNotConfiguredBody());
    return;
  }
  const body = parseBody(req);
  if (!body) {
    res.status(400).json({ ok: false, errorCode: 'bad_body', messageAr: 'بيانات الرفع مش صالحة — حاول تاني.' });
    return;
  }

  if (
    !(await enforceRateLimit(req, res, {
      bucket: 'support-upload',
      limit: 20,
      windowSec: 600,
      identity: str(body.visitorId, 80) || str(body.conversationId, 60) || undefined,
    }))
  ) {
    return;
  }
  // Stage 1: attachment-ticket minting is Turnstile-protected for
  // BOTH paths — guest visitor uploads and admin conversation
  // uploads alike (action 'support_upload', distinct from
  // support_guest_send; tokens are single-use). The admin inbox
  // client must mint a matching token too.
  if (!(await enforceTurnstile(req, res, body, 'support_upload'))) {
    return;
  }
  const files = Array.isArray(body.files) ? (body.files as Row[]) : [];
  if (!files.length) {
    res.status(400).json({ ok: false, errorCode: 'no_files', messageAr: 'اختار ملف الأول.' });
    return;
  }
  if (files.length > MAX_ATTACHMENTS) {
    res.status(400).json({
      ok: false,
      errorCode: 'too_many_files',
      messageAr: `أقصى عدد مرفقات في الرسالة الواحدة ${MAX_ATTACHMENTS} ملفات.`,
    });
    return;
  }
  for (const file of files) {
    const error = validateDeclaredFile(file);
    if (error) {
      res.status(400).json({ ok: false, errorCode: 'bad_file', messageAr: error });
      return;
    }
  }

  // Namespace: admin uploads land under the conversation; customer
  // uploads under their visitor id. An admin-shaped request
  // (conversationId without visitorId) must prove the support admin.
  const visitorId = str(body.visitorId, 80);
  const conversationId = str(body.conversationId, 60);
  let prefix = '';
  if (visitorId && isValidVisitorId(visitorId)) {
    prefix = `v/${visitorId}/`;
  } else if (conversationId) {
    const admin = await verifySupportAdmin(req, body);
    if (!admin.ok) {
      res.status(admin.status).json({ ok: false, errorCode: admin.errorCode, messageAr: admin.messageAr });
      return;
    }
    const conversation = await fetchConversation(cfg, conversationId);
    if (!conversation) {
      res.status(404).json({ ok: false, errorCode: 'conversation_not_found', messageAr: 'المحادثة دي مش موجودة.' });
      return;
    }
    prefix = `admin/${conversationId}/`;
  } else {
    res.status(400).json({ ok: false, errorCode: 'bad_visitor', messageAr: 'جلسة الدعم مش صالحة — حدّث الصفحة وحاول تاني.' });
    return;
  }

  const uploads: Record<string, unknown>[] = [];
  for (const file of files) {
    const name = str(file.name, 200);
    const mime = str(file.mime, 120).toLowerCase().split(';')[0]?.trim() ?? '';
    const size = typeof file.size === 'number' ? file.size : Number(file.size);
    // WAVE 3: UUID path only — the client file name is metadata,
    // never part of the storage key. Bytes are magic-checked at
    // claim time in support/send (signed PUT bypasses this fn).
    const ext = name.includes('.') ? name.split('.').pop() ?? '' : '';
    const path = uuidObjectPath(prefix.replace(/\/+$/, ''), ext);
    const signed = await createSignedUpload(cfg, path);
    if (!signed) {
      res.status(502).json({
        ok: false,
        errorCode: 'upload_ticket_failed',
        messageAr: 'رفع المرفقات مش متاح دلوقتي — اتأكد إن مخزن المرفقات مهيأ وحاول تاني.',
      });
      return;
    }
    uploads.push({
      path,
      uploadUrl: signed.uploadUrl,
      name,
      mime,
      size,
      kind: attachmentKind(name, mime),
    });
  }

  res.status(200).json({ ok: true, uploads });
  } catch (err) {
    safeApiError(err, res, { scope: 'support/upload', status: 502 });
  }
}
