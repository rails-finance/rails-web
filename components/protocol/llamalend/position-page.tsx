"use client";

// A LlamaLend position on the shared position page
// (components/shared/position-page/lending-position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import type { ReactNode } from "react";
import type { useLlamalendFlows } from "@/hooks/useLlamalendFlows";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import { type LendingPageServed, LendingPositionPage } from "@/components/shared/position-page/lending-position-page";
import { LlamalendEventCard } from "@/components/protocol/llamalend/llamalend-event-card";
import { LlamalendFlowsNote, llamalendFlowsContent } from "@/components/protocol/llamalend/llamalend-flows-note";
import { useLlamalendReadAfter } from "@/components/protocol/llamalend/read-after";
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

/** What an event's card reads of the events around it. */
export interface LlamalendNeighbours {
  previousStated: ReturnType<typeof llamalendPreviousStatedMap>;
  next: ReturnType<typeof llamalendNextRowMap>;
  /** Which row opens or closes each loan; null where the history is not whole. */
  loanMarks: ReturnType<typeof llamalendLoanMarks> | null;
}

export interface LlamalendPositionPageProps extends LendingPageServed {
  controller: string;
  user: string;
  /** The position as the page reads it now; null while its read is out. */
  view: LlamalendPositionView | null;
  chain: LlamalendChainResponse | null;
  /** What puts the loan at risk now, and what its bands have cost it. */
  positionNotice: ReactNode;
  neighbours: LlamalendNeighbours;
  flows: ReturnType<typeof useLlamalendFlows>;
  levels: FlowsLevelsAsk;
}

export function LlamalendPositionPage({
  controller,
  user,
  view,
  chain,
  neighbours,
  flows,
  levels,
  ...page
}: LlamalendPositionPageProps) {
  const after = useLlamalendReadAfter(flows.timeline?.unit, user, page.tl.sortedEvents);
  return (
    <LendingPositionPage
      {...page}
      focus={flows.focus}
      flows={
        view
          ? {
              ...flows,
              levels,
              after,
              explanation: (
                <LlamalendFlowsNote
                  facts={flows.facts}
                  collSymbol={view.collateralSymbol}
                  debtSymbol={view.borrowedSymbol}
                />
              ),
              inText: "all",
              // The flows themselves wait for the live read.
              liveOut: false,
              learnMore: llamalendFlowsContent(view.factory ?? null),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      closed={view ? view.status !== "open" : undefined}
      csvExportCeiling={DRAINED_ROW_CEILING}
      persistKeyPrefix="llamalend"
      eventPage={(slot) =>
        llamalendExplorer.eventPage({
          ...slot,
          controller,
          user,
          marketLabel: view?.marketLabel,
          loanMark: neighbours.loanMarks?.get(slot.event.id) ?? null,
        })
      }
      runs={LLAMALEND_LIQUIDATION_RUNS}
      renderCard={(event, meta) =>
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
        ) : null
      }
    />
  );
}
