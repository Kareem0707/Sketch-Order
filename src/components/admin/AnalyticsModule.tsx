// Admin OS — M5 analytics / نظرة عامة (Worker 2, 2026-12-13).
// Real data only, via Worker 1 computeAnalytics() over AdminOrder[].
// Hand-rolled SVG (no new deps): revenue bars + orders line timeline
// with Arabic tooltips, top-templates leaderboard, plan donut,
// payment split. Every number is NaN-guarded; empty states are clean.
import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CircleDollarSign,
  Clock,
  Download,
  LayoutTemplate,
  ReceiptText,
  Store,
  Target,
  UserRound,
  Wallet,
} from 'lucide-react';
import type { AdminOrder } from '../../lib/admin/adminTypes';
import { cairoDateKey } from '../../lib/cairoTime'; // TZ-4: Cairo date, not UTC
import {
  ANALYTICS_RANGES,
  buildOrdersCsv,
  computeAnalytics,
  filterOrdersByRange,
  type AnalyticsRange,
} from '../../lib/admin/adminData';
import {
  EmptyState,
  Pill,
  btnAccent,
  cardPrimary,
  cardSoft,
  fmtEgp,
  fmtNum,
  fmtPct,
  paymentLabel,
  planLabel,
} from './adminUi';
import type { AdminPaymentMethod, AdminPlanId } from '../../lib/admin/adminTypes';

interface AnalyticsModuleProps {
  orders: AdminOrder[];
  activeStoresCount: number;
}

// Visible on white AND dark cards (ink/cream segments vanished).
// 3-token (Worker C): orange / muted shades only, visible on white + dark cards.
const DONUT_COLORS = ['#F97316', '#9CA3AF', '#FB923C', '#5A5E68'];

