import { indexReadAt } from "@/lib/shared/position-read-server";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { PositionReadProvider } from "@/components/shared/position-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { normalizePositionAddress } from "@/lib/frankencoin/asset-catalog";
import { loadFrankencoinPositionTail } from "@/lib/frankencoin/position-page-data";
import { frankencoinPageFixturePath, readFrankencoinPageFixture } from "@/lib/frankencoin/position-page-fixture";
import FrankencoinPositionView from "./position-view";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  params: Promise<{ position: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// The position's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched.
export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { position } = await params;
  // This route carries its own opengraph-image.tsx, rendering this position's
  // live card — the static per-explorer PNG stays only its fallback.
  return positionMetadata({
    session: "frankencoin",
    subject: position,
    canonicalPath: `/ethereum/frankencoin/${position}`,
    image: "dynamic",
  });
}

export default async function FrankencoinPositionPage({ params, searchParams }: Props) {
  const { position: raw } = await params;
  // A Frankencoin position IS its own contract, so the address is the identity
  // rather than a key into a roster. One the index has not captured is a
  // legitimate empty answer for this page to render; a string that is not an
  // address names no contract at all.
  const position = normalizePositionAddress(raw ?? "");
  if (!position) notFound();

  // The index lane only. The chain lane — the position's own slots at head, and
  // this page's primary truth — stays in the client half; see the loader.
  // The index head beside the tail: the block the card states (ui-jobs 512).
  //
  // `?fixture=<name>`: on a preview or in local dev, the tail and the client's
  // live reads from scripts/fixtures/frankencoin-position-page. A fixture made
  // for another position is a 404: a fixture page never falls through to live
  // reads.
  const sp = await searchParams;
  const fixtureName = Array.isArray(sp.fixture) ? sp.fixture[0] : sp.fixture;
  const fixtureFile = frankencoinPageFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readFrankencoinPageFixture(fixtureFile, position) : null;
  if (fixtureFile && !fixture) notFound();
  // The holder's name and kind, read once the page's read names the holder.
  const facts = startHolderFacts(
    () => loadFrankencoinPositionTail(position).then((t) => t.position?.owner),
    MAINNET_CHAIN_ID,
    { explorer: "frankencoin", sample: fixture },
  );
  const [tail, read] = await Promise.all([
    fixture ? { ...fixture, opening: null, positionsFailed: false } : loadFrankencoinPositionTail(position),
    // A fixture page states its newest event's block in place of the index head.
    fixture ? null : indexReadAt(MAINNET_CHAIN_ID),
  ]);
  const fixtureRead = fixture ? fixtureReadOf(fixture) : null;

  return (
    // Under a fixture the client reads nothing keyed on the page's address
    // (components/shared/page-fixture.tsx).
    <PageFixtureProvider value={fixture && fixtureName ? { name: fixtureName } : null}>
      <HolderFactsGate read={facts} found>
        <PositionReadProvider
          focus={{ source: tail.position }}
          key={position}
          read={tail.position ? (fixture ? fixtureRead && { kind: "index", ...fixtureRead } : read) : null}
        >
          <FrankencoinPositionView
            // Keyed on the contract so a client-side navigation to another position
            // remounts with that position's server tail as its initial state.
            key={position}
            position={position}
            initialSummary={tail.position}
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
