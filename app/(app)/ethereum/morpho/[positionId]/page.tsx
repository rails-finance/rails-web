import { indexReadAt } from "@/lib/shared/position-read-server";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { PositionReadProvider } from "@/components/shared/position-read";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { servedFoldersFromParam } from "@/lib/shared/timeline-folder";
import { loadMorphoPositionTail } from "@/lib/morpho/position-page-data";
import { morphoFixtureBlocks, morphoPageFixturePath, readMorphoPageFixture } from "@/lib/morpho/position-page-fixture";
import { morphoMarketOracle } from "@/lib/morpho/market-oracle";
import { splitMorphoPositionId } from "@/lib/morpho/position-id";
import MorphoPositionView from "./position-view";
import { foundPosition } from "@/lib/shared/holder-facts";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  params: Promise<{ positionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// The position's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// A Morpho position is keyed (market, user) and the URL carries both in one
// segment: a 32-byte market id, a hyphen, then the account. A pair the singleton
// has never seen is a legitimate empty answer for this page to render; a segment
// that cannot be that pair names nothing.
//
// The market half's `0x` is OPTIONAL, and that is not tidiness: the backend's
// own `positionId` — the string every listing row links to — writes the market
// id bare and the account prefixed
// ("82053fe2…67ce-0xb8f0…a356"). A stricter pattern here would 404 every real
// position on the explorer.
const POSITION_ID = /^(0x)?[a-fA-F0-9]{64}-0x[a-fA-F0-9]{40}$/;

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched. The title names the user half;
// the market is the pair off the tail the page body reads (the same `cache()`
// entry, chosen by the same test).
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { positionId } = await params;
  const user = positionId.slice(positionId.indexOf("-") + 1);
  const sp = await searchParams;
  const grouped = servedFoldersFromParam(sp.folders);
  // A fixture page reads nothing live, for its title either.
  const fixture = morphoPageFixturePath(
    Array.isArray(sp.fixture) ? sp.fixture[0] : sp.fixture,
    process.env,
    process.cwd(),
  );
  const tail =
    POSITION_ID.test(positionId) && !fixture
      ? await loadMorphoPositionTail(positionId, grouped).catch(() => null)
      : null;
  return positionMetadata({
    session: "morpho",
    subject: user,
    market: tail?.position?.marketLabel,
    canonicalPath: `/ethereum/morpho/${positionId}`,
    // This route carries its own opengraph-image.tsx, rendering this
    // position's live card — the static per-explorer PNG stays only its
    // fallback.
    image: "dynamic",
  });
}

export default async function MorphoPositionPage({ params, searchParams }: Props) {
  const { positionId } = await params;
  if (!POSITION_ID.test(positionId)) notFound();

  // Rows by default; `?folders=0` reads the flat window.
  const sp = await searchParams;
  const grouped = servedFoldersFromParam(sp.folders);
  // `?fixture=<name>`: on a preview or in local dev, the tail and the client's
  // live reads from scripts/fixtures/morpho-position-page.
  const fixtureName = Array.isArray(sp.fixture) ? sp.fixture[0] : sp.fixture;
  const fixtureFile = morphoPageFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readMorphoPageFixture(fixtureFile, positionId) : null;
  // A fixture made for another position is a 404: a fixture page never falls
  // through to live reads.
  if (fixtureFile && !fixture) notFound();
  // The index head beside the tail: the block the page states. A fixture page
  // states its newest event's block.
  // The holder's name and kind, read beside the page's reads.
  const facts = startHolderFacts(splitMorphoPositionId(positionId).user, MAINNET_CHAIN_ID, {
    explorer: "morpho",
    sample: fixture,
  });
  const [tail, read] = await Promise.all([
    fixture
      ? { ...fixture, opening: null, grouped: null, positionsFailed: false }
      : loadMorphoPositionTail(positionId, grouped),
    fixture ? null : indexReadAt(MAINNET_CHAIN_ID),
  ]);
  const fixtureRead = fixture ? fixtureReadOf(fixture) : null;

  return (
    // Under the page's fixture the client reads nothing keyed on the page's
    // address (components/shared/page-fixture.tsx).
    <PageFixtureProvider
      value={
        fixture && fixtureName
          ? {
              name: fixtureName,
              ...(fixtureName === "sample-read" ? { morphoBlocks: morphoFixtureBlocks(fixture) } : {}),
            }
          : null
      }
    >
      <HolderFactsGate read={facts} found={foundPosition(tail)}>
        <PositionReadProvider
          focus={{ source: tail.position }}
          key={`${positionId}:${grouped ? "rows" : "events"}`}
          read={tail.position ? (fixture ? fixtureRead && { kind: "index", ...fixtureRead } : read) : null}
        >
          <MorphoPositionView
            // Keyed on the pair so a client-side navigation to another position
            // remounts with that position's server tail as its initial state.
            key={`${positionId}:${grouped ? "rows" : "events"}`}
            positionId={positionId}
            initialPosition={tail.position}
            initialEvents={tail.events}
            initialCutoffBlock={tail.cutoffBlock}
            initialOpening={tail.opening}
            initialGrouped={tail.grouped}
            initialPositionsFailed={tail.positionsFailed}
            marketOracle={morphoMarketOracle(splitMorphoPositionId(positionId).market)}
            fixture={fixture ? { chain: fixture.chain, prices: fixture.prices } : undefined}
          />
        </PositionReadProvider>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
