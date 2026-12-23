import type { Metadata } from "next";
import { eventMetadata, decodeEventId } from "@/lib/shared/page-metadata";
import { loadFluidPositionTail } from "@/lib/fluid/position-page-data";
import { fluidTailPair } from "@/lib/fluid/share-card";
import { fluidPageFixturePath } from "@/lib/fluid/position-page-fixture";
import { pairLabel } from "@/lib/fluid/asset-catalog";
import { fluidEventHeading, fluidEventPageDescription } from "@/lib/fluid/explorer";
import FluidPositionPage from "../../page";

interface Props {
  params: Promise<{ nft: string; eventId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Restated (not re-exported — see twitter-image.tsx's own header on why Next
// needs the literal declaration in every file that carries it): the route
// renders per request over a `no-store` backend read, same as the parent.
export const dynamic = "force-dynamic";

// NOT reused from the parent (`../../page`'s own `generateMetadata`) — this
// segment names the EVENT, which the parent's metadata knows nothing about.
// `loadFluidPositionTail` is the same `cache()`-wrapped read the parent page
// and its own opengraph-image already call, so finding the event here costs
// no second backend round trip within one request.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { nft, eventId } = await params;
  const decoded = decodeEventId(eventId);
  // A fixture page reads nothing live, for its title either.
  const { fixture } = await searchParams;
  const file = fluidPageFixturePath(Array.isArray(fixture) ? fixture[0] : fixture, process.env, process.cwd());
  const tail = file ? null : await loadFluidPositionTail(nft);
  const event = tail?.events?.find((e) => e.id === decoded) ?? null;
  return eventMetadata({
    session: "fluid",
    subject: nft,
    market: tail?.position ? fluidTailPair(tail.position) : undefined,
    canonicalPath: `/ethereum/fluid/${nft}/event/${encodeURIComponent(decoded)}`,
    event: event ? { actionLabel: fluidEventHeading(event), timestamp: event.timestamp } : null,
    description: event
      ? fluidEventPageDescription(
          pairLabel(
            tail?.position?.supplySymbol ?? null,
            tail?.position?.borrowSymbol ?? null,
            tail?.position?.supplyPoolPair,
            tail?.position?.borrowPoolPair,
          ),
          nft,
          event.timestamp,
        )
      : undefined,
  });
}

// THIN: renders the exact same parent position page, same params — the
// nested `event/[eventId]` segment sits inside the same `[nft]` layout, so
// every provider still wraps it. `FluidPositionView` reads `useParams().eventId`
// and draws the sub-nav and the event's card in page mode beside the shared
// column (`ChainTruthTimeline`'s `eventPage`, ui-jobs 236). `params` here carries an extra `eventId`
// key the parent's own `Props` type doesn't declare; passing the same promise
// through is still structurally valid (the parent only reads `nft` off it).
export default async function FluidEventPage({ params, searchParams }: Props) {
  return FluidPositionPage({ params, searchParams });
}
