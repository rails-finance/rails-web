// The Liquity V2 Trove listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// resolves forward first and goes out as the `ownerAddress` param, so the index
// matches the address the name resolves to; any other query maps onto the fetch params as before
// (lib/shared/ens-owner-search.ts `ownerSearchFetch`). A bare ".eth" names no
// holder, so it answers an empty page without asking the index, as on Polaris.

import { fetchTroves } from "@/lib/api/fetch-troves";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import type { TroveSummary } from "@/types/api/trove";
import { liquityV2FiltersToFetchParams, type LiquityV2ListFilters } from "./list-filter-dimensions";
import { namesNoHolder } from "./search";

const { fetchPage, count } = ownerSearchFetch({
  param: "ownerAddress",
  toParams: (filters: LiquityV2ListFilters, page: number) => liquityV2FiltersToFetchParams(filters, page),
  // The rows show the collateral in dollars at the branch's price.
  fetch: (params) => fetchTroves({ ...params, livePrice: true }),
  read: (r): { data: TroveSummary[]; total: number } => ({ data: r.data, total: r.pagination.total }),
});

/** One page of the listing; the server render passes its hop. */
export const fetchLiquityV2Page: typeof fetchPage = (filters, ...hop) =>
  namesNoHolder(filters.q) ? Promise.resolve({ data: [], total: 0 }) : fetchPage(filters, ...hop);

/** A selection's total, one row asked (the editors' "Show N"). */
export const countLiquityV2: typeof count = (filters) =>
  namesNoHolder(filters.q) ? Promise.resolve(0) : count(filters);
