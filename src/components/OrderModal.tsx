import React, { useState, useEffect, useRef } from 'react';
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
 MapPin,
 AlertCircle,
 Mail,
 ExternalLink,
 Settings,
 BadgePercent,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import type { BlueprintFormData, CustomStoreConfig, ClientOrderRequest } from '../types';
import { playStampSlam, playClick, playCashSound } from '../utils/soundEffects';
import { useBodyScrollLock } from '../utils/bodyScrollLock';
import {
  getActiveGoogleClientId,
  saveGoogleClientId,
  initGoogleIdentity,
  renderGoogleOfficialButton,
  getStoredGoogleProfile,
} from '../services/googleAuthService';
import { ADMIN_WHATSAPP_NUMBER } from '../lib/supabase';
import { submitWebsiteOrder } from '../lib/storePersistence';
import { generateOrderId } from '../lib/orderIds';
import { buildAdminNotifyPayload, notifyAdminNewOrder } from '../lib/adminOrderNotify';
import { STUDIO_TEMPLATES, templateDisplayName } from './studioData';
import { InstaPayLogo, VodafoneCashLogo } from './PaymentMethodLogos';
import logoImg from '../assets/sketch-order-logo.png';
import mascotImg from '../assets/sketch-mascot.png';
import { useLanguage, type TFunction } from '../i18n';
import {
  LEGACY_TO_PRICING_ID,
  applyPromo,
  redeemPromoCode,
  usePricingState,
  validatePromoCode,
  type PublishedPlan,
  type PricingPlanId,
} from '../lib/pricingPlans';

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

interface OrderModalProps {
 isOpen: boolean;
 onClose: () => void;
 preselectedFeatures?: string[];
 initialStoreConfig?: CustomStoreConfig | null;
 initialPlan?: 'standard' | 'pro' | 'custom';
}

const getBasePlanInfo = (t: TFunction) => ({
 standard: {
 name: t('order.001'),
 price: 1250,
 priceDisplay: t('order.002'),
 badge: t('order.003'),
 features: [t('order.004'), t('order.005'), t('order.006'), t('order.007')],
 },
 pro: {
 name: t('order.008'),
 price: 2400,
 priceDisplay: t('order.009'),
 badge: t('order.010'),
 features: [t('order.011'), t('order.012'), t('order.013'), t('order.014')],
 },
 custom: {
 name: t('order.015'),
 price: 'custom' as const,
 priceDisplay: t('order.016'),
 badge: t('order.017'),
 features: [t('order.018'), t('order.019'), t('order.020'), t('order.021')],
 },
});

// Admin OS M8: published pricing (admin panel) overrides the base
// price/name here too, so checkout always charges what the pricing
// section shows. Nothing published = the base 1250/2400/custom.
const getPlanInfo = (
 t: TFunction,
 published?: Partial<Record<PricingPlanId, PublishedPlan>>,
 lang = 'ar',
) => {
 const base = getBasePlanInfo(t);
 type PlanInfo = {
   name: string;
   price: number | 'custom';
   priceDisplay: string;
   badge: string;
   features: string[];
 };
 const merged: Record<'standard' | 'pro' | 'custom', PlanInfo> = { ...base };
 (Object.keys(base) as ('standard' | 'pro' | 'custom')[]).forEach((key) => {
   const pub = published?.[LEGACY_TO_PRICING_ID[key]];
   if (!pub) return;
   const price = pub.isCustomPrice ? ('custom' as const) : (pub.currentPriceEgp ?? base[key].price);
   merged[key] = {
     ...base[key],
     name: lang === 'ar' && pub.nameAr ? pub.nameAr : base[key].name,
     price,
     priceDisplay:
       typeof price === 'number'
         ? `${price.toLocaleString('en-US')} ج.م`
         : lang === 'ar' && pub.customPriceLabelAr
           ? pub.customPriceLabelAr
           : base[key].priceDisplay,
   };
 });
 return merged;
};

// Payment numbers — given explicitly by Kareem (InstaPay 2026-11-29,
// Vodafone Cash 2026-12-06; the Vodafone Cash number is the same as his
// WhatsApp number). These are the ONLY payment methods: InstaPay +
// Vodafone Cash (this supersedes the old "InstaPay only" rule).
const INSTAPAY_NUMBER = '01116610361';
const INSTAPAY_LINK = 'https://www.instapay.eg/';
const VODAFONE_CASH_NUMBER = '01090678070';
// Receipt preview only in browser, max 2MB. Do NOT persist large base64 in localStorage; upload to storage in Phase 2.
const RECEIPT_MAX_BYTES = 2 * 1024 * 1024;

