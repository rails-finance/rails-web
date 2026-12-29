// The Fluid position listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// goes out as the `wallet` param once resolved (lib/shared/ens-owner-search.ts
// `ownerSearchFetch`); any other query (an address, an NFT id) maps onto the
// fetch params as before.

import { fetchFluidPositions } from "@/lib/api/fetch-fluid-positions";
import { fetchFluidTokens } from "@/lib/api/fetch-fluid-tokens";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import {
  fluidFiltersToFetchParams,
  settleFluidSort,
  type FluidListFilters,
  type FluidTokensState,
} from "./list-filter-dimensions";
import type { FluidPositionSummary } from "@/lib/sources/api/fluid-positions";

const { fetchPage, count } = ownerSearchFetch({
  param: "wallet",
  toParams: (filters: FluidListFilters, page: number) => fluidFiltersToFetchParams(filters, page),
  fetch: fetchFluidPositions,
  read: (r): { data: FluidPositionSummary[]; total: number } => ({ data: r.data, total: r.pagination.total }),
});

/** The two filters' tokens, settled either way. */
export const readFluidTokens = (hop?: Parameters<typeof fetchFluidTokens>[0]): Promise<FluidTokensState> =>
  fetchFluidTokens(hop).then(
    (tokens): FluidTokensState => ({ status: "ready", tokens }),
    (): FluidTokensState => ({ status: "unavailable", tokens: null }),
  );

/** One page of the listing; the server render passes its hop. An amount's order
 *  is asked for only within one token, so only an amount sort waits for `tokens`. */
export async function fetchFluidPage(
  filters: FluidListFilters,
  page: number,
  baseUrl?: string,
  signal?: AbortSignal,
  headers?: HeadersInit,
  tokens = () => readFluidTokens({ baseUrl, signal, headers }),
): ReturnType<typeof fetchPage> {
  const settled = settleFluidSort(filters, undefined) ?? filters;
  const amount = settled.sortBy === "debt" || settled.sortBy === "collateral";
  const asked = amount ? (settleFluidSort(settled, await tokens()) ?? settled) : settled;
  return fetchPage(asked, page, baseUrl, signal, headers);
}

/** A selection's total, one row asked (the editors' "Show N"). */
export const countFluid = count;
