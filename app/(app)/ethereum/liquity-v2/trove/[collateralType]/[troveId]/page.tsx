import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { positionMetadata } from "@/lib/shared/page-metadata";
import { loadTroveEventTail, loadTroveTail } from "@/lib/liquity/trove-page-data";
import { indexReadAt } from "@/lib/shared/position-read-server";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { PositionReadProvider } from "@/components/shared/position-read";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { loadLiquityRouteTxs } from "@/lib/liquity-v2/rail-map-load";
import { liquityBoxFromParam, liquityBoxOnWords, liquityRouteName } from "@/lib/liquity-v2/rail-map";
import TroveView from "./trove-view";
import { positionView } from "@/lib/shared/position-view";
import { PositionViewScope } from "@/components/shared/first-view/default";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import { readTroveFixture, troveFixturePath, troveMapFixture } from "@/lib/liquity/trove-page-fixture";
import { loadLiquityTroveOne } from "@/lib/liquity-v2/trove-map-strip-load";
import { liquityLineAlias } from "@/lib/liquity-v2/trove-event-lines";
import { fullMapShown, positionMapsShown } from "@/lib/shared/position-maps";
import { liquityTroveMapHref } from "@/lib/liquity-v2/trove-map-strip";
import { troveHolder } from "@/lib/liquity/trove-holder";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  /** `eventId` on an event's address (`event/[eventId]`), which opens this page
   *  on that event. */
  params: Promise<{ collateralType: string; troveId: string; eventId?: string }>;
  /** `?box=route:<id>&by=<address>`: a Liquity V2 map route's filter
   *  (ui-jobs 947). `?fixture=<name>`: on a preview or in local dev, the
   *  Trove's tail from scripts/fixtures/liquity-v2-trove-page.
   *  `?line=<select>`: the full timeline filtered to one line of the Trove's
   *  map, as the first view's list was. */
  searchParams?: Promise<{
    box?: string | string[];
    by?: string | string[];
    fixture?: string | string[];
    view?: string | string[];
    line?: string | string[];
    /** An event on the timeline: the full page opens on it. */
    at?: string | string[];
  }>;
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
  const { collateralType, troveId, eventId } = await params;
  const query = await searchParams;

  // The index head beside the tail: the block the card states (ui-jobs 512);
  // a map route's transactions where the query names one.
  const fixtureName = Array.isArray(query?.fixture) ? query.fixture[0] : query?.fixture;
  const fixtureFile = troveFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readTroveFixture(fixtureFile, collateralType, troveId) : null;
  // A fixture made for another Trove is a 404, as Aave's is: a fixture page
  // never falls through to live reads.
  if (fixtureFile && !fixture) notFound();
  // Under a fixture the stamp states the fixture's newest block and its time.
  const fixtureRead = fixture ? fixtureReadOf(fixture) : null;
  // The address opens on the position page and `?view=first` on the first
  // view, which is ignored where maps are held and on an event's address. Passing `true` swaps them.
  const maps = positionMapsShown("liquity-v2");
  const view = positionView(maps && !eventId ? query?.view : undefined, false, { at: query?.at, box: query?.box });
  const detail = view.detail;
  // The holder's name and kind, read once the page's read names the holder.
  const facts = startHolderFacts(
    () =>
      (eventId ? loadTroveEventTail : loadTroveTail)(collateralType, troveId).then((t) => troveHolder(t.trove).address),
    MAINNET_CHAIN_ID,
    { explorer: "liquity-v2", sample: fixture },
  );
  const [tail, read, routeTxs] = await Promise.all([
    fixture ?? (eventId ? loadTroveEventTail : loadTroveTail)(collateralType, troveId),
    fixture ? null : indexReadAt(MAINNET_CHAIN_ID),
    // A route's transactions filter the full page's timeline alone.
    detail ? loadLiquityRouteTxs(query, null, troveId) : null,
  ]);
  // Only an answered-and-empty backend roster reaches this — a failed read
  // leaves `missing` false and hands the client an unseeded view to retry.
  //
  // This resolves to a real 404 because no Suspense boundary sits above this
  // segment: the listing's `loading.tsx` lives in the sibling `(views)` route
  // group. A boundary here would flush the shell first and pin the status at
  // 200. The body comes from `not-found.tsx` alongside this file.
  if (tail.missing) notFound();

  const holder = troveHolder(tail.trove).address;
  const mapFixture = fixture ? troveMapFixture(fixtureName) : null;
  // A fixture with no map fixture beside it has no map: the live one is a request.
  const mapped = !fixture || mapFixture != null;
  const mapOne =
    detail || !maps || !mapped || !tail.trove
      ? undefined
      : loadLiquityTroveOne(holder, collateralType, troveId, mapFixture);
  const mapHref =
    holder && mapped && fullMapShown("liquity-v2")
      ? liquityTroveMapHref(holder, collateralType, troveId, mapFixture)
      : null;
  const detailHref = `/ethereum/liquity-v2/trove/${collateralType}/${troveId}?${new URLSearchParams({
    ...(fixture && fixtureName ? { fixture: fixtureName } : {}),
    view: "detail",
  })}`;
  // A link made on the Trove's earlier map names its old select: read as
  // the shape map's.
  const lineRaw = detail ? ((Array.isArray(query?.line) ? query.line[0] : query?.line) ?? null) : null;
  const line = lineRaw ? liquityLineAlias(lineRaw) : null;
  // A map line's filter names no route while the map that made it is held.
  const box = fullMapShown("liquity-v2")
    ? liquityBoxFromParam(Array.isArray(query?.box) ? query.box[0] : query?.box)
    : null;
  return (
    // Under a fixture the client reads nothing keyed on the page's address
    // (components/shared/page-fixture.tsx).
    <PageFixtureProvider
      value={
        fixture && fixtureName
          ? {
              name: fixtureName,
              troveQueue: fixture.queue,
              shutdown: fixture.shutdown,
              branchCcr: fixture.branchCcr,
              walletCounts: fixture.walletCounts,
              redemptions: fixture.redemptions,
            }
          : null
      }
    >
      <HolderFactsGate read={facts} found>
        <PositionReadProvider
          focus={{ source: tail.trove }}
          key={`${collateralType}:${troveId}`}
          read={tail.trove ? (fixture ? fixtureRead && { kind: "index", ...fixtureRead } : read) : null}
        >
          <PositionViewScope view={view}>
            <TroveView
              // Keyed on the trove so a client-side navigation to another position
              // remounts with the new server tail as its initial state, rather than
              // holding the previous trove's numbers in state under new props.
              // A line's filter (`?line=`) remounts it too: the filter is read
              // once, as a map route's is.
              key={`${collateralType}:${troveId}:${line ?? ""}`}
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
              detail={detail}
              line={line}
              mapHref={mapHref}
              paneMaps={maps}
              mapFixture={mapFixture}
              detailHref={detailHref}
              mapOne={mapOne}
              readBlock={(fixture ? fixtureRead?.block : read?.block) ?? null}
            />
          </PositionViewScope>
        </PositionReadProvider>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}
