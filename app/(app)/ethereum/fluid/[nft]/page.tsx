import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { fluidPageFixturePath, readFluidPageFixture } from "@/lib/fluid/position-page-fixture";
import { fluidRows } from "@/lib/fluid/rows";
import { isFluidEvent } from "@/lib/shared/types/event-shape";
import { indexReadAt } from "@/lib/shared/position-read-server";
import { PositionReadProvider } from "@/components/shared/position-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { decodeEventId, positionMetadata } from "@/lib/shared/page-metadata";
import { loadFluidPositionTail } from "@/lib/fluid/position-page-data";
import { fluidTailPair } from "@/lib/fluid/share-card";
import FluidPositionView from "./position-view";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  params: Promise<{ nft: string; eventId?: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// The position's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// A Fluid position is an ERC-721: its id is a decimal integer. An id the vault
// never minted is a legitimate empty answer for this page to render — the token
// could be minted tomorrow — but a string that is not a number names nothing the
// contract could ever answer to.
const NFT_ID = /^\d{1,20}$/;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { nft } = await params;
  // The pair names the market, as the listing tag does; the same `cache()`
  // read the page body makes.
  // A fixture page reads nothing live, for its title either.
  const fixture = fluidPageFixturePath(one((await searchParams).fixture), process.env, process.cwd());
  const tail = NFT_ID.test(nft) && !fixture ? await loadFluidPositionTail(nft).catch(() => null) : null;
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

export default async function FluidPositionPage({ params, searchParams }: Props) {
  const { nft, eventId } = await params;
  if (!NFT_ID.test(nft)) notFound();

  // The index head beside the tail: the block the card states (ui-jobs 512).
  //
  // `?fixture=<name>`: on a preview or in local dev, the tail and the client's
  // reads from scripts/fixtures/fluid-position-page. A fixture made for another
  // position is a 404: a fixture page never falls through to live reads.
  const sp = await searchParams;
  const fixtureName = one(sp.fixture);
  const fixtureFile = fluidPageFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readFluidPageFixture(fixtureFile, nft) : null;
  if (fixtureFile && !fixture) notFound();
  // The holder's name and kind, read once the page's read names the holder.
  const facts = startHolderFacts(() => loadFluidPositionTail(nft).then((t) => t.position?.owner), MAINNET_CHAIN_ID, {
    explorer: "fluid",
    sample: fixture,
  });
  const [tail, read] = await Promise.all([
    fixture ? { ...fixture, opening: null, positionsFailed: false } : loadFluidPositionTail(nft),
    // A fixture page states its newest event's block in place of the index head.
    fixture ? null : indexReadAt(MAINNET_CHAIN_ID),
  ]);
  const fixtureRead = fixture ? fixtureReadOf(fixture) : null;

  // A link to an event that stands in another's row lands on that row.
  const at = one(sp.at);
  const row = at && !eventId ? fluidRows((tail.events ?? []).filter(isFluidEvent)).rowOf.get(decodeEventId(at)) : null;
  if (row) {
    const q = new URLSearchParams({ ...(fixtureName ? { fixture: fixtureName } : {}), at: row });
    redirect(`/ethereum/fluid/${nft}?${q}`);
  }

  return (
    // Under a fixture the client reads nothing keyed on the page's address
    // (components/shared/page-fixture.tsx).
    <PageFixtureProvider value={fixture && fixtureName ? { name: fixtureName } : null}>
      <HolderFactsGate read={facts} found>
        <PositionReadProvider
          focus={{ source: tail.position }}
          key={nft}
          read={tail.position ? (fixture ? fixtureRead && { kind: "index", ...fixtureRead } : read) : null}
        >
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
            fixtureChain={fixture ? fixture.chain : undefined}
            fixtureReads={fixture?.reads}
          />
        </PositionReadProvider>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
