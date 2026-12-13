// Sketch Order — M7 admin support inbox «رسائل الدعم» (2026-12-13).
// Split pane: conversation list (status filters + search + unread
// badges) and thread (bubbles, mascot avatar on admin replies,
// attachment thumbnails/lightbox + file cards, status control,
// reply composer with attachments). Data comes only from
// /api/admin/support/* — kelshafie8743@gmail.com only, enforced
// server-side; a 401/403 renders the exact Arabic reason instead
// of an empty inbox. Freshness: 8s polling + Realtime subscription
// (the admin's authenticated session is the one RLS lets through).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCheck,
  Inbox,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  MASCOT_FALLBACK_SRC,
  MASCOT_SRC,
  fetchAdminConversations,
  fetchAdminThread,
  replyAdminSupport,
  setAdminConversationStatus,
  uploadSupportFiles,
  type SupportConversationView,
  type SupportMessageView,
  type SupportStatus,
} from '../../lib/supportChat';
import { SupportAttachments } from '../support/SupportAttachments';
import { SupportComposer, type ComposerFile } from '../support/SupportComposer';
import { cardSoft, fmtNum, inputCls } from './adminUi';

type Filter = SupportStatus | 'all';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'open', label: 'مفتوحة' },
  { id: 'pending', label: 'بانتظار العميل' },
  { id: 'closed', label: 'مغلقة' },
];

const STATUS_LABEL: Record<SupportStatus, string> = {
  open: 'مفتوحة',
  pending: 'بانتظار العميل',
  closed: 'مغلقة',
};

const STATUS_PILL: Record<SupportStatus, string> = {
  open: 'bg-orange-50 text-orange-800 border-orange-200',
  pending: 'bg-sky-50 text-sky-800 border-sky-200',
  closed: 'bg-[#FAF9F6] text-[#5A5E68] border-[#E6E3DC]',
};

const whenLabel = (iso: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? d.toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' });
};

const fullWhen = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ar-EG-u-nu-latn', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
};

