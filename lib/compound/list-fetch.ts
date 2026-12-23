// The Compound V3 (Ethereum) account listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// goes out as the `wallet` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchFetch`); any other query maps onto the fetch params as before.

import { fetchCompoundPositions } from "@/lib/api/fetch-compound-positions";
import { tablePage } from "@/lib/shared/positions-table-words";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import { compoundFiltersToFetchParams, type CompoundListFilters } from "./list-filter-dimensions";
import type { CompoundPositionSummary } from "@/lib/sources/api/compound-positions";

const { fetchPage, count } = ownerSearchFetch({
  param: "wallet",
  stored: true,
  toParams: (filters: CompoundListFilters, page: number) => ({
    ...compoundFiltersToFetchParams(filters, page),
    ...tablePage(page),
  }),
  fetch: fetchCompoundPositions,
  read: (r): { data: CompoundPositionSummary[]; total: number } => ({ data: r.data, total: r.pagination.total }),
});

/** One page of the listing; the server render passes its hop. */
export const fetchCompoundPage = fetchPage;

/** A selection's total, one row asked (the editors' "Show N"). */
export const countCompound = count;
