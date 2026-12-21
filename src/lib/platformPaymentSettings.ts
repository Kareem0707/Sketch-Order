// Sketch Order — platform payment/WhatsApp numbers (Stage 2 M2,
// 2026-12-21). Fetch hook ONLY (split from the store-contact
// context in ./storeContact for the Stage 2 bundle trim): platform
// surfaces (buy-store OrderModal, PlanUpgradeModal, FAQ, custom
// quote, order tracking, my-stores reminder) fetch founder numbers
// from GET /api/platform/payment-settings (server env source) via
// usePlatformPaymentSettings() and render loading/error states —
// never an invented fallback number. Founder numbers are NOT in
// the client bundle. Storefront/paradigm code must import
// ./storeContact instead, never this module.
import { useCallback, useEffect, useState } from 'react';
import { digitsOnly, whatsappDigitsOf } from './storeContact';

export interface PlatformPaymentSettings {
  configured: boolean;
  whatsappNumber: string;
  instapayNumber: string;
  vodafoneCashNumber: string;
}

export interface PlatformPaymentSettingsState {
  status: 'loading' | 'ready' | 'error';
  settings: PlatformPaymentSettings | null;
  /** Ready AND all three numbers present server-side. */
  configured: boolean;
  /** Fetch failed or server env unset — show error, never a number. */
  unavailable: boolean;
  retry: () => void;
}

let cachedSettings: PlatformPaymentSettings | null = null;
let inflight: Promise<PlatformPaymentSettings> | null = null;

async function fetchPlatformPaymentSettings(): Promise<PlatformPaymentSettings> {
  if (cachedSettings) return cachedSettings;
  if (!inflight) {
    inflight = (async () => {
      const res = await fetch('/api/platform/payment-settings', {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`payment-settings ${res.status}`);
      const data = (await res.json().catch(() => null)) as {
        configured?: unknown;
        whatsappNumber?: unknown;
        instapayNumber?: unknown;
        vodafoneCashNumber?: unknown;
      } | null;
      if (!data) throw new Error('payment-settings malformed');
      const settings: PlatformPaymentSettings = {
        whatsappNumber: digitsOnly(
          typeof data.whatsappNumber === 'string' ? data.whatsappNumber : '',
        ),
        instapayNumber: digitsOnly(
          typeof data.instapayNumber === 'string' ? data.instapayNumber : '',
        ),
        vodafoneCashNumber: digitsOnly(
          typeof data.vodafoneCashNumber === 'string'
            ? data.vodafoneCashNumber
            : '',
        ),
        configured: false,
      };
      settings.configured = Boolean(
        settings.whatsappNumber &&
          settings.instapayNumber &&
          settings.vodafoneCashNumber,
      );
      // Only cache a fully configured answer; an unconfigured one
      // (env not set yet) must be re-checkable without a reload.
      if (settings.configured) cachedSettings = settings;
      return settings;
    })().finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

export function usePlatformPaymentSettings(
  enabled = true,
): PlatformPaymentSettingsState {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    cachedSettings ? 'ready' : 'loading',
  );
  const [settings, setSettings] = useState<PlatformPaymentSettings | null>(
    cachedSettings,
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    if (!cachedSettings) setStatus('loading');
    fetchPlatformPaymentSettings()
      .then((s) => {
        if (cancelled) return;
        setSettings(s);
        setStatus('ready');
      })
      .catch(() => {
        if (cancelled) return;
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  const configured = Boolean(settings?.configured);
  return {
    status,
    settings,
    configured,
    unavailable: status === 'error' || (status === 'ready' && !configured),
    retry,
  };
}

/** wa.me link to the PLATFORM WhatsApp ('' until settings load). */
export function platformWhatsappHref(
  settings: PlatformPaymentSettings | null,
  text?: string,
): string {
  const digits = whatsappDigitsOf(settings?.whatsappNumber);
  if (!digits) return '';
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

