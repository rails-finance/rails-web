import { indexReadAt } from "@/lib/shared/position-read-server";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { PositionReadProvider } from "@/components/shared/position-read";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { normalizeAddressParam } from "@/lib/llamalend/asset-catalog";
import { loadLlamalendPositionTail } from "@/lib/llamalend/position-page-data";
import { llamalendPageFixturePath, readLlamalendPageFixture } from "@/lib/llamalend/position-page-fixture";
import LlamalendPositionView from "./position-view";
import { foundPosition } from "@/lib/shared/holder-facts";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  params: Promise<{ controller: string; user: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// The position's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`.
export const dynamic = "force-dynamic";

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched. Titled on the user (an address, so
// the helper truncates it) in its market, the pair off the index row the page
// body reads (the same `cache()` entry); no market where the index holds none.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { controller, user } = await params;
  const c = normalizeAddressParam(controller ?? "");
  const u = normalizeAddressParam(user ?? "");
  // A fixture page reads nothing live, for its title either.
  const { fixture } = await searchParams;
  const file = llamalendPageFixturePath(Array.isArray(fixture) ? fixture[0] : fixture, process.env, process.cwd());
  const tail = c && u && !file ? await loadLlamalendPositionTail(c, u).catch(() => null) : null;
  // This route carries its own opengraph-image.tsx, rendering this account's
  // live card — the static per-explorer PNG stays only its fallback.
  return positionMetadata({
    session: "llamalend",
    subject: user,
    market: tail?.position?.marketLabel,
    canonicalPath: `/ethereum/llamalend/${controller}/${user}`,
    image: "dynamic",
  });
}

export default async function LlamalendPositionPage({ params, searchParams }: Props) {
  const { controller: rawController, user: rawUser } = await params;
  // The position grain is the (controller, user) pair — each controller is an
  // isolated market. A pair the market has never seen is a legitimate empty
  // answer for this page to render; a segment that is not an address is not.
  const controller = normalizeAddressParam(rawController ?? "");
  const user = normalizeAddressParam(rawUser ?? "");
  if (!controller || !user) notFound();

  // The index head beside the tail: the block the card states (ui-jobs 512).
  //
  // `?fixture=<name>`: on a preview or in local dev, the tail and the client's
  // live reads from scripts/fixtures/llamalend-position-page. A fixture made
  // for another position is a 404: a fixture page never falls through to live
  // reads.
  const sp = await searchParams;
  const fixtureName = Array.isArray(sp.fixture) ? sp.fixture[0] : sp.fixture;
  const fixtureFile = llamalendPageFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readLlamalendPageFixture(fixtureFile, controller, user) : null;
  if (fixtureFile && !fixture) notFound();
  // The holder's name and kind, read beside the page's reads.
  const holder = startHolderFacts(user, MAINNET_CHAIN_ID, { explorer: "llamalend", sample: fixture });
  const [tail, read] = await Promise.all([
    fixture ? { ...fixture, opening: null, positionsFailed: false } : loadLlamalendPositionTail(controller, user),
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
          key={`${controller}:${user}`}
          read={tail.position ? (fixture ? fixtureRead && { kind: "index", ...fixtureRead } : read) : null}
        >
          <LlamalendPositionView
            // Keyed on the pair so a client-side navigation to another position
            // remounts with that position's server tail as its initial state.
            key={`${controller}:${user}`}
            controller={controller}
            user={user}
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
