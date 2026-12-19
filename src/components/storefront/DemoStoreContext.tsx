// ---------------------------------------------------------------------------
// Demo store state — Phase 5 Module 4 (live interactive preview modal).
//
// The preview modal renders a REAL interactive storefront, not a static
// mockup — but it must NEVER behave like a real store: the cart, the
// filters, the search and the checkout all live in this local provider
// only. There is no Supabase write, no EmailJS send and no charge on any
// path here: the checkout sheet ends in a "محاكاة طلب تجريبي ناجحة ✓"
// toast and clears the local cart. This file imports nothing from
// storePersistence / supabase / emailjs — keep it that way.
//
// The provider is mounted by TemplateLivePreviewModal around the
// interactive TemplateLiveStorefront; the static gallery/stage renders
// never mount it, so their output is byte-identical.
// ---------------------------------------------------------------------------

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { CustomProduct } from '../../types';
import type { TemplateCardTheme } from '../templateCardComposition';
import { isHiddenProduct, isSoldOut } from './productVariants';
import { deriveActiveCategories } from '../../lib/activeCategories';
import { sanitizeCartSize } from '../../utils/variantPolicy';

export interface DemoCartLine {
  key: string;
  product: CustomProduct;
  size: string;
  color: string | null;
  qty: number;
}

/** Viewport-px box of the phone frame's inner screen (modal mobile
 *  mode). Sheets/drawers constrain themselves to it so they never
 *  spill past the frame edges (residual fix 2026-12-12). Null in
 *  desktop modal / demo route = full-viewport behaviour unchanged. */
export interface SheetBounds {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Distance from viewport bottom to the screen's bottom edge. */
  bottom: number;
}

interface DemoStoreValue {
  sheetBounds: SheetBounds | null;
  theme: TemplateCardTheme;
  /** Cart lines (local only). */
  lines: DemoCartLine[];
  count: number;
  subtotal: number;
  /** Timestamp of the last add — drives the header / bottom-bar pulse. */
  addedAt: number;
  addItem: (product: CustomProduct, opts?: { size?: string; color?: string | null; qty?: number }) => void;
  updateQty: (key: string, delta: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
  /** Category filter. */
  activeCategory: string;
  setActiveCategory: (c: string) => void;
  /** 'offers' nav tab: only products with a real old price. */
  offersOnly: boolean;
  setOffersOnly: (v: boolean) => void;
  /** In-store search. */
  searchOpen: boolean;
  setSearchOpen: (v: boolean) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  /** Quick-view drawer. */
  quickView: CustomProduct | null;
  setQuickView: (p: CustomProduct | null) => void;
  /** Cart / checkout sheet. */
  cartOpen: boolean;
  setCartOpen: (v: boolean) => void;
  /** Slide-over mobile nav drawer (menu ≡). */
  menuOpen: boolean;
  setMenuOpen: (v: boolean) => void;
  /** Demo toast (the checkout simulation result). */
  toast: string | null;
  showToast: (msg: string) => void;
  /** Products after category + offers + search filtering. */
  visibleProducts: CustomProduct[];
  /** Pills that actually filter: display categories with ≥1 match, plus
   *  the products' own categories when the display list misses them
   *  (CineHome's display categories match 0 products — its real ones
   *  are 'سينما منزلية' / 'الإلكترونيات'). Every pill has ≥1 product. */
  filterableCategories: string[];
}

const DemoStoreContext = createContext<DemoStoreValue | null>(null);

/** Null outside the provider — static renders never mount one. */
export function useDemoStore(): DemoStoreValue | null {
  return useContext(DemoStoreContext);
}

// ---------------------------------------------------------------------------
// Arabic light matching — the live store filters by exact
// p.category === selectedCategory, but the catalog's display categories
// and the pool products' niche categories often disagree (Sketch:
// 'كورسات' vs products labelled 'المنتجات الرقمية'; the live store
// shows 0 products for such pills — a pre-existing data mismatch, not
// this step's scope). The demo filter matches exact first, then a
// stemmed token of the display label inside the product name, so the
// pills in the modal actually filter.
// ---------------------------------------------------------------------------

export const normAr = (s: string): string =>
  s
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[ً-ْٰ]/g, '')
    .toLowerCase()
    .trim();

const stemAr = (tok: string): string => {
  let t = normAr(tok);
  if (t.startsWith('ال')) t = t.slice(2);
  if (t.endsWith('ات')) t = t.slice(0, -2);
  else if (t.endsWith('ه')) t = t.slice(0, -1);
  else if (t.endsWith('ين') || t.endsWith('ون')) t = t.slice(0, -2);
  return t;
};

/** True when the product belongs under the display category. */
export function demoCategoryMatches(
  category: string,
  product: CustomProduct,
  allProducts?: CustomProduct[],
): boolean {
  if (category === 'الكل') return true;
  if (product.category === category) return true;
  // Exact-category products exist for this label (Hal: فرش التنظيف vs
  // أجهزة التنظيف share the token التنظيف) — fuzzy name matching then
  // pollutes the filter so clicking a category barely changes the grid
  // and every tile picks the same first product image. Fuzzy matching
  // is only a fallback for display labels with NO exact products.
  if (allProducts?.some((p) => p.category === category)) return false;
  const name = normAr(product.name);
  return normAr(category)
    .split(/\s+/)
    .filter(Boolean)
    .some((tok) => {
      const s = stemAr(tok);
      return s.length >= 3 && name.includes(s);
    });
}

