// An amount orders a list only while the list is filtered to one token on that
// side, where every row counts the same thing (rails-ops decisions/0041, point
// 6; ui-jobs 1318). One token is one address: two contracts can share a symbol.

import type { BaseListFilters } from "@/lib/shared/list-filter";

/** The sides whose filter is on one token. */
export interface OneTokenSides {
  debt: boolean;
  coll: boolean;
}

/** The line under the Sort menu's options, for what is missing from them. */
export function oneTokenSortNote({ debt, coll }: OneTokenSides): string | null {
  if (debt && coll) return null;
  if (debt) return "Filter to one collateral token to sort by collateral";
  if (coll) return "Filter to one debt token to sort by debt";
  return "Filter to one token to sort by amount";
}

/** The selection back on the listing's resting sort, where it asks for an
 *  amount's order its filters don't allow; null where nothing changes. */
export function withoutAmountSort<F extends BaseListFilters>(
  filters: F,
  sides: OneTokenSides,
  sorts: { debt: string; coll: string },
  defaults: Pick<F, "sortBy" | "sortOrder">,
): F | null {
  const side = filters.sortBy === sorts.debt ? "debt" : filters.sortBy === sorts.coll ? "coll" : null;
  if (!side || sides[side]) return null;
  return { ...filters, sortBy: defaults.sortBy, sortOrder: defaults.sortOrder };
}
