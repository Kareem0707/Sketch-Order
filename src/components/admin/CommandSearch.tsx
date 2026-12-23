// Admin OS — ⌘K global search overlay (Worker 2, M1).
// Searches orders, customers derived from orders, tenant stores and
// templates; keyboard navigable (↑/↓/Enter/Esc); selecting a result
// jumps to the owning section (orders/customers/templates land in the
// orders inbox pre-filtered, stores land in المتاجر والدومينات).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EmptySearchState } from '../common/EmptySearchState';
import { useOverlayHistory } from '../../hooks/useOverlayHistory';
import { LayoutTemplate, Search, ShoppingBag, Store, UserRound } from 'lucide-react';
import type { AdminCustomer, AdminOrder } from '../../lib/admin/adminTypes';
import { fmtEgp, STATUS_META, type AdminSectionId } from './adminUi';

export interface CommandStoreItem {
  subdomain: string;
  brandName: string;
  ownerName: string;
}

export interface CommandTemplateItem {
  id: string;
  /** English one-word display name (template names stay English). */
  displayName: string;
}

interface CommandSearchProps {
  open: boolean;
  onClose: () => void;
  orders: AdminOrder[];
  customers: AdminCustomer[];
  stores: CommandStoreItem[];
  templates: CommandTemplateItem[];
  onJump: (section: AdminSectionId, query?: string) => void;
}

interface ResultItem {
  key: string;
  group: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  section: AdminSectionId;
  query?: string;
}

const GROUP_LIMIT = 6;

