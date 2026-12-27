import { indexReadAt } from "@/lib/shared/position-read-server";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { PositionReadProvider } from "@/components/shared/position-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeEventId, positionMetadata } from "@/lib/shared/page-metadata";
import { loadCompoundV2EventTail, loadCompoundV2PositionTail } from "@/lib/compound-v2/position-page-data";
import { isCompoundV2Event } from "@/lib/shared/types/event-shape";
import { openingOfEvents } from "@/lib/shared/place-of-events";
import {
  LONG_OPENS_ON,
  compoundV2OpeningFlows,
  compoundV2PageFixturePath,
  readCompoundV2PageFixture,
} from "@/lib/compound-v2/position-page-fixture";
import { servedFoldersFromParam } from "@/lib/shared/timeline-folder";
import CompoundV2PositionView from "./position-view";
import { foundPosition } from "@/lib/shared/holder-facts";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  params: Promise<{ wallet: string; eventId?: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// The position's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// A wallet is not a position id: an account Compound V2 has never seen is a
// legitimate empty answer for this page to render, not a 404. Only a string that
// cannot be an address is — nothing on chain answers to it.
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { wallet } = await params;
  return positionMetadata({
    session: "compound-v2",
    subject: wallet,
    canonicalPath: `/ethereum/compound-v2/${wallet}`,
    // This route carries its own opengraph-image.tsx, rendering this
    // account's live card — the static per-explorer PNG stays only its
    // fallback.
    image: "dynamic",
  });
}

export default async function CompoundV2PositionPage({ params, searchParams }: Props) {
  const { wallet: raw, eventId } = await params;
  if (!ADDRESS.test(raw)) notFound();
  const wallet = raw.toLowerCase();

  const sp = await searchParams;
  // Rows by default; `?folders=0` reads the flat window.
  const grouped = servedFoldersFromParam(sp.folders);
  // The index head beside the tail: the block the card states (ui-jobs 512).
  //
  // `?fixture=<name>`: on a preview or in local dev, the tail and the client's
  // live reads from scripts/fixtures/compound-v2-position-page. A fixture made
  // for another account is a 404: a fixture page never falls through to live
  // reads.
  const fixtureName = Array.isArray(sp.fixture) ? sp.fixture[0] : sp.fixture;
  const fixtureFile = compoundV2PageFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readCompoundV2PageFixture(fixtureFile, wallet) : null;
  if (fixtureFile && !fixture) notFound();
  // The holder's name and kind, read beside the page's reads.
  const holder = startHolderFacts(wallet, MAINNET_CHAIN_ID, { explorer: "compound-v2", sample: fixture });
  const [tail, read] = await Promise.all([
    fixture
      ? {
          ...fixture,
          opening: null,
          grouped: null,
          place: null,
          round: null,
          ...(fixture.life
            ? openingOfEvents(fixture.life.filter(isCompoundV2Event), LONG_OPENS_ON, compoundV2OpeningFlows)
            : {}),
          days: null,
          tooLong: false,
          positionsFailed: false,
        }
      : eventId
        ? loadCompoundV2EventTail(wallet, grouped, decodeEventId(eventId))
        : loadCompoundV2PositionTail(wallet, grouped && "place"),
    // A fixture page states its newest event's block in place of the index head.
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
          key={`${wallet}:${grouped ? "rows" : "events"}`}
          read={tail.position ? (fixture ? fixtureRead && { kind: "index", ...fixtureRead } : read) : null}
        >
          <CompoundV2PositionView
            // Keyed on the wallet so a client-side navigation to another account
            // remounts with that account's server tail as its initial state.
            key={`${wallet}:${grouped ? "rows" : "events"}`}
            wallet={wallet}
            initialPosition={tail.position}
            initialEvents={tail.events}
            initialCutoffBlock={tail.cutoffBlock}
            initialOpening={tail.opening}
            initialGrouped={tail.grouped}
            initialPlace={tail.place}
            initialDays={tail.days}
            initialRound={tail.round}
            tooLong={tail.tooLong}
            initialPositionsFailed={tail.positionsFailed}
            fixtureChain={fixture ? fixture.chain : undefined}
            fixturePrices={fixture?.prices}
            fixtureLife={fixture?.life}
          />
        </PositionReadProvider>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
