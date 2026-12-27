// Sketch Order — light support launcher shell (Phase 1.6 bundle).
//
// First paint on home/templates renders ONLY this shell: the exact
// desktop capsule + mobile orb geometry/copy of SupportChatWidget's
// launcher, so nothing moves when the real widget takes over. The
// widget chunk (panel, composer, attachments, Turnstile) downloads
// on launcher click and mounts auto-open; from then on the widget
// owns the launcher (closed state included) exactly as before.
//
// Unread badge: preserved without the widget. Only a visitor who
// already has a stored conversation polls (30s, visibility-aware —
// the widget's closed cadence) through the same
// /api/support/messages endpoint with the same proof headers; a
// first-time visitor makes no request and downloads nothing extra.
// Account switch wipes the badge, mirroring the widget's reset.
import '../../platform.css';
import React, { Suspense, useEffect, useState } from 'react';
import { startVisibilityPoll } from '../../lib/visibilityPoll';
import { getRestAccessToken } from '../../lib/restClient';
import { ACCOUNT_SWITCHED_EVENT } from '../../lib/userScope';
import { useLanguage } from '../../i18n';
import {
  SUPPORT_ORB_BOTTOM_WITH_NAV,
  OPEN_SUPPORT_EVENT,
  SUPPORT_ORB_BOTTOM_WITHOUT_NAV,
  useHasBottomNav,
} from './orbPosition';

const SupportChatWidget = React.lazy(() =>
  import('./SupportChatWidget').then((m) => ({
    default: m.SupportChatWidget,
  })),
);

// Same storage keys + mascot assets as lib/supportChat (kept as
// literals here so the shell never imports the chat client).
const VISITOR_KEY = 'sketch_support_visitor_id';
const CONVERSATION_KEY = 'sketch_support_conversation_id';
const MASCOT_SRC = '/brand/support-mascot.png'; // .webp twin not in repo (UTF-8-only push)
const MASCOT_FALLBACK_SRC = '/brand/sketch-order-mascot-seal.webp';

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

export const SupportLauncher: React.FC = () => {
  const { lang } = useLanguage();
  const [widgetMounted, setWidgetMounted] = useState(false);
  // L4: orb clears the thumb dock when present, corner otherwise.
  const hasBottomNav = useHasBottomNav();
  const [unread, setUnread] = useState(0);
  // Footer/CTA support button: mount the widget (auto-open) on demand.
  useEffect(() => {
    const onOpen = () => setWidgetMounted(true);
    window.addEventListener(OPEN_SUPPORT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SUPPORT_EVENT, onOpen);
  }, []);
  // Same overlay rule as the widget: never overlap a modal.
  const [overlayOpen, setOverlayOpen] = useState(false);
  useEffect(() => {
    if (widgetMounted) return;
    const check = () =>
      setOverlayOpen(Boolean(document.querySelector('[data-sketch-overlay]')));
    check();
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
  }, [widgetMounted]);

  // Unread badge poll — only when a conversation already exists on
  // this device (same condition under which the widget could show a
  // badge). Failures stay silent; the next tick retries.
  useEffect(() => {
    if (widgetMounted) return;
    let visitorId = '';
    let conversationId = '';
    try {
      visitorId = localStorage.getItem(VISITOR_KEY) ?? '';
      conversationId = localStorage.getItem(CONVERSATION_KEY) ?? '';
    } catch {
      return;
    }
    if (!visitorId || !conversationId) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const headers: Record<string, string> = {};
        try {
          const credential = sessionStorage.getItem('sketch_google_credential');
          if (credential) headers['x-google-credential'] = credential;
        } catch {
          // ignore
        }
        const token = await getRestAccessToken().catch(() => null);
        if (token) headers.Authorization = `Bearer ${token}`;
        const params = new URLSearchParams({ visitorId, conversationId });
        const res = await fetch(`/api/support/messages?${params.toString()}`, {
          headers,
        });
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          unreadForCustomer?: number;
        } | null;
        if (!cancelled && typeof data?.unreadForCustomer === 'number') {
          setUnread(data.unreadForCustomer);
        }
      } catch {
        // silent, like the widget's polling
      }
    };
    // Immediate tick = initial badge load; no separate poll() call
    // (that doubled the first fetch for returning visitors).
    const stop = startVisibilityPoll(() => void poll(), 30000);
    return () => {
      cancelled = true;
      stop();
    };
  }, [widgetMounted]);

  // Account switch wiped the support keys — badge must not carry over.
  useEffect(() => {
    const onSwitch = () => setUnread(0);
    window.addEventListener(ACCOUNT_SWITCHED_EVENT, onSwitch);
    return () => window.removeEventListener(ACCOUNT_SWITCHED_EVENT, onSwitch);
  }, []);

  if (widgetMounted) {
    return (
      <Suspense fallback={null}>
        <SupportChatWidget autoOpen />
      </Suspense>
    );
  }

  return (
    <div
      dir="rtl"
      className={`font-body ${overlayOpen ? 'hidden' : ''}`}
      aria-hidden={overlayOpen || undefined}
    >
      {/* Desktop liquid-glass capsule — identical to the widget's. */}
      <button
        type="button"
        onClick={() => setWidgetMounted(true)}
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

      {/* Mobile orb above the thumb dock — identical to the widget's. */}
      <button
        type="button"
        onClick={() => setWidgetMounted(true)}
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
    </div>
  );
};