function downloadCsv(orders: AdminOrder[], range: AnalyticsRange) {
  const csv = buildOrdersCsv(orders);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sketch-order-orders-${range}-${cairoDateKey()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const AnalyticsModule: React.FC<AnalyticsModuleProps> = ({ orders, activeStoresCount }) => {
  const [range, setRange] = useState<AnalyticsRange>('30d');
  const [hoverBucket, setHoverBucket] = useState<number | null>(null);

  const analytics = useMemo(() => computeAnalytics(orders, range), [orders, range]);
  const scopedOrders = useMemo(() => filterOrdersByRange(orders, range), [orders, range]);

  const kpis = [
    {
      label: 'إجمالي الإيرادات',
      value: fmtEgp(analytics.revenueApprovedEgp),
      hint: `${fmtNum(analytics.approvedOrders)} طلب مفعّل`,
      icon: <CircleDollarSign className="w-4.5 h-4.5" strokeWidth={1.75} />,
    },
    {
      label: 'قيد المراجعة',
      value: fmtEgp(analytics.pendingRevenueEgp),
      hint: `${fmtNum(analytics.pendingOrders)} طلب بانتظار المراجعة`,
      icon: <Clock className="w-4.5 h-4.5" strokeWidth={1.75} />,
    },
    {
      label: 'متوسط قيمة الطلب',
      value: fmtEgp(analytics.averageOrderValueEgp),
      hint: 'AOV للطلبات المفعّلة',
      icon: <ReceiptText className="w-4.5 h-4.5" strokeWidth={1.75} />,
    },
    {
      label: 'نسبة الإغلاق',
      value: fmtPct(analytics.closeRate),
      hint: `${fmtNum(analytics.approvedOrders)} مفعّل من ${fmtNum(analytics.approvedOrders + analytics.rejectedOrders)} محسوم`,
      icon: <Target className="w-4.5 h-4.5" strokeWidth={1.75} />,
    },
    {
      label: 'العملاء',
      value: fmtNum(analytics.uniqueCustomers),
      hint: 'عميل فريد في الفترة',
      icon: <UserRound className="w-4.5 h-4.5" strokeWidth={1.75} />,
    },
    {
      label: 'المتاجر المفعّلة',
      value: fmtNum(activeStoresCount),
      hint: 'متجر حي على المنصة',
      icon: <Store className="w-4.5 h-4.5" strokeWidth={1.75} />,
    },
  ];

  // Timeline geometry (viewBox units; SVG scales to container).
  const W = 720;
  const H = 220;
  const PAD = { top: 14, bottom: 26, side: 8 };
  const buckets = analytics.timeline;
  const maxRevenue = Math.max(1, ...buckets.map((b) => b.approvedRevenueEgp + b.pendingRevenueEgp));
  const maxOrders = Math.max(1, ...buckets.map((b) => b.orders));
  const plotH = H - PAD.top - PAD.bottom;
  const step = buckets.length > 0 ? (W - PAD.side * 2) / buckets.length : W;
  const barW = Math.max(2, Math.min(26, step * 0.55));
  const xFor = (i: number) => PAD.side + step * i + step / 2;
  const yOrders = (v: number) => PAD.top + plotH - (v / maxOrders) * (plotH * 0.85);
  const linePoints = buckets.map((b, i) => `${xFor(i)},${yOrders(b.orders)}`).join(' ');
  const hovered = hoverBucket !== null ? buckets[hoverBucket] : null;
  const hasTimelineData = buckets.some((b) => b.orders > 0);

  const donutTotal = analytics.planBreakdown.reduce((s, e) => s + e.approvedRevenueEgp, 0);
  let donutOffset = 0;
  const donutSegments = analytics.planBreakdown.map((entry, i) => {
    const share = donutTotal > 0 ? entry.approvedRevenueEgp / donutTotal : 0;
    const seg = { entry, share, start: donutOffset, color: DONUT_COLORS[i % DONUT_COLORS.length] };
    donutOffset += share;
    return seg;
  });
  const R = 52;
  const CIRC = 2 * Math.PI * R;

  const topTemplateMax = Math.max(1, ...analytics.topTemplates.map((t) => t.approvedRevenueEgp));
  const paymentMax = Math.max(1, ...analytics.paymentSplit.map((p) => p.approvedRevenueEgp));

  return (
    <div className="space-y-4 tabular-nums">
      {/* Range + export */}
      <div className={`${cardPrimary} p-3 sm:p-4 flex flex-wrap items-center gap-2`}>
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          {ANALYTICS_RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              aria-pressed={range === r.id}
              className={`px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap border transition-colors ${
                range === r.id
                  ? 'bg-[#141517] text-white border-[#141517]'
                  : 'bg-white text-[#5A5E68] border-[#E6E3DC] hover:border-[#141517] hover:text-[#141517]'
              }`}
            >
              {r.id === 'all' ? 'الكل' : r.labelAr.replace('آخر ', '')}
            </button>
          ))}
        </div>
        <span className="text-xs font-bold text-[#5A5E68] mr-auto tabular-nums">
          {fmtNum(analytics.totalOrders)} طلب في الفترة
        </span>
        <button
          type="button"
          onClick={() => downloadCsv(scopedOrders, range)}
          disabled={scopedOrders.length === 0}
          className={btnAccent}
        >
          <Download className="w-4 h-4" strokeWidth={1.75} />
          تصدير CSV
        </button>
      </div>

      {/* KPI cards */}
      <section className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3" aria-label="مؤشرات الأداء">
        {kpis.map((kpi) => (
          <div key={kpi.label} className={`${cardPrimary} p-4 min-w-0`}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[11px] font-black text-[#5A5E68] leading-tight">{kpi.label}</span>
              <span className="w-8 h-8 rounded-lg bg-orange-50 border border-orange-200 text-[#C2410C] flex items-center justify-center shrink-0">
                {kpi.icon}
              </span>
            </div>
            <p className="font-black text-lg sm:text-xl text-[#141517] leading-tight break-words tabular-nums">{kpi.value}</p>
            <p className="text-[11px] font-bold text-[#5A5E68] mt-1 tabular-nums">{kpi.hint}</p>
          </div>
        ))}
      </section>

      {orders.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="w-5 h-5" strokeWidth={1.75} />}
          title="لسه مفيش بيانات مبيعات"
          hint="أول ما توصل طلبات وتتفعّل، الإيرادات والرسوم هتظهر هنا من البيانات الحقيقية."
        />
      ) : (
        <>
          {/* Timeline */}
          <section className={`${cardPrimary} p-4 sm:p-5 space-y-3`} aria-label="الإيرادات والطلبات عبر الزمن">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-black text-[#141517]">الإيرادات والطلبات عبر الزمن</h2>
              <div className="flex items-center gap-3 text-[11px] font-black text-[#5A5E68]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#F97316]" /> إيرادات مفعّلة
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-200 border border-amber-300" /> قيد المراجعة
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 border-t-2 border-[#141517]" /> عدد الطلبات
                </span>
              </div>
            </div>
            {hasTimelineData ? (
              <div className="relative">
                <svg
                  viewBox={`0 0 ${W} ${H}`}
                  className="w-full h-auto"
                  role="img"
                  aria-label="رسم بياني للإيرادات وعدد الطلبات"
                  onMouseLeave={() => setHoverBucket(null)}
                >
                  {[0.25, 0.5, 0.75, 1].map((f) => (
                    <line
                      key={f}
                      x1={PAD.side}
                      x2={W - PAD.side}
                      y1={PAD.top + plotH * (1 - f)}
                      y2={PAD.top + plotH * (1 - f)}
                      stroke="#E6E3DC"
                      strokeWidth="1"
                    />
                  ))}
                  {buckets.map((b, i) => {
                    const approvedH = (b.approvedRevenueEgp / maxRevenue) * plotH;
                    const pendingH = (b.pendingRevenueEgp / maxRevenue) * plotH;
                    const baseY = PAD.top + plotH;
                    return (
                      <g key={b.label}>
                        {pendingH > 0 ? (
                          <rect
                            x={xFor(i) - barW / 2}
                            y={baseY - approvedH - pendingH}
                            width={barW}
                            height={pendingH}
                            rx="2"
                            fill="#FDE68A"
                          />
                        ) : null}
                        {approvedH > 0 ? (
                          <rect
                            x={xFor(i) - barW / 2}
                            y={baseY - approvedH}
                            width={barW}
                            height={approvedH}
                            rx="2"
                            fill="#F97316"
                          />
                        ) : null}
                        <rect
                          x={PAD.side + step * i}
                          y={PAD.top}
                          width={step}
                          height={plotH}
                          fill={hoverBucket === i ? 'rgba(20,21,23,0.05)' : 'transparent'}
                          onMouseEnter={() => setHoverBucket(i)}
                        >
                          <title>
                            {`${b.label}: ${b.orders} طلب · إيرادات مفعّلة ${fmtEgp(b.approvedRevenueEgp)} · قيد المراجعة ${fmtEgp(b.pendingRevenueEgp)}`}
                          </title>
                        </rect>
                        {(buckets.length <= 14 || i % Math.ceil(buckets.length / 10) === 0) && (
                          <text
                            x={xFor(i)}
                            y={H - 8}
                            textAnchor="middle"
                            fontSize="10"
                            fontWeight="700"
                            fill="#5A5E68"
                          >
                            {b.label.slice(5)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                  <polyline points={linePoints} fill="none" stroke="#141517" strokeWidth="2" strokeLinejoin="round" />
                  {buckets.map((b, i) =>
                    b.orders > 0 ? (
                      <circle key={`dot-${b.label}`} cx={xFor(i)} cy={yOrders(b.orders)} r="3" fill="#fff" stroke="#141517" strokeWidth="2" />
                    ) : null,
                  )}
                  {hovered && hoverBucket !== null ? (
                    <line
                      x1={xFor(hoverBucket)}
                      x2={xFor(hoverBucket)}
                      y1={PAD.top}
                      y2={PAD.top + plotH}
                      stroke="#141517"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                      opacity="0.4"
                    />
                  ) : null}
                </svg>
                {hovered ? (
                  <div className="absolute top-0 right-0 bg-[#141517] text-white rounded-xl px-3 py-2 text-[11px] font-bold leading-relaxed pointer-events-none shadow-[2px_2px_0_rgba(20,21,23,0.3)]">
                    <p className="font-black" dir="ltr">{hovered.label}</p>
                    <p>{fmtNum(hovered.orders)} طلب</p>
                    <p>إيرادات مفعّلة: {fmtEgp(hovered.approvedRevenueEgp)}</p>
                    <p>قيد المراجعة: {fmtEgp(hovered.pendingRevenueEgp)}</p>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="py-8 text-center text-sm font-bold text-[#5A5E68]">
                مفيش طلبات في الفترة دي — جرّب فترة أطول.
              </p>
            )}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Top templates */}
            <section className={`${cardSoft} p-4 sm:p-5 space-y-3`} aria-label="أفضل القوالب مبيعاً">
              <h2 className="font-black text-[#141517] flex items-center gap-2">
                <LayoutTemplate className="w-4.5 h-4.5 text-[#C2410C]" strokeWidth={1.75} />
                أفضل القوالب
              </h2>
              {analytics.topTemplates.length === 0 ? (
                <p className="py-6 text-center text-sm font-bold text-[#5A5E68]">مفيش بيانات قوالب في الفترة دي.</p>
              ) : (
                <ul className="space-y-3">
                  {analytics.topTemplates.map((t, i) => (
                    <li key={t.key}>
                      <div className="flex items-center justify-between gap-2 text-xs mb-1">
                        <span className="font-black text-[#141517] truncate">
                          <span className="text-[#5A5E68] ml-1.5">{fmtNum(i + 1)}.</span>
                          <span dir="ltr">{t.key}</span>
                        </span>
                        <span className="font-bold text-[#5A5E68] whitespace-nowrap">
                          {fmtEgp(t.approvedRevenueEgp)} · {fmtNum(t.orders)} طلب
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[#FAF9F6] border border-[#E6E3DC] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#F97316]"
                          style={{ width: `${Math.round((t.approvedRevenueEgp / topTemplateMax) * 100)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Plan donut */}
            <section className={`${cardSoft} p-4 sm:p-5 space-y-3`} aria-label="توزيع الباقات">
              <h2 className="font-black text-[#141517]">توزيع الباقات</h2>
              {donutTotal <= 0 ? (
                <p className="py-6 text-center text-sm font-bold text-[#5A5E68]">
                  مفيش إيرادات مفعّلة في الفترة دي عشان تتوزع على الباقات.
                </p>
              ) : (
                <div className="flex items-center gap-4">
                  <svg viewBox="0 0 140 140" className="w-32 h-32 shrink-0" role="img" aria-label="رسم دائري لتوزيع إيرادات الباقات">
                    <circle cx="70" cy="70" r={R} fill="none" stroke="#E6E3DC" strokeWidth="16" />
                    {donutSegments
                      .filter((s) => s.share > 0)
                      .map((s) => (
                        <circle
                          key={s.entry.key}
                          cx="70"
                          cy="70"
                          r={R}
                          fill="none"
                          stroke={s.color}
                          strokeWidth="16"
                          strokeDasharray={`${Math.max(0, s.share * CIRC - 2)} ${CIRC}`}
                          strokeDashoffset={-s.start * CIRC}
                          transform="rotate(-90 70 70)"
                        >
                          <title>{`${planLabel(s.entry.key as AdminPlanId)}: ${fmtEgp(s.entry.approvedRevenueEgp)} (${fmtPct(s.share)})`}</title>
                        </circle>
                      ))}
                    <text x="70" y="66" textAnchor="middle" fontSize="11" fontWeight="800" fill="#5A5E68">
                      الإيرادات
                    </text>
                    <text x="70" y="84" textAnchor="middle" fontSize="13" fontWeight="900" fill="#141517">
                      {fmtEgp(donutTotal)}
                    </text>
                  </svg>
                  <ul className="space-y-2 min-w-0">
                    {donutSegments.map((s) => (
                      <li key={s.entry.key} className="text-xs">
                        <span className="inline-block w-2.5 h-2.5 rounded-sm ml-1.5 align-middle" style={{ backgroundColor: s.color }} />
                        <span className="font-black text-[#141517]">
                          {s.entry.key === 'unknown' ? 'غير محددة' : planLabel(s.entry.key as AdminPlanId)}
                        </span>
                        <span className="font-bold text-[#5A5E68]">
                          {' '}· {fmtPct(s.share)} · {fmtNum(s.entry.approvedOrders)} طلب
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {/* Payment split */}
            <section className={`${cardSoft} p-4 sm:p-5 space-y-3`} aria-label="توزيع طرق الدفع">
              <h2 className="font-black text-[#141517] flex items-center gap-2">
                <Wallet className="w-4.5 h-4.5 text-[#C2410C]" strokeWidth={1.75} />
                طرق الدفع
              </h2>
              {analytics.paymentSplit.length === 0 ? (
                <p className="py-6 text-center text-sm font-bold text-[#5A5E68]">مفيش بيانات دفع في الفترة دي.</p>
              ) : (
                <ul className="space-y-3">
                  {analytics.paymentSplit.map((p) => (
                    <li key={p.key}>
                      <div className="flex items-center justify-between gap-2 text-xs mb-1">
                        <span className="font-black text-[#141517]">
                          {p.key === 'unknown' ? 'غير محددة' : paymentLabel(p.key as AdminPaymentMethod)}
                        </span>
                        <span className="font-bold text-[#5A5E68] whitespace-nowrap">
                          {fmtEgp(p.approvedRevenueEgp)} · {fmtPct(p.revenueShare)}
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[#FAF9F6] border border-[#E6E3DC] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#141517]"
                          style={{ width: `${Math.round((p.approvedRevenueEgp / paymentMax) * 100)}%` }}
                        />
                      </div>
                      <p className="text-[11px] font-bold text-[#5A5E68] mt-1">
                        {fmtNum(p.orders)} طلب · {fmtNum(p.approvedOrders)} مفعّل
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              <div className="pt-1">
                <Pill tone="neutral">
                  نسبة التحويل من كل الطلبات: {fmtPct(analytics.conversionRate)}
                </Pill>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
};
