// The Compound V3 Base account listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// goes out as the `wallet` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchFetch`); any other query maps onto the fetch params as before.

import { fetchCompoundPositions } from "@/lib/api/fetch-compound-positions";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import { compoundBaseFiltersToFetchParams } from "./list-filter-dimensions";
import type { CompoundListFilters } from "@/lib/compound/list-filter-dimensions";
import type { CompoundPositionSummary } from "@/lib/sources/api/compound-positions";

const { fetchPage, count } = ownerSearchFetch({
  param: "wallet",
  toParams: (filters: CompoundListFilters, page: number) => compoundBaseFiltersToFetchParams(filters, page),
  fetch: fetchCompoundPositions,
  read: (r): { data: CompoundPositionSummary[]; total: number } => ({ data: r.data, total: r.pagination.total }),
});

/** One page of the listing; the server render passes its hop. */
export const fetchCompoundBasePage = fetchPage;

/** A selection's total, one row asked (the editors' "Show N"). */
export const countCompoundBase = count;
