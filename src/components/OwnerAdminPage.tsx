import React, { useState, useEffect, useRef } from 'react';

// Module 3: partner-coupons panel — lazy, rendered under PricingModule
// in the pricing section (existing promo CRUD lives in PricingModule).
const AdminCouponsPanel = React.lazy(() =>
  import('./admin/AdminCouponsPanel').then((m) => ({ default: m.AdminCouponsPanel })),
);
import '../platform.css';
import {
  normalizeStoreSections,
  type ClientOrderRequest,
  type CustomStoreConfig,
  type TenantStoreAccount,
  type VercelDomainRecord,
  type LiveDnsCheckResult,
} from '../types';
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
  loadGoogleIdentityScript,
  getStoredGoogleProfile,
} from '../services/googleAuthService';
import {
  adminLoginViaApi,
  adminLogoutViaApi,
  setDeviceAdminAuthenticated,
} from './SecretAdminGateModal';
import {
  ADMIN_SESSION_CHANGE_EVENT,
  ADMIN_UNAUTHORIZED_EVENT,
  adminApiFetch,
  fetchAdminSession,
  type AdminSessionState,
} from '../lib/adminSession';
import { TurnstileWidget } from './security/TurnstileWidget';
import {
  TURNSTILE_WAIT_AR,
  turnstileLocalBlock,
} from '../utils/turnstile-loader';
import { playClick, playCashSound } from '../utils/soundEffects';
import { formatTimeArLatin } from '../utils/format-numbers';
import { isSupabaseConfigured } from '../lib/supabase';
import { normalizeStoreConfigContract } from '../../config/store-config-contract';
import { adminDb } from '../lib/admin/adminDataApi';
import {
  loadWebsiteOrders,
  saveWebsiteOrdersLocal,
  deleteWebsiteOrder,
  getFreshReceiptSignedUrl,
  loadTenantStores as loadTenantStoresFromDb,
  deleteTenantStore,
} from '../lib/storePersistence';
import { STUDIO_TEMPLATES, buildInitialStoreConfig, templateDisplayName } from './studioData';
import { useLanguage } from '../i18n';
// Admin OS Stage A (Worker 2): presentation lives in ./admin/*; this
// file keeps auth + every data handler (approve -> tenant_stores flow
// unchanged) and passes them down as props.
import { AdminShell } from './admin/AdminShell';
import { useAdminTheme } from './admin/adminTheme';
import { OrdersModule } from './admin/OrdersModule';
import { AnalyticsModule } from './admin/AnalyticsModule';
import { StoresModule } from './admin/StoresModule';
import { IntegrationsModule } from './admin/IntegrationsModule';
import { SyncDrawer } from './admin/SyncDrawer';
import { CommandSearch } from './admin/CommandSearch';
import { BackupsModule } from './admin/BackupsModule';
import { AuditModule } from './admin/AuditModule';
import { TemplateEditorModule } from './admin/TemplateEditorModule';
import { CustomersModule } from './admin/CustomersModule';
import { PricingModule } from './admin/PricingModule';
import { SupportInboxModule } from './admin/SupportInboxModule';
import { SecurityModule } from './admin/SecurityModule';
import { fetchAdminConversations } from '../lib/supportChat';
import { deriveSupportInbox } from '../../config/support-inbox-list';
import type { AdminSectionId } from './admin/adminUi';
import { loadAdminOrders, loadCustomersDerived, mapLocalOrder } from '../lib/admin/adminData';
import type { AdminOrder } from '../lib/admin/adminTypes';
import { checkAdminSchema, type AdminSchemaHealth } from '../lib/admin/schemaHealth';
import { getLastSyncAt, runCloudSync, subscribeSyncComplete } from '../lib/admin/cloudSyncEngine';
import { startVisibilityPoll } from '../lib/visibilityPoll';
import { logAdminAction } from '../lib/admin/auditLog';
import {
 buildAdminNotifyPayload,
 notifyAdminNewOrder,
 readEmailNotifiedMap,
} from '../lib/adminOrderNotify';
import { safeLocalSet, safeJsonParse } from '../lib/safe';
import { SITE_HOST, extractStoreSlug, getAdminGateUrl, getStoreUrl } from '../config/siteUrl';


