import { indexReadAt } from "@/lib/shared/position-read-server";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { PositionReadProvider } from "@/components/shared/position-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { loadMoonwellPositionTail } from "@/lib/moonwell/position-page-data";
import { moonwellPageFixturePath, readMoonwellPageFixture } from "@/lib/moonwell/position-page-fixture";
import MoonwellPositionView from "./position-view";
import { foundPosition } from "@/lib/shared/holder-facts";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  params: Promise<{ wallet: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// The position's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// A wallet is not a position id: an address Moonwell has never seen is a
// legitimate empty answer for this page to render, not a 404. Only a string that
// cannot be an address is — nothing on chain answers to it.
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { wallet } = await params;
  // This route carries its own opengraph-image.tsx, rendering this account's
  // live card — the static per-explorer PNG stays only its fallback.
  return positionMetadata({
    session: "moonwell",
    subject: wallet,
    canonicalPath: `/ethereum/moonwell/${wallet}`,
    image: "dynamic",
  });
}

export default async function MoonwellPositionPage({ params, searchParams }: Props) {
  const { wallet: raw } = await params;
  if (!ADDRESS.test(raw)) notFound();
  const wallet = raw.toLowerCase();

  // `?fixture=<name>`: on a preview or in local dev, the tail and the client's
  // live reads from scripts/fixtures/moonwell-position-page. A fixture made
  // for another account is a 404: a fixture page never falls through to live
  // reads.
  const sp = await searchParams;
  const fixtureName = Array.isArray(sp.fixture) ? sp.fixture[0] : sp.fixture;
  const fixtureFile = moonwellPageFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readMoonwellPageFixture(fixtureFile, wallet) : null;
  if (fixtureFile && !fixture) notFound();
  // The index head beside the tail: the block the page states. A fixture page
  // states its newest event's block in its place.
  // The holder's name and kind, read beside the page's reads.
  const holder = startHolderFacts(wallet, MAINNET_CHAIN_ID, { explorer: "moonwell", sample: fixture });
  const [tail, read] = await Promise.all([
    fixture ? { ...fixture, opening: null, positionsFailed: false } : loadMoonwellPositionTail(wallet),
    fixture ? null : indexReadAt(MAINNET_CHAIN_ID),
  ]);
  const fixtureRead = fixture ? fixtureReadOf(fixture) : null;

  return (
    // Under a fixture the client reads nothing keyed on the page's address
    // (components/shared/page-fixture.tsx).
    <PageFixtureProvider value={fixture && fixtureName ? { name: fixtureName } : null}>
      <HolderFactsGate read={holder} found={foundPosition(tail)}>
        <PositionReadProvider
          focus={{ source: tail.position }}
          key={wallet}
          read={tail.position ? (fixture ? fixtureRead && { kind: "index", ...fixtureRead } : read) : null}
        >
          <MoonwellPositionView
            // Keyed on the wallet so a client-side navigation to another account
            // remounts with that account's server tail as its initial state.
            key={wallet}
            wallet={wallet}
            initialPosition={tail.position}
            initialEvents={tail.events}
            initialCutoffBlock={tail.cutoffBlock}
            initialOpening={tail.opening}
            initialPositionsFailed={tail.positionsFailed}
            fixtureChain={fixture ? fixture.chain : undefined}
            fixturePrices={fixture?.prices}
          />
        </PositionReadProvider>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
