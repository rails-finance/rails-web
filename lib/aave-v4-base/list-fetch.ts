// The Aave V4 Base position listing's page fetch, shared by the browser and the SSR
// first paint (ui-jobs 906). It follows the Ethereum listing's rule
// (lib/aave-v4/list-fetch.ts): an ENS name resolves forward and goes out as the
// `wallet` param.

import {
  fetchAaveV4SpokePositions,
  type AaveV4SpokePositionRow,
  type FetchAaveV4SpokePositionsParams,
} from "@/lib/api/fetch-aave-v4-spoke-positions";
import { namesNoHolder } from "@/lib/aave-v4/search";
import { ownerSearchFetch, ownerSearchParams, type ListingHop } from "@/lib/shared/ens-owner-search";
import type { AaveV4ListFilters } from "@/lib/aave-v4/list-filter-dimensions";
import { aaveV4BaseFiltersToFetchParams } from "./list-filter-dimensions";

const { fetchPage, count } = ownerSearchFetch({
  param: "wallet",
  toParams: (filters: AaveV4ListFilters, page: number) => aaveV4BaseFiltersToFetchParams(filters, page),
  fetch: fetchAaveV4SpokePositions,
  read: (r): { data: AaveV4SpokePositionRow[]; total: number } => ({ data: r.rows, total: r.total }),
});

/** One page of the listing, read through this deployment's proxy. */
export const fetchAaveV4BasePage: typeof fetchPage = (filters, ...hop) =>
  namesNoHolder(filters.q) ? Promise.resolve({ data: [], total: 0 }) : fetchPage(filters, ...hop);

/** A selection's total, one row asked (the editors' "Show N"). */
export const countAaveV4Base: typeof count = (filters) =>
  namesNoHolder(filters.q) ? Promise.resolve(0) : count(filters);

/** The server render's fetch params, with an ENS search resolved through the
 *  render's hop; null where the name resolves to no address. */
export function aaveV4BaseSearchParams(
  filters: AaveV4ListFilters,
  page: number,
  hop: ListingHop,
): Promise<FetchAaveV4SpokePositionsParams | null> {
  if (namesNoHolder(filters.q)) return Promise.resolve(null);
  return ownerSearchParams(filters, "wallet", (f) => aaveV4BaseFiltersToFetchParams(f, page), hop);
}
