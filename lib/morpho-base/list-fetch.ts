// The Morpho Blue Base listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// goes out as the `user` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchFetch`); any other query maps onto the fetch params as before.
// The directory and one market's page (the market fixed) each have a pair.

import { fetchMorphoPositions } from "@/lib/api/fetch-morpho-positions";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import {
  morphoBaseFiltersToFetchParams,
  morphoBaseMarketFetchParams,
  type MorphoBaseListFilters,
} from "./list-filter-dimensions";
import type { MorphoPositionSummary } from "@/lib/sources/api/morpho-positions";

const read = (
  r: Awaited<ReturnType<typeof fetchMorphoPositions>>,
): { data: MorphoPositionSummary[]; total: number } => ({
  data: r.data,
  total: r.pagination.total,
});

const directory = ownerSearchFetch({
  param: "user",
  toParams: (filters: MorphoBaseListFilters, page: number) => morphoBaseFiltersToFetchParams(filters, page),
  fetch: fetchMorphoPositions,
  read,
});

/** One page of the directory; the server render passes its hop. */
export const fetchMorphoBasePage = directory.fetchPage;

/** A selection's total, one row asked (the editors' "Show N"). */
export const countMorphoBase = directory.count;

/** The page fetch and draft count for one market's page. */
export function morphoBaseMarketFetch(marketId: string) {
  return ownerSearchFetch({
    param: "user",
    toParams: (filters: MorphoBaseListFilters, page: number) => morphoBaseMarketFetchParams(filters, page, marketId),
    fetch: fetchMorphoPositions,
    read,
  });
}
