// The Frankencoin position listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// goes out as the `owner` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchFetch`); any other query maps onto the fetch params as before.

import { fetchFrankencoinPositions } from "@/lib/api/fetch-frankencoin-positions";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import { frankencoinFiltersToFetchParams, type FrankencoinListFilters } from "./list-filter-dimensions";
import type { FrankencoinPositionSummary } from "@/lib/sources/api/frankencoin-positions";

const { fetchPage, count } = ownerSearchFetch({
  param: "owner",
  toParams: (filters: FrankencoinListFilters, page: number) => frankencoinFiltersToFetchParams(filters, page),
  fetch: fetchFrankencoinPositions,
  read: (r): { data: FrankencoinPositionSummary[]; total: number } => ({ data: r.data, total: r.pagination.total }),
});

/** One page of the listing; the server render passes its hop. */
export const fetchFrankencoinPage = fetchPage;

/** A selection's total, one row asked (the editors' "Show N"). */
export const countFrankencoin = count;
