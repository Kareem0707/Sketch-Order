// Sketch Order — M7 support chat: customer sends a message.
// POST /api/support/send
//   { visitorId, conversationId?, identity?{name,email,phone},
//     body, attachments?[{path,name,mime,size}], pageUrl? }
//   Optional proof headers: Authorization Bearer <Supabase JWT>
//   and/or x-google-credential — when either verifies, the
//   identity is taken from the VERIFIED account (Google auto),
//   never from body claims.
//
// Behaviour:
//   * Reuses the caller's own conversation (by id when owned, else
//     the visitor's latest non-closed thread) or creates one.
//     A conversationId belonging to someone else is refused —
//     messages only ever land in the caller's own thread.
//   * Guest identity capture: first message needs a name and an
//     email or phone (so the admin can reach the customer back).
//   * Attachments must already be uploaded via
//     /api/support/upload into v/<visitorId>/… and are re-validated
//     against the stored object (count/mime/size) server-side.
//   * First message in a new conversation also stores the system
//     auto-ack; the client shows a typing indicator then the ack.
//   * Admin email notification is non-blocking (new conversation
//     or unread 0->1 only) with a deep link to the inbox thread.
//   * A customer message on a closed thread reopens it.
import {
  EMAIL_RE,
  envNotConfiguredBody,
  isSameOrigin,
  parseBody,
  str,
  supabaseRest,
  supabaseServiceConfig,
  verifyUser,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import {
  MAX_BODY_CHARS,
  SUPPORT_AUTO_ACK_AR,
  fetchConversation,
  fetchOpenConversationForVisitor,
  insertMessage,
  isValidVisitorId,
  messagePreview,
  messageViews,
  notifyAdminSupportMessage,
  ownsConversation,
  patchConversation,
  SUPPORT_BUCKET,
  conversationView,
  validateClaimedAttachments,
  type Row,
} from '../support.ts';
import {
  enforceRateLimit,
  isHoneypotTripped,
  safeApiError,
} from '../rate-limit.ts';
import { enforceTurnstile } from '../turnstile.ts';
import {
  deleteStoredObject,
  fetchStoredHead,
  sniffMatchesDeclared,
} from '../upload-validation.ts';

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
    res.status(400).json({ ok: false, errorCode: 'bad_body', messageAr: 'بيانات الرسالة مش صالحة — حاول تاني.' });
    return;
  }

  const visitorId = str(body.visitorId, 80);
  if (!isValidVisitorId(visitorId)) {
    res.status(400).json({ ok: false, errorCode: 'bad_visitor', messageAr: 'جلسة الدعم مش صالحة — حدّث الصفحة وحاول تاني.' });
    return;
  }
  // WAVE 3 (SEC10): honeypot silently drops bots; Turnstile is
  // enforced only when TURNSTILE_SECRET_KEY is configured.
  if (isHoneypotTripped(body)) {
    res.status(200).json({ ok: true, dropped: true });
    return;
  }
  if (
    !(await enforceRateLimit(req, res, {
      bucket: 'support-send',
      limit: 20,
      windowSec: 600,
      identity: visitorId,
    }))
  ) {
    return;
  }
  // Module 1: verified identities (Google credential / Supabase JWT
  // checked server-side) skip Turnstile; guests must solve it.
  // Identity is resolved here, before the captcha, and reused below.
  const verified = await verifyUser(req, body).catch(() => null);
  if (!verified && !(await enforceTurnstile(req, res, body, 'support_guest_send'))) {
    return;
  }
  const text = str(body.body, MAX_BODY_CHARS + 1);
  if (text.length > MAX_BODY_CHARS) {
    res.status(400).json({ ok: false, errorCode: 'body_too_long', messageAr: 'الرسالة طويلة زيادة — اختصرها وحاول تاني.' });
    return;
  }
  const hasAttachments = Array.isArray(body.attachments) && body.attachments.length > 0;
  if (!text && !hasAttachments) {
    res.status(400).json({ ok: false, errorCode: 'empty_message', messageAr: 'اكتب رسالة أو ارفع مرفق الأول.' });
    return;
  }

  // Verified identity (resolved above) wins over body claims.
  const identity = (body.identity ?? {}) as Row;
  const claimedName = str(identity.name, 120);
  const claimedEmail = str(identity.email, 200).toLowerCase();
  const claimedPhone = str(identity.phone, 40);
  const customerName = verified?.name || claimedName;
  const customerEmail = verified?.email || (EMAIL_RE.test(claimedEmail) ? claimedEmail : '');
  const customerPhone = claimedPhone;

  // --- attachments: own namespace + stored-object re-validation ---
  // Validated BEFORE any conversation row is created, so a refused
  // claim never leaves an orphan empty thread in the admin inbox.
  const claimed = await validateClaimedAttachments(cfg, body.attachments, [
    `v/${visitorId}/`,
  ]);
  if (!claimed.ok) {
    res.status(400).json({ ok: false, errorCode: 'bad_attachment', messageAr: claimed.messageAr });
    return;
  }
  // WAVE 3 (SEC11/21/34): magic bytes decide, not the declared
  // mime. A mismatch deletes the stored object and refuses claim.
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

  // --- resolve / create the caller's own conversation -------------
  let conversation: Row | null = null;
  let isNewConversation = false;
  const requestedId = str(body.conversationId, 60);
  if (requestedId) {
    const found = await fetchConversation(cfg, requestedId);
    if (found && !ownsConversation(found, visitorId, verified?.email ?? null)) {
      res.status(403).json({
        ok: false,
        errorCode: 'not_own_conversation',
        messageAr: 'المحادثة دي مش تابعة لجلستك — حدّث الصفحة وابدأ محادثة جديدة.',
      });
      return;
    }
    conversation = found;
  }
  if (!conversation) {
    conversation = await fetchOpenConversationForVisitor(cfg, visitorId);
  }

  if (!conversation) {
    // Identity capture for a brand-new thread.
    if (!customerName || (!customerEmail && !customerPhone)) {
      res.status(400).json({
        ok: false,
        errorCode: 'identity_required',
        messageAr: 'قولنا اسمك وإيميلك أو رقم موبايلك الأول عشان نعرف نرد عليك.',
      });
      return;
    }
    const created = await supabaseRest(cfg, 'support_conversations', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        visitor_id: visitorId,
        customer_name: customerName,
        customer_email: customerEmail || null,
        customer_phone: customerPhone || null,
        customer_avatar_url: verified?.picture?.startsWith('https://') ? verified.picture : null,
        google_sub: verified?.sub || null,
        identity_source: verified ? 'google' : 'guest',
        status: 'open',
        page_url: str(body.pageUrl, 500) || null,
      }),
    });
    if (!created.ok || !Array.isArray(created.data) || !created.data.length) {
      res.status(502).json({
        ok: false,
        errorCode: 'conversation_create_failed',
        messageAr: 'المحادثة ما اتفتحتش — حاول تاني بعد شوية.',
      });
      return;
    }
    conversation = created.data[0] as Row;
    isNewConversation = true;
  } else if (verified || customerName || customerEmail || customerPhone) {
    // F1: a VERIFIED identity may refresh/overwrite the thread
    // identity (guest signed in with Google mid-thread). A guest
    // CLAIM may only fill fields that are still empty — it can
    // never overwrite an existing name/email/phone, so typing
    // someone else's email cannot rebind the thread to them.
    const patch: Record<string, unknown> = {};
    const maySet = (current: string): boolean => Boolean(verified) || !current;
    if (
      customerName &&
      customerName !== str(conversation.customer_name, 120) &&
      maySet(str(conversation.customer_name, 120))
    ) {
      patch.customer_name = customerName;
    }
    if (
      customerEmail &&
      customerEmail !== str(conversation.customer_email, 200) &&
      maySet(str(conversation.customer_email, 200))
    ) {
      patch.customer_email = customerEmail;
    }
    if (
      customerPhone &&
      customerPhone !== str(conversation.customer_phone, 40) &&
      maySet(str(conversation.customer_phone, 40))
    ) {
      patch.customer_phone = customerPhone;
    }
    if (verified?.picture?.startsWith('https://') && verified.picture !== str(conversation.customer_avatar_url, 500)) {
      patch.customer_avatar_url = verified.picture;
    }
    if (verified && str(conversation.identity_source, 20) !== 'google') {
      patch.identity_source = 'google';
      if (verified.sub) patch.google_sub = verified.sub;
    }
    if (Object.keys(patch).length) {
      await patchConversation(cfg, str(conversation.id, 60), patch);
      Object.assign(conversation, patch);
    }
  }

  const conversationId = str(conversation.id, 60);

  const inserted = await insertMessage(cfg, {
    conversationId,
    senderType: 'customer',
    // F1: message sender identity is the thread's bound identity,
    // never a fresh guest claim on an existing thread.
    senderEmail:
      (verified ? customerEmail : '') ||
      str(conversation.customer_email, 200) ||
      customerEmail ||
      null,
    body: text,
    attachments: claimed.attachments,
    readByAdmin: false,
    readByCustomer: true,
  });
  if (!inserted.ok) {
    res.status(502).json({ ok: false, errorCode: inserted.code, messageAr: inserted.messageAr });
    return;
  }

  const wasUnreadForAdmin =
    typeof conversation.unread_for_admin === 'number' ? conversation.unread_for_admin : 0;
  const nowIso = new Date().toISOString();
  await patchConversation(cfg, conversationId, {
    status: 'open',
    unread_for_admin: wasUnreadForAdmin + 1,
    last_message_at: nowIso,
    last_message_preview: messagePreview(text, claimed.attachments),
    last_sender_type: 'customer',
  });
  conversation.status = 'open';
  conversation.unread_for_admin = wasUnreadForAdmin + 1;
  conversation.last_message_at = nowIso;
  conversation.last_message_preview = messagePreview(text, claimed.attachments);
  conversation.last_sender_type = 'customer';

  // --- system auto-ack on a brand-new conversation ----------------
  let ackView: Record<string, unknown> | null = null;
  if (isNewConversation) {
    const ack = await insertMessage(cfg, {
      conversationId,
      senderType: 'system',
      body: SUPPORT_AUTO_ACK_AR,
      attachments: [],
      readByAdmin: true,
      readByCustomer: false,
    });
    if (ack.ok) {
      await patchConversation(cfg, conversationId, { unread_for_customer: 1 });
      conversation.unread_for_customer = 1;
      ackView = (await messageViews(cfg, [ack.row]))[0] ?? null;
    }
  }

  // --- admin email (non-blocking) ----------------------------------
  let emailNotified = false;
  if (isNewConversation || wasUnreadForAdmin === 0) {
    emailNotified = await notifyAdminSupportMessage({
      conversationId,
      customerName: str(conversation.customer_name, 120),
      customerEmail: str(conversation.customer_email, 200),
      customerPhone: str(conversation.customer_phone, 40),
      body: text,
      attachmentCount: claimed.attachments.length,
      isNewConversation,
    }).catch(() => false);
  }

  const [messageView] = await messageViews(cfg, [inserted.row]);
  res.status(200).json({
    ok: true,
    conversation: conversationView(conversation),
    message: messageView,
    ack: ackView,
    isNewConversation,
    emailNotified,
  });
  } catch (err) {
    safeApiError(err, res, { scope: 'support/send', status: 502 });
  }
}
