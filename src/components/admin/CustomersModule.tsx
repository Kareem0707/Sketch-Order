// Admin OS — M7 CRM (Worker 2, 2026-12-13).
// Auto-synced customer registry (derived from orders, deduped by
// email/phone, merged with admin_customers + local mirror), manual
// add/edit, الكل/نشط/VIP/موقوف filters, الأكثر إنفاقاً/الأحدث sorts,
// search, 360 drawer (contact, WhatsApp 1-click, copy number, city,
// status, tags, spent/orders/active stores with live links,
// chronological order+payment history, internal notes), CSV export
// (UTF-8 BOM). Every save audits CUSTOMER_UPDATED / CUSTOMER_CREATED.
import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Crown,
  Download,
  ExternalLink,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  StickyNote,
  Tag,
  UserRound,
  X,
} from 'lucide-react';
import type { TenantStoreAccount } from '../../types';
import { cairoDateKey } from '../../lib/cairoTime'; // TZ-4: Cairo date, not UTC
import { buildCustomersCsv } from '../../lib/admin/adminData';
import { logAdminAction } from '../../lib/admin/auditLog';
import {
  CUSTOMER_FILTERS,
  CUSTOMER_SORTS,
  customerIdentity,
  filterCustomers,
  loadCustomers,
  ordersForCustomer,
  saveCustomer,
  type CustomerFilter,
  type CustomerSort,
} from '../../lib/admin/customers';
import type {
  AdminCustomer,
  AdminCustomerStatus,
  AdminOrder,
} from '../../lib/admin/adminTypes';
import {
  EmptyState,
  Pill,
  STATUS_META,
  btnAccent,
  btnGhost,
  cardPrimary,
  cardSoft,
  fmtEgp,
  fmtNum,
  fmtOrderDate,
  iconBtn,
  inputCls,
  paymentLabel,
  planLabel,
  waLink,
  type PillTone,
} from './adminUi';
import { SketchSelect } from '../ui/SketchSelect';
import { getStoreUrl } from '../../config/siteUrl';

interface CustomersModuleProps {
  orders: AdminOrder[];
  tenantStores: Record<string, TenantStoreAccount>;
  onOpenStore: (subdomain: string) => void;
  onToast: (message: string, ok: boolean) => void;
}

const STATUS_META_CUSTOMER: Record<AdminCustomerStatus, { label: string; tone: PillTone }> = {
  active: { label: 'نشط', tone: 'emerald' },
  vip: { label: 'VIP', tone: 'accent' },
  suspended: { label: 'موقوف', tone: 'rose' },
};

const storeLiveUrl = (slug: string) => getStoreUrl(slug);

interface CustomerForm {
  fullName: string;
  email: string;
  phoneWhatsapp: string;
  city: string;
  status: AdminCustomerStatus;
  tags: string;
  notes: string;
}

const emptyForm: CustomerForm = {
  fullName: '',
  email: '',
  phoneWhatsapp: '',
  city: '',
  status: 'active',
  tags: '',
  notes: '',
};

