// The Maple position listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// goes out as the `wallet` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchParams`); any other query maps onto the fetch params as before.
// The page carries the pools' chain state too, which rides the same response
// (the SSR half's access band reads it). The pool state is the same for every
// selection, so a search that asks no rows reads it alone: one wallet-less
// read of one row (`fetchMaplePoolState`).

import { fetchMaplePositions } from "@/lib/api/fetch-maple-positions";
import { ownerSearchParams } from "@/lib/shared/ens-owner-search";
import { mapleFiltersToFetchParams, type MapleListFilters } from "./list-filter-dimensions";
import type { MaplePositionSummary } from "@/lib/sources/api/maple-positions";
import type { MaplePoolState } from "@/lib/sources/chain/maple-pool-state";

/** The pools' chain state alone: one wallet-less read of one row, whose
 *  rows are dropped. */
export async function fetchMaplePoolState(
  baseUrl?: string,
  signal?: AbortSignal,
  headers?: HeadersInit,
): Promise<Record<string, MaplePoolState>> {
  return (await fetchMaplePositions({ limit: 1, offset: 0, baseUrl, signal, headers })).poolState;
}

/** One page of the listing, with the pools' chain state; the server render
 *  passes its hop. A name with no address answers an empty page with the pool
 *  state read alone; a lookup that did not answer rejects with
 *  EnsLookupFailed (the SSR half then reads the pool state alone). */
export async function fetchMaplePage(
  filters: MapleListFilters,
  page: number,
  baseUrl?: string,
  signal?: AbortSignal,
  headers?: HeadersInit,
): Promise<{ data: MaplePositionSummary[]; total: number; poolState: Record<string, MaplePoolState> }> {
  const hop = { baseUrl, signal, headers };
  const params = await ownerSearchParams(filters, "wallet", (f) => mapleFiltersToFetchParams(f, page), hop);
  if (!params) return { data: [], total: 0, poolState: await fetchMaplePoolState(baseUrl, signal, headers) };
  const r = await fetchMaplePositions({ ...params, ...hop });
  return { data: r.data, total: r.pagination.total, poolState: r.poolState };
}

/** A selection's total, one row asked (the editors' "Show N"). */
export async function countMaple(filters: MapleListFilters): Promise<number> {
  const params = await ownerSearchParams(filters, "wallet", (f) => ({
    ...mapleFiltersToFetchParams(f, 1),
    limit: 1,
    offset: 0,
  }));
  return params ? (await fetchMaplePositions(params)).pagination.total : 0;
}
