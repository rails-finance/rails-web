// The Morpho Blue (Ethereum) listing's fetch params, shared by the browser and the
// SSR first paint so both ask the same question (ui-jobs 906). An ENS name in the
// search goes out as the `user` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchParams`), and is never read as market-label text; any other query
// maps onto the fetch params as before. Null is a selection nothing can match:
// a name with no address, or what morphoFiltersToFetchParams already answers null.

import type { FetchMorphoPositionsParams } from "@/lib/api/fetch-morpho-positions";
import { ownerSearchParams, type ListingHop } from "@/lib/shared/ens-owner-search";
import {
  morphoFiltersToFetchParams,
  morphoMarketFetchParams,
  type MorphoListFilters,
  type MorphoRosterState,
} from "./list-filter-dimensions";

/** The directory's params, with the roster the selection reads. */
export function morphoListParams(
  filters: MorphoListFilters,
  page: number,
  roster: MorphoRosterState | undefined,
  hop?: ListingHop,
): Promise<FetchMorphoPositionsParams | null> {
  return ownerSearchParams(filters, "user", (f) => morphoFiltersToFetchParams(f, page, roster), hop);
}

/** One market page's params, the market fixed. */
export function morphoMarketListParams(
  filters: MorphoListFilters,
  page: number,
  marketId: string,
  hop?: ListingHop,
): Promise<FetchMorphoPositionsParams | null> {
  return ownerSearchParams(filters, "user", (f) => morphoMarketFetchParams(f, page, marketId), hop);
}
