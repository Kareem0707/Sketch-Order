// Sketch Order — M7 admin support inbox «رسائل الدعم» (2026-12-13).
// Split pane: conversation list (status filters + search + unread
// badges) and thread (bubbles, mascot avatar on admin replies,
// attachment thumbnails/lightbox + file cards, status control,
// reply composer with attachments). Data comes only from
// /api/admin/support/* — owner-cookie only, enforced
// server-side; a 401/403 renders the exact Arabic reason instead
// of an empty inbox. Freshness: 15s polling (Realtime is a
// reported partial — no direct channel outside the cookie session).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCheck,
  Inbox,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
  UserRound,
  X,
} from 'lucide-react';
import { startVisibilityPoll } from '../../lib/visibilityPoll';
import {
  deriveSupportInbox,
  supportConversationKey,
  supportDisplayName,
} from '../../../config/support-inbox-list';
import {
  MASCOT_FALLBACK_SRC,
  MASCOT_SRC,
  fetchAdminConversations,
  fetchAdminThread,
  fetchAdminCustomerProfile,
  replyAdminSupport,
  setAdminConversationStatus,
  uploadSupportFiles,
  type SupportConversationView,
  type SupportMessageView,
  type SupportCustomerProfile,
  type SupportStatus,
} from '../../lib/supportChat';
import { SupportAttachments } from '../support/SupportAttachments';
import { TurnstileWidget } from '../security/TurnstileWidget';
import {
  TURNSTILE_WAIT_AR,
  turnstileLocalBlock,
} from '../../utils/turnstile-loader';
import { SupportComposer, type ComposerFile } from '../support/SupportComposer';
import { cardSoft, fmtNum, inputCls } from './adminUi';
import { SketchSelect } from '../ui/SketchSelect';
import { formatDateArLatin } from '../../utils/format-numbers';
import { safeImageUrl, safeUrl } from '../../utils/safe-url';
import { cairoDateKey, parseOrderTimestamp } from '../../lib/cairoTime';

const STATUS_LABEL: Record<SupportStatus, string> = {
  open: 'مفتوحة',
  pending: 'بانتظار العميل',
  closed: 'مغلقة',
};

// TZ-1: Cairo wall time + Cairo same-day, never viewer-local.
const whenLabel = (iso: string | null): string => {
  const d = parseOrderTimestamp(iso);
  if (!d) return '';
  return cairoDateKey(d) === cairoDateKey()
    ? formatDateArLatin(d, { hour: 'numeric', minute: '2-digit' })
    : formatDateArLatin(d, { day: 'numeric', month: 'short' });
};

const fullWhen = (iso: string): string =>
  formatDateArLatin(iso, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });


const CustomerAvatar: React.FC<{ url: string | null; name: string; size?: number }> = ({ url, name, size = 36 }) => {
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [url]);
  if (url && safeImageUrl(url) && !broken) {
    return <img loading="lazy" decoding="async" src={safeImageUrl(url)} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="object-cover shrink-0 bg-white border-[1.5px] border-[#141517] shadow-[3px_3px_0_#141517]" style={{ width: size, height: size, borderRadius: Math.round(size * 0.32) }} />;
  }
  return (
    <span className="shrink-0 flex items-center justify-center bg-orange-100 text-[#C2410C] font-black border-[1.5px] border-[#141517] shadow-[3px_3px_0_#141517]" style={{ width: size, height: size, fontSize: Math.round(size * 0.42), borderRadius: Math.round(size * 0.32) }}>
      {(name.trim()[0] ?? '؟').toUpperCase()}
    </span>
  );
};

