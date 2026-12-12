import React, { useState, useEffect, useRef } from 'react';
import {
 ArrowRight,
 CheckCircle2,
 Clock,
 DollarSign,
 Store,
 ExternalLink,
 MessageCircle,
 Trash2,
 RefreshCw,
 Sparkles,
 X,
 Search,
 Check,
 Sun,
 Moon,
 KeyRound,
  Globe,
  Power,
  Mail,
  LogOut,
  Copy,
  Server,
  Cloud,
  ShieldAlert,
  AlertTriangle,
} from 'lucide-react';
import type { ClientOrderRequest, TenantStoreAccount, VercelDomainRecord, LiveDnsCheckResult } from '../types';
import {
  getActiveVercelConfig,
  saveVercelConfig,
  testVercelConnection,
  listVercelProjectDomains,
  addDomainToVercel,
  checkDomainLiveDns,
} from '../services/vercelDomainService';
import {
  getActiveGoogleClientId,
  saveGoogleClientId,
  isGoogleSdkReady,
} from '../services/googleAuthService';
import {
  setAdminMasterPassword,
  setDeviceAdminAuthenticated,
} from './SecretAdminGateModal';
import { playClick, playCashSound } from '../utils/soundEffects';
import { useBodyScrollLock } from '../utils/bodyScrollLock';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { Session } from '@supabase/supabase-js';
import {
  loadWebsiteOrders,
  saveWebsiteOrdersLocal,
  updateWebsiteOrderStatus,
  deleteWebsiteOrder,
  getFreshReceiptSignedUrl,
  loadTenantStores as loadTenantStoresFromDb,
  saveTenantStore,
  deleteTenantStore,
} from '../lib/storePersistence';
import { sendStoreActivatedEmail } from '../lib/emailNotifications';
import logoSquareImg from '../assets/sketch-order-logo-square.png';
import { STUDIO_TEMPLATES, DEFAULT_PRODUCTS_MAP, DEFAULT_CATEGORIES_MAP } from './FullPageStoreStudio';
import { TEMPLATE_TAGLINES_MAP } from './studioData';
import { useLanguage } from '../i18n';

interface OwnerAdminPageProps {
  onBackToHome: () => void;
  onLogoutAdmin?: () => void;
  onOpenStoreLive: (subdomain: string) => void;
  onOpenMerchantPortal: (subdomain: string) => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
}

 // Phase 1: Demo data is disabled. Real orders must come from storage/backend only.
 // TODO Phase 2: Load real orders from Supabase. Keep demo data separate and opt-in only.

