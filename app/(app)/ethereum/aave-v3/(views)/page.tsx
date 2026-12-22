// Aave V3 listing — server half. Decodes the URL, fetches the first page slice
// server-side (via this deployment's own /api/aave-v3 proxy), and hands it to the
// client half as SSR first-paint data. The client (AaveV3Listing) owns all
// interactivity and skips the redundant initial fetch when the mount URL matches
// the SSR'd key.

import { AaveV3Listing } from "./aave-v3-listing";
import { fetchAaveV3Page, fetchAaveV3TablePage } from "@/lib/aave-v3/list-fetch";
import { aaveV3ListDimensions, AAVE_V3_LIST_DEFAULTS } from "@/lib/aave-v3/list-filter-dimensions";
import { toURLSearchParams, ssrDecode, ssrInitial, type RawSearchParams } from "@/lib/shared/listing-ssr";
import { isTableLayout, layoutKey } from "@/lib/shared/listing-layout";
import { listingMetadata } from "@/lib/shared/page-metadata";

export const dynamic = "force-dynamic";
// The function limit the listing SSR bound sits under (lib/shared/listing-ssr.ts).
export const maxDuration = 30;

export const metadata = listingMetadata({
  title: "Explore Aave V3 positions",
  canonicalPath: "/ethereum/aave-v3",
  description:
    "Every Aave V3 borrower on Ethereum: collateral, debt and health for each wallet, valued at the prices Aave uses, with every liquidation shown.",
});

async function AaveV3ListingPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const dims = aaveV3ListDimensions();
  const sp = toURLSearchParams(await searchParams);
  const { filters, page } = ssrDecode(dims, sp, AAVE_V3_LIST_DEFAULTS);

  const table = isTableLayout(sp);
  const initial = await ssrInitial({
    dims,
    defaults: AAVE_V3_LIST_DEFAULTS,
    filters,
    page,
    label: "Aave V3",
    fetchPage: (baseUrl, signal, headers) =>
      (table ? fetchAaveV3TablePage : fetchAaveV3Page)(filters, page, baseUrl, signal, headers),
  });

  return (
    <AaveV3Listing
      {...initial}
      initialKey={initial.initialKey && layoutKey(initial.initialKey, table)}
      initialSearch={sp.toString()}
    />
  );
}

export default AaveV3ListingPage;
