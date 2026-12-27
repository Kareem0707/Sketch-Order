// STEP 4: cart drawer + checkout modal extracted verbatim from
// TenantLiveStore.tsx into a lazy chunk — first paint of a store
// no longer downloads ~440 lines of cart/checkout JSX. Tenant
// preloads this chunk as soon as the cart has items and paints an
// instant shell (same overlay geometry) if it is still streaming
// when the shopper opens the cart/checkout (UX24). All state,
// handlers and commerce logic stay in TenantLiveStore; this file
// is presentation only, receiving them via props.
import React, { Suspense } from 'react';
import { Send, ShoppingBag, Trash2, X } from 'lucide-react';
import { Bdi } from './storefront/storeLanguage';
import { SmartStoreImage } from './storefront/SmartStoreImage';
import { AccessibleModal } from './ui/AccessibleModal';
import {
  EGYPT_GOVERNORATES,
  DEFAULT_GOVERNORATE_SHIPPING_FEES,
} from '../lib/governorates';
import { TURNSTILE_WAIT_AR } from '../utils/turnstile-gate';
import { useCheckoutA11y } from './storefront/checkoutFieldA11y';
import { checkPaymentUrl } from '../utils/payment-url-guard';

const CartUpsell = React.lazy(() =>
  import('./storefront/CartUpsell').then((m) => ({ default: m.CartUpsell })),
);

const SketchSelect = React.lazy(() =>
  import('./ui/SketchSelect').then((m) => ({ default: m.SketchSelect })),
);

/* eslint-disable @typescript-eslint/no-explicit-any */
export type TenantCartCheckoutProps = Record<string, any>;

