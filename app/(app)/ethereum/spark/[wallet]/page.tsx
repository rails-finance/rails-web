import { indexReadAt } from "@/lib/shared/position-read-server";
import { fixtureReadOf } from "@/lib/shared/fixture-read";
import { PositionReadProvider } from "@/components/shared/position-read";
import { PageFixtureProvider } from "@/components/shared/page-fixture";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeEventId, positionMetadata } from "@/lib/shared/page-metadata";
import { loadSparkEventTail, loadSparkPositionTail } from "@/lib/spark/position-page-data";
import { readSparkPageFixture, sparkFixtureStates, sparkPageFixturePath } from "@/lib/spark/position-page-fixture";
import { servedFoldersFromParam } from "@/lib/shared/timeline-folder";
import { loadSparkRail } from "@/lib/spark/rail-map-load";
import { sparkBoxFilter } from "@/lib/spark/rail-map-page";
import type { AaveBoxFilter } from "@/lib/aave-v3/rail-map-page";
import { aaveFamilySeed, NO_PLACE } from "@/lib/aave-v3/family-place";
import SparkPositionDetail from "./position-view";
import { fullMapShown } from "@/lib/shared/position-maps";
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

// A wallet is not a position id: an address SparkLend has never seen is a
// legitimate empty answer for this page to render, not a 404. Only a string that
// cannot be an address is — nothing on chain answers to it, so there is nothing
// for the page to be about.
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

// Moved down from the layout: the page is the segment that fetches, so it is the
// segment that can describe what it fetched. Output is unchanged.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { wallet } = await params;
  // This route carries its own opengraph-image.tsx, rendering this account's
  // live card — the static per-explorer PNG stays only its fallback.
  return positionMetadata({
    session: "spark",
    subject: wallet,
    canonicalPath: `/ethereum/spark/${wallet}`,
    image: "dynamic",
  });
}

export default async function SparkPositionPage({ params, searchParams }: Props) {
  const { wallet: raw, eventId } = await params;
  if (!ADDRESS.test(raw)) notFound();
  // The client half lower-cased this off useParams; every read below is keyed on
  // it, so it is normalised once, here, before anything is fetched.
  const wallet = raw.toLowerCase();

  // The same history as ROWS (decision 0019) — the default since 2026-09-12,
  // `?folders=0` the way back. Decided here and not after hydration, because it
  // chooses which timeline read the tail makes: the Aave V3 twin's page carries
  // the argument in full.
  const sp = await searchParams;
  // A one map line's filter (`?box=<selection>&by=<address>`, ui-jobs 998)
  // reads the flat history, as the Aave V3 twin's page does.
  const grouped = servedFoldersFromParam(sp.folders) && !boxAsked(sp);

  // The index head beside the tail: the block the card states (ui-jobs 512);
  // the map's answer for a line's filter beside both.
  //
  // `?fixture=<name>`: on a preview or in local dev, the tail and the live
  // Pool read from scripts/fixtures/spark-position-page. A fixture made for
  // another account is a 404: a fixture page never falls through to live reads.
  const fixtureName = one(sp.fixture);
  const fixtureFile = sparkPageFixturePath(fixtureName, process.env, process.cwd());
  const fixture = fixtureFile ? await readSparkPageFixture(fixtureFile, wallet) : null;
  if (fixtureFile && !fixture) notFound();
  // The holder's name and kind, read beside the page's reads.
  const holder = startHolderFacts(wallet, MAINNET_CHAIN_ID, { explorer: "spark", sample: fixture });
  const [tail, read, boxFilter] = await Promise.all([
    fixture
      ? {
          ...fixture,
          opening: null,
          grouped: null,
          ...NO_PLACE,
          laneInterest: null,
          positionsFailed: false,
        }
      : eventId
        ? loadSparkEventTail(wallet, grouped, decodeEventId(eventId))
        : loadSparkPositionTail(wallet, grouped && "place"),
    // A fixture page states its newest event's block in place of the index head.
    fixture ? null : indexReadAt(MAINNET_CHAIN_ID),
    fixture ? null : sparkLineFilter(sp),
  ]);
  const fixtureRead = fixture ? fixtureReadOf(fixture) : null;

  return (
    // Under a fixture the client reads nothing keyed on the page's address
    // (components/shared/page-fixture.tsx).
    <PageFixtureProvider
      value={
        fixture && fixtureName
          ? {
              name: fixtureName,
              ...(fixtureName === "sample-read" ? { positionStates: sparkFixtureStates(fixture) } : {}),
            }
          : null
      }
    >
      <HolderFactsGate read={holder} found={foundPosition(tail)}>
        <PositionReadProvider
          focus={{ source: tail.position }}
          key={`${wallet}:${grouped ? "rows" : "events"}`}
          read={tail.position ? (fixture ? fixtureRead && { kind: "index", ...fixtureRead } : read) : null}
        >
          <SparkPositionDetail
            // Keyed on the wallet AND the shape of its history, so a client-side
            // navigation to either remounts with the new server tail as its initial
            // state, rather than holding the previous account's numbers — or the
            // previous partition — in state under new props.
            key={`${wallet}:${grouped ? "rows" : "events"}`}
            wallet={wallet}
            initialPosition={tail.position}
            seed={aaveFamilySeed(tail)}
            boxFilter={boxFilter}
            boxAsked={boxAsked(sp)}
            fixtureChain={fixture ? fixture.chain : undefined}
            fixtureFlows={fixture?.flows ?? undefined}
          />
        </PositionReadProvider>
      </HolderFactsGate>
    </PageFixtureProvider>
  );
}

/** The line `?box=` names on the SparkLend map of `?by=`, its transactions
 *  read from that map's answer (a fixture address's fixture on a preview or
 *  in local dev); null where the query names no line or nothing was read. */
async function sparkLineFilter(sp: Query): Promise<AaveBoxFilter | null> {
  if (!boxAsked(sp)) return null;
  const by = one(sp.by)!.toLowerCase();
  return sparkBoxFilter(by, (await loadSparkRail(by)).read, one(sp.box)!);
}

type Query = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** The query names a one map line's filter: a box and the map's address.
 *  None while the map that made the link is held (FULL_MAPS_ON): the page
 *  opens whole and reads no map. */
function boxAsked(sp: Query): boolean {
  const by = one(sp.by);
  return fullMapShown("spark") && !!one(sp.box) && !!by && ADDRESS.test(by);
}
