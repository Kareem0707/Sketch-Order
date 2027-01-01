// Sketch Order — M7 mascot support chat widget (2026-12-13).
//
// Launcher: desktop liquid-glass capsule (mascot + emerald online
// dot + «الدعم» + unread badge) fixed at the inline-end corner
// beside the dock; mobile 48x48 mascot orb at
// bottom: calc(env(safe-area-inset-bottom) + 84px), end 14px (L4:
// above the thumb dock, bounding box never intersects it; routes
// without the dock use +18px — see ./orbPosition). Panel is 360x510 (clamped to the
// viewport on phones): greeting, quick chips, identity capture
// (guest form, or Google auto when signed in), bubbles with the
// mascot avatar on admin replies, attachment thumbnails/lightbox
// + file cards, typing indicator before the system auto-ack, and
// a composer with previews/remove/progress.
//
// Freshness: polling every 15s while open (30s closed, for the
// unread badge) plus a Realtime subscription attempt — guests get
// no Realtime events by design (RLS gives anon nothing, so another
// visitor's thread can never leak), polling is the reliable path.
import '../../platform.css';
import { useOverlayHistory } from '../../hooks/useOverlayHistory';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck, Sparkles, X } from 'lucide-react';
import {
  OPEN_SUPPORT_EVENT,
  SUPPORT_ORB_BOTTOM_WITH_NAV,
  SUPPORT_ORB_BOTTOM_WITHOUT_NAV,
  SUPPORT_PANEL_BOTTOM_WITH_NAV,
  SUPPORT_PANEL_BOTTOM_WITHOUT_NAV,
  SUPPORT_PANEL_MAX_HEIGHT_WITH_NAV,
  SUPPORT_PANEL_MAX_HEIGHT_WITHOUT_NAV,
  useHasBottomNav,
} from './orbPosition';
import { startVisibilityPoll } from '../../lib/visibilityPoll';
import {
  MASCOT_FALLBACK_SRC,
  MASCOT_SRC,
  fetchSupportThread,
  getStoredConversationId,
  getVisitorId,
  markSupportThreadRead,
  readSupportIdentity,
  saveGuestIdentity,
  sendSupportMessage,
  storeConversationId,
  uploadSupportFiles,
  type SupportConversationView,
  type SupportIdentity,
  type SupportMessageView,
} from '../../lib/supportChat';
import { SupportAttachments } from './SupportAttachments';
import { ACCOUNT_SWITCHED_EVENT } from '../../lib/userScope';
import { useLanguage } from '../../i18n';
import { SupportComposer, type ComposerFile } from './SupportComposer';
import { formatDateArLatin } from '../../utils/format-numbers';
import { TurnstileWidget } from '../security/TurnstileWidget';
import {
  TURNSTILE_WAIT_AR,
  turnstileLocalBlock,
} from '../../utils/turnstile-loader';

const QUICK_CHIPS = [
  'عايز أعمل متجر لمنتجاتي',
  'أسعار الباقات إيه؟',
  'طلبت موقع وعايز أتابع طلبي',
  'عندي مشكلة في الدفع',
];

const GREETING =
  'أهلاً بيك في Sketch Order، إحنا فريق الدعم، اسألنا عن الباقات أو متجرك أو طلبك، ولو محتاج تبعت صورة أو ملف ارفقه هنا على طول.';

// TZ-1: Cairo wall time, Western digits.
const timeLabel = (iso: string): string =>
  formatDateArLatin(iso, { hour: 'numeric', minute: '2-digit' });

const MascotAvatar: React.FC<{ size?: number }> = ({ size = 32 }) => {
  const [src, setSrc] = useState(MASCOT_SRC);
  return (
    <span
      className="relative flex shrink-0 items-center justify-center rounded-full border border-[#E6E3DC] dark:border-white/20 overflow-hidden"
      style={{ width: size, height: size }}
    >
      <img
        src={src}
        alt=""
        onError={() => {
          if (src !== MASCOT_FALLBACK_SRC) setSrc(MASCOT_FALLBACK_SRC);
        }}
        className="block w-[81%] h-[81%] object-contain"
      />
    </span>
  );
};

