// The Liquity V2 Trove listing's page fetch, shared by the browser and the SSR first
// paint so both ask the same question (ui-jobs 906). An ENS name in the search
// resolves forward first and goes out as the `ownerAddress` param, so the index
// matches the address the name resolves to; any other query maps onto the fetch params as before
// (lib/shared/ens-owner-search.ts `ownerSearchFetch`). A bare ".eth" names no
// holder, so it answers an empty page without asking the index, as on Polaris.

import { fetchTroves, type FetchTrovesParams, type TrovesResult } from "@/lib/api/fetch-troves";
import { ownerSearchFetch } from "@/lib/shared/ens-owner-search";
import type { TroveSummary } from "@/types/api/trove";
import { liquityV2FiltersToFetchParams, type LiquityV2ListFilters } from "./list-filter-dimensions";
import { namesNoHolder } from "./search";

/** Past this a price is old: the server refreshes behind each request, so the
 *  first reader after a quiet spell gets the last one it kept. */
const OLD_PRICE_SECONDS = 600;

/** The rows, each with an old price marked. Measured once, when the page reads
 *  them, so the server's render and the browser's agree. */
const markOldPrices = (rows: TroveSummary[]): TroveSummary[] => {
  const now = Date.now() / 1000;
  return rows.map((t) =>
    t.collateral?.livePriceAt != null && now - t.collateral.livePriceAt > OLD_PRICE_SECONDS
      ? { ...t, collateral: { ...t.collateral, livePriceOld: true } }
      : t,
  );
};

const SEARCH = {
  param: "ownerAddress" as const,
  toParams: (filters: LiquityV2ListFilters, page: number) => liquityV2FiltersToFetchParams(filters, page),
  fetch: fetchTroves,
  read: (r: TrovesResult): { data: TroveSummary[]; total: number } => ({
    data: markOldPrices(r.data),
    total: r.pagination.total,
  }),
};
const { count } = ownerSearchFetch(SEARCH);
// A page's rows show the collateral in dollars at the branch's price; a count shows none.
const { fetchPage } = ownerSearchFetch({
  ...SEARCH,
  fetch: (params: FetchTrovesParams) => fetchTroves({ ...params, livePrice: true }),
});

/** One page of the listing; the server render passes its hop. */
export const fetchLiquityV2Page: typeof fetchPage = (filters, ...hop) =>
  namesNoHolder(filters.q) ? Promise.resolve({ data: [], total: 0 }) : fetchPage(filters, ...hop);

/** A selection's total, one row asked (the editors' "Show N"). */
export const countLiquityV2: typeof count = (filters) =>
  namesNoHolder(filters.q) ? Promise.resolve(0) : count(filters);
