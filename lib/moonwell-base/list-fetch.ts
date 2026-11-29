// The Moonwell Base position listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// goes out as the `wallet` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchFetch`); any other query maps onto the fetch params as before.

import { fetchMoonwellPositions } from "@/lib/api/fetch-moonwell-positions";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import { moonwellBaseFiltersToFetchParams } from "./list-filter-dimensions";
import type { MoonwellListFilters } from "@/lib/moonwell/list-filter-dimensions";
import type { MoonwellPositionSummary } from "@/lib/sources/api/moonwell-positions";

const { fetchPage, count } = ownerSearchFetch({
  param: "wallet",
  toParams: (filters: MoonwellListFilters, page: number) => moonwellBaseFiltersToFetchParams(filters, page),
  fetch: fetchMoonwellPositions,
  read: (r): { data: MoonwellPositionSummary[]; total: number } => ({ data: r.data, total: r.pagination.total }),
});

/** One page of the listing; the server render passes its hop. */
export const fetchMoonwellBasePage = fetchPage;

/** A selection's total, one row asked (the editors' "Show N"). */
export const countMoonwellBase = count;
