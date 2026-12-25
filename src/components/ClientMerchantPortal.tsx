import { KNOWN_SITE_HOSTS, getStoreUrl } from '../config/siteUrl';
import React, { useState, useEffect, useRef } from 'react';
import '../platform.css';
import {
 ArrowRight,
 Store,
 ShoppingBag,
 Package,
 DollarSign,
 Plus,
 Pencil,
 Trash2,
 ExternalLink,
 Copy,
 Check,
 MessageCircle,
 Clock,
 LogOut,
 X,
 Globe,
 RefreshCw,
 CheckCircle2,
 AlertTriangle,
 BarChart3,
 Lock,
 ShieldAlert,
 TrendingUp,
 Gift,
 Menu,
 LayoutDashboard,
 FolderTree,
 Users,
 CreditCard,
 Crown,
} from 'lucide-react';
import type {
 TenantStoreAccount,
 TenantCustomerOrder,
 CustomProduct,
 GoogleUserProfile,
 SizeGuide,
} from '../types';
import { DEFAULT_SIZE_GUIDE, effectiveSizeGuide, isClothingNiche } from '../types';
import { playClick, playCashSound } from '../utils/soundEffects';
import { useBodyScrollLock } from '../utils/bodyScrollLock';
import { useOverlayHistory } from '../hooks/useOverlayHistory';
import { PageSkeleton, useSlowLoading } from './common/PageSkeleton';
import { formatDateArLatin, formatNum } from '../utils/format-numbers';
import { safeImageUrl } from '../utils/safe-url';
import { Ltr } from './ui/Bidi';
import { ClientGoogleSignIn, CLIENT_GOOGLE_CHANGE_EVENT, switchGoogleAccount } from './ClientGoogleSignIn';
import { SketchSelect } from './ui/SketchSelect';
import { SketchBadge } from './ui/SketchBadge';
import {
  ADMIN_SESSION_CHANGE_EVENT,
  fetchAdminSession,
  getCachedAdminSession,
  type AdminSessionState,
} from '../lib/adminSession';
import {
  getStoredGoogleProfile,
  storeGoogleProfile,
  clearStoredGoogleProfile,
  supabaseUserToGoogleProfile,
  getActiveGoogleClientId,
  initGoogleIdentity,
  isGoogleSdkReady,
  promptGoogleOneTap,
  loadGoogleIdentityScript,
} from '../services/googleAuthService';
import {
  isExchangeableCredential,
  resolvePortalSurface,
  shouldShowGoogleGate,
  ssoPassThroughPending,
  type PortalSsoStatus,
} from './merchant/portalSso';
import {
  buildPortalUrl,
  portalSlugFromPath,
  portalTabFromUrl,
  PORTAL_TAB_PARAM,
  type PortalTab,
} from './merchant/portalTabUrl';
import type { Session } from '@supabase/supabase-js';
import {
 addDomainToVercel,
 isVercelConfigured,
} from '../services/vercelDomainService';
import { SizeGuideEditor } from './SizeGuide';
import { DEFAULT_PRODUCTS_MAP, DEFAULT_CATEGORIES_MAP, STUDIO_TEMPLATES, LAYOUT_PRESETS, layoutPresetById, storeLayoutFor, templateDisplayName } from './studioData';
import {
 useReferralStatus,
 referralCodeForSlug,
 REFERRAL_UNLOCK_THRESHOLD,
} from '../lib/referral';
import { ReferralLockNotice } from './referral/ReferralLockNotice';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  loadTenantStore as loadTenantStoreFromDb,
  loadTenantStores as loadTenantStoresFromDb,
  loadTenantStoresByOwnerEmail,
  loadTenantOrders as loadTenantOrdersFromDb,
  saveTenantStoreDetailed,
} from '../lib/storePersistence';
import { useLanguage } from '../i18n';
import { UPLOAD_LIMITS, blobToDataUrl, isImageFile, processImageForSlot } from '../utils/high-res-uploader';
import { nearestCuratedColor, newVariantId } from './storefront/productVariants';
import {
  merchantPlanOf, capabilitiesFor, productQuota, categoryQuota,
  MERCHANT_PLAN_LABEL_AR, type MerchantPlanId,
} from '../config/merchant-plans';
import {
  applyOrderToProducts, freezeOrderCogs, inventoryHealth, customersFromOrders,
  peakHours, whatsappTemplateAr, whatsappLinkFor, invoiceHtml, ordersToCsv,
  variantKey, customersToCsv, canTransitionOrderStatus,
  allowedNextOrderStatuses,
  type InventoryLogEntry, type WhatsAppTemplateKind,
} from '../lib/merchantOs';
import {
  loadInventoryLogs, appendInventoryLogs, loadExpenses, saveExpenses,
  loadServerInventoryLogs, mergeInventoryLogs, loadOwnerEmailTraces,
  type StoreExpense, type OwnerEmailTrace,
} from '../lib/merchantOsSync';
import { canonicalizeEmail } from '../../config/referral';
import { cairoParts } from '../lib/cairoTime';

/** STEP5-6: portal identity comparisons are CANONICAL on both
 *  sides (config/referral canonicalizeEmail — Gmail dots/+tag and
 *  googlemail collapse, other domains trim+lower only). A store
 *  bought as k.a.r+shop@gmail.com must open for kar@gmail.com;
 *  the raw trim+lower compare rejected that alias owner. The SQL
 *  side (wave0_owns_store / owner view, /tmp/step56.sql) applies
 *  the same rule so RLS agrees with this gate. */
const emailsMatch = (a: string | null | undefined, b: string | null | undefined): boolean => {
  const ca = canonicalizeEmail(a ?? '');
  const cb = canonicalizeEmail(b ?? '');
  return ca !== '' && ca === cb;
};
/** Live orders auto-refresh cadence: never faster than 30s. */
const ORDERS_REFRESH_MS = 30_000;
/** Africa/Cairo wall time HH:mm:ss (Western numerals) for the
 *  «آخر تحديث» stamp — the merchant's business timezone, not the
 *  device zone. */
const cairoClock = (d: Date): string => {
  const p = cairoParts(d);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
};
import { PlanPreviewSwitcher, LockedFeature, QuotaMeter, PlanUpgradeButton, UnifiedProUpgradeCard, useUpgradeDiffEgp } from './merchant/MerchantPlanUi';
import { PlanUpgradeModal } from './merchant/PlanUpgradeModal';
import { useMyStores } from '../hooks/useMyStores';
import { clearUserCache, hydrateUserState, wipeForAccountSwitch } from '../lib/userSync';
import { PendingStatusScreen } from './merchant/MyStoreLifecycle';
import { UnsyncedLocalOrderNotices } from './merchant/UnsyncedLocalOrderNotice';
import type { MerchantStoreSettings } from '../types';
import { EGYPT_GOVERNORATES, DEFAULT_GOVERNORATE_SHIPPING_FEES, sanitizeShippingFees } from '../lib/governorates';
import { MerchantPaymentsSettings } from './merchant/MerchantPaymentsSettings';
import { BrandLogoMark } from './storefront/BrandLogoMark';
import {
  resolvePaymentSettings, validatePaymentSettings, legacyPaymentsMirror,
  CHECKOUT_METHOD_LABEL_AR, type MerchantPaymentSettings,
} from '../lib/merchantPayments';
import { tenantReceiptSignedUrl } from '../lib/storePersistence';
import { safeLocalSet, safeJsonParse } from '../lib/safe';

/** Plan preview may only ever show a LOWER plan's locks — it must
 *  never grant features/quotas above the bought plan (QA Stage2:
 *  previewing Pro as economy previously unlocked real mutations). */
const PLAN_RANK: Record<MerchantPlanId, number> = { economy: 0, pro: 1, custom: 2 };
export const gatedPlanOf = (
  preview: MerchantPlanId | null,
  real: MerchantPlanId,
): MerchantPlanId =>
  preview && PLAN_RANK[preview] < PLAN_RANK[real] ? preview : real;

/** «الكل» is a virtual storefront filter, never a real category:
 *  it must not count toward the economy 4-category quota or show
 *  as a deletable category row. */
export const actualCategoriesOf = (categories: string[]): string[] =>
  categories.filter((c) => {
    const v = c.trim().toLowerCase();
    return v !== '' && v !== 'الكل' && v !== 'all';
  });

interface ClientMerchantPortalProps {
 onBackToHome: () => void;
 onOpenLiveStore: (subdomain: string) => void;
 initialSubdomain?: string;
 isDarkMode: boolean;
 onToggleDarkMode: () => void;
}

