// RashfaDispenser — RASHFA / رَشفة (specialty coffee + ceremonial
// matcha + artisanal snacks). "Boutique Dispenser & Live Box Tray".
//
// The box tray IS the cart for Rashfa: box state lives here (packed
// productIds in slot order, box size 4|6, payment choice, whisk). The
// shared platform cart props are accepted by contract but NOT used —
// box items are never added to it. Checkout submits via onCodSubmit
// with lines = packed items (bonus-slot item(s) at unitPrice 0, whisk
// as an extra line at 180) + total = final total.
//
// BOX FREE-ITEM RULE (bonus-slot free, NOT cheapest-free — the worked
// example wins): the free item is the item in the BONUS slot, i.e. the
// LAST item(s) added (slot 4 in box4, slots 5–6 in box6). Proof: matcha
// 320 + ethiopia 280 + choco 240 = 840 with the pistachio snack (270)
// FREE, while the cheapest packed item is the 240 chocolate — a
// cheapest-free rule would charge 870, not 840.
//
// PAYMENT RECORDING NOTE: the tenant order flow always records
// paymentMethod 'cash_on_delivery' (handleCodSubmit in
// TenantLiveStore.tsx). A prepaid choice is recorded in `notes` via
// discountNote, and the receipt comes via WhatsApp after confirmation
// ("رفع سكرين التحويل الآن أو إرسالها على واتساب بعد التأكيد"). No new
// payment path is invented here.
//
// Photo notes: only rashfa-3 has an exact-match photo; the other four
// use the closest available shots from the data (flagged weak there).
// The whisk photo (glass teapot set) is UNVERIFIED — no whisk photo
// exists in the codebase. All product.imageUrl values are used as
// given, never swapped.

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import {
  ArrowRight,
  Check,
  Copy,
  Gift,
  MessageCircle,
  Plus,
  Search,
  Truck,
  X,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import { deriveActiveCategories, filterByActiveCategory } from '../../lib/activeCategories';
import {
  RASHFA_CONFIG,
  type BundleResult,
} from '../templateFeatures';
import type {
  CodFields,
  CodLineInput,
  CodOrder,
  CodSubmitResult,
} from './CodQuickOrder';
import { useCodTurnstileGate } from './CodQuickOrder';
import { useCheckoutA11y, validateCheckoutFields } from './checkoutFieldA11y';
import { CountUp } from './CountUp';
import { useShippingSettings } from './shippingSettingsContext';
import { codShipping } from '../templateFeatures';

import { SmartStoreImage } from './SmartStoreImage';
import { useStoreContactNumbers } from '../../lib/storeContact';
export interface RashfaDispenserProps {
  products: CustomProduct[];
  currency: string;
  accent: string;
  onAccText: string;
  formatPrice: (n: number) => string;
  layout: 'desktop' | 'mobile';
  cart: CartItem[];
  onAddToCart: (p: CustomProduct, size?: string, color?: string) => void;
  onUpdateQty: (index: number, delta: number) => void;
  onRemoveFromCart: (index: number) => void;
  bundleResult: BundleResult;
  cartSubtotal: number;
  shippingFee: number;
  grandTotal: number;
  freeShipThreshold?: number;
  onCodSubmit: (fields: CodFields, order: CodOrder) => Promise<CodSubmitResult>;
  storeName: string;
  onBackToHome?: () => void;
}

// Governorates copied verbatim from CodQuickOrder (not exported there).
const GOVERNORATES = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'مطروح', 'الوادي الجديد', 'شمال سيناء', 'جنوب سيناء'];

// Preferred native order only — tabs derive from resolved products.
const CATEGORIES = ['الكل', 'ماتشا ياباني', 'قهوة مختصة', 'سناكس'];

const MOBILE_FILTERS: { label: string; value: string }[] = [
  { label: 'الكل', value: 'الكل' },
  { label: 'ماتشا', value: 'ماتشا ياباني' },
  { label: 'قهوة', value: 'قهوة مختصة' },
  { label: 'سناكس', value: 'سناكس' },
];


// Confetti specks for the reward-unlock micro-celebration: 12 GPU
// specks radiating 48px from the reward badge (matcha / mango / gold).
const CONFETTI = Array.from({ length: 12 }, (_, i) => {
  const angle = (i * 30 * Math.PI) / 180;
  return {
    dx: Math.round(Math.cos(angle) * 48),
    dy: Math.round(Math.sin(angle) * 48),
    color: ['#2E7D32', '#FF7A1A', '#C9A227'][i % 3],
  };
});

interface FlightGhostState {
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
  dx: number;
  dy: number;
}

// ---------------------------------------------------------------------------
// Component-scoped CSS (rashfa- prefixed; no shared-file edits).
// ---------------------------------------------------------------------------

