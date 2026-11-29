// Compound V3 on Arbitrum — the wallets rails-server has recorded a position
// read for (GET /api/compound-v3-arbitrum/positions), in the standard listing
// (components/shared/arbitrum-positions-listing.tsx). Public on every deployment
// (rails-ops TO-DO-arbitrum-scoping.md item 16).

import { RailHeader } from "@/components/shared/rail-header";
import { ArbitrumPositionsListing } from "@/components/shared/arbitrum-positions-listing";
import { listingMetadata } from "@/lib/shared/page-metadata";
import { toURLSearchParams, type RawSearchParams } from "@/lib/shared/listing-ssr";
import { ssrEnsOwner } from "@/lib/shared/ens-owner-ssr";
import { readerIpFromHeaders } from "@/lib/api/reader-ip-server";
import { loadCompoundArbitrumPositions } from "@/lib/sources/api/compound-arbitrum-positions";
import { loadArbitrumCensus } from "@/lib/sources/api/arbitrum-census";

export const dynamic = "force-dynamic";

export const metadata = listingMetadata({
  title: "Explore Compound V3 accounts on Arbitrum",
  canonicalPath: "/arbitrum/compound-v3/positions",
});

export default async function CompoundArbitrumPositionsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const readerIp = await readerIpFromHeaders();
  const q = toURLSearchParams(await searchParams).get("q") ?? "";
  const [answer, census, initialEnsOwner] = await Promise.all([
    loadCompoundArbitrumPositions({ readerIp }),
    loadArbitrumCensus("compound-v3-arbitrum"),
    ssrEnsOwner(q),
  ]);
  if (!answer)
    return (
      <div className="py-8">
        <div className="mb-6">
          <RailHeader session="compound-v3-arbitrum" venue="listing" />
        </div>
        <p className="text-sm text-rb-500">The store did not answer; the list could not be read.</p>
      </div>
    );
  // A read that found nothing held is not a position.
  const open = answer.rows.filter((r) => r.chainOpen === true);
  return (
    <ArbitrumPositionsListing
      family="compound-v3"
      rows={open}
      recorded={answer.total}
      census={census}
      initialEnsOwner={initialEnsOwner}
    />
  );
}
