// ArdLookbook — أَرْض // ARD (furniture & home decor).
// "Two-Page Architectural Lookbook Spread + Page-Turn".
//
// Desktop: a centered two-page book. RIGHT page = full-bleed room photo
// with 3 numbered hotspot pins; LEFT page = editorial sheet for the
// active piece (Mode A) or in-place checkout (Mode B) — the right page
// stays live beside the checkout. Mobile: swipeable room page on top,
// piece card below, checkout in a bottom sheet.
//
// PAYMENT (HARD): no InstaPay handles. Numbers via
// useStoreContactNumbers() — merchant own live, synthetic demo (M2). Prepaid (InstaPay / Vodafone Cash) = −5% via
// prepaidPrice(). The tenant order always records paymentMethod
// 'cash_on_delivery' (parent handles it); the prepaid choice + savings
// are recorded in the order's discountNote. The receipt comes via
// WhatsApp after confirmation.
//
// IMAGES: only product.imageUrl from props + ARD_CONFIG roomPhotoImg.
// No external URLs. Furniture / room scenes only — no people photos.

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useStoreLanguage } from './storeLanguage';
import { MerchantLogoMark } from './BrandLogoMark';
import { SketchSelect } from '../ui/SketchSelect';
import {
  Check,
  Copy,
  MessageCircle,
  Ruler,
  ShieldCheck,
  ShoppingBag,
  Truck,
  X,
} from 'lucide-react';
import type { CartItem, CustomProduct } from '../../types';
import { ARD_CONFIG, prepaidPrice, type ArdSpread, type BundleResult } from '../templateFeatures';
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
export interface ArdLookbookProps {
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


const INK = '#19222B';
const TERRA = '#B85233';
const OLIVE = '#2E3B2B';
const MUTED = '#6C665E';
const CHALK = '#FAF7F1';
const LIMESTONE = '#F3EDE2';

interface ArdSpec {
  w: number;
  d: number;
  round: boolean;
  material: string;
  compareAt?: number;
  warranty: string;
}

const SPECS: Record<string, ArdSpec> = {
  'ard-1': {
    w: 110,
    d: 110,
    round: true,
    material: 'رخام ترافرتين مصري طبيعي • قطر 110 سم • ارتفاع 38 سم',
    compareAt: 8200,
    warranty: 'شحن مؤمّن وتركيب مجاني',
  },
  'ard-2': {
    w: 200,
    d: 90,
    round: false,
    material: 'قماش بوكليه • 3 مقاعد • هيكل خشب زان',
    warranty: 'شحن مؤمّن وتركيب مجاني',
  },
  'ard-3': {
    w: 200,
    d: 140,
    round: false,
    material: 'صوف طبيعي منسوج يدوياً • 200×140 سم',
    warranty: 'شحن مؤمّن وتركيب مجاني',
  },
  'ard-4': {
    w: 40,
    d: 40,
    round: false,
    material: 'قاعدة رخام • إضاءة دافئة 2700K',
    warranty: 'شحن مؤمّن وتركيب مجاني',
  },
  'ard-5': {
    w: 180,
    d: 90,
    round: false,
    material: 'خشب بلوط • 6 مقاعد • تشطيب طبيعي',
    warranty: 'شحن مؤمّن وتركيب مجاني',
  },
  'ard-6': {
    w: 160,
    d: 200,
    round: false,
    material: 'خشب زان • 160×200 سم • تخزين إضافي',
    warranty: 'شحن مؤمّن وتركيب مجاني',
  },
};

const pad2 = (n: number) => String(n).padStart(2, '0');

// ---------------------------------------------------------------------------
// Component-scoped CSS (ard- prefixed; no shared-file edits).
// ---------------------------------------------------------------------------

const ARD_CSS = `
.ard-root{position:relative;min-height:100dvh;display:flex;flex-direction:column;background:${LIMESTONE};color:${INK};overflow-x:clip;font-family:inherit}
.ard-root *{box-sizing:border-box}
.ard-liquid{position:relative;background:linear-gradient(135deg,rgba(255,253,248,.82),rgba(243,237,226,.55));backdrop-filter:blur(18px) saturate(160%);-webkit-backdrop-filter:blur(18px) saturate(160%);border:1px solid rgba(255,255,255,.75);box-shadow:inset 0 1.5px 1px rgba(255,255,255,.9),inset 0 -1px 2px rgba(25,34,43,.06),0 14px 32px -14px rgba(25,34,43,.22)}
.ard-mono{font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace}

/* --- header --- */
.ard-header{margin:14px 20px 0;height:62px;border-radius:999px;display:flex;align-items:center;gap:14px;padding-inline:20px;flex-shrink:0;z-index:20}
.ard-logo{display:flex;flex-direction:column;line-height:1.15;flex-shrink:0;cursor:pointer;background:none;border:0;padding:0;color:inherit;font-family:inherit;text-align:right}
.ard-logo-line{display:flex;align-items:center;gap:6px;font-weight:900;font-size:17px}
.ard-logo-dot{width:8px;height:8px;border-radius:50%;background:${TERRA};flex-shrink:0}
.ard-logo-sub{font-size:10.5px;font-weight:700;color:${MUTED}}
.ard-header-center{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;min-width:0}
.ard-tab{border:0;background:transparent;color:${INK};font-weight:800;font-size:12.5px;padding:8px 14px;border-radius:999px;cursor:pointer;white-space:nowrap;font-family:inherit;transition:background .25s,color .25s}
.ard-tab-on{background:${TERRA};color:#fff;box-shadow:0 6px 16px -6px rgba(184,82,51,.55)}
.ard-bag{display:flex;align-items:center;gap:7px;border:1px solid rgba(25,34,43,.14);background:rgba(250,247,241,.75);color:${INK};font-weight:900;font-size:12.5px;padding:9px 14px;border-radius:999px;cursor:pointer;font-family:inherit;white-space:nowrap;transition:transform .2s}
.ard-bag:hover{transform:translateY(-1px)}
.ard-bag-count{min-width:20px;height:20px;border-radius:999px;background:${TERRA};color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:11px;padding:0 5px}
.ard-back-link{border:0;background:transparent;color:${MUTED};font-weight:800;font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap}

/* --- book --- */
.ard-stage{flex:1 1 auto;display:flex;align-items:stretch;min-height:0;padding:14px 20px 18px}
.ard-book{position:relative;width:100%;height:calc(100dvh - 104px);min-height:480px;border-radius:24px;display:flex;overflow:hidden;background:${CHALK};box-shadow:0 30px 60px -24px rgba(25,34,43,.35),0 4px 14px rgba(25,34,43,.08);perspective:1800px}
.ard-spine{position:absolute;top:0;bottom:0;left:50%;width:44px;transform:translateX(-50%);pointer-events:none;z-index:4;background:linear-gradient(90deg,transparent,rgba(25,34,43,.09) 42%,rgba(255,255,255,.65) 50%,rgba(25,34,43,.09) 58%,transparent)}
.ard-page{position:relative;flex:1 1 50%;min-width:0;overflow:hidden}
.ard-page-right{border-inline-end:1px solid rgba(25,34,43,.08)}
.ard-room-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.ard-room-shade{position:absolute;inset:0;pointer-events:none;background:linear-gradient(180deg,rgba(25,34,43,.08),transparent 22%,transparent 78%,rgba(25,34,43,.22))}
.ard-room-label{position:absolute;top:14px;inset-inline-start:14px;z-index:3;border-radius:999px;padding:6px 12px;font-size:11px;font-weight:900;color:${INK}}
.ard-pin{position:absolute;z-index:3;width:34px;height:34px;border-radius:50%;border:0;background:${CHALK};color:${INK};font-weight:900;font-size:12px;display:flex;align-items:center;justify-content:center;cursor:pointer;font-family:inherit;box-shadow:0 6px 16px -4px rgba(25,34,43,.45),inset 0 1px 0 rgba(255,255,255,.9);transform:translate(-50%,-50%);transition:transform .2s,background .2s,color .2s;animation:ard-pin-pop .45s cubic-bezier(.34,1.56,.64,1) both}
.ard-pin:hover{transform:translate(-50%,-50%) scale(1.12)}
.ard-pin-on{background:${TERRA};color:#fff}
.ard-pin-on::after{content:'';position:absolute;inset:-6px;border-radius:50%;border:2px solid rgba(184,82,51,.75);animation:ard-ring 1.6s ease-out infinite}
.ard-pin-tag{position:absolute;top:-22px;left:50%;transform:translateX(-50%);font-size:8.5px;font-weight:900;letter-spacing:.14em;color:#fff;background:${TERRA};border-radius:999px;padding:2px 7px;white-space:nowrap}
.ard-tip{position:absolute;bottom:calc(100% + 10px);left:50%;transform:translateX(-50%);z-index:4;border-radius:999px;padding:7px 12px;font-size:11.5px;font-weight:900;color:${INK};white-space:nowrap;box-shadow:0 10px 24px -8px rgba(25,34,43,.35)}
.ard-leaf{position:absolute;inset:0;z-index:5;transform-origin:left center;backface-visibility:hidden;animation:ard-leaf-turn 640ms cubic-bezier(.45,0,.25,1) forwards;box-shadow:-18px 0 30px -12px rgba(25,34,43,.35)}
.ard-leaf img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.ard-leaf-shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(25,34,43,0),rgba(25,34,43,.28));animation:ard-leaf-shade 640ms ease forwards}
.ard-dogear{position:absolute;bottom:14px;right:14px;z-index:3;display:flex;flex-direction:column;align-items:flex-end;gap:2px;border:0;background:none;cursor:pointer;font-family:inherit;color:#fff;text-align:end;transition:transform .2s}
.ard-dogear:hover{transform:scale(1.06)}
.ard-dogear-fold{width:54px;height:54px;border-radius:6px 0 0 0;background:linear-gradient(225deg,transparent 49%,rgba(255,255,255,.92) 50%,rgba(243,237,226,.85) 62%,rgba(25,34,43,.18) 100%);box-shadow:-4px -4px 12px rgba(25,34,43,.3);transform:rotate(0deg)}
.ard-dogear-txt{font-size:11.5px;font-weight:900;text-shadow:0 1px 6px rgba(25,34,43,.6)}
.ard-dogear-num{font-size:10px;font-weight:700;opacity:.85;text-shadow:0 1px 6px rgba(25,34,43,.6)}

/* --- left page: editorial sheet --- */
.ard-sheet{position:absolute;inset:0;display:flex;flex-direction:column;padding:20px 22px 18px;background:${CHALK};overflow-y:auto}
.ard-folio{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:10.5px;font-weight:700;color:${MUTED};letter-spacing:.04em;border-bottom:1px solid rgba(25,34,43,.12);padding-bottom:10px}
.ard-folio b{color:${OLIVE}}
.ard-title{font-size:clamp(28px,2.8vw,38px);font-weight:900;line-height:1.25;margin:14px 0 6px}
.ard-material{font-size:12.5px;font-weight:700;color:${MUTED};line-height:1.7}
.ard-price-row{display:flex;align-items:baseline;gap:10px;margin-top:10px}
.ard-price{font-size:24px;font-weight:900;color:${TERRA}}
.ard-compare{font-size:14px;font-weight:700;color:${MUTED};text-decoration:line-through}
.ard-save-tag{font-size:11px;font-weight:900;color:${OLIVE};background:rgba(46,59,43,.1);border-radius:999px;padding:3px 9px}
.ard-viz{margin-top:16px;border:1px solid rgba(25,34,43,.12);border-radius:18px;background:#F4EFE6;padding:12px}
.ard-viz-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12.5px;font-weight:900}
.ard-viz-head span{display:flex;align-items:center;gap:6px}
.ard-viz-tele{font-size:10.5px;font-weight:700;color:${MUTED}}
.ard-viz-box{position:relative;margin-top:10px;border:1px dashed rgba(25,34,43,.28);border-radius:12px;background-image:linear-gradient(rgba(25,34,43,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(25,34,43,.07) 1px,transparent 1px);background-size:22px 22px;overflow:hidden}
.ard-viz-room{position:relative;width:100%;margin:0 auto}
.ard-viz-sofa{position:absolute;top:6%;inset-inline-start:20%;width:60%;height:13%;border:2px solid ${OLIVE};border-radius:8px;opacity:.55}
.ard-viz-sofa-txt{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);font-size:9px;font-weight:900;color:${OLIVE}}
.ard-viz-piece{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:rgba(184,82,51,.28);border:2px solid ${TERRA};display:flex;align-items:center;justify-content:center;transition:width .35s,height .35s}
.ard-viz-piece-round{border-radius:50%}
.ard-viz-piece-txt{font-size:9.5px;font-weight:900;color:${TERRA};white-space:nowrap}
.ard-viz-arrow{display:flex;align-items:center;gap:6px;margin-top:8px;font-size:11px;font-weight:900}
.ard-viz-line{flex:1;height:2px;background:${MUTED};position:relative}
.ard-viz-line::before,.ard-viz-line::after{content:'';position:absolute;top:50%;width:7px;height:7px;border-top:2px solid ${MUTED};border-inline-start:2px solid ${MUTED}}
.ard-viz-line::before{inset-inline-start:0;transform:translateY(-50%) rotate(-45deg)}
.ard-viz-line::after{inset-inline-end:0;transform:translateY(-50%) rotate(135deg)}
.ard-viz-badge{border-radius:999px;padding:4px 10px;font-size:11px;font-weight:900;white-space:nowrap}
.ard-viz-badge-ok{background:${OLIVE};color:#fff}
.ard-viz-badge-warn{background:${TERRA};color:#fff}
.ard-room-pills{display:flex;gap:6px;margin-top:10px;flex-wrap:wrap}
.ard-room-pill{border:1px solid rgba(25,34,43,.2);background:transparent;color:${INK};font-weight:800;font-size:11.5px;padding:6px 12px;border-radius:999px;cursor:pointer;font-family:inherit;transition:background .2s,color .2s}
.ard-room-pill-on{background:${OLIVE};color:#fff;border-color:${OLIVE}}
.ard-cta-row{display:flex;gap:10px;margin-top:auto;padding-top:16px}
.ard-cta-primary{flex:1;border:0;border-radius:999px;padding:14px 16px;font-weight:900;font-size:14px;cursor:pointer;font-family:inherit;color:#fff;box-shadow:0 12px 24px -10px rgba(184,82,51,.6);transition:transform .2s}
.ard-cta-primary:hover{transform:translateY(-1px)}
.ard-cta-secondary{border:1.5px solid ${INK};background:transparent;color:${INK};border-radius:999px;padding:14px 16px;font-weight:900;font-size:12.5px;cursor:pointer;font-family:inherit;white-space:nowrap;transition:background .2s}
.ard-cta-secondary:hover{background:rgba(25,34,43,.06)}

/* --- left page: checkout --- */
.ard-check{display:flex;flex-direction:column;gap:12px}
.ard-check-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ard-check-title{font-size:16px;font-weight:900}
.ard-return{display:flex;align-items:center;gap:4px;border:0;background:rgba(25,34,43,.06);color:${INK};font-weight:800;font-size:11.5px;padding:7px 11px;border-radius:999px;cursor:pointer;font-family:inherit}
.ard-bundle-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ard-bundle{border:1.5px solid rgba(25,34,43,.16);border-radius:16px;background:#fff;padding:11px 12px;text-align:right;cursor:pointer;font-family:inherit;color:${INK};transition:border-color .2s,box-shadow .2s}
.ard-bundle-on{border-color:${TERRA};box-shadow:0 8px 20px -10px rgba(184,82,51,.45)}
.ard-bundle-name{font-size:12px;font-weight:900}
.ard-bundle-price{font-size:16px;font-weight:900;color:${TERRA};margin-top:4px}
.ard-bundle-sub{font-size:10.5px;font-weight:700;color:${MUTED};margin-top:3px;line-height:1.6}
.ard-bundle-save{display:inline-block;margin-top:6px;font-size:10.5px;font-weight:900;color:#fff;background:${OLIVE};border-radius:999px;padding:3px 9px}
.ard-pay-switch{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ard-pay{border:1.5px solid rgba(25,34,43,.16);border-radius:16px;background:#fff;padding:10px 12px;cursor:pointer;font-family:inherit;color:${INK};text-align:right;transition:border-color .2s}
.ard-pay-on{border-color:${TERRA};box-shadow:0 8px 20px -10px rgba(184,82,51,.45)}
.ard-pay-name{font-size:12.5px;font-weight:900}
.ard-pay-sub{font-size:11px;font-weight:800;margin-top:3px}
.ard-pay-save{font-size:10.5px;font-weight:900;color:${TERRA};margin-top:2px}
.ard-pay-methods{display:flex;gap:6px;margin-top:8px}
.ard-pay-method{flex:1;border:1px solid rgba(25,34,43,.16);background:transparent;color:${INK};font-weight:800;font-size:11px;padding:7px 6px;border-radius:999px;cursor:pointer;font-family:inherit}
.ard-pay-method-on{background:${INK};color:#fff;border-color:${INK}}
.ard-copy-strip{display:flex;align-items:center;gap:8px;border-radius:14px;padding:9px 12px;font-size:12px;font-weight:900;color:${INK}}
.ard-copy-num{font-size:14px;letter-spacing:.06em}
.ard-copy-btn{display:flex;align-items:center;gap:4px;border:0;background:${TERRA};color:#fff;font-weight:900;font-size:11px;padding:6px 10px;border-radius:999px;cursor:pointer;font-family:inherit;margin-inline-start:auto}
.ard-form-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ard-field{display:flex;flex-direction:column;gap:4px;font-size:11.5px;font-weight:800}
.ard-field-full{grid-column:1 / -1}
.ard-input{width:100%;padding:10px 12px;border-radius:12px;border:1px solid rgba(25,34,43,.22);background:#fff;font-weight:700;font-size:16px;color:${INK};font-family:inherit;outline:none}
.ard-input:focus{border-color:${TERRA}}
.ard-error{font-size:11.5px;font-weight:900;color:#B3261E}
.ard-submit{width:100%;border:0;border-radius:999px;padding:14px 16px;font-weight:900;font-size:14px;cursor:pointer;font-family:inherit;color:#fff;box-shadow:0 12px 24px -10px rgba(184,82,51,.6);transition:transform .2s}
.ard-submit:hover{transform:translateY(-1px)}
.ard-submit:disabled{opacity:.55;cursor:wait}
.ard-trust{font-size:11px;font-weight:800;color:${MUTED};text-align:center;line-height:1.8}

/* --- certificate --- */
.ard-cert{border:1.5px solid rgba(46,59,43,.35);border-radius:18px;background:#fff;padding:18px 16px;text-align:center;display:flex;flex-direction:column;gap:8px;align-items:center}
.ard-cert-icon{width:52px;height:52px;border-radius:50%;background:${OLIVE};color:#fff;display:flex;align-items:center;justify-content:center}
.ard-cert-title{font-size:17px;font-weight:900}
.ard-cert-id{font-size:12px;font-weight:900;color:${TERRA}}
.ard-cert-line{font-size:12.5px;font-weight:700;color:${MUTED};line-height:1.8}
.ard-cert-wa{display:flex;align-items:center;gap:7px;border-radius:999px;background:#25D366;color:#fff;font-weight:900;font-size:13px;padding:11px 18px;text-decoration:none}
.ard-cert-btn{border:1.5px solid ${INK};background:transparent;color:${INK};border-radius:999px;padding:10px 18px;font-weight:900;font-size:12.5px;cursor:pointer;font-family:inherit}

/* --- mobile --- */
.ard-mheader{margin:10px 12px 0;height:52px;border-radius:999px;display:flex;align-items:center;justify-content:space-between;padding-inline:14px;flex-shrink:0;z-index:20}
.ard-mheader .ard-logo-line{font-size:15px}
.ard-mheader .ard-logo-sub{font-size:9.5px}
.ard-mpills{display:flex;gap:8px;padding:12px 12px 4px;overflow-x:auto;scrollbar-width:none;flex-shrink:0}
.ard-mpills::-webkit-scrollbar{display:none}
.ard-mpills .ard-tab{border:1px solid rgba(25,34,43,.14);background:rgba(250,247,241,.8)}
.ard-mpills .ard-tab-on{background:${TERRA};color:#fff;border-color:${TERRA}}
.ard-mroom{position:relative;margin:8px 12px 0;border-radius:20px;overflow:hidden;aspect-ratio:4/3;flex-shrink:0;box-shadow:0 18px 36px -16px rgba(25,34,43,.4)}
.ard-mroom .ard-pin{width:32px;height:32px;font-size:11px}
.ard-swipe-pill{position:absolute;bottom:10px;left:50%;transform:translateX(-50%);z-index:3;border-radius:999px;padding:6px 13px;font-size:11px;font-weight:900;color:${INK};white-space:nowrap}
.ard-mcard{margin:12px 12px 0;border-radius:20px;padding:16px;flex-shrink:0}
.ard-mcard-title{font-size:17px;font-weight:900;line-height:1.35}
.ard-mcard-price{display:flex;align-items:baseline;gap:8px;margin-top:6px}
.ard-mcard-badge{margin-top:10px;width:100%;border:1px dashed rgba(46,59,43,.4);background:rgba(46,59,43,.06);color:${OLIVE};font-weight:900;font-size:12px;padding:9px 12px;border-radius:12px;cursor:pointer;font-family:inherit;text-align:center}
.ard-mcard-cta{position:sticky;bottom:0;margin:12px 12px calc(12px + env(safe-area-inset-bottom));flex-shrink:0}
.ard-mcard-cta button{width:100%;border:0;border-radius:999px;padding:15px 16px;font-weight:900;font-size:14px;cursor:pointer;font-family:inherit;color:#fff;box-shadow:0 12px 24px -10px rgba(184,82,51,.6)}
.ard-mcard-micro{display:block;text-align:center;font-size:10.5px;font-weight:900;color:${OLIVE};margin-top:6px}
.ard-sheet-back{position:fixed;inset:0;background:rgba(25,34,43,.45);z-index:50;animation:ard-fade .25s ease both}
.ard-sheet{position:fixed;left:0;right:0;bottom:0;height:80dvh;z-index:51;background:${CHALK};border-radius:24px 24px 0 0;overflow-y:auto;padding:16px 16px calc(20px + env(safe-area-inset-bottom));box-shadow:0 -18px 40px rgba(25,34,43,.35);animation:ard-sheet-up .32s cubic-bezier(.32,.72,.24,1) both}
.ard-sheet-close{display:flex;justify-content:flex-end}
.ard-sheet-close button{border:0;background:rgba(25,34,43,.08);color:${INK};width:34px;height:34px;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center}

@keyframes ard-pin-pop{from{opacity:0;transform:translate(-50%,-50%) scale(0)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
@keyframes ard-ring{0%{transform:scale(.85);opacity:.9}100%{transform:scale(1.5);opacity:0}}
@keyframes ard-leaf-turn{from{transform:rotateY(0deg)}to{transform:rotateY(-180deg)}}
@keyframes ard-leaf-shade{from{opacity:0}50%{opacity:1}to{opacity:0}}
@keyframes ard-fade{from{opacity:0}to{opacity:1}}
@keyframes ard-sheet-up{from{transform:translateY(40px);opacity:.6}to{transform:translateY(0);opacity:1}}
@media (prefers-reduced-motion: reduce){
  .ard-pin,.ard-leaf,.ard-sheet{animation-duration:.01ms !important}
  .ard-pin-on::after{animation:none}
  .ard-cta-primary,.ard-submit,.ard-bag,.ard-dogear{transition:none}
}
`;

// ---------------------------------------------------------------------------
// Room Scale Visualizer — top-down blueprint: room rectangle, sofa outline
// on the side, scaled silhouette of the active piece, live clearance arrow.
// clearanceCm = Math.round((roomWidthCm - pieceW - 60) / 2)
// ---------------------------------------------------------------------------

interface RoomVisualizerProps {
  room: { id: string; label: string; widthCm: number; depthCm: number };
  spec: ArdSpec;
  pieceLabel: string;
  onSelectRoom?: (id: string) => void;
}

const RoomVisualizer: React.FC<RoomVisualizerProps> = ({
  room,
  spec,
  pieceLabel,
  onSelectRoom,
}) => {
  const clearance = Math.round((room.widthCm - spec.w - 60) / 2);
  const comfortable = clearance >= 80;
  const pieceWPct = Math.max(8, Math.min(92, (spec.w / room.widthCm) * 100));
  const pieceHPct = Math.max(10, Math.min(80, (spec.d / room.depthCm) * 100));
  return (
    <div className="ard-viz">
      <div className="ard-viz-head">
        <span>
          <Ruler size={15} />
          مقارنة الحجم بمساحة غرفتك
        </span>
        <span className="ard-viz-tele">
          {room.label} • {room.widthCm}×{room.depthCm} سم
        </span>
      </div>
      <div className="ard-viz-box">
        <div
          className="ard-viz-room"
          style={{ aspectRatio: `${room.widthCm} / ${room.depthCm}` }}
        >
          <div className="ard-viz-sofa"><span className="ard-viz-sofa-txt">كنبة</span></div>
          <div
            className={`ard-viz-piece${spec.round ? ' ard-viz-piece-round' : ''}`}
            style={{ width: `${pieceWPct}%`, height: `${pieceHPct}%` }}
          >
            <span className="ard-viz-piece-txt">{pieceLabel}</span>
          </div>
        </div>
      </div>
      <div className="ard-viz-arrow">
        <span className="ard-viz-line" />
        <span
          className={`ard-viz-badge ${comfortable ? 'ard-viz-badge-ok' : 'ard-viz-badge-warn'}`}
        >
          {comfortable
            ? `ممر حركة ${clearance} سم مريح ✓`
            : `ممر ضيق ${clearance} سم — جرّب غرفة أكبر`}
        </span>
        <span className="ard-viz-line" />
      </div>
      <div className="ard-room-pills">
        {ARD_CONFIG.roomPresets.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`ard-room-pill${p.id === room.id ? ' ard-room-pill-on' : ''}`}
            onClick={() => onSelectRoom?.(p.id)}
            aria-pressed={p.id === room.id}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Checkout panel — shared by desktop Mode B (left page) and the mobile
// bottom sheet. Bundle choice + payment switcher + 2×2 form + submit.
// On success it morphs into a Delivery & Installation Certificate with
// the RETURNED orderId (never a hardcoded id).
// ---------------------------------------------------------------------------

interface CheckoutPanelProps {
  piece: CustomProduct;
  spec: ArdSpec;
  spread: ArdSpread;
  bundleSel: 'piece' | 'room';
  onBundleSel: (b: 'piece' | 'room') => void;
  formatPrice: (n: number) => string;
  accent: string;
  onAccText: string;
  onCodSubmit: (fields: CodFields, order: CodOrder) => Promise<CodSubmitResult>;
  storeName: string;
  onBackToModeA: () => void;
  onDone: () => void;
}

const CheckoutPanel: React.FC<CheckoutPanelProps> = ({
  piece,
  spec,
  spread,
  bundleSel,
  onBundleSel,
  formatPrice,
  accent,
  onAccText,
  onCodSubmit,
  storeName,
  onBackToModeA,
  onDone,
}) => {
  const { instapayNumber: INSTAPAY_NUMBER, vodafoneCashNumber: VODAFONE_CASH_NUMBER, whatsappHref } = useStoreContactNumbers(); // M2: merchant own / demo synthetic
  const [pay, setPay] = useState<'cod' | 'prepaid'>('cod');
  const [prepaidMethod, setPrepaidMethod] = useState<'instapay' | 'vodafone'>(
    'instapay',
  );
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [governorate, setGovernorate] = useState(GOVERNORATES[0]);
  const [address, setAddress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [doneId, setDoneId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const bundle = spread.fullRoomBundle;
  const baseTotal = bundleSel === 'room' ? bundle.bundlePrice : piece.price;
  const prepaidTotal = prepaidPrice(baseTotal, ARD_CONFIG.prepaidDiscountPct);
  const total = pay === 'prepaid' ? prepaidTotal : baseTotal;
  const prepaidSave = baseTotal - prepaidTotal;
  const payNumber =
    prepaidMethod === 'instapay' ? INSTAPAY_NUMBER : VODAFONE_CASH_NUMBER;
  const payMethodLabel =
    prepaidMethod === 'instapay' ? 'إنستا باي' : 'فودافون كاش';
  const pieceLabel =
    bundleSel === 'room' ? bundle.labelAr : piece.name;

  const copyNumber = async () => {
    try {
      await navigator.clipboard.writeText(payNumber);
    } catch {
      // Clipboard unavailable — the number is still visible to copy by hand.
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  // Stage 1 G: COD submit disabled until store_checkout token.
  const codTurnstileReady = useCodTurnstileGate();
  const checkoutA11y = useCheckoutA11y();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const digits = phone.replace(/\D/g, '');
    if (!checkoutA11y.validate({ name, phone, address })) return;
    if (!name.trim() || !address.trim() || digits.length < 10) {
      setError('من فضلك أكمل الاسم والعنوان، ورقم موبايل صحيح (10 أرقام على الأقل)');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const notes: string[] = [];
      if (bundleSel === 'room') {
        notes.push(
          `${bundle.labelAr} (-${bundle.discountPct}%): وفّر ${formatPrice(bundle.savings)}`,
        );
      }
      if (pay === 'prepaid') {
        notes.push(
          `دفع مسبق ${payMethodLabel} −${ARD_CONFIG.prepaidDiscountPct}%: وفّر ${formatPrice(prepaidSave)} — أرسل الإيصال واتساب بعد الطلب`,
        );
      }
      const lines: CodLineInput[] = [
        { product: piece, size: '', color: '', qty: 1, unitPrice: total },
      ];
      const res = await onCodSubmit(
        {
          name: name.trim(),
          phone: phone.trim(),
          governorate,
          address: address.trim(),
        },
        {
          lines,
          total,
          discountNote: notes.length > 0 ? notes.join(' • ') : undefined,
        },
      );
      if (res.ok && res.orderId) setDoneId(res.orderId);
      else setError(res.error ?? 'تعذر إرسال الطلب — حاول مرة أخرى');
    } catch {
      setError('تعذر إرسال الطلب — حاول مرة أخرى');
    } finally {
      setSubmitting(false);
    }
  };

  if (doneId) {
    return (
      <div className="ard-cert">
        <div className="ard-cert-icon">
          <ShieldCheck size={26} />
        </div>
        <p className="ard-cert-title">شهادة التوصيل والتركيب</p>
        <p className="ard-cert-id">رقم الطلب: {doneId}</p>
        <p className="ard-cert-line">
          {pieceLabel}
          <br />
          من متجر {storeName} — شحن مؤمّن ضد الكسر • تركيب مجاني في المنزل • ضمان
          5 سنوات
        </p>
        <p className="ard-cert-line">
          <Truck size={14} style={{ verticalAlign: '-2px', marginInlineEnd: 4 }} />
          التوصيل والتركيب (خدمة الوايت جلوف): خلال 3–5 أيام عمل — نافذة
          التوصيل من 10 صباحاً حتى 6 مساءً، وهنكلمك قبلها بيوم للتأكيد.
        </p>
        <a
          className="ard-cert-wa"
          href={whatsappHref()}
          target="_blank"
          rel="noreferrer"
        >
          <MessageCircle size={16} />
          أرسل الإيصال واتساب
        </a>
        <button type="button" className="ard-cert-btn" onClick={onDone}>
          متابعة التصفح
        </button>
      </div>
    );
  }

  return (
    <form noValidate className="ard-check" onSubmit={submit}>
      <div className="ard-check-top">
        <p className="ard-check-title">إتمام الطلب — {piece.name}</p>
        <button type="button" className="ard-return" onClick={onBackToModeA}>
          <X size={13} />
          رجوع للمقاسات
        </button>
      </div>

      <div className="ard-bundle-grid">
        <button
          type="button"
          className={`ard-bundle${bundleSel === 'piece' ? ' ard-bundle-on' : ''}`}
          onClick={() => onBundleSel('piece')}
          aria-pressed={bundleSel === 'piece'}
        >
          <span className="ard-bundle-name">القطعة فقط</span>
          <span className="ard-bundle-price" style={{ display: 'block' }}>
            {formatPrice(piece.price)}
          </span>
          <span className="ard-bundle-sub" style={{ display: 'block' }}>
            شحن وتركيب مجاني
          </span>
        </button>
        <button
          type="button"
          className={`ard-bundle${bundleSel === 'room' ? ' ard-bundle-on' : ''}`}
          onClick={() => onBundleSel('room')}
          aria-pressed={bundleSel === 'room'}
        >
          <span className="ard-bundle-name">الغرفة كاملة</span>
          <span className="ard-bundle-price" style={{ display: 'block' }}>
            {formatPrice(bundle.bundlePrice)}
          </span>
          <span
            className="ard-bundle-save"
          >{`وفّر ${formatPrice(bundle.savings)} (-${bundle.discountPct}%)`}</span>
          <span className="ard-bundle-sub" style={{ display: 'block' }}>
            شحن وتركيب مجاني
          </span>
        </button>
      </div>

      <div>
        <div className="ard-pay-switch">
          <button
            type="button"
            className={`ard-pay${pay === 'cod' ? ' ard-pay-on' : ''}`}
            onClick={() => setPay('cod')}
            aria-pressed={pay === 'cod'}
          >
            <span className="ard-pay-name" style={{ display: 'block' }}>
              الدفع عند الاستلام
            </span>
            <span className="ard-pay-sub" style={{ display: 'block' }}>
              {formatPrice(baseTotal)}
            </span>
          </button>
          <button
            type="button"
            className={`ard-pay${pay === 'prepaid' ? ' ard-pay-on' : ''}`}
            onClick={() => setPay('prepaid')}
            aria-pressed={pay === 'prepaid'}
          >
            <span className="ard-pay-name" style={{ display: 'block' }}>
              إنستا باي / فودافون كاش
            </span>
            <span className="ard-pay-sub" style={{ display: 'block' }}>
              {formatPrice(prepaidTotal)}
            </span>
            <span className="ard-pay-save" style={{ display: 'block' }}>
              {`خصم فوري ${ARD_CONFIG.prepaidDiscountPct}% 🔥 — وفر ${formatPrice(prepaidSave)} إضافية + أولوية شحن`}
            </span>
          </button>
        </div>
        {pay === 'prepaid' && (
          <>
            <div className="ard-pay-methods">
              <button
                type="button"
                className={`ard-pay-method${prepaidMethod === 'instapay' ? ' ard-pay-method-on' : ''}`}
                onClick={() => setPrepaidMethod('instapay')}
                aria-pressed={prepaidMethod === 'instapay'}
              >
                إنستا باي
              </button>
              <button
                type="button"
                className={`ard-pay-method${prepaidMethod === 'vodafone' ? ' ard-pay-method-on' : ''}`}
                onClick={() => setPrepaidMethod('vodafone')}
                aria-pressed={prepaidMethod === 'vodafone'}
              >
                فودافون كاش
              </button>
            </div>
            <div className="ard-copy-strip ard-liquid" style={{ marginTop: 8 }}>
              <span>{payMethodLabel}:</span>
              <span className="ard-copy-num ard-mono" dir="ltr">
                {payNumber}
              </span>
              <button type="button" className="ard-copy-btn" onClick={copyNumber}>
                {copied ? (
                  <>
                    <Check size={12} /> تم النسخ ✓
                  </>
                ) : (
                  <>
                    <Copy size={12} /> نسخ
                  </>
                )}
              </button>
            </div>
            <p className="ard-trust" style={{ marginTop: 6 }}>
              أو أرسل الإيصال واتساب بعد الطلب
            </p>
          </>
        )}
      </div>

      <div className="ard-form-grid">
        <label className="ard-field" {...checkoutA11y.labelProps('name')}>
          الاسم بالكامل
          <input
            className="ard-input"
            type="text"
            value={name} {...checkoutA11y.fieldProps('name')}
            onChange={(e) => setName(e.target.value)}
            placeholder="ادخل اسمك بالكامل"
          />
          {checkoutA11y.errorEl('name')}
        </label>
        <label className="ard-field" {...checkoutA11y.labelProps('phone')}>
          رقم الموبايل (واتساب)
          <input
            className="ard-input"
            type="tel"
            dir="ltr"
            value={phone} {...checkoutA11y.fieldProps('phone')}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="01xxxxxxxxx"
          />
          {checkoutA11y.errorEl('phone')}
        </label>
        <label className="ard-field" {...checkoutA11y.labelProps('governorate')}>
          المحافظة
          <SketchSelect id={checkoutA11y.fieldId('governorate')} dataAttributes={{ 'data-checkout-field': 'governorate' }}
            value={governorate}
            onChange={(v) => setGovernorate(v)}
            options={GOVERNORATES.map((g) => ({ value: g, label: g }))}
            theme="light"
            aria-label="المحافظة"
            menuFontFamily="var(--store-font-family, inherit)"
            accentColor={accent}
            className="ard-input"
          />
        </label>
        <label className="ard-field" {...checkoutA11y.labelProps('address')}>
          العنوان بالتفصيل
          <input
            className="ard-input"
            type="text"
            value={address} {...checkoutA11y.fieldProps('address')}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="اسم الشارع، رقم المبنى، الشقة"
          />
          {checkoutA11y.errorEl('address')}
        </label>
      </div>

      {error && <p className="ard-error">{error}</p>}

      <button
        type="submit"
        className="ard-submit"
        style={{ backgroundColor: accent, color: onAccText }}
        disabled={submitting || !codTurnstileReady}
      >
        {submitting
          ? 'جاري إرسال الطلب...'
          : `تأكيد الطلب الآن — ${formatPrice(total)} ←`}
      </button>
      <p className="ard-trust">
        ✓ شحن مؤمّن ضد الكسر • ✓ تركيب مجاني في المنزل • ✓ ضمان 5 سنوات
      </p>
      <p className="ard-trust" style={{ fontSize: 10.5 }}>
        {spec.warranty}
      </p>
    </form>
  );
};

// ---------------------------------------------------------------------------
// ArdLookbook — main component.
// ---------------------------------------------------------------------------

export const ArdLookbook: React.FC<ArdLookbookProps> = ({
  products,
  accent,
  onAccText,
  formatPrice,
  layout,
  cart,
  onCodSubmit,
  storeName,
  onBackToHome,
}) => {
  const { st } = useStoreLanguage();
  // Spread 01 defaults to the LUNA table (hotspot 02 = ard-1).
  const [spreadIdx, setSpreadIdx] = useState(0);
  const [activeIdx, setActiveIdx] = useState(1);
  const [roomPresetId, setRoomPresetId] = useState('4x3.5');
  const [mode, setMode] = useState<'A' | 'B'>('A');
  const [bundleSel, setBundleSel] = useState<'piece' | 'room'>('piece');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [leaf, setLeaf] = useState<{ fromImg: string; toIdx: number } | null>(
    null,
  );
  const leafTimer = useRef<number | null>(null);
  const dragX = useRef<number | null>(null);

  const findProduct = useCallback(
    (id: string) => products.find((p) => p.id === id) ?? products[0],
    [products],
  );

  const spread = ARD_CONFIG.spreads[spreadIdx] ?? ARD_CONFIG.spreads[0];
  const safeActiveIdx = Math.min(activeIdx, spread.hotspots.length - 1);
  const hotspot =
    spread.hotspots[safeActiveIdx] ?? spread.hotspots[0];
  const activeProduct = hotspot ? findProduct(hotspot.productId) : products[0];
  const spec: ArdSpec = activeProduct
    ? (SPECS[activeProduct.id] ?? {
        w: 100,
        d: 100,
        round: false,
        material: activeProduct.description ?? '',
        compareAt: activeProduct.originalPrice,
        warranty: 'شحن مؤمّن وتركيب مجاني',
      })
    : {
        w: 100,
        d: 100,
        round: false,
        material: '',
        warranty: 'شحن مؤمّن وتركيب مجاني',
      };
  const room =
    ARD_CONFIG.roomPresets.find((r) => r.id === roomPresetId) ??
    ARD_CONFIG.roomPresets[1];
  const clearance = Math.round((room.widthCm - spec.w - 60) / 2);
  const comfortable = clearance >= 80;
  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const piecePrice = activeProduct ? activeProduct.price : 0;
  const prepaidPiece = prepaidPrice(
    piecePrice,
    ARD_CONFIG.prepaidDiscountPct,
  );
  const displaySpread = leaf ? ARD_CONFIG.spreads[leaf.toIdx] : spread;
  const displayImg = displaySpread.roomPhotoImg;

  useEffect(
    () => () => {
      if (leafTimer.current !== null) window.clearTimeout(leafTimer.current);
    },
    [],
  );

  const goToSpread = useCallback(
    (next: number) => {
      if (leaf) return;
      const total = ARD_CONFIG.spreads.length;
      const toIdx = ((next % total) + total) % total;
      if (toIdx === spreadIdx) return;
      setLeaf({ fromImg: spread.roomPhotoImg, toIdx });
      leafTimer.current = window.setTimeout(() => {
        setSpreadIdx(toIdx);
        const hs = ARD_CONFIG.spreads[toIdx].hotspots;
        const lunaIdx = hs.findIndex((h) => h.productId === 'ard-1');
        setActiveIdx(lunaIdx >= 0 ? lunaIdx : 0);
        setMode('A');
        setLeaf(null);
      }, 640);
    },
    [leaf, spreadIdx, spread],
  );

  const goNext = useCallback(() => goToSpread(spreadIdx + 1), [
    goToSpread,
    spreadIdx,
  ]);
  const goPrev = useCallback(() => goToSpread(spreadIdx - 1), [
    goToSpread,
    spreadIdx,
  ]);

  useEffect(() => {
    if (sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goNext();
      else if (e.key === 'ArrowRight') goPrev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goNext, goPrev, sheetOpen]);

  const cycleRoom = useCallback(() => {
    setRoomPresetId((prev) => {
      const idx = ARD_CONFIG.roomPresets.findIndex((r) => r.id === prev);
      const next =
        ARD_CONFIG.roomPresets[(idx + 1) % ARD_CONFIG.roomPresets.length];
      return next.id;
    });
  }, []);

  const openPieceCheckout = useCallback(() => {
    setBundleSel('piece');
    if (layout === 'mobile') setSheetOpen(true);
    else setMode('B');
  }, [layout]);

  const openRoomCheckout = useCallback(() => {
    setBundleSel('room');
    if (layout === 'mobile') setSheetOpen(true);
    else setMode('B');
  }, [layout]);

  const openBagCheckout = useCallback(() => {
    setBundleSel('piece');
    if (layout === 'mobile') setSheetOpen(true);
    else setMode('B');
  }, [layout]);

  const onDragStart = (e: React.PointerEvent) => {
    dragX.current = e.clientX;
  };
  const onDragEnd = (e: React.PointerEvent) => {
    if (dragX.current === null) return;
    const dx = e.clientX - dragX.current;
    dragX.current = null;
    if (dx < -48) goNext();
    else if (dx > 48) goPrev();
  };

  if (!products.length || !activeProduct || !hotspot) {
    return (
      <div dir="rtl" className="ard-root">
        <style>{ARD_CSS}</style>
        <p style={{ padding: 24, fontWeight: 800 }}>
          لا توجد قطع متاحة حالياً في كتالوج أَرْض.
        </p>
      </div>
    );
  }

  const headerTabs = (
    <>
      {ARD_CONFIG.spreads.map((s, i) => (
        <button
          key={s.id}
          type="button"
          className={`ard-tab${i === spreadIdx ? ' ard-tab-on' : ''}`}
          onClick={() => goToSpread(i)}
          aria-pressed={i === spreadIdx}
        >
          {s.tabLabelAr}
        </button>
      ))}
    </>
  );

  const pins = !leaf && (
    <>
      {displaySpread.hotspots.map((h, i) => {
        const pinProduct = findProduct(h.productId);
        const isActive = i === safeActiveIdx;
        return (
          <button
            key={`${displaySpread.id}-${h.pinNum}`}
            type="button"
            className={`ard-pin${isActive ? ' ard-pin-on' : ''}`}
            style={{
              left: `${h.x}%`,
              top: `${h.y}%`,
              animationDelay: `${i * 65}ms`,
            }}
            onClick={() => setActiveIdx(i)}
            aria-label={h.shortLabelAr}
            aria-pressed={isActive}
          >
            {isActive && <span className="ard-pin-tag">ACTIVE</span>}
            {h.pinNum}
            {isActive && pinProduct && (
              <span className="ard-tip ard-liquid">
                {h.shortLabelAr} — {formatPrice(pinProduct.price)}
              </span>
            )}
          </button>
        );
      })}
    </>
  );

  const checkoutProps = {
    piece: activeProduct,
    spec,
    spread,
    bundleSel,
    onBundleSel: setBundleSel,
    formatPrice,
    accent,
    onAccText,
    onCodSubmit,
    storeName,
  };

  // ---------------------------------------------------------- MOBILE ----
  if (layout === 'mobile') {
    return (
      <div dir="rtl" className="ard-root">
        <style>{ARD_CSS}</style>
        <header className="ard-mheader ard-liquid">
          <MerchantLogoMark size={34} />
          <button
            type="button"
            className="ard-logo" data-paradigm-wordmark
            onClick={onBackToHome}
            aria-label="أَرْض // ARD"
          >
            <span className="ard-logo-line">
              أَرْض <span style={{ opacity: 0.45 }}>//</span> ARD
              <span className="ard-logo-dot" />
            </span>
            <span className="ard-logo-sub">كتالوج الأثاث والديكور</span>
          </button>
          <button
            type="button"
            className="ard-bag"
            onClick={openBagCheckout}
            aria-label={st('السلة وإتمام الطلب')}
          >
            <ShoppingBag size={15} />
            <span className="ard-bag-count">{cartCount}</span>
          </button>
        </header>

        <div className="ard-mpills">{headerTabs}</div>

        <div
          className="ard-mroom"
          onPointerDown={onDragStart}
          onPointerUp={onDragEnd}
        >
          <SmartStoreImage className="ard-room-img" src={displayImg} alt={displaySpread.tabLabelAr} />
          <div className="ard-room-shade" />
          <div className="ard-room-label ard-liquid">
            {displaySpread.tabLabelAr} • {displaySpread.pageNum} /{' '}
            {pad2(ARD_CONFIG.spreads.length)}
          </div>
          {pins}
          {leaf && (
            <div className="ard-leaf">
              <SmartStoreImage src={leaf.fromImg} alt="" />
              <div className="ard-leaf-shade" />
            </div>
          )}
          <span className="ard-swipe-pill ard-liquid">اسحب لقلب الصفحة ←</span>
        </div>

        <div className="ard-mcard ard-liquid">
          <p className="ard-mcard-title">{activeProduct.name}</p>
          <p className="ard-material">{spec.material}</p>
          <div className="ard-mcard-price">
            <CountUp
              className="ard-price"
              value={piecePrice}
              format={formatPrice}
            />
            {spec.compareAt && (
              <span className="ard-compare">{formatPrice(spec.compareAt)}</span>
            )}
          </div>
          <button type="button" className="ard-mcard-badge" onClick={cycleRoom}>
            {room.label} • ممر حركة {clearance} سم{' '}
            {comfortable ? '✓' : '— جرّب غرفة أكبر'}
          </button>
        </div>

        <div className="ard-mcard-cta">
          <button
            type="button"
            style={{ backgroundColor: accent, color: onAccText }}
            onClick={openPieceCheckout}
          >
            اطلب القطعة — {formatPrice(piecePrice)} ←
          </button>
          <span className="ard-mcard-micro">
            خصم 5% لإنستا باي • {formatPrice(prepaidPiece)}
          </span>
        </div>

        {sheetOpen && (
          <>
            <div
              className="ard-sheet-back"
              onClick={() => setSheetOpen(false)}
            />
            <div className="ard-sheet" role="dialog" aria-label="إتمام الطلب">
              <div className="ard-sheet-close">
                <button
                  type="button"
                  onClick={() => setSheetOpen(false)}
                  aria-label={st('إغلاق')}
                >
                  <X size={16} />
                </button>
              </div>
              <CheckoutPanel
                {...checkoutProps}
                onBackToModeA={() => setSheetOpen(false)}
                onDone={() => setSheetOpen(false)}
              />
            </div>
          </>
        )}
      </div>
    );
  }

  // --------------------------------------------------------- DESKTOP ----
  return (
    <div dir="rtl" className="ard-root">
      <style>{ARD_CSS}</style>
      <header className="ard-header ard-liquid">
        <MerchantLogoMark size={34} />
        <button
          type="button"
          className="ard-logo" data-paradigm-wordmark
          onClick={onBackToHome}
          aria-label="أَرْض // ARD"
        >
          <span className="ard-logo-line">
            أَرْض <span style={{ opacity: 0.45 }}>//</span> ARD
            <span className="ard-logo-dot" />
          </span>
          <span className="ard-logo-sub">كتالوج الأثاث والديكور</span>
        </button>
        <div className="ard-header-center">{headerTabs}</div>
        {onBackToHome && (
          <button type="button" className="ard-back-link" onClick={onBackToHome}>
            رجوع للمتجر
          </button>
        )}
        <button
          type="button"
          className="ard-bag"
          onClick={openBagCheckout}
          aria-label={st('السلة وإتمام الطلب')}
        >
          <ShoppingBag size={15} />
          السلة
          <span className="ard-bag-count">{cartCount}</span>
        </button>
      </header>

      <div className="ard-stage">
        <div className="ard-book">
          {/* RIGHT page — room photo + hotspots (first in RTL = right). */}
          <div
            className="ard-page ard-page-right"
            onPointerDown={onDragStart}
            onPointerUp={onDragEnd}
          >
            <SmartStoreImage
              className="ard-room-img"
              src={displayImg}
              alt={displaySpread.tabLabelAr}
            />
            <div className="ard-room-shade" />
            <div className="ard-room-label ard-liquid">
              {displaySpread.tabLabelAr} • {displaySpread.pageNum} /{' '}
              {pad2(ARD_CONFIG.spreads.length)}
            </div>
            {pins}
            {leaf && (
              <div className="ard-leaf">
                <SmartStoreImage src={leaf.fromImg} alt="" />
                <div className="ard-leaf-shade" />
              </div>
            )}
            <button type="button" className="ard-dogear" onClick={goNext}>
              <span className="ard-dogear-fold" />
              <span className="ard-dogear-txt">الصفحة التالية ←</span>
              <span className="ard-dogear-num ard-mono">
                {pad2(spreadIdx + 1)} / {pad2(ARD_CONFIG.spreads.length)}
              </span>
            </button>
          </div>

          <div className="ard-spine" />

          {/* LEFT page — editorial sheet (A) or checkout (B). */}
          <div className="ard-page">
            {mode === 'A' ? (
              <div className="ard-sheet">
                <div className="ard-folio ard-mono">
                  <span>
                    صفحة {spread.pageNum} • قطعة {pad2(safeActiveIdx + 1)} من{' '}
                    {pad2(spread.hotspots.length)} في الغرفة
                  </span>
                  <b>{spec.warranty}</b>
                </div>
                <h2 className="ard-title">{activeProduct.name}</h2>
                <p className="ard-material">{spec.material}</p>
                <div className="ard-price-row">
                  <CountUp
                    className="ard-price"
                    value={piecePrice}
                    format={formatPrice}
                  />
                  {spec.compareAt && (
                    <span className="ard-compare">
                      {formatPrice(spec.compareAt)}
                    </span>
                  )}
                  {spec.compareAt && (
                    <span className="ard-save-tag">
                      وفّر {formatPrice(spec.compareAt - piecePrice)}
                    </span>
                  )}
                </div>
                <RoomVisualizer
                  room={room}
                  spec={spec}
                  pieceLabel={hotspot.shortLabelAr}
                  onSelectRoom={setRoomPresetId}
                />
                <div className="ard-cta-row">
                  <button
                    type="button"
                    className="ard-cta-primary"
                    style={{ backgroundColor: accent, color: onAccText }}
                    onClick={openPieceCheckout}
                  >
                    اطلب القطعة — {formatPrice(piecePrice)} (أو{' '}
                    {formatPrice(prepaidPiece)} إنستا باي) ←
                  </button>
                  <button
                    type="button"
                    className="ard-cta-secondary"
                    onClick={openRoomCheckout}
                  >
                    اشترِ الغرفة كاملة (-
                    {spread.fullRoomBundle.discountPct}%)
                  </button>
                </div>
              </div>
            ) : (
              <div className="ard-sheet">
                <CheckoutPanel
                  {...checkoutProps}
                  onBackToModeA={() => setMode('A')}
                  onDone={() => setMode('A')}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