export const CustomersModule: React.FC<CustomersModuleProps> = ({
  orders,
  tenantStores,
  onOpenStore,
  onToast,
}) => {
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [sourceNote, setSourceNote] = useState<string | null>(null);
  const [filter, setFilter] = useState<CustomerFilter>('all');
  const [sort, setSort] = useState<CustomerSort>('top_spenders');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminCustomer | null>(null);
  const [form, setForm] = useState<CustomerForm>(emptyForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [tagDraft, setTagDraft] = useState('');

  // Auto-sync on mount and whenever the order set changes size: derive
  // from orders, merge with stored, write back (cloud + local).
  const ordersKey = `${orders.length}:${orders[0]?.orderCode ?? ''}`;
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void loadCustomers(orders).then((result) => {
      if (cancelled) return;
      setCustomers(result.customers);
      setSourceNote(result.errorAr ?? null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordersKey]);

  const visible = useMemo(
    () => filterCustomers(customers, filter, sort, query),
    [customers, filter, sort, query],
  );
  const selected = customers.find((c) => customerIdentity(c) === selectedId) ?? null;
  const selectedOrders = selected ? ordersForCustomer(selected, orders) : [];

  useEffect(() => {
    setNotesDraft(selected?.notes ?? '');
    setTagDraft('');
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useMemo(
    () => ({
      all: customers.length,
      active: customers.filter((c) => c.status === 'active').length,
      vip: customers.filter((c) => c.status === 'vip').length,
      suspended: customers.filter((c) => c.status === 'suspended').length,
    }),
    [customers],
  );

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      onToast('النسخ فشل — انسخ الرقم يدوياً.', false);
    }
  };

  const persist = async (customer: AdminCustomer, isNew: boolean, summaryAr: string) => {
    setSaving(true);
    const result = await saveCustomer(customer, customers);
    setCustomers((prev) => {
      const identity = customerIdentity(customer);
      return prev.some((c) => customerIdentity(c) === identity)
        ? prev.map((c) => (customerIdentity(c) === identity ? result.customer : c))
        : [result.customer, ...prev];
    });
    void logAdminAction(
      isNew ? 'CUSTOMER_CREATED' : 'CUSTOMER_UPDATED',
      'customer',
      summaryAr,
      {
        email: result.customer.email,
        phone: result.customer.phoneWhatsapp,
        status: result.customer.status,
        cloud: result.cloud,
      },
      result.customer.id ?? undefined,
    );
    setSaving(false);
    onToast(
      result.cloud
        ? 'اتحفظ العميل واتزامن مع السحابة.'
        : (result.errorAr ?? 'اتحفظ العميل محلياً.'),
      result.cloud,
    );
    return result.customer;
  };

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (customer: AdminCustomer) => {
    setEditing(customer);
    setForm({
      fullName: customer.fullName,
      email: customer.email ?? '',
      phoneWhatsapp: customer.phoneWhatsapp ?? '',
      city: customer.city ?? '',
      status: customer.status,
      tags: customer.tags.join('، '),
      notes: customer.notes ?? '',
    });
    setFormError('');
    setFormOpen(true);
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const fullName = form.fullName.trim();
    const email = form.email.trim().toLowerCase() || null;
    const phone = form.phoneWhatsapp.trim() || null;
    if (!fullName) return setFormError('اسم العميل مطلوب.');
    if (!email && !phone) return setFormError('لازم إيميل أو رقم واتساب على الأقل عشان العميل ما يتكررش.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return setFormError('الإيميل مش صالح.');
    }
    // Dedupe: adding a person who already exists edits that record.
    const duplicate = !editing
      ? customers.find(
          (c) =>
            (email && c.email?.toLowerCase() === email) ||
            (phone &&
              c.phoneWhatsapp &&
              c.phoneWhatsapp.replace(/\D/g, '').endsWith(phone.replace(/\D/g, '').slice(-10))),
        )
      : undefined;
    const base = editing ?? duplicate;
    const customer: AdminCustomer = {
      id: base?.id ?? null,
      fullName,
      email: email ?? base?.email ?? null,
      phoneWhatsapp: phone ?? base?.phoneWhatsapp ?? null,
      city: form.city.trim() || null,
      status: form.status,
      totalSpentEgp: base?.totalSpentEgp ?? 0,
      ordersCount: base?.ordersCount ?? 0,
      approvedOrdersCount: base?.approvedOrdersCount ?? 0,
      storesSlugs: base?.storesSlugs ?? [],
      tags: form.tags.split(/[,،]/).map((t) => t.trim()).filter(Boolean),
      notes: form.notes.trim() || null,
      firstOrderAt: base?.firstOrderAt ?? null,
      lastOrderAt: base?.lastOrderAt ?? null,
    };
    const saved = await persist(
      customer,
      !base,
      base
        ? `تعديل بيانات العميل ${fullName}${duplicate ? ' (اتدمج مع سجل موجود بدل التكرار)' : ''}`
        : `إضافة عميل يدوياً: ${fullName}`,
    );
    setFormOpen(false);
    setSelectedId(customerIdentity(saved));
  };

  const exportCsv = () => {
    const csv = buildCustomersCsv(visible);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sketch-order-customers-${cairoDateKey()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onToast(`اتصدّر ${fmtNum(visible.length)} عميل CSV (UTF-8).`, true);
  };

  const activeStoresFor = (customer: AdminCustomer) => {
    const slugs = new Set(customer.storesSlugs);
    for (const store of Object.values(tenantStores)) {
      const emailMatch =
        customer.email && store.ownerEmail?.toLowerCase() === customer.email.toLowerCase();
      const phoneMatch =
        customer.phoneWhatsapp &&
        store.ownerPhone.replace(/\D/g, '').endsWith(
          customer.phoneWhatsapp.replace(/\D/g, '').slice(-10),
        );
      if (emailMatch || phoneMatch) slugs.add(store.subdomain);
    }
    return [...slugs].map((slug) => ({ slug, store: tenantStores[slug] }));
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className={`${cardPrimary} p-3 sm:p-4 space-y-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-black text-[#141517]">
            {fmtNum(customers.length)} عميل
            <span className="text-[#5A5E68] font-bold text-xs mr-2">
              بيتجمعوا أوتوماتيك من الطلبات وبيتزامنوا مع السحابة
            </span>
          </p>
          <div className="flex items-center gap-2 mr-auto">
            <button type="button" onClick={exportCsv} className={btnGhost}>
              <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
              تصدير CSV
            </button>
            <button type="button" onClick={openAdd} className={btnAccent}>
              <Plus className="w-3.5 h-3.5" strokeWidth={2} />
              إضافة عميل
            </button>
          </div>
        </div>
        <div className="flex flex-col md:flex-row md:items-center gap-2">
          <div className="relative flex-1 md:max-w-sm">
            <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-[#5A5E68] pointer-events-none" strokeWidth={1.75} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث بالاسم، الإيميل، الرقم، المدينة، المتجر، أو وسم…"
              className={`${inputCls} pr-9`}
              aria-label="بحث العملاء"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="فلترة العملاء">
            {CUSTOMER_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-black border transition-colors ${
                  filter === f.id
                    ? 'bg-[#141517] text-white border-[#141517]'
                    : 'bg-white text-[#141517] border-[#E6E3DC] hover:border-[#141517]'
                }`}
              >
                {f.labelAr} ({fmtNum(counts[f.id])})
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 md:mr-auto" aria-label="ترتيب العملاء">
            {CUSTOMER_SORTS.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={sort === s.id}
                onClick={() => setSort(s.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-black border transition-colors ${
                  sort === s.id
                    ? 'bg-orange-50 text-[#C2410C] border-orange-200'
                    : 'bg-white text-[#5A5E68] border-[#E6E3DC] hover:border-[#141517]'
                }`}
              >
                {s.labelAr}
              </button>
            ))}
          </div>
        </div>
        {sourceNote ? (
          <p className="text-xs font-bold text-amber-800 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2 leading-relaxed">
            {sourceNote}
          </p>
        ) : null}
      </div>

      {/* List */}
      {loading ? (
        <div className={`${cardSoft} p-10 text-center text-sm font-black text-[#5A5E68]`}>
          بنجمع العملاء من الطلبات وبنزامن…
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<UserRound className="w-5 h-5" strokeWidth={1.75} />}
          title={customers.length === 0 ? 'لسه مفيش عملاء' : 'مفيش عملاء مطابقين'}
          hint={
            customers.length === 0
              ? 'أول ما ييجي طلب هيظهر العميل هنا أوتوماتيك، أو ضيف عميل يدوياً دلوقتي.'
              : 'جرّب فلتر أو كلمة بحث تانية.'
          }
          action={
            customers.length === 0 ? (
              <button type="button" onClick={openAdd} className={btnAccent}>
                <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                إضافة عميل
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className={`${cardSoft} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm min-w-[720px]">
              <thead>
                <tr className="border-b border-[#E6E3DC] bg-[#FAF9F6] text-[11px] font-black text-[#5A5E68]">
                  <th className="px-4 py-3">العميل</th>
                  <th className="px-4 py-3">التواصل</th>
                  <th className="px-4 py-3">المدينة</th>
                  <th className="px-4 py-3">الحالة</th>
                  <th className="px-4 py-3">إجمالي المدفوع</th>
                  <th className="px-4 py-3">الطلبات</th>
                  <th className="px-4 py-3">آخر طلب</th>
                  <th className="px-4 py-3" aria-label="إجراءات" />
                </tr>
              </thead>
              <tbody>
                {visible.map((customer) => {
                  const identity = customerIdentity(customer);
                  const wa = waLink(customer.phoneWhatsapp);
                  return (
                    <tr
                      key={identity}
                      onClick={() => setSelectedId(identity)}
                      className="border-b border-[#E6E3DC] last:border-0 hover:bg-[#FAF9F6] cursor-pointer"
                    >
                      <td className="px-4 py-3">
                        <p className="font-black text-[#141517] flex items-center gap-1.5">
                          {customer.fullName || 'بدون اسم'}
                          {customer.status === 'vip' ? (
                            <Crown className="w-3.5 h-3.5 text-[#C2410C]" strokeWidth={1.75} />
                          ) : null}
                        </p>
                        {customer.tags.length ? (
                          <p className="text-[11px] font-bold text-[#5A5E68] mt-0.5">
                            {customer.tags.join(' • ')}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-[#141517]" dir="ltr">
                          {customer.phoneWhatsapp ?? '—'}
                        </p>
                        <p className="text-[11px] font-bold text-[#5A5E68] break-all" dir="ltr">
                          {customer.email ?? ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-bold text-[#141517]">{customer.city ?? '—'}</td>
                      <td className="px-4 py-3">
                        <Pill tone={STATUS_META_CUSTOMER[customer.status].tone}>
                          {STATUS_META_CUSTOMER[customer.status].label}
                        </Pill>
                      </td>
                      <td className="px-4 py-3 font-black text-[#141517]">
                        {fmtEgp(customer.totalSpentEgp)}
                      </td>
                      <td className="px-4 py-3 font-bold text-[#141517]">
                        {fmtNum(customer.ordersCount)}
                        <span className="text-[#5A5E68] text-[11px]">
                          {' '}({fmtNum(customer.approvedOrdersCount)} معتمد)
                        </span>
                      </td>
                      <td className="px-4 py-3 font-bold text-[#5A5E68] text-xs">
                        {customer.lastOrderAt ? fmtOrderDate(customer.lastOrderAt) : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 justify-end">
                          {wa ? (
                            <a
                              href={wa}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              aria-label={`واتساب ${customer.fullName}`}
                              className={iconBtn}
                            >
                              <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                            </a>
                          ) : null}
                          <button
                            type="button"
                            aria-label={`تعديل ${customer.fullName}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              openEdit(customer);
                            }}
                            className={iconBtn}
                          >
                            <Pencil className="w-4 h-4" strokeWidth={1.75} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 360 drawer */}
      {selected ? (
        <div className="fixed inset-0 z-[70]">
          <button
            type="button"
            aria-label="إغلاق ملف العميل"
            onClick={() => setSelectedId(null)}
            className="absolute inset-0 bg-[#141517]/45 backdrop-blur-[2px] cursor-default"
          />
          <aside
            dir="rtl"
            className="absolute inset-y-0 left-0 w-[440px] max-w-[94vw] bg-white border-r-[1.5px] border-[#141517] shadow-[-3px_0_0_#141517] overflow-y-auto animate-fadeIn"
            aria-label={`ملف العميل ${selected.fullName}`}
          >
            <div className="sticky top-0 bg-white border-b border-[#E6E3DC] px-4 py-3.5 flex items-start gap-3 z-10">
              <span className="w-11 h-11 rounded-2xl bg-[#141517] text-white flex items-center justify-center font-black shrink-0">
                {(selected.fullName.trim()[0] ?? '؟').toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-black text-base text-[#141517] truncate">
                  {selected.fullName || 'بدون اسم'}
                </h2>
                <p className="text-xs font-bold text-[#5A5E68] break-all" dir="ltr">
                  {selected.email ?? ''}
                </p>
              </div>
              <Pill tone={STATUS_META_CUSTOMER[selected.status].tone}>
                {STATUS_META_CUSTOMER[selected.status].label}
              </Pill>
              <button type="button" aria-label="إغلاق" onClick={() => setSelectedId(null)} className={iconBtn}>
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="p-4 space-y-5">
              {/* Contact */}
              <section className="space-y-2">
                <h3 className="text-xs font-black text-[#5A5E68]">التواصل</h3>
                <div className="flex flex-wrap items-center gap-2">
                  {waLink(selected.phoneWhatsapp) ? (
                    <a
                      href={waLink(selected.phoneWhatsapp) ?? '#'}
                      target="_blank"
                      rel="noreferrer"
                      className={btnAccent}
                    >
                      <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                      واتساب بنقرة واحدة
                    </a>
                  ) : null}
                  {selected.phoneWhatsapp ? (
                    <button
                      type="button"
                      onClick={() => void copyText(selected.phoneWhatsapp ?? '', 'phone')}
                      className={btnGhost}
                    >
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                      {copied === 'phone' ? 'اتنسخ الرقم' : 'نسخ الرقم'}
                    </button>
                  ) : null}
                  <button type="button" onClick={() => openEdit(selected)} className={btnGhost}>
                    <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                    تعديل البيانات
                  </button>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <div className={`${cardSoft} p-3`}>
                    <dt className="text-[11px] font-black text-[#5A5E68]">رقم الواتساب</dt>
                    <dd className="font-black text-[#141517] mt-0.5" dir="ltr">
                      {selected.phoneWhatsapp ?? '—'}
                    </dd>
                  </div>
                  <div className={`${cardSoft} p-3`}>
                    <dt className="text-[11px] font-black text-[#5A5E68] flex items-center gap-1">
                      <MapPin className="w-3 h-3" strokeWidth={1.75} /> المدينة / المحافظة
                    </dt>
                    <dd className="font-black text-[#141517] mt-0.5">{selected.city ?? '—'}</dd>
                  </div>
                  <div className={`${cardSoft} p-3`}>
                    <dt className="text-[11px] font-black text-[#5A5E68]">إجمالي المدفوع (معتمد)</dt>
                    <dd className="font-black text-[#141517] mt-0.5">{fmtEgp(selected.totalSpentEgp)}</dd>
                  </div>
                  <div className={`${cardSoft} p-3`}>
                    <dt className="text-[11px] font-black text-[#5A5E68]">الطلبات</dt>
                    <dd className="font-black text-[#141517] mt-0.5">
                      {fmtNum(selected.ordersCount)} ({fmtNum(selected.approvedOrdersCount)} معتمد)
                    </dd>
                  </div>
                </dl>
                <div>
                  <label className="block text-xs font-black text-[#141517] mb-1.5" htmlFor="customer-status">
                    حالة العميل
                  </label>
                  <SketchSelect
                    id="customer-status"
                    value={selected.status}
                    disabled={saving}
                    onChange={(v) =>
                      void persist(
                        { ...selected, status: v as AdminCustomerStatus },
                        false,
                        `تغيير حالة العميل ${selected.fullName} إلى ${STATUS_META_CUSTOMER[v as AdminCustomerStatus].label}`,
                      )
                    }
                    className={inputCls}
                    theme="light"
                    options={[
                        { value: 'active', label: 'نشط' },
                        { value: 'vip', label: 'VIP' },
                        { value: 'suspended', label: 'موقوف' },
                      ]}
                  />
                </div>
              </section>

              {/* Tags */}
              <section className="space-y-2">
                <h3 className="text-xs font-black text-[#5A5E68] flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5" strokeWidth={1.75} /> الوسوم
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {selected.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FAF9F6] border border-[#E6E3DC] text-xs font-black text-[#141517]"
                    >
                      {tag}
                      <button
                        type="button"
                        aria-label={`حذف وسم ${tag}`}
                        disabled={saving}
                        onClick={() =>
                          void persist(
                            { ...selected, tags: selected.tags.filter((t) => t !== tag) },
                            false,
                            `حذف وسم «${tag}» من العميل ${selected.fullName}`,
                          )
                        }
                        className="text-[#5A5E68] hover:text-rose-700"
                      >
                        <X className="w-3 h-3" strokeWidth={2} />
                      </button>
                    </span>
                  ))}
                  {selected.tags.length === 0 ? (
                    <p className="text-xs font-bold text-[#5A5E68]">مفيش وسوم لسه.</p>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <input
                    value={tagDraft}
                    onChange={(e) => setTagDraft(e.target.value)}
                    placeholder="وسم جديد…"
                    className={inputCls}
                    aria-label="وسم جديد"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const tag = tagDraft.trim();
                        if (tag && !selected.tags.includes(tag)) {
                          void persist(
                            { ...selected, tags: [...selected.tags, tag] },
                            false,
                            `إضافة وسم «${tag}» للعميل ${selected.fullName}`,
                          );
                          setTagDraft('');
                        }
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={saving || !tagDraft.trim()}
                    onClick={() => {
                      const tag = tagDraft.trim();
                      if (tag && !selected.tags.includes(tag)) {
                        void persist(
                          { ...selected, tags: [...selected.tags, tag] },
                          false,
                          `إضافة وسم «${tag}» للعميل ${selected.fullName}`,
                        );
                        setTagDraft('');
                      }
                    }}
                    className={btnGhost}
                  >
                    إضافة
                  </button>
                </div>
              </section>

              {/* Stores */}
              <section className="space-y-2">
                <h3 className="text-xs font-black text-[#5A5E68]">المتاجر</h3>
                {activeStoresFor(selected).length === 0 ? (
                  <p className="text-xs font-bold text-[#5A5E68]">مفيش متاجر مرتبطة بالعميل ده لسه.</p>
                ) : (
                  <ul className="space-y-2">
                    {activeStoresFor(selected).map(({ slug, store }) => (
                      <li key={slug} className={`${cardSoft} p-3 flex items-center gap-2`}>
                        <div className="min-w-0 flex-1">
                          <p className="font-black text-sm text-[#141517] truncate">
                            {store?.brandName ?? slug}
                          </p>
                          <p className="text-[11px] font-bold text-[#5A5E68] break-all" dir="ltr">
                            {storeLiveUrl(slug)}
                          </p>
                        </div>
                        {store ? (
                          <Pill tone={store.status === 'active' ? 'emerald' : store.status === 'suspended' ? 'rose' : 'amber'}>
                            {store.status === 'active' ? 'مفعّل' : store.status === 'suspended' ? 'موقوف' : 'قيد التفعيل'}
                          </Pill>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void copyText(storeLiveUrl(slug), `store-${slug}`)}
                          aria-label={`نسخ رابط متجر ${slug}`}
                          className={iconBtn}
                        >
                          <Copy className="w-4 h-4" strokeWidth={1.75} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenStore(slug)}
                          aria-label={`فتح متجر ${slug}`}
                          className={iconBtn}
                        >
                          <ExternalLink className="w-4 h-4" strokeWidth={1.75} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Order + payment history */}
              <section className="space-y-2">
                <h3 className="text-xs font-black text-[#5A5E68]">سجل الطلبات والمدفوعات</h3>
                {selectedOrders.length === 0 ? (
                  <p className="text-xs font-bold text-[#5A5E68]">مفيش طلبات للعميل ده لسه.</p>
                ) : (
                  <ol className="relative border-r border-[#E6E3DC] mr-2 space-y-3">
                    {selectedOrders.map((order) => (
                      <li key={order.orderCode} className="pr-4 relative">
                        <span className="absolute -right-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-[#F97316] border-2 border-white" />
                        <div className={`${cardSoft} p-3 space-y-1`}>
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-black text-sm text-[#141517]" dir="ltr">
                              {order.orderCode}
                            </p>
                            <Pill tone={STATUS_META[order.status].tone}>
                              {STATUS_META[order.status].label}
                            </Pill>
                          </div>
                          <p className="text-xs font-bold text-[#5A5E68]">
                            {fmtOrderDate(order.createdAt)} • {planLabel(order.planId, order.planName)}
                            {order.templateName ? ` • ${order.templateName}` : ''}
                          </p>
                          <p className="text-sm font-black text-[#141517]">
                            {order.amountEgp !== null ? fmtEgp(order.amountEgp) : 'سعر مخصص'}
                            {order.originalAmountEgp !== null &&
                            order.amountEgp !== null &&
                            order.originalAmountEgp > order.amountEgp ? (
                              <span className="text-xs font-bold text-[#5A5E68] line-through mr-2">
                                {fmtEgp(order.originalAmountEgp)}
                              </span>
                            ) : null}
                            <span className="text-xs font-bold text-[#5A5E68] mr-2">
                              {paymentLabel(order.paymentMethod)}
                            </span>
                          </p>
                          {order.storeSlug ? (
                            <button
                              type="button"
                              onClick={() => onOpenStore(order.storeSlug ?? '')}
                              className="text-xs font-black text-[#C2410C] hover:underline"
                              dir="ltr"
                            >
                              {storeLiveUrl(order.storeSlug)}
                            </button>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              {/* Internal notes */}
              <section className="space-y-2">
                <h3 className="text-xs font-black text-[#5A5E68] flex items-center gap-1.5">
                  <StickyNote className="w-3.5 h-3.5" strokeWidth={1.75} /> ملاحظات داخلية
                </h3>
                <textarea
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  rows={4}
                  placeholder="ملاحظات خاصة بيك عن العميل ده — مش بتظهر للعميل…"
                  className={`${inputCls} resize-none`}
                  aria-label="ملاحظات داخلية"
                />
                <button
                  type="button"
                  disabled={saving || notesDraft === (selected.notes ?? '')}
                  onClick={() =>
                    void persist(
                      { ...selected, notes: notesDraft.trim() || null },
                      false,
                      `تحديث الملاحظات الداخلية للعميل ${selected.fullName}`,
                    )
                  }
                  className={btnAccent}
                >
                  حفظ الملاحظات
                </button>
              </section>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Add / edit modal */}
      {formOpen ? (
        <div className="fixed inset-0 z-[80] flex justify-center overflow-y-auto overscroll-contain p-4 bg-[#141517]/60 backdrop-blur-[2px] animate-fadeIn">
          <form
            onSubmit={(e) => void submitForm(e)}
            dir="rtl"
            className="max-w-md w-full m-auto bg-white rounded-2xl p-5 border-[1.5px] border-[#141517] shadow-[4px_4px_0_#141517] space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#E6E3DC] pb-3">
              <h2 className="font-black text-base text-[#141517]">
                {editing ? 'تعديل عميل' : 'إضافة عميل'}
              </h2>
              <button type="button" aria-label="إغلاق" onClick={() => setFormOpen(false)} className={iconBtn}>
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            {formError ? (
              <p className="text-xs font-black text-rose-700 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2">
                {formError}
              </p>
            ) : null}
            <div>
              <label className="block text-xs font-black mb-1.5" htmlFor="cust-name">الاسم</label>
              <input id="cust-name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className={inputCls} required />
            </div>
            <div>
              <label className="block text-xs font-black mb-1.5" htmlFor="cust-email">الإيميل</label>
              <input id="cust-email" type="email" dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-black mb-1.5" htmlFor="cust-phone">رقم الواتساب</label>
              <input id="cust-phone" dir="ltr" value={form.phoneWhatsapp} onChange={(e) => setForm({ ...form, phoneWhatsapp: e.target.value })} className={inputCls} placeholder="01xxxxxxxxx" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-black mb-1.5" htmlFor="cust-city">المدينة / المحافظة</label>
                <input id="cust-city" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-black mb-1.5" htmlFor="cust-status">الحالة</label>
                <SketchSelect
                  id="cust-status"
                  value={form.status}
                  onChange={(v) => setForm({ ...form, status: v as AdminCustomerStatus })}
                  className={inputCls}
                  theme="light"
                  options={[
                    { value: 'active', label: 'نشط' },
                    { value: 'vip', label: 'VIP' },
                    { value: 'suspended', label: 'موقوف' },
                  ]}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-black mb-1.5" htmlFor="cust-tags">الوسوم (افصل بفاصلة)</label>
              <input id="cust-tags" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} className={inputCls} placeholder="ملابس، عميل متكرر" />
            </div>
            <div>
              <label className="block text-xs font-black mb-1.5" htmlFor="cust-notes">ملاحظات داخلية</label>
              <textarea id="cust-notes" rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={`${inputCls} resize-none`} />
            </div>
            <div className="flex gap-2 justify-end pt-1">
              <button type="button" onClick={() => setFormOpen(false)} className={btnGhost}>
                إلغاء
              </button>
              <button type="submit" disabled={saving} className={btnAccent}>
                {saving ? 'بيتحفظ…' : editing ? 'حفظ التعديل' : 'إضافة العميل'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
};