const RASHFA_CSS = `
.rashfa-root{position:relative;min-height:100dvh;display:flex;flex-direction:column;background:#FBF7F0;color:#2B1810;overflow-x:clip}
.rashfa-grain{position:absolute;inset:0;pointer-events:none;opacity:.032;mix-blend-mode:multiply;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)'/%3E%3C/svg%3E");z-index:0}
.rashfa-root>*{position:relative;z-index:1}
.rashfa-grain{z-index:0}
.rashfa-liquid{position:relative;background:linear-gradient(135deg,rgba(255,253,249,.80),rgba(246,240,230,.56));backdrop-filter:blur(20px) saturate(175%);-webkit-backdrop-filter:blur(20px) saturate(175%);border:1px solid rgba(255,255,255,.72);box-shadow:inset 0 1.5px 1px rgba(255,255,255,.88),inset 0 -1px 2px rgba(43,24,16,.06),0 14px 32px -12px rgba(43,24,16,.14)}
.rashfa-liquid::before{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:radial-gradient(180px circle at var(--lg-x,50%) var(--lg-y,50%),rgba(255,255,255,.45),transparent 70%);opacity:0;transition:opacity .3s}
@media (hover:hover) and (pointer:fine){.rashfa-liquid:hover::before{opacity:1}}
.rashfa-scroll-row{scrollbar-width:none}
.rashfa-scroll-row::-webkit-scrollbar{display:none}

/* --- header --- */
.rashfa-header{margin:16px 24px 0;height:62px;border-radius:999px;display:flex;align-items:center;gap:16px;padding-inline:20px;flex-shrink:0}
.rashfa-logo{display:flex;flex-direction:column;line-height:1.15;flex-shrink:0}
.rashfa-logo-line{display:flex;align-items:center;gap:6px;font-weight:900;font-size:17px}
.rashfa-logo-ar{font-size:19px}
.rashfa-logo-sep{opacity:.45;font-size:13px}
.rashfa-logo-en{letter-spacing:.14em;font-size:14px}
.rashfa-live-dot{width:8px;height:8px;border-radius:50%;background:#2E7D32;animation:rashfa-dot 1.6s ease-in-out infinite}
.rashfa-logo-sub{font-size:10.5px;font-weight:700;color:#725D52}
.rashfa-header-center{flex:1;display:flex;align-items:center;justify-content:center;gap:14px;min-width:0}
.rashfa-pills{position:relative;display:flex;align-items:center;gap:4px;padding:3px;border-radius:999px;background:rgba(43,24,16,.06)}
.rashfa-pill-ind{position:absolute;top:3px;bottom:3px;left:0;border-radius:999px;background:#2B1810;transition:transform .32s cubic-bezier(.32,.72,.24,1),width .32s cubic-bezier(.32,.72,.24,1);pointer-events:none}
.rashfa-pill{position:relative;z-index:1;border:0;background:transparent;color:#2B1810;font-weight:800;font-size:12.5px;padding:7px 13px;border-radius:999px;cursor:pointer;white-space:nowrap;transition:color .25s;font-family:inherit}
.rashfa-pill-on{color:#FBF7F0}
.rashfa-divider{width:1px;height:26px;background:rgba(43,24,16,.14);flex-shrink:0}
.rashfa-size-switch{display:flex;align-items:center;gap:4px;padding:3px;border-radius:999px;background:rgba(43,24,16,.06);flex-shrink:0}
.rashfa-size-switch button{border:0;background:transparent;color:#2B1810;font-weight:800;font-size:12px;padding:7px 11px;border-radius:999px;cursor:pointer;white-space:nowrap;font-family:inherit;transition:background .2s,color .2s;box-shadow:inset 0 0 0 0 transparent}
.rashfa-size-switch button.rashfa-size-on{background:#2E7D32;color:#fff;box-shadow:inset 0 0 0 2px rgba(255,255,255,.85)}
.rashfa-counter{display:flex;align-items:center;gap:7px;border:1px solid rgba(43,24,16,.14);background:rgba(255,253,249,.7);color:#2B1810;font-weight:900;font-size:12.5px;padding:9px 14px;border-radius:999px;cursor:pointer;font-family:inherit;white-space:nowrap;transition:background .25s}
.rashfa-counter-full{background:#2E7D32;color:#fff;border-color:#2E7D32}
.rashfa-mango-dot{width:8px;height:8px;border-radius:50%;background:#FF7A1A;animation:rashfa-dot 1.6s ease-in-out infinite}
.rashfa-counter-full .rashfa-mango-dot{background:#FFD9B8}
.rashfa-back{display:flex;align-items:center;gap:4px;border:0;background:transparent;color:#725D52;font-weight:800;font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap}

/* --- mobile header --- */
.rashfa-mheader{margin:12px 12px 0;height:52px;border-radius:999px;display:flex;align-items:center;justify-content:space-between;padding-inline:16px;flex-shrink:0}
.rashfa-mheader-end{display:flex;align-items:center;gap:8px}
.rashfa-icon-btn{width:34px;height:34px;border-radius:50%;border:1px solid rgba(43,24,16,.12);background:rgba(255,253,249,.7);color:#2B1810;display:flex;align-items:center;justify-content:center;cursor:pointer}
.rashfa-counter-sm{padding:7px 11px;font-size:12px}
.rashfa-mpills{display:flex;align-items:center;gap:8px;padding:10px 12px 2px;flex-shrink:0}
.rashfa-mpills .rashfa-pills{flex:1;overflow-x:auto;justify-content:flex-start}
.rashfa-mpills .rashfa-pill{padding:7px 12px}
.rashfa-mpills .rashfa-pill-on{background:#2B1810;color:#FBF7F0}
.rashfa-search-row{padding:8px 12px 0;flex-shrink:0}
.rashfa-search-input{width:100%;padding:10px 14px;border-radius:999px;border:1px solid rgba(43,24,16,.16);background:#fff;font-weight:700;font-size:16px;color:#2B1810;font-family:inherit;outline:none}
.rashfa-search-input:focus{border-color:#2E7D32}

/* --- stage / shelves --- */
.rashfa-stage{flex:1 1 auto;display:flex;align-items:center;min-height:0;padding:6px 24px 18px}
.rashfa-stage-mobile{align-items:flex-start;padding:4px 12px 14px}
.rashfa-shelf{display:flex;gap:20px;align-items:flex-end;overflow-x:auto;width:100%;padding:26px 4px 10px}
.rashfa-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px 12px;width:100%;padding-top:14px}
.rashfa-item{position:relative;display:flex;flex-direction:column;align-items:center}
.rashfa-capsule-row{display:flex;flex-direction:column;align-items:center;gap:5px;margin-bottom:8px;min-height:52px;justify-content:flex-end}
.rashfa-micro{border-radius:999px;padding:6px 11px;font-size:11.5px;font-weight:800;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.rashfa-status{border-radius:999px;padding:4px 10px;font-size:11px;font-weight:900;white-space:nowrap}
.rashfa-status-in{background:#2E7D32;color:#fff;box-shadow:0 4px 12px -4px rgba(46,125,50,.55)}
.rashfa-status-cue{background:rgba(255,122,26,.14);color:#C2570A;border:1px solid rgba(255,122,26,.45);animation:rashfa-dot 1.6s ease-in-out infinite}
.rashfa-status-badge{background:#2B1810;color:#FBF7F0}
.rashfa-canister{position:relative;border:0;background:transparent;padding:0;cursor:pointer;transition:transform .3s cubic-bezier(.32,.72,.24,1)}
.rashfa-canister img{width:100%;height:190px;object-fit:cover;border-radius:18px;display:block;box-shadow:0 22px 30px -16px rgba(43,24,16,.35)}
.rashfa-canister-mobile img{height:150px}
.rashfa-item-shadow{display:block;width:72%;height:10px;margin:8px auto 0;border-radius:50%;background:rgba(43,24,16,.22);filter:blur(6px);transition:transform .3s,opacity .3s}
@media (hover:hover) and (pointer:fine){
  .rashfa-item:hover .rashfa-canister{transform:translateY(-8px) scale(1.03)}
  .rashfa-item:hover .rashfa-item-shadow{transform:scaleX(1.12);opacity:.55}
}
.rashfa-recoil{animation:rashfa-recoil .14s ease-out}
.rashfa-ledge{width:104%;height:12px;border-radius:999px;background:linear-gradient(180deg,#FFFFFF 0%,#EFE9DF 65%,#E0D7C9 100%);box-shadow:0 6px 14px -6px rgba(43,24,16,.35);margin-top:-4px;position:relative}
.rashfa-add{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;align-items:center;gap:4px;border-radius:999px;padding:8px 16px;font-weight:900;font-size:13px;color:#2B1810;cursor:pointer;font-family:inherit;min-height:44px;min-width:44px;white-space:nowrap}
.rashfa-add:disabled{opacity:.45;cursor:default}
.rashfa-add:active{transform:translate(-50%,-50%) scale(.94)}

/* --- tasting notes popover --- */
.rashfa-pop-backdrop{position:fixed;inset:0;z-index:30;background:transparent}
.rashfa-popover{position:fixed;z-index:35;width:min(264px,calc(100vw - 16px));max-height:calc(100dvh - 16px);overflow-y:auto;box-sizing:border-box;border-radius:18px;padding:14px;background:linear-gradient(135deg,rgba(255,253,249,.96),rgba(246,240,230,.92));box-shadow:0 24px 48px -16px rgba(43,24,16,.35);animation:rashfa-fade-up .22s ease-out}
.rashfa-pop-close{position:absolute;top:4px;inset-inline-end:4px;width:44px;height:44px;min-width:44px;min-height:44px;border-radius:50%;border:0;background:rgba(43,24,16,.08);color:#2B1810;display:flex;align-items:center;justify-content:center;cursor:pointer}
.rashfa-pop-name{font-weight:900;font-size:15px;margin:0 0 2px;padding-inline-end:26px}
.rashfa-pop-en{font-size:10.5px;letter-spacing:.16em;font-weight:800;color:#725D52;margin:0 0 10px;text-transform:uppercase}
.rashfa-pop-rows{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;font-size:12px;font-weight:700;margin:0 0 10px}
.rashfa-pop-rows dt{color:#725D52}
.rashfa-pop-rows dd{margin:0;font-weight:800}
.rashfa-pop-tip{font-size:12px;font-weight:700;color:#2E7D32;background:rgba(46,125,50,.11);border-radius:10px;padding:8px 10px;margin:0 0 10px}
.rashfa-pop-add{width:100%;border:0;border-radius:999px;padding:10px;background:#2B1810;color:#FBF7F0;font-weight:900;font-size:12.5px;cursor:pointer;font-family:inherit}
.rashfa-pop-add:disabled{opacity:.45;cursor:default}

/* --- desktop tray --- */
.rashfa-tray{margin:0 24px 20px;border-radius:24px;padding:14px 18px 16px;flex-shrink:0}
.rashfa-reward{display:flex;align-items:center;gap:12px;margin-bottom:12px}
.rashfa-mile{font-size:11.5px;font-weight:900;padding:6px 11px;border-radius:999px;background:rgba(43,24,16,.06);color:#725D52;white-space:nowrap}
.rashfa-mile-on{background:rgba(46,125,50,.11);color:#2E7D32}
.rashfa-reward-badge{position:relative;background:rgba(255,122,26,.14);color:#C2570A}
.rashfa-reward-badge.rashfa-mile-on{background:#2E7D32;color:#fff}
.rashfa-progress{flex:1;height:8px;border-radius:999px;background:rgba(43,24,16,.1);overflow:hidden;min-width:60px}
.rashfa-progress-fill{height:100%;width:100%;border-radius:999px;transform-origin:right;transition:transform .5s cubic-bezier(.32,.72,.24,1)}
[dir="ltr"] .rashfa-progress-fill{transform-origin:left}
.rashfa-progress-slim{height:6px}
.rashfa-confetti{position:absolute;inset:0;pointer-events:none}
.rashfa-confetti-speck{position:absolute;left:50%;top:50%;width:7px;height:7px;border-radius:2px;animation:rashfa-confetti .62s ease-out forwards}
.rashfa-tray-main{display:flex;align-items:stretch;gap:18px}
.rashfa-slots{flex:1;display:flex;align-items:center;justify-content:center;gap:12px;min-width:0}
.rashfa-slot{position:relative;width:96px;height:112px;flex-shrink:0;border-radius:16px;background:#EFE9DF;border:1px solid rgba(43,24,16,.08);box-shadow:inset 0 3px 8px rgba(43,24,16,.14),inset 0 -1px 0 rgba(255,255,255,.7);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:8px 6px;transition:transform .32s cubic-bezier(.32,.72,.24,1)}
.rashfa-slot-empty{border-style:dashed;border-width:1.5px;border-color:rgba(43,24,16,.18);background:rgba(239,233,223,.6);box-shadow:none}
.rashfa-slot-bonus{border:2px dashed #2E7D32;background:rgba(46,125,50,.06);animation:rashfa-breathe 1.8s ease-in-out infinite}
.rashfa-slot-img{width:58px;height:58px;border-radius:12px;overflow:hidden;box-shadow:0 8px 16px -8px rgba(43,24,16,.4);flex-shrink:0}
.rashfa-slot-img img{width:100%;height:100%;object-fit:cover;display:block}
.rashfa-settle{animation:rashfa-settle .4s cubic-bezier(.32,.72,.24,1)}
.rashfa-slot-label{font-size:10px;font-weight:800;text-align:center;line-height:1.25;max-width:100%;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.rashfa-free-pill{position:absolute;top:-11px;inset-inline-start:50%;transform:translateX(50%);background:linear-gradient(135deg,#2E7D32,#FF7A1A);color:#fff;font-size:10px;font-weight:900;padding:3px 8px;border-radius:999px;white-space:nowrap;box-shadow:0 6px 14px -4px rgba(46,125,50,.6);z-index:2}
[dir="ltr"] .rashfa-free-pill{transform:translateX(-50%)}
.rashfa-pop-anim{animation:rashfa-pop .45s cubic-bezier(.32,.72,.24,1)}
.rashfa-slot-x{position:absolute;top:5px;inset-inline-start:5px;width:20px;height:20px;border-radius:50%;border:0;background:rgba(43,24,16,.75);color:#FBF7F0;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:2}
.rashfa-removing{animation:rashfa-remove .18s ease-in forwards}
.rashfa-ripple{position:absolute;inset:6px;border-radius:12px;border:2px solid rgba(46,125,50,.5);pointer-events:none;animation:rashfa-ripple .32s ease-out forwards}
.rashfa-slot-gift{font-size:22px;line-height:1}
.rashfa-slot-bonus-label{font-size:10.5px;font-weight:900;color:#2E7D32;text-align:center;line-height:1.3}
.rashfa-slot-num{font-size:15px;font-weight:900;color:rgba(43,24,16,.3)}
.rashfa-summary{width:228px;flex-shrink:0;display:flex;flex-direction:column;gap:7px;border-inline-start:1px solid rgba(43,24,16,.1);padding-inline-start:18px}
.rashfa-total-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-weight:800;font-size:13px}
.rashfa-total-row strong{font-size:20px;font-weight:900}
.rashfa-ship-row{font-size:11.5px;font-weight:800;color:#2E7D32}
.rashfa-cta{position:relative;overflow:hidden;border:0;border-radius:999px;padding:13px 18px;font-weight:900;font-size:14.5px;cursor:pointer;font-family:inherit;box-shadow:0 12px 24px -10px rgba(43,24,16,.5);transition:transform .2s}
.rashfa-cta:active{transform:scale(.96)}
.rashfa-cta:disabled{opacity:.5;cursor:default}
.rashfa-cta-pulse{animation:rashfa-dot 1.6s ease-in-out infinite}
.rashfa-celebrate::after{content:'';position:absolute;top:0;bottom:0;width:40%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.55),transparent);animation:rashfa-sheen .7s ease forwards}
.rashfa-hint{font-size:11px;font-weight:700;color:#725D52;margin:0;text-align:center}

/* --- mobile pinned tray --- */
.rashfa-mtray{position:sticky;bottom:0;margin:0 12px calc(12px + env(safe-area-inset-bottom,0px));border-radius:20px;padding:10px 12px;z-index:20}
.rashfa-mtray-strip{display:flex;align-items:center;gap:8px;font-size:11.5px;font-weight:900;color:#C2570A;margin-bottom:8px}
.rashfa-mtray-strip .rashfa-progress{height:6px}
.rashfa-mtray-slots{display:flex;gap:8px;margin-bottom:10px}
.rashfa-mini-slot{position:relative;width:46px;height:46px;border-radius:12px;background:#EFE9DF;border:1px solid rgba(43,24,16,.08);box-shadow:inset 0 2px 5px rgba(43,24,16,.14);overflow:hidden;flex-shrink:0;padding:0;cursor:pointer}
.rashfa-mini-slot img{width:100%;height:100%;object-fit:cover;display:block}
.rashfa-mini-slot-bonus{border:1.5px dashed #2E7D32;background:rgba(46,125,50,.06);display:flex;align-items:center;justify-content:center;font-size:18px;animation:rashfa-breathe 1.8s ease-in-out infinite}
.rashfa-mini-slot-empty{border-style:dashed;border-color:rgba(43,24,16,.18);background:rgba(239,233,223,.6);box-shadow:none;display:flex;align-items:center;justify-content:center;color:rgba(43,24,16,.3);font-weight:900;font-size:13px}
.rashfa-mini-x{position:absolute;inset:0;background:rgba(43,24,16,.72);color:#fff;border:0;display:flex;align-items:center;justify-content:center;cursor:pointer}
.rashfa-mtray .rashfa-cta{width:100%;padding:13px;font-size:14px}

/* --- checkout panel (desktop drawer / mobile bottom sheet) --- */
.rashfa-backdrop{position:fixed;inset:0;background:rgba(43,24,16,.55);opacity:0;pointer-events:none;transition:opacity .3s;z-index:40}
.rashfa-backdrop.rashfa-open{opacity:.65;pointer-events:auto}
.rashfa-panel{position:fixed;z-index:50;background:linear-gradient(160deg,#FDFBF7,#F5EFE6);border:1px solid rgba(255,255,255,.8);box-shadow:0 32px 64px -20px rgba(43,24,16,.5);display:flex;flex-direction:column;visibility:hidden;transition:transform .38s cubic-bezier(.32,.72,.24,1),visibility 0s .38s}
.rashfa-panel.rashfa-open{visibility:visible;transition:transform .38s cubic-bezier(.32,.72,.24,1),visibility 0s 0s}
.rashfa-drawer{top:0;bottom:0;left:0;width:min(460px,94vw);transform:translateX(-105%);border-radius:0 24px 24px 0}
.rashfa-drawer.rashfa-open{transform:translateX(0)}
.rashfa-sheet{left:0;right:0;bottom:0;height:84dvh;border-radius:24px 24px 0 0;transform:translateY(105%)}
.rashfa-sheet.rashfa-open{transform:translateY(0)}
.rashfa-drag{display:flex;justify-content:center;padding:10px 0 2px;cursor:grab;touch-action:none;flex-shrink:0}
.rashfa-drag span{width:44px;height:5px;border-radius:999px;background:rgba(43,24,16,.25)}
.rashfa-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:14px 18px 10px;flex-shrink:0}
.rashfa-panel-head h2{margin:0;font-size:17px;font-weight:900}
.rashfa-save-cap{display:inline-block;margin-top:5px;background:rgba(46,125,50,.11);color:#2E7D32;font-size:11.5px;font-weight:900;padding:4px 10px;border-radius:999px}
.rashfa-close-pill{border:1px solid rgba(43,24,16,.16);background:rgba(255,253,249,.8);color:#2B1810;font-weight:800;font-size:12px;padding:8px 13px;border-radius:999px;cursor:pointer;font-family:inherit;white-space:nowrap}
.rashfa-panel-body{flex:1;overflow-y:auto;padding:0 18px 20px;display:flex;flex-direction:column;gap:14px}
.rashfa-packed-strip{display:flex;gap:8px;align-items:center;overflow-x:auto;padding:10px;border-radius:16px;background:#EFE9DF;scrollbar-width:none}
.rashfa-packed-strip::-webkit-scrollbar{display:none}
.rashfa-packed-thumb{position:relative;width:56px;height:56px;border-radius:12px;overflow:hidden;flex-shrink:0;box-shadow:0 6px 14px -6px rgba(43,24,16,.4)}
.rashfa-packed-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.rashfa-packed-free{position:absolute;inset-inline:0;bottom:0;background:rgba(46,125,50,.92);color:#fff;font-size:9px;font-weight:900;text-align:center;padding:2px 0}
.rashfa-packed-empty{width:56px;height:56px;border-radius:12px;border:1.5px dashed rgba(43,24,16,.22);flex-shrink:0;display:flex;align-items:center;justify-content:center;color:rgba(43,24,16,.35);font-weight:900}
.rashfa-pay{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.rashfa-pay-card{position:relative;text-align:start;border:1.5px solid rgba(43,24,16,.14);background:rgba(255,253,249,.75);border-radius:16px;padding:12px;cursor:pointer;font-family:inherit;color:#2B1810;display:flex;flex-direction:column;gap:3px;transition:border-color .2s,background .2s}
.rashfa-pay-card strong{font-size:13px;font-weight:900}
.rashfa-pay-card span{font-size:11px;font-weight:700;color:#725D52}
.rashfa-pay-card b{font-size:15px;font-weight:900;margin-top:2px}
.rashfa-pay-on{border-color:#2E7D32;background:rgba(46,125,50,.09)}
.rashfa-pay-prepaid.rashfa-pay-on{border-width:2px}
.rashfa-pay-badge{position:absolute;top:-9px;inset-inline-start:10px;background:#FF7A1A;color:#fff;font-size:10px;font-weight:900;padding:3px 8px;border-radius:999px;box-shadow:0 4px 10px -3px rgba(255,122,26,.7)}
.rashfa-prepaid-strip{display:grid;grid-template-rows:0fr;transition:grid-template-rows .24s ease}
.rashfa-prepaid-strip.rashfa-open{grid-template-rows:1fr}
.rashfa-prepaid-inner{overflow:hidden;min-height:0}
.rashfa-prepaid-card{border:1px solid rgba(46,125,50,.3);background:rgba(46,125,50,.06);border-radius:14px;padding:10px 12px;display:flex;flex-direction:column;gap:9px}
.rashfa-method-pills{display:flex;gap:6px}
.rashfa-method-pills button{flex:1;border:1px solid rgba(43,24,16,.16);background:rgba(255,253,249,.8);border-radius:999px;padding:8px;font-weight:900;font-size:12px;cursor:pointer;font-family:inherit;color:#2B1810}
.rashfa-method-pills button.rashfa-on{background:#2E7D32;color:#fff;border-color:#2E7D32}
.rashfa-handle-row{display:flex;align-items:center;gap:8px}
.rashfa-handle-row code{flex:1;background:#2B1810;color:#FBF7F0;border-radius:10px;padding:9px 11px;font-size:13px;font-weight:800;text-align:center}
.rashfa-handle-row button{display:flex;align-items:center;gap:5px;border:1px solid rgba(43,24,16,.16);background:rgba(255,253,249,.9);border-radius:999px;padding:8px 12px;font-weight:900;font-size:12px;cursor:pointer;font-family:inherit;color:#2B1810}
.rashfa-micro-note{font-size:11px;font-weight:700;color:#725D52;margin:0;text-align:center}
.rashfa-whisk{display:flex;align-items:center;gap:10px;border:1px solid rgba(43,24,16,.12);background:rgba(255,253,249,.7);border-radius:16px;padding:10px}
.rashfa-whisk img{width:52px;height:52px;border-radius:12px;object-fit:cover;flex-shrink:0}
.rashfa-whisk-text{flex:1;min-width:0}
.rashfa-whisk-text strong{display:block;font-size:12.5px;font-weight:900}
.rashfa-whisk-text span{font-size:11px;font-weight:700;color:#725D52}
.rashfa-whisk b{font-size:13px;font-weight:900;white-space:nowrap}
.rashfa-whisk button{border:0;border-radius:999px;padding:9px 14px;background:#2B1810;color:#FBF7F0;font-weight:900;font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap}
.rashfa-whisk button.rashfa-whisk-on{background:#2E7D32}
.rashfa-form{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.rashfa-form-stack{grid-template-columns:1fr}
.rashfa-form label{display:block;font-size:12px;font-weight:800;color:#2B1810}
.rashfa-form input,.rashfa-form select,.rashfa-form .sketch-select-trigger{width:100%;margin-top:5px;padding:11px 12px;border-radius:12px;border:1px solid rgba(43,24,16,.2);background:#fff;font-weight:700;font-size:16px;color:#2B1810;font-family:inherit;outline:none;box-sizing:border-box}
.rashfa-form input:focus,.rashfa-form select:focus,.rashfa-form .sketch-select-trigger:focus{border-color:#2E7D32}
.rashfa-err{display:block;font-size:11px;font-weight:800;color:#B3261E;margin-top:4px}
.rashfa-err-center{text-align:center}
.rashfa-cta-big{width:100%;padding:15px;font-size:15px}
.rashfa-receipt{display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px;padding:22px 6px;animation:rashfa-fade-up .35s ease-out}
.rashfa-receipt-check{width:56px;height:56px;border-radius:50%;background:#2E7D32;color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 12px 24px -8px rgba(46,125,50,.6)}
.rashfa-receipt h3{margin:0;font-size:17px;font-weight:900}
.rashfa-receipt p{margin:0;font-size:12.5px;font-weight:700;color:#725D52;line-height:1.7}
.rashfa-receipt p b{color:#2B1810}
.rashfa-receipt-box{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}
.rashfa-receipt-box img{width:52px;height:52px;border-radius:12px;object-fit:cover;box-shadow:0 6px 14px -6px rgba(43,24,16,.4)}
.rashfa-wa{display:flex;align-items:center;gap:7px;background:#2E7D32;color:#fff;border-radius:999px;padding:11px 18px;font-weight:900;font-size:13px;text-decoration:none}
.rashfa-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:#725D52;font-weight:800;padding:40px 16px;text-align:center}
.rashfa-empty button{border:0;border-radius:999px;padding:10px 18px;background:#2B1810;color:#FBF7F0;font-weight:900;font-size:12.5px;cursor:pointer;font-family:inherit}

/* --- flight ghost --- */
.rashfa-ghost{position:fixed;z-index:60;pointer-events:none;border-radius:16px;overflow:hidden;box-shadow:0 18px 34px -12px rgba(43,24,16,.35)}
.rashfa-ghost img{width:100%;height:100%;object-fit:cover;display:block}

/* --- keyframes (GPU transform / opacity only) --- */
@keyframes rashfa-dot{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.55;transform:scale(.8)}}
@keyframes rashfa-breathe{0%,100%{box-shadow:0 0 0 0 rgba(46,125,50,.28)}50%{box-shadow:0 0 0 7px rgba(255,122,26,0)}}
@keyframes rashfa-pop{0%{transform:translateX(50%) scale(0)}60%{transform:translateX(50%) scale(1.12)}100%{transform:translateX(50%) scale(1)}}
@keyframes rashfa-settle{0%{transform:scaleX(1.08) scaleY(.86)}60%{transform:scaleX(1) scaleY(1.03)}100%{transform:scale(1)}}
@keyframes rashfa-ripple{0%{transform:scale(.6);opacity:.35}100%{transform:scale(1.4);opacity:0}}
@keyframes rashfa-recoil{0%{transform:scale(1)}40%{transform:scale(.94)}100%{transform:scale(1)}}
@keyframes rashfa-confetti{0%{transform:translate(0,0) scale(1) rotate(0deg);opacity:1}100%{transform:translate(var(--dx),var(--dy)) scale(.3) rotate(120deg);opacity:0}}
@keyframes rashfa-sheen{0%{transform:translateX(-120%)}100%{transform:translateX(120%)}}
@keyframes rashfa-fade-up{0%{opacity:0;transform:translateY(8px)}100%{opacity:1;transform:translateY(0)}}
@keyframes rashfa-remove{0%{transform:translateY(0) scale(1);opacity:1}100%{transform:translateY(-18px) scale(.7);opacity:0}}
@media (prefers-reduced-motion: reduce){
  .rashfa-root *,.rashfa-root *::before,.rashfa-root *::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}
}
`;