export function filterableCategoriesFor(theme: TemplateCardTheme): string[] {
  // Tabs from actual resolved products (Task A): stem-matched
  // display categories first (populated only), then every actual
  // product category the display list missed.
  const actual = deriveActiveCategories(
    theme.products.filter((p) => !isHiddenProduct(p)),
  ).categories;
  const out: string[] = ['الكل'];
  for (const c of theme.categories) {
    if (c === 'الكل' || out.includes(c)) continue;
    if (theme.products.some((p) => demoCategoryMatches(c, p, theme.products))) out.push(c);
  }
  for (const c of actual) {
    if (!out.includes(c)) out.push(c);
  }
  return out;
}

/** Scroll the modal's scroll container (desktop body / phone screen) to
 *  a section of the interactive storefront. */
export function scrollDemoTo(target: 'top' | 'products' | 'about'): void {
  const root = document.querySelector('[data-demo-storefront]');
  if (!root) return;
  const el =
    target === 'top'
      ? root
      : root.querySelector(target === 'about' ? '[data-demo-about]' : '[data-demo-products]');
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export const StoreCartProvider: React.FC<{
  theme: TemplateCardTheme;
  sheetBounds?: SheetBounds | null;
  children: React.ReactNode;
}> = ({ theme, sheetBounds = null, children }) => {
  const [lines, setLines] = useState<DemoCartLine[]>([]);
  const [addedAt, setAddedAt] = useState(0);
  const [activeCategory, setActiveCategoryState] = useState('الكل');
  const [offersOnly, setOffersOnly] = useState(false);
  const [searchOpen, setSearchOpenState] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickView, setQuickView] = useState<CustomProduct | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  const addItem = useCallback(
    (product: CustomProduct, opts?: { size?: string; color?: string | null; qty?: number }) => {
      if (isSoldOut(product)) return; // Module 7: نفذت الكمية
      const size = sanitizeCartSize(product, opts?.size, { niche: theme.brandNiche ?? theme.niche ?? theme.template.category });
      const color = opts?.color ?? null;
      const qty = opts?.qty ?? 1;
      const key = `${product.id}|${size}|${color ?? ''}`;
      setLines((prev) => {
        const i = prev.findIndex((l) => l.key === key);
        if (i >= 0) {
          const next = [...prev];
          next[i] = { ...next[i], qty: next[i].qty + qty };
          return next;
        }
        return [...prev, { key, product, size, color, qty }];
      });
      setAddedAt(Date.now());
      try {
        navigator.vibrate?.(10);
      } catch {
        /* haptics unavailable — ignore */
      }
    },
    [theme],
  );

  const updateQty = useCallback((key: string, delta: number) => {
    setLines((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, qty: l.qty + delta } : l))
        .filter((l) => l.qty > 0),
    );
  }, []);

  const removeItem = useCallback((key: string) => {
    setLines((prev) => prev.filter((l) => l.key !== key));
  }, []);

  const clearCart = useCallback(() => setLines([]), []);

  const setActiveCategory = useCallback((c: string) => {
    setActiveCategoryState(c);
    setOffersOnly(false);
  }, []);

  const setSearchOpen = useCallback((v: boolean) => {
    setSearchOpenState(v);
    if (!v) setSearchQuery('');
  }, []);

  const { count, subtotal } = useMemo(() => {
    let c = 0;
    let s = 0;
    for (const l of lines) {
      c += l.qty;
      s += l.product.price * l.qty;
    }
    return { count: c, subtotal: s };
  }, [lines]);

  const filterableCategories = useMemo(() => filterableCategoriesFor(theme), [theme]);
  // Failsafe reset to الكل when adaptation orphans the selection.
  const effectiveCategory = filterableCategories.includes(activeCategory)
    ? activeCategory
    : 'الكل';

  const visibleProducts = useMemo(() => {
    const q = normAr(searchQuery);
    return theme.products.filter((p) => {
      if (isHiddenProduct(p)) return false; // Module 7: إظهار في المتجر off
      if (!demoCategoryMatches(effectiveCategory, p, theme.products)) return false;
      if (offersOnly && !(p.originalPrice && p.originalPrice > p.price)) return false;
      if (q !== '' && !normAr(p.name).includes(q) && !normAr(p.category).includes(q)) return false;
      return true;
    });
  }, [theme, effectiveCategory, offersOnly, searchQuery]);

  const value: DemoStoreValue = {
    theme,
    sheetBounds,
    lines,
    count,
    subtotal,
    addedAt,
    addItem,
    updateQty,
    removeItem,
    clearCart,
    activeCategory: effectiveCategory,
    setActiveCategory,
    offersOnly,
    setOffersOnly,
    searchOpen,
    setSearchOpen,
    searchQuery,
    setSearchQuery,
    quickView,
    setQuickView,
    cartOpen,
    setCartOpen,
    menuOpen,
    setMenuOpen,
    toast,
    showToast,
    visibleProducts,
    filterableCategories,
  };

  return <DemoStoreContext.Provider value={value}>{children}</DemoStoreContext.Provider>;
};