interface OwnerAdminPageProps {
  onBackToHome: () => void;
  onLogoutAdmin?: () => void;
  onOpenStoreLive: (subdomain: string) => void;
  onOpenMerchantPortal: (subdomain: string) => void;
  // Platform dark-mode props kept for App's call site: the admin
  // panel now owns an independent persisted theme (adminTheme.ts),
  // so these are intentionally not consumed here.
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
}) => {
  const { t } = useLanguage();
  // Admin theme = single global platform theme (main-header toggle).
  const { adminTheme, toggleAdminTheme } = useAdminTheme();

  const [orders, setOrders] = useState<ClientOrderRequest[]>([]);
  // Lazy GSI (Task C): admin is a platform/auth route, so load the GSI
  // script here for the integrations diagnostic (it no longer loads
  // eagerly from index.html on every route).
  const [googleSdkReady, setGoogleSdkReady] = useState<boolean>(() => isGoogleSdkReady());
  useEffect(() => {
    let cancelled = false;
    void loadGoogleIdentityScript().then((ok) => {
      if (!cancelled) setGoogleSdkReady(ok);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const [tenantStores, setTenantStores] = useState<Record<string, TenantStoreAccount>>({});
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

  // Admin sign-in (Stage 1 M5): the HttpOnly admin cookie is the
  // ONLY panel credential. Auth state comes from
  // GET /api/admin/session — no owner email in the client, no
  // localStorage token, and no Supabase password sign-in flow.
  // The login form below is the password path (Google primary
  // lives in the gate modal); both mint the same cookie via
  // POST /api/admin/login. A 401 from any admin API call fires
  // ADMIN_UNAUTHORIZED_EVENT and returns the panel to this form.
  const [adminSession, setAdminSession] = useState<AdminSessionState | null>(null);
  const adminAuthed = adminSession?.authenticated === true;
  const [sbAuthEmail, setSbAuthEmail] = useState('');
  const [sbAuthPassword, setSbAuthPassword] = useState('');
  const [sbAuthError, setSbAuthError] = useState('');
  const [sbAuthBusy, setSbAuthBusy] = useState(false);
  const [sbAuthNotice, setSbAuthNotice] = useState('');
  // 429 countdown (Retry-After); no localStorage lockout counters.
  const [retryAfterSec, setRetryAfterSec] = useState(0);
  useEffect(() => {
    if (retryAfterSec <= 0) return;
    const id = window.setInterval(
      () => setRetryAfterSec((v) => Math.max(0, v - 1)),
      1000,
    );
    return () => window.clearInterval(id);
  }, [retryAfterSec > 0]);
  // Module 1 Turnstile (admin_login) for this login form; submit
  // stays disabled until a fresh token exists (fail-closed).
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileTokenRef = useRef<string | null>(null);
  const turnstileResetRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let mounted = true;
    void fetchAdminSession(true)
      .then((session) => {
        if (mounted) setAdminSession(session);
      })
      .catch(() => {
        if (mounted) {
          setAdminSession({
            authenticated: false,
            isOwner: false,
            isAdmin: false,
            email: null,
            expiresAt: null,
            checkedAt: Date.now(),
          });
        }
      });
    const onSessionChange = (e: Event) => {
      const detail = (e as CustomEvent<AdminSessionState>).detail;
      if (detail) setAdminSession(detail);
    };
    const onUnauthorized = (e: Event) => {
      const detail = (e as CustomEvent<{ messageAr?: string }>).detail;
      if (detail?.messageAr) setSbAuthNotice(detail.messageAr);
      setAdminSession({
        authenticated: false,
        isOwner: false,
        isAdmin: false,
        email: null,
        expiresAt: null,
        checkedAt: Date.now(),
      });
    };
    window.addEventListener(ADMIN_SESSION_CHANGE_EVENT, onSessionChange);
    window.addEventListener(ADMIN_UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      mounted = false;
      window.removeEventListener(ADMIN_SESSION_CHANGE_EVENT, onSessionChange);
      window.removeEventListener(ADMIN_UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, []);

  // Admin avatar: the stored Google profile photo, shown ONLY when
  // its email matches the server-reported session email — another
  // account's photo can never leak into the admin shell. Without a
  // server email the shell falls back to its monogram.
  const [adminAvatarUrl, setAdminAvatarUrl] = useState<string | null>(null);
  const adminSessionEmail = adminSession?.email ?? null;
  useEffect(() => {
    if (!adminAuthed || !adminSessionEmail) {
      setAdminAvatarUrl(null);
      return;
    }
    const storedProfile = getStoredGoogleProfile();
    const picture =
      storedProfile &&
      storedProfile.email.trim().toLowerCase() === adminSessionEmail &&
      typeof storedProfile.picture === 'string' &&
      /^https:\/\//.test(storedProfile.picture.trim())
        ? storedProfile.picture.trim()
        : null;
    setAdminAvatarUrl(picture);
  }, [adminAuthed, adminSessionEmail]);

  const handleAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (retryAfterSec > 0) return;
    if (turnstileLocalBlock('admin_login', turnstileTokenRef.current)) {
      setSbAuthError(TURNSTILE_WAIT_AR);
      return;
    }
    setSbAuthBusy(true);
    setSbAuthError('');
    // Cookie login only: the server verifies the credential
    // against the cloud single source and sets the HttpOnly
    // cookie. Failures are the generic 401 message — never which
    // field was wrong.
    const login = await adminLoginViaApi({
      email: sbAuthEmail.trim().toLowerCase(),
      password: sbAuthPassword,
      turnstileToken: turnstileTokenRef.current ?? undefined,
    });
    turnstileResetRef.current?.();
    setSbAuthBusy(false);
    if (!login.ok) {
      if (login.status === 429 && login.retryAfterSec) {
        setRetryAfterSec(login.retryAfterSec);
      }
      setSbAuthError(login.messageAr || t('admin.001'));
      return;
    }
    setSbAuthNotice('');
    setSbAuthPassword('');
    setAdminSession(await fetchAdminSession(true));
    void logAdminAction('ADMIN_LOGIN', 'settings', 'تسجيل دخول أدمن', {
      via: 'cookie-password',
    });
  };

  // Receipt viewer: signed URLs expire after 1h, so mint a fresh one
  // from the stored receipt path on every view. Local orders keep the
  // receipt as a data URL (no path) — those open as-is.
  const resolveReceiptUrl = async (order: ClientOrderRequest): Promise<string | null> => {
    if (order.receiptPath) {
      const fresh = await getFreshReceiptSignedUrl(order.receiptPath);
      if (fresh) return fresh;
      // Signing failed (offline / storage error): fall through to the
      // stored URL, which may still be inside its 1h window.
    }
    return order.receiptImageUrl || null;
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

  // Secret link copy state (password change lives in Settings, M10).
  const [copiedSecretUrl, setCopiedSecretUrl] = useState(false);

  const handleCopySecretUrl = () => {
    playClick();
    const url = getAdminGateUrl();
    void navigator.clipboard.writeText(url).then(() => {
      setCopiedSecretUrl(true);
      setTimeout(() => setCopiedSecretUrl(false), 3000);
    }).catch(() => {
      setCopiedSecretUrl(false);
      showError('النسخ فشل — انسخ رابط الأدمن يدوياً من شريط العنوان.');
    });
  };

  const handleLogoutAll = async () => {
    playClick();
    // Sign out everywhere: the server clears this cookie and
    // bumps the session version, revoking every other device.
    await adminLogoutViaApi({ signOutAll: true }).catch(() => undefined);
    handleLogoutAndHide();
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
    void logAdminAction('SETTINGS_UPDATED', 'settings', 'تحديث إعدادات تكامل Vercel والدومينات', {
      keys: ['vercel_token', 'vercel_project_id', 'vercel_team_id'],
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
      if (!adminAuthed) return;
      setTenantStores(await loadTenantStoresFromDb({ viaAdminGateway: true }));
      return;
    }
    try {
      const raw = localStorage.getItem('sketch_tenant_stores');
      if (raw) {
        setTenantStores(safeJsonParse(raw, {}, (v): v is Record<string, TenantStoreAccount> => Boolean(v) && typeof v === 'object' && !Array.isArray(v)));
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
              customDomain: getStoreUrl('shopery'),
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
        safeLocalSet('sketch_tenant_stores', JSON.stringify(initialSeed));
        setTenantStores(initialSeed);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    void loadTenantStores();
  }, [adminAuthed]);

  // Kill switch (Module 3): suspend/reactivate goes through
  // POST /api/admin/stores/kill-switch — owner-cookie only,
  // audit-logged with the reason, suspension columns recorded.
  // No direct client write and no local-only fake toggle anymore.
  const handleToggleTenantStatus = async (subdomain: string) => {
    playClick();
    const current = tenantStores[subdomain];
    if (!current) return;
    if (current.status === 'pending') {
      showError('المتجر ده لسه بانتظار الموافقة — فعّله من اعتماد طلبه في قسم الطلبات، مش من هنا.');
      return;
    }
    const action: 'suspend' | 'reactivate' =
      current.status === 'active' ? 'suspend' : 'reactivate';
    let reason = '';
    if (action === 'suspend') {
      const entered = window.prompt(
        `إيقاف متجر ${current.brandName} فوراً؟ رابطه مش هيفتح للعملاء لحد ما تعيد تفعيله.\nاكتب سبب الإيقاف (هيتسجل في سجل التدقيق):`,
        '',
      );
      if (entered === null) return;
      reason = entered.trim();
    } else if (
      !window.confirm(`إعادة تفعيل متجر ${current.brandName}؟`)
    ) {
      return;
    }
    try {
      const res = await adminApiFetch('/api/admin/stores/kill-switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subdomain, action, reason }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        status?: string;
        messageAr?: string;
        warnings?: string[];
      } | null;
      if (!res.ok || data?.ok !== true) {
        showError(
          data?.messageAr ??
            'تغيير حالة المتجر فشل — الحالة ما اتغيرتش، حاول تاني.',
        );
        return;
      }
      const newStatus = (data.status ?? (action === 'suspend' ? 'suspended' : 'active')) as TenantStoreAccount['status'];
      setTenantStores((prev) => ({
        ...prev,
        [subdomain]: { ...current, status: newStatus },
      }));
      showSuccess(
        data.messageAr ??
          (newStatus === 'active'
            ? t('admin.147', { name: current.brandName })
            : t('admin.148', { name: current.brandName })),
      );
      const warnings = Array.isArray(data.warnings)
        ? data.warnings.filter((w): w is string => typeof w === 'string')
        : [];
      if (warnings.length) showError(warnings.join(' — '));
    } catch {
      showError('تغيير حالة المتجر فشل — اتأكد من الاتصال وحاول تاني.');
    }
  };

  // Permanently delete store & subdomain
  const handleDeleteTenantStore = async (subdomain: string) => {
    playClick();
    const current = tenantStores[subdomain];
    const name = current ? current.brandName : subdomain;
    if (
      confirm(
        t('admin.149', { name, siteHost: SITE_HOST, subdomain })
      )
    ) {
      const updated = { ...tenantStores };
      delete updated[subdomain];
      setTenantStores(updated);
      if (isSupabaseConfigured && adminAuthed) {
        const deleted = await deleteTenantStore(subdomain);
        if (!deleted) {
          setTenantStores(tenantStores);
          showError('مسح المتجر من السحابة فشل — المتجر لسه موجود، حاول تاني.');
          return;
        }
      } else {
        safeLocalSet('sketch_tenant_stores', JSON.stringify(updated));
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
 if (!adminAuthed) {
 setOrders([]);
 return;
 }
 setOrders(await loadWebsiteOrders());
 return;
 }
 try {
 const savedOrders = localStorage.getItem('sketch_order_client_requests');
 if (savedOrders) {
 setOrders(safeJsonParse(savedOrders, [], Array.isArray));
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
 }, [adminAuthed]);

 const saveOrders = (newOrders: ClientOrderRequest[], opts?: { allowEmpty?: boolean }) => {
 setOrders(newOrders);
 saveWebsiteOrdersLocal(newOrders, opts);
 };

 // 1-Click Store Approval & Automatic Tenant Provisioning.
 // Returns true only when the store actually deployed; the adapter
 // must not log ORDER_APPROVED / sync on a failed deploy.
 const approvingRef = useRef<Set<string>>(new Set());
 const handleApproveAndDeploy = async (order: ClientOrderRequest): Promise<boolean> => {
 const approveKey = order.uuid || order.id;
 if (approvingRef.current.has(approveKey)) return false;
 approvingRef.current.add(approveKey);
 try {
 playCashSound();
 
 // 1. Update order status
 const approvedAtDisplay = new Date().toISOString(); // TZ-2: ISO storage
 const updated = orders.map((o) =>
 (order.uuid ? o.uuid === order.uuid : o.id === order.id)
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
 ? safeJsonParse(existingStoresRaw, {}, (v): v is Record<string, TenantStoreAccount> => Boolean(v) && typeof v === 'object' && !Array.isArray(v))
 : {};
 stores[tenant.subdomain] = tenant;
 safeLocalSet('sketch_tenant_stores', JSON.stringify(stores));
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

 // Approval stamping is a WHOLESALE overlay, never a field-by-field
 // rebuild: template defaults (buildInitialStoreConfig — the same
 // config Studio starts from: niche, tagline, layout preset, motion,
 // button style, font, design world, offer date, 20 products) under
 // the merchant's ordered config exactly as submitted. The old manual
 // stamp dropped deletedProductIds (deleted template products
 // resurrected via the load-time top-up), designWorld and
 // merchantSettings, hardcoded currency, resurrected a template
 // tagline/categories/products over explicitly emptied ones, and
 // defaulted niche to 'fashion' for non-fashion templates.
 const baseConfig = buildInitialStoreConfig(order.templateId);
 const customConfig = order.customStoreConfig;
 const customDefined = customConfig
   ? Object.fromEntries(
       Object.entries(customConfig).filter(([, v]) => v !== undefined),
     )
   : {};
 const cleanSlug = order.subdomain
   .replace(/\.sketchorder\.(com|store)$/, '')
   .replace(/\.store$/, '');
 const stampedConfig: CustomStoreConfig = normalizeStoreConfigContract(normalizeStoreSections({
   ...baseConfig,
   ...customDefined,
   // Identity/order facts always win over the submitted config.
   storeName: order.brandName,
   templateId: order.templateId,
   planTier: order.selectedPlan,
   whatsappNumber: order.whatsappNumber,
   customDomain: getStoreUrl(cleanSlug),
   governorate:
     order.governorate || customConfig?.governorate || baseConfig.governorate,
   currency: customConfig?.currency || baseConfig.currency,
   // Cleared image slots ('') must not shadow live fallbacks.
   images: customConfig?.images
     ? Object.fromEntries(
         Object.entries(customConfig.images).filter(
           ([, v]) => typeof v === 'string' && v.trim(),
         ),
       )
     : baseConfig.images,
   // normalizeStoreSections fills section defaults + validates order.
 }) as unknown as Record<string, unknown>) as unknown as CustomStoreConfig;
 // STEP1-2: contract normalization above mirrors logoUrl <->
 // images.logo (uploaded https wins over any stale flat value)
 // and keeps canvasCleared boolean-true only through the stamp.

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
 storeConfig: stampedConfig,
 };


 if (isSupabaseConfigured) {
 // FLOW-48: ONE server call stamps + activates the tenant store,
 // marks the order approved, and only then credits the referral
 // and emails the customer. The stamped tenant built above travels
 // with the call; there is NO client-side stamping after the fact
 // and no local fake-deploy on failure — a failed approve leaves
 // the order pending with no email/credit sent.
 let apiOk = false;
 let apiMessage = '';
 let apiWarnings: string[] = [];
 try {
   const res = await adminApiFetch('/api/admin/orders', {
     method: 'POST',
     headers: { 'Content-Type': 'application/json' },
     body: JSON.stringify({
       action: 'approve',
       orderCode: order.id,
       stamp: {
         subdomain: newTenant.subdomain,
         brandName: newTenant.brandName,
         ownerName: newTenant.ownerName,
         ownerPhone: newTenant.ownerPhone,
         ownerEmail: newTenant.ownerEmail,
         planTier: newTenant.planTier,
         templateId: newTenant.templateId,
         storeConfig: newTenant.storeConfig,
       },
     }),
   });
   const data = (await res.json().catch(() => null)) as {
     ok?: boolean;
     messageAr?: string;
     warnings?: string[];
   } | null;
   apiOk = res.ok && data?.ok === true;
   apiMessage = data?.messageAr ?? '';
   apiWarnings = Array.isArray(data?.warnings) ? data.warnings : [];
 } catch {
   apiOk = false;
 }
 if (!apiOk) {
   showError(
     apiMessage ||
       `اعتماد طلب ${order.brandName} فشل على السيرفر — الطلب لسه قيد المراجعة وما اتبعتش إيميل ولا اتحسبت إحالة، حاول تاني.`,
   );
   return false;
 }
 setOrders(updated);
 setTenantStores({ ...tenantStores, [order.subdomain]: newTenant });
 window.dispatchEvent(
 new CustomEvent('sketch_tenant_store_activated', {
 detail: { subdomain: order.subdomain, brandName: order.brandName },
 })
 );
 if (apiWarnings.length > 0) showError(apiWarnings.join(' — '));
 } else {
 saveOrders(updated);
 provisionTenantLocally(newTenant);
 }

 const storeLink = getStoreUrl(extractStoreSlug(order.subdomain));
 // Customer congrats email is sent SERVER-side by
 // POST /api/admin/orders (approve action, EmailJS primary from
 // sketchorder.eg@gmail.com + live/dashboard links) — the old
 // client-side EmailJS send was removed to avoid a duplicate.
 showSuccess(t('admin.151', { name: order.brandName, link: storeLink }));
 return true;
 } finally {
 approvingRef.current.delete(approveKey);
 }
 };

 const handleDeleteOrder = async (id: string) => {
 playClick();
 if (confirm(t('admin.016'))) {
 const updated = orders.filter((o) => o.id !== id);
 if (isSupabaseConfigured && adminAuthed) {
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
      if (isSupabaseConfigured && adminAuthed) {
        const results = await Promise.all(orders.map((o) => deleteWebsiteOrder(o)));
        if (results.every(Boolean)) setOrders([]);
        else saveOrders([], { allowEmpty: true });
      } else {
        saveOrders([], { allowEmpty: true });
      }
 }
 };

 // ---------------------------------------------------------------------
 // Admin OS Stage A wiring (Worker 2). Everything below is new UI state
 // + thin adapters over the handlers above; no existing flow changes.
 // ---------------------------------------------------------------------
 const [adminSection, setAdminSection] = useState<AdminSectionId>('overview');
 const [adminOrders, setAdminOrders] = useState<AdminOrder[]>([]);
 // M5 cloud indicator: source of the orders list + last refresh.
 const [ordersSource, setOrdersSource] = useState<'cloud' | 'local' | 'cloud+local' | 'empty'>('empty');
 const [ordersSourceError, setOrdersSourceError] = useState<string | undefined>(undefined);
 const [ordersLastRefreshAt, setOrdersLastRefreshAt] = useState<string | null>(null);
 const [ordersRefreshing, setOrdersRefreshing] = useState(false);
 // Server pagination for the orders inbox (GET /api/admin/orders):
 // nextOffset from the API response drives «تحميل طلبات أقدم»;
 // null = no more pages (or not probed yet).
 const [ordersNextOffset, setOrdersNextOffset] = useState<number | null>(null);
 const [ordersHasMore, setOrdersHasMore] = useState<boolean | null>(null);
 const [ordersLoadingMore, setOrdersLoadingMore] = useState(false);
 const [schemaHealth, setSchemaHealth] = useState<AdminSchemaHealth | null>(null);
 const [lastSyncAt, setLastSyncAt] = useState<string | null>(() => getLastSyncAt());
 const [searchOpen, setSearchOpen] = useState(false);
 const [syncOpen, setSyncOpen] = useState(false);
 const [ordersPresetQuery, setOrdersPresetQuery] = useState('');
 // M3 admin deep link (2026-12-13): /secret-admin?tab=orders&order=SK-XXXXXX
 // (the link in the admin notification email; legacy hash form
 // canonicalizes to it). Parsed on mount — params survive the gate —
 // and on hashchange/popstate while the panel is open.
 const [deepLinkOrderCode, setDeepLinkOrderCode] = useState('');
 // M7 support deep link: #/secret-admin?tab=support&conv=<uuid>
 // (the link in the support notification email).
 const [deepLinkConvId, setDeepLinkConvId] = useState('');
 const [supportUnreadCount, setSupportUnreadCount] = useState(0);
 useEffect(() => {
   const applyDeepLink = () => {
     const hash = window.location.hash || '';
     const qIdx = hash.indexOf('?');
     const params = new URLSearchParams(window.location.search || '');
     if (qIdx >= 0) {
       for (const [key, value] of new URLSearchParams(hash.slice(qIdx + 1))) {
         if (!params.has(key)) params.set(key, value);
       }
     }
     if (!params.has('tab') && !params.has('order') && !params.has('conv')) return;
     const tab = (params.get('tab') ?? '').trim().toLowerCase();
     const order = (params.get('order') ?? '').trim().toUpperCase();
     const sections: AdminSectionId[] = [
       'overview', 'orders', 'customers', 'stores',
       'template-editor', 'pricing', 'backups', 'audit', 'integrations', 'security', 'support',
     ];
     if (sections.includes(tab as AdminSectionId)) {
       setAdminSection(tab as AdminSectionId);
     }
     const conv = (params.get('conv') ?? '').trim();
     if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(conv)) {
       setAdminSection('support');
       setDeepLinkConvId(conv);
     }
     if (/^SK-[A-Z0-9]{4,12}$/.test(order)) {
       setAdminSection('orders');
       setOrdersPresetQuery('');
       setDeepLinkOrderCode(order);
     }
   };
   applyDeepLink();
   window.addEventListener('hashchange', applyDeepLink);
   window.addEventListener('popstate', applyDeepLink);
   return () => {
     window.removeEventListener('hashchange', applyDeepLink);
     window.removeEventListener('popstate', applyDeepLink);
   };
 }, []);
 // M7 support unread badge: poll the inbox summary while signed in
 // (owner-cookie only; a refusal just leaves the badge
 // at 0 and the inbox itself shows the exact reason).
 useEffect(() => {
   if (!adminAuthed) return;
   let cancelled = false;
   let seq = 0;
   const load = () => {
     const mine = ++seq;
     fetchAdminConversations('all', '')
       .then((r) => {
         // Stale-overwrite guard + unread derived from the returned
         // array itself, same derivation as the inbox list.
         if (!cancelled && mine === seq) {
           setSupportUnreadCount(deriveSupportInbox(r.conversations).unreadTotal);
         }
       })
       .catch(() => undefined);
   };
   // MT-5: badge poll pauses while the tab is hidden. The
   // poller's immediate tick is the initial load (a separate
   // load() call here used to double the first fetch).
   const stop = startVisibilityPoll(load, 30000);
   return () => {
     cancelled = true;
     stop();
   };
 }, [adminAuthed, adminSection]);
 const [storesPresetQuery, setStoresPresetQuery] = useState('');

 // Template names render English one-word everywhere (2026-12-12 rule):
 // enrich AdminOrder.templateName from the catalog meta when the slug
 // matches, instead of trusting the legacy stored template_name.
 const enrichTemplateNames = (list: AdminOrder[]): AdminOrder[] =>
   list.map((o) => {
     const meta = STUDIO_TEMPLATES.find((tpl) => tpl.id === o.templateSlug);
     return meta ? { ...o, templateName: templateDisplayName(meta.nameEn) } : o;
   });

 // Local admin-notes overlay (sketch_admin_order_notes): notes survive
 // before the admin_orders table exists; the cloud update is attempted
 // on save and failure is graceful (see handleSaveOrderNotes).
 const readLocalNotes = (): Record<string, string> => {
   try {
     const raw = localStorage.getItem('sketch_admin_order_notes');
     const parsed = raw ? (safeJsonParse(raw) as Record<string, string>) : {};
     return parsed && typeof parsed === 'object' ? parsed : {};
   } catch {
     return {};
   }
 };
 const mergeLocalNotes = (list: AdminOrder[]): AdminOrder[] => {
   const notes = readLocalNotes();
   // Local email_notified mirror (Worker 3): the submit/resend result
   // on this device, merged over the cloud flag so the badge is
   // truthful even before admin_orders exists.
   const notified = readEmailNotifiedMap();
   return list.map((o) => ({
     ...o,
     adminNotes: notes[o.orderCode] ?? o.adminNotes,
     emailNotified: o.emailNotified || notified[o.orderCode] === true,
   }));
 };

 const loadMoreAdminOrders = async () => {
   if (ordersLoadingMore) return;
   const offset = ordersNextOffset ?? 200;
   setOrdersLoadingMore(true);
   try {
     const res = await adminApiFetch(
       `/api/admin/orders?limit=200&offset=${offset}`,
       { method: 'GET' },
     );
     const data = (await res.json().catch(() => null)) as {
       ok?: boolean;
       orders?: Array<Record<string, unknown>>;
       pagination?: { hasMore?: boolean; nextOffset?: number | null };
     } | null;
     if (!res.ok || data?.ok !== true || !Array.isArray(data.orders)) return;
     const page = data.orders.map((row) =>
       mapLocalOrder({
         id: String(row.orderCode ?? ''),
         createdAt: String(row.createdAt ?? ''),
         clientName: String(row.customerName ?? ''),
         customerEmail: typeof row.customerEmail === 'string' ? row.customerEmail : undefined,
         whatsappNumber: String(row.customerPhone ?? ''),
         brandName: String(row.storeName ?? ''),
         subdomain: String(row.storeSlug ?? ''),
         selectedPlan: String(row.plan ?? 'standard'),
         planName: typeof row.planName === 'string' ? row.planName : '',
         amount: typeof row.amountEgp === 'number' ? row.amountEgp : '',
         templateId: String(row.templateId ?? ''),
         templateName: typeof row.templateName === 'string' ? row.templateName : '',
         paymentMethod: String(row.paymentMethod ?? ''),
         transactionRef: typeof row.transactionRef === 'string' ? row.transactionRef : undefined,
         receiptPath: typeof row.receiptPath === 'string' ? row.receiptPath : undefined,
         notes: typeof row.notes === 'string' ? row.notes : undefined,
         status: String(row.status ?? 'pending'),
         approvedAt: typeof row.approvedAt === 'string' ? row.approvedAt : undefined,
       }),
     );
     setAdminOrders((prev) => {
       const seen = new Set(prev.map((o) => o.orderCode));
       return [...prev, ...page.filter((o) => o.orderCode && !seen.has(o.orderCode))];
     });
     setOrdersHasMore(data.pagination?.hasMore === true);
     setOrdersNextOffset(
       data.pagination?.hasMore ? (data.pagination.nextOffset ?? null) : null,
     );
   } catch {
     // Keep the current list; the button stays for a retry.
   } finally {
     setOrdersLoadingMore(false);
   }
 };

 const refreshAdminOrders = async () => {
   const result = await loadAdminOrders();
   setOrdersSource(result.source);
   setOrdersSourceError(result.errorAr);
   setOrdersLastRefreshAt(formatTimeArLatin(new Date()));
   if (result.orders.length > 0) {
     setAdminOrders(mergeLocalNotes(enrichTemplateNames(result.orders)));
     return;
   }
   // loadAdminOrders came back empty (e.g. signed out / RLS): derive
   // from the raw orders this panel already loaded so the inbox and
   // analytics never disagree with the approve flow's data.
   setAdminOrders(
     mergeLocalNotes(
       enrichTemplateNames(
         orders.map((o) =>
           mapLocalOrder({
             id: o.id,
             uuid: o.uuid,
             createdAt: o.createdAt,
             clientName: o.clientName,
             customerEmail: o.customerEmail,
             whatsappNumber: o.whatsappNumber,
             brandName: o.brandName,
             subdomain: o.subdomain,
             selectedPlan: o.selectedPlan,
             planName: o.planName,
             amount: o.amount,
             templateId: o.templateId,
             templateName: o.templateName,
             paymentMethod: o.paymentMethod,
             transactionRef: o.transactionRef,
             receiptImageUrl: o.receiptImageUrl,
             receiptPath: o.receiptPath,
             governorate: o.governorate,
             notes: o.notes,
             promoCode: o.promoCode,
             originalAmount: o.originalAmount,
             discountPct: o.discountPct,
             status: o.status,
             approvedAt: o.approvedAt,
           }),
         ),
       ),
     ),
   );
 };

 // Load Admin OS orders + schema health once the admin session exists
 // (or immediately in local-only mode). Re-runs when raw orders change
 // (approve/reject/delete) so counts stay live.
 useEffect(() => {
   if (isSupabaseConfigured && !adminAuthed) return;
   void refreshAdminOrders();
   // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [adminAuthed, orders]);

 // M5 freshness: manual refresh button + 15s visibility-aware poll
 // (gateway loads; realtime is a reported partial). Any one path alone
 // keeps the inbox current; all failing leaves last real data with
 // the local-data banner stating the source honestly.
 const refreshAllOrders = async () => {
   if (ordersRefreshing) return;
   setOrdersRefreshing(true);
   try {
     if (isSupabaseConfigured && adminAuthed) {
       setOrders(await loadWebsiteOrders());
     }
     await refreshAdminOrders();
   } finally {
     setOrdersRefreshing(false);
   }
 };
 const refreshAllRef = useRef(refreshAllOrders);
 refreshAllRef.current = refreshAllOrders;

 useEffect(() => {
   if (isSupabaseConfigured && !adminAuthed) return;
   // MT-5: 15s poll only while visible; immediate refresh on
   // return. No immediate tick: the mount/auth effects above
   // already load orders + schema, so an immediate poll tick
   // only duplicated those fetches on every panel entry.
   const stop = startVisibilityPoll(() => refreshAllRef.current(), 15_000, {
     immediate: false,
   });
   // MT-4: a sync finished in another admin tab — refresh here too.
   const unsubscribe = subscribeSyncComplete(() => {
     setLastSyncAt(getLastSyncAt());
     void refreshAllRef.current();
   });
   return () => {
     stop();
     unsubscribe();
   };
   // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [adminAuthed]);

 // PARTIAL (Stage 1 G, backend F): Realtime postgres_changes is
 // not covered by the admin gateway, and a direct authenticated
 // channel on website_orders/admin_orders/tenant_stores would
 // leak row events outside the cookie session. Freshness is the
 // 15s visibility poll above (gateway loads) + manual refresh +
 // cross-tab sync-complete — no realtime channel is opened.
 useEffect(() => {
   if (isSupabaseConfigured && !adminAuthed) return;
   let cancelled = false;
   void checkAdminSchema().then((health) => {
     if (!cancelled) setSchemaHealth(health);
   });
   return () => {
     cancelled = true;
   };
 }, [adminAuthed]);

 const recheckSchema = () => {
   void checkAdminSchema().then(setSchemaHealth);
 };

 const rawOrderFor = (adminOrder: AdminOrder): ClientOrderRequest | undefined =>
   orders.find((o) => o.id === adminOrder.orderCode || o.uuid === adminOrder.id);

 const receiptThumbByCode: Record<string, string | undefined> = {};
 for (const o of orders) {
   if (o.receiptImageUrl) receiptThumbByCode[o.id] = o.receiptImageUrl;
 }

 const pendingAdminCount = adminOrders.filter((o) => o.status === 'pending').length;
 const derivedCustomers = loadCustomersDerived(adminOrders);
 const activeStoresCount = Object.values(tenantStores).filter(
   (s) => s.status === 'active',
 ).length;

 // M5 server actions: POST /api/admin/orders (atomic RPCs when the
 // migration has run), cookie credentials only. Phase 1.5: a 503 / network failure
 // surfaces its real messageAr with unavailable:true instead of a
 // generic null (callers that have a legacy fallback — delete —
 // key off unavailable; reject/archive show the message). A 403
 // A 401 (expired/revoked cookie) returns the panel to the gate
 // via adminApiFetch; no token is stored client-side any more.
 const callAdminOrdersApi = async (
   action: 'approve' | 'reject' | 'archive' | 'delete',
   orderCode: string,
   extra: Record<string, unknown> = {},
 ): Promise<{
   ok: boolean;
   atomic?: boolean;
   messageAr?: string;
   warnings?: string[];
   unavailable?: boolean;
 } | null> => {
   try {
     const res = await adminApiFetch('/api/admin/orders', {
       method: 'POST',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({ action, orderCode, ...extra }),
     });
     const data = (await res.json().catch(() => null)) as {
       ok?: boolean;
       atomic?: boolean;
       messageAr?: string;
       warnings?: string[];
       errorCode?: string;
     } | null;
     if (res.status === 401) {
       // adminApiFetch already dropped the cached session and
       // fired the back-to-gate event.
       return {
         ok: false,
         messageAr:
           data?.messageAr ||
           'جلسة الأدمن انتهت — سجّل الدخول من البوابة تاني وبعدين كمّل الإجراء.',
       };
     }
     if (!data || res.status === 503) {
       return {
         ok: false,
         unavailable: true,
         messageAr:
           data?.messageAr ||
           'خدمة إجراءات الطلبات مش متاحة دلوقتي (إعدادات السيرفر) — الإجراء ما اتنفذش، حاول تاني بعد شوية.',
       };
     }
     return {
       ok: data.ok === true,
       atomic: data.atomic,
       messageAr: data.messageAr,
       warnings: data.warnings,
     };
   } catch {
     return {
       ok: false,
       unavailable: true,
       messageAr:
         'الاتصال بالسيرفر فشل — الإجراء ما اتنفذش والطلب زي ما هو، اتأكد من النت وحاول تاني.',
     };
   }
 };

 // Approve adapter (FLOW-48): handleApproveAndDeploy builds the
 // stamped tenant and sends it with the ONE approve call — the
 // server stamps/activates, marks approved, then credits/emails.
 // No separate pre-call (that was the email-before-stamp bug).
 const handleApproveAdminOrder = async (adminOrder: AdminOrder) => {
   const raw = rawOrderFor(adminOrder);
   if (!raw) {
     showError(`الطلب ${adminOrder.orderCode} مش موجود في بيانات الطلبات الحالية — حدّث الصفحة وحاول تاني.`);
     return;
   }
   const deployed = await handleApproveAndDeploy(raw);
   if (!deployed) return;
   const customer = loadCustomersDerived(adminOrders).find(
     (c) =>
       (adminOrder.customerEmail && c.email === adminOrder.customerEmail.toLowerCase()) ||
       (adminOrder.customerPhone && c.phoneWhatsapp === adminOrder.customerPhone),
   );
   void logAdminAction(
     'ORDER_APPROVED',
     'order',
     `تمت الموافقة على طلب ${adminOrder.orderCode} وتفعيل متجر ${adminOrder.storeName ?? adminOrder.storeSlug ?? ''}`,
     {
       orderCode: adminOrder.orderCode,
       storeSlug: adminOrder.storeSlug,
       amountEgp: adminOrder.amountEgp,
       crm: customer
         ? {
             ordersCount: customer.ordersCount,
             totalSpentEgp: customer.totalSpentEgp,
             storesSlugs: customer.storesSlugs,
           }
         : null,
     },
     adminOrder.orderCode,
   );
   // Silent background sync — never blocks the approval UX.
   void runCloudSync()
     .then(() => setLastSyncAt(getLastSyncAt()))
     .catch(() => undefined);
 };

 // Reject adapter: website_orders status -> cancelled via the existing
 // status updater; reason lands in admin notes + audit. In Supabase
 // mode a failed status write keeps the order pending (retryable)
 // instead of faking a rejection locally.
 const handleRejectAdminOrder = async (adminOrder: AdminOrder, reason: string) => {
   // Phase 1.5: NO rawOrderFor gate for reject (approve keeps it —
   // it needs the raw order to stamp the store). A mirror-only
   // order (admin_orders row, no website_orders/raw copy) is
   // rejectable server-side; gating on the raw copy made those
   // orders un-rejectable from the panel.
   const raw = rawOrderFor(adminOrder);
   playClick();
   // Keep this device's localStorage copy in sync so a localOnly
   // re-merge can never resurrect the order as pending.
   const syncLocalRejected = () => {
     try {
       const localOrders = safeJsonParse(
         localStorage.getItem('sketch_order_client_requests') || '[]',
       ) as { id?: string; status?: string }[];
       if (Array.isArray(localOrders)) {
         safeLocalSet(
           'sketch_order_client_requests',
           JSON.stringify(
             localOrders.map((o) =>
               o.id &&
               (o.id === adminOrder.orderCode ||
                 o.id.toUpperCase() === adminOrder.orderCode.toUpperCase() ||
                 (raw && o.id === raw.id))
                 ? { ...o, status: 'cancelled' }
                 : o,
             ),
           ),
         );
       }
     } catch {
       // Storage unavailable: the server state is authoritative.
     }
     if (raw) {
       setOrders(orders.map((o) => (o.id === raw.id ? { ...o, status: 'cancelled' as const } : o)));
     }
     setAdminOrders((prev) =>
       prev.map((o) => (o.orderCode === adminOrder.orderCode ? { ...o, status: 'rejected' as const } : o)),
     );
   };
   const apiResult = await callAdminOrdersApi('reject', adminOrder.orderCode, { reason });
   if (apiResult?.ok) {
     syncLocalRejected();
     void logAdminAction(
       'ORDER_REJECTED',
       'order',
       `تم رفض طلب ${adminOrder.orderCode}${reason ? ` — ${reason}` : ''}`,
       { orderCode: adminOrder.orderCode, reason: reason || null, atomic: apiResult.atomic ?? false },
       adminOrder.orderCode,
     );
     showSuccess(apiResult.messageAr || `تم رفض طلب ${adminOrder.orderCode}.`);
     if (apiResult.warnings?.length) {
       showError(apiResult.warnings.join(' — '));
     }
     void refreshAllRef.current();
     return;
   }
   if (isSupabaseConfigured) {
     // FLOW-50: the server transition is the ONLY reject path in
     // Supabase mode. An explicit {ok:false} (not_pending, auth,
     // DB) or an unavailable endpoint leaves the order PENDING —
     // never a local/direct-table fake rejection, and the customer
     // rejection email (server-side, EmailJS primary) only fires
     // after the atomic transition actually lands.
     showError(
       apiResult?.messageAr ||
         `رفض طلب ${adminOrder.orderCode} ما تمش — الطلب لسه بانتظار المراجعة، حاول تاني.`,
     );
     void refreshAllRef.current();
     return;
   }
   // Local-only mode: mark every local copy cancelled/rejected.
   if (raw) {
     saveOrders(orders.map((o) => (o.id === raw.id ? { ...o, status: 'cancelled' as const } : o)));
   }
   syncLocalRejected();
   const note = reason ? `سبب الرفض: ${reason}` : 'تم رفض الطلب بدون سبب مكتوب';
   await handleSaveOrderNotes(adminOrder, note, { silent: true });
   void logAdminAction(
     'ORDER_REJECTED',
     'order',
     `تم رفض طلب ${adminOrder.orderCode}${reason ? ` — ${reason}` : ''}`,
     { orderCode: adminOrder.orderCode, reason: reason || null },
     adminOrder.orderCode,
   );
   showSuccess(`تم رفض طلب ${adminOrder.orderCode}.`);
   void runCloudSync()
     .then(() => setLastSyncAt(getLastSyncAt()))
     .catch(() => undefined);
 };

 // Notes: local overlay always; admin_orders update attempted when the
 // schema exists, graceful when it does not (Stage A pre-SQL state).
 const handleSaveOrderNotes = async (
   adminOrder: AdminOrder,
   notes: string,
   opts?: { silent?: boolean },
 ) => {
   try {
     const all = readLocalNotes();
     if (notes) all[adminOrder.orderCode] = notes;
     else delete all[adminOrder.orderCode];
     safeLocalSet('sketch_admin_order_notes', JSON.stringify(all));
   } catch {
     // Storage full/blocked: the cloud attempt below may still land.
   }
   setAdminOrders((prev) =>
     prev.map((o) => (o.orderCode === adminOrder.orderCode ? { ...o, adminNotes: notes || null } : o)),
   );
   let cloudSaved = false;
   if (adminAuthed) {
     try {
       const { error } = await adminDb
         .from('admin_orders')
         .update({ admin_notes: notes || null })
         .eq('order_code', adminOrder.orderCode);
       cloudSaved = !error;
     } catch {
       cloudSaved = false;
     }
   }
   if (!opts?.silent) {
     showSuccess(
       cloudSaved
         ? 'اتحفظت الملاحظات في السحابة.'
         : 'اتحفظت الملاحظات محلياً — هتتزامن مع السحابة بعد تهيئة جداول Admin OS والمزامنة الشاملة.',
     );
   }
 };

 // Email resend (Worker 3): POST /api/notify-admin-order with the
 // FULL order payload (orderCode-only needs a server service-role
 // key to fetch details). The endpoint answers 200 { ok:false } when
 // unconfigured/failed, so success is body.ok === true — never the
 // HTTP status alone.
 const handleResendOrderEmail = async (adminOrder: AdminOrder) => {
   playClick();
   const raw = rawOrderFor(adminOrder);
   const payload = raw
     ? buildAdminNotifyPayload(raw, adminOrder.templateName || raw.templateId)
     : {
         orderCode: adminOrder.orderCode,
         customerName: adminOrder.customerName,
         customerEmail: adminOrder.customerEmail ?? undefined,
         whatsapp: adminOrder.customerPhone ?? '',
         storeName: adminOrder.storeName ?? '',
         storeSlug: adminOrder.storeSlug ?? '',
         planName: adminOrder.planId ?? '',
         templateName: adminOrder.templateName || adminOrder.templateSlug || '',
         paymentMethod: adminOrder.paymentMethod ?? '',
         amount: adminOrder.amountEgp ?? '',
         receiptUrl:
           adminOrder.receiptUrl && adminOrder.receiptUrl.startsWith('https://')
             ? adminOrder.receiptUrl
             : undefined,
         governorate: adminOrder.governorate ?? undefined,
         transactionRef: adminOrder.transactionRef ?? undefined,
       };
   const result = await notifyAdminNewOrder(payload);
   if (result.ok) {
     setAdminOrders((prev) =>
       prev.map((o) => (o.orderCode === adminOrder.orderCode ? { ...o, emailNotified: true } : o)),
     );
     showSuccess(`اتعاد إرسال إشعار الإيميل لطلب ${adminOrder.orderCode}.`);
     void logAdminAction(
       'ORDER_EMAIL_RESENT',
       'order',
       `إعادة إرسال إشعار إيميل لطلب ${adminOrder.orderCode}`,
       { orderCode: adminOrder.orderCode, provider: result.provider },
       adminOrder.orderCode,
     );
     return;
   }
   showError(
     result.errorAr ||
       `إعادة إرسال إشعار الإيميل لطلب ${adminOrder.orderCode} فشلت — الطلب نفسه سليم ومحفوظ.`,
   );
 };

 // Archive (E2E cleanup / hide from customer): server action flips
 // website+admin+tenant to archived / is_live=false; the order stays
 // visible here under «مؤرشف» for audit. Local fallback marks the
 // raw order cancelled + suspends the local store copy.
 const handleArchiveAdminOrder = async (adminOrder: AdminOrder) => {
   playClick();
   if (
     !confirm(
       `أرشفة طلب ${adminOrder.orderCode} ومتجر ${adminOrder.storeSlug ?? ''}؟ هيختفي من قوائم العميل والتتبع، والبيانات هتفضل موجودة للأرشيف.`,
     )
   ) {
     return;
   }
   const apiResult = await callAdminOrdersApi('archive', adminOrder.orderCode);
   if (apiResult?.ok) {
     const raw = rawOrderFor(adminOrder);
     if (raw) {
       setOrders(orders.map((o) => (o.id === raw.id ? { ...o, status: 'cancelled' as const } : o)));
     }
     setAdminOrders((prev) =>
       prev.map((o) => (o.orderCode === adminOrder.orderCode ? { ...o, status: 'archived' as const } : o)),
     );
     if (adminOrder.storeSlug && tenantStores[adminOrder.storeSlug]) {
       const updated = { ...tenantStores };
       delete updated[adminOrder.storeSlug];
       setTenantStores(updated);
     }
     void logAdminAction(
       'ORDER_ARCHIVED',
       'order',
       `تمت أرشفة طلب ${adminOrder.orderCode}`,
       { orderCode: adminOrder.orderCode, storeSlug: adminOrder.storeSlug, atomic: apiResult.atomic ?? false },
       adminOrder.orderCode,
     );
     showSuccess(apiResult.messageAr || `تمت أرشفة طلب ${adminOrder.orderCode}.`);
     void refreshAllRef.current();
     return;
   }
   showError(
     apiResult?.messageAr ||
       'الأرشفة محتاجة اتصال السيرفر (تسجيل دخول الأدمن + إعدادات Supabase) — الطلب ما اتأرشفش.',
   );
 };

 // Delete (hard, E2E cleanup): server action removes tenant_orders
 // + tenant_stores + admin_orders + website_orders and frees the
 // slug/code. confirmCode guard server-side; confirm dialog here.
 // Falls back to the legacy local/website delete when the endpoint
 // is unusable, and says so.
 const handleDeleteAdminOrder = (adminOrder: AdminOrder) => {
   playClick();
   if (
     !confirm(
       `حذف طلب ${adminOrder.orderCode} ومتجر ${adminOrder.storeSlug ?? ''} نهائياً من السحابة؟ الرابط ورقم الطلب هيتحرروا ومش هيبقى في رجوع. للأرشفة الآمنة استخدم زر الأرشفة.`,
     )
   ) {
     return;
   }
   void (async () => {
     const apiResult = await callAdminOrdersApi('delete', adminOrder.orderCode, {
       confirmCode: adminOrder.orderCode,
     });
     if (apiResult?.ok) {
       setOrders(orders.filter((o) => o.id !== adminOrder.orderCode));
       setAdminOrders((prev) => prev.filter((o) => o.orderCode !== adminOrder.orderCode));
       if (adminOrder.storeSlug && tenantStores[adminOrder.storeSlug]) {
         const updated = { ...tenantStores };
         delete updated[adminOrder.storeSlug];
         setTenantStores(updated);
       }
       // Local device copies too, so the test order cannot resurrect
       // from localStorage merges on this browser.
       try {
         const localOrders = safeJsonParse(
           localStorage.getItem('sketch_order_client_requests') || '[]',
         ) as { id?: string }[];
         safeLocalSet(
           'sketch_order_client_requests',
           JSON.stringify(localOrders.filter((o) => o.id !== adminOrder.orderCode)),
         );
         if (adminOrder.storeSlug) {
           const localStores = safeJsonParse(
             localStorage.getItem('sketch_tenant_stores') || '{}',
           ) as Record<string, unknown>;
           delete localStores[adminOrder.storeSlug];
           safeLocalSet('sketch_tenant_stores', JSON.stringify(localStores));
         }
       } catch {
         // Storage unavailable: cloud delete already landed.
       }
       void logAdminAction(
         'ORDER_DELETED',
         'order',
         `تم حذف طلب ${adminOrder.orderCode} نهائياً`,
         { orderCode: adminOrder.orderCode, storeSlug: adminOrder.storeSlug, atomic: apiResult.atomic ?? false },
         adminOrder.orderCode,
       );
       showSuccess(apiResult.messageAr || `تم حذف طلب ${adminOrder.orderCode} نهائياً.`);
       void refreshAllRef.current();
       return;
     }
     if (apiResult && !apiResult.ok && !apiResult.unavailable) {
       showError(apiResult.messageAr || `حذف طلب ${adminOrder.orderCode} فشل على السيرفر.`);
       return;
     }
     // Endpoint unusable: legacy delete path (website_orders + local).
     const raw = rawOrderFor(adminOrder);
     if (raw) void handleDeleteOrder(raw.id);
     else showError('الحذف السحابي مش متاح دلوقتي والطلب مش موجود محلياً — جرّب بعد تسجيل دخول الأدمن.');
   })();
 };

 const handleCommandJump = (sectionId: AdminSectionId, query?: string) => {
   setAdminSection(sectionId);
   if (sectionId === 'orders') setOrdersPresetQuery(query ?? '');
   if (sectionId === 'stores') setStoresPresetQuery(query ?? '');
 };

 // Cookie-session gate (Stage 1 M5): the panel renders only with
 // a server-confirmed admin cookie. While the session check runs
 // we show a neutral checking state (no login-form flash, no
 // panel flash); unauthenticated shows the password login form
 // (Google primary is in the gate modal — same cookie either way).
 if (adminSession === null || !adminAuthed) {
 return (
 <div
   dir="rtl"
   data-admin-theme={adminTheme}
   className="min-h-screen flex items-center justify-center p-4 font-body"
 >
 {adminSession === null ? (
 <div className="flex flex-col items-center gap-3" aria-busy="true">
   <p className="text-sm font-black text-[#5A5E68] leading-relaxed">جاري التحقق من الجلسة…</p>
 </div>
 ) : (
 <form onSubmit={handleAdminSignIn} className="flex flex-col gap-4 w-full max-w-[420px] mx-auto px-4 py-6 bg-white border-[1.5px] border-[#141517] rounded-2xl shadow-[4px_4px_0_#141517]">
 <div className="text-center space-y-1.5 w-full min-w-0">
   <p className="font-black text-[13px] tracking-wide" dir="ltr">SKETCH ORDER</p>
   <h1 className="font-black text-lg w-full min-w-0 leading-relaxed">{t('gate.006')}</h1>
   <p className="text-xs font-bold text-[#5A5E68] w-full min-w-0 leading-relaxed">{t('gate.011')}</p>
 </div>
 <input type="email" required value={sbAuthEmail} onChange={(e) => setSbAuthEmail(e.target.value)} placeholder={t('admin.022')} dir="ltr" autoComplete="off" name="sketch-admin-supabase-email" data-lpignore="true" className="w-full min-w-0 px-3 py-2.5 text-base font-bold border border-[#E6E3DC] rounded-xl bg-white outline-none focus:border-[#F97316]" />
 <input type="password" required value={sbAuthPassword} onChange={(e) => setSbAuthPassword(e.target.value)} placeholder={t('admin.023')} dir="ltr" autoComplete="off" name="sketch-admin-supabase-password" data-lpignore="true" className="w-full min-w-0 px-3 py-2.5 text-base font-bold border border-[#E6E3DC] rounded-xl bg-white outline-none focus:border-[#F97316]" />
 <div className="w-full flex justify-center">
   <div className="w-[300px] max-w-full min-h-[65px] overflow-hidden">
     <TurnstileWidget action="admin_login" onToken={(token) => { turnstileTokenRef.current = token; setTurnstileToken(token); }} resetRef={turnstileResetRef} theme="light" language="ar" className="flex justify-center" />
   </div>
 </div>
 {sbAuthNotice ? (<div className="text-xs font-black text-emerald-800 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2 w-full min-w-0 text-start leading-relaxed">{sbAuthNotice}</div>) : null}
 {retryAfterSec > 0 ? (<p className="text-xs font-black text-amber-600 w-full min-w-0 text-center leading-relaxed" role="status">محاولات كتير — استنى {retryAfterSec} ثانية وحاول تاني.</p>) : null}
 {sbAuthError ? (<div className="text-xs font-black text-rose-700 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2 w-full min-w-0 text-start leading-relaxed">{sbAuthError}</div>) : null}
 <button type="submit" disabled={sbAuthBusy || !turnstileToken || retryAfterSec > 0} className="w-full py-3 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-black text-sm border-[1.5px] border-[#141517] shadow-[2px_2px_0_#141517] disabled:opacity-50 disabled:cursor-not-allowed">
 {sbAuthBusy ? t('admin.024') : t('admin.025')}
 </button>
 </form>
 )}
 </div>
 );
 }

 return (
 <div data-admin-theme={adminTheme}>
 <AdminShell
   section={adminSection}
   onSectionChange={setAdminSection}
   pendingCount={pendingAdminCount}
   supportUnreadCount={supportUnreadCount}
   cloudConfigured={isSupabaseConfigured}
   lastSyncAt={lastSyncAt}
   schemaHealth={schemaHealth}
   onRecheckSchema={recheckSchema}
   onOpenSearch={() => setSearchOpen(true)}
   onOpenSync={() => setSyncOpen(true)}
   adminEmail={adminSessionEmail}
   adminAvatarUrl={adminAvatarUrl}
   copiedSecretUrl={copiedSecretUrl}
   onCopySecretUrl={handleCopySecretUrl}
   onChangePassword={() => setAdminSection('integrations')}
   onSupabaseSignOut={null}
   onLogout={handleLogoutAndHide}
   onBackToHome={() => {
     playClick();
     onBackToHome();
   }}
   adminTheme={adminTheme}
   onToggleAdminTheme={() => {
     playClick();
     toggleAdminTheme();
   }}
   successMessage={actionSuccessMessage}
   errorMessage={actionErrorMessage}
   onDismissSuccess={() => setActionSuccessMessage(null)}
   onDismissError={() => setActionErrorMessage(null)}
 >
   {adminSection === 'overview' && (
     <AnalyticsModule orders={adminOrders} activeStoresCount={activeStoresCount} />
   )}
   {adminSection === 'orders' && (
     <OrdersModule
       orders={adminOrders}
       presetQuery={ordersPresetQuery}
       highlightOrderCode={deepLinkOrderCode || undefined}
       receiptThumbByCode={receiptThumbByCode}
       onResolveReceipt={async (adminOrder) => {
         const raw = rawOrderFor(adminOrder);
         if (raw) return resolveReceiptUrl(raw);
         if (adminOrder.receiptUrl && /^https?:\/\//.test(adminOrder.receiptUrl)) {
           return adminOrder.receiptUrl;
         }
         if (adminOrder.receiptUrl) return getFreshReceiptSignedUrl(adminOrder.receiptUrl);
         return null;
       }}
       onApprove={handleApproveAdminOrder}
       onReject={handleRejectAdminOrder}
       onSaveNotes={(adminOrder, notes) => handleSaveOrderNotes(adminOrder, notes)}
       onResendEmail={handleResendOrderEmail}
       onDelete={handleDeleteAdminOrder}
       onArchive={handleArchiveAdminOrder}
       cloudStatus={{
         source: ordersSource,
         errorAr: ordersSourceError,
         lastRefreshAt: ordersLastRefreshAt,
         refreshing: ordersRefreshing,
         onRefresh: () => void refreshAllOrders(),
         hasMore: adminOrders.length >= 200 && ordersHasMore !== false,
         loadingMore: ordersLoadingMore,
         onLoadMore: () => void loadMoreAdminOrders(),
       }}
       onOpenStore={(slug) => {
         playClick();
         onOpenStoreLive(slug);
       }}
       onOpenPortal={(slug) => {
         playClick();
         onOpenMerchantPortal(slug);
       }}
     />
   )}
   {adminSection === 'customers' && (
     <CustomersModule
       orders={adminOrders}
       tenantStores={tenantStores}
       onOpenStore={(slug) => {
         playClick();
         onOpenStoreLive(slug);
       }}
       onToast={(message, ok) => (ok ? showSuccess(message) : showError(message))}
     />
   )}
   {adminSection === 'stores' && (
     <StoresModule
       tenantStores={tenantStores}
       presetQuery={storesPresetQuery}
       onOpenStore={(slug) => {
         playClick();
         onOpenStoreLive(slug);
       }}
       onOpenPortal={(slug) => {
         playClick();
         onOpenMerchantPortal(slug);
       }}
       onToggleStatus={(slug) => void handleToggleTenantStatus(slug)}
       onDelete={(slug) => void handleDeleteTenantStore(slug)}
     />
   )}
   {adminSection === 'template-editor' && (
     <TemplateEditorModule
       adminEmail={adminSessionEmail}
       onToast={(message, ok) => (ok ? showSuccess(message) : showError(message))}
     />
   )}
   {adminSection === 'pricing' && (
     <>
       <PricingModule
         onToast={(message, ok) => (ok ? showSuccess(message) : showError(message))}
       />
       <React.Suspense fallback={null}>
         <AdminCouponsPanel
           onToast={(message, ok) => (ok ? showSuccess(message) : showError(message))}
         />
       </React.Suspense>
     </>
   )}
   {adminSection === 'backups' && (
     <BackupsModule
       orders={orders}
       adminOrders={adminOrders}
       tenantStores={tenantStores}
       onRestored={(snapshot) => {
         setOrders(snapshot.orders);
         const record: Record<string, TenantStoreAccount> = {};
         for (const store of snapshot.stores) record[store.subdomain] = store;
         setTenantStores(record);
         void refreshAdminOrders();
       }}
       onToast={(message, ok) => (ok ? showSuccess(message) : showError(message))}
     />
   )}
   {adminSection === 'audit' && (
     <AuditModule
       onToast={(message, ok) => (ok ? showSuccess(message) : showError(message))}
     />
   )}
   {adminSection === 'support' && (
     <SupportInboxModule
       initialConversationId={deepLinkConvId || undefined}
       onUnreadChange={setSupportUnreadCount}
       onToast={(message, ok) => (ok ? showSuccess(message) : showError(message))}
     />
   )}
   {adminSection === 'security' && (<>
     <SecurityModule
       onToast={(message, ok) => (ok ? showSuccess(message) : showError(message))}
       onOpenStore={(slug) => {
         playClick();
         onOpenStoreLive(slug);
       }}
     />
   </>)}
   {adminSection === 'integrations' && (
     <IntegrationsModule
       t={t}
       vercelToken={vercelToken}
       setVercelToken={setVercelToken}
       vercelProjectId={vercelProjectId}
       setVercelProjectId={setVercelProjectId}
       vercelTeamId={vercelTeamId}
       setVercelTeamId={setVercelTeamId}
       vercelConnStatus={vercelConnStatus}
       vercelConnMessage={vercelConnMessage}
       vercelDomains={vercelDomains}
       isLoadingDomains={isLoadingDomains}
       newDomainInput={newDomainInput}
       setNewDomainInput={setNewDomainInput}
       isAddingDomain={isAddingDomain}
       dnsCheckResult={dnsCheckResult}
       dnsCheckingDomain={dnsCheckingDomain}
       onSaveAndTestVercel={() => void handleSaveAndTestVercel()}
       onFetchVercelDomains={() => void handleFetchVercelDomains()}
       onAddDomain={() => void handleAddDomainDirectlyToVercel()}
       onDnsCheck={(domain) => void handleAdminDnsCheck(domain)}
       googleClientId={googleClientId}
       setGoogleClientId={setGoogleClientId}
       googleSavedMsg={googleSavedMsg}
       googleSdkReady={googleSdkReady}
       googleClientIdActive={!!getActiveGoogleClientId()}
       onSaveGoogleClientId={() => {
         saveGoogleClientId(googleClientId);
         void logAdminAction('SETTINGS_UPDATED', 'settings', 'تحديث إعداد Google OAuth Client ID', {
           keys: ['google_client_id'],
         });
         setGoogleSavedMsg(t('admin.054'));
         setTimeout(() => setGoogleSavedMsg(''), 5000);
       }}
       onResetOrders={() => void handleResetDefaults()}
       onToast={(message, ok) => (ok ? showSuccess(message) : showError(message))}
       adminEmail={adminSessionEmail}
       copiedSecretUrl={copiedSecretUrl}
       onCopySecretUrl={handleCopySecretUrl}
       onLogoutAll={() => void handleLogoutAll()}
     />
   )}
 </AdminShell>

 <CommandSearch
   open={searchOpen}
   onClose={() => setSearchOpen(false)}
   orders={adminOrders}
   customers={derivedCustomers}
   stores={Object.values(tenantStores).map((s) => ({
     subdomain: s.subdomain,
     brandName: s.brandName,
     ownerName: s.ownerName,
   }))}
   templates={STUDIO_TEMPLATES.map((tpl) => ({
     id: tpl.id,
     displayName: templateDisplayName(tpl.nameEn),
   }))}
   onJump={handleCommandJump}
 />

 <SyncDrawer
   open={syncOpen}
   onClose={() => setSyncOpen(false)}
   onSyncComplete={() => {
     setLastSyncAt(getLastSyncAt());
     void refreshAdminOrders();
     recheckSchema();
   }}
 />

 </div>
 );
};