export const ClientMerchantPortal: React.FC<ClientMerchantPortalProps> = ({
 onBackToHome,
 onOpenLiveStore,
 initialSubdomain,
 isDarkMode,
}) => {
  const { t, lang } = useLanguage();

 const [activeSubdomain, setActiveSubdomain] = useState<string | null>(null);
 const [currentStore, setCurrentStore] = useState<TenantStoreAccount | null>(null);
 const [allStores, setAllStores] = useState<Record<string, TenantStoreAccount>>({});
 
 // Owner-only access gate: only the store owner (Google email == owner_email)
 // may enter the portal. The old subdomain-typing login is gone.
 // PLATFORM ADMIN OVERRIDE (single-admin lock): only the
 // platform owner may enter ANY store's portal to support
 // clients. Every other account keeps normal merchant access to
 // stores it owns, nothing more. An
 // admin entry shows a "دخول أدمن" badge in the portal header.
 const [googleProfile, setGoogleProfile] = useState<GoogleUserProfile | null>(() =>
 getStoredGoogleProfile(),
 );
 const [gate, setGate] = useState<'checking' | 'signin' | 'denied' | 'choose' | 'open'>('checking');
 const [gateNote, setGateNote] = useState<string | null>(null);
 const [isAdminEntry, setIsAdminEntry] = useState(false);
 // Stage 1 G: platform-admin recognition is the HttpOnly cookie
 // session's isAdmin flag ONLY — no client-side email comparison
 // (the owner email is server-env only). Probed async on mount and
 // kept live via ADMIN_SESSION_CHANGE_EVENT; until the probe lands
 // the flag is false, so admin surfaces never flash for merchants.
 // UX contract: the OWNER portal stays Google-only (Supabase
 // session email == owner_email, RLS-enforced; merchant mutations
 // still need that Google session). Admin SUPPORT entry is the
 // cookie: with a valid admin cookie the gate offers every store
 // (loaded via the admin data gateway) even before/without a
 // Google sign-in; without the cookie there is no admin entry at
 // all, whatever Google account is signed in.
 const [cookieIsAdmin, setCookieIsAdmin] = useState<boolean>(
   () => getCachedAdminSession()?.isAdmin === true,
 );
 const cookieIsAdminRef = useRef(cookieIsAdmin);
 cookieIsAdminRef.current = cookieIsAdmin;
 useEffect(() => {
   let cancelled = false;
   void fetchAdminSession().then((session) => {
     if (!cancelled) setCookieIsAdmin(session.isAdmin === true);
   });
   const onSessionChange = (e: Event) => {
     const detail = (e as CustomEvent<AdminSessionState>).detail;
     setCookieIsAdmin(detail?.isAdmin === true);
   };
   window.addEventListener(ADMIN_SESSION_CHANGE_EVENT, onSessionChange);
   return () => {
     cancelled = true;
     window.removeEventListener(ADMIN_SESSION_CHANGE_EVENT, onSessionChange);
   };
 }, []);
 const [myStores, setMyStores] = useState<TenantStoreAccount[]>([]);
 const [storesReady, setStoresReady] = useState(false);
 // M4 lifecycle: a pending-only client gets the status screen
 // (tracker + refresh + WhatsApp) instead of the empty choose gate.
 const lifecycle = useMyStores();
 const [lifecycleRefreshing, setLifecycleRefreshing] = useState(false);
 // FIX1: account-switch / sign-out memory wipe. resetPortalRef is
 // assigned below once every portal state exists; syncSessionProfile
 // (defined before some of them) calls through the ref.
 const resetPortalRef = useRef<(opts?: { reloadStores?: boolean }) => void>(() => {});
 // CODE-5: full transient-form reset, assigned once every form
 // state exists (below) and invoked on email switch, sign-out,
 // store open/close — store A's drafts never act on store B.
 const transientResetRef = useRef<() => void>(() => {});
 const sessionEmailRef = useRef('');
 const allStoresRef = useRef<Record<string, TenantStoreAccount>>({});
 allStoresRef.current = allStores;
 // Which store is on screen right now — async loads/saves for a
 // store the owner has since swapped away from must never overwrite
 // the store now showing.
 const activeSubdomainRef = useRef<string | null>(null);
 const currentStoreRef = useRef<TenantStoreAccount | null>(null);

 // STRICT MERCHANT AUTH (2026-12-02): the portal signs in with Google
 // THROUGH Supabase Auth — the Supabase session is the authoritative
 // identity (RLS checks its JWT email against the store owner). The
 // GIS profile in localStorage is only the local mirror of that same
 // identity, so the navbar / "مواقعي" / order form keep working.
 const [sbSession, setSbSession] = useState<Session | null>(null);
 const [sbAuthReady, setSbAuthReady] = useState(() => !isSupabaseConfigured);
 const [sbAuthBusy, setSbAuthBusy] = useState(false);
 const [sbAuthError, setSbAuthError] = useState<string | null>(null);
 // «تسجيل الخروج وتبديل الحساب» loading (Google chooser redirect).
 const [switchingAccount, setSwitchingAccount] = useState(false);
 // SSO pass-through: signed in on the site (mirrored GIS profile) but
 // no Supabase session yet — exchange silently instead of showing a
 // duplicate Google gate (see merchant/portalSso.ts). 'failed' is the
 // only state allowed to fall back to the continue-as OAuth button.
 const [ssoStatus, setSsoStatus] = useState<PortalSsoStatus>('idle');
 const ssoAttemptedForRef = useRef('');
 // Monotonic runGate id: a slow owner-store lookup from an earlier
 // identity/state must never overwrite a newer gate resolution.
 const gateRunRef = useRef(0);
 const chosenSlugRef = useRef<string | null>(null);
 // Module 1 (tab snap-back): mirrors for callbacks/effects that must
 // know the CURRENT gate/store list without re-subscribing (popstate
 // reconcile, same-store re-open guard in openStore).
 const gateRef = useRef(gate);
 gateRef.current = gate;
 currentStoreRef.current = currentStore;
 const myStoresRef = useRef<TenantStoreAccount[]>([]);
 myStoresRef.current = myStores;
 // An authenticated orders read that fails must NOT look like "no
 // orders" — the error is surfaced in the Orders tab instead.
 const [ordersError, setOrdersError] = useState<string | null>(null);

 // The email the gate checks: the Supabase session email when online
 // (RLS enforces this exact JWT email), the GIS profile email only in
 // local mode (Supabase not configured — no session can exist).
 const gateEmail = (isSupabaseConfigured
   ? (sbSession?.user?.email || '')
   : (googleProfile?.email || '')
 ).trim().toLowerCase();
 // Mirrored site identity (navbar sign-in). Display/pending surfaces
 // may key off it; opening the portal still requires the Supabase
 // session whose JWT email RLS checks against owner_email.
 const profileEmail = (googleProfile?.email || '').trim().toLowerCase();
 const ssoPending = ssoPassThroughPending({
   supabaseConfigured: isSupabaseConfigured,
   authReady: sbAuthReady,
   sessionEmail: sbSession?.user?.email,
   profileEmail,
   ssoStatus,
 });

 // ROOT GATING (plan preview): admin entry is ONLY a platform-admin
 // account entering a store it does NOT own. If the signed-in email
 // IS the store owner, this is a real owner entry no matter which
 // path opened the store (choose list / single-store shortcut used
 // to stamp asAdmin=true even for the admin's own store, leaking the
 // plan-preview switcher to a real economy owner). Every preview /
 // lock / upgrade surface below keys off this derived value, never
 // the raw state.
 const isOwnerEntry = emailsMatch(gateEmail, currentStore?.ownerEmail);
 const effectiveIsAdminEntry =
   isAdminEntry && !isOwnerEntry && cookieIsAdmin;

 // Referral system (2026-12-15): {SLUG}SK code = 10% for the buyer,
 // credited when the referred store is approved/paid. 2 credited
 // referrals unlock structure/layout editing below + the free
 // 2nd-template claim; before that the layout chooser is locked with
 // the explanation (platform admin bypasses for support).
 const referral = useReferralStatus(gateEmail || profileEmail);
 const upgradeDiffEgp = useUpgradeDiffEgp();
 const layoutLocked = !referral.unlocked && !effectiveIsAdminEntry; // admin support bypass
 const [claimTemplateId, setClaimTemplateId] = useState('');
 const [claimBusy, setClaimBusy] = useState(false);
 const [claimNote, setClaimNote] = useState('');
 // FLOW-34 2nd-store fulfilment modal (template + name + slug with
 // server availability) — used both for a fresh milestone claim and
 // for fulfilling a previously saved pending entitlement.
 const [secondStoreOpen, setSecondStoreOpen] = useState(false);
 const [secondStoreName, setSecondStoreName] = useState('');
 const [secondStoreSlug, setSecondStoreSlug] = useState('');
 const [secondStoreSlugState, setSecondStoreSlugState] = useState<
   'idle' | 'checking' | 'available' | 'taken' | 'invalid' | 'error'
 >('idle');
 const [secondStoreError, setSecondStoreError] = useState('');
 const [createdSecondStoreSlug, setCreatedSecondStoreSlug] = useState('');
 const [referralCopied, setReferralCopied] = useState(false);

 // Mirror a Supabase session onto the single shared Google identity:
 // store the profile (navbar avatar, "مواقعي", order form prefill all
 // read it), set sketch_client_email, and notify every listener.
 const syncSessionProfile = (session: Session) => {
   const profile = supabaseUserToGoogleProfile(session.user);
   // FIX1 account switch: a session for a DIFFERENT email than the
   // stored Google profile wipes the previous account's user-scoped
   // memory + localStorage (stores/orders/favorites/drafts) before
   // the new identity is stored/hydrated. When the stored profile
   // already IS this email (GIS sign-in switched first), only the
   // portal's own state resets — no double wipe of the new account.
   const prevStoredEmail = getStoredGoogleProfile()?.email ?? '';
   const prevSessionEmail = sessionEmailRef.current;
   sessionEmailRef.current = profile.email;
   if (prevStoredEmail && !emailsMatch(prevStoredEmail, profile.email)) {
     wipeForAccountSwitch(profile.email);
     resetPortalRef.current({ reloadStores: true });
   } else if (
     (prevSessionEmail && !emailsMatch(prevSessionEmail, profile.email)) ||
     Object.keys(allStoresRef.current).length === 0
   ) {
     resetPortalRef.current({ reloadStores: true });
   }
   storeGoogleProfile(profile);
   try {
     safeLocalSet('sketch_client_email', profile.email);
   } catch {}
   setGoogleProfile((prev) => (prev?.email === profile.email ? prev : profile));
   setSbSession(session);
   window.dispatchEvent(new CustomEvent(CLIENT_GOOGLE_CHANGE_EVENT, { detail: profile }));
   // M4: hydrate مواقعي/favorites/studio/dashboard from cloud.
   void hydrateUserState();
 };

 // Supabase OAuth return + session bootstrap (runs once on mount).
 // Supabase puts the session in the URL hash (#access_token=...) after
 // a Google sign-in; getSession() exchanges it — the same path the
 // password-recovery flow in App.tsx uses, and the client also
 // auto-detects it on init (detectSessionInUrl). The token is then
 // cleared out of the address bar (keeping ?portal=<sub>).
 useEffect(() => {
   if (!isSupabaseConfigured || !supabase) return;
   let cancelled = false;
   void (async () => {
     try {
       const { data } = await supabase.auth.getSession();
       if (cancelled) return;
       if (data.session) {
         syncSessionProfile(data.session);
         if (window.location.hash.includes('access_token')) {
           try {
             window.history.replaceState(null, '', window.location.pathname + window.location.search);
           } catch {}
         }
       } else {
         setSbSession(null);
       }
     } catch {
       // No usable session — the gate shows the sign-in screen.
     } finally {
       if (!cancelled) setSbAuthReady(true);
     }
   })();
   const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
     if (cancelled) return;
     if (session) {
       syncSessionProfile(session);
     } else {
       // FIX1: a real sign-out (profile already cleared by the
       // sign-out caller, or removed in another tab) wipes portal
       // memory too. Boot-time SIGNED_OUT with a live GIS profile
       // keeps the identity (see below).
       if (sessionEmailRef.current && !getStoredGoogleProfile()?.email) {
         clearUserCache();
         resetPortalRef.current({ reloadStores: false });
       }
       // No Supabase session (including the SIGNED_OUT event Supabase
       // emits on boot when nothing is stored, and a failed token
       // refresh): only clear the PORTAL's own session state. The
       // Google Identity Services profile in localStorage is a SEPARATE
       // identity (navbar avatar, order form) and must survive until
       // the user explicitly signs out — wiping it here is what made a
       // Google sign-in disappear after closing/reopening the site on
       // iPhone. The portal gate itself is enforced by sbSession + RLS,
       // never by the GIS mirror, so leaving the mirror alone changes
       // nothing about portal security.
       setSbSession(null);
     }
   });
   return () => {
     cancelled = true;
     listener.subscription.unsubscribe();
   };
   // eslint-disable-next-line react-hooks/exhaustive-deps
 }, []);

 // SSO PASS-THROUGH: already signed in on the site (mirrored GIS
 // profile) but the portal has no Supabase session — e.g. signed in
 // from the navbar, or the session expired while the profile stayed.
 // Mint the session silently: exchange the tab's still-valid GIS ID
 // token via signInWithIdToken (Supabase verifies it server-side;
 // owner_email/RLS unchanged), else one GIS One Tap attempt. Only a
 // definitive failure may show the continue-as OAuth button — while
 // this runs the gate stays on "checking", never a duplicate gate.
 useEffect(() => {
   if (!ssoPending || !supabase) return;
   const client = supabase;
   if (ssoAttemptedForRef.current === profileEmail) return;
   ssoAttemptedForRef.current = profileEmail;
   setSsoStatus('pending');
   let cancelled = false;
   let oneTapTimer = 0;
   const fail = () => {
     if (!cancelled) setSsoStatus('failed');
   };
   const exchange = async (credential: string): Promise<boolean> => {
     try {
       const { data, error } = await client.auth.signInWithIdToken({
         provider: 'google',
         token: credential,
       });
       if (error || !data.session) return false;
       if (!cancelled) {
         setSsoStatus('done');
         syncSessionProfile(data.session);
       }
       return true;
     } catch {
       return false;
     }
   };
   void (async () => {
     let storedCredential = '';
     try {
       storedCredential = sessionStorage.getItem('sketch_google_credential') || '';
     } catch {}
     if (isExchangeableCredential(storedCredential, profileEmail)) {
       if (await exchange(storedCredential)) return;
       // Token rejected (revoked / provider not accepting it): fall
       // through to One Tap for a fresh credential before giving up.
       if (cancelled) return;
     }
     // No usable credential (new tab/browser, token expired): One Tap
     // re-issues one for the already-signed-in Google account. Lazy
     // GSI (Task C): load the script on demand (portal is a
     // platform/auth route); unavailable SDK/client-id = failure.
     const sdkReady = getActiveGoogleClientId()
       ? await loadGoogleIdentityScript()
       : false;
     if (cancelled) return;
     if (!sdkReady || !isGoogleSdkReady()) {
       fail();
       return;
     }
     const ok = initGoogleIdentity((profile, credential) => {
       // A different account picked in One Tap is a real identity
       // switch: syncSessionProfile wipes the old account's state.
       void exchange(credential).then((done) => {
         if (!done && emailsMatch(profile.email, profileEmail)) fail();
       });
     });
     if (!ok) {
       fail();
       return;
     }
     // If Google suppresses One Tap (cooldown / signed out of Google)
     // or the user ignores it, stop holding the gate on "checking".
     oneTapTimer = window.setTimeout(fail, 8000);
     promptGoogleOneTap(() => {
       window.clearTimeout(oneTapTimer);
       fail();
     });
   })();
   return () => {
     cancelled = true;
     window.clearTimeout(oneTapTimer);
     // Allow a retry if the identity changes before this settles.
     if (ssoAttemptedForRef.current === profileEmail) {
       ssoAttemptedForRef.current = '';
     }
   };
   // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [ssoPending, profileEmail]);

 // Tabs inside merchant portal (Analytics is Pro/Custom only — see plan gating below).
 // Module 1: the tab is merchant navigation state, NOT per-store
 // transient state. It is seeded once from ?tab= on mount and after
 // that changes ONLY on an explicit tab click / popstate — never on
 // a data refresh, poll, auth-token refresh, or store reconcile
 // (the old transientReset forced 'overview' on every gate re-run,
 // which the 20s lifecycle poll -> hydrate -> google-change event
 // triggered constantly: the tab snap-back bug).
 const [activeTab, setActiveTab] = useState<PortalTab>(() =>
   portalTabFromUrl(window.location.search, window.location.hash) ?? 'overview',
 );
 const activeTabRef = useRef(activeTab);
 activeTabRef.current = activeTab;
 // Canonical /portal/<slug>?tab=<tab> via replaceState ONLY: no
 // history entry, no hashchange/popstate, so App's router never
 // remounts the portal for a tab click or a slug correction, and
 // the write is a no-op when the URL already matches (an unowned
 // slug like /portal/kaira is corrected to the owned store exactly
 // once, then every later reconcile sees a matching URL).
 const syncPortalUrl = (slug: string | null, tab: PortalTab) => {
   if (!slug) return;
   try {
     const { pathname, search, hash } = window.location;
     // Never strip an in-flight Supabase auth hash before the
     // session bootstrap consumes it; the next reconcile syncs.
     if (hash.includes('access_token') || hash.includes('error=')) return;
     if (pathname !== '/' && !pathname.toLowerCase().startsWith('/portal')) return;
     const target = buildPortalUrl(slug, tab, search);
     if (pathname + search !== target) {
       window.history.replaceState(null, '', target);
     }
   } catch {
     // URL sync is cosmetic; the portal state is already correct.
   }
 };
 // Plan PREVIEW (never changes the real plan; ?plan=
 // deep-links a preview for demos/support) + OS local state.
 const [previewPlan, setPreviewPlan] = useState<MerchantPlanId | null>(() => {
   try {
     const q = new URLSearchParams(window.location.search).get('plan');
     return q ? merchantPlanOf(q) : null;
   } catch { return null; }
 });
 // A real owner can never hold a preview plan (e.g. via ?plan=pro):
 // once his store is open and this is not a true admin entry, the
 // preview state is wiped, so nothing downstream can mutate to
 // Pro/Custom without an approved upgrade.
 useEffect(() => {
   if (gate === 'open' && !effectiveIsAdminEntry && previewPlan !== null) {
     setPreviewPlan(null);
   }
 }, [gate, effectiveIsAdminEntry, previewPlan]);
 const [drawerOrderId, setDrawerOrderId] = useState<string | null>(null);
 const [waTemplate, setWaTemplate] = useState<WhatsAppTemplateKind>('confirmed');
 const [inventoryLogs, setInventoryLogs] = useState<InventoryLogEntry[]>([]);
 const [expenses, setExpenses] = useState<StoreExpense[]>([]);
 const [newCategoryName, setNewCategoryName] = useState('');
 const [settingsDraft, setSettingsDraft] = useState<MerchantStoreSettings>({});
 // Module 2 payment gateways draft + Module 3 side-drawer + receipt lightbox.
 const [paymentsDraft, setPaymentsDraft] = useState<MerchantPaymentSettings | null>(null);
 const [portalNavOpen, setPortalNavOpen] = useState(false);
 const [receiptLightbox, setReceiptLightbox] = useState<{ url: string | null; loading: boolean } | null>(null);
 const [settingsSavedNote, setSettingsSavedNote] = useState(false);
 const [settingsError, setSettingsError] = useState('');
 // FLOW-28: honest save state — a failed cloud save reverts the
 // optimistic paint and shows this Arabic error; «تم الحفظ» notes
 // only appear after persistStores resolves true.
 const [portalSaveError, setPortalSaveError] = useState('');
 const [categoryNote, setCategoryNote] = useState('');
 const [variantStockExpanded, setVariantStockExpanded] = useState(false);
 const [promoDraft, setPromoDraft] = useState({ code: '', discountPct: '10' });
 const [expenseDraft, setExpenseDraft] = useState({ label: '', amount: '' });

 // Tenant customer orders
 const [orders, setOrders] = useState<TenantCustomerOrder[]>([]);
 // WAVE 1 (FLOW-43): per-order in-flight lock for status changes —
 // a double-click / second tab action on the same order can never
 // race two stock movements; controls disable while locked.
 const [updatingOrderIds, setUpdatingOrderIds] = useState<ReadonlySet<string>>(new Set());
 const updatingOrderIdsRef = useRef<Set<string>>(new Set());
 // STEP5-6 live orders: 30s visible-only auto-refresh + manual
 // button, «آخر تحديث» stamped in Africa/Cairo. In-flight guard
 // (never stack reads), last-success stamp, and the seen-id set
 // that rings the cash sound only for genuinely NEW orders.
 const [ordersRefreshing, setOrdersRefreshing] = useState(false);
 const [ordersRefreshedAt, setOrdersRefreshedAt] = useState<Date | null>(null);
 const ordersLoadInFlightRef = useRef(false);
 const seenOrderIdsRef = useRef<{ slug: string; ids: Set<string> } | null>(null);
 const ordersCountRef = useRef(0);
 ordersCountRef.current = orders.length;
 const ordersRefreshedAtRef = useRef<Date | null>(null);
 ordersRefreshedAtRef.current = ordersRefreshedAt;
 // Owner-email notification trace per order display id (server
 // log; empty until /tmp/step56.sql is applied — no chip then).
 const [ownerEmailTraces, setOwnerEmailTraces] = useState<OwnerEmailTrace[]>([]);

 // FIX1: wipe every user-scoped portal state (sign-out / account
 // switch). reloadStores re-runs the cloud store load for the new
 // account; sign-out keeps the empty set ready so anonymous cloud
 // stores never repopulate the wiped dashboard memory.
 resetPortalRef.current = (opts?: { reloadStores?: boolean }) => {
 activeSubdomainRef.current = null;
 chosenSlugRef.current = null;
 transientResetRef.current();
 setActiveSubdomain(null);
 setCurrentStore(null);
 setAllStores({});
 setMyStores([]);
 setIsAdminEntry(false);
 setOrders([]);
 setOrdersError(null);
 setOrdersRefreshedAt(null);
 seenOrderIdsRef.current = null;
 setOwnerEmailTraces([]);
 setInventoryLogs([]);
 setExpenses([]);
 setSettingsDraft({});
 setPaymentsDraft(null);
 setPortalNavOpen(false);
 setGate('checking');
 setGateNote(null);
 setStoresReady(opts?.reloadStores ? false : true);
 };

 // Product add / edit form — one modal for both. Every CustomProduct
 // field is editable here (name, price, original price, discount %,
 // category, image, description, badge, tag, cost price, sizes, colors,
 // rating, reviews count, sold count). The discount % and the original
 // price are two views of the same thing and stay in sync.
 const [isProductFormOpen, setIsProductFormOpen] = useState<boolean>(false);
 const [editingProductId, setEditingProductId] = useState<string | null>(null);
 const [formName, setFormName] = useState<string>('');
 const [formPrice, setFormPrice] = useState<string>('');
 const [formOriginalPrice, setFormOriginalPrice] = useState<string>('');
 const [formDiscount, setFormDiscount] = useState<string>('');
 const [formCategory, setFormCategory] = useState<string>(t('portal.001'));
 const [formCustomCategory, setFormCustomCategory] = useState<string>('');
 const [formImageUrl, setFormImageUrl] = useState<string>('');
 const [formImageBusy, setFormImageBusy] = useState<boolean>(false);
 const [formDescription, setFormDescription] = useState<string>('');
 const [formBadge, setFormBadge] = useState<string>('');
 const [formTag, setFormTag] = useState<string>('');
 const [formCostPrice, setFormCostPrice] = useState<string>('');
 const [formSizes, setFormSizes] = useState<string>('');
 const [formColors, setFormColors] = useState<string>('');
 const [formRating, setFormRating] = useState<string>('');
 const [formReviewsCount, setFormReviewsCount] = useState<string>('');
 const [formSoldCount, setFormSoldCount] = useState<string>('');
 const [formError, setFormError] = useState<string>('');

 // Size guide (B11) — clothing stores only. Draft edits stay local
 // until the merchant saves, so there is no Supabase write per keystroke.
 const [isSizeGuideOpen, setIsSizeGuideOpen] = useState<boolean>(false);
 const [sgDraft, setSgDraft] = useState<SizeGuide | null>(null);
 const openSizeGuideEditor = () => {
 if (!currentStore) return;
 playClick();
 const templateGuide = STUDIO_TEMPLATES.find((t) => t.id === currentStore.templateId)?.eo?.sizeGuide;
 setSgDraft(
 effectiveSizeGuide(currentStore.storeConfig.sizeGuide, templateGuide, currentStore.storeConfig.niche)
 ?? DEFAULT_SIZE_GUIDE,
 );
 setIsSizeGuideOpen(true);
 };
 const handleSaveSizeGuide = async () => {
 if (!currentStore || !activeSubdomain || !sgDraft) return;
 playClick();
 const updatedStore: TenantStoreAccount = {
 ...currentStore,
 storeConfig: { ...currentStore.storeConfig, sizeGuide: sgDraft },
 };
 setCurrentStore(updatedStore);
 const updatedStores = { ...allStores, [activeSubdomain]: updatedStore };
 if (await persistStores(updatedStores)) {
   setIsSizeGuideOpen(false);
   setSgDraft(null);
 }
 };
 const [copiedActualDomain, setCopiedActualDomain] = useState<boolean>(false);
 const [isEditDomainModalOpen, setIsEditDomainModalOpen] = useState<boolean>(false);
 // Plan upgrade (2026-12-15): ONE «ترقية للباقة الاحترافية» button
 // everywhere (plan bar, locks, quotas, CSV) opens this modal.
 const [isPlanUpgradeOpen, setIsPlanUpgradeOpen] = useState<boolean>(false);

 useBodyScrollLock(isProductFormOpen || isEditDomainModalOpen || drawerOrderId !== null || portalNavOpen);
 useOverlayHistory(drawerOrderId !== null, () => setDrawerOrderId(null));
 useOverlayHistory(receiptLightbox !== null, () => setReceiptLightbox(null));
 useOverlayHistory(isProductFormOpen, () => setIsProductFormOpen(false));
 useOverlayHistory(isEditDomainModalOpen, () => setIsEditDomainModalOpen(false));
 useOverlayHistory(portalNavOpen, () => setPortalNavOpen(false));
 useEffect(() => {
   if (!drawerOrderId) return;
   const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawerOrderId(null); };
   window.addEventListener('keydown', onKey);
   return () => window.removeEventListener('keydown', onKey);
 }, [drawerOrderId]);
 const [newCustomDomainInput, setNewCustomDomainInput] = useState<string>('');

 const [vercelAddNote, setVercelAddNote] = useState<string | null>(null);

 // Load stores: Supabase when configured (real stores only, no demo
 // seed), localStorage otherwise. FIX1: configured = cloud-only —
 // a cloud failure must never display local store records in the
 // signed-in dashboard (gate stays closed on {}).
 const loadStores = async () => {
 if (isSupabaseConfigured) {
 // Cookie-admin support entry: stores come through the admin data
 // gateway (POST /api/admin/data), not merchant RLS — the admin
 // may have no Google session at all. Merchants keep the RLS path.
 const adminSession = await fetchAdminSession().catch(() => null);
 const stores = await loadTenantStoresFromDb({
   cloudOnly: true,
   viaAdminGateway: adminSession?.isAdmin === true,
 });
 setAllStores(stores);
 return stores;
 }
 try {
 const raw = localStorage.getItem('sketch_tenant_stores');
 if (raw) {
 const parsed = safeJsonParse<Record<string, TenantStoreAccount>>(raw, {}, (v): v is Record<string, TenantStoreAccount> => Boolean(v) && typeof v === 'object' && !Array.isArray(v));
 setAllStores(parsed);
 return parsed;
 } else {
 // Seed initial default store if empty
 const defaultStore: TenantStoreAccount = {
 tenantId: 'tenant_kaira',
 subdomain: 'kaira',
 brandName: t('portal.002'),
 ownerName: t('order.062'),
 ownerPhone: '01012345678',
 planTier: 'pro',
 status: 'active',
 templateId: 'kaira-fashion',
 createdAt: new Date().toISOString(),
 salesTotal: 0,
 ordersCount: 0,
 storeConfig: {
 storeName: t('portal.002'),
 tagline: t('portal.003'),
 niche: 'fashion',
 templateId: 'kaira-fashion',
 planTier: 'pro',
 accentColor: '#111111',
 customDomain: getStoreUrl('kaira'),
 currency: t('pricing.008'),
 whatsappNumber: '01012345678',
 governorate: t('order.031'),
 sections: {
 announcementBar: true,
 heroBanner: true,
 categoriesBar: true,
 sizeGuide: true,
 bestSellers: true,
 flashSale: true,
 countdown: true,
 benefits: true,
 newsletter: true,
 footer: true,
 floatingCart: true,
 badges: true,
 reviewsSection: true,
 instantWhatsappCart: true,
 analyticsDashboard: true,
 },
 sectionOrder: ['heroBanner', 'categoriesBar', 'countdown', 'bestSellers', 'flashSale', 'benefits'],
 categories: DEFAULT_CATEGORIES_MAP['kaira-fashion'] ?? [],
 products: DEFAULT_PRODUCTS_MAP['kaira-fashion'] ?? [],
 },
 };
 const initial = { kaira: defaultStore };
 safeLocalSet('sketch_tenant_stores', JSON.stringify(initial));
 setAllStores(initial);
 return initial;
 }
 } catch {
 return {};
 }
 };

 // Load customer orders for a tenant: Supabase when configured (real orders
 // only, no demo seed), localStorage otherwise. STEP5-6: one path
 // for first load, the 30s visible poll, the manual refresh button
 // and the same-tab new-order event. A refresh failure KEEPS the
 // list already on screen (only a first load may show the empty
 // error state); success stamps ordersRefreshedAt (Cairo display)
 // and rings once when a genuinely new order id appears.
 const loadOrders = async (subdomain: string) => {
 if (ordersLoadInFlightRef.current) return;
 ordersLoadInFlightRef.current = true;
 setOrdersRefreshing(true);
 const applyLoaded = (loaded: TenantCustomerOrder[]) => {
   if (activeSubdomainRef.current !== subdomain) return;
   const seen = seenOrderIdsRef.current;
   if (seen && seen.slug === subdomain) {
     if (loaded.some((o) => o.id && !seen.ids.has(o.id))) playCashSound();
   }
   seenOrderIdsRef.current = {
     slug: subdomain,
     ids: new Set(loaded.map((o) => o.id).filter(Boolean)),
   };
   setOrders(loaded);
   setOrdersError(null);
   setOrdersRefreshedAt(new Date());
 };
 try {
 if (isSupabaseConfigured) {
 try {
 const loaded = await loadTenantOrdersFromDb(subdomain);
 applyLoaded(loaded);
 } catch {
 if (activeSubdomainRef.current !== subdomain) return;
 // An authenticated read that fails (expired session / RLS deny)
 // must NOT look like "no orders" — surface it and ask to sign
 // in again instead of silently showing an empty list. On a
 // REFRESH the orders already shown stay (stale beats wiped).
 if (ordersCountRef.current === 0) setOrders([]);
 setOrdersError(t('portal.004'));
 }
 return;
 }
 try {
 const key = `sketch_tenant_orders_${subdomain}`;
 const savedOrders = localStorage.getItem(key);
 applyLoaded(savedOrders ? safeJsonParse(savedOrders, [], Array.isArray) : []);
 } catch {
 if (ordersCountRef.current === 0) setOrders([]);
 }
 } finally {
 ordersLoadInFlightRef.current = false;
 setOrdersRefreshing(false);
 }
 };

 // Server inventory log + owner-email trace (best-effort reads;
 // missing tables -> local mirror / no chip, never an error).
 const refreshServerLogsAndTraces = async (subdomain: string) => {
 const [serverLogs, traces] = await Promise.all([
   loadServerInventoryLogs(subdomain, (productId) =>
     currentStoreRef.current?.storeConfig.products.find((pr) => pr.id === productId)?.name,
   ),
   loadOwnerEmailTraces(subdomain),
 ]);
 if (activeSubdomainRef.current !== subdomain) return;
 if (serverLogs.length > 0) {
   setInventoryLogs((prev) => mergeInventoryLogs(prev, serverLogs));
 }
 setOwnerEmailTraces(traces);
 };
 const refreshServerLogsAndTracesRef = useRef(refreshServerLogsAndTraces);
 refreshServerLogsAndTracesRef.current = refreshServerLogsAndTraces;

 // Manual refresh: orders + server log/trace together.
 const handleManualOrdersRefresh = () => {
 if (!activeSubdomain || ordersRefreshing) return;
 playClick();
 void loadOrders(activeSubdomain);
 void refreshServerLogsAndTraces(activeSubdomain);
 };

 // ---- Owner-only access gate -------------------------------------------
 // The portal opens only for the store owner: the signed-in Google email
 // must match the store's owner_email (case-insensitive). Nobody else —
 // not even with the subdomain — gets in, and no store data is loaded
 // before the check passes.
 const openStore = (store: TenantStoreAccount, asAdmin = false) => {
 // Module 1: re-opening the store ALREADY on screen is a reconcile,
 // not a navigation. runGate re-runs on every identity/session/
 // profile-object change (20s poll hydrate dispatch, token refresh,
 // storage events); it must never wipe orders/drafts, close the
 // drawer, or reset the active tab. Only correct the URL slug once
 // (e.g. /portal/kaira -> the owned /portal/nbt?tab=<current>).
 if (
   gateRef.current === 'open' &&
   activeSubdomainRef.current === store.subdomain
 ) {
   setIsAdminEntry(
     asAdmin && !emailsMatch(gateEmail, store.ownerEmail),
   );
   syncPortalUrl(store.subdomain, activeTabRef.current);
   return;
 }
 transientResetRef.current();
 activeSubdomainRef.current = store.subdomain;
 setActiveSubdomain(store.subdomain);
 setCurrentStore(store);
 setOrders([]);
 setOrdersError(null);
 // Owner entry is never admin entry (see effectiveIsAdminEntry).
 setIsAdminEntry(
   asAdmin && !emailsMatch(gateEmail, store.ownerEmail),
 );
 try {
 safeLocalSet('sketch_logged_merchant', store.subdomain);
 } catch {}
 setGate('open');
 setOrdersRefreshedAt(null);
 seenOrderIdsRef.current = null;
 setOwnerEmailTraces([]);
 setInventoryLogs(loadInventoryLogs(store.subdomain));
 void refreshServerLogsAndTracesRef.current(store.subdomain);
 setExpenses(loadExpenses(store.subdomain));
 setSettingsDraft(store.storeConfig.merchantSettings ?? {});
 setPaymentsDraft(resolvePaymentSettings(store.storeConfig));
 setPortalNavOpen(false);
 // First open / explicit store switch: canonical slug in the URL,
 // active tab KEPT (switching stores never resets the section).
 syncPortalUrl(store.subdomain, activeTabRef.current);
 void loadOrders(store.subdomain);
 };

 const closePortalSession = () => {
 transientResetRef.current();
 activeSubdomainRef.current = null;
 setActiveSubdomain(null);
 setCurrentStore(null);
 setIsAdminEntry(false);
 setOrders([]);
 };

 const runGate = async (storesOverride?: Record<string, TenantStoreAccount>) => {
 const runId = ++gateRunRef.current;
 // SSO pass-through in flight (signed in on the site, session being
 // minted silently): hold on "checking" — resolving now would flash
 // the duplicate Google gate at an already-signed-in user.
 if (ssoPending) {
 closePortalSession();
 setGate('checking');
 setGateNote(null);
 return;
 }
 const profile = getStoredGoogleProfile();
 // Keep the profile object identity stable when the email is unchanged,
 // otherwise the gate effect below would loop on every re-evaluation.
 setGoogleProfile((prev) => (prev?.email === profile?.email ? prev : profile));
 // The identity that matters is the Supabase session email (gateEmail)
 // — RLS enforces that exact JWT email, so a GIS-only profile must
 // never open the gate when Supabase is configured.
 const googleEmail = gateEmail;
 const storedCandidate = localStorage.getItem('sketch_logged_merchant') || '';
 // Module 1: the store already open wins over the (possibly stale)
 // initialSubdomain prop — App still holds 'kaira' after the portal
 // replaceState-corrected the URL to the owned slug, and preferring
 // the prop made every reconcile miss the candidate, fall back to
 // the owner list, and re-open (resetting the tab). An explicit
 // external slug change is handled by the prop-change/popstate
 // reconcile below, which sets chosenSlugRef before opening.
 const candidateSub = (chosenSlugRef.current || activeSubdomainRef.current || initialSubdomain || storedCandidate)
 .trim()
 .toLowerCase();
 let candidate = candidateSub
 ? Object.values(storesOverride ?? allStores).find(
     (st) => st.subdomain.toLowerCase() === candidateSub,
   )
 : undefined;
 // FLOW-26: a STALE sketch_logged_merchant from another account
 // (case-insensitive match, different owner) must not dead-end the
 // new owner on «denied» — clear it and fall through to their own
 // stores. An explicit initial/chosen slug for another owner still
 // shows denied below.
 if (
   candidate &&
   !chosenSlugRef.current &&
   !initialSubdomain &&
   googleEmail &&
   !cookieIsAdminRef.current
 ) {
   if (candidate.ownerEmail && !emailsMatch(candidate.ownerEmail, googleEmail)) {
     try {
       localStorage.removeItem('sketch_logged_merchant');
     } catch {}
     candidate = undefined;
   }
 }

 if (candidate) {
 const ownerEmail = (candidate.ownerEmail || '').trim();
 const isAdmin = cookieIsAdminRef.current;
 if (ownerEmail) {
 if (emailsMatch(googleEmail, ownerEmail)) {
 openStore(candidate);
 return;
 }
 // Platform admin override: the admin may enter any store's portal
 // to support the client (shown with a "دخول أدمن" badge).
 if (isAdmin) {
 openStore(candidate, true);
 return;
 }
 closePortalSession();
 if (googleEmail) {
 setGate('denied');
 setGateNote(t('portal.005'));
 } else {
 setGate('signin');
 setGateNote(t('portal.006'));
 }
 return;
 }
 // The store has no owner email recorded: the platform admin may still
 // enter it to support the client.
 if (isAdmin) {
 openStore(candidate, true);
 return;
 }
 // The store has no owner email recorded: it cannot be verified by
 // Google. Local-device legacy only (same as the old auto-login):
 // the device that previously opened this store keeps access.
 if (!isSupabaseConfigured) {
 const logged = localStorage.getItem('sketch_logged_merchant');
 if (logged === candidate.subdomain) {
 openStore(candidate);
 return;
 }
 }
 closePortalSession();
 if (!googleEmail) {
 setGate('signin');
 setGateNote(t('portal.006'));
 } else {
 setGate('denied');
 setGateNote(t('portal.007'));
 }
 return;
 }

 // Platform admin (cookie session) with no target store: offer
 // EVERY store to choose from, so the admin can enter any
 // client's portal for support — cookie alone, no Google needed.
 if (cookieIsAdminRef.current) {
 const all = Object.values(storesOverride ?? allStores);
 if (all.length === 1) {
 openStore(all[0], true);
 return;
 }
 closePortalSession();
 setMyStores(all);
 setGate('choose');
 setGateNote(all.length > 0 ? null : t('portal.009'));
 return;
 }
 // No target store: fall back to the signed-in account's own
 // stores (owner portal is Google-only).
 if (!googleEmail) {
 closePortalSession();
 setGate('signin');
 setGateNote(t('portal.006'));
 return;
 }
 const mine = await loadTenantStoresByOwnerEmail(googleEmail);
 // A newer gate run (identity/session changed mid-lookup) wins.
 if (runId !== gateRunRef.current) return;
 const list = Object.values(mine);
 if (list.length === 1) {
 openStore(list[0]);
 return;
 }
 closePortalSession();
 setMyStores(list);
 setGate('choose');
 };

 const handleChooseStore = (subdomain: string) => {
 playClick();
 const wanted = subdomain.trim().toLowerCase();
 const store =
 myStores.find((s) => s.subdomain.toLowerCase() === wanted) ??
 Object.values(allStores).find((s) => s.subdomain.toLowerCase() === wanted);
 if (!store) return;
 chosenSlugRef.current = store.subdomain;
 // Module 1: no location.hash assignment — that fired App's
 // hashchange canonicalizer/router on every store switch. openStore
 // replaceState-syncs /portal/<slug>?tab=<current> on success only,
 // so a denied switch never rewrites the URL either.
 if (emailsMatch(gateEmail, store.ownerEmail)) {
 openStore(store);
 return;
 }
 // Platform admin override (admin but not the owner).
 if (cookieIsAdminRef.current) {
 openStore(store, true);
 return;
 }
 closePortalSession();
 setGate('denied');
 setGateNote(t('portal.010'));
 };

 // Module 1: external slug reconcile. While the portal is open the
 // URL slug can still change WITHOUT a remount: App pushState from
 // مواقعي/navbar (initialSubdomain prop change, no popstate), or
 // browser back/forward (popstate; the prop may not change at all
 // when App's stale slug equals the history slug). An owned slug
 // switches stores KEEPING the active tab; an unowned/unknown slug
 // replaceState-corrects back to the owned store exactly once.
 // Our own syncPortalUrl replaceState fires neither signal and
 // never changes the prop, so this cannot loop.
 const reconcileExternalSlug = (slug: string, tabOverride?: PortalTab) => {
   const openSlug = activeSubdomainRef.current;
   if (gateRef.current !== 'open' || !openSlug) return;
   const tab = tabOverride ?? activeTabRef.current;
   const wanted = slug.trim().toLowerCase();
   if (!wanted || wanted === openSlug) {
     syncPortalUrl(openSlug, tab);
     return;
   }
   const store =
     myStoresRef.current.find((st) => st.subdomain.toLowerCase() === wanted) ??
     Object.values(allStoresRef.current).find(
       (st) => st.subdomain.toLowerCase() === wanted,
     );
   if (store && (emailsMatch(gateEmail, store.ownerEmail) || cookieIsAdminRef.current)) {
     chosenSlugRef.current = store.subdomain;
     openStore(store, cookieIsAdminRef.current && !emailsMatch(gateEmail, store.ownerEmail));
     syncPortalUrl(store.subdomain, tab);
     return;
   }
   // Unowned/unknown: stay on the owned store, fix the URL once.
   syncPortalUrl(openSlug, tab);
 };
 const reconcileExternalSlugRef = useRef(reconcileExternalSlug);
 reconcileExternalSlugRef.current = reconcileExternalSlug;
 const prevInitialSubdomainRef = useRef(initialSubdomain);
 useEffect(() => {
   if (prevInitialSubdomainRef.current === initialSubdomain) return;
   prevInitialSubdomainRef.current = initialSubdomain;
   reconcileExternalSlugRef.current(initialSubdomain ?? '');
 }, [initialSubdomain]);
 useEffect(() => {
   const onPopState = () => {
     const { pathname, search, hash } = window.location;
     if (!pathname.toLowerCase().startsWith('/portal')) return;
     const tab = portalTabFromUrl(search, hash);
     if (tab) setActiveTab(tab);
     reconcileExternalSlugRef.current(
       portalSlugFromPath(pathname),
       tab ?? undefined,
     );
   };
   window.addEventListener('popstate', onPopState);
   return () => window.removeEventListener('popstate', onPopState);
 }, []);

 // Load the stores on mount, and again after an account switch
 // resets storesReady (the new account's cloud stores only).
 useEffect(() => {
 if (storesReady) return;
 let cancelled = false;
 void (async () => {
 await loadStores();
 if (!cancelled) setStoresReady(true);
 })();
 return () => {
 cancelled = true;
 };
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [storesReady]);

 // Re-run the owner check whenever the stores finish loading, the
 // signed-in Google account changes (sign-in / sign-out, incl. other
 // tabs), or the Supabase session arrives / becomes ready.
 useEffect(() => {
 if (!storesReady || !sbAuthReady) return;
 void runGate();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [storesReady, googleProfile, sbSession, sbAuthReady, ssoPending, ssoStatus, cookieIsAdmin]);

 // Keep the Google profile in sync when sign-in/out happens elsewhere.
 useEffect(() => {
 // Identity-stable: getStoredGoogleProfile() parses a NEW object on
 // every call, and this fires on every hydrate/poll dispatch — a
 // fresh object re-ran the gate effect (and, pre-Module-1, reset
 // the tab) even though the signed-in account never changed.
 const refresh = () =>
   setGoogleProfile((prev) => {
     const next = getStoredGoogleProfile();
     if (!prev || !next) return next;
     return prev.email === next.email &&
       prev.name === next.name &&
       prev.picture === next.picture
       ? prev
       : next;
   });
 window.addEventListener('storage', refresh);
 window.addEventListener(CLIENT_GOOGLE_CHANGE_EVENT, refresh);
 return () => {
 window.removeEventListener('storage', refresh);
 window.removeEventListener(CLIENT_GOOGLE_CHANGE_EVENT, refresh);
 };
 }, []);

 // Listen for new orders triggered from TenantLiveStore.
 useEffect(() => {
 const handleNewOrderEvent = (e: Event) => {
 const customEvent = e as CustomEvent;
 if (customEvent.detail && customEvent.detail.subdomain) {
 if (activeSubdomain && activeSubdomain === customEvent.detail.subdomain) {
 void loadOrders(activeSubdomain);
 playCashSound();
 }
 }
 };
 window.addEventListener('sketch_new_tenant_order', handleNewOrderEvent);
 return () => {
 window.removeEventListener('sketch_new_tenant_order', handleNewOrderEvent);
 };
 }, [activeSubdomain]);

 // STEP5-6 live orders poll: every 30s (>=30s by construction),
 // ONLY while the tab is visible and the portal gate is open, and
 // never while a status change is in flight (the server answer
 // repaints authoritatively; a poll mid-flight could flash the
 // pre-change status back). Returning to the tab refreshes at
 // once if the last success is already >=30s old.
 useEffect(() => {
 if (gate !== 'open' || !activeSubdomain) return;
 const slug = activeSubdomain;
 const tick = () => {
   if (document.visibilityState !== 'visible') return;
   if (updatingOrderIdsRef.current.size > 0) return;
   void loadOrders(slug);
 };
 const timer = window.setInterval(tick, ORDERS_REFRESH_MS);
 const onVisible = () => {
   if (document.visibilityState !== 'visible') return;
   const last = ordersRefreshedAtRef.current;
   if (!last || Date.now() - last.getTime() >= ORDERS_REFRESH_MS) tick();
 };
 document.addEventListener('visibilitychange', onVisible);
 return () => {
   window.clearInterval(timer);
   document.removeEventListener('visibilitychange', onVisible);
 };
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [gate, activeSubdomain]);

 const handleLogout = () => {
 playClick();
 // Single identity: sign out of BOTH Supabase Auth and the GIS profile
 // store. Leaving the Supabase session alive would let the portal
 // silently re-authenticate on its next mount and the logout would
 // look broken.
 if (supabase) {
 void supabase.auth.signOut().catch(() => {});
 }
 clearStoredGoogleProfile();
 // FIX1: sign-out wipes user-scoped memory + localStorage
 // (stores/orders/favorites/drafts/identity — userScope.ts) and
 // every portal state; cloud restores on next sign-in.
 clearUserCache();
 setGoogleProfile(null);
 setSbSession(null);
 setSsoStatus('idle');
 ssoAttemptedForRef.current = '';
 resetPortalRef.current({ reloadStores: false });
 window.dispatchEvent(new CustomEvent(CLIENT_GOOGLE_CHANGE_EVENT));
 setGate('signin');
 setGateNote(t('portal.011'));
 };

 // «تسجيل الخروج وتبديل الحساب»: wipe + full-page redirect to
 // Google's real account chooser (prompt=select_account), returning
 // to this portal route. On failure/fallback the portal lands on
 // the sign-in gate with the reason — never silently re-selecting
 // the same account through the plain OAuth button.
 const handleSwitchAccount = () => {
 if (switchingAccount) return;
 playClick();
 setSwitchingAccount(true);
 const returnHash = activeSubdomain
   ? `#/portal/${activeSubdomain}?tab=${PORTAL_TAB_PARAM[activeTabRef.current]}`
   : '#/portal';
 void switchGoogleAccount({ returnHash }).then((result) => {
 if (result.ok) return; // navigating to Google's chooser
 setSwitchingAccount(false);
 setGoogleProfile(null);
 setSbSession(null);
 resetPortalRef.current({ reloadStores: false });
 setGate('signin');
 setGateNote(result.messageAr ?? t('portal.011'));
 });
 };

 // Sign in with Google THROUGH Supabase Auth (strict merchant auth):
 // the merchant comes back with a real Supabase session whose JWT
 // carries their email, and RLS checks that email owns the store.
 // Supabase appends #access_token=... to redirectTo, so a hash in
 // redirectTo would corrupt the portal route — the target travels as
 // ?portal=<sub> instead (App.tsx routes ?portal= to the portal view).
 const handleSupabaseGoogleSignIn = async () => {
 if (!supabase || !isSupabaseConfigured) return;
 playClick();
 setSbAuthBusy(true);
 setSbAuthError(null);
 const targetSub = (initialSubdomain || localStorage.getItem('sketch_logged_merchant') || '')
 .trim()
 .toLowerCase();
 const origin = window.location.origin;
 const path = window.location.pathname || '/';
 const withTarget = targetSub
 ? `${origin}${path}?portal=${encodeURIComponent(targetSub)}`
 : `${origin}${path}`;
 let { error } = await supabase.auth.signInWithOAuth({
 provider: 'google',
 options: { redirectTo: withTarget },
 });
 // If the dashboard does not allow the ?portal= redirect URL, fall
 // back to the bare Site URL (always allowed) — the session is still
 // established and the merchant can reopen the portal afterwards.
 if (error && /redirect/i.test(error.message || '')) {
 ({ error } = await supabase.auth.signInWithOAuth({
 provider: 'google',
 options: { redirectTo: `${origin}${path}` },
 }));
 }
 setSbAuthBusy(false);
 if (error) {
 setSbAuthError(t('portal.150', { error: error.message }));
 }
 };

 // The portal gate's Google button: Supabase OAuth when online, the
 // GIS button only in local mode (Supabase not configured — no
 // Supabase session can exist there). Signed-in surfaces never render
 // it (shouldShowGoogleGate): choose/empty/pending pass through, and
 // denied-as-another-account offers switching instead of re-signing-in.
 const renderGateSignIn = () => {
 if (!shouldShowGoogleGate({
   gate,
   sessionEmail: sbSession?.user?.email,
   profileEmail,
   ssoPending,
 })) {
   if (gate === 'denied' && (gateEmail || profileEmail)) {
     return (
       <button
         type="button"
         onClick={handleSwitchAccount}
         disabled={switchingAccount}
         aria-busy={switchingAccount}
         className="w-full py-3 rounded-2xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-black text-sm disabled:opacity-70 flex items-center justify-center gap-2"
       >
         {switchingAccount && <RefreshCw className="w-4 h-4 animate-spin" />}
         {switchingAccount ? t('auth.005') : t('portal.077')}
       </button>
     );
   }
   return null;
 }
 // Account switch in flight: the wipe flips the gate to sign-in
 // before the chooser redirect lands — keep the loading state
 // visible here instead of flashing the plain sign-in button.
 if (switchingAccount) {
 return (
 <div className="flex items-center gap-2 text-xs font-black" aria-busy="true">
 <RefreshCw className="w-4 h-4 animate-spin text-[#C2410C] dark:text-[#E88B4D]" />
 {t('auth.005')}
 </div>
 );
 }
 if (!isSupabaseConfigured) {
 return <ClientGoogleSignIn onAuthChange={(p) => setGoogleProfile(p)} />;
 }
 return (
 <div className="flex flex-col items-center gap-2">
 <button
 type="button"
 onClick={() => void handleSupabaseGoogleSignIn()}
 disabled={sbAuthBusy}
 className="flex items-center gap-2.5 px-5 py-3 rounded-2xl bg-white dark:bg-white text-[#1f1f1f] border-2 border-[#0F0F0F] dark:border-[#0F0F0F] font-black text-sm shadow-md transition-transform active:scale-95 disabled:opacity-60"
 >
 <span className="w-6 h-6 rounded-full bg-[#4285F4] text-white text-sm font-black flex items-center justify-center shrink-0">
 G
 </span>
 {sbAuthBusy
   ? t('portal.012')
   : profileEmail
     ? t('portal.174', { email: profileEmail })
     : t('portal.013')}
 </button>
 {sbAuthError && (
 <p className="text-[11px] font-bold text-red-700 dark:text-red-400 leading-relaxed max-w-xs">{sbAuthError}</p>
 )}
 </div>
 );
 };

 // Shared orders-load error banner (Orders tab + Analytics tab): an
 // auth failure must never look like "no orders yet".
 const ordersErrorBanner = ordersError ? (
 <div className="p-4 rounded-2xl border-2 border-red-400 bg-red-500/10 text-red-600 dark:text-red-400 flex flex-col sm:flex-row items-start sm:items-center gap-3">
 <div className="flex items-start gap-2 flex-1">
 <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
 <p className="text-xs font-bold leading-relaxed">{ordersError}</p>
 </div>
 <button
 type="button"
 onClick={handleLogout}
 className="px-3 py-2 rounded-xl bg-red-500 text-white font-black text-xs shrink-0"
 >{t('portal.069')}</button>
 </div>
 ) : null;

 // Persist the stores record: Supabase upsert of the active store when
 // configured, exact previous localStorage behavior otherwise.
 // saveTenantStore merges with the live row (see storePersistence.ts),
 // so after a successful save the portal re-reads the store to show
 // what is really stored (e.g. products added in the Studio elsewhere).
 const persistStores = async (
   updatedStores: Record<string, TenantStoreAccount>,
 ): Promise<boolean> => {
   const savingSlug = activeSubdomain;
   const previousStores = allStores;
   const previousCurrent = currentStore;
   setAllStores(updatedStores);
   const fail = (): boolean => {
     // FLOW-28: revert the optimistic paint — the merchant must
     // never see unsaved data as if it were live.
     setAllStores(previousStores);
     if (activeSubdomainRef.current === savingSlug) {
       setCurrentStore(previousCurrent);
     }
     setPortalSaveError(
       'الحفظ ما تمش — اتأكد من النت وحاول تاني. تعديلاتك الأخيرة لسه ما اتسجلتش.',
     );
     return false;
   };
   try {
     if (isSupabaseConfigured && savingSlug) {
       // MT-2: scoped patch from the record this tab loaded
       // (previousStores) + CAS on updated_at. A stale tab gets a
       // 409 Arabic conflict instead of reverting payment/shipping/
       // promo scalars another tab saved.
       const result = await saveTenantStoreDetailed(updatedStores[savingSlug], {
         cloudOnly: Boolean(gateEmail),
         baseStore: previousStores[savingSlug] ?? null,
       });
       if (result.conflict) {
         try {
           const fresh = await loadTenantStoreFromDb(savingSlug, {
             cloudOnly: isSupabaseConfigured,
           });
           if (fresh) {
             setAllStores((prev) => ({ ...prev, [savingSlug]: fresh }));
             if (activeSubdomainRef.current === savingSlug) setCurrentStore(fresh);
           } else {
             setAllStores(previousStores);
           }
         } catch {
           setAllStores(previousStores);
         }
         setPortalSaveError(
           result.messageAr ??
             'المتجر اتعدل من مكان تاني — حدّث الصفحة وحاول تاني.',
         );
         return false;
       }
       const saved = result.ok;
       if (!saved) {
         if (!gateEmail) {
           // Anonymous/local fallback only (FIX1): an authenticated
           // dashboard never writes local store records.
           safeLocalSet('sketch_tenant_stores', JSON.stringify(updatedStores));
           setPortalSaveError('');
           return true;
         }
         return fail();
       }
       try {
         const fresh = await loadTenantStoreFromDb(savingSlug, {
           cloudOnly: isSupabaseConfigured,
         });
         if (fresh) {
           setAllStores((prev) => ({ ...prev, [savingSlug]: fresh }));
           if (activeSubdomainRef.current === savingSlug) setCurrentStore(fresh);
         }
       } catch {}
       setPortalSaveError('');
       return true;
     }
     safeLocalSet('sketch_tenant_stores', JSON.stringify(updatedStores));
     setPortalSaveError('');
     return true;
   } catch {
     return fail();
   }
 };

 // ---- Layout chooser (settings tab) ----
 // The merchant picks one of the 42 Studio presets (LAYOUT_PRESETS in
 // studioData.ts — imported, never duplicated). It is saved into
 // storeConfig.layoutPreset via the same persistStores path as products
 // and the size guide (Supabase upsert with merge, localStorage
 // fallback). No schema change: layoutPreset already lives in
 // store_config, and the live store (TenantLiveStore) resolves it with
 // resolveStoreLayout(), so preview = bought store. layoutOverrides
 // are cleared so the preset applies cleanly, exactly like the Studio
 // chooser's selectLayoutPreset.
 const [layoutSavedNote, setLayoutSavedNote] = useState(false);
 const handleSelectLayoutPreset = async (presetId: string) => {
 if (layoutLocked) return;
 if (!currentStore || !activeSubdomain) return;
 playClick();
 const updatedStore: TenantStoreAccount = {
 ...currentStore,
 storeConfig: { ...currentStore.storeConfig, layoutPreset: presetId, layoutOverrides: undefined },
 };
 setCurrentStore(updatedStore);
 const updatedStores = { ...allStores, [activeSubdomain]: updatedStore };
 if (await persistStores(updatedStores)) {
   setLayoutSavedNote(true);
   window.setTimeout(() => setLayoutSavedNote(false), 3000);
 }
 };

 // Referral reward choice — FLOW-33/34 milestone math: EVERY 2
 // credited referrals earn one milestone; each milestone is claimed
 // as exactly ONE reward (free Pro upgrade OR free 2nd economy
 // store). 4 credited = 2 milestones, etc. The 2nd store is
 // fulfilled through a modal (template + store name + slug with
 // server availability) and the server creates/activates it in the
 // same call; a saved pending entitlement reopens the same modal.
 const referralAuth = (): { headers: Record<string, string>; credential: string } | null => {
   const headers: Record<string, string> = { 'Content-Type': 'application/json' };
   if (sbSession?.access_token) {
     headers.Authorization = `Bearer ${sbSession.access_token}`;
   }
   let credential = '';
   try {
     credential = sessionStorage.getItem('sketch_google_credential') ?? '';
   } catch {
     credential = '';
   }
   if (!sbSession?.access_token && !credential) return null;
   return { headers, credential };
 };

 const handleClaimReward = async (
   rewardType: 'pro_upgrade' | 'second_economy_store',
   opts: { templateSlug?: string; newStoreSlug?: string; storeName?: string } = {},
 ): Promise<boolean> => {
   if (!currentStore || !activeSubdomain || claimBusy) return false;
   const templateSlug = opts.templateSlug ?? claimTemplateId;
   if (rewardType === 'second_economy_store' && !templateSlug) return false;
   setClaimBusy(true);
   setClaimNote('');
   setSecondStoreError('');
   const claimingSlug = activeSubdomain;
   try {
     const auth = referralAuth();
     if (!auth) {
       const msg = 'سجّل دخولك بحساب صاحب المتجر الأول عشان تستلم مكافأتك.';
       setClaimNote(msg);
       setSecondStoreError(msg);
       return false;
     }
     const res = await fetch('/api/referral', {
       method: 'POST',
       headers: auth.headers,
       body: JSON.stringify({
         action: 'claim-reward',
         rewardType,
         storeSlug: claimingSlug,
         ...(rewardType === 'second_economy_store'
           ? {
               templateSlug,
               ...(opts.newStoreSlug ? { newStoreSlug: opts.newStoreSlug } : {}),
               ...(opts.storeName ? { storeName: opts.storeName } : {}),
             }
           : {}),
         ...(auth.credential ? { credential: auth.credential } : {}),
       }),
     });
     const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
     const referralBody =
       body?.referral && typeof body.referral === 'object'
         ? (body.referral as Record<string, unknown>)
         : null;
     const schemaMissing =
       body?.schemaMissing === true || referralBody?.schemaMissing === true;
     const serverMessage =
       typeof body?.messageAr === 'string' ? body.messageAr : '';
     if (activeSubdomainRef.current !== claimingSlug) return false;
     if (schemaMissing) {
       const msg =
         serverMessage ||
         'نظام المكافآت لسه بيتم تفعيله — اختيارك ما اتسجلش لسه، جرّب تاني أول ما التفعيل يكمل وإحالاتك محفوظة.';
       setClaimNote(msg);
       setSecondStoreError(msg);
       return false;
     }
     if (res.ok && body?.ok === true) {
       playCashSound();
       const newSlug =
         typeof body.newStoreSlug === 'string' ? body.newStoreSlug : '';
       if (rewardType === 'second_economy_store' && newSlug) {
         setCreatedSecondStoreSlug(newSlug);
         setSecondStoreOpen(false);
         // The new store must appear in مواقعي / portal immediately.
         void loadStores();
       }
       setClaimNote(
         serverMessage ||
           (rewardType === 'pro_upgrade'
             ? 'مبروك! اتسجلت ترقيتك المجانية للباقة الاحترافية Pro.'
             : 'مبروك! متجرك التاني المجاني اتعمل واتفعّل.'),
       );
       return true;
     }
     const msg =
       serverMessage || 'حصلت مشكلة أثناء استلام المكافأة — حاول تاني.';
     setClaimNote(msg);
     setSecondStoreError(msg);
     if (body?.errorCode === 'slug_taken') setSecondStoreSlugState('taken');
     return false;
   } catch {
     if (activeSubdomainRef.current === claimingSlug) {
       const msg = 'حصلت مشكلة في الاتصال أثناء استلام المكافأة — حاول تاني.';
       setClaimNote(msg);
       setSecondStoreError(msg);
     }
     return false;
   } finally {
     setClaimBusy(false);
     referral.refresh();
   }
 };

 const openSecondStoreModal = () => {
   playClick();
   const pending = referral.status?.pendingSecondStore;
   setClaimTemplateId(pending?.templateSlug ?? claimTemplateId);
   setSecondStoreName('');
   setSecondStoreSlug('');
   setSecondStoreSlugState('idle');
   setSecondStoreError('');
   setCreatedSecondStoreSlug('');
   setSecondStoreOpen(true);
 };

 // Debounced server slug-availability check for the modal.
 useEffect(() => {
   if (!secondStoreOpen) return;
   const slug = secondStoreSlug.trim().toLowerCase();
   if (!slug) {
     setSecondStoreSlugState('idle');
     return;
   }
   if (!/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/.test(slug)) {
     setSecondStoreSlugState('invalid');
     return;
   }
   setSecondStoreSlugState('checking');
   let cancelled = false;
   const timer = window.setTimeout(() => {
     const auth = referralAuth();
     if (!auth) {
       if (!cancelled) setSecondStoreSlugState('error');
       return;
     }
     void fetch('/api/referral', {
       method: 'POST',
       headers: auth.headers,
       body: JSON.stringify({
         action: 'slug-available',
         newStoreSlug: slug,
         ...(auth.credential ? { credential: auth.credential } : {}),
       }),
     })
       .then(async (res) => {
         const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
         if (cancelled) return;
         if (res.ok && body?.ok === true && body.available === true) {
           setSecondStoreSlugState('available');
         } else if (body?.reason === 'invalid' || body?.reason === 'reserved') {
           setSecondStoreSlugState('invalid');
         } else if (body?.reason === 'slug_taken') {
           setSecondStoreSlugState('taken');
         } else {
           setSecondStoreSlugState('error');
         }
       })
       .catch(() => {
         if (!cancelled) setSecondStoreSlugState('error');
       });
   }, 450);
   return () => {
     cancelled = true;
     window.clearTimeout(timer);
   };
   // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [secondStoreOpen, secondStoreSlug]);

 // CODE-5: EVERY per-store transient resets on slug/email change —
 // product form fields, size-guide draft, domain modal/input,
 // settings/payment drafts, claim + 2nd-store modal, notes/errors,
 // inventory/expenses, drawer, receipt lightbox.
 transientResetRef.current = () => {
 setClaimTemplateId('');
 setClaimNote('');
 setClaimBusy(false);
 setSecondStoreOpen(false);
 setSecondStoreName('');
 setSecondStoreSlug('');
 setSecondStoreSlugState('idle');
 setSecondStoreError('');
 setCreatedSecondStoreSlug('');
 setReferralCopied(false);
 setIsPlanUpgradeOpen(false);
 setPreviewPlan(null);
 // Module 1: activeTab deliberately NOT reset here. This reset runs
 // on store open/close, sign-out and account switch; the section
 // the merchant is looking at survives all of them (only an explicit
 // tab click / ?tab= deep link / popstate changes it).
 setPromoDraft({ code: '', discountPct: '10' });
 setExpenseDraft({ label: '', amount: '' });
 setDrawerOrderId(null);
 setReceiptLightbox(null);
 setPortalNavOpen(false);
 setIsProductFormOpen(false);
 setEditingProductId(null);
 setFormName('');
 setFormPrice('');
 setFormOriginalPrice('');
 setFormDiscount('');
 setFormCustomCategory('');
 setFormImageUrl('');
 setFormImageBusy(false);
 setFormDescription('');
 setFormBadge('');
 setFormTag('');
 setFormCostPrice('');
 setFormSizes('');
 setFormColors('');
 setFormRating('');
 setFormReviewsCount('');
 setFormSoldCount('');
 setFormError('');
 setIsSizeGuideOpen(false);
 setSgDraft(null);
 setIsEditDomainModalOpen(false);
 setNewCustomDomainInput('');
 setVercelAddNote(null);
 setSettingsDraft({});
 setPaymentsDraft(null);
 setSettingsSavedNote(false);
 setSettingsError('');
 setPortalSaveError('');
 setCategoryNote('');
 setVariantStockExpanded(false);
 setLayoutSavedNote(false);
 setCopiedActualDomain(false);
 setNewCategoryName('');
 setInventoryLogs([]);
 setExpenses([]);
 };
 // Dual-store swap: same reset when the store on screen changes,
 // EXCEPT the drafts openStore just loaded for the new store
 // (settings/payments/inventory/expenses reload per store there).
 useEffect(() => {
 const keepSettings = settingsDraft;
 const keepPayments = paymentsDraft;
 const keepInventory = inventoryLogs;
 const keepExpenses = expenses;
 transientResetRef.current();
 setSettingsDraft(keepSettings);
 setPaymentsDraft(keepPayments);
 setInventoryLogs(keepInventory);
 setExpenses(keepExpenses);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [activeSubdomain]);

 // Owner's full store list for the in-portal swap switcher (the gate
 // only fills myStores on the choose surface; a direct open of one
 // store must still offer swapping to the owner's other store).
 useEffect(() => {
 if (gate !== 'open' || !gateEmail) return;
 let cancelled = false;
 void (async () => {
 const mine = cookieIsAdminRef.current
 ? Object.values(allStoresRef.current)
 : Object.values(await loadTenantStoresByOwnerEmail(gateEmail));
 if (cancelled || mine.length === 0) return;
 setMyStores(mine);
 setAllStores((prev) => {
 const next = { ...prev };
 for (const store of mine) if (!next[store.subdomain]) next[store.subdomain] = store;
 return next;
 });
 })();
 return () => { cancelled = true; };
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [gate, gateEmail, cookieIsAdmin]);

 // Change Customer Order Status — WAVE 1 (FLOW-43/44/46).
 // Cloud: POST /api/merchant/order-status only. The server moves
 // stock exactly once (checkout already deducted; cancel restores;
 // un-cancel re-deducts) and answers with the authoritative order
 // + catalog — the UI renders THAT, never an optimistic local
 // guess, and server errors surface verbatim. Local/offline mode
 // keeps the previous localStorage behavior with the same stock
 // semantics (deducted unless cancelled).
 const handleUpdateOrderStatus = async (
 orderId: string,
 newStatus: TenantCustomerOrder['status']
 ) => {
 playClick();
 if (!activeSubdomain) return;
 if (updatingOrderIdsRef.current.has(orderId)) return;
 const target = orders.find((o) => o.id === orderId);
 if (!target || target.status === newStatus) return;
 // Integrator matrix (merchantOs ORDER_STATUS_TRANSITIONS, API +
 // DB trigger mirror it): pending->confirmed/shipped/cancelled,
 // confirmed->shipped/delivered/cancelled, shipped->delivered/
 // cancelled, delivered/cancelled terminal.
 if (!canTransitionOrderStatus(target.status, newStatus)) {
   alert(lang === 'ar'
     ? 'تغيير الحالة ده مش مسموح من الحالة الحالية — المستلم والملغي حالات نهائية.'
     : 'That status change is not allowed from the current status — delivered and cancelled are terminal.');
   return;
 }
 updatingOrderIdsRef.current.add(orderId);
 setUpdatingOrderIds(new Set(updatingOrderIdsRef.current));
 const statusSlug = activeSubdomain;
 try {
 if (isSupabaseConfigured) {
   const headers: Record<string, string> = { 'Content-Type': 'application/json' };
   if (sbSession?.access_token) {
     headers.Authorization = `Bearer ${sbSession.access_token}`;
   }
   let credential = '';
   try {
     credential = sessionStorage.getItem('sketch_google_credential') ?? '';
   } catch {
     credential = '';
   }
   if (!sbSession?.access_token && !credential) {
     alert(lang === 'ar' ? 'سجّل دخولك بحساب صاحب المتجر الأول عشان تغيّر حالة الطلب.' : 'Sign in with the store owner account first.');
     return;
   }
   const res = await fetch('/api/merchant/order-status', {
     method: 'POST',
     cache: 'no-store',
     headers,
     body: JSON.stringify({
       subdomain: statusSlug,
       orderId: target.id,
       orderUuid: target.uuid,
       status: newStatus,
       ...(credential ? { credential } : {}),
     }),
   });
   const data = (await res.json().catch(() => null)) as {
     ok?: boolean;
     messageAr?: string;
     order?: TenantCustomerOrder;
     products?: CustomProduct[];
     logs?: InventoryLogEntry[];
   } | null;
   // Authoritative repaint even on a conflict answer (the server
   // returns the current order/products with its refusal).
   if (data?.order && activeSubdomainRef.current === statusSlug) {
     const serverOrder = data.order;
     setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, ...serverOrder } : o)));
   }
   if (data?.products && activeSubdomainRef.current === statusSlug) {
     const serverProducts = data.products;
     setCurrentStore((prev) => prev && prev.subdomain === statusSlug
       ? { ...prev, storeConfig: { ...prev.storeConfig, products: serverProducts } }
       : prev);
     setAllStores((prev) => prev[statusSlug]
       ? { ...prev, [statusSlug]: { ...prev[statusSlug], storeConfig: { ...prev[statusSlug].storeConfig, products: serverProducts } } }
       : prev);
   }
   if (!res.ok || !data?.ok) {
     alert(data?.messageAr || (lang === 'ar' ? 'تعذّر حفظ حالة الطلب — اتأكد من النت وحاول تاني.' : 'Could not save the order status — check your connection and try again.'));
     return;
   }
   if (data.logs && data.logs.length > 0) {
     setInventoryLogs(appendInventoryLogs(statusSlug, data.logs));
   }
   return;
 }

 // Offline/local mode: same semantics, localStorage only.
 const deductedStates = ['confirmed', 'shipped', 'delivered'];
 const currentDeducted = target.stockState
   ? target.stockState === 'deducted'
   : target.stockApplied === true || deductedStates.includes(target.status);
 const targetDeducted = newStatus !== 'cancelled';
 let updated = orders.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o));
 if (currentStore && targetDeducted !== currentDeducted) {
   const frozen = targetDeducted
     ? freezeOrderCogs(target.items, currentStore.storeConfig.products)
     : null;
   const orderForStock = frozen ? { ...target, items: frozen.items } : target;
   const { products, logs } = applyOrderToProducts(
     currentStore.storeConfig.products, orderForStock,
     targetDeducted ? 'deduct' : 'restore',
   );
   const updatedStore: TenantStoreAccount = {
     ...currentStore,
     storeConfig: { ...currentStore.storeConfig, products },
   };
   setCurrentStore(updatedStore);
   void persistStores({ ...allStores, [statusSlug]: updatedStore });
   setInventoryLogs(appendInventoryLogs(statusSlug, logs));
   updated = updated.map((o) => o.id === orderId ? {
     ...o,
     stockApplied: targetDeducted,
     stockState: targetDeducted ? 'deducted' as const : 'restored' as const,
     ...(frozen ? { items: frozen.items, cogsTotal: frozen.cogsTotal ?? undefined, netProfit: frozen.netProfit ?? undefined } : {}),
   } : o);
 }
 setOrders(updated);
 try {
 safeLocalSet(`sketch_tenant_orders_${statusSlug}`, JSON.stringify(updated));
 } catch (e) {
 console.error(e);
 }
 } catch {
   alert(lang === 'ar' ? 'تعذّر حفظ حالة الطلب — اتأكد من النت وحاول تاني.' : 'Could not save the order status — check your connection and try again.');
 } finally {
   updatingOrderIdsRef.current.delete(orderId);
   setUpdatingOrderIds(new Set(updatingOrderIdsRef.current));
 }
 };

 // ---- Product add / edit (one form for both) ----
 const discountFromPrices = (price: number, original?: number): number =>
 original && original > price ? Math.round((1 - price / original) * 100) : 0;

 const resetProductForm = () => {
 setEditingProductId(null);
 setFormName('');
 setFormPrice('');
 setFormOriginalPrice('');
 setFormDiscount('');
 setFormCategory(currentStore?.storeConfig.categories[0] ?? t('portal.001'));
 setFormCustomCategory('');
 setFormImageUrl('');
 setFormDescription('');
 setFormBadge('');
 setFormTag('');
 setFormCostPrice('');
 setFormSizes('');
 setFormColors('');
 setFormRating('');
 setFormReviewsCount('');
 setFormSoldCount('');
 setFormError('');
 };

 // Product image pick: same HD pipeline as the Studio (8MB input limit,
 // downscale to 1400px + WebP re-encode before storage). The processed
 // result lands in formImageUrl as a data URL, exactly where the raw
 // FileReader result used to go. A file the browser cannot decode (e.g.
 // HEIC) errors instead of being stored unrenderable.
 const handleProductImageFile = async (file: File | undefined) => {
 if (!file || formImageBusy) return;
 if (!isImageFile(file)) { alert(t('studio.023')); return; }
 if (file.size > UPLOAD_LIMITS.product) { alert(t('portal.050')); return; }
 setFormImageBusy(true);
 try {
 const processed = await processImageForSlot(file, 'product');
 setFormImageUrl(await blobToDataUrl(processed.blob));
 } catch {
 alert(t('portal.171'));
 } finally {
 setFormImageBusy(false);
 }
 };

 const openAddProduct = () => {
 playClick();
 // M5 quota: economy catalog cap (config/merchant-plans.ts). At the
 // limit the merchant lands on the products tab lock/upgrade CTA,
 // never a dead button.
 if (currentStore) {
   const plan = gatedPlanOf(effectiveIsAdminEntry ? previewPlan : null, merchantPlanOf(currentStore.planTier ?? currentStore.storeConfig.planTier));
   if (productQuota(plan, currentStore.storeConfig.products.length).atLimit) {
     setActiveTab('products');
     syncPortalUrl(activeSubdomainRef.current, 'products');
     return;
   }
 }
 resetProductForm();
 setIsProductFormOpen(true);
 };

 const openEditProduct = (p: CustomProduct) => {
 playClick();
 setEditingProductId(p.id);
 setFormName(p.name);
 setFormPrice(String(p.price));
 setFormOriginalPrice(p.originalPrice ? String(p.originalPrice) : '');
 setFormDiscount(String(discountFromPrices(p.price, p.originalPrice)));
 const cats = currentStore?.storeConfig.categories ?? [];
 if (cats.includes(p.category)) {
 setFormCategory(p.category);
 setFormCustomCategory('');
 } else {
 setFormCategory('__other');
 setFormCustomCategory(p.category);
 }
 setFormImageUrl(p.imageUrl);
 setFormDescription(p.description ?? '');
 setFormBadge(p.badge ?? '');
 setFormTag(p.tag ?? '');
 setFormCostPrice(p.costPrice ? String(p.costPrice) : '');
 setFormSizes((p.sizes ?? []).join(t('studio.060')));
 setFormColors((p.colors ?? []).map((c) => c.hex).join(t('studio.060')));
 setFormRating(p.rating ? String(p.rating) : '');
 setFormReviewsCount(p.reviewsCount ? String(p.reviewsCount) : '');
 setFormSoldCount(p.soldCount ?? '');
 setFormError('');
 setIsProductFormOpen(true);
 };

 // Discount % and original price are two views of the same thing:
 // typing a discount derives the original price from the price, and
 // typing an original price derives the discount shown.
 const handlePriceChange = (v: string) => {
 setFormPrice(v);
 const price = Number(v);
 const orig = Number(formOriginalPrice);
 setFormDiscount(
 formOriginalPrice.trim() === '' || !Number.isFinite(price)
 ? ''
 : String(discountFromPrices(price, orig)),
 );
 };

 const handleOriginalPriceChange = (v: string) => {
 setFormOriginalPrice(v);
 const price = Number(formPrice);
 const orig = Number(v);
 setFormDiscount(
 v.trim() === '' || !Number.isFinite(orig)
 ? ''
 : String(discountFromPrices(price, orig)),
 );
 };

 const handleDiscountChange = (v: string) => {
 setFormDiscount(v);
 const d = Number(v);
 const price = Number(formPrice);
 if (v.trim() !== '' && Number.isFinite(d) && d > 0 && d < 100 && price > 0) {
 setFormOriginalPrice(String(Math.round(price / (1 - d / 100))));
 } else if (Number(v) === 0) {
 setFormOriginalPrice('');
 }
 };

 const handleSubmitProduct = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!currentStore || !activeSubdomain || formImageBusy) return;
 const price = Number(formPrice);
 if (!formName.trim()) {
 setFormError(t('studio.078'));
 return;
 }
 if (!price || price <= 0) {
 setFormError(t('studio.079'));
 return;
 }
 // Original price is stored ONLY when the merchant enters one higher
 // than the price — never invented (the old code invented price × 1.25).
 const original = Number(formOriginalPrice);
 const originalPrice =
 formOriginalPrice.trim() !== '' && Number.isFinite(original) && original > price
 ? original
 : undefined;
 const category =
 formCategory === '__other'
 ? formCustomCategory.trim() || t('portal.001')
 : formCategory || t('portal.001');
 const sizes = formSizes
 .split(/[,،]/)
 .map((s) => s.trim())
 .filter(Boolean);
 const colors = formColors
 .split(/[,،]/)
 .map((s) => s.trim())
 .filter(Boolean)
 .map((hex) => ({ name: hex, hex }));
 const cost = Number(formCostPrice);
 const rating = Number(formRating);
 const reviews = Number(formReviewsCount);
 const imageUrl =
 formImageUrl.trim() ||
 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600&auto=format&fit=crop&q=80';
 // Shared field values for add and edit. No invented rating, reviews,
 // badge, sizes or colors: a new product starts with none unless the
 // merchant enters them.
 const fieldValues = {
 name: formName.trim(),
 price,
 originalPrice,
 category,
 imageUrl,
 description: formDescription.trim() || undefined,
 badge: formBadge.trim() || undefined,
 tag: formTag.trim() || undefined,
 costPrice:
 formCostPrice.trim() !== '' && Number.isFinite(cost) && cost > 0 ? cost : undefined,
 sizes: sizes.length > 0 ? sizes : undefined,
 colors: colors.length > 0 ? colors : undefined,
 rating:
 formRating.trim() !== '' && Number.isFinite(rating) && rating >= 0 && rating <= 5
 ? rating
 : undefined,
 reviewsCount:
 formReviewsCount.trim() !== '' && Number.isFinite(reviews) && reviews >= 0
 ? Math.round(reviews)
 : undefined,
 soldCount: formSoldCount.trim() || undefined,
 };

 // M5 quotas (economy): new product / new category beyond the plan
 // limit is refused with a clear message; editing stays allowed.
 const effectivePlan = gatedPlanOf(effectiveIsAdminEntry ? previewPlan : null, merchantPlanOf(currentStore.planTier ?? currentStore.storeConfig.planTier));
 if (!editingProductId && productQuota(effectivePlan, currentStore.storeConfig.products.length).atLimit) {
   setFormError('وصلت للحد الأقصى للمنتجات في باقتك — رقّي للاحترافية Pro لعدد غير محدود.');
   return;
 }
 if (!actualCategoriesOf(currentStore.storeConfig.categories).includes(category)
   && categoryQuota(effectivePlan, actualCategoriesOf(currentStore.storeConfig.categories).length).atLimit) {
   setFormError('وصلت للحد الأقصى للتصنيفات في باقتك — رقّي للاحترافية Pro لعدد غير محدود.');
   return;
 }
 let updatedProducts: CustomProduct[];
 if (editingProductId) {
 const prev = currentStore.storeConfig.products.find((p) => p.id === editingProductId);
 if (!prev) return;
 // Spread the previous product so fields the form does not own
 // (id, sketchSvg, and the Module 7 fields: stockStatus, promoBadge,
 // visible, sku, stockQuantity) survive the edit unchanged.
 const updated: CustomProduct = { ...prev, ...fieldValues };
 // Module 7 reconcile: the portal form still edits colours as a hex
 // list, so rebuild colorVariants from the submitted hexes while
 // preserving each surviving colour's per-colour photos (matched by
 // hex) and its Arabic name; a newly typed hex becomes a variant with
 // the nearest curated name. Removing a hex removes its variant.
 if (prev.colorVariants && prev.colorVariants.length > 0) {
 const byHex = new Map(prev.colorVariants.map((v) => [v.hex.toLowerCase(), v]));
 updated.colorVariants = colors.length > 0
 ? colors.map((c) => {
 const kept = byHex.get(c.hex.toLowerCase());
 return kept
 ? { ...kept, hex: c.hex }
 : { id: newVariantId(), nameAr: nearestCuratedColor(c.hex).nameAr, hex: c.hex, images: [] };
 })
 : undefined;
 if (updated.colorVariants) {
 updated.colors = updated.colorVariants.map((v) => ({ name: v.nameAr, hex: v.hex }));
 }
 }
 // Keep the default gallery's main photo in sync with the form image.
 if (prev.gallery && prev.gallery.length > 0) {
 updated.gallery = [imageUrl, ...prev.gallery.slice(1).filter((g) => g !== imageUrl)];
 }
 updatedProducts = currentStore.storeConfig.products.map((p) =>
 p.id === editingProductId ? updated : p,
 );
 } else {
 playCashSound();
 const newProd: CustomProduct = { id: `p-${Date.now()}`, ...fieldValues };
 updatedProducts = [newProd, ...currentStore.storeConfig.products];
 }

 const updatedStore: TenantStoreAccount = {
 ...currentStore,
 storeConfig: {
 ...currentStore.storeConfig,
 // A custom category typed in the form joins config.categories so it
 // appears in the storefront pills (Module 7).
 categories: currentStore.storeConfig.categories.includes(category)
 ? currentStore.storeConfig.categories
 : [...currentStore.storeConfig.categories, category],
 products: updatedProducts,
 },
 };

 setCurrentStore(updatedStore);
 const updatedStores = { ...allStores, [activeSubdomain]: updatedStore };
 if (await persistStores(updatedStores)) {
   setIsProductFormOpen(false);
   resetProductForm();
 } else {
   setFormError('الحفظ ما تمش — اتأكد من النت وحاول تاني. المنتج ما اتسجلش.');
 }
 };

 // Delete Product
 const handleDeleteProduct = async (prodId: string) => {
 if (!currentStore || !activeSubdomain) return;
 playClick();
 if (confirm(t('portal.015'))) {
 const updatedProducts = currentStore.storeConfig.products.filter((p) => p.id !== prodId);
 const updatedStore: TenantStoreAccount = {
 ...currentStore,
 storeConfig: {
 ...currentStore.storeConfig,
 products: updatedProducts,
 // Tombstone the id so a Studio <-> portal merge never resurrects
 // a product deleted here (see mergeStoreConfigs).
 deletedProductIds: [...(currentStore.storeConfig.deletedProductIds ?? []), prodId],
 },
 };
 setCurrentStore(updatedStore);
 const updatedStores = { ...allStores, [activeSubdomain]: updatedStore };
 await persistStores(updatedStores);
 }
 };

  // The store's ready-to-share link (works immediately).
  const storeSlugForLink = currentStore?.subdomain || activeSubdomain || '';
  const guaranteedLiveStoreUrl = storeSlugForLink
    ? getStoreUrl(storeSlugForLink)
    : '';

  const actualLiveDomain = currentStore?.storeConfig?.customDomain && !currentStore.storeConfig.customDomain.includes('sketchorder.')
    ? currentStore.storeConfig.customDomain
    : guaranteedLiveStoreUrl;

  const handleCopyActualDomain = async () => {
    playClick();
    try {
      await navigator.clipboard.writeText(guaranteedLiveStoreUrl);
      setCopiedActualDomain(true);
      setTimeout(() => setCopiedActualDomain(false), 2500);
    } catch {
      setCopiedActualDomain(false);
    }
  };

  const handleSaveCustomDomain = async (newDomain: string) => {
    if (!currentStore || !activeSubdomain) return;
    const clean = newDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    // Never save the platform's own link (the modal used to prefill
    // the guaranteed sketchorder URL, so a bare Save overwrote
    // customDomain with the site host) or a non-domain.
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(clean)
      || KNOWN_SITE_HOSTS.includes(clean) || clean.endsWith('.vercel.app')) {
      setVercelAddNote('اكتب رابطك الخاص بس (مثال: mystore.com) — رابط متجرك الجاهز للمشاركة شغال أصلاً ومش محتاج حفظ.');
      return;
    }
    playCashSound();

    if (isVercelConfigured()) {
      setVercelAddNote(t('portal.016'));
      const vRes = await addDomainToVercel(clean);
      if (vRes.success) {
        setVercelAddNote(t('portal.017'));
      } else {
        setVercelAddNote('طلبك اتسجل — هنكمل الربط معاك، ولو احتجنا أي حاجة هنكلمك.');
      }
    }

    const updatedStore: TenantStoreAccount = {
      ...currentStore,
      customDomain: clean,
      storeConfig: {
        ...currentStore.storeConfig,
        customDomain: clean,
      },
    };
    setCurrentStore(updatedStore);
    const updatedStores = { ...allStores, [activeSubdomain]: updatedStore };
    const domainSaved = await persistStores(updatedStores);
    if (!domainSaved) {
      setVercelAddNote('حفظ الدومين ما تمش — اتأكد من النت وحاول تاني.');
      return;
    }
    // Keep the modal open when there is a friendly note to read —
    // closing immediately meant the note was never seen.
    if (!isVercelConfigured()) setIsEditDomainModalOpen(false);
    else setVercelAddNote((prev) => prev ?? 'اتحفظ طلبك — هنكمل الربط معاك ونبعتلك أول ما يشتغل.');
  };

 // ---- Merchant portal helpers ----
 const saveStoreConfig = async (
   patch: Partial<TenantStoreAccount['storeConfig']>,
 ): Promise<boolean> => {
   if (!currentStore || !activeSubdomain) return false;
   const updatedStore: TenantStoreAccount = {
     ...currentStore,
     storeConfig: { ...currentStore.storeConfig, ...patch },
   };
   setCurrentStore(updatedStore);
   return persistStores({ ...allStores, [activeSubdomain]: updatedStore });
 };
 const handleAddCategory = async () => {
   const name = newCategoryName.trim();
   if (!name || !currentStore) return;
   const plan = gatedPlanOf(effectiveIsAdminEntry ? previewPlan : null, merchantPlanOf(currentStore.planTier ?? currentStore.storeConfig.planTier));
   if (name === 'الكل' || actualCategoriesOf(currentStore.storeConfig.categories).includes(name)) {
     setCategoryNote(`تصنيف «${name}» موجود أصلاً.`);
     return;
   }
   if (categoryQuota(plan, actualCategoriesOf(currentStore.storeConfig.categories).length).atLimit) {
     setCategoryNote('وصلت للحد الأقصى للتصنيفات في باقتك — رقّي للاحترافية Pro لعدد غير محدود.');
     return;
   }
   playClick();
   setCategoryNote('');
   if (await saveStoreConfig({ categories: [...currentStore.storeConfig.categories, name] })) {
     setNewCategoryName('');
   } else {
     setCategoryNote('حفظ التصنيف ما تمش — اتأكد من النت وحاول تاني.');
   }
 };
 const handleDeleteCategory = async (name: string) => {
   if (!currentStore) return;
   const inUse = currentStore.storeConfig.products.some((prod) => prod.category === name);
   if (inUse) { alert('التصنيف مستخدم في منتجات — انقل المنتجات لتصنيف تاني الأول.'); return; }
   if (!confirm(`حذف تصنيف «${name}»؟`)) return;
   if (!(await saveStoreConfig({ categories: currentStore.storeConfig.categories.filter((c) => c !== name) }))) {
     setCategoryNote('حذف التصنيف ما اتحفظش — اتأكد من النت وحاول تاني.');
   }
 };
 const handleSaveMerchantSettings = async () => {
   if (!currentStore || !activeSubdomain) return;
   const plan = gatedPlanOf(effectiveIsAdminEntry ? previewPlan : null, merchantPlanOf(currentStore.planTier ?? currentStore.storeConfig.planTier));
   const planCaps = capabilitiesFor(plan);
   // Module 2: validate the 4-method gateway settings (Pro-gated like
   // the legacy payments config; economy saves never touch payments).
   const nextPayments = planCaps.paymentsConfig
     ? (paymentsDraft ?? resolvePaymentSettings(currentStore.storeConfig))
     : resolvePaymentSettings(currentStore.storeConfig);
   if (planCaps.paymentsConfig) {
     const paymentError = validatePaymentSettings(nextPayments);
     if (paymentError) {
       setSettingsError(paymentError);
       return;
     }
   }
   playClick();
   setSettingsError('');
   const shippingFees = sanitizeShippingFees(settingsDraft.shippingFees);
   const saneFee = (v: number | undefined) =>
     typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined;
   const next = {
     ...settingsDraft,
     // Legacy mirror stays truthful for older readers (footer capsules).
     payments: planCaps.paymentsConfig
       ? legacyPaymentsMirror(nextPayments)
       : currentStore.storeConfig.merchantSettings?.payments,
     ...(planCaps.promoCodes ? {} : { promoCodes: currentStore.storeConfig.merchantSettings?.promoCodes }),
     shippingFees,
     shippingFeeDefault: saneFee(settingsDraft.shippingFeeDefault),
     freeShippingThreshold: saneFee(settingsDraft.freeShippingThreshold),
   };
   setSettingsDraft(next);
   setPaymentsDraft(nextPayments);
   // Persist BOTH homes: store_config.paymentSettings mirror (always
   // works) + tenant_stores.payment_settings_json column via
   // paymentSettingsJson (saveTenantStore retries without the column
   // pre-SQL, so numbers are never lost).
   const updatedStore: TenantStoreAccount = {
     ...currentStore,
     paymentSettingsJson: nextPayments,
     storeConfig: {
       ...currentStore.storeConfig,
       merchantSettings: next,
       paymentSettings: nextPayments,
     },
   };
   setCurrentStore(updatedStore);
   if (await persistStores({ ...allStores, [activeSubdomain]: updatedStore })) {
     setSettingsSavedNote(true);
     window.setTimeout(() => setSettingsSavedNote(false), 3000);
   } else {
     setSettingsError('حفظ الإعدادات ما تمش — اتأكد من النت وحاول تاني.');
   }
 };
 const openReceiptLightbox = (storedPath: string) => {
   setReceiptLightbox({ url: null, loading: true });
   void tenantReceiptSignedUrl(storedPath).then((url) =>
     setReceiptLightbox({ url, loading: false }),
   );
 };
 const handleExportOrders = () => {
   if (!currentStore) return;
   const plan = gatedPlanOf(effectiveIsAdminEntry ? previewPlan : null, merchantPlanOf(currentStore.planTier ?? currentStore.storeConfig.planTier));
   if (!capabilitiesFor(plan).exportData) return;
   const blob = new Blob([ordersToCsv(orders)], { type: 'text/csv;charset=utf-8' });
   const url = URL.createObjectURL(blob);
   const a = document.createElement('a');
   a.href = url;
   a.download = `orders-${activeSubdomain ?? 'store'}.csv`;
   a.click();
   URL.revokeObjectURL(url);
 };
 const handlePrintInvoice = (order: TenantCustomerOrder) => {
   const win = window.open('', '_blank', 'width=800,height=900');
   if (!win) {
     alert(lang === 'ar' ? 'المتصفح منع نافذة الفاتورة — اسمح بالنوافذ المنبثقة وحاول تاني.' : 'The browser blocked the invoice window — allow pop-ups and try again.');
     return;
   }
   if (!currentStore) { win.close(); return; }
   // F5: print from the opener on load — the invoice HTML carries no
   // inline script (CSP would block it). Guarded once + fallback timer
   // in case load already fired before the listener attached.
   let printed = false;
   const printOnce = () => {
     if (printed || win.closed) return;
     printed = true;
     try { win.focus(); win.print(); } catch { /* user can print manually */ }
   };
   win.addEventListener('load', printOnce);
   win.document.write(invoiceHtml(order, currentStore.brandName));
   win.document.close();
   window.setTimeout(printOnce, 600);
 };
 const handleVariantStockChange = (productId: string, key: string, raw: string) => {
   if (!currentStore) return;
   const plan = gatedPlanOf(effectiveIsAdminEntry ? previewPlan : null, merchantPlanOf(currentStore.planTier ?? currentStore.storeConfig.planTier));
   if (!capabilitiesFor(plan).variantStock) return;
   const qty = raw.trim() === '' ? undefined : Math.max(0, Math.floor(Number(raw)) || 0);
   const products = currentStore.storeConfig.products.map((prod) => {
     if (prod.id !== productId) return prod;
     const variantStock = { ...(prod.variantStock ?? {}) };
     if (qty === undefined) delete variantStock[key];
     else variantStock[key] = qty;
     return { ...prod, variantStock: Object.keys(variantStock).length ? variantStock : undefined };
   });
   saveStoreConfig({ products });
 };

 // ==========================================================
 // VIEW A: OWNER-ONLY GATE (sign-in / denied / choose store)
 // The dashboard below renders only when gate === 'open'.
 // ==========================================================
 // M4 pending-only dashboard: signed-in client whose stores are all
 // still pending/rejected (or an opened tenant store still pending)
 // sees the lifecycle status screen, never an empty choose gate.
 // Pending pass-through keys off either identity artifact: lifecycle
 // entries only exist after the server-verified cloud sync for this
 // account, so a mirrored-profile user sees their pending screen
 // directly instead of a Google gate while SSO settles. Opening an
 // approved store's portal still requires the session (gateEmail).
 const lifecycleIdentityEmail = gateEmail || profileEmail;
 const lifecyclePendingOnly =
 !!lifecycleIdentityEmail &&
 !cookieIsAdmin &&
 !lifecycle.loading &&
 (lifecycle.entries.length > 0 || lifecycle.unsyncedLocalOrders.length > 0) &&
 !lifecycle.entries.some((e) => e.status === 'approved');
 const openedStorePending = gate === 'open' && currentStore?.status === 'pending';
 const pendingScreenEntries = openedStorePending && currentStore
 ? (lifecycle.entries.filter((e) => e.slug === currentStore.subdomain).length > 0
   ? lifecycle.entries.filter((e) => e.slug === currentStore.subdomain)
   : [{
       key: `tenant:${currentStore.subdomain}`,
       slug: currentStore.subdomain,
       brandName: currentStore.brandName,
       status: 'pending' as const,
       templateId: currentStore.templateId,
       plan: currentStore.planTier,
       source: 'tenant_stores' as const,
     }])
 : lifecycle.entries;
 const portalSurface = resolvePortalSurface({
 gate,
 ssoPending,
 pendingOnly: lifecyclePendingOnly,
 openedStorePending,
 myStoresCount: myStores.length,
 lifecycleLoading: lifecycle.loading,
 lifecycleEntriesCount: lifecycle.entries.length,
 });
 const slowChecking = useSlowLoading(portalSurface === 'checking');
 const handleLifecycleRefresh = async () => {
 setLifecycleRefreshing(true);
 try {
 await lifecycle.refresh();
 const stores = await loadStores();
 await runGate(stores);
 } finally {
 setLifecycleRefreshing(false);
 }
 };
 if (gate !== 'open' || !activeSubdomain || !currentStore || openedStorePending) {
 return (
 <div
 className={`min-h-screen flex flex-col justify-between transition-colors ${
 isDarkMode ? 'bg-[#111111] text-white' : 'bg-[#FAF8F5] text-[#0F0F0F]'
 } font-body antialiased selection:bg-[#C2410C] selection:text-white p-4`}
 >
 {/* Top Navbar */}
 <header className="max-w-7xl mx-auto w-full py-4 flex items-center justify-between">
 <button
 onClick={() => {
 playClick();
 onBackToHome();
 }}
 data-portal-back=""
 className="flex min-h-11 items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl border border-inherit/30 hover:border-[#D9722B] dark:border-[#D9722B]/60"
 >
 <ArrowRight className="w-4 h-4 ml-0.5" />
 <span>{t('portal.070')}</span>
 </button>

 </header>

 {/* Owner-only access gate */}
 <div className="max-w-md w-full mx-auto my-auto space-y-6 animate-fadeIn">
 {portalSurface === 'pending' ? (
 <>
 <UnsyncedLocalOrderNotices
 orders={lifecycle.unsyncedLocalOrders}
 isDarkMode={isDarkMode}
 onChanged={() => void handleLifecycleRefresh()}
 />
 {pendingScreenEntries.length > 0 && (
 <PendingStatusScreen
 entries={pendingScreenEntries}
 isDarkMode={isDarkMode}
 refreshing={lifecycleRefreshing}
 onRefresh={() => void handleLifecycleRefresh()}
 onOpenPortal={(slug) => void handleChooseStore(slug)}
 onChanged={() => void handleLifecycleRefresh()}
 />
 )}
 </>
 ) : portalSurface === 'checking' ? (
 <div
 className={`p-8 rounded-3xl border-2 shadow-2xl text-center space-y-4 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[6px_6px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[6px_6px_0px_#0F0F0F]'
 }`}
 >
 <PageSkeleton
   compact
   dark={isDarkMode}
   label={t('portal.071')}
   slow={slowChecking}
   slowLabel={lang === 'ar' ? 'التحميل طول شوية — اتأكد من النت وحاول تاني.' : 'This is taking longer than usual. Check your connection and retry.'}
   retryLabel={lang === 'ar' ? 'حاول تاني' : 'Retry'}
   onRetry={() => void handleLifecycleRefresh()}
 />
 </div>
 ) : portalSurface === 'denied' ? (
 <div
 className={`p-6 sm:p-8 rounded-3xl border-2 shadow-2xl text-center space-y-5 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[6px_6px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[6px_6px_0px_#0F0F0F]'
 }`}
 >
 <div className="w-16 h-16 mx-auto rounded-2xl bg-red-500/10 border-2 border-red-500 text-red-700 dark:text-red-400 flex items-center justify-center -rotate-3">
 <ShieldAlert className="w-8 h-8" />
 </div>
 <div>
 <h2 className="font-heading font-black text-2xl">{t('portal.072')}</h2>
 <p className="text-xs font-bold opacity-70 mt-1 leading-relaxed">
 {gateNote || t('portal.023')}
 </p>
 <p className="text-xs font-bold opacity-70 mt-2 leading-relaxed">{t('portal.073')}</p>
 </div>
 <div className="flex justify-center">
 {renderGateSignIn()}
 </div>
 <button
 onClick={() => {
 playClick();
 onBackToHome();
 }}
 className="w-full py-3 rounded-2xl border-2 border-inherit/30 font-black text-sm"
 >{t('portal.070')}</button>
 </div>
 ) : portalSurface === 'choose' || portalSurface === 'empty' ? (
 <div
 className={`p-6 sm:p-8 rounded-3xl border-2 shadow-2xl text-center space-y-5 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[6px_6px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[6px_6px_0px_#0F0F0F]'
 }`}
 >
 <div className="w-16 h-16 mx-auto rounded-2xl bg-[#C2410C]/10 border-2 border-[#D9722B] text-[#C2410C] dark:text-[#E88B4D] flex items-center justify-center -rotate-3">
 <Store className="w-8 h-8" />
 </div>
 <div>
 <h2 className="font-heading font-black text-2xl">
 {portalSurface === 'empty' ? t('portal.175') : t('portal.074')}
 </h2>
 {portalSurface !== 'empty' && (
 <p className="text-xs font-bold opacity-70 mt-1">{t('portal.075')}</p>
 )}
 {gateNote && (
 <p className="text-xs font-bold text-[#C2410C] dark:text-[#E88B4D] mt-2 leading-relaxed">{gateNote}</p>
 )}
 </div>
 <UnsyncedLocalOrderNotices
 orders={lifecycle.unsyncedLocalOrders}
 isDarkMode={isDarkMode}
 onChanged={() => void handleLifecycleRefresh()}
 />
 {portalSurface === 'empty' ? (
 <>
 <p className="text-xs font-bold opacity-70 leading-relaxed">{t('portal.076')}</p>
 <button
 type="button"
 onClick={() => {
 playClick();
 window.location.hash = '#/templates';
 }}
 className="w-full py-3 rounded-2xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-black text-sm transition-colors"
 >{t('portal.173')}</button>
 </>
 ) : myStores.length === 0 ? (
 <p className="text-xs font-bold opacity-70 leading-relaxed">{t('portal.076')}</p>
 ) : (() => {
 const isAdmin = cookieIsAdmin;
 const own = myStores.filter((st) => emailsMatch(st.ownerEmail, gateEmail));
 const clients = isAdmin ? myStores.filter((st) => !emailsMatch(st.ownerEmail, gateEmail)) : [];
 const visible = isAdmin ? null : own;
 const row = (st: TenantStoreAccount, adminBadge: boolean) => (
 <button
 key={st.subdomain}
 type="button"
 onClick={() => handleChooseStore(st.subdomain)}
 className={`w-full p-2.5 rounded-xl border text-xs font-black flex items-center justify-between gap-2 transition-colors ${
 isDarkMode
 ? 'bg-[#1C1C1C] hover:bg-[#262626] border-[#333333]'
 : 'bg-slate-50 hover:bg-slate-100 border-slate-300'
 }`}
 >
 <span className="flex min-w-0 items-center gap-2">
 <span className="w-2 h-2 shrink-0 rounded-full bg-[#D9722B]"></span>
 <span className="truncate">{st.brandName}</span>
 {adminBadge && <span className="shrink-0 rounded-full bg-[#141517] px-2 py-0.5 text-[10px] font-black text-white">صلاحية أدمن</span>}
 </span>
 <span dir="ltr" className="shrink-0 rounded-full border border-black/10 px-2 py-0.5 text-[11px] text-[#C2410C] dark:text-[#E88B4D]">/store/{st.subdomain}</span>
 </button>
 );
 if (!isAdmin) return <div className="flex flex-col gap-2">{(visible ?? []).map((st) => row(st, false))}</div>;
 return (
 <div className="flex flex-col gap-4 text-right">
 <div className="flex flex-col gap-2">
 <p className="text-[11px] font-black opacity-60">متاجرك الشخصية</p>
 {own.length > 0 ? own.map((st) => row(st, false)) : <p className="text-[11px] font-bold opacity-60">لا توجد متاجر شخصية.</p>}
 </div>
 <div className="flex flex-col gap-2">
 <p className="text-[11px] font-black opacity-60">متاجر العملاء (دخول دعم الأدمن فقط — لا يظهر للعملاء)</p>
 {clients.map((st) => row(st, true))}
 </div>
 </div>
 );
 })()}
 {/* Signed in already — no duplicate Google gate here; switching
     accounts is the only identity action on this surface. */}
 <button
 type="button"
 onClick={handleSwitchAccount}
 disabled={switchingAccount}
 aria-busy={switchingAccount}
 className="w-full py-2.5 rounded-2xl border-2 border-inherit/30 font-black text-xs opacity-70 hover:opacity-100 disabled:opacity-70 disabled:cursor-wait flex items-center justify-center gap-2"
 >
 {switchingAccount && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
 {switchingAccount ? t('auth.005') : t('portal.077')}
 </button>
 {/* Prompt2 empty «متاجري» back: explicit in-card exit, not only
     the header button (empty state must never feel like a trap). */}
 <button
 type="button"
 data-portal-empty-back=""
 onClick={() => {
 playClick();
 onBackToHome();
 }}
 className="w-full min-h-11 py-2.5 rounded-2xl border-2 border-inherit/30 font-black text-xs opacity-70 hover:opacity-100"
 >{t('portal.070')}</button>
 </div>
 ) : (
 <div
 className={`p-6 sm:p-8 rounded-3xl border-2 shadow-2xl text-center space-y-5 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[6px_6px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[6px_6px_0px_#0F0F0F]'
 }`}
 >
 <div className="w-16 h-16 mx-auto rounded-2xl bg-[#D9722B]/10 border-2 border-[#D9722B] text-[#C2410C] dark:text-[#E88B4D] flex items-center justify-center -rotate-3">
 <Store className="w-8 h-8" />
 </div>
 <div>
 <h2 className="font-heading font-black text-2xl">{t('portal.078')}</h2>
 <p className="text-xs font-bold opacity-70 mt-1 leading-relaxed">{t('portal.079')}</p>
 {gateNote && (
 <p className="text-xs font-bold text-[#C2410C] dark:text-[#E88B4D] mt-2 leading-relaxed">{gateNote}</p>
 )}
 </div>
 <div className="flex justify-center">
 {renderGateSignIn()}
 </div>
 <p className="text-[11px] font-bold opacity-60 leading-relaxed">{t('portal.080')}</p>
 <button
 onClick={() => {
 playClick();
 onBackToHome();
 }}
 className="w-full py-3 rounded-2xl border-2 border-inherit/30 font-black text-sm"
 >{t('portal.070')}</button>
 </div>
 )}
 </div>

 <footer className="py-4 text-center text-xs opacity-50 font-bold">كل متجر مستقل بطلباته ومنتجاته</footer>
 </div>
 );
 }

 // ==========================================================
 // VIEW B: ACTIVE MERCHANT DASHBOARD (Logged In)
 // ==========================================================
 const totalSales = orders
 .filter((o) => o.status !== 'cancelled')
 .reduce((sum, o) => sum + o.totalAmount, 0);
 const newOrdersCount = orders.filter((o) => o.status === 'new').length;

 // ---- Plan gating (M5 capability engine, config/merchant-plans.ts) ----
 // Real plan from the bought planTier (standard=economy 1250, pro 2400,
 // custom). previewPlan only re-renders locks/quotas for preview —
 // it never grants or removes real features server-side, and the
 // banner below says so whenever it differs from the real plan.
 // ⚠️ Economy quotas/locks differ from the 2026-12-01 definitions;
 // Kareem confirmation pending (see merchant-plans.ts FLAG).
 const realPlan: MerchantPlanId = merchantPlanOf(currentStore.planTier ?? currentStore.storeConfig.planTier);
 const effectivePlan: MerchantPlanId = gatedPlanOf(effectiveIsAdminEntry ? previewPlan : null, realPlan);
 const caps = capabilitiesFor(effectivePlan);
 const hasAnalytics = caps.analytics;
 const isPreviewingOtherPlan = effectiveIsAdminEntry && previewPlan !== null && previewPlan !== realPlan;
 const upgradeAction = effectiveIsAdminEntry ? null : () => setIsPlanUpgradeOpen(true);
 const prodQuota = productQuota(effectivePlan, currentStore.storeConfig.products.length);
 const actualCategories = actualCategoriesOf(currentStore.storeConfig.categories);
 const catQuotaRaw = categoryQuota(effectivePlan, actualCategories.length);
 // Economy display is min(actual, 4)/4 — «الكل» never counts and a
 // legacy over-quota list never shows e.g. 7/4.
 const catQuota = effectivePlan === 'economy'
   ? { ...catQuotaRaw, used: Math.min(actualCategories.length, catQuotaRaw.max) }
   : catQuotaRaw;
 const customers = customersFromOrders(orders);
 const peak = peakHours(orders);
 const peakMax = Math.max(1, ...peak.map((h) => h.orders));
 const billable = orders.filter((o) => o.status !== 'cancelled');
 const frozenProfit = billable.reduce((sum, o) => sum + (o.netProfit ?? 0), 0);
 const hasFrozenProfit = billable.some((o) => typeof o.netProfit === 'number');
 const expensesTotal = expenses.reduce((sum, e) => sum + e.amount, 0);
 const lowStockProducts = currentStore.storeConfig.products.filter(
   (prod) => ['out', 'low'].includes(inventoryHealth(prod).health),
 );
 const drawerOrder = drawerOrderId ? orders.find((o) => o.id === drawerOrderId) ?? null : null;

 // ---- Real Analytics (Pro/Custom only) — computed ONLY from the store's
 // real orders. No demo figures, no invented numbers: empty means empty. ----
 const analyticsBillableOrders = orders.filter((o) => o.status !== 'cancelled');
 const analyticsRevenue = analyticsBillableOrders.reduce((sum, o) => sum + o.totalAmount, 0);
 const avgOrderValue =
 analyticsBillableOrders.length > 0 ? Math.round(analyticsRevenue / analyticsBillableOrders.length) : 0;
 const deliveredCount = orders.filter((o) => o.status === 'delivered').length;
 const statusCounts: Record<TenantCustomerOrder['status'], number> = {
 new: 0, confirmed: 0, shipped: 0, delivered: 0, cancelled: 0,
 };
 orders.forEach((o) => {
 statusCounts[o.status] += 1;
 });
 const STATUS_LABELS: Record<TenantCustomerOrder['status'], string> = {
 new: t('portal.024'),
 confirmed: t('portal.025'),
 shipped: t('portal.026'),
 delivered: t('portal.027'),
 cancelled: t('portal.028'),
 };
 const topProductsMap = new Map<
 string,
 { name: string; units: number; revenue: number; imageUrl: string }
 >();
 analyticsBillableOrders.forEach((o) => {
 o.items.forEach((item) => {
 const entry = topProductsMap.get(item.name) ?? {
 name: item.name,
 units: 0,
 revenue: 0,
 imageUrl: item.imageUrl,
 };
 entry.units += item.quantity;
 entry.revenue += item.price * item.quantity;
 topProductsMap.set(item.name, entry);
 });
 });
 const topProducts = [...topProductsMap.values()]
 .sort((a, b) => b.revenue - a.revenue)
 .slice(0, 5);
 const recentAnalyticsOrders = orders.slice(0, 5);
 // Referral hub («الكوبون والمكافآت»): prominent card in Overview +
 // its own tab. Coupon {SLUG}SK, copy + WhatsApp share, 3 benefit
 // bullets, X/2 progress, and at >=2 the dual reward choice.
 const referralCode = referralCodeForSlug(activeSubdomain ?? currentStore.subdomain);
 const creditedReferrals = referral.status?.creditedCount ?? 0;
 // FLOW-33: milestones, not a one-time cap — every 2 credited = 1
 // reward; progress dots show the road to the NEXT milestone.
 const milestonesEarned =
   referral.status?.milestonesEarned ??
   Math.floor(creditedReferrals / REFERRAL_UNLOCK_THRESHOLD);
 const milestonesClaimed = referral.status?.milestonesClaimed ?? 0;
 const milestonesAvailable =
   referral.status?.milestonesAvailable ??
   Math.max(0, milestonesEarned - milestonesClaimed);
 const referralProgress =
   milestonesAvailable > 0
     ? REFERRAL_UNLOCK_THRESHOLD
     : creditedReferrals % REFERRAL_UNLOCK_THRESHOLD;
 const rewardReady = milestonesAvailable > 0 || referral.status?.claimAvailable === true;
 const pendingSecondStore = referral.status?.pendingSecondStore ?? null;
 const renderReferralHub = () => (
 <div
 className={`p-5 rounded-2xl border-2 space-y-3 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 }`}
 data-referral-card
 >
 <div>
 <h3 className="font-heading font-black text-base flex items-center gap-2">
 <Gift className="w-5 h-5 text-[#C2410C] dark:text-[#E88B4D]" />
 الكوبون والمكافآت
 </h3>
 <ul className="mt-2 space-y-1.5 text-xs font-bold leading-relaxed">
 <li className="flex items-start gap-2"><span aria-hidden className="text-[#C2410C] dark:text-[#E88B4D]">✓</span><span>صاحبك بياخد خصم 10% فوري لما يستخدم الكوبون بتاعك وهو بيشتري متجره.</span></li>
 <li className="flex items-start gap-2"><span aria-hidden className="text-[#C2410C] dark:text-[#E88B4D]">✓</span><span>لما صديقين يشتروا بالكوبون ويُعتمد طلبهم، بتفتح مكافأتك المجانية فوراً.</span></li>
 <li className="flex items-start gap-2"><span aria-hidden className="text-[#C2410C] dark:text-[#E88B4D]">✓</span><span>بتختار بنفسك حاجة واحدة من الاتنين: ترقية متجرك الحالي للباقة الاحترافية Pro مجاناً، أو امتلاك متجر اقتصادي تاني مجاناً بالكامل.</span></li>
 </ul>
 </div>
 <div className="flex flex-wrap items-center gap-2">
 <span dir="ltr" className="px-3 py-2 rounded-xl border-2 border-dashed border-[#D9722B] bg-[#C2410C]/[0.07] font-black text-sm" data-referral-code>
 {referralCode}
 </span>
 <button
 type="button"
 onClick={() => {
 void navigator.clipboard?.writeText(referralCode).then(() => {
   setReferralCopied(true);
   window.setTimeout(() => setReferralCopied(false), 2000);
 }).catch(() => setReferralCopied(false));
 }}
 className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#C2410C] text-white text-xs font-black"
 >
 {referralCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
 {referralCopied ? 'اتنسخ!' : 'نسخ الكوبون'}
 </button>
 <a
 href={`https://wa.me/?text=${encodeURIComponent(`استخدم كوبون ${referralCode} وانت بتشتري متجرك من Sketch Order وهتاخد خصم 10% 🎁`)}`}
 target="_blank"
 rel="noreferrer"
 data-referral-whatsapp-share
 className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#141517] text-white dark:bg-white dark:text-[#141517] text-xs font-black"
 >
 <MessageCircle className="w-4 h-4" />
 مشاركة على واتساب
 </a>
 </div>
 <div className="space-y-1.5">
 <div className="flex items-center gap-2">
 <span className="flex items-center gap-1" aria-hidden>
 {Array.from({ length: REFERRAL_UNLOCK_THRESHOLD }).map((_, i) => (
 <span key={i} className={`h-2.5 w-2.5 rounded-full ${i < referralProgress ? 'bg-[#C2410C]' : 'bg-black/15 dark:bg-white/15'}`} />
 ))}
 </span>
 <span className="text-xs font-black tabular-nums" data-referral-progress>
 إحالات مؤكدة: {creditedReferrals} — للمكافأة الجاية: {referralProgress}/{REFERRAL_UNLOCK_THRESHOLD}
 {milestonesAvailable > 0 ? ` — عندك ${milestonesAvailable} مكافأة مستنية الاستلام` : ''}
 {milestonesClaimed > 0 ? ` — استلمت ${milestonesClaimed} قبل كده` : ''}
 {(referral.status?.pendingCount ?? 0) > 0
 ? ` — ${referral.status?.pendingCount} مستنية اعتماد`
 : ''}
 </span>
 </div>
 <div className="h-2.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10" role="progressbar" aria-valuenow={referralProgress} aria-valuemin={0} aria-valuemax={REFERRAL_UNLOCK_THRESHOLD}>
 <div className="h-full rounded-full bg-[#D9722B] transition-all" style={{ width: `${(referralProgress / REFERRAL_UNLOCK_THRESHOLD) * 100}%` }} />
 </div>
 </div>
 {(referral.status?.referrals.length ?? 0) > 0 && (
 <ul className="space-y-1 text-xs font-bold">
 {referral.status?.referrals.slice(0, 6).map((r) => (
 <li key={r.referredSlug} className="flex items-center justify-between gap-2 border-b border-inherit/10 pb-1 last:border-0">
 <span dir="ltr">{r.referredSlug}</span>
 <span className={r.status === 'credited' ? 'text-emerald-700 dark:text-emerald-400 font-black' : 'opacity-60'}>
 {r.status === 'credited' ? 'مؤكدة ✓' : 'مستنية الاعتماد'}
 </span>
 </li>
 ))}
 </ul>
 )}
 {referral.status?.schemaMissing && (
 <p className="text-[11px] font-bold opacity-70" data-referral-schema-missing>
 نظام المكافآت لسه بيتم تفعيله — الكوبون شغال في الشراء، والإحالات والمكافأة هيظهروا هنا أول ما التفعيل يكمل.
 </p>
 )}
 {claimNote && (
 <p className="text-xs font-black px-3 py-2 rounded-xl bg-emerald-500/10 border-2 border-emerald-500/40 text-emerald-700 dark:text-emerald-400" data-referral-claim-note>
 {claimNote}
 </p>
 )}
 {pendingSecondStore && !effectiveIsAdminEntry ? (
 <div className="space-y-2" data-referral-pending-second-store>
 <p className="text-xs font-black text-emerald-700 dark:text-emerald-400">
 مكافأتك محفوظة: متجر تاني مجاني بالباقة الاقتصادية — كمّل إنشاءه دلوقتي:
 </p>
 <button
 type="button"
 disabled={claimBusy || referral.status?.schemaMissing}
 onClick={openSecondStoreModal}
 data-reward-fulfil="second_economy_store"
 className="w-full px-4 py-2.5 rounded-xl bg-[#C2410C] text-white text-xs font-black disabled:opacity-50"
 >
 إنشاء متجري التاني المجاني
 </button>
 </div>
 ) : referral.loading ? (
 <p className="text-xs font-bold opacity-70" data-referral-loading>
 بنشوف إحالاتك…
 </p>
 ) : effectiveIsAdminEntry ? (
 <p className="text-xs font-bold opacity-70">
 استلام المكافأة بيتم من حساب صاحب المتجر نفسه.
 </p>
 ) : rewardReady ? (
 <div className="space-y-2" data-referral-reward-choice>
 <p className="text-xs font-black text-emerald-700 dark:text-emerald-400">
 مبروك! عندك مكافأة مستنية — اختار واحدة من الاتنين (كل إحالتين مؤكدتين = مكافأة جديدة):
 </p>
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <div className="rounded-2xl border-2 border-inherit/20 p-4 space-y-2" data-reward-option="pro_upgrade">
 <p className="text-sm font-black">الاختيار الأول: ترقية مجانية للاحترافية Pro</p>
 <p className="text-[11px] font-bold opacity-70 leading-relaxed">
 {realPlan === 'economy'
 ? 'متجرك الحالي يترقى للباقة الاحترافية بكل أدواتها، من غير ما تدفع فرق الباقة.'
 : 'متجرك أصلاً على باقة أعلى من الاقتصادية، فالاختيار ده مش متاح ليك.'}
 </p>
 <button
 type="button"
 disabled={claimBusy || realPlan !== 'economy' || referral.status?.schemaMissing}
 onClick={() => void handleClaimReward('pro_upgrade')}
 data-reward-claim="pro_upgrade"
 className="w-full px-4 py-2.5 rounded-xl bg-[#C2410C] text-white text-xs font-black disabled:opacity-50"
 >
 {claimBusy ? 'بنستلم…' : 'اختيار الترقية المجانية'}
 </button>
 </div>
 <div className="rounded-2xl border-2 border-inherit/20 p-4 space-y-2" data-reward-option="second_economy_store">
 <p className="text-sm font-black">الاختيار التاني: متجر تاني مجاناً</p>
 <p className="text-[11px] font-bold opacity-70 leading-relaxed">
 متجر إضافي كامل بالباقة الاقتصادية — هتختار القالب واسم المتجر ورابطه، وهيتعمل ويتفعّل فوراً.
 </p>
 <button
 type="button"
 disabled={claimBusy || referral.status?.schemaMissing}
 onClick={openSecondStoreModal}
 data-reward-claim="second_economy_store"
 className="w-full px-4 py-2.5 rounded-xl bg-[#C2410C] text-white text-xs font-black disabled:opacity-50"
 >
 {claimBusy ? 'بنستلم…' : 'اختيار المتجر التاني المجاني'}
 </button>
 </div>
 </div>
 </div>
 ) : (
 <p className="text-xs font-bold opacity-70">
 لسه محتاج {REFERRAL_UNLOCK_THRESHOLD - referralProgress} إحالة مؤكدة عشان تكمل مكافأتك الجاية.{milestonesClaimed > 0 ? ` (استلمت ${milestonesClaimed} مكافأة قبل كده — كل إحالتين جداد بمكافأة جديدة.)` : ''}
 </p>
 )}
 {createdSecondStoreSlug && (
 <p className="text-xs font-black px-3 py-2 rounded-xl bg-emerald-500/10 border-2 border-emerald-500/40 text-emerald-700 dark:text-emerald-400" data-second-store-created>
 متجرك التاني جاهز:{' '}
 <a dir="ltr" className="underline" href={`#/store/${createdSecondStoreSlug}`}>
 {createdSecondStoreSlug}
 </a>
 {' '}— هتلاقيه في «مواقعي» وتقدر تديره من هنا.
 </p>
 )}
 {secondStoreOpen && (
 <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/60 p-3" role="dialog" aria-modal="true" data-second-store-modal>
 <div className={`w-full max-w-md rounded-2xl border-2 p-5 space-y-3 max-h-[92vh] overflow-y-auto ${isDarkMode ? 'bg-[#1C1C1C] border-[#333333] text-white' : 'bg-white border-[#0F0F0F] text-[#141517]'}`}>
 <h4 className="font-heading font-black text-base">إنشاء متجرك التاني المجاني</h4>
 <p className="text-[11px] font-bold opacity-70 leading-relaxed">
 اختار القالب واسم المتجر ورابطه — هيتعمل ويتفعّل فوراً بالباقة الاقتصادية، وتقدر تعدّل كل حاجة فيه بعد كده من لوحة التحكم.
 </p>
 <label className="block space-y-1">
 <span className="text-xs font-black">قالب المتجر</span>
 <SketchSelect
 value={claimTemplateId}
 onChange={setClaimTemplateId}
 aria-label="اختار قالب متجرك التاني"
 placeholder="اختار القالب…"
 options={STUDIO_TEMPLATES.filter((tpl) => tpl.id !== currentStore.templateId).map((tpl) => ({
   value: tpl.id,
   label: templateDisplayName(tpl.nameEn),
 }))}
 />
 </label>
 <label className="block space-y-1">
 <span className="text-xs font-black">اسم المتجر</span>
 <input
 value={secondStoreName}
 onChange={(e) => setSecondStoreName(e.target.value)}
 placeholder="مثال: متجر النور"
 className="w-full p-2.5 rounded-xl border border-black/20 dark:border-white/20 bg-transparent text-sm font-bold"
 data-second-store-name
 />
 </label>
 <label className="block space-y-1">
 <span className="text-xs font-black">رابط المتجر (إنجليزي)</span>
 <input
 dir="ltr"
 value={secondStoreSlug}
 onChange={(e) => setSecondStoreSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
 placeholder="my-second-store"
 className="w-full p-2.5 rounded-xl border border-black/20 dark:border-white/20 bg-transparent text-sm font-bold text-left"
 data-second-store-slug
 />
 </label>
 <p className="text-[11px] font-black" data-second-store-slug-state={secondStoreSlugState}>
 {secondStoreSlugState === 'checking' && 'بنشوف الرابط متاح ولا لأ…'}
 {secondStoreSlugState === 'available' && <span className="text-emerald-700 dark:text-emerald-400">الرابط متاح ✓</span>}
 {secondStoreSlugState === 'taken' && <span className="text-red-600 dark:text-red-400">الرابط ده مستخدم — جرّب رابط تاني.</span>}
 {secondStoreSlugState === 'invalid' && <span className="text-red-600 dark:text-red-400">الرابط لازم يكون 3 حروف إنجليزي أو أرقام على الأقل، ومش اسم محجوز.</span>}
 {secondStoreSlugState === 'error' && <span className="text-red-600 dark:text-red-400">تعذّر التأكد من الرابط دلوقتي — اتأكد من النت وحاول تاني.</span>}
 </p>
 {secondStoreError && (
 <p className="text-xs font-black px-3 py-2 rounded-xl bg-red-500/10 border-2 border-red-500/40 text-red-700 dark:text-red-400" data-second-store-error>
 {secondStoreError}
 </p>
 )}
 <div className="flex gap-2">
 <button
 type="button"
 disabled={
   claimBusy ||
   !claimTemplateId ||
   secondStoreName.trim().length < 2 ||
   secondStoreSlugState !== 'available'
 }
 onClick={() => void handleClaimReward('second_economy_store', {
   templateSlug: claimTemplateId,
   newStoreSlug: secondStoreSlug.trim().toLowerCase(),
   storeName: secondStoreName.trim(),
 })}
 data-second-store-submit
 className="flex-1 px-4 py-2.5 rounded-xl bg-[#C2410C] text-white text-xs font-black disabled:opacity-50"
 >
 {claimBusy ? 'بنعمل متجرك…' : 'إنشاء وتفعيل المتجر'}
 </button>
 <button
 type="button"
 disabled={claimBusy}
 onClick={() => setSecondStoreOpen(false)}
 className="px-4 py-2.5 rounded-xl border-2 border-black/20 dark:border-white/20 text-xs font-black disabled:opacity-50"
 >
 إلغاء
 </button>
 </div>
 </div>
 </div>
 )}
 </div>
 );


 // ---- Module 3: clean portal shell (Admin OS discipline) ----
 // Grouped side menu replaces the wrapped tab pile + متاجرك chips +
 // plan badges that used to dump in the middle of the page.
 const PORTAL_SECTION_TITLES: Record<typeof activeTab, string> = {
   overview: 'نظرة عامة',
   orders: 'أوردرات الزبائن',
   products: 'إدارة المنتجات',
   categories: 'التصنيفات',
   customers: 'العملاء',
   analytics: 'التحليلات والأرباح',
   referrals: 'الكوبون والمكافآت',
   settings: 'الشحن وطرق الدفع',
 };
 const goPortalTab = (tab: typeof activeTab) => {
   playClick();
   setActiveTab(tab);
   setPortalNavOpen(false);
   // ?tab= follows the click via replaceState (no history spam, no
   // router remount); a reload/deep link reopens this exact section.
   syncPortalUrl(activeSubdomainRef.current, tab);
 };
 const portalNavItem = (
   tab: typeof activeTab,
   label: string,
   icon: React.ReactNode,
   badge?: React.ReactNode,
 ) => (
   <button
     key={tab}
     type="button"
     data-portal-tab={tab}
     aria-current={activeTab === tab ? 'page' : undefined}
     onClick={() => goPortalTab(tab)}
     className={`relative flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-[13px] font-black transition-colors ${
       activeTab === tab
         ? 'bg-[#141517] text-white dark:bg-white dark:text-[#141517]'
         : 'opacity-75 hover:opacity-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
     }`}
   >
     {activeTab === tab && (
       <span aria-hidden className="absolute inset-y-2 start-0 w-1 rounded-full bg-[#F97316]" />
     )}
     <span className="shrink-0">{icon}</span>
     <span className="flex-1 min-w-0 truncate">{label}</span>
     {badge}
   </button>
 );
 const renderPortalSideMenu = () => (
   <div className="flex h-full flex-col gap-4 overflow-y-auto p-4" data-portal-side-menu>
    {/* Return to site — TOP of the right sidebar (Kareem 2026-12-16) */}
    <button
      type="button"
      data-portal-back-to-site
      onClick={() => { playClick(); setPortalNavOpen(false); onBackToHome(); }}
      className="flex w-full items-center gap-2 rounded-xl border-2 border-black/15 dark:border-white/20 px-3 py-2.5 text-xs font-black hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
    >
      <ArrowRight className="h-4 w-4 shrink-0" />
      العودة للموقع
    </button>
     {/* Store switcher — ONE dropdown, never a chip pile */}
     <div className="space-y-1.5">
       <p className="text-[11px] font-black opacity-60">متاجرك</p>
       {myStores.length > 1 ? (
         <SketchSelect
           value={currentStore.subdomain}
           onChange={(v) => { if (v !== currentStore.subdomain) { setPortalNavOpen(false); handleChooseStore(v); } }}
           theme={isDarkMode ? 'dark' : 'light'}
           aria-label="تبديل المتجر"
           className="w-full p-2.5 rounded-xl border-2 border-black/15 dark:border-white/15 bg-transparent font-black text-xs"
           dataAttributes={{ 'data-store-switcher': '' }}
           options={myStores.map((st) => ({ value: st.subdomain, label: `المتجر الحالي: ${st.brandName}` }))}
         />
       ) : (
         <p className="rounded-xl border-2 border-black/10 dark:border-white/10 px-3 py-2.5 text-xs font-black truncate" data-store-switcher>
           المتجر الحالي: {currentStore.brandName}
         </p>
       )}
     </div>
     <nav className="space-y-4" aria-label="أقسام لوحة التاجر">
       <div className="space-y-1">
         <p className="px-1 pb-1 text-[11px] font-black opacity-50">إدارة المتجر</p>
         {portalNavItem('overview', 'نظرة عامة', <LayoutDashboard className="h-4 w-4" />)}
         {portalNavItem('orders', 'أوردرات الزبائن', <ShoppingBag className="h-4 w-4" />,
           newOrdersCount > 0 ? (
             <span className="rounded-full bg-[#C2410C] px-2 py-0.5 text-[11px] font-black text-white tabular-nums">{newOrdersCount} جديد</span>
           ) : (
             <span className="text-[11px] font-black opacity-50 tabular-nums">{orders.length}</span>
           ))}
         {portalNavItem('products', 'إدارة المنتجات', <Package className="h-4 w-4" />,
           <span className="text-[11px] font-black opacity-50 tabular-nums">{currentStore.storeConfig.products.length}</span>)}
         {portalNavItem('categories', 'التصنيفات', <FolderTree className="h-4 w-4" />,
           <span className="rounded-full border border-black/15 dark:border-white/20 px-2 py-0.5 text-[11px] font-black tabular-nums">
             {effectivePlan === 'economy' ? `${Math.min(actualCategories.length, 4)}/4` : actualCategories.length}
           </span>)}
         {portalNavItem('customers', 'العملاء', <Users className="h-4 w-4" />,
           <span className="text-[11px] font-black opacity-50 tabular-nums">{customers.length}</span>)}
       </div>
       <div className="space-y-1">
         <p className="px-1 pb-1 text-[11px] font-black opacity-50">النمو والتشغيل</p>
         {portalNavItem('analytics', 'التحليلات والأرباح', <BarChart3 className="h-4 w-4" />,
           !hasAnalytics ? <Lock className="h-3.5 w-3.5 opacity-60" /> : undefined)}
         {portalNavItem('referrals', 'الكوبون والمكافآت', <Gift className="h-4 w-4" />,
           <span className="rounded-full border border-black/15 dark:border-white/20 px-2 py-0.5 text-[11px] font-black tabular-nums">{referralProgress}/{REFERRAL_UNLOCK_THRESHOLD}</span>)}
         {portalNavItem('settings', 'الشحن وطرق الدفع', <CreditCard className="h-4 w-4" />)}
       </div>
     </nav>
     {/* Compact plan footer — read-only, no fake Pro/Custom tabs */}
     <div className="mt-auto space-y-2.5 border-t border-black/10 dark:border-white/10 pt-4" data-portal-plan-footer>
       {effectiveIsAdminEntry && (
         <PlanPreviewSwitcher
           value={previewPlan ?? realPlan}
           realPlan={realPlan}
           dark={isDarkMode}
           onChange={(plan) => { playClick(); setPreviewPlan(plan === realPlan || PLAN_RANK[plan] > PLAN_RANK[realPlan] ? null : plan); }}
         />
       )}
       <p className="text-xs font-black" data-current-plan-strip>
         باقتك الحالية: {MERCHANT_PLAN_LABEL_AR[realPlan]}
       </p>
       {realPlan === 'economy' && !effectiveIsAdminEntry && (
         <button
           type="button"
           onClick={() => { playClick(); setPortalNavOpen(false); setIsPlanUpgradeOpen(true); }}
           className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] px-3 py-2.5 text-xs font-black text-white transition-transform active:scale-95"
         >
           <Crown className="h-4 w-4" />
           ترقية للباقة الاحترافية ←
         </button>
       )}
       {realPlan === 'economy' && (
         <p className="text-[11px] font-bold opacity-60 tabular-nums">
           {effectiveIsAdminEntry
             ? upgradeDiffEgp === null ? 'جار تحميل سعر الترقية…' : `الترقية بيطلبها صاحب المتجر من حسابه — فرق الباقة ${formatNum(upgradeDiffEgp)} ج.م.`
             : upgradeDiffEgp === null ? 'جار تحميل سعر الترقية…' : `ادفع فرق الباقة بس (${formatNum(upgradeDiffEgp)} ج.م) وفعّل كل أدوات الاحترافية Pro`}
         </p>
       )}
     </div>
   </div>
 );


 return (
 <div
 className={`min-h-screen tabular-nums transition-colors ${
 isDarkMode ? 'bg-[#111111] text-white' : 'bg-[#FAF8F5] text-[#0F0F0F]'
 } font-body antialiased selection:bg-[#C2410C] selection:text-white pb-20 lg:pr-[260px]`}
 >
 {/* Module 3 shell: fixed RTL sidebar (desktop) + side drawer (mobile) */}
 <aside
   data-portal-sidebar
   className={`fixed inset-y-0 right-0 z-40 hidden w-[260px] border-l-2 lg:block ${isDarkMode ? 'bg-[#161616] border-[#333333]' : 'bg-white border-[#0F0F0F]'}`}
 >
   {renderPortalSideMenu()}
 </aside>
 {portalNavOpen && (
   <div className="fixed inset-0 z-[90] lg:hidden" role="dialog" aria-modal="true" aria-label="قائمة لوحة التاجر">
     <button type="button" aria-label="إغلاق القائمة" onClick={() => setPortalNavOpen(false)} className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" />
     <aside
       data-portal-drawer
       className={`absolute inset-y-0 right-0 w-[min(300px,86vw)] shadow-2xl animate-fadeIn ${isDarkMode ? 'bg-[#161616] text-white' : 'bg-white text-[#0F0F0F]'}`}
     >
       <button type="button" aria-label="إغلاق" onClick={() => setPortalNavOpen(false)} className="absolute top-2 start-2 z-10 flex h-11 w-11 items-center justify-center rounded-full opacity-70 hover:opacity-100">
         <X className="h-5 w-5" />
       </button>
       {renderPortalSideMenu()}
     </aside>
   </div>
 )}
 {/* Slim single-row sticky top header */}
 <header
   data-portal-topbar
   className={`sticky top-0 z-40 border-b backdrop-blur-xl ${isDarkMode ? 'bg-[#111111]/92 border-[#333333]' : 'bg-[#FAF8F5]/92 border-black/10'}`}
 >
   <div className="flex h-[56px] items-center justify-between gap-2 px-3.5 min-w-0">
     <div className="flex min-w-0 flex-1 items-center gap-2.5">
       <button
         type="button"
         data-portal-menu-button
         aria-label="فتح قائمة لوحة التاجر"
         aria-expanded={portalNavOpen}
         onClick={() => { playClick(); setPortalNavOpen(true); }}
         className="sketch-nav-ctrl flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-black/15 dark:border-white/20 lg:hidden"
       >
         <Menu className="h-5 w-5" />
       </button>
       <BrandLogoMark
         templateSlug={currentStore.templateId}
         niche={currentStore.storeConfig.niche}
         storeName={currentStore.brandName}
         customLogoUrl={currentStore.storeConfig.images?.logo}
         size={36}
         background="#C2410C"
         color="#FFFFFF"
       />
       <div className="min-w-0 flex-1 overflow-hidden">
         <h1 className="truncate font-heading text-[15px] font-black leading-tight">
           {PORTAL_SECTION_TITLES[activeTab]}
         </h1>
         <p className="flex items-center gap-1.5 truncate text-[11px] font-bold opacity-60">
           <span className="truncate">{currentStore.brandName}</span>
           <SketchBadge variant="accent" size="compact">{t('portal.082')}</SketchBadge>
           {effectiveIsAdminEntry && <SketchBadge variant="ink" size="compact">{t('portal.083')}</SketchBadge>}
         </p>
       </div>
     </div>
     <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
       <button
         onClick={() => { playClick(); onOpenLiveStore(currentStore.subdomain); }}
         className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#C2410C] hover:bg-[#9A3412] px-3 py-2 text-xs font-black text-white transition-transform active:scale-95"
       >
         <ExternalLink className="h-4 w-4 shrink-0" />
         <span className="hidden sm:inline">فتح المتجر ↗</span>
       </button>
       <button
         onClick={() => { playClick(); onBackToHome(); }}
         className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-black/15 dark:border-white/20 sm:flex"
         title={t('portal.029')}
         aria-label="العودة للموقع"
       >
         <ArrowRight className="h-4 w-4" />
       </button>
       <button
         onClick={handleLogout}
         className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-transparent text-red-700 hover:border-red-500/30 hover:bg-red-500/10 dark:text-red-400"
         title={t('portal.031')}
         aria-label={t('portal.031')}
       >
         <LogOut className="h-4 w-4" />
       </button>
     </div>
   </div>
 </header>

  {effectiveIsAdminEntry && (
 <div className="sticky top-[56px] z-30 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-[#141517] px-3 py-2 text-center text-[11.5px] font-black text-white" data-admin-support-ribbon>
 <span>وضع دعم الأدمن — تتصفح لوحة متجر {currentStore.brandName}</span>
 <button type="button" onClick={() => { window.location.hash = '#secret-admin'; }} className="rounded-full bg-[#F97316] px-2.5 py-0.5 text-[11px] font-black text-[#141517]">العودة للوحة الأدمن</button>
 </div>
 )}
 {/* Main Content */}
 <main className="mx-auto w-full max-w-7xl px-3.5 sm:px-6 pt-5 space-y-5 min-w-0">
 <UnsyncedLocalOrderNotices
 orders={lifecycle.unsyncedLocalOrders}
 isDarkMode={isDarkMode}
 onChanged={() => void handleLifecycleRefresh()}
 />
 
 {/* Store link card: the link, copy, open. Nothing else. */}
 <section data-store-link-card className="rounded-3xl border-3 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#111111] p-5 sm:p-6 sketch-shadow-lg">
   <div className="flex flex-col sm:flex-row sm:items-center gap-4">
     <div className="flex-1 min-w-0 space-y-1.5">
       <p className="flex items-center gap-2 text-sm sm:text-base font-black">
         <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 shrink-0" />
         {lang === 'ar' ? 'رابط متجرك الجاهز للمشاركة' : t('portal.085')}
       </p>
       <p dir="ltr" className="block max-w-full truncate text-left text-base sm:text-xl font-black">{guaranteedLiveStoreUrl}</p>
       <p className="text-xs font-bold text-zinc-500 dark:text-zinc-400 leading-relaxed">{t('portal.086')}</p>
     </div>
     <div className="flex sm:flex-col gap-2 shrink-0">
       <button
         onClick={() => void handleCopyActualDomain()}
         className="px-4 py-2.5 rounded-xl border-2 border-[#0F0F0F] dark:border-[#333333] bg-neutral-100 dark:bg-[#262626] hover:bg-[#C2410C] hover:text-white text-xs font-black transition-colors flex items-center justify-center gap-2"
       >
         {copiedActualDomain ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
         <span>{copiedActualDomain ? (lang === 'ar' ? 'اتنسخ!' : t('portal.033')) : (lang === 'ar' ? 'نسخ الرابط' : t('portal.034'))}</span>
       </button>
       <button
         onClick={() => { playClick(); onOpenLiveStore(currentStore.subdomain); }}
         className="btn-sketch btn-sketch-primary text-xs py-2.5 px-4 flex items-center justify-center gap-2"
       >
         <ExternalLink className="w-4 h-4" />
         <span>{lang === 'ar' ? 'فتح المتجر ↗' : t('portal.087')}</span>
       </button>
     </div>
   </div>
   <button
     onClick={() => { setNewCustomDomainInput(actualLiveDomain === guaranteedLiveStoreUrl ? '' : actualLiveDomain); setVercelAddNote(null); setIsEditDomainModalOpen(true); }}
     className="mt-3 text-[11px] font-black text-[#C2410C] dark:text-[#E88B4D] hover:underline"
   >
     {lang === 'ar' ? 'طلب ربط دومين خاص (.com)' : t('portal.088')}
   </button>
 </section>

 {/* ======================================================== */}
 {/* 2. MERCHANT KPI STATS CARDS */}
 {/* ======================================================== */}
 <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
 {/* Sales */}
 <div
 className={`p-5 rounded-2xl border-2 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 } sketch-border-1`}
 >
 <div className="flex items-center justify-between mb-2">
 <span className="text-xs font-black opacity-75">{t('portal.091')}</span>
 <DollarSign className="w-4 h-4 text-[#C2410C] dark:text-[#E88B4D]" />
 </div>
 <div className="text-3xl font-black tabular-nums text-[#C2410C] dark:text-[#E88B4D]">
 {formatNum(totalSales)} <span className="text-sm font-heading">{t('pricing.008')}</span>
 </div>
 <p className="text-[11px] font-bold opacity-60 mt-1">{t('portal.092')}</p>
 </div>

 {/* New Orders */}
 <div
 className={`p-5 rounded-2xl border-2 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 } sketch-border-2`}
 >
 <div className="flex items-center justify-between mb-2">
 <span className="text-xs font-black opacity-75">{t('portal.093')}</span>
 <Clock className="w-4 h-4 text-[#C2410C] dark:text-[#E88B4D]" />
 </div>
 <div className="text-3xl font-black tabular-nums text-[#C2410C] dark:text-[#E88B4D]">
 {newOrdersCount} <span className="text-sm font-heading">{t('portal.094')}</span>
 </div>
 <p className="text-[11px] font-bold opacity-60 mt-1">{t('portal.095')}</p>
 </div>

 {/* Total Products */}
 <div
 className={`p-5 rounded-2xl border-2 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 } sketch-border-3`}
 >
 <div className="flex items-center justify-between mb-2">
 <span className="text-xs font-black opacity-75">{t('portal.096')}</span>
 <Package className="w-4 h-4 text-[#C2410C] dark:text-[#E88B4D]" />
 </div>
 <div className="text-3xl font-black tabular-nums text-[#C2410C] dark:text-[#E88B4D]">
 {currentStore.storeConfig.products.length} <span className="text-sm font-heading">{t('portal.097')}</span>
 </div>
 <p className="text-[11px] font-bold opacity-60 mt-1">{t('portal.098')}</p>
 </div>

 </section>

 {/* Tab content stage — navigation lives in the side menu (Module 3) */}
 <section className="space-y-6 min-w-0">
 {isPreviewingOtherPlan && (
   <SketchBadge variant="subtle" data-plan-preview-banner style={{ whiteSpace: 'normal', height: 'auto', minHeight: 30, textAlign: 'start' }}>
     معاينة لباقة {MERCHANT_PLAN_LABEL_AR[previewPlan ?? realPlan]} — الأقفال والحدود المعروضة للمعاينة بس، وباقة المتجر الحقيقية ما اتغيرتش
   </SketchBadge>
 )}
 {activeTab === 'products' && (
   <div className="flex justify-end">
     <button
       onClick={openAddProduct}
       className="px-3.5 py-2 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-black text-xs flex items-center gap-1.5 shadow-sm transition-transform active:scale-95"
     >
       <Plus className="w-4 h-4" />
       <span>{t('portal.045')}</span>
     </button>
   </div>
 )}
 <PlanUpgradeModal
   open={isPlanUpgradeOpen}
   onClose={() => setIsPlanUpgradeOpen(false)}
   storeSlug={currentStore.subdomain}
   storeName={currentStore.brandName}
   accessToken={sbSession?.access_token ?? null}
   dark={isDarkMode}
 />

 {/* TAB 0: OVERVIEW (M5 — real KPIs only) */}
 {activeTab === 'overview' && (
 <div className="space-y-4 animate-fadeIn" data-overview>
 {ordersErrorBanner}
 {renderReferralHub()}
 <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
 <div className={`p-5 rounded-2xl border-2 space-y-4 ${isDarkMode ? 'bg-[#1C1C1C] border-[#333333]' : 'bg-white border-[#0F0F0F]'}`}>
 <h3 className="font-heading font-black text-base">حدود باقتك</h3>
 <QuotaMeter labelAr="المنتجات" quota={prodQuota} storeName={currentStore.brandName} featureAr="منتجات غير محدودة" onUpgrade={upgradeAction} />
 <QuotaMeter labelAr="التصنيفات" quota={catQuota} storeName={currentStore.brandName} featureAr="تصنيفات غير محدودة" onUpgrade={upgradeAction} />
 <p className="text-[11px] font-bold opacity-60">طلبات جديدة: {newOrdersCount} — إجمالي المبيعات: {formatNum(totalSales)} {t('pricing.008')}</p>
 </div>
 <div className={`p-5 rounded-2xl border-2 space-y-3 ${isDarkMode ? 'bg-[#1C1C1C] border-[#333333]' : 'bg-white border-[#0F0F0F]'}`}>
 <h3 className="font-heading font-black text-base">صحة المخزون</h3>
 {lowStockProducts.length === 0 ? (
 <p className="flex items-center gap-1.5 text-xs font-bold opacity-70"><CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />مفيش منتجات قربت تخلص.</p>
 ) : lowStockProducts.slice(0, 6).map((prod) => {
 const h = inventoryHealth(prod);
 return (
 <div key={prod.id} className="flex items-center justify-between text-xs font-bold border-b border-inherit/10 pb-2 last:border-0">
 <span className="line-clamp-1">{prod.name}</span>
 <span className={`px-2 py-0.5 rounded-full text-[11px] font-black ${h.health === 'out' ? 'bg-red-500/15 text-red-800 dark:text-red-300' : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'}`}>{h.labelAr}</span>
 </div>
 );
 })}
 </div>
 </div>
 {!caps.cogsProfit && !caps.peakHours ? (
 <UnifiedProUpgradeCard dark={isDarkMode} onUpgrade={upgradeAction} />
 ) : (
 <>
 {caps.cogsProfit ? (
 <div className={`p-5 rounded-2xl border-2 space-y-2 ${isDarkMode ? 'bg-[#1C1C1C] border-[#333333]' : 'bg-white border-[#0F0F0F]'}`} data-cogs-panel>
 <h3 className="font-heading font-black text-base">صافي الربح (بعد تكلفة المنتجات)</h3>
 {hasFrozenProfit ? (
 <p className="text-sm font-bold">ربح الطلبات: <span className="font-black text-[#C2410C] dark:text-[#E88B4D]">{formatNum(frozenProfit)} {t('pricing.008')}</span>
 {expensesTotal > 0 && <> — مصروفات: {formatNum(expensesTotal)} — الصافي: <span className="font-black">{formatNum(frozenProfit - expensesTotal)} {t('pricing.008')}</span></>}</p>
 ) : (
 <p className="text-xs font-bold opacity-70">لسه مفيش طلبات بسعر تكلفة معروف — ضيف سعر التكلفة لمنتجاتك وهيتحسب الربح تلقائياً مع تأكيد كل طلب.</p>
 )}
 </div>
 ) : (
 <LockedFeature featureAr="حساب التكلفة وصافي الربح" storeName={currentStore.brandName} dark={isDarkMode} onUpgrade={upgradeAction} />
 )}
 {caps.peakHours ? (
 <div className={`p-5 rounded-2xl border-2 space-y-3 ${isDarkMode ? 'bg-[#1C1C1C] border-[#333333]' : 'bg-white border-[#0F0F0F]'}`} data-peak-hours>
 <h3 className="font-heading font-black text-base">ساعات الذروة</h3>
 {billable.length === 0 ? (
 <p className="text-xs font-bold opacity-70">هتظهر هنا أكتر ساعات بييجي فيها طلبات أول ما توصلك طلبات.</p>
 ) : (
 <div className="flex items-end gap-1 h-24" dir="ltr">
 {peak.map((h) => (
 <div key={h.hour} className="flex-1 flex flex-col items-center gap-1">
 <div className="w-full rounded-t bg-[#D9722B]" style={{ height: `${Math.max(4, (h.orders / peakMax) * 72)}px` }} title={`${h.hour}:00 — ${h.orders}`} />
 <span className="text-[11px] opacity-60">{h.hour}</span>
 </div>
 ))}
 </div>
 )}
 </div>
 ) : (
 <LockedFeature featureAr="تحليل ساعات الذروة" storeName={currentStore.brandName} dark={isDarkMode} onUpgrade={upgradeAction} />
 )}
 </>
 )}
 </div>
 )}

 {/* ======================================================== */}
 {/* TAB 1: CUSTOMER ORDERS LIST */}
 {/* ======================================================== */}
 {activeTab === 'orders' && (
 <div className="space-y-4 animate-fadeIn">
 {ordersErrorBanner}
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div className="space-y-1">
 <p className="text-xs font-bold opacity-70">المخزون بيخصم عند إنشاء الطلب، والإلغاء بيرجّعه تلقائياً.</p>
 <p className="text-[11px] font-bold opacity-60" data-orders-refreshed-at>
 {ordersRefreshedAt
   ? `آخر تحديث ${cairoClock(ordersRefreshedAt)} بتوقيت القاهرة — بيحدّث تلقائياً كل 30 ثانية وانت فاتح الصفحة`
   : 'بيحدّث تلقائياً كل 30 ثانية وانت فاتح الصفحة'}
 </p>
 </div>
 <div className="flex flex-wrap items-center gap-2">
 <button type="button" onClick={handleManualOrdersRefresh} disabled={ordersRefreshing} data-refresh-orders className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border-2 border-inherit/30 font-black text-xs disabled:opacity-50">
 <RefreshCw className={`w-3.5 h-3.5 ${ordersRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
 تحديث الطلبات
 </button>
 {caps.exportData ? (
 <button type="button" onClick={handleExportOrders} data-export-orders className="px-3.5 py-2 rounded-xl border-2 border-inherit/30 font-black text-xs">تنزيل قائمة الطلبات</button>
 ) : (
 <PlanUpgradeButton onUpgrade={upgradeAction} />
 )}
 </div>
 </div>
 {orders.length === 0 ? (
 <div className="p-12 text-center rounded-3xl border-2 border-dashed border-inherit/30 space-y-3">
 <ShoppingBag className="w-10 h-10 mx-auto opacity-30" />
 <h3 className="font-heading font-black text-lg">{t('portal.104')}</h3>
 <p className="text-xs opacity-70">{t('portal.105')}</p>
 </div>
 ) : (
 <div className="grid grid-cols-1 gap-4">
 {orders.map((order) => {
 return (
 <div
 key={order.id}
 className={`p-5 rounded-2xl border-2 transition-all ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 } sketch-border-1 space-y-4`}
 >
 {/* Order Header */}
 <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 border-inherit/20">
 <div className="flex items-center gap-3">
 <span className="font-black text-xs px-2.5 py-1 rounded-lg bg-[#D9722B]/10 text-[#C2410C] dark:text-[#E88B4D] border border-[#D9722B]/30" dir="ltr">
 #{order.id}
 </span>
 <div className="font-heading font-black text-base">
 {t('portal.157', { name: order.customerName })}
 </div>
 <span className="text-xs opacity-50 tabular-nums">{formatDateArLatin(order.createdAt)}</span>
 </div>

 {/* Status Selector */}
 <div className="flex items-center gap-2">
 <button type="button" data-order-details={order.id} onClick={() => { playClick(); setDrawerOrderId(order.id); }} className="px-3 py-2 rounded-xl bg-[#D9722B]/10 text-[#C2410C] dark:text-[#E88B4D] border border-[#D9722B]/40 font-black text-xs">التفاصيل</button>
 <span className="text-xs font-bold opacity-70">{t('portal.107')}</span>
 <SketchSelect
 value={order.status}
 disabled={updatingOrderIds.has(order.id)}
 onChange={(v) =>
 handleUpdateOrderStatus(
 order.id,
 v as TenantCustomerOrder['status']
 )
 }
 aria-label={t('portal.107')}
 wrapperClassName="w-auto shrink-0"
 className="p-2 rounded-xl text-xs font-black border-2 outline-none"
 options={[order.status, ...allowedNextOrderStatuses(order.status)].map((st) => ({ value: st, label: STATUS_LABELS[st] }))}
 />
 </div>
 </div>

 {/* Customer & Items Details */}
 <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
 {/* Contact & Address */}
 <div className="space-y-1">
 <span className="font-bold opacity-60 block">{t('portal.110')}</span>
 <div className="font-bold">{order.customerGovernorate}</div>
 <div className="opacity-80">{order.customerAddress}</div>
 <a
 href={`https://wa.me/20${order.customerPhone.replace(/^0/, '')}?text=${encodeURIComponent(
 t('portal.158', { name: order.customerName, id: order.id, store: currentStore.brandName })
 )}`}
 target="_blank"
 rel="noreferrer"
 className="text-[#C2410C] dark:text-[#E88B4D] font-bold flex items-center gap-1 pt-1 hover:underline"
 >
 <MessageCircle className="w-3.5 h-3.5" />
 <span className="tabular-nums"><Ltr>{order.customerPhone}</Ltr> {t('portal.159')}</span>
 </a>
 </div>

 {/* Items Ordered */}
 <div className="space-y-2">
 <span className="font-bold opacity-60 block">{t('portal.111')}</span>
 {order.items.map((item, idx) => (
 <div key={idx} className="flex items-center gap-2">
 <img
 src={item.imageUrl}
 alt={item.name}
 className="w-8 h-8 rounded-lg object-cover border"
 />
 <div>
 <div className="font-bold line-clamp-1">{item.name}</div>
 <div className="text-[11px] opacity-70">
 {t('portal.165', { qty: item.quantity })} {item.selectedSize ? t('portal.160', { size: item.selectedSize }) : ''}
 </div>
 </div>
 </div>
 ))}
 </div>

 {/* Total & Payment Method */}
 <div className="space-y-1 md:text-left">
 <span className="font-bold opacity-60 block">{t('portal.112')}</span>
 <div className="text-xl font-black tabular-nums text-[#C2410C] dark:text-[#E88B4D]">
 {t('common.currency', { amount: order.totalAmount })}
 </div>
 <span className="inline-flex items-center gap-1.5 flex-wrap" data-order-payment-method={order.paymentMethod}>
 <SketchBadge variant={order.paymentMethod === 'cash_on_delivery' ? 'subtle' : 'accent'} size="compact">
 {CHECKOUT_METHOD_LABEL_AR[order.paymentMethod]}
 </SketchBadge>
 {(order.paymentDiscountAmount ?? 0) > 0 && (
 <span className="text-[11px] font-black text-[#C2410C] dark:text-[#E88B4D] tabular-nums">خصم دفع مسبق −{formatNum(order.paymentDiscountAmount ?? 0)} {t('pricing.008')}</span>
 )}
 {(order.codFee ?? 0) > 0 && (
 <span className="text-[11px] font-black opacity-70 tabular-nums">رسوم استلام +{formatNum(order.codFee ?? 0)} {t('pricing.008')}</span>
 )}
 </span>
 {order.paymentReceiptUrl && (
 <button type="button" data-order-receipt={order.id} onClick={() => openReceiptLightbox(order.paymentReceiptUrl as string)} className="mt-1.5 inline-flex items-center gap-1.5 rounded-xl border-2 border-[#D9722B]/50 px-2.5 py-1.5 text-[11px] font-black text-[#C2410C] dark:text-[#E88B4D] hover:bg-[#D9722B]/10">
 عرض إيصال التحويل
 </button>
 )}
 {order.paymentReference && (
 <span className="block text-[11px] font-bold opacity-60" dir="ltr">{order.paymentReference}</span>
 )}
 {(() => {
   const trace = ownerEmailTraces.find((tr) => tr.orderDisplayId === order.id);
   if (!trace || trace.status === 'sent') return null;
   return (
     <span className="block text-[11px] font-black text-amber-700 dark:text-amber-400" data-owner-email-trace={trace.status}>
       {trace.status === 'failed'
         ? `إيميل تنبيه الطلب ما وصلش (محاولات: ${trace.attempts})${trace.nextRetryAt ? ` — إعادة مجدولة ${cairoClock(new Date(trace.nextRetryAt))} بتوقيت القاهرة` : ''}`
         : `إيميل تنبيه الطلب في الانتظار (محاولات: ${trace.attempts})`}
     </span>
   );
 })()}
 {order.notes && (
 <p className="text-[11px] text-zinc-400 italic">"{order.notes}"</p>
 )}
 </div>
 </div>
 </div>
 );
 })}
 </div>
 )}
 </div>
 )}

 {/* M5 order drawer */}
 {drawerOrder && (
 <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm animate-fadeIn" onClick={() => setDrawerOrderId(null)}>
 <aside data-order-drawer={drawerOrder.id} onClick={(e) => e.stopPropagation()} className={`absolute inset-y-0 right-0 w-full max-w-md overflow-y-auto p-5 space-y-4 shadow-2xl ${isDarkMode ? 'bg-[#1C1C1C] text-white' : 'bg-white text-[#0F0F0F]'}`}>
 <div className="flex items-center justify-between border-b pb-3 border-inherit/20">
 <h3 className="font-heading font-black text-base">طلب #{drawerOrder.id}</h3>
 <button type="button" onClick={() => setDrawerOrderId(null)} className="p-1 rounded-full opacity-60 hover:opacity-100" aria-label="إغلاق"><X className="w-5 h-5" /></button>
 </div>
 <div className="text-xs space-y-1 font-bold">
 <p>{drawerOrder.customerName} — <Ltr className="tabular-nums">{drawerOrder.customerPhone}</Ltr></p>
 <p className="opacity-70">{drawerOrder.customerGovernorate} — {drawerOrder.customerAddress}</p>
 <p className="opacity-70">{formatDateArLatin(drawerOrder.createdAt)} — {STATUS_LABELS[drawerOrder.status]}</p>
 </div>
 <div className="space-y-2">
 {drawerOrder.items.map((item, idx) => (
 <div key={idx} className="flex items-center gap-2 text-xs font-bold border-b border-inherit/10 pb-2">
 <img src={safeImageUrl(item.imageUrl) || undefined} alt={item.name} className="w-10 h-10 rounded-lg object-cover border" />
 <div className="flex-1 min-w-0">
 <div className="line-clamp-1">{item.name}</div>
 <div className="opacity-60">×{item.quantity}{item.selectedSize ? ` — ${item.selectedSize}` : ''}{item.selectedColor ? ` — ${item.selectedColor}` : ''}</div>
 {caps.cogsProfit && typeof item.netProfit === 'number' && (
 <div className="text-emerald-600 dark:text-emerald-400">ربح: {formatNum(item.netProfit)} (تكلفة {formatNum(item.cogs)})</div>
 )}
 </div>
 <span className="font-mono font-black">{formatNum(item.price * item.quantity)}</span>
 </div>
 ))}
 </div>
 <div className="text-sm font-black flex justify-between"><span>الإجمالي</span><span className="font-mono text-[#C2410C]">{formatNum(drawerOrder.totalAmount)} {t('pricing.008')}</span></div>
 <div className="flex flex-wrap items-center gap-2" data-drawer-payment-method={drawerOrder.paymentMethod}>
 <SketchBadge variant={drawerOrder.paymentMethod === 'cash_on_delivery' ? 'subtle' : 'accent'} size="compact">{CHECKOUT_METHOD_LABEL_AR[drawerOrder.paymentMethod]}</SketchBadge>
 {(drawerOrder.paymentDiscountAmount ?? 0) > 0 && <span className="text-[11px] font-black text-[#C2410C] dark:text-[#E88B4D] tabular-nums">خصم دفع مسبق −{formatNum(drawerOrder.paymentDiscountAmount ?? 0)} {t('pricing.008')}</span>}
 {(drawerOrder.codFee ?? 0) > 0 && <span className="text-[11px] font-black opacity-70 tabular-nums">رسوم استلام +{formatNum(drawerOrder.codFee ?? 0)} {t('pricing.008')}</span>}
 {drawerOrder.paymentReceiptUrl && (
 <button type="button" data-drawer-receipt onClick={() => openReceiptLightbox(drawerOrder.paymentReceiptUrl as string)} className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#D9722B]/50 px-2.5 py-1.5 text-[11px] font-black text-[#C2410C] dark:text-[#E88B4D] hover:bg-[#D9722B]/10">عرض إيصال التحويل</button>
 )}
 </div>
 {caps.cogsProfit && typeof drawerOrder.netProfit === 'number' && (
 <p className="text-xs font-black text-emerald-600 dark:text-emerald-400" data-order-net-profit>صافي ربح الطلب: {formatNum(drawerOrder.netProfit)} {t('pricing.008')} (تكلفة المنتجات {formatNum(drawerOrder.cogsTotal)})</p>
 )}
 <div className="space-y-2">
 <label className="block text-xs font-black">رسالة واتساب للعميل</label>
 <div className="flex flex-wrap gap-1.5">
 {([['confirmed', 'تأكيد'], ['shipped', 'تم الشحن'], ['delivered', 'تم التسليم'], ['reminder', 'تذكير']] as const).map(([kind, label]) => (
 <button key={kind} type="button" data-wa-template={kind} onClick={() => setWaTemplate(kind)} className={`px-3 py-1.5 rounded-full text-[11px] font-black border ${waTemplate === kind ? 'bg-[#C2410C] text-white border-[#D9722B]' : 'border-inherit/30 opacity-70'}`}>{label}</button>
 ))}
 </div>
 <p className="text-[11px] font-bold opacity-70 leading-relaxed rounded-xl border border-inherit/20 p-3">{whatsappTemplateAr(waTemplate, drawerOrder, currentStore.brandName)}</p>
 <a href={whatsappLinkFor(drawerOrder.customerPhone, whatsappTemplateAr(waTemplate, drawerOrder, currentStore.brandName))} target="_blank" rel="noreferrer" data-wa-send className="flex items-center justify-center gap-2 w-full py-3 rounded-2xl bg-[#16A34A] text-white font-black text-xs"><MessageCircle className="w-4 h-4" /> إرسال عبر واتساب</a>
 <button type="button" data-print-invoice onClick={() => handlePrintInvoice(drawerOrder)} className="w-full py-3 rounded-2xl border-2 border-inherit/30 font-black text-xs">طباعة الفاتورة</button>
 <div className="flex flex-wrap gap-1.5 pt-1">
 {[drawerOrder.status, ...allowedNextOrderStatuses(drawerOrder.status)].map((st) => (
 <button key={st} type="button" data-order-status={st} disabled={drawerOrder.status === st || updatingOrderIds.has(drawerOrder.id)} onClick={() => void handleUpdateOrderStatus(drawerOrder.id, st)} className={`px-3 py-1.5 rounded-full text-[11px] font-black border ${drawerOrder.status === st ? 'bg-[#C2410C] text-white border-[#D9722B]' : 'border-inherit/30 opacity-80 hover:opacity-100'}`}>{STATUS_LABELS[st]}</button>
 ))}
 {drawerOrder.status === 'delivered' && (
 <span className="text-[11px] font-bold opacity-60">طلب مستلم — الحالة نهائية.</span>
 )}
 </div>
 </div>
 </aside>
 </div>
 )}

 {/* ======================================================== */}
 {/* TAB 2: PRODUCTS MANAGEMENT (CRUD) */}
 {/* ======================================================== */}
 {activeTab === 'products' && (
 <div className="space-y-4 animate-fadeIn">
 <div className={`p-4 rounded-2xl border-2 ${isDarkMode ? 'bg-[#1C1C1C] border-[#333333]' : 'bg-white border-[#0F0F0F]'}`}>
 <QuotaMeter labelAr="منتجات المتجر" quota={prodQuota} storeName={currentStore.brandName} featureAr="منتجات غير محدودة" onUpgrade={upgradeAction} />
 </div>
 {prodQuota.atLimit && (
 <LockedFeature featureAr="منتجات غير محدودة" storeName={currentStore.brandName} dark={isDarkMode} onUpgrade={upgradeAction} />
 )}
 {/* Size guide (B11) — clothing stores only. The merchant edits
 every cell; saving writes storeConfig.sizeGuide, which the live
 storefront shows in the product detail. */}
 {currentStore && isClothingNiche(currentStore.storeConfig.niche) && (
 <div
 className={`p-5 rounded-2xl border-2 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[3px_3px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[3px_3px_0px_#0F0F0F]'
 } sketch-border-1 space-y-3`}
 >
 <div className="flex flex-wrap items-center justify-between gap-3">
 <div>
 <h3 className="font-heading font-black text-base">دليل المقاسات</h3>
 <p className="text-xs opacity-70 mt-0.5">
 جدول المقاسات اللي بيشوفه العميل في صفحة المنتج — عدّل أي خلية واحفظ.
 {currentStore.storeConfig.sizeGuide
 ? ` (محفوظ: ${currentStore.storeConfig.sizeGuide.rows.length} مقاسات)`
 : ' (معروض حالياً الجدول الافتراضي)'}
 </p>
 </div>
 <button
 onClick={() => {
 if (isSizeGuideOpen) {
 setIsSizeGuideOpen(false);
 setSgDraft(null);
 } else {
 openSizeGuideEditor();
 }
 }}
 className="px-3.5 py-2 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-black text-xs shadow-sm transition-transform active:scale-95"
 >
 {isSizeGuideOpen ? 'إغلاق' : 'تعديل الجدول'}
 </button>
 </div>
 {isSizeGuideOpen && sgDraft && (
 <div className="space-y-3">
 <SizeGuideEditor guide={sgDraft} onChange={setSgDraft} />
 <div className="flex gap-2">
 <button
 onClick={handleSaveSizeGuide}
 className="flex-1 py-2.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-black text-xs shadow-sm transition-transform active:scale-95"
 >
 حفظ دليل المقاسات
 </button>
 <button
 onClick={() => {
 setIsSizeGuideOpen(false);
 setSgDraft(null);
 }}
 className="px-4 py-2.5 rounded-xl border-2 border-inherit/30 font-black text-xs"
 >
 إلغاء
 </button>
 </div>
 </div>
 )}
 </div>
 )}
 <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
 {currentStore.storeConfig.products.map((prod) => (
 <div
 key={prod.id}
 className={`rounded-2xl border-2 overflow-hidden flex flex-col justify-between transition-all ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[3px_3px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[3px_3px_0px_#0F0F0F]'
 } sketch-border-1`}
 >
 {/* Image */}
 <div className="relative h-44 bg-slate-100 overflow-hidden flex items-center justify-center">
 <img
 src={prod.imageUrl}
 alt={prod.name}
 className="w-full h-full object-cover"
 />
 {prod.badge && (
 <span className="absolute top-2 right-2 text-[11px] font-black bg-[#C2410C] text-white dark:bg-[#C2410C] dark:text-white px-2 py-0.5 rounded-full">
 {prod.badge}
 </span>
 )}
 </div>

 {/* Content */}
 <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
 <div>
 <span className="text-[11px] font-bold opacity-60 uppercase">{prod.category}</span>
 <h4 className="font-heading font-black text-sm line-clamp-1">{prod.name}</h4>
 {(() => { const h = inventoryHealth(prod); return (
 <span data-inventory-health={h.health} className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[11px] font-black ${h.health === 'out' ? 'bg-red-500/15 text-red-800 dark:text-red-300' : h.health === 'low' ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300' : h.health === 'ok' ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300' : 'bg-black/5 dark:bg-white/10 opacity-70'}`}>{h.labelAr}</span>
 ); })()}
 {caps.cogsProfit && typeof prod.costPrice === 'number' && (
 <span className="block text-[11px] font-bold opacity-60 mt-1">تكلفة {formatNum(prod.costPrice)} — ربح القطعة {formatNum(prod.price - prod.costPrice)}</span>
 )}
 </div>

 <div className="flex items-baseline justify-between pt-2 border-t border-inherit/20">
 <div className="font-black text-base text-[#C2410C] dark:text-[#E88B4D]">
 {prod.price} {currentStore.storeConfig.currency}
 </div>

 <div className="flex items-center gap-1">
 <button
 onClick={() => openEditProduct(prod)}
 className="p-1.5 rounded-lg text-[#C2410C] dark:text-[#E88B4D] hover:bg-[#D9722B]/10 transition-colors"
 title={t('portal.043')}
 >
 <Pencil className="w-4 h-4" />
 </button>
 <button
 onClick={() => handleDeleteProduct(prod.id)}
 className="p-1.5 rounded-lg text-red-700 dark:text-red-400 hover:bg-red-500/10 transition-colors"
 title={t('portal.044')}
 >
 <Trash2 className="w-4 h-4" />
 </button>
 </div>
 </div>
 </div>
 </div>
 ))}
 </div>
 {/* M5 variant stock grid (Pro) + inventory logs */}
 {caps.variantStock ? (
 <div className={`p-5 rounded-2xl border-2 space-y-4 ${isDarkMode ? 'bg-[#1C1C1C] border-[#333333]' : 'bg-white border-[#0F0F0F]'}`} data-variant-stock-grid>
 <h3 className="font-heading font-black text-base">مخزون المقاسات والألوان</h3>
 {currentStore.storeConfig.products.filter((prod) => (prod.sizes?.length ?? 0) > 0 || (prod.colorVariants?.length ?? 0) > 0 || (prod.colors?.length ?? 0) > 0).slice(0, variantStockExpanded ? undefined : 8).map((prod) => {
 const sizes = prod.sizes?.length ? prod.sizes : [''];
 const colors = prod.colorVariants?.length ? prod.colorVariants.map((v) => v.nameAr) : (prod.colors?.map((c) => c.name) ?? ['']);
 const colorList = colors.length ? colors : [''];
 return (
 <div key={prod.id} className="space-y-2 border-b border-inherit/10 pb-3 last:border-0">
 <p className="text-xs font-black">{prod.name}</p>
 <div className="flex flex-wrap gap-2">
 {sizes.flatMap((size) => colorList.map((color) => {
 const key = variantKey(size, color);
 return (
 <label key={key} className="text-[11px] font-black space-y-1">
 <span className="block opacity-70">{[size, color].filter(Boolean).join(' / ') || 'الكل'}</span>
 <input type="number" min="0" data-variant-stock={`${prod.id}:${key}`} defaultValue={prod.variantStock?.[key] ?? ''} placeholder="∞" onBlur={(e) => handleVariantStockChange(prod.id, key, e.target.value)} className="w-20 p-2 rounded-lg border border-inherit/30 bg-inherit font-bold text-xs" />
 </label>
 );
 }))}
 </div>
 </div>
 );
 })}
 <p className="text-[11px] font-bold opacity-60">سيب الخانة فاضية = مخزون غير متتبّع للمتغير ده. الحفظ عند الخروج من الخانة.</p>
 {(() => { const total = currentStore.storeConfig.products.filter((prod) => (prod.sizes?.length ?? 0) > 0 || (prod.colorVariants?.length ?? 0) > 0 || (prod.colors?.length ?? 0) > 0).length; return total > 8 ? (
   <button type="button" onClick={() => setVariantStockExpanded((v) => !v)} className="text-xs font-black text-[#C2410C] dark:text-[#E88B4D] hover:underline">
     {variantStockExpanded ? 'عرض أقل' : `عرض كل المنتجات (${total}) — المعروض دلوقتي أول 8 بس`}
   </button>
 ) : null; })()}
 </div>
 ) : (
 <LockedFeature featureAr="مخزون لكل مقاس ولون" storeName={currentStore.brandName} dark={isDarkMode} onUpgrade={upgradeAction} />
 )}
 <div className={`p-5 rounded-2xl border-2 space-y-2 ${isDarkMode ? 'bg-[#1C1C1C] border-[#333333]' : 'bg-white border-[#0F0F0F]'}`} data-inventory-logs>
 <h3 className="font-heading font-black text-base">سجل حركة المخزون</h3>
 {inventoryLogs.length === 0 ? (
 <p className="text-xs font-bold opacity-70">لسه مفيش حركة — تأكيد أي طلب هيخصم من المخزون ويتسجل هنا.</p>
 ) : inventoryLogs.slice(0, 12).map((log) => (
 <div key={log.id} className="flex items-center justify-between text-[11px] font-bold border-b border-inherit/10 pb-1.5 last:border-0">
 <span className="line-clamp-1">{log.productName}{log.variantKey && log.variantKey !== '|' ? ` (${log.variantKey.replace('|', ' / ')})` : ''} — {log.reason === 'order_deduct' ? 'خصم طلب' : log.reason === 'order_restore' ? 'استرجاع إلغاء' : 'تعديل يدوي'}{log.orderId ? ` #${log.orderId}` : ''}</span>
 <span className={`font-black ${log.delta < 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}`}>{log.delta > 0 ? '+' : ''}{log.delta}{log.balanceAfter !== null ? ` → ${log.balanceAfter}` : ''}</span>
 </div>
 ))}
 </div>
 </div>
 )}

 {/* TAB: CATEGORIES (M5 quota) */}
 {activeTab === 'categories' && (
 <div className="space-y-4 animate-fadeIn" data-categories>
 <div className={`p-5 rounded-2xl border-2 space-y-4 ${isDarkMode ? 'bg-[#1C1C1C] border-[#333333]' : 'bg-white border-[#0F0F0F]'}`}>
 <QuotaMeter labelAr="تصنيفات المتجر" quota={catQuota} storeName={currentStore.brandName} featureAr="تصنيفات غير محدودة" onUpgrade={upgradeAction} />
 <div className="flex gap-2">
 <input value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleAddCategory(); }} placeholder="اسم تصنيف جديد" data-new-category className="flex-1 p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold text-xs" />
 <button type="button" onClick={handleAddCategory} disabled={catQuota.atLimit} className="px-4 py-2.5 rounded-xl bg-[#C2410C] text-white font-black text-xs disabled:opacity-40">إضافة</button>
 </div>
 {categoryNote && <p role="alert" className="text-xs font-black text-red-700 dark:text-red-400">{categoryNote}</p>}
 {catQuota.atLimit && (
 <LockedFeature featureAr="تصنيفات غير محدودة" storeName={currentStore.brandName} dark={isDarkMode} onUpgrade={upgradeAction} />
 )}
 <div className="space-y-2">
 {actualCategories.map((cat) => {
 const count = currentStore.storeConfig.products.filter((prod) => prod.category === cat).length;
 return (
 <div key={cat} className="flex items-center justify-between text-xs font-bold border-b border-inherit/10 pb-2 last:border-0">
 <span>{cat} <span className="opacity-60">({count} منتج)</span></span>
 <button type="button" onClick={() => handleDeleteCategory(cat)} className="p-1.5 rounded-lg text-red-700 dark:text-red-400 hover:bg-red-500/10" aria-label={`حذف ${cat}`}><Trash2 className="w-4 h-4" /></button>
 </div>
 );
 })}
 </div>
 </div>
 </div>
 )}

 {/* TAB: CUSTOMERS (M5 — from real orders) */}
 {activeTab === 'customers' && (
 <div className="space-y-4 animate-fadeIn" data-customers>
 {customers.length > 0 && (
   <div className="flex flex-wrap items-center justify-between gap-2">
     <p className="text-xs font-bold opacity-70">عملاؤك من طلبات متجرك الحقيقية (من غير الملغية) — الإجمالي للمستلم فعلياً بس.</p>
     {caps.exportData ? (
       <button type="button" data-export-customers onClick={() => {
         const blob = new Blob([customersToCsv(customers)], { type: 'text/csv;charset=utf-8' });
         const url = URL.createObjectURL(blob);
         const a = document.createElement('a');
         a.href = url;
         a.download = `customers-${activeSubdomain ?? 'store'}.csv`;
         a.click();
         URL.revokeObjectURL(url);
       }} className="px-3.5 py-2 rounded-xl border-2 border-inherit/30 font-black text-xs">تنزيل قائمة العملاء</button>
     ) : (
       <PlanUpgradeButton onUpgrade={upgradeAction} />
     )}
   </div>
 )}
 {customers.length === 0 ? (
 <div className="p-12 text-center rounded-3xl border-2 border-dashed border-inherit/30 space-y-3">
 <ShoppingBag className="w-10 h-10 mx-auto opacity-30" />
 <h3 className="font-heading font-black text-lg">لسه مفيش عملاء</h3>
 <p className="text-xs opacity-70">عملاؤك هيظهروا هنا تلقائياً من طلبات متجرك الحقيقية.</p>
 </div>
 ) : (
 <div className={`p-5 rounded-2xl border-2 space-y-2 ${isDarkMode ? 'bg-[#1C1C1C] border-[#333333]' : 'bg-white border-[#0F0F0F]'}`}>
 {customers.map((c) => (
 <div key={c.phone} className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold border-b border-inherit/10 pb-2 last:border-0">
 <div>
 <span className="font-black">{c.name}</span>
 <span className="opacity-60"> — {c.governorate} — {c.ordersCount} طلب ({c.deliveredOrdersCount} مستلم)</span>
 <span className="opacity-60 tabular-nums" dir="ltr"> {c.phone}</span>
 </div>
 <div className="flex items-center gap-3">
 <span className="font-black text-[#C2410C] dark:text-[#E88B4D]">{formatNum(c.totalSpent)} {t('pricing.008')}</span>
 {c.pendingAmount > 0 && <span className="opacity-60">+ {formatNum(c.pendingAmount)} لسه في الطريق</span>}
 <a href={whatsappLinkFor(c.phone, `أهلاً ${c.name} 👋 من ${currentStore.brandName}، عندنا جديد ممكن يعجبك!`)} target="_blank" rel="noreferrer" className="text-[#15803D] dark:text-[#4ADE80] font-black inline-flex items-center gap-1"><MessageCircle className="w-3.5 h-3.5" /> واتساب</a>
 </div>
 </div>
 ))}
 </div>
 )}
 </div>
 )}

 {/* ======================================================== */}
 {/* TAB 3: ANALYTICS (Pro/Custom only — real orders only) */}
 {/* ======================================================== */}
 {activeTab === 'analytics' && (
 <div className="space-y-4 animate-fadeIn">
 {ordersErrorBanner}
 {!hasAnalytics ? (
 <LockedFeature featureAr="تحليلات المبيعات" storeName={currentStore.brandName} dark={isDarkMode} onUpgrade={upgradeAction} />
 ) : orders.length === 0 ? (
 <div className="p-12 text-center rounded-3xl border-2 border-dashed border-inherit/30 space-y-3">
 <BarChart3 className="w-10 h-10 mx-auto opacity-30" />
 <h3 className="font-heading font-black text-lg">{t('portal.115')}</h3>
 <p className="text-xs opacity-70">{t('portal.116')}</p>
 </div>
 ) : (
 <>
 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
 <div
 className={`p-5 rounded-2xl border-2 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 }`}
 >
 <div className="flex items-center justify-between mb-2">
 <span className="text-xs font-black opacity-75">{t('portal.117')}</span>
 <DollarSign className="w-4 h-4 text-[#C2410C] dark:text-[#E88B4D]" />
 </div>
 <div className="text-3xl font-black tabular-nums text-[#C2410C] dark:text-[#E88B4D]">
 {formatNum(analyticsRevenue)} <span className="text-sm font-heading">{t('pricing.008')}</span>
 </div>
 <p className="text-[11px] font-bold opacity-60 mt-1">{t('portal.118')}</p>
 </div>

 <div
 className={`p-5 rounded-2xl border-2 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 }`}
 >
 <div className="flex items-center justify-between mb-2">
 <span className="text-xs font-black opacity-75">{t('portal.119')}</span>
 <ShoppingBag className="w-4 h-4 text-[#C2410C] dark:text-[#E88B4D]" />
 </div>
 <div className="text-3xl font-black tabular-nums text-[#C2410C] dark:text-[#E88B4D]">
 {analyticsBillableOrders.length} <span className="text-sm font-heading">{t('portal.094')}</span>
 </div>
 <p className="text-[11px] font-bold opacity-60 mt-1">{t('portal.162', { count: deliveredCount })}</p>
 </div>

 <div
 className={`p-5 rounded-2xl border-2 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 }`}
 >
 <div className="flex items-center justify-between mb-2">
 <span className="text-xs font-black opacity-75">{t('portal.120')}</span>
 <TrendingUp className="w-4 h-4 text-[#C2410C] dark:text-[#E88B4D]" />
 </div>
 <div className="text-3xl font-black tabular-nums text-[#C2410C] dark:text-[#E88B4D]">
 {formatNum(avgOrderValue)} <span className="text-sm font-heading">{t('pricing.008')}</span>
 </div>
 <p className="text-[11px] font-bold opacity-60 mt-1">{t('portal.121')}</p>
 </div>

 <div
 className={`p-5 rounded-2xl border-2 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 }`}
 >
 <div className="flex items-center justify-between mb-2">
 <span className="text-xs font-black opacity-75">{t('portal.122')}</span>
 <CheckCircle2 className="w-4 h-4 text-[#C2410C] dark:text-[#E88B4D]" />
 </div>
 <div className="text-3xl font-black tabular-nums text-[#C2410C] dark:text-[#E88B4D]">
 {deliveredCount} <span className="text-sm font-heading">{t('portal.094')}</span>
 </div>
 <p className="text-[11px] font-bold opacity-60 mt-1">{t('portal.163', { count: orders.length })}</p>
 </div>
 </div>

 <div className="flex flex-wrap gap-2">
 {(Object.keys(statusCounts) as TenantCustomerOrder['status'][]).map((st) => (
 <span
 key={st}
 className="px-3 py-1.5 rounded-full border-2 border-inherit/20 text-xs font-black tabular-nums"
 >
 {STATUS_LABELS[st]}: <span className="">{statusCounts[st]}</span>
 </span>
 ))}
 </div>

 <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
 <div
 className={`p-5 rounded-2xl border-2 space-y-3 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 }`}
 >
 <h4 className="font-heading font-black text-sm flex items-center gap-2">
 <TrendingUp className="w-4 h-4 text-[#C2410C] dark:text-[#E88B4D]" />{t('portal.123')}</h4>
 {topProducts.length === 0 ? (
 <p className="text-xs font-bold opacity-60">{t('portal.124')}</p>
 ) : (
 topProducts.map((p, i) => (
 <div
 key={p.name}
 className="flex items-center gap-3 border-b border-inherit/10 pb-2 last:border-0 last:pb-0"
 >
 <span className="font-black text-[#C2410C] dark:text-[#E88B4D]">{i + 1}</span>
 {p.imageUrl ? (
 <img src={safeImageUrl(p.imageUrl) || undefined} alt={p.name} className="w-10 h-10 rounded-lg object-cover border" />
 ) : null}
 <div className="flex-1 min-w-0">
 <div className="font-bold text-xs line-clamp-1">{p.name}</div>
 <div className="text-[11px] opacity-60">{t('portal.164', { count: p.units })}</div>
 </div>
 <div className="font-black text-sm text-[#C2410C] dark:text-[#E88B4D]">
 {t('common.currency', { amount: formatNum(p.revenue) })}
 </div>
 </div>
 ))
 )}
 </div>

 <div
 className={`p-5 rounded-2xl border-2 space-y-3 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 }`}
 >
 <h4 className="font-heading font-black text-sm">{t('portal.125')}</h4>
 {recentAnalyticsOrders.map((o) => (
 <div
 key={o.id}
 className="flex items-center justify-between gap-2 border-b border-inherit/10 pb-2 last:border-0 last:pb-0 text-xs"
 >
 <div className="min-w-0">
 <span className="font-black">#{o.id}</span>
 <span className="opacity-70"> — {o.customerName}</span>
 </div>
 <div className="flex items-center gap-2 shrink-0">
 <span className="font-bold opacity-70">{STATUS_LABELS[o.status]}</span>
 <span className="font-black text-[#C2410C] dark:text-[#E88B4D]">
 {t('common.currency', { amount: formatNum(o.totalAmount) })}
 </span>
 </div>
 </div>
 ))}
 </div>
 </div>
 </>
 )}
 </div>
 )}

 {activeTab === 'referrals' && (
 <div className="space-y-4 animate-fadeIn" data-referrals-tab>
 {renderReferralHub()}
 </div>
 )}

 {/* ======================================================== */}
 {/* TAB 4: SETTINGS — storefront layout chooser */}
 {/* ======================================================== */}
 {activeTab === 'settings' && currentStore && (
 <div className="space-y-4 animate-fadeIn" data-settings>
 {/* M5 shipping + payments + promo + expenses */}
 <div className={`p-5 rounded-2xl border-2 space-y-4 ${isDarkMode ? 'bg-[#1C1C1C] border-[#333333]' : 'bg-white border-[#0F0F0F]'}`}>
 <h3 className="font-heading font-black text-base">الشحن وطرق الدفع</h3>
 {settingsSavedNote && <p className="text-xs font-black px-3 py-2 rounded-xl bg-emerald-500/10 border-2 border-emerald-500/40 text-emerald-700 dark:text-emerald-400">اتحفظت الإعدادات — هتظهر في متجرك فوراً.</p>}
{portalSaveError && <p className="text-xs font-black px-3 py-2 rounded-xl bg-red-500/10 border-2 border-red-500/40 text-red-700 dark:text-red-400" data-portal-save-error>{portalSaveError}</p>}
 {settingsError && <p role="alert" className="text-xs font-black px-3 py-2 rounded-xl bg-red-500/10 border-2 border-red-500/40 text-red-700 dark:text-red-400">{settingsError}</p>}
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
 <label className="font-bold space-y-1"><span className="block">رسوم الشحن الافتراضية (ج.م)</span>
 <input type="number" min="0" data-shipping-default value={settingsDraft.shippingFeeDefault ?? ''} placeholder="50" onChange={(e) => setSettingsDraft((d) => ({ ...d, shippingFeeDefault: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) }))} className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold" /></label>
 <label className="font-bold space-y-1"><span className="block">شحن مجاني من (ج.م)</span>
 <input type="number" min="0" value={settingsDraft.freeShippingThreshold ?? ''} placeholder="—" onChange={(e) => setSettingsDraft((d) => ({ ...d, freeShippingThreshold: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) }))} className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold" /></label>
