// The Fluid position listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// goes out as the `wallet` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchFetch`); any other query (an address, an NFT id) maps onto the
// fetch params as before.

import { fetchFluidPositions } from "@/lib/api/fetch-fluid-positions";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import { fluidFiltersToFetchParams, type FluidListFilters } from "./list-filter-dimensions";
import type { FluidPositionSummary } from "@/lib/sources/api/fluid-positions";

const { fetchPage, count } = ownerSearchFetch({
  param: "wallet",
  toParams: (filters: FluidListFilters, page: number) => fluidFiltersToFetchParams(filters, page),
  fetch: fetchFluidPositions,
  read: (r): { data: FluidPositionSummary[]; total: number } => ({ data: r.data, total: r.pagination.total }),
});

/** One page of the listing; the server render passes its hop. */
export const fetchFluidPage = fetchPage;

/** A selection's total, one row asked (the editors' "Show N"). */
export const countFluid = count;
