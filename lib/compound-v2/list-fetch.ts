// The Compound V2 position listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// goes out as the `wallet` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchFetch`); any other query maps onto the fetch params as before.

import { fetchCompoundV2Positions } from "@/lib/api/fetch-compound-v2-positions";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import { compoundV2FiltersToFetchParams, type CompoundV2ListFilters } from "./list-filter-dimensions";
import type { CompoundV2PositionSummary } from "@/lib/sources/api/compound-v2-positions";

const { fetchPage, count } = ownerSearchFetch({
  param: "wallet",
  stored: true,
  toParams: (filters: CompoundV2ListFilters, page: number) => compoundV2FiltersToFetchParams(filters, page),
  fetch: fetchCompoundV2Positions,
  read: (r): { data: CompoundV2PositionSummary[]; total: number } => ({ data: r.data, total: r.pagination.total }),
});

/** One page of the listing; the server render passes its hop. */
export const fetchCompoundV2Page = fetchPage;

/** A selection's total, one row asked (the editors' "Show N"). */
export const countCompoundV2 = count;
