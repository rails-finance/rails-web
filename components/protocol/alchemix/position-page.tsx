"use client";

// An Alchemist position on the shared position page
// (components/shared/position-page/position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import type { ReactNode } from "react";
import {
  PositionEventPage,
  PositionPage,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { AlchemixEventCard } from "@/components/protocol/alchemix/alchemix-event-card";
import { AlchemixFlowsNote } from "@/components/protocol/alchemix/alchemix-flows-note";
import { AlchemixTerms } from "@/components/protocol/alchemix/alchemix-terms";
import { AlchemixV2EventCard, type AlchemixV2Event } from "@/components/protocol/alchemix/v2-event-card";
import type { AlchemistPositionState } from "@/hooks/useAlchemistPosition";
import { formatDate } from "@/lib/date";
import { alchemixExplorer } from "@/lib/alchemix/explorer";
import { ALCHEMIX_FIRST_VIEW as W } from "@/lib/alchemix/first-view-words";
import { ALCHEMIX_LIFETIME_FLOWS } from "@/lib/alchemix/learn-more";
import type { AlchemixDeployment } from "@/lib/alchemix/lines";
import {
  AlchemixLineEventBlocksContext,
  AlchemixLineRatiosContext,
  AlchemixReadingsBeforeContext,
  AlchemixReadingsInOrderContext,
  AlchemixUnderlyingContext,
} from "@/lib/alchemix/readings-before";
import { withRiders } from "@/lib/alchemix/riding-transfers";
import { isAlchemistEvent, isAlchemixV2Event } from "@/lib/shared/types/event-shape";
import type { AlchemixPositionSummary } from "@/types/api/alchemix";

// check:prov reads this.
const PROV_EXEMPT =
  "a page's parts: its figures render inside the overview, the pane and the event cards, which hold the receipts scopes";

export interface AlchemixPositionPageProps {
  deployment: AlchemixDeployment;
  position: AlchemixPositionSummary;
  state: AlchemistPositionState;
  /** The position is empty now. */
  ended: boolean;
  heading: ReactNode;
  overview: ReactNode;
  /** What bears on the position's risk now, and a read that failed. */
  positionNotice: ReactNode;
  /** The page is one event's: its card alone. */
  onEventPage: boolean;
}

export function AlchemixPositionPage({
  deployment,
  position,
  state,
  ended,
  heading,
  overview,
  positionNotice,
  onEventPage,
}: AlchemixPositionPageProps) {
  const { flows, live, mytSymbol, sym, underlyingDecimals, siblingsByTx, ridersByTx, alchemistEvents, coords } = state;
  // An ended position's rows stop at its end while the market's redemptions go
  // on. An open one's run to the last block indexed, so it states nothing.
  const over = ended ? state.endedWindow : null;
  const timeline: PositionTimeline = {
    tl: state.tl,
    boundary: state.boundary,
    closed: ended,
    emptyLabel: "No events recorded for this position",
    liveWindow: { off: "No live row is built for this family's head yet.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    // `AlchemixEventCard`'s persist prefix: a landed card opens on its first
    // mount.
    persistKeyPrefix: "alchemix-v3",
    eventPage: (slot) =>
      alchemixExplorer.eventPage({
        ...slot,
        deployment,
        kind: "alchemist",
        lineName: position.lineDisplayName,
        syntheticSymbol: sym,
        id: position.tokenId,
        owner: position.owner,
        rows: alchemistEvents,
      }),
    notice: over ? (
      <p className="px-1 text-[11px] leading-relaxed text-rb-500" data-alchemix-ended-window="">
        {(over.endedAt != null ? W.endedWindow : W.endedWindowUndated)
          .replace("{date}", over.endedAt != null ? formatDate(over.endedAt) : "")
          .replace("{block}", over.endedAtBlock.toLocaleString("en-US"))}
      </p>
    ) : undefined,
    runs: state.timelineRuns,
    renderCard: (event, meta) => {
      if (isAlchemixV2Event(event))
        return (
          <AlchemixV2EventCard
            event={event as AlchemixV2Event}
            showVersion
            isLast={meta.isLast}
            eventNumber={meta.eventNumber}
          />
        );
      if (!isAlchemistEvent(event)) return null;
      return (
        <AlchemixEventCard
          legs={withRiders([event], ridersByTx)}
          mytSymbol={mytSymbol}
          underlyingDecimals={underlyingDecimals}
          siblings={siblingsByTx.get(event.txHash) ?? [event]}
          isLast={meta.isLast}
          eventNumber={meta.eventNumber}
        />
      );
    },
  };
  const around = (list: ReactNode) => (
    <AlchemixReadingsBeforeContext.Provider value={state.beforeByBlock}>
      <AlchemixReadingsInOrderContext.Provider value={state.readingList}>
        <AlchemixLineEventBlocksContext.Provider value={state.lineBlocks}>
          <AlchemixLineRatiosContext.Provider value={state.lineRatios}>
            <AlchemixUnderlyingContext.Provider value={state.underlyingUnit}>{list}</AlchemixUnderlyingContext.Provider>
          </AlchemixLineRatiosContext.Provider>
        </AlchemixLineEventBlocksContext.Provider>
      </AlchemixReadingsInOrderContext.Provider>
    </AlchemixReadingsBeforeContext.Provider>
  );
  if (onEventPage)
    return <PositionEventPage heading={heading} timeline={timeline} around={around} focus={flows.focus} />;
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={positionNotice}
      focus={flows.focus}
      map={{ off: "The position's map is not drawn on this page yet.", standard: "S280" }}
      activity={{ none: "Each of the market's redemptions is a row of the timeline.", standard: "S87" }}
      flows={{
        read: flows.read,
        timeline: flows.timeline,
        over: flows.over,
        explanation: (
          <div className="space-y-2 text-sm text-rb-500">
            {live && !ended && (
              <AlchemixTerms live={live} mytSymbol={mytSymbol} syntheticSymbol={sym} coords={coords} />
            )}
            <AlchemixFlowsNote
              facts={flows.facts}
              underlyingSymbol={state.flowUnder?.symbol ?? "the underlying"}
              mytSymbol={mytSymbol}
              syntheticSymbol={sym}
              gas={null}
              v2Joined={state.v2Events.length > 0}
            />
          </div>
        ),
        learnMore: ALCHEMIX_LIFETIME_FLOWS,
        againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
      }}
      around={around}
      timeline={timeline}
    />
  );
}
