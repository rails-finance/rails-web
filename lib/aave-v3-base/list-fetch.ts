// The Aave V3 Base position listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// goes out as the `wallet` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchFetch`); any other query maps onto the fetch params as before.

import { fetchAaveV3Positions, type AaveV3PositionRow } from "@/lib/api/fetch-aave-v3-positions";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import { aaveV3BaseFiltersToFetchParams } from "./list-filter-dimensions";
import type { AaveV3ListFilters } from "@/lib/aave-v3/list-filter-dimensions";

const { fetchPage, count } = ownerSearchFetch({
  param: "wallet",
  toParams: (filters: AaveV3ListFilters, page: number) => aaveV3BaseFiltersToFetchParams(filters, page),
  fetch: fetchAaveV3Positions,
  read: (r): { data: AaveV3PositionRow[]; total: number } => ({ data: r.rows, total: r.total }),
});

/** One page of the listing; the server render passes its hop. */
export const fetchAaveV3BasePage = fetchPage;

/** A selection's total, one row asked (the editors' "Show N"). */
export const countAaveV3Base = count;