</div>
<div className="space-y-2">
<div className="flex flex-wrap items-center justify-between gap-2">
<p className="text-xs font-black">رسوم الشحن لكل محافظة (ج.م) — الخانة الفاضية بتاخد السعر المكتوب فيها بخط خفيف، وهو اللي العميل هيدفعه</p>
<button type="button" data-shipping-reset onClick={() => setSettingsDraft((d) => ({ ...d, shippingFees: {} }))} className="text-[11px] font-black text-[#C2410C] dark:text-[#E88B4D] hover:underline">رجوع للأسعار الافتراضية</button>
</div>
<div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs" data-shipping-governorates>
{EGYPT_GOVERNORATES.map((gov) => (
<label key={gov} className="font-bold space-y-1"><span className="block">{gov}</span>
<input type="number" min="0" inputMode="numeric" data-shipping-gov={gov} value={settingsDraft.shippingFees?.[gov] ?? ''} placeholder={String(settingsDraft.shippingFeeDefault ?? DEFAULT_GOVERNORATE_SHIPPING_FEES[gov])} onChange={(e) => setSettingsDraft((d) => ({ ...d, shippingFees: { ...(d.shippingFees ?? {}), [gov]: e.target.value === '' ? undefined as unknown as number : Math.max(0, Number(e.target.value) || 0) } }))} className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold" /></label>
))}
</div>
</div>
 {caps.paymentsConfig ? (
 <MerchantPaymentsSettings
   value={paymentsDraft ?? resolvePaymentSettings(currentStore.storeConfig)}
   onChange={setPaymentsDraft}
   dark={isDarkMode}
 />
 ) : (
 <LockedFeature featureAr="إعداد طرق الدفع وأرقامك" storeName={currentStore.brandName} dark={isDarkMode} onUpgrade={upgradeAction} />
 )}
 <button type="button" data-save-merchant-settings onClick={handleSaveMerchantSettings} className="w-full py-3 rounded-2xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-black text-xs shadow-sm transition-transform active:scale-95">حفظ إعدادات الشحن والدفع</button>
 </div>

 {/* AHLAN10 welcome code: opt-in only, OFF by default. The server
     honours it solely when this toggle stored enabled:true, and the
     storefront only shows the promo field while it is on — a
     merchant who never opted in never discounts, and one who did
     can always turn it off here. */}
 <div className={`p-5 rounded-2xl border-2 space-y-2 ${isDarkMode ? 'bg-[#1C1C1C] border-[#333333]' : 'bg-white border-[#0F0F0F]'}`} data-ahlan10-toggle>
 <div className="flex items-center justify-between gap-3">
 <div>
 <h3 className="font-heading font-black text-base">كود الترحيب <span dir="ltr">{(settingsDraft.newsletterPromo ?? currentStore.storeConfig.newsletterPromo)?.code || 'AHLAN10'}</span></h3>
 <p className="text-[11px] font-bold opacity-70">خصم {(settingsDraft.newsletterPromo ?? currentStore.storeConfig.newsletterPromo)?.percent || 10}% لأي عميل يكتب الكود — مش شغال إلا لو فعّلته بنفسك.</p>
 </div>
 <button type="button" aria-pressed={(settingsDraft.newsletterPromo ?? currentStore.storeConfig.newsletterPromo)?.enabled === true} onClick={() => { const current = settingsDraft.newsletterPromo ?? currentStore.storeConfig.newsletterPromo; const next = { ...settingsDraft, newsletterPromo: { enabled: current?.enabled !== true, code: current?.code || 'AHLAN10', percent: current?.percent || 10 } }; setSettingsDraft(next); saveStoreConfig({ merchantSettings: next }); }} className={`px-3 py-1.5 rounded-full text-[11px] font-black border shrink-0 ${(settingsDraft.newsletterPromo ?? currentStore.storeConfig.newsletterPromo)?.enabled === true ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/40' : 'opacity-60 border-inherit/30'}`}>{(settingsDraft.newsletterPromo ?? currentStore.storeConfig.newsletterPromo)?.enabled === true ? 'شغال' : 'موقوف'}</button>
 </div>
 </div>

 {caps.promoCodes ? (
 <div className={`p-5 rounded-2xl border-2 space-y-3 ${isDarkMode ? 'bg-[#1C1C1C] border-[#333333]' : 'bg-white border-[#0F0F0F]'}`} data-promo-codes>
 <h3 className="font-heading font-black text-base">أكواد الخصم</h3>
 <div className="flex flex-wrap gap-2 text-xs">
 <input dir="ltr" value={promoDraft.code} onChange={(e) => setPromoDraft((d) => ({ ...d, code: e.target.value.toUpperCase() }))} onKeyDown={(e) => { if (e.key === 'Enter') (e.currentTarget.closest('div')?.querySelector('button') as HTMLButtonElement | null)?.click(); }} placeholder="CODE10" data-promo-code className="flex-1 min-w-32 p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold" />
 <input type="number" min="1" max="90" value={promoDraft.discountPct} onChange={(e) => setPromoDraft((d) => ({ ...d, discountPct: e.target.value }))} className="w-24 p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold" aria-label="نسبة الخصم %" />
 <button type="button" onClick={() => {
   const code = promoDraft.code.trim().toUpperCase();
   const pct = Math.min(90, Math.max(1, Number(promoDraft.discountPct) || 0));
   if (!code || !pct) return;
   const next = { ...settingsDraft, promoCodes: [...(settingsDraft.promoCodes ?? []).filter((c) => c.code !== code), { code, discountPct: pct, active: true }] };
   setSettingsDraft(next);
   saveStoreConfig({ merchantSettings: next });
   setPromoDraft({ code: '', discountPct: '10' });
 }} className="px-4 py-2.5 rounded-xl bg-[#C2410C] text-white font-black">إضافة كود</button>
 </div>
 {(settingsDraft.promoCodes ?? []).map((c) => (
 <div key={c.code} className="flex items-center justify-between text-xs font-bold border-b border-inherit/10 pb-2 last:border-0">
 <span className="font-black" dir="ltr">{c.code}</span><span>خصم {c.discountPct}%</span>
 <button type="button" aria-pressed={c.active} onClick={() => { const next = { ...settingsDraft, promoCodes: (settingsDraft.promoCodes ?? []).map((x) => x.code === c.code ? { ...x, active: !x.active } : x) }; setSettingsDraft(next); saveStoreConfig({ merchantSettings: next }); }} className={`px-2.5 py-1 rounded-full text-[11px] font-black border ${c.active ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/40' : 'opacity-60 border-inherit/30'}`}>{c.active ? 'شغال' : 'موقوف'}</button>
 <button type="button" onClick={() => { const next = { ...settingsDraft, promoCodes: (settingsDraft.promoCodes ?? []).filter((x) => x.code !== c.code) }; setSettingsDraft(next); saveStoreConfig({ merchantSettings: next }); }} className="p-1.5 rounded-lg text-red-700 dark:text-red-400 hover:bg-red-500/10" aria-label={`حذف ${c.code}`}><Trash2 className="w-4 h-4" /></button>
 </div>
 ))}
 </div>
 ) : (
 <LockedFeature featureAr="أكواد الخصم" storeName={currentStore.brandName} dark={isDarkMode} onUpgrade={upgradeAction} />
 )}

 {caps.cogsProfit && (
 <div className={`p-5 rounded-2xl border-2 space-y-3 ${isDarkMode ? 'bg-[#1C1C1C] border-[#333333]' : 'bg-white border-[#0F0F0F]'}`} data-expenses>
 <h3 className="font-heading font-black text-base">المصروفات</h3>
 <div className="flex flex-wrap gap-2 text-xs">
 <input value={expenseDraft.label} onChange={(e) => setExpenseDraft((d) => ({ ...d, label: e.target.value }))} placeholder="بند المصروف (إعلان، تغليف…)" className="flex-1 min-w-40 p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold" />
 <input type="number" min="0" value={expenseDraft.amount} onChange={(e) => setExpenseDraft((d) => ({ ...d, amount: e.target.value }))} placeholder="المبلغ" className="w-28 p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold" />
 <button type="button" onClick={() => {
   const amount = Math.max(0, Number(expenseDraft.amount) || 0);
   if (!expenseDraft.label.trim() || !amount || !activeSubdomain) return;
   const next = [{ id: `exp-${Date.now()}`, at: new Date().toISOString(), label: expenseDraft.label.trim(), amount }, ...expenses];
   setExpenses(next); saveExpenses(activeSubdomain, next);
   setExpenseDraft({ label: '', amount: '' });
 }} className="px-4 py-2.5 rounded-xl bg-[#C2410C] text-white font-black">تسجيل</button>
 </div>
 {expenses.slice(0, 8).map((e) => (
 <div key={e.id} className="flex items-center justify-between gap-2 text-xs font-bold border-b border-inherit/10 pb-2 last:border-0">
 <span className="flex-1 min-w-0 truncate">{e.label}</span><span className="font-black">{formatNum(e.amount)} {t('pricing.008')}</span>
 <button type="button" aria-label={`حذف مصروف ${e.label}`} onClick={() => { if (!activeSubdomain || !confirm(`حذف مصروف «${e.label}»؟ هيتعدّل صافي الربح.`)) return; const next = expenses.filter((x) => x.id !== e.id); setExpenses(next); saveExpenses(activeSubdomain, next); }} className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-500/10"><Trash2 className="w-4 h-4" /></button>
 </div>
 ))}
 {expenses.length > 8 && <p className="text-[11px] font-bold opacity-60">المعروض أحدث 8 مصروفات من {expenses.length} — الإجمالي بيتحسب من الكل.</p>}
 </div>
 )}
 <div
 className={`p-5 rounded-2xl border-2 space-y-3 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 }`}
 >
 <div>
 <h3 className="font-heading font-black text-base">{t('portal.168')}</h3>
 <p className="text-xs opacity-70 mt-0.5 leading-relaxed">{t('portal.169')}</p>
 </div>
 {layoutSavedNote && (
 <p className="text-xs font-black px-3 py-2 rounded-xl bg-emerald-500/10 border-2 border-emerald-500/40 text-emerald-700 dark:text-emerald-400">
 {t('portal.170')}
 </p>
 )}
 {layoutLocked && referral.loading && !effectiveIsAdminEntry ? (
 <p className="text-xs font-black opacity-70" data-layout-loading>بنشوف إحالاتك عشان نعرف تعديل الهيكل مفتوح ولا لأ…</p>
 ) : layoutLocked && (
 <ReferralLockNotice
 credited={referral.status?.creditedCount}
 pending={referral.status?.pendingCount}
 referralCode={referralCodeForSlug(activeSubdomain ?? '')}
 schemaMissing={referral.status?.schemaMissing}
 lang={lang}
 dark={isDarkMode}
 />
 )}
 {(['classic', 'editorial', 'gallery', 'market', 'menu', 'lookbook'] as const).map((fam) => (
 <div key={fam}>
 <p className="text-xs font-black opacity-70 mb-1.5">{t(`layoutChooser.family.${fam}`)}</p>
 <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
 {LAYOUT_PRESETS.filter((p) => p.family === fam).map((p) => {
 const activeLayoutId =
 currentStore.storeConfig.layoutPreset && layoutPresetById(currentStore.storeConfig.layoutPreset)
 ? currentStore.storeConfig.layoutPreset
 : storeLayoutFor(currentStore.templateId);
 const active = p.id === activeLayoutId;
 return (
 <button
 key={p.id}
 type="button"
 disabled={layoutLocked}
 aria-disabled={layoutLocked}
 data-layout-preset={p.id}
 onClick={() => handleSelectLayoutPreset(p.id)}
 className={`w-full rounded-xl border-2 px-2.5 py-2.5 text-right transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
 active
 ? 'border-[#D9722B] bg-[#D9722B]/10 ring-2 ring-[#D9722B]'
 : 'border-inherit/30 hover:border-[#D9722B]'
 }`}
 >
 <span className="flex items-center gap-1.5 text-xs font-black">
 {active && <Check className="w-3.5 h-3.5 shrink-0 text-[#C2410C] dark:text-[#E88B4D]" />}
 <span className="truncate">{lang === 'ar' ? p.name : p.nameEn}</span>
 </span>
 <span className="block text-[11px] opacity-60 mt-1 leading-relaxed">{p.desc}</span>
 </button>
 );
 })}
 </div>
 </div>
 ))}
 </div>
 </div>
 )}
 </section>
 </main>

 {/* Transfer receipt lightbox (Module 2) */}
 {receiptLightbox && (
 <div className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm p-4 flex items-center justify-center animate-fadeIn" role="dialog" aria-modal="true" aria-label="إيصال التحويل" onClick={() => setReceiptLightbox(null)}>
 <div className="max-h-[92dvh] w-full max-w-lg overflow-auto rounded-3xl bg-white dark:bg-[#1C1C1C] p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
 <div className="flex items-center justify-between">
 <h3 className="font-heading font-black text-sm">إيصال التحويل</h3>
 <button type="button" aria-label="إغلاق" onClick={() => setReceiptLightbox(null)} className="rounded-full p-1.5 opacity-70 hover:opacity-100"><X className="h-5 w-5" /></button>
 </div>
 {receiptLightbox.loading ? (
 <p className="py-10 text-center text-xs font-black opacity-70">بنجيب صورة الإيصال…</p>
 ) : receiptLightbox.url ? (
 <img src={safeImageUrl(receiptLightbox.url) || undefined} alt="إيصال تحويل الزبون" className="w-full rounded-2xl border border-black/10 dark:border-white/10 object-contain" />
 ) : (
 <p className="py-10 text-center text-xs font-black opacity-70">مش قادرين نعرض الإيصال دلوقتي — جرّب تاني بعد شوية.</p>
 )}
 </div>
 </div>
 )}

 {/* Product Add / Edit Modal — every product field is editable */}
 {isProductFormOpen && (
 <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm p-4 flex justify-center animate-fadeIn overflow-y-auto overscroll-contain">
 <div
 className={`max-w-md w-full p-6 rounded-3xl border-2 space-y-4 shadow-2xl my-auto ${
 isDarkMode ? 'bg-[#1C1C1C] border-[#333333] text-white' : 'bg-white border-[#0F0F0F] text-[#0F0F0F]'
 } sketch-border-1`}
 >
 <div className="flex items-center justify-between border-b pb-3 border-inherit/20">
 <h3 className="font-heading font-black text-base">{editingProductId ? t('portal.043') : t('portal.045')}</h3>
 <button
 type="button"
 aria-label="إغلاق"
 onClick={() => setIsProductFormOpen(false)}
 className="p-1 rounded-full opacity-60 hover:opacity-100"
 >
 <X className="w-5 h-5" />
 </button>
 </div>

 <form onSubmit={handleSubmitProduct} className="space-y-3 text-xs">
 <div>
 <label className="block font-bold mb-1">{t('portal.126')}</label>
 <input
 type="text"
 required
 placeholder={t('portal.046')}
 value={formName}
 onChange={(e) => setFormName(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 </div>

 <div className="grid grid-cols-3 gap-3">
 <div>
 <label className="block font-bold mb-1">{t('portal.127')}</label>
 <input
 type="number"
 required
 min="0"
 value={formPrice}
 onChange={(e) => handlePriceChange(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 </div>

 <div>
 <label className="block font-bold mb-1">{t('portal.128')}</label>
 <input
 type="number"
 min="0"
 placeholder={t('portal.047')}
 value={formOriginalPrice}
 onChange={(e) => handleOriginalPriceChange(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 </div>

 <div>
 <label className="block font-bold mb-1">{t('portal.129')}</label>
 <input
 type="number"
 min="0"
 max="99"
 placeholder="0"
 value={formDiscount}
 onChange={(e) => handleDiscountChange(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 </div>
 </div>

 <div>
 <label className="block font-bold mb-1">{t('portal.130')}</label>
 <SketchSelect
 value={formCategory}
 onChange={setFormCategory}
 aria-label={t('portal.130')}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 options={[
 ...(currentStore?.storeConfig.categories ?? []).map((cat) => ({ value: cat, label: cat })),
 { value: '__other', label: t('portal.131') },
 ]}
 />
 {formCategory === '__other' && (
 <input
 type="text"
 placeholder={t('portal.048')}
 value={formCustomCategory}
 onChange={(e) => setFormCustomCategory(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold mt-2"
 />
 )}
 </div>

 <div>
 <label className="block font-bold mb-1">{t('portal.132')}</label>
 {formImageUrl ? (<img src={safeImageUrl(formImageUrl) || undefined} alt={t('portal.049')} className="w-20 h-20 object-cover rounded-xl border mb-2" />) : null}
 <label className={`w-full p-2.5 rounded-xl border border-dashed border-inherit/40 bg-inherit font-bold text-center block mb-2 ${formImageBusy ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>{formImageBusy ? t('portal.172') : t('portal.133')}<input type="file" accept="image/*" className="hidden" disabled={formImageBusy} onChange={(e) => {
 void handleProductImageFile(e.target.files?.[0]);
 // Reset so picking the same file again still fires onChange.
 e.target.value = '';
 }} />
 </label>
 <input
 type="text"
 inputMode="url"
 value={formImageUrl}
 onChange={(e) => setFormImageUrl(e.target.value)}
 placeholder={t('portal.051')}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit text-[11px]"
 dir="ltr"
 />
 <p className="text-[11px] opacity-60 mt-1 font-bold">{lang === 'ar' ? 'الصورة هتظهر في متجرك فور حفظها.' : 'The image appears in your store as soon as you save.'}</p>
 </div>

 <div>
 <label className="block font-bold mb-1">{t('portal.135')}</label>
 <textarea
 rows={2}
 placeholder={t('portal.052')}
 value={formDescription}
 onChange={(e) => setFormDescription(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 </div>

 <div className="grid grid-cols-2 gap-3">
 <div>
 <label className="block font-bold mb-1">{t('portal.136')}</label>
 <input
 type="text"
 placeholder={t('portal.053')}
 value={formBadge}
 onChange={(e) => setFormBadge(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 </div>

 <div>
 <label className="block font-bold mb-1">{t('portal.137')}</label>
 <input
 type="text"
 placeholder={t('portal.054')}
 value={formTag}
 onChange={(e) => setFormTag(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 </div>
 </div>

 <div className="grid grid-cols-2 gap-3">
 <div>
 <label className="block font-bold mb-1">{t('portal.138')}</label>
 <input
 type="number"
 min="0"
 placeholder={t('portal.055')}
 value={formCostPrice}
 onChange={(e) => setFormCostPrice(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 </div>

 <div>
 <label className="block font-bold mb-1">{t('portal.139')}</label>
 <input
 type="text"
 placeholder={t('portal.056')}
 value={formSizes}
 onChange={(e) => setFormSizes(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 </div>
 </div>

 <div>
 <label className="block font-bold mb-1">{lang === 'ar' ? 'الألوان — اكتب كود كل لون وافصل بفاصلة (اختياري):' : 'Colors — one color code per color, comma-separated (optional):'}</label>
 <input
 type="text"
 placeholder={t('portal.057')}
 value={formColors}
 onChange={(e) => setFormColors(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit text-[11px]"
 dir="ltr"
 />
 </div>

 <div className="grid grid-cols-3 gap-3">
 <div>
 <label className="block font-bold mb-1">{t('portal.141')}</label>
 <input
 type="number"
 min="0"
 max="5"
 step="0.1"
 placeholder={t('portal.058')}
 value={formRating}
 onChange={(e) => setFormRating(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 </div>

 <div>
 <label className="block font-bold mb-1">{t('portal.142')}</label>
 <input
 type="number"
 min="0"
 placeholder="0"
 value={formReviewsCount}
 onChange={(e) => setFormReviewsCount(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 </div>

 <div>
 <label className="block font-bold mb-1">{t('portal.143')}</label>
 <input
 type="text"
 placeholder={t('portal.059')}
 value={formSoldCount}
 onChange={(e) => setFormSoldCount(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 </div>
 </div>

 {formError && (
 <p className="text-red-700 dark:text-red-400 font-black text-xs">{formError}</p>
 )}

 <button
 type="submit"
 disabled={formImageBusy}
 className="w-full py-3 rounded-2xl bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#C2410C] dark:hover:bg-[#9A3412] dark:text-white font-black text-xs shadow-md mt-2 disabled:opacity-50"
 >
 {editingProductId ? t('portal.060') : t('portal.061')}
 </button>
 </form>
 </div>
 </div>
 )}

 {/* Modal: Edit Custom Domain */}
 {isEditDomainModalOpen && (
   <div className="fixed inset-0 z-50 flex justify-center overflow-y-auto overscroll-contain p-4 bg-black/80 backdrop-blur-xs animate-fadeIn">
     <div className="relative max-w-md w-full m-auto bg-white dark:bg-[#111111] text-[#0F0F0F] dark:text-white rounded-3xl border-3 border-[#0F0F0F] dark:border-[#333333] p-6 sketch-shadow-xl space-y-4">
       <div className="flex items-center justify-between border-b border-zinc-200 dark:border-[#333333] pb-3">
         <div className="flex items-center gap-2">
           <Globe className="w-5 h-5 text-[#C2410C] dark:text-[#E88B4D]" />
           <h3 className="font-heading font-black text-lg">{lang === 'ar' ? 'طلب ربط دومين خاص (.com)' : t('portal.144')}</h3>
         </div>
         <button
           type="button"
           aria-label="إغلاق"
           onClick={() => setIsEditDomainModalOpen(false)}
           className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-[#262626] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white"
         >
           <X className="w-5 h-5" />
         </button>
       </div>

       <p className="text-xs font-bold text-zinc-600 dark:text-zinc-300 leading-relaxed">{lang === 'ar' ? 'اكتب الدومين اللي اشتريته (مثال: mystore.com) وسيب الباقي علينا — هنكمل الربط معاك خطوة بخطوة لحد ما يشتغل على متجرك.' : t('portal.145')}</p>

       <div className="space-y-2">
         <div className="relative">
           <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-zinc-600 dark:text-zinc-400 pointer-events-none">
             https://
           </span>
           <input
             type="text"
             dir="ltr"
             placeholder={t('portal.062')}
             value={newCustomDomainInput}
             onChange={(e) => setNewCustomDomainInput(e.target.value)}
             className="w-full pl-18 pr-3 py-2.5 rounded-xl border-2 border-[#0F0F0F] dark:border-[#3A3A3A] bg-neutral-50 dark:bg-[#1C1C1C] text-xs font-bold focus:border-[#D9722B] outline-hidden text-left"
           />
         </div>

         <div className="p-3.5 rounded-2xl bg-neutral-100 dark:bg-[#262626]/80 border border-zinc-200 dark:border-[#333333] text-xs font-bold space-y-2 text-zinc-600 dark:text-zinc-300">
           <p className="leading-relaxed">
             {lang === 'ar'
               ? 'متقلقش من أي إعدادات تقنية — اكتب الدومين واحفظ، وهنكمل الربط معاك ونبعتلك أول ما يشتغل. رابط متجرك الجاهز للمشاركة هيفضل شغال طول الوقت.'
               : t('portal.146')}
           </p>
           {vercelAddNote && (
             <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
               {vercelAddNote}
             </div>
           )}
         </div>
       </div>

       <div className="pt-2 flex items-center justify-end gap-2 border-t border-zinc-200 dark:border-[#333333]">
         <button
           onClick={() => setIsEditDomainModalOpen(false)}
           className="px-4 py-2 rounded-xl border border-zinc-300 dark:border-[#333333] text-xs font-bold hover:bg-neutral-100 dark:hover:bg-[#262626]"
         >{t('studio.160')}</button>
         <button
           onClick={() => handleSaveCustomDomain(newCustomDomainInput)}
           className="btn-sketch btn-sketch-primary text-xs py-2 px-5 flex items-center gap-1.5"
         >
           <Check className="w-4 h-4" />
           <span>{t('portal.149')}</span>
         </button>
       </div>
     </div>
   </div>
 )}
 </div>
 );
};
