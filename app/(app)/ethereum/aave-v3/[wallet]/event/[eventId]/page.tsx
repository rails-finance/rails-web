import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAaveV3Event } from "@/lib/shared/types/event-shape";
import { eventMetadata, decodeEventId } from "@/lib/shared/page-metadata";
import { asV3Market } from "@/lib/aave-v3/asset-catalog";
import { aaveV3PageFixturePath, readAaveV3PageFixture } from "@/lib/aave-v3/position-page-fixture";
import { loadAaveV3EventTail } from "@/lib/aave-v3/position-page-data";
import { servedFoldersFromParam } from "@/lib/shared/timeline-folder";
import { eventIn } from "@/lib/shared/timeline-place-load";
import { MARKET_NAME } from "@/lib/aave-v3/asset-catalog";
import { aaveV3EventHeading, aaveV3EventPageDescription } from "@/lib/aave-v3/explorer";
import AaveV3PositionPage from "../../page";

interface Props {
  params: Promise<{ wallet: string; eventId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Restated (not re-exported — see twitter-image.tsx's own header on why Next
// needs the literal declaration in every file that carries it): the route
// renders per request over a `no-store` backend read, same as the parent.
export const dynamic = "force-dynamic";

// NOT reused from the parent (`../../page`'s own `generateMetadata`) — this
// segment names the EVENT, which the parent's metadata knows nothing about.
// `loadAaveV3EventTail` is the same `cache()`-wrapped read the parent page
// and its own opengraph-image already call, so finding the event here costs
// no second backend round trip within one request.
async function readEvent({ params, searchParams }: Props) {
  const { wallet: raw, eventId } = await params;
  const wallet = raw.toLowerCase();
  const sp = await searchParams;
  const rawMarket = Array.isArray(sp.market) ? sp.market[0] : sp.market;
  const market = asV3Market(rawMarket ?? null);
  const decoded = decodeEventId(eventId);
  // The same test the page below decides on, so both reach the same
  // `cache()` entry and the request still makes ONE timeline read. A grouped
  // answer names only the ungrouped events, so an event inside a folder falls
  // back to the generic metadata rather than being read out of a member list
  // this segment would have to fetch to see.
  const grouped = servedFoldersFromParam(sp.folders);
  // A fixture page reads nothing live, for its title either.
  const file = aaveV3PageFixturePath(
    Array.isArray(sp.fixture) ? sp.fixture[0] : sp.fixture,
    process.env,
    process.cwd(),
  );
  const found = file
    ? eventIn((await readAaveV3PageFixture(file, wallet, market))?.events, decoded)
    : (await loadAaveV3EventTail(wallet, market, grouped, decoded)).event;
  const event = found?.event ?? null;
  return { wallet, market, decoded, found, event };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { wallet, market, decoded, found, event } = await readEvent(props);
  // The rows of the event's transaction: a liquidation's fee transfer names
  // itself from them, as the card's h1 does.
  const siblings = event ? found?.events.filter((e) => e.txHash === event.txHash && isAaveV3Event(e)) : undefined;
  return eventMetadata({
    session: "aave-v3",
    subject: wallet,
    market: MARKET_NAME[market],
    canonicalPath: `/ethereum/aave-v3/${wallet}/event/${encodeURIComponent(event?.id ?? decoded)}`,
    event: event
      ? {
          actionLabel: aaveV3EventHeading(event, "ethereum", siblings as Parameters<typeof aaveV3EventHeading>[2]),
          timestamp: event.timestamp,
        }
      : null,
    description: event ? aaveV3EventPageDescription(MARKET_NAME[market] ?? "Core", wallet, event.timestamp) : undefined,
  });
}

// THIN: renders the exact same parent position page, same params — the
// nested `event/[eventId]` segment sits inside the same `[wallet]` layout, so
// every provider still wraps it, and `AaveV3PositionDetail` (this page's
// client half) never learns a new prop. It finds out it is on an event route
// from `useParams().eventId` itself, inside `ChainTruthTimeline` — see that
// component's pinned-mode branch. `params`/`searchParams` here carry an extra
// `eventId` key the parent's own `Props` type doesn't declare; passing the
// same promise through is still structurally valid (the parent only reads
// `wallet` and `market` off it).
export default async function AaveV3EventPage({ params, searchParams }: Props) {
  // A swap is one event under its first leg's id. Its second leg's page is that one.
  const { wallet, decoded, event } = await readEvent({ params, searchParams });
  if (event && event.id !== decoded) {
    const query = new URLSearchParams(
      Object.entries(await searchParams).flatMap(([k, v]) => [v ?? []].flat().map((x) => [k, x])),
    ).toString();
    redirect(`/ethereum/aave-v3/${wallet}/event/${encodeURIComponent(event.id)}${query ? `?${query}` : ""}`);
  }
  return AaveV3PositionPage({ params, searchParams });
}
