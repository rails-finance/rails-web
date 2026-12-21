import { indexReadAt } from "@/lib/shared/position-read-server";
import { PositionReadProvider } from "@/components/shared/position-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { loadFluidPositionTail } from "@/lib/fluid/position-page-data";
import { fluidTailPair } from "@/lib/fluid/share-card";
import FluidPositionView from "./position-view";

interface Props {
  params: Promise<{ nft: string }>;
}

// The position's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// A Fluid position is an ERC-721: its id is a decimal integer. An id the vault
// never minted is a legitimate empty answer for this page to render — the token
// could be minted tomorrow — but a string that is not a number names nothing the
// contract could ever answer to.
const NFT_ID = /^\d{1,20}$/;

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { nft } = await params;
  // The pair names the market, as the listing tag does; the same `cache()`
  // read the page body makes.
  const tail = NFT_ID.test(nft) ? await loadFluidPositionTail(nft).catch(() => null) : null;
  // This route carries its own opengraph-image.tsx, rendering this position's
  // live card — the static per-explorer PNG stays only its fallback.
  return positionMetadata({
    session: "fluid",
    subject: nft,
    market: tail?.position ? fluidTailPair(tail.position) : undefined,
    canonicalPath: `/ethereum/fluid/${nft}`,
    image: "dynamic",
  });
}

export default async function FluidPositionPage({ params }: Props) {
  const { nft } = await params;
  if (!NFT_ID.test(nft)) notFound();

  // The index head beside the tail: the block the card states (ui-jobs 512).
  const [tail, read] = await Promise.all([loadFluidPositionTail(nft), indexReadAt(MAINNET_CHAIN_ID)]);

  return (
    <PositionReadProvider focus={{ source: tail.position }} key={nft} read={tail.position ? read : null}>
      <FluidPositionView
        // Keyed on the id so a client-side navigation to another position
        // remounts with that position's server tail as its initial state.
        key={nft}
        nftId={nft}
        initialPosition={tail.position}
        initialEvents={tail.events}
        initialCutoffBlock={tail.cutoffBlock}
        initialOpening={tail.opening}
        initialPositionsFailed={tail.positionsFailed}
      />
    </PositionReadProvider>
  );
}
