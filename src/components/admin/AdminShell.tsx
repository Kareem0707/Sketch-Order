// Admin OS — M1 shell (Worker 2, 2026-12-13).
// RTL sidebar (260px, collapsible on desktop, drawer on mobile) +
// sticky 60px top bar + schema-health banner. Presentation only: all
// auth/data handlers stay in OwnerAdminPage and arrive as props.
// The old yellow secret banner, mint button, duplicate secret-link /
// password buttons and double header are gone — secret link, password
// change and logout live once, in the profile menu.
import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  BarChart3,
  Check,
  ChevronRight,
  CloudUpload,
  Copy,
  KeyRound,
  LayoutTemplate,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  ScrollText,
  Search,
  Settings2,
  ShoppingBag,
  Store,
  Sun,
  Tags,
  TriangleAlert,
  UserRound,
  X,
} from 'lucide-react';
import type { AdminSchemaHealth } from '../../lib/admin/schemaHealth';
import type { AdminTheme } from './adminTheme';
// Scoped admin light/dark stylesheet ([data-admin-theme] only —
// never html.dark, so platform/storefront dark mode is untouched).
import './adminTheme.css';
import { ADMIN_SCHEMA_SQL } from '../../lib/admin/schemaHealth';
import {
  ADMIN_SECTION_TITLES,
  Pill,
  btnAccent,
  fmtNum,
  iconBtn,
  relativeSyncAr,
  type AdminSectionId,
} from './adminUi';