export const TenantCartCheckout: React.FC<TenantCartCheckoutProps> = (props) => {
  const { isCartOpen, isCheckoutOpen, setIsCartOpen, setIsCheckoutOpen, st, features, cart, setCart, cartSubtotal, checkoutTotal, grandTotal, shippingFee, freeShipThreshold, eoFreeShipReached, currencyLabel, storeConfig, storeLang, isDarkTemplate, liveAccent, liveOnAcc, liveCardBg, liveTone, handleAddToCart, handleUpdateQty, handleCompleteOrder, playClick, cartTouchStartY, cartPriceNotice, cartStockBlocked, cartStockIssues, stockError, setStockError, bundleResult, customerName, setCustomerName, customerPhone, setCustomerPhone, customerGov, setCustomerGov, customerAddress, setCustomerAddress, orderNotes, setOrderNotes, paymentSettings, merchantSettings, availablePayMethods, activePayMethod, setPaymentMethod, prepaidDiscountAmount, prepaidDiscountPct, codFeeAmount, promoCodeInput, setPromoCodeInput, promoDiscount, newsletterPromo, discountPctFor, receiptFile, setReceiptFile, receiptError, setReceiptError, receiptRequired, receiptUploadNeeded, receiptTurnstileReady, copiedPayNumber, setCopiedPayNumber, checkoutBusy, turnstileReady, setTurnstileWanted, isEconomyStore, promo, checkoutTurnstile } = props;
  // STEP 4: a11y hook lives with the lazy form; validate runs here
  // before Tenant's order handler (server re-validates regardless).
  const checkoutA11y = useCheckoutA11y();
  return (
    <>
 {/* ======================================================== */}
 {/* 5. SHOPPING CART DRAWER */}
 {/* ======================================================== */}
 {isCartOpen && (
 <AccessibleModal
 label={st('سلة مشترياتك')}
 onClose={() => setIsCartOpen(false)}
 className={`fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex animate-fadeIn ${features?.cartResponsive ? 'items-end sm:items-stretch justify-center sm:justify-end' : 'justify-end'}`}
 panelClassName={`w-full max-w-md flex flex-col justify-between p-6 shadow-2xl ${
 features?.cartResponsive ? 'h-auto max-h-[88dvh] rounded-t-3xl sm:h-full sm:rounded-none' : 'h-full'
 } ${
 isDarkTemplate ? 'bg-[#111827] text-white' : 'bg-white text-slate-900'
 }`}
 panelStyle={liveCardBg ? { backgroundColor: liveCardBg, color: liveTone?.textColor } : undefined}
 panelProps={{
 onTouchStart: features?.cartResponsive ? (e) => { cartTouchStartY.current = e.touches[0].clientY; } : undefined,
 onTouchEnd: features?.cartResponsive ? (e) => { const start = cartTouchStartY.current; cartTouchStartY.current = null; if (start !== null && e.changedTouches[0].clientY - start > 70) setIsCartOpen(false); } : undefined,
 }}
 >
 {features?.cartResponsive && (
 <div className="sm:hidden mx-auto mb-3 h-1.5 w-12 rounded-full bg-slate-300 shrink-0" aria-hidden="true" />
 )}
 {/* Header */}
 <div className="flex items-center justify-between border-b pb-4 border-inherit/20">
 <div className="flex items-center gap-2">
 <ShoppingBag className="w-5 h-5 text-[var(--acc-text,#B85A1B)] dark:text-[#E88B4D]" />
 <h3 className="font-heading font-black text-lg">{st('سلة مشترياتك')} ({cart.length})</h3>
 </div>
 <button
 type="button"
 aria-label={st('إغلاق')}
 onClick={() => setIsCartOpen(false)}
 className="p-1 rounded-full opacity-60 hover:opacity-100"
 >
 <X className="w-5 h-5" />
 </button>
 </div>
 {cartPriceNotice}

 {/* Cart Items List */}
 <div className="flex-1 overflow-y-auto py-4 space-y-3">
 {cart.length === 0 ? (
 <div className="text-center py-16 space-y-3 opacity-60">
 <ShoppingBag className="w-12 h-12 mx-auto stroke-1" />
 <p className="font-bold text-sm">{st('سلتك فارغة حالياً')}</p>
 </div>
 ) : (
 // Discounted lines (same order/length as cart, so the index-based
 // qty buttons still line up) — the unit price shown matches the
 // subtotal, not the pre-discount price.
 bundleResult.lines.map((item: any, index: any) => (
 <div
 key={`${item.id}-${item.selectedSize ?? ''}-${item.selectedColor ?? ''}`}
 className="p-3 rounded-2xl border border-inherit/20 flex items-center gap-3"
 >
 <SmartStoreImage
 slot="thumbnail"
 src={item.imageUrl}
 alt={item.name}
 className="w-14 h-14 rounded-xl object-contain bg-slate-100 dark:bg-slate-800 p-1"
 />
 <div className="flex-1">
 <h4 className="font-bold text-xs line-clamp-1"><Bdi>{item.name}</Bdi></h4>
 <div className="text-[11px] opacity-60 mt-0.5 font-mono">
 {item.price} {currencyLabel} {item.selectedSize ? `• ${st('المقاس:')} ${item.selectedSize}` : ''}{item.selectedColor ? ` • ${item.selectedColor}` : ''}
 </div>
 <div className="flex items-center gap-2 mt-2">
 <button
 onClick={() => handleUpdateQty(index, -1)}
 className="w-6 h-6 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-bold"
 >
 -
 </button>
 <span className="font-mono font-bold text-xs">{item.quantity}</span>
 <button
 onClick={() => handleUpdateQty(index, 1)}
 className="w-6 h-6 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-bold"
 >
 +
 </button>
 <button
 type="button"
 aria-label={st('إزالة من السلة')}
 data-cart-remove
 onClick={() => { playClick(); setCart((prev: any) => prev.filter((_: any, i: any) => i !== index)); }}
 className="ms-auto flex items-center gap-1 text-[11px] font-black text-red-500 hover:text-red-600"
 >
 <Trash2 className="h-3.5 w-3.5" />
 {st('إزالة')}
 </button>
 </div>
 </div>
 </div>
 ))
 )}
 </div>

 {/* Summary & Checkout CTA */}
 {cart.length > 0 && (
 <div className="border-t pt-4 border-inherit/20 space-y-3">
 {features?.upsell && (
 <Suspense fallback={null}><CartUpsell
 products={storeConfig.products.filter((p: any) => p.visible !== false)}
 cart={cart}
 keywords={features.upsell.keywords}
 maxPrice={features.upsell.maxPrice}
 title={features.upsell.title}
 currency={currencyLabel}
 accent={liveAccent}
 onAccText={liveOnAcc}
 onAdd={(p: any) => handleAddToCart(p, p.sizes?.[0] ?? '', p.colors?.[0]?.name ?? '', 1)}
 /></Suspense>
 )}
 {bundleResult.discount > 0 && (
 <p className="text-[11px] font-black text-green-600">{bundleResult.label ?? `${st('وفّرت')} ${Math.round(bundleResult.discount)} ${currencyLabel} ${st('مع عرض الباقة')}`}</p>
 )}
 {freeShipThreshold && freeShipThreshold > 0 && (
 <div className="space-y-1.5">
 <p className="text-[11px] font-bold">
 {eoFreeShipReached
 ? st('مبروك! طلبك مؤهل للشحن المجاني')
 : `${st('أضف')} ${freeShipThreshold - cartSubtotal} ${currencyLabel} ${st('للشحن المجاني')}`}
 </p>
 <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
 <div
 className="h-full rounded-full transition-all"
 style={{ width: `${Math.min(100, (cartSubtotal / (freeShipThreshold ?? 1)) * 100)}%`, backgroundColor: 'var(--acc, #D9722B)' }}
 />
 </div>
 </div>
 )}
 <div className="space-y-1.5 text-xs font-bold">
 <div className="flex justify-between">
 <span className="opacity-70">{st('المجموع الفرعي:')}</span>
 <span className="font-mono">{cartSubtotal} {currencyLabel}</span>
 </div>
 <div className="flex justify-between">
 <span className="opacity-70">{st('مصاريف الشحن:')}</span>
 <span className="font-mono text-[var(--acc-text,#B85A1B)] dark:text-[#E88B4D]">{shippingFee} {currencyLabel}</span>
 </div>
 <div className="flex justify-between text-base font-black pt-2 border-t border-inherit/15">
 <span>{st('الإجمالي الكلي:')}</span>
 <span className="font-mono text-[var(--acc-text,#B85A1B)] dark:text-[#E88B4D]">{grandTotal} {currencyLabel}</span>
 </div>
 </div>

 <button
 onClick={() => {
 setIsCartOpen(false);
 setIsCheckoutOpen(true);
 }}
 className="w-full py-4 rounded-2xl bg-[var(--acc,#D9722B)] hover:bg-[#C25E1D] text-[var(--on-acc,#FFFFFF)] dark:bg-[var(--acc,#D9722B)] dark:hover:bg-[#C25E1D] dark:text-[var(--on-acc,#FFFFFF)] font-black text-sm shadow-xl transition-transform active:scale-95"
 >
 {st('متابعة إلى إتمام الشراء')} 
 </button>
 </div>
 )}
 </AccessibleModal>
 )}

 {/* ======================================================== */}
 {/* 6. CHECKOUT MODAL (Customer Details) */}
 {/* ======================================================== */}
 {isCheckoutOpen && (
 <AccessibleModal
 label={st('إتمام الطلب')}
 onClose={() => setIsCheckoutOpen(false)}
 className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm p-4 flex justify-center overflow-y-auto overscroll-contain animate-fadeIn"
 panelClassName={`max-w-md w-full m-auto rounded-3xl p-6 space-y-4 shadow-2xl border ${
 isDarkTemplate
 ? 'bg-[#111827] border-slate-700 text-white'
 : 'bg-white border-slate-200 text-slate-900'
 }`}
 panelStyle={liveCardBg ? { backgroundColor: liveCardBg, color: liveTone?.textColor } : undefined}
 >
 <div className="flex items-center justify-between border-b pb-3 border-inherit/20">
 <h3 className="font-heading font-black text-base">{st('إتمام طلبك من')} <Bdi>{storeConfig.storeName}</Bdi></h3>
 <button
 type="button"
 aria-label={st('إغلاق')}
 onClick={() => setIsCheckoutOpen(false)}
 className="p-1 rounded-full opacity-60 hover:opacity-100"
 >
 <X className="w-5 h-5" />
 </button>
 </div>
 {cartPriceNotice}

 <form onSubmit={(e) => {
  if (!checkoutA11y.validate(
    { name: customerName, phone: customerPhone, address: customerAddress, notes: orderNotes },
    { lang: storeLang },
  )) { e.preventDefault(); return; }
  void handleCompleteOrder(e);
}} noValidate className="space-y-3 text-xs">
 <div>
 <label className="block font-bold mb-1" {...checkoutA11y.labelProps('name')}>{st('اسمك بالكامل:')} <span className="rounded-full bg-[#C2410C] px-1.5 py-px text-[9px] font-black text-white">{st('مطلوب')}</span></label>
 <input
 type="text"
 required
 placeholder={st('مثال: كريم عبد العزيز')}
 value={customerName}
 {...checkoutA11y.fieldProps('name', undefined, { lang: storeLang })}
 onChange={(e) => setCustomerName(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 {checkoutA11y.errorEl('name')}
 </div>

 <div>
 <label className="block font-bold mb-1" {...checkoutA11y.labelProps('phone')}>{st('رقم الواتساب / الهاتف للتأكيد:')} <span className="rounded-full bg-[#C2410C] px-1.5 py-px text-[9px] font-black text-white">{st('مطلوب')}</span></label>
 <input
 type="tel"
 dir="ltr"
 inputMode="tel"
 autoComplete="tel"
 required
 placeholder="010XXXXXXXX"
 value={customerPhone}
 {...checkoutA11y.fieldProps('phone', undefined, { lang: storeLang })}
 onChange={(e) => setCustomerPhone(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-mono font-bold"
 />
 {checkoutA11y.errorEl('phone')}
 </div>

 <div>
 <label className="block font-bold mb-1" {...checkoutA11y.labelProps('governorate')}>{st('المحافظة:')} <span className="rounded-full bg-[#C2410C] px-1.5 py-px text-[9px] font-black text-white">{st('مطلوب')}</span></label>
 <Suspense fallback={<div aria-hidden="true" className="w-full min-h-[44px] p-2.5 rounded-xl border border-inherit/30 bg-inherit" />}>
 <SketchSelect
value={customerGov}
onChange={(v: any) => { playClick(); setCustomerGov(v); }}
options={EGYPT_GOVERNORATES.map((g) => {
const fee = merchantSettings?.shippingFees?.[g] ?? merchantSettings?.shippingFeeDefault ?? DEFAULT_GOVERNORATE_SHIPPING_FEES[g];
return { value: g, label: `${st(g)} — ${st('الشحن')} ${fee} ${currencyLabel}` };
})}
theme={isDarkTemplate ? 'dark' : 'light'}
aria-label={st('المحافظة')}
menuFontFamily="var(--store-font-family, inherit)"
accentColor={liveAccent}
className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
id={checkoutA11y.fieldId('governorate')}
dataAttributes={{ 'data-checkout-governorate': '', 'data-checkout-field': 'governorate' }}
/>
 </Suspense>

 </div>

 <div>
 <label className="block font-bold mb-1">{st('طريقة الدفع:')}</label>
 <div data-checkout-pay-methods className="flex flex-wrap gap-1.5" role="group" aria-label={st('طريقة الدفع')}>
 {availablePayMethods.map((v: any) => {
   const pct = discountPctFor(paymentSettings, v);
   const label =
     v === 'cash_on_delivery'
       ? st('الدفع عند الاستلام')
       : v === 'instapay'
         ? `${st('تحويل إنستاباي')}${pct > 0 ? ` −${pct}%` : ''}`
         : v === 'vodafone_cash'
           ? `${st('فودافون كاش')}${pct > 0 ? ` −${pct}%` : ''}`
           : st('الدفع بالبطاقة البنكية');
   return (
     <button
       key={v}
       type="button"
       data-pay-method={v}
       aria-pressed={activePayMethod === v}
       onClick={() => { playClick(); setPaymentMethod(v); setReceiptError(''); }}
       className={`rounded-full px-3 py-1.5 text-xs font-black ${activePayMethod === v ? 'bg-[var(--acc,#D9722B)] text-[var(--on-acc,#FFFFFF)]' : 'border border-black/20 dark:border-white/20'}`}
     >
       {label}
     </button>
   );
 })}
 </div>
 {/* Merchant payment details for the selected method (Module 2) */}
 {activePayMethod === 'cash_on_delivery' && (codFeeAmount > 0 || paymentSettings.cod.noteAr) && (
   <p className="mt-2 text-[11px] font-black rounded-xl border border-inherit/20 p-2.5" data-cod-details>
     {codFeeAmount > 0 && <span>{st('رسوم إضافية عند الاستلام:')} {codFeeAmount} {currencyLabel}</span>}
     {paymentSettings.cod.noteAr && <span className="block opacity-75">{paymentSettings.cod.noteAr}</span>}
   </p>
 )}
 {(activePayMethod === 'instapay' || activePayMethod === 'vodafone_cash') && (() => {
   const isIp = activePayMethod === 'instapay';
   const value = isIp ? paymentSettings.instapay.accountValue : paymentSettings.vodafoneCash.walletNumber;
   return (
     <div className="mt-2 space-y-2 rounded-xl border border-inherit/20 p-3" data-merchant-pay-details={activePayMethod}>
       <p className="text-[11px] font-black">
         {isIp ? st('حوّل على إنستاباي المتجر:') : st('حوّل على فودافون كاش المتجر:')}
       </p>
       <div className="flex items-center gap-2">
         <span className="flex-1 min-w-0 truncate text-sm font-black tabular-nums" dir="ltr">{value}</span>
         <button
           type="button"
           data-copy-pay-number
           onClick={() => {
             void navigator.clipboard?.writeText(value).then(() => {
               setCopiedPayNumber(true);
               window.setTimeout(() => setCopiedPayNumber(false), 2000);
             }).catch(() => setCopiedPayNumber(false));
           }}
           className="shrink-0 rounded-lg bg-[#141517] px-2.5 py-1.5 text-[11px] font-black text-white dark:bg-white dark:text-[#141517]"
         >
           {copiedPayNumber ? st('اتنسخ!') : st('نسخ الرقم')}
         </button>
       </div>
       {isIp && paymentSettings.instapay.accountName && (
         <p className="text-[11px] font-bold opacity-75">{st('اسم صاحب الحساب:')} {paymentSettings.instapay.accountName}</p>
       )}
       {isIp && paymentSettings.instapay.paymentLink && (
         <span className="flex flex-wrap items-center gap-1.5">
           <a
             href={paymentSettings.instapay.paymentLink}
             target="_blank"
             rel="noreferrer"
             data-instapay-link
             className="inline-flex rounded-lg border-2 border-inherit/30 px-2.5 py-1.5 text-[11px] font-black"
           >
             {st('فتح رابط إنستاباي')}
           </a>
           <span data-payment-host-pill="verified" className="inline-flex items-center gap-1 rounded-full border border-emerald-600/40 bg-emerald-600/10 px-2 py-0.5 text-[10px] font-black text-emerald-700 dark:text-emerald-300">
             {st('دومين دفع معتمد')}: <span dir="ltr">{checkPaymentUrl(paymentSettings.instapay.paymentLink, 'instapay').host}</span>
           </span>
         </span>
       )}
       <label className="block">
         <span className="mb-1 block text-[11px] font-black">
           {st('صورة إيصال التحويل')}{receiptRequired ? ' *' : ` (${st('اختياري')})`}
         </span>
         <input
           type="file"
           accept="image/*"
           data-receipt-upload
           onChange={(e) => { setReceiptFile(e.target.files?.[0] ?? null); setReceiptError(''); }}
           className="w-full rounded-xl border border-inherit/30 bg-inherit p-2.5 text-xs font-bold"
         />
         {receiptFile && <span className="mt-1 block truncate text-[11px] font-bold opacity-70">{receiptFile.name}</span>}
       </label>
       {receiptError && <p role="alert" className="text-[11px] font-black text-red-600 dark:text-red-400">{receiptError}</p>}
     </div>
   );
 })()}
 {activePayMethod === 'card' && (
   <div className="mt-2 space-y-2 rounded-xl border border-inherit/20 p-3" data-card-gateway-details>
     <div className="flex flex-wrap gap-1.5 grayscale" aria-label={st('البطاقات المقبولة')}>
       {paymentSettings.onlineGateway.acceptedCards.map((card: any) => (
         <span key={card} data-accepted-card={card} className="rounded-md border border-black/25 px-2 py-1 text-[11px] font-black dark:border-white/25">
           {card === 'visa' ? 'Visa' : card === 'mastercard' ? 'Mastercard' : card === 'meeza' ? 'Meeza' : 'Apple Pay'}
         </span>
       ))}
     </div>
     <p className="text-[11px] font-bold opacity-75">
       {st('هنسجل طلبك الأول وبعدين هنفتحلك صفحة الدفع بالبطاقة بتاعة المتجر.')}
     </p>
     {paymentSettings.onlineGateway.checkoutUrl && (
       <span data-payment-host-pill="verified" className="inline-flex items-center gap-1 rounded-full border border-emerald-600/40 bg-emerald-600/10 px-2 py-0.5 text-[10px] font-black text-emerald-700 dark:text-emerald-300">
         {st('دومين دفع معتمد')}: <span dir="ltr">{checkPaymentUrl(paymentSettings.onlineGateway.checkoutUrl, 'gateway').host}</span>
       </span>
     )}
   </div>
 )} </div>

 <div>
 <label className="block font-bold mb-1" {...checkoutA11y.labelProps('address')}>{st('العنوان التفصيلي للتوصيل:')} <span className="rounded-full bg-[#C2410C] px-1.5 py-px text-[9px] font-black text-white">{st('مطلوب')}</span></label>
 <input
 type="text"
 required
 placeholder={st('اسم الشارع، رقم العمارة، رقم الشقة')}
 value={customerAddress}
 {...checkoutA11y.fieldProps('address', undefined, { lang: storeLang })}
 onChange={(e) => setCustomerAddress(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 {checkoutA11y.errorEl('address')}
 </div>

 <div>
 <label className="block font-bold mb-1" {...checkoutA11y.labelProps('notes')}>{st('ملاحظات للمندوب (اختياري):')}</label>
 <textarea
 rows={2}
 placeholder={st('مثال: رن الجرس واسيب الأوردر مع الأمن')}
 value={orderNotes}
 {...checkoutA11y.fieldProps('notes', undefined, { lang: storeLang, textarea: true })}
 onChange={(e) => setOrderNotes(e.target.value)}
 className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-bold"
 />
 {checkoutA11y.errorEl('notes')}
 </div>

 {((!isEconomyStore && merchantSettings?.promoCodes?.some((c: any) => c.active)) || newsletterPromo?.enabled) && (
 <div>
 <label className="block font-bold mb-1" {...checkoutA11y.labelProps('promo')}>{st('كود الخصم (اختياري):')}</label>
 <input {...checkoutA11y.fieldProps('promo')} data-promo-input placeholder="CODE" value={promoCodeInput} onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())} className="w-full p-2.5 rounded-xl border border-inherit/30 bg-inherit font-mono font-bold" />
 {promo && <p className="text-[11px] font-black text-emerald-600 dark:text-emerald-400 mt-1" data-promo-applied>{st('اتطبق خصم')} {promoDiscount} {currencyLabel} بكود {promo.code} ✓</p>}
 </div>
 )}
 {cartStockIssues.length > 0 && (
 <div data-stock-warnings className="space-y-1">
 {cartStockIssues.map((issue: any) => (
 <p key={issue.productId + issue.messageAr} className={`text-[11px] font-black rounded-xl p-2.5 border ${issue.level === 'out' ? 'bg-red-500/10 border-red-500/40 text-red-600 dark:text-red-400' : 'bg-amber-500/10 border-amber-500/40 text-amber-700 dark:text-amber-300'}`}>{issue.messageAr}</p>
 ))}
 </div>
 )}
 {stockError && <p data-stock-error className="text-[11px] font-black rounded-xl p-2.5 border bg-red-500/10 border-red-500/40 text-red-600 dark:text-red-400">{stockError}</p>}
 <div className="p-3 rounded-xl bg-[#D9722B]/10 border border-[#D9722B]/30 font-bold flex justify-between items-center text-xs">
 <span>{st('المبلغ المطلوب تسليمه:')}</span>
 <span data-checkout-total className="text-base font-black font-mono text-[var(--acc-text,#B85A1B)] dark:text-[#E88B4D]">
 {checkoutTotal} {currencyLabel}
 </span>
 </div>
 {prepaidDiscountAmount > 0 && (
 <p className="text-center text-[11px] font-black text-emerald-600 dark:text-emerald-400" data-prepaid-discount>
 {st('وفّرت')} {prepaidDiscountAmount} {currencyLabel} {st('بالدفع المسبق')} (−{prepaidDiscountPct}%)
 </p>
 )}
 {codFeeAmount > 0 && (
 <p className="text-center text-[11px] font-black opacity-70" data-cod-fee-note>
 {st('شامل رسوم الدفع عند الاستلام')} +{codFeeAmount} {currencyLabel}
 </p>
 )}

 {checkoutTurnstile}
 <button
 type="submit"
 disabled={checkoutBusy}
 aria-disabled={cartStockBlocked.length > 0 || !turnstileReady || (receiptUploadNeeded && !receiptTurnstileReady)}
 onClick={(e) => {
   if (cartStockBlocked.length > 0) {
     e.preventDefault();
     setStockError(cartStockBlocked.map((i: any) => i.messageAr).join(' — '));
     document.querySelector('[data-stock-warnings], [data-stock-error]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
   } else if (!turnstileReady || (receiptUploadNeeded && !receiptTurnstileReady)) {
     e.preventDefault();
     setTurnstileWanted(true);
     setStockError(st(TURNSTILE_WAIT_AR));
   }
 }}
 className={`relative z-20 w-full py-3.5 rounded-2xl bg-[var(--acc,#C2410C)] disabled:opacity-50 hover:bg-[#9A3412] text-[var(--on-acc,#FFFFFF)] font-black text-sm shadow-xl transition-transform active:scale-95 flex items-center justify-center gap-2 ${cartStockBlocked.length > 0 || !turnstileReady ? 'opacity-70' : ''}`}
 >
 <Send className="w-4 h-4" />
 <span>{checkoutBusy ? st('بنبعت طلبك…') : activePayMethod === 'cash_on_delivery' ? st('تأكيد الطلب الآن') : activePayMethod === 'card' ? st('تأكيد الطلب والدفع بالبطاقة') : st('تأكيد وإرسال الطلب الآن')} </span>
 </button>
 </form>
 </AccessibleModal>
 )}

    </>
  );
};
