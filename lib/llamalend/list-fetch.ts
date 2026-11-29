// The LlamaLend position listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// is resolved to its address first and goes out as the `user` param; a name
// that resolves to nothing answers an empty page without a request, and a lookup
// that does not answer rejects (the listing's failure state). Any other
// query maps onto the fetch params as before.

import { fetchLlamalendPositions } from "@/lib/api/fetch-llamalend-positions";
import { resolveEnsQuery } from "@/lib/shared/ens-owner-search";
import { llamalendFiltersToFetchParams, type LlamalendListFilters } from "./list-filter-dimensions";
import type { LlamalendPositionSummary } from "@/lib/sources/api/llamalend-positions";

export interface LlamalendPage {
  data: LlamalendPositionSummary[];
  total: number;
}

export async function fetchLlamalendPage(
  filters: LlamalendListFilters,
  page: number,
  baseUrl?: string,
  signal?: AbortSignal,
  headers?: HeadersInit,
): Promise<LlamalendPage> {
  const resolved = await resolveEnsQuery(filters, baseUrl, signal, headers);
  if (!resolved) return { data: [], total: 0 };
  const r = await fetchLlamalendPositions({
    ...llamalendFiltersToFetchParams(resolved, page),
    baseUrl,
    signal,
    headers,
  });
  return { data: r.data, total: r.pagination.total };
}

/** A selection's total, one row asked (the editors' "Show N"). */
export async function countLlamalend(filters: LlamalendListFilters): Promise<number> {
  const resolved = await resolveEnsQuery(filters);
  if (!resolved) return 0;
  const r = await fetchLlamalendPositions({ ...llamalendFiltersToFetchParams(resolved, 1), limit: 1, offset: 0 });
  return r.pagination.total;
}
