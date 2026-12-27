import type { Metadata } from "next";
import { eventMetadata, decodeEventId } from "@/lib/shared/page-metadata";
import { loadTroveHistory } from "@/lib/liquity/trove-page-data";
import { troveFixturePath } from "@/lib/liquity/trove-page-fixture";
import { eventPagePlace } from "@/lib/liquity/event-page";
import { liquityV2Explorer } from "@/lib/liquity/explorer";
import type { OraclePricesData } from "@/types/api/oracle";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import TrovePage from "../../page";

interface Props {
  params: Promise<{ collateralType: string; troveId: string; eventId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Restated (not re-exported — see twitter-image.tsx's own header on why Next
// needs the literal declaration in every file that carries it): the parent
// route renders per request, so this segment does too.
export const dynamic = "force-dynamic";

// NOT reused from the parent (`../../page`'s own `generateMetadata`) — this
// segment names the EVENT, which the parent's metadata knows nothing about.
// `loadTroveHistory` is the same `cache()`-wrapped read the page body makes,
// so finding the event here costs no second backend round trip within one
// request. The adapter gives the title's last words (the heading's,
// `eventHeadingWords`) and the description (`page_words.description`).
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { collateralType, troveId, eventId } = await params;
  const decoded = decodeEventId(eventId);
  // A fixture page reads nothing live, for its title either.
  const { fixture } = await searchParams;
  const file = troveFixturePath(Array.isArray(fixture) ? fixture[0] : fixture, process.env, process.cwd());
  const history = file ? null : await loadTroveHistory(collateralType, troveId);
  const event = history?.events?.find((e) => e.id === decoded) ?? null;
  const place = eventPagePlace(history?.events ?? [], decoded, history?.hasMore ? history.totalEvents : null);
  const currentPrice = history?.prices?.[collateralType.toLowerCase() as keyof OraclePricesData];
  const contract =
    place.event && history?.trove
      ? liquityV2Explorer.eventPage({
          collateralType,
          troveId,
          trove: history.trove,
          place: { ...place, event: place.event },
          currentPrice,
        })
      : null;
  return eventMetadata({
    session: "liquity-v2",
    subject: troveId,
    market: LIQUITY_V2_BRANCHES[collateralType.toLowerCase()]?.symbol ?? collateralType,
    canonicalPath: `/ethereum/liquity-v2/trove/${collateralType}/${troveId}/event/${encodeURIComponent(decoded)}`,
    event: event ? { actionLabel: contract?.heading ?? event.actionLabel, timestamp: event.timestamp } : null,
    description: contract?.description,
  });
}

// The Trove page, which reads `eventId` from its params and opens on the event
// (lib/shared/event-landing.ts).
export default function LiquityV2EventPage({ params, searchParams }: Props) {
  return TrovePage({ params, searchParams });
}
