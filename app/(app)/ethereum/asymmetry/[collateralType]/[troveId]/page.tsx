import { indexReadAt } from "@/lib/shared/position-read-server";
import { PositionReadProvider } from "@/components/shared/position-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { servedFoldersFromParam } from "@/lib/shared/timeline-folder";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { readForkTroveFixture } from "@/lib/liquity-fork/trove-page-fixture";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { loadAsymmetryTroveTail } from "@/lib/asymmetry/trove-page-data";
import AsymmetryTroveDetail from "./trove-view";
import { resolveBranch } from "@/lib/asymmetry/asset-catalog";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  params: Promise<{ collateralType: string; troveId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// A trove's settled facts change only when the trove transacts, but its numbers
// are stated as current, so the route renders per request and every backend read
// is `no-store`. Serving a position page from a previous request's read is a
// separate decision — a charter one, about which values may render as current —
// not a side effect of this change.
export const dynamic = "force-dynamic";

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched. Output is unchanged.
// The trove id goes through the shared shortener (lib/shared/position-name.ts);
// the collateral branch names the market segment.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ collateralType: string; troveId: string }>;
}): Promise<Metadata> {
  const { collateralType, troveId } = await params;
  return positionMetadata({
    session: "asymmetry",
    subject: troveId,
    market: resolveBranch(collateralType)?.symbol ?? collateralType,
    canonicalPath: `/ethereum/asymmetry/${collateralType}/${troveId}`,
    // This route carries its own opengraph-image.tsx, rendering this trove's
    // live card — the static per-explorer PNG stays only its fallback.
    image: "dynamic",
  });
}

export default async function AsymmetryTrovePage({ params, searchParams }: Props) {
  const { collateralType, troveId } = await params;

  // Rows by default; `?folders=0` reads the flat window.
  const query = await searchParams;
  const grouped = servedFoldersFromParam(query.folders);
  // `?fixture=<name>`, on a preview or in local dev: the tail and the live
  // read from scripts/fixtures/liquity-fork-trove-page. A fixture made for
  // another Trove is a 404: a fixture page never falls through to live reads.
  const fixture = await readForkTroveFixture("asymmetry", query.fixture, collateralType, troveId);
  if (fixture && !fixture.tail) notFound();
  // The index head beside the tail: the block the card states (ui-jobs 512).
  // The holder's name and kind, read once the page's read names the holder.
  const facts = startHolderFacts(
    () => loadAsymmetryTroveTail(collateralType, troveId, grouped).then((t) => t.trove?.owner ?? t.trove?.lastOwner),
    MAINNET_CHAIN_ID,
    { explorer: "asymmetry", sample: fixture },
  );
  const [tail, read] = await Promise.all([
    fixture?.tail ?? loadAsymmetryTroveTail(collateralType, troveId, grouped),
    fixture ? null : indexReadAt(MAINNET_CHAIN_ID),
  ]);
  // Only an unknown branch, or an answered-and-empty roster, reaches this — a
  // failed read leaves `missing` false and hands the client an unseeded view to
  // retry. It resolves to a real 404 because no Suspense boundary sits above
  // this segment: the listing's `loading.tsx` lives in the sibling `(views)`
  // route group. The body comes from `not-found.tsx` alongside this file.
  if (tail.missing) notFound();

  const fixtureRead = fixture ? fixtureReadOf(tail) : null;
  return (
    <PageFixtureProvider value={fixture ? { name: fixture.name } : null}>
      <HolderFactsGate read={facts} found>
        <PositionReadProvider
          focus={{ source: tail.trove }}
          key={`${collateralType}:${troveId}:${grouped ? "rows" : "events"}`}
          read={tail.trove ? (fixtureRead ? { kind: "index", ...fixtureRead } : read) : null}
        >
          <AsymmetryTroveDetail
            // Keyed on the trove so a client-side navigation to another position
            // remounts with the new server tail as its initial state, rather than
            // holding the previous trove's numbers in state under new props.
            key={`${collateralType}:${troveId}:${grouped ? "rows" : "events"}`}
            collateralType={collateralType}
            troveId={troveId}
            initialTrove={tail.trove}
            initialEvents={tail.events}
            initialCutoffBlock={tail.cutoffBlock}
            initialOpening={tail.opening}
            initialGrouped={tail.grouped}
            initialChain={fixture?.chain}
          />
        </PositionReadProvider>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
