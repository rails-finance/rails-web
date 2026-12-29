// The Aave V4 (Ethereum) position listing's page fetch, shared by the browser and the
// SSR first paint so both ask the same question (ui-jobs 906). An ENS name in the
// search resolves forward here and goes out as the `wallet` param; a name with
// no address lists nothing, and a lookup that did not answer rejects
// (EnsLookupFailed), so the listing says so (lib/shared/ens-owner-search.ts `ownerSearchFetch`). Any other query
// maps onto the fetch params as before. A bare ".eth" names no holder and
// answers an empty page without asking the index (`namesNoHolder`).

import {
  fetchAaveV4SpokePositions,
  type AaveV4SpokePositionRow,
  type FetchAaveV4SpokePositionsParams,
} from "@/lib/api/fetch-aave-v4-spoke-positions";
import { namesNoHolder } from "@/lib/aave-v4/search";
import { numberText } from "@/lib/utils/format";
import { tablePage } from "@/lib/shared/positions-table-words";
import { ownerSearchFetch, ownerSearchParams, type ListingHop } from "@/lib/shared/ens-owner-search";
import { aaveV4FiltersToFetchParams, type AaveV4ListFilters } from "./list-filter-dimensions";

/** What a Liquidatable list says of the positions it could not judge. */
export const aaveV4LeftOutNote = (n: number | undefined): string | undefined =>
  n ? `${numberText(n)} left out: a price is missing` : undefined;

const { fetchPage, count } = ownerSearchFetch({
  param: "wallet",
  stored: true,
  toParams: (filters: AaveV4ListFilters, page: number) => ({
    ...aaveV4FiltersToFetchParams(filters, page),
    ...tablePage(page),
    missingHealth: "last" as const,
  }),
  fetch: fetchAaveV4SpokePositions,
  read: (r): { data: AaveV4SpokePositionRow[]; total: number; note?: string } => ({
    data: r.rows,
    total: r.total,
    note: aaveV4LeftOutNote(r.missingHealth),
  }),
});

/** One page of the listing, read through this deployment's proxy. */
export const fetchAaveV4Page: typeof fetchPage = (filters, ...hop) =>
  namesNoHolder(filters.q) ? Promise.resolve({ data: [], total: 0 }) : fetchPage(filters, ...hop);

/** A selection's total, one row asked (the editors' "Show N"). */
export const countAaveV4: typeof count = (filters) => (namesNoHolder(filters.q) ? Promise.resolve(0) : count(filters));

/** The server render's fetch params, with an ENS search resolved through the
 *  render's hop; null where the name resolves to no address. The page reads the
 *  box with them directly (fetchAaveV4SpokePositionsServer). */
export function aaveV4SearchParams(
  filters: AaveV4ListFilters,
  page: number,
  hop: ListingHop,
): Promise<FetchAaveV4SpokePositionsParams | null> {
  if (namesNoHolder(filters.q)) return Promise.resolve(null);
  return ownerSearchParams(
    filters,
    "wallet",
    (f) => ({
      ...aaveV4FiltersToFetchParams(f, page),
      ...tablePage(page),
      missingHealth: "last" as const,
      stored: true,
    }),
    hop,
  );
}
