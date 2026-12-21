// Sketch Order — demo/merchant store-contact context (split out of
// platformPaymentSettings, Stage 2 bundle trim 2026-12-21).
//
// Storefront surfaces (paradigm templates) read useStoreContactNumbers():
//   - demo / cover / preview without merchant data -> synthetic
//     01000000000 display only; WhatsApp clicks are intercepted by
//     StoreContactProvider with the demo toast, never wa.me.
//   - real merchant store (TenantLiveStore / Studio with entered
//     data) -> the merchant's OWN WhatsApp + payment numbers,
//     threaded by the host through ParadigmProps.storeContact.
//
// This module is deliberately tiny and fetch-free: paradigm chunks
// import it on the store route, so the platform payment-settings
// fetch hook lives in ./platformPaymentSettings and is imported
// only by platform surfaces (OrderModal / FAQ / PlanUpgrade /
// CustomQuote / Tracking / MyStoreLifecycle) — a shopper's store
// bundle never carries it.
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

/** Synthetic demo display number (never dialled / never wa.me). */
export const DEMO_SYNTHETIC_NUMBER = '01000000000';
/** Demo WhatsApp intercept toast (exact Stage 2 M2 spec copy). */
export const DEMO_WHATSAPP_TOAST_AR =
  'هذه معاينة تجريبية — عند تفعيل متجرك سيتحول هذا الزر تلقائياً لرقم واتساب متجرك';
/** Href demo WhatsApp anchors carry; provider intercepts the click. */
export const DEMO_WHATSAPP_HREF = '#demo-whatsapp';

const PLACEHOLDER_NUMBERS = new Set([
  DEMO_SYNTHETIC_NUMBER,
  '01012345678',
  '01111111111',
]);

export const digitsOnly = (v: string | null | undefined): string =>
  (v ?? '').replace(/\D/g, '');

/** Egyptian local (01xxxxxxxxx) -> international digits for wa.me. */
export function whatsappDigitsOf(v: string | null | undefined): string {
  const d = digitsOnly(v);
  if (!d) return '';
  if (d.startsWith('00')) return d.slice(2);
  if (d.startsWith('0')) return `20${d.slice(1)}`;
  return d;
}

/** True for empty / known placeholder numbers (not merchant data). */
export function isPlaceholderNumber(v: string | null | undefined): boolean {
  const d = digitsOnly(v);
  return !d || PLACEHOLDER_NUMBERS.has(d) || PLACEHOLDER_NUMBERS.has(`0${d.slice(2)}`);
}

// ---------------------------------------------------------------------------
// Store contact context (paradigm storefronts: demo vs merchant)
// ---------------------------------------------------------------------------

export interface StoreContactInput {
  whatsappNumber?: string | null;
  instapayNumber?: string | null;
  vodafoneCashNumber?: string | null;
  /**
   * true = demo/preview surface (synthetic fallback + intercept).
   * false = real merchant store (own numbers only, empty stays
   * empty). Omitted = demo unless a real WhatsApp number is given.
   */
  demo?: boolean;
}

export interface StoreContactNumbers {
  isDemo: boolean;
  /** Display number (synthetic in demo). */
  whatsappNumber: string;
  /** International digits for wa.me ('' in demo / when unset). */
  whatsappDigits: string;
  instapayNumber: string;
  vodafoneCashNumber: string;
  /** Demo -> '#demo-whatsapp' (intercepted); merchant -> wa.me link. */
  whatsappHref: (text?: string) => string;
}

export function resolveStoreContact(
  input?: StoreContactInput | null,
): StoreContactNumbers {
  const waRaw = digitsOnly(input?.whatsappNumber);
  const ipRaw = digitsOnly(input?.instapayNumber);
  const vcRaw = digitsOnly(input?.vodafoneCashNumber);
  const waReal = waRaw && !isPlaceholderNumber(waRaw) ? waRaw : '';
  const ipReal = ipRaw && !isPlaceholderNumber(ipRaw) ? ipRaw : '';
  const vcReal = vcRaw && !isPlaceholderNumber(vcRaw) ? vcRaw : '';
  const isDemo = input?.demo ?? !waReal;
  const whatsappDigits = isDemo ? '' : whatsappDigitsOf(waReal);
  return {
    isDemo,
    whatsappNumber: waReal || (isDemo ? DEMO_SYNTHETIC_NUMBER : ''),
    whatsappDigits,
    instapayNumber: ipReal || (isDemo ? DEMO_SYNTHETIC_NUMBER : ''),
    vodafoneCashNumber: vcReal || (isDemo ? DEMO_SYNTHETIC_NUMBER : ''),
    whatsappHref: (text?: string) => {
      if (isDemo) return DEMO_WHATSAPP_HREF;
      if (!whatsappDigits) return '#';
      return `https://wa.me/${whatsappDigits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
    },
  };
}

const DEMO_CONTACT = resolveStoreContact();
const StoreContactContext = createContext<StoreContactNumbers>(DEMO_CONTACT);

export function useStoreContactNumbers(): StoreContactNumbers {
  return useContext(StoreContactContext);
}

/**
 * Provides store-contact numbers to a storefront subtree and, in
 * demo mode, intercepts WhatsApp anchor clicks (capture phase, so
 * paradigm anchors need no per-link handler) with the demo toast.
 * display:contents wrapper — layout/geometry untouched.
 */
export const StoreContactProvider: React.FC<{
  contact?: StoreContactInput | null;
  children: React.ReactNode;
}> = ({ contact, children }) => {
  const value = useMemo(
    () => resolveStoreContact(contact),
    // contact is a fresh object per host render; key on its fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      contact?.whatsappNumber,
      contact?.instapayNumber,
      contact?.vodafoneCashNumber,
      contact?.demo,
    ],
  );
  const [toastVisible, setToastVisible] = useState(false);
  const toastTimer = useRef<number | null>(null);

  const onClickCapture = useCallback(
    (e: React.MouseEvent) => {
      if (!value.isDemo) return;
      const anchor = (e.target as HTMLElement | null)?.closest?.('a');
      const href = anchor?.getAttribute('href') ?? '';
      if (href !== DEMO_WHATSAPP_HREF && !href.includes('wa.me/')) return;
      e.preventDefault();
      e.stopPropagation();
      setToastVisible(true);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToastVisible(false), 3500);
    },
    [value.isDemo],
  );

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  return (
    <StoreContactContext.Provider value={value}>
      <div style={{ display: 'contents' }} onClickCapture={onClickCapture}>
        {children}
      </div>
      {toastVisible ? (
        <div
          role="status"
          aria-live="polite"
          dir="rtl"
          data-demo-whatsapp-toast
          style={{
            position: 'fixed',
            insetInlineStart: '50%',
            transform: 'translateX(50%)',
            bottom: 'calc(env(safe-area-inset-bottom, 0px) + 88px)',
            zIndex: 220,
            maxWidth: 'min(92vw, 420px)',
            background: '#111827',
            color: '#fff',
            borderRadius: 14,
            padding: '12px 16px',
            fontSize: 13,
            fontWeight: 800,
            lineHeight: 1.6,
            textAlign: 'center',
            boxShadow: '0 16px 40px rgba(0,0,0,0.35)',
            pointerEvents: 'none',
          }}
        >
          {DEMO_WHATSAPP_TOAST_AR}
        </div>
      ) : null}
    </StoreContactContext.Provider>
  );
};
