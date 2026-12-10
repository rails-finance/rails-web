import { troveHolder } from "@/lib/liquity/trove-holder";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { loadTroveTail } from "@/lib/liquity/trove-page-data";
import { indexReadAt } from "@/lib/shared/position-read-server";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { PositionReadProvider } from "@/components/shared/position-read";
import { loadLiquityRouteTxs } from "@/lib/liquity-v2/rail-map-load";
import { liquityBoxFromParam, liquityBoxOnWords, liquityRouteName } from "@/lib/liquity-v2/rail-map";
import { loadLiquityTroveStrip } from "@/lib/liquity-v2/trove-map-strip-load";
import TroveView from "./trove-view";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";

interface Props {
  params: Promise<{ collateralType: string; troveId: string }>;
  /** `?box=route:<id>&by=<address>`: a Liquity V2 map route's filter
   *  (ui-jobs 947). `?fixture=<name>`: the map strip reads the Liquity V2
   *  map's fixture, on a preview or in local dev (ui-jobs 987). */
  searchParams?: Promise<{ box?: string | string[]; by?: string | string[]; fixture?: string | string[] }>;
}

// A trove's settled facts change only when the trove transacts, but its
// numbers are stated as current, so the route renders per request and every
// backend read is `no-store`. Serving a position page from a previous
// request's read is a separate decision — a charter one, about which values
// may render as current — not a side effect of this change.
export const dynamic = "force-dynamic";

// The market is the branch's collateral as the card names it ("WETH"); the
// trove id goes through the shared shortener (lib/shared/position-name.ts).
// `positionMetadata` also points the share card at Liquity V2's own, the same
// way every other trove explorer (Ebisu, Asymmetry, Basedollar) does.
//
// This lives on the page rather than the layout now: the page is the segment
// that fetches, so it is the segment that can describe what it fetched. The
// layout above keeps only the shell mark.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { collateralType, troveId } = await params;
  return positionMetadata({
    session: "liquity-v2",
    subject: troveId,
    market: LIQUITY_V2_BRANCHES[collateralType.toLowerCase()]?.symbol ?? collateralType,
    canonicalPath: `/ethereum/liquity-v2/trove/${collateralType}/${troveId}`,
    // This route carries its own opengraph-image.tsx, rendering this trove's
    // live card — the static per-explorer PNG stays only its fallback.
    image: "dynamic",
  });
}

export default async function TrovePage({ params, searchParams }: Props) {
  const { collateralType, troveId } = await params;
  const query = await searchParams;

  // The index head beside the tail: the block the card states (ui-jobs 512);
  // a map route's transactions where the query names one.
  const [tail, read, routeTxs] = await Promise.all([
    loadTroveTail(collateralType, troveId),
    indexReadAt(MAINNET_CHAIN_ID),
    loadLiquityRouteTxs(query, null, troveId),
  ]);
  // Only an answered-and-empty backend roster reaches this — a failed read
  // leaves `missing` false and hands the client an unseeded view to retry.
  //
  // This resolves to a real 404 because no Suspense boundary sits above this
  // segment: the listing's `loading.tsx` lives in the sibling `(views)` route
  // group. A boundary here would flush the shell first and pin the status at
  // 200. The body comes from `not-found.tsx` alongside this file.
  if (tail.missing) notFound();

  // The map strip (ui-jobs 987) reads apart from the page and streams in
  // when it answers: the holder's map (a closed Trove's last owner, as the
  // page names it), or the fixture's.
  const fixture = Array.isArray(query?.fixture) ? query.fixture[0] : (query?.fixture ?? null);
  const mapStrip = loadLiquityTroveStrip(
    troveHolder(tail.trove).address,
    collateralType.toLowerCase(),
    troveId,
    fixture,
  );
  const box = liquityBoxFromParam(Array.isArray(query?.box) ? query.box[0] : query?.box);
  return (
    <PositionReadProvider
      focus={{ source: tail.trove }}
      key={`${collateralType}:${troveId}`}
      read={tail.trove ? read : null}
    >
      <TroveView
        // Keyed on the trove so a client-side navigation to another position
        // remounts with the new server tail as its initial state, rather than
        // holding the previous trove's numbers in state under new props.
        key={`${collateralType}:${troveId}`}
        collateralType={collateralType}
        troveId={troveId}
        initialTrove={tail.trove}
        initialEvents={tail.events}
        initialTotalEvents={tail.hasMore ? tail.totalEvents : null}
        initialPrices={tail.prices}
        renderedAt={Date.now() / 1000}
        routeTxs={routeTxs}
        routeName={liquityRouteName(box)}
        routeOnWords={liquityBoxOnWords(box) ?? null}
        mapStrip={mapStrip}
      />
    </PositionReadProvider>
  );
}
