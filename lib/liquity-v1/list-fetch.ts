// The Liquity V1 Trove listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// goes out as the `wallet` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchFetch`); any other query maps onto the fetch params as before.

import { fetchLiquityV1Positions } from "@/lib/api/fetch-liquity-v1-positions";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import { liquityV1FiltersToFetchParams, type LiquityV1ListFilters } from "./list-filter-dimensions";
import type { LiquityV1PositionSummary } from "@/lib/sources/api/liquity-v1-positions";

const { fetchPage, count } = ownerSearchFetch({
  param: "wallet",
  toParams: (filters: LiquityV1ListFilters, page: number) => liquityV1FiltersToFetchParams(filters, page),
  fetch: fetchLiquityV1Positions,
  read: (r): { data: LiquityV1PositionSummary[]; total: number } => ({ data: r.data, total: r.pagination.total }),
});

/** One page of the listing; the server render passes its hop. */
export const fetchLiquityV1Page = fetchPage;

/** A selection's total, one row asked (the editors' "Show N"). */
export const countLiquityV1 = count;