export const OrderModal: React.FC<OrderModalProps> = ({
 isOpen,
 onClose,
 preselectedFeatures = [],
 initialStoreConfig = null,
 initialPlan = 'pro',
}) => {
  const { t, lang } = useLanguage();
  const pricingState = usePricingState();

 // Wizard Step state: 1, 2, or 3
 const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);

 // Check stored Google account
 const storedGoogle = (() => {
   try {
     const raw = localStorage.getItem('sketch_customer_google_account');
     return raw ? JSON.parse(raw) : null;
   } catch {
     return null;
   }
 })();

 // Business field: one short word per option (the user asked for no long
 // phrases). The niche of a Studio draft maps onto the same words; anything
 // without a matching word falls back to 'أخرى' so the client types it.
 const NICHE_TO_FIELD: Record<string, string> = {
 sneakers: t('order.022'),
 streetwear: t('order.023'),
 fashion: t('order.023'),
 modest: t('order.023'),
 shoes: t('order.023'),
 coffee: t('order.024'),
 food: t('order.024'),
 tech: t('order.025'),
 electronics: t('order.025'),
 furniture: t('order.026'),
 decor: t('order.026'),
 beauty: t('order.027'),
 watches: t('order.028'),
 kids: t('order.029'),
 perfume: t('order.028'),
 bakery: t('order.024'),
 skincare: t('order.027'),
 skate: t('order.022'),
 bikes: t('order.022'),
 tea: t('order.024'),
 denim: t('order.023'),
 handmade: t('order.030'),
 pets: t('order.030'),
 };
 const [customStoreType, setCustomStoreType] = useState('');

 const [formData, setFormData] = useState<BlueprintFormData>({
 fullName: storedGoogle?.name || '',
 customerEmail: storedGoogle?.email || '',
 isGoogleVerified: !!storedGoogle,
 googleProfile: storedGoogle || undefined,
 storeName: initialStoreConfig ? initialStoreConfig.storeName : '',
 storeType: initialStoreConfig
 ? NICHE_TO_FIELD[initialStoreConfig.niche] || t('order.030')
 : t('order.023'),
 whatsapp: initialStoreConfig ? initialStoreConfig.whatsappNumber : '',
 governorate: initialStoreConfig ? initialStoreConfig.governorate : t('order.031'),
 paymentMethod: t('order.032'),
 selectedPlan: initialPlan,
 notes: initialStoreConfig
 ? t('order.139', { template: initialStoreConfig.templateId, domain: initialStoreConfig.customDomain })
 : '',
 selectedFeatures: preselectedFeatures,
 customStoreConfig: initialStoreConfig || undefined,
 });

 // Effective field value: the one word, or the typed text when 'أخرى' is
 // picked. This is what flows into the order (WhatsApp message) exactly
 // as the old long value did.
 const effectiveStoreType =
 formData.storeType === t('order.030') ? customStoreType.trim() || t('order.030') : formData.storeType;

 // Google Sign-In state & Modal
 const [isGoogleModalOpen, setIsGoogleModalOpen] = useState<boolean>(false);
 const [googleModalTab, setGoogleModalTab] = useState<'signin' | 'credentials'>('signin');
 const [googleEmailInput, setGoogleEmailInput] = useState<string>(storedGoogle?.email || '');
 const [googleNameInput, setGoogleNameInput] = useState<string>(storedGoogle?.name || '');
 const [googleClientIdInput, setGoogleClientIdInput] = useState<string>(getActiveGoogleClientId());
 const [googleConfigSaved, setGoogleConfigSaved] = useState<boolean>(false);

 const handleGoogleSignInConfirm = (email: string, name: string, picture?: string) => {
   playCashSound();
   const profile = {
     name: name.trim() || t('order.033'),
     email: email.trim().toLowerCase(),
     picture:
       picture ||
       `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name || email)}&backgroundColor=d9722b`,
   };
   try {
     localStorage.setItem('sketch_customer_google_account', JSON.stringify(profile));
   } catch {}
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

   const timer = setTimeout(() => {
     initGoogleIdentity((profile) => {
       handleGoogleSignInConfirm(profile.email, profile.name, profile.picture);
     }, activeId);

     const modalBtnSlot = document.getElementById('google-official-btn-slot');
     if (modalBtnSlot) {
       modalBtnSlot.innerHTML = '';
       renderGoogleOfficialButton(modalBtnSlot, {
         theme: 'outline',
         size: 'large',
         text: 'signin_with',
         width: 280,
         locale: lang,
       });
     }
   }, 350);

   return () => clearTimeout(timer);
 }, [isGoogleModalOpen, currentStep, googleConfigSaved, lang]);

 const handleGoogleSignOut = () => {
   playClick();
   try {
     localStorage.removeItem('sketch_customer_google_account');
   } catch {}
   setFormData((prev) => ({
     ...prev,
     customerEmail: '',
     isGoogleVerified: false,
     googleProfile: undefined,
   }));
 };

 const [isSubmitted, setIsSubmitted] = useState<boolean>(false);
 const [stampDate, setStampDate] = useState<string>('');
 const [receiptBase64, setReceiptBase64] = useState<string | null>(null);
 const [receiptFile, setReceiptFile] = useState<File | null>(null);
 const [receiptFileName, setReceiptFileName] = useState<string>('');
 const [receiptError, setReceiptError] = useState<string>('');
 const [submitWarning, setSubmitWarning] = useState<string>('');
 const [desiredSubdomain, setDesiredSubdomain] = useState<string>('');
 const [generatedOrderId, setGeneratedOrderId] = useState<string>('');
 const [copiedField, setCopiedField] = useState<'instapay' | 'vodafone_cash' | null>(null);
 const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'instapay' | 'vodafone_cash'>('instapay');
 const [stepErrors, setStepErrors] = useState<{ [key: string]: string }>({});
 // Admin OS M8 promo code (step 3). Applied promo discounts the real
 // order total and is recorded on the saved order; used_count is
 // incremented only after a real order saves (never in demo checkout,
 // which is a different component and never touches promo codes).
 const [promoInput, setPromoInput] = useState('');
 const [appliedPromo, setAppliedPromo] = useState<{ code: string; discountPct: number } | null>(null);
 const [promoError, setPromoError] = useState('');
 const [promoChecking, setPromoChecking] = useState(false);

 useEffect(() => {
 if (initialStoreConfig) {
 setFormData((prev) => ({
 ...prev,
 storeName: initialStoreConfig.storeName || prev.storeName,
 whatsapp: initialStoreConfig.whatsappNumber || prev.whatsapp,
 governorate: initialStoreConfig.governorate || prev.governorate,
 notes: t('order.139', { template: initialStoreConfig.templateId, domain: initialStoreConfig.customDomain }),
 customStoreConfig: initialStoreConfig,
 }));
 if (initialStoreConfig.customDomain) {
 // customDomain is a full working link (https://sketchorder.vercel.app/#/store/<sub>)
 // or a legacy "<sub>.sketchorder.store" value — extract the subdomain either way.
 const fromLink = initialStoreConfig.customDomain.split('#/store/').pop() || initialStoreConfig.customDomain;
 setDesiredSubdomain(fromLink.split(/[/?#]/)[0].replace(/\..+$/, ''));
 }
 }
 }, [initialStoreConfig]);

 useEffect(() => {
 if (initialPlan) {
 setFormData((prev) => ({ ...prev, selectedPlan: initialPlan }));
 }
 }, [initialPlan]);

 // Lock scrolling only while the modal is actually open. The component
 // stays mounted (it returns null when closed), so locking
 // unconditionally would lock the whole page from the moment it loads.
 useBodyScrollLock(isOpen);

 // Scroll the modal overlay back to the top whenever it opens or the step
 // changes, so the header and the step indicator are always reachable.
 // The overlay is the only scroller (the panel has no max-height of its
 // own): on iOS Safari a second inner scroller inside a fixed overlay
 // swallows the touch and the modal cannot be scrolled down at all.
 const overlayRef = useRef<HTMLDivElement>(null);
 useEffect(() => {
 overlayRef.current?.scrollTo({ top: 0 });
 }, [isOpen, currentStep, isSubmitted]);

 if (!isOpen) return null;

 const currentPlan = getPlanInfo(t, pricingState.plans, lang)[formData.selectedPlan];
 const promoTotals =
   appliedPromo && typeof currentPlan.price === 'number'
     ? applyPromo(currentPlan.price, appliedPromo.discountPct)
     : null;
 const totalPriceDisplay = promoTotals
   ? `${promoTotals.totalEgp.toLocaleString('en-US')} ج.م`
   : currentPlan.priceDisplay;
 const handleApplyPromo = async () => {
   if (typeof currentPlan.price !== 'number') {
     setPromoError(t('promo.customPlan'));
     return;
   }
   setPromoChecking(true);
   setPromoError('');
   const result = await validatePromoCode(promoInput);
   setPromoChecking(false);
   if (result.status === 'ok' && result.discountPct !== null) {
     setAppliedPromo({ code: result.code, discountPct: result.discountPct });
     playCashSound();
     return;
   }
   setAppliedPromo(null);
   setPromoError(
     t(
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

 // Subdomain sanitization
 const cleanSubdomain = desiredSubdomain.trim()
 ? desiredSubdomain.trim().toLowerCase().replace(/[^a-z0-9-]/g, '')
 : formData.storeName.trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'mybrand';

 // Copy helper with feedback
 const handleCopyText = (text: string, type: 'instapay' | 'vodafone_cash') => {
 setSelectedPaymentMethod(type); // Copying a number picks that payment method.
 navigator.clipboard.writeText(text);
 playCashSound();
 setCopiedField(type);
 setTimeout(() => {
 setCopiedField(null);
 }, 2500);
 };

 // Receipt is REQUIRED. Preview only in browser, max 2MB. Upload to storage in Phase 2; never persist large base64 in localStorage.
const handleReceiptUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
 const file = e.target.files?.[0];
 if (!file) return;
 if (!file.type.startsWith('image/')) { setReceiptError(t('order.034')); return; }
 if (file.size > RECEIPT_MAX_BYTES) { setReceiptError(t('order.035')); return; }
 setReceiptError('');
 setReceiptFileName(file.name);
 setReceiptFile(file);
 const reader = new FileReader();
 reader.onloadend = () => {
 setReceiptBase64(reader.result as string);
 playClick();
 };
 reader.readAsDataURL(file);
 };

 // Step 1 Validation
 const validateStep1 = () => {
 const errors: { [key: string]: string } = {};
 if (!formData.storeName.trim()) {
 errors.storeName = t('order.036');
 }
 if (!cleanSubdomain.trim()) {
 errors.subdomain = t('order.037');
 }
 setStepErrors(errors);
 return Object.keys(errors).length === 0;
 };

 // Step 2 Validation (WhatsApp regex for Egypt + Verified Email)
 const validateStep2 = () => {
 const errors: { [key: string]: string } = {};
 if (!formData.fullName.trim()) {
 errors.fullName = t('order.038');
 }
 const cleanPhone = formData.whatsapp.replace(/\D/g, '');
 const isEgyptianPhone = /^(010|011|012|015)[0-9]{8}$/.test(cleanPhone) || /^201[0-9]{9}$/.test(cleanPhone);
 if (!formData.whatsapp.trim()) {
 errors.whatsapp = t('order.039');
 } else if (!isEgyptianPhone && cleanPhone.length < 10) {
 errors.whatsapp = t('order.040');
 }
 const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
 if (!formData.customerEmail || !formData.customerEmail.trim()) {
 errors.customerEmail = t('order.041');
 } else if (!emailRegex.test(formData.customerEmail.trim())) {
 errors.customerEmail = t('order.042');
 }
 setStepErrors(errors);
 return Object.keys(errors).length === 0;
 };

 const handleGoToStep2 = () => {
 playClick();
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

 const handleSubmit = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!receiptBase64) {
 setStepErrors({ receipt: t(selectedPaymentMethod === 'vodafone_cash' ? 'order.166' : 'order.043') });
 return;
 }
 playStampSlam();

 const orderId = generateOrderId('SK');
 setGeneratedOrderId(orderId);

 const fullSubdomain = cleanSubdomain;

 // Save the order so it appears in the Owner Admin Dashboard.
 // Phase 2: Supabase first (order row + receipt upload); on any failure
 // the order is saved to localStorage instead and a warning is shown.
 const newOrder: ClientOrderRequest = {
 id: orderId,
 createdAt: new Date().toLocaleString('ar-EG'),
 clientName: formData.fullName,
 customerEmail: formData.customerEmail,
 isGoogleVerified: formData.isGoogleVerified,
 whatsappNumber: formData.whatsapp,
 brandName: formData.storeName,
 subdomain: fullSubdomain,
 selectedPlan: formData.selectedPlan,
 planName: currentPlan.name,
 amount: promoTotals ? promoTotals.totalEgp : currentPlan.price,
 promoCode: promoTotals && appliedPromo ? appliedPromo.code : undefined,
 originalAmount: promoTotals ? promoTotals.originalEgp : undefined,
 discountPct: promoTotals && appliedPromo ? appliedPromo.discountPct : undefined,
 templateId: initialStoreConfig ? initialStoreConfig.templateId : 'kaira-fashion',
 templateName: initialStoreConfig ? initialStoreConfig.storeName : t('order.044'),
 paymentMethod: selectedPaymentMethod, // The method the client actually picked (row tap or number copy).
 // NOTE: the receipt base64 is deliberately NOT stored on the order.
 // The in-browser preview uses the receiptBase64 state transiently;
 // in Supabase mode only the Storage path is stored (receipt_path),
 // and the local fallback keeps just the file name — a base64 receipt
 // would bloat localStorage and leak the image into every saved copy.
 receiptImageName: receiptFileName || undefined,
    receiptUploadedAt: new Date().toISOString(),
 // The governorate the client picked — approval stamps it into the
 // deployed store (it also rides inside customStoreConfig so it
 // survives the Supabase round-trip; see storePersistence.ts).
 governorate: formData.governorate,
 notes: formData.notes,
 status: 'pending_review',
 // The Studio draft config (template, products, accent, colorSchemeId):
 // persisted to website_orders.store_config so approval can carry the
 // color-scheme choice into the deployed store.
 customStoreConfig: formData.customStoreConfig
   ? { ...formData.customStoreConfig, governorate: formData.governorate }
   : undefined,
 };

 const result = await submitWebsiteOrder(newOrder, receiptFile);
 // Real order saved (cloud or local fallback): count the promo use.
 // This is the ONLY redeem call site — demo/tenant checkout
 // simulation never increments or writes promo state.
 if (promoTotals && appliedPromo) {
   void redeemPromoCode(appliedPromo.code);
 }
 if (result.error) {
 setSubmitWarning(t('order.045'));
 } else {
 setSubmitWarning('');
 }
 // Admin OS: notify the platform admin by email (fire-and-forget —
 // a failed/unconfigured email service never blocks or loses the
 // order; the admin inbox badge + retry cover failures). This is a
 // real website order only; demo/tenant checkout never calls this.
 const templateMeta = STUDIO_TEMPLATES.find((tpl) => tpl.id === newOrder.templateId);
 void notifyAdminNewOrder(
   buildAdminNotifyPayload(
     newOrder,
     templateMeta ? templateDisplayName(templateMeta.nameEn) : newOrder.templateId,
   ),
 );
 window.dispatchEvent(new Event('sketch_order_new_request'));

 // Remember this client on the device so the navbar "مواقعي" menu can
 // list their stores (loaded by owner email from Supabase when configured,
 // or from the local stores record otherwise).
 try {
   if (formData.customerEmail?.trim()) {
     localStorage.setItem('sketch_client_email', formData.customerEmail.trim());
   }
   if (!localStorage.getItem('sketch_logged_merchant')) {
     localStorage.setItem('sketch_logged_merchant', fullSubdomain);
   }
 } catch {}

 // (Vercel domain auto-provisioning removed: the browser stub is disabled
 // in Phase 2 — stores live at sketchorder.vercel.app/#/store/<name>.)

 confetti({
 particleCount: 90,
 spread: 75,
 origin: { y: 0.6 },
 colors: ['#3F3F46', '#10B981', '#FFBD24', '#0F172A'],
 shapes: ['square', 'circle'],
 });

 setStampDate(new Date().toLocaleDateString('ar-EG'));
 setIsSubmitted(true);
 };

 const handleSendToWhatsApp = () => {
 playClick();
 const domainPart = `\n${t('order.140', { subdomain: cleanSubdomain })}`;
 const templatePart = initialStoreConfig ? `\n${t('order.141', { template: initialStoreConfig.templateId })}` : '';
 const receiptPart = receiptBase64 ? `\n${t('order.142', { file: receiptFileName || '—' })}` : '';
 const emailPart = formData.customerEmail
   ? `\n${t('order.143', { email: formData.customerEmail })}`
   : '';
 const message = `${t('order.144')} 
${t('order.145')} (${generatedOrderId}):
- ${t('order.146')}: ${currentPlan.name} (${totalPriceDisplay})${appliedPromo && promoTotals ? `\n- ${t('promo.discountLine', { code: appliedPromo.code })}: -${promoTotals.discountAmountEgp.toLocaleString('en-US')} ج.م (${appliedPromo.discountPct}٪)` : ''}
- ${t('order.147')}: ${formData.fullName}${emailPart}
- ${t('order.148')}: ${formData.storeName}
- ${t('order.149')}: ${effectiveStoreType}
- ${t('order.150')}: ${formData.governorate}${domainPart}${templatePart}
- ${t('order.151')}: ${selectedPaymentMethod === 'vodafone_cash' ? t('studio.002') : t('order.032')}${receiptPart}
- ${t('order.152')}: ${formData.whatsapp}
- ${t('order.153')}: ${formData.notes || t('order.154')}

${t('order.155')}`;

 const encoded = encodeURIComponent(message);
 if (!ADMIN_WHATSAPP_NUMBER) return;
 window.open(`https://wa.me/${ADMIN_WHATSAPP_NUMBER}?text=${encoded}`, '_blank');
 };

 return (
 <div ref={overlayRef} className="fixed inset-0 z-50 flex justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto overscroll-contain">
 <div className="relative max-w-xl w-full m-auto bg-white dark:bg-[#111111] border-3 md:border-4 border-[#0F0F0F] dark:border-[#333333] text-[#0F0F0F] dark:text-white p-5 sm:p-7 sketch-shadow-xl paper-pattern">
 
 {/* Close Button */}
 <button
 onClick={() => {
 playClick();
 onClose();
 }}
 className="absolute top-4 left-4 p-2 border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-circle bg-white dark:bg-[#262626] text-[#0F0F0F] dark:text-white hover:bg-neutral-100 dark:hover:bg-[#2E2E2E] sketch-shadow-sm transition-transform active:scale-95"
 aria-label={t('order.046')}
 >
 <X className="w-5 h-5" />
 </button>

 {/* Modal Header */}
 <div className="text-center border-b-2 border-[#0F0F0F] dark:border-[#333333] pb-4 mb-4">
 <div className="flex items-center justify-center gap-3 mb-2">
 <img src={mascotImg} alt={t('hero.007')} className="w-10 h-10 object-contain rounded-full border border-[#0F0F0F] dark:border-[#3A3A3A] bg-white dark:bg-[#262626]" />
 <img src={logoImg} alt="SKETCH ORDER" className="h-7 object-contain dark:invert" />
 </div>

 <h2 className="text-2xl sm:text-3xl font-black font-heading text-[#0F0F0F] dark:text-white">{t('order.064')}</h2>

 {/* 3 Guarantees */}
 <div className="flex flex-wrap items-center justify-center gap-2 mt-2 text-xs font-bold text-slate-700 dark:text-slate-300">
 <span className="flex items-center gap-1 text-[#D9722B] dark:text-[#E88B4D]">
 <CheckCircle2 className="w-3.5 h-3.5 text-[#D9722B] dark:text-[#E88B4D]" />
 <span>{t('order.065')}</span>
 </span>
 <span className="text-slate-400 dark:text-slate-600">•</span>
 <span className="flex items-center gap-1 text-[#D9722B] dark:text-[#E88B4D]">
 <ShieldCheck className="w-3.5 h-3.5 text-[#D9722B] dark:text-[#E88B4D]" />
 <span>{t('order.066')}</span>
 </span>
 <span className="text-slate-400 dark:text-slate-600">•</span>
 <span className="flex items-center gap-1 text-[#D9722B] dark:text-[#E88B4D]">
 <Zap className="w-3.5 h-3.5 text-[#D9722B] dark:text-[#E88B4D]" />
 <span>{t('order.067')}</span>
 </span>
 </div>

 {initialStoreConfig && (
 <div className="mt-2.5 p-2 border border-dashed border-[#0F0F0F] dark:border-[#D9722B] dark:border-[#D9722B]/60/50 sketch-border-tag bg-zinc-100 dark:bg-zinc-800/60 text-xs font-bold text-zinc-900 dark:text-zinc-300 flex items-center justify-center gap-1.5">
 <CheckCircle2 className="w-4 h-4 text-[#D9722B] dark:text-[#E88B4D]" />
 <span>{t('order.156', { store: initialStoreConfig.storeName })}</span>
 </div>
 )}
 </div>

 {/* ======================================================== */}
 {/* MULTI-STEP WIZARD PROGRESS BAR (3 STEPS) */}
 {/* ======================================================== */}
 {!isSubmitted && (
 <div className="mb-5 pb-3 border-b border-dashed border-slate-300 dark:border-[#262626]">
 <div className="flex items-center justify-between relative px-2 sm:px-6">
 
 {/* Connector line */}
 <div className="absolute top-1/2 left-6 right-6 -translate-y-1/2 h-1 bg-slate-200 dark:bg-[#262626] -z-0">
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
 currentStep >= 1 ? 'opacity-100' : 'opacity-60'
 }`}
 >
 <div
 className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-xs border-2 transition-all ${
 currentStep === 1
 ? 'bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white border-[#0F0F0F] dark:border-zinc-400 scale-110 shadow-md'
 : currentStep > 1
 ? 'bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white border-[#0F0F0F] dark:border-zinc-400'
 : 'bg-white dark:bg-[#262626] text-slate-500 border-slate-300 dark:border-[#333333]'
 }`}
 >
 {currentStep > 1 ? <Check className="w-4 h-4" /> : '1'}
 </div>
 <span className={`text-[11px] font-black ${currentStep === 1 ? 'text-[#D9722B] dark:text-[#E88B4D]' : 'text-slate-600 dark:text-slate-400'}`}>{t('order.068')}</span>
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
 currentStep >= 2 ? 'opacity-100' : 'opacity-60'
 }`}
 >
 <div
 className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-xs border-2 transition-all ${
 currentStep === 2
 ? 'bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white border-[#0F0F0F] dark:border-zinc-400 scale-110 shadow-md'
 : currentStep > 2
 ? 'bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white border-[#0F0F0F] dark:border-zinc-400'
 : 'bg-white dark:bg-[#262626] text-slate-500 border-slate-300 dark:border-[#333333]'
 }`}
 >
 {currentStep > 2 ? <Check className="w-4 h-4" /> : '2'}
 </div>
 <span className={`text-[11px] font-black ${currentStep === 2 ? 'text-[#D9722B] dark:text-[#E88B4D]' : 'text-slate-600 dark:text-slate-400'}`}>{t('order.069')}</span>
 </button>

 {/* Step 3 Pill */}
 <button
 type="button"
 onClick={() => {
 if (validateStep1() && validateStep2()) {
 playClick();
 setCurrentStep(3);
 }
 }}
 className={`relative z-10 flex flex-col items-center gap-1 group transition-all ${
 currentStep === 3 ? 'opacity-100' : 'opacity-60'
 }`}
 >
 <div
 className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-xs border-2 transition-all ${
 currentStep === 3
 ? 'bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white border-[#0F0F0F] dark:border-zinc-400 scale-110 shadow-md'
 : 'bg-white dark:bg-[#262626] text-slate-500 border-slate-300 dark:border-[#333333]'
 }`}
 >
 3
 </div>
 <span className={`text-[11px] font-black ${currentStep === 3 ? 'text-[#D9722B] dark:text-[#E88B4D]' : 'text-slate-600 dark:text-slate-400'}`}>{t('order.070')}</span>
 </button>

 </div>
 </div>
 )}

 {/* ======================================================== */}
 {/* VIEW 1: MULTI-STEP FORM */}
 {/* ======================================================== */}
 {!isSubmitted ? (
 <form onSubmit={handleSubmit} className="text-right">
 
 {/* ---------------------------------------------------- */}
 {/* STEP 1: PLAN & SUBDOMAIN */}
 {/* ---------------------------------------------------- */}
 {currentStep === 1 && (
 <div className="space-y-4 animate-in fade-in duration-200">
 
 {/* Plan Selection */}
 <div>
 <label className="block text-xs font-black mb-1.5 text-[#0F0F0F] dark:text-white">{t('order.071')}</label>
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
 {(['standard', 'pro', 'custom'] as const).map((planKey) => {
 const plan = getPlanInfo(t, pricingState.plans, lang)[planKey];
 const isSelected = formData.selectedPlan === planKey;
 return (
 <button
 key={planKey}
 type="button"
 onClick={() => {
 playClick();
 setFormData({ ...formData, selectedPlan: planKey });
 }}
 className={`p-3 text-right border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-tag transition-all ${
 isSelected
 ? 'bg-[#0F0F0F] text-white dark:bg-[#D9722B] dark:text-slate-950 sketch-shadow-sm -translate-y-0.5 ring-2 ring-[#D9722B]/50'
 : 'bg-white dark:bg-[#262626] hover:bg-neutral-50 dark:hover:bg-[#2E2E2E] text-[#0F0F0F] dark:text-slate-200'
 }`}
 >
 <div className="text-xs font-black">{plan.name}</div>
 <div className="text-base font-black mt-1 font-heading">
 {plan.priceDisplay}
 </div>
 <div className={`text-[10px] mt-1.5 line-clamp-2 leading-tight ${isSelected ? 'text-slate-300 dark:text-slate-950 font-bold' : 'text-[#0F0F0F]/65 dark:text-slate-400'}`}>
 {plan.badge}
 </div>
 </button>
 );
 })}
 </div>
 </div>

 {/* Store Name & Subdomain */}
 <div className="space-y-3 pt-1">
 <div>
 <label className="block text-xs font-black mb-1 text-[#0F0F0F] dark:text-slate-200">{t('order.072')}</label>
 <div className="relative">
 <Store className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
 <input
 type="text"
 required
 placeholder={t('order.047')}
 value={formData.storeName}
 onChange={(e) => {
 const val = e.target.value;
 setFormData({ ...formData, storeName: val });
 if (!desiredSubdomain || desiredSubdomain === formData.storeName.toLowerCase().replace(/[^a-z0-9]/g, '')) {
 setDesiredSubdomain(val.toLowerCase().replace(/[^a-z0-9]/g, ''));
 }
 if (stepErrors.storeName) {
 setStepErrors((prev) => ({ ...prev, storeName: '' }));
 }
 }}
 className={`w-full pr-9 pl-3 py-2.5 text-sm font-bold border-2 ${
 stepErrors.storeName ? 'border-red-500' : 'border-[#0F0F0F] dark:border-[#333333]'
 } sketch-border-3 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white focus:outline-hidden`}
 />
 </div>
 {stepErrors.storeName && (
 <p className="text-xs text-red-500 font-bold mt-1 flex items-center gap-1">
 <AlertCircle className="w-3.5 h-3.5" /> {stepErrors.storeName}
 </p>
 )}
 </div>

 <div>
 <div className="flex items-center justify-between mb-1">
 <label className="text-xs font-black text-[#0F0F0F] dark:text-slate-200">{t('order.073')}</label>
 <span className="text-[10px] text-[#D9722B] dark:text-[#E88B4D] font-bold flex items-center gap-1 whitespace-nowrap shrink-0">
 <Sparkles className="w-3 h-3" />{t('order.074')}</span>
 </div>

 <div className="flex items-center min-w-0" dir="ltr">
 <span className="p-2.5 bg-neutral-100 dark:bg-[#262626] border-2 border-[#0F0F0F] dark:border-[#333333] text-[11px] font-mono font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0">
 sketchorder.vercel.app/#/store/
 </span>
 <input
 type="text"
 required
 placeholder="mybrand"
 value={desiredSubdomain}
 onChange={(e) => {
 setDesiredSubdomain(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
 if (stepErrors.subdomain) {
 setStepErrors((prev) => ({ ...prev, subdomain: '' }));
 }
 }}
 className="min-w-0 flex-1 p-2.5 text-xs font-bold font-mono border-2 border-l-0 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white text-left focus:outline-hidden"
 />
 </div>

 {/* LIVE SUBDOMAIN AVAILABILITY BADGE */}
 <div className="mt-2 p-2 bg-zinc-100 dark:bg-zinc-800/60 border border-zinc-300 dark:border-[#D9722B] rounded-lg flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs font-bold text-zinc-900 dark:text-zinc-300">
 <div className="flex items-center gap-1.5 min-w-0 shrink-0">
 <CheckCircle2 className="w-4 h-4 text-[#D9722B] dark:text-[#E88B4D] shrink-0" />
 <span className="inline-flex items-center gap-1">{t('order.075')}<Check className="w-3.5 h-3.5 text-emerald-500" /></span>
 </div>
 <span className="font-mono text-[11px] text-[#D9722B] dark:text-[#E88B4D] break-all min-w-0" dir="ltr">
 sketchorder.vercel.app/#/store/{cleanSubdomain}
 </span>
 </div>
 </div>
 </div>

 {/* Step 1 Actions */}
 <div className="pt-3">
 <button
 type="button"
 onClick={handleGoToStep2}
 className="btn-sketch btn-sketch-primary w-full text-base py-3 font-heading flex items-center justify-center gap-2 -rotate-1"
 >
 <span>{t('order.076')}</span>
 <ArrowLeft className="w-4 h-4" />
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
 <div className="p-3.5 rounded-2xl border-2 border-[#0F0F0F] dark:border-[#333333] bg-neutral-50 dark:bg-[#1C1C1C]/80 sketch-border-1 sketch-shadow-sm space-y-2.5">
   <div className="flex items-center justify-between">
     <div className="flex items-center gap-2">
       <GoogleGIcon />
       <span className="font-heading font-black text-xs sm:text-sm text-[#0F0F0F] dark:text-white">{t('order.077')}</span>
     </div>
     {formData.isGoogleVerified ? (
       <span className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-500/30 flex items-center gap-1">
         <CheckCircle2 className="w-3 h-3" />
         <span>{t('order.078')}</span>
       </span>
     ) : (
       <span className="text-[10px] font-mono font-bold text-red-500 bg-red-500/10 px-2 py-0.5 rounded-full border border-red-500/20">{t('order.079')}</span>
     )}
   </div>

   {formData.isGoogleVerified ? (
     <div className="flex items-center justify-between p-2.5 rounded-2xl bg-white dark:bg-[#262626] border-2 border-[#0F0F0F] dark:border-[#333333] shadow-xs">
       <div className="flex items-center gap-2.5">
         {formData.googleProfile?.picture ? (
           <img
             src={formData.googleProfile.picture}
             alt={formData.fullName}
             referrerPolicy="no-referrer"
             className="w-10 h-10 rounded-full object-cover border-2 border-[#D9722B] shadow-xs shrink-0"
           />
         ) : (
           <div className="w-10 h-10 rounded-full bg-[#D9722B] text-white flex items-center justify-center font-bold text-sm shadow-xs shrink-0">
             {formData.fullName?.charAt(0) || 'G'}
           </div>
         )}
         <div>
           <div className="text-xs font-black text-zinc-900 dark:text-white leading-tight flex items-center gap-1.5">
             <span>{formData.fullName}</span>
             <span className="text-[9px] bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-1.5 py-0.5 rounded-full font-bold inline-flex items-center gap-0.5">{t('order.080')}<Check className="w-3 h-3" /></span>
           </div>
           <div className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">{formData.customerEmail}</div>
         </div>
       </div>
       <button
         type="button"
         onClick={handleGoogleSignOut}
         className="text-[11px] font-bold text-red-500 hover:underline px-2.5 py-1 rounded-lg border border-red-500/20 hover:bg-red-500/10 transition-colors"
       >{t('order.081')}</button>
     </div>
   ) : (
     <div className="space-y-1.5">
       <button
         type="button"
         onClick={() => {
           playClick();
           setIsGoogleModalOpen(true);
         }}
         className="w-full py-2.5 px-3.5 rounded-xl border-2 border-zinc-300 dark:border-[#333333] bg-white dark:bg-[#262626] hover:bg-neutral-100 dark:hover:bg-[#2E2E2E] text-[#0F0F0F] dark:text-white font-heading font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs transition-transform active:scale-98"
       >
         <GoogleGIcon />
         <span>{t('order.082')}</span>
       </button>
       <p className="text-[10px] text-zinc-500 dark:text-zinc-400 font-bold text-center">{t('order.083')}</p>
     </div>
   )}
 </div>

 {/* Verified Email Field */}
 <div>
   <label className="block text-xs font-black mb-1 text-[#0F0F0F] dark:text-slate-200">{t('order.084')}</label>
   <div className="relative">
     <Mail className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
     <input
       type="email"
       required
       dir="ltr"
       placeholder="name@gmail.com"
       value={formData.customerEmail || ''}
       onChange={(e) => {
         setFormData({ ...formData, customerEmail: e.target.value, isGoogleVerified: false });
         if (stepErrors.customerEmail) {
           setStepErrors((prev) => ({ ...prev, customerEmail: '' }));
         }
       }}
       className={`w-full pr-9 pl-3 py-2.5 text-sm font-bold font-mono border-2 ${
         stepErrors.customerEmail ? 'border-red-500' : 'border-[#0F0F0F] dark:border-[#333333]'
       } sketch-border-1 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white text-right focus:outline-hidden`}
     />
   </div>
   {stepErrors.customerEmail && (
     <p className="text-xs text-red-500 font-bold mt-1 flex items-center gap-1">
       <AlertCircle className="w-3.5 h-3.5" /> {stepErrors.customerEmail}
     </p>
   )}
 </div>
 
 {/* Full Name */}
 <div>
 <label className="block text-xs font-black mb-1 text-[#0F0F0F] dark:text-slate-200">{t('order.085')}</label>
 <input
 type="text"
 required
 placeholder={t('order.048')}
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
 <p className="text-xs text-red-500 font-bold mt-1 flex items-center gap-1">
 <AlertCircle className="w-3.5 h-3.5" /> {stepErrors.fullName}
 </p>
 )}
 </div>

 {/* WhatsApp Phone with Live Validation */}
 <div>
 <label className="block text-xs font-black mb-1 text-[#0F0F0F] dark:text-slate-200">{t('order.086')}</label>
 <div className="relative">
 <Phone className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
 <input
 type="tel"
 required
 dir="ltr"
 placeholder="01012345678"
 value={formData.whatsapp}
 onChange={(e) => {
 setFormData({ ...formData, whatsapp: e.target.value });
 if (stepErrors.whatsapp) {
 setStepErrors((prev) => ({ ...prev, whatsapp: '' }));
 }
 }}
 className={`w-full pr-9 pl-3 py-2.5 text-sm font-bold font-mono border-2 ${
 stepErrors.whatsapp ? 'border-red-500' : 'border-[#0F0F0F] dark:border-[#333333]'
 } sketch-border-1 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white text-right focus:outline-hidden`}
 />
 </div>
 {stepErrors.whatsapp ? (
 <p className="text-xs text-red-500 font-bold mt-1 flex items-center gap-1">
 <AlertCircle className="w-3.5 h-3.5" /> {stepErrors.whatsapp}
 </p>
 ) : formData.whatsapp && (
 <p className="text-[11px] text-[#D9722B] dark:text-[#E88B4D] font-bold mt-1 flex items-center gap-1">
 <CheckCircle2 className="w-3.5 h-3.5" />{t('order.087')}</p>
 )}
 </div>

 {/* Niche & Governorate */}
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div>
 <label className="block text-xs font-black mb-1 text-[#0F0F0F] dark:text-slate-200">{t('order.088')}</label>
 <select
 value={formData.storeType}
 onChange={(e) => setFormData({ ...formData, storeType: e.target.value })}
 className="w-full p-2.5 text-xs sm:text-sm font-bold border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-2 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white focus:outline-hidden"
 >
 <option value={t('order.023')}>{t('order.023')}</option>
 <option value={t('order.025')}>{t('order.025')}</option>
 <option value={t('order.024')}>{t('order.024')}</option>
 <option value={t('order.028')}>{t('order.028')}</option>
 <option value={t('order.027')}>{t('order.027')}</option>
 <option value={t('order.026')}>{t('order.026')}</option>
 <option value={t('order.022')}>{t('order.022')}</option>
 <option value={t('order.029')}>{t('order.029')}</option>
 <option value={t('order.030')}>{t('order.030')}</option>
 </select>
 {formData.storeType === t('order.030') && (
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
 <label className="block text-xs font-black mb-1 text-[#0F0F0F] dark:text-slate-200">{t('order.089')}</label>
 <div className="relative">
 <MapPin className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
 <select
 value={formData.governorate}
 onChange={(e) => setFormData({ ...formData, governorate: e.target.value })}
 className="w-full p-2.5 text-xs sm:text-sm font-bold border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-2 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white focus:outline-hidden"
 >
 <option value={t('order.031')}>{t('order.031')}</option>
 <option value={t('order.050')}>{t('order.050')}</option>
 <option value={t('order.051')}>{t('order.051')}</option>
 <option value={t('order.052')}>{t('order.052')}</option>
 <option value={t('order.053')}>{t('order.053')}</option>
 <option value={t('order.054')}>{t('order.054')}</option>
 <option value={t('order.055')}>{t('order.055')}</option>
 </select>
 </div>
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
 <ArrowRight className="w-4 h-4" />
 <span>{t('order.090')}</span>
 </button>

 <button
 type="button"
 onClick={handleGoToStep3}
 className="btn-sketch btn-sketch-primary w-2/3 text-sm sm:text-base py-3 font-heading flex items-center justify-center gap-2 -rotate-1"
 >
 <span>{t('order.091')}</span>
 <ArrowLeft className="w-4 h-4" />
 </button>
 </div>

 </div>
 )}

 {/* ---------------------------------------------------- */}
 {/* STEP 3: PAYMENT, RECEIPT & CONFIRMATION */}
 {/* ---------------------------------------------------- */}
 {currentStep === 3 && (
 <div className="space-y-4 animate-in fade-in duration-200">
       {/* Selected Package & Price Summary Box (Requested by User) */}
       <div className="p-3.5 sm:p-4 rounded-2xl border-2 border-[#0F0F0F] dark:border-[#333333] bg-amber-500/10 dark:bg-amber-500/15 sketch-border-1 sketch-shadow-sm space-y-2.5">
         <div className="flex items-center justify-between">
           <span className="text-[10px] sm:text-[11px] font-mono font-black text-amber-600 dark:text-amber-400 uppercase tracking-wider bg-amber-500/20 px-2.5 py-0.5 rounded-full border border-amber-500/30">{t('order.092')}</span>
           <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 font-mono">{t('order.093')}</span>
         </div>

         <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-b border-amber-500/20 pb-2.5">
           <div>
             <h3 className="font-heading font-black text-base sm:text-lg text-[#0F0F0F] dark:text-white leading-tight">
               {currentPlan.name}
             </h3>
             <p className="text-[11px] text-zinc-600 dark:text-zinc-300 font-bold mt-0.5">
               {currentPlan.badge}
             </p>
           </div>

           <div className="text-right sm:text-left shrink-0">
             <span className="text-xl sm:text-2xl font-black font-mono text-[#D9722B] dark:text-[#E88B4D]">
               {totalPriceDisplay}
             </span>
             {promoTotals ? (
               <span className="text-xs font-black font-mono text-zinc-500 dark:text-zinc-400 line-through block">
                 {promoTotals.originalEgp.toLocaleString('en-US')} ج.م
               </span>
             ) : null}
             <span className="text-[10px] block font-bold text-zinc-500 dark:text-zinc-400">{t('order.094')}</span>
           </div>
         </div>

         <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs pt-0.5 text-zinc-700 dark:text-zinc-300">
           <span className="font-bold">{t('order.095')}{' '}<strong>{formData.storeName || t('order.056')}</strong>
           </span>
           <span className="font-mono text-[11px] text-[#D9722B] font-bold break-all min-w-0" dir="ltr">
             https://sketchorder.vercel.app/#/store/{cleanSubdomain}
           </span>
         </div>
       </div>

 
 {/* Payment Methods — InstaPay + Vodafone Cash, each with its logo */}
 <div>
 <label className="block text-xs font-black mb-1.5 text-[#0F0F0F] dark:text-white">{t('order.096')}</label>
 <div className="space-y-2">
 <button type="button" onClick={() => setSelectedPaymentMethod('instapay')} aria-pressed={selectedPaymentMethod === 'instapay'} className={`w-full p-3 text-sm font-black border-2 sketch-border-2 bg-emerald-500/10 text-[#0F0F0F] dark:text-white flex items-center justify-between gap-2 cursor-pointer ${selectedPaymentMethod === 'instapay' ? 'border-emerald-600 ring-2 ring-emerald-600 dark:border-emerald-500 dark:ring-emerald-500' : 'border-[#0F0F0F] dark:border-[#333333]'}`}>
 <span className="flex items-center gap-2 min-w-0"><InstaPayLogo className="w-6 h-6 shrink-0" /><span className="truncate">{t('order.097')}</span></span>
 <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">{t('order.098')}</span>
 </button>
 <button type="button" onClick={() => setSelectedPaymentMethod('vodafone_cash')} aria-pressed={selectedPaymentMethod === 'vodafone_cash'} className={`w-full p-3 text-sm font-black border-2 sketch-border-2 bg-red-500/10 text-[#0F0F0F] dark:text-white flex items-center justify-between gap-2 cursor-pointer ${selectedPaymentMethod === 'vodafone_cash' ? 'border-red-600 ring-2 ring-red-600 dark:border-red-500 dark:ring-red-500' : 'border-[#0F0F0F] dark:border-[#333333]'}`}>
 <span className="flex items-center gap-2 min-w-0"><VodafoneCashLogo className="w-6 h-6 shrink-0" /><span className="truncate">{t('order.163')}</span></span>
 <span className="text-[11px] font-bold text-red-600 dark:text-red-400 shrink-0">{t('order.164')}</span>
 </button>
 </div>
 </div>

 {/* 1-Click Copy Accounts Box */}
 <div className="p-3.5 border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-2 bg-zinc-100/60 dark:bg-[#D9722B]/10 space-y-2.5">
 <span className="text-xs font-black text-[#0F0F0F] dark:text-zinc-200 block">{t('order.099')}</span>

 {/* InstaPay Copy Row */}
 <div className="flex items-center justify-between p-2.5 bg-white dark:bg-[#1C1C1C] border border-[#0F0F0F]/30 dark:border-[#333333] rounded-xl">
 <div className="text-right flex items-center gap-2 min-w-0">
 <InstaPayLogo className="w-6 h-6 shrink-0" />
 <div className="min-w-0">
 <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{t('order.100')}</div>
 <div className="font-mono font-black text-sm text-[#D9722B] dark:text-[#E88B4D]" dir="ltr">
 {INSTAPAY_NUMBER}
 </div>
 </div>
 </div>

 <button
 type="button"
 onClick={() => handleCopyText(INSTAPAY_NUMBER, 'instapay')}
 className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all ${
 copiedField === 'instapay'
 ? 'bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white'
 : 'bg-zinc-100 dark:bg-zinc-800/60 text-[#D9722B] dark:text-[#E88B4D] border border-zinc-200 dark:border-[#D9722B] hover:bg-zinc-200 dark:hover:bg-zinc-700'
 }`}
 >
 {copiedField === 'instapay' ? (
 <>
 <Check className="w-3.5 h-3.5" />
 <span>{t('order.101')}</span>
 </>
 ) : (
 <>
 <Copy className="w-3.5 h-3.5" />
 <span>{t('order.102')}</span>
 </>
 )}
 </button>
 </div>

 {/* Vodafone Cash Copy Row */}
 <div className="flex items-center justify-between p-2.5 bg-white dark:bg-[#1C1C1C] border border-[#0F0F0F]/30 dark:border-[#333333] rounded-xl">
 <div className="text-right flex items-center gap-2 min-w-0">
 <VodafoneCashLogo className="w-6 h-6 shrink-0" />
 <div className="min-w-0">
 <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{t('order.165')}</div>
 <div className="font-mono font-black text-sm text-[#E60000] dark:text-[#FF5C5C]" dir="ltr">
 {VODAFONE_CASH_NUMBER}
 </div>
 </div>
 </div>

 <button
 type="button"
 onClick={() => handleCopyText(VODAFONE_CASH_NUMBER, 'vodafone_cash')}
 className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all shrink-0 ${
 copiedField === 'vodafone_cash'
 ? 'bg-[#E60000] text-white'
 : 'bg-zinc-100 dark:bg-zinc-800/60 text-[#E60000] dark:text-[#FF5C5C] border border-zinc-200 dark:border-[#E60000] hover:bg-zinc-200 dark:hover:bg-zinc-700'
 }`}
 >
 {copiedField === 'vodafone_cash' ? (
 <>
 <Check className="w-3.5 h-3.5" />
 <span>{t('order.101')}</span>
 </>
 ) : (
 <>
 <Copy className="w-3.5 h-3.5" />
 <span>{t('order.102')}</span>
 </>
 )}
 </button>
 </div>

 {selectedPaymentMethod === 'vodafone_cash' ? (
 <div className="flex items-center justify-center gap-2 p-2.5 bg-[#E60000] text-white rounded-xl text-xs font-black">
 <ExternalLink className="w-4 h-4" />
 <span>{t('order.168')}</span>
 </div>
 ) : (
 <a href={INSTAPAY_LINK} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 p-2.5 bg-[#6C2BD9] text-white rounded-xl text-xs font-black hover:opacity-90">
 <ExternalLink className="w-4 h-4" />
 <span>{t('order.103')}</span>
 </a>
 )}

 </div>

 {/* Receipt Upload Box */}
 <div>
 <label className="block text-xs font-black mb-1.5 text-slate-900 dark:text-slate-200">{t(selectedPaymentMethod === 'vodafone_cash' ? 'order.167' : 'order.104')}</label>
 {receiptError ? (<div className="text-xs font-black text-red-600 dark:text-red-400 p-2 border border-red-300 rounded-xl bg-red-50 dark:bg-red-950/40">{receiptError}</div>) : null}
 {stepErrors.receipt ? (<div className="text-xs font-black text-red-600 dark:text-red-400 p-2 border border-red-300 rounded-xl bg-red-50 dark:bg-red-950/40">{stepErrors.receipt}</div>) : null}
 {receiptBase64 ? (
 <div className="flex items-center justify-between p-2.5 bg-white dark:bg-[#1C1C1C] border-2 border-[#D9722B] dark:border-[#D9722B]/60 dark:border-[#D9722B] rounded-xl shadow-xs">
 <div className="flex items-center gap-2.5">
 <img src={receiptBase64} alt={t('order.057')} className="w-12 h-12 object-cover rounded-lg border border-slate-300 dark:border-[#333333]" />
 <div>
 <span className="text-xs font-black text-[#D9722B] dark:text-[#E88B4D] flex items-center gap-1">
 <CheckCircle2 className="w-4 h-4 text-[#D9722B] dark:text-[#E88B4D]" />{t('order.105')}</span>
 <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">{t('order.106')}</span>
 </div>
 </div>
 <button
 type="button"
 onClick={() => { setReceiptBase64(null); setReceiptFile(null); }}
 className="text-xs text-red-600 dark:text-red-400 font-bold hover:underline px-2 py-1"
 >{t('order.107')}</button>
 </div>
 ) : (
 <label className="flex items-center justify-center gap-2 p-3 border-2 border-dashed border-[#0F0F0F] dark:border-[#333333] sketch-border-tag bg-white dark:bg-[#1C1C1C] hover:bg-neutral-50 dark:hover:bg-[#262626] cursor-pointer text-xs font-black transition-colors">
 <Upload className="w-4 h-4 text-[#0F0F0F] dark:text-slate-200" />
 <span>{t('order.108')}</span>
 <input type="file" accept="image/*" onChange={handleReceiptUpload} className="hidden" />
 </label>
 )}
 </div>

 {/* Notes */}
 <div>
 <label className="block text-xs font-black mb-1 text-[#0F0F0F] dark:text-slate-200">{t('order.109')}</label>
 <textarea
 rows={2}
 placeholder={t('order.058')}
 value={formData.notes}
 onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
 className="w-full p-2 text-xs font-bold border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-2 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white focus:outline-hidden resize-none"
 ></textarea>
 </div>

 {/* Promo Code (Admin OS M8) */}
 <div>
 <label className="block text-xs font-black mb-1.5 text-[#0F0F0F] dark:text-white" htmlFor="order-promo-code">
 <span className="inline-flex items-center gap-1.5"><BadgePercent className="w-4 h-4 text-[#D9722B]" />{t('promo.label')}</span>
 </label>
 {appliedPromo && promoTotals ? (
 <div className="flex items-center justify-between gap-2 p-3 border-2 border-emerald-600 bg-emerald-500/10 sketch-border-2">
 <span className="text-xs sm:text-sm font-black text-emerald-700 dark:text-emerald-400">
 {t('promo.applied', { pct: appliedPromo.discountPct, code: appliedPromo.code })}
 </span>
 <button type="button" onClick={() => { setAppliedPromo(null); setPromoInput(''); setPromoError(''); }} className="text-xs font-black text-red-600 dark:text-red-400 hover:underline shrink-0">
 {t('promo.remove')}
 </button>
 </div>
 ) : (
 <div className="flex gap-2">
 <input
 id="order-promo-code"
 dir="ltr"
 value={promoInput}
 onChange={(e) => { setPromoInput(e.target.value.toUpperCase()); setPromoError(''); }}
 placeholder={t('promo.placeholder')}
 className="flex-1 min-w-0 p-2.5 text-sm font-mono font-bold border-2 border-[#0F0F0F] dark:border-[#333333] sketch-border-2 bg-white dark:bg-[#1C1C1C] text-[#0F0F0F] dark:text-white focus:outline-hidden uppercase"
 />
 <button type="button" disabled={promoChecking || !promoInput.trim()} onClick={() => void handleApplyPromo()} className="btn-sketch btn-sketch-primary px-4 text-sm font-heading disabled:opacity-50 shrink-0">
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
 <div className="p-3 border-2 border-[#0F0F0F] dark:border-[#333333] bg-[#FAF9F6] dark:bg-[#1C1C1C] sketch-border-1">
 {promoTotals && appliedPromo ? (
 <div className="space-y-1 text-sm font-bold text-[#0F0F0F]/80 dark:text-slate-300 pb-2 mb-2 border-b border-dashed border-[#0F0F0F]/30 dark:border-[#333333]">
 <div className="flex items-center justify-between">
 <span>{t('promo.originalPrice')}</span>
 <span className="font-mono line-through">{promoTotals.originalEgp.toLocaleString('en-US')} ج.م</span>
 </div>
 <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
 <span>{t('promo.discountLine', { code: appliedPromo.code })}</span>
 <span className="font-mono">-{promoTotals.discountAmountEgp.toLocaleString('en-US')} ج.م</span>
 </div>
 </div>
 ) : null}
 <div className="flex items-center justify-between">
 <div>
 <span className="text-xs font-bold text-[#0F0F0F]/70 dark:text-slate-400">{promoTotals ? t('promo.totalAfter') : t('order.110')}</span>
 <div className="text-xl font-black font-heading text-[#0F0F0F] dark:text-white">
 {totalPriceDisplay}
 </div>
 </div>
 <div className="text-right">
 <span className="text-xs font-black text-[#D9722B] dark:text-[#E88B4D] bg-zinc-100 dark:bg-zinc-800/60/50 px-2 py-0.5 rounded-sm border border-zinc-200 dark:border-[#D9722B]">{t('order.111')}</span>
 </div>
 </div>
 </div>

 {/* Step 3 Actions (Back & Submit) */}
 <div className="pt-2 flex items-center gap-2">
 <button
 type="button"
 onClick={() => {
 playClick();
 setCurrentStep(2);
 }}
 className="btn-sketch w-1/3 text-xs sm:text-sm py-3 font-heading flex items-center justify-center gap-1.5"
 >
 <ArrowRight className="w-4 h-4" />
 <span>{t('order.090')}</span>
 </button>

 <button
 type="submit"
 className="btn-sketch btn-sketch-primary w-2/3 text-sm sm:text-base py-3.5 -rotate-1 font-heading flex items-center justify-center gap-2"
 >
 <Send className="w-4 h-4" />
 <span>{t('order.112')}</span>
 </button>
 </div>

 <div className="text-[11px] text-center text-[#0F0F0F]/70 dark:text-slate-400 pt-1 font-bold">{t('order.113')}</div>

 </div>
 )}

 </form>
 ) : (
 /* ======================================================== */
 /* VIEW 2: SUCCESS WITH APPROVED RUBBER STAMP (5% REDUCED) */
 /* ======================================================== */
 <div className="text-center py-3 space-y-4 animate-in zoom-in-95 duration-300">
 
 {/* Rubber Stamp Card - Scaled to 0.95 for comfortable breathing room */}
 <div className="inline-block border-4 border-[#0F0F0F] dark:border-[#3A3A3A] p-4 sm:p-5 sketch-border-2 bg-white dark:bg-[#1C1C1C] animate-stamp sketch-shadow-lg rotate-[-2.5deg] scale-[0.95] max-w-md mx-auto">
 <div className="flex items-center justify-center gap-2 mb-2 border-b-2 border-[#0F0F0F] dark:border-[#333333] pb-1.5">
 <img src={mascotImg} alt={t('hero.007')} className="w-6 h-6 rounded-full" />
 <span className="text-xs font-black text-[#0F0F0F] dark:text-white">{t('order.114')}</span>
 </div>
 <div className="text-2xl sm:text-3xl font-black font-heading text-[#0F0F0F] dark:text-white tracking-tight">
 {t('order.157', { id: generatedOrderId })} <Check className="w-6 h-6 inline text-emerald-500" />
 </div>
 <div className="text-xs font-bold mt-2 text-[#0F0F0F]/80 dark:text-slate-300">
 {t('order.158', { date: stampDate, plan: currentPlan.name, price: totalPriceDisplay })}
 </div>
 <div className="text-xs font-mono font-bold mt-2 text-[#D9722B] dark:text-[#E88B4D] bg-zinc-100 dark:bg-zinc-800/60/50 py-1 px-3 rounded-md border border-zinc-200 dark:border-[#D9722B] break-all" dir="ltr">
 https://sketchorder.vercel.app/#/store/{cleanSubdomain}
 </div>
 {formData.customerEmail && (
   <div className="text-[11px] font-bold mt-2 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 py-1 px-3 rounded-md border border-emerald-500/30 flex flex-wrap items-center justify-center gap-1.5" dir="ltr">
     <span className="break-all min-w-0">{formData.customerEmail}</span>
     {formData.isGoogleVerified ? (
       <span className="text-[10px] inline-flex items-center gap-1 shrink-0 whitespace-nowrap"><Check className="w-3 h-3" />{t('order.115')}</span>
     ) : (
       <span className="text-[10px] shrink-0">{t('order.116')}</span>
     )}
   </div>
 )}
 </div>

 {submitWarning ? (
 <div className="max-w-md mx-auto p-3 rounded-xl border-2 border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-xs font-bold">
 {submitWarning}
 </div>
 ) : null}

 <div className="space-y-1.5 px-2">
 <h3 className="text-xl sm:text-2xl font-black font-heading text-[#0F0F0F] dark:text-white">
 {t('order.159', { name: formData.fullName })} 
 </h3>
 <p className="text-xs sm:text-sm font-bold text-[#0F0F0F]/80 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
 {t('order.160', { store: formData.storeName })} <strong className="text-[#D9722B] dark:text-[#E88B4D] font-mono">({formData.customerEmail})</strong>{' '}{t('order.117')}</p>
 </div>

 <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
 {ADMIN_WHATSAPP_NUMBER ? (
 <button
 onClick={handleSendToWhatsApp}
 className="btn-sketch btn-sketch-primary w-full sm:w-auto text-xs sm:text-sm py-2.5 px-6 -rotate-1 flex items-center justify-center gap-2"
 >
 <span>{t('order.118')}</span>
 <Send className="w-4 h-4" />
 </button>
 ) : null}

 <button
 onClick={() => {
 playClick();
 onClose();
 }}
 className="btn-sketch w-full sm:w-auto text-xs sm:text-sm py-2.5 px-5 rotate-1"
 >{t('order.119')}</button>
 </div>

 </div>
 )}

 {/* ======================================================== */}
 {/* GOOGLE SIGN-IN INTERACTIVE MODAL                         */}
 {/* ======================================================== */}
 {isGoogleModalOpen && (
   <div className="fixed inset-0 z-60 flex justify-center overflow-y-auto overscroll-contain p-4 bg-black/80 backdrop-blur-xs animate-fadeIn">
     <div className="relative max-w-md w-full m-auto bg-white dark:bg-[#111111] rounded-3xl border-3 border-[#0F0F0F] dark:border-[#333333] p-6 shadow-2xl space-y-4">
       {/* Modal Header */}
       <div className="flex items-center justify-between border-b border-zinc-200 dark:border-[#262626] pb-3">
         <div className="flex items-center gap-2">
           <GoogleGIcon />
           <h3 className="font-heading font-black text-base sm:text-lg text-[#0F0F0F] dark:text-white">
             {googleModalTab === 'signin' ? t('order.059') : t('order.060')}
           </h3>
         </div>
         <button
           onClick={() => setIsGoogleModalOpen(false)}
           className="p-1 rounded-xl hover:bg-neutral-100 dark:hover:bg-[#262626] text-zinc-400 hover:text-zinc-700 dark:hover:text-white"
         >
           <X className="w-5 h-5" />
         </button>
       </div>

       {/* Tabs: Sign-In vs Google Cloud Setup */}
       <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-[#262626] text-xs font-bold">
         <button
           type="button"
           onClick={() => setGoogleModalTab('signin')}
           className={`py-1.5 px-3 rounded-lg transition-all ${
             googleModalTab === 'signin'
               ? 'bg-white dark:bg-[#1C1C1C] text-[#4285F4] shadow-2xs font-black'
               : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
           }`}
         >{t('order.120')}</button>
         <button
           type="button"
           onClick={() => setGoogleModalTab('credentials')}
           className={`py-1.5 px-3 rounded-lg transition-all flex items-center justify-center gap-1 ${
             googleModalTab === 'credentials'
               ? 'bg-white dark:bg-[#1C1C1C] text-[#4285F4] shadow-2xs font-black'
               : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
           }`}
         >
           <Settings className="w-3.5 h-3.5" />
           <span>{t('order.121')}</span>
         </button>
       </div>

       {/* TAB 1: Sign-In Screen */}
       {googleModalTab === 'signin' && (
         <div className="space-y-4 text-center">
           {/* Official Google Button Render Slot */}
           <div className="space-y-2">
             <div id="google-official-btn-slot" className="flex justify-center min-h-[44px] items-center">
               {!getActiveGoogleClientId() && (
                 <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-900 dark:text-blue-300 text-right space-y-1.5">
                   <div className="font-black flex items-center gap-1.5 text-[#4285F4]">
                     <GoogleGIcon />
                     <span>{t('order.122')}</span>
                   </div>
                   <p className="text-[11px] leading-relaxed opacity-90">{t('order.123')}{' '}<strong>{t('order.124')}</strong>{t('order.125')}</p>
                 </div>
               )}
             </div>

             {getActiveGoogleClientId() && (
               <div className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 py-1 px-2.5 rounded-full inline-flex items-center gap-1">
                 <CheckCircle2 className="w-3 h-3" />
                 <span>{t('order.126')}</span>
               </div>
             )}
           </div>

           <div className="relative border-t border-zinc-200 dark:border-[#262626] my-2">
             <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-white dark:bg-[#111111] px-2 text-[10px] font-bold text-zinc-400 uppercase">{t('order.127')}</span>
           </div>

           <div className="space-y-2.5 text-right">
             <div>
               <label className="block text-[11px] font-black text-zinc-700 dark:text-zinc-300 mb-1">{t('order.128')}</label>
               <input
                 type="email"
                 dir="ltr"
                 placeholder="example@gmail.com"
                 value={googleEmailInput}
                 onChange={(e) => setGoogleEmailInput(e.target.value)}
                 className="w-full px-3 py-2 rounded-xl border-2 border-zinc-300 dark:border-[#333333] bg-neutral-50 dark:bg-[#1C1C1C] text-xs font-mono font-bold text-left focus:border-[#4285F4] outline-hidden"
               />
             </div>

             <div>
               <label className="block text-[11px] font-black text-zinc-700 dark:text-zinc-300 mb-1">{t('order.129')}</label>
               <input
                 type="text"
                 placeholder={t('order.061')}
                 value={googleNameInput}
                 onChange={(e) => setGoogleNameInput(e.target.value)}
                 className="w-full px-3 py-2 rounded-xl border-2 border-zinc-300 dark:border-[#333333] bg-neutral-50 dark:bg-[#1C1C1C] text-xs font-bold text-right focus:border-[#4285F4] outline-hidden"
               />
             </div>

             {/* Quick 1-Click sample accounts for convenient testing */}
             <div className="pt-1">
               <span className="text-[10px] text-zinc-400 font-mono block mb-1">{t('order.130')}</span>
               <div className="flex flex-col gap-1.5">
                 <button
                   type="button"
                   onClick={() => {
                     setGoogleEmailInput('kareem.store.owner@gmail.com');
                     setGoogleNameInput(t('order.062'));
                   }}
                   className="text-[11px] font-bold p-1.5 rounded-lg bg-neutral-100 dark:bg-[#262626] hover:bg-blue-50 dark:hover:bg-[#1C1C1C]/40 text-left px-2.5 border border-zinc-200 dark:border-[#333333] flex items-center justify-between"
                 >
                   <span>{t('order.062')}</span>
                   <span className="font-mono text-zinc-500">kareem.store.owner@gmail.com</span>
                 </button>
                 <button
                   type="button"
                   onClick={() => {
                     setGoogleEmailInput('ahmed.merchant@gmail.com');
                     setGoogleNameInput(t('order.063'));
                   }}
                   className="text-[11px] font-bold p-1.5 rounded-lg bg-neutral-100 dark:bg-[#262626] hover:bg-blue-50 dark:hover:bg-[#1C1C1C]/40 text-left px-2.5 border border-zinc-200 dark:border-[#333333] flex items-center justify-between"
                 >
                   <span>{t('order.063')}</span>
                   <span className="font-mono text-zinc-500">ahmed.merchant@gmail.com</span>
                 </button>
               </div>
             </div>
           </div>

           <div className="pt-3 border-t border-zinc-200 dark:border-[#333333] flex items-center justify-end gap-2">
             <button
               type="button"
               onClick={() => setIsGoogleModalOpen(false)}
               className="px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-[#333333] text-xs font-bold text-zinc-600 dark:text-zinc-300 hover:bg-neutral-100 dark:hover:bg-[#262626]"
             >{t('studio.160')}</button>
             <button
               type="button"
               onClick={() => {
                 const email = googleEmailInput.trim() || 'merchant@gmail.com';
                 const name = googleNameInput.trim() || t('order.033');
                 handleGoogleSignInConfirm(email, name);
               }}
               className="px-4 py-2 rounded-xl bg-[#4285F4] hover:bg-[#3367D6] text-white text-xs font-black shadow-md flex items-center gap-1.5"
             >
               <Check className="w-4 h-4" />
               <span>{t('order.131')}</span>
             </button>
           </div>
         </div>
       )}

       {/* TAB 2: Google Cloud Credentials Setup */}
       {googleModalTab === 'credentials' && (
         <div className="space-y-3 text-right">
           <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-xs text-blue-950 dark:text-blue-200 space-y-1.5">
             <div className="font-black flex items-center justify-between">
               <span>{t('order.132')}</span>
               <a
                 href="https://console.cloud.google.com/apis/credentials"
                 target="_blank"
                 rel="noopener noreferrer"
                 className="text-[#4285F4] hover:underline flex items-center gap-1 text-[11px]"
               >
                 <span>{t('order.133')}</span>
                 <ExternalLink className="w-3 h-3" />
               </a>
             </div>
             <p className="text-[11px] leading-relaxed">{t('order.134')}<br />{t('order.135')}{' '}<strong>Web application</strong>.<br />{t('order.136')}{' '}<code className="font-mono text-[10px]" dir="ltr">http://localhost:5173</code> {t('order.162')}<br />
               {t('order.161')}
             </p>
           </div>

           <div>
             <label className="block text-xs font-black mb-1">Google OAuth Client ID:</label>
             <input
               type="text"
               dir="ltr"
               placeholder="xxxxxx.apps.googleusercontent.com"
               value={googleClientIdInput}
               onChange={(e) => setGoogleClientIdInput(e.target.value)}
               className="w-full px-3 py-2 text-xs font-mono rounded-xl border bg-neutral-50 dark:bg-[#1C1C1C] border-zinc-300 dark:border-[#333333]"
             />
           </div>

           <div className="pt-2 flex items-center justify-end gap-2">
             <button
               type="button"
               onClick={() => setGoogleModalTab('signin')}
               className="px-3.5 py-2 rounded-xl border text-xs font-bold"
             >{t('order.090')}</button>
             <button
               type="button"
               onClick={() => {
                 if (googleClientIdInput.trim()) {
                   saveGoogleClientId(googleClientIdInput.trim());
                   setGoogleConfigSaved(true);
                   setGoogleModalTab('signin');
                 }
               }}
               className="btn-sketch bg-[#4285F4] text-white text-xs py-2 px-4 font-black shadow-md"
             >{t('order.138')}</button>
           </div>
         </div>
       )}
     </div>
   </div>
 )}

 </div>
 </div>
 );
};
