// Sketch Order — zero empty product grids (2026-12-19, Task A).
//
// One derivation for every storefront category tab bar (Special,
// paradigm, standard, demo): tabs come from the ACTUAL resolved
// products, never from a hardcoded list that adaptation can orphan
// (Inferno SIGNATURE/CLASSIC, Diya lighting filters, Nawah/Rashfa
// native categories…). ALL is always first and always the default;
// a selected tab that no longer has products fails safe back to ALL
// instead of rendering an empty grid.

export interface ActiveCategories {
  /** Tab labels, ALL first, then every populated product category. */
  tabs: string[];
  /** The tab that may actually render (selected if populated, else ALL). */
  active: string;
  /** Populated categories only (tabs without ALL), in tab order. */
  categories: string[];
  /** Product count per tab label (ALL = every product). */
  counts: Record<string, number>;
}

export interface DeriveActiveCategoriesOptions {
  /** ALL-tab label/value ('الكل' standard/demo, 'ALL' Specials). */
  allLabel?: string;
  /** Currently selected tab; reset to ALL when it has no products. */
  selected?: string | null;
  /** Preferred tab order (e.g. config.categories): populated entries
   *  keep this order first, remaining product categories follow in
   *  product order. Unpopulated preferred entries never render. */
  preferredOrder?: readonly string[];
  /** Cap on category tabs (ALL excluded); extra categories still
   *  render under ALL. Default: no cap. */
  maxTabs?: number;
}

type Categorized = { category?: string | null; visible?: boolean };

const cleanCategory = (value: string | null | undefined): string =>
  (value ?? '').trim();

/**
 * Derive category tabs from resolved products. Hidden products
 * (visible === false) never create a tab. Matching is exact on the
 * trimmed category string — the same match the renderers filter by.
 */
export function deriveActiveCategories(
  products: readonly Categorized[],
  options: DeriveActiveCategoriesOptions = {},
): ActiveCategories {
  const allLabel = options.allLabel ?? 'الكل';
  const counts: Record<string, number> = { [allLabel]: 0 };
  const productOrder: string[] = [];
  for (const product of products) {
    if (product.visible === false) continue;
    counts[allLabel] = (counts[allLabel] ?? 0) + 1;
    const category = cleanCategory(product.category);
    if (!category || category === allLabel) continue;
    if (counts[category] === undefined) {
      counts[category] = 0;
      productOrder.push(category);
    }
    counts[category] += 1;
  }
  const preferred = (options.preferredOrder ?? [])
    .map(cleanCategory)
    .filter(
      (category, index, list) =>
        category &&
        category !== allLabel &&
        counts[category] !== undefined &&
        list.indexOf(category) === index,
    );
  let categories = [
    ...preferred,
    ...productOrder.filter((category) => !preferred.includes(category)),
  ];
  if (options.maxTabs !== undefined && options.maxTabs >= 0) {
    categories = categories.slice(0, options.maxTabs);
  }
  const tabs = [allLabel, ...categories];
  const selected = cleanCategory(options.selected);
  // Failsafe reset: a stale/orphaned selection (adaptation swapped
  // the catalog under it) renders ALL, never an empty grid.
  const active =
    selected && selected !== allLabel && tabs.includes(selected)
      ? selected
      : allLabel;
  return { tabs, active, categories, counts };
}

/**
 * Products for a tab, with the same failsafe: ALL (or a tab with no
 * products while the catalog is non-empty) returns every visible
 * product, so a category grid is empty only when the catalog is.
 */
export function filterByActiveCategory<T extends Categorized>(
  products: readonly T[],
  active: string,
  allLabel = 'الكل',
): T[] {
  const visible = products.filter((product) => product.visible !== false);
  if (!active || active === allLabel) return visible;
  const filtered = visible.filter(
    (product) => cleanCategory(product.category) === active,
  );
  return filtered.length > 0 ? filtered : visible;
}
