import { indexReadAt } from "@/lib/shared/position-read-server";
import { PositionReadProvider } from "@/components/shared/position-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { FX_POOLS, parseFxPositionSlug } from "@/lib/fx/asset-catalog";
import { loadFxPositionTail } from "@/lib/fx/position-page-data";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { FxFixtureReadsProvider } from "@/lib/fx/fixture-reads";
import { fxFixturePath, readFxFixture } from "@/lib/fx/position-page-fixture";
import FxPositionView from "./position-view";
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
// segment that can describe what it fetched. Output is unchanged — the subject
// is the `<pool>-<id>` slug (e.g. "wsteth-416") rather than an address, and the
// helper passes non-address subjects through untouched.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { position } = await params;
  const parsed = parseFxPositionSlug(position ?? "");
  // This route carries its own opengraph-image.tsx, rendering this position's
  // live card — the static per-explorer PNG stays only its fallback.
  return positionMetadata({
    session: "fx",
    subject: parsed?.positionId ?? position,
    market: parsed ? FX_POOLS[parsed.pool].tokenSymbol : undefined,
    canonicalPath: `/ethereum/fx/${position}`,
    image: "dynamic",
  });
}

export default async function FxPositionPage({ params, searchParams }: Props) {
  const { position: slug } = await params;
  // A slug that does not name a pool and an id names nothing the protocol could
  // answer to. The client half used to render a "unrecognized position" line
  // under a 200; it is a 404, and now says so with the status as well as the
  // words.
  const parsed = parseFxPositionSlug(slug ?? "");
  if (!parsed) notFound();

  // `?fixture=<name>`: on a preview or in local dev, every read from
  // scripts/fixtures/fx-position-page. One recorded for another position is a
  // 404: a fixture page never falls through to live reads.
  const asked = (await searchParams).fixture;
  const fixtureName = Array.isArray(asked) ? asked[0] : asked;
  const fixtureFile = fxFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readFxFixture(fixtureFile, slug) : null;
  if (fixtureFile && !fixture) notFound();
  if (fixture && fixtureName)
    return (
      <PageFixtureProvider value={{ name: fixtureName }}>
        <FxFixtureReadsProvider value={fixture.reads}>
          <PositionReadProvider focus={{ source: fixture.position }} read={null}>
            <FxPositionView
              slug={slug}
              initialPosition={fixture.position}
              initialEvents={fixture.events}
              initialCutoffBlock={null}
              initialOpening={null}
            />
          </PositionReadProvider>
        </FxFixtureReadsProvider>
      </PageFixtureProvider>
    );

  // The index head beside the tail: the block the card states (ui-jobs 512).
  // The holder's name and kind, read once the page's read names the holder.
  const facts = startHolderFacts(
    () => loadFxPositionTail(parsed.pool, parsed.positionId).then((t) => t.position?.owner),
    MAINNET_CHAIN_ID,
    { explorer: "fx", sample: null },
  );
  const [tail, read] = await Promise.all([
    loadFxPositionTail(parsed.pool, parsed.positionId),
    indexReadAt(MAINNET_CHAIN_ID),
  ]);

  return (
    <HolderFactsGate read={facts} found>
      <PositionReadProvider focus={{ source: tail.position }} key={slug} read={tail.position ? read : null}>
        <FxPositionView
          // Keyed on the slug so a client-side navigation to another position
          // remounts with that position's server tail as its initial state.
          key={slug}
          slug={slug}
          initialPosition={tail.position}
          initialEvents={tail.events}
          initialCutoffBlock={tail.cutoffBlock}
          initialOpening={tail.opening}
        />
      </PositionReadProvider>
    </HolderFactsGate>
  );
}
