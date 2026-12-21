// CustomQuoteModal (M4, 5-module production upgrade 2026-12-13) —
// the custom-plan path: a quote REQUEST, never checkout. The custom
// pricing card CTA opens this instead of the order modal; there is
// no payment, no receipt, and zero "15 minutes" copy anywhere on
// this path (price + timeline are quoted per project).
//
// Submit chain: POST /api/custom-quote-inquiry (saves
// admin_custom_quotes + emails admin with reply_to = customer +
// confirmation email to the customer, returns #CQ-XXXX). If the API
// is unreachable/unconfigured, the request is kept locally and the
// customer gets mailto / WhatsApp / copy fallbacks with the full
// details prefilled — the lead is never silently lost.
//
// Demo safety: this modal is mounted only from the pricing section.
// If it ever renders on a demo surface (hash contains /demo) submit
// is a local simulation only — it never sends. Demo storefronts do
// not import this file.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Mail, MessageCircle, Send, X } from 'lucide-react';
import { useLanguage } from '../i18n';
import { STORE_CATEGORIES } from './storeCategories';
import { STUDIO_TEMPLATES, templateDisplayName } from './studioData';
import {
  platformWhatsappHref,
  usePlatformPaymentSettings,
} from '../lib/platformPaymentSettings';
import { useBodyScrollLock } from '../utils/bodyScrollLock';
import { AccessibleModal } from './ui/AccessibleModal';
import { playClick } from '../utils/soundEffects';
import { SketchButton } from './ui/SketchButton';
import { SketchSelect } from './ui/SketchSelect';
import { validateEgyptianPhone } from './checkout/egyptian-phone';
import { safeLocalSet, safeJsonParse } from '../lib/safe';
import { TurnstileWidget } from './security/TurnstileWidget';
import {
  TURNSTILE_WAIT_AR,
  turnstileLocalBlock,
} from '../utils/turnstile-loader';

export interface CustomQuotePayload {
  name: string;
  whatsapp: string;
  email: string;
  storeType: string;
  templateInspiration: string;
  features: string[];
  budget: string;
  timeline: string;
  notes: string;
}

const FEATURE_IDS = [
  'customDesign',
  '3d',
  'analytics',
  'shipping',
  'payments',
  'multiLang',
  'booking',
  'other',
] as const;
const BUDGET_IDS = ['1', '2', '3', '4', '5'] as const;
const TIMELINE_IDS = ['1', '2', '3', '4'] as const;

const ADMIN_EMAIL = 'sketchorder.eg@gmail.com';

/** Demo surfaces (clean /demo/<id> or legacy #/demo/<id>) never send. */
const isDemoRoute = (): boolean =>
  window.location.pathname.toLowerCase().startsWith('/demo/') ||
  window.location.hash.includes('/demo');

export const CUSTOM_QUOTE_LOCAL_KEY = 'sketch-custom-quotes-local';

type Phase = 'form' | 'sending' | 'success' | 'fallback';