export const SupportInboxModule: React.FC<{
  initialConversationId?: string;
  onUnreadChange?: (unreadTotal: number) => void;
  onToast: (message: string, ok: boolean) => void;
}> = ({ initialConversationId, onUnreadChange, onToast }) => {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SupportStatus>('all');
  const [conversations, setConversations] = useState<SupportConversationView[]>([]);
  const [counts, setCounts] = useState({ all: 0, open: 0, pending: 0, closed: 0, unread: 0 });
  const [selectedId, setSelectedId] = useState<string>(initialConversationId ?? '');
  const [thread, setThread] = useState<SupportConversationView | null>(null);
  const [messages, setMessages] = useState<SupportMessageView[]>([]);
  const [files, setFiles] = useState<ComposerFile[]>([]);
  const [busy, setBusy] = useState(false);
  // Stage 1 Turnstile (support_upload): required on the admin
  // conversation upload path too, fresh token per upload.
  const uploadTurnstileTokenRef = useRef<string | null>(null);
  const uploadTurnstileResetRef = useRef<(() => void) | null>(null);
  const [uploadTurnstileReady, setUploadTurnstileReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mobileThread, setMobileThread] = useState(Boolean(initialConversationId));
  const [listMismatch, setListMismatch] = useState(false);
  const [profile, setProfile] = useState<SupportCustomerProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  const scrollRef = useRef<HTMLDivElement>(null);
  const queryRef = useRef(query);
  queryRef.current = query;

  // Phase 1.5: sequence guard — a slow earlier response (e.g. a
  // search fetch) must never overwrite a newer list and make
  // conversations look vanished. Stale responses are dropped.
  const listSeqRef = useRef(0);
  const refreshListRef = useRef<(allowAutoRetry?: boolean) => Promise<void>>(
    async () => undefined,
  );
  const refreshList = useCallback(
    async (allowAutoRetry = true) => {
      const seq = ++listSeqRef.current;
      const requestedQuery = queryRef.current;
      try {
        const result = await fetchAdminConversations('all', requestedQuery);
        if (seq !== listSeqRef.current) return; // stale response
        // The search box moved on while this fetch was in flight:
        // applying it would repaint the old query's list/counts
        // over the current one. The debounced fetch for the new
        // query is already queued — drop this response.
        if (queryRef.current !== requestedQuery) return;
        // Counts/unread are derived HERE from the returned array
        // (shared deriveSupportInbox: dedupe by id, epoch order) —
        // server-sent totals are never trusted for the chips, so
        // the DOM can never show a count its own list contradicts.
        const derived = deriveSupportInbox(result.conversations);
        setConversations(derived.conversations);
        setCounts(derived.counts);
        onUnreadChange?.(derived.unreadTotal);
        setError(null);
        // No search active but the page shows fewer conversations
        // than the total count: warn visibly and refetch ONCE
        // (allowAutoRetry=false on the retry — never a loop).
        const mismatch =
          !requestedQuery.trim() &&
          result.conversations.length < result.counts.all;
        setListMismatch(mismatch);
        if (mismatch && allowAutoRetry) {
          void refreshListRef.current(false);
        }
      } catch (err) {
        if (seq !== listSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'رسائل الدعم ما اتحملتش — حاول تاني.');
      } finally {
        if (seq === listSeqRef.current) setLoading(false);
      }
    },
    [onUnreadChange],
  );
  refreshListRef.current = refreshList;

  // Same stale-overwrite guard for the thread: overlapping polls
  // for one conversation must apply newest-first-wins, and a slow
  // response for a previously selected conversation never repaints.
  const threadSeqRef = useRef(0);
  const refreshThread = useCallback(async (id: string, markRead = false) => {
    if (!id) return;
    const seq = ++threadSeqRef.current;
    try {
      const result = await fetchAdminThread(id, markRead);
      if (seq !== threadSeqRef.current || selectedRef.current !== id) return;
      setThread(result.conversation);
      setMessages(result.messages);
      setError(null);
    } catch (err) {
      if (seq !== threadSeqRef.current || selectedRef.current !== id) return;
      setError(err instanceof Error ? err.message : 'المحادثة ما اتحملتش — حاول تاني.');
    }
  }, []);

  // List + polling (15s) and filter/search changes.
  // MT-5: hidden tabs don't poll; returning fires immediately.
  // The poller's immediate tick is the initial load — no separate
  // refreshList() call doubling the first fetch.
  useEffect(() => {
    return startVisibilityPoll(async () => {
      await refreshList();
      if (selectedRef.current) await refreshThread(selectedRef.current);
    }, 15000);
  }, [refreshList, refreshThread]);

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

  // PARTIAL (Stage 1 G, backend F): Realtime support_messages is
  // not covered by the admin gateway, and a direct authenticated
  // channel would leak message events outside the cookie session.
  // Freshness is the 15s visibility poll above (admin support API)
  // — no realtime channel is opened.
  useEffect(() => {
    if (!profile) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setProfile(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [profile]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, selectedId]);

  const openProfile = async (id: string) => {
    setProfileLoading(true);
    try { const r = await fetchAdminCustomerProfile(id); setProfile(r.profile); }
    catch (err) { onToast(err instanceof Error ? err.message : 'بروفايل العميل ما اتحملش.', false); }
    finally { setProfileLoading(false); }
  };

  const selectConversation = (id: string) => {
    setSelectedId(id);
    setMobileThread(true);
    setFiles([]);
    void refreshThread(id, true).then(() => void refreshList());
  };

  const handleReply = async (text: string): Promise<boolean> => {
    if (!thread || busy) return false;
    if (
      files.length &&
      turnstileLocalBlock('support_upload', uploadTurnstileTokenRef.current)
    ) {
      setError(TURNSTILE_WAIT_AR);
      return false;
    }
    const replyThreadId = thread.id;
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
          uploadTurnstileTokenRef.current ?? undefined,
        );
        uploadTurnstileResetRef.current?.();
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
      // Only repaint the thread if it is still the selected one —
      // switching conversations mid-upload must not swap the view.
      if (selectedRef.current === replyThreadId) {
        setFiles([]);
        setThread(result.conversation);
        setMessages((prev) =>
          prev.some((m) => m.id === result.message.id) ? prev : [...prev, result.message],
        );
      }
      onToast('الرد اتبعت للعميل.', true);
      void refreshList();
      return true;
    } catch (err) {
      uploadTurnstileResetRef.current?.();
      setError(err instanceof Error ? err.message : 'الرد ما اتبعتش — حاول تاني.');
      setFiles((prev) => prev.map((f) => ({ ...f, progress: null })));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleStatus = async (status: SupportStatus) => {
    if (!thread) return;
    try {
      const statusThreadId = thread.id;
      const result = await setAdminConversationStatus(statusThreadId, status);
      if (selectedRef.current === statusThreadId) {
        setThread(result.conversation);
      }
      onToast(`حالة المحادثة بقت «${STATUS_LABEL[status]}»`, true);
      void refreshList();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'الحالة ما اتحدثتش.', false);
    }
  };

  const visibleConversations = useMemo(
    () =>
      conversations.filter(
        (c) => statusFilter === 'all' || c.status === statusFilter,
      ),
    [conversations, statusFilter],
  );

  return (
    <div className={`${cardSoft} overflow-hidden`}>
      <div className="flex items-center justify-between gap-2 border-b border-[#E6E3DC] px-4 py-3">
        <h2 className="flex items-center gap-2 font-black text-[15px] text-[#141517]">
          <Inbox className="w-5 h-5 text-[#F97316]" strokeWidth={1.75} />
          رسائل الدعم
          {counts.unread > 0 ? (
            <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#C2410C] text-white text-[11px] font-black flex items-center justify-center">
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
        <p className="mx-4 mt-3 rounded-xl bg-neutral-50 border border-neutral-200 px-3 py-2.5 text-[13px] font-black text-rose-800 leading-relaxed">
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
            {query.trim() ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#FDBA74] bg-orange-50 px-3 py-2">
                <span className="text-[11px] font-black text-[#9A3412]">
                  نتائج بحث — المحادثات المعروضة مفلترة بكلمة البحث
                </span>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="shrink-0 rounded-lg border border-[#141517] bg-white px-2.5 py-1 text-[11px] font-black text-[#141517] hover:bg-[#141517] hover:text-white transition-colors"
                >
                  عرض الكل
                </button>
              </div>
            ) : null}
            {listMismatch ? (
              <p role="alert" className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-[11px] font-black text-rose-800 leading-relaxed">
                القائمة المعروضة أقل من العدد الكلي للمحادثات — اتعملت إعادة تحميل تلقائية، ولو لسه ناقصة دوس «تحديث».
              </p>
            ) : null}
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="فلترة حسب الحالة">
              {([
                ['all', `الكل (${fmtNum(counts.all)})`],
                ['open', `مفتوحة (${fmtNum(counts.open)})`],
                ['pending', `بانتظار العميل (${fmtNum(counts.pending)})`],
                ['closed', `مغلقة (${fmtNum(counts.closed)})`],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={statusFilter === id}
                  onClick={() => setStatusFilter(id)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-black transition-colors ${
                    statusFilter === id
                      ? 'border-[#141517] bg-[#141517] text-white'
                      : 'border-[#E6E3DC] bg-white text-[#5A5E68] hover:border-[#141517] hover:text-[#141517]'
                  }`}
                >
                  {label}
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
            ) : visibleConversations.length === 0 ? (
              <div className="py-12 px-4 text-center">
                <MessageCircle className="mx-auto w-8 h-8 text-[#E6E3DC]" strokeWidth={1.5} />
                <p className="mt-2 text-sm font-black text-[#141517]">مفيش محادثات هنا</p>
                <p className="text-xs font-bold text-[#5A5E68] leading-relaxed">
                  أول ما عميل يبعت من زر الدعم في الموقع، محادثته هتظهر هنا.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#E6E3DC]/70">
                {visibleConversations.map((c, index) => {
                  const active = c.id === selectedId;
                  return (
                    <li key={supportConversationKey(c, index)}>
                      <button
                        type="button"
                        onClick={() => selectConversation(c.id)}
                        aria-current={active ? 'true' : undefined}
                        className={`w-full text-start px-3.5 py-3 transition-colors ${
                          active ? 'bg-orange-50/70' : 'hover:bg-[#FAF9F6]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <CustomerAvatar url={c.customerAvatarUrl} name={supportDisplayName(c)} size={36} />
                          <span className="min-w-0 flex-1 truncate text-[13px] font-black text-[#141517]">
                            {supportDisplayName(c)}
                            {c.identitySource !== 'google' ? (
                              <span className="ms-1.5 rounded-full bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-black text-[#92400E]">زائر — غير موثّق</span>
                            ) : null}
                          </span>
                          <span className="shrink-0 text-[11px] font-bold text-[#5A5E68]">
                            {whenLabel(c.lastMessageAt ?? c.createdAt)}
                          </span>
                          {c.unreadForAdmin > 0 ? (
                            <span className="shrink-0 min-w-5 h-5 px-1 rounded-full bg-[#C2410C] text-white text-[11px] font-black flex items-center justify-center">
                              {fmtNum(c.unreadForAdmin)}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5">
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
              <img loading="lazy" decoding="async" src={MASCOT_SRC} alt="" className="w-24 h-24 rounded-full border border-[#E6E3DC] object-contain p-2.5" onError={(e) => { e.currentTarget.src = MASCOT_FALLBACK_SRC; }} />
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
                  <CustomerAvatar url={thread.customerAvatarUrl} name={supportDisplayName(thread)} size={44} />
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => void openProfile(thread.id)} className="truncate font-black text-sm text-[#141517] hover:text-[#F97316] text-start" title="بروفايل العميل">
                      {supportDisplayName(thread)}
                    </button>
                    <p className="truncate text-[11px] font-bold text-[#5A5E68]" dir="auto">
                      {[thread.customerEmail, thread.customerPhone]
                        .filter(Boolean)
                        .join(' • ') || 'من غير بيانات تواصل'}
                    </p>
                  </div>
                  <button type="button" disabled={profileLoading} onClick={() => void openProfile(thread.id)} className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E3DC] bg-white px-3 py-1.5 text-xs font-black text-[#141517] hover:border-[#141517] disabled:opacity-60">
                    {profileLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserRound className="w-3.5 h-3.5" strokeWidth={2} />}
                    بروفايل العميل
                  </button>
                  <div className="flex items-center gap-1.5 text-xs font-black text-[#5A5E68]">
                    الحالة
                    <SketchSelect
                      value={thread.status}
                      onChange={(v) => void handleStatus(v as SupportStatus)}
                      aria-label="حالة المحادثة"
                      wrapperClassName="w-auto shrink-0"
                      theme="light"
                      className="rounded-xl border border-[#E6E3DC] bg-white px-2.5 py-1.5 text-xs font-black text-[#141517] outline-none focus:border-[#F97316]"
                      options={[
                        { value: 'open', label: 'مفتوحة' },
                        { value: 'pending', label: 'بانتظار العميل' },
                        { value: 'closed', label: 'مغلقة' },
                      ]}
                    />
                  </div>
                </div>
                {thread.pageUrl ? (
                  <p className="mt-1 truncate text-[11px] font-bold text-[#5A5E68]" dir="ltr">
                    {thread.pageUrl}
                  </p>
                ) : null}
              </div>

              <div
                ref={scrollRef}
                className="flex-1 min-h-0 overflow-y-auto bg-[#FAF9F6]/60 px-4 py-3 space-y-2.5 max-h-[520px] lg:max-h-none"
              >
                {messages.map((m) => {
                  {/* bubble text is <div>, not <p>: global html.dark p colour beats utilities (Module 1) */}
                  if (m.senderType === 'system') {
                    return (
                      <div
                        key={m.id}
                        className="mx-auto w-fit max-w-[90%] rounded-2xl bg-neutral-50 border border-neutral-200 px-3 py-2 text-center text-xs font-bold text-emerald-900 leading-relaxed"
                      >
                        {m.body}
                        <span className="block text-[11px] text-emerald-700/70 mt-0.5">
                          {fullWhen(m.createdAt)}
                        </span>
                      </div>
                    );
                  }
                  if (m.senderType === 'admin') {
                    return (
                      <div key={m.id} className="flex items-end gap-2 flex-row-reverse">
                        <img loading="lazy" decoding="async"
                          src={MASCOT_SRC}
                          alt=""
                          className="w-8 h-8 rounded-full border border-[#E6E3DC] object-contain p-[3px] shrink-0" onError={(e) => { e.currentTarget.src = MASCOT_FALLBACK_SRC; }}
                        />
                        <div className="max-w-[78%] rounded-2xl rounded-ee-md bg-[#141517] text-white px-3 py-2.5 shadow-sm">
                          {m.body ? (
                            <div className="text-[13px] font-bold leading-relaxed whitespace-pre-wrap break-words">
                              {m.body}
                            </div>
                          ) : null}
                          <SupportAttachments attachments={m.attachments} tone="customer" />
                          <div className="mt-1 flex items-center gap-1 text-[11px] font-bold text-white/70">
                            {fullWhen(m.createdAt)}
                            {m.isReadByCustomer ? (
                              <>
                                <CheckCheck className="w-3.5 h-3.5 text-emerald-400" strokeWidth={2} />
                                اتشافت
                              </>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div key={m.id} className="flex justify-start">
                      <div className="max-w-[78%] rounded-2xl rounded-ss-md bg-white border border-[#E6E3DC] px-3 py-2.5 shadow-sm">
                        {m.body ? (
                          <div className="text-[13px] font-bold leading-relaxed text-[#141517] whitespace-pre-wrap break-words">
                            {m.body}
                          </div>
                        ) : null}
                        <SupportAttachments attachments={m.attachments} tone="admin" />
                        <div className="mt-1 text-[11px] font-bold text-[#5A5E68]">
                          {fullWhen(m.createdAt)}
                        </div>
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

              {files.length > 0 && (
                <TurnstileWidget
                  action="support_upload"
                  onToken={(token) => {
                    uploadTurnstileTokenRef.current = token;
                    setUploadTurnstileReady(Boolean(token));
                  }}
                  resetRef={uploadTurnstileResetRef}
                  theme="auto"
                  language="ar"
                  className="flex justify-center px-3 pt-2"
                />
              )}
              <SupportComposer
                key={thread.id}
                placeholder="اكتب ردك للعميل…"
                busy={busy}
                disabled={files.length > 0 && !uploadTurnstileReady}
                files={files}
                onFilesChange={setFiles}
                onSend={(text) => handleReply(text)}
                onError={setError}
              />
            </>
          )}
        </section>
      </div>

      {profile ? (
        <div className="fixed inset-0 z-[90] bg-black/40" onClick={() => setProfile(null)}>
          <aside onClick={(e) => e.stopPropagation()} className="absolute inset-y-0 end-0 w-[min(420px,94vw)] overflow-y-auto bg-white shadow-2xl p-5 space-y-5" dir="rtl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-3"><CustomerAvatar url={thread?.customerAvatarUrl ?? null} name={profile.name || profile.email || 'عميل'} size={56} /><h3 className="font-black text-lg text-[#141517]">{profile.name || 'عميل'}</h3></div>
                <p className="text-xs font-bold text-[#5A5E68]" dir="auto">{[profile.email, profile.phone].filter(Boolean).join(' • ') || 'من غير بيانات تواصل'}</p>
                <p className="mt-1 text-xs font-bold text-[#5A5E68]">محادثات دعم: {fmtNum(profile.supportConversations)}</p>
              </div>
              <button type="button" onClick={() => setProfile(null)} aria-label="إغلاق" className="rounded-xl border border-[#E6E3DC] p-2 hover:border-[#141517]"><X className="w-4 h-4" /></button>
            </div>
            <section>
              <h4 className="font-black text-sm mb-2">طلبات الويب ({fmtNum(profile.orders.length)})</h4>
              {profile.orders.length === 0 ? <p className="text-xs font-bold text-[#5A5E68]">لسه ما طلبش ويب.</p> : profile.orders.map((o, i) => (
                <div key={i} className="rounded-2xl border border-[#E6E3DC] p-3 mb-2 text-xs font-bold leading-relaxed">
                  <p className="font-black text-[13px]">{o.brandName} {o.code ? <span dir="ltr">#{o.code}</span> : null}</p>
                  <p className="text-[#5A5E68]">القالب: {o.templateName} • الباقة: {o.plan} • الحالة: {o.status}</p>
                  <p className="text-[#5A5E68]">{fullWhen(o.createdAt)}{o.amount != null ? ` • ${fmtNum(o.amount)} ج.م` : ''}</p>
                </div>
              ))}
            </section>
            <section>
              <h4 className="font-black text-sm mb-2">متاجره ({fmtNum(profile.stores.length)})</h4>
              {profile.stores.length === 0 ? <p className="text-xs font-bold text-[#5A5E68]">معندوش متجر لسه.</p> : profile.stores.map((t) => (
                <div key={t.slug} className="rounded-2xl border border-[#E6E3DC] p-3 mb-2 text-xs font-bold leading-relaxed">
                  <p className="font-black text-[13px]">{t.brandName}</p>
                  <p className="text-[#5A5E68]">الباقة: {t.plan} • الحالة: {t.status} • طلبات المتجر: {fmtNum(t.ordersCount)}</p>
                  <a href={safeUrl(t.url) || undefined} target="_blank" rel="noreferrer" className="text-[#F97316] font-black break-all" dir="ltr">{t.url}</a>
                </div>
              ))}
            </section>
            <section>
              <h4 className="font-black text-sm mb-2">قوالب اشتراها ({fmtNum(profile.purchasedTemplates.length)})</h4>
              {profile.purchasedTemplates.length === 0 ? <p className="text-xs font-bold text-[#5A5E68]">مفيش قوالب مشتراة مسجلة.</p> : profile.purchasedTemplates.map((t, i) => (
                <p key={i} className="rounded-2xl border border-[#E6E3DC] p-3 mb-2 text-xs font-bold">{t.storeName || t.storeSlug} — {t.templateSlug} ({t.planId}) • {t.status}</p>
              ))}
            </section>
          </aside>
        </div>
      ) : null}
    </div>
  );
};