export const CommandSearch: React.FC<CommandSearchProps> = ({
  open,
  onClose,
  orders,
  customers,
  stores,
  templates,
  onJump,
}) => {
  useOverlayHistory(open, onClose);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      // Focus after paint so the overlay animation doesn't fight it.
      const id = window.setTimeout(() => inputRef.current?.focus(), 30);
      return () => window.clearTimeout(id);
    }
  }, [open]);

  const results = useMemo<ResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    const iconCls = 'w-4 h-4';
    const orderItems: ResultItem[] = orders
      .filter(
        (o) =>
          !q ||
          o.orderCode.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          (o.customerPhone ?? '').includes(q) ||
          (o.customerEmail ?? '').toLowerCase().includes(q) ||
          (o.storeSlug ?? '').toLowerCase().includes(q) ||
          (o.storeName ?? '').toLowerCase().includes(q),
      )
      .slice(0, GROUP_LIMIT)
      .map((o) => ({
        key: `order:${o.orderCode}`,
        group: 'الطلبات',
        title: `${o.orderCode} — ${o.storeName || o.customerName}`,
        subtitle: `${o.customerName} · ${STATUS_META[o.status].label} · ${fmtEgp(o.amountEgp)}`,
        icon: <ShoppingBag className={iconCls} strokeWidth={1.75} />,
        section: 'orders' as AdminSectionId,
        query: o.orderCode,
      }));
    const customerItems: ResultItem[] = customers
      .filter(
        (c) =>
          !q ||
          c.fullName.toLowerCase().includes(q) ||
          (c.email ?? '').toLowerCase().includes(q) ||
          (c.phoneWhatsapp ?? '').includes(q),
      )
      .slice(0, GROUP_LIMIT)
      .map((c) => ({
        key: `customer:${c.email ?? c.phoneWhatsapp ?? c.fullName}`,
        group: 'العملاء',
        title: c.fullName || c.email || 'عميل',
        subtitle: `${c.email ?? c.phoneWhatsapp ?? ''} · ${c.ordersCount} طلب · ${fmtEgp(c.totalSpentEgp)}`,
        icon: <UserRound className={iconCls} strokeWidth={1.75} />,
        section: 'orders' as AdminSectionId,
        query: c.email ?? c.phoneWhatsapp ?? c.fullName,
      }));
    const storeItems: ResultItem[] = stores
      .filter(
        (s) =>
          !q ||
          s.subdomain.toLowerCase().includes(q) ||
          s.brandName.toLowerCase().includes(q) ||
          s.ownerName.toLowerCase().includes(q),
      )
      .slice(0, GROUP_LIMIT)
      .map((s) => ({
        key: `store:${s.subdomain}`,
        group: 'المتاجر',
        title: s.brandName,
        subtitle: `${s.subdomain} · ${s.ownerName}`,
        icon: <Store className={iconCls} strokeWidth={1.75} />,
        section: 'stores' as AdminSectionId,
        query: s.subdomain,
      }));
    const templateItems: ResultItem[] = templates
      .filter((t) => !q || t.displayName.toLowerCase().includes(q) || t.id.toLowerCase().includes(q))
      .slice(0, GROUP_LIMIT)
      .map((t) => ({
        key: `template:${t.id}`,
        group: 'القوالب',
        title: t.displayName,
        subtitle: t.id,
        icon: <LayoutTemplate className={iconCls} strokeWidth={1.75} />,
        section: 'orders' as AdminSectionId,
        query: t.displayName,
      }));
    return [...orderItems, ...customerItems, ...storeItems, ...templateItems];
  }, [query, orders, customers, stores, templates]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-idx="${activeIdx}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx]);

  if (!open) return null;

  const pick = (item: ResultItem) => {
    onJump(item.section, item.query);
    onClose();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(i + 1, Math.max(results.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = results[activeIdx];
      if (item) pick(item);
    }
  };

  let lastGroup = '';

  return (
    <div className="fixed inset-0 z-[80]" dir="rtl" role="dialog" aria-modal="true" aria-label="البحث العام">
      <button
        type="button"
        aria-label="إغلاق البحث"
        onClick={onClose}
        className="absolute inset-0 bg-[#141517]/45 backdrop-blur-[2px] cursor-default"
      />
      <div className="relative mx-auto mt-[8vh] w-[calc(100%-2rem)] max-w-xl bg-white border-[1.5px] border-[#141517] rounded-2xl shadow-[4px_4px_0_#141517] overflow-hidden animate-fadeIn">
        <div className="flex items-center gap-2.5 px-4 border-b border-[#E6E3DC]">
          <Search className="w-4.5 h-4.5 text-[#5A5E68] shrink-0" strokeWidth={1.75} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="ابحث برقم طلب، اسم عميل، موبايل، إيميل، متجر، قالب…"
            className="flex-1 py-3.5 text-sm font-bold text-[#141517] outline-none placeholder:text-[#5A5E68]/70 placeholder:font-normal bg-transparent min-w-0"
          />
          <kbd className="text-[11px] font-black text-[#5A5E68] bg-[#FAF9F6] border border-[#E6E3DC] rounded-md px-1.5 py-0.5 shrink-0">
            ESC
          </kbd>
        </div>
        <div ref={listRef} className="max-h-[55vh] overflow-y-auto p-2">
          {results.length === 0 ? (
            <EmptySearchState query={query} title="مفيش نتائج مطابقة" hint="جرّب رقم طلب أو اسم عميل أو موبايل أو إيميل." clearLabel="مسح البحث" onClear={() => setQuery('')} />
          ) : (
            results.map((item, idx) => {
              const showGroup = item.group !== lastGroup;
              lastGroup = item.group;
              return (
                <React.Fragment key={item.key}>
                  {showGroup ? (
                    <p className="px-2.5 pt-2.5 pb-1 text-[11px] font-black text-[#5A5E68]">{item.group}</p>
                  ) : null}
                  <button
                    type="button"
                    data-idx={idx}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => pick(item)}
                    className={`w-full flex items-center gap-3 px-2.5 py-2.5 rounded-xl text-right transition-colors ${
                      idx === activeIdx ? 'bg-orange-50' : 'bg-transparent'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
                        idx === activeIdx
                          ? 'bg-white border-orange-200 text-[#C2410C]'
                          : 'bg-[#FAF9F6] border-[#E6E3DC] text-[#5A5E68]'
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-black text-sm text-[#141517] truncate">{item.title}</span>
                      <span className="block text-[11px] font-bold text-[#5A5E68] truncate">{item.subtitle}</span>
                    </span>
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>
        <div className="px-4 py-2 border-t border-[#E6E3DC] bg-[#FAF9F6] text-[11px] font-bold text-[#5A5E68] flex items-center gap-3">
          <span>↑↓ للتنقل</span>
          <span>Enter للفتح</span>
          <span>Esc للإغلاق</span>
        </div>
      </div>
    </div>
  );
};
