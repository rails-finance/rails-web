import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { PositionReadProvider } from "@/components/shared/position-read";
import { indexReadAt, timedRead } from "@/lib/shared/position-read-server";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { resolveSpokeSegment } from "@/lib/aave-v4/spoke-meta";
import { loadAaveV4SpokeTail } from "@/lib/aave-v4/spoke-position-page-data";
import { aaveV4PageFixturePath, readAaveV4PageFixture } from "@/lib/aave-v4/position-page-fixture";
import AaveV4PositionView from "./position-view";
import { foundPosition } from "@/lib/shared/holder-facts";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  params: Promise<{ spoke: string; wallet: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// The position's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// A wallet is not a position id: an address with no position in this spoke is a
// legitimate empty answer for this page to render, not a 404. Only a string that
// cannot be an address is.
//
// The SPOKE segment is not gated: a segment that names a known spoke in a legacy
// shape (`Ethena%20Ecosystem`, `global-dollar`) is 308'd to its slug below, and
// a spoke this build has not heard of resolves to its own decoded name rather
// than to nothing.
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

const SPOKE_BASE_PATH = "/ethereum/aave-v4/spoke";

/** The segment's display name and the path it canonicalises to. A display-name
 *  segment (the pre-slug URL shape) resolves through the slug map the same way
 *  the page body does, so the title and canonical never carry `%20`. */
function resolveSpoke(rawSpoke: string, wallet: string) {
  const { slug, name } = resolveSpokeSegment(rawSpoke);
  return { slug, name, canonicalPath: `${SPOKE_BASE_PATH}/${slug ?? rawSpoke}/${wallet}` };
}

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched. Output is unchanged — the spoke's
// display name ("Main", "Lombard BTC") names the market segment, resolved from
// the static slug↔name map with the decoded segment as the fallback.
export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { spoke, wallet } = await params;
  const { name, canonicalPath } = resolveSpoke(spoke, wallet);
  // This route carries its own opengraph-image.tsx, rendering this account's
  // live card — the static per-explorer PNG stays only its fallback.
  return positionMetadata({
    session: "aave-v4",
    subject: wallet,
    market: name,
    canonicalPath,
    image: "dynamic",
  });
}

export default async function AaveV4SpokePage({ params, searchParams }: Props) {
  const { spoke: rawSpoke, wallet: rawWallet } = await params;
  if (!ADDRESS.test(rawWallet)) notFound();
  const wallet = rawWallet.toLowerCase();
  const { slug, name: spokeName, canonicalPath } = resolveSpoke(rawSpoke, rawWallet);
  // A known spoke reached by a display name or a legacy slug: one URL per spoke.
  // Here rather than in next.config.ts because its matcher is case-insensitive —
  // a `/spoke/Main/:wallet` source would also catch the canonical `main` and loop.
  if (slug && slug !== rawSpoke) permanentRedirect(canonicalPath);
  const spokeSlug = slug ?? rawSpoke;

  // `?fixture=<name>`: on a preview or in local dev, the tail and the client's
  // live reads from scripts/fixtures/aave-v4-position-page. A fixture made for
  // another wallet is a 404: a fixture page never falls through to live reads.
  const sp = await searchParams;
  const fixtureFile = aaveV4PageFixturePath(sp.fixture, process.env, process.cwd());
  const fixture = fixtureFile ? await readAaveV4PageFixture(fixtureFile, wallet, spokeName) : null;
  if (fixtureFile && !fixture) notFound();
  const fixtureRead = fixture ? fixtureReadOf(fixture) : null;

  // The index head beside the tail: a fixture page states its newest event's
  // block in its place.
  // The holder's name and kind, read beside the page's reads.
  const holder = startHolderFacts(wallet, MAINNET_CHAIN_ID, { explorer: "aave-v4", sample: fixture });
  const [tail, indexRead] = await Promise.all([
    fixture ?? loadAaveV4SpokeTail(wallet, spokeName),
    fixture ? fixtureRead && ({ kind: "index", ...fixtureRead } as const) : indexReadAt(MAINNET_CHAIN_ID),
  ]);
  // The card states the Spoke read where the figures stand on it, else the index head (ui-jobs 512).
  const read = fixture
    ? indexRead
    : await timedRead(tail.spokePositions ? (readOfHeadAnswer(tail.chain) ?? indexRead) : null, MAINNET_CHAIN_ID);

  return (
    // Under a fixture the client reads nothing keyed on the page's address
    // (components/shared/page-fixture.tsx).
    <PageFixtureProvider value={fixture ? { name: String(sp.fixture) } : null}>
      <HolderFactsGate read={holder} found={foundPosition(tail)}>
        <PositionReadProvider focus={{ source: tail.spokePositions }} key={`${spokeSlug}:${wallet}`} read={read}>
          <AaveV4PositionView
            // Keyed on the pair so a client-side navigation to another spoke or
            // account remounts with that position's server tail as its initial state.
            key={`${spokeSlug}:${wallet}`}
            wallet={wallet}
            spokeName={spokeName}
            spokeSlug={spokeSlug}
            initialChain={tail.chain}
            initialEvents={tail.events}
            initialPositionsFailed={tail.positionsFailed}
            initialSpokeTotalEvents={tail.spokeTotalEvents}
            initialLeftOutUnknown={tail.leftOutUnknown}
            initialServedStatus={tail.servedStatus}
            fixtureOracle={fixture?.oracle}
            fixtureSeries={fixture?.series}
          />
        </PositionReadProvider>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
