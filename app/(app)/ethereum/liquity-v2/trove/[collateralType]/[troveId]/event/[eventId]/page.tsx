import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eventMetadata, decodeEventId } from "@/lib/shared/page-metadata";
import { loadTroveHistory } from "@/lib/liquity/trove-page-data";
import { eventPagePlace, troveChangedHands, troveHolder } from "@/lib/liquity/event-page";
import { troveHolderAt } from "@/lib/liquity/trove-holder";
import { LiquityEventMapLoad } from "@/components/protocol/liquity/liquity-event-map-load";
import { EVENT_MAPS_ON } from "@/lib/shared/position-maps";
import { liquityV2Explorer } from "@/lib/liquity/explorer";
import type { OraclePricesData } from "@/types/api/oracle";
import { FocusSourceGate } from "@/components/shared/aim-gate";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import EventView from "./event-view";
import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";

interface Props {
  params: Promise<{ collateralType: string; troveId: string; eventId: string }>;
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
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { collateralType, troveId, eventId } = await params;
  const decoded = decodeEventId(eventId);
  const history = await loadTroveHistory(collateralType, troveId);
  const event = history.events?.find((e) => e.id === decoded) ?? null;
  const place = eventPagePlace(history.events ?? [], decoded, history.hasMore ? history.totalEvents : null);
  const currentPrice = history.prices?.[collateralType.toLowerCase() as keyof OraclePricesData];
  const contract =
    place.event && history.trove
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

// The event page (rails-ops TO-DO-ui-jobs 236): this event's card in its page
// mode and the side column beside it. The card's ledgers replay the Trove's
// history, so the read is the history; the page draws one event of it.
export default async function LiquityV2EventPage({ params }: Props) {
  const { collateralType, troveId, eventId } = await params;
  const history = await loadTroveHistory(collateralType, troveId);
  if (history.missing) notFound();
  // Under the event, its transaction's rail map (ui-jobs 947), for the
  // Trove's holder at the event; read after the page, under Suspense, and
  // neither drawn nor read while event maps are off (EVENT_MAPS_ON).
  const decoded = decodeEventId(eventId);
  const event = history.events?.find((e) => e.id === decoded) ?? null;
  const events = history.events ?? [];
  const holder = event
    ? troveHolderAt(events, event, troveHolder(history.trove, troveChangedHands(events)).address)
    : null;
  const map =
    EVENT_MAPS_ON && event && holder ? (
      <Suspense fallback={null}>
        <LiquityEventMapLoad address={holder} tx={event.txHash} branch={collateralType.toLowerCase()} />
      </Suspense>
    ) : null;
  // Focus (ui-jobs 557): under the Trove's gate, as the Trove page stands.
  return (
    <FocusSourceGate source={history.trove} chain={MAINNET_CHAIN_ID} what="This position">
      <EventView
        key={`${collateralType}:${troveId}:${eventId}`}
        collateralType={collateralType}
        troveId={troveId}
        eventId={decoded}
        trove={history.trove}
        events={history.events}
        totalEvents={history.hasMore ? history.totalEvents : null}
        prices={history.prices}
        map={map}
      />
    </FocusSourceGate>
  );
}
