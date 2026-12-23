// NaseejRunway — نَسِيج // NASEEJ (luxury modest fashion).
// "Full-Bleed Digital Runway + Vertical Macro Fabric Swatch Rail".
//
// NO photos of women, NO on-model photos anywhere: the runway stills
// are the garment product photos (flat-lay / mannequin only) and the
// rail swatches are NASEEJ_CONFIG swatchMacroImg values (fabric macro
// only). Nothing external is loaded beyond those two sources.
//
// PAYMENT RECORDING NOTE: the tenant order flow always records
// paymentMethod 'cash_on_delivery' (handleCodSubmit in
// TenantLiveStore.tsx). A prepaid choice (InstaPay / Vodafone Cash,
// −5% via prepaidPrice()) is recorded in `notes` via discountNote,
// and the receipt is sent via WhatsApp after confirmation. No new
// payment path is invented here, and no per-brand handle or
// placeholder handle is ever used — numbers via
// useStoreContactNumbers() (merchant own / synthetic demo, M2).
//
// The shared platform cart props are accepted by contract; the runway
// checkout is a direct 1-step COD / prepaid order (like Rashfa), so
// only `cart` (bag count) is read here.

import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import {
  ArrowLeft,
  Check,
  Copy,
  MessageCircle,
  Pause,
  Play,
  Ruler,
  ShoppingBag,
  X,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import {
  NASEEJ_CONFIG,
  prepaidPrice,
  type BundleResult,
} from '../templateFeatures';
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
export interface NaseejRunwayProps {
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

const COLLECTIONS = [
  'عبايات كريب',
  'كافتانات حرير',
  'قطع خروج',
  'تشكيلة العيد',
] as const;

type Collection = (typeof COLLECTIONS)[number];

/** Fabric indices per collection: crepe → 01+04, silk → 02+03, rest → all. */
const COLLECTION_FABRICS: Record<Collection, number[]> = {
  'عبايات كريب': [0, 3],
  'كافتانات حرير': [1, 2],
  'قطع خروج': [0, 1, 2, 3],
  'تشكيلة العيد': [0, 1, 2, 3],
};

const LENGTH_PILLS = [138, 140, 142, 145, 148];


// ---------------------------------------------------------------------------
// Component-scoped CSS (naseej- prefixed; no shared-file edits).
// ---------------------------------------------------------------------------

const NASEEJ_CSS = `
.naseej-root{position:relative;width:100%;height:100dvh;overflow:hidden;background:#0E241F;color:#E8DACB;direction:rtl}
.naseej-root *{box-sizing:border-box}
.naseej-liquid{position:relative;background:linear-gradient(135deg,rgba(20,23,21,.78),rgba(14,36,31,.62));backdrop-filter:blur(18px) saturate(160%);-webkit-backdrop-filter:blur(18px) saturate(160%);border:1px solid rgba(232,218,203,.24);box-shadow:inset 0 1px 1px rgba(232,218,203,.18),0 18px 40px -18px rgba(0,0,0,.65)}
.naseej-runway{position:absolute;inset:0;z-index:0;overflow:hidden;background:#0E241F}
.naseej-runway-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.naseej-runway-under{z-index:1}
.naseej-runway-top{z-index:2}
.naseej-breathe{animation:naseej-breathe 14s ease-in-out infinite}
.naseej-kenburns{animation:naseej-kenburns 18s ease-in-out infinite alternate}
.naseej-wipe-down{animation:naseej-wipe-down .64s cubic-bezier(.32,.72,.24,1) both}
.naseej-wipe-up{animation:naseej-wipe-up .64s cubic-bezier(.32,.72,.24,1) both}
.naseej-vignette{position:absolute;inset:0;z-index:3;pointer-events:none;background:linear-gradient(180deg,rgba(10,18,15,.72) 0%,rgba(10,18,15,.12) 30%,rgba(10,18,15,.08) 55%,rgba(10,18,15,.78) 100%)}
.naseej-header{position:absolute;top:14px;inset-inline:16px;z-index:10;display:flex;align-items:center;gap:14px;padding:10px 18px;border-radius:999px;min-height:56px}
.naseej-logo{display:flex;flex-direction:column;line-height:1.15;flex-shrink:0}
.naseej-logo-line{display:flex;align-items:center;gap:7px;font-weight:900}
.naseej-logo-ar{font-size:20px;color:#E8DACB}
.naseej-logo-sep{opacity:.5;font-size:12px}
.naseej-logo-en{letter-spacing:.18em;font-size:13px;color:var(--naseej-accent,#C69766)}
.naseej-gold-dot{width:8px;height:8px;border-radius:50%;background:var(--naseej-accent,#C69766);box-shadow:0 0 10px rgba(198,151,102,.9);animation:naseej-dot 1.8s ease-in-out infinite}
.naseej-logo-sub{font-size:10.5px;font-weight:700;color:rgba(232,218,203,.72)}
.naseej-header-center{flex:1;display:flex;align-items:center;justify-content:center;min-width:0}
.naseej-pills{display:flex;align-items:center;gap:4px;padding:3px;border-radius:999px;background:rgba(20,23,21,.45);border:1px solid rgba(232,218,203,.14)}
.naseej-pill{border:0;background:transparent;color:#E8DACB;font-weight:800;font-size:12.5px;padding:7px 13px;border-radius:999px;cursor:pointer;white-space:nowrap;font-family:inherit;transition:background .25s,color .25s}
.naseej-pill-on{background:var(--naseej-accent,#C69766);color:#141715}
.naseej-header-end{display:flex;align-items:center;gap:8px;flex-shrink:0}
.naseej-motion-btn{display:flex;align-items:center;gap:6px;border:1px solid rgba(232,218,203,.24);background:rgba(20,23,21,.45);color:#E8DACB;font-weight:800;font-size:11.5px;padding:8px 12px;border-radius:999px;cursor:pointer;font-family:inherit;white-space:nowrap;transition:background .25s}
.naseej-motion-btn-on{background:rgba(198,151,102,.22);border-color:rgba(198,151,102,.6)}
.naseej-bag-btn{display:flex;align-items:center;gap:6px;border:0;background:var(--naseej-accent,#C69766);color:#141715;font-weight:900;font-size:12.5px;padding:9px 14px;border-radius:999px;cursor:pointer;font-family:inherit;white-space:nowrap;transition:transform .2s}
.naseej-bag-btn:active{transform:scale(.94)}
.naseej-back-btn{border:0;background:transparent;color:rgba(232,218,203,.8);font-weight:800;font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap;display:flex;align-items:center;gap:4px}
.naseej-mobile-pills{position:absolute;top:78px;inset-inline:12px;z-index:10;display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}
.naseej-mobile-pills::-webkit-scrollbar{display:none}
.naseej-mobile-pills .naseej-pill{border:1px solid rgba(232,218,203,.24);background:rgba(20,23,21,.55);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.naseej-mobile-pills .naseej-pill-on{background:var(--naseej-accent,#C69766);color:#141715;border-color:var(--naseej-accent,#C69766)}
.naseej-rail{position:absolute;top:50%;inset-inline-start:20px;transform:translateY(-50%);z-index:10;display:flex;flex-direction:column;gap:14px;padding:16px 14px;border-radius:28px}
.naseej-rail-item{display:flex;align-items:center;gap:10px}
.naseej-swatch{position:relative;width:72px;height:72px;border-radius:18px;border:0;padding:0;cursor:pointer;overflow:visible;flex-shrink:0;background:transparent;font-family:inherit;transition:transform .25s cubic-bezier(.32,.72,.24,1)}
.naseej-swatch img{width:100%;height:100%;object-fit:cover;border-radius:18px;display:block;border:1px solid rgba(232,218,203,.24)}
.naseej-swatch-on{transform:scale(1.06)}
.naseej-swatch-on img{border:2px solid var(--naseej-accent,#C69766);box-shadow:0 0 0 3px rgba(198,151,102,.28),0 0 24px rgba(198,151,102,.45)}
.naseej-swatch-label{font-size:11.5px;font-weight:800;line-height:1.5;color:#E8DACB;white-space:nowrap}
.naseej-swatch-label b{display:block;font-size:12.5px;color:var(--naseej-accent,#C69766)}
.naseej-swatch-tag{position:absolute;top:-9px;inset-inline-start:50%;transform:translateX(50%);background:#141715;color:#E8DACB;border:1px solid rgba(232,218,203,.3);font-size:10px;font-weight:800;padding:3px 8px;border-radius:999px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .2s;z-index:2}
[dir="ltr"] .naseej-swatch-tag{transform:translateX(-50%)}
@media (hover:hover) and (pointer:fine){
  .naseej-swatch:hover{transform:translateY(-3px) scale(1.04)}
  .naseej-swatch:hover .naseej-swatch-tag{opacity:1}
}
.naseej-mobile-rail{position:absolute;left:12px;right:12px;bottom:132px;z-index:10;display:flex;gap:10px;justify-content:center}
.naseej-mobile-rail .naseej-swatch{width:64px;height:64px}
.naseej-mobile-rail .naseej-swatch img{border-radius:16px}
.naseej-card{position:absolute;left:24px;bottom:24px;z-index:10;width:min(390px,calc(100% - 48px));border-radius:24px;padding:20px}
.naseej-card-pulse{animation:naseej-card-pulse .7s ease-out}
.naseej-mono-tag{font-size:11px;font-weight:900;letter-spacing:.12em;color:var(--naseej-accent,#C69766);margin:0 0 6px}
.naseej-title{font-size:clamp(27px,2.6vw,36px);font-weight:900;line-height:1.3;margin:0}
.naseej-exhale{animation:naseej-exhale .38s ease}
.naseej-price-row{display:flex;align-items:baseline;gap:10px;margin:10px 0 4px}
.naseej-price{font-size:26px;font-weight:900;color:#E8DACB}
.naseej-price-note{font-size:11.5px;font-weight:800;color:rgba(232,218,203,.65)}
.naseej-model-badge{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:800;color:rgba(232,218,203,.75);background:rgba(20,23,21,.4);border:1px solid rgba(232,218,203,.16);border-radius:999px;padding:5px 10px;margin:6px 0 12px}
.naseej-size-row{display:flex;align-items:center;gap:6px;margin-bottom:10px}
.naseej-size-label{font-size:11.5px;font-weight:800;color:rgba(232,218,203,.7);margin-inline-end:2px}
.naseej-size-pill{min-width:40px;height:36px;border-radius:999px;border:1px solid rgba(232,218,203,.3);background:transparent;color:#E8DACB;font-weight:900;font-size:13px;cursor:pointer;font-family:inherit;transition:background .2s,color .2s,border-color .2s}
.naseej-size-pill-on{background:var(--naseej-accent,#C69766);border-color:var(--naseej-accent,#C69766);color:#141715}
.naseej-length-pill{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:11px;border-radius:999px;border:1px dashed rgba(198,151,102,.65);background:rgba(198,151,102,.1);color:#E8DACB;font-weight:800;font-size:12.5px;cursor:pointer;font-family:inherit;margin-bottom:12px}
.naseej-cta{width:100%;border:0;border-radius:999px;padding:14px 18px;background:var(--naseej-accent,#C69766);color:#141715;font-weight:900;font-size:15px;cursor:pointer;font-family:inherit;display:flex;align-items:center;justify-content:center;gap:8px;box-shadow:0 14px 28px -12px rgba(198,151,102,.7);transition:transform .2s}
.naseej-cta:active{transform:scale(.97)}
.naseej-dock{position:absolute;left:12px;right:12px;bottom:12px;z-index:10;border-radius:22px;padding:14px 16px}
.naseej-dock-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:10px}
.naseej-dock-title{font-size:16px;font-weight:900;line-height:1.35;margin:0}
.naseej-dock-sub{font-size:11px;font-weight:700;color:rgba(232,218,203,.65);margin:2px 0 0}
.naseej-dock-price{font-size:19px;font-weight:900;color:var(--naseej-accent,#C69766);white-space:nowrap}
.naseej-backdrop{position:absolute;inset:0;z-index:20;background:rgba(10,18,15,.55);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);border:0;padding:0;cursor:pointer}
.naseej-drawer{position:absolute;z-index:30;top:0;bottom:0;inset-inline-end:0;width:min(42%,560px);background:linear-gradient(160deg,#122B25,#1A111D 90%);border-inline-start:1px solid rgba(232,218,203,.24);box-shadow:-24px 0 60px -20px rgba(0,0,0,.7);overflow-y:auto;overscroll-behavior:contain;animation:naseej-slide-in .38s cubic-bezier(.32,.72,.24,1)}
.naseej-drawer-mobile{top:auto;left:0;right:0;bottom:0;width:100%;height:84dvh;border-inline-start:0;border-top:1px solid rgba(232,218,203,.24);border-radius:26px 26px 0 0;box-shadow:0 -24px 60px -20px rgba(0,0,0,.7);animation:naseej-sheet-up .38s cubic-bezier(.32,.72,.24,1)}
.naseej-drawer-inner{padding:20px 20px 28px;display:flex;flex-direction:column;gap:16px}
.naseej-drawer-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.naseej-drawer-title{font-size:18px;font-weight:900;line-height:1.4;margin:0}
.naseej-drawer-sub{font-size:12px;font-weight:700;color:rgba(232,218,203,.65);margin:4px 0 0}
.naseej-close-btn{width:34px;height:34px;border-radius:50%;border:1px solid rgba(232,218,203,.24);background:rgba(20,23,21,.5);color:#E8DACB;display:flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0}
.naseej-fabric-badge{display:flex;align-items:center;gap:12px;border-radius:18px;padding:10px;background:rgba(20,23,21,.45);border:1px solid rgba(232,218,203,.16)}
.naseej-fabric-badge img{width:56px;height:56px;border-radius:14px;object-fit:cover;display:block;border:1px solid rgba(232,218,203,.24)}
.naseej-fabric-badge b{display:block;font-size:13.5px;font-weight:900}
.naseej-fabric-badge span{font-size:11.5px;font-weight:700;color:rgba(232,218,203,.7)}
.naseej-section-title{font-size:13px;font-weight:900;margin:0 0 8px;display:flex;align-items:center;gap:6px}
.naseej-length-pills{display:flex;flex-wrap:wrap;gap:6px}
.naseej-length-pill-btn{padding:9px 14px;border-radius:999px;border:1px solid rgba(232,218,203,.3);background:transparent;color:#E8DACB;font-weight:900;font-size:13px;cursor:pointer;font-family:inherit;transition:background .2s,color .2s}
.naseej-length-pill-btn-on{background:var(--naseej-accent,#C69766);border-color:var(--naseej-accent,#C69766);color:#141715}
.naseej-length-custom{display:flex;align-items:center;gap:8px;margin-top:8px}
.naseej-length-input{width:96px;padding:9px 10px;border-radius:12px;border:1px solid rgba(232,218,203,.3);background:rgba(20,23,21,.5);color:#E8DACB;font-weight:900;font-size:16px;font-family:inherit;text-align:center;outline:none}
.naseej-length-input:focus{border-color:var(--naseej-accent,#C69766)}
.naseej-length-readout{font-size:13px;font-weight:900;color:var(--naseej-accent,#C69766)}
.naseej-free-note{font-size:11.5px;font-weight:800;color:#9CC8A8;margin:8px 0 0;display:flex;align-items:center;gap:5px}
.naseej-bundle-opt{width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;text-align:start;border-radius:18px;border:1px solid rgba(232,218,203,.24);background:rgba(20,23,21,.4);color:#E8DACB;padding:13px 14px;cursor:pointer;font-family:inherit;margin-bottom:8px;transition:border-color .2s,background .2s}
.naseej-bundle-opt-on{border-color:var(--naseej-accent,#C69766);background:rgba(198,151,102,.14)}
.naseej-bundle-opt b{display:block;font-size:13.5px;font-weight:900}
.naseej-bundle-opt span{font-size:11.5px;font-weight:700;color:rgba(232,218,203,.7)}
.naseej-bundle-price{font-size:16px;font-weight:900;white-space:nowrap}
.naseej-bundle-save{display:block;font-size:11px;font-weight:800;color:var(--naseej-accent,#C69766)}
.naseej-best-tag{display:inline-block;font-size:10px;font-weight:900;background:var(--naseej-accent,#C69766);color:#141715;border-radius:999px;padding:2px 8px;margin-inline-start:6px;vertical-align:middle}
.naseej-pay-row{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.naseej-pay-opt{border-radius:16px;border:1px solid rgba(232,218,203,.24);background:rgba(20,23,21,.4);color:#E8DACB;padding:12px;cursor:pointer;font-family:inherit;text-align:start;transition:border-color .2s,background .2s}
.naseej-pay-opt-on{border-color:var(--naseej-accent,#C69766);background:rgba(198,151,102,.14)}
.naseej-pay-opt b{display:block;font-size:13px;font-weight:900}
.naseej-pay-opt span{font-size:11.5px;font-weight:800;color:#9CC8A8}
.naseej-pay-opt small{display:block;font-size:11px;font-weight:700;color:rgba(232,218,203,.65);margin-top:2px}
.naseej-method-row{display:flex;gap:6px;margin-top:8px}
.naseej-method-btn{flex:1;padding:9px;border-radius:999px;border:1px solid rgba(232,218,203,.3);background:transparent;color:#E8DACB;font-weight:800;font-size:12px;cursor:pointer;font-family:inherit}
.naseej-method-btn-on{background:var(--naseej-accent,#C69766);border-color:var(--naseej-accent,#C69766);color:#141715}
.naseej-copy-strip{margin-top:8px;border-radius:14px;border:1px dashed rgba(198,151,102,.6);background:rgba(198,151,102,.08);padding:10px 12px}
.naseej-copy-row{display:flex;align-items:center;justify-content:space-between;gap:10px}
.naseej-copy-num{font-size:15px;font-weight:900;letter-spacing:.06em;direction:ltr}
.naseej-copy-btn{display:flex;align-items:center;gap:5px;border:0;border-radius:999px;padding:7px 12px;background:var(--naseej-accent,#C69766);color:#141715;font-weight:900;font-size:11.5px;cursor:pointer;font-family:inherit}
.naseej-copy-hint{font-size:11px;font-weight:700;color:rgba(232,218,203,.65);margin:6px 0 0}
.naseej-form{display:flex;flex-direction:column;gap:10px}
.naseej-field{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:800}
.naseej-field input,.naseej-field select,.naseej-field .sketch-select-trigger{width:100%;padding:11px 12px;border-radius:12px;border:1px solid rgba(232,218,203,.3);background:rgba(20,23,21,.55);color:#E8DACB;font-weight:800;font-size:16px;font-family:inherit;outline:none}
.naseej-field input:focus,.naseej-field select:focus,.naseej-field .sketch-select-trigger:focus{border-color:var(--naseej-accent,#C69766)}
.naseej-field select option{background:#122B25;color:#E8DACB}
.naseej-form-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.naseej-error{font-size:12px;font-weight:900;color:#FF9B8A;margin:0}
.naseej-receipt{border-radius:20px;border:1px solid rgba(198,151,102,.55);background:linear-gradient(160deg,rgba(198,151,102,.14),rgba(20,23,21,.5));padding:18px;text-align:center}
.naseej-receipt h3{font-size:17px;font-weight:900;margin:0 0 4px}
.naseej-receipt p{font-size:12.5px;font-weight:700;color:rgba(232,218,203,.75);margin:0 0 12px;line-height:1.8}
.naseej-receipt p b{color:#E8DACB}
.naseej-receipt-id{font-size:13px;font-weight:900;color:var(--naseej-accent,#C69766);direction:ltr}
.naseej-wa-btn{display:inline-flex;align-items:center;gap:8px;border:0;border-radius:999px;padding:12px 18px;background:#25D366;color:#0B2E1B;font-weight:900;font-size:13.5px;cursor:pointer;font-family:inherit;text-decoration:none;margin-top:4px}
.naseej-ghost-btn{width:100%;border:1px solid rgba(232,218,203,.3);background:transparent;color:#E8DACB;border-radius:999px;padding:12px;font-weight:900;font-size:13px;cursor:pointer;font-family:inherit;margin-top:10px}
@keyframes naseej-breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.045)}}
@keyframes naseej-kenburns{from{transform:scale(1.02) translateY(0)}to{transform:scale(1.12) translateY(-1.5%)}}
@keyframes naseej-wipe-down{from{clip-path:inset(0 0 100% 0);transform:scale(1.06)}to{clip-path:inset(0 0 0% 0);transform:scale(1)}}
@keyframes naseej-wipe-up{from{clip-path:inset(100% 0 0 0);transform:scale(1.06)}to{clip-path:inset(0 0 0 0);transform:scale(1)}}
@keyframes naseej-exhale{0%{opacity:1;transform:translateY(0)}45%{opacity:0;transform:translateY(-8px)}100%{opacity:1;transform:translateY(0)}}
@keyframes naseej-card-pulse{0%{border-color:rgba(232,218,203,.24)}35%{border-color:rgba(198,151,102,.95);box-shadow:0 0 0 3px rgba(198,151,102,.22),0 18px 40px -18px rgba(0,0,0,.65)}100%{border-color:rgba(232,218,203,.24)}}
@keyframes naseej-dot{0%,100%{opacity:1}50%{opacity:.35}}
@keyframes naseej-slide-in{from{transform:translateX(-100%)}to{transform:translateX(0)}}
@keyframes naseej-sheet-up{from{transform:translateY(100%)}to{transform:translateY(0)}}
@media (prefers-reduced-motion: reduce){
  .naseej-breathe,.naseej-kenburns,.naseej-gold-dot{animation:none}
  .naseej-wipe-down,.naseej-wipe-up{animation-duration:.01s}
  .naseej-exhale,.naseej-card-pulse{animation:none}
}
`;

export const NaseejRunway: React.FC<NaseejRunwayProps> = ({
  accent,
  products,
  formatPrice,
  layout,
  cart,
  onCodSubmit,
  storeName,
  onBackToHome,
}) => {
  const { st } = useStoreLanguage();
  const { instapayNumber: INSTAPAY_NUMBER, vodafoneCashNumber: VODAFONE_CASH_NUMBER, whatsappHref } = useStoreContactNumbers(); // M2: merchant own / demo synthetic
  const isMobile = layout === 'mobile';
  const fabrics = NASEEJ_CONFIG.fabrics;

  // --- selection state (all hooks at the top) ---
  const [collection, setCollection] = useState<Collection>('عبايات كريب');
  const [activeIdx, setActiveIdx] = useState(0);
  const [size, setSize] = useState('M');
  const [lengthCm, setLengthCm] = useState(142);
  const [customLengthOpen, setCustomLengthOpen] = useState(false);
  const [bundle, setBundle] = useState<'abaya' | 'set'>('abaya');
  const [payment, setPayment] = useState<'cod' | 'prepaid'>('cod');
  const [prepaidMethod, setPrepaidMethod] = useState<'instapay' | 'vodafone'>('instapay');
  const [copyOpen, setCopyOpen] = useState(true);
  const [copied, setCopied] = useState<string | null>(null);
  const [motionOn, setMotionOn] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [wipe, setWipe] = useState<{ prevImg: string; dir: 'down' | 'up' } | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [governorate, setGovernorate] = useState(GOVERNORATES[0]);
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ orderId: string; fabric: string; length: number } | null>(null);
  const wipeTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (wipeTimerRef.current !== null) window.clearTimeout(wipeTimerRef.current);
    },
    [],
  );

  // --- product lookups (guarded: fall back to products[0]) ---
  const byId = (id: string): CustomProduct =>
    products.find((p) => p.id === id) ?? products[0];
  const fabric = fabrics[activeIdx] ?? fabrics[0];
  const garmentProduct = byId(fabric.productId);
  const innerProduct = byId('naseej-5');
  const scarfProduct = byId('naseej-6');
  const runwayImg = garmentProduct?.imageUrl ?? fabric.swatchMacroImg;

  const visibleFabrics = useMemo(
    () => COLLECTION_FABRICS[collection].map((i) => fabrics[i]).filter(Boolean),
    [collection, fabrics],
  );

  const cartCount = useMemo(() => cart.reduce((s, i) => s + (i.quantity ?? 1), 0), [cart]);

  // --- pricing ---
  const baseTotal = bundle === 'set' ? NASEEJ_CONFIG.completeSetPrice : fabric.price;
  const prepaidTotal = prepaidPrice(baseTotal, NASEEJ_CONFIG.prepaidDiscountPct);
  const finalTotal = payment === 'prepaid' ? prepaidTotal : baseTotal;
  const prepaidSave = baseTotal - prepaidTotal;

  const discountNote = useMemo(() => {
    const parts = [
      `قماش ${fabric.fabricFullAr}`,
      `طول مخصص ${lengthCm} سم`,
      `مقاس ${size}`,
      bundle === 'set'
        ? `تشكيلة كاملة (عباية + فستان داخلي + طرحة) — وفر ${NASEEJ_CONFIG.completeSetSave} ج.م + شحن مجاني`
        : 'عباية فقط',
      payment === 'prepaid'
        ? `دفع مسبق ${prepaidMethod === 'instapay' ? 'إنستاباي' : 'فودافون كاش'} — وفر ${prepaidSave} ج.م إضافية`
        : 'الدفع عند الاستلام',
    ];
    return parts.join(' • ');
  }, [fabric, lengthCm, size, bundle, payment, prepaidMethod, prepaidSave]);

  const buildLines = (): CodLineInput[] => {
    if (bundle === 'set') {
      // Lines must sum EXACTLY to the total: inner + scarf at list price,
      // the abaya line absorbs the set discount (and the prepaid cut).
      const innerPrice = innerProduct.price;
      const scarfPrice = scarfProduct.price;
      return [
        { product: garmentProduct, size, color: `${lengthCm} سم`, qty: 1, unitPrice: finalTotal - innerPrice - scarfPrice },
        { product: innerProduct, size, color: 'مطابق', qty: 1, unitPrice: innerPrice },
        { product: scarfProduct, size: '—', color: 'مطابق', qty: 1, unitPrice: scarfPrice },
      ];
    }
    return [{ product: garmentProduct, size, color: `${lengthCm} سم`, qty: 1, unitPrice: finalTotal }];
  };

  const selectFabric = (idx: number) => {
    if (idx === activeIdx) return;
    const currentImg = runwayImg;
    if (wipeTimerRef.current !== null) window.clearTimeout(wipeTimerRef.current);
    setWipe({ prevImg: currentImg, dir: idx > activeIdx ? 'down' : 'up' });
    setActiveIdx(idx);
    wipeTimerRef.current = window.setTimeout(() => setWipe(null), 680);
  };

  const selectCollection = (c: Collection) => {
    setCollection(c);
    const allowed = COLLECTION_FABRICS[c];
    if (!allowed.includes(activeIdx)) selectFabric(allowed[0]);
  };

  const copyNumber = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
    } catch {
      // Clipboard unavailable (older browsers): the number stays visible.
    }
    setCopied(num);
    window.setTimeout(() => setCopied((cur) => (cur === num ? null : cur)), 1600);
  };

  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const checkoutA11y = useCheckoutA11y();
  const submitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const digits = phone.replace(/\D/g, '');
    if (!checkoutA11y.validate({ name, phone, address })) return;
    if (!name.trim()) return setFormError('من فضلك اكتب الاسم بالكامل');
    if (digits.length < 10) return setFormError('رقم الموبايل غير صحيح — لازم 10 أرقام على الأقل');
    if (!address.trim()) return setFormError('من فضلك اكتب العنوان بالتفصيل');
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await onCodSubmit(
        { name: name.trim(), phone: phone.trim(), governorate, address: address.trim() },
        { lines: buildLines(), total: finalTotal, discountNote },
      );
      if (res.ok && res.orderId) {
        setReceipt({ orderId: res.orderId, fabric: fabric.fabricFullAr, length: lengthCm });
      } else {
        setFormError(res.error ?? 'تعذر إرسال الطلب — حاول مرة أخرى');
      }
    } catch {
      setFormError('تعذر إرسال الطلب — حاول مرة أخرى');
    } finally {
      setSubmitting(false);
    }
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    setReceipt(null);
  };

  const prepaidNumber = prepaidMethod === 'instapay' ? INSTAPAY_NUMBER : VODAFONE_CASH_NUMBER;
  const waText = receipt
    ? `تأكيد طلب نَسِيج — طلب ${receipt.orderId}\nالقماش: ${receipt.fabric}\nالطول المخصص: ${receipt.length} سم\nالإجمالي: ${formatPrice(finalTotal)}`
    : '';

  if (products.length === 0) return null;

  const railSwatches = (
    <>
      {visibleFabrics.map((f) => {
        const idx = fabrics.indexOf(f);
        const isActive = idx === activeIdx;
        return (
          <div key={f.code} className="naseej-rail-item">
            <button
              type="button"
              onClick={() => selectFabric(idx)}
              className={`naseej-swatch${isActive ? ' naseej-swatch-on' : ''}`}
              aria-label={`${f.code} ${f.fabricShortAr}`}
              aria-pressed={isActive}
            >
              <SmartStoreImage src={f.swatchMacroImg} alt={f.fabricShortAr} />
              <span className="naseej-swatch-tag">{f.gsmWeight}</span>
            </button>
            {!isMobile && (
              <span className="naseej-swatch-label">
                <b>{f.code}</b>
                {f.fabricShortAr}
              </span>
            )}
          </div>
        );
      })}
    </>
  );

  const collectionPills = COLLECTIONS.map((c) => (
    <button
      key={c}
      type="button"
      onClick={() => selectCollection(c)}
      className={`naseej-pill${collection === c ? ' naseej-pill-on' : ''}`}
      aria-pressed={collection === c}
    >
      {c}
    </button>
  ));

  const drawerContent = receipt ? (
    <div className="naseej-receipt">
      <Check className="naseej-gold-dot" style={{ width: 40, height: 40, margin: '0 auto 10px', color: '#C69766', background: 'transparent', boxShadow: 'none', animation: 'none' }} />
      <h3>بطاقة تفصيل الأتيليه — Atelier Tailoring Ticket</h3>
      <p>
        تم استلام طلبك بنجاح يا {name.trim() || 'عميلتنا'}
        <br />
        رقم الطلب: <span className="naseej-receipt-id">{receipt.orderId}</span>
        <br />
        القماش: <b>{receipt.fabric}</b>
        <br />
        الطول المخصص: <b>{receipt.length} سم</b> • المقاس: <b>{size}</b>
        <br />
        الإجمالي: <b>{formatPrice(finalTotal)}</b> • {payment === 'prepaid' ? 'دفع مسبق — أرسل إيصال التحويل واتساب' : 'الدفع عند الاستلام'}
      </p>
      <a
        className="naseej-wa-btn"
        href={whatsappHref(waText)}
        target="_blank"
        rel="noreferrer"
      >
        <MessageCircle size={18} />
        تأكيد الطلب واتساب
      </a>
      <button type="button" className="naseej-ghost-btn" onClick={closeDrawer}>
        متابعة التسوق
      </button>
    </div>
  ) : (
    <>
      <section aria-label="تفصيل الطول">
        <p className="naseej-section-title">
          <Ruler size={15} style={{ color: '#C69766' }} />
          طول مخصص بالسنتيمتر
        </p>
        <div className="naseej-length-pills">
          {LENGTH_PILLS.map((cm) => (
            <button
              key={cm}
              type="button"
              onClick={() => {
                setLengthCm(cm);
                setCustomLengthOpen(false);
              }}
              className={`naseej-length-pill-btn${lengthCm === cm && !customLengthOpen ? ' naseej-length-pill-btn-on' : ''}`}
              aria-pressed={lengthCm === cm && !customLengthOpen}
            >
              {cm} سم{cm === 142 ? ' • مقاس الموديل' : ''}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setCustomLengthOpen((v) => !v)}
            className={`naseej-length-pill-btn${customLengthOpen ? ' naseej-length-pill-btn-on' : ''}`}
            aria-pressed={customLengthOpen}
          >
            طول مخصص +
          </button>
        </div>
        {customLengthOpen && (
          <div className="naseej-length-custom">
            <input
              type="number"
              min={fabric.lengthRangeCm.min}
              max={fabric.lengthRangeCm.max}
              value={lengthCm}
              onChange={(ev) => {
                const v = parseInt(ev.target.value, 10);
                if (!Number.isNaN(v)) {
                  setLengthCm(Math.min(fabric.lengthRangeCm.max, Math.max(fabric.lengthRangeCm.min, v)));
                }
              }}
              className="naseej-length-input"
              aria-label="الطول بالسنتيمتر"
            />
            <span className="naseej-length-readout">
              <CountUp value={lengthCm} format={(n) => `${n} سم`} /> — يُفصَّل خصيصاً لكِ
            </span>
          </div>
        )}
        <p className="naseej-free-note">
          <Check size={14} />
          ✓ تفصيل الطول مجاناً قبل الشحن
        </p>
      </section>

      <section aria-label="اختيار الباقة">
        <p className="naseej-section-title">اختاري باقتك</p>
        <button
          type="button"
          onClick={() => setBundle('abaya')}
          className={`naseej-bundle-opt${bundle === 'abaya' ? ' naseej-bundle-opt-on' : ''}`}
          aria-pressed={bundle === 'abaya'}
        >
          <span>
            <b>{fabric.garmentTitleAr} فقط</b>
            <span>قطعة واحدة • تُفصَّل بطولك</span>
          </span>
          <span className="naseej-bundle-price">{formatPrice(payment === 'prepaid' ? prepaidPrice(fabric.price) : fabric.price)}</span>
        </button>
        <button
          type="button"
          onClick={() => setBundle('set')}
          className={`naseej-bundle-opt${bundle === 'set' ? ' naseej-bundle-opt-on' : ''}`}
          aria-pressed={bundle === 'set'}
        >
          <span>
            <b>
              التشكيلة الكاملة
              <span className="naseej-best-tag">الأكثر طلباً</span>
            </b>
            <span>عباية + فستان داخلي حرير + طرحة مطابقة</span>
            <span className="naseej-bundle-save">وفر {formatPrice(NASEEJ_CONFIG.completeSetSave)} + شحن مجاني</span>
          </span>
          <span className="naseej-bundle-price">{formatPrice(payment === 'prepaid' ? prepaidPrice(NASEEJ_CONFIG.completeSetPrice) : NASEEJ_CONFIG.completeSetPrice)}</span>
        </button>
      </section>

      <section aria-label="طريقة الدفع">
        <p className="naseej-section-title">طريقة الدفع</p>
        <div className="naseej-pay-row">
          <button
            type="button"
            onClick={() => setPayment('cod')}
            className={`naseej-pay-opt${payment === 'cod' ? ' naseej-pay-opt-on' : ''}`}
            aria-pressed={payment === 'cod'}
          >
            <b>الدفع عند الاستلام</b>
            <small>الإجمالي الكامل عند الوصول</small>
            <span>{formatPrice(baseTotal)}</span>
          </button>
          <button
            type="button"
            onClick={() => setPayment('prepaid')}
            className={`naseej-pay-opt${payment === 'prepaid' ? ' naseej-pay-opt-on' : ''}`}
            aria-pressed={payment === 'prepaid'}
          >
            <b>دفع مسبق −5%</b>
            <small>إنستاباي أو فودافون كاش</small>
            <span>وفر {formatPrice(prepaidSave)} إضافية + أولوية تفصيل وشحن</span>
          </button>
        </div>
        {payment === 'prepaid' && (
          <>
            <div className="naseej-method-row">
              <button
                type="button"
                onClick={() => setPrepaidMethod('instapay')}
                className={`naseej-method-btn${prepaidMethod === 'instapay' ? ' naseej-method-btn-on' : ''}`}
                aria-pressed={prepaidMethod === 'instapay'}
              >
                إنستاباي
              </button>
              <button
                type="button"
                onClick={() => setPrepaidMethod('vodafone')}
                className={`naseej-method-btn${prepaidMethod === 'vodafone' ? ' naseej-method-btn-on' : ''}`}
                aria-pressed={prepaidMethod === 'vodafone'}
              >
                فودافون كاش
              </button>
            </div>
            <div className="naseej-copy-strip">
              <button
                type="button"
                onClick={() => setCopyOpen((v) => !v)}
                className="naseej-length-pill"
                style={{ marginBottom: copyOpen ? 8 : 0 }}
                aria-expanded={copyOpen}
              >
                {prepaidMethod === 'instapay' ? 'رقم إنستاباي' : 'رقم فودافون كاش'} — {copyOpen ? 'إخفاء' : 'عرض'}
              </button>
              {copyOpen && (
                <>
                  <div className="naseej-copy-row">
                    <span className="naseej-copy-num">{prepaidNumber}</span>
                    <button type="button" className="naseej-copy-btn" onClick={() => copyNumber(prepaidNumber)}>
                      {copied === prepaidNumber ? <Check size={14} /> : <Copy size={14} />}
                      {copied === prepaidNumber ? 'تم النسخ ✓' : 'نسخ'}
                    </button>
                  </div>
                  <p className="naseej-copy-hint">أو أرسل إيصال التحويل واتساب بعد تأكيد المقاس</p>
                </>
              )}
            </div>
          </>
        )}
      </section>

      <form noValidate className="naseej-form" onSubmit={submitOrder}>
        <div className="naseej-form-grid">
          <label className="naseej-field" {...checkoutA11y.labelProps('name')}>
            الاسم بالكامل
            <input type="text" value={name} {...checkoutA11y.fieldProps('name')} onChange={(e) => setName(e.target.value)} placeholder="اكتبي اسمك بالكامل" />
            {checkoutA11y.errorEl('name')}
          </label>
          <label className="naseej-field" {...checkoutA11y.labelProps('phone')}>
            رقم الموبايل (واتساب)
            <input type="tel" dir="ltr" value={phone} {...checkoutA11y.fieldProps('phone')} onChange={(e) => setPhone(e.target.value)} placeholder="01xxxxxxxxx" />
            {checkoutA11y.errorEl('phone')}
          </label>
        </div>
        <div className="naseej-form-grid">
          <label className="naseej-field" {...checkoutA11y.labelProps('governorate')}>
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
          <label className="naseej-field" {...checkoutA11y.labelProps('address')}>
            العنوان بالتفصيل
            <input type="text" value={address} {...checkoutA11y.fieldProps('address')} onChange={(e) => setAddress(e.target.value)} placeholder="اسم الشارع، رقم المبنى، الشقة" />
            {checkoutA11y.errorEl('address')}
          </label>
        </div>
        {formError && <p className="naseej-error">{formError}</p>}
        <button type="submit" className="naseej-cta" disabled={submitting || !codTurnstileReady}>
          {submitting ? 'جاري إرسال الطلب...' : `تأكيد التفصيل والطلب — ${formatPrice(finalTotal)} ←`}
        </button>
        <p style={{ fontSize: 11, fontWeight: 700, color: 'rgba(232,218,203,.6)', margin: 0, textAlign: 'center' }}>
          تفصيل مجاني للطول • استبدال مجاني للمقاس • شحن خلال 24–48 ساعة
        </p>
      </form>
    </>
  );

  return (
    <div className="naseej-root" dir="rtl" style={{ '--naseej-accent': accent } as React.CSSProperties}>
      <style>{NASEEJ_CSS}</style>

      {/* Full-bleed runway stage */}
      <div className="naseej-runway" aria-hidden="true">
        {wipe && <SmartStoreImage src={wipe.prevImg} alt="" className="naseej-runway-img naseej-runway-under" />}
        <SmartStoreImage
          key={fabric.code}
          src={runwayImg}
          alt=""
          className={`naseej-runway-img naseej-runway-top ${motionOn ? 'naseej-kenburns' : 'naseej-breathe'}${wipe ? (wipe.dir === 'down' ? ' naseej-wipe-down' : ' naseej-wipe-up') : ''}`}
        />
        <div className="naseej-vignette" />
      </div>

      {/* Floating dark liquid-glass header */}
      <header className="naseej-header naseej-liquid">
        {onBackToHome && (
          <button type="button" className="naseej-back-btn" onClick={onBackToHome}>
            الرئيسية
          </button>
        )}
        <MerchantLogoMark size={34} />
        <div className="naseej-logo" data-paradigm-wordmark>
          <span className="naseej-logo-line">
            <span className="naseej-logo-ar">نَسِيج</span>
            <span className="naseej-logo-sep">//</span>
            <span className="naseej-logo-en">NASEEJ</span>
            <span className="naseej-gold-dot" />
          </span>
          <span className="naseej-logo-sub">دار الأزياء الراقية • {storeName}</span>
        </div>
        {!isMobile && (
          <div className="naseej-header-center">
            <div className="naseej-pills">{collectionPills}</div>
          </div>
        )}
        <div className="naseej-header-end">
          <button
            type="button"
            onClick={() => setMotionOn((v) => !v)}
            className={`naseej-motion-btn${motionOn ? ' naseej-motion-btn-on' : ''}`}
            aria-pressed={motionOn}
          >
            {motionOn ? <Pause size={13} /> : <Play size={13} />}
            ▶ حركة القماش • {fabric.fabricShortAr}
          </button>
          <button type="button" className="naseej-bag-btn" onClick={() => setDrawerOpen(true)} aria-label="الحقيبة وإتمام الطلب">
            <ShoppingBag size={16} />
            [{String(cartCount).padStart(2, '0')}]
          </button>
        </div>
      </header>

      {isMobile && <div className="naseej-mobile-pills">{collectionPills}</div>}

      {/* Macro fabric swatch rail */}
      {!isMobile ? (
        <nav className="naseej-rail naseej-liquid" aria-label="أقمشة التشكيلة">
          {railSwatches}
        </nav>
      ) : (
        <nav className="naseej-mobile-rail" aria-label="أقمشة التشكيلة">
          {railSwatches}
        </nav>
      )}

      {/* Conversion card (desktop) / pinned dock (mobile) */}
      {!isMobile ? (
        <div key={fabric.code} className="naseej-card naseej-liquid naseej-card-pulse">
          <div key={`t-${fabric.code}`} className="naseej-exhale">
            <p className="naseej-mono-tag">
              {fabric.code} // {fabric.fabricFullAr}
            </p>
            <h2 className="naseej-title">{fabric.garmentTitleAr}</h2>
            <div className="naseej-price-row">
              <span className="naseej-price">
                <CountUp value={fabric.price} format={formatPrice} />
              </span>
              <span className="naseej-price-note">{fabric.drapeNote}</span>
            </div>
          </div>
          <span className="naseej-model-badge">{fabric.modelRef}</span>
          <div className="naseej-size-row">
            <span className="naseej-size-label">المقاس:</span>
            {fabric.sizes.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSize(s)}
                className={`naseej-size-pill${size === s ? ' naseej-size-pill-on' : ''}`}
                aria-pressed={size === s}
              >
                {s}
              </button>
            ))}
          </div>
          <button type="button" className="naseej-length-pill" onClick={() => setDrawerOpen(true)}>
            <Ruler size={15} />
            📏 طول مخصص بالسنتيمتر — {lengthCm} سم
          </button>
          <button type="button" className="naseej-cta" onClick={() => setDrawerOpen(true)}>
            تخصيص الطول والطلب
            <ArrowLeft size={17} />
          </button>
        </div>
      ) : (
        <div className="naseej-dock naseej-liquid">
          <div className="naseej-dock-top">
            <div key={`t-${fabric.code}`} className="naseej-exhale">
              <h2 className="naseej-dock-title">{fabric.garmentTitleAr}</h2>
              <p className="naseej-dock-sub">
                {fabric.code} // {fabric.fabricFullAr} • {fabric.modelRef}
              </p>
            </div>
            <span className="naseej-dock-price">
              <CountUp value={fabric.price} format={formatPrice} />
            </span>
          </div>
          <button type="button" className="naseej-cta" onClick={() => setDrawerOpen(true)}>
            تخصيص الطول والطلب
            <ArrowLeft size={17} />
          </button>
        </div>
      )}

      {/* Tailoring & checkout drawer */}
      {drawerOpen && (
        <>
          <button type="button" className="naseej-backdrop" onClick={closeDrawer} aria-label={st('إغلاق')} />
          <aside className={`naseej-drawer${isMobile ? ' naseej-drawer-mobile' : ''}`} aria-label="تخصيص الطول وإتمام الطلب">
            <div className="naseej-drawer-inner">
              <div className="naseej-drawer-head">
                <div>
                  <h2 className="naseej-drawer-title">تخصيص الطول وإتمام الطلب — {fabric.garmentTitleAr}</h2>
                  <p className="naseej-drawer-sub">
                    {fabric.code} // {fabric.fabricFullAr} • {fabric.gsmWeight}
                  </p>
                </div>
                <button type="button" className="naseej-close-btn" onClick={closeDrawer} aria-label={st('إغلاق')}>
                  <X size={17} />
                </button>
              </div>
              <div className="naseej-fabric-badge">
                <SmartStoreImage src={fabric.swatchMacroImg} alt={fabric.fabricShortAr} />
                <div>
                  <b>{fabric.fabricShortAr}</b>
                  <span>{fabric.drapeNote} • الطول {fabric.lengthRangeCm.min}–{fabric.lengthRangeCm.max} سم</span>
                </div>
              </div>
              {drawerContent}
            </div>
          </aside>
        </>
      )}
    </div>
  );
};