export const SupportChatWidget: React.FC<{ autoOpen?: boolean }> = ({
  autoOpen = false,
}) => {
  // Phase 1.6: the light SupportLauncher shell owns first paint;
  // this widget chunk loads on launcher click and opens straight
  // into the panel (autoOpen). Direct mounts keep the old closed
  // launcher behaviour.
  const { lang } = useLanguage();
  const [open, setOpen] = useState(autoOpen);
  useOverlayHistory(open, () => setOpen(false));
  // Module 1: the orb/panel (z-70/z-80) must never overlap a modal.
  // Any mounted [data-sketch-overlay] (checkout OrderModal — the
  // template quick-preview layers above it) hides the whole widget;
  // state (open panel, draft, thread) is preserved underneath and
  // the widget reappears exactly as it was when the overlay closes.
  const [overlayOpen, setOverlayOpen] = useState(false);
  // L4: orb/panel clear the thumb dock when present (./orbPosition).
  const hasBottomNav = useHasBottomNav();
  useEffect(() => {
    const check = () =>
      setOverlayOpen(Boolean(document.querySelector('[data-sketch-overlay]')));
    check();
    // Only re-check when a mutation actually adds/removes an overlay
    // subtree — not on every app-wide DOM change.
    const touchesOverlay = (nodes: NodeList) =>
      [...nodes].some(
        (node) =>
          node instanceof Element &&
          (node.matches('[data-sketch-overlay]') ||
            Boolean(node.querySelector('[data-sketch-overlay]'))),
      );
    const observer = new MutationObserver((records) => {
      if (records.some((r) => touchesOverlay(r.addedNodes) || touchesOverlay(r.removedNodes))) {
        check();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  const [visitorId, setVisitorId] = useState(getVisitorId);
  const [conversation, setConversation] = useState<SupportConversationView | null>(null);
  const [messages, setMessages] = useState<SupportMessageView[]>([]);
  const [identity, setIdentity] = useState<SupportIdentity>(() => readSupportIdentity());
  const [identityDraft, setIdentityDraft] = useState<SupportIdentity>(() =>
    readSupportIdentity(),
  );
  const [files, setFiles] = useState<ComposerFile[]>([]);
  // WAVE 3 (SEC10) honeypot: hidden field humans never fill.
  const [honeypot, setHoneypot] = useState('');
  // Stage 1 Turnstile (support_guest_send): guests only; a Google
  // identity is verified server-side and skips the captcha. Uploads
  // additionally need a fresh support_upload token (all identities).
  const turnstileTokenRef = useRef<string | null>(null);
  const turnstileResetRef = useRef<(() => void) | null>(null);
  const [turnstileReady, setTurnstileReady] = useState(false);
  // Fallback: if the server ever demands Turnstile from a Google
  // identity (identity verification hiccup), mount the widget so
  // the user can actually solve it instead of a dead-end error.
  const [forceTurnstile, setForceTurnstile] = useState(false);
  const uploadTurnstileTokenRef = useRef<string | null>(null);
  const uploadTurnstileResetRef = useRef<(() => void) | null>(null);
  const [uploadTurnstileReady, setUploadTurnstileReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const openRef = useRef(open);
  openRef.current = open;
  const conversationRef = useRef<SupportConversationView | null>(null);
  conversationRef.current = conversation;
  const scrollRef = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<number | null>(null);
  // CODE-2: account-switch epoch + abort controller. Every async
  // path captures the epoch; a switch bumps it and aborts in-flight
  // requests so the previous account's thread can never repaint or
  // re-store its conversation_id under the new account.
  const epochRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const nextSignal = useCallback((): { epoch: number; signal: AbortSignal } => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    return { epoch: epochRef.current, signal: ctrl.signal };
  }, []);

  const identityComplete = Boolean(
    identity.name.trim() && (identity.email.trim() || identity.phone.trim()),
  );
  const unread = conversation?.unreadForCustomer ?? 0;

  const scrollToBottom = useCallback((smooth = true) => {
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    });
  }, []);

  const applyThread = useCallback(
    (conv: SupportConversationView | null, msgs: SupportMessageView[]) => {
      setConversation(conv);
      if (conv) storeConversationId(conv.id);
      setMessages((prev) => {
        const byId = new Map(prev.map((m) => [m.id, m]));
        for (const m of msgs) byId.set(m.id, m);
        return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      });
    },
    [],
  );

  const refresh = useCallback(async () => {
    const { epoch, signal } = nextSignal();
    try {
      const result = await fetchSupportThread(
        visitorId,
        conversationRef.current?.id || getStoredConversationId() || undefined,
        signal,
      );
      if (epoch !== epochRef.current) return; // switched mid-flight
      applyThread(result.conversation, result.messages);
      setLoaded(true);
      if (openRef.current && result.conversation && result.unreadForCustomer > 0) {
        const marked = await markSupportThreadRead(visitorId, result.conversation.id, signal);
        if (epoch !== epochRef.current) return;
        setConversation(marked.conversation);
      }
    } catch {
      // Polling failures stay silent; the next tick retries. The
      // send path surfaces real errors to the customer.
      if (epoch === epochRef.current) setLoaded(true);
    }
  }, [visitorId, applyThread, nextSignal]);

  // Initial load (badge) + polling: 15s open, 30s closed.
  // MT-5: hidden tabs don't poll; returning fires immediately.
  // The poller's immediate tick IS the initial load (and the
  // open-toggle refresh that marks the thread read) — no separate
  // refresh() call, which used to double every mount/toggle fetch.
  // This widget only mounts after the launcher is clicked, so a
  // visitor who never opened Support Chat never polls from here;
  // the launcher shell polls only with a stored conversation.
  useEffect(() => {
    return startVisibilityPoll(() => refresh(), open ? 15000 : 30000);
  }, [refresh, open]);

  // CODE-2: sign-out / account switch wiped the support keys —
  // abort in-flight work and reset EVERY widget state to a fresh
  // visitor so the old thread/identity/badge can never carry over.
  useEffect(() => {
    const onSwitch = () => {
      epochRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      if (typingTimer.current) window.clearTimeout(typingTimer.current);
      setVisitorId(getVisitorId());
      setConversation(null);
      conversationRef.current = null;
      setMessages([]);
      const fresh = readSupportIdentity();
      setIdentity(fresh);
      setIdentityDraft(fresh);
      setFiles([]);
      setBusy(false);
      setTyping(false);
      setError(null);
      setLoaded(false);
      setOpen(false);
    };
    window.addEventListener(ACCOUNT_SWITCHED_EVENT, onSwitch);
    return () => window.removeEventListener(ACCOUNT_SWITCHED_EVENT, onSwitch);
  }, []);

  // Realtime attempt (admin replies land instantly when the session
  // is allowed to receive them; polling covers guests). Phase 1.6:
  // supabase-js loads dynamically here — only a visitor who already
  // has a conversation downloads it, never the home/templates
  // first paint (polling covers everyone until it lands).
  useEffect(() => {
    if (!conversation?.id) return;
    let cancelled = false;
    let cleanup: (() => void) | null = null;
    void import('../../lib/supabase')
      .then(({ supabase }) => {
        if (cancelled || !supabase) return;
        const channel = supabase
          .channel(`support-${conversation.id}`)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'support_messages',
              filter: `conversation_id=eq.${conversation.id}`,
            },
            () => void refresh(),
          )
          .subscribe();
        cleanup = () => {
          void supabase.removeChannel(channel);
        };
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [conversation?.id, refresh]);

  useEffect(() => {
    if (open) scrollToBottom(false);
  }, [open, scrollToBottom]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    if (open) scrollToBottom();
  }, [messages.length, typing, open, scrollToBottom]);

  useEffect(
    () => () => {
      if (typingTimer.current) window.clearTimeout(typingTimer.current);
    },
    [],
  );

  const autoOpenedRef = useRef(false);
  useEffect(() => {
    if (!autoOpen || autoOpenedRef.current) return;
    autoOpenedRef.current = true;
    const fresh = readSupportIdentity();
    if (fresh.fromGoogle && !identity.fromGoogle) {
      setIdentity(fresh);
      setIdentityDraft(fresh);
    }
    // identity read once at auto-open, like openPanel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen]);

  const openPanel = () => {
    setOpen(true);
    setError(null);
    // Identity may have appeared since mount (Google sign-in).
    const fresh = readSupportIdentity();
    if (fresh.fromGoogle && !identity.fromGoogle) {
      setIdentity(fresh);
      setIdentityDraft(fresh);
    }
    void refresh();
  };

  // Footer/CTA support button re-opens the panel after it was closed.
  const openPanelRef = useRef(openPanel);
  openPanelRef.current = openPanel;
  useEffect(() => {
    const onOpen = () => openPanelRef.current();
    window.addEventListener(OPEN_SUPPORT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SUPPORT_EVENT, onOpen);
  }, []);

  const saveIdentity = () => {
    const name = identityDraft.name.trim();
    const email = identityDraft.email.trim().toLowerCase();
    const phone = identityDraft.phone.trim();
    if (!name || (!email && !phone)) {
      setError('اكتب اسمك وإيميلك أو رقم موبايلك عشان نعرف نرد عليك.');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('الإيميل ده مش صالح — راجعه وحاول تاني.');
      return;
    }
    if (phone && phone.replace(/\D/g, '').length < 10) {
      setError('رقم الموبايل ناقص — اكتبه كامل عشان نعرف نوصلك.');
      return;
    }
    const saved: SupportIdentity = { name, email, phone, fromGoogle: false };
    saveGuestIdentity(saved);
    setIdentity(saved);
    setError(null);
  };

  const handleSend = async (text: string): Promise<boolean> => {
    if (busy) return false;
    if (!identityComplete && !conversation) {
      setError('قولنا اسمك وإيميلك أو رقم موبايلك الأول عشان نعرف نرد عليك.');
      return false;
    }
    if (
      (!identity.fromGoogle || forceTurnstile) &&
      turnstileLocalBlock('support_guest_send', turnstileTokenRef.current)
    ) {
      setError(TURNSTILE_WAIT_AR);
      return false;
    }
    if (
      files.length &&
      turnstileLocalBlock('support_upload', uploadTurnstileTokenRef.current)
    ) {
      setError(TURNSTILE_WAIT_AR);
      return false;
    }
    setBusy(true);
    setError(null);
    const epoch = epochRef.current;
    try {
      let attachments: { path: string; name: string; mime: string; size: number }[] = [];
      if (files.length) {
        const uploaded = await uploadSupportFiles(
          { visitorId },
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
      const result = await sendSupportMessage({
        visitorId,
        conversationId: conversation?.id || getStoredConversationId() || undefined,
        identity,
        body: text,
        attachments,
        honeypot,
        turnstileToken: turnstileTokenRef.current ?? undefined,
      });
      turnstileResetRef.current?.();
      if (epoch !== epochRef.current) return false; // switched mid-send
      setFiles([]);
      setConversation(result.conversation);
      storeConversationId(result.conversation.id);
      setMessages((prev) => {
        const next = prev.some((m) => m.id === result.message.id)
          ? prev
          : [...prev, result.message];
        return next;
      });
      if (result.ack) {
        // Typing indicator, then the stored system auto-ack.
        const ack = result.ack;
        setTyping(true);
        typingTimer.current = window.setTimeout(() => {
          if (epoch !== epochRef.current) return;
          setTyping(false);
          setMessages((prev) =>
            prev.some((m) => m.id === ack.id) ? prev : [...prev, ack],
          );
          void markSupportThreadRead(visitorId, result.conversation.id)
            .then((marked) => setConversation(marked.conversation))
            .catch(() => undefined);
        }, 1200);
      }
      return true;
    } catch (err) {
      turnstileResetRef.current?.();
      uploadTurnstileResetRef.current?.();
      if (epoch !== epochRef.current) return false;
      const msg = err instanceof Error ? err.message : 'الرسالة ما اتبعتتش — حاول تاني.';
      if (msg.includes('التحقق الأمني')) setForceTurnstile(true);
      setError(msg);
      setFiles((prev) => prev.map((f) => ({ ...f, progress: null })));
      return false;
    } finally {
      if (epoch === epochRef.current) setBusy(false);
    }
  };

  const showChips = loaded && messages.length === 0;
  const showIdentityForm = !conversation && !identityComplete;

  return (
    <div dir="rtl" className={`font-body ${overlayOpen ? 'hidden' : ''}`} aria-hidden={overlayOpen || undefined}>
      {/* ---------- Launcher: desktop liquid-glass capsule ---------- */}
      {!open ? (
        <>
          <button
            type="button"
            onClick={openPanel}
            aria-label={lang === 'en' ? 'Open support chat' : 'فتح محادثة الدعم'}
            className="hidden lg:flex fixed bottom-5 end-5 z-[70] items-center gap-2.5 rounded-full border border-white/60 bg-white/65 dark:bg-[#1C1C1C]/70 dark:border-white/15 backdrop-blur-xl backdrop-saturate-150 shadow-[0_12px_36px_rgba(20,21,23,0.22),inset_0_1px_0_rgba(255,255,255,0.7)] ps-1.5 pe-4 py-1.5 hover:scale-[1.03] active:scale-95 transition-transform"
          >
            <span className="relative shrink-0">
              <MascotAvatar size={52} />
              <span className="absolute bottom-0 end-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white" />
            </span>
            <span className="text-sm font-black text-[#141517] dark:text-white">{lang === 'en' ? 'Support' : 'الدعم'}</span>
            {unread > 0 ? (
              <span className="min-w-5 h-5 px-1 rounded-full bg-[#F97316] text-[#141517] text-[11px] font-black flex items-center justify-center">
                {unread > 9 ? '9+' : unread}
              </span>
            ) : null}
          </button>

          {/* ---------- Launcher: mobile orb above the thumb dock ---------- */}
          <button
            type="button"
            onClick={openPanel}
            aria-label={lang === 'en' ? 'Open support chat' : 'فتح محادثة الدعم'}
            data-support-orb
            style={{
              bottom: hasBottomNav
                ? SUPPORT_ORB_BOTTOM_WITH_NAV
                : SUPPORT_ORB_BOTTOM_WITHOUT_NAV,
            }}
            className="lg:hidden fixed end-[14px] z-[70] w-[48px] h-[48px] rounded-full border border-white/60 bg-white/65 dark:bg-[#1C1C1C]/70 dark:border-white/15 backdrop-blur-xl backdrop-saturate-150 shadow-[0_12px_32px_rgba(20,21,23,0.25),inset_0_1px_0_rgba(255,255,255,0.7)] flex items-center justify-center active:scale-95 transition-transform"
          >
            <span className="relative">
              <MascotAvatar size={40} />
              <span className="absolute bottom-0 end-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white" />
            </span>
            {unread > 0 ? (
              <span className="absolute -top-1 -start-1 min-w-5 h-5 px-1 rounded-full bg-[#F97316] text-[#141517] text-[11px] font-black flex items-center justify-center border-2 border-white">
                {unread > 9 ? '9+' : unread}
              </span>
            ) : null}
          </button>
        </>
      ) : null}

      {/* ---------- Panel 360x510 ----------
          Module 1 contrast: panel text uses <div>, never <p> — the
          global unlayered `html.dark p` rule (#D4D4D8) beats Tailwind
          text utilities, which washed bubble text (white-on-orange
          customer bubbles included) in dark mode. Divs let the exact
          light/dark spec colours below apply. */}
      {open ? (
        <section
          aria-label={lang === 'en' ? 'Support chat' : 'محادثة الدعم'}
          style={
            {
              '--support-panel-bottom': hasBottomNav
                ? SUPPORT_PANEL_BOTTOM_WITH_NAV
                : SUPPORT_PANEL_BOTTOM_WITHOUT_NAV,
              '--support-panel-max-height': hasBottomNav
                ? SUPPORT_PANEL_MAX_HEIGHT_WITH_NAV
                : SUPPORT_PANEL_MAX_HEIGHT_WITHOUT_NAV,
            } as React.CSSProperties
          }
          className="fixed z-[80] bottom-[var(--support-panel-bottom)] lg:bottom-5 end-3.5 lg:end-5 w-[360px] max-w-[calc(100vw-1.75rem)] h-[510px] max-h-[var(--support-panel-max-height)] lg:max-h-[calc(100dvh-2.5rem)] flex flex-col overflow-hidden rounded-[24px] border-[1.5px] border-[#141517] dark:border-white/15 bg-[#FAF9F6] dark:bg-[#111318] text-[#141517] dark:text-[#F4F5F7] shadow-[0_24px_64px_rgba(20,21,23,0.35)] animate-fadeIn"
        >
          {/* Header */}
          <header className="shrink-0 flex items-center gap-2.5 bg-[#141517] dark:bg-[#181B23] text-white px-3.5 py-3">
            <span className="relative shrink-0">
              <MascotAvatar size={48} />
              <span className="absolute bottom-0 end-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-[#141517] dark:border-[#181B23]" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="font-black text-sm leading-tight">دعم Sketch Order</div>
              <div className="text-[11px] font-bold text-white/70 leading-tight">
                متاح دلوقتي — بنرد عادة خلال دقائق
              </div>
            </div>
            <button
              type="button"
              aria-label="إغلاق المحادثة"
              onClick={() => setOpen(false)}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
            >
              <X className="w-4.5 h-4.5" strokeWidth={2} />
            </button>
          </header>

          {/* Thread */}
          <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-2.5">
            {/* Greeting */}
            <div className="flex items-end gap-2">
              <MascotAvatar size={32} />
              <div className="max-w-[82%] rounded-2xl rounded-es-md bg-white dark:bg-[#1C2029] border border-[#E6E3DC] dark:border-white/10 px-3 py-2.5 shadow-sm">
                <div className="text-[13px] font-bold leading-relaxed text-[#141517] dark:text-[#F4F5F7]">
                  {GREETING}
                </div>
              </div>
            </div>

            {showChips ? (
              <div className="flex flex-wrap gap-1.5 ps-9">
                {QUICK_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={busy || ((!identity.fromGoogle || forceTurnstile) && !turnstileReady)}
                    onClick={() => {
                      if (!identityComplete && !conversation) {
                        setError('قولنا اسمك وإيميلك أو رقم موبايلك الأول، وبعدين دوس على السؤال.');
                        return;
                      }
                      void handleSend(chip);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#F97316]/50 dark:border-[#F97316]/40 bg-orange-50 dark:bg-[#2A1D12] px-2.5 py-1.5 text-[11px] font-black text-[#9A3412] dark:text-[#FDBA74] hover:bg-orange-100 dark:hover:bg-[#3A2716] transition-colors disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3" strokeWidth={2} />
                    {chip}
                  </button>
                ))}
              </div>
            ) : null}

            {identity.fromGoogle && !conversation ? (
              <div className="mx-auto w-fit max-w-full truncate rounded-full bg-neutral-50 dark:bg-emerald-500/15 border border-neutral-200 dark:border-emerald-500/30 px-3 py-1 text-[11px] font-black text-emerald-800 dark:text-emerald-200">
                هتتكلم باسم {identity.name || identity.email} (حساب Google)
              </div>
            ) : null}

            {conversation?.status === 'closed' ? (
              <div className="mx-auto w-fit rounded-full bg-[#141517]/5 dark:bg-white/5 border border-[#E6E3DC] dark:border-white/10 px-3 py-1 text-[11px] font-black text-[#5A5E68] dark:text-[#9CA3AF]">
                المحادثة دي مقفولة — ابعت رسالة جديدة وهتتفتح تاني
              </div>
            ) : null}

            {messages.map((m) => {
              if (m.senderType === 'system') {
                return (
                  <div key={m.id} className="flex items-end gap-2">
                    <MascotAvatar size={32} />
                    <div className="max-w-[82%] rounded-2xl rounded-es-md bg-[#FFF7ED] dark:bg-[#1B241E] border border-[#FDBA74] dark:border-emerald-500/30 px-3 py-2.5">
                      <div className="text-[13px] font-bold leading-relaxed text-[#141517] dark:text-[#E6F4EA] whitespace-pre-wrap break-words">
                        {m.body}
                      </div>
                      <div className="mt-1 text-[11px] font-bold text-[#C2410C] dark:text-emerald-300">
                        {timeLabel(m.createdAt)}
                      </div>
                    </div>
                  </div>
                );
              }
              if (m.senderType === 'customer') {
                return (
                  <div key={m.id} className="flex justify-start">
                    <div className="max-w-[82%] rounded-2xl rounded-ss-md bg-[#C2410C] text-white px-3 py-2.5 shadow-sm">
                      {m.body ? (
                        <div className="text-[13px] font-bold leading-relaxed whitespace-pre-wrap break-words">
                          {m.body}
                        </div>
                      ) : null}
                      <SupportAttachments attachments={m.attachments} tone="customer" />
                      <div className="mt-1 text-[11px] font-bold text-white">
                        {timeLabel(m.createdAt)}
                        {m.isReadByAdmin ? ' • اتشافت' : ''}
                      </div>
                    </div>
                  </div>
                );
              }
              return (
                <div key={m.id} className="flex items-end gap-2 flex-row-reverse">
                  <MascotAvatar size={32} />
                  <div className="max-w-[82%] rounded-2xl rounded-ee-md bg-white dark:bg-[#1C2029] border border-[#E6E3DC] dark:border-white/10 px-3 py-2.5 shadow-sm">
                    <div className="text-[11px] font-black text-[#C2410C] dark:text-[#FB923C] mb-0.5">
                      فريق Sketch Order
                    </div>
                    {m.body ? (
                      <div className="text-[13px] font-bold leading-relaxed text-[#141517] dark:text-[#F4F5F7] whitespace-pre-wrap break-words">
                        {m.body}
                      </div>
                    ) : null}
                    <SupportAttachments attachments={m.attachments} tone="admin" />
                    <div className="mt-1 text-[11px] font-bold text-[#5A5E68] dark:text-[#9CA3AF]">
                      {timeLabel(m.createdAt)}
                    </div>
                  </div>
                </div>
              );
            })}

            {typing ? (
              <div className="flex items-end gap-2" aria-label={lang === 'en' ? 'Support is typing' : 'الدعم بيكتب'}>
                <MascotAvatar size={32} />
                <div className="rounded-2xl rounded-es-md bg-white dark:bg-[#1C2029] border border-[#E6E3DC] dark:border-white/10 px-3.5 py-3 shadow-sm flex items-center gap-1">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className="w-1.5 h-1.5 rounded-full bg-[#5A5E68] dark:bg-[#9CA3AF] animate-bounce"
                      style={{ animationDelay: `${i * 160}ms` }}
                    />
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {error ? (
            <div className="shrink-0 mx-3 mb-2 rounded-xl bg-neutral-50 dark:bg-rose-500/15 border border-neutral-200 dark:border-rose-500/30 px-3 py-2 text-[12px] font-black text-rose-800 dark:text-rose-200 leading-relaxed">
              {error}
            </div>
          ) : null}

          {/* Identity capture (guest) */}
          <input
            type="text"
            name="sk_hp_website"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, opacity: 0 }}
          />
          {showIdentityForm ? (
            <form
              className="shrink-0 border-t border-[#E6E3DC] dark:border-white/10 bg-white dark:bg-[#181B23] px-3 py-3 space-y-2"
              onSubmit={(e) => { e.preventDefault(); saveIdentity(); }}
            >
              <div className="flex items-center gap-1.5 text-xs font-black text-[#141517] dark:text-[#F4F5F7]">
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" strokeWidth={2} />
                قبل ما نبدأ، عرّفنا بنفسك
              </div>
              <input
                value={identityDraft.name}
                autoComplete="name"
                onChange={(e) => setIdentityDraft((d) => ({ ...d, name: e.target.value }))}
                placeholder="اسمك"
                aria-label="اسمك"
                className="w-full rounded-xl border border-[#E6E3DC] dark:border-white/15 bg-[#FAF9F6] dark:bg-[#111318] px-3 py-2 text-sm font-bold text-[#141517] dark:text-[#F4F5F7] placeholder:text-[#5A5E68] dark:placeholder:text-[#9CA3AF] outline-none focus:border-[#F97316] focus:bg-white dark:focus:bg-[#1C2029]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={identityDraft.email}
                  onChange={(e) => setIdentityDraft((d) => ({ ...d, email: e.target.value }))}
                  placeholder="الإيميل"
                  aria-label="الإيميل"
                  dir="ltr"
                  className="min-w-0 rounded-xl border border-[#E6E3DC] dark:border-white/15 bg-[#FAF9F6] dark:bg-[#111318] px-3 py-2 text-sm font-bold text-[#141517] dark:text-[#F4F5F7] placeholder:text-[#5A5E68] dark:placeholder:text-[#9CA3AF] outline-none focus:border-[#F97316] focus:bg-white dark:focus:bg-[#1C2029] text-left"
                />
                <input
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  value={identityDraft.phone}
                  onChange={(e) => setIdentityDraft((d) => ({ ...d, phone: e.target.value }))}
                  placeholder="رقم الموبايل"
                  aria-label="رقم الموبايل"
                  dir="ltr"
                  className="min-w-0 rounded-xl border border-[#E6E3DC] dark:border-white/15 bg-[#FAF9F6] dark:bg-[#111318] px-3 py-2 text-sm font-bold text-[#141517] dark:text-[#F4F5F7] placeholder:text-[#5A5E68] dark:placeholder:text-[#9CA3AF] outline-none focus:border-[#F97316] focus:bg-white dark:focus:bg-[#1C2029] text-left"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-[#141517] dark:bg-[#C2410C] text-white py-2.5 text-sm font-black hover:bg-[#2a2c30] dark:hover:bg-[#9A3412] transition-colors"
              >
                حفظ وبدء المحادثة
              </button>
              <div className="text-[11px] font-bold text-[#5A5E68] dark:text-[#9CA3AF] leading-relaxed">
                بياناتك بتستخدم للرد عليك بس، والمرفقات بتتخزن بشكل خاص ومش بتتفتح غير من فريق الدعم.
              </div>
            </form>
          ) : (
            <>
              {(!identity.fromGoogle || forceTurnstile) && (
                <div className="px-3 pt-2">
                  <TurnstileWidget
                    action="support_guest_send"
                    onToken={(token) => {
                      turnstileTokenRef.current = token;
                      setTurnstileReady(Boolean(token));
                    }}
                    resetRef={turnstileResetRef}
                    theme="auto"
                    language="ar"
                    className="flex justify-center"
                  />
                </div>
              )}
              {files.length > 0 && (
                <div className="px-3 pt-2">
                  <TurnstileWidget
                    action="support_upload"
                    onToken={(token) => {
                      uploadTurnstileTokenRef.current = token;
                      setUploadTurnstileReady(Boolean(token));
                    }}
                    resetRef={uploadTurnstileResetRef}
                    theme="auto"
                    language="ar"
                    className="flex justify-center"
                  />
                </div>
              )}
              <SupportComposer
              placeholder="اكتب رسالتك هنا…"
              busy={busy}
              disabled={
                ((!identity.fromGoogle || forceTurnstile) && !turnstileReady) ||
                (files.length > 0 && !uploadTurnstileReady)
              }
              files={files}
              onFilesChange={setFiles}
              onSend={(text) => handleSend(text)}
              onError={setError}
              autoFocus
              />
            </>
          )}
        </section>
      ) : null}
    </div>
  );
};
