import { indexReadAt } from "@/lib/shared/position-read-server";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { PositionReadProvider } from "@/components/shared/position-read";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { marketOf } from "@/lib/compound/asset-catalog";
import { loadCompoundPositionTail } from "@/lib/compound/position-page-data";
import { compoundPageFixturePath, readCompoundPageFixture } from "@/lib/compound/position-page-fixture";
import { servedFoldersFromParam } from "@/lib/shared/timeline-folder";
import { compoundBoxAsked, compoundBoxFilterOf } from "@/lib/compound-v3/box-filter";
import CompoundPositionView from "./position-view";
import { foundPosition } from "@/lib/shared/holder-facts";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  params: Promise<{ market: string; wallet: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// The position's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// A wallet is not a position id: an account this Comet has never seen is a
// legitimate empty answer for this page to render, not a 404. Only a string that
// cannot be an address is — nothing on chain answers to it.
//
// The MARKET segment is deliberately not gated the same way. `marketOf`
// synthesises an entry for a slug the catalog has not seen, so that a
// newly-captured market never crashes the UI; turning an unknown slug into a 404
// here would take that back.
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched. Output is unchanged — the market's
// base-asset symbol ("USDC"/"WETH"/"USDT") names the market segment, resolved
// from the static Comet catalog (no fetch), matching how the view itself
// resolves the market via marketOf().
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { market, wallet } = await params;
  return positionMetadata({
    session: "compound",
    subject: wallet,
    market: marketOf(market).label,
    canonicalPath: `/ethereum/compound-v3/${market}/${wallet}`,
    // This route carries its own opengraph-image.tsx, rendering this
    // account's live card — the static per-explorer PNG stays only its
    // fallback.
    image: "dynamic",
  });
}

export default async function CompoundPositionPage({ params, searchParams }: Props) {
  const { market: rawMarket, wallet: rawWallet } = await params;
  if (!ADDRESS.test(rawWallet)) notFound();
  const wallet = rawWallet.toLowerCase();
  const market = rawMarket.toLowerCase();

  // Rows by default; `?folders=0` reads the flat window. A one map line's
  // filter (`?box=<selection>&by=<address>`, ui-jobs 998) reads the flat
  // history: a folder's members are not judged by a filter by transaction
  // until read.
  const sp = await searchParams;
  const asked = compoundBoxAsked(sp);
  const grouped = servedFoldersFromParam(sp.folders) && !asked;
  // The index head beside the tail: the block the card states (ui-jobs 512);
  // the map's answer for a line's filter beside both.
  //
  // `?fixture=<name>`: on a preview or in local dev, the tail and the client's
  // live reads from scripts/fixtures/compound-v3-position-page. A fixture made
  // for another account is a 404: a fixture page never falls through to live
  // reads.
  const fixtureName = Array.isArray(sp.fixture) ? sp.fixture[0] : sp.fixture;
  const fixtureFile = compoundPageFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readCompoundPageFixture(fixtureFile, market, wallet) : null;
  if (fixtureFile && !fixture) notFound();
  // The holder's name and kind, read beside the page's reads.
  const holder = startHolderFacts(wallet, MAINNET_CHAIN_ID, { explorer: "compound-v3", sample: fixture });
  const [tail, read, boxFilter] = await Promise.all([
    fixture
      ? { ...fixture, opening: null, grouped: null, positionsFailed: false }
      : loadCompoundPositionTail(wallet, market, grouped),
    // A fixture page states its newest event's block in place of the index head.
    fixture ? null : indexReadAt(MAINNET_CHAIN_ID),
    fixture ? null : compoundBoxFilterOf(sp, "ethereum"),
  ]);
  const fixtureRead = fixture ? fixtureReadOf(fixture) : null;

  return (
    // Under a fixture the client reads nothing keyed on the page's address
    // (components/shared/page-fixture.tsx).
    <PageFixtureProvider value={fixture && fixtureName ? { name: fixtureName } : null}>
      <HolderFactsGate read={holder} found={foundPosition(tail)}>
        <PositionReadProvider
          focus={{ source: tail.position }}
          key={`${market}:${wallet}:${grouped ? "rows" : "events"}`}
          read={tail.position ? (fixture ? fixtureRead && { kind: "index", ...fixtureRead } : read) : null}
        >
          <CompoundPositionView
            // Keyed on the pair so a client-side navigation to another Comet account
            // remounts with that account's server tail as its initial state.
            key={`${market}:${wallet}:${grouped ? "rows" : "events"}`}
            wallet={wallet}
            market={market}
            initialPosition={tail.position}
            initialEvents={tail.events}
            initialCutoffBlock={tail.cutoffBlock}
            initialOpening={tail.opening}
            initialGrouped={tail.grouped}
            initialPositionsFailed={tail.positionsFailed}
            boxFilter={boxFilter}
            boxAsked={asked}
            fixtureChain={fixture ? fixture.chain : undefined}
            fixturePrices={fixture?.prices}
          />
        </PositionReadProvider>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
