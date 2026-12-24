// Admin OS — M4 orders inbox (Worker 2, 2026-12-13).
// Presentation + local filter/search state only. Approve/reject/notes/
// resend/receipt resolution are OwnerAdminPage handlers passed as props,
// so the approve -> tenant_stores flow is byte-equivalent to before.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Check,
  Cloud,
  CloudOff,
  ExternalLink,
  KeyRound,
  Mail,
  MailCheck,
  MailWarning,
  MessageCircle,
  NotebookPen,
  ReceiptText,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AdminOrder, AdminOrderStatus } from '../../lib/admin/adminTypes';
import {
  EmptyState,
  Pill,
  STATUS_META,
  btnAccent,
  btnGhost,
  cardPrimary,
  fmtEgp,
  fmtNum,
  fmtOrderDate,
  inputCls,
  paymentLabel,
  planLabel,
  waLink,
} from './adminUi';
import { CustomQuotesModule } from './CustomQuotesModule';
import { safeImageUrl, safeMailtoHref } from '../../utils/safe-url';
import { PlanUpgradesModule } from './PlanUpgradesModule';

export interface OrdersModuleProps {
  orders: AdminOrder[];
  /** Search preset from ⌘K jump; applied when it changes. */
  presetQuery?: string;
  /** M3 deep link (#/secret-admin?tab=orders&order=SK-XXXXXX): clear
   *  filters to «الكل», scroll to the order, ring-highlight it and
   *  auto-open its receipt once the order is loaded. */
  highlightOrderCode?: string;
  /** Receipt thumbnail URL by order code (signed URL when available). */
  receiptThumbByCode: Record<string, string | undefined>;
  /** Resolve a fresh receipt URL for the lightbox (signed, 1h). */
  onResolveReceipt: (order: AdminOrder) => Promise<string | null>;
  onApprove: (order: AdminOrder) => Promise<void> | void;
  onReject: (order: AdminOrder, reason: string) => Promise<void> | void;
  onSaveNotes: (order: AdminOrder, notes: string) => Promise<void> | void;
  onResendEmail: (order: AdminOrder) => Promise<void> | void;
  onDelete: (order: AdminOrder) => void;
  /** Archive (E2E cleanup / hide from customer lists, rows kept). */
  onArchive: (order: AdminOrder) => Promise<void> | void;
  /** M5 cloud indicator: where orders came from + manual refresh. */
  cloudStatus: {
    source: 'cloud' | 'local' | 'cloud+local' | 'empty';
    errorAr?: string;
    lastRefreshAt: string | null;
    refreshing: boolean;
    onRefresh: () => void;
    /** Server pagination (GET /api/admin/orders nextOffset). */
    hasMore?: boolean;
    loadingMore?: boolean;
    onLoadMore?: () => void;
  };
  onOpenStore: (slug: string) => void;
  onOpenPortal: (slug: string) => void;
}

type FilterId = 'all' | AdminOrderStatus;

const FILTERS: { id: FilterId; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'pending', label: 'بانتظار المراجعة' },
  { id: 'approved', label: 'مفعّل' },
  { id: 'rejected', label: 'مرفوض' },
  { id: 'archived', label: 'مؤرشف' },
];

