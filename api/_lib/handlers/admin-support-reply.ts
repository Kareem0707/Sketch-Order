// Sketch Order — M7 support inbox: admin replies to a thread.
// POST /api/admin/support/reply
//   { conversationId, body, attachments?[{path,name,mime,size}] }
//   Attachments are uploaded first via /api/support/upload with
//   the admin proof (namespace admin/<conversationId>/…) and are
//   re-validated against the stored object here.
//
// AUTH: the ADMIN_OWNER_EMAIL owner ONLY (verifySupportAdmin).
// A reply marks the thread 'pending' (waiting on the customer),
// bumps unread_for_customer (dock badge) and clears the admin
// unread for the thread. Replying to a closed thread reopens it
// as pending.
import {
  envNotConfiguredBody,
  isSameOrigin,
  parseBody,
  str,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import {
  deleteStoredObject,
  fetchStoredHead,
  sniffMatchesDeclared,
} from '../upload-validation.ts';
import {
  MAX_BODY_CHARS,
  SUPPORT_BUCKET,
  conversationView,
  fetchConversation,
  insertMessage,
  messagePreview,
  messageViews,
  patchConversation,
  validateClaimedAttachments,
  verifySupportAdmin,
} from '../support.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'الطريقة دي مش مدعومة.' });
    return;
  }
  if (!isSameOrigin(req)) {
    res.status(403).json({ ok: false, errorCode: 'cross_origin', messageAr: 'الطلب ده من مصدر غير مسموح.' });
    return;
  }
  const body = parseBody(req);
  const admin = await verifySupportAdmin(req, body);
  if (!admin.ok) {
    res.status(admin.status).json({ ok: false, errorCode: admin.errorCode, messageAr: admin.messageAr });
    return;
  }
  // WAVE 3 (SEC10): bound admin-reply bursts per IP + admin email.
  if (
    !(await enforceRateLimit(req, res, {
      bucket: 'admin-support-reply',
      limit: 60,
      windowSec: 60,
      identity: admin.email,
    }))
  ) {
    return;
  }
  const cfg = supabaseServiceConfig();
  if (!cfg) {
    res.status(503).json(envNotConfiguredBody());
    return;
  }
  if (!body) {
    res.status(400).json({ ok: false, errorCode: 'bad_body', messageAr: 'بيانات الرد مش صالحة — حاول تاني.' });
    return;
  }

  const conversationId = str(body.conversationId ?? body.id, 60);
  const text = str(body.body, MAX_BODY_CHARS + 1);
  if (text.length > MAX_BODY_CHARS) {
    res.status(400).json({ ok: false, errorCode: 'body_too_long', messageAr: 'الرد طويل زيادة — اختصره وحاول تاني.' });
    return;
  }
  const hasAttachments = Array.isArray(body.attachments) && body.attachments.length > 0;
  if (!text && !hasAttachments) {
    res.status(400).json({ ok: false, errorCode: 'empty_message', messageAr: 'اكتب رد أو ارفع مرفق الأول.' });
    return;
  }

  const conversation = await fetchConversation(cfg, conversationId);
  if (!conversation) {
    res.status(404).json({ ok: false, errorCode: 'conversation_not_found', messageAr: 'المحادثة دي مش موجودة.' });
    return;
  }

  const claimed = await validateClaimedAttachments(cfg, body.attachments, [
    `admin/${conversationId}/`,
  ]);
  if (!claimed.ok) {
    res.status(400).json({ ok: false, errorCode: 'bad_attachment', messageAr: claimed.messageAr });
    return;
  }
  // WAVE 3 (SEC11/21/34): magic bytes decide, not the declared
  // mime — same claim check support-send applies to customers.
  // A mismatch deletes the stored object and refuses the claim.
  for (const attachment of claimed.attachments) {
    const head = await fetchStoredHead(cfg, SUPPORT_BUCKET, attachment.path);
    if (!head || !sniffMatchesDeclared(head, attachment.mime)) {
      await deleteStoredObject(cfg, SUPPORT_BUCKET, attachment.path);
      res.status(400).json({
        ok: false,
        errorCode: 'bad_attachment_type',
        messageAr: `محتوى الملف «${attachment.name}» مش مطابق لنوعه — ارفع الملف الأصلي وحاول تاني.`,
      });
      return;
    }
  }

  const inserted = await insertMessage(cfg, {
    conversationId,
    senderType: 'admin',
    senderEmail: admin.email,
    body: text,
    attachments: claimed.attachments,
    readByAdmin: true,
    readByCustomer: false,
  });
  if (!inserted.ok) {
    res.status(502).json({ ok: false, errorCode: inserted.code, messageAr: inserted.messageAr });
    return;
  }

  const unreadForCustomer =
    (typeof conversation.unread_for_customer === 'number'
      ? conversation.unread_for_customer
      : 0) + 1;
  const nowIso = new Date().toISOString();
  await patchConversation(cfg, conversationId, {
    status: 'pending',
    unread_for_admin: 0,
    unread_for_customer: unreadForCustomer,
    last_message_at: nowIso,
    last_message_preview: messagePreview(text, claimed.attachments),
    last_sender_type: 'admin',
  });
  conversation.status = 'pending';
  conversation.unread_for_admin = 0;
  conversation.unread_for_customer = unreadForCustomer;
  conversation.last_message_at = nowIso;
  conversation.last_message_preview = messagePreview(text, claimed.attachments);
  conversation.last_sender_type = 'admin';

  const [messageView] = await messageViews(cfg, [inserted.row]);
  res.status(200).json({
    ok: true,
    conversation: conversationView(conversation),
    message: messageView,
  });
}