// ---------------------------------------------------------------------------
// Parabolic drop-in flight (shelf -> box slot, 460ms, WAAPI).
// X travels linearly while Y follows a gravity arc (up 42px, then down
// into the slot), rotating -10deg and scaling 1 -> 0.56. The ghost
// unmounts on finish, exactly as the miniature reveals in the slot.
// ---------------------------------------------------------------------------

function FlightGhost({
  ghost,
  onDone,
}: {
  ghost: FlightGhostState;
  onDone: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const anim = el.animate(
      [
        {
          transform: 'translate(0px, 0px) rotate(0deg) scale(1)',
          opacity: 1,
          offset: 0,
        },
        {
          transform: `translate(${ghost.dx * 0.45}px, ${
            ghost.dy * 0.25 - 42
          }px) rotate(-10deg) scale(0.78)`,
          opacity: 1,
          offset: 0.25,
        },
        {
          transform: `translate(${ghost.dx}px, ${ghost.dy}px) rotate(0deg) scale(0.56)`,
          opacity: 0.92,
          offset: 1,
        },
      ],
      { duration: 460, easing: 'ease-out', fill: 'forwards' },
    );
    anim.onfinish = onDone;
    return () => {
      anim.cancel();
    };
  }, [ghost, onDone]);

  return (
    <div
      ref={ref}
      className="rashfa-ghost"
      style={{ left: ghost.x, top: ghost.y, width: ghost.w, height: ghost.h }}
    >
      <SmartStoreImage src={ghost.src} alt="" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// RashfaDispenser
// ---------------------------------------------------------------------------

export const RashfaDispenser: React.FC<RashfaDispenserProps> = (props) => {
  const { st } = useStoreLanguage();
  const { instapayNumber: INSTAPAY_NUMBER, vodafoneCashNumber: VODAFONE_CASH_NUMBER, whatsappHref } = useStoreContactNumbers(); // M2: merchant own / demo synthetic
  const {
    products,
    accent,
    onAccText,
    formatPrice,
    layout,
    onCodSubmit,
    storeName,
    onBackToHome,
  } = props;
  const isMobile = layout === 'mobile';

  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );

  // --- box state (internal; the box IS the cart for Rashfa) ---
  const [packed, setPacked] = useState<string[]>(() => [
    ...RASHFA_CONFIG.preseed,
  ]);
  const [boxSize, setBoxSize] = useState<4 | 6>(4);
  const [filter, setFilter] = useState('الكل');
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [payment, setPayment] = useState<'cod' | 'prepaid'>('cod');
  const [prepaidMethod, setPrepaidMethod] = useState<'instapay' | 'vodafone'>(
    'instapay',
  );
  const [whisk, setWhisk] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [popover, setPopover] = useState<{
    id: string;
    x: number;
    y: number;
    /** VIS-2: flip below the anchor when there is no room above. */
    below: boolean;
  } | null>(null);
  const [ghost, setGhost] = useState<FlightGhostState | null>(null);
  const [landedSlot, setLandedSlot] = useState<number | null>(null);
  const [removingSlot, setRemovingSlot] = useState<number | null>(null);
  const [recoilId, setRecoilId] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [mobileRemoveIdx, setMobileRemoveIdx] = useState<number | null>(null);
  const [fields, setFields] = useState<CodFields>({
    name: '',
    phone: '',
    governorate: GOVERNORATES[0],
    address: '',
  });
  const [errors, setErrors] = useState<{
    name?: string;
    phone?: string;
    address?: string;
  }>({});
  const checkoutA11y = useCheckoutA11y();
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ orderId: string } | null>(null);

  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const imgRefs = useRef(new Map<string, HTMLImageElement>());
  const pillRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const pillWrapRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startY: number; dy: number } | null>(null);
  const pendingRef = useRef<{ id: string; slot: number } | null>(null);
  const [pillInd, setPillInd] = useState({ left: 0, width: 0, ready: false });

  // --- lookups ---
  const byId = useMemo(() => {
    const m = new Map<string, CustomProduct>();
    products.forEach((p) => m.set(p.id, p));
    return m;
  }, [products]);

  // Featured five (config order) first, then the 15 pool top-ups.
  const featured = useMemo(
    () =>
      RASHFA_CONFIG.items
        .map((it) => byId.get(it.productId))
        .filter((p): p is CustomProduct => !!p),
    [byId],
  );
  const extras = useMemo(
    () =>
      products.filter(
        (p) => !RASHFA_CONFIG.items.some((it) => it.productId === p.id),
      ),
    [products],
  );
  const { tabs: categoryTabs, active: activeFilter } = useMemo(
    () =>
      deriveActiveCategories(products, {
        selected: filter,
        preferredOrder: CATEGORIES,
      }),
    [products, filter],
  );
  const visible = useMemo(() => {
    const all = [...featured, ...extras];
    let list = filterByActiveCategory(all, activeFilter);
    const q = query.trim();
    if (q) list = list.filter((p) => p.name.includes(q));
    return list;
  }, [featured, extras, activeFilter, query]);

  // --- box math (bonus-slot free) ---
  const rule = boxSize === 4 ? RASHFA_CONFIG.box4 : RASHFA_CONFIG.box6;
  const isFull = packed.length >= rule.size;
  const bonusStart = rule.size - rule.freeCount;
  const isBonusSlot = (i: number) => isFull && i >= bonusStart;
  const priceOf = (id: string) => byId.get(id)?.price ?? 0;
  const paidSum = packed.reduce(
    (s, id, i) => s + (isBonusSlot(i) ? 0 : priceOf(id)),
    0,
  );
  const freeValue = packed.reduce(
    (s, id, i) => s + (isBonusSlot(i) ? priceOf(id) : 0),
    0,
  );
  const freeShip = packed.length >= rule.freeShipAt;
  const { settings: merchantSettings } = useShippingSettings();
  const shipping = codShipping(paidSum, undefined, freeShip, {
    governorate: fields.governorate,
    settings: merchantSettings,
  });
  const whiskPrice = whisk ? RASHFA_CONFIG.whiskUpsell.price : 0;
  // COD total (box default): paid sum + whisk + shipping (0 once 2+).
  const gross = paidSum + whiskPrice + shipping;
  // Prepaid: -5% on the box total INCLUDING the whisk upsell.
  const prepaidTotal = Math.round(
    gross * (1 - RASHFA_CONFIG.prepaidDiscountPct / 100),
  );
  const savePrepaid = gross - prepaidTotal;
  const total = payment === 'prepaid' ? prepaidTotal : gross;
  const remaining = rule.size - packed.length;
  const progress = rule.size > 0 ? packed.length / rule.size : 0;
  const remainingText =
    remaining === 1
      ? 'باقي قطعة واحدة'
      : remaining === 2
        ? 'باقي قطعتين'
        : `باقي ${remaining} قطع`;

  // --- reward-unlock micro-celebration (3/4 -> 4/4) ---
  const wasFullRef = useRef(isFull);
  useEffect(() => {
    const was = wasFullRef.current;
    wasFullRef.current = isFull;
    if (isFull && !was && !reducedMotion) {
      setCelebrate(true);
      const t = window.setTimeout(() => setCelebrate(false), 750);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [isFull, reducedMotion]);

  // --- sliding flavor-pill indicator (measured positions) ---
  useLayoutEffect(() => {
    const idx = categoryTabs.indexOf(activeFilter);
    const el = pillRefs.current[idx];
    if (el) {
      setPillInd({ left: el.offsetLeft, width: el.offsetWidth, ready: true });
    }
  }, [activeFilter, categoryTabs, isMobile, visible.length]);

  // --- desktop pointer specular caustic (CSS vars, zero re-renders) ---
  const handleSpecular = (e: React.PointerEvent<HTMLElement>) => {
    if (!window.matchMedia('(pointer: fine)').matches) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--lg-x', `${e.clientX - r.left}px`);
    el.style.setProperty('--lg-y', `${e.clientY - r.top}px`);
  };

  // --- add to box (with parabolic flight) ---
  const handleGhostDone = useCallback(() => {
    const pending = pendingRef.current;
    pendingRef.current = null;
    setGhost(null);
    if (!pending) return;
    setPacked((prev) => [...prev, pending.id]);
    setLandedSlot(pending.slot);
    window.setTimeout(
      () => setLandedSlot((cur) => (cur === pending.slot ? null : cur)),
      450,
    );
  }, []);

  const handleAdd = (p: CustomProduct) => {
    if (isFull || ghost) return;
    const slot = packed.length;
    const imgEl = imgRefs.current.get(p.id);
    const slotEl = slotRefs.current[slot];
    setRecoilId(p.id);
    window.setTimeout(
      () => setRecoilId((cur) => (cur === p.id ? null : cur)),
      160,
    );
    if (reducedMotion || !imgEl || !slotEl) {
      setPacked((prev) => [...prev, p.id]);
      setLandedSlot(slot);
      window.setTimeout(
        () => setLandedSlot((cur) => (cur === slot ? null : cur)),
        450,
      );
      return;
    }
    const s = imgEl.getBoundingClientRect();
    const t = slotEl.getBoundingClientRect();
    const endW = s.width * 0.56;
    const endH = s.height * 0.56;
    pendingRef.current = { id: p.id, slot };
    setGhost({
      src: p.imageUrl,
      x: s.left,
      y: s.top,
      w: s.width,
      h: s.height,
      dx: t.left + t.width / 2 - endW / 2 - s.left,
      dy: t.top + t.height / 2 - endH / 2 - s.top,
    });
  };

  // --- remove from a slot (pop up + fade, then shift) ---
  const handleRemove = (idx: number) => {
    if (removingSlot !== null) return;
    setRemovingSlot(idx);
    window.setTimeout(() => {
      setPacked((prev) => prev.filter((_, i) => i !== idx));
      setRemovingSlot(null);
      setMobileRemoveIdx(null);
    }, 180);
  };

  // --- box size morph (keeps already-packed flavors) ---
  const handleBoxSize = (size: 4 | 6) => {
    if (size === boxSize) return;
    setBoxSize(size);
    setPacked((prev) => (prev.length > size ? prev.slice(0, size) : prev));
  };

  // --- copy handle / number ---
  const copyHandle = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(key);
    window.setTimeout(
      () => setCopied((cur) => (cur === key ? null : cur)),
      1600,
    );
  };

  // --- order lines + discount note + submit ---
  const buildLines = (): CodLineInput[] => {
    const map = new Map<string, CodLineInput>();
    packed.forEach((id, i) => {
      const p = byId.get(id);
      if (!p) return;
      const free = isBonusSlot(i);
      const key = `${id}:${free ? 'free' : 'paid'}`;
      const ex = map.get(key);
      if (ex) ex.qty += 1;
      else
        map.set(key, {
          product: p,
          size: '',
          color: '',
          qty: 1,
          unitPrice: free ? 0 : p.price,
        });
    });
    const lines = [...map.values()];
    if (whisk) {
      lines.push({
        product: RASHFA_CONFIG.whiskUpsell,
        size: '',
        color: '',
        qty: 1,
        unitPrice: RASHFA_CONFIG.whiskUpsell.price,
      });
    }
    return lines;
  };

  const discountNote = useMemo(() => {
    const bonus = isFull ? ` • ${rule.headline}` : '';
    if (payment === 'prepaid') {
      const method =
        prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش';
      return `الدفع: ${method} (-5%) — وفّر ${formatPrice(savePrepaid)}${bonus}`;
    }
    return `الدفع عند الاستلام${bonus}`;
  }, [payment, prepaidMethod, savePrepaid, isFull, rule, formatPrice]);

  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const submitOrder = async () => {
    const phone = fields.phone.replace(/\s/g, '');
    // L3 shared bounds + Rashfa's stricter Egyptian-mobile rule.
    const errs: { name?: string; phone?: string; address?: string } =
      validateCheckoutFields({
        name: fields.name,
        phone: fields.phone,
        address: fields.address,
      });
    if (!/^01[0-9]{9}$/.test(phone))
      errs.phone = 'رقم موبايل مصري صحيح يبدأ بـ 01 (11 رقم)';
    setErrors(errs);
    checkoutA11y.setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;
    if (packed.length === 0) {
      setFormError('البوكس فاضي — أضف قطعة واحدة على الأقل');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await onCodSubmit(
        {
          name: fields.name.trim(),
          phone,
          governorate: fields.governorate,
          address: fields.address.trim(),
        },
        { lines: buildLines(), total, discountNote },
      );
      if (res.ok && res.orderId) setReceipt({ orderId: res.orderId });
      else setFormError(res.error ?? 'تعذر إرسال الطلب — حاول مرة أخرى');
    } catch {
      setFormError('تعذر إرسال الطلب — حاول مرة أخرى');
    } finally {
      setSubmitting(false);
    }
  };

  // --- mobile bottom-sheet drag to dismiss ---
  const onDragStart = (e: React.PointerEvent) => {
    dragRef.current = { startY: e.clientY, dy: 0 };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onDragMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    d.dy = Math.max(0, e.clientY - d.startY);
    if (sheetRef.current)
      sheetRef.current.style.transform = `translateY(${d.dy}px)`;
  };
  const onDragEnd = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (sheetRef.current) sheetRef.current.style.transform = '';
    if (d.dy > 120) setDrawerOpen(false);
  };

  const openPopover = (p: CustomProduct, anchor: HTMLElement | null) => {
    if (popover?.id === p.id) {
      setPopover(null);
      return;
    }
    const r = anchor?.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // VIS-2 viewport clamp: width shrinks on narrow phones, x never
    // goes negative (vw-272 did), and the popover flips below the
    // anchor instead of sliding off the top edge (translateY(-100%)
    // from a near-top anchor). Estimated height ~300px; CSS also
    // caps max-height with internal scroll as the backstop.
    const width = Math.min(264, Math.max(0, vw - 16));
    const x = r
      ? Math.min(Math.max(8, r.left + r.width / 2 - width / 2), Math.max(8, vw - width - 8))
      : 8;
    const estHeight = 300;
    const below = r ? r.top - 8 - estHeight < 8 && vh - r.bottom > r.top : false;
    const y = r
      ? below
        ? Math.min(r.bottom + 8, Math.max(8, vh - 8))
        : Math.min(Math.max(8 + estHeight, r.top - 8), Math.max(8 + estHeight, vh - 8))
      : 8 + estHeight;
    setPopover({ id: p.id, x, y, below });
  };

  // --- shelf item (standing container on a ceramic ledge) ---
  const renderShelfItem = (p: CustomProduct) => {
    const count = packed.filter((id) => id === p.id).length;
    const inBox = count > 0;
    const isBonusCue = !isFull && packed.length === rule.size - 1 && !inBox;
    const note = RASHFA_CONFIG.items.find((it) => it.productId === p.id);
    return (
      <div
        key={p.id}
        className="rashfa-item"
        style={
          isMobile ? { width: '100%' } : { width: 176, flexShrink: 0 }
        }
      >
        <div className="rashfa-capsule-row">
          <span
            className="rashfa-liquid rashfa-micro"
            onPointerMove={handleSpecular}
          >
            {p.name} • {formatPrice(p.price)}
          </span>
          {inBox ? (
            <span className="rashfa-status rashfa-status-in">
              في البوكس ✓{count > 1 ? ` ×${count}` : ''}
            </span>
          ) : isBonusCue ? (
            <span className="rashfa-status rashfa-status-cue">
              اختارها مجاناً ↓
            </span>
          ) : p.badge ? (
            <span className="rashfa-status rashfa-status-badge">{p.badge}</span>
          ) : null}
        </div>
        <button
          type="button"
          className={`rashfa-canister ${
            isMobile ? 'rashfa-canister-mobile' : ''
          } ${recoilId === p.id ? 'rashfa-recoil' : ''}`}
          onClick={(e) => openPopover(p, e.currentTarget)}
          aria-label={`تفاصيل ${p.name}`}
        >
          <SmartStoreImage
            ref={(el) => {
              if (el) imgRefs.current.set(p.id, el);
              else imgRefs.current.delete(p.id);
            }}
            src={p.imageUrl}
            alt={p.name}
            loading="lazy"
          />
          <span className="rashfa-item-shadow" />
        </button>
        <div className="rashfa-ledge">
          <button
            type="button"
            className="rashfa-liquid rashfa-add"
            disabled={isFull || ghost !== null}
            onClick={() => handleAdd(p)}
            onPointerMove={handleSpecular}
          >
            <Plus size={15} strokeWidth={3} /> أضف
          </button>
        </div>
        {popover?.id === p.id && note && (
          <div
            className="rashfa-popover"
            style={{
              left: popover.x,
              top: popover.y,
              transform: popover.below ? undefined : 'translateY(-100%)',
            }}
          >
            <button
              type="button"
              className="rashfa-pop-close"
              onClick={() => setPopover(null)}
              aria-label={st('إغلاق')}
            >
              <X size={14} />
            </button>
            <p className="rashfa-pop-name">{note.nameAr}</p>
            <p className="rashfa-pop-en">{note.nameEn}</p>
            <dl className="rashfa-pop-rows">
              <dt>المنشأ</dt>
              <dd>{note.origin}</dd>
              <dt>الدرجة</dt>
              <dd>{note.grade}</dd>
              <dt>الوزن</dt>
              <dd>{note.weight}</dd>
            </dl>
            <p className="rashfa-pop-tip">{note.tip}</p>
            <button
              type="button"
              className="rashfa-pop-add"
              disabled={isFull || ghost !== null}
              onClick={() => {
                setPopover(null);
                handleAdd(p);
              }}
            >
              + أضف إلى البوكس — {formatPrice(p.price)}
            </button>
          </div>
        )}
      </div>
    );
  };

  // --- one box slot (desktop tray) ---
  const renderSlot = (i: number) => {
    const id = packed[i];
    const p = id ? byId.get(id) : undefined;
    const bonus = isBonusSlot(i);
    const isEmptyBonus = !p && i >= bonusStart;
    const removing = removingSlot === i;
    const landed = landedSlot === i;
    return (
      <div
        key={i}
        ref={(el) => {
          slotRefs.current[i] = el;
        }}
        className={`rashfa-slot ${
          !p
            ? isEmptyBonus
              ? 'rashfa-slot-bonus'
              : 'rashfa-slot-empty'
            : ''
        } ${removing ? 'rashfa-removing' : ''}`}
      >
        {p ? (
          <>
            <div className={`rashfa-slot-img ${landed ? 'rashfa-settle' : ''}`}>
              <SmartStoreImage src={p.imageUrl} alt={p.name} />
            </div>
            <span className="rashfa-slot-label">{p.name}</span>
            {bonus && (
              <span
                className={`rashfa-free-pill ${
                  celebrate ? 'rashfa-pop-anim' : ''
                }`}
              >
                مجاناً 🎁
              </span>
            )}
            <button
              type="button"
              className="rashfa-slot-x"
              onClick={() => handleRemove(i)}
              aria-label={`إزالة ${p.name}`}
            >
              <X size={12} strokeWidth={3} />
            </button>
            {landed && <span className="rashfa-ripple" />}
          </>
        ) : isEmptyBonus ? (
          <>
            <span className="rashfa-slot-gift">🎁</span>
            <span className="rashfa-slot-bonus-label">
              اختر القطعة الـ {i + 1} مجاناً!
            </span>
          </>
        ) : (
          <span className="rashfa-slot-num">{i + 1}</span>
        )}
      </div>
    );
  };

  const progressFillStyle: React.CSSProperties = {
    transform: `scaleX(${progress})`,
    background: isFull
      ? '#2E7D32'
      : 'linear-gradient(90deg,#2E7D32,#FF7A1A)',
  };

  const confetti = celebrate ? (
    <span className="rashfa-confetti" aria-hidden="true">
      {CONFETTI.map((c, i) => (
        <span
          key={i}
          className="rashfa-confetti-speck"
          style={
            {
              '--dx': `${c.dx}px`,
              '--dy': `${c.dy}px`,
              background: c.color,
            } as React.CSSProperties
          }
        />
      ))}
    </span>
  ) : null;

  // --- desktop header ---
  const renderDesktopHeader = () => (
    <header
      className="rashfa-liquid rashfa-header"
      onPointerMove={handleSpecular}
    >
      <MerchantLogoMark size={34} />
      <div className="rashfa-logo" data-paradigm-wordmark>
        <div className="rashfa-logo-line">
          <span className="rashfa-logo-ar">رَشفة</span>
          <span className="rashfa-logo-sep">//</span>
          <span className="rashfa-logo-en">RASHFA</span>
          <span className="rashfa-live-dot" aria-hidden="true" />
        </div>
        <span className="rashfa-logo-sub">مختبر القهوة والماتشا</span>
      </div>
      <div className="rashfa-header-center">
        <div className="rashfa-pills" ref={pillWrapRef}>
          <span
            className="rashfa-pill-ind"
            style={{
              transform: `translateX(${pillInd.left}px)`,
              width: pillInd.width,
              opacity: pillInd.ready ? 1 : 0,
            }}
          />
          {categoryTabs.map((c, i) => (
            <button
              key={c}
              ref={(el) => {
                pillRefs.current[i] = el;
              }}
              type="button"
              className={`rashfa-pill ${activeFilter === c ? 'rashfa-pill-on' : ''}`}
              onClick={() => setFilter(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <span className="rashfa-divider" aria-hidden="true" />
        <div className="rashfa-size-switch" role="group" aria-label="حجم البوكس">
          <button
            type="button"
            className={boxSize === 4 ? 'rashfa-size-on' : ''}
            onClick={() => handleBoxSize(4)}
          >
            بوكس 4 قطع
          </button>
          <button
            type="button"
            className={boxSize === 6 ? 'rashfa-size-on' : ''}
            onClick={() => handleBoxSize(6)}
          >
            بوكس 6 قطع
          </button>
        </div>
      </div>
      <button
        type="button"
        className={`rashfa-counter ${isFull ? 'rashfa-counter-full' : ''}`}
        onClick={() => setDrawerOpen(true)}
      >
        بوكس التجميع [{packed.length}/{rule.size}]{isFull ? ' 🎁' : ''}
        <span className="rashfa-mango-dot" aria-hidden="true" />
      </button>
      {onBackToHome && (
        <button type="button" className="rashfa-back" onClick={onBackToHome}>
          <ArrowRight size={16} /> رجوع
        </button>
      )}
    </header>
  );

  // --- mobile header + filter row ---
  const renderMobileHeader = () => (
    <>
      <header
        className="rashfa-liquid rashfa-mheader"
        onPointerMove={handleSpecular}
      >
        <MerchantLogoMark size={34} />
        <div className="rashfa-logo-line" data-paradigm-wordmark>
          <span className="rashfa-logo-ar">رَشفة</span>
          <span className="rashfa-logo-sep">//</span>
          <span className="rashfa-logo-en">RASHFA</span>
          <span className="rashfa-live-dot" aria-hidden="true" />
        </div>
        <div className="rashfa-mheader-end">
          <button
            type="button"
            className="rashfa-icon-btn"
            onClick={() => setShowSearch((s) => !s)}
            aria-label={st('بحث')}
          >
            <Search size={17} />
          </button>
          <button
            type="button"
            className={`rashfa-counter rashfa-counter-sm ${
              isFull ? 'rashfa-counter-full' : ''
            }`}
            onClick={() => setDrawerOpen(true)}
          >
            [{packed.length}/{rule.size}]{isFull ? ' 🎁' : ''}
          </button>
        </div>
      </header>
      {showSearch && (
        <div className="rashfa-search-row">
          <input
            className="rashfa-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث عن نكهة…"
            aria-label={st('بحث عن نكهة')}
          />
        </div>
      )}
      <div className="rashfa-mpills">
        <div className="rashfa-pills rashfa-scroll-row">
          {categoryTabs.map((c) => { const f = { label: c === 'الكل' ? c : (MOBILE_FILTERS.find((m) => m.value === c)?.label ?? c), value: c }; return (
            <button
              key={f.value}
              type="button"
              className={`rashfa-pill ${
                activeFilter === f.value ? 'rashfa-pill-on' : ''
              }`}
              onClick={() => setFilter(f.value)}
            >
              {f.label}
            </button>
          ); })}
        </div>
        <div className="rashfa-size-switch rashfa-size-sm">
          <button
            type="button"
            className={boxSize === 4 ? 'rashfa-size-on' : ''}
            onClick={() => handleBoxSize(4)}
          >
            4 قطع
          </button>
          <button
            type="button"
            className={boxSize === 6 ? 'rashfa-size-on' : ''}
            onClick={() => handleBoxSize(6)}
          >
            6 قطع
          </button>
        </div>
      </div>
    </>
  );

  // --- desktop live box tray ---
  const renderDesktopTray = () => (
    <footer
      className="rashfa-liquid rashfa-tray"
      onPointerMove={handleSpecular}
    >
      <div className="rashfa-reward">
        <span className={`rashfa-mile ${freeShip ? 'rashfa-mile-on' : ''}`}>
          {freeShip ? (
            <>
              <Truck size={12} style={{ verticalAlign: '-1px' }} /> شحن مجاني
              (تم الفتح)
            </>
          ) : (
            'شحن مجاني عند قطعتين'
          )}
        </span>
        <div className="rashfa-progress">
          <div className="rashfa-progress-fill" style={progressFillStyle} />
        </div>
        <span
          className={`rashfa-mile rashfa-reward-badge ${
            isFull ? 'rashfa-mile-on' : ''
          }`}
        >
          {isFull
            ? `🎉 مبروك! تم فتح ${rule.headline} + شحن مجاني`
            : `🎁 ${rule.headline} (${remainingText})`}
          {confetti}
        </span>
      </div>
      <div className="rashfa-tray-main">
        <div className="rashfa-slots">
          {Array.from({ length: rule.size }).map((_, i) => renderSlot(i))}
        </div>
        <div className="rashfa-summary">
          <div className="rashfa-total-row">
            <span>الإجمالي:</span>
            <strong>
              <CountUp value={gross} format={formatPrice} />
            </strong>
          </div>
          <div className="rashfa-ship-row">
            {freeShip ? '✓ الشحن مجاني' : `الشحن: ${formatPrice(shipping)}`}
            {whisk ? ` • + مضرب ${formatPrice(whiskPrice)}` : ''}
          </div>
          <button
            type="button"
            className={`rashfa-cta ${
              celebrate ? 'rashfa-celebrate' : ''
            } ${isFull ? 'rashfa-cta-pulse' : ''}`}
            style={{ backgroundColor: accent, color: onAccText }}
            onClick={() => setDrawerOpen(true)}
          >
            إتمام البوكس ←
          </button>
          {!isFull && (
            <p className="rashfa-hint">أضف قطعة مجانية قبل الإتمام!</p>
          )}
          <p className="rashfa-hint">دفع عند الاستلام أو إنستا باي (-5%)</p>
        </div>
      </div>
    </footer>
  );

  // --- mobile pinned tray ---
  const renderMobileTray = () => (
    <div
      className="rashfa-liquid rashfa-mtray"
      onPointerMove={handleSpecular}
    >
      <div className="rashfa-mtray-strip">
        <span>
          {isFull ? `🎉 ${rule.headline}` : `🎁 ${remainingText} مجاناً!`}
        </span>
        <div className="rashfa-progress rashfa-progress-slim">
          <div className="rashfa-progress-fill" style={progressFillStyle} />
        </div>
      </div>
      <div className="rashfa-mtray-slots">
        {Array.from({ length: rule.size }).map((_, i) => {
          const id = packed[i];
          const p = id ? byId.get(id) : undefined;
          const isEmptyBonus = !p && i >= bonusStart;
          const selected = mobileRemoveIdx === i;
          return (
            <button
              key={i}
              type="button"
              ref={(el) => {
                slotRefs.current[i] = el as unknown as HTMLDivElement | null;
              }}
              className={`rashfa-mini-slot ${
                !p
                  ? isEmptyBonus
                    ? 'rashfa-mini-slot-bonus'
                    : 'rashfa-mini-slot-empty'
                  : ''
              }`}
              onClick={() => {
                if (!p) return;
                setMobileRemoveIdx(selected ? null : i);
              }}
              aria-label={p ? p.name : `خانة ${i + 1} فارغة`}
            >
              {p ? (
                <>
                  <SmartStoreImage src={p.imageUrl} alt={p.name} />
                  {selected && (
                    <span
                      className="rashfa-mini-x"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemove(i);
                      }}
                      role="button"
                      aria-label={`إزالة ${p.name}`}
                    >
                      <X size={16} strokeWidth={3} />
                    </span>
                  )}
                </>
              ) : isEmptyBonus ? (
                '🎁'
              ) : (
                i + 1
              )}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className={`rashfa-cta ${celebrate ? 'rashfa-celebrate' : ''}`}
        style={{ backgroundColor: accent, color: onAccText }}
        onClick={() => setDrawerOpen(true)}
      >
        {isFull
          ? `إتمام البوكس المجاني — ${formatPrice(gross)} ←`
          : `أكمل البوكس — ${formatPrice(gross)} ←`}
      </button>
    </div>
  );

  // --- checkout panel body (shared by desktop drawer + mobile sheet) ---
  const renderPanelBody = () => {
    if (receipt) {
      const methodLabel =
        prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش';
      const waText =         `تأكيد تحويل بوكس رَشفة — طلب ${receipt.orderId}`;
      return (
        <div className="rashfa-receipt">
          <span className="rashfa-receipt-check">
            <Check size={26} strokeWidth={3} />
          </span>
          <h3>تم استلام طلبك بنجاح</h3>
          <p>
            رقم الطلب: <b dir="ltr">{receipt.orderId}</b>
          </p>
          <div className="rashfa-receipt-box">
            {packed.map((id, i) => {
              const p = byId.get(id);
              return p ? (
                <SmartStoreImage key={`${id}-${i}`} src={p.imageUrl} alt={p.name} />
              ) : null;
            })}
          </div>
          <p>
            {payment === 'prepaid'
              ? `تم اختيار الدفع المسبق (${methodLabel}) — أرسل سكرين التحويل على واتساب للتأكيد وهنجهز بوكسك بأولوية شحن.`
              : 'الدفع عند الاستلام — هنتواصل معاك للتأكيد قبل الشحن.'}
          </p>
          {payment === 'prepaid' && (
            <a
              className="rashfa-wa"
              href={whatsappHref(waText)}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle size={16} /> إرسال سكرين التحويل واتساب
            </a>
          )}
          <button
            type="button"
            className="rashfa-close-pill"
            onClick={() => {
              setDrawerOpen(false);
              setReceipt(null);
            }}
          >
            إغلاق
          </button>
        </div>
      );
    }

    const handleValue =
      prepaidMethod === 'instapay' ? INSTAPAY_NUMBER : VODAFONE_CASH_NUMBER;
    return (
      <>
        {/* packed box strip */}
        <div className="rashfa-packed-strip">
          {Array.from({ length: rule.size }).map((_, i) => {
            const id = packed[i];
            const p = id ? byId.get(id) : undefined;
            if (!p) {
              return (
                <span key={i} className="rashfa-packed-empty">
                  {i + 1}
                </span>
              );
            }
            return (
              <span key={`${id}-${i}`} className="rashfa-packed-thumb">
                <SmartStoreImage src={p.imageUrl} alt={p.name} />
                {isBonusSlot(i) && (
                  <span className="rashfa-packed-free">0 ج.م 🎁</span>
                )}
              </span>
            );
          })}
          {freeValue > 0 && (
            <span className="rashfa-save-cap">
              وفّرت {formatPrice(freeValue)} + شحن مجاني ✓
            </span>
          )}
        </div>

        {/* payment switcher */}
        <div className="rashfa-pay">
          <button
            type="button"
            className={`rashfa-pay-card ${
              payment === 'cod' ? 'rashfa-pay-on' : ''
            }`}
            onClick={() => setPayment('cod')}
          >
            <strong>الدفع عند الاستلام</strong>
            <span>ادفع كاش للمندوب</span>
            <b>{formatPrice(gross)}</b>
          </button>
          <button
            type="button"
            className={`rashfa-pay-card rashfa-pay-prepaid ${
              payment === 'prepaid' ? 'rashfa-pay-on' : ''
            }`}
            onClick={() => setPayment('prepaid')}
          >
            <span className="rashfa-pay-badge">خصم فوري 5%</span>
            <strong>إنستا باي / فودافون كاش</strong>
            <span>
              وفر {formatPrice(savePrepaid)} إضافية + أولوية شحن
            </span>
            <b>{formatPrice(prepaidTotal)}</b>
          </button>
        </div>
        <div
          className={`rashfa-prepaid-strip ${
            payment === 'prepaid' ? 'rashfa-open' : ''
          }`}
        >
          <div className="rashfa-prepaid-inner">
            <div className="rashfa-prepaid-card">
              <div className="rashfa-method-pills">
                <button
                  type="button"
                  className={prepaidMethod === 'instapay' ? 'rashfa-on' : ''}
                  onClick={() => setPrepaidMethod('instapay')}
                >
                  InstaPay
                </button>
                <button
                  type="button"
                  className={prepaidMethod === 'vodafone' ? 'rashfa-on' : ''}
                  onClick={() => setPrepaidMethod('vodafone')}
                >
                  Vodafone Cash
                </button>
              </div>
              <div className="rashfa-handle-row">
                <code dir="ltr">{handleValue}</code>
                <button
                  type="button"
                  onClick={() => copyHandle(handleValue, prepaidMethod)}
                >
                  <Copy size={14} />
                  {copied === prepaidMethod ? 'تم النسخ ✓' : 'نسخ'}
                </button>
              </div>
              <p className="rashfa-micro-note">
                رفع سكرين التحويل الآن أو إرسالها على واتساب بعد التأكيد
              </p>
            </div>
          </div>
        </div>

        {/* whisk upsell */}
        <div className="rashfa-whisk">
          <SmartStoreImage
            src={RASHFA_CONFIG.whiskUpsell.imageUrl}
            alt={RASHFA_CONFIG.whiskUpsell.name}
          />
          <div className="rashfa-whisk-text">
            <strong>أضف مضرب ماتشا خيزران</strong>
            <span>{RASHFA_CONFIG.whiskUpsell.description}</span>
          </div>
          <b>{formatPrice(RASHFA_CONFIG.whiskUpsell.price)}</b>
          <button
            type="button"
            className={whisk ? 'rashfa-whisk-on' : ''}
            onClick={() => setWhisk((w) => !w)}
          >
            {whisk ? '✓ تمت الإضافة' : '+ أضف'}
          </button>
        </div>

        {/* 1-step order form */}
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submitOrder();
          }}
        >
        <div className={`rashfa-form ${isMobile ? 'rashfa-form-stack' : ''}`}>
          <label {...checkoutA11y.labelProps('name')}>
            الاسم الكامل
            <input
              type="text"
              value={fields.name} {...checkoutA11y.fieldProps('name', errors.name)} onBlur={(e) => setErrors((p) => ({ ...p, name: checkoutA11y.validateField('name', e.target.value) }))}
              onChange={(e) =>
                setFields((f) => ({ ...f, name: e.target.value }))
              }
              placeholder="ادخل اسمك بالكامل"
            />
            {errors.name && <span id={checkoutA11y.errorId('name')} role="alert" className="rashfa-err">{errors.name}</span>}
          </label>
          <label {...checkoutA11y.labelProps('phone')}>
            رقم الموبايل
            <input
              type="tel"
              dir="ltr"
              value={fields.phone} {...checkoutA11y.fieldProps('phone', errors.phone)} onBlur={(e) => setErrors((p) => ({ ...p, phone: checkoutA11y.validateField('phone', e.target.value) }))}
              onChange={(e) =>
                setFields((f) => ({ ...f, phone: e.target.value }))
              }
              placeholder="01xxxxxxxxx"
            />
            {errors.phone && (
              <span id={checkoutA11y.errorId('phone')} role="alert" className="rashfa-err">{errors.phone}</span>
            )}
          </label>
          <label {...checkoutA11y.labelProps('governorate')}>
            المحافظة
            <SketchSelect id={checkoutA11y.fieldId('governorate')} dataAttributes={{ 'data-checkout-field': 'governorate' }}
              value={fields.governorate}
              onChange={(v) => setFields((f) => ({ ...f, governorate: v }))}
              options={GOVERNORATES.map((g) => ({ value: g, label: g }))}
              theme="light"
              aria-label="المحافظة"
              menuFontFamily="var(--store-font-family, inherit)"
              accentColor={accent}
            />
          </label>
          <label {...checkoutA11y.labelProps('address')}>
            العنوان بالتفصيل
            <input
              type="text"
              value={fields.address} {...checkoutA11y.fieldProps('address', errors.address)} onBlur={(e) => setErrors((p) => ({ ...p, address: checkoutA11y.validateField('address', e.target.value) }))}
              onChange={(e) =>
                setFields((f) => ({ ...f, address: e.target.value }))
              }
              placeholder="اسم الشارع، رقم المبنى، الشقة"
            />
            {errors.address && (
              <span id={checkoutA11y.errorId('address')} role="alert" className="rashfa-err">{errors.address}</span>
            )}
          </label>
        </div>

        <button
          type="submit"
          className="rashfa-cta rashfa-cta-big"
          style={{ backgroundColor: accent, color: onAccText }}
          disabled={submitting || packed.length === 0 || !codTurnstileReady}
        >
          {submitting ? (
            'جاري إرسال الطلب...'
          ) : (
            <>
              تأكيد وإرسال البوكس —{' '}
              <CountUp value={total} format={formatPrice} /> ←
            </>
          )}
        </button>
        {formError && (
          <p className="rashfa-err rashfa-err-center">{formError}</p>
        )}
        <p className="rashfa-micro-note">
          شحن سريع خلال 24-48 ساعة • {storeName}
        </p>
        </form>
      </>
    );
  };

  return (
    <div className="rashfa-root" dir="rtl">
      <style>{RASHFA_CSS}</style>
      <div className="rashfa-grain" aria-hidden="true" />

      {isMobile ? renderMobileHeader() : renderDesktopHeader()}

      <main
        className={`rashfa-stage ${isMobile ? 'rashfa-stage-mobile' : ''}`}
      >
        {visible.length === 0 ? (
          <div className="rashfa-empty">
            <Gift size={28} />
            <span>لا توجد نكهات مطابقة — جرّب فلتر تاني</span>
            <button
              type="button"
              onClick={() => {
                setFilter('الكل');
                setQuery('');
              }}
            >
              عرض كل النكهات
            </button>
          </div>
        ) : isMobile ? (
          <div className="rashfa-grid">
            {visible.map((p) => renderShelfItem(p))}
          </div>
        ) : (
          <div className="rashfa-shelf rashfa-scroll-row">
            {visible.map((p) => renderShelfItem(p))}
          </div>
        )}
      </main>

      {isMobile ? renderMobileTray() : renderDesktopTray()}

      {popover && (
        <div
          className="rashfa-pop-backdrop"
          onClick={() => setPopover(null)}
        />
      )}

      {ghost && <FlightGhost ghost={ghost} onDone={handleGhostDone} />}

      <div
        className={`rashfa-backdrop ${drawerOpen ? 'rashfa-open' : ''}`}
        onClick={() => setDrawerOpen(false)}
      />
      <div
        ref={sheetRef}
        className={`rashfa-panel ${
          isMobile ? 'rashfa-sheet' : 'rashfa-drawer'
        } ${drawerOpen ? 'rashfa-open' : ''}`}
        role="dialog"
        aria-label="تأكيد البوكس"
        aria-hidden={!drawerOpen}
      >
        {isMobile && (
          <div
            className="rashfa-drag"
            onPointerDown={onDragStart}
            onPointerMove={onDragMove}
            onPointerUp={onDragEnd}
          >
            <span />
          </div>
        )}
        <div className="rashfa-panel-head">
          <div>
            <h2>
              تأكيد بوكس رَشفة ({packed.length}/{rule.size})
            </h2>
            {freeValue > 0 && (
              <span className="rashfa-save-cap">
                وفّرت {formatPrice(freeValue)} ✓
              </span>
            )}
          </div>
          <button
            type="button"
            className="rashfa-close-pill"
            onClick={() => setDrawerOpen(false)}
          >
            ✕ إغلاق
          </button>
        </div>
        <div className="rashfa-panel-body">{renderPanelBody()}</div>
      </div>
    </div>
  );
};
