// The SparkLend position listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// goes out as the `wallet` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchFetch`); any other query maps onto the fetch params as before.

import { fetchSparkPositions } from "@/lib/api/fetch-spark-positions";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import { sparkFiltersToFetchParams, type SparkListFilters } from "./list-filter-dimensions";
import type { SparkPositionSummary } from "@/lib/sources/api/spark-positions";

const { fetchPage, count } = ownerSearchFetch({
  param: "wallet",
  stored: true,
  toParams: (filters: SparkListFilters, page: number) => sparkFiltersToFetchParams(filters, page),
  fetch: fetchSparkPositions,
  read: (r): { data: SparkPositionSummary[]; total: number } => ({ data: r.data, total: r.pagination.total }),
});

/** One page of the listing; the server render passes its hop. */
export const fetchSparkPage = fetchPage;

/** A selection's total, one row asked (the editors' "Show N"). */
export const countSpark = count;
