"use client";

// A Frankencoin position on the shared position page
// (components/shared/position-page/position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import type { ReactNode } from "react";
import type { useFrankencoinFlows } from "@/hooks/useFrankencoinFlows";
import {
  PositionEventPage,
  PositionPage,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { FrankencoinEventCard } from "@/components/protocol/frankencoin/frankencoin-event-card";
import {
  FrankencoinFlowsNote,
  frankencoinFlowsContent,
} from "@/components/protocol/frankencoin/frankencoin-flows-note";
import type { FrankencoinPositionView } from "@/components/protocol/frankencoin/frankencoin-position-card";
import type { FrankencoinChainResponse } from "@/lib/api/fetch-frankencoin-position";
import { frankencoinExplorer } from "@/lib/frankencoin/explorer";
import { FrankencoinPageFactsProvider, type FrankencoinPageFacts } from "@/lib/frankencoin/page-facts";
import { FRANKENCOIN_AUCTION_RUNS } from "@/lib/frankencoin/timeline-runs";
import { DRAINED_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";
import { isFrankencoinEvent } from "@/lib/shared/types/event-shape";

// check:prov reads this.
const PROV_EXEMPT =
  "a page's parts: its figures render inside the overview, the pane and the event cards, which hold the receipts scopes";

export interface FrankencoinPositionPageProps extends Pick<PositionTimeline, "tl" | "emptyLabel"> {
  position: string;
  /** The position as the page reads it now. */
  view: FrankencoinPositionView;
  chain: FrankencoinChainResponse | null;
  /** The position is a clone, by the live read or the timeline. */
  clone: boolean;
  heading: ReactNode;
  overview: ReactNode;
  /** What bears on the position's risk now: a challenge, a pause, the expiry. */
  positionNotice: ReactNode;
  /** The page is one event's: its card alone. */
  onEventPage: boolean;
  /** What an event's card needs from the rest of the history. */
  facts: FrankencoinPageFacts;
  flows: ReturnType<typeof useFrankencoinFlows>;
}

export function FrankencoinPositionPage({
  position,
  view,
  chain,
  clone,
  heading,
  overview,
  positionNotice,
  onEventPage,
  facts,
  flows,
  ...served
}: FrankencoinPositionPageProps) {
  const timeline: PositionTimeline = {
    ...served,
    closed: view.status !== "open",
    liveWindow: { off: "No live row is built for this family's head yet.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    csvExportCeiling: DRAINED_ROW_CEILING,
    // `FrankencoinEventCard`'s persist prefix: a landed card opens on its
    // first mount.
    persistKeyPrefix: "frankencoin",
    eventPage: (slot) =>
      frankencoinExplorer.eventPage({
        ...slot,
        position,
        collateralSymbol: view.collateralSymbol,
        owner: view.owner,
      }),
    runs: FRANKENCOIN_AUCTION_RUNS,
    renderCard: (event, meta) =>
      isFrankencoinEvent(event) ? (
        <FrankencoinEventCard event={event} eventNumber={meta.eventNumber} isLast={meta.isLast} />
      ) : null,
  };
  const focus = flows.read !== "failed" ? flows.focus : null;
  const around = (list: ReactNode) => <FrankencoinPageFactsProvider value={facts}>{list}</FrankencoinPageFactsProvider>;
  if (onEventPage) return <PositionEventPage heading={heading} timeline={timeline} around={around} focus={focus} />;
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={positionNotice}
      focus={focus}
      map={{ off: "The position's map is not drawn on this page yet.", standard: "S280" }}
      activity={{ none: "Redemptions are a Liquity V2 mechanism.", standard: "S87" }}
      flows={{
        read: flows.read,
        timeline: flows.timeline,
        over: flows.over,
        explanation: (
          <div className="space-y-2 text-sm text-rb-500">
            <FrankencoinFlowsNote facts={flows.facts} collSymbol={view.collateralSymbol} clone={clone} chain={chain} />
          </div>
        ),
        learnMore: frankencoinFlowsContent(),
        againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
      }}
      around={around}
      timeline={timeline}
    />
  );
}
