// Sketch Order — shared chrome for the Sketch AI surfaces
// (2026-12-19). Platform tokens only: Cairo, ink #141517, accent
// #D9722B, muted #5A5E68 (src/index.css @theme), warm line #E6E3DC.
// Every input is 16px (iOS focus-zoom guard), every tap target is at
// least 44px, and roots are min-w-0/max-w-full so a panel can never
// push a 390px phone sideways. No emoji anywhere; Lucide only.

import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Loader2, Send, Sparkles, X } from 'lucide-react';
import { copyTextToClipboard } from '../../lib/aiClient';
import { useLanguage } from '../../i18n';
import { TurnstileWidget } from '../security/TurnstileWidget';
import { turnstileLocalBlock } from '../../utils/turnstile-loader';

export const AI_FONT = "'Cairo', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

export const aiRootCls =
  'min-w-0 max-w-full text-[#141517] dark:text-[#F4F5F7]';
export const aiCardCls =
  'min-w-0 max-w-full rounded-2xl border border-[#E6E3DC] bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#171A21]';
export const aiInputCls =
  'w-full min-w-0 rounded-xl border border-[#E6E3DC] bg-white px-3 py-2.5 text-[16px] leading-6 font-bold text-[#141517] outline-none placeholder:font-normal placeholder:text-[#5A5E68]/80 focus:border-[#D9722B] focus:ring-2 focus:ring-[#D9722B]/30 disabled:opacity-50 dark:border-white/15 dark:bg-[#101318] dark:text-white';
export const aiLabelCls = 'mb-1.5 block text-[13px] font-black text-[#141517] dark:text-white';
export const aiHintCls = 'text-[12px] font-bold leading-relaxed text-[#5A5E68] dark:text-[#A7ADB8]';
export const aiPrimaryBtnCls =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-[1.5px] border-[#141517] bg-[#C2410C] px-4 py-2 text-[14px] font-black text-white shadow-[2px_2px_0_#141517] transition-transform hover:bg-[#C4631F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9722B] focus-visible:ring-offset-2 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:pointer-events-none disabled:opacity-50 dark:border-white/25 dark:shadow-none';
export const aiGhostBtnCls =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#E6E3DC] bg-white px-3.5 py-2 text-[13px] font-black text-[#141517] transition-colors hover:bg-[#FAF9F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9722B] disabled:pointer-events-none disabled:opacity-50 dark:border-white/15 dark:bg-[#171A21] dark:text-white dark:hover:bg-[#1E232E]';
export const aiChipCls =
  'inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border border-[#D9722B]/50 bg-orange-50 px-3.5 py-2 text-start text-[13px] font-black leading-snug text-[#9A3412] transition-colors hover:bg-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9722B] disabled:pointer-events-none disabled:opacity-50 dark:border-[#D9722B]/40 dark:bg-[#2A1D12] dark:text-[#FDBA74] dark:hover:bg-[#3A2716]';
export const aiTabCls = (active: boolean): string =>
  `inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[13px] font-black transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9722B] disabled:opacity-50 ${
    active
      ? 'bg-[#141517] text-white dark:bg-white dark:text-[#141517]'
      : 'text-[#5A5E68] hover:bg-[#FAF9F6] dark:text-[#A7ADB8] dark:hover:bg-white/5'
  }`;

export function AiHeader({
  title,
  subtitle,
  onClose,
  closeLabel,
}: {
  title: string;
  subtitle?: string;
  onClose?: () => void;
  closeLabel?: string;
}) {
  const { lang } = useLanguage();
  const resolvedClose = closeLabel ?? (lang === 'en' ? 'Close' : 'إغلاق');
  return (
    <header className="flex shrink-0 items-start gap-3 bg-[#141517] px-4 py-3.5 text-white dark:bg-[#181B23]">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#D9722B]" aria-hidden="true">
        <Sparkles size={20} strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-black leading-6">{title}</span>
        {subtitle ? (
          <span className="block text-[12px] font-bold leading-relaxed text-white/70">{subtitle}</span>
        ) : null}
      </span>
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          aria-label={resolvedClose}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white/85 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <X size={20} aria-hidden="true" />
        </button>
      ) : null}
    </header>
  );
}

