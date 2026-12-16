// Sketch Order — M7 support chat: customer reads own thread.
// GET  /api/support/messages?visitorId=…[&conversationId=…][&after=ISO]
// POST /api/support/messages { visitorId, conversationId, action:'markRead' }
//
// OWN CONVERSATION ONLY: the thread is resolved by conversationId
// when given (and refused when it belongs to another visitor and
// no verified identity matches), otherwise the visitor's latest
// non-closed thread. Attachment URLs in the response are
// short-lived signed URLs into the PRIVATE bucket — minted here,
// after the ownership check, never public links. Polling target
// for the widget (8s while open); guests have no Realtime access
// by design (RLS gives anon nothing).
import {
  envNotConfiguredBody,
  isSameOrigin,
  parseBody,
  str,
  supabaseRest,
  supabaseServiceConfig,
  verifyUser,
  type ApiRequest,
  type ApiResponse,
  type SupabaseConfig,
} from '../server.ts';
import {
  conversationView,
  fetchConversation,
  fetchMessages,
  fetchOpenConversationForVisitor,
  isValidVisitorId,
  messageViews,
  ownsConversation,
  patchConversation,
  type Row,
} from '../support.ts';
import { enforceRateLimit, safeApiError } from '../rate-limit.ts';

async function resolveOwnConversation(
  cfg: SupabaseConfig,
  visitorId: string,
  conversationId: string,
  verifiedEmail: string | null,
): Promise<{ conversation: Row | null; forbidden: boolean }> {
  if (conversationId) {
    const found = await fetchConversation(cfg, conversationId);
    if (!found) return { conversation: null, forbidden: false };
    if (!ownsConversation(found, visitorId, verifiedEmail)) {
      return { conversation: null, forbidden: true };
    }
    return { conversation: found, forbidden: false };
  }
  const own = await fetchOpenConversationForVisitor(cfg, visitorId);
  return { conversation: own, forbidden: false };
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
  if (req.method !== 'GET' && req.method !== 'POST') {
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

  const query = req.query ?? {};
  const body = req.method === 'POST' ? parseBody(req) : null;
  const visitorId = str(body?.visitorId ?? query.visitorId, 80);
  const conversationId = str(body?.conversationId ?? query.conversationId, 60);
  if (!isValidVisitorId(visitorId)) {
    res.status(400).json({ ok: false, errorCode: 'bad_visitor', messageAr: 'جلسة الدعم مش صالحة — حدّث الصفحة وحاول تاني.' });
    return;
  }

  if (
    !(await enforceRateLimit(req, res, {
      bucket: 'support-messages',
      limit: 120,
      windowSec: 60,
      identity: visitorId,
    }))
  ) {
    return;
  }
  const verified = await verifyUser(req, body).catch(() => null);
  const { conversation, forbidden } = await resolveOwnConversation(
    cfg,
    visitorId,
    conversationId,
    verified?.email ?? null,
  );
  if (forbidden) {
    res.status(403).json({
      ok: false,
      errorCode: 'not_own_conversation',
      messageAr: 'المحادثة دي مش تابعة لجلستك.',
    });
    return;
  }
  if (!conversation) {
    res.status(200).json({ ok: true, conversation: null, messages: [], unreadForCustomer: 0 });
    return;
  }
  const id = str(conversation.id, 60);

  if (req.method === 'POST') {
    // markRead: the customer opened the thread.
    await supabaseRest(
      cfg,
      `support_messages?conversation_id=eq.${encodeURIComponent(id)}&is_read_by_customer=eq.false`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ is_read_by_customer: true }),
      },
    );
    await patchConversation(cfg, id, { unread_for_customer: 0 });
    conversation.unread_for_customer = 0;
    res.status(200).json({
      ok: true,
      conversation: conversationView(conversation),
      unreadForCustomer: 0,
    });
    return;
  }

  const after = str(query.after, 60);
  const rows = await fetchMessages(cfg, id, { after: after || undefined });
  if (!rows) {
    res.status(502).json({
      ok: false,
      errorCode: 'messages_load_failed',
      messageAr: 'الرسائل ما اتحملتش — حاول تاني بعد شوية.',
    });
    return;
  }
  res.status(200).json({
    ok: true,
    conversation: conversationView(conversation),
    messages: await messageViews(cfg, rows),
    unreadForCustomer:
      typeof conversation.unread_for_customer === 'number'
        ? conversation.unread_for_customer
        : 0,
  });
  } catch (err) {
    safeApiError(err, res, { scope: 'support/messages', status: 502 });
  }
}
