// ChromaDeck — كروما // CHROMA (youth tech accessories).
// "3D Tactile Card-Stack / Swipe-to-Buy & 180° Flip Checkout".
//
// A 3D perspective deck of 6 tech products: swipe right to buy, swipe
// left to skip, tap to flip 180° into specs + 1-step quick checkout on
// the card back. The deck cycles infinitely.
//
// PAYMENT RECORDING NOTE: the tenant order flow always records
// paymentMethod 'cash_on_delivery' (handleCodSubmit in
// TenantLiveStore.tsx). A prepaid choice (InstaPay / Vodafone Cash,
// −5% via prepaidPrice()) is recorded in `notes` via discountNote, and
// the receipt is sent via WhatsApp after confirmation. Numbers via
// useStoreContactNumbers() — merchant own live, synthetic demo (M2).
//
// IMAGES: only product.imageUrl from props.products. No external URLs.

import React, { useEffect, useRef, useState } from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import {
  Check,
  Copy,
  Gift,
  MessageCircle,
  Minus,
  Plus,
  RotateCw,
  ShoppingCart,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import { deriveActiveCategories } from '../../lib/activeCategories';
import { CHROMA_CONFIG, prepaidPrice, type BundleResult } from '../templateFeatures';
import type {
  CodFields,
  CodLineInput,
  CodOrder,
  CodSubmitResult,
} from './CodQuickOrder';
import { useCodTurnstileGate } from './CodQuickOrder';
import { useCheckoutA11y } from './checkoutFieldA11y';
import { CountUp } from './CountUp';

import { SmartStoreImage } from './SmartStoreImage';
import { useStoreContactNumbers } from '../../lib/storeContact';
export interface ChromaDeckProps {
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

const GOVERNORATES = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'مطروح', 'الوادي الجديد', 'شمال سيناء', 'جنوب سيناء'];

// Preferred native order only — pills derive from resolved products.
const CATEGORIES = ['الكل', 'سماعات', 'ساعات ذكية', 'شواحن وكفرات', 'هدايا الشباب'];

// Real payment numbers only — never a placeholder handle/number.

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

interface FlightState {
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  go: boolean;
}

// ---------------------------------------------------------------------------
// Component-scoped CSS (chroma- prefixed; no shared-file edits).
// ---------------------------------------------------------------------------

const CHROMA_CSS = `
.chroma-root{position:relative;min-height:100dvh;display:flex;flex-direction:column;background:#0C0D12;color:#F5F7FA;overflow-x:clip;font-family:inherit}
.chroma-root-desktop{height:100dvh;overflow:hidden}
.chroma-root-mobile{min-height:100dvh;overflow-y:auto}
.chroma-root>*{position:relative;z-index:1}
.chroma-glow{position:absolute;inset:0;pointer-events:none;z-index:0;background:radial-gradient(520px 320px at 85% -5%,rgba(139,92,246,.28),transparent 65%),radial-gradient(460px 300px at 8% 12%,rgba(0,240,255,.16),transparent 65%),radial-gradient(560px 380px at 50% 108%,rgba(255,46,147,.16),transparent 65%)}
.chroma-glass{background:rgba(20,22,31,.72);backdrop-filter:blur(18px) saturate(160%);-webkit-backdrop-filter:blur(18px) saturate(160%);border:1px solid rgba(255,255,255,.12);box-shadow:0 18px 40px -18px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.08)}
.chroma-grad-border{background:linear-gradient(135deg,#8B5CF6,#00F0FF 45%,#FF2E93);padding:1.5px;border-radius:28px}
.chroma-grad-inner{background:#14161F;border-radius:26.5px;height:100%;overflow:hidden;display:flex;flex-direction:column}

/* --- header --- */
.chroma-header{margin:14px 20px 0;height:64px;border-radius:999px;display:flex;align-items:center;gap:14px;padding-inline:18px;flex-shrink:0}
.chroma-logo{display:flex;flex-direction:column;line-height:1.15;flex-shrink:0}
.chroma-logo-line{display:flex;align-items:center;gap:7px;font-weight:900;font-size:18px}
.chroma-logo-sep{opacity:.45;font-size:13px;font-weight:800}
.chroma-logo-en{letter-spacing:.14em;font-size:13px;font-weight:800}
.chroma-live-dot{width:8px;height:8px;border-radius:50%;background:#00F0FF;box-shadow:0 0 10px #00F0FF;animation:chroma-dot 1.6s ease-in-out infinite}
.chroma-logo-sub{font-size:10.5px;font-weight:700;color:rgba(245,247,250,.6)}
.chroma-header-center{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;min-width:0}
.chroma-pills{display:flex;align-items:center;gap:4px;padding:3px;border-radius:999px;background:rgba(245,247,250,.07)}
.chroma-pill{border:0;background:transparent;color:#F5F7FA;font-weight:800;font-size:12.5px;padding:7px 13px;border-radius:999px;cursor:pointer;white-space:nowrap;transition:background .25s,color .25s;font-family:inherit}
.chroma-pill-on{background:#F5F7FA;color:#0C0D12}
.chroma-cart-pill{display:flex;align-items:center;gap:7px;border:0;background:#F5F7FA;color:#0C0D12;font-weight:900;font-size:13px;padding:10px 15px;border-radius:999px;cursor:pointer;font-family:inherit;white-space:nowrap;flex-shrink:0;transition:transform .2s}
.chroma-cart-pill:active{transform:scale(.95)}
.chroma-cart-pill svg{width:16px;height:16px}
.chroma-back-btn{border:1px solid rgba(255,255,255,.16);background:transparent;color:#F5F7FA;font-weight:800;font-size:12px;padding:8px 12px;border-radius:999px;cursor:pointer;font-family:inherit;white-space:nowrap;flex-shrink:0}
.chroma-mheader{margin:12px 12px 0;height:52px;border-radius:999px;display:flex;align-items:center;justify-content:space-between;padding-inline:14px;flex-shrink:0}
.chroma-mheader-end{display:flex;align-items:center;gap:8px}
.chroma-cart-pill-sm{padding:8px 12px;font-size:12px}
.chroma-mpills{display:flex;gap:8px;padding:12px 12px 2px;flex-shrink:0;overflow-x:auto;scrollbar-width:none}
.chroma-mpills::-webkit-scrollbar{display:none}
.chroma-mpills .chroma-pills{flex-shrink:0}

/* --- stage / deck --- */
.chroma-stage{flex:1 1 auto;position:relative;display:flex;align-items:center;justify-content:center;perspective:1400px;min-height:0;padding:18px 12px 8px}
.chroma-stage-mobile{align-items:flex-start;padding-top:14px}
.chroma-bgcard{position:absolute;left:50%;top:50%;border:0;padding:0;cursor:pointer;text-align:right;color:#F5F7FA;will-change:transform,opacity;transition:transform .45s cubic-bezier(.32,.72,.24,1),opacity .45s}
.chroma-bgcard-inner{width:100%;height:100%;border-radius:26.5px;background:#14161F;border:1px solid rgba(255,255,255,.1);overflow:hidden;display:flex;flex-direction:column;padding:14px}
.chroma-bgcard-label{font-size:11px;font-weight:900;letter-spacing:.08em;color:rgba(245,247,250,.55);font-family:monospace}
.chroma-bgcard img{width:100%;height:56%;object-fit:cover;border-radius:16px;margin:10px 0;display:block}
.chroma-bgcard-name{font-weight:900;font-size:15px;line-height:1.3}
.chroma-bgcard-price{font-weight:900;font-size:13px;color:#00F0FF;margin-top:4px}
.chroma-drag{position:relative;z-index:3;touch-action:pan-y;user-select:none;-webkit-user-select:none;cursor:grab;will-change:transform,opacity}
.chroma-drag:active{cursor:grabbing}
.chroma-flip{position:relative;transform-style:preserve-3d;transition:transform .52s cubic-bezier(.32,.72,.24,1),width .52s cubic-bezier(.32,.72,.24,1)}
.chroma-flipping{transform:scale(1.04)}
.chroma-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden}
.chroma-face-back{transform:rotateY(180deg)}
.chroma-front-body{flex:1;display:flex;flex-direction:column;padding:18px 18px 16px;min-height:0}
.chroma-front-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.chroma-badge{display:inline-flex;align-items:center;gap:5px;background:linear-gradient(135deg,#FF2E93,#FFB800);color:#0C0D12;font-weight:900;font-size:12px;padding:6px 11px;border-radius:999px}
.chroma-counter{font-family:monospace;font-weight:800;font-size:13px;letter-spacing:.1em;color:rgba(245,247,250,.65)}
.chroma-hero-wrap{position:relative;flex:1;display:flex;align-items:center;justify-content:center;min-height:0;padding:8px 0}
.chroma-halo{position:absolute;width:280px;height:280px;border-radius:50%;background:radial-gradient(circle,rgba(0,240,255,.32),rgba(139,92,246,.22) 55%,transparent 72%);filter:blur(10px);pointer-events:none}
.chroma-hero-img{position:relative;width:min(78%,300px);aspect-ratio:1;object-fit:cover;border-radius:22px;display:block;box-shadow:0 30px 50px -20px rgba(0,0,0,.8);transform:rotate(-2deg)}
.chroma-title{font-weight:900;font-size:clamp(26px,2.6vw,36px);line-height:1.25;margin:0}
.chroma-hook{font-size:13px;font-weight:700;color:rgba(245,247,250,.65);margin:6px 0 0}
.chroma-price-row{display:flex;align-items:baseline;gap:10px;margin-top:12px}
.chroma-price{font-weight:900;font-size:26px;color:#00F0FF}
.chroma-was{font-weight:800;font-size:14px;color:rgba(245,247,250,.45);text-decoration:line-through}
.chroma-flip-hint{margin-top:auto;padding-top:14px;display:flex;align-items:center;justify-content:center;gap:7px;font-size:12.5px;font-weight:800;color:rgba(245,247,250,.75);background:transparent;border:0;cursor:pointer;font-family:inherit}
.chroma-flip-hint svg{width:15px;height:15px}
.chroma-stamp{position:absolute;top:38%;z-index:6;pointer-events:none;font-weight:900;font-size:15px;padding:9px 14px;border-radius:12px;border:2.5px solid;transition:opacity .15s;white-space:nowrap}
.chroma-stamp-add{right:14px;transform:rotate(-12deg);color:#00F0FF;border-color:#00F0FF;background:rgba(0,240,255,.1);box-shadow:0 0 24px rgba(0,240,255,.35)}
.chroma-stamp-skip{left:14px;transform:rotate(10deg);color:#FF2E93;border-color:#FF2E93;background:rgba(255,46,147,.1);box-shadow:0 0 24px rgba(255,46,147,.35)}

/* --- back face --- */
.chroma-back-body{flex:1;display:flex;flex-direction:column;gap:11px;padding:16px 18px;min-height:0;overflow-y:auto;scrollbar-width:thin}
.chroma-back-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.chroma-back-title{font-weight:900;font-size:13.5px}
.chroma-return-pill{display:inline-flex;align-items:center;gap:5px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#F5F7FA;font-weight:800;font-size:11.5px;padding:7px 11px;border-radius:999px;cursor:pointer;font-family:inherit;white-space:nowrap}
.chroma-return-pill svg{width:13px;height:13px}
.chroma-mini{display:flex;align-items:center;gap:10px}
.chroma-mini img{width:52px;height:52px;object-fit:cover;border-radius:12px;flex-shrink:0}
.chroma-mini-name{font-weight:900;font-size:14.5px;line-height:1.3}
.chroma-mini-cat{font-size:11.5px;font-weight:700;color:rgba(245,247,250,.55);margin-top:2px}
.chroma-specs{display:flex;flex-wrap:wrap;gap:6px}
.chroma-spec{font-size:11.5px;font-weight:800;padding:6px 10px;border-radius:999px;background:rgba(139,92,246,.16);border:1px solid rgba(139,92,246,.4);color:#DCD2FF;white-space:nowrap}
.chroma-opt{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:11px 13px;border-radius:14px;border:1.5px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#F5F7FA;font-weight:900;font-size:13px;cursor:pointer;font-family:inherit;text-align:right;transition:border-color .2s,background .2s}
.chroma-opt-on{border-color:#00F0FF;background:rgba(0,240,255,.1)}
.chroma-opt small{display:block;font-weight:700;font-size:11px;color:#00F0FF;margin-top:2px}
.chroma-opt-price{font-weight:900;font-size:14px;color:#00F0FF;white-space:nowrap}
.chroma-pay-row{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.chroma-pay-opt{padding:11px 10px;border-radius:14px;border:1.5px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#F5F7FA;font-weight:900;font-size:12.5px;cursor:pointer;font-family:inherit;text-align:center;transition:border-color .2s,background .2s}
.chroma-pay-opt-on{border-color:#8B5CF6;background:rgba(139,92,246,.16)}
.chroma-pay-opt small{display:block;font-weight:700;font-size:11px;color:#00F0FF;margin-top:3px}
.chroma-copy-strip{display:flex;align-items:center;gap:8px;padding:9px 11px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12)}
.chroma-copy-strip b{font-family:monospace;font-size:14px;letter-spacing:.06em;direction:ltr}
.chroma-copy-btn{margin-inline-start:auto;display:inline-flex;align-items:center;gap:5px;border:0;background:#F5F7FA;color:#0C0D12;font-weight:900;font-size:11.5px;padding:7px 11px;border-radius:999px;cursor:pointer;font-family:inherit;white-space:nowrap}
.chroma-copy-btn svg{width:13px;height:13px}
.chroma-pay-toggle{display:flex;gap:6px}
.chroma-pay-toggle button{flex:1;padding:7px 4px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:transparent;color:#F5F7FA;font-weight:800;font-size:11.5px;cursor:pointer;font-family:inherit}
.chroma-pay-toggle button.on{background:#F5F7FA;color:#0C0D12;border-color:#F5F7FA}
.chroma-form{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.chroma-field{display:flex;flex-direction:column;gap:4px;font-size:11.5px;font-weight:800}
.chroma-field input,.chroma-field select,.chroma-field .sketch-select-trigger{width:100%;padding:10px 11px;border-radius:12px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#F5F7FA;font-weight:700;font-size:16px;font-family:inherit;outline:none}
.chroma-field input:focus,.chroma-field select:focus,.chroma-field .sketch-select-trigger:focus{border-color:#00F0FF}
.chroma-field select option{color:#0C0D12}
.chroma-cta{width:100%;border:0;border-radius:999px;padding:14px;background:linear-gradient(135deg,#8B5CF6,#00F0FF);color:#0C0D12;font-weight:900;font-size:15px;cursor:pointer;font-family:inherit;transition:transform .15s,opacity .2s}
.chroma-cta:active{transform:scale(.97)}
.chroma-cta:disabled{opacity:.55;cursor:default}
.chroma-trust{text-align:center;font-size:11.5px;font-weight:700;color:rgba(245,247,250,.6)}
.chroma-error{font-size:12px;font-weight:800;color:#FF6B9D;text-align:center}
.chroma-receipt{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px 18px;text-align:center}
.chroma-receipt-check{width:56px;height:56px;border-radius:50%;display:flex;align-items:center;justify-content:center}
.chroma-receipt-check svg{width:28px;height:28px}
.chroma-receipt h3{margin:0;font-weight:900;font-size:19px}
.chroma-receipt p{margin:0;font-size:13px;font-weight:700;color:rgba(245,247,250,.7);line-height:1.7}
.chroma-wa-btn{display:inline-flex;align-items:center;gap:8px;border:0;border-radius:999px;padding:12px 18px;background:#25D366;color:#fff;font-weight:900;font-size:13.5px;cursor:pointer;font-family:inherit;text-decoration:none}
.chroma-wa-btn svg{width:17px;height:17px}
.chroma-ghost-btn{border:1px solid rgba(255,255,255,.2);background:transparent;color:#F5F7FA;font-weight:800;font-size:12.5px;padding:10px 16px;border-radius:999px;cursor:pointer;font-family:inherit}

/* --- dock --- */
.chroma-dock{display:flex;align-items:center;justify-content:center;gap:10px;padding:6px 12px 20px;flex-shrink:0}
.chroma-dock-pill{display:inline-flex;align-items:center;gap:7px;border:1px solid rgba(255,255,255,.16);background:rgba(20,22,31,.72);backdrop-filter:blur(14px);color:#F5F7FA;font-weight:900;font-size:13.5px;padding:12px 18px;border-radius:999px;cursor:pointer;font-family:inherit;transition:transform .15s}
.chroma-dock-pill:active{transform:scale(.94)}
.chroma-dock-pill svg{width:16px;height:16px}
.chroma-dock-add{background:linear-gradient(135deg,#8B5CF6,#00F0FF);color:#0C0D12;border-color:transparent}

/* --- cart drawer --- */
.chroma-backdrop{position:fixed;inset:0;z-index:40;background:rgba(0,0,0,.6);border:0;padding:0;cursor:pointer}
.chroma-drawer{position:fixed;z-index:41;top:0;bottom:0;left:0;width:420px;max-width:100vw;background:#14161F;color:#F5F7FA;border-inline-end:1px solid rgba(255,255,255,.12);box-shadow:24px 0 60px rgba(0,0,0,.5);display:flex;flex-direction:column;animation:chroma-slide-in .3s cubic-bezier(.32,.72,.24,1)}
.chroma-drawer-mobile{top:auto;left:0;right:0;bottom:0;width:100%;max-height:84dvh;border-radius:24px 24px 0 0;border:1px solid rgba(255,255,255,.12);border-bottom:0;animation:chroma-sheet-up .3s cubic-bezier(.32,.72,.24,1)}
.chroma-drawer-head{display:flex;align-items:center;justify-content:space-between;padding:16px 18px;border-bottom:1px solid rgba(255,255,255,.1);flex-shrink:0}
.chroma-drawer-head h3{margin:0;font-weight:900;font-size:16px}
.chroma-icon-btn{width:34px;height:34px;border-radius:50%;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#F5F7FA;display:flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0}
.chroma-icon-btn svg{width:16px;height:16px}
.chroma-drawer-body{flex:1;overflow-y:auto;padding:14px 18px;display:flex;flex-direction:column;gap:12px;min-height:0}
.chroma-progress-label{display:flex;justify-content:space-between;font-size:12px;font-weight:800;color:rgba(245,247,250,.75)}
.chroma-progress{height:8px;border-radius:999px;background:rgba(255,255,255,.1);overflow:hidden}
.chroma-progress-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#8B5CF6,#00F0FF);transition:width .4s}
.chroma-progress-gift{height:100%;border-radius:999px;background:linear-gradient(90deg,#FF2E93,#FFB800);transition:width .4s}
.chroma-line{display:flex;gap:11px;align-items:center;padding:10px;border-radius:16px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.09)}
.chroma-line img{width:56px;height:56px;object-fit:cover;border-radius:12px;flex-shrink:0}
.chroma-line-info{flex:1;min-width:0}
.chroma-line-name{font-weight:900;font-size:13.5px;line-height:1.3}
.chroma-line-price{font-size:12px;font-weight:800;color:#00F0FF;margin-top:3px}
.chroma-qty{display:flex;align-items:center;gap:2px}
.chroma-qty button{width:26px;height:26px;border-radius:50%;border:1px solid rgba(255,255,255,.2);background:transparent;color:#F5F7FA;display:flex;align-items:center;justify-content:center;cursor:pointer}
.chroma-qty button svg{width:13px;height:13px}
.chroma-qty b{min-width:22px;text-align:center;font-size:13px}
.chroma-remove{border:0;background:transparent;color:rgba(255,255,255,.5);cursor:pointer;padding:4px}
.chroma-remove svg{width:15px;height:15px}
.chroma-upsell{display:flex;align-items:center;gap:11px;padding:11px;border-radius:16px;border:1.5px dashed rgba(0,240,255,.5);background:rgba(0,240,255,.06)}
.chroma-upsell img{width:48px;height:48px;object-fit:cover;border-radius:10px;flex-shrink:0}
.chroma-upsell-name{font-weight:900;font-size:13px;line-height:1.3}
.chroma-upsell-price{font-size:12px;font-weight:800;color:#00F0FF;margin-top:2px}
.chroma-upsell-btn{margin-inline-start:auto;border:0;border-radius:999px;padding:9px 14px;background:#F5F7FA;color:#0C0D12;font-weight:900;font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap;flex-shrink:0}
.chroma-drawer-foot{padding:14px 18px 18px;border-top:1px solid rgba(255,255,255,.1);display:flex;flex-direction:column;gap:9px;flex-shrink:0}
.chroma-total-row{display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:800;color:rgba(245,247,250,.75)}
.chroma-total-row b{font-size:17px;color:#F5F7FA}
.chroma-empty{flex:1;display:flex;align-items:center;justify-content:center;text-align:center;font-weight:800;font-size:13.5px;color:rgba(245,247,250,.6);padding:30px 10px}

/* --- flight dot --- */
.chroma-flight{position:fixed;z-index:100;width:14px;height:14px;border-radius:50%;background:#00F0FF;box-shadow:0 0 18px #00F0FF,0 0 4px #fff;pointer-events:none;transition:transform .6s cubic-bezier(.32,.72,.24,1),opacity .6s}

@keyframes chroma-dot{0%,100%{opacity:1}50%{opacity:.35}}
@keyframes chroma-slide-in{from{transform:translateX(-100%)}to{transform:translateX(0)}}
@keyframes chroma-sheet-up{from{transform:translateY(100%)}to{transform:translateY(0)}}
@media (prefers-reduced-motion:reduce){
  .chroma-flip,.chroma-bgcard,.chroma-drag,.chroma-progress-fill,.chroma-progress-gift,.chroma-flight,.chroma-drawer{transition:none!important;animation:none!important}
  .chroma-live-dot{animation:none}
}
`;

export const ChromaDeck: React.FC<ChromaDeckProps> = ({
  products,
  currency,
  accent,
  onAccText,
  formatPrice,
  layout,
  cart,
  onAddToCart,
  onUpdateQty,
  onRemoveFromCart,
  bundleResult,
  cartSubtotal,
  shippingFee,
  grandTotal,
  freeShipThreshold,
  onCodSubmit,
  storeName,
  onBackToHome,
}) => {
  const { st } = useStoreLanguage();
  const { instapayNumber: INSTAPAY_NUMBER, vodafoneCashNumber: VODAFONE_CASH_NUMBER, whatsappHref } = useStoreContactNumbers(); // M2: merchant own / demo synthetic
  const isMobile = layout === 'mobile';
  const freeShipAt = freeShipThreshold ?? CHROMA_CONFIG.freeShippingThreshold;
  const deckTotal = CHROMA_CONFIG.deckItems.length;
  const deckTotalLabel = String(deckTotal).padStart(2, '0');

  // --- state (all hooks at the top) ---
  const [category, setCategory] = useState<string>('الكل');
  const [deck, setDeck] = useState<number[]>(() =>
    CHROMA_CONFIG.deckItems.map((_, i) => i),
  );
  const [flipped, setFlipped] = useState(false);
  const [flipping, setFlipping] = useState(false);
  const [bundleSel, setBundleSel] = useState<'single' | 'bundle'>('bundle');
  const [payment, setPayment] = useState<'cod' | 'prepaid'>('cod');
  const [prepaidMethod, setPrepaidMethod] = useState<'instapay' | 'vodafone'>(
    'instapay',
  );
  const [copied, setCopied] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [governorate, setGovernorate] = useState(GOVERNORATES[0]);
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [doneId, setDoneId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [flingDir, setFlingDir] = useState<'right' | 'left' | null>(null);
  const [flight, setFlight] = useState<FlightState | null>(null);

  // --- refs ---
  const cardRef = useRef<HTMLDivElement | null>(null);
  const cartBtnRef = useRef<HTMLButtonElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const dragRef = useRef({
    active: false,
    startX: 0,
    lastX: 0,
    lastT: 0,
    velX: 0,
    moved: 0,
  });
  const actionsRef = useRef({
    add: () => {},
    skip: () => {},
    flip: () => {},
    escape: () => {},
  });

  // --- lookups (products[0] fallback for any missing id) ---
  const productForId = (id: string): CustomProduct | undefined =>
    products.find((p) => p.id === id) ?? products[0];
  const productForDeckIndex = (idx: number): CustomProduct | undefined => {
    const item = CHROMA_CONFIG.deckItems[idx];
    return item ? productForId(item.productId) : undefined;
  };
  const deckProducts = CHROMA_CONFIG.deckItems
    .map((_, i) => productForDeckIndex(i))
    .filter((prod): prod is CustomProduct => Boolean(prod));
  const { tabs: categoryTabs, active: activeCategory } =
    deriveActiveCategories(deckProducts, {
      selected: category,
      preferredOrder: CATEGORIES,
    });

  const resetFrontState = () => {
    setFlipped(false);
    setFlipping(false);
    setBundleSel('bundle');
    setPayment('cod');
    setCopied(false);
    setDoneId(null);
    setError(null);
  };

  const triggerFlight = () => {
    const cardEl = cardRef.current;
    const cartEl = cartBtnRef.current;
    if (!cardEl || !cartEl) return;
    const c = cardEl.getBoundingClientRect();
    const b = cartEl.getBoundingClientRect();
    const x0 = c.left + c.width / 2;
    const y0 = c.top + c.height / 2;
    const x1 = b.left + b.width / 2;
    const y1 = b.top + b.height / 2;
    setFlight({ x0, y0, dx: x1 - x0, dy: y1 - y0, go: false });
    timersRef.current.push(
      window.setTimeout(() => setFlight((f) => (f ? { ...f, go: true } : f)), 30),
      window.setTimeout(() => setFlight(null), 750),
    );
  };

  const cycleDeck = () => {
    setDeck((prev) => (prev.length > 1 ? [...prev.slice(1), prev[0]] : prev));
    resetFrontState();
  };

  const doFling = (dir: 'right' | 'left') => {
    if (flingDir || flipped) return;
    setFlingDir(dir);
    timersRef.current.push(
      window.setTimeout(() => {
        if (dir === 'right') {
          const p = productForDeckIndex(deck[0]);
          if (p) {
            onAddToCart(p);
            triggerFlight();
          }
        }
        setDragX(0);
        setFlingDir(null);
        cycleDeck();
      }, 240),
    );
  };

  const flipTo = (v: boolean) => {
    setFlipped(v);
    setFlipping(true);
    timersRef.current.push(window.setTimeout(() => setFlipping(false), 540));
  };

  const applyCategory = (cat: string) => {
    setCategory(cat);
    const indices = CHROMA_CONFIG.deckItems
      .map((item, i) => ({ item, i }))
      .filter(
        ({ item, i }) =>
          cat === 'الكل' ||
          cat === 'هدايا الشباب' ||
          item.categoryId === cat ||
          productForDeckIndex(i)?.category === cat,
      )
      .map(({ i }) => i);
    setDeck(indices.length > 0 ? indices : CHROMA_CONFIG.deckItems.map((_, i) => i));
    resetFrontState();
    setDragX(0);
    setFlingDir(null);
  };

  const jumpTo = (pos: number) => {
    if (flipped || flingDir || pos <= 0) return;
    setDeck((prev) => [...prev.slice(pos), ...prev.slice(0, pos)]);
    resetFrontState();
    setDragX(0);
  };

  // --- keyboard: ArrowRight = add, ArrowLeft = skip, Space/Enter = flip,
  // Escape = flip back / close cart. Disabled while typing in a field. ---
  actionsRef.current = {
    add: () => doFling('right'),
    skip: () => doFling('left'),
    flip: () => flipTo(!flipped),
    escape: () => {
      if (flipped) flipTo(false);
      else if (cartOpen) setCartOpen(false);
    },
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      const a = actionsRef.current;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        a.add();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        a.skip();
      } else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        a.flip();
      } else if (e.key === 'Escape') {
        a.escape();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(
    () => () => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
    },
    [],
  );

  // --- drag (pointer events, velocity from move timestamps) ---
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (flipped || flingDir) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      lastX: e.clientX,
      lastT: performance.now(),
      velX: 0,
      moved: 0,
    };
    setDragging(true);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active) return;
    const now = performance.now();
    const dt = Math.max(1, now - d.lastT);
    d.velX = ((e.clientX - d.lastX) / dt) * 1000;
    d.lastX = e.clientX;
    d.lastT = now;
    const x = e.clientX - d.startX;
    d.moved = Math.max(d.moved, Math.abs(x));
    setDragX(x);
  };
  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active) return;
    d.active = false;
    setDragging(false);
    const x = e.clientX - d.startX;
    const v = d.velX;
    setDragX(0);
    if (x > 95 || v > 480) doFling('right');
    else if (x < -95 || v < -480) doFling('left');
  };
  const cancelDrag = () => {
    dragRef.current.active = false;
    setDragging(false);
    setDragX(0);
  };

  // --- guard: no products at all ---
  if (products.length === 0) {
    return (
      <div dir="rtl" className="chroma-root">
        <style>{CHROMA_CSS}</style>
        <div className="chroma-glow" />
        <div className="chroma-empty">لا توجد منتجات متاحة حالياً في متجر كروما.</div>
      </div>
    );
  }

  // --- front card + totals ---
  const frontIdx = deck[0] ?? 0;
  const frontItem = CHROMA_CONFIG.deckItems[frontIdx];
  const frontProduct = productForDeckIndex(frontIdx) ?? products[0];
  const isHero = frontItem.productId === 'chroma-1';
  const standProduct = productForId('chroma-5');
  const heroBundle = CHROMA_CONFIG.heroBundle;
  const baseTotal =
    isHero && bundleSel === 'bundle' ? heroBundle.bundlePrice : frontProduct.price;
  const prepaidTotal = prepaidPrice(baseTotal, CHROMA_CONFIG.prepaidDiscountPct);
  const displayTotal = payment === 'prepaid' ? prepaidTotal : baseTotal;
  const prepaidSave = baseTotal - prepaidTotal;
  const compareAt =
    frontProduct.originalPrice ??
    (frontProduct.id === 'chroma-1' ? 1890 : undefined);

  const discountNoteParts: string[] = [];
  if (isHero && bundleSel === 'bundle') {
    discountNoteParts.push(
      `باقة كروما: ${heroBundle.bundleLabelAr} — وفر ${heroBundle.bundleSave} ج.م + شحن مجاني`,
    );
  }
  if (payment === 'prepaid') {
    discountNoteParts.push(
      `دفع مسبق (إنستاباي / فودافون كاش) −5% — وفر ${prepaidSave} ج.م إضافية + أولوية شحن`,
    );
  }
  const discountNote =
    discountNoteParts.length > 0 ? discountNoteParts.join(' • ') : undefined;

  // Lines always sum EXACTLY to displayTotal (bundle saving sits on the
  // stand line; prepaid saving sits on the stand line for bundles, and on
  // the single line for single products).
  const orderLines: CodLineInput[] =
    isHero && bundleSel === 'bundle'
      ? [
          { product: frontProduct, size: '', color: '', qty: 1, unitPrice: heroBundle.singlePrice },
          {
            product: standProduct ?? frontProduct,
            size: '',
            color: '',
            qty: 1,
            unitPrice: displayTotal - heroBundle.singlePrice,
          },
        ]
      : [{ product: frontProduct, size: '', color: '', qty: 1, unitPrice: displayTotal }];

  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const checkoutA11y = useCheckoutA11y();
  const submitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || doneId) return;
    const digits = phone.replace(/\D/g, '');
    if (!checkoutA11y.validate({ name, phone, address })) return;
    if (!name.trim() || digits.length < 10 || !governorate || !address.trim()) {
      setError('من فضلك أكمل البيانات: الاسم ورقم موبايل صحيح (10 أرقام على الأقل) والعنوان');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await onCodSubmit(
        { name: name.trim(), phone: phone.trim(), governorate, address: address.trim() },
        { lines: orderLines, total: displayTotal, discountNote },
      );
      if (res.ok && res.orderId) setDoneId(res.orderId);
      else setError(res.error ?? 'تعذر إرسال الطلب — حاول مرة أخرى');
    } catch {
      setError('تعذر إرسال الطلب — حاول مرة أخرى');
    } finally {
      setSubmitting(false);
    }
  };

  const copyNumber = async () => {
    const num = prepaidMethod === 'instapay' ? INSTAPAY_NUMBER : VODAFONE_CASH_NUMBER;
    try {
      await navigator.clipboard.writeText(num);
    } catch {
      // Clipboard unavailable — the number is still shown in full.
    }
    setCopied(true);
    timersRef.current.push(window.setTimeout(() => setCopied(false), 1800));
  };

  const checkoutAndFlip = () => {
    setCartOpen(false);
    if (!flipped) flipTo(true);
  };

  // --- drag-derived transforms ---
  const clampedX = clamp(dragX, -260, 260);
  const rotZ = (clampedX / 260) * 16;
  const rotY = (clampedX / 260) * 12;
  const dragProgress = Math.abs(clampedX) / 260;
  const addStampOpacity = clamp((dragX - 25) / 70, 0, 1);
  const skipStampOpacity = clamp((-dragX - 25) / 70, 0, 1);

  const cardW = isMobile ? 'calc(100% - 32px)' : flipped ? 560 : 430;
  const cardH = isMobile ? 540 : 550;
  const dragTransform = flingDir
    ? `translateX(${flingDir === 'right' ? 460 : -460}px) rotateZ(${flingDir === 'right' ? 22 : -22}deg)`
    : `translateX(${dragX}px) rotateZ(${rotZ}deg) rotateY(${rotY}deg)`;
  const dragTransition = flingDir
    ? 'transform 240ms ease-in, opacity 240ms ease-in'
    : dragging
      ? 'none'
      : 'transform .45s cubic-bezier(.32,.72,.24,1), opacity .45s';

  const bgCardStyle = (
    pos: number,
  ): React.CSSProperties => {
    const base =
      pos === 1
        ? {
            rotate: 4,
            tx: 48,
            scale: 0.95 + 0.04 * dragProgress,
            opacity: flipped ? 0.38 : 0.78,
            tz: -45,
          }
        : {
            rotate: -4,
            tx: -48,
            scale: 0.9,
            opacity: flipped ? 0.38 : 0.55,
            tz: -90,
          };
    const straighten = pos === 1 ? 1 - dragProgress : 1;
    return {
      width: isMobile ? 'calc(100% - 32px)' : 430,
      maxWidth: 'calc(100vw - 32px)',
      height: cardH,
      zIndex: pos === 1 ? 2 : 1,
      opacity: base.opacity,
      transform: `translate(-50%, -50%) translateX(${base.tx * straighten}px) translateY(-10px) translateZ(${base.tz}px) rotate(${base.rotate * straighten}deg) scale(${base.scale})`,
    };
  };

  const upsellProduct = productForId(CHROMA_CONFIG.upsellProductId);
  const upsellInCart = upsellProduct
    ? cart.some((c) => c.id === upsellProduct.id)
    : true;
  const shipProgress = freeShipAt > 0 ? clamp(cartSubtotal / freeShipAt, 0, 1) : 1;
  const shipRemaining = Math.max(0, freeShipAt - cartSubtotal);
  const giftUnlocked = cartSubtotal >= freeShipAt;
  const waReceiptLink = doneId
    ? whatsappHref(`تأكيد طلب كروما رقم ${doneId} — ${storeName}`)
    : '';

  const pillButtons = categoryTabs.map((cat) => (
    <button
      key={cat}
      type="button"
      className={`chroma-pill${activeCategory === cat ? ' chroma-pill-on' : ''}`}
      onClick={() => applyCategory(cat)}
    >
      {cat}
    </button>
  ));

  const cartPill = (small: boolean) => (
    <button
      ref={small ? undefined : cartBtnRef}
      type="button"
      className={`chroma-cart-pill${small ? ' chroma-cart-pill-sm' : ''}`}
      onClick={() => setCartOpen(true)}
      aria-label={`${st('السلة')} — ${cart.length} ${st('منتج')}`}
    >
      <ShoppingCart />
      السلة [
      <CountUp value={cart.length} format={(n) => String(n)} />]
    </button>
  );

  return (
    <div
      dir="rtl"
      className={`chroma-root${isMobile ? ' chroma-root-mobile' : ' chroma-root-desktop'}`}
    >
      <style>{CHROMA_CSS}</style>
      <div className="chroma-glow" />

      {/* ---------- header ---------- */}
      {isMobile ? (
        <>
          <header className="chroma-header chroma-mheader chroma-glass">
            <MerchantLogoMark size={34} />
            <div className="chroma-logo" data-paradigm-wordmark>
              <div className="chroma-logo-line">
                <span>كروما</span>
                <span className="chroma-logo-sep">//</span>
                <span className="chroma-logo-en">CHROMA</span>
                <span className="chroma-live-dot" />
              </div>
              <span className="chroma-logo-sub">إكسسوارات وهدايا الجيل الجديد</span>
            </div>
            <div className="chroma-mheader-end">
              {onBackToHome && (
                <button type="button" className="chroma-back-btn" onClick={onBackToHome}>
                  رجوع
                </button>
              )}
              {cartPill(true)}
            </div>
          </header>
          <div className="chroma-mpills">
            <div className="chroma-pills">{pillButtons}</div>
          </div>
        </>
      ) : (
        <header className="chroma-header chroma-glass">
          <MerchantLogoMark size={34} />
            <div className="chroma-logo" data-paradigm-wordmark>
            <div className="chroma-logo-line">
              <span>كروما</span>
              <span className="chroma-logo-sep">//</span>
              <span className="chroma-logo-en">CHROMA</span>
              <span className="chroma-live-dot" />
            </div>
            <span className="chroma-logo-sub">إكسسوارات وهدايا الجيل الجديد</span>
          </div>
          {onBackToHome && (
            <button type="button" className="chroma-back-btn" onClick={onBackToHome}>
              رجوع للمتجر
            </button>
          )}
          <div className="chroma-header-center">
            <div className="chroma-pills">{pillButtons}</div>
          </div>
          {cartPill(false)}
        </header>
      )}

      {/* ---------- 3D deck stage ---------- */}
      <main className={`chroma-stage${isMobile ? ' chroma-stage-mobile' : ''}`}>
        {[1, 2].map((pos) => {
          const idx = deck[pos];
          if (idx === undefined) return null;
          const item = CHROMA_CONFIG.deckItems[idx];
          const p = productForDeckIndex(idx);
          if (!item || !p) return null;
          return (
            <button
              key={`${item.productId}-${pos}`}
              type="button"
              className="chroma-bgcard"
              style={bgCardStyle(pos)}
              onClick={() => jumpTo(pos)}
              aria-label={`الانتقال إلى ${p.name}`}
            >
              <span className="chroma-bgcard-inner">
                <span className="chroma-bgcard-label">
                  {item.indexLabel} / {deckTotalLabel} • {item.categoryId}
                </span>
                <SmartStoreImage src={p.imageUrl} alt={p.name} draggable={false} />
                <span className="chroma-bgcard-name">{p.name}</span>
                <span className="chroma-bgcard-price">{formatPrice(p.price)}</span>
              </span>
            </button>
          );
        })}

        {/* front (draggable + flippable) card */}
        <div
          ref={cardRef}
          className="chroma-drag"
          style={{
            transform: dragTransform,
            transition: dragTransition,
            opacity: flingDir ? 0 : 1,
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={cancelDrag}
        >
          <div
            className="chroma-flip"
            style={{
              width: cardW,
              height: cardH,
              transform: `rotateY(${flipped ? 180 : 0}deg) scale(${flipping ? 1.04 : 1})`,
            }}
          >
            {/* FRONT face */}
            <div className="chroma-face chroma-grad-border">
              <div className="chroma-grad-inner">
                <div className="chroma-front-body">
                  <div className="chroma-front-top">
                    {frontItem.badge ? (
                      <span className="chroma-badge">{frontItem.badge} 🔥</span>
                    ) : (
                      <span className="chroma-badge" style={{ visibility: 'hidden' }}>
                        •
                      </span>
                    )}
                    <span className="chroma-counter">
                      {frontItem.indexLabel} / {deckTotalLabel}
                    </span>
                  </div>
                  <div className="chroma-hero-wrap">
                    <span className="chroma-halo" />
                    <SmartStoreImage
                      className="chroma-hero-img"
                      src={frontProduct.imageUrl}
                      alt={frontProduct.name}
                      draggable={false}
                    />
                  </div>
                  <h2 className="chroma-title">{frontProduct.name}</h2>
                  <p className="chroma-hook">{frontItem.shortHookAr}</p>
                  <div className="chroma-price-row">
                    <span className="chroma-price">
                      <CountUp value={frontProduct.price} format={formatPrice} />
                    </span>
                    {compareAt !== undefined && compareAt > frontProduct.price && (
                      <span className="chroma-was">{formatPrice(compareAt)}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="chroma-flip-hint"
                    onClick={() => {
                      if (dragRef.current.moved < 10) flipTo(true);
                    }}
                  >
                    <RotateCw />
                    اضغط للقلب 180° والمواصفات ↻
                  </button>
                </div>
              </div>
            </div>

            {/* BACK face — specs + quick checkout */}
            <div className="chroma-face chroma-face-back chroma-grad-border">
              <div className="chroma-grad-inner">
                {doneId ? (
                  <div className="chroma-receipt">
                    <span
                      className="chroma-receipt-check"
                      style={{ backgroundColor: accent, color: onAccText }}
                    >
                      <Check />
                    </span>
                    <h3>تم استلام طلبك بنجاح</h3>
                    <p>
                      رقم الطلب: {doneId}
                      <br />
                      الإجمالي: {formatPrice(displayTotal)}
                      <br />
                      هنتواصل معاك للتأكيد، والدفع عند الاستلام
                      {payment === 'prepaid'
                        ? ' — أو أرسل سكرين التحويل على واتساب'
                        : ''}
                    </p>
                    <a
                      className="chroma-wa-btn"
                      href={waReceiptLink}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <MessageCircle />
                      إرسال الإيصال على واتساب
                    </a>
                    <button
                      type="button"
                      className="chroma-ghost-btn"
                      onClick={() => {
                        setDoneId(null);
                        flipTo(false);
                      }}
                    >
                      متابعة التسوق
                    </button>
                  </div>
                ) : (
                  <div className="chroma-back-body">
                    <div className="chroma-back-top">
                      <span className="chroma-back-title">
                        {frontItem.indexLabel} / {deckTotalLabel} • المواصفات والطلب
                        السريع
                      </span>
                      <button
                        type="button"
                        className="chroma-return-pill"
                        onClick={() => flipTo(false)}
                      >
                        <RotateCw />
                        رجوع لصورة المنتج
                      </button>
                    </div>

                    <div className="chroma-mini">
                      <SmartStoreImage src={frontProduct.imageUrl} alt={frontProduct.name} />
                      <div>
                        <div className="chroma-mini-name">{frontProduct.name}</div>
                        <div className="chroma-mini-cat">{frontProduct.category}</div>
                      </div>
                    </div>

                    <div className="chroma-specs">
                      {frontItem.specPills.slice(0, 4).map((s) => (
                        <span key={s} className="chroma-spec">
                          {s}
                        </span>
                      ))}
                    </div>

                    {isHero && (
                      <div>
                        <button
                          type="button"
                          className={`chroma-opt${bundleSel === 'single' ? ' chroma-opt-on' : ''}`}
                          onClick={() => setBundleSel('single')}
                        >
                          <span>سماعة فقط</span>
                          <span className="chroma-opt-price">
                            {formatPrice(heroBundle.singlePrice)}
                          </span>
                        </button>
                        <button
                          type="button"
                          className={`chroma-opt${bundleSel === 'bundle' ? ' chroma-opt-on' : ''}`}
                          style={{ marginTop: 8 }}
                          onClick={() => setBundleSel('bundle')}
                        >
                          <span>
                            {heroBundle.bundleLabelAr}
                            <small>
                              وفر {formatPrice(heroBundle.bundleSave)} + شحن مجاني
                            </small>
                          </span>
                          <span className="chroma-opt-price">
                            {formatPrice(heroBundle.bundlePrice)}
                          </span>
                        </button>
                      </div>
                    )}

                    <div className="chroma-pay-row">
                      <button
                        type="button"
                        className={`chroma-pay-opt${payment === 'cod' ? ' chroma-pay-opt-on' : ''}`}
                        onClick={() => setPayment('cod')}
                      >
                        الدفع عند الاستلام
                        <small>{formatPrice(baseTotal)}</small>
                      </button>
                      <button
                        type="button"
                        className={`chroma-pay-opt${payment === 'prepaid' ? ' chroma-pay-opt-on' : ''}`}
                        onClick={() => setPayment('prepaid')}
                      >
                        إنستاباي / فودافون كاش −5%
                        <small>
                          {formatPrice(prepaidTotal)} • وفر {formatPrice(prepaidSave)}{' '}
                          إضافية + أولوية شحن
                        </small>
                      </button>
                    </div>

                    {payment === 'prepaid' && (
                      <div>
                        <div className="chroma-pay-toggle">
                          <button
                            type="button"
                            className={prepaidMethod === 'instapay' ? 'on' : ''}
                            onClick={() => {
                              setPrepaidMethod('instapay');
                              setCopied(false);
                            }}
                          >
                            إنستاباي
                          </button>
                          <button
                            type="button"
                            className={prepaidMethod === 'vodafone' ? 'on' : ''}
                            onClick={() => {
                              setPrepaidMethod('vodafone');
                              setCopied(false);
                            }}
                          >
                            فودافون كاش
                          </button>
                        </div>
                        <div className="chroma-copy-strip" style={{ marginTop: 8 }}>
                          <span style={{ fontSize: 11.5, fontWeight: 800 }}>
                            {prepaidMethod === 'instapay' ? 'إنستاباي:' : 'فودافون كاش:'}
                          </span>
                          <b>
                            {prepaidMethod === 'instapay'
                              ? INSTAPAY_NUMBER
                              : VODAFONE_CASH_NUMBER}
                          </b>
                          <button
                            type="button"
                            className="chroma-copy-btn"
                            onClick={copyNumber}
                          >
                            {copied ? <Check /> : <Copy />}
                            {copied ? 'تم النسخ ✓' : 'نسخ'}
                          </button>
                        </div>
                      </div>
                    )}

                    <form noValidate onSubmit={submitOrder}>
                      <div className="chroma-form">
                        <label className="chroma-field" {...checkoutA11y.labelProps('name')}>
                          الاسم بالكامل
                          <input
                            type="text"
                            value={name} {...checkoutA11y.fieldProps('name')}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="ادخل اسمك بالكامل"
                          />
                          {checkoutA11y.errorEl('name')}
                        </label>
                        <label className="chroma-field" {...checkoutA11y.labelProps('phone')}>
                          رقم الموبايل (واتساب)
                          <input
                            type="tel"
                            dir="ltr"
                            value={phone} {...checkoutA11y.fieldProps('phone')}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="01xxxxxxxxx"
                          />
                          {checkoutA11y.errorEl('phone')}
                        </label>
                        <label className="chroma-field" {...checkoutA11y.labelProps('governorate')}>
                          المحافظة
                          <SketchSelect id={checkoutA11y.fieldId('governorate')} dataAttributes={{ 'data-checkout-field': 'governorate' }}
                            value={governorate}
                            onChange={(v) => setGovernorate(v)}
                            options={GOVERNORATES.map((g) => ({ value: g, label: g }))}
                            theme="dark"
                            aria-label="المحافظة"
                            menuFontFamily="var(--store-font-family, inherit)"
                            accentColor={accent}
                          />
                        </label>
                        <label className="chroma-field" {...checkoutA11y.labelProps('address')}>
                          العنوان بالتفصيل
                          <input
                            type="text"
                            value={address} {...checkoutA11y.fieldProps('address')}
                            onChange={(e) => setAddress(e.target.value)}
                            placeholder="اسم الشارع، رقم المبنى، الشقة"
                          />
                          {checkoutA11y.errorEl('address')}
                        </label>
                      </div>
                      {error && <p className="chroma-error">{error}</p>}
                      <button
                        type="submit"
                        className="chroma-cta"
                        style={{ marginTop: 11 }}
                        disabled={submitting || !codTurnstileReady}
                      >
                        {submitting
                          ? 'جاري إرسال الطلب...'
                          : `تأكيد الطلب الآن — ${formatPrice(displayTotal)} ←`}
                      </button>
                      <p className="chroma-trust" style={{ marginTop: 9 }}>
                        ✓ معاينة قبل الدفع • استبدال مجاني • الأسعار بـ{currency}
                      </p>
                    </form>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* swipe stamps */}
          <span className="chroma-stamp chroma-stamp-add" style={{ opacity: addStampOpacity }}>
            أضف للسلة ✓
          </span>
          <span
            className="chroma-stamp chroma-stamp-skip"
            style={{ opacity: skipStampOpacity }}
          >
            التالي ✕
          </span>
        </div>
      </main>

      {/* ---------- bottom dock (hidden while flipped) ---------- */}
      {!flipped && (
        <div className="chroma-dock">
          <button type="button" className="chroma-dock-pill" onClick={() => doFling('left')}>
            <X />
            تخطي
          </button>
          <button type="button" className="chroma-dock-pill" onClick={() => flipTo(true)}>
            <RotateCw />
            اقلب 180°
          </button>
          <button
            type="button"
            className="chroma-dock-pill chroma-dock-add"
            onClick={() => doFling('right')}
          >
            <ShoppingCart />
            أضف للسلة
          </button>
        </div>
      )}

      {/* ---------- cart drawer ---------- */}
      {cartOpen && (
        <>
          <button
            type="button"
            className="chroma-backdrop"
            onClick={() => setCartOpen(false)}
            aria-label={st('إغلاق السلة')}
          />
          <aside
            className={`chroma-drawer${isMobile ? ' chroma-drawer-mobile' : ''}`}
            aria-label={`سلة ${storeName}`}
          >
            <div className="chroma-drawer-head">
              <h3>سلة {storeName}</h3>
              <button
                type="button"
                className="chroma-icon-btn"
                onClick={() => setCartOpen(false)}
                aria-label={st('إغلاق')}
              >
                <X />
              </button>
            </div>
            <div className="chroma-drawer-body">
              <div>
                <div className="chroma-progress-label">
                  <span>
                    <Truck size={13} style={{ verticalAlign: -2 }} /> شحن مجاني
                  </span>
                  <span>
                    {shipRemaining > 0
                      ? `متبقٍ ${formatPrice(shipRemaining)}`
                      : 'شحن مجاني ✓'}
                  </span>
                </div>
                <div className="chroma-progress" style={{ marginTop: 6 }}>
                  <div
                    className="chroma-progress-fill"
                    style={{ width: `${Math.round(shipProgress * 100)}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="chroma-progress-label">
                  <span>
                    <Gift size={13} style={{ verticalAlign: -2 }} />{' '}
                    {CHROMA_CONFIG.freeGiftLabel}
                  </span>
                  <span>{giftUnlocked ? 'هديتك جاهزة ✓' : 'عند الشحن المجاني'}</span>
                </div>
                <div className="chroma-progress" style={{ marginTop: 6 }}>
                  <div
                    className="chroma-progress-gift"
                    style={{ width: `${Math.round(shipProgress * 100)}%` }}
                  />
                </div>
              </div>

              {cart.length === 0 ? (
                <div className="chroma-empty">سلتك فاضية — اسحب يمين عشان تضيف أول منتج.</div>
              ) : (
                cart.map((line, i) => (
                  <div key={`${line.id}-${i}`} className="chroma-line">
                    <SmartStoreImage src={line.imageUrl} alt={line.name} />
                    <div className="chroma-line-info">
                      <div className="chroma-line-name">{line.name}</div>
                      <div className="chroma-line-price">
                        {formatPrice(line.price * line.quantity)}
                      </div>
                    </div>
                    <div className="chroma-qty">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(i, -1)}
                        aria-label="تقليل الكمية"
                      >
                        <Minus />
                      </button>
                      <b>{line.quantity}</b>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(i, 1)}
                        aria-label="زيادة الكمية"
                      >
                        <Plus />
                      </button>
                    </div>
                    <button
                      type="button"
                      className="chroma-remove"
                      onClick={() => onRemoveFromCart(i)}
                      aria-label={st('حذف من السلة')}
                    >
                      <Trash2 />
                    </button>
                  </div>
                ))
              )}

              {upsellProduct && !upsellInCart && (
                <div className="chroma-upsell">
                  <SmartStoreImage src={upsellProduct.imageUrl} alt={upsellProduct.name} />
                  <div>
                    <div className="chroma-upsell-name">
                      كمّل طلبك: {upsellProduct.name}
                    </div>
                    <div className="chroma-upsell-price">
                      {formatPrice(upsellProduct.price)} — بضغطة واحدة
                    </div>
                  </div>
                  <button
                    type="button"
                    className="chroma-upsell-btn"
                    onClick={() => onAddToCart(upsellProduct)}
                  >
                    + أضف
                  </button>
                </div>
              )}
            </div>
            <div className="chroma-drawer-foot">
              {bundleResult.applied && bundleResult.discount > 0 && (
                <div className="chroma-total-row">
                  <span>خصم الباقة{ bundleResult.label ? ` (${bundleResult.label})` : ''}</span>
                  <b style={{ color: '#00F0FF' }}>−{formatPrice(bundleResult.discount)}</b>
                </div>
              )}
              <div className="chroma-total-row">
                <span>المجموع الفرعي</span>
                <span>{formatPrice(cartSubtotal)}</span>
              </div>
              <div className="chroma-total-row">
                <span>الشحن</span>
                <span>{shippingFee === 0 ? 'مجاني' : formatPrice(shippingFee)}</span>
              </div>
              <div className="chroma-total-row">
                <span>الإجمالي</span>
                <b>
                  <CountUp value={grandTotal} format={formatPrice} />
                </b>
              </div>
              <button
                type="button"
                className="chroma-cta"
                onClick={checkoutAndFlip}
                disabled={cart.length === 0}
              >
                إتمام الطلب
              </button>
            </div>
          </aside>
        </>
      )}

      {/* ---------- parabolic flight dot (card → cart pill) ---------- */}
      {flight && (
        <span
          className="chroma-flight"
          style={{
            left: flight.x0 - 7,
            top: flight.y0 - 7,
            transform: flight.go
              ? `translate(${flight.dx}px, ${flight.dy}px) scale(.6)`
              : 'translate(0, 0) scale(1)',
            opacity: flight.go ? 0.2 : 0.95,
          }}
        />
      )}
    </div>
  );
};
