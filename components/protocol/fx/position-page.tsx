"use client";

// An f(x) position on the shared position page
// (components/shared/position-page/lending-position-page.tsx; rails-ops
// architecture/position-page.md): its parts, from what the page has read; and
// one event of it at the event's address.

import type { ReactNode } from "react";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import {
  FlowsText,
  type LendingPageServed,
  LendingPositionPage,
} from "@/components/shared/position-page/lending-position-page";
import type { PositionFlows } from "@/components/shared/position-page/position-page";
import { FxEventCard } from "@/components/protocol/fx/fx-event-card";
import { FxFlowsNote, fxFlowsContent } from "@/components/protocol/fx/fx-flows-note";
import { useFxReadAfter } from "@/components/protocol/fx/read-after";
import type { FxPositionView } from "@/components/protocol/fx/fx-position-card";
import type { FxFlowsNoteFacts } from "@/hooks/useFxFlows";
import type { FxBefore } from "@/lib/fx/event-before";
import { FX_POOLS, type FxPoolKey } from "@/lib/fx/asset-catalog";
import { fxExplorer } from "@/lib/fx/explorer";
import { FxSocializedReadsContext, type FxSocializedReads } from "@/lib/fx/socialized-reads";
import { FX_TICK_REBALANCE_RUNS } from "@/lib/fx/timeline-runs";
import { isFxEvent } from "@/lib/shared/types/event-shape";
import type { FxPoolTerms } from "@/lib/sources/chain/fx-terms";

export interface FxPositionPageProps extends LendingPageServed {
  pool: FxPoolKey;
  positionId: string;
  /** Null until the position is read. */
  view: FxPositionView | null;
  /** The position at each block the pool moved it in. */
  socialized: FxSocializedReads;
  /** What the position held at the event before each event, by id. */
  beforeById: ReadonlyMap<string, FxBefore | "reading">;
  /** How many rebalances, and how many of the position's transactions, share
   *  a block. */
  rebalancesAt: ReadonlyMap<number, number>;
  operatesAt: ReadonlyMap<number, number>;
  facts: FxFlowsNoteFacts | null;
  /** The pool's terms, read for an open position. */
  terms: FxPoolTerms | null;
  flows: Pick<PositionFlows, "read" | "timeline" | "over">;
  focus: FlowFocusValue;
}

export function FxPositionPage({
  pool,
  positionId,
  view,
  socialized,
  beforeById,
  rebalancesAt,
  operatesAt,
  facts,
  terms,
  flows,
  focus,
  ...page
}: FxPositionPageProps) {
  const after = useFxReadAfter(flows.timeline?.unit, socialized.reads, page.tl.sortedEvents);
  const around = (list: ReactNode) => (
    <FxSocializedReadsContext.Provider value={socialized}>{list}</FxSocializedReadsContext.Provider>
  );
  return (
    <LendingPositionPage
      {...page}
      positionNotice={null}
      focus={focus}
      flows={
        view
          ? {
              ...flows,
              after,
              explanation: (
                <FlowsText>
                  <FxFlowsNote
                    facts={facts}
                    pool={pool}
                    collSymbol={view.normalizedSymbol}
                    tokenSymbol={FX_POOLS[pool].tokenSymbol}
                  />
                </FlowsText>
              ),
              learnMore: fxFlowsContent(terms),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={around}
      csvExportCeiling={null}
      persistKeyPrefix="fx"
      eventPage={(slot) => fxExplorer.eventPage({ ...slot, pool, positionId, owner: view?.owner ?? null })}
      runs={FX_TICK_REBALANCE_RUNS}
      renderCard={(event, meta) => {
        if (!isFxEvent(event)) return null;
        const kind = event.context.data.eventType;
        const peers = kind === "tickRebalance" ? rebalancesAt : kind === "operate" ? operatesAt : null;
        return (
          <FxEventCard
            event={event}
            eventNumber={meta.eventNumber}
            isLast={meta.isLast}
            before={beforeById.get(event.id)}
            blockPeers={peers?.get(event.blockNumber)}
          />
        );
      }}
    />
  );
}
