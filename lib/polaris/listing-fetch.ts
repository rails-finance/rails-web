// One page of the Polaris listing, for both halves of the page: the SSR first
// paint (app/(app)/sepolia/polaris/(views)/page.tsx) and the client driver's
// fetchPage. It is polarisFiltersToFetchParams plus the one step that cannot be
// synchronous — ENS.
//
// /api/polaris/positions filters by `wallet` and takes an ADDRESS: unlike the
// Liquity V2 proxy it does not resolve names, and a non-address wallet comes
// back 400. So an ENS search resolves forward here first (mainnet ENS is the
// right registry for a Sepolia holder — same key), through the shared
// owner-search step (lib/shared/ens-owner-search.ts `ownerSearchParams`, with
// the server render's hop headers), and a name that resolves to nothing
// answers an empty page: no holder is named, so no CDP is that holder's. A
// query Polaris's parser reads as a name but the shared parser does not (a
// bare ".eth") names no holder either, and answers the same empty page.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { fetchPolarisPositions } from "@/lib/api/fetch-polaris-positions";
import type { PolarisPositionSummary, PolarisUsdValuation } from "@/lib/sources/api/polaris-positions";
import { ownerSearchParams, type ListingHop } from "@/lib/shared/ens-owner-search";
import { parseListingSearch } from "@/lib/shared/listing-search";
import { parsePolarisSearch } from "@/lib/polaris/search";
import { polarisFiltersToFetchParams, type PolarisListFilters } from "@/lib/polaris/list-filter-dimensions";

type PolarisPage = { data: PolarisPositionSummary[]; total: number; passedOn: number; usd?: PolarisUsdValuation };

const EMPTY: PolarisPage = { data: [], total: 0, passedOn: 0 };

/** A ".eth" query the shared parser reads as no ENS name: it names no holder. */
function namesNoHolder(q: string): boolean {
  return Boolean(parsePolarisSearch(q).ownerEns) && parseListingSearch(q, false).kind !== "ens";
}

/** The page slice + the index's own total for the current selection. */
export async function fetchPolarisListingPage(
  d: PolarisDeployment,
  filters: PolarisListFilters,
  page: number,
  baseUrl?: string,
  signal?: AbortSignal,
  headers?: HeadersInit,
): Promise<PolarisPage> {
  if (namesNoHolder(filters.q)) return EMPTY;
  const hop = { baseUrl, signal, headers };
  const params = await ownerSearchParams(
    filters,
    "wallet",
    (f) => ({ ...polarisFiltersToFetchParams(f, page), withUsd: true }),
    hop,
  );
  return params ? askPolaris(d, params, hop) : EMPTY;
}

/** A selection's total, one row asked (the editors' "Show N", ui-jobs 805). */
export async function countPolarisListing(d: PolarisDeployment, filters: PolarisListFilters): Promise<number> {
  if (namesNoHolder(filters.q)) return 0;
  const params = await ownerSearchParams(filters, "wallet", (f) => ({
    ...polarisFiltersToFetchParams(f, 1),
    limit: 1,
    offset: 0,
  }));
  return params ? (await askPolaris(d, params)).total : 0;
}

async function askPolaris(
  d: PolarisDeployment,
  params: ReturnType<typeof polarisFiltersToFetchParams>,
  hop: ListingHop = {},
): Promise<PolarisPage> {
  // A wallet search also lists the CDPs the wallet held and sent on (ui-jobs 715).
  const r = await fetchPolarisPositions(d, { ...params, former: Boolean(params.wallet), ...hop });
  return { data: r.data, total: r.pagination.total, passedOn: r.pagination.passedOn ?? 0, usd: r.usd };
}