export const CustomQuoteModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  isDarkMode?: boolean;
}> = ({ isOpen, onClose, isDarkMode }) => {
  const { t } = useLanguage();
  const platformPayment = usePlatformPaymentSettings(isOpen);
  const [phase, setPhase] = useState<Phase>('form');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState<CustomQuotePayload>({
    name: '',
    whatsapp: '',
    email: '',
    storeType: STORE_CATEGORIES[10]?.id ?? 'fashion',
    templateInspiration: '',
    features: [],
    budget: '',
    timeline: '',
    notes: '',
  });
  const firstFieldRef = useRef<HTMLInputElement>(null);
  // WAVE 3 (SEC10) honeypot: humans never see/fill this; bots that
  // autofill every field trip it and the server silently drops them.
  const [honeypot, setHoneypot] = useState('');
  // Module 1 Turnstile (custom_quote).
  const turnstileTokenRef = useRef<string | null>(null);
  const turnstileResetRef = useRef<(() => void) | null>(null);
  const [turnstileReady, setTurnstileReady] = useState(false);
  useBodyScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    setPhase('form');
    setError('');
    setCopied(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const raf = requestAnimationFrame(() => firstFieldRef.current?.focus());
    return () => {
      window.removeEventListener('keydown', onKey);
      cancelAnimationFrame(raf);
    };
  }, [isOpen, onClose]);

  const summaryText = useMemo(() => {
    const storeTypeLabel =
      STORE_CATEGORIES.find((c) => c.id === form.storeType)?.nameAr ?? form.storeType;
    const featureLabels = form.features
      .map((f) => t(`quote.feature.${f}`))
      .join('، ');
    return [
      `طلب عرض سعر — الباقة المخصصة${code ? ` ${code}` : ''}`,
      `الاسم: ${form.name}`,
      `واتساب: ${form.whatsapp}`,
      `الإيميل: ${form.email}`,
      `نوع المتجر: ${storeTypeLabel}`,
      ...(form.templateInspiration
        ? [`قالب للإلهام: ${form.templateInspiration}`]
        : []),
      ...(featureLabels ? [`المميزات: ${featureLabels}`] : []),
      ...(form.budget ? [`الميزانية: ${t(`quote.budget.${form.budget}`)}`] : []),
      ...(form.timeline ? [`المدة: ${t(`quote.timeline.${form.timeline}`)}`] : []),
      ...(form.notes ? [`تفاصيل: ${form.notes}`] : []),
    ].join('\n');
  }, [form, code, t]);

  if (!isOpen) return null;

  const set = <K extends keyof CustomQuotePayload>(key: K, value: CustomQuotePayload[K]) =>
    setForm((p) => ({ ...p, [key]: value }));

  const toggleFeature = (id: string) =>
    setForm((p) => ({
      ...p,
      features: p.features.includes(id)
        ? p.features.filter((f) => f !== id)
        : [...p.features, id],
    }));

  const saveLocal = (quoteCode: string) => {
    try {
      const raw = localStorage.getItem(CUSTOM_QUOTE_LOCAL_KEY);
      const list = raw ? (safeJsonParse(raw) as unknown[]) : [];
      list.unshift({
        quote_code: quoteCode,
        customer_name: form.name,
        whatsapp: form.whatsapp,
        email: form.email,
        store_type: form.storeType,
        template_inspiration: form.templateInspiration || null,
        features: form.features,
        budget: form.budget ? t(`quote.budget.${form.budget}`) : null,
        timeline: form.timeline ? t(`quote.timeline.${form.timeline}`) : null,
        notes: form.notes || null,
        status: 'pending',
        created_at: new Date().toISOString(),
        local: true,
      });
      safeLocalSet(CUSTOM_QUOTE_LOCAL_KEY, JSON.stringify(list.slice(0, 50)));
    } catch {
      // Local mirror is best-effort only.
    }
  };

  const submit = async () => {
    playClick();
    if (form.name.trim().length < 2) return setError(t('quote.errName'));
    if (!validateEgyptianPhone(form.whatsapp).ok) return setError(t('quote.errWhatsapp'));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))
      return setError(t('quote.errEmail'));
    if (
      !isDemoRoute() &&
      turnstileLocalBlock('custom_quote', turnstileTokenRef.current)
    )
      return setError(TURNSTILE_WAIT_AR);
    setError('');

    // Demo never sends: simulation only on demo surfaces.
    if (isDemoRoute()) {
      const demoCode = '#CQ-DEMO';
      setCode(demoCode);
      setPhase('success');
      return;
    }

    setPhase('sending');
    try {
      const res = await fetch('/api/custom-quote-inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name.trim(),
          whatsapp: form.whatsapp.trim(),
          email: form.email.trim(),
          storeType: form.storeType,
          templateInspiration: form.templateInspiration || null,
          features: form.features.map((f) => t(`quote.feature.${f}`)),
          budget: form.budget ? t(`quote.budget.${form.budget}`) : null,
          timeline: form.timeline ? t(`quote.timeline.${form.timeline}`) : null,
          notes: form.notes.trim() || null,
          sk_hp_website: honeypot,
          turnstileToken: turnstileTokenRef.current ?? undefined,
        }),
      });
      // Failure shape (Stage 1): { ok:false, code, messageAr } —
      // no errorAr. A Turnstile 403 carries the exact Arabic retry
      // copy; show it and stay on the form with a fresh token
      // instead of dropping to the mailto/WhatsApp fallback.
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
        errorCode?: string;
        messageAr?: string;
      } | null;
      if (res.ok && data?.ok && data.code) {
        setCode(data.code);
        saveLocal(data.code);
        setPhase('success');
        return;
      }
      if (
        res.status === 403 &&
        (data?.code === 'turnstile_failed' ||
          data?.errorCode === 'turnstile_failed')
      ) {
        turnstileResetRef.current?.();
        setError(
          data?.messageAr ||
            'يرجى إتمام التحقق الأمني أولاً ثم المحاولة مرة أخرى.',
        );
        setPhase('form');
        return;
      }
      throw new Error('api-not-ok');
    } catch {
      turnstileResetRef.current?.();
      // mailto / WhatsApp / copy fallback — lead kept locally too.
      saveLocal('');
      setPhase('fallback');
    }
  };

  const copySummary = async () => {
    playClick();
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = summaryText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      setCopied(true);
    }
  };

  const inputCls = `w-full rounded-xl border px-3.5 py-2.5 text-sm font-bold outline-none transition-colors focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/20 ${
    isDarkMode
      ? 'border-[#333333] bg-[#262626] text-white placeholder-slate-500'
      : 'border-black/15 bg-white text-[#141517] placeholder-slate-400'
  }`;
  const labelCls = 'mb-1.5 block text-xs font-black';
  const chipCls = (active: boolean) =>
    `rounded-full border px-3 py-1.5 text-[11px] font-black whitespace-nowrap transition-all active:scale-95 ${
      active
        ? 'border-[#141517] bg-[#F97316] text-white'
        : isDarkMode
          ? 'border-[#333333] bg-[#262626] text-slate-300 hover:border-[#F97316]'
          : 'border-black/15 bg-white text-slate-700 hover:border-[#F97316]'
    }`;

  return (
    <AccessibleModal
      label={t('quote.title')}
      onClose={onClose}
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      dataAttrs={{ 'data-custom-quote-modal': '' }}
      panelClassName={`flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border shadow-2xl sm:rounded-3xl ${
          isDarkMode
            ? 'border-[#2A2A2A] bg-[#1C1C1C] text-white'
            : 'border-black/10 bg-[#FAF9F6] text-[#141517]'
        }`}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-black/10 px-5 py-4 dark:border-white/10">
          <div className="min-w-0">
            <h3
              className="text-base font-black sm:text-lg"
              style={{ color: isDarkMode ? '#FFFFFF' : '#141517' }}
            >
              {t('quote.title')}
            </h3>
            <p
              className="mt-0.5 text-xs font-bold"
              style={{ color: isDarkMode ? 'rgba(255,255,255,0.7)' : 'rgba(20,21,23,0.65)' }}
            >
              {t('quote.subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('quote.close')}
            title={t('quote.close')}
            className="shrink-0 rounded-full border border-black/10 p-2 transition-colors hover:border-[#F97316] hover:text-[#F97316] dark:border-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {phase === 'success' ? (
            <div className="py-8 text-center" data-quote-success>
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#16A34A]/15 text-[#16A34A]">
                <Check className="h-8 w-8" />
              </div>
              <h4 className="mt-4 text-lg font-black">{t('quote.successTitle')}</h4>
              <p
                className="mx-auto mt-2 max-w-sm text-sm font-bold opacity-80"
                data-quote-code={code}
              >
                {t('quote.successBody', { code })}
              </p>
              <SketchButton variant="accent" size="md" onClick={onClose} className="mt-6">
                {t('quote.close')}
              </SketchButton>
            </div>
          ) : phase === 'fallback' ? (
            <div className="py-4" data-quote-fallback>
              <h4 className="text-base font-black">{t('quote.fallbackTitle')}</h4>
              <p className="mt-1.5 text-sm font-bold opacity-80">{t('quote.fallbackBody')}</p>
              <pre
                className={`mt-4 max-h-44 overflow-y-auto rounded-xl border p-3 text-xs leading-relaxed font-bold whitespace-pre-wrap ${
                  isDarkMode ? 'border-[#333333] bg-[#262626]' : 'border-black/10 bg-white'
                }`}
              >
                {summaryText}
              </pre>
              <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <a
                  href={`mailto:${ADMIN_EMAIL}?subject=${encodeURIComponent('طلب عرض سعر — الباقة المخصصة')}&body=${encodeURIComponent(summaryText)}`}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-[#F97316] px-3 text-xs font-black whitespace-nowrap text-white transition-colors hover:bg-[#EA580C]"
                >
                  <Mail className="h-4 w-4 shrink-0" />
                  {t('quote.mailto')}
                </a>
                <a
                  href={platformWhatsappHref(platformPayment.settings, summaryText) || '#'}
                  target="_blank"
                  rel="noreferrer"
                  aria-disabled={!platformWhatsappHref(platformPayment.settings, summaryText)}
                  onClick={(e) => {
                    if (!platformWhatsappHref(platformPayment.settings, summaryText)) e.preventDefault();
                  }}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-[#16A34A] px-3 text-xs font-black whitespace-nowrap text-white transition-colors hover:bg-[#15803D]"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  {t('quote.whatsappSend')}
                </a>
                <button
                  type="button"
                  onClick={copySummary}
                  className={`flex h-11 items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-black whitespace-nowrap transition-colors hover:border-[#F97316] ${
                    isDarkMode ? 'border-[#333333]' : 'border-black/15'
                  }`}
                >
                  {copied ? <Check className="h-4 w-4 shrink-0" /> : <Copy className="h-4 w-4 shrink-0" />}
                  {copied ? t('quote.copied') : t('quote.copy')}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls} htmlFor="cq-name">{t('quote.name')}</label>
                  <input
                    id="cq-name"
                    ref={firstFieldRef}
                    className={inputCls}
                    value={form.name}
                    placeholder={t('quote.namePh')}
                    onChange={(e) => set('name', e.target.value)}
                    autoComplete="name"
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="cq-whatsapp">{t('quote.whatsapp')}</label>
                  <input
                    id="cq-whatsapp"
                    className={inputCls}
                    value={form.whatsapp}
                    placeholder={t('quote.whatsappPh')}
                    onChange={(e) => set('whatsapp', e.target.value)}
                    inputMode="tel"
                    autoComplete="tel"
                    dir="ltr"
                  />
                </div>
              </div>
              <div>
                <label className={labelCls} htmlFor="cq-email">{t('quote.email')}</label>
                <input
                  id="cq-email"
                  className={inputCls}
                  value={form.email}
                  placeholder={t('quote.emailPh')}
                  onChange={(e) => set('email', e.target.value)}
                  inputMode="email"
                  autoComplete="email"
                  dir="ltr"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls} htmlFor="cq-store-type">{t('quote.storeType')}</label>
                  <SketchSelect
                    id="cq-store-type"
                    className={inputCls}
                    theme={isDarkMode ? 'dark' : 'light'}
                    value={form.storeType}
                    onChange={(v) => set('storeType', v)}
                    options={STORE_CATEGORIES.map((c) => ({ value: c.id, label: c.nameAr }))}
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="cq-template">
                    {t('quote.templateInspiration')}
                  </label>
                  <SketchSelect
                    id="cq-template"
                    className={inputCls}
                    theme={isDarkMode ? 'dark' : 'light'}
                    value={form.templateInspiration}
                    onChange={(v) => set('templateInspiration', v)}
                    options={[
                      { value: '', label: t('quote.templateNone') },
                      ...STUDIO_TEMPLATES.map((tmpl) => ({
                        value: templateDisplayName(tmpl.nameEn),
                        label: templateDisplayName(tmpl.nameEn),
                      })),
                    ]}
                  />
                </div>
              </div>
              <div>
                <span className={labelCls}>{t('quote.features')}</span>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {FEATURE_IDS.map((id) => (
                    <label
                      key={id}
                      className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-black transition-colors ${
                        form.features.includes(id)
                          ? 'border-[#F97316] bg-[#F97316]/10'
                          : isDarkMode
                            ? 'border-[#333333] hover:border-[#F97316]/60'
                            : 'border-black/10 hover:border-[#F97316]/60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={form.features.includes(id)}
                        onChange={() => toggleFeature(id)}
                        className="h-4 w-4 shrink-0 accent-[#F97316]"
                      />
                      <span>{t(`quote.feature.${id}`)}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <span className={labelCls}>{t('quote.budget')}</span>
                <div className="flex flex-wrap gap-1.5">
                  {BUDGET_IDS.map((id) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={form.budget === id}
                      onClick={() => set('budget', form.budget === id ? '' : id)}
                      className={chipCls(form.budget === id)}
                    >
                      {t(`quote.budget.${id}`)}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className={labelCls}>{t('quote.timeline')}</span>
                <div className="flex flex-wrap gap-1.5">
                  {TIMELINE_IDS.map((id) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={form.timeline === id}
                      onClick={() => set('timeline', form.timeline === id ? '' : id)}
                      className={chipCls(form.timeline === id)}
                    >
                      {t(`quote.timeline.${id}`)}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelCls} htmlFor="cq-notes">{t('quote.notes')}</label>
                <textarea
                  id="cq-notes"
                  className={`${inputCls} min-h-24 resize-y`}
                  value={form.notes}
                  placeholder={t('quote.notesPh')}
                  onChange={(e) => set('notes', e.target.value)}
                  maxLength={2000}
                />
              </div>
              <TurnstileWidget
                action="custom_quote"
                onToken={(token) => {
                  turnstileTokenRef.current = token;
                  setTurnstileReady(Boolean(token));
                }}
                resetRef={turnstileResetRef}
                theme={isDarkMode ? 'dark' : 'light'}
                className="flex justify-center"
              />
              {error && (
                <p role="alert" className="rounded-xl bg-red-500/10 px-3.5 py-2.5 text-xs font-black text-red-600 dark:text-red-400">
                  {error}
                </p>
              )}
            </div>
          )}
        </div>

        {(phase === 'form' || phase === 'sending') && (
          <div className="shrink-0 border-t border-black/10 px-5 py-4 dark:border-white/10">
            <SketchButton
              variant="accent"
              size="md"
              className="w-full"
              disabled={phase === 'sending' || (!isDemoRoute() && !turnstileReady)}
              onClick={submit}
            >
              <Send className="h-4 w-4 shrink-0" />
              <span>{phase === 'sending' ? t('quote.sending') : t('quote.submit')}</span>
            </SketchButton>
          </div>
        )}
      </AccessibleModal>
  );
};