export const OrdersModule: React.FC<OrdersModuleProps> = ({
  orders,
  presetQuery,
  highlightOrderCode,
  receiptThumbByCode,
  onResolveReceipt,
  onApprove,
  onReject,
  onSaveNotes,
  onResendEmail,
  onDelete,
  onArchive,
  cloudStatus,
  onOpenStore,
  onOpenPortal,
}) => {
  // M4 sub-tabs: store orders | custom-plan quote requests.
  const [subTab, setSubTab] = useState<'orders' | 'quotes' | 'upgrades'>('orders');
  const [filter, setFilter] = useState<FilterId>('all');
  const [query, setQuery] = useState('');
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [rejectingCode, setRejectingCode] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [notesOpenCode, setNotesOpenCode] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [receiptError, setReceiptError] = useState('');
  const [actionError, setActionError] = useState('');
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (presetQuery !== undefined && presetQuery !== '') {
      setQuery(presetQuery);
      setFilter('all');
    }
  }, [presetQuery]);

  // M3 deep link: land on the exact order. Filters clear to «الكل»
  // (a pending-only filter must never hide the linked order), then
  // scroll + auto-open receipt once per code — orders load async, so
  // this re-runs when they arrive but the ref stops repeat opens.
  const deepLinkHandledRef = useRef<string>('');
  const highlightCode = (highlightOrderCode ?? '').trim().toUpperCase();
  useEffect(() => {
    if (!highlightCode) return;
    setSubTab('orders');
    setFilter('all');
    setQuery('');
    if (deepLinkHandledRef.current === highlightCode) return;
    const order = orders.find((o) => o.orderCode.toUpperCase() === highlightCode);
    if (!order) return; // not loaded yet — effect re-runs with orders
    deepLinkHandledRef.current = highlightCode;
    const timer = window.setTimeout(() => {
      document
        .getElementById(`admin-order-${order.orderCode}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (order.receiptUrl || receiptThumbByCode[order.orderCode]) {
        void openReceipt(order);
      }
    }, 80);
    return () => window.clearTimeout(timer);
    // openReceipt/receiptThumbByCode are stable enough per render;
    // the handled-ref guarantees a single auto-open per code.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightCode, orders]);

  const counts = useMemo(() => {
    const c: Record<FilterId, number> = {
      all: orders.length,
      pending: 0,
      approved: 0,
      rejected: 0,
      archived: 0,
    };
    for (const o of orders) c[o.status] += 1;
    return c;
  }, [orders]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter !== 'all' && o.status !== filter) return false;
      if (!q) return true;
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        (o.customerPhone ?? '').includes(q) ||
        (o.customerEmail ?? '').toLowerCase().includes(q) ||
        (o.storeSlug ?? '').toLowerCase().includes(q) ||
        (o.storeName ?? '').toLowerCase().includes(q) ||
        (o.templateName ?? '').toLowerCase().includes(q)
      );
    });
  }, [orders, filter, query]);

  const runBusy = async (code: string, fn: () => Promise<void> | void) => {
    setBusyCode(code);
    setActionError('');
    try {
      await fn();
    } catch (err) {
      // Phase 1.5: never swallow — a thrown approve/reject used to
      // vanish silently and read as "the button does nothing".
      setActionError(
        err instanceof Error && err.message
          ? `إجراء الطلب ${code} فشل: ${err.message}`
          : `إجراء الطلب ${code} فشل — حاول تاني.`,
      );
    } finally {
      setBusyCode(null);
    }
  };

  const openReceipt = async (order: AdminOrder) => {
    setReceiptError('');
    const url = await onResolveReceipt(order).catch(() => null);
    if (url) {
      setZoomed(false);
      setLightboxUrl(url);
    } else {
      setReceiptError(`إيصال الطلب ${order.orderCode} ما اتفتحش — الرابط المؤقت فشل، اتأكد من النت وحاول تاني.`);
    }
  };

  return (
    <div className="space-y-4">
      {receiptError && (
        <p role="alert" className="rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs font-black text-rose-800">
          {receiptError}
        </p>
      )}
      {actionError && (
        <p role="alert" className="rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs font-black text-rose-800">
          {actionError}
        </p>
      )}
      {/* M4 sub-tabs */}
      <div className="flex items-center gap-1.5" role="tablist" aria-label="أقسام الطلبات">
        {(
          [
            { id: 'orders', label: 'طلبات المتاجر' },
            { id: 'upgrades', label: 'طلبات الترقية' },
            { id: 'quotes', label: 'طلبات الباقة المخصصة' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={subTab === tab.id}
            data-orders-subtab={tab.id}
            onClick={() => setSubTab(tab.id)}
            className={`rounded-xl border px-4 py-2.5 text-xs font-black whitespace-nowrap transition-colors ${
              subTab === tab.id
                ? 'border-[#141517] bg-[#C2410C] text-white shadow-[2px_2px_0_#141517]'
                : 'border-[#E6E3DC] bg-white text-[#5A5E68] hover:border-[#141517] hover:text-[#141517]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {subTab === 'quotes' ? (
        <CustomQuotesModule />
      ) : subTab === 'upgrades' ? (
        <PlanUpgradesModule />
      ) : (
        <>
      {/* M5 cloud indicator + local-data banner */}
      <div
        data-cloud-status={cloudStatus.source}
        className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-black ${
          cloudStatus.source === 'cloud'
            ? 'bg-neutral-50 border-neutral-200 text-emerald-800'
            : 'bg-neutral-50 border-neutral-300 text-amber-900'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          {cloudStatus.source === 'cloud' ? (
            <Cloud className="w-4 h-4" strokeWidth={1.75} />
          ) : (
            <CloudOff className="w-4 h-4" strokeWidth={1.75} />
          )}
          {cloudStatus.source === 'cloud'
            ? 'الطلبات من السحابة — بتتحدث تلقائياً (realtime + كل 15 ثانية)'
            : cloudStatus.source === 'cloud+local'
              ? 'في طلبات محلية على الجهاز ده مش في السحابة لسه — المعروض دمج من الاتنين'
              : cloudStatus.source === 'local'
                ? 'بيانات محلية بس — السحابة مش متاحة دلوقتي، الطلبات المعروضة من تخزين الجهاز'
                : 'لسه مفيش طلبات — السحابة متوصلة وبتنتظر أول طلب'}
          {cloudStatus.lastRefreshAt ? (
            <span className="opacity-70">آخر تحديث: {cloudStatus.lastRefreshAt}</span>
          ) : null}
          {cloudStatus.errorAr ? <span className="opacity-80">{cloudStatus.errorAr}</span> : null}
        </span>
        <button
          type="button"
          onClick={cloudStatus.onRefresh}
          disabled={cloudStatus.refreshing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-current disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${cloudStatus.refreshing ? 'animate-spin' : ''}`} strokeWidth={2} />
          تحديث الآن
        </button>
        {cloudStatus.hasMore && cloudStatus.onLoadMore ? (
          <button
            type="button"
            onClick={cloudStatus.onLoadMore}
            disabled={cloudStatus.loadingMore}
            className="inline-flex min-h-11 items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-current disabled:opacity-50"
          >
            {cloudStatus.loadingMore ? 'جاري التحميل…' : 'تحميل طلبات أقدم'}
          </button>
        ) : null}
      </div>

      {/* Filters + search */}
      <div className={`${cardPrimary} p-3 sm:p-4 flex flex-col md:flex-row md:items-center gap-3`}>
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={`px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap border transition-colors ${
                filter === f.id
                  ? 'bg-[#141517] text-white border-[#141517]'
                  : 'bg-white text-[#5A5E68] border-[#E6E3DC] hover:border-[#141517] hover:text-[#141517]'
              }`}
            >
              {f.label}
              <span className={`mr-1.5 ${filter === f.id ? 'text-[#F97316]' : 'text-[#5A5E68]'}`}>
                {fmtNum(counts[f.id])}
              </span>
            </button>
          ))}
        </div>
        <div className="relative flex-1 md:max-w-sm md:mr-auto">
          <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-[#5A5E68] pointer-events-none" strokeWidth={1.75} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث برقم الطلب، الاسم، الموبايل، الإيميل، رابط المتجر…"
            className={`${inputCls} pr-9`}
            aria-label="بحث في الطلبات"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag className="w-5 h-5" strokeWidth={1.75} />}
          title={orders.length === 0 ? 'لسه مفيش طلبات' : 'مفيش طلبات مطابقة'}
          hint={
            orders.length === 0
              ? 'أول ما عميل يطلب موقع ويرفع إيصال التحويل، الطلب هيظهر هنا للمراجعة والتفعيل.'
              : 'جرّب تغيّر الفلتر أو كلمة البحث.'
          }
          action={
            orders.length > 0 ? (
              <button
                type="button"
                className={btnGhost}
                onClick={() => {
                  setQuery('');
                  setFilter('all');
                }}
              >
                مسح البحث والفلاتر
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3.5">
          {filtered.map((order) => {
            const status = STATUS_META[order.status];
            const thumb = receiptThumbByCode[order.orderCode];
            const wa = waLink(
              order.customerPhone,
              `أهلاً ${order.customerName}، بخصوص طلب موقع ${order.storeName ?? ''} (${order.orderCode})`,
            );
            const busy = busyCode === order.orderCode;
            const notesValue = notesDraft[order.orderCode] ?? order.adminNotes ?? '';
            const isHighlighted =
              highlightCode !== '' && order.orderCode.toUpperCase() === highlightCode;
            return (
              <article
                key={order.orderCode}
                id={`admin-order-${order.orderCode}`}
                data-admin-order={order.orderCode}
                className={`${cardPrimary} p-4 sm:p-5 space-y-4 scroll-mt-24 ${
                  isHighlighted ? 'ring-2 ring-[#F97316]' : ''
                }`}
              >
                {/* Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E3DC] pb-3">
                  <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                    <span className="font-black text-[13px] px-2.5 py-1 rounded-lg bg-orange-50 text-[#C2410C] border border-orange-200" dir="ltr">
                      {order.orderCode}
                    </span>
                    <h3 className="font-black text-base text-[#141517] truncate">
                      {order.storeName || order.customerName}
                    </h3>
                    {order.storeSlug ? (
                      <span className="text-[11px] font-bold text-[#5A5E68] break-all" dir="ltr">
                        /store/{order.storeSlug}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Pill tone={status.tone}>{status.label}</Pill>
                    <span className="text-[11px] font-bold text-[#5A5E68]">{fmtOrderDate(order.createdAt)}</span>
                  </div>
                </div>

                {/* Body grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
                  <div className="min-w-0">
                    <p className="text-[11px] font-black text-[#5A5E68] mb-1">العميل</p>
                    <p className="font-black text-[#141517] truncate">{order.customerName || '—'}</p>
                    {wa ? (
                      <a
                        href={wa}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 mt-1 text-xs font-black text-[#C2410C] hover:underline"
                      >
                        <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span className="" dir="ltr">{order.customerPhone}</span>
                      </a>
                    ) : order.customerPhone ? (
                      <p className="mt-1 text-xs font-bold text-[#5A5E68] " dir="ltr">{order.customerPhone}</p>
                    ) : null}
                    {order.customerEmail ? (
                      <a
                        href={safeMailtoHref(order.customerEmail) || undefined}
                        className="flex items-center gap-1.5 mt-1 text-xs font-bold text-[#5A5E68] hover:text-[#141517] hover:underline min-w-0"
                      >
                        <Mail className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        <span className="truncate" dir="ltr">{order.customerEmail}</span>
                      </a>
                    ) : null}
                    {order.governorate ? (
                      <p className="mt-1 text-[11px] font-bold text-[#5A5E68]">{order.governorate}</p>
                    ) : null}
                  </div>

                  <div className="min-w-0">
                    <p className="text-[11px] font-black text-[#5A5E68] mb-1">الباقة والقالب</p>
                    <p className="font-black text-[#141517]">{planLabel(order.planId, order.planName)}</p>
                    <p className="mt-1 text-xs font-black text-[#C2410C]" dir="ltr">
                      {order.templateName || order.templateSlug || '—'}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[11px] font-black text-[#5A5E68] mb-1">الدفع</p>
                    <p className="font-black text-base text-[#141517]">{fmtEgp(order.amountEgp)}</p>
                    <p className="mt-0.5 text-xs font-bold text-[#5A5E68]">
                      {paymentLabel(order.paymentMethod)}
                      {order.discountPct ? ` · خصم ${fmtNum(order.discountPct)}٪` : ''}
                    </p>
                    {order.transactionRef ? (
                      <p className="mt-0.5 text-[11px] font-bold text-[#5A5E68] break-all" dir="ltr">
                        Ref: {order.transactionRef}
                      </p>
                    ) : null}
                    <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                      {order.emailNotified ? (
                        <Pill tone="emerald">
                          <MailCheck className="w-3 h-3" strokeWidth={1.75} />
                          إشعار الإيميل اتبعت
                        </Pill>
                      ) : (
                        <Pill tone="amber">
                          <MailWarning className="w-3 h-3" strokeWidth={1.75} />
                          إشعار الإيميل غير مؤكد
                        </Pill>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runBusy(order.orderCode, () => onResendEmail(order))}
                        className="text-[11px] font-black text-[#C2410C] hover:underline disabled:opacity-50"
                      >
                        إعادة إرسال
                      </button>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[11px] font-black text-[#5A5E68] mb-1">إيصال التحويل</p>
                    {thumb ? (
                      <button
                        type="button"
                        onClick={() => void openReceipt(order)}
                        className="flex items-center gap-2.5 p-1.5 rounded-xl border border-[#E6E3DC] hover:border-[#141517] bg-white transition-colors text-right"
                        aria-label={`عرض إيصال طلب ${order.orderCode}`}
                      >
                        <img loading="lazy" decoding="async" src={safeImageUrl(thumb) || undefined} alt="" className="w-11 h-11 rounded-lg object-cover border border-[#E6E3DC]" />
                        <span>
                          <span className="block text-xs font-black text-[#141517]">عرض الإيصال</span>
                          <span className="block text-[11px] font-bold text-[#5A5E68]">اضغط للتكبير والتحقق</span>
                        </span>
                      </button>
                    ) : order.receiptUrl ? (
                      <button
                        type="button"
                        onClick={() => void openReceipt(order)}
                        className={`${btnGhost} !py-2`}
                      >
                        <ReceiptText className="w-4 h-4" strokeWidth={1.75} />
                        عرض الإيصال
                      </button>
                    ) : (
                      <Pill tone="rose">مفيش إيصال مرفوع</Pill>
                    )}
                  </div>
                </div>

                {order.adminNotes && notesOpenCode !== order.orderCode ? (
                  <p className="text-xs font-bold text-[#5A5E68] bg-[#FAF9F6] border border-[#E6E3DC] rounded-xl px-3 py-2 leading-relaxed break-words">
                    <span className="font-black text-[#141517]">ملاحظات: </span>
                    {order.adminNotes}
                  </p>
                ) : null}

                {/* Reject reason inline prompt */}
                {rejectingCode === order.orderCode ? (
                  <div className="bg-neutral-50 border border-neutral-200 rounded-2xl p-3.5 space-y-2.5">
                    <label className="block text-xs font-black text-rose-900" htmlFor={`reject-${order.orderCode}`}>
                      سبب الرفض (هيتسجل في ملاحظات الطلب)
                    </label>
                    <textarea
                      id={`reject-${order.orderCode}`}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      rows={2}
                      placeholder="مثال: الإيصال مش واضح / المبلغ مش مطابق للباقة…"
                      className={inputCls}
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runBusy(order.orderCode, async () => {
                            await onReject(order, rejectReason.trim());
                            setRejectingCode(null);
                            setRejectReason('');
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black border-[1.5px] border-[#141517] shadow-[2px_2px_0_#141517] disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" strokeWidth={2} />
                        تأكيد الرفض
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectingCode(null);
                          setRejectReason('');
                        }}
                        className={btnGhost}
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                ) : null}

                {/* Notes editor */}
                {notesOpenCode === order.orderCode ? (
                  <div className="bg-[#FAF9F6] border border-[#E6E3DC] rounded-2xl p-3.5 space-y-2.5">
                    <label className="block text-xs font-black text-[#141517]" htmlFor={`notes-${order.orderCode}`}>
                      ملاحظات الأدمن على الطلب
                    </label>
                    <textarea
                      id={`notes-${order.orderCode}`}
                      value={notesValue}
                      onChange={(e) =>
                        setNotesDraft((prev) => ({ ...prev, [order.orderCode]: e.target.value }))
                      }
                      rows={2}
                      placeholder="اكتب ملاحظة داخلية…"
                      className={inputCls}
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runBusy(order.orderCode, async () => {
                            await onSaveNotes(order, notesValue.trim());
                            setNotesOpenCode(null);
                          })
                        }
                        className={btnAccent}
                      >
                        <Check className="w-3.5 h-3.5" strokeWidth={2} />
                        حفظ الملاحظات
                      </button>
                      <button type="button" onClick={() => setNotesOpenCode(null)} className={btnGhost}>
                        إلغاء
                      </button>
                    </div>
                  </div>
                ) : null}

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-[#E6E3DC]">
                  <div className="flex flex-wrap items-center gap-2 pt-2.5">
                    {order.status === 'pending' ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void runBusy(order.orderCode, () => onApprove(order))}
                          className={`${btnAccent} !px-5 !py-2.5`}
                        >
                          <Check className="w-4 h-4" strokeWidth={2.25} />
                          الموافقة وتفعيل المتجر فوراً
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setRejectingCode(order.orderCode);
                            setRejectReason('');
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-neutral-50 text-rose-700 text-xs font-black border border-neutral-200 transition-colors disabled:opacity-50"
                        >
                          <X className="w-4 h-4" strokeWidth={1.75} />
                          رفض الطلب
                        </button>
                      </>
                    ) : null}
                    {order.status === 'approved' && order.storeSlug ? (
                      <>
                        <button type="button" onClick={() => onOpenStore(order.storeSlug!)} className={`${btnAccent} !py-2.5`}>
                          <ExternalLink className="w-4 h-4" strokeWidth={1.75} />
                          فتح المتجر
                        </button>
                        <button type="button" onClick={() => onOpenPortal(order.storeSlug!)} className={`${btnGhost} !py-2.5`}>
                          <KeyRound className="w-4 h-4" strokeWidth={1.75} />
                          لوحة تحكم التاجر
                        </button>
                      </>
                    ) : null}
                    {order.status !== 'approved' && order.storeSlug ? (
                      <button type="button" onClick={() => onOpenStore(order.storeSlug!)} className={`${btnGhost} !py-2.5`}>
                        <ExternalLink className="w-4 h-4" strokeWidth={1.75} />
                        فتح المتجر
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() =>
                        setNotesOpenCode(notesOpenCode === order.orderCode ? null : order.orderCode)
                      }
                      className={`${btnGhost} !py-2.5`}
                    >
                      <NotebookPen className="w-4 h-4" strokeWidth={1.75} />
                      ملاحظات
                    </button>
                  </div>
                  {order.status !== 'archived' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runBusy(order.orderCode, () => onArchive(order))}
                      aria-label={`أرشفة طلب ${order.orderCode}`}
                      title="أرشفة الطلب والمتجر (يختفي من قوائم العميل)"
                      className="mt-2.5 w-9 h-9 rounded-xl flex items-center justify-center text-[#5A5E68] hover:bg-[#FAF9F6] border border-transparent hover:border-[#E6E3DC] transition-colors disabled:opacity-50"
                    >
                      <Archive className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onDelete(order)}
                    aria-label={`حذف طلب ${order.orderCode}`}
                    title="حذف الطلب نهائياً"
                    className="mt-2.5 w-9 h-9 rounded-xl flex items-center justify-center text-rose-600 hover:bg-neutral-50 border border-transparent hover:border-neutral-200 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Receipt lightbox with zoom */}
      {lightboxUrl ? (
        <div
          className="fixed inset-0 z-[90] bg-[#141517]/85 backdrop-blur-sm p-4 flex justify-center overflow-y-auto overscroll-contain animate-fadeIn"
          role="dialog"
          aria-modal="true"
          aria-label="إيصال التحويل"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="max-w-xl w-full m-auto bg-white border-[1.5px] border-[#141517] rounded-2xl shadow-[4px_4px_0_#141517] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-black text-[#141517]">إيصال التحويل</h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoomed((z) => !z)}
                  aria-label={zoomed ? 'تصغير الإيصال' : 'تكبير الإيصال'}
                  className="w-9 h-9 rounded-xl border border-[#E6E3DC] bg-white flex items-center justify-center text-[#141517] hover:border-[#141517]"
                >
                  {zoomed ? <ZoomOut className="w-4 h-4" strokeWidth={1.75} /> : <ZoomIn className="w-4 h-4" strokeWidth={1.75} />}
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxUrl(null)}
                  aria-label="إغلاق الإيصال"
                  className="w-9 h-9 rounded-xl border border-[#E6E3DC] bg-white flex items-center justify-center text-[#141517] hover:border-[#141517]"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>
            <div className="rounded-xl overflow-auto max-h-[70vh] bg-[#FAF9F6] border border-[#E6E3DC] flex items-start justify-center">
              <img loading="lazy" decoding="async"
                src={lightboxUrl}
                alt="إيصال التحويل"
                onClick={() => setZoomed((z) => !z)}
                className={`rounded-lg transition-transform duration-200 cursor-zoom-in ${
                  zoomed ? 'scale-[1.8] origin-top cursor-zoom-out' : 'max-h-[68vh] w-auto object-contain'
                }`}
              />
            </div>
            <p className="text-[11px] font-bold text-[#5A5E68] text-center">
              اضغط على الصورة أو زر التكبير للتحقق من المبلغ ورقم العملية
            </p>
          </div>
        </div>
      ) : null}
        </>
      )}
    </div>
  );
};
