import type { Metadata } from "next";
import { eventMetadata, decodeEventId } from "@/lib/shared/page-metadata";
import { servedFoldersFromParam } from "@/lib/shared/timeline-folder";
import { liquityForkEventHeading, liquityForkEventPageDescription } from "@/lib/liquity-fork/explorer";
import { readForkTroveFixture } from "@/lib/liquity-fork/trove-page-fixture";
import { loadEbisuTroveTail } from "@/lib/ebisu/trove-page-data";
import EbisuTrovePage from "../../page";
import { resolveBranch } from "@/lib/ebisu/asset-catalog";

interface Props {
  params: Promise<{ collateralType: string; troveId: string; eventId: string }>;
  /** The parent trove page reads `?folders=` off this to choose which
   *  timeline read its tail makes, so this segment carries it through. */
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Restated (not re-exported — see twitter-image.tsx's own header on why Next
// needs the literal declaration in every file that carries it): the parent
// route renders per request, so this segment does too.
export const dynamic = "force-dynamic";

// NOT reused from the parent (`../../page`'s own `generateMetadata`) — this
// segment names the EVENT, which the parent's metadata knows nothing about.
// `loadEbisuTroveTail` is the same `cache()`-wrapped read the parent page and
// its own opengraph-image already call, so finding the event here costs no
// second backend round trip within one request.
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { collateralType, troveId, eventId } = await params;
  const decoded = decodeEventId(eventId);
  // The same test the page decides on, so both reach one `cache()` entry. A
  // grouped answer names only the ungrouped events, so an event inside a
  // folder falls back to the generic metadata.
  const query = await searchParams;
  const grouped = servedFoldersFromParam(query.folders);
  // A fixture page reads nothing live, for its title either.
  const fixture = await readForkTroveFixture("ebisu", query.fixture, collateralType, troveId);
  const tail = fixture ? fixture.tail : await loadEbisuTroveTail(collateralType, troveId, grouped);
  const event = tail?.events?.find((e) => e.id === decoded) ?? null;
  return eventMetadata({
    session: "ebisu",
    subject: troveId,
    // Matches the page's own `generateMetadata` exactly — the branch symbol
    // alone, not paired with the debt symbol.
    market: resolveBranch(collateralType)?.symbol ?? collateralType,
    canonicalPath: `/ethereum/ebisu/${collateralType}/${troveId}/event/${encodeURIComponent(decoded)}`,
    event: event ? { actionLabel: liquityForkEventHeading(event, "ebisu"), timestamp: event.timestamp } : null,
    description: event
      ? liquityForkEventPageDescription({
          deployment: "ebisu",
          collateralType,
          troveId,
          owner: tail?.trove?.owner ?? null,
          lastOwner: tail?.trove?.lastOwner ?? null,
          ownerEns: tail?.trove?.ownerEns ?? null,
          changedHands: tail?.trove?.changedHands,
          timestamp: event.timestamp,
        })
      : undefined,
  });
}

// The event page (rails-ops TO-DO-ui-jobs 236): the parent trove page's server
// half, same params; its client half (`EbisuTroveDetail`) reads `eventId`
// from the route and draws the sub-nav and the event's card in page mode with
// the shared column (`ChainTruthTimeline`'s `eventPage`).
export default async function EbisuEventPage({ params, searchParams }: Props) {
  return EbisuTrovePage({ params, searchParams });
}