export const SupportInboxModule: React.FC<{
  initialConversationId?: string;
  onUnreadChange?: (unreadTotal: number) => void;
  onToast: (message: string, ok: boolean) => void;
}> = ({ initialConversationId, onUnreadChange, onToast }) => {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [conversations, setConversations] = useState<SupportConversationView[]>([]);
  const [counts, setCounts] = useState({ all: 0, open: 0, pending: 0, closed: 0, unread: 0 });
  const [selectedId, setSelectedId] = useState<string>(initialConversationId ?? '');
  const [thread, setThread] = useState<SupportConversationView | null>(null);
  const [messages, setMessages] = useState<SupportMessageView[]>([]);
  const [files, setFiles] = useState<ComposerFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mobileThread, setMobileThread] = useState(Boolean(initialConversationId));

  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  const scrollRef = useRef<HTMLDivElement>(null);
  const queryRef = useRef(query);
  queryRef.current = query;
  const filterRef = useRef(filter);
  filterRef.current = filter;

  const refreshList = useCallback(async () => {
    try {
      const result = await fetchAdminConversations(filterRef.current, queryRef.current);
      setConversations(result.conversations);
      setCounts(result.counts);
      onUnreadChange?.(result.unreadTotal);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'رسائل الدعم ما اتحملتش — حاول تاني.');
    } finally {
      setLoading(false);
    }
  }, [onUnreadChange]);

  const refreshThread = useCallback(async (id: string, markRead = false) => {
    if (!id) return;
    try {
      const result = await fetchAdminThread(id, markRead);
      if (selectedRef.current !== id) return;
      setThread(result.conversation);
      setMessages(result.messages);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'المحادثة ما اتحملتش — حاول تاني.');
    }
  }, []);

  // List + polling (8s) and filter/search changes.
  useEffect(() => {
    void refreshList();
    const tick = window.setInterval(() => {
      void refreshList();
      if (selectedRef.current) void refreshThread(selectedRef.current);
    }, 8000);
    return () => window.clearInterval(tick);
  }, [refreshList, refreshThread, filter]);

  useEffect(() => {
    const t = window.setTimeout(() => void refreshList(), 350);
    return () => window.clearTimeout(t);
  }, [query, refreshList]);

  // Deep link / initial selection.
  useEffect(() => {
    if (initialConversationId) {
      setSelectedId(initialConversationId);
      setMobileThread(true);
      void refreshThread(initialConversationId, true).then(() => void refreshList());
    }
  }, [initialConversationId, refreshThread, refreshList]);

  // Realtime: new customer messages refresh list + open thread.
  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel('support-admin-inbox')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'support_messages' },
        () => {
          void refreshList();
          if (selectedRef.current) void refreshThread(selectedRef.current);
        },
      )
      .subscribe();
    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [refreshList, refreshThread]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, selectedId]);

  const selectConversation = (id: string) => {
    setSelectedId(id);
    setMobileThread(true);
    setFiles([]);
    void refreshThread(id, true).then(() => void refreshList());
  };

  const handleReply = async (text: string) => {
    if (!thread || busy) return;
    setBusy(true);
    setError(null);
    try {
      let attachments: { path: string; name: string; mime: string; size: number }[] = [];
      if (files.length) {
        const uploaded = await uploadSupportFiles(
          { conversationId: thread.id },
          files.map((f) => f.file),
          (idx, pct) =>
            setFiles((prev) =>
              prev.map((f, i) => (i === idx ? { ...f, progress: pct } : f)),
            ),
        );
        attachments = uploaded.map(({ path, name, mime, size }) => ({
          path,
          name,
          mime,
          size,
        }));
      }
      const result = await replyAdminSupport({
        conversationId: thread.id,
        body: text,
        attachments,
      });
      setFiles([]);
      setThread(result.conversation);
      setMessages((prev) =>
        prev.some((m) => m.id === result.message.id) ? prev : [...prev, result.message],
      );
      onToast('الرد اتبعت للعميل.', true);
      void refreshList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'الرد ما اتبعتش — حاول تاني.');
      setFiles((prev) => prev.map((f) => ({ ...f, progress: null })));
    } finally {
      setBusy(false);
    }
  };

  const handleStatus = async (status: SupportStatus) => {
    if (!thread) return;
    try {
      const result = await setAdminConversationStatus(thread.id, status);
      setThread(result.conversation);
      onToast(`حالة المحادثة بقت «${STATUS_LABEL[status]}»`, true);
      void refreshList();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'الحالة ما اتحدثتش.', false);
    }
  };

  const countFor = (f: Filter): number =>
    f === 'all' ? counts.all : counts[f];

  return (
    <div className={`${cardSoft} overflow-hidden`}>
      <div className="flex items-center justify-between gap-2 border-b border-[#E6E3DC] px-4 py-3">
        <h2 className="flex items-center gap-2 font-black text-[15px] text-[#141517]">
          <Inbox className="w-5 h-5 text-[#F97316]" strokeWidth={1.75} />
          رسائل الدعم
          {counts.unread > 0 ? (
            <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#F97316] text-white text-[11px] font-black flex items-center justify-center">
              {fmtNum(counts.unread)} غير مقروءة
            </span>
          ) : null}
        </h2>
        <button
          type="button"
          onClick={() => {
            void refreshList();
            if (selectedRef.current) void refreshThread(selectedRef.current);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E3DC] bg-white px-3 py-1.5 text-xs font-black text-[#141517] hover:border-[#141517] transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" strokeWidth={2} />
          تحديث
        </button>
      </div>

      {error ? (
        <p className="mx-4 mt-3 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 text-[13px] font-black text-rose-800 leading-relaxed">
          {error}
        </p>
      ) : null}

      <div className="grid lg:grid-cols-[340px_1fr] min-h-[560px]">
        {/* ---------- Conversation list ---------- */}
        <aside
          className={`border-e border-[#E6E3DC] flex-col min-h-0 ${
            mobileThread ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="p-3 space-y-2.5 border-b border-[#E6E3DC]">
            <label className="relative block">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5A5E68]" strokeWidth={2} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث بالاسم أو الإيميل أو الموبايل…"
                aria-label="بحث في محادثات الدعم"
                className={`${inputCls} ps-9`}
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  aria-pressed={filter === f.id}
                  className={`rounded-full px-2.5 py-1.5 text-[11px] font-black border transition-colors ${
                    filter === f.id
                      ? 'bg-[#141517] text-white border-[#141517]'
                      : 'bg-white text-[#5A5E68] border-[#E6E3DC] hover:border-[#141517] hover:text-[#141517]'
                  }`}
                >
                  {f.label} ({fmtNum(countFor(f.id))})
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto max-h-[640px] lg:max-h-none">
            {loading ? (
              <p className="flex items-center justify-center gap-2 py-10 text-sm font-black text-[#5A5E68]">
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
                جارٍ تحميل المحادثات…
              </p>
            ) : conversations.length === 0 ? (
              <div className="py-12 px-4 text-center">
                <MessageCircle className="mx-auto w-8 h-8 text-[#E6E3DC]" strokeWidth={1.5} />
                <p className="mt-2 text-sm font-black text-[#141517]">مفيش محادثات هنا</p>
                <p className="text-xs font-bold text-[#5A5E68] leading-relaxed">
                  أول ما عميل يبعت من زر الدعم في الموقع، محادثته هتظهر هنا.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#E6E3DC]/70">
                {conversations.map((c) => {
                  const active = c.id === selectedId;
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => selectConversation(c.id)}
                        aria-current={active ? 'true' : undefined}
                        className={`w-full text-start px-3.5 py-3 transition-colors ${
                          active ? 'bg-orange-50/70' : 'hover:bg-[#FAF9F6]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-[13px] font-black text-[#141517]">
                            {c.customerName || c.customerEmail || c.customerPhone || 'زائر'}
                          </span>
                          <span className="shrink-0 text-[10px] font-bold text-[#5A5E68]">
                            {whenLabel(c.lastMessageAt ?? c.createdAt)}
                          </span>
                          {c.unreadForAdmin > 0 ? (
                            <span className="shrink-0 min-w-5 h-5 px-1 rounded-full bg-[#F97316] text-white text-[11px] font-black flex items-center justify-center">
                              {fmtNum(c.unreadForAdmin)}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5">
                          <span
                            className={`shrink-0 rounded-full border px-1.5 py-px text-[10px] font-black ${STATUS_PILL[c.status]}`}
                          >
                            {STATUS_LABEL[c.status]}
                          </span>
                          {c.identitySource === 'google' ? (
                            <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-px text-[10px] font-black text-emerald-800">
                              Google
                            </span>
                          ) : null}
                          <span className="min-w-0 flex-1 truncate text-xs font-bold text-[#5A5E68]">
                            {c.lastSenderType === 'admin' ? 'أنت: ' : ''}
                            {c.lastMessagePreview ?? 'محادثة جديدة'}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>

        {/* ---------- Thread ---------- */}
        <section
          className={`flex-col min-h-0 min-w-0 ${mobileThread ? 'flex' : 'hidden lg:flex'}`}
        >
          {!thread ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
              <img src={MASCOT_SRC} alt="" className="w-20 h-20 rounded-full border border-[#E6E3DC] object-cover scale-[1.18] [object-position:50%_14%] bg-white" onError={(e) => { e.currentTarget.src = MASCOT_FALLBACK_SRC; }} />
              <p className="font-black text-sm text-[#141517]">اختار محادثة من القائمة</p>
              <p className="text-xs font-bold text-[#5A5E68] leading-relaxed max-w-xs">
                رسائل العملاء من زر الدعم بتتجمع هنا، والرد بيوصّل للعميل في نفس المحادثة على الموقع.
              </p>
            </div>
          ) : (
            <>
              <div className="shrink-0 border-b border-[#E6E3DC] px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMobileThread(false)}
                    className="lg:hidden rounded-lg border border-[#E6E3DC] bg-white px-2.5 py-1.5 text-xs font-black"
                  >
                    ← المحادثات
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-black text-sm text-[#141517]">
                      {thread.customerName || 'زائر'}
                      {thread.identitySource === 'google' ? (
                        <span className="ms-2 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-px text-[10px] font-black text-emerald-800 align-middle">
                          Google
                        </span>
                      ) : null}
                    </p>
                    <p className="truncate text-[11px] font-bold text-[#5A5E68]" dir="auto">
                      {[thread.customerEmail, thread.customerPhone]
                        .filter(Boolean)
                        .join(' • ') || 'من غير بيانات تواصل'}
                    </p>
                  </div>
                  <label className="flex items-center gap-1.5 text-xs font-black text-[#5A5E68]">
                    الحالة
                    <select
                      value={thread.status}
                      onChange={(e) => void handleStatus(e.target.value as SupportStatus)}
                      aria-label="حالة المحادثة"
                      className="rounded-xl border border-[#E6E3DC] bg-white px-2.5 py-1.5 text-xs font-black text-[#141517] outline-none focus:border-[#F97316]"
                    >
                      <option value="open">مفتوحة</option>
                      <option value="pending">بانتظار العميل</option>
                      <option value="closed">مغلقة</option>
                    </select>
                  </label>
                </div>
                {thread.pageUrl ? (
                  <p className="mt-1 truncate text-[10px] font-bold text-[#5A5E68]" dir="ltr">
                    {thread.pageUrl}
                  </p>
                ) : null}
              </div>

              <div
                ref={scrollRef}
                className="flex-1 min-h-0 overflow-y-auto bg-[#FAF9F6]/60 px-4 py-3 space-y-2.5 max-h-[520px] lg:max-h-none"
              >
                {messages.map((m) => {
                  if (m.senderType === 'system') {
                    return (
                      <p
                        key={m.id}
                        className="mx-auto w-fit max-w-[90%] rounded-2xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-center text-xs font-bold text-emerald-900 leading-relaxed"
                      >
                        {m.body}
                        <span className="block text-[10px] text-emerald-700/70 mt-0.5">
                          {fullWhen(m.createdAt)}
                        </span>
                      </p>
                    );
                  }
                  if (m.senderType === 'admin') {
                    return (
                      <div key={m.id} className="flex items-end gap-2 flex-row-reverse">
                        <img
                          src={MASCOT_SRC}
                          alt=""
                          className="w-8 h-8 rounded-full border border-[#E6E3DC] object-cover scale-[1.18] [object-position:50%_14%] bg-white shrink-0" onError={(e) => { e.currentTarget.src = MASCOT_FALLBACK_SRC; }}
                        />
                        <div className="max-w-[78%] rounded-2xl rounded-ee-md bg-[#141517] text-white px-3 py-2.5 shadow-sm">
                          {m.body ? (
                            <p className="text-[13px] font-bold leading-relaxed whitespace-pre-wrap break-words">
                              {m.body}
                            </p>
                          ) : null}
                          <SupportAttachments attachments={m.attachments} tone="customer" />
                          <p className="mt-1 flex items-center gap-1 text-[10px] font-bold text-white/70">
                            {fullWhen(m.createdAt)}
                            {m.isReadByCustomer ? (
                              <>
                                <CheckCheck className="w-3.5 h-3.5 text-emerald-400" strokeWidth={2} />
                                اتشافت
                              </>
                            ) : null}
                          </p>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div key={m.id} className="flex justify-start">
                      <div className="max-w-[78%] rounded-2xl rounded-ss-md bg-white border border-[#E6E3DC] px-3 py-2.5 shadow-sm">
                        {m.body ? (
                          <p className="text-[13px] font-bold leading-relaxed text-[#141517] whitespace-pre-wrap break-words">
                            {m.body}
                          </p>
                        ) : null}
                        <SupportAttachments attachments={m.attachments} tone="admin" />
                        <p className="mt-1 text-[10px] font-bold text-[#5A5E68]">
                          {fullWhen(m.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                })}
                {messages.length === 0 ? (
                  <p className="py-8 text-center text-xs font-bold text-[#5A5E68]">
                    لسه مفيش رسائل في المحادثة دي.
                  </p>
                ) : null}
              </div>

              <SupportComposer
                placeholder="اكتب ردك للعميل…"
                busy={busy}
                files={files}
                onFilesChange={setFiles}
                onSend={(text) => void handleReply(text)}
                onError={setError}
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
};
