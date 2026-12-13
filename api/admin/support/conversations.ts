// Sketch Order — M7 support inbox (admin).
// GET  /api/admin/support/conversations[?status=open|pending|closed|all]
//        [&q=search][&limit=100]
//        -> { ok, conversations[], unreadTotal, counts }
// GET  /api/admin/support/conversations?id=<uuid>[&markRead=1]
//        -> { ok, conversation, messages[] } (signed attachment URLs)
// POST /api/admin/support/conversations
//        { action:'status', id, status } | { action:'markRead', id }
//
// AUTH: kelshafie8743@gmail.com ONLY, via auth-verify
// verifyAdminRequest (+ Google gate credential proof of the same
// email) — see verifySupportAdmin in api/_lib/support.ts. The
// other platform admin email is refused here by spec.
import {
  dbError,
  dbErrorBody,
  envNotConfiguredBody,
  isSameOrigin,
  parseBody,
  str,
  supabaseRest,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
} from '../../_lib/server.ts';
import {
  conversationView,
  fetchConversation,
  fetchMessages,
  messageViews,
  normalizeStatus,
  patchConversation,
  verifySupportAdmin,
  type Row,
} from '../../_lib/support.ts';

const LIST_SELECT =
  'id,visitor_id,customer_name,customer_email,customer_phone,google_sub,identity_source,status,unread_for_admin,unread_for_customer,last_message_at,last_message_preview,last_sender_type,page_url,created_at,updated_at';

async function markRead(
  cfg: NonNullable<ReturnType<typeof supabaseServiceConfig>>,
  id: string,
): Promise<void> {
  await supabaseRest(
    cfg,
    `support_messages?conversation_id=eq.${encodeURIComponent(id)}&is_read_by_admin=eq.false`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ is_read_by_admin: true }),
    },
  );
  await patchConversation(cfg, id, { unread_for_admin: 0 });
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ ok: false, errorCode: 'method_not_allowed', messageAr: 'الطريقة دي مش مدعومة.' });
    return;
  }
  if (!isSameOrigin(req)) {
    res.status(403).json({ ok: false, errorCode: 'cross_origin', messageAr: 'الطلب ده من مصدر غير مسموح.' });
    return;
  }
  const body = req.method === 'POST' ? parseBody(req) : null;
  const admin = await verifySupportAdmin(req, body);
  if (!admin.ok) {
    res.status(admin.status).json({ ok: false, errorCode: admin.errorCode, messageAr: admin.messageAr });
    return;
  }
  const cfg = supabaseServiceConfig();
  if (!cfg) {
    res.status(503).json(envNotConfiguredBody());
    return;
  }

  // --- POST actions -------------------------------------------------
  if (req.method === 'POST') {
    const id = str(body?.id ?? body?.conversationId, 60);
    const action = str(body?.action, 30);
    if (!id) {
      res.status(400).json({ ok: false, errorCode: 'missing_id', messageAr: 'حدد المحادثة الأول.' });
      return;
    }
    const conversation = await fetchConversation(cfg, id);
    if (!conversation) {
      res.status(404).json({ ok: false, errorCode: 'conversation_not_found', messageAr: 'المحادثة دي مش موجودة.' });
      return;
    }
    if (action === 'markRead') {
      await markRead(cfg, id);
      conversation.unread_for_admin = 0;
      res.status(200).json({ ok: true, conversation: conversationView(conversation) });
      return;
    }
    if (action === 'status') {
      const status = normalizeStatus(body?.status);
      if (!status) {
        res.status(400).json({ ok: false, errorCode: 'bad_status', messageAr: 'حالة المحادثة مش صالحة.' });
        return;
      }
      const ok = await patchConversation(cfg, id, { status });
      if (!ok) {
        res.status(502).json({ ok: false, errorCode: 'status_update_failed', messageAr: 'الحالة ما اتحدثتش — حاول تاني.' });
        return;
      }
      conversation.status = status;
      res.status(200).json({ ok: true, conversation: conversationView(conversation) });
      return;
    }
    res.status(400).json({ ok: false, errorCode: 'bad_action', messageAr: 'الإجراء ده مش معروف.' });
    return;
  }

  // --- GET one thread ------------------------------------------------
  const query = req.query ?? {};
  const id = str(query.id, 60);
  if (id) {
    const conversation = await fetchConversation(cfg, id);
    if (!conversation) {
      res.status(404).json({ ok: false, errorCode: 'conversation_not_found', messageAr: 'المحادثة دي مش موجودة.' });
      return;
    }
    if (str(query.markRead, 5) === '1') {
      await markRead(cfg, id);
      conversation.unread_for_admin = 0;
    }
    const rows = await fetchMessages(cfg, id);
    if (!rows) {
      res.status(502).json({ ok: false, errorCode: 'messages_load_failed', messageAr: 'الرسائل ما اتحملتش — حاول تاني.' });
      return;
    }
    res.status(200).json({
      ok: true,
      conversation: conversationView(conversation),
      messages: await messageViews(cfg, rows),
    });
    return;
  }

  // --- GET list --------------------------------------------------------
  const statusFilter = normalizeStatus(query.status);
  const limitRaw = Number(str(query.limit, 10));
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 200) : 100;
  let path =
    `support_conversations?select=${LIST_SELECT}` +
    `&order=last_message_at.desc.nullslast,created_at.desc&limit=${limit}`;
  if (statusFilter) path += `&status=eq.${statusFilter}`;
  const list = await supabaseRest(cfg, path);
  if (!list.ok || !Array.isArray(list.data)) {
    const err = dbError('support_conversations_list', list, 'رسائل الدعم ما اتحملتش — حاول تاني.');
    res.status(502).json(dbErrorBody(err));
    return;
  }
  let rows = list.data as Row[];

  // Search runs over the fetched page (name/email/phone/preview) —
  // the inbox is a working queue, not an archive search.
  const q = str(query.q, 120).toLowerCase();
  if (q) {
    rows = rows.filter((row) =>
      [row.customer_name, row.customer_email, row.customer_phone, row.last_message_preview]
        .map((v) => str(v, 200).toLowerCase())
        .some((v) => v.includes(q)),
    );
  }

  // Unread total + status counts across the whole inbox (not just
  // the filtered page) for the sidebar badge and filter chips.
  const countsRes = await supabaseRest(
    cfg,
    'support_conversations?select=status,unread_for_admin&limit=1000',
  );
  const countRows = countsRes.ok && Array.isArray(countsRes.data) ? (countsRes.data as Row[]) : rows;
  const counts = { all: countRows.length, open: 0, pending: 0, closed: 0, unread: 0 };
  for (const row of countRows) {
    const s = normalizeStatus(row.status);
    if (s) counts[s] += 1;
    if (typeof row.unread_for_admin === 'number') counts.unread += row.unread_for_admin;
  }

  res.status(200).json({
    ok: true,
    conversations: rows.map(conversationView),
    unreadTotal: counts.unread,
    counts,
  });
}
