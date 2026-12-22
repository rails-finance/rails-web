// The Aave V3 (Ethereum) position listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// goes out as the `wallet` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchFetch`); any other query maps onto the fetch params as before.

import { fetchAaveV3Positions, type AaveV3PositionRow } from "@/lib/api/fetch-aave-v3-positions";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import { AAVE_V3_TABLE_ROWS, aaveV3FiltersToFetchParams, type AaveV3ListFilters } from "./list-filter-dimensions";

const { fetchPage, count } = ownerSearchFetch({
  param: "wallet",
  toParams: (filters: AaveV3ListFilters, page: number) => aaveV3FiltersToFetchParams(filters, page),
  fetch: fetchAaveV3Positions,
  read: (r): { data: AaveV3PositionRow[]; total: number } => ({ data: r.rows, total: r.total }),
});

/** One page of the listing; the server render passes its hop. */
export const fetchAaveV3Page = fetchPage;

/** One page of the listing's table: more rows, their token amounts alone. */
export const fetchAaveV3TablePage = ownerSearchFetch({
  param: "wallet",
  toParams: (filters: AaveV3ListFilters, page: number) => ({
    ...aaveV3FiltersToFetchParams(filters, page),
    amountsOnly: true,
    limit: AAVE_V3_TABLE_ROWS,
    offset: (page - 1) * AAVE_V3_TABLE_ROWS,
  }),
  fetch: fetchAaveV3Positions,
  read: (r): { data: AaveV3PositionRow[]; total: number } => ({ data: r.rows, total: r.total }),
}).fetchPage;

/** A selection's total, one row asked (the editors' "Show N"). */
export const countAaveV3 = count;