export const OwnerAdminPage: React.FC<OwnerAdminPageProps> = ({
  onBackToHome,
  onLogoutAdmin,
  onOpenStoreLive,
  onOpenMerchantPortal,
  isDarkMode,
  onToggleDarkMode,
}) => {
  const { t } = useLanguage();

  const [orders, setOrders] = useState<ClientOrderRequest[]>([]);
  const [tenantStores, setTenantStores] = useState<Record<string, TenantStoreAccount>>({});
  const [adminViewTab, setAdminViewTab] = useState<'orders' | 'tenants' | 'vercel_hub' | 'google_cloud'>('orders');
  const [tenantSearchQuery, setTenantSearchQuery] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'pending' | 'approved'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedReceiptUrl, setSelectedReceiptUrl] = useState<string | null>(null);
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);
  const [actionErrorMessage, setActionErrorMessage] = useState<string | null>(null);

  // Success banner auto-hide timer (resettable so a follow-up message —
  // e.g. the email result after an approval — is not cut off early).
  const successTimeoutRef = useRef<number | null>(null);
  const showSuccess = (message: string, hideAfterMs = 5000) => {
    setActionSuccessMessage(message);
    if (successTimeoutRef.current) window.clearTimeout(successTimeoutRef.current);
    successTimeoutRef.current = window.setTimeout(() => setActionSuccessMessage(null), hideAfterMs);
  };

  // Error banner (mirrors showSuccess): surfaced when an admin action
  // fails halfway — e.g. an approval whose store save failed after the
  // order status was already written — so the admin sees the truth
  // instead of a silent partial state.
  const errorTimeoutRef = useRef<number | null>(null);
  const showError = (message: string, hideAfterMs = 8000) => {
    setActionErrorMessage(message);
    if (errorTimeoutRef.current) window.clearTimeout(errorTimeoutRef.current);
    errorTimeoutRef.current = window.setTimeout(() => setActionErrorMessage(null), hideAfterMs);
  };

  // Supabase admin sign-in (Phase 2). The admin panel reads website orders
  // and writes tenant stores, which RLS allows only for signed-in users.
  // The admin user is created in Supabase Auth (see supabase/schema.sql).
  // Session persists per device; the local master-password gate stays as-is.
  const [sbSession, setSbSession] = useState<Session | null>(null);
  const [sbAuthEmail, setSbAuthEmail] = useState('');
  const [sbAuthPassword, setSbAuthPassword] = useState('');
  const [sbAuthError, setSbAuthError] = useState('');
  const [sbAuthBusy, setSbAuthBusy] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    supabase.auth.getSession().then(({ data }) => setSbSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSbSession(session);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  // Admin emails allowed into this panel. Any other Supabase user who
  // somehow signs in here is signed straight back out — RLS is the
  // real enforcement, this is the client-side gate so a non-admin
  // account never sees the panel at all.
  const ADMIN_EMAILS = ['karimo07zsc@gmail.com', 'kelshafie8743@gmail.com'];

  const handleSupabaseSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setSbAuthBusy(true);
    setSbAuthError('');
    const { data, error } = await supabase.auth.signInWithPassword({
      email: sbAuthEmail.trim(),
      password: sbAuthPassword,
    });
    setSbAuthBusy(false);
    if (error) {
      setSbAuthError(t('admin.001'));
      return;
    }
    const signedInEmail = (data.user?.email || '').toLowerCase().trim();
    if (!ADMIN_EMAILS.includes(signedInEmail)) {
      // Not an admin account: end the session immediately and deny access.
      await supabase.auth.signOut();
      setSbAuthError(t('gate.019', { email: signedInEmail, owner: ADMIN_EMAILS.join(' / ') }));
    }
  };

  const handleSupabaseSignOut = async () => {
    playClick();
    if (supabase) await supabase.auth.signOut();
  };

  // Receipt viewer: signed URLs expire after 1h, so mint a fresh one
  // from the stored receipt path on every view. Local orders keep the
  // receipt as a data URL (no path) — those open as-is.
  const handleViewReceipt = async (order: ClientOrderRequest) => {
    if (order.receiptPath) {
      const fresh = await getFreshReceiptSignedUrl(order.receiptPath);
      if (fresh) {
        setSelectedReceiptUrl(fresh);
        return;
      }
      // Signing failed (offline / storage error): fall through to the
      // stored URL, which may still be inside its 1h window.
    }
    setSelectedReceiptUrl(order.receiptImageUrl || null);
  };

  // Vercel config & live state
  const [vercelToken, setVercelToken] = useState(getActiveVercelConfig().token);
  const [vercelProjectId, setVercelProjectId] = useState(getActiveVercelConfig().projectId);
  const [vercelTeamId, setVercelTeamId] = useState(getActiveVercelConfig().teamId || '');
  const [vercelConnStatus, setVercelConnStatus] = useState<'idle' | 'testing' | 'connected' | 'error'>('idle');
  const [vercelConnMessage, setVercelConnMessage] = useState('');
  const [vercelDomains, setVercelDomains] = useState<VercelDomainRecord[]>([]);
  const [isLoadingDomains, setIsLoadingDomains] = useState(false);
  const [newDomainInput, setNewDomainInput] = useState('');
  const [isAddingDomain, setIsAddingDomain] = useState(false);
  const [dnsCheckResult, setDnsCheckResult] = useState<LiveDnsCheckResult | null>(null);
  const [dnsCheckingDomain, setDnsCheckingDomain] = useState<string | null>(null);

  // Google OAuth config state
  const [googleClientId, setGoogleClientId] = useState(getActiveGoogleClientId());
  const [googleSavedMsg, setGoogleSavedMsg] = useState('');

  // Admin Master Password state & Secret link
  const [isChangePwdOpen, setIsChangePwdOpen] = useState(false);

  useBodyScrollLock(isChangePwdOpen || !!selectedReceiptUrl);
  const [newAdminPwd, setNewAdminPwd] = useState('');
  const [copiedSecretUrl, setCopiedSecretUrl] = useState(false);

  const handleCopySecretUrl = () => {
    playClick();
    const url = `${window.location.origin}${window.location.pathname}#secret-admin`;
    navigator.clipboard.writeText(url);
    setCopiedSecretUrl(true);
    setTimeout(() => setCopiedSecretUrl(false), 3000);
  };

  const handleLogoutAndHide = () => {
    playClick();
    setDeviceAdminAuthenticated(false);
    if (onLogoutAdmin) {
      onLogoutAdmin();
    } else {
      onBackToHome();
    }
  };

  const handleSaveAndTestVercel = async () => {
    playClick();
    saveVercelConfig({
      token: vercelToken,
      projectId: vercelProjectId,
      teamId: vercelTeamId || undefined,
    });
    setVercelConnStatus('testing');
    setVercelConnMessage(t('admin.002'));

    const res = await testVercelConnection();
    if (res.success) {
      setVercelConnStatus('connected');
      setVercelConnMessage(
        t('admin.143', { name: res.project?.name || vercelProjectId, framework: res.project?.framework || 'Vite' })
      );
      handleFetchVercelDomains();
    } else {
      setVercelConnStatus('error');
      setVercelConnMessage(t('admin.144', { error: res.error }));
    }
  };

  const handleFetchVercelDomains = async () => {
    setIsLoadingDomains(true);
    const res = await listVercelProjectDomains();
    setIsLoadingDomains(false);
    if (res.success && res.domains) {
      setVercelDomains(res.domains);
    }
  };

  const handleAddDomainDirectlyToVercel = async () => {
    if (!newDomainInput.trim()) return;
    playClick();
    setIsAddingDomain(true);
    const res = await addDomainToVercel(newDomainInput.trim());
    setIsAddingDomain(false);
    if (res.success) {
      setActionSuccessMessage(t('admin.145', { domain: newDomainInput }));
      setNewDomainInput('');
      handleFetchVercelDomains();
    } else {
      alert(t('admin.146', { error: res.error }));
    }
  };

  const handleAdminDnsCheck = async (domain: string) => {
    setDnsCheckingDomain(domain);
    const res = await checkDomainLiveDns(domain, t);
    setDnsCheckingDomain(null);
    setDnsCheckResult(res);
  };

  // Load tenant stores: Supabase when configured and signed in, localStorage otherwise.
  // In Supabase mode no demo stores are seeded — only real approved stores.
  const loadTenantStores = async () => {
    if (isSupabaseConfigured) {
      if (!sbSession) return;
      setTenantStores(await loadTenantStoresFromDb());
      return;
    }
    try {
      const raw = localStorage.getItem('sketch_tenant_stores');
      if (raw) {
        setTenantStores(JSON.parse(raw));
      } else {
        const initialSeed: Record<string, TenantStoreAccount> = {
          kaira: {
            tenantId: 'tenant_kaira',
            subdomain: 'kaira',
            brandName: t('portal.002'),
            ownerName: t('admin.003'),
            ownerPhone: '01012345678',
            planTier: 'pro',
            status: 'active',
            templateId: 'kaira-fashion',
            createdAt: '2026-03-01T10:00:00.000Z',
            salesTotal: 48900,
            ordersCount: 42,
            storeConfig: {
              storeName: t('portal.002'),
              tagline: t('portal.003'),
              niche: 'fashion',
              templateId: 'kaira-fashion',
              accentColor: '#111111',
              customDomain: 'https://sketchorder.vercel.app/#/store/kaira',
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
              categories: [t('studio.026'), t('admin.004'), t('admin.005'), t('admin.006'), t('admin.007')],
              products: [],
            },
          },
          shopery: {
            tenantId: 'tenant_shopery',
            subdomain: 'shopery',
            brandName: t('admin.008'),
            ownerName: t('admin.009'),
            ownerPhone: '01122334455',
            planTier: 'pro',
            status: 'active',
            templateId: 'shopery-grocery',
            createdAt: '2026-03-02T12:00:00.000Z',
            salesTotal: 32400,
            ordersCount: 28,
            storeConfig: {
              storeName: t('admin.008'),
              tagline: t('admin.010'),
              niche: 'grocery',
              templateId: 'shopery-grocery',
              accentColor: '#16A34A',
              customDomain: 'https://sketchorder.vercel.app/#/store/shopery',
              currency: t('pricing.008'),
              whatsappNumber: '01122334455',
              governorate: t('order.050'),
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
              categories: [t('studio.026'), t('admin.011'), t('admin.012'), t('admin.013')],
              products: [],
            },
          },
        };
        localStorage.setItem('sketch_tenant_stores', JSON.stringify(initialSeed));
        setTenantStores(initialSeed);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    void loadTenantStores();
  }, [sbSession]);

  // Toggle store active / suspended
  const handleToggleTenantStatus = async (subdomain: string) => {
    playClick();
    const current = tenantStores[subdomain];
    if (!current) return;
    const newStatus: 'active' | 'suspended' = current.status === 'active' ? 'suspended' : 'active';
    const updated: Record<string, TenantStoreAccount> = {
      ...tenantStores,
      [subdomain]: {
        ...current,
        status: newStatus,
      },
    };
    setTenantStores(updated);
    if (isSupabaseConfigured && sbSession) {
      const saved = await saveTenantStore(updated[subdomain]);
      if (!saved) localStorage.setItem('sketch_tenant_stores', JSON.stringify(updated));
    } else {
      localStorage.setItem('sketch_tenant_stores', JSON.stringify(updated));
    }
    setActionSuccessMessage(
      newStatus === 'active'
        ? t('admin.147', { name: current.brandName })
        : t('admin.148', { name: current.brandName })
    );
    setTimeout(() => setActionSuccessMessage(null), 4000);
  };

  // Permanently delete store & subdomain
  const handleDeleteTenantStore = async (subdomain: string) => {
    playClick();
    const current = tenantStores[subdomain];
    const name = current ? current.brandName : subdomain;
    if (
      confirm(
        t('admin.149', { name, subdomain })
      )
    ) {
      const updated = { ...tenantStores };
      delete updated[subdomain];
      setTenantStores(updated);
      if (isSupabaseConfigured && sbSession) {
        const deleted = await deleteTenantStore(subdomain);
        if (!deleted) localStorage.setItem('sketch_tenant_stores', JSON.stringify(updated));
      } else {
        localStorage.setItem('sketch_tenant_stores', JSON.stringify(updated));
      }
      setActionSuccessMessage(t('admin.150', { name }));
      setTimeout(() => setActionSuccessMessage(null), 4000);
    }
  };

 // Load orders: Supabase when configured and signed in (receipt shown via a
 // signed URL resolved in loadWebsiteOrders), localStorage otherwise.
 useEffect(() => {
 const load = async () => {
 if (isSupabaseConfigured) {
 if (!sbSession) {
 setOrders([]);
 return;
 }
 setOrders(await loadWebsiteOrders());
 return;
 }
 try {
 const savedOrders = localStorage.getItem('sketch_order_client_requests');
 if (savedOrders) {
 setOrders(JSON.parse(savedOrders));
 } else {
      // Phase 1: Do not seed demo orders as real orders.
      setOrders([]);
    }
 } catch {
    // Phase 1: Do not fall back to demo orders.
    setOrders([]);
  }
 };
 void load();
 }, [sbSession]);

 const saveOrders = (newOrders: ClientOrderRequest[]) => {
 setOrders(newOrders);
 saveWebsiteOrdersLocal(newOrders);
 };

 // 1-Click Store Approval & Automatic Tenant Provisioning
 const handleApproveAndDeploy = async (order: ClientOrderRequest) => {
 playCashSound();
 
 // 1. Update order status
 const approvedAtDisplay = new Date().toLocaleString('ar-EG');
 const updated = orders.map((o) =>
 o.id === order.id
 ? {
 ...o,
 status: 'deployed_live' as const,
 approvedAt: approvedAtDisplay,
 }
 : o
 );

 // 2. Provision the Tenant Store. Supabase first when configured and signed
 // in; localStorage fallback so an approval is never lost.
 const provisionTenantLocally = (tenant: TenantStoreAccount) => {
 try {
 const existingStoresRaw = localStorage.getItem('sketch_tenant_stores');
 const stores: Record<string, TenantStoreAccount> = existingStoresRaw
 ? JSON.parse(existingStoresRaw)
 : {};
 stores[tenant.subdomain] = tenant;
 localStorage.setItem('sketch_tenant_stores', JSON.stringify(stores));
 setTenantStores(stores);
 window.dispatchEvent(
 new CustomEvent('sketch_tenant_store_activated', {
 detail: { subdomain: tenant.subdomain, brandName: tenant.brandName },
 })
 );
 } catch (err) {
 console.error('Failed to provision tenant store:', err);
 }
 };

 const templateMeta =
 STUDIO_TEMPLATES.find((t) => t.id === order.templateId) || STUDIO_TEMPLATES.find((t) => t.id === 'kaira-fashion') || STUDIO_TEMPLATES[0];
 const prods =
 DEFAULT_PRODUCTS_MAP[order.templateId] || DEFAULT_PRODUCTS_MAP['kaira-fashion'] || [];
 const cats =
 DEFAULT_CATEGORIES_MAP[order.templateId] || [t('studio.026'), t('admin.014')];

 const newTenant: TenantStoreAccount = {
 tenantId: `tenant_${order.subdomain}`,
 subdomain: order.subdomain,
 brandName: order.brandName,
 ownerName: order.clientName,
 ownerPhone: order.whatsappNumber,
 ownerEmail: order.customerEmail,
 planTier: order.selectedPlan,
 status: 'active',
 templateId: order.templateId,
 createdAt: new Date().toISOString(),
 salesTotal: 0,
 ordersCount: 0,
 storeConfig: {
 storeName: order.brandName,
 // The Studio tagline the client wrote travels too — the old code
 // rebuilt it from the template description and silently dropped the
 // merchant's own tagline (same B6-approval-bug class as products).
 tagline: order.customStoreConfig?.tagline || TEMPLATE_TAGLINES_MAP[order.templateId] || order.brandName,
 // The Studio draft's niche travels too — the old hardcoded
 // 'fashion' broke clothing detection (size guide, etc.) for every
 // non-fashion store.
 niche: order.customStoreConfig?.niche ?? 'fashion',
 templateId: order.templateId,
 // The bought plan travels inside store_config too (no schema migration)
 // so the merchant portal can gate its tabs from it.
 planTier: order.selectedPlan,
 // The Studio color-scheme choice the client picked travels with the
 // order (website_orders.store_config) — stamp it into the deployed
 // store so the live storefront renders with the same tone.
 colorSchemeId: order.customStoreConfig?.colorSchemeId,
 // The Studio layout choice the client picked (preset + any custom
 // axis overrides) travels with the order — stamp it into the
 // deployed store so the live storefront renders the chosen layout.
 // Absent values fall back to the template default inside
 // resolveStoreLayout.
 layoutPreset: order.customStoreConfig?.layoutPreset,
 layoutOverrides: order.customStoreConfig?.layoutOverrides,
 // The Studio motion-effects picks (Module 2) travel the same way —
 // stamp them into the deployed store. Absent (order placed before the
 // module) -> undefined, and the live store renders balanced defaults.
 motionEffects: order.customStoreConfig?.motionEffects,
 // The Studio font the client picked travels the same way — stamp
 // it in so the live store uses it instead of the template font.
 fontFamily: order.customStoreConfig?.fontFamily,
 // The owner's size-guide table (B11) travels the same way — stamp
 // it in so the live store shows the merchant's table, not the
 // template default. Absent -> the live store falls back to the
 // template guide / shared default (see effectiveSizeGuide).
 sizeGuide: order.customStoreConfig?.sizeGuide,
 // The limited-offer countdown target travels the same way; absent
 // -> no countdown on the live store.
 offerEndsAt: order.customStoreConfig?.offerEndsAt,
 // The button-sounds toggle (Task 7) travels the same way — stamp it
 // in so the live store respects the merchant's choice (default on).
 soundsEnabled: order.customStoreConfig?.soundsEnabled,
 // The Studio accent (custom colour pick) travels; absent -> the
 // template's own accent.
 accentColor: order.customStoreConfig?.accentColor ?? templateMeta.accentColor,
 // The Studio images the client uploaded (logo / hero / banner) travel
 // the same way — the live store reads hero for its heroes and logo
 // for the header brand slot, so without this stamp the merchant's
 // images never reach the deployed store.
 images: order.customStoreConfig?.images,
 customDomain: `https://sketchorder.vercel.app/#/store/${order.subdomain.replace(/\.sketchorder\.(com|store)$/, '').replace(/\.store$/, '')}`,
 currency: t('pricing.008'),
 whatsappNumber: order.whatsappNumber,
 // The governorate the client picked in the order form — never the
 // hardcoded default. Falls back to the Studio config's value, then
 // to Cairo, for orders placed before the field was recorded.
 governorate: order.governorate || order.customStoreConfig?.governorate || t('order.031'),
 // The Studio section toggles travel too — the old code forced every
 // section on and silently dropped a section the merchant had switched
 // off in the Studio. The live store gates on `sections` (and renders
 // the home flow in `sectionOrder`), so a toggle/off or a reorder the
 // merchant made in the Studio reaches the deployed store.
 sections: order.customStoreConfig?.sections ?? {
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
 // The merchant's section order travels the same way; orders placed
 // before the Studio had reordering fall back to the default order.
 sectionOrder: order.customStoreConfig?.sectionOrder ?? ['heroBanner', 'categoriesBar', 'countdown', 'bestSellers', 'flashSale', 'benefits'],
 categories: order.customStoreConfig?.categories?.length
 ? order.customStoreConfig.categories
 : cats,
 // The Studio draft's products travel (B6): they carry the colours /
 // sizes the merchant set in the Studio. The old code rebuilt from
 // template defaults here and silently dropped every Studio product
 // edit. Empty draft -> template defaults, never an empty store.
 // Products are stamped WHOLESALE (no field-by-field rebuild), so the
 // Module 7 pro-editor fields (gallery, colorVariants, stockStatus,
 // stockQuantity, promoBadge, visible, sku) reach the live store
 // untouched — keep it that way when adding product fields.
 products: order.customStoreConfig?.products?.length
 ? order.customStoreConfig.products
 : prods,
 },
 };

 if (isSupabaseConfigured && sbSession) {
 const statusSaved = await updateWebsiteOrderStatus(
 order,
 'deployed_live',
 new Date().toISOString(),
 );
 const storeSaved = statusSaved ? await saveTenantStore(newTenant) : false;
 if (statusSaved && storeSaved) {
 setOrders(updated);
 setTenantStores({ ...tenantStores, [order.subdomain]: newTenant });
 window.dispatchEvent(
 new CustomEvent('sketch_tenant_store_activated', {
 detail: { subdomain: order.subdomain, brandName: order.brandName },
 })
 );
 } else if (statusSaved && !storeSaved) {
 // Split-brain guard: the order status was already written as
 // deployed_live in Supabase but the tenant store failed to save
 // there — the store would exist only in localStorage while the
 // order claims to be live. Roll the order back to pending_review
 // and do NOT mark it deployed anywhere, so the admin can retry
 // the approval instead of shipping a half-live store.
 await updateWebsiteOrderStatus(order, 'pending_review');
 showError(t('admin.174', { name: order.brandName }));
 return;
 } else {
 // Supabase failed mid-way: fall back to the local save so nothing is lost.
 saveOrders(updated);
 provisionTenantLocally(newTenant);
 }
 } else {
 saveOrders(updated);
 provisionTenantLocally(newTenant);
 }

 const storeLink = `https://sketchorder.vercel.app/#/store/${order.subdomain.replace(/\.sketchorder\.(com|store)$/, '').replace(/\.store$/, '')}`;
 // Merchant control panel link for this store. The #/portal/<sub> hash
 // route already exists in App.tsx and opens the portal behind the
 // owner/admin gate — the link only deep-links to it; a non-owner
 // opening it still gets the gate/denied screen. Sent in the approval
 // email as {{portal_link}} so the client gets his panel link too.
 const portalLink = `https://sketchorder.vercel.app/#/portal/${order.subdomain.replace(/\.sketchorder\.(com|store)$/, '').replace(/\.store$/, '')}`;
 // Confirmation email (EmailJS, free tier): fire-and-forget — it never
 // blocks or fails the approval. The banner first shows the link, then
 // updates with the email result once the send resolves.
 showSuccess(t('admin.151', { name: order.brandName, link: storeLink }));
 sendStoreActivatedEmail(order, storeLink, portalLink).then((sent) => {
   showSuccess(
     sent
       ? t('admin.152', { name: order.brandName, link: storeLink })
       : t('admin.153', { name: order.brandName, link: storeLink }),
   );
 }).catch(() => {
   // sendStoreActivatedEmail never throws; this is purely defensive.
 });
 };

 const handleDeleteOrder = async (id: string) => {
 playClick();
 if (confirm(t('admin.016'))) {
 const updated = orders.filter((o) => o.id !== id);
 if (isSupabaseConfigured && sbSession) {
 const target = orders.find((o) => o.id === id);
 const deleted = await deleteWebsiteOrder(target ?? { id });
 if (!deleted) saveOrders(updated);
 else setOrders(updated);
 } else {
 saveOrders(updated);
 }
 }
 };

 const handleResetDefaults = async () => {
 playClick();
 if (confirm(t('admin.017'))) {
      // Phase 1: Demo reset is disabled. This clears real orders only.
      if (isSupabaseConfigured && sbSession) {
        const results = await Promise.all(orders.map((o) => deleteWebsiteOrder(o)));
        if (results.every(Boolean)) setOrders([]);
        else saveOrders([]);
      } else {
        saveOrders([]);
      }
 }
 };

 // KPIs
 const totalRevenue = orders
 .filter((o) => o.status === 'deployed_live')
 .reduce((sum, o) => sum + (typeof o.amount === 'number' ? o.amount : 0), 0);
 const pendingCount = orders.filter((o) => o.status === 'pending_review').length;
 const liveCount = orders.filter((o) => o.status === 'deployed_live').length;

 const filteredOrders = orders.filter((o) => {
 const matchesStatus =
 filterStatus === 'all' ||
 (filterStatus === 'pending' && o.status === 'pending_review') ||
 (filterStatus === 'approved' && o.status === 'deployed_live');
 const matchesSearch =
 searchQuery === '' ||
 o.clientName.toLowerCase().includes(searchQuery.toLowerCase()) ||
 o.brandName.toLowerCase().includes(searchQuery.toLowerCase()) ||
 o.subdomain.toLowerCase().includes(searchQuery.toLowerCase()) ||
 o.whatsappNumber.includes(searchQuery) ||
 o.id.toLowerCase().includes(searchQuery.toLowerCase());
 return matchesStatus && matchesSearch;
 });

 // Supabase admin sign-in gate (Phase 2): website orders can only be read
 // by a signed-in admin, so the panel shows this sign-in form until the
 // admin signs in with the Supabase Auth user (see supabase/schema.sql).
 if (isSupabaseConfigured && !sbSession) {
 return (
 <div className={`min-h-screen flex items-center justify-center p-4 ${isDarkMode ? 'bg-[#111111] text-[#F8FAFC]' : 'bg-[#FAF8F5] text-[#0F0F0F]'} font-body`}>
 <form onSubmit={handleSupabaseSignIn} className="w-full max-w-sm bg-white dark:bg-[#1C1C1C] border-2 border-[#0F0F0F] dark:border-[#333333] rounded-2xl p-6 space-y-4 shadow-xl">
 <h1 className="font-heading font-black text-lg text-center">{t('admin.061')}</h1>
 <p className="text-xs font-bold opacity-70 text-center">{t('admin.062')}</p>
 <input type="email" required value={sbAuthEmail} onChange={(e) => setSbAuthEmail(e.target.value)} placeholder={t('admin.022')} dir="ltr" className="w-full p-2.5 text-sm font-bold border-2 border-[#0F0F0F] dark:border-[#333333] rounded-xl bg-white dark:bg-[#262626]" />
 <input type="password" required value={sbAuthPassword} onChange={(e) => setSbAuthPassword(e.target.value)} placeholder={t('admin.023')} dir="ltr" className="w-full p-2.5 text-sm font-bold border-2 border-[#0F0F0F] dark:border-[#333333] rounded-xl bg-white dark:bg-[#262626]" />
 {sbAuthError ? (<div className="text-xs font-black text-red-600 dark:text-red-400">{sbAuthError}</div>) : null}
 <button type="submit" disabled={sbAuthBusy} className="w-full py-3 rounded-xl bg-[#D9722B] text-white font-black text-sm disabled:opacity-60">
 {sbAuthBusy ? t('admin.024') : t('admin.025')}
 </button>
 </form>
 </div>
 );
 }

 return (
 <div
 className={`min-h-screen transition-colors duration-200 ${
 isDarkMode ? 'bg-[#111111] text-[#F8FAFC]' : 'bg-[#FAF8F5] text-[#0F0F0F]'
 } font-body antialiased selection:bg-[#D9722B] selection:text-white pb-20`}
 >
      {/* ======================================================== */}
      {/* 1. TOP HEADER — TWO SLIM BARS (mobile-first) */}
      {/* Bar 1: sticky, h-11, back + logo + short title + LIVE + icons */}
      {/* Bar 2: compact actions, horizontally scrollable on mobile */}
      {/* ======================================================== */}
      <header
        className={`sticky top-0 z-40 border-b-2 transition-colors ${
          isDarkMode
            ? 'bg-[#111111]/95 border-[#333333] shadow-md'
            : 'bg-[#FFFDF9]/95 border-[#0F0F0F] shadow-xs'
        } backdrop-blur-md`}
      >
        {/* Bar 1 */}
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-11 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => {
                playClick();
                onBackToHome();
              }}
              className={`p-1.5 rounded-lg border-2 shrink-0 transition-transform active:scale-95 ${
                isDarkMode
                  ? 'bg-[#1C1C1C] border-[#333333] text-white'
                  : 'bg-white border-[#0F0F0F] text-[#0F0F0F]'
              }`}
              title={t('portal.070')}
              aria-label={t('portal.070')}
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <img
              src={logoSquareImg}
              alt="Sketch Order"
              className={`w-7 h-7 object-contain shrink-0 ${isDarkMode ? 'invert' : ''}`}
            />
            <h1 className="font-heading font-black text-sm sm:text-lg leading-none truncate">{t('admin.063')}</h1>
            <span className="text-[10px] font-mono font-black bg-[#D9722B] text-white px-2 py-0.5 rounded-full border border-[#D9722B] shadow-xs shrink-0">
              LIVE SAAS
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Logout and hide admin icon button */}
            <button
              onClick={handleLogoutAndHide}
              className="p-1.5 rounded-lg border-2 border-red-500/60 bg-red-500/10 hover:bg-red-500/20 text-red-500 transition-all shadow-xs"
              title={t('admin.026')}
              aria-label={t('admin.027')}
            >
              <LogOut className="w-4 h-4" />
            </button>

            {/* Dark Mode Button */}
            <button
              onClick={() => {
                playClick();
                onToggleDarkMode();
              }}
              className={`p-2 border-2 sketch-border-circle sketch-shadow-sm flex items-center justify-center transition-all hover:rotate-12 ${
                isDarkMode
                  ? 'border-[#3A3A3A] bg-[#1C1C1C] text-amber-400'
                  : 'border-[#0F0F0F] bg-white text-[#0F0F0F]'
              }`}
              title={isDarkMode ? t('admin.028') : t('admin.029')}
              aria-label={t('nav.014')}
            >
              {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#0F0F0F]" />}
            </button>
          </div>
        </div>

        {/* Bar 2 — compact admin actions (scrollable on mobile) */}
        <div className="border-t border-inherit/15">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 py-1.5 flex items-center gap-2 overflow-x-auto scrollbar-none whitespace-nowrap">
            <button
              onClick={handleCopySecretUrl}
              className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-sm transition-transform active:scale-95"
            >
              {copiedSecretUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedSecretUrl ? t('admin.030') : t('admin.031')}</span>
            </button>

            <button
              onClick={() => setIsChangePwdOpen(true)}
              className="shrink-0 px-3 py-1.5 rounded-lg border border-inherit/40 bg-neutral-100 dark:bg-[#262626] text-xs font-bold hover:border-amber-500 flex items-center gap-1.5 transition-transform active:scale-95"
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-500" />
              <span>{t('admin.065')}</span>
            </button>

            {/* Supabase sign-out (Phase 2): shown only when the admin is signed in to Supabase */}
            {isSupabaseConfigured && sbSession ? (
              <button
                onClick={handleSupabaseSignOut}
                className="shrink-0 px-3 py-1.5 rounded-lg border border-emerald-500/60 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-black flex items-center gap-1.5 transition-all shadow-xs"
                title={t('admin.155', { email: sbSession.user.email })}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{t('admin.066')}</span>
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {/* Success Banner Alert */}
      {actionSuccessMessage && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 animate-fadeIn">
          <div className="p-3.5 rounded-2xl bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white font-black text-sm flex items-center justify-between border-2 border-[#D9722B] shadow-md">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>{actionSuccessMessage}</span>
            </div>
            <button onClick={() => setActionSuccessMessage(null)} className="p-1">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Error Banner Alert */}
      {actionErrorMessage && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 animate-fadeIn">
          <div className="p-3.5 rounded-2xl bg-red-600 text-white font-black text-sm flex items-center justify-between border-2 border-red-700 shadow-md">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>{actionErrorMessage}</span>
            </div>
            <button onClick={() => setActionErrorMessage(null)} className="p-1">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 space-y-8">
        {/* Secret Admin Vault Banner & Secret URL Card */}
        <section
          className={`p-3 sm:p-5 rounded-2xl border-2 sketch-border-2 transition-all ${
            isDarkMode
              ? 'bg-amber-950/20 border-amber-500/40 text-amber-200'
              : 'bg-amber-50 border-amber-600/40 text-amber-950'
          }`}
        >
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border-2 border-amber-500 flex items-center justify-center text-amber-500 shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-heading font-black text-xs sm:text-base">{t('admin.067')}</h3>
                  <span className="text-[10px] font-mono bg-amber-500 text-slate-950 font-black px-2 py-0.5 rounded-full">{t('admin.068')}</span>
                </div>
                <p className="text-xs opacity-80 mt-0.5 leading-relaxed">{t('admin.069')}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              <button
                onClick={handleCopySecretUrl}
                className="btn-sketch text-xs py-2 px-3.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black flex items-center gap-1.5 shadow-sm"
              >
                {copiedSecretUrl ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedSecretUrl ? t('admin.030') : t('admin.032')}</span>
              </button>

              <button
                onClick={() => setIsChangePwdOpen(true)}
                className="px-3.5 py-2 rounded-xl border border-inherit/40 bg-neutral-100 dark:bg-[#262626] text-xs font-bold hover:border-amber-500 flex items-center gap-1.5"
              >
                <KeyRound className="w-4 h-4 text-amber-500" />
                <span>{t('admin.065')}</span>
              </button>
            </div>
          </div>
        </section>
 {/* ======================================================== */}
 {/* 2. SKETCH KPI CARDS (Doodle Style) */}
 {/* ======================================================== */}
 <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
 {/* KPI 1: Revenue */}
 <div
 className={`p-3 sm:p-5 min-w-0 rounded-2xl border-2 transition-transform hover:-translate-y-1 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 } sketch-border-1 relative overflow-hidden`}
 >
 <div className="flex items-center justify-between mb-1 sm:mb-2">
 <span className="text-[11px] sm:text-xs font-mono font-black opacity-75 min-w-0">{t('admin.070')}</span>
 <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#D9722B]/20 text-[#D9722B] dark:text-[#E88B4D] flex items-center justify-center font-bold shrink-0">
 <DollarSign className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
 </div>
 </div>
 <div className="text-lg sm:text-3xl font-black font-mono tracking-tight text-[#D9722B] dark:text-[#E88B4D]">
 {totalRevenue.toLocaleString()} <span className="text-xs sm:text-sm font-heading">{t('pricing.008')}</span>
 </div>
 <p className="text-[10px] sm:text-[11px] font-bold opacity-60 mt-0.5 sm:mt-1">{t('admin.071')}</p>
 </div>

 {/* KPI 2: Live Stores */}
 <div
 className={`p-3 sm:p-5 min-w-0 rounded-2xl border-2 transition-transform hover:-translate-y-1 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 } sketch-border-2 relative overflow-hidden`}
 >
 <div className="flex items-center justify-between mb-1 sm:mb-2">
 <span className="text-[11px] sm:text-xs font-mono font-black opacity-75 min-w-0">{t('admin.072')}</span>
 <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#D9722B]/20 text-[#D9722B] dark:text-[#E88B4D] flex items-center justify-center font-bold shrink-0">
 <Store className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
 </div>
 </div>
 <div className="text-lg sm:text-3xl font-black font-mono tracking-tight text-[#D9722B] dark:text-[#E88B4D]">
 {liveCount} <span className="text-xs sm:text-sm font-heading">{t('admin.073')}</span>
 </div>
 <p className="text-[10px] sm:text-[11px] font-bold opacity-60 mt-0.5 sm:mt-1">{t('admin.074')}</p>
 </div>

 {/* KPI 3: Pending Review */}
 <div
 className={`p-3 sm:p-5 min-w-0 rounded-2xl border-2 transition-transform hover:-translate-y-1 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 } sketch-border-3 relative overflow-hidden`}
 >
 <div className="flex items-center justify-between mb-1 sm:mb-2">
 <span className="text-[11px] sm:text-xs font-mono font-black opacity-75 min-w-0">{t('admin.075')}</span>
 <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#D9722B]/20 text-[#D9722B] dark:text-[#E88B4D] flex items-center justify-center font-bold animate-pulse shrink-0">
 <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
 </div>
 </div>
 <div className="text-lg sm:text-3xl font-black font-mono tracking-tight text-[#D9722B] dark:text-[#E88B4D]">
 {pendingCount} <span className="text-xs sm:text-sm font-heading">{t('portal.024')}</span>
 </div>
 <p className="text-[10px] sm:text-[11px] font-bold opacity-60 mt-0.5 sm:mt-1">{t('admin.076')}</p>
 </div>

 {/* KPI 4: Total Orders */}
 <div
 className={`p-3 sm:p-5 min-w-0 rounded-2xl border-2 transition-transform hover:-translate-y-1 ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
 } sketch-border-1 relative overflow-hidden`}
 >
 <div className="flex items-center justify-between mb-1 sm:mb-2">
 <span className="text-[11px] sm:text-xs font-mono font-black opacity-75 min-w-0">{t('admin.077')}</span>
 <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#D9722B]/20 text-[#D9722B] dark:text-[#E88B4D] flex items-center justify-center font-bold shrink-0">
 <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
 </div>
 </div>
 <div className="text-lg sm:text-3xl font-black font-mono tracking-tight text-[#D9722B] dark:text-[#E88B4D]">
 {orders.length} <span className="text-xs sm:text-sm font-heading">{t('portal.094')}</span>
 </div>
 <p className="text-[10px] sm:text-[11px] font-bold opacity-60 mt-0.5 sm:mt-1">{t('admin.078')}</p>
 </div>
 </section>

 {/* ======================================================== */}
 {/* 3. CONTROLS, SEARCH & FILTERS */}
 {/* ======================================================== */}
 <section
 className={`p-4 sm:p-5 rounded-2xl border-2 ${
 isDarkMode ? 'bg-[#1C1C1C] border-[#333333]' : 'bg-white border-[#0F0F0F]'
 } sketch-border-2 flex flex-col md:flex-row items-center justify-between gap-4`}
 >
 {/* Filters */}
 <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto scrollbar-none">
 <button
 onClick={() => {
 playClick();
 setFilterStatus('all');
 }}
 className={`px-4 py-2 rounded-xl text-xs font-black transition-all border shrink-0 whitespace-nowrap ${
 filterStatus === 'all'
 ? 'bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white border-[#D9722B] shadow-xs'
 : 'bg-transparent border-inherit opacity-70 hover:opacity-100'
 }`}
 >
 {t('admin.156', { count: orders.length })}
 </button>
 <button
 onClick={() => {
 playClick();
 setFilterStatus('pending');
 }}
 className={`px-4 py-2 rounded-xl text-xs font-black transition-all border shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
 filterStatus === 'pending'
 ? 'bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white border-[#D9722B] shadow-xs'
 : 'bg-transparent border-inherit opacity-70 hover:opacity-100'
 }`}
 >
 <Clock className="w-3.5 h-3.5" />
 <span>{t('admin.157', { count: pendingCount })}</span>
 </button>
 <button
 onClick={() => {
 playClick();
 setFilterStatus('approved');
 }}
 className={`px-4 py-2 rounded-xl text-xs font-black transition-all border shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
 filterStatus === 'approved'
 ? 'bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white border-[#D9722B] shadow-xs'
 : 'bg-transparent border-inherit opacity-70 hover:opacity-100'
 }`}
 >
 <CheckCircle2 className="w-3.5 h-3.5" />
 <span>{t('admin.158', { count: liveCount })}</span>
 </button>
 </div>

 {/* Search Bar + Reset */}
 <div className="flex items-center gap-3 w-full md:w-auto">
 <div className="relative flex-1 sm:w-72">
 <Search className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 opacity-40 pointer-events-none" />
 <input
 type="text"
 placeholder={t('admin.033')}
 value={searchQuery}
 onChange={(e) => setSearchQuery(e.target.value)}
 className={`w-full pr-10 pl-3 py-2 rounded-xl text-xs font-bold border-2 transition-all outline-none ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] text-white focus:border-[#D9722B] dark:border-[#D9722B]/60'
 : 'bg-[#FAF8F5] border-[#0F0F0F] text-[#0F0F0F] focus:border-[#D9722B] dark:border-[#D9722B]/60'
 }`}
 />
 </div>

 <button
 onClick={handleResetDefaults}
 className={`p-2 rounded-xl border-2 transition-colors opacity-70 hover:opacity-100 ${
 isDarkMode ? 'border-[#333333] text-slate-300' : 'border-[#0F0F0F] text-[#0F0F0F]'
 }`}
 title={t('admin.034')}
 >
 <RefreshCw className="w-4 h-4" />
 </button>
 </div>
 </section>


      {/* ======================================================== */}
      {/* 4. MAIN VIEW TABS: ORDERS vs TENANT SUBDOMAINS */}
      {/* ======================================================== */}
      <div className="flex items-center gap-3 overflow-x-auto scrollbar-none border-b-2 border-inherit pb-3">
        <button
          onClick={() => {
            playClick();
            setAdminViewTab('orders');
          }}
          className={`px-5 py-2.5 rounded-xl font-heading font-black text-xs sm:text-sm transition-all border-2 flex items-center gap-2 shrink-0 whitespace-nowrap ${
            adminViewTab === 'orders'
              ? 'bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white border-[#D9722B] shadow-sm -rotate-1'
              : 'bg-transparent border-inherit opacity-75 hover:opacity-100'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>{t('admin.159', { count: orders.length })}</span>
        </button>

        <button
          onClick={() => {
            playClick();
            setAdminViewTab('tenants');
          }}
          className={`px-5 py-2.5 rounded-xl font-heading font-black text-xs sm:text-sm transition-all border-2 flex items-center gap-2 shrink-0 whitespace-nowrap ${
            adminViewTab === 'tenants'
              ? 'bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white border-[#D9722B] shadow-sm rotate-1'
              : 'bg-transparent border-inherit opacity-75 hover:opacity-100'
          }`}
        >
          <Globe className="w-4 h-4" />
          <span>{t('admin.160', { count: Object.keys(tenantStores).length })}</span>
        </button>

        <button
          onClick={() => {
            playClick();
            setAdminViewTab('vercel_hub');
          }}
          className={`px-5 py-2.5 rounded-xl font-heading font-black text-xs sm:text-sm transition-all border-2 flex items-center gap-2 shrink-0 whitespace-nowrap ${
            adminViewTab === 'vercel_hub'
              ? 'bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white border-[#D9722B] shadow-sm -rotate-1'
              : 'bg-transparent border-inherit opacity-75 hover:opacity-100'
          }`}
        >
          <Cloud className="w-4 h-4" />
          <span>{t('admin.079')}</span>
        </button>

        <button
          onClick={() => {
            playClick();
            setAdminViewTab('google_cloud');
          }}
          className={`px-5 py-2.5 rounded-xl font-heading font-black text-xs sm:text-sm transition-all border-2 flex items-center gap-2 shrink-0 whitespace-nowrap ${
            adminViewTab === 'google_cloud'
              ? 'bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white border-[#D9722B] shadow-sm rotate-1'
              : 'bg-transparent border-inherit opacity-75 hover:opacity-100'
          }`}
        >
          <KeyRound className="w-4 h-4" />
          <span>{t('admin.080')}</span>
        </button>
      </div>

      {/* ======================================================== */}
      {/* TAB 1: ORDERS & STORES TABLE / CARDS */}
      {/* ======================================================== */}
      {adminViewTab === 'orders' && (
      <section className="space-y-4">
 <div className="flex items-center justify-between">
 <h2 className="font-heading font-black text-xl">
 {t('admin.161', { count: filteredOrders.length })}
 </h2>
 <span className="text-xs font-bold opacity-60">{t('admin.081')}</span>
 </div>

 {filteredOrders.length === 0 ? (
 <div
 className={`p-12 text-center rounded-3xl border-2 border-dashed ${
 isDarkMode ? 'border-[#262626] bg-[#1C1C1C]/50' : 'border-slate-300 bg-white'
 } space-y-3`}
 >
 <Store className="w-10 h-10 mx-auto opacity-30" />
 <p className="font-heading font-black text-lg">{t('admin.082')}</p>
 <button
 onClick={() => {
 setSearchQuery('');
 setFilterStatus('all');
 }}
 className="text-xs font-bold text-[#D9722B] dark:text-[#E88B4D] underline"
 >{t('admin.083')}</button>
 </div>
 ) : (
 <div className="grid grid-cols-1 gap-4">
 {filteredOrders.map((order) => {
 const isLive = order.status === 'deployed_live';
 return (
 <div
 key={order.id}
 className={`p-5 rounded-2xl border-2 transition-all ${
 isDarkMode
 ? 'bg-[#1C1C1C] border-[#333333] hover:border-[#4A4A4A] shadow-[4px_4px_0px_#262626]'
 : 'bg-white border-[#0F0F0F] hover:border-[#D9722B] dark:border-[#D9722B]/60 shadow-[4px_4px_0px_#0F0F0F]'
 } sketch-border-1 space-y-4`}
 >
 {/* Header Row: ID, Status, Date */}
 <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 border-inherit/20">
 <div className="flex items-center gap-3 flex-wrap min-w-0">
 <span className="font-mono font-black text-sm px-2.5 py-1 rounded-lg bg-[#D9722B]/10 text-[#D9722B] dark:text-[#E88B4D] border border-[#D9722B]/30">
 #{order.id}
 </span>
 <h3 className="font-heading font-black text-base sm:text-lg">
 {order.brandName}
 </h3>
 <span className="text-xs font-mono font-bold text-slate-400 break-all min-w-0">
 (https://sketchorder.vercel.app/#/store/{order.subdomain})
 </span>
 </div>

 <div className="flex items-center gap-2">
 {isLive ? (
 <span className="px-3 py-1 rounded-full text-xs font-black bg-[#D9722B]/15 text-[#D9722B] dark:text-[#E88B4D] border border-[#D9722B]/30 flex items-center gap-1.5">
 <span className="w-2 h-2 rounded-full bg-[#D9722B] animate-ping"></span>
 <span>{t('admin.084')}</span>
 </span>
 ) : (
 <span className="px-3 py-1 rounded-full text-xs font-black bg-slate-200 dark:bg-[#262626] text-zinc-400 border border-[#333333] flex items-center gap-1.5">
 <Clock className="w-3.5 h-3.5 animate-spin" />
 <span>{t('admin.085')}</span>
 </span>
 )}
 <span className="text-xs font-mono opacity-50">{order.createdAt}</span>
 </div>
 </div>

 {/* Middle Info Grid */}
 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
 {/* Client info */}
 <div>
 <span className="text-slate-400 block mb-1">{t('admin.086')}</span>
 <div className="font-black text-sm">{order.clientName}</div>
 <a
 href={`https://wa.me/20${order.whatsappNumber.replace(/^0/, '')}?text=${encodeURIComponent(
 t('admin.162', { name: order.clientName, store: order.brandName })
 )}`}
 target="_blank"
 rel="noreferrer"
 className="text-[#D9722B] dark:text-[#E88B4D] font-bold flex items-center gap-1 mt-1 hover:underline"
 >
 <MessageCircle className="w-3.5 h-3.5" />
 <span className="font-mono">{order.whatsappNumber}</span>
 </a>
 {order.customerEmail && (
   <a
     href={`mailto:${order.customerEmail}?subject=${encodeURIComponent(t('admin.163', { store: order.brandName }))}`}
     className="text-emerald-500 font-mono text-[11px] font-bold flex items-center gap-1 mt-1 hover:underline"
     title={t('admin.035')}
   >
     <Mail className="w-3.5 h-3.5" />
     <span className="truncate">{order.customerEmail}</span>
     {order.isGoogleVerified && <span className="text-[9px] bg-emerald-500/20 text-emerald-400 px-1 rounded">Google</span>}
   </a>
 )}
 </div>

 {/* Package & Template */}
 <div>
 <span className="text-slate-400 block mb-1">{t('admin.087')}</span>
 <div className="font-black text-sm">{order.planName}</div>
 <div className="text-[#D9722B] dark:text-[#E88B4D] font-bold mt-1">{order.templateName}</div>
 </div>

 {/* Payment & Amount */}
 <div>
 <span className="text-slate-400 block mb-1">{t('admin.088')}</span>
 <div className="font-black text-base text-[#D9722B] dark:text-[#E88B4D] font-mono">
 {t('common.currency', { amount: typeof order.amount === 'number' ? order.amount.toLocaleString() : order.amount })}
 </div>
 <div className="font-bold opacity-80 mt-0.5">
 {order.paymentMethod === 'instapay'
 ? t('order.032')
 : order.paymentMethod === 'vodafone_cash'
 ? t('studio.002')
 : t('admin.036')}
 {order.transactionRef && (
 <span className="block text-[11px] font-mono text-slate-400">
 Ref: {order.transactionRef}
 </span>
 )}
 </div>
 </div>

 {/* Receipt Preview */}
 <div>
 <span className="text-slate-400 block mb-1">{t('admin.089')}</span>
 {order.receiptImageUrl ? (
 <button
 onClick={() => void handleViewReceipt(order)}
 className="flex items-center gap-2 p-1.5 rounded-xl border border-inherit/30 hover:border-[#D9722B] dark:border-[#D9722B]/60 transition-all bg-inherit group text-right"
 >
 <img
 src={order.receiptImageUrl}
 alt="Receipt"
 className="w-10 h-10 rounded-lg object-cover border"
 />
 <div>
 <span className="text-[11px] font-bold block group-hover:text-[#D9722B] dark:text-[#E88B4D]">{t('admin.090')}</span>
 <span className="text-[10px] opacity-60">{t('admin.091')}</span>
 </div>
 </button>
 ) : (
 <span className="text-red-500 text-[11px] font-black">{t('admin.092')}</span>
 )}
 </div>
 </div>

 {order.notes && (
 <div className="p-3 rounded-xl bg-[#D9722B]/10 border border-[#333333] text-xs text-zinc-700 dark:text-slate-300 break-words">
 <span className="font-bold">{t('admin.093')}</span>
 {order.notes}
 </div>
 )}

 {/* Bottom Action Buttons */}
 <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-inherit/15">
 <div className="flex items-center gap-2">
 {/* 1-Click Approve Button */}
 {!isLive ? (
 <button
 onClick={() => handleApproveAndDeploy(order)}
 className="px-5 py-2.5 rounded-xl bg-[#D9722B] hover:bg-[#C25E1D] text-white dark:bg-[#D9722B] dark:hover:bg-[#C25E1D] dark:text-white font-black text-xs flex items-center gap-2 shadow-sm transition-transform active:scale-95"
 >
 <Check className="w-4 h-4 stroke-[3]" />
 <span>{t('admin.094')}</span>
 </button>
 ) : (
 <div className="flex items-center gap-2">
 {/* Open Live Store button */}
 <button
 onClick={() => {
 playClick();
 onOpenStoreLive(order.subdomain);
 }}
 className="px-4 py-2 rounded-xl bg-[#D9722B] hover:bg-[#C25E1D] text-white dark:bg-[#D9722B] dark:hover:bg-[#C25E1D] dark:text-white font-black text-xs flex items-center gap-1.5 shadow-sm transition-transform active:scale-95"
 >
 <ExternalLink className="w-3.5 h-3.5" />
 <span>{t('admin.095')}</span>
 </button>

 {/* Open Merchant Portal button */}
 <button
 onClick={() => {
 playClick();
 onOpenMerchantPortal(order.subdomain);
 }}
 className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-all ${
 isDarkMode
 ? 'bg-[#262626] hover:bg-[#2E2E2E] text-white border-[#3A3A3A]'
 : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-300'
 }`}
 >
 <KeyRound className="w-3.5 h-3.5 text-zinc-400" />
 <span>{t('admin.096')}</span>
 </button>
 </div>
 )}
 </div>

 <div className="flex items-center gap-2">
 <button
 onClick={() => handleDeleteOrder(order.id)}
 className="p-2 rounded-xl text-red-500 hover:bg-red-500/10 transition-colors"
 title={t('admin.037')}
 >
 <Trash2 className="w-4 h-4" />
 </button>
 </div>
 </div>
 </div>
 );
 })}
 </div>
 )}
      </section>
      )}

      {/* ======================================================== */}
      {/* TAB 2: TENANT SUBDOMAINS MANAGEMENT (تفعيل ومسح المتاجر) */}
      {/* ======================================================== */}
      {adminViewTab === 'tenants' && (
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-heading font-black text-xl flex items-center gap-2">
                <Globe className="w-5 h-5 text-[#D9722B] dark:text-[#E88B4D]" />
                <span>{t('admin.165', { count: Object.keys(tenantStores).length })}</span>
              </h2>
              <p className="text-xs opacity-70 mt-1">{t('admin.097')}</p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 opacity-50" />
              <input
                type="text"
                placeholder={t('admin.038')}
                value={tenantSearchQuery}
                onChange={(e) => setTenantSearchQuery(e.target.value)}
                className={`w-full pr-10 pl-3 py-2 rounded-xl text-xs font-bold border-2 transition-all outline-none ${
                  isDarkMode
                    ? 'bg-[#1C1C1C] border-[#333333] text-white focus:border-[#D9722B] dark:border-[#D9722B]/60'
                    : 'bg-[#FAF8F5] border-[#0F0F0F] text-[#0F0F0F] focus:border-[#D9722B] dark:border-[#D9722B]/60'
                }`}
              />
            </div>
          </div>

          <div className="space-y-4">
            {(Object.entries(tenantStores) as [string, TenantStoreAccount][])
              .filter(([sub, st]) => {
                if (!tenantSearchQuery) return true;
                const q = tenantSearchQuery.toLowerCase();
                return (
                  sub.toLowerCase().includes(q) ||
                  st.brandName.toLowerCase().includes(q) ||
                  st.ownerName.toLowerCase().includes(q)
                );
              })
              .map(([subdomain, store]) => {
                const isActive = store.status === 'active';
                return (
                  <div
                    key={subdomain}
                    className={`p-5 rounded-2xl border-2 transition-all ${
                      isDarkMode
                        ? 'bg-[#1C1C1C] border-[#333333] shadow-[4px_4px_0px_#262626]'
                        : 'bg-white border-[#0F0F0F] shadow-[4px_4px_0px_#0F0F0F]'
                    } sketch-border-1 space-y-4`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b-2 border-inherit pb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#D9722B]/10 text-[#D9722B] dark:text-[#E88B4D] border border-[#D9722B]/30 flex items-center justify-center font-heading font-black text-sm">
                          <Store className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap min-w-0">
                            <h3 className="font-heading font-black text-base">{store.brandName}</h3>
                            <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-[#262626] text-[#D9722B] dark:text-[#E88B4D] font-bold break-all min-w-0">
                              sketchorder.vercel.app/#/store/{subdomain}
                            </span>
                          </div>
                          <div className="text-xs opacity-60 mt-0.5">
                            {t('admin.166', { owner: store.ownerName, phone: store.ownerPhone })}
                          </div>
                        </div>
                      </div>

                      <div>
                        {isActive ? (
                          <span className="px-3 py-1 sketch-border-tag border-2 border-dashed border-[#0F0F0F] dark:border-white text-xs font-black bg-neutral-100 dark:bg-[#262626] text-[#0F0F0F] dark:text-white flex items-center gap-1.5 -rotate-1">
                            <span className="w-2 h-2 rounded-full bg-[#D9722B] animate-ping"></span>
                            <span>{t('admin.098')}</span>
                          </span>
                        ) : (
                          <span className="px-3 py-1 sketch-border-tag border-2 border-dashed border-red-500 text-xs font-black bg-red-500/10 text-red-500 flex items-center gap-1.5 rotate-1">
                            <Power className="w-3.5 h-3.5" />
                            <span>{t('admin.099')}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="p-2.5 rounded-xl bg-neutral-50 dark:bg-[#1C1C1C] border border-inherit">
                        <span className="opacity-60 block">{t('admin.100')}</span>
                        <span className="font-black mt-0.5 block">{store.templateId}</span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-neutral-50 dark:bg-[#1C1C1C] border border-inherit">
                        <span className="opacity-60 block">{t('admin.101')}</span>
                        <span className="font-bold mt-0.5 block font-mono">
                          {new Date(store.createdAt).toLocaleDateString('ar-EG')}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-neutral-50 dark:bg-[#1C1C1C] border border-inherit">
                        <span className="opacity-60 block">{t('admin.102')}</span>
                        <span className="font-mono font-black text-[#D9722B] dark:text-[#E88B4D] mt-0.5 block">
                          {t('common.currency', { amount: (store.salesTotal || 0).toLocaleString() })}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-neutral-50 dark:bg-[#1C1C1C] border border-inherit">
                        <span className="opacity-60 block">{t('admin.103')}</span>
                        <span className="font-mono font-black mt-0.5 block">
                          {t('admin.168', { count: store.ordersCount || 0 })}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => {
                            playClick();
                            onOpenStoreLive(subdomain);
                          }}
                          className="px-3.5 py-1.5 rounded-xl bg-[#D9722B] hover:bg-[#C25E1D] text-white dark:bg-[#D9722B] dark:hover:bg-[#C25E1D] dark:text-white font-black text-xs flex items-center gap-1.5 transition-transform active:scale-95 shadow-2xs"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{t('admin.104')}</span>
                        </button>

                        <button
                          onClick={() => {
                            playClick();
                            onOpenMerchantPortal(subdomain);
                          }}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-all ${
                            isDarkMode
                              ? 'bg-[#262626] hover:bg-[#2E2E2E] text-white border-[#3A3A3A]'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-300'
                          }`}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>{t('admin.105')}</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleToggleTenantStatus(subdomain)}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-all ${
                            isActive
                              ? 'bg-[#D9722B]/10 hover:bg-[#C25E1D]/20 text-[#D9722B] dark:text-[#E88B4D] border-[#D9722B]/30'
                              : 'bg-[#262626] text-white border-[#3A3A3A]'
                          }`}
                          title={isActive ? t('admin.039') : t('admin.040')}
                        >
                          <Power className="w-3.5 h-3.5" />
                          <span>{isActive ? t('admin.039') : t('admin.041')}</span>
                        </button>

                        <button
                          onClick={() => handleDeleteTenantStore(subdomain)}
                          className="px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-white border border-red-500/30 transition-all"
                          title={t('admin.042')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{t('admin.106')}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

            {Object.keys(tenantStores).length === 0 && (
              <div
                className={`p-12 text-center rounded-3xl border-2 border-dashed ${
                  isDarkMode ? 'border-[#262626] bg-[#1C1C1C]/50' : 'border-slate-300 bg-white'
                } space-y-3`}
              >
                <Globe className="w-10 h-10 mx-auto opacity-30 text-[#D9722B] dark:text-[#E88B4D]" />
                <p className="font-heading font-black text-lg">{t('admin.107')}</p>
                <p className="text-xs opacity-60 max-w-md mx-auto">{t('admin.108')}</p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ======================================================== */}
      {/* TAB 3: VERCEL API & REAL CUSTOM DOMAINS HUB              */}
      {/* ======================================================== */}
      {adminViewTab === 'vercel_hub' && (
        <section className="space-y-6 animate-fadeIn">
          <div className="p-6 rounded-3xl border-2 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#111111] space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4 border-slate-200 dark:border-[#262626]">
              <div>
                <div className="flex items-center gap-2">
                  <Cloud className="w-6 h-6 text-[#D9722B]" />
                  <h2 className="text-xl font-heading font-black">{t('admin.109')}</h2>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t('admin.110')}</p>
              </div>
              <div className="flex items-center gap-2">
                {vercelConnStatus === 'connected' ? (
                  <span className="px-3 py-1 bg-emerald-500/15 border border-emerald-500 text-emerald-500 rounded-full text-xs font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{t('admin.111')}</span>
                  </span>
                ) : vercelConnStatus === 'error' ? (
                  <span className="px-3 py-1 bg-red-500/15 border border-red-500 text-red-500 rounded-full text-xs font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>{t('admin.112')}</span>
                  </span>
                ) : (
                  <span className="px-3 py-1 bg-neutral-100 dark:bg-[#262626] border text-slate-500 rounded-full text-xs font-bold">{t('admin.113')}</span>
                )}
              </div>
            </div>

            {/* Inputs Form */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold mb-1">Vercel Personal Token *</label>
                <input
                  type="password"
                  placeholder={t('admin.043')}
                  value={vercelToken}
                  onChange={(e) => setVercelToken(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border bg-neutral-50 dark:bg-[#1C1C1C] border-slate-300 dark:border-[#333333]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Vercel Project ID / Slug *</label>
                <input
                  type="text"
                  placeholder={t('admin.044')}
                  value={vercelProjectId}
                  onChange={(e) => setVercelProjectId(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border bg-neutral-50 dark:bg-[#1C1C1C] border-slate-300 dark:border-[#333333]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">{t('admin.114')}</label>
                <input
                  type="text"
                  placeholder={t('admin.045')}
                  value={vercelTeamId}
                  onChange={(e) => setVercelTeamId(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border bg-neutral-50 dark:bg-[#1C1C1C] border-slate-300 dark:border-[#333333]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={handleSaveAndTestVercel}
                className="btn-sketch btn-sketch-primary text-xs py-2.5 px-4 flex items-center gap-2"
              >
                <Server className="w-4 h-4" />
                <span>{t('admin.115')}</span>
              </button>
              <button
                onClick={handleFetchVercelDomains}
                className="btn-sketch text-xs py-2.5 px-4 border border-slate-300 dark:border-[#333333] flex items-center gap-2 bg-neutral-100 dark:bg-[#262626]"
              >
                <RefreshCw className={`w-4 h-4 ${isLoadingDomains ? 'animate-spin' : ''}`} />
                <span>{t('admin.116')}</span>
              </button>
            </div>

            {vercelConnMessage && (
              <p
                className={`text-xs font-bold p-3 rounded-xl border ${
                  vercelConnStatus === 'connected'
                    ? 'bg-emerald-500/10 border-emerald-500 text-emerald-600 dark:text-emerald-400'
                    : 'bg-red-500/10 border-red-500 text-red-500'
                }`}
              >
                {vercelConnMessage}
              </p>
            )}

            {/* Add New Custom Domain Directly to Vercel */}
            <div className="pt-4 border-t border-slate-200 dark:border-[#262626] space-y-3">
              <h3 className="font-heading font-black text-sm">{t('admin.117')}</h3>
              <div className="flex gap-2 max-w-lg">
                <input
                  type="text"
                  placeholder={t('admin.046')}
                  value={newDomainInput}
                  onChange={(e) => setNewDomainInput(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs font-mono rounded-xl border bg-neutral-50 dark:bg-[#1C1C1C] border-slate-300 dark:border-[#333333]"
                  dir="ltr"
                />
                <button
                  onClick={handleAddDomainDirectlyToVercel}
                  disabled={isAddingDomain}
                  className="btn-sketch btn-sketch-primary text-xs py-2 px-4 whitespace-nowrap"
                >
                  {isAddingDomain ? t('admin.047') : t('admin.048')}
                </button>
              </div>
            </div>

            {/* Live Google DNS Inspector */}
            <div className="pt-4 border-t border-slate-200 dark:border-[#262626] space-y-3">
              <h3 className="font-heading font-black text-sm flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#D9722B]" />
                <span>{t('admin.118')}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('admin.119')}</p>
              <div className="flex gap-2 max-w-lg">
                <input
                  type="text"
                  placeholder={t('admin.049')}
                  id="admin-dns-test-input"
                  className="flex-1 px-3 py-2 text-xs font-mono rounded-xl border bg-neutral-50 dark:bg-[#1C1C1C] border-slate-300 dark:border-[#333333]"
                  dir="ltr"
                />
                <button
                  onClick={() => {
                    const el = document.getElementById('admin-dns-test-input') as HTMLInputElement;
                    if (el && el.value) handleAdminDnsCheck(el.value);
                  }}
                  className="btn-sketch text-xs py-2 px-4 bg-[#D9722B] text-white"
                >
                  {dnsCheckingDomain ? t('portal.036') : t('portal.037')}
                </button>
              </div>
              {dnsCheckResult && (
                <div
                  className={`p-4 rounded-2xl border text-xs font-mono ${
                    dnsCheckResult.isVercelIp
                      ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400'
                      : 'bg-amber-500/10 border-amber-500 text-amber-300'
                  }`}
                >
                  <div className="font-bold mb-1">{dnsCheckResult.message}</div>
                  <div className="text-[11px] opacity-80">
                    {t('admin.169', { ips: dnsCheckResult.resolvedIps.join(', ') || t('admin.050') })}
                  </div>
                  <div className="text-[10px] opacity-60">{t('admin.170', { time: dnsCheckResult.checkedAt })}</div>
                </div>
              )}
            </div>

            {/* Vercel Project Domains List */}
            <div className="pt-4 border-t border-slate-200 dark:border-[#262626] space-y-3">
              <h3 className="font-heading font-black text-sm">{t('admin.171', { count: vercelDomains.length })}</h3>
              {vercelDomains.length === 0 ? (
                <p className="text-xs text-slate-400 italic">
                  {t('admin.172', { label: t('admin.051') })}
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {vercelDomains.map((dom) => (
                    <div
                      key={dom.name}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-[#262626] bg-neutral-50 dark:bg-[#1C1C1C]/60 flex items-center justify-between"
                    >
                      <div>
                        <div className="font-mono font-bold text-xs" dir="ltr">
                          {dom.name}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">Apex: {dom.apexName}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        {dom.verified ? (
                          <span className="text-[10px] font-bold text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">{t('admin.121')}</span>
                        ) : (
                          <span className="text-[10px] font-bold text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">{t('admin.122')}</span>
                        )}
                        <button
                          onClick={() => handleAdminDnsCheck(dom.name)}
                          className="p-1 rounded bg-neutral-200 dark:bg-[#262626] text-[10px] font-bold hover:bg-[#D9722B] hover:text-white"
                          title={t('admin.052')}
                        >{t('admin.123')}</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ======================================================== */}
      {/* TAB 4: GOOGLE CLOUD CONSOLE OAUTH CONFIG                 */}
      {/* ======================================================== */}
      {adminViewTab === 'google_cloud' && (
        <section className="space-y-6 animate-fadeIn">
          <div className="p-6 rounded-3xl border-2 border-[#0F0F0F] dark:border-[#333333] bg-white dark:bg-[#111111] space-y-6">
            <div className="flex items-center gap-3 border-b pb-4 border-slate-200 dark:border-[#262626]">
              <KeyRound className="w-6 h-6 text-[#4285F4]" />
              <div>
                <h2 className="text-xl font-heading font-black">{t('admin.124')}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t('admin.125')}</p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/30 text-xs text-blue-900 dark:text-blue-200 space-y-2">
              <div className="font-bold flex items-center gap-1.5">
                <span>{t('admin.126')}</span>
                <a
                  href="https://console.cloud.google.com/apis/credentials"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-bold text-[#4285F4] hover:text-blue-600 inline-flex items-center gap-1 mr-2"
                >
                  <span>{t('admin.127')}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
              <ol className="list-decimal list-inside space-y-1 pr-2 opacity-90 leading-relaxed">
                <li>{t('admin.128')}{' '}<strong>+ CREATE CREDENTIALS</strong>{' '}{t('admin.129')}{' '}<strong>OAuth client ID</strong>.</li>
                <li>{t('admin.130')}{' '}<strong>Web application</strong>.</li>
                <li>{t('admin.131')}{' '}<strong>Authorized JavaScript origins</strong>{' '}{t('admin.132')}{' '}<code className="mx-1 px-1.5 py-0.5 rounded bg-black/10 dark:bg-black/30 font-mono text-[11px]" dir="ltr">
                    http://localhost:5173
                  </code>{' '}{t('admin.133')}{' '}<code className="mx-1 px-1.5 py-0.5 rounded bg-black/10 dark:bg-black/30 font-mono text-[11px]" dir="ltr">
                    https://{window.location.host}
                  </code>
                </li>
                <li>{t('admin.134')}{' '}<strong>CREATE</strong>{' '}{t('admin.135')}{' '}<strong>Client ID</strong>{' '}{t('admin.136')}</li>
              </ol>
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-black">Google OAuth Client ID:</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  dir="ltr"
                  placeholder={t('admin.053')}
                  value={googleClientId}
                  onChange={(e) => setGoogleClientId(e.target.value)}
                  className="flex-1 px-3 py-2.5 text-xs font-mono rounded-xl border bg-neutral-50 dark:bg-[#1C1C1C] border-slate-300 dark:border-[#333333] focus:border-[#4285F4]"
                />
                <button
                  onClick={() => {
                    saveGoogleClientId(googleClientId);
                    setGoogleSavedMsg(t('admin.054'));
                    setTimeout(() => setGoogleSavedMsg(''), 5000);
                  }}
                  className="btn-sketch bg-[#4285F4] text-white text-xs py-2 px-5 font-black hover:bg-blue-600 shadow-md"
                >{t('order.138')}</button>
              </div>
              {googleSavedMsg && (
                <p className="text-xs font-bold text-emerald-500 animate-fadeIn">
                  {googleSavedMsg}
                </p>
              )}
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-[#262626] bg-neutral-50 dark:bg-[#1C1C1C] flex items-center justify-between text-xs">
              <div>
                <span className="font-bold block">{t('admin.137')}</span>
                <span className="text-[11px] text-slate-400">
                  {isGoogleSdkReady() ? t('admin.055') : t('admin.056')}
                </span>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                  getActiveGoogleClientId()
                    ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                    : 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                }`}
              >
                {getActiveGoogleClientId() ? t('admin.057') : t('admin.058')}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Modal: Change Admin Master Password */}
      {isChangePwdOpen && (
        <div className="fixed inset-0 z-50 flex justify-center overflow-y-auto overscroll-contain p-4 bg-black/80 backdrop-blur-xs animate-fadeIn">
          <div className="max-w-sm w-full m-auto bg-white dark:bg-[#1C1C1C] rounded-3xl p-6 border-3 border-amber-500 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3 border-[#333333]/30">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-amber-500" />
                <h3 className="font-heading font-black text-base">{t('admin.138')}</h3>
              </div>
              <button onClick={() => setIsChangePwdOpen(false)} className="text-slate-400 p-1" aria-label={t('order.046')}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">{t('admin.139')}</label>
              <input
                type="text"
                value={newAdminPwd}
                onChange={(e) => setNewAdminPwd(e.target.value)}
                placeholder={t('admin.059')}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border bg-neutral-50 dark:bg-[#262626] border-slate-300 dark:border-[#333333]"
              />
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button
                onClick={() => setIsChangePwdOpen(false)}
                className="px-3 py-2 rounded-xl border text-xs font-bold"
              >{t('studio.160')}</button>
              <button
                onClick={() => {
                  if (newAdminPwd.trim()) {
                    setAdminMasterPassword(newAdminPwd.trim());
                    setActionSuccessMessage(t('admin.060'));
                    setIsChangePwdOpen(false);
                    setNewAdminPwd('');
                  }
                }}
                className="btn-sketch bg-amber-500 text-slate-950 text-xs font-black py-2 px-4"
              >{t('admin.140')}</button>
            </div>
          </div>
        </div>
      )}
 </main>

 {/* Lightbox for Receipt Screenshot */}
 {selectedReceiptUrl && (
 <div
 onClick={() => setSelectedReceiptUrl(null)}
 className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md p-4 flex justify-center overflow-y-auto overscroll-contain animate-fadeIn"
 >
 <div
 onClick={(e) => e.stopPropagation()}
 className="max-w-xl w-full m-auto bg-[#1C1C1C] border-2 border-[#333333] rounded-3xl p-5 space-y-4 shadow-2xl relative"
 >
 <div className="flex items-center justify-between border-b border-[#262626] pb-3">
 <h3 className="font-heading font-black text-base text-white">{t('admin.141')}</h3>
 <button
 onClick={() => setSelectedReceiptUrl(null)}
 className="p-1 rounded-full bg-[#262626] text-slate-400 hover:text-white"
 >
 <X className="w-5 h-5" />
 </button>
 </div>

 <div className="rounded-2xl overflow-hidden max-h-[70vh] flex items-center justify-center bg-black/40">
 <img
 src={selectedReceiptUrl}
 alt="Receipt Full"
 className="max-h-[68vh] w-auto object-contain rounded-xl"
 />
 </div>

 <div className="flex items-center justify-between text-xs text-slate-400 pt-2">
 <span>{t('admin.142')}</span>
 <button
 onClick={() => setSelectedReceiptUrl(null)}
 className="px-4 py-2 rounded-xl bg-[#D9722B] text-white dark:bg-[#D9722B] dark:text-white font-bold hover:bg-[#D9722B]"
 >{t('order.046')}</button>
 </div>
 </div>
 </div>
 )}
 </div>
 );
};
