// Lido Lend listing — server half. Decodes the URL, fetches the first page
// through this deployment's /api/lido-lend proxy, and hands it to the client
// half as first-paint data.

import type { Metadata } from "next";
import { LidoLendListing } from "./lido-lend-listing";
import { fetchLidoLendListingPage, LIDO_LEND_LIST_DEFAULTS, lidoLendListDimensions } from "@/lib/lido-lend/listing";
import { LIDO_LEND_BASE_PATH } from "@/lib/lido-lend/deployment";
import { lidoLendFixtures } from "@/lib/sources/api/lido-lend";
import { toURLSearchParams, ssrDecode, ssrInitial, type RawSearchParams } from "@/lib/shared/listing-ssr";
import { listingMetadata } from "@/lib/shared/page-metadata";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export const metadata: Metadata = listingMetadata({ title: "Explore Lido Lend", canonicalPath: LIDO_LEND_BASE_PATH });

export default async function LidoLendListingPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const dims = lidoLendListDimensions();
  const sp = toURLSearchParams(await searchParams);
  const { filters, page } = ssrDecode(dims, sp, LIDO_LEND_LIST_DEFAULTS);
  const initial = await ssrInitial({
    dims,
    defaults: LIDO_LEND_LIST_DEFAULTS,
    filters,
    page,
    label: "Lido Lend",
    fetchPage: (baseUrl, signal, headers) => fetchLidoLendListingPage(filters, page, { baseUrl, signal, headers }),
  });
  return <LidoLendListing {...initial} initialSearch={sp.toString()} fixtures={lidoLendFixtures()} />;
}
