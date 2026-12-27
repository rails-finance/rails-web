import { indexReadAt } from "@/lib/shared/position-read-server";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { PositionReadProvider } from "@/components/shared/position-read";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeEventId, positionMetadata } from "@/lib/shared/page-metadata";
import { asV3Market, MARKET_NAME } from "@/lib/aave-v3/asset-catalog";
import { loadAaveV3EventTail, loadAaveV3PositionTail } from "@/lib/aave-v3/position-page-data";
import { aaveFamilySeed, NO_PLACE } from "@/lib/aave-v3/family-place";
import { servedFoldersFromParam } from "@/lib/shared/timeline-folder";
import { loadAaveRail } from "@/lib/aave-v3/rail-map-load";
import { aaveV3FixturePath, readAaveV3FixtureOr } from "@/lib/aave-v3/rail-map-fixture";
import { aaveBoxFilter, type AaveBoxFilter } from "@/lib/aave-v3/rail-map-page";
import {
  aaveV3PageFixturePath,
  aaveV3FirstMapDrawn,
  aaveV3PageMapFixture,
  readAaveV3PageFixture,
} from "@/lib/aave-v3/position-page-fixture";
import { loadAaveAccountStrip } from "@/lib/aave-v3/account-map-strip-load";
import AaveV3PositionDetail from "./position-view";
import { fullMapShown, positionMapsShown } from "@/lib/shared/position-maps";
import { positionView } from "@/lib/shared/position-view";
import { PositionViewScope } from "@/components/shared/first-view/default";
import { foundPosition } from "@/lib/shared/holder-facts";
import { startHolderFacts } from "@/lib/shared/holder-facts-server";
import { HolderFactsGate } from "@/components/shared/holder-facts-gate";

