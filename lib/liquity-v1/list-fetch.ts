// The Liquity V1 Trove listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// is resolved to its address first and goes out as the `wallet` param; a name
// that resolves to nothing answers an empty page without a request, and a lookup
// that does not answer rejects (the listing's failure state). Any other
// query maps onto the fetch params as before.

import { fetchLiquityV1Positions } from "@/lib/api/fetch-liquity-v1-positions";
import { resolveEnsQuery } from "@/lib/shared/ens-owner-search";
import { liquityV1FiltersToFetchParams, type LiquityV1ListFilters } from "./list-filter-dimensions";
import type { LiquityV1PositionSummary } from "@/lib/sources/api/liquity-v1-positions";

export interface LiquityV1Page {
  data: LiquityV1PositionSummary[];
  total: number;
}

export async function fetchLiquityV1Page(
  filters: LiquityV1ListFilters,
  page: number,
  baseUrl?: string,
  signal?: AbortSignal,
  headers?: HeadersInit,
): Promise<LiquityV1Page> {
  const resolved = await resolveEnsQuery(filters, baseUrl, signal, headers);
  if (!resolved) return { data: [], total: 0 };
  const r = await fetchLiquityV1Positions({
    ...liquityV1FiltersToFetchParams(resolved, page),
    baseUrl,
    signal,
    headers,
  });
  return { data: r.data, total: r.pagination.total };
}

/** A selection's total, one row asked (the editors' "Show N"). */
export async function countLiquityV1(filters: LiquityV1ListFilters): Promise<number> {
  const resolved = await resolveEnsQuery(filters);
  if (!resolved) return 0;
  const r = await fetchLiquityV1Positions({ ...liquityV1FiltersToFetchParams(resolved, 1), limit: 1, offset: 0 });
  return r.pagination.total;
}