interface NavItem {
  id: AdminSectionId;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

interface AdminShellProps {
  section: AdminSectionId;
  onSectionChange: (section: AdminSectionId) => void;
  pendingCount: number;
  /** M7 support inbox unread total (sidebar badge). */
  supportUnreadCount?: number;
  /** Cloud status for the top bar. */
  cloudConfigured: boolean;
  lastSyncAt: string | null;
  schemaHealth: AdminSchemaHealth | null;
  onRecheckSchema: () => void;
  onOpenSearch: () => void;
  onOpenSync: () => void;
  /** Profile menu actions (each exactly once in the UI). */
  adminEmail: string | null;
  /** Real Google profile photo of the signed-in admin, or null. */
  adminAvatarUrl: string | null;
  copiedSecretUrl: boolean;
  onCopySecretUrl: () => void;
  onChangePassword: () => void;
  onSupabaseSignOut: (() => void) | null;
  onLogout: () => void;
  onBackToHome: () => void;
  /** Admin-only theme (independent of platform dark mode). */
  adminTheme: AdminTheme;
  onToggleAdminTheme: () => void;
  successMessage: string | null;
  errorMessage: string | null;
  onDismissSuccess: () => void;
  onDismissError: () => void;
  children: React.ReactNode;
}

const NAV_GROUPS: {
  title: string;
  items: (pending: number, supportUnread: number) => NavItem[];
}[] = [
  {
    title: 'العمليات والمبيعات',
    items: (pending, supportUnread) => [
      { id: 'overview', label: 'نظرة عامة والمبيعات', icon: <BarChart3 className="w-[18px] h-[18px]" strokeWidth={1.75} /> },
      {
        id: 'orders',
        label: 'الطلبات والتحويلات',
        icon: <ShoppingBag className="w-[18px] h-[18px]" strokeWidth={1.75} />,
        badge: pending,
      },
      { id: 'customers', label: 'سجل العملاء', icon: <UserRound className="w-[18px] h-[18px]" strokeWidth={1.75} /> },
      { id: 'stores', label: 'المتاجر والدومينات', icon: <Store className="w-[18px] h-[18px]" strokeWidth={1.75} /> },
      {
        id: 'support',
        label: 'رسائل الدعم',
        icon: <MessageCircle className="w-[18px] h-[18px]" strokeWidth={1.75} />,
        badge: supportUnread,
      },
    ],
  },
  {
    title: 'التحكم في المنصة',
    items: () => [
      { id: 'template-editor', label: 'محرر القوالب العام', icon: <LayoutTemplate className="w-[18px] h-[18px]" strokeWidth={1.75} /> },
      { id: 'pricing', label: 'الأسعار والباقات والخصومات', icon: <Tags className="w-[18px] h-[18px]" strokeWidth={1.75} /> },
    ],
  },
  {
    title: 'النظام والأمان',
    items: () => [
      { id: 'backups', label: 'النسخ الاحتياطية', icon: <Archive className="w-[18px] h-[18px]" strokeWidth={1.75} /> },
      { id: 'audit', label: 'سجل التدقيق', icon: <ScrollText className="w-[18px] h-[18px]" strokeWidth={1.75} /> },
      { id: 'integrations', label: 'التكاملات والإشعارات والأمان', icon: <Settings2 className="w-[18px] h-[18px]" strokeWidth={1.75} /> },
    ],
  },
];

export const AdminShell: React.FC<AdminShellProps> = (props) => {
  const {
    section,
    onSectionChange,
    pendingCount,
    supportUnreadCount = 0,
    cloudConfigured,
    lastSyncAt,
    schemaHealth,
    onRecheckSchema,
    onOpenSearch,
    onOpenSync,
    adminEmail,
    adminAvatarUrl,
    copiedSecretUrl,
    onCopySecretUrl,
    onChangePassword,
    onSupabaseSignOut,
    onLogout,
    onBackToHome,
    adminTheme,
    onToggleAdminTheme,
    successMessage,
    errorMessage,
    onDismissSuccess,
    onDismissError,
    children,
  } = props;

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [schemaDismissed, setSchemaDismissed] = useState(false);
  const [copiedSql, setCopiedSql] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [avatarBroken, setAvatarBroken] = useState(false);
  useEffect(() => {
    setAvatarBroken(false);
  }, [adminAvatarUrl]);
  const showAvatarPhoto = Boolean(adminAvatarUrl) && !avatarBroken;
  const profileRef = useRef<HTMLDivElement>(null);

  // ⌘K / Ctrl+K opens global search from anywhere in the admin.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenSearch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onOpenSearch]);

  useEffect(() => {
    if (!profileOpen) return;
    const onClick = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [profileOpen]);

  const missingTables = schemaHealth?.tables.filter((t) => t.status === 'missing') ?? [];
  const showSchemaBanner = !schemaDismissed && missingTables.length > 0;
  const syncAgo = relativeSyncAr(lastSyncAt);

  const copySql = async () => {
    try {
      await navigator.clipboard.writeText(ADMIN_SCHEMA_SQL);
      setCopiedSql('copied');
      window.setTimeout(() => setCopiedSql('idle'), 3000);
    } catch {
      setCopiedSql('failed');
      window.setTimeout(() => setCopiedSql('idle'), 3000);
    }
  };

  const pickSection = (id: AdminSectionId) => {
    onSectionChange(id);
    setMobileOpen(false);
  };

  // M2 (2026-12-13): «العودة للموقع» lives at the TOP — under the
  // brand in the RTL sidebar (desktop + mobile drawer) and as a
  // full-width row under the mobile top bar, so it is visible at
  // scroll 0 on both. It no longer sits at the sidebar bottom.
  const backToSiteButton = (isCollapsed: boolean) => (
    <button
      type="button"
      onClick={onBackToHome}
      title={isCollapsed ? 'العودة للموقع' : undefined}
      aria-label="العودة للموقع"
      data-admin-back-to-site
      className={`w-full h-[38px] flex items-center gap-2.5 rounded-xl border-[1.5px] border-[#141517] bg-[#FAF9F6] shadow-[2px_2px_0_#141517] text-[13px] font-black text-[#141517] transition-colors hover:bg-[#F97316] hover:text-white active:translate-x-[1px] active:translate-y-[1px] active:shadow-none ${
        isCollapsed ? 'justify-center px-0' : 'px-2.5 text-right'
      }`}
    >
      <ChevronRight className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />
      {!isCollapsed ? <span>العودة للموقع</span> : null}
    </button>
  );

  const sidebarBody = (isCollapsed: boolean) => (
    <div className="flex flex-col h-full">
      <div className={`h-[60px] shrink-0 flex items-center gap-2.5 border-b border-[#E6E3DC] ${isCollapsed ? 'justify-center px-2' : 'px-4'}`}>
        <span className="w-9 h-9 rounded-xl bg-[#141517] text-white flex items-center justify-center font-black text-sm shrink-0" dir="ltr">
          S
        </span>
        {!isCollapsed ? (
          <div className="min-w-0">
            <p className="font-black text-[13px] tracking-wide text-[#141517] leading-tight" dir="ltr">
              SKETCH ORDER
            </p>
            <Pill tone="accent" className="mt-0.5" >
              <span dir="ltr">ADMIN OS</span>
            </Pill>
          </div>
        ) : null}
      </div>

      <div className="shrink-0 px-2.5 pt-2.5">{backToSiteButton(isCollapsed)}</div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5" aria-label="أقسام لوحة التحكم">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            {!isCollapsed ? (
              <p className="px-2 pb-1.5 text-[11px] font-black text-[#5A5E68]">{group.title}</p>
            ) : null}
            <ul className="space-y-0.5">
              {group.items(pendingCount, supportUnreadCount).map((item) => {
                const active = section === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => pickSection(item.id)}
                      title={isCollapsed ? item.label : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={`relative w-full flex items-center gap-2.5 rounded-xl text-[13px] font-black transition-colors ${
                        isCollapsed ? 'justify-center px-0 py-2.5' : 'px-2.5 py-2.5 text-right'
                      } ${
                        active
                          ? 'bg-[#141517] text-white shadow-[2px_2px_0_rgba(20,21,23,0.25)]'
                          : 'text-[#141517] hover:bg-[#FAF9F6]'
                      }`}
                    >
                      <span className={active ? 'text-[#F97316]' : 'text-[#5A5E68]'}>{item.icon}</span>
                      {!isCollapsed ? <span className="flex-1 truncate">{item.label}</span> : null}
                      {item.badge && item.badge > 0 ? (
                        <span
                          className={`min-w-5 h-5 px-1 rounded-full text-[11px] font-black tabular-nums flex items-center justify-center ${
                            isCollapsed ? 'absolute -top-1 -left-1' : ''
                          } ${active ? 'bg-[#F97316] text-white' : 'bg-neutral-50 text-amber-700 border border-neutral-200'}`}
                        >
                          {fmtNum(item.badge)}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-[#E6E3DC] p-2.5 space-y-0.5">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          title={isCollapsed ? 'توسيع الشريط الجانبي' : 'طي الشريط الجانبي'}
          className={`hidden lg:flex w-full items-center gap-2.5 rounded-xl text-[13px] font-black text-[#5A5E68] hover:bg-[#FAF9F6] hover:text-[#141517] transition-colors ${
            isCollapsed ? 'justify-center px-0 py-2.5' : 'px-2.5 py-2.5 text-right'
          }`}
        >
          {isCollapsed ? (
            <PanelRightOpen className="w-[18px] h-[18px]" strokeWidth={1.75} />
          ) : (
            <PanelRightClose className="w-[18px] h-[18px]" strokeWidth={1.75} />
          )}
          {!isCollapsed ? <span>طي الشريط الجانبي</span> : null}
        </button>
      </div>
    </div>
  );

  return (
    <div
      dir="rtl"
      data-admin-theme={adminTheme}
      className="min-h-screen font-body antialiased tabular-nums"
    >
      {/* Desktop sidebar */}
      <aside
        className={`hidden lg:block fixed inset-y-0 right-0 z-40 bg-white border-l border-[#E6E3DC] transition-[width] duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[260px]'
        }`}
      >
        {sidebarBody(collapsed)}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="lg:hidden fixed inset-0 z-[60]">
          <button
            type="button"
            aria-label="إغلاق القائمة"
            onClick={() => setMobileOpen(false)}
            className="absolute inset-0 bg-[#141517]/45 backdrop-blur-[2px] cursor-default"
          />
          <aside className="absolute inset-y-0 right-0 w-[260px] max-w-[85vw] bg-white border-l-[1.5px] border-[#141517] animate-fadeIn">
            <button
              type="button"
              aria-label="إغلاق القائمة"
              onClick={() => setMobileOpen(false)}
              className="absolute top-3 left-3 w-8 h-8 rounded-lg border border-[#E6E3DC] bg-white flex items-center justify-center text-[#141517] z-10"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
            {sidebarBody(false)}
          </aside>
        </div>
      ) : null}

      <div className={`transition-[padding] duration-200 ${collapsed ? 'lg:pr-[76px]' : 'lg:pr-[260px]'}`}>
        {/* Top bar */}
        <header className="sticky top-0 z-30 bg-[#FAF9F6]/85 backdrop-blur-md border-b border-[#E6E3DC]">
          <div className="h-[60px] px-3 sm:px-5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="فتح القائمة"
                className={`${iconBtn} lg:hidden`}
              >
                <Menu className="w-4.5 h-4.5" strokeWidth={1.75} />
              </button>
              <div className="min-w-0">
                <h1 className="font-black text-[15px] sm:text-base leading-tight truncate">
                  {ADMIN_SECTION_TITLES[section]}
                </h1>
                <p className="text-[11px] font-bold text-[#5A5E68] leading-tight truncate">
                  {cloudConfigured ? (
                    <>
                      <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 align-middle ml-1" />
                      متصل بالسحابة
                      {syncAgo ? ` • آخر مزامنة ${syncAgo}` : ' • لسه مفيش مزامنة'}
                    </>
                  ) : (
                    <>
                      <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 align-middle ml-1" />
                      السحابة غير مهيأة — البيانات محلية
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenSearch}
                aria-label="البحث العام"
                className="hidden sm:flex items-center gap-2 h-9 px-3 rounded-xl bg-white border border-[#E6E3DC] text-[#5A5E68] text-xs font-bold hover:border-[#141517] transition-colors"
              >
                <Search className="w-4 h-4" strokeWidth={1.75} />
                <span className="hidden md:inline">بحث سريع…</span>
                <kbd className="text-[11px] font-black bg-[#FAF9F6] border border-[#E6E3DC] rounded-md px-1.5 py-0.5" dir="ltr">
                  ⌘K
                </kbd>
              </button>
              <button
                type="button"
                onClick={onOpenSearch}
                aria-label="البحث العام"
                className={`${iconBtn} sm:hidden`}
              >
                <Search className="w-4.5 h-4.5" strokeWidth={1.75} />
              </button>
              <button type="button" onClick={onOpenSync} className={`${btnAccent} h-9 px-3 sm:px-4`}>
                <CloudUpload className="w-4 h-4" strokeWidth={1.75} />
                <span className="hidden sm:inline">مزامنة سحابية شاملة</span>
                <span className="sm:hidden">مزامنة</span>
              </button>
              <button
                type="button"
                onClick={onToggleAdminTheme}
                aria-label={
                  adminTheme === 'dark'
                    ? 'التبديل للوضع الفاتح للوحة التحكم'
                    : 'التبديل للوضع الليلي للوحة التحكم'
                }
                aria-pressed={adminTheme === 'dark'}
                title={
                  adminTheme === 'dark'
                    ? 'الوضع الفاتح للوحة التحكم'
                    : 'الوضع الليلي للوحة التحكم'
                }
                data-admin-theme-toggle
                className={iconBtn}
              >
                {adminTheme === 'dark' ? (
                  <Sun className="w-4.5 h-4.5" strokeWidth={1.75} />
                ) : (
                  <Moon className="w-4.5 h-4.5" strokeWidth={1.75} />
                )}
              </button>

              {/* Profile menu — secret link / password / logout, once. */}
              <div className="relative" ref={profileRef}>
                <button
                  type="button"
                  onClick={() => setProfileOpen((o) => !o)}
                  aria-haspopup="menu"
                  aria-expanded={profileOpen}
                  aria-label="قائمة الحساب"
                  className="w-9 h-9 rounded-xl bg-[#141517] text-white flex items-center justify-center font-black text-sm border-[1.5px] border-[#141517] shadow-[2px_2px_0_rgba(20,21,23,0.3)] overflow-hidden shrink-0"
                >
                  {showAvatarPhoto ? (
                    <img
                      src={adminAvatarUrl ?? undefined}
                      alt=""
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarBroken(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    (adminEmail?.[0] ?? 'K').toUpperCase()
                  )}
                </button>
                {profileOpen ? (
                  <div
                    role="menu"
                    className="absolute left-0 top-11 w-64 bg-white border-[1.5px] border-[#141517] rounded-2xl shadow-[3px_3px_0_#141517] p-1.5 z-50 animate-fadeIn"
                  >
                    {adminEmail ? (
                      <div className="flex items-center gap-2.5 px-2.5 py-2">
                        <span className="w-8 h-8 rounded-lg bg-[#141517] text-white flex items-center justify-center font-black text-xs overflow-hidden shrink-0">
                          {showAvatarPhoto ? (
                            <img
                              src={adminAvatarUrl ?? undefined}
                              alt=""
                              referrerPolicy="no-referrer"
                              onError={() => setAvatarBroken(true)}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            (adminEmail[0] ?? 'K').toUpperCase()
                          )}
                        </span>
                        <p className="text-[11px] font-bold text-[#5A5E68] truncate" dir="ltr">
                          {adminEmail}
                        </p>
                      </div>
                    ) : null}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onCopySecretUrl();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-black text-[#141517] hover:bg-[#FAF9F6] text-right"
                    >
                      {copiedSecretUrl ? (
                        <Check className="w-4 h-4 text-emerald-600" strokeWidth={2} />
                      ) : (
                        <Copy className="w-4 h-4 text-[#5A5E68]" strokeWidth={1.75} />
                      )}
                      {copiedSecretUrl ? 'اتنسخ الرابط السري' : 'نسخ الرابط السري للأدمن'}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileOpen(false);
                        onChangePassword();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-black text-[#141517] hover:bg-[#FAF9F6] text-right"
                    >
                      <KeyRound className="w-4 h-4 text-[#5A5E68]" strokeWidth={1.75} />
                      تغيير كلمة سر الأدمن
                    </button>
                    {onSupabaseSignOut ? (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setProfileOpen(false);
                          onSupabaseSignOut();
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-black text-[#141517] hover:bg-[#FAF9F6] text-right"
                      >
                        <Mail className="w-4 h-4 text-[#5A5E68]" strokeWidth={1.75} />
                        تسجيل خروج Supabase
                      </button>
                    ) : null}
                    <div className="my-1 border-t border-[#E6E3DC]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileOpen(false);
                        onLogout();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-black text-rose-700 hover:bg-neutral-50 text-right"
                    >
                      <LogOut className="w-4 h-4" strokeWidth={1.75} />
                      تسجيل الخروج وإخفاء الأدمن
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
          {/* M2 mobile: back-to-site visible at scroll 0 without
              opening the drawer (desktop uses the sidebar button). */}
          <div className="lg:hidden px-3 pb-2.5">{backToSiteButton(false)}</div>
        </header>

        <main className="px-3 sm:px-5 py-5 max-w-[1400px] mx-auto space-y-4 pb-16">
          {successMessage ? (
            <div className="bg-neutral-50 border border-neutral-200 text-emerald-900 rounded-2xl px-4 py-3 flex items-start justify-between gap-3 animate-fadeIn">
              <p className="text-sm font-black leading-relaxed break-words min-w-0">{successMessage}</p>
              <button type="button" onClick={onDismissSuccess} aria-label="إغلاق" className="shrink-0 text-emerald-700">
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          ) : null}
          {errorMessage ? (
            <div className="bg-neutral-50 border border-neutral-200 text-rose-900 rounded-2xl px-4 py-3 flex items-start justify-between gap-3 animate-fadeIn">
              <p className="text-sm font-black leading-relaxed break-words min-w-0">{errorMessage}</p>
              <button type="button" onClick={onDismissError} aria-label="إغلاق" className="shrink-0 text-rose-700">
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          ) : null}

          {showSchemaBanner && schemaHealth ? (
            <div className="bg-neutral-50 border border-neutral-200 rounded-2xl px-4 py-3.5 animate-fadeIn">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <TriangleAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                  <div className="min-w-0">
                    <p className="font-black text-sm text-amber-900">
                      جداول Admin OS لسه مش مهيأة ({fmtNum(missingTables.length)} جدول ناقص)
                    </p>
                    <p className="text-xs font-bold text-amber-800 leading-relaxed mt-0.5">
                      {schemaHealth.instructionsAr}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-2.5">
                      <button type="button" onClick={() => void copySql()} className={btnAccent}>
                        {copiedSql === 'copied' ? (
                          <Check className="w-3.5 h-3.5" strokeWidth={2} />
                        ) : (
                          <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                        )}
                        {copiedSql === 'copied' ? 'اتنسخ كود SQL' : copiedSql === 'failed' ? 'النسخ فشل — حاول تاني' : 'نسخ كود SQL'}
                      </button>
                      <button
                        type="button"
                        onClick={onRecheckSchema}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-amber-900 text-xs font-black border border-neutral-200 hover:border-amber-400 transition-colors"
                      >
                        إعادة الفحص
                      </button>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSchemaDismissed(true)}
                  aria-label="إخفاء تنبيه تهيئة الجداول"
                  className="shrink-0 text-amber-700"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          ) : null}

          {children}
        </main>
      </div>
    </div>
  );
};
