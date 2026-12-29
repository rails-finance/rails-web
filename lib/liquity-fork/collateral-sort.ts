// The order of a Liquity V2 fork's Collateral sort: the dollars its table
// prints, since each branch holds its own token (ui-jobs 1318).

import type { SortKey } from "@/lib/shared/list-filter";

/** Dollars first. An open Trove on a branch with no price follows every priced
 *  one, by branch and then by amount, and an ended Trove comes last. */
export function collateralSortKeys(row: {
  status: string;
  collateralType: string;
  collateral: number;
  collateralUsd: number | null;
}): SortKey[] {
  if (row.status !== "open") return [null];
  if (row.collateral <= 0) return [0];
  return row.collateralUsd != null ? [row.collateralUsd] : [null, row.collateralType, row.collateral];
}
