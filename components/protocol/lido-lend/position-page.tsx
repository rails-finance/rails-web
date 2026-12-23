"use client";

// A Lido Lend position on the shared position page
// (components/shared/position-page/position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import type { ReactNode } from "react";
import type { useLidoLendFlows } from "@/hooks/useLidoLendFlows";
import {
  PositionEventPage,
  PositionPage,
  type PositionFlows,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { LidoLendEventCard, type LidoLendEvent } from "@/components/protocol/lido-lend/lido-lend-event-card";
import { LidoLendFlowsNote, lidoLendFlowsContent } from "@/components/protocol/lido-lend/lido-lend-flows-note";
import { lidoLendExplorer } from "@/lib/lido-lend/explorer";
import { isLidoLendEvent } from "@/lib/shared/types/event-shape";

// check:prov reads this.
const PROV_EXEMPT =
  "a page's parts: its figures render inside the overview, the notice, the pane and the event cards, which hold the receipts scopes";

export interface LidoLendPositionPageProps extends Pick<PositionTimeline, "tl"> {
  marketId: string;
  account: string;
  heading: ReactNode;
  /** Null where the index holds no row of the position. */
  overview: ReactNode;
  /** What puts the position at risk now, and what backs no borrowing yet. */
  positionNotice: ReactNode;
  /** The page is one event's: its card alone. */
  onEventPage: boolean;
  open: boolean;
  flows: ReturnType<typeof useLidoLendFlows>;
  againstHolding: PositionFlows["againstHolding"];
}

export function LidoLendPositionPage({
  marketId,
  account,
  heading,
  overview,
  positionNotice,
  onEventPage,
  open,
  flows,
  againstHolding,
  tl,
}: LidoLendPositionPageProps) {
  const timeline: PositionTimeline = {
    tl,
    closed: !open,
    liveWindow: { off: "No live row is built for this family's head yet.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    // `LidoLendEventCard`'s persist prefix: a landed card opens on its first
    // mount.
    persistKeyPrefix: "lido-lend",
    emptyLabel: "No Lido Lend event names this position.",
    eventPage: (slot) => lidoLendExplorer.eventPage({ ...slot, marketId, account }),
    renderCard: (event, meta) =>
      isLidoLendEvent(event) ? (
        <LidoLendEventCard event={event as LidoLendEvent} eventNumber={meta.eventNumber} isLast={meta.isLast} />
      ) : null,
  };
  if (onEventPage) return <PositionEventPage heading={heading} timeline={timeline} around={null} focus={flows.focus} />;
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={positionNotice}
      focus={flows.focus}
      map={{ off: "The account's map is not drawn on this page yet.", standard: "S280" }}
      activity={{ none: "Redemptions are a Liquity V2 mechanism.", standard: "S87" }}
      flows={
        overview
          ? {
              read: flows.read,
              timeline: flows.timeline,
              over: flows.over,
              explanation: (
                <div className="space-y-2 text-sm text-rb-500">
                  <LidoLendFlowsNote facts={flows.facts} />
                </div>
              ),
              learnMore: lidoLendFlowsContent(),
              againstHolding,
            }
          : undefined
      }
      around={null}
      timeline={timeline}
    />
  );
}
