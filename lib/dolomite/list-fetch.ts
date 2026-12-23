// The Dolomite account listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// goes out as the `owner` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchFetch`); any other query maps onto the fetch params as before.

import { fetchDolomitePositions } from "@/lib/api/fetch-dolomite-positions";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import { dolomiteFiltersToFetchParams, type DolomiteListFilters } from "./list-filter-dimensions";
import type { DolomitePositionSummary } from "@/lib/sources/api/dolomite-positions";

const { fetchPage, count } = ownerSearchFetch({
  param: "owner",
  stored: true,
  toParams: (filters: DolomiteListFilters, page: number) => dolomiteFiltersToFetchParams(filters, page),
  fetch: fetchDolomitePositions,
  read: (r): { data: DolomitePositionSummary[]; total: number } => ({ data: r.data, total: r.pagination.total }),
});

/** One page of the listing; the server render passes its hop. */
export const fetchDolomitePage = fetchPage;

/** A selection's total, one row asked (the editors' "Show N"). */
export const countDolomite = count;
