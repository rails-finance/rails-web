"use client";

// An f(x) position on the shared position page
// (components/shared/position-page/position-page.tsx; rails-ops
// architecture/position-page.md): its parts, from what the page has read; and
// one event of it at the event's address.

import type { ReactNode } from "react";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import {
  PositionEventPage,
  PositionPage,
  type PositionFlows,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { FxEventCard } from "@/components/protocol/fx/fx-event-card";
import { FxFlowsNote, fxFlowsContent } from "@/components/protocol/fx/fx-flows-note";
import type { FxPositionView } from "@/components/protocol/fx/fx-position-card";
import type { FxFlowsNoteFacts } from "@/hooks/useFxFlows";
import { FX_POOLS, type FxPoolKey } from "@/lib/fx/asset-catalog";
import { fxExplorer } from "@/lib/fx/explorer";
import { FxSocializedReadsContext, type FxSocializedReads } from "@/lib/fx/socialized-reads";
import { FX_TICK_REBALANCE_RUNS } from "@/lib/fx/timeline-runs";
import { isFxEvent } from "@/lib/shared/types/event-shape";

export interface FxPositionPageProps extends Pick<PositionTimeline, "tl" | "closed" | "emptyLabel"> {
  pool: FxPoolKey;
  positionId: string;
  /** Null until the position is read. */
  view: FxPositionView | null;
  heading: ReactNode;
  overview: ReactNode;
  /** The page is one event's: its card alone. */
  onEventPage: boolean;
  /** The position at each block the pool moved it in. */
  socialized: FxSocializedReads;
  /** Each event's previous one with a read position, by id. */
  previousById: ReadonlyMap<string, Extract<Parameters<typeof FxEventCard>[0]["previousEvent"], object>>;
  /** How many rebalances, and how many of the position's transactions, share
   *  a block. */
  rebalancesAt: ReadonlyMap<number, number>;
  operatesAt: ReadonlyMap<number, number>;
  facts: FxFlowsNoteFacts | null;
  flows: Pick<PositionFlows, "read" | "timeline" | "over">;
  focus: FlowFocusValue;
}

export function FxPositionPage({
  pool,
  positionId,
  view,
  heading,
  overview,
  onEventPage,
  socialized,
  previousById,
  rebalancesAt,
  operatesAt,
  facts,
  flows,
  focus,
  ...served
}: FxPositionPageProps) {
  const timeline: PositionTimeline = {
    ...served,
    liveWindow: { off: "No live row is built for this family's head yet.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    csvExportCeiling: null,
    // `FxEventCard`'s persist prefix: a landed card opens on its first mount.
    persistKeyPrefix: "fx",
    eventPage: (slot) => fxExplorer.eventPage({ ...slot, pool, positionId, owner: view?.owner ?? null }),
    runs: FX_TICK_REBALANCE_RUNS,
    renderCard: (event, meta) => {
      if (!isFxEvent(event)) return null;
      const kind = event.context.data.eventType;
      const peers = kind === "tickRebalance" ? rebalancesAt : kind === "operate" ? operatesAt : null;
      return (
        <FxEventCard
          event={event}
          eventNumber={meta.eventNumber}
          isLast={meta.isLast}
          previousEvent={previousById.get(event.id)}
          blockPeers={peers?.get(event.blockNumber)}
        />
      );
    },
  };
  const around = (list: ReactNode) => (
    <FxSocializedReadsContext.Provider value={socialized}>{list}</FxSocializedReadsContext.Provider>
  );
  if (onEventPage) return <PositionEventPage heading={heading} timeline={timeline} around={around} focus={focus} />;
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={null}
      focus={focus}
      map={{ off: "The position's map is not drawn yet.", standard: "S280" }}
      activity={{
        none: "The pool's rebalances and redemptions of the position are rows on its timeline.",
        standard: "S87",
      }}
      flows={
        view
          ? {
              ...flows,
              explanation: (
                <div className="space-y-2 text-sm text-rb-500">
                  <FxFlowsNote
                    facts={facts}
                    pool={pool}
                    collSymbol={view.normalizedSymbol}
                    tokenSymbol={FX_POOLS[pool].tokenSymbol}
                  />
                </div>
              ),
              learnMore: fxFlowsContent(),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={around}
      timeline={timeline}
    />
  );
}