export function AiStatus({ message, tone = 'info' }: { message: string | null; tone?: 'info' | 'error' | 'success' }) {
  if (!message) return null;
  const toneCls =
    tone === 'error'
      ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-400/30 dark:bg-red-950/40 dark:text-red-200'
      : tone === 'success'
        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-950/40 dark:text-emerald-200'
        : 'border-[#E6E3DC] bg-[#FAF9F6] text-[#5A5E68] dark:border-white/10 dark:bg-white/5 dark:text-[#A7ADB8]';
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} aria-live="polite" className={`rounded-xl border px-3 py-2.5 text-[13px] font-bold leading-relaxed ${toneCls}`}>
      {message}
    </p>
  );
}

export function AiSpinner({ label }: { label: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-[13px] font-black text-[#5A5E68] dark:text-[#A7ADB8]">
      <Loader2 size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
      {label}
    </span>
  );
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

let messageSeq = 0;
export const newAiMessage = (role: AiChatMessage['role'], text: string): AiChatMessage => ({
  id: `m-${Date.now().toString(36)}-${(messageSeq += 1)}`,
  role,
  text,
});

export function AiMessageList({
  messages,
  busy,
  busyLabel,
  children,
}: {
  messages: readonly AiChatMessage[];
  busy?: boolean;
  busyLabel?: string;
  /** Extra content rendered after the last bubble (cards, receipts). */
  children?: React.ReactNode;
}) {
  const { lang } = useLanguage();
  const resolvedBusy = busyLabel ?? (lang === 'en' ? 'Thinking of a good reply…' : 'بفكّر في رد مناسب…');
  const endRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [messages.length, busy]);
  return (
    <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overflow-x-hidden px-3.5 py-3" aria-live="polite">
      {messages.map((message) => (
        <div key={message.id} className={message.role === 'user' ? 'flex justify-start' : 'flex justify-end'}>
          <div
            className={
              message.role === 'user'
                ? 'max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-ss-md bg-[#141517] px-3 py-2.5 text-[14px] font-bold leading-relaxed text-white dark:bg-white dark:text-[#141517]'
                : 'max-w-[88%] whitespace-pre-wrap break-words rounded-2xl rounded-se-md border border-[#E6E3DC] bg-white px-3 py-2.5 text-[14px] font-bold leading-relaxed text-[#141517] shadow-sm dark:border-white/10 dark:bg-[#1C2029] dark:text-[#F4F5F7]'
            }
          >
            {message.text}
          </div>
        </div>
      ))}
      {busy ? (
        <div className="flex justify-end">
          <div className="rounded-2xl rounded-se-md border border-[#E6E3DC] bg-white px-3 py-2.5 dark:border-white/10 dark:bg-[#1C2029]">
            <AiSpinner label={resolvedBusy} />
          </div>
        </div>
      ) : null}
      {children}
      <div ref={endRef} />
    </div>
  );
}

/**
 * Stage 1 G — Turnstile gate for the public AI surfaces.
 * Server reality (api/_lib/ai-agent.ts, read-only check): the AI
 * handlers verify a Google/Supabase JWT when one is sent
 * (optionalIdentity / merchantAdvisor) but do NOT yet call
 * enforceTurnstile — there is no AI-specific Turnstile action;
 * 'brand_preview_ai' is the only AI action in the client/server
 * action lists, so guest tokens are minted for it and forwarded
 * via x-turnstile-token + body turnstileToken (aiClient) for the
 * backend to enforce. Signed-in callers (authToken present) skip
 * the widget entirely and pass authToken as today; guests get the
 * widget (exact Arabic retry prompt on failure) and submit stays
 * disabled until a token exists. Tokens are single-use: call
 * consume() after every attempt to mint a fresh one.
 */
export interface AiTurnstileGate {
  guest: boolean;
  ready: boolean;
  token: string | null;
  consume: () => void;
  widget: React.ReactNode;
}
export function useAiTurnstileGate(
  authToken?: string | null,
  externalToken?: string | null,
): AiTurnstileGate {
  const guest = !authToken;
  const [token, setToken] = useState<string | null>(null);
  const resetRef = useRef<(() => void) | null>(null);
  const effective = externalToken ?? token;
  const ready = !guest || !turnstileLocalBlock('brand_preview_ai', effective);
  return {
    guest,
    ready,
    token: guest ? effective : (externalToken ?? null),
    consume: () => {
      if (guest && !externalToken) resetRef.current?.();
    },
    widget:
      guest && !externalToken ? (
        <TurnstileWidget
          action="brand_preview_ai"
          onToken={setToken}
          resetRef={resetRef}
          className="px-3.5 py-2"
        />
      ) : null,
  };
}

export function AiComposer({
  value,
  onChange,
  onSubmit,
  placeholder,
  label,
  disabled,
  busy,
  submitDisabled,
  submitLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder: string;
  label: string;
  disabled?: boolean;
  busy?: boolean;
  /** Submit-only gate (e.g. guest Turnstile token pending). */
  submitDisabled?: boolean;
  submitLabel?: string;
}) {
  const { lang } = useLanguage();
  const resolvedSubmit = submitLabel ?? (lang === 'en' ? 'Send' : 'إرسال');
  return (
    <form
      className="flex shrink-0 items-end gap-2 border-t border-[#E6E3DC] bg-white p-3 dark:border-white/10 dark:bg-[#14171E]"
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled && !busy && !submitDisabled && value.trim()) onSubmit();
      }}
    >
      <textarea
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value.slice(0, 2000))}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            if (!disabled && !busy && !submitDisabled && value.trim()) onSubmit();
          }
        }}
        placeholder={placeholder}
        rows={2}
        disabled={disabled}
        className={`${aiInputCls} max-h-32 flex-1 resize-none`}
      />
      <button type="submit" disabled={disabled || busy || submitDisabled || !value.trim()} aria-label={resolvedSubmit} className={`${aiPrimaryBtnCls} h-11 w-11 shrink-0 px-0`}>
        {busy ? (
          <Loader2 size={19} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <Send size={19} className="-scale-x-100" aria-hidden="true" />
        )}
      </button>
    </form>
  );
}

