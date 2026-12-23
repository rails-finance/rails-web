// The LlamaLend position listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// goes out as the `user` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchFetch`); any other query maps onto the fetch params as before.

import { fetchLlamalendPositions } from "@/lib/api/fetch-llamalend-positions";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import { llamalendFiltersToFetchParams, type LlamalendListFilters } from "./list-filter-dimensions";
import type { LlamalendPositionSummary } from "@/lib/sources/api/llamalend-positions";

const { fetchPage, count } = ownerSearchFetch({
  param: "user",
  stored: true,
  toParams: (filters: LlamalendListFilters, page: number) => llamalendFiltersToFetchParams(filters, page),
  fetch: fetchLlamalendPositions,
  read: (r): { data: LlamalendPositionSummary[]; total: number } => ({ data: r.data, total: r.pagination.total }),
});

/** One page of the listing; the server render passes its hop. */
export const fetchLlamalendPage = fetchPage;

/** A selection's total, one row asked (the editors' "Show N"). */
export const countLlamalend = count;
