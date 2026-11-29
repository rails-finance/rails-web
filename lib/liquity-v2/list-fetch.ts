// The Liquity V2 Trove listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// resolves forward first and goes out as the `ownerAddress` param, so the index
// matches the address the name resolves to and never its stored reverse names
// (`ownerEns`); any other query maps onto the fetch params as before
// (lib/shared/ens-owner-search.ts `ownerSearchFetch`).

import { fetchTroves } from "@/lib/api/fetch-troves";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import type { TroveSummary } from "@/types/api/trove";
import { liquityV2FiltersToFetchParams, type LiquityV2ListFilters } from "./list-filter-dimensions";

const { fetchPage, count } = ownerSearchFetch({
  param: "ownerAddress",
  toParams: (filters: LiquityV2ListFilters, page: number) => liquityV2FiltersToFetchParams(filters, page),
  fetch: fetchTroves,
  read: (r): { data: TroveSummary[]; total: number } => ({ data: r.data, total: r.pagination.total }),
});

/** One page of the listing; the server render passes its hop. */
export const fetchLiquityV2Page = fetchPage;

/** A selection's total, one row asked (the editors' "Show N"). */
export const countLiquityV2 = count;