interface Props {
  params: Promise<{ wallet: string; eventId?: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// The position's numbers are stated as current, so the route renders per request
// and every backend read is `no-store`. Serving a position page from a previous
// request's read is a separate decision — a charter one, about which values may
// render as current — not a side effect of this change.
export const dynamic = "force-dynamic";

// A wallet is not a position id: an address Aave V3 has never seen is a
// legitimate empty answer for this page to render, not a 404. Only a string that
// cannot be an address is — nothing on chain answers to it, so there is nothing
// for the page to be about.
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched. Output is unchanged.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { wallet } = await params;
  const sp = await searchParams;
  const market = asV3Market((Array.isArray(sp.market) ? sp.market[0] : sp.market) ?? null);
  // This route carries its own opengraph-image.tsx, rendering this account's
  // live card — the static per-explorer PNG stays only its fallback.
  return positionMetadata({
    session: "aave-v3",
    subject: wallet,
    market: MARKET_NAME[market],
    canonicalPath: `/ethereum/aave-v3/${wallet}`,
    image: "dynamic",
  });
}

export default async function AaveV3PositionPage({ params, searchParams }: Props) {
  const { wallet: raw, eventId } = await params;
  if (!ADDRESS.test(raw)) notFound();
  // The client half lower-cased this off useParams; every read below is keyed on
  // it, so it is normalised once, here, before anything is fetched.
  const wallet = raw.toLowerCase();

  // V3 is one cross-collateralised account per (wallet, market), and each market
  // is a separate Pool — so the market has to be decoded before the read, not
  // after hydration, or the first document would state the Core position for a
  // link that asked for Prime. `asV3Market` falls back to Core, which is the
  // behaviour the client had: an unrecognised market is not a 404.
  const sp = await searchParams;
  const rawMarket = Array.isArray(sp.market) ? sp.market[0] : sp.market;
  const market = asV3Market(rawMarket ?? null);

  // The same history as ROWS (decision 0019's evening amendment) — the default
  // since 2026-09-12, with `?folders=0` the way back to a flat window. It is
  // decided HERE and not after hydration, because it chooses which timeline
  // read the tail makes; asking the client to decide would mean the server
  // fetching one shape of the history and the client fetching the other.
  // `servedFoldersFromParam` is the same test the browser half applies.
  //
  // A one map line's filter (`?box=<selection>&by=<address>`, ui-jobs 998)
  // reads the flat history: a folder's members are not judged by a filter
  // by transaction until read.
  const grouped = servedFoldersFromParam(sp.folders) && !boxAsked(sp);

  // The index head beside the tail: the block the card states (ui-jobs 512);
  // the map's answer for a line's filter beside both.
  //
  // `?fixture=<name>`: on a preview or in local dev, the tail and the live
  // Pool read from scripts/fixtures/aave-v3-position-page.
  const fixtureName = one(sp.fixture);
  const fixtureFile = aaveV3PageFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readAaveV3PageFixture(fixtureFile, wallet, market) : null;
  // A fixture made for another account or market (a link without its
  // `?market=`) is a 404: a fixture page never falls through to live reads.
  if (fixtureFile && !fixture) notFound();
  // The first view on `?view=first`, a layout under review:
  // the default page stays the full one until Miles rules. It draws the
  // account's market on the map, streamed; where maps are held, and on an
  // event's address, `?view=first` is ignored.
  const maps = positionMapsShown("aave-v3");
  const view = positionView(maps && !eventId ? sp.view : undefined, false);
  const first = !view.detail;
  // The holder's name and kind, read beside the page's reads.
  const holder = startHolderFacts(wallet, MAINNET_CHAIN_ID, { explorer: "aave-v3", sample: fixture });
  const [tail, read, boxFilter] = await Promise.all([
    fixture
      ? { ...fixture, opening: null, ...NO_PLACE, laneInterest: null, positionsFailed: false }
      : eventId
        ? loadAaveV3EventTail(wallet, market, grouped, decodeEventId(eventId))
        : // The first view has no list to grow.
          loadAaveV3PositionTail(wallet, market, grouped && !first ? "place" : grouped),
    // A fixture page states its newest event's block in place of the index head.
    fixture ? null : indexReadAt(MAINNET_CHAIN_ID),
    aaveV3BoxFilter(sp),
  ]);
  const fixtureRead = fixture ? fixtureReadOf(fixture) : null;
  const mapFixture = fixture ? aaveV3PageMapFixture(fixtureName) : null;
  // The market's debt now, from its position row: the map's supply rides
  // Collateral only where the account owes.
  const owes = tail.position
    ? { [market]: tail.position.status === "open" && tail.position.debtAssetCount > 0 }
    : undefined;
  const firstMap =
    first && maps && aaveV3FirstMapDrawn(fixtureName, fixture != null)
      ? loadAaveAccountStrip(wallet, mapFixture, market, owes)
      : undefined;
  const fullHref = `/ethereum/aave-v3/${wallet}?${new URLSearchParams({
    market,
    ...(fixture && fixtureName ? { fixture: fixtureName } : {}),
  })}`;

  return (
    // Under the position page's fixture the client reads nothing keyed on
    // the page's address (components/shared/page-fixture.tsx); a rail-map
    // `?fixture=` over a live account reads as before.
    <PageFixtureProvider
      value={fixture && fixtureName ? { name: fixtureName, positionStates: fixture.positionStates } : null}
    >
      <HolderFactsGate read={holder} found={foundPosition(tail)}>
        <PositionReadProvider
          focus={{ source: tail.position }}
          key={`${wallet}:${market}:${grouped ? "rows" : "events"}`}
          read={tail.position ? (fixture ? fixtureRead && { kind: "index", ...fixtureRead } : read) : null}
        >
          <PositionViewScope view={view}>
            <AaveV3PositionDetail
              // Keyed on the account, its market AND the shape of its history: all
              // three change what this page is about, so a client-side navigation to
              // any of them remounts with the new server tail rather than holding the
              // previous numbers — or the previous partition — under new props.
              key={`${wallet}:${market}:${grouped ? "rows" : "events"}`}
              wallet={wallet}
              market={market}
              initialPosition={tail.position}
              seed={aaveFamilySeed(tail)}
              boxFilter={boxFilter}
              boxAsked={boxAsked(sp)}
              fixtureChain={fixture ? fixture.chain : undefined}
              fixtureFlows={fixture?.flows ?? undefined}
              fixtureReads={fixture?.reads ?? undefined}
              first={first ? { map: firstMap, fullHref } : undefined}
            />
          </PositionViewScope>
        </PositionReadProvider>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}

/** The line `?box=` names on the Aave V3 map of `?by=`, its transactions read
 *  from that map's answer (on a preview or in local dev, `?fixture=` the
 *  map's fixture); null where the query names no line or nothing was read. */
async function aaveV3BoxFilter(sp: Query): Promise<AaveBoxFilter | null> {
  if (!boxAsked(sp)) return null;
  const box = one(sp.box)!;
  const by = one(sp.by)!.toLowerCase();
  const file = aaveV3FixturePath(one(sp.fixture), process.env, process.cwd());
  const read = await readAaveV3FixtureOr(file, () => loadAaveRail(by));
  return aaveBoxFilter(by, read, box);
}

type Query = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** The query names a one map line's filter: a box and the map's address.
 *  None while the map that made the link is held (FULL_MAPS_ON): the page
 *  opens whole and reads no map. */
function boxAsked(sp: Query): boolean {
  const by = one(sp.by);
  return fullMapShown("aave-v3") && !!one(sp.box) && !!by && ADDRESS.test(by);
}
