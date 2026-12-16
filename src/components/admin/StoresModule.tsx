// Admin OS — المتاجر والدومينات (Worker 2, M1 restyle).
// Existing tenant-store functionality (search, open live, merchant
// portal, suspend/activate, delete) restyled into the Admin OS shell.
// All handlers stay in OwnerAdminPage.
import React, { useState } from 'react';
import { ExternalLink, Globe, KeyRound, Power, Search, Store, Trash2 } from 'lucide-react';
import type { TenantStoreAccount } from '../../types';
import { formatDateArLatin } from '../../utils/format-numbers';
import { EmptyState, Pill, btnAccent, btnGhost, cardPrimary, fmtEgp, fmtNum, inputCls } from './adminUi';

interface StoresModuleProps {
  tenantStores: Record<string, TenantStoreAccount>;
  /** ⌘K jump preset (subdomain). */
  presetQuery?: string;
  onOpenStore: (subdomain: string) => void;
  onOpenPortal: (subdomain: string) => void;
  onToggleStatus: (subdomain: string) => void;
  onDelete: (subdomain: string) => void;
}

export const StoresModule: React.FC<StoresModuleProps> = ({
  tenantStores,
  presetQuery,
  onOpenStore,
  onOpenPortal,
  onToggleStatus,
  onDelete,
}) => {
  const [query, setQuery] = useState('');
  const [lastPreset, setLastPreset] = useState<string | undefined>(undefined);
  if (presetQuery !== undefined && presetQuery !== lastPreset) {
    setLastPreset(presetQuery);
    if (presetQuery) setQuery(presetQuery);
  }

  const entries = (Object.entries(tenantStores) as [string, TenantStoreAccount][]).filter(
    ([sub, st]) => {
      if (!query.trim()) return true;
      const q = query.trim().toLowerCase();
      return (
        sub.toLowerCase().includes(q) ||
        st.brandName.toLowerCase().includes(q) ||
        st.ownerName.toLowerCase().includes(q) ||
        (st.ownerEmail ?? '').toLowerCase().includes(q)
      );
    },
  );
  const total = Object.keys(tenantStores).length;

  return (
    <div className="space-y-4">
      <div className={`${cardPrimary} p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3`}>
        <p className="text-sm font-black text-[#141517]">
          {fmtNum(total)} متجر مسجل
          <span className="text-[#5A5E68] font-bold text-xs mr-2">
            تفعيل وإيقاف ومسح المتاجر وروابطها من هنا
          </span>
        </p>
        <div className="relative flex-1 sm:max-w-sm sm:mr-auto">
          <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-[#5A5E68] pointer-events-none" strokeWidth={1.75} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث باسم المتجر، الرابط، أو المالك…"
            className={`${inputCls} pr-9`}
            aria-label="بحث في المتاجر"
          />
        </div>
      </div>

      {total === 0 ? (
        <EmptyState
          icon={<Globe className="w-5 h-5" strokeWidth={1.75} />}
          title="لسه مفيش متاجر مفعّلة"
          hint="لما توافق على طلب من قسم الطلبات والتحويلات، المتجر هيتفعّل ويظهر هنا برابطه ولوحة تحكمه."
        />
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<Store className="w-5 h-5" strokeWidth={1.75} />}
          title="مفيش متاجر مطابقة للبحث"
          action={
            <button type="button" className={btnGhost} onClick={() => setQuery('')}>
              مسح البحث
            </button>
          }
        />
      ) : (
        <div className="space-y-3.5">
          {entries.map(([subdomain, store]) => {
            const isActive = store.status === 'active';
            return (
              <article key={subdomain} className={`${cardPrimary} p-4 sm:p-5 space-y-4`}>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E3DC] pb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-200 text-[#C2410C] flex items-center justify-center shrink-0">
                      <Store className="w-5 h-5" strokeWidth={1.75} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-black text-base text-[#141517]">{store.brandName}</h3>
                        <span className="text-[11px] font-bold text-[#C2410C] bg-orange-50 border border-orange-200 rounded-md px-2 py-0.5 break-all" dir="ltr">
                          /store/{subdomain}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-[#5A5E68] mt-0.5">
                        المالك: {store.ownerName} · <span className="" dir="ltr">{store.ownerPhone}</span>
                        {store.ownerEmail ? (
                          <>
                            {' '}· <span dir="ltr">{store.ownerEmail}</span>
                          </>
                        ) : null}
                      </p>
                    </div>
                  </div>
                  {isActive ? (
                    <Pill tone="emerald">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      مفعّل ويستقبل طلبات
                    </Pill>
                  ) : store.status === 'pending' ? (
                    <Pill tone="amber">
                      <Power className="w-3 h-3" strokeWidth={1.75} />
                      بانتظار موافقة الطلب
                    </Pill>
                  ) : (
                    <Pill tone="rose">
                      <Power className="w-3 h-3" strokeWidth={1.75} />
                      موقوف مؤقتاً
                    </Pill>
                  )}
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  {[
                    { label: 'القالب', value: store.templateId, ltr: true },
                    {
                      label: 'تاريخ التفعيل',
                      value: formatDateArLatin(store.createdAt, { day: 'numeric', month: 'numeric', year: 'numeric' }),
                      ltr: false,
                    },
                    { label: 'إجمالي مبيعات المتجر', value: fmtEgp(store.salesTotal || 0), ltr: false },
                    { label: 'طلبات المتجر', value: `${fmtNum(store.ordersCount || 0)} طلب`, ltr: false },
                  ].map((cell) => (
                    <div key={cell.label} className="bg-[#FAF9F6] border border-[#E6E3DC] rounded-xl px-3 py-2.5 min-w-0">
                      <p className="font-black text-[#5A5E68] text-[11px]">{cell.label}</p>
                      <p className="font-black text-[#141517] mt-0.5 truncate tabular-nums" dir={cell.ltr ? 'ltr' : undefined}>
                        {cell.value}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => onOpenStore(subdomain)} className={btnAccent}>
                      <ExternalLink className="w-4 h-4" strokeWidth={1.75} />
                      فتح المتجر الحي
                    </button>
                    <button type="button" onClick={() => onOpenPortal(subdomain)} className={btnGhost}>
                      <KeyRound className="w-4 h-4" strokeWidth={1.75} />
                      لوحة تحكم التاجر
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Pending stores activate only by approving their
                        order (payment check) — never from here. */}
                    {store.status !== 'pending' && (
                    <button
                      type="button"
                      onClick={() => onToggleStatus(subdomain)}
                      className={
                        isActive
                          ? 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-neutral-50 hover:bg-neutral-100 text-amber-700 text-xs font-black border border-neutral-200 transition-colors'
                          : 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-neutral-50 hover:bg-neutral-100 text-emerald-700 text-xs font-black border border-neutral-200 transition-colors'
                      }
                    >
                      <Power className="w-4 h-4" strokeWidth={1.75} />
                      {isActive ? 'إيقاف فوري (Kill Switch)' : 'إعادة تفعيل'}
                    </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDelete(subdomain)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-neutral-50 text-rose-700 text-xs font-black border border-neutral-200 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                      مسح المتجر
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
