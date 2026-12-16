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
  supabaseRestAllPages,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import {
  conversationView,
  fetchConversation,
  fetchMessages,
  messageViews,
  normalizeStatus,
  patchConversation,
  verifySupportAdmin,
  type Row,
} from '../support.ts';

const LIST_SELECT =
  'id,visitor_id,customer_name,customer_email,customer_phone,customer_avatar_url,google_sub,identity_source,status,unread_for_admin,unread_for_customer,last_message_at,last_message_preview,last_sender_type,page_url,created_at,updated_at';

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


// Read-time avatar fallback: conversations created before the
// avatar column (or via a session without a picture) get the
// customer's Google picture from user_profiles.avatar /
// user_state.profile.picture, matched by email, and the row is
// patched so it sticks.
async function fillMissingAvatars(
  cfg: NonNullable<ReturnType<typeof supabaseServiceConfig>>,
  rows: Row[],
): Promise<void> {
  // F1: never borrow a real account's Google avatar for a guest
  // thread that merely claimed that email.
  const missing = rows.filter(
    (r) =>
      !str(r.customer_avatar_url, 500) &&
      str(r.customer_email, 200) &&
      str(r.identity_source, 20) === 'google',
  );
  if (!missing.length) return;
  const emails = [...new Set(missing.map((r) => str(r.customer_email, 200).toLowerCase()))];
  const inList = emails.map((e) => `"${e.replace(/"/g, '')}"`).join(',');
  const found = new Map<string, string>();
  const [profiles, states] = await Promise.all([
    supabaseRest(cfg, `user_profiles?select=email,avatar&email=in.(${encodeURIComponent(inList)})`),
    supabaseRest(cfg, `user_state?select=email,profile&email=in.(${encodeURIComponent(inList)})`),
  ]);
  if (profiles.ok && Array.isArray(profiles.data)) {
    for (const r of profiles.data as Row[]) {
      const pic = str(r.avatar, 500);
      if (pic.startsWith('https://')) found.set(str(r.email, 200).toLowerCase(), pic);
    }
  }
  if (states.ok && Array.isArray(states.data)) {
    for (const r of states.data as Row[]) {
      const email = str(r.email, 200).toLowerCase();
      const profile = r.profile && typeof r.profile === 'object' ? (r.profile as Row) : {};
      const pic = str(profile.picture, 500);
      if (!found.has(email) && pic.startsWith('https://')) found.set(email, pic);
    }
  }
  for (const row of missing) {
    const pic = found.get(str(row.customer_email, 200).toLowerCase());
    if (!pic) continue;
    row.customer_avatar_url = pic;
    void patchConversation(cfg, str(row.id, 60), { customer_avatar_url: pic }).catch(
      () => undefined,
    );
  }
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

  // --- GET customer profile -------------------------------------------
  const query = req.query ?? {};
  const profileId = str(query.profile, 60);
  if (profileId) {
    const conv = await fetchConversation(cfg, profileId);
    if (!conv) { res.status(404).json({ ok:false, errorCode:'conversation_not_found', messageAr:'المحادثة دي مش موجودة.' }); return; }
    // F1: guest-claimed email/phone are unverified — never aggregate
    // orders/stores/profile by them (impersonation credibility).
    // Only a Google-verified thread binds to account data; a guest
    // profile shows this conversation's own claims, flagged guest.
    const identityVerified = str(conv.identity_source,20) === 'google';
    const email = identityVerified ? str(conv.customer_email,160).toLowerCase() : '';
    const phoneDigits = identityVerified ? str(conv.customer_phone,40).replace(/\D/g,'') : '';
    const localPhone = phoneDigits.startsWith('20') ? '0'+phoneDigits.slice(2) : phoneDigits;
    const orParts = (emailCol:string, phoneCol:string) => {
      const parts:string[]=[];
      if (email) parts.push(`${emailCol}.eq.${encodeURIComponent(email)}`);
      if (localPhone) parts.push(`${phoneCol}.ilike.*${encodeURIComponent(localPhone.slice(-9))}*`);
      return parts.length ? `&or=(${parts.join(',')})` : '&id=eq.__none__';
    };
    const [ordersRes, storesRes, profileRes, supportRes] = await Promise.all([
      supabaseRest(cfg, `website_orders?select=display_id,brand_name,subdomain,template_name,selected_plan,plan_name,status,amount,created_at${orParts('customer_email','whatsapp_number')}&order=created_at.desc,id.desc&limit=50`),
      supabaseRest(cfg, `tenant_stores?select=subdomain,brand_name,plan_tier,status,template_id,created_at,orders_count${orParts('owner_email','owner_phone')}&order=created_at.desc,tenant_id.desc&limit=50`),
      email ? supabaseRest(cfg, `user_profiles?email=eq.${encodeURIComponent(email)}&select=email,name,phone,purchased_templates&limit=1`) : Promise.resolve({ok:true,data:[]}),
      supabaseRest(cfg, `support_conversations?select=id,created_at,last_message_at${email?`&customer_email=eq.${encodeURIComponent(email)}`:`&visitor_id=eq.${encodeURIComponent(str(conv.visitor_id,80))}`}&order=created_at.desc,id.desc&limit=100`),
    ]);
    const rows=(r:{ok:boolean;data:unknown}):Row[]=>r.ok&&Array.isArray(r.data)?(r.data as Row[]):[];
    const prof=rows(profileRes)[0]??null;
    res.status(200).json({ ok:true, profile:{
      name:str(conv.customer_name,160)||str(prof?.name,160),
      email:str(conv.customer_email,160).toLowerCase()||null,
      phone:str(conv.customer_phone,40)||str(prof?.phone,40)||null,
      identitySource: identityVerified ? 'google' : 'guest',
      identityVerified,
      orders:rows(ordersRes).map((o)=>({code:o.display_id,brandName:o.brand_name,slug:o.subdomain,templateName:o.template_name,plan:o.plan_name||o.selected_plan,status:o.status,amount:o.amount,createdAt:o.created_at})),
      stores:rows(storesRes).map((t)=>({slug:t.subdomain,brandName:t.brand_name,plan:t.plan_tier,status:t.status,templateId:t.template_id,createdAt:t.created_at,ordersCount:t.orders_count,url:`https://sketchorder.vercel.app/#/store/${t.subdomain}`})),
      purchasedTemplates:Array.isArray(prof?.purchased_templates)?prof.purchased_templates:[],
      supportConversations:rows(supportRes).length,
    }});
    return;
  }

  // --- GET one thread ------------------------------------------------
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
    await fillMissingAvatars(cfg, [conversation]);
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
    `&order=last_message_at.desc.nullslast,created_at.desc,id.desc&limit=${limit}`;
  if (statusFilter) path += `&status=eq.${statusFilter}`;
  const list = await supabaseRest(cfg, path);
  if (!list.ok || !Array.isArray(list.data)) {
    const err = dbError('support_conversations_list', list, 'رسائل الدعم ما اتحملتش — حاول تاني.');
    res.status(502).json(dbErrorBody(err));
    return;
  }
  let rows = list.data as Row[];
  await fillMissingAvatars(cfg, rows);

  // Search runs over the fetched page (name/email/phone/preview) —
  // the inbox is a working queue, not an archive search.
  const q = str(query.q, 120).toLowerCase();
  const matchesSearch = (row: Row): boolean =>
    !q ||
    [row.customer_name, row.customer_email, row.customer_phone, row.last_message_preview]
      .map((v) => str(v, 200).toLowerCase())
      .some((v) => v.includes(q));
  if (q) {
    rows = rows.filter(matchesSearch);
  }

  // Unread total + status counts for the sidebar badge and filter
  // chips. Phase 1.5: counts respect the SAME search predicate as
  // the list — a search that hides conversations must not leave
  // chips claiming the unfiltered totals (that mismatch read as
  // "conversations disappeared"). No q = whole-inbox counts.
  const countsRead = await supabaseRestAllPages(
    cfg,
    'support_conversations?select=id,status,unread_for_admin,customer_name,customer_email,customer_phone,last_message_preview',
    { order: 'id.asc' },
  );
  const countRows = (countsRead.complete ? countsRead.rows : rows).filter(matchesSearch);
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
