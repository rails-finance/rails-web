import { PositionReadProvider } from "@/components/shared/position-read";
import { indexReadAt, timedRead } from "@/lib/shared/position-read-server";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { servedFoldersFromParam } from "@/lib/shared/timeline-folder";
import { getCcipEscrow } from "@/lib/shared/known-infrastructure";
import { loadMaplePositionTail } from "@/lib/maple/position-page-data";
import MaplePositionView from "./position-view";
import { foundPosition } from "@/lib/shared/holder-facts";
import { chainRead } from "@/lib/shared/position-read";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { mapleFixturePath, readMapleFixture } from "@/lib/maple/position-page-fixture";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  params: Promise<{ wallet: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// The position's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// A wallet is not a position id: an address Maple has never lent to is a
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
    session: "maple",
    subject: wallet,
    canonicalPath: `/ethereum/maple/${wallet}`,
    image: "dynamic",
  });
}

export default async function MaplePositionPage({ params, searchParams }: Props) {
  const { wallet: raw } = await params;
  if (!ADDRESS.test(raw)) notFound();
  const wallet = raw.toLowerCase();

  // The CCIP bridge escrows are not lenders — the backend holds no roster row
  // and no timeline for them, and the page renders a custody view off its own
  // chain read. Asking for a tail they cannot have would spend two reads to
  // learn nothing.
  // Rows by default; `?folders=0` reads the flat window.
  const query = await searchParams;
  const grouped = servedFoldersFromParam(query.folders);
  const fixtureName = Array.isArray(query.fixture) ? query.fixture[0] : query.fixture;
  const fixtureFile = mapleFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readMapleFixture(fixtureFile, wallet) : null;
  // A fixture made for another wallet is a 404: a fixture page never falls
  // through to live reads.
  if (fixtureFile && !fixture) notFound();
  // The holder's name and kind, read beside the page's reads.
  const holder = startHolderFacts(wallet, MAINNET_CHAIN_ID, { explorer: "maple", sample: fixture });
  const [tail, indexRead] = fixture
    ? [fixture.tail, null]
    : await Promise.all([
        getCcipEscrow(wallet) ? null : loadMaplePositionTail(wallet, grouped),
        indexReadAt(MAINNET_CHAIN_ID),
      ]);
  // The card states the pools' read where the figures stand on it, else the index head (ui-jobs 512).
  const poolRead = fixture
    ? chainRead(fixture.block.number, fixture.block.time)
    : await timedRead(readOfHeadAnswer(Object.values(tail?.poolState ?? {})[0]), MAINNET_CHAIN_ID);
  const read = tail?.position ? (poolRead ?? indexRead) : null;

  return (
    <PageFixtureProvider value={fixture && fixtureName ? { name: fixtureName } : null}>
      <HolderFactsGate read={holder} found={tail == null || foundPosition(tail)}>
        <PositionReadProvider
          focus={{ source: tail?.position }}
          key={`${wallet}:${grouped ? "rows" : "events"}`}
          read={read}
        >
          <MaplePositionView
            // Keyed on the wallet so a client-side navigation to another lender
            // remounts with that lender's server tail as its initial state.
            key={`${wallet}:${grouped ? "rows" : "events"}`}
            wallet={wallet}
            initialPosition={tail?.position ?? null}
            initialPoolState={tail?.poolState ?? null}
            initialEvents={tail?.events ?? null}
            initialCutoffBlock={tail?.cutoffBlock ?? null}
            initialOpening={tail?.opening ?? null}
            initialGrouped={tail?.grouped ?? null}
            initialPositionsFailed={tail?.positionsFailed ?? false}
            readAt={fixture?.now}
          />
        </PositionReadProvider>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
