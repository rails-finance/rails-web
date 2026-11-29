// Aave V4 Base listing — server half. The first page of (spoke, wallet) rows
// read on the server from the box's /api/aave-v4-base/spoke-positions (bearer
// auth), handed to the client half as first paint. Same shape as the Ethereum
// listing's page.tsx.

import { AaveV4BaseListing } from "./aave-v4-base-listing";
import { fetchAaveV4SpokePositionsServer } from "@/lib/api/fetch-aave-v4-spoke-positions-server";
import type { AaveV4SpokePositionRow } from "@/lib/api/fetch-aave-v4-spoke-positions";
import { aaveV4BaseListDimensions, AAVE_V4_BASE_LIST_DEFAULTS } from "@/lib/aave-v4-base/list-filter-dimensions";
import { aaveV4BaseSearchParams } from "@/lib/aave-v4-base/list-fetch";
import { listKey } from "@/lib/shared/list-filter";
import {
  toURLSearchParams,
  ssrDecode,
  ssrHop,
  SSR_FETCH_TIMEOUT_MS,
  type RawSearchParams,
} from "@/lib/shared/listing-ssr";
import { listingMetadata } from "@/lib/shared/page-metadata";

export const dynamic = "force-dynamic";
// The function limit the listing SSR bound sits under (lib/shared/listing-ssr.ts).
export const maxDuration = 30;

export const metadata = listingMetadata({
  title: "Explore Aave V4 positions on Base",
  canonicalPath: "/base/aave-v4",
  description:
    "Every Aave V4 account on Base's stock market: USDC loans backed by tokenized stocks, with each stock price and when it was published.",
});

async function AaveV4BaseListingPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const dims = aaveV4BaseListDimensions();
  const sp = toURLSearchParams(await searchParams);
  const { filters, page } = ssrDecode(dims, sp, AAVE_V4_BASE_LIST_DEFAULTS);

  let initialItems: AaveV4SpokePositionRow[] = [];
  let initialTotal = 0;
  let initialKey = "__ssr_unavailable__";
  try {
    // An ENS search resolves through the render's hop first (ui-jobs 906).
    const hop = await ssrHop();
    const params = await aaveV4BaseSearchParams(filters, page, {
      ...hop,
      signal: AbortSignal.timeout(SSR_FETCH_TIMEOUT_MS),
    });
    const res = params ? await fetchAaveV4SpokePositionsServer(params) : { rows: [], total: 0 };
    initialItems = res.rows;
    initialTotal = res.total;
    initialKey = listKey(dims, filters, AAVE_V4_BASE_LIST_DEFAULTS, page);
  } catch (err) {
    console.error("Aave V4 Base listing SSR fetch failed; client will fetch:", err);
  }

  return (
    <AaveV4BaseListing
      initialItems={initialItems}
      initialTotal={initialTotal}
      initialKey={initialKey}
      initialSearch={sp.toString()}
    />
  );
}

export default AaveV4BaseListingPage;