export function AiChipRow({
  chips,
  onPick,
  disabled,
  label,
}: {
  chips: readonly string[];
  onPick: (chip: string) => void;
  disabled?: boolean;
  label: string;
}) {
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {chips.map((chip) => (
        <button key={chip} type="button" disabled={disabled} onClick={() => onPick(chip)} className={aiChipCls}>
          {chip}
        </button>
      ))}
    </div>
  );
}

export function AiCopyButton({
  text,
  label,
  onCopied,
  className = '',
}: {
  text: string;
  label?: string;
  onCopied?: (ok: boolean) => void;
  className?: string;
}) {
  const { lang } = useLanguage();
  const en = lang === 'en';
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      className={`${aiGhostBtnCls} ${className}`}
      onClick={async () => {
        const ok = await copyTextToClipboard(text);
        setCopied(ok);
        onCopied?.(ok);
      }}
    >
      {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
      {copied ? (en ? 'Copied' : 'اتنسخ') : (label ?? (en ? 'Copy' : 'نسخ'))}
    </button>
  );
}

/** Escape-to-close + initial focus for drawer/panel surfaces. */
export function useAiPanelKeys(open: boolean, onClose: (() => void) | undefined) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    const focusable = panelRef.current?.querySelector<HTMLElement>('textarea, input, button:not([disabled])');
    focusable?.focus({ preventScroll: true });
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return panelRef;
}

export const aiPanelCls =
  'fixed bottom-3 end-3 z-[80] flex max-h-[calc(100dvh-1.5rem)] w-[min(384px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-[24px] border-[1.5px] border-[#141517] bg-[#FAF9F6] shadow-[0_24px_64px_rgba(20,21,23,0.35)] dark:border-white/15 dark:bg-[#111318]';
