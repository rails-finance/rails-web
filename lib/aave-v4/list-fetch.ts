// The Aave V4 (Ethereum) position listing's page fetch, shared by the browser and the
// SSR first paint so both ask the same question (ui-jobs 906). An ENS name in the
// search resolves forward here and goes out as the `wallet` param; a name with
// no address lists nothing, and a lookup that did not answer rejects
// (EnsLookupFailed), so the listing says so and no stored reverse name stands in
// for it (lib/shared/ens-owner-search.ts `ownerSearchFetch`). Any other query
// maps onto the fetch params as before.

import {
  fetchAaveV4SpokePositions,
  type AaveV4SpokePositionRow,
  type FetchAaveV4SpokePositionsParams,
} from "@/lib/api/fetch-aave-v4-spoke-positions";
import { ownerSearchFetch, ownerSearchParams, type ListingHop } from "@/lib/shared/ens-owner-search";
import { aaveV4FiltersToFetchParams, type AaveV4ListFilters } from "./list-filter-dimensions";

const { fetchPage, count } = ownerSearchFetch({
  param: "wallet",
  toParams: (filters: AaveV4ListFilters, page: number) => aaveV4FiltersToFetchParams(filters, page),
  fetch: fetchAaveV4SpokePositions,
  read: (r): { data: AaveV4SpokePositionRow[]; total: number } => ({ data: r.rows, total: r.total }),
});

/** One page of the listing, read through this deployment's proxy. */
export const fetchAaveV4Page = fetchPage;

/** A selection's total, one row asked (the editors' "Show N"). */
export const countAaveV4 = count;

/** The server render's fetch params, with an ENS search resolved through the
 *  render's hop; null where the name resolves to no address. The page reads the
 *  box with them directly (fetchAaveV4SpokePositionsServer). */
export function aaveV4SearchParams(
  filters: AaveV4ListFilters,
  page: number,
  hop: ListingHop,
): Promise<FetchAaveV4SpokePositionsParams | null> {
  return ownerSearchParams(filters, "wallet", (f) => aaveV4FiltersToFetchParams(f, page), hop);
}
