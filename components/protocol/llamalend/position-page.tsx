"use client";

// A LlamaLend position on the shared position page
// (components/shared/position-page/position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import type { ReactNode } from "react";
import type { useLlamalendFlows } from "@/hooks/useLlamalendFlows";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import {
  PositionEventPage,
  PositionPage,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { LlamalendEventCard } from "@/components/protocol/llamalend/llamalend-event-card";
import { LlamalendFlowsNote, llamalendFlowsContent } from "@/components/protocol/llamalend/llamalend-flows-note";
import type { LlamalendPositionView } from "@/components/protocol/llamalend/llamalend-position-card";
import type { LlamalendChainResponse } from "@/lib/api/fetch-llamalend-position";
import type {
  llamalendLoanMarks,
  llamalendNextRowMap,
  llamalendPreviousStatedMap,
} from "@/lib/llamalend/event-figures";
import { llamalendExplorer } from "@/lib/llamalend/explorer";
import { LLAMALEND_LIQUIDATION_RUNS } from "@/lib/llamalend/timeline-runs";
import { DRAINED_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";
import { isLlamalendEvent } from "@/lib/shared/types/event-shape";

// check:prov reads this.
const PROV_EXEMPT =
  "a page's parts: its figures render inside the overview, the pane and the event cards, which hold the receipts scopes";

/** What an event's card reads of the events around it. */
export interface LlamalendNeighbours {
  previousStated: ReturnType<typeof llamalendPreviousStatedMap>;
  next: ReturnType<typeof llamalendNextRowMap>;
  /** Which row opens or closes each loan; null where the history is not whole. */
  loanMarks: ReturnType<typeof llamalendLoanMarks> | null;
}

export interface LlamalendPositionPageProps extends Pick<PositionTimeline, "tl" | "emptyLabel"> {
  controller: string;
  user: string;
  /** The position as the page reads it now; null while its read is out. */
  view: LlamalendPositionView | null;
  chain: LlamalendChainResponse | null;
  heading: ReactNode;
  /** The overview, or the position's slot while its read is out. */
  overview: ReactNode;
  /** What puts the loan at risk now, and what its bands have cost it. */
  positionNotice: ReactNode;
  /** The page is one event's: its card alone. */
  onEventPage: boolean;
  neighbours: LlamalendNeighbours;
  flows: ReturnType<typeof useLlamalendFlows>;
  levels: FlowsLevelsAsk;
}

export function LlamalendPositionPage({
  controller,
  user,
  view,
  chain,
  heading,
  overview,
  positionNotice,
  onEventPage,
  neighbours,
  flows,
  levels,
  ...served
}: LlamalendPositionPageProps) {
  const timeline: PositionTimeline = {
    ...served,
    closed: view ? view.status !== "open" : undefined,
    liveWindow: { off: "No live row is built for this family's head yet.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    csvExportCeiling: DRAINED_ROW_CEILING,
    // `LlamalendEventCard`'s persist prefix: a landed card opens on its first
    // mount.
    persistKeyPrefix: "llamalend",
    eventPage: (slot) =>
      llamalendExplorer.eventPage({
        ...slot,
        controller,
        user,
        marketLabel: view?.marketLabel,
        loanMark: neighbours.loanMarks?.get(slot.event.id) ?? null,
      }),
    runs: LLAMALEND_LIQUIDATION_RUNS,
    renderCard: (event, meta) =>
      isLlamalendEvent(event) ? (
        <LlamalendEventCard
          event={event}
          eventNumber={meta.eventNumber}
          isLast={meta.isLast}
          previousStated={neighbours.previousStated.get(event.id) ?? null}
          loanMark={neighbours.loanMarks?.get(event.id) ?? null}
          marketDiscount={chain?.marketLiquidationDiscount ?? null}
          controllerHasApprovals={chain?.controllerHasApprovals ?? null}
          next={neighbours.next.get(event.id) ?? null}
          amm={view?.amm ?? null}
        />
      ) : null,
  };
  if (onEventPage) return <PositionEventPage heading={heading} timeline={timeline} around={null} focus={flows.focus} />;
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={positionNotice}
      focus={flows.focus}
      map={{ off: "The position's map is not drawn on this page yet.", standard: "S280" }}
      activity={{ none: "Redemptions are a Liquity V2 mechanism.", standard: "S87" }}
      flows={
        view
          ? {
              read: flows.read,
              timeline: flows.timeline,
              over: flows.over,
              levels,
              explanation: (
                <div className="space-y-2 text-sm text-rb-500">
                  <LlamalendFlowsNote
                    facts={flows.facts}
                    collSymbol={view.collateralSymbol}
                    debtSymbol={view.borrowedSymbol}
                    factory={view.factory ?? null}
                  />
                </div>
              ),
              learnMore: llamalendFlowsContent(),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={null}
      timeline={timeline}
    />
  );
}
