import { SITE_HOST, extractStoreSlug, getStoreUrl } from '../config/siteUrl';
import React, { Suspense, useState, useEffect, useRef } from 'react';
import { isSpecialTemplate } from '../../config/template-tiers';
import '../platform.css';
import {
 X,
 Send,
 CheckCircle2,
 ShieldCheck,
 Zap,
 Upload,
 Copy,
 Check,
 ArrowRight,
 ArrowLeft,
 Sparkles,
 Phone,
 Store,
 AlertCircle,
 Mail,
 BadgePercent,
 Loader2,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import type { BlueprintFormData, CustomStoreConfig } from '../types';
import { playStampSlam, playClick, playCashSound } from '../utils/soundEffects';
import { safeImageUrl } from '../utils/safe-url';
import { useBodyScrollLock } from '../utils/bodyScrollLock';
import { useOverlayHistory } from '../hooks/useOverlayHistory';
import { formatCurrency, formatDateArLatin, formatNum } from '../utils/format-numbers';
import {
  getActiveGoogleClientId,
  initGoogleIdentity,
  renderGoogleOfficialButton,
  getStoredGoogleProfile,
  loadGoogleIdentityScript,
} from '../services/googleAuthService';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { usePlatformPaymentSettings } from '../lib/platformPaymentSettings';
import { fetchStoreSlugTaken } from '../lib/tenantStoreReads';
import { EGYPT_GOVERNORATES, normalizeGovernorate } from '../lib/governorates';
import {
  CLIENT_GOOGLE_CHANGE_EVENT,
  switchGoogleAccount,
} from './ClientGoogleSignIn';
import { hydrateUserState, rememberGoogleCredential } from '../lib/userSync';
import { generateOrderId } from '../lib/orderIds';
import {
  STUDIO_TEMPLATES,
  TEMPLATE_NICHES_MAP,
  buildInitialStoreConfig,
  templateDisplayName,
} from './studioData';
// Task A: custom-quote modal loads on first open only.
const CustomQuoteModal = React.lazy(() =>
  import('./CustomQuoteModal').then((m) => ({ default: m.CustomQuoteModal })),
);
import { TemplatePicker } from './checkout/TemplatePicker';
import {
  PHONE_HELPER_AR,
  normalizeEgyptianPhone,
  validateEgyptianPhone,
} from './checkout/egyptian-phone';
import {
  dataUrlToBase64,
  OrderSubmitError,
  postOrderSubmit,
  type CheckoutSubmitPayload,
} from './checkout/submit-order';
import {
  RECEIPT_TARGET_BYTES,
  compressReceiptImage,
  isImageFile,
} from '../utils/compress-receipt';
import { InstaPayLogo, VodafoneCashLogo } from './PaymentMethodLogos';
import { SketchSelect } from './ui/SketchSelect';
import { generateStoreSlug, MAX_SLUG_LENGTH } from '../utils/auto-slugify';
import {
  awaitBrandPreviewUrls,
  getBrandPreviewSnapshot,
  isBrandPreviewActive,
  missingBrandPreviewImageCount,
} from '../context/GlobalBrandPreviewContext';
import { applyBrandPreviewToConfig } from '../utils/mergeBrandPreview';
import {
  configNeedsMediaBridge,
  replaceBlobUrlsInConfig,
} from '../lib/brandPreviewUpload';
import { normalizeStoreConfigContract } from '../../config/store-config-contract';
import logoImg from '../assets/sketch-order-logo.png';
import mascotImg from '../assets/sketch-mascot.png';
import { useLanguage, type TFunction } from '../i18n';
import {
  LEGACY_TO_PRICING_ID,
  applyPromo,
  defaultPlan,
  retryPricingFromCloud,
  usePricingState,
  validatePromoCode,
  type PublishedPlan,
  type PricingPlanId,
} from '../lib/pricingPlans';
import { safeLocalSet, safeJsonParse } from '../lib/safe';
import { TurnstileWidget } from './security/TurnstileWidget';
import {
  TURNSTILE_WAIT_AR,
  turnstileLocalBlock,
} from '../utils/turnstile-loader';

const GoogleGIcon = () => (
  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.26v3.15C3.25 21.36 7.34 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.26C.46 8.16 0 9.94 0 12s.46 3.84 1.26 5.42l4.02-3.15z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.25 2.64 1.26 6.58l4.02 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
    />
  </svg>
);

// Module 3: partner share links land on / or /templates with
// ?promo=CODE. Capture it into sessionStorage (survives in-tab
// navigation to checkout), autofill the promo field on open, and
// auto-validate through the existing validatePromoCode path when the
// buyer reaches step 3 (slug/email/plan settled by then). The stored
// code is cleared once it applies successfully.
const PROMO_LINK_STORAGE_KEY = 'sketch_promo_code';

const normalizePromoLinkCode = (raw: string | null | undefined): string => {
  const code = (raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
  return /^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(code) ? code : '';
};

const capturePromoFromUrl = (): string => {
  try {
    const { pathname, search, hash } = window.location;
    const path = pathname.replace(/\/+$/, '') || '/';
    const onShareLanding =
      path === '/' || path === '/templates' || /^#\/?templates\b/.test(hash);
    if (onShareLanding) {
      const fromUrl = normalizePromoLinkCode(
        new URLSearchParams(search).get('promo'),
      );
      if (fromUrl) {
        try {
          sessionStorage.setItem(PROMO_LINK_STORAGE_KEY, fromUrl);
        } catch {}
        return fromUrl;
      }
    }
    return normalizePromoLinkCode(sessionStorage.getItem(PROMO_LINK_STORAGE_KEY));
  } catch {
    return '';
  }
};

// Runs when this lazy chunk first loads (first checkout open): if the
// share-link param is still in the URL it is persisted immediately.
capturePromoFromUrl();

interface OrderModalProps {
 isOpen: boolean;
 onClose: () => void;
 preselectedFeatures?: string[];
 initialStoreConfig?: CustomStoreConfig | null;
 initialPlan?: 'standard' | 'pro' | 'custom';
}

// Checkout M2 (2026-12-13): plan prices come ONLY from the pricing
// store (usePricingState + defaultPlan in lib/pricingPlans — the same
// source the pricing section renders). Nothing is hardcoded here:
// a published admin price wins, otherwise the store default applies,
// so checkout always charges exactly what the pricing section shows.
const getPlanInfo = (
 t: TFunction,
 published?: Partial<Record<PricingPlanId, PublishedPlan>>,
 lang = 'ar',
) => {
 const copy = {
   standard: {
     name: t('order.001'),
     badge: t('order.003'),
     features: [t('order.004'), t('order.005'), t('order.006'), t('order.007')],
   },
   pro: {
     name: t('order.008'),
     badge: t('order.010'),
     features: [t('order.011'), t('order.012'), t('order.013'), t('order.014')],
   },
   custom: {
     name: t('order.015'),
     badge: t('order.017'),
     features: [t('order.018'), t('order.019'), t('order.020'), t('order.021')],
   },
 };
 type PlanInfo = {
   name: string;
   price: number | 'custom';
   priceDisplay: string;
   badge: string;
   features: string[];
 };
 const merged = {} as Record<'standard' | 'pro' | 'custom', PlanInfo>;
 (Object.keys(copy) as ('standard' | 'pro' | 'custom')[]).forEach((key) => {
   const plan = published?.[LEGACY_TO_PRICING_ID[key]] ?? defaultPlan(LEGACY_TO_PRICING_ID[key]);
   const price: number | 'custom' =
     plan.isCustomPrice || plan.currentPriceEgp === null ? 'custom' : plan.currentPriceEgp;
   merged[key] = {
     ...copy[key],
     name: lang === 'ar' && plan.nameAr ? plan.nameAr : copy[key].name,
     price,
     priceDisplay:
       typeof price === 'number'
         ? formatCurrency(price, lang === 'en' ? 'en' : 'ar')
         : lang === 'ar' && plan.customPriceLabelAr
           ? plan.customPriceLabelAr
           : t('order.016'),
   };
 });
 return merged;
};

// M2: platform payment/WhatsApp numbers come from the server
// (GET /api/platform/payment-settings, env source) — never hardcoded
// in the bundle. InstaPay + Vodafone Cash are the ONLY methods.
const INSTAPAY_LINK = 'https://www.instapay.eg/';
// Receipt: the picked image is compressed in-browser (max 1200px,
// WebP/JPEG q0.78, target <180KB — utils/compress-receipt) and sent
// base64 inside the POST /api/orders/submit payload. The original
// pick may be a multi-MB phone screenshot; 15MB is the sanity cap.
const RECEIPT_MAX_BYTES = 15 * 1024 * 1024;
// Server cap is 3,000,000 base64 chars (~2.2MB binary); a receipt that
// still exceeds it after compression (undecodable HEIC kept raw) is
// rejected on pick instead of failing the whole submit with a 400.
const RECEIPT_PAYLOAD_MAX_BYTES = 2_100_000;
// Slugs that would collide with platform routes/names if a store took
// them (the server only checks uniqueness, so checkout blocks these).
const RESERVED_SLUGS = new Set([
  'admin', 'secret-admin', 'studio', 'templates', 'template', 'store',
  'stores', 'api', 'www', 'sketchorder', 'sketch-order', 'support',
  'track', 'privacy', 'login', 'dashboard', 'portal', 'my-sites',
  'mysites', 'checkout', 'order', 'orders', 'home', 'index',
]);

// ---------------------------------------------------------------------
// Checkout M1 (2026-12-13) — explicit-only prefill.
// ownerPhone / storeName / slug start EMPTY. They are prefilled only
// when checkout is launched explicitly from the Studio (an
// initialStoreConfig is handed in) AND the value is one the client
// actually typed there: the Studio draft defaults (dummy phone
// 01012345678, storeName = template display name, slug = template
// id) are template placeholders, not client data, so they are
// stripped back to '' instead of leaking into a real order.
// ---------------------------------------------------------------------
const explicitStudioStoreName = (cfg: CustomStoreConfig): string => {
  const name = cfg.storeName?.trim() ?? '';
  if (!name) return '';
  const meta = STUDIO_TEMPLATES.find((tpl) => tpl.id === cfg.templateId);
  if (meta && (name === templateDisplayName(meta.nameEn) || name === meta.name)) return '';
  return name;
};

const explicitStudioPhone = (cfg: CustomStoreConfig): string => {
  const result = validateEgyptianPhone(cfg.whatsappNumber ?? '');
  return result.ok ? result.normalized : '';
};

const explicitStudioSlug = (cfg: CustomStoreConfig): string => {
  if (!cfg.customDomain) return '';
  // customDomain is a full working link (<SITE_URL>/store/<sub>,
  // or the legacy hash form) or a legacy "<sub>.sketchorder.store"
  // value — extract the subdomain either way.
  const slug = extractStoreSlug(cfg.customDomain);
  if (!slug || slug === cfg.templateId || slug === 'mybrand') return '';
  return slug.replace(/[^a-z0-9-]/g, '');
};

export const OrderModal: React.FC<OrderModalProps> = ({
 isOpen,
 onClose,
 preselectedFeatures = [],
 initialStoreConfig = null,
 initialPlan = 'pro',
}) => {
  const { t, lang } = useLanguage();
  const pricingState = usePricingState();
  const platformPayment = usePlatformPaymentSettings(isOpen);
  const INSTAPAY_NUMBER = platformPayment.settings?.instapayNumber ?? '';
  const VODAFONE_CASH_NUMBER = platformPayment.settings?.vodafoneCashNumber ?? '';
  const ADMIN_WHATSAPP_NUMBER = platformPayment.settings?.whatsappNumber ?? '';

 // Wizard Step state: 1, 2, or 3
 const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);

 // Check stored Google account
 const storedGoogle = (() => {
   try {
     const raw = localStorage.getItem('sketch_customer_google_account');
     return raw ? safeJsonParse<{ email: string; name: string; picture?: string } | null>(raw, null, (v): v is { email: string; name: string; picture?: string } => Boolean(v) && typeof v === 'object' && typeof (v as {email?:unknown}).email === 'string' && typeof (v as {name?:unknown}).name === 'string') : null;
   } catch {
     return null;
   }
 })();

 // Business field: one short word per option (the user asked for no long
 // phrases). The niche of a Studio draft maps onto the same words; anything
 // without a matching word falls back to 'أخرى' so the client types it.
 // Values are stable i18n KEYS, never translated strings: storing the
 // translated label broke the select + the 'other' check the moment the
 // platform language changed mid-checkout, and stamped a language-
 // dependent storeType/governorate into the order.
 const NICHE_TO_FIELD: Record<string, string> = {
 sneakers: 'order.022',
 streetwear: 'order.023',
 fashion: 'order.023',
 modest: 'order.023',
 shoes: 'order.023',
 coffee: 'order.024',
 food: 'order.024',
 tech: 'order.025',
 electronics: 'order.025',
 furniture: 'order.026',
 decor: 'order.026',
 beauty: 'order.027',
 watches: 'order.028',
 kids: 'order.029',
 perfume: 'order.028',
 bakery: 'order.024',
 skincare: 'order.027',
 skate: 'order.022',
 bikes: 'order.022',
 tea: 'order.024',
 denim: 'order.023',
 handmade: 'order.030',
 pets: 'order.030',
 };
 const [customStoreType, setCustomStoreType] = useState('');

 // M1: storeName / whatsapp / notes ALWAYS init '' (never the Studio
 // draft defaults). Explicit Studio-launch values are applied by the
 // open-reset effect below; template + slug are structured fields of
 // their own (selectedTemplateId / desiredSubdomain), never notes.
 const [formData, setFormData] = useState<BlueprintFormData>({
 fullName: storedGoogle?.name || '',
 customerEmail: storedGoogle?.email || '',
 isGoogleVerified: !!storedGoogle,
 googleProfile: storedGoogle || undefined,
 storeName: '',
 storeType: 'order.023',
 whatsapp: '',
 governorate: 'القاهرة',
 paymentMethod: t('order.032'),
 // The custom plan never enters checkout — it opens CustomQuoteModal.
 selectedPlan: initialPlan === 'custom' ? 'pro' : initialPlan,
 notes: '',
 selectedFeatures: preselectedFeatures,
 customStoreConfig: undefined,
 });
 const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
 const [customQuoteOpen, setCustomQuoteOpen] = useState<boolean>(false);
 const [customQuoteMounted, setCustomQuoteMounted] = useState<boolean>(false);
 useEffect(() => { if (customQuoteOpen) setCustomQuoteMounted(true); }, [customQuoteOpen]);
 const [quoteFromInitialPlan, setQuoteFromInitialPlan] = useState<boolean>(false);

 // Effective field value: the one word, or the typed text when 'أخرى' is
 // picked. This is what flows into the order (WhatsApp message) exactly
 // as the old long value did.
 const effectiveStoreType =
 formData.storeType === 'order.030'
   ? customStoreType.trim() || t('order.030')
   : t(formData.storeType);

 // Google Sign-In state & Modal
 const [isGoogleModalOpen, setIsGoogleModalOpen] = useState<boolean>(false);
 const [googleEmailInput, setGoogleEmailInput] = useState<string>(storedGoogle?.email || '');
 const [googleNameInput, setGoogleNameInput] = useState<string>(storedGoogle?.name || '');
 const [googleManualError, setGoogleManualError] = useState<string>('');
 // «تبديل الحساب» loading/error (full-page Google chooser redirect).
 const [switchingGoogleAccount, setSwitchingGoogleAccount] = useState<boolean>(false);
 const [switchGoogleError, setSwitchGoogleError] = useState<string | null>(null);

 const handleGoogleSignInConfirm = (
   email: string,
   name: string,
   picture?: string,
   credential?: string,
 ) => {
   // SECURITY: only a real Google credential (official GIS button)
   // may mark the buyer verified / write the stored Google account.
   // The manual email+name form is an UNVERIFIED fill — the old code
   // let anyone type any email (or a sample account) and be stamped
   // "Google verified", binding the order to someone else's identity.
   if (!credential) {
     const emailNorm = email.trim().toLowerCase();
     if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNorm)) {
       setGoogleManualError(
         lang === 'ar' ? 'اكتب بريد إلكتروني صحيح.' : 'Enter a valid email address.',
       );
       return;
     }
     playClick();
     setGoogleManualError('');
     setFormData((prev) => ({
       ...prev,
       customerEmail: emailNorm,
       fullName: prev.fullName.trim() ? prev.fullName : name.trim(),
       isGoogleVerified: false,
       googleProfile: undefined,
     }));
     setIsGoogleModalOpen(false);
     if (stepErrors.customerEmail) {
       setStepErrors((prev) => ({ ...prev, customerEmail: '' }));
     }
     return;
   }
   playCashSound();
   const profile = {
     name: name.trim() || t('order.033'),
     email: email.trim().toLowerCase(),
     picture:
       picture ||
       `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name || email)}&backgroundColor=d9722b`,
   };
   // FIX1: same identity contract as the navbar — remember the new
   // credential first, store the profile, dispatch the change so an
   // account switch wipes the previous account's local state, then
   // overwrite مواقعي/track/dashboard from /api/user/sync.
   if (credential) rememberGoogleCredential(credential);
   try {
     safeLocalSet('sketch_customer_google_account', JSON.stringify(profile));
     safeLocalSet('sketch_client_email', profile.email);
   } catch {}
   window.dispatchEvent(
     new CustomEvent(CLIENT_GOOGLE_CHANGE_EVENT, { detail: profile }),
   );
   if (credential) void hydrateUserState(true);
   setFormData((prev) => ({
     ...prev,
     customerEmail: profile.email,
     fullName: prev.fullName.trim() ? prev.fullName : profile.name,
     isGoogleVerified: true,
     googleProfile: profile,
   }));
   setIsGoogleModalOpen(false);
   if (stepErrors.customerEmail) {
     setStepErrors((prev) => ({ ...prev, customerEmail: '' }));
   }
 };

 // Refresh the stored Google profile whenever the modal OPENS: the client
 // may have signed in via the navbar after this component first mounted,
 // and the form's useState initializer only ran once (stale profile bug).
 useEffect(() => {
   if (!isOpen) return;
   const p = getStoredGoogleProfile();
   if (p) {
     setFormData((prev) => ({
       ...prev,
       customerEmail: prev.customerEmail || p.email,
       fullName: prev.fullName || p.name,
       isGoogleVerified: true,
       googleProfile: p,
     }));
     setGoogleEmailInput(p.email);
     setGoogleNameInput(p.name);
   }
 }, [isOpen]);

 useEffect(() => {
   const activeId = getActiveGoogleClientId();
   if (!activeId) return;

   let cancelled = false;
   // Lazy GSI (Task C): order modal is a platform surface; load the
   // script on demand instead of eagerly in index.html.
   void loadGoogleIdentityScript().then(() => {
     if (cancelled) return;
     initGoogleIdentity((profile, credential) => {
       handleGoogleSignInConfirm(profile.email, profile.name, profile.picture, credential);
     }, activeId);

     const modalBtnSlot = document.getElementById('google-official-btn-slot');
     if (modalBtnSlot) {
       modalBtnSlot.innerHTML = '';
       renderGoogleOfficialButton(modalBtnSlot, {
         theme: 'outline',
         size: 'large',
         text: 'signin_with',
         // Fit the card on narrow phones: Google's iframe is fixed
         // width, so cap it at the slot's real width (280 max).
         width: Math.max(200, Math.min(280, modalBtnSlot.clientWidth || 280)),
         locale: lang,
       });
     }
   });

   return () => {
     cancelled = true;
   };
 }, [isGoogleModalOpen, currentStep, lang]);

 // «تبديل الحساب»: wipe + full-page redirect to Google's real
 // account chooser (prompt=select_account). The form's verified
 // identity clears immediately; the return hash restores the page
 // route after the new account is chosen (reopen the order then —
 // the new profile prefills it).
 const handleGoogleSwitchAccount = () => {
   if (switchingGoogleAccount) return;
   playClick();
   setSwitchingGoogleAccount(true);
   setSwitchGoogleError(null);
   void switchGoogleAccount().then((result) => {
     if (result.ok) return; // navigating to Google's chooser
     setSwitchingGoogleAccount(false);
     setFormData((prev) => ({
       ...prev,
       customerEmail: '',
       isGoogleVerified: false,
       googleProfile: undefined,
     }));
     setSwitchGoogleError(result.messageAr ?? null);
   });
 };

 const [isSubmitted, setIsSubmitted] = useState<boolean>(false);
 const [stampDate, setStampDate] = useState<string>('');
 const [receiptBase64, setReceiptBase64] = useState<string | null>(null);
 const [receiptFile, setReceiptFile] = useState<File | null>(null);
 const [receiptFileName, setReceiptFileName] = useState<string>('');
 const [receiptError, setReceiptError] = useState<string>('');
 const [receiptCompressed, setReceiptCompressed] = useState<boolean>(false);
 const [receiptCompressing, setReceiptCompressing] = useState<boolean>(false);
 // M3 submit stages: set immediately on submit (line 1 =
 // compressing), then sending -> notifying. 'error' keeps the exact
 // reason in submitError; success only after the API confirms
 // { ok: true, savedToCloud: true } — never a local fallback.
 const [submitStage, setSubmitStage] = useState<
   'idle' | 'compressing' | 'sending' | 'notifying' | 'error'
 >('idle');
 const [submitError, setSubmitError] = useState<string>('');
 // Raw server detail behind the «تفاصيل إضافية عن الخطأ»
 // collapsible in the red error card (never shown expanded by default).
 const [submitErrorDetail, setSubmitErrorDetail] = useState<string>('');
 const [notifyWarning, setNotifyWarning] = useState<string>('');
 const [authoritativeAmount, setAuthoritativeAmount] = useState<number | null>(null);
 const orderIdRef = useRef<string>('');
 // Stage 1 Turnstile (order_submit), mounted on step 3, fail-closed.
 const turnstileTokenRef = useRef<string | null>(null);
 const turnstileResetRef = useRef<(() => void) | null>(null);
 const [turnstileReady, setTurnstileReady] = useState(false);
 // Stage 1 Turnstile (brand_preview_upload): fresh token per
 // brand-image mint chunk at submit, distinct from order_submit.
 const brandTurnstileTokenRef = useRef<string | null>(null);
 const brandTurnstileResetRef = useRef<(() => void) | null>(null);
 const [brandTurnstileReady, setBrandTurnstileReady] = useState(false);
 const usedBrandTokenRef = useRef<string | null>(null);
 const nextBrandUploadToken = async (): Promise<string | null> => {
   const current = brandTurnstileTokenRef.current;
   if (current && current !== usedBrandTokenRef.current) {
     usedBrandTokenRef.current = current;
     return current;
   }
   brandTurnstileResetRef.current?.();
   const deadline = Date.now() + 10000;
   while (Date.now() < deadline) {
     const token = brandTurnstileTokenRef.current;
     if (token && token !== usedBrandTokenRef.current) {
       usedBrandTokenRef.current = token;
       return token;
     }
     // eslint-disable-next-line no-await-in-loop
     await new Promise((resolve) => window.setTimeout(resolve, 200));
   }
   return null;
 };
 const [phoneTouched, setPhoneTouched] = useState<boolean>(false);
 const [desiredSubdomain, setDesiredSubdomain] = useState<string>('');
 const [slugInputNote, setSlugInputNote] = useState<string>('');
 // Module 5 auto-slug: the link auto-populates from the brand name
 // (generateStoreSlug) until the client edits it by hand. Clearing
 // the field (or tapping «توليد تلقائي من الاسم») resets to auto.
 const [slugManual, setSlugManual] = useState<boolean>(false);
 const [generatedOrderId, setGeneratedOrderId] = useState<string>('');
 const [copiedField, setCopiedField] = useState<'instapay' | 'vodafone_cash' | null>(null);
 const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'instapay' | 'vodafone_cash'>('instapay');
 const [stepErrors, setStepErrors] = useState<{ [key: string]: string }>({});
 // Admin OS M8 promo code (step 3). Applied promo discounts the real
 // order total and is recorded on the saved order; used_count is
 // incremented server-side inside /api/orders/submit, atomically
 // bound to the saved order (never in demo checkout, which is a
 // different component and never touches promo codes).
 // Module 4: required terms acceptance — submit stays disabled
 // until ticked, and the server rejects termsAccepted !== true.
 const [termsAccepted, setTermsAccepted] = useState<boolean>(false);
 const [promoInput, setPromoInput] = useState('');
 const [appliedPromo, setAppliedPromo] = useState<{
   code: string;
   discountPct: number;
   // Referral coupon ({SLUG}SK): referrer credited on approval;
   // never counted as an admin-promo redemption.
   kind?: 'promo' | 'referral';
   referrerSlug?: string;
   referrerStoreName?: string;
   // Snapshot the code was validated against. Editing the slug, the
   // email or the plan afterwards invalidates it (see effect below):
   // a referral code validated for one slug must not ride along when
   // the buyer renames the store to the referrer's own slug.
   validatedSlug: string;
   validatedEmail: string;
   validatedPlan: string;
 } | null>(null);
 const [promoError, setPromoError] = useState('');
 const [promoChecking, setPromoChecking] = useState(false);
 const promoSeqRef = useRef(0);
 // Module 3: share-link code awaiting one auto-validation at step 3.
 const pendingAutoPromoRef = useRef('');
 const promoApplyRef = useRef<((code?: string) => Promise<void>) | null>(null);
 const receiptSeqRef = useRef(0);
 // Real slug availability (the old badge claimed "available" for every
 // slug with no check behind it). 'free' = no live store uses it;
 // final reservation is still the server's slug_taken check at submit
 // (pending orders are not anon-readable).
 const [slugCheck, setSlugCheck] = useState<{
   slug: string;
   status: 'checking' | 'free' | 'taken' | 'unknown';
 }>({ slug: '', status: 'unknown' });

 // Launch props are read through a ref so the open-reset below runs
 // exactly when the modal opens (not whenever App re-renders with a
 // new config object identity while the client is typing).
 const launchRef = useRef({ initialStoreConfig, initialPlan, preselectedFeatures });
 useEffect(() => {
   launchRef.current = { initialStoreConfig, initialPlan, preselectedFeatures };
 });

 // M1/M2 open-reset: every open starts clean at step 1 with
 // storeName / ownerPhone / slug / notes empty and NO template
 // selected — unless checkout was launched explicitly from the
 // Studio, in which case only the values the client actually typed
 // there prefill (template defaults are stripped by the explicit*
 // helpers above) and that template arrives selected. A custom
 // initial plan opens the quote modal instead of checkout.
 useEffect(() => {
   if (!isOpen) return;
   const {
     initialStoreConfig: cfg,
     initialPlan: plan,
     preselectedFeatures: feats,
   } = launchRef.current;
   setCurrentStep(1);
   setIsSubmitted(false);
   setStepErrors({});
   setSubmitStage('idle');
   setSubmitError('');
   setSubmitErrorDetail('');
   setNotifyWarning('');
   setGeneratedOrderId('');
   orderIdRef.current = '';
   setReceiptBase64(null);
   setReceiptFile(null);
   setReceiptFileName('');
   setReceiptError('');
   setReceiptCompressed(false);
   setTermsAccepted(false);
   // Module 3: autofill a partner share-link code (?promo=CODE,
   // persisted in sessionStorage); validated at step 3 below.
   const promoLinkCode = capturePromoFromUrl();
   pendingAutoPromoRef.current = promoLinkCode;
   setPromoInput(promoLinkCode);
   setAppliedPromo(null);
   setPromoError('');
   setPromoChecking(false);
   promoSeqRef.current += 1;
   receiptSeqRef.current += 1;
   setReceiptCompressing(false);
   setSelectedPaymentMethod('instapay');
   setCopiedField(null);
   setCustomStoreType('');
   setSlugCheck({ slug: '', status: 'unknown' });
   setIsGoogleModalOpen(false);
   setSelectedTemplateId(cfg ? cfg.templateId : null);
   const studioSlug = cfg ? explicitStudioSlug(cfg) : '';
   setSlugManual(Boolean(studioSlug));
   // Brand-preview carry-over: prefill name/slug/whatsapp from the
   // merchant's «جرّب بيانات متجرك» data when Studio gave nothing.
   // Paused rule: paused carries NOWHERE — no prefill here and no
   // config merge at submit, so a paused profile never partially
   // carries into an order. (Name/phone the merchant sees/edits in
   // the form are their form input, not silent carry-over.)
   const bp = getBrandPreviewSnapshot();
   const bpName = isBrandPreviewActive(bp) ? (bp.data.storeName?.trim() ?? '') : '';
   const bpPhoneRaw = isBrandPreviewActive(bp) ? (bp.data.whatsappPhone?.trim() ?? '') : '';
   const bpPhoneCheck = validateEgyptianPhone(bpPhoneRaw);
   const bpPhone = bpPhoneCheck.ok ? bpPhoneCheck.normalized : '';
   setDesiredSubdomain(
     studioSlug || generateStoreSlug((cfg ? explicitStudioStoreName(cfg) : '') || bpName),
   );
   setQuoteFromInitialPlan(plan === 'custom');
   setCustomQuoteOpen(plan === 'custom');
   setFormData((prev) => ({
     ...prev,
     storeName: (cfg ? explicitStudioStoreName(cfg) : '') || bpName,
     whatsapp: (cfg ? explicitStudioPhone(cfg) : '') || bpPhone,
     notes: '',
     storeType: cfg
       ? NICHE_TO_FIELD[cfg.niche] || 'order.030'
       : 'order.023',
     governorate: (EGYPT_GOVERNORATES as readonly string[]).includes(
       normalizeGovernorate(cfg?.governorate ?? ''),
     )
       ? normalizeGovernorate(cfg?.governorate ?? '')
       : 'القاهرة',
     selectedPlan: plan === 'custom' ? 'pro' : plan,
     selectedFeatures: feats,
     customStoreConfig: cfg || undefined,
   }));
   // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [isOpen]);

 const cleanSubdomain = desiredSubdomain.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
 // Brand-image upload mint may run at submit when brand preview is
 // active or the Studio config carries blob: images.
 const brandUploadMayBeNeeded =
   isBrandPreviewActive(getBrandPreviewSnapshot()) ||
   configNeedsMediaBridge(formData.customStoreConfig);

 // Promo/referral revalidation on edit: any change to the slug, email
 // or plan after a code was applied clears it (the code stays in the
 // input for one-tap re-apply against the new data).
 useEffect(() => {
   if (!appliedPromo) return;
   const email = (formData.customerEmail ?? '').trim().toLowerCase();
   if (
     appliedPromo.validatedSlug !== cleanSubdomain ||
     appliedPromo.validatedEmail !== email ||
     appliedPromo.validatedPlan !== formData.selectedPlan
   ) {
     setAppliedPromo(null);
     setPromoError(
       lang === 'ar'
         ? 'اتغيّرت بيانات الطلب بعد تطبيق الكود — طبّقه تاني عشان نتأكد إنه لسه صالح.'
         : 'Order details changed after the code was applied — apply it again to re-check it.',
     );
   }
 }, [appliedPromo, cleanSubdomain, formData.customerEmail, formData.selectedPlan, lang]);

 // Slug availability: debounced live-store lookup + local records.
 useEffect(() => {
   if (!isOpen || !cleanSubdomain || cleanSubdomain.length < 3 || RESERVED_SLUGS.has(cleanSubdomain)) {
     return;
   }
   let cancelled = false;
   setSlugCheck({ slug: cleanSubdomain, status: 'checking' });
   const timer = setTimeout(() => {
     void (async () => {
       // Local records first (offline / pre-cloud stores + orders).
       try {
         const localStores = safeJsonParse(localStorage.getItem('sketch_tenant_stores') || '{}');
         const localOrders = safeJsonParse(localStorage.getItem('sketch_order_client_requests') || '[]');
         // FLOW-7: rejected/cancelled/archived local orders and
         // suspended/archived stores do not hold the slug.
         const localStore = (localStores as Record<string, { status?: string }> | null)?.[cleanSubdomain];
         const storeHolds = Boolean(
           localStore && ['active', 'pending'].includes(String(localStore.status ?? 'active')),
         );
         const orderHolds =
           Array.isArray(localOrders) &&
           localOrders.some(
             (o) =>
               o?.subdomain === cleanSubdomain &&
               !['rejected', 'cancelled', 'canceled', 'archived'].includes(
                 String(o?.status ?? '').toLowerCase(),
               ),
           );
         if (storeHolds || orderHolds) {
           if (!cancelled) setSlugCheck({ slug: cleanSubdomain, status: 'taken' });
           return;
         }
       } catch {}
       if (!isSupabaseConfigured || !supabase) {
         if (!cancelled) setSlugCheck({ slug: cleanSubdomain, status: 'unknown' });
         return;
       }
       // DB-01: no base-table SELECT — slug status via RPC helper.
       const holds = await fetchStoreSlugTaken(cleanSubdomain);
       if (cancelled) return;
       setSlugCheck({
         slug: cleanSubdomain,
         status: holds === null ? 'unknown' : holds ? 'taken' : 'free',
       });
     })();
   }, 450);
   return () => {
     cancelled = true;
     clearTimeout(timer);
   };
 }, [isOpen, cleanSubdomain]);

 // Module 3: auto-validate the share-link code once, when the buyer
 // reaches step 3 (promo field) with slug/email/plan settled. Runs
 // through handleApplyPromo -> validatePromoCode, the existing path;
 // on failure the code stays in the input with the usual error copy.
 useEffect(() => {
   if (!isOpen || currentStep !== 3) return;
   const code = pendingAutoPromoRef.current;
   if (!code || appliedPromo || promoChecking) return;
   pendingAutoPromoRef.current = '';
   void promoApplyRef.current?.(code);
 }, [isOpen, currentStep, appliedPromo, promoChecking]);

 // Lock scrolling only while the modal is actually open. The component
 // stays mounted (it returns null when closed), so locking
 // unconditionally would lock the whole page from the moment it loads.
 useBodyScrollLock(isOpen);
 useOverlayHistory(isOpen, onClose);
 useOverlayHistory(isGoogleModalOpen, () => setIsGoogleModalOpen(false));

 // Scroll the modal overlay back to the top whenever it opens or the step
 // changes, so the header and the step indicator are always reachable.
 // The overlay is the only scroller (the panel has no max-height of its
 // own): on iOS Safari a second inner scroller inside a fixed overlay
 // swallows the touch and the modal cannot be scrolled down at all.
 const overlayRef = useRef<HTMLDivElement>(null);
 useEffect(() => {
 overlayRef.current?.scrollTo({ top: 0 });
 }, [isOpen, currentStep, isSubmitted]);

 // CRITICAL (2026-12-23 crash, React #300): this effect MUST stay
 // above the `if (!isOpen) return null` early return. It previously
 // sat below it, so the hook count changed between open and closed
 // renders and closing the buy modal threw "Rendered fewer hooks
 // than expected" into AppErrorBoundary («حصلت مشكلة في تحميل
 // الصفحة») on / and /?tab=referral. Every hook in this component
 // belongs above the early return — no exceptions.
 // Escape closes like the × (never mid-submit, never while a
 // nested modal — Google sign-in / custom quote — owns the
 // Escape). Backdrop click is wired on the overlay below.
 useEffect(() => {
   if (!isOpen) return;
   const onKeyDown = (e: KeyboardEvent) => {
     if (e.key !== 'Escape') return;
     if (customQuoteOpen || isGoogleModalOpen) return;
     if (
       submitStage === 'compressing' ||
       submitStage === 'sending' ||
       submitStage === 'notifying'
     ) {
       return;
     }
     onClose();
   };
   document.addEventListener('keydown', onKeyDown);
   return () => document.removeEventListener('keydown', onKeyDown);
 }, [isOpen, customQuoteOpen, isGoogleModalOpen, submitStage, onClose]);

 const specialSelected = isSpecialTemplate(selectedTemplateId);
 useEffect(() => {
   // Special templates are Pro-category only (Kareem 2026-12-18):
   // selecting one locks the plan to Pro; switching back to a
   // flexible template leaves the plan for the buyer to change.
   if (specialSelected) {
     setFormData((prev) => (prev.selectedPlan === 'pro' ? prev : { ...prev, selectedPlan: 'pro' }));
   }
 }, [specialSelected]);

 if (!isOpen) return null;

 const currentPlan = getPlanInfo(t, pricingState.plans, lang)[formData.selectedPlan];
 const promoTotals =
   appliedPromo && typeof currentPlan.price === 'number'
     ? applyPromo(currentPlan.price, appliedPromo.discountPct)
     : null;
 const totalPriceDisplay = pricingState.status !== 'ready' ? '—' : promoTotals
   ? formatCurrency(promoTotals.totalEgp, lang === 'en' ? 'en' : 'ar')
   : currentPlan.priceDisplay;
 const handleApplyPromo = async (codeOverride?: string) => {
   if (typeof currentPlan.price !== 'number') {
     setPromoError(t('promo.customPlan'));
     return;
   }
   const seq = ++promoSeqRef.current;
   const snapshot = {
     slug: cleanSubdomain,
     email: (formData.customerEmail ?? '').trim().toLowerCase(),
     plan: formData.selectedPlan,
   };
   setPromoChecking(true);
   setPromoError('');
   const result = await validatePromoCode(codeOverride ?? promoInput, {
     slug: snapshot.slug,
     email: snapshot.email,
   });
   // A newer apply (or a modal reopen) superseded this verdict.
   if (seq !== promoSeqRef.current) return;
   setPromoChecking(false);
   if (result.status === 'ok' && result.discountPct !== null) {
     setAppliedPromo({
       code: result.code,
       discountPct: result.discountPct,
       kind: result.kind ?? 'promo',
       referrerSlug: result.referrerSlug,
       referrerStoreName: result.referrerStoreName,
       validatedSlug: snapshot.slug,
       validatedEmail: snapshot.email,
       validatedPlan: snapshot.plan,
     });
     // Module 3: share-link code consumed — don't autofill it again.
     try {
       if (sessionStorage.getItem(PROMO_LINK_STORAGE_KEY) === result.code) {
         sessionStorage.removeItem(PROMO_LINK_STORAGE_KEY);
       }
     } catch {}
     playCashSound();
     return;
   }
   setAppliedPromo(null);
   setPromoError(
     result.referralReason === 'self_referral'
       ? lang === 'ar'
         ? 'ما ينفعش تستخدم كود إحالة متجرك على طلبك نفسه.'
         : "You can't use your own store's referral code on your own order."
       : result.referralReason === 'store_not_active'
         ? lang === 'ar'
           ? 'كود الإحالة ده لمتجر مش مفعّل حالياً.'
           : 'This referral code belongs to a store that is not active yet.'
         : t(
             result.status === 'inactive'
               ? 'promo.inactive'
               : result.status === 'expired'
                 ? 'promo.expired'
                 : result.status === 'exhausted'
                   ? 'promo.exhausted'
                   : 'promo.invalid',
           ),
   );
 };

 promoApplyRef.current = handleApplyPromo;

 // Slug is a structured field (M1) that auto-populates from the brand
 // name until edited by hand; cleanSubdomain is derived above (the
 // promo/slug effects need it before the early return).
 const selectedTemplate =
   STUDIO_TEMPLATES.find((tpl) => tpl.id === selectedTemplateId) ?? null;
 const isSubmitting =
   submitStage === 'compressing' ||
   submitStage === 'sending' ||
   submitStage === 'notifying';
 const submitStageLabel =
   submitStage === 'compressing'
     ? (lang === 'ar' ? 'جاري ضغط صورة التحويل…' : 'Compressing your receipt image…')
     : submitStage === 'sending'
       ? (lang === 'ar' ? 'جاري إرسال طلبك وتأكيد حفظه…' : 'Sending your order and confirming it saved…')
       : submitStage === 'notifying'
         ? (lang === 'ar' ? 'جاري إشعار فريق سكتش أوردر بطلبك…' : 'Notifying the Sketch Order team…')
         : '';
 const phoneHelper = lang === 'ar' ? PHONE_HELPER_AR : 'Enter a real WhatsApp number so we can reach you and activate your store (01xxxxxxxxx).';

 const handleSelectTemplate = (templateId: string) => {
   setSelectedTemplateId(templateId);
   if (stepErrors.template) {
     setStepErrors((prev) => ({ ...prev, template: '' }));
   }
   const legacyNiche = TEMPLATE_NICHES_MAP[templateId as keyof typeof TEMPLATE_NICHES_MAP];
   const field = legacyNiche ? NICHE_TO_FIELD[legacyNiche] : undefined;
   if (field) {
     setFormData((prev) => ({ ...prev, storeType: field }));
   }
 };

 const handleOpenStudio = () => {
   onClose();
   window.location.hash = '#/studio';
   window.scrollTo({ top: 0, behavior: 'smooth' });
 };

 const handleOpenMySites = () => {
   playClick();
   onClose();
   window.location.hash = '';
   window.scrollTo({ top: 0, behavior: 'smooth' });
   // «مواقعي» lives in the navbar dropdown; this event lets it open
   // itself when a listener is wired (Navbar is outside this batch).
   window.dispatchEvent(new Event('sketch_open_my_sites'));
 };

 // Switching payment method after uploading a receipt invalidates
 // that receipt: it proves a transfer to the OTHER method's number,
 // and stamping it under the new method misleads the admin review.
 const handleSelectPaymentMethod = (method: 'instapay' | 'vodafone_cash') => {
   if (method === selectedPaymentMethod) return;
   setSelectedPaymentMethod(method);
   if (receiptBase64 || receiptFile) {
     receiptSeqRef.current += 1;
     setReceiptBase64(null);
     setReceiptFile(null);
     setReceiptFileName('');
     setReceiptCompressed(false);
     setReceiptError(
       lang === 'ar'
         ? 'غيّرت طريقة الدفع — ارفع إيصال التحويل الخاص بالطريقة الجديدة.'
         : 'Payment method changed — upload the receipt for the new method.',
     );
   }
 };

 // Copy helper with feedback (only claims "copied" when it copied)
 const handleCopyText = async (text: string, type: 'instapay' | 'vodafone_cash') => {
 handleSelectPaymentMethod(type); // Copying a number picks that payment method.
 try {
   await navigator.clipboard.writeText(text);
 } catch {
   setReceiptError(
     lang === 'ar'
       ? 'النسخ التلقائي مش متاح في المتصفح ده — انسخ الرقم يدوياً.'
       : 'Automatic copy is unavailable in this browser — copy the number manually.',
   );
   return;
 }
 playCashSound();
 setCopiedField(type);
 setTimeout(() => {
 setCopiedField(null);
 }, 2500);
 };

 // Receipt is REQUIRED and compressed on pick (M3): max 1200px,
 // WebP/JPEG q0.78, target <180KB — the submit payload never carries
 // a multi-MB phone screenshot.
 const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
   const file = e.target.files?.[0];
   e.target.value = '';
   if (!file) return;
   await handleReceiptFile(file);
 };

 const handleReceiptFile = async (file: File) => {
   const seq = ++receiptSeqRef.current;
   if (!isImageFile(file)) { setReceiptError(t('order.034')); return; }
   if (file.size > RECEIPT_MAX_BYTES) {
     setReceiptError('حجم صورة التحويل أكبر من 15MB — اختر سكرين شوت أصغر وحاول تاني.');
     return;
   }
   setReceiptError('');
   setReceiptCompressing(true);
   try {
     const compressed = await compressReceiptImage(file);
     // A newer pick (or a payment-method switch) superseded this one.
     if (seq !== receiptSeqRef.current) return;
     if (compressed.file.size > RECEIPT_PAYLOAD_MAX_BYTES) {
       setReceiptError(
         lang === 'ar'
           ? 'صورة التحويل لسه كبيرة بعد الضغط — ابعت سكرين شوت JPG/PNG أصغر وحاول تاني.'
           : 'The receipt is still too large after compression — send a smaller JPG/PNG screenshot.',
       );
       return;
     }
     setReceiptFile(compressed.file);
     setReceiptFileName(compressed.file.name);
     setReceiptBase64(compressed.dataUrl);
     setReceiptCompressed(true);
     if (stepErrors.receipt) {
       setStepErrors((prev) => ({ ...prev, receipt: '' }));
     }
     playClick();
   } catch (err) {
     if (seq === receiptSeqRef.current) {
       setReceiptError(
         err instanceof Error ? err.message : 'تعذّر تجهيز صورة التحويل — حاول تاني.',
       );
     }
   } finally {
     if (seq === receiptSeqRef.current) setReceiptCompressing(false);
   }
 };

 // UX24: a blocked CTA is never silent — scroll to + highlight the
 // first invalid field and focus it; the Arabic error text already
 // renders under the field (role via aria-live region below).
 const focusFirstError = (errors: { [key: string]: string }) => {
   const key = Object.keys(errors).find((k) => errors[k]);
   if (!key || typeof document === 'undefined') return;
   requestAnimationFrame(() => {
     const el = document.querySelector<HTMLElement>(`[data-order-field="${key}"]`);
     if (!el) return;
     el.scrollIntoView({ behavior: 'smooth', block: 'center' });
     el.classList.add('ux-field-highlight');
     window.setTimeout(() => el.classList.remove('ux-field-highlight'), 1800);
     if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
       el.focus({ preventScroll: true });
     }
   });
 };
 const requiredMark = (
   <span className="ms-1.5 rounded-full bg-[#C2410C] px-1.5 py-px text-[9px] font-black text-white align-middle">
     {lang === 'ar' ? 'مطلوب' : 'Required'}
   </span>
 );

 // Step 1 validation: template (M2 gate) + store name + slug.
 const validateStep1 = () => {
   const errors: { [key: string]: string } = {};
   if (!selectedTemplateId || !selectedTemplate) {
     errors.template = lang === 'ar' ? 'اختر قالب متجرك أولاً للمتابعة.' : 'Choose your store template first to continue.';
   }
   if (formData.storeName.trim().length < 2) {
     errors.storeName = t('order.036');
   }
   if (!cleanSubdomain) {
     errors.subdomain = t('order.037');
   } else if (cleanSubdomain.length > MAX_SLUG_LENGTH) {
     errors.subdomain = lang === 'ar' ? `اسم اللينك آخره ${MAX_SLUG_LENGTH} حرف — قصّره شوية.` : `Link name is at most ${MAX_SLUG_LENGTH} characters — shorten it a little.`;
   } else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSubdomain) || cleanSubdomain.length < 3) {
     errors.subdomain = lang === 'ar' ? 'اسم اللينك: حروف إنجليزية صغيرة وأرقام وشرطات فقط (3 حروف على الأقل)، مثال: sitra-store' : 'Link name: lowercase English letters, numbers and dashes only (at least 3 characters), e.g. sitra-store';
   } else if (RESERVED_SLUGS.has(cleanSubdomain)) {
     errors.subdomain =
       lang === 'ar'
         ? 'اللينك ده محجوز لصفحات المنصة — اختار اسم مختلف لمتجرك.'
         : 'This link is reserved for platform pages — choose a different store link.';
   } else if (slugCheck.slug === cleanSubdomain && slugCheck.status === 'taken') {
     errors.subdomain =
       lang === 'ar'
         ? 'اللينك ده مستخدم لمتجر تاني — اختار لينك مختلف.'
         : 'This link is already used by another store — choose a different one.';
   }
   setStepErrors(errors);
   if (Object.keys(errors).length > 0) focusFirstError(errors);
   return Object.keys(errors).length === 0;
 };

 // Step 2 validation: owner name + REAL Egyptian WhatsApp (M1:
 // /^01[0125]\d{8}$/ after +20/space/dash normalization, dummy
 // numbers rejected) + email.
 const validateStep2 = () => {
   const errors: { [key: string]: string } = {};
   if (formData.fullName.trim().length < 2) {
     errors.fullName = t('order.038');
   }
   const phone = validateEgyptianPhone(formData.whatsapp);
   if (!phone.ok) {
     errors.whatsapp = phone.reason === 'empty' ? t('order.039') : phoneHelper;
   }
   const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
   if (!formData.customerEmail || !formData.customerEmail.trim()) {
     errors.customerEmail = t('order.041');
   } else if (!emailRegex.test(formData.customerEmail.trim())) {
     errors.customerEmail = t('order.042');
   }
   setStepErrors(errors);
   if (Object.keys(errors).length > 0) focusFirstError(errors);
   return Object.keys(errors).length === 0;
 };

 const handleGoToStep2 = () => {
   playClick();
   if (pricingState.status !== 'ready') { if (pricingState.status === 'failed') void retryPricingFromCloud(); return; }
   if (validateStep1()) {
     setCurrentStep(2);
     setStepErrors({});
   }
 };

 const handleGoToStep3 = () => {
   playClick();
   if (validateStep2()) {
     setCurrentStep(3);
     setStepErrors({});
   }
 };

 // M3 submit: stages compressing -> sending -> notifying, double
 // submit locked, POST /api/orders/submit with a 15s timeout, and
 // success ONLY on { ok: true, savedToCloud: true }. Any failure
 // lands in the red error card with the exact reason + retry (same
 // order id = idempotency key) + WhatsApp fallback. There is NO
 // localStorage order fallback and NO fake success anymore.
 const handleSubmit = async (e?: React.FormEvent) => {
   e?.preventDefault();
   if (isSubmitting || receiptCompressing) return;
   // Stage line 1 appears immediately on submit, before any await.
   setSubmitStage('compressing');
   setSubmitError('');
   setSubmitErrorDetail('');
   setNotifyWarning('');

   if (!validateStep1()) {
     setSubmitStage('idle');
     setCurrentStep(1);
     return;
   }
   if (!validateStep2()) {
     setSubmitStage('idle');
     setCurrentStep(2);
     return;
   }
   if (!termsAccepted) {
     setSubmitStage('idle');
     setCurrentStep(3);
     setStepErrors({
       terms: lang === 'ar'
         ? 'لازم توافق على الشروط والأحكام عشان تكمل الطلب.'
         : 'Please accept the Terms & Conditions to complete your order.',
     });
     focusFirstError({ terms: 'x' });
     return;
   }
   if (pricingState.status !== 'ready') {
   setSubmitStage('error');
   setCurrentStep(3);
   setSubmitError(lang === 'ar'
     ? 'السعر النهائي لسه مش مؤكد من السيرفر — دوس «إعادة تأكيد السعر» واستنى التأكيد قبل إرسال الطلب، عشان ما تحوّلش مبلغ مختلف.'
     : 'The final price is not confirmed by the server yet — tap “Retry price check” and wait for confirmation before submitting, so you never transfer a different amount.');
   if (pricingState.status === 'failed') void retryPricingFromCloud();
   return;
 }
 if (!receiptBase64 || !receiptFile || !selectedTemplate) {
     setSubmitStage('idle');
     setCurrentStep(3);
     setStepErrors({
       receipt: t(selectedPaymentMethod === 'vodafone_cash' ? 'order.166' : 'order.043'),
     });
     focusFirstError({ receipt: 'x' });
     return;
   }
   if (turnstileLocalBlock('order_submit', turnstileTokenRef.current)) {
     setCurrentStep(3);
     setSubmitError(TURNSTILE_WAIT_AR);
     setSubmitStage('error');
     return;
   }
   if (
     brandUploadMayBeNeeded &&
     turnstileLocalBlock('brand_preview_upload', brandTurnstileTokenRef.current)
   ) {
     setCurrentStep(3);
     setSubmitError(TURNSTILE_WAIT_AR);
     setSubmitStage('error');
     return;
   }
   const phone = validateEgyptianPhone(formData.whatsapp);
   if (!phone.ok || typeof currentPlan.price !== 'number') {
     setSubmitStage('idle');
     setSubmitError(
       !phone.ok
         ? phoneHelper
         : (lang === 'ar' ? 'سعر الباقة المختارة غير متاح حالياً — اختر باقة أخرى أو تواصل عبر الواتساب.' : 'The selected plan price is unavailable right now — choose another plan or contact us on WhatsApp.'),
     );
     setSubmitStage('error');
     return;
   }

   const orderId = orderIdRef.current || generateOrderId('SK');
   orderIdRef.current = orderId;
   setGeneratedOrderId(orderId);

   try {
     // Stage 1 — compress (already done on pick in the normal path;
     // re-checked here so a retry/legacy file is still <180KB target).
     let finalReceiptFile = receiptFile;
     let finalReceiptDataUrl = receiptBase64;
     if (!receiptCompressed || receiptFile.size > RECEIPT_TARGET_BYTES) {
       const compressed = await compressReceiptImage(receiptFile);
       finalReceiptFile = compressed.file;
       finalReceiptDataUrl = compressed.dataUrl;
       setReceiptFile(compressed.file);
       setReceiptFileName(compressed.file.name);
       setReceiptBase64(compressed.dataUrl);
       setReceiptCompressed(true);
     }

     // The Studio draft config travels with the order when the client
     // customized there; a picker-only choice builds the template's
     // default config. Either way the client's own store name, real
     // phone, slug and governorate overwrite any template defaults.
     const rawBaseConfig =
       formData.customStoreConfig &&
       formData.customStoreConfig.templateId === selectedTemplate.id
         ? formData.customStoreConfig
         : buildInitialStoreConfig(selectedTemplate.id);
     // Brand-preview carry-over into a picker-only order (Studio
     // configs already carry the merged data). Preview images are
     // blob: URLs here — uploaded to Storage below, never base64.
     // Paused = no merge at all (never a partial carry). Wait for
     // IDB image-URL resolution first: submitting text-only while
     // the merchant's images were still resolving would silently
     // drop them from the paid order.
     const bpBefore = getBrandPreviewSnapshot();
     const bpSnap =
       !formData.customStoreConfig && isBrandPreviewActive(bpBefore)
         ? await awaitBrandPreviewUrls()
         : bpBefore;
     // Generation must match the pre-await snapshot: an account
     // switch/clear during the wait means bpSnap is another
     // account's profile and must not carry into this order.
     const bpCarries =
       !formData.customStoreConfig &&
       bpSnap.generation === bpBefore.generation &&
       isBrandPreviewActive(bpSnap);
     if (bpCarries && missingBrandPreviewImageCount(bpSnap) > 0) {
       throw new Error(
         'في صور من بيانات متجرك ما اتحملتش — افتح «جرّب بيانات متجرك» وارفعها تاني، وبعدين كمّل الطلب.',
       );
     }
     const bpMerged = bpCarries
       ? applyBrandPreviewToConfig(rawBaseConfig, bpSnap.data, bpSnap.urls)
       : rawBaseConfig;
     const baseConfig = bpCarries
       ? {
           ...bpMerged,
           // Category merge toggle + locked Special font, corrected
           // at import (mergeBrandPreview replaces/stamps both).
           categories:
             bpSnap.data.mergeCategories !== false &&
             bpSnap.data.categories?.length
               ? [
                   ...bpSnap.data.categories.slice(0, 4),
                   ...rawBaseConfig.categories.filter(
                     (c) =>
                       !bpSnap.data.categories?.some(
                         (m) => m.toLowerCase() === c.toLowerCase(),
                       ),
                   ),
                 ].slice(0, 8)
               : bpMerged.categories,
           ...(isSpecialTemplate(selectedTemplate.id)
             ? { fontFamily: rawBaseConfig.fontFamily }
             : {}),
         }
       : bpMerged;
     const mergedConfig: CustomStoreConfig = {
       ...baseConfig,
       storeName: formData.storeName.trim(),
       whatsappNumber: phone.normalized,
       customDomain: getStoreUrl(cleanSubdomain),
       governorate: formData.governorate,
       // Cleared image slots travel as '' from Studio; strip them so
       // live `images.hero ?? fallback` never renders an empty src.
       images: baseConfig.images
         ? Object.fromEntries(
             Object.entries(baseConfig.images).filter(
               ([, v]) => typeof v === 'string' && v.trim(),
             ),
           )
         : undefined,
     };
     // VER-01: brand-preview blob: images upload to Supabase Storage
     // via signed URLs; only https URLs enter the order payload.
     const bridgedConfig = await replaceBlobUrlsInConfig(mergedConfig, nextBrandUploadToken);
     // STEP1-2 contract: mirror logoUrl <-> images.logo (now https
     // after the bridge) and boolean/enum-normalize canvasCleared &
     // friends before the config enters the order payload.
     const storeConfig = normalizeStoreConfigContract(
       bridgedConfig as unknown as Record<string, unknown>,
     ) as unknown as CustomStoreConfig;
     const templateNameEn = templateDisplayName(selectedTemplate.nameEn);

     const newOrder: CheckoutSubmitPayload['order'] = {
       id: orderId,
       createdAt: new Date().toISOString(), // TZ-2: ISO storage, display formats at render
       clientName: formData.fullName.trim(),
       customerEmail: formData.customerEmail?.trim().toLowerCase(),
       isGoogleVerified: formData.isGoogleVerified,
       whatsappNumber: phone.normalized,
       ownerPhone: phone.normalized,
       brandName: formData.storeName.trim(),
       storeName: formData.storeName.trim(),
       subdomain: cleanSubdomain,
       slug: cleanSubdomain,
       selectedPlan: formData.selectedPlan,
       planName: currentPlan.name,
       amount: promoTotals ? promoTotals.totalEgp : currentPlan.price,
       promoCode: promoTotals && appliedPromo ? appliedPromo.code : undefined,
       referralCode:
         promoTotals && appliedPromo?.kind === 'referral' ? appliedPromo.code : undefined,
       referrerSlug:
         promoTotals && appliedPromo?.kind === 'referral'
           ? appliedPromo.referrerSlug
           : undefined,
       originalAmount: promoTotals ? promoTotals.originalEgp : undefined,
       discountPct: promoTotals && appliedPromo ? appliedPromo.discountPct : undefined,
       templateId: selectedTemplate.id,
       templateName: templateNameEn,
       templateNameEn,
       storeType: effectiveStoreType,
       paymentMethod: selectedPaymentMethod,
       receiptImageName: finalReceiptFile.name,
       receiptUploadedAt: new Date().toISOString(),
       governorate: formData.governorate,
       // Notes are the client's own words only — template/slug/phone
       // are structured fields above, never buried in notes.
       notes: formData.notes.trim(),
       status: 'pending_review',
       termsAccepted: true,
       customStoreConfig: storeConfig,
     };

     const payload: CheckoutSubmitPayload = {
       idempotencyKey: orderId,
       turnstileToken: turnstileTokenRef.current ?? undefined,
       order: newOrder,
       receipt: {
         fileName: finalReceiptFile.name,
         mimeType: finalReceiptFile.type || 'image/jpeg',
         sizeBytes: finalReceiptFile.size,
         dataBase64: dataUrlToBase64(finalReceiptDataUrl),
       },
     };

     // Stage 2 — send + cloud save (15s timeout inside postOrderSubmit).
     setSubmitStage('sending');
     let savedOrderId = orderId;
     try {
       const saved = await postOrderSubmit(payload);
       turnstileResetRef.current?.();
       brandTurnstileResetRef.current?.();
       savedOrderId = saved.orderId;
       // Stage 3 — server already emailed admin inside
       // /api/orders/submit (Resend + EmailJS fallback); surface a
       // warning only if it failed.
       setSubmitStage('notifying');
       const emailInfo = saved.raw.email as
         | { notified?: boolean }
         | undefined;
       // FLOW-10/12: surface EVERY server warning + authoritative
       // amount; a drift from the displayed total is named, never silent.
       const serverWarnings = [...saved.warnings];
       if (emailInfo && emailInfo.notified === false) {
         serverWarnings.push('طلبك اتحفظ واتأكد، لكن إشعار الإيميل لم يصلنا بعد — ابعتلنا واتساب للتأكيد السريع.');
       }
       const displayedAmount = promoTotals ? promoTotals.totalEgp : currentPlan.price;
       if (
         saved.breakdown?.amount != null &&
         typeof displayedAmount === 'number' &&
         saved.breakdown.amount !== displayedAmount
       ) {
         serverWarnings.push(
           `تنبيه: الإجمالي المؤكد من السيرفر ${formatCurrency(saved.breakdown.amount, lang === 'en' ? 'en' : 'ar')} — مختلف عن المعروض ${formatCurrency(displayedAmount, lang === 'en' ? 'en' : 'ar')}. المعتمد هو مبلغ السيرفر.`,
         );
       }
       if (saved.breakdown?.amount != null) {
         setAuthoritativeAmount(saved.breakdown.amount);
       }
       if (serverWarnings.length) setNotifyWarning(serverWarnings.join(' '));
     } catch (primaryErr) {
       // Single-use token: fresh one for the retry button.
       turnstileResetRef.current?.();
       brandTurnstileResetRef.current?.();
       // Wave 1 (FLOW-4/SEC-2): NO browser fallback. The old M1 leg
       // (direct website_orders upsert + notify email) bypassed
       // server pricing/promo/referral validation and could present
       // an email-only order as submitted — deleted. POST
       // /api/orders/submit is the only path; failure lands in the
       // red error card with the exact reason + retry (same order
       // id, server dedupes) + WhatsApp. Never fake success.
       throw primaryErr;
     }

     // Promo use is counted server-side inside /api/orders/submit
     // (atomic claim bound to this order — FLOW-2/3). The client
     // never redeems: a client-side redeem double-counted on retry
     // and burned uses on email-only fallbacks. Referral codes have
     // no used_count — the server recorded the pending referral at
     // submit and credits it on approval.
     window.dispatchEvent(new Event('sketch_order_new_request'));

     // Remember this client on the device so the navbar «مواقعي» menu
     // can list their stores by owner email. Identity hint only —
     // the order itself lives in the cloud, never in localStorage.
     try {
       if (formData.customerEmail?.trim()) {
         safeLocalSet('sketch_client_email', formData.customerEmail.trim().toLowerCase());
       }
       if (!localStorage.getItem('sketch_logged_merchant')) {
         safeLocalSet('sketch_logged_merchant', cleanSubdomain);
       }
     } catch {}

     playStampSlam();
     confetti({
       particleCount: 90,
       spread: 75,
       origin: { y: 0.6 },
       colors: ['#D9722B', '#0F0F0F', '#FFFFFF', '#E88B4D'],
       shapes: ['square', 'circle'],
     });
     setGeneratedOrderId(savedOrderId);
     setStampDate(formatDateArLatin(new Date(), { day: 'numeric', month: 'numeric', year: 'numeric' }));
     setSubmitStage('idle');
     setIsSubmitted(true);
   } catch (err) {
     setSubmitStage('error');
     setSubmitError(
       err instanceof Error && err.message
         ? err.message
         : 'حدث خطأ غير متوقع أثناء إرسال الطلب — لم يُحفظ الطلب بعد.',
     );
     setSubmitErrorDetail(
       err instanceof OrderSubmitError && err.detail
         ? err.detail
         : err instanceof Error
           ? `${err.name}: ${err.message}`
           : '',
     );
   }
 };

 const handleSendToWhatsApp = () => {
   playClick();
   const normalizedPhone = normalizeEgyptianPhone(formData.whatsapp) || formData.whatsapp;
   const message = `${t('order.144')}
${t('order.145')} (${generatedOrderId || orderIdRef.current}):
- ${t('order.146')}: ${currentPlan.name} (${authoritativeAmount != null ? formatCurrency(authoritativeAmount, lang === 'en' ? 'en' : 'ar') : totalPriceDisplay})${appliedPromo && promoTotals ? `\n- ${t('promo.discountLine', { code: appliedPromo.code })}: -${formatCurrency(promoTotals.discountAmountEgp, lang === 'en' ? 'en' : 'ar')} (${formatNum(appliedPromo.discountPct)}٪)` : ''}
- ${t('order.147')}: ${formData.fullName}${formData.customerEmail ? `\n${t('order.143', { email: formData.customerEmail })}` : ''}
- ${t('order.148')}: ${formData.storeName}
- القالب: ${selectedTemplate ? templateDisplayName(selectedTemplate.nameEn) : '—'}
- ${t('order.149')}: ${effectiveStoreType}
- ${t('order.150')}: ${formData.governorate}
${t('order.140', { siteHost: SITE_HOST, subdomain: cleanSubdomain })}
- ${t('order.151')}: ${selectedPaymentMethod === 'vodafone_cash' ? t('studio.002') : t('order.032')}${receiptBase64 ? `\n${t('order.142', { file: receiptFileName || '—' })}` : ''}
- ${t('order.152')}: ${normalizedPhone}
- ${t('order.153')}: ${formData.notes.trim() || t('order.154')}

${t('order.155')}`;
   const encoded = encodeURIComponent(message);
   if (!ADMIN_WHATSAPP_NUMBER) return;
   window.open(`https://wa.me/${ADMIN_WHATSAPP_NUMBER}?text=${encoded}`, '_blank');
 };

 return (
 <div ref={overlayRef} data-sketch-overlay="checkout" onMouseDown={(e) => { if (e.target === e.currentTarget && !isSubmitting) onClose(); }} className="fixed inset-0 z-50 flex items-end sm:items-center justify-center overflow-hidden p-3 sm:p-4 bg-black/85 backdrop-blur-sm">
 <div className="relative flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden bg-[#FAF9F6] dark:bg-[#111111] [font-family:Cairo,sans-serif] border-3 md:border-4 border-[#0F0F0F] dark:border-[#333333] text-[#0F0F0F] dark:text-[#FAFAFA] sketch-shadow-xl">
 
 {/* Close Button */}
 <button
 onClick={() => {
 if (isSubmitting) return;
 playClick();
 onClose();
 }}
 disabled={isSubmitting}
 className="absolute top-4 end-4 flex min-h-11 min-w-11 items-center justify-center p-2 border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-circle bg-white dark:bg-[#262626] text-[#0F0F0F] dark:text-white hover:bg-black/[0.04] dark:hover:bg-[#2E2E2E] sketch-shadow-sm transition-transform active:scale-95 disabled:opacity-40"
 aria-label={t('order.046')}
 >
 <X className="w-5 h-5" />
 </button>

 {/* Modal Header */}
 <div className="shrink-0 text-center border-b-2 border-[#0F0F0F] dark:border-[#333333] px-5 pt-5 pb-4 sm:px-7 sm:pt-7">
 <div className="flex items-center justify-center gap-3 mb-2">
 <img src={mascotImg} alt={t('hero.007')} className="w-10 h-10 object-contain rounded-full border border-[#0F0F0F] dark:border-[#3A3A3A] bg-white dark:bg-[#262626]" />
 <img src={logoImg} alt="SKETCH ORDER" className="h-7 object-contain dark:invert" />
 </div>

 <h2 className="text-2xl sm:text-3xl font-black font-heading text-[#0F0F0F] dark:text-white">{t('order.064')}</h2>

 {/* 3 Guarantees */}
 <div className="flex flex-wrap items-center justify-center gap-2 mt-2 text-xs font-bold text-[#0F0F0F]/60 dark:text-white/70">
 <span className="flex items-center gap-1 text-[#C2410C] dark:text-[#E88B4D]">
 <CheckCircle2 className="w-3.5 h-3.5 text-[#C2410C] dark:text-[#E88B4D]" />
 <span>{t('order.065')}</span>
 </span>
 <span className="text-[#0F0F0F]/60 dark:text-white/60">•</span>
 <span className="flex items-center gap-1 text-[#C2410C] dark:text-[#E88B4D]">
 <ShieldCheck className="w-3.5 h-3.5 text-[#C2410C] dark:text-[#E88B4D]" />
 <span>{t('order.066')}</span>
 </span>
 <span className="text-[#0F0F0F]/60 dark:text-white/60">•</span>
 <span className="flex items-center gap-1 text-[#C2410C] dark:text-[#E88B4D]">
 <Zap className="w-3.5 h-3.5 text-[#C2410C] dark:text-[#E88B4D]" />
 <span>{t('order.067')}</span>
 </span>
 </div>

 {selectedTemplate && formData.customStoreConfig?.templateId === selectedTemplate.id && (
 <div className="mt-2.5 p-2 border border-dashed border-[#0F0F0F] dark:border-[#D9722B]/60 sketch-border-tag bg-black/[0.04] dark:bg-white/[0.06] text-xs font-bold text-[#0F0F0F]/65 dark:text-white/70 flex items-center justify-center gap-1.5">
 <CheckCircle2 className="w-4 h-4 text-[#C2410C] dark:text-[#E88B4D]" />
 <span>
   {lang === 'ar' ? 'قالبك المخصص من الاستوديو:' : 'Your customized Studio template:'}{' '}
   <span dir="ltr" className="font-heading font-black">
     {templateDisplayName(selectedTemplate.nameEn)}
   </span>
 </span>
 </div>
 )}
 </div>

 {/* ======================================================== */}
 {/* MULTI-STEP WIZARD PROGRESS BAR (3 STEPS) */}
 {/* ======================================================== */}
 {!isSubmitted && (
 <div className="shrink-0 px-5 pt-4 pb-3 border-b border-dashed border-black/20 dark:border-[#262626] sm:px-7">
 <div className="flex items-center justify-between relative px-2 sm:px-6">
 
 {/* Connector line */}
 <div className="absolute top-1/2 left-6 right-6 -translate-y-1/2 h-1 bg-black/10 dark:bg-[#262626] -z-0">
 <div
 className="h-full bg-[#D9722B] transition-all duration-300"
 style={{ width: currentStep === 1 ? '0%' : currentStep === 2 ? '50%' : '100%' }}
 />
 </div>

 {/* Step 1 Pill */}
 <button
 type="button"
 onClick={() => {
 playClick();
 setCurrentStep(1);
 }}
 className={`relative z-10 flex flex-col items-center gap-1 group transition-all ${
 'opacity-100'
 }`}
 >
 <div
 className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-xs border-2 transition-all ${
 currentStep === 1
 ? 'bg-[#C2410C] text-white dark:bg-[#C2410C] dark:text-white border-[#0F0F0F] dark:border-white/40 scale-110 shadow-md'
 : currentStep > 1
 ? 'bg-[#C2410C] text-white dark:bg-[#C2410C] dark:text-white border-[#0F0F0F] dark:border-white/40'
 : 'bg-white dark:bg-[#262626] text-[#0F0F0F]/60 border-black/20 dark:border-[#333333]'
 }`}
 >
 {currentStep > 1 ? <Check className="w-4 h-4" /> : '1'}
 </div>
 <span className={`text-[11px] font-black ${currentStep === 1 ? 'text-[#C2410C] dark:text-[#E88B4D]' : 'text-[#0F0F0F]/60 dark:text-white/60'}`}>{t('order.068')}</span>
 </button>

 {/* Step 2 Pill */}
 <button
 type="button"
 onClick={() => {
 if (validateStep1()) {
 playClick();
 setCurrentStep(2);
 }
 }}
 className={`relative z-10 flex flex-col items-center gap-1 group transition-all ${
 'opacity-100'
 }`}
 >
 <div
 className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-xs border-2 transition-all ${
 currentStep === 2
 ? 'bg-[#C2410C] text-white dark:bg-[#C2410C] dark:text-white border-[#0F0F0F] dark:border-white/40 scale-110 shadow-md'
 : currentStep > 2
 ? 'bg-[#C2410C] text-white dark:bg-[#C2410C] dark:text-white border-[#0F0F0F] dark:border-white/40'
 : 'bg-white dark:bg-[#262626] text-[#0F0F0F]/60 border-black/20 dark:border-[#333333]'
 }`}
 >
 {currentStep > 2 ? <Check className="w-4 h-4" /> : '2'}
 </div>
 <span className={`text-[11px] font-black ${currentStep === 2 ? 'text-[#C2410C] dark:text-[#E88B4D]' : 'text-[#0F0F0F]/60 dark:text-white/60'}`}>{t('order.069')}</span>
 </button>

 {/* Step 3 Pill */}
 <button
 type="button"
 onClick={() => {
 if (!validateStep1()) {
 setCurrentStep(1);
 return;
 }
 if (!validateStep2()) {
 setCurrentStep(2);
 return;
 }
 playClick();
 setCurrentStep(3);
 }}
 className={`relative z-10 flex flex-col items-center gap-1 group transition-all ${
 'opacity-100'
 }`}
 >
 <div
 className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-xs border-2 transition-all ${
 currentStep === 3
 ? 'bg-[#C2410C] text-white dark:bg-[#C2410C] dark:text-white border-[#0F0F0F] dark:border-white/40 scale-110 shadow-md'
 : 'bg-white dark:bg-[#262626] text-[#0F0F0F]/60 border-black/20 dark:border-[#333333]'
 }`}
 >
 3
 </div>
 <span className={`text-[11px] font-black ${currentStep === 3 ? 'text-[#C2410C] dark:text-[#E88B4D]' : 'text-[#0F0F0F]/60 dark:text-white/60'}`}>{t('order.070')}</span>
 </button>

 </div>
 </div>
 )}

 {/* ======================================================== */}
 {/* VIEW 1: MULTI-STEP FORM */}
 {/* ======================================================== */}
 {!isSubmitted ? (
 <form onSubmit={handleSubmit} dir={lang === 'en' ? 'ltr' : 'rtl'} className="flex min-h-0 flex-1 flex-col text-start">
 <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-7">
 
 {/* ---------------------------------------------------- */}
 {/* STEP 1: PLAN & SUBDOMAIN */}
 {/* ---------------------------------------------------- */}
 {currentStep === 1 && (
 <div className="space-y-4 animate-in fade-in duration-200">
 <h3 className="text-base sm:text-lg font-black font-heading text-[#0F0F0F] dark:text-white">
   {lang === 'en' ? 'Choose your template & plan' : 'اختر القالب والباقة'}
 </h3>

 {/* M2 visual template picker — no default template, متابعة is
     gated until the client picks one. */}
 <div data-order-field="template">
 <TemplatePicker
   key={selectedTemplateId ?? 'none'}
   selectedId={selectedTemplateId}
   onSelect={handleSelectTemplate}
   onOpenStudio={handleOpenStudio}
   error={stepErrors.template}
 />
 </div>
 {formData.customStoreConfig &&
   selectedTemplateId &&
   formData.customStoreConfig.templateId !== selectedTemplateId && (
     <p className="text-xs font-bold leading-relaxed p-2.5 border-2 border-dashed border-[#D9722B]/70 bg-[#D9722B]/10 rounded-xl">
       {lang === 'ar'
         ? 'غيّرت القالب عن قالب الاستوديو — تخصيصات الاستوديو (المنتجات والصور والألوان والهيكل) مش هتتنقل للقالب الجديد، وهيبدأ بإعداداته الافتراضية. اسم المتجر واللينك ورقمك زي ما هم.'
         : 'You changed the template from your Studio one — Studio customizations (products, images, colours, layout) will not carry over; the new template starts from its defaults. Store name, link and phone stay as entered.'}
     </p>
   )}

 {/* Plan Selection (prices from the pricing store) */}
 <div>
 <label className="block text-xs font-black mb-1.5 text-[#0F0F0F] dark:text-white">{t('order.071')}</label>
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
 {(['standard', 'pro', 'custom'] as const).map((planKey) => {
 const plan = getPlanInfo(t, pricingState.plans, lang)[planKey];
 const isSelected = formData.selectedPlan === planKey;
 const planLocked = specialSelected && planKey === 'standard';
 return (
 <button
 key={planKey}
 type="button"
 disabled={planLocked}
 aria-disabled={planLocked}
 title={planLocked ? (lang === 'ar' ? 'قوالب سبيشيال ضمن باقة برو فقط' : 'Special templates are Pro plan only') : undefined}
 onClick={() => {
 if (planLocked) return;
 playClick();
 if (planKey === 'custom') {
   // Custom plan = quote request, never checkout (M2).
   setQuoteFromInitialPlan(false);
   setCustomQuoteOpen(true);
   return;
 }
 setFormData({ ...formData, selectedPlan: planKey });
 }}
 className={`p-3 text-start border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-tag transition-all ${planLocked ? 'opacity-70 cursor-not-allowed ' : ''}${
 isSelected
 ? 'bg-[#0F0F0F] text-white dark:bg-[#D9722B] dark:text-[#0F0F0F] sketch-shadow-sm -translate-y-0.5 ring-2 ring-[#D9722B]/50'
 : 'bg-white dark:bg-[#262626] hover:bg-white dark:hover:bg-[#2E2E2E] text-[#0F0F0F] dark:text-white/70'
 }`}
 >
 <div className="text-xs font-black">{plan.name}</div>
 <div className="text-base font-black mt-1 font-heading">
 {pricingState.status === 'ready' ? plan.priceDisplay : '—'}
 </div>
 <div className={`text-[10px] mt-1.5 line-clamp-2 leading-tight ${isSelected ? 'text-white/70 dark:text-[#0F0F0F] font-bold' : 'text-[#0F0F0F]/65 dark:text-white/60'}`}>
 {plan.badge}
 </div>
 </button>
 );
 })}
 </div>
 {pricingState.status !== 'ready' && (
   <div data-pricing-status={pricingState.status} role="status" className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-dashed border-[#D9722B]/70 bg-[#D9722B]/10 px-3 py-2 text-[11px] font-black leading-relaxed">
     <span>{pricingState.status === 'loading'
       ? (lang === 'ar' ? 'بنأكد السعر النهائي من السيرفر… الأسعار المعروضة مؤقتة لحد ما التأكيد يخلص.' : 'Confirming the final price from the server… prices shown are provisional until that finishes.')
       : (lang === 'ar' ? 'تعذر تحميل أسعار الباقات الرسمية حالياً — جرّب تاني' : 'We could not confirm the final price from the server — prices shown are provisional, and we will not ask for a transfer before the price is confirmed.')}</span>
     {pricingState.status === 'failed' && (
       <button type="button" data-pricing-retry onClick={() => { playClick(); void retryPricingFromCloud(); }} className="min-h-11 shrink-0 rounded-lg bg-[#C2410C] px-3 font-black text-white">
         {lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}
       </button>
     )}
   </div>
 )}
 </div>

 {specialSelected && (
 <p data-special-pro-note className="text-xs font-black leading-relaxed p-2.5 border-2 border-[#D9722B]/70 bg-[#D9722B]/10 rounded-xl">
 {lang === 'ar'
   ? 'القالب ده سبيشيال — قوالب سبيشيال ضمن باقة برو فقط، فالباقة اتظبطت على برو تلقائيًا.'
   : 'This is a Special template — Special templates are Pro plan only, so the plan is set to Pro automatically.'}
 </p>
 )}

 {/* Store Name & Subdomain */}
 <div className="space-y-3 pt-1">
 <div>
 <label className="block text-xs font-black mb-1 text-[#0F0F0F] dark:text-white/70">{t('order.072')}{requiredMark}</label>
 <div className="relative">
 <Store className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-[#0F0F0F]/50 dark:text-white/50" />
 <input
 type="text"
 maxLength={120}
 placeholder={lang === 'ar' ? 'مثال: متجر سترة للأزياء' : 'e.g. Sitra Fashion Store'}
 data-order-field="storeName"
 aria-required="true"
 value={formData.storeName}
 onChange={(e) => {
 setFormData({ ...formData, storeName: e.target.value });
 // Auto-slug (Module 5): follow the brand name until the client
 // edits the link by hand; the availability badge below keys off
 // cleanSubdomain, so it re-checks on every auto change too.
 if (!slugManual) {
 setDesiredSubdomain(generateStoreSlug(e.target.value));
 }
 if (stepErrors.storeName) {
 setStepErrors((prev) => ({ ...prev, storeName: '' }));
 }
 }}
 className={`w-full ps-9 pe-3 py-2.5 text-sm font-bold border-2 ${
 stepErrors.storeName ? 'border-red-500' : 'border-[#0F0F0F] dark:border-[#333333]'
 } sketch-border-3 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white placeholder:text-[#0F0F0F]/70 dark:placeholder:text-white/70 focus:outline-hidden`}
 />
 </div>
 {stepErrors.storeName && (
 <p className="text-xs text-red-600 dark:text-red-400 font-bold mt-1 flex items-center gap-1">
 <AlertCircle className="w-3.5 h-3.5" /> {stepErrors.storeName}
 </p>
 )}
 </div>

 <div>
 <div className="flex items-center justify-between mb-1">
 <label className="text-xs font-black text-[#0F0F0F] dark:text-white/70">{t('order.073')}{requiredMark}</label>
 <span className="text-[10px] text-[#C2410C] dark:text-[#E88B4D] font-bold flex items-center gap-1 whitespace-nowrap shrink-0">
 <Sparkles className="w-3 h-3" />{t('order.074')}</span>
 </div>

 <div className="flex items-center min-w-0" dir="ltr">
 <span className="p-2.5 bg-black/[0.04] dark:bg-[#262626] border-2 border-[#0F0F0F] dark:border-[#333333] text-[11px] tabular-nums font-bold text-[#0F0F0F]/60 dark:text-white/70 whitespace-nowrap shrink-0">
 {SITE_HOST}/store/
 </span>
 <input
 type="text"
 placeholder={lang === 'ar' ? 'مثال: sitra-store' : 'e.g. sitra-store'}
 data-order-field="subdomain"
 aria-required="true"
 value={desiredSubdomain}
 onChange={(e) => {
 const rawSlug = e.target.value.toLowerCase().replace(/[\s_]+/g, '-');
 const cleanedSlug = rawSlug.replace(/[^a-z0-9-]/g, '');
 const next = cleanedSlug.slice(0, MAX_SLUG_LENGTH);
 setSlugInputNote(cleanedSlug.length > MAX_SLUG_LENGTH ? (lang === 'ar' ? `الحد الأقصى لرابط المتجر ${MAX_SLUG_LENGTH} حرفاً — تم تقصير الرابط تلقائياً` : `Store links are at most ${MAX_SLUG_LENGTH} characters — we trimmed it to that limit.`) : rawSlug !== next && next ? (lang === 'ar' ? 'شيلنا الحروف غير المسموحة من اللينك — المسموح حروف إنجليزية وأرقام وشرطات بس.' : 'We removed unsupported characters from the link — only English letters, numbers and dashes are allowed.') : '');
 if (!next) {
 // Clearing the field resets auto-generation from the name.
 setSlugManual(false);
 setDesiredSubdomain(generateStoreSlug(formData.storeName));
 } else {
 setSlugManual(true);
 setDesiredSubdomain(next);
 }
 if (stepErrors.subdomain) {
 setStepErrors((prev) => ({ ...prev, subdomain: '' }));
 }
 }}
 className={`min-w-0 flex-1 p-2.5 text-xs font-bold tabular-nums border-2 border-l-0 ${stepErrors.subdomain ? 'border-red-500' : 'border-[#0F0F0F] dark:border-[#333333]'} bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white placeholder:text-[#0F0F0F]/70 dark:placeholder:text-white/70 text-left focus:outline-hidden`}
 />
 </div>

 {stepErrors.subdomain && (
 <p className="text-xs text-red-600 dark:text-red-400 font-bold mt-1 flex items-center gap-1">
 <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {stepErrors.subdomain}
 </p>
 )}
 <p className="mt-1 text-[11px] font-bold tabular-nums" dir="ltr">{desiredSubdomain.length}/{MAX_SLUG_LENGTH}</p>
 {slugInputNote && !stepErrors.subdomain && (
 <p role="status" className="text-[11px] font-bold mt-1 text-[#9A3412] dark:text-[#E88B4D]">{slugInputNote}</p>
 )}
 {/* UX24 explicit slug mode toggle */}
 <div className="mt-2 flex items-center justify-between gap-2">
   <span className="text-[11px] font-black text-[#0F0F0F]/70 dark:text-white/70">
     {lang === 'ar' ? 'تعديل اللينك يدويًا' : 'Edit link manually'}
   </span>
   <button
     type="button"
     role="switch"
     aria-checked={slugManual}
     aria-label={lang === 'ar' ? 'تعديل اللينك يدويًا' : 'Edit link manually'}
     onClick={() => {
       playClick();
       if (slugManual) {
         setSlugManual(false);
         setDesiredSubdomain(generateStoreSlug(formData.storeName));
       } else {
         setSlugManual(true);
       }
     }}
     className={`relative h-6 w-11 shrink-0 rounded-full border-2 border-[#141517] transition-colors ${slugManual ? 'bg-[#C2410C]' : 'bg-black/15 dark:bg-white/20'}`}
   >
     <span className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-white shadow transition-all ${slugManual ? 'start-[22px]' : 'start-[3px]'}`} />
   </button>
 </div>
 {cleanSubdomain && (cleanSubdomain.length < 3 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSubdomain) || RESERVED_SLUGS.has(cleanSubdomain)) ? (
   <p className="mt-1.5 text-[11px] font-black text-red-600 dark:text-red-400" role="alert">
     {RESERVED_SLUGS.has(cleanSubdomain)
       ? (lang === 'ar' ? 'اللينك ده محجوز — غيّره قبل المتابعة.' : 'This link is reserved — change it before continuing.')
       : (lang === 'ar' ? 'اللينك غير صالح: حروف إنجليزية صغيرة وأرقام وشرطات فقط، 3 حروف على الأقل.' : 'Invalid link: lowercase English letters, numbers and dashes only, at least 3 characters.')}
   </p>
 ) : null}
 {slugManual ? (
 <button
 type="button"
 onClick={() => {
 playClick();
 setSlugManual(false);
 setDesiredSubdomain(generateStoreSlug(formData.storeName));
 }}
 className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-black text-[#C2410C] dark:text-[#E88B4D] hover:underline"
 >
 <Sparkles className="w-3.5 h-3.5" />
 {lang === 'ar' ? 'توليد تلقائي من الاسم' : 'Generate from store name'}
 </button>
 ) : cleanSubdomain ? (
 <p className="mt-1.5 text-[11px] font-bold text-[#0F0F0F]/60 dark:text-white/60">
 {lang === 'ar' ? 'يُولّد تلقائياً من اسم البراند — عدّله يدوياً لو حابب لينك مختلف.' : 'Generated from your brand name — edit it manually for a different link.'}
 {cleanSubdomain.length < 3 && (
 <span className="block text-red-600 dark:text-red-400">{lang === 'ar' ? 'اللينك قصير — لازم 3 حروف على الأقل، زوّد عليه يدوياً.' : 'Link is too short — at least 3 characters; add to it manually.'}</span>
 )}
 </p>
 ) : null}
 {/* Slug availability badge — real debounced check (slugCheck):
     checking / taken / no live store uses it / could not verify.
     It never claims "available" without the lookup behind it. */}
 {cleanSubdomain ? (
 <div className={`mt-2 p-2 border rounded-lg flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs font-bold ${slugCheck.slug === cleanSubdomain && slugCheck.status === 'taken' ? 'bg-red-50 dark:bg-red-950/40 border-red-400 text-red-700 dark:text-red-300' : 'bg-black/[0.04] dark:bg-white/[0.06] border-black/15 dark:border-[#D9722B] text-[#0F0F0F]/65 dark:text-white/70'}`}>
 <div className="flex items-center gap-1.5 min-w-0 shrink-0">
 {slugCheck.slug === cleanSubdomain && slugCheck.status === 'checking' ? (
 <Loader2 className="w-4 h-4 animate-spin shrink-0" />
 ) : slugCheck.slug === cleanSubdomain && slugCheck.status === 'taken' ? (
 <AlertCircle className="w-4 h-4 shrink-0" />
 ) : (
 <CheckCircle2 className="w-4 h-4 text-[#C2410C] dark:text-[#E88B4D] shrink-0" />
 )}
 <span className="inline-flex items-center gap-1">
 {RESERVED_SLUGS.has(cleanSubdomain)
   ? lang === 'ar' ? 'اللينك ده محجوز لصفحات المنصة' : 'This link is reserved for platform pages'
   : slugCheck.slug !== cleanSubdomain || slugCheck.status === 'checking'
     ? lang === 'ar' ? 'بنأكد إن اللينك مش مستخدم…' : 'Checking this link is not taken…'
     : slugCheck.status === 'taken'
       ? lang === 'ar' ? 'اللينك ده مستخدم لمتجر تاني' : 'This link is already used by another store'
       : slugCheck.status === 'free'
         ? lang === 'ar' ? 'مفيش متجر شغال باللينك ده — الحجز النهائي عند إرسال الطلب' : 'No live store uses this link — final reservation happens when you submit'
         : lang === 'ar' ? 'هنأكد حجز اللينك عند إرسال الطلب' : 'We will confirm this link when you submit'}
 </span>
 </div>
 <span className="tabular-nums text-[11px] text-[#C2410C] dark:text-[#E88B4D] break-all min-w-0" dir="ltr">
 {SITE_HOST}/store/{cleanSubdomain}
 </span>
 </div>
 ) : (
 <p className="mt-1.5 text-[11px] font-bold text-[#0F0F0F]/60 dark:text-white/60">
   {lang === 'ar' ? 'هيتولّد تلقائياً من اسم البراند، أو اكتبه بنفسك — حروف إنجليزية وشرطات فقط.' : 'It will be generated from your brand name, or type it yourself — English letters and dashes only.'}
 </p>
 )}
 </div>
 </div>

 {/* Step 1 Actions */}
 <div className="pt-3">
 <button
 type="button"
 onClick={handleGoToStep2}
 aria-disabled={!selectedTemplateId}
 title={!selectedTemplateId ? 'اختر قالب متجرك أولاً للمتابعة' : undefined}
 className={`btn-sketch btn-sketch-primary dark:bg-[#C2410C]! dark:hover:bg-[#9A3412]! dark:text-white! w-full text-base py-3 font-heading flex items-center justify-center gap-2 -rotate-1 ${!selectedTemplateId ? 'opacity-60' : ''}`}
 >
 <span>{t('order.076')}</span>
 <ArrowLeft className={`w-4 h-4 ${lang === 'en' ? 'rotate-180' : ''}`} />
 </button>
 </div>

 </div>
 )}

 {/* ---------------------------------------------------- */}
 {/* STEP 2: OWNER & BUSINESS DETAILS */}
 {/* ---------------------------------------------------- */}
 {currentStep === 2 && (
 <div className="space-y-4 animate-in fade-in duration-200">
 
 {/* Google Sign-In Identity Card */}
 <div className="p-3.5 rounded-2xl border-2 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#1C1C1C]/80 sketch-border-1 sketch-shadow-sm space-y-2.5">
   <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
     <div className="flex min-w-0 items-center gap-2">
       <GoogleGIcon />
       <span className="min-w-0 font-heading font-black text-xs sm:text-sm leading-snug text-[#0F0F0F] dark:text-white">{t('order.077')}</span>
     </div>
     {formData.isGoogleVerified ? (
       <span className="shrink-0 whitespace-nowrap text-[10px] tabular-nums font-bold text-[#C2410C] dark:text-[#E88B4D] bg-[#D9722B]/[0.07] px-2 py-0.5 rounded-full border border-[#D9722B]/40 flex items-center gap-1">
         <CheckCircle2 className="w-3 h-3 shrink-0" />
         <span>{t('order.078')}</span>
       </span>
     ) : (
       <span className="shrink-0 whitespace-nowrap text-[10px] tabular-nums font-bold text-[#0F0F0F]/70 dark:text-white/70 bg-black/[0.04] dark:bg-white/[0.06] px-2 py-0.5 rounded-full border border-black/15 dark:border-white/20">{t('order.079')}</span>
     )}
   </div>

   {formData.isGoogleVerified ? (
     <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 p-2.5 rounded-2xl bg-white dark:bg-[#262626] border-2 border-[#0F0F0F] dark:border-[#333333] shadow-xs">
       <div className="flex min-w-0 flex-1 items-center gap-2.5">
         {formData.googleProfile?.picture ? (
           <img
             src={formData.googleProfile.picture}
             alt={formData.fullName}
             referrerPolicy="no-referrer"
             className="w-10 h-10 rounded-full object-cover border-2 border-[#D9722B] shadow-xs shrink-0"
           />
         ) : (
           <div className="w-10 h-10 rounded-full bg-[#C2410C] text-white flex items-center justify-center font-bold text-sm shadow-xs shrink-0">
             {formData.fullName?.charAt(0) || 'G'}
           </div>
         )}
         <div className="min-w-0 flex-1">
           <div className="text-xs font-black text-[#0F0F0F]/65 dark:text-white leading-tight flex flex-wrap items-center gap-x-1.5 gap-y-1">
             <span className="min-w-0 break-words">{formData.fullName}</span>
             <span className="shrink-0 whitespace-nowrap text-[9px] bg-[#D9722B]/[0.07] text-[#C2410C] dark:text-[#E88B4D] px-1.5 py-0.5 rounded-full font-bold inline-flex items-center gap-0.5">{t('order.080')}<Check className="w-3 h-3" /></span>
           </div>
           <div className="text-[10px] tabular-nums text-[#0F0F0F]/65 dark:text-white/70 break-all" dir="ltr">{formData.customerEmail}</div>
         </div>
       </div>
       <button
         type="button"
         onClick={handleGoogleSwitchAccount}
         disabled={switchingGoogleAccount}
         aria-busy={switchingGoogleAccount}
         className="text-[11px] font-bold text-[#0F0F0F] dark:text-white hover:underline px-2.5 py-1 rounded-lg border border-black/20 dark:border-white/25 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors disabled:opacity-70 disabled:cursor-wait flex items-center gap-1.5 shrink-0 whitespace-nowrap"
       >
         {switchingGoogleAccount && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
         {switchingGoogleAccount ? t('auth.005') : t('order.081')}
       </button>
     </div>
   ) : (
     <div className="space-y-1.5">
       <button
         type="button"
         onClick={() => {
           playClick();
           setIsGoogleModalOpen(true);
         }}
         className="w-full py-2.5 px-3.5 rounded-xl border-2 border-black/15 dark:border-[#333333] bg-white dark:bg-[#262626] hover:bg-black/[0.04] dark:hover:bg-[#2E2E2E] text-[#0F0F0F] dark:text-white font-heading font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs transition-transform active:scale-98"
       >
         <GoogleGIcon />
         <span className="min-w-0 leading-snug">{t('order.082')}</span>
       </button>
       <p className="text-[10px] text-[#0F0F0F]/65 dark:text-white/70 font-bold text-center">{t('order.083')}</p>
     </div>
   )}
   {switchGoogleError && (
     <p className="text-[11px] font-bold text-red-600 dark:text-red-400 leading-relaxed">{switchGoogleError}</p>
   )}
 </div>

 {/* Verified Email Field */}
 <div>
   <label className="block text-xs font-black mb-1 text-[#0F0F0F] dark:text-white/70">{t('order.084')}{requiredMark}</label>
   <div className="relative">
     <Mail className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-[#0F0F0F]/50 dark:text-white/50" />
     <input
       type="email"
       required
       dir="ltr"
       placeholder="name@gmail.com"
 data-order-field="customerEmail"
 aria-required="true"
       value={formData.customerEmail || ''}
       onChange={(e) => {
         setFormData({ ...formData, customerEmail: e.target.value, isGoogleVerified: false });
         if (stepErrors.customerEmail) {
           setStepErrors((prev) => ({ ...prev, customerEmail: '' }));
         }
       }}
       className={`w-full ps-9 pe-3 py-2.5 text-base font-bold tabular-nums border-2 ${
         stepErrors.customerEmail ? 'border-red-500' : 'border-[#0F0F0F] dark:border-[#333333]'
       } sketch-border-1 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white text-right focus:outline-hidden`}
     />
   </div>
   {stepErrors.customerEmail && (
     <p className="text-xs text-red-600 dark:text-red-400 font-bold mt-1 flex items-center gap-1">
       <AlertCircle className="w-3.5 h-3.5" /> {stepErrors.customerEmail}
     </p>
   )}
 </div>
 
 {/* Full Name */}
 <div>
 <label className="block text-xs font-black mb-1 text-[#0F0F0F] dark:text-white/70">{t('order.085')}{requiredMark}</label>
 <input
 type="text"
 required
 placeholder={t('order.048')}
 data-order-field="fullName"
 aria-required="true"
 value={formData.fullName}
 onChange={(e) => {
 setFormData({ ...formData, fullName: e.target.value });
 if (stepErrors.fullName) {
 setStepErrors((prev) => ({ ...prev, fullName: '' }));
 }
 }}
 className={`w-full p-2.5 text-sm font-bold border-2 ${
 stepErrors.fullName ? 'border-red-500' : 'border-[#0F0F0F] dark:border-[#333333]'
 } sketch-border-2 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white focus:outline-hidden`}
 />
 {stepErrors.fullName && (
 <p className="text-xs text-red-600 dark:text-red-400 font-bold mt-1 flex items-center gap-1">
 <AlertCircle className="w-3.5 h-3.5" /> {stepErrors.fullName}
 </p>
 )}
 </div>

 {/* WhatsApp Phone with Live Validation */}
 <div>
 <label className="block text-xs font-black mb-1 text-[#0F0F0F] dark:text-white/70">{t('order.086')}{requiredMark}</label>
 <div className="relative">
 <Phone className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-[#0F0F0F]/50 dark:text-white/50" />
 <input
 type="tel"
 inputMode="tel"
 autoComplete="tel"
 dir="ltr"
 placeholder={lang === 'ar' ? '01xxxxxxxxx — رقم واتساب حقيقي' : '01xxxxxxxxx — a real WhatsApp number'}
 data-order-field="whatsapp"
 aria-required="true"
 aria-invalid={Boolean(stepErrors.whatsapp) || (phoneTouched && formData.whatsapp.trim() !== '' && !validateEgyptianPhone(formData.whatsapp).ok)}
 maxLength={18}
 value={formData.whatsapp}
 onChange={(e) => {
 let v = e.target.value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[\s\-()]/g, '');
 if (v.startsWith('+20')) v = '0' + v.slice(3); else if (v.startsWith('0020')) v = '0' + v.slice(4); else if (/^201[0125]/.test(v)) v = '0' + v.slice(2);
 if (/^01/.test(v)) v = v.slice(0, 11);
 setPhoneTouched(true);
 setFormData({ ...formData, whatsapp: v });
 if (stepErrors.whatsapp) setStepErrors((prev) => ({ ...prev, whatsapp: '' }));
 }}
 onPaste={(e) => { e.preventDefault(); let v = e.clipboardData.getData('text').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[\s\-()]/g, ''); if (v.startsWith('+20')) v='0'+v.slice(3); else if (v.startsWith('0020')) v='0'+v.slice(4); else if (/^201[0125]/.test(v)) v='0'+v.slice(2); if (/^01/.test(v)) v=v.slice(0,11); setPhoneTouched(true); setFormData((prev)=>({...prev,whatsapp:v})); }}
 onBlur={() => {
 setPhoneTouched(true);
 // +20 / spaces / dashes collapse to the local 01xxxxxxxxx form.
 const normalized = normalizeEgyptianPhone(formData.whatsapp);
 if (normalized && normalized !== formData.whatsapp) {
   setFormData((prev) => ({ ...prev, whatsapp: normalized }));
 }
 }}
 className={`w-full ps-9 pe-3 py-2.5 text-base font-bold tabular-nums border-2 ${
 stepErrors.whatsapp ? 'border-red-500' : 'border-[#0F0F0F] dark:border-[#333333]'
 } sketch-border-1 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white placeholder:text-[#0F0F0F]/60 dark:placeholder:text-white/70 text-left focus:outline-hidden`}
 />
 </div>
 {stepErrors.whatsapp ? (
 <p className="text-xs text-red-600 dark:text-red-400 font-bold mt-1 flex items-center gap-1">
 <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {stepErrors.whatsapp}
 </p>
 ) : validateEgyptianPhone(formData.whatsapp).ok ? (
 <p className="text-[11px] text-[#C2410C] dark:text-[#E88B4D] font-bold mt-1 flex items-center gap-1">
 <CheckCircle2 className="w-3.5 h-3.5" />{t('order.087')}</p>
 ) : phoneTouched && formData.whatsapp.trim() !== '' ? (
 <p role="alert" className="text-[11px] text-red-600 dark:text-red-400 font-bold mt-1 flex items-center gap-1">
 <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {phoneHelper}
 </p>
 ) : (
 <p className="text-[11px] text-[#0F0F0F]/70 dark:text-white/70 font-bold mt-1">
 {phoneHelper}
 </p>
 )}
 </div>

 {/* Niche & Governorate */}
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div>
 <label className="block text-xs font-black mb-1 text-[#0F0F0F] dark:text-white/70">{t('order.088')}</label>
 <SketchSelect
 value={formData.storeType}
 onChange={(v) => setFormData({ ...formData, storeType: v })}
 aria-label={t('order.088')}
 className="w-full p-2.5 text-xs sm:text-sm font-bold border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-2 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white focus:outline-hidden"
 options={[
 'order.023',
 'order.025',
 'order.024',
 'order.028',
 'order.027',
 'order.026',
 'order.022',
 'order.029',
 'order.030',
 ].map((key) => ({ value: key, label: t(key) }))}
 />
 {formData.storeType === 'order.030' && (
 <input
 type="text"
 value={customStoreType}
 onChange={(e) => setCustomStoreType(e.target.value)}
 placeholder={t('order.049')}
 className="w-full mt-2 p-2.5 text-xs sm:text-sm font-bold border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-2 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white focus:outline-hidden"
 />
 )}
 </div>

 <div>
 <label className="block text-xs font-black mb-1 text-[#0F0F0F] dark:text-white/70">{t('order.089')}</label>
 <SketchSelect
 value={formData.governorate}
 onChange={(v) => setFormData({ ...formData, governorate: v })}
 aria-label={t('order.089')}
 className="w-full p-2.5 text-xs sm:text-sm font-bold border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-2 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white focus:outline-hidden"
 options={EGYPT_GOVERNORATES.map((g) => ({ value: g, label: g }))}
 />
 </div>
 </div>

 {/* Step 2 Actions (Back & Next) */}
 <div className="pt-3 flex items-center gap-2">
 <button
 type="button"
 onClick={() => {
 playClick();
 setCurrentStep(1);
 }}
 className="btn-sketch w-1/3 text-xs sm:text-sm py-3 font-heading flex items-center justify-center gap-1.5"
 >
 <ArrowRight className={`w-4 h-4 ${lang === 'en' ? 'rotate-180' : ''}`} />
 <span>{t('order.090')}</span>
 </button>

 <button
 type="button"
 onClick={handleGoToStep3}
 className="btn-sketch btn-sketch-primary dark:bg-[#C2410C]! dark:hover:bg-[#9A3412]! dark:text-white! w-2/3 text-sm sm:text-base py-3 font-heading flex items-center justify-center gap-2 -rotate-1"
 >
 <span>{t('order.091')}</span>
 <ArrowLeft className={`w-4 h-4 ${lang === 'en' ? 'rotate-180' : ''}`} />
 </button>
 </div>

 </div>
 )}

 {/* ---------------------------------------------------- */}
 {/* STEP 3: PAYMENT, RECEIPT & CONFIRMATION */}
 {/* ---------------------------------------------------- */}
 {currentStep === 3 && (
 <div className="space-y-4 animate-in fade-in duration-200">
       {/* Checkout 3-token system: solid canvas (#FAF9F6 / #111111,
          no dot-grid), neutral surface (white / #1C1C1C + hairline
          borders), ink (#0F0F0F / white) and ONE orange accent
          (#D9722B). No decorative colour boxes in any step;
          red stays for errors only. Cairo throughout. */}
      {/* Selected package — clean summary card, price in orange */}
      <div className="p-3.5 sm:p-4 rounded-2xl border-2 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#1C1C1C] sketch-border-1 sketch-shadow-sm space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className="text-[11px] font-black text-[#0F0F0F]/60 dark:text-white/60">{lang === 'ar' ? 'الباقة المختارة' : 'Selected package'}</span>
          <span className="text-[11px] font-bold text-[#0F0F0F]/60 dark:text-white/60 tabular-nums">{t('order.093')}</span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-b border-black/10 dark:border-white/10 pb-2.5">
          <div className="min-w-0">
            <h3 className="font-heading font-black text-base sm:text-lg text-[#0F0F0F] dark:text-white leading-tight break-words">
              {currentPlan.name}
            </h3>
            <p className="text-[11px] text-[#0F0F0F]/65 dark:text-white/70 font-bold mt-0.5">
              {currentPlan.badge}
            </p>
          </div>

          <div className="text-right sm:text-left shrink-0">
            <span className="text-xl sm:text-2xl font-black tabular-nums text-[#C2410C] dark:text-[#E88B4D]">
              {totalPriceDisplay}
            </span>
            {promoTotals ? (
              <span className="text-xs font-black tabular-nums text-[#0F0F0F]/65 dark:text-white/70 line-through block">
                {formatCurrency(promoTotals.originalEgp, lang === 'en' ? 'en' : 'ar')}
              </span>
            ) : null}
            <span className="text-[10px] block font-bold text-[#0F0F0F]/65 dark:text-white/70">{t('order.094')}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs pt-0.5 text-[#0F0F0F]/65 dark:text-white/70">
          <span className="font-bold min-w-0">{t('order.095')}{' '}<strong className="break-words">{formData.storeName || t('order.056')}</strong>
          </span>
          <span className="tabular-nums text-[11px] text-[#C2410C] dark:text-[#E88B4D] font-bold break-all min-w-0" dir="ltr">
            https://{SITE_HOST}/store/{cleanSubdomain}
          </span>
        </div>
      </div>

 {/* BLOCK3-4 honest pricing at the transfer step: step 1's banner
     is behind the buyer by now, and the sticky footer label alone
     does not stop a transfer of a provisional amount. Until the
     server confirms the price, say so HERE and disable copy /
     open-app below; receipt upload stays available. */}
 {pricingState.status !== 'ready' && (
   <div data-pricing-status={pricingState.status} data-pricing-step3 role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-dashed border-[#D9722B]/70 bg-[#D9722B]/10 px-3 py-2.5 text-[11px] font-black leading-relaxed">
     <span>{pricingState.status === 'loading'
       ? (lang === 'ar' ? 'بنأكد السعر النهائي من السيرفر… ما تحوّلش لحد ما التأكيد يخلص، عشان المبلغ ما يختلفش.' : 'Confirming the final price from the server… do not transfer until that finishes, so the amount cannot differ.')
       : (lang === 'ar' ? 'السعر النهائي لسه مش مؤكد من السيرفر — ما تحوّلش دلوقتي. دوس إعادة التأكيد واستنى، ومش هنطلب تحويل قبل ما السعر يتأكد.' : 'The final price is not confirmed by the server yet — do not transfer now. Tap retry and wait; we will not ask for a transfer before the price is confirmed.')}</span>
     {pricingState.status === 'failed' && (
       <button type="button" data-pricing-retry onClick={() => { playClick(); void retryPricingFromCloud(); }} className="min-h-11 shrink-0 rounded-lg bg-[#C2410C] px-3 font-black text-white">
         {lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}
       </button>
     )}
   </div>
 )}

 {/* Payment methods — two IDENTICAL cards; selection is the orange
     border + 7% orange wash + filled radio, nothing else changes.
     Full labels, never truncated. Numbers/logic unchanged. */}
 <div>
 <label className="block text-xs font-black mb-1.5 text-[#0F0F0F] dark:text-white">{t('order.096')}</label>
 <div className="space-y-2" role="radiogroup" aria-label={t('order.096')}>
 {([
 {
 id: 'instapay' as const,
 Logo: InstaPayLogo,
 title: 'إنستاباي — InstaPay',
 subtitle: 'تحويل فوري لحظي',
 },
 {
 id: 'vodafone_cash' as const,
 Logo: VodafoneCashLogo,
 title: 'فودافون كاش — Vodafone Cash',
 subtitle: 'محفظة إلكترونية',
 },
 ]).map(({ id, Logo, title, subtitle }) => {
 const isSelected = selectedPaymentMethod === id;
 return (
 <button
 key={id}
 type="button"
 role="radio"
 aria-checked={isSelected}
 onClick={() => handleSelectPaymentMethod(id)}
 className={`w-full p-3.5 border-2 sketch-border-2 text-[#0F0F0F] dark:text-white flex items-center gap-3 text-start cursor-pointer transition-colors ${
 isSelected
 ? 'border-[#D9722B] bg-[#D9722B]/[0.07] ring-2 ring-[#D9722B]/40'
 : 'border-[#0F0F0F]/25 dark:border-[#333333] bg-white dark:bg-[#1C1C1C] hover:border-[#0F0F0F]/60 dark:hover:border-white/40'
 }`}
 >
 <span
 aria-hidden="true"
 className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
 isSelected ? 'border-[#D9722B]' : 'border-[#0F0F0F]/40 dark:border-white/40'
 }`}
 >
 {isSelected && <span className="h-2.5 w-2.5 rounded-full bg-[#D9722B]" />}
 </span>
 <Logo className="w-7 h-7 shrink-0 grayscale" />
 <span className="min-w-0 flex-1">
 <span className="block text-sm font-black leading-snug">{title}</span>
 <span className="block text-[11px] font-bold leading-snug text-[#0F0F0F]/60 dark:text-white/60">{subtitle}</span>
 </span>
 </button>
 );
 })}
 </div>
 </div>

 {/* Transfer box — ONLY the selected method's number, monochrome.
     Copy + (InstaPay) open-app link; no brand-coloured boxes. */}
 <div className="p-3.5 border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-2 bg-white dark:bg-[#1C1C1C] space-y-3">
 <span className="text-xs font-black text-[#0F0F0F] dark:text-white/70 block">{t('order.099')}</span>

 <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
 <div className="min-w-0">
 <div className="text-[11px] font-bold text-[#0F0F0F]/60 dark:text-white/60">
 {t(selectedPaymentMethod === 'vodafone_cash' ? 'order.165' : 'order.100')}
 </div>
 <div className="font-black text-2xl sm:text-3xl tracking-wider tabular-nums text-[#0F0F0F] dark:text-white" dir="ltr">
 {(selectedPaymentMethod === 'vodafone_cash' ? VODAFONE_CASH_NUMBER : INSTAPAY_NUMBER) ||
   (platformPayment.status === 'loading' ? '…' : '—')}
 </div>
 </div>

 <button
 type="button"
 disabled={pricingState.status !== 'ready' || !(selectedPaymentMethod === 'vodafone_cash' ? VODAFONE_CASH_NUMBER : INSTAPAY_NUMBER)}
 onClick={() =>
 handleCopyText(
 selectedPaymentMethod === 'vodafone_cash' ? VODAFONE_CASH_NUMBER : INSTAPAY_NUMBER,
 selectedPaymentMethod,
 )
 }
 className={`px-3.5 py-2 rounded-lg text-xs font-black flex items-center gap-1.5 shrink-0 transition-colors ${
 copiedField === selectedPaymentMethod
 ? 'bg-[#0F0F0F] text-white dark:bg-white dark:text-[#0F0F0F]'
 : 'bg-white dark:bg-[#262626] text-[#0F0F0F] dark:text-white border-2 border-[#0F0F0F] dark:border-white/40 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
 }`}
 >
 {copiedField === selectedPaymentMethod ? (
 <>
 <Check className="w-3.5 h-3.5" />
 <span>{t('order.101')}</span>
 </>
 ) : (
 <>
 <Copy className="w-3.5 h-3.5" />
 <span>نسخ الرقم</span>
 </>
 )}
 </button>
 </div>

 {platformPayment.status === 'loading' ? (
 <p className="text-center text-[11px] font-bold text-[#0F0F0F]/60 dark:text-white/60" aria-live="polite">
 {lang === 'ar' ? 'جاري تحميل رقم الدفع…' : 'Loading payment number…'}
 </p>
 ) : platformPayment.unavailable ? (
 <p className="text-center text-[11px] font-bold text-red-600 dark:text-red-400" aria-live="polite">
 {lang === 'ar' ? 'رقم الدفع مش متاح دلوقتي — ' : 'Payment number unavailable right now — '}
 <button type="button" onClick={platformPayment.retry} className="underline font-black">
 {lang === 'ar' ? 'حاول تاني' : 'Retry'}
 </button>
 </p>
 ) : null}

 {selectedPaymentMethod === 'instapay' && pricingState.status !== 'ready' ? (
 <span aria-disabled="true" className="flex items-center justify-center gap-2 p-2.5 rounded-xl border-2 border-[#0F0F0F]/30 dark:border-white/20 text-xs font-black opacity-60">
 {lang === 'ar' ? 'فتح إنستاباي بعد تأكيد السعر' : 'Open InstaPay after the price is confirmed'}
 </span>
 ) : selectedPaymentMethod === 'instapay' ? (
 <a
 href={INSTAPAY_LINK}
 target="_blank"
 rel="noreferrer"
 className="flex items-center justify-center gap-2 p-2.5 rounded-xl border-2 border-[#0F0F0F] dark:border-white/40 bg-[#0F0F0F] dark:bg-white text-white dark:text-[#0F0F0F] text-xs font-black hover:opacity-90 transition-opacity"
 >
 فتح إنستاباي ↗
 </a>
 ) : (
 <p className="text-center text-[11px] font-bold text-[#0F0F0F]/60 dark:text-white/60">
 {lang === 'ar' ? 'افتح محفظة فودافون كاش وحوّل على الرقم اللي فوق' : 'Open your Vodafone Cash wallet and transfer to the number above'}
 </p>
 )}
 </div>

 {/* Receipt Upload Box */}
 <div>
 <label className="block text-xs font-black mb-1.5 text-[#0F0F0F]/60 dark:text-white/70">{t(selectedPaymentMethod === 'vodafone_cash' ? 'order.167' : 'order.104')}{requiredMark}</label>
 {receiptError ? (<div className="text-xs font-black text-red-600 dark:text-red-400 p-2 border border-red-300 rounded-xl bg-red-50 dark:bg-red-950/40">{receiptError}</div>) : null}
 {stepErrors.receipt ? (<div className="text-xs font-black text-red-600 dark:text-red-400 p-2 border border-red-300 rounded-xl bg-red-50 dark:bg-red-950/40">{stepErrors.receipt}</div>) : null}
 {receiptBase64 ? (
 <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 p-2.5 bg-white dark:bg-[#1C1C1C] border-2 border-[#D9722B] rounded-xl shadow-xs">
 <div className="flex min-w-0 items-center gap-2.5">
 <img src={safeImageUrl(receiptBase64) || undefined} alt={t('order.057')} className="w-12 h-12 object-cover rounded-lg border border-black/20 dark:border-[#333333]" />
 <div>
 <span className="text-xs font-black text-[#C2410C] dark:text-[#E88B4D] flex items-center gap-1">
 <CheckCircle2 className="w-4 h-4 text-[#C2410C] dark:text-[#E88B4D]" />{t('order.105')}</span>
 <span className="text-[10px] text-[#0F0F0F]/60 dark:text-white/60 tabular-nums">
 {receiptFile ? `${Math.max(1, Math.round(receiptFile.size / 1024))}KB — ` : ''}{t('order.106')}
 </span>
 </div>
 </div>
 <button
 type="button"
 disabled={isSubmitting}
 onClick={() => {
   receiptSeqRef.current += 1;
   setReceiptBase64(null);
   setReceiptFile(null);
   setReceiptFileName('');
   setReceiptCompressed(false);
   setReceiptError('');
 }}
 className="text-xs text-[#0F0F0F] dark:text-white font-bold hover:underline px-2 py-1 disabled:opacity-40 shrink-0"
 >{t('order.107')}</button>
 </div>
 ) : (
 <label
 onDragOver={(e) => e.preventDefault()}
 onDrop={(e) => {
 e.preventDefault();
 const file = e.dataTransfer.files?.[0];
 if (file && !receiptCompressing) void handleReceiptFile(file);
 }}
 data-order-field="receipt"
 className={`flex flex-col items-center justify-center gap-2 px-4 py-6 text-center border-2 border-dashed border-[#0F0F0F]/50 dark:border-white/30 sketch-border-tag bg-white dark:bg-[#1C1C1C] hover:border-[#D9722B] hover:bg-[#D9722B]/[0.07] transition-colors ${receiptCompressing ? 'opacity-60 pointer-events-none' : 'cursor-pointer'}`}
 >
 <span className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-[#0F0F0F]/25 dark:border-white/25 text-[#0F0F0F] dark:text-white">
 {receiptCompressing ? (
   <Loader2 className="w-5 h-5 animate-spin text-[#C2410C] dark:text-[#E88B4D]" />
 ) : (
   <Upload className="w-5 h-5" />
 )}
 </span>
 <span className="text-xs font-black leading-snug text-[#0F0F0F] dark:text-white">
 {receiptCompressing ? 'جاري ضغط صورة التحويل…' : t('order.108')}
 </span>
 <span className="text-[11px] font-bold text-[#0F0F0F]/55 dark:text-white/55" dir="ltr">
 JPG / PNG / WebP — 15MB
 </span>
 <input type="file" accept="image/*" onChange={handleReceiptUpload} className="hidden" disabled={receiptCompressing} />
 </label>
 )}
 </div>

 {/* Notes */}
 <div>
 <label className="block text-xs font-black mb-1 text-[#0F0F0F] dark:text-white/70" htmlFor="order-notes">{t('order.109')}</label>
 <textarea
 id="order-notes"
 name="order-notes"
 autoComplete="off"
 rows={2}
 maxLength={300}
 placeholder={t('order.058')}
 value={formData.notes}
 onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
 className="w-full p-2 text-base font-bold border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-2 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white placeholder:text-[#0F0F0F]/70 dark:placeholder:text-white/70 focus:outline-hidden resize-none"
 ></textarea>
 </div>

 {/* Promo Code (Admin OS M8) */}
 <div>
 <label className="block text-xs font-black mb-1.5 text-[#0F0F0F] dark:text-white" htmlFor="order-promo-code">
 <span className="inline-flex items-center gap-1.5"><BadgePercent className="w-4 h-4 text-[#C2410C] dark:text-[#E88B4D]" />{t('promo.label')}</span>
 </label>
 {appliedPromo && promoTotals ? (
 <div className="flex flex-wrap items-center justify-between gap-2 p-3 border-2 border-[#D9722B] bg-[#D9722B]/[0.07] sketch-border-2">
 <span className="text-xs sm:text-sm font-black text-[#0F0F0F] dark:text-white">
 {t('promo.applied', { pct: appliedPromo.discountPct, code: appliedPromo.code })}
 {appliedPromo.kind === 'referral' ? (
   <span className="block text-[11px] font-bold opacity-70 mt-0.5">
     {lang === 'ar'
       ? `كود إحالة من متجر ${appliedPromo.referrerStoreName || appliedPromo.referrerSlug || ''} — شكراً لترشيحه ليك!`
       : `Referral code from ${appliedPromo.referrerStoreName || appliedPromo.referrerSlug || 'a Sketch Order store'}.`}
   </span>
 ) : null}
 </span>
 <button type="button" onClick={() => { setAppliedPromo(null); setPromoInput(''); setPromoError(''); }} className="text-xs font-black text-[#0F0F0F] dark:text-white hover:underline shrink-0">
 {t('promo.remove')}
 </button>
 </div>
 ) : (
 <div className="flex gap-2">
 <input
 id="order-promo-code"
 name="promo-code"
 type="text"
 autoComplete="off"
 maxLength={32}
 dir="ltr"
 value={promoInput}
 onChange={(e) => { setPromoInput(e.target.value.toUpperCase()); setPromoError(''); }}
 placeholder={t('promo.placeholder')}
 className="flex-1 min-w-0 p-2.5 text-base tabular-nums font-bold border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-2 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white focus:outline-hidden uppercase"
 />
 <button type="button" disabled={promoChecking || !promoInput.trim()} onClick={() => void handleApplyPromo()} className="btn-sketch btn-sketch-primary dark:bg-[#C2410C]! dark:hover:bg-[#9A3412]! dark:text-white! px-4 text-sm font-heading disabled:opacity-50 shrink-0">
 {promoChecking ? t('promo.checking') : t('promo.apply')}
 </button>
 </div>
 )}
 {promoError ? (
 <p className="text-xs text-red-600 dark:text-red-400 font-bold mt-1.5 flex items-center gap-1">
 <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {promoError}
 </p>
 ) : null}
 </div>

 {/* Price Summary Box */}
 <div className="p-3.5 border-2 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#1C1C1C] sketch-border-1">
 {promoTotals && appliedPromo ? (
 <div className="space-y-1 text-sm font-bold text-[#0F0F0F]/80 dark:text-white/70 pb-2 mb-2 border-b border-dashed border-[#0F0F0F]/30 dark:border-[#333333]">
 <div className="flex items-center justify-between">
 <span>{t('promo.originalPrice')}</span>
 <span className="tabular-nums line-through tabular-nums">{formatCurrency(promoTotals.originalEgp, lang === 'en' ? 'en' : 'ar')}</span>
 </div>
 <div className="flex items-center justify-between text-[#C2410C] dark:text-[#E88B4D]">
 <span>{t('promo.discountLine', { code: appliedPromo.code })}</span>
 <span className="tabular-nums">-{formatCurrency(promoTotals.discountAmountEgp, lang === 'en' ? 'en' : 'ar')}</span>
 </div>
 </div>
 ) : null}
 <div className="flex items-center justify-between">
 <div>
 <span className="text-xs font-bold text-[#0F0F0F]/70 dark:text-white/60">{promoTotals ? t('promo.totalAfter') : t('order.110')}</span>
 <div className="text-xl font-black font-heading text-[#C2410C] dark:text-[#E88B4D]">
 {totalPriceDisplay}
 </div>
 </div>
 <div className="text-right">
 <span className="text-xs font-black text-[#0F0F0F]/70 dark:text-white/70 bg-black/[0.04] dark:bg-white/[0.06] px-2 py-0.5 rounded-sm border border-black/15 dark:border-white/20">{t('order.111')}</span>
 </div>
 </div>
 </div>

 {/* M3 submit stage line — appears immediately on submit */}
 {isSubmitting && (
 <div
   aria-live="polite"
   className="flex items-center justify-center gap-2 p-3 border-2 border-[#D9722B] sketch-border-2 bg-[#D9722B]/[0.07] text-sm font-black text-[#0F0F0F] dark:text-white"
 >
 <Loader2 className="w-5 h-5 animate-spin text-[#C2410C] dark:text-[#E88B4D] shrink-0" />
 <span>{submitStageLabel}</span>
 </div>
 )}

 {/* M3 failure: exact reason + retry + WhatsApp — never fake success */}
 {submitStage === 'error' && submitError && (
 <div className="p-3.5 border-2 border-red-600 sketch-border-2 bg-red-50 dark:bg-red-950/40 space-y-2.5">
 <p className="text-sm font-black text-red-700 dark:text-red-300 flex items-start gap-1.5">
 <AlertCircle className="w-5 h-5 shrink-0" />
 <span>{lang === 'ar' ? 'لم يُرسل طلبك بعد — ' : 'Your order was not sent yet — '}{submitError}</span>
 </p>
 {submitErrorDetail && (
 <details className="text-[11px] font-bold text-red-700/90 dark:text-red-300/90">
 <summary className="cursor-pointer select-none font-black">{lang === 'ar' ? 'تفاصيل إضافية عن الخطأ' : 'More error details'}</summary>
 <pre dir="ltr" className="mt-1.5 p-2 rounded-lg bg-white/70 dark:bg-black/30 border border-red-300/60 dark:border-red-800 whitespace-pre-wrap break-words text-left tabular-nums text-[10px] leading-relaxed max-h-40 overflow-y-auto">{submitErrorDetail}</pre>
 </details>
 )}
 <div className="flex flex-col sm:flex-row gap-2">
 <button
 type="button"
 aria-disabled={!turnstileReady || (brandUploadMayBeNeeded && !brandTurnstileReady)}
 onClick={() => {
   if (!turnstileReady || (brandUploadMayBeNeeded && !brandTurnstileReady)) {
     setSubmitError(lang === 'ar' ? 'استنى ثواني لحد ما التحقق الأمني يخلص، وبعدين دوس إعادة المحاولة.' : 'Wait a few seconds for the security check, then tap retry.');
     return;
   }
   void handleSubmit();
 }}
 className={`btn-sketch btn-sketch-primary dark:bg-[#C2410C]! dark:hover:bg-[#9A3412]! dark:text-white! min-h-11 flex-1 text-sm py-2.5 font-heading ${!turnstileReady ? 'opacity-70' : ''}`}
 >
 {lang === 'ar' ? '↻ إعادة المحاولة الآن' : '↻ Retry now'}
 </button>
 {ADMIN_WHATSAPP_NUMBER ? (
 <button
 type="button"
 onClick={handleSendToWhatsApp}
 className="btn-sketch flex-1 text-sm py-2.5 font-heading"
 >
 {lang === 'ar' ? 'متابعة فورية عبر الواتساب' : 'Follow up instantly on WhatsApp'}
 </button>
 ) : null}
 </div>
 </div>
 )}

 <TurnstileWidget
   action="order_submit"
   onToken={(token) => {
     turnstileTokenRef.current = token;
     setTurnstileReady(Boolean(token));
   }}
   resetRef={turnstileResetRef}
   theme="auto"
   language={lang}
   className="flex justify-center"
 />
 {brandUploadMayBeNeeded ? (
   <TurnstileWidget
     action="brand_preview_upload"
     onToken={(token) => {
       brandTurnstileTokenRef.current = token;
       setBrandTurnstileReady(Boolean(token));
     }}
     resetRef={brandTurnstileResetRef}
     theme="auto"
     language={lang}
     className="flex justify-center"
   />
 ) : null}

 {/* Module 4: required terms acceptance */}
 <div>
 <label data-order-field="terms" className="flex items-start gap-2.5 p-3 border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-2 bg-white dark:bg-[#1C1C1C] cursor-pointer">
 <input
 type="checkbox"
 checked={termsAccepted}
 onChange={(e) => {
   setTermsAccepted(e.target.checked);
   if (e.target.checked) {
     setStepErrors((prev) => {
       const next = { ...prev };
       delete next.terms;
       return next;
     });
   }
 }}
 className="mt-0.5 w-5 h-5 shrink-0 accent-[#D9722B]"
 aria-required="true"
 />
 <span className="text-xs sm:text-sm font-bold leading-relaxed text-[#0F0F0F] dark:text-white">
 {lang === 'ar' ? (
   <>
     أوافق على{' '}
     <a href="#/terms" target="_blank" rel="noreferrer" className="font-black underline underline-offset-2 text-[#C2410C] dark:text-[#E88B4D]" onClick={(e) => e.stopPropagation()}>
       الشروط والأحكام
     </a>{' '}
     و
     <a href="#/privacy" target="_blank" rel="noreferrer" className="font-black underline underline-offset-2 text-[#C2410C] dark:text-[#E88B4D]" onClick={(e) => e.stopPropagation()}>
       سياسة الخصوصية
     </a>
   </>
 ) : (
   <>
     I agree to the{' '}
     <a href="#/terms" target="_blank" rel="noreferrer" className="font-black underline underline-offset-2 text-[#C2410C] dark:text-[#E88B4D]" onClick={(e) => e.stopPropagation()}>
       Terms &amp; Conditions
     </a>{' '}
     and{' '}
     <a href="#/privacy" target="_blank" rel="noreferrer" className="font-black underline underline-offset-2 text-[#C2410C] dark:text-[#E88B4D]" onClick={(e) => e.stopPropagation()}>
       Privacy Policy
     </a>
   </>
 )}
 </span>
 </label>
 {stepErrors.terms ? (
   <p className="text-xs font-black text-red-600 dark:text-red-400 mt-1.5" role="alert">{stepErrors.terms}</p>
 ) : null}
 </div>

 {/* Step 3 Actions (Back & Submit) */}
 <div className="pt-2 flex items-center gap-2">
 <button
 type="button"
 disabled={isSubmitting}
 onClick={() => {
 playClick();
 setCurrentStep(2);
 }}
 className="btn-sketch w-1/3 text-xs sm:text-sm py-3 font-heading flex items-center justify-center gap-1.5 disabled:opacity-40"
 >
 <ArrowRight className={`w-4 h-4 ${lang === 'en' ? 'rotate-180' : ''}`} />
 <span>{t('order.090')}</span>
 </button>

 <button
 type="submit"
 disabled={isSubmitting || receiptCompressing}
 aria-disabled={!termsAccepted || !turnstileReady || (brandUploadMayBeNeeded && !brandTurnstileReady)}
 onClick={(e) => {
   // UX24: never a silent dead CTA — name the blocker + scroll to it.
   if (!termsAccepted) {
     e.preventDefault();
     const errors = { terms: lang === 'ar' ? 'لازم توافق على الشروط والأحكام عشان تكمل الطلب.' : 'Please accept the Terms & Conditions to complete your order.' };
     setStepErrors(errors);
     focusFirstError(errors);
   } else if (!receiptBase64 || !receiptFile) {
     e.preventDefault();
     const errors = { receipt: t(selectedPaymentMethod === 'vodafone_cash' ? 'order.166' : 'order.043') };
     setStepErrors(errors);
     focusFirstError(errors);
   } else if (!turnstileReady || (brandUploadMayBeNeeded && !brandTurnstileReady)) {
     e.preventDefault();
     setSubmitError(lang === 'ar' ? 'استنى ثواني لحد ما التحقق الأمني يخلص، وبعدين دوس تأكيد الطلب.' : 'Wait a few seconds for the security check, then tap confirm.');
     setSubmitStage('error');
   }
 }}
 className={`btn-sketch btn-sketch-primary dark:bg-[#C2410C]! dark:hover:bg-[#9A3412]! dark:text-white! w-2/3 text-sm sm:text-base py-3.5 -rotate-1 font-heading flex items-center justify-center gap-2 disabled:opacity-50 ${!termsAccepted || !turnstileReady ? 'opacity-70' : ''}`}
 >
 {isSubmitting ? (
   <Loader2 className="w-4 h-4 animate-spin" />
 ) : (
   <Send className="w-4 h-4" />
 )}
 <span className="min-w-0 break-words text-center">{isSubmitting ? submitStageLabel : t('order.112')}</span>
 </button>
 </div>

 <div className="text-[11px] text-center text-[#0F0F0F]/70 dark:text-white/60 pt-1 font-bold">{t('order.113')}</div>

 </div>
 )}

 </div>
 {/* UX24 sticky footer: plan + total + CTA always reachable */}
 <div data-order-sticky-footer className="z-20 flex shrink-0 items-center gap-2 border-t-2 border-[#141517] bg-[#FAF9F6]/95 px-5 pt-2.5 pb-[calc(10px+env(safe-area-inset-bottom))] backdrop-blur dark:border-[#333333] dark:bg-[#1C1C1C]/95 sm:px-7">
   <div className="min-w-0 flex-1">
     <div className="truncate text-[11px] font-black text-[#0F0F0F]/70 dark:text-white/70">{currentPlan.name}{pricingState.status !== 'ready' ? (lang === 'ar' ? ' • سعر مؤقت' : ' • provisional price') : ''}</div>
     <div className="whitespace-nowrap text-base font-black tabular-nums text-[#C2410C] dark:text-[#E88B4D]">{totalPriceDisplay}</div>
   </div>
   {currentStep > 1 && (
     <button type="button" onClick={() => { playClick(); setCurrentStep((currentStep - 1) as 1 | 2 | 3); }} className="btn-sketch min-h-11 shrink-0 px-3 py-2.5 text-xs font-heading">
       {t('order.090')}
     </button>
   )}
   <button
     type="button"
     disabled={isSubmitting || receiptCompressing}
     onClick={() => {
       if (currentStep === 1) handleGoToStep2();
       else if (currentStep === 2) handleGoToStep3();
       else void handleSubmit();
     }}
     className="btn-sketch btn-sketch-primary dark:bg-[#C2410C]! dark:hover:bg-[#9A3412]! dark:text-white! min-h-11 shrink-0 px-4 py-2.5 text-sm font-heading disabled:opacity-50"
   >
     {currentStep === 3 ? (isSubmitting ? submitStageLabel : t('order.112')) : t(currentStep === 1 ? 'order.076' : 'order.091')}
   </button>
 </div>
 </form>
 ) : (
 /* ======================================================== */
 /* VIEW 2: SUCCESS WITH APPROVED RUBBER STAMP (5% REDUCED) */
 /* ======================================================== */
 <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 text-center space-y-4 animate-in zoom-in-95 duration-300 sm:px-7">
 <h3 className="text-xl sm:text-2xl font-black font-heading text-[#0F0F0F] dark:text-white leading-relaxed">
 {lang === 'ar' ? 'تم إرسال طلبك بنجاح — قيد المراجعة' : 'Your order was sent — under review'}{' '}
 <span className="tabular-nums text-[#C2410C] dark:text-[#E88B4D]" dir="ltr">
   #{generatedOrderId}
 </span>
 </h3>
 
 {/* Rubber Stamp Card - Scaled to 0.95 for comfortable breathing room */}
 <div className="inline-block border-4 border-[#0F0F0F] dark:border-[#3A3A3A] p-4 sm:p-5 sketch-border-2 bg-white dark:bg-[#1C1C1C] animate-stamp sketch-shadow-lg rotate-[-2.5deg] scale-[0.95] max-w-md mx-auto">
 <div className="flex items-center justify-center gap-2 mb-2 border-b-2 border-[#0F0F0F] dark:border-[#333333] pb-1.5">
 <img src={mascotImg} alt={t('hero.007')} className="w-6 h-6 rounded-full" />
 <span className="text-xs font-black text-[#0F0F0F] dark:text-white">{t('order.114')}</span>
 </div>
 <div className="text-2xl sm:text-3xl font-black font-heading text-[#0F0F0F] dark:text-white tracking-tight">
 <span dir="ltr">#{generatedOrderId}</span> <Check className="w-6 h-6 inline text-[#C2410C] dark:text-[#E88B4D]" />
 </div>
 <div className="text-xs font-bold mt-2 text-[#0F0F0F]/80 dark:text-white/70">
 {t('order.158', { date: stampDate, plan: currentPlan.name, price: authoritativeAmount != null ? formatCurrency(authoritativeAmount, lang === 'en' ? 'en' : 'ar') : totalPriceDisplay })}
 </div>
 <div className="text-xs tabular-nums font-bold mt-2 text-[#C2410C] dark:text-[#E88B4D] bg-black/[0.04] dark:bg-white/[0.06] py-1 px-3 rounded-md border border-black/15 dark:border-[#D9722B] break-all" dir="ltr">
 https://{SITE_HOST}/store/{cleanSubdomain}
 </div>
 {formData.customerEmail && (
   <div className="text-[11px] font-bold mt-2 text-[#0F0F0F] dark:text-white bg-black/[0.04] dark:bg-white/[0.06] py-1 px-3 rounded-md border border-black/15 dark:border-white/20 flex flex-wrap items-center justify-center gap-1.5" dir="ltr">
     <span className="break-all min-w-0">{formData.customerEmail}</span>
     {formData.isGoogleVerified ? (
       <span className="text-[10px] inline-flex items-center gap-1 shrink-0 whitespace-nowrap"><Check className="w-3 h-3" />{t('order.115')}</span>
     ) : (
       <span className="text-[10px] shrink-0">{t('order.116')}</span>
     )}
   </div>
 )}
 </div>

 {notifyWarning ? (
 <div className="max-w-md mx-auto p-3 rounded-xl border-2 border-[#D9722B] bg-[#D9722B]/[0.07] text-[#0F0F0F] dark:text-white text-xs font-bold">
 {notifyWarning}
 </div>
 ) : null}

 <div className="space-y-1.5 px-2">
 <p className="text-xs sm:text-sm font-bold text-[#0F0F0F]/80 dark:text-white/70 max-w-md mx-auto leading-relaxed">
 {t('order.160', { store: formData.storeName })} <strong className="text-[#C2410C] dark:text-[#E88B4D] tabular-nums" dir="ltr">({formData.customerEmail})</strong>{' '}{t('order.117')}</p>
 </div>

 <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
 <button
 onClick={handleOpenMySites}
 className="btn-sketch btn-sketch-primary dark:bg-[#C2410C]! dark:hover:bg-[#9A3412]! dark:text-white! w-full sm:w-auto text-xs sm:text-sm py-2.5 px-6 -rotate-1 flex items-center justify-center gap-2"
 >
 <span>{lang === 'ar' ? 'متابعة حالة متجري في «متاجري» ←' : 'Track my store in “My stores” →'}</span>
 </button>

 {ADMIN_WHATSAPP_NUMBER ? (
 <button
 onClick={handleSendToWhatsApp}
 className="btn-sketch w-full sm:w-auto text-xs sm:text-sm py-2.5 px-5 rotate-1 flex items-center justify-center gap-2"
 >
 <span>{lang === 'ar' ? 'متابعة فورية عبر الواتساب' : 'Follow up instantly on WhatsApp'}</span>
 <Send className="w-4 h-4" />
 </button>
 ) : null}
 </div>
 <button
 onClick={() => {
 playClick();
 onClose();
 }}
 className="text-xs font-bold text-[#0F0F0F]/60 dark:text-white/60 hover:underline"
 >{t('order.119')}</button>

 </div>
 )}

 {/* ======================================================== */}
 {/* GOOGLE SIGN-IN INTERACTIVE MODAL                         */}
 {/* ======================================================== */}
 {isGoogleModalOpen && (
   <div className="fixed inset-0 z-60 flex justify-center overflow-y-auto overscroll-contain p-4 bg-black/80 backdrop-blur-xs animate-fadeIn">
     <div className="relative max-w-md w-full m-auto bg-[#FAF9F6] dark:bg-[#111111] [font-family:Cairo,sans-serif] rounded-3xl border-3 border-[#0F0F0F] dark:border-[#333333] p-6 shadow-2xl space-y-4">
       {/* Modal Header */}
       <div className="flex items-center justify-between border-b border-black/15 dark:border-[#262626] pb-3">
         <div className="flex items-center gap-2">
           <GoogleGIcon />
           <h3 className="font-heading font-black text-base sm:text-lg text-[#0F0F0F] dark:text-white">
             {t('order.059')}
           </h3>
         </div>
         <button
           onClick={() => setIsGoogleModalOpen(false)}
           className="p-1 rounded-xl hover:bg-black/[0.04] dark:hover:bg-[#262626] text-[#0F0F0F]/40 hover:text-[#0F0F0F]/65 dark:hover:text-white"
         >
           <X className="w-5 h-5" />
         </button>
       </div>

       {/* Sign-in: official GIS button, or unverified manual email */}
         <div className="space-y-4 text-center">
           {/* Official Google Button Render Slot */}
           <div className="space-y-2">
             <div id="google-official-btn-slot" className="flex w-full max-w-full justify-center min-h-[44px] items-center overflow-hidden">
               {!getActiveGoogleClientId() && (
                 <div className="p-3 rounded-xl bg-white dark:bg-[#1C1C1C] border border-black/15 dark:border-white/20 text-xs text-[#0F0F0F] dark:text-white text-right space-y-1.5">
                   <div className="font-black flex items-center gap-1.5 text-[#C2410C] dark:text-[#E88B4D]">
                     <GoogleGIcon />
                     <span>{t('order.122')}</span>
                   </div>
                   <p className="text-[11px] leading-relaxed opacity-90">{lang === 'ar'
                       ? 'تسجيل الدخول بجوجل مش متاح دلوقتي — اكتب بريدك تحت وهنبعتلك عليه رابط متجرك بعد الموافقة.'
                       : 'Google sign-in is unavailable right now — enter your email below and we will send your store link there after approval.'}</p>
                 </div>
               )}
             </div>

             {getActiveGoogleClientId() && (
               <div className="text-[10px] tabular-nums font-bold text-[#0F0F0F] dark:text-white bg-black/[0.04] dark:bg-white/[0.06] py-1 px-2.5 rounded-full inline-flex items-center gap-1">
                 <CheckCircle2 className="w-3 h-3" />
                 <span>{t('order.126')}</span>
               </div>
             )}
           </div>

           <div className="relative border-t border-black/15 dark:border-[#262626] my-2">
             <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-[#FAF9F6] dark:bg-[#111111] px-2 text-[10px] font-bold text-[#0F0F0F]/50 dark:text-white/50 uppercase">{t('order.127')}</span>
           </div>

           <div className="space-y-2.5 text-right">
             <div>
               <p className="text-[11px] font-bold text-[#0F0F0F]/65 dark:text-white/70 leading-relaxed mb-2">{lang === 'ar' ? 'أو اكتب بريدك يدوياً (من غير تسجيل دخول جوجل) — هنستخدمه لإرسال رابط متجرك.' : 'Or enter your email manually (without Google sign-in) — we will use it to send your store link.'}</p>
               <label className="block text-[11px] font-black text-[#0F0F0F]/65 dark:text-white/70 mb-1">{t('order.128')}</label>
               <input
                 type="email"
                 dir="ltr"
                 placeholder="example@gmail.com"
                 value={googleEmailInput}
                 onChange={(e) => setGoogleEmailInput(e.target.value)}
                 className="w-full px-3 py-2 rounded-xl border-2 border-black/15 dark:border-[#333333] bg-white dark:bg-[#1C1C1C] text-xs tabular-nums font-bold text-left focus:border-[#D9722B] outline-hidden"
               />
             </div>

             <div>
               <label className="block text-[11px] font-black text-[#0F0F0F]/65 dark:text-white/70 mb-1">{t('order.129')}</label>
               <input
                 type="text"
                 placeholder={t('order.061')}
                 value={googleNameInput}
                 onChange={(e) => setGoogleNameInput(e.target.value)}
                 className="w-full px-3 py-2 rounded-xl border-2 border-black/15 dark:border-[#333333] bg-white dark:bg-[#1C1C1C] text-xs font-bold text-right focus:border-[#D9722B] outline-hidden"
               />
             </div>

             {googleManualError && (<p className="text-[11px] font-bold text-red-600 dark:text-red-400">{googleManualError}</p>)}
           </div>

           <div className="pt-3 border-t border-black/15 dark:border-[#333333] flex items-center justify-end gap-2">
             <button
               type="button"
               onClick={() => setIsGoogleModalOpen(false)}
               className="px-3.5 py-2 rounded-xl border border-black/15 dark:border-[#333333] text-xs font-bold text-[#0F0F0F]/65 dark:text-white/70 hover:bg-black/[0.04] dark:hover:bg-[#262626]"
             >{t('studio.160')}</button>
             <button
               type="button"
               onClick={() => {
                 handleGoogleSignInConfirm(googleEmailInput, googleNameInput);
               }}
               className="px-4 py-2 rounded-xl bg-[#0F0F0F] hover:opacity-90 dark:bg-white dark:text-[#0F0F0F] text-white text-xs font-black shadow-md flex items-center gap-1.5"
             >
               <Check className="w-4 h-4" />
               <span>{t('order.131')}</span>
             </button>
           </div>
         </div>

     </div>
   </div>
 )}

 {/* Custom plan quote request (M2) — opens instead of checkout */}
 {customQuoteMounted ? (
   <Suspense fallback={null}>
     <CustomQuoteModal
       isOpen={customQuoteOpen}
       onClose={() => {
         setCustomQuoteOpen(false);
         if (quoteFromInitialPlan) onClose();
       }}
     />
   </Suspense>
 ) : null}
 </div>
 </div>
 );
};
