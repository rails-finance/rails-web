"use client";

// A Fluid position on the shared position page
// (components/shared/position-page/lending-position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import type { ReactNode } from "react";
import type { useFluidFlows } from "@/hooks/useFluidFlows";
import {
  FlowsText,
  type LendingPageServed,
  LendingPositionPage,
} from "@/components/shared/position-page/lending-position-page";
import { FluidEventCard } from "@/components/protocol/fluid/fluid-event-card";
import { FluidFlowsNote, fluidFlowsContent } from "@/components/protocol/fluid/fluid-flows-note";
import { fluidLegName, fluidPairText, type FluidPositionView } from "@/components/protocol/fluid/fluid-position-card";
import { FluidSheetProvider, type FluidSheetFacts } from "@/components/protocol/fluid/fluid-sheet";
import { useFluidReadAfter } from "@/components/protocol/fluid/read-after";
import type { FluidPositionChainResponse } from "@/lib/api/fetch-fluid-position";
import type { FluidEvent } from "@/lib/fluid/explainer-clauses";
import { fluidExplorer } from "@/lib/fluid/explorer";
import { FLUID_LIQUIDATION_RUNS } from "@/lib/fluid/timeline-runs";
import { INDEX_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";
import { isFluidEvent } from "@/lib/shared/types/event-shape";

// check:prov reads this.
const PROV_EXEMPT =
  "a page's parts: its figures render inside the overview, the pane and the event cards, which hold the receipts scopes";

export interface FluidPositionPageProps extends LendingPageServed {
  nftId: string;
  /** The position as the page reads it now; null while its read is out. */
  view: FluidPositionView | null;
  chain: FluidPositionChainResponse | null;
  /** What puts the position at risk now. */
  positionNotice: ReactNode;
  /** That event stands in another's row on the timeline, so it has no number. */
  unnumbered: boolean;
  /** Each event's transaction, whole. */
  siblingsByTx: ReadonlyMap<string, FluidEvent[]>;
  /** The mint an opening's row carries, by the row's id. */
  mintOf: ReadonlyMap<string, FluidEvent>;
  /** What each event's sheet reads of the events around it. */
  sheet: FluidSheetFacts;
  /** One side or both is shares in a DEX pool. */
  poolShares: boolean;
  flows: ReturnType<typeof useFluidFlows>;
}

export function FluidPositionPage({
  nftId,
  view,
  chain,
  unnumbered,
  siblingsByTx,
  mintOf,
  sheet,
  poolShares,
  flows,
  ...page
}: FluidPositionPageProps) {
  const after = useFluidReadAfter(flows.timeline?.unit, flows.facts?.borrower);
  return (
    <LendingPositionPage
      {...page}
      focus={!poolShares && flows.read !== "failed" ? flows.focus : null}
      flows={
        poolShares
          ? { none: "The position holds or owes DEX pool shares, which Rails has no price for.", standard: "S70" }
          : view
            ? {
                read: flows.read,
                unread: flows.unread,
                noReload: flows.noReload,
                timeline: flows.timeline,
                after,
                over: flows.over,
                explanation: (
                  <FlowsText>
                    <FluidFlowsNote
                      facts={flows.facts}
                      collSymbol={fluidLegName(view, "supply", chain)}
                      debtSymbol={fluidLegName(view, "borrow", chain)}
                    />
                  </FlowsText>
                ),
                learnMore: fluidFlowsContent(),
                againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
              }
            : undefined
      }
      around={(list) => <FluidSheetProvider value={sheet}>{list}</FluidSheetProvider>}
      closed={view ? view.status !== "open" : undefined}
      csvExportCeiling={INDEX_ROW_CEILING}
      // `FluidEventCard`'s persist prefix: a landed card opens on its first
      // mount.
      persistKeyPrefix="fluid"
      eventPage={(slot) =>
        fluidExplorer.eventPage({
          ...slot,
          unnumbered,
          nftId,
          pair: view ? fluidPairText(view, chain) : null,
          vault: view?.vault ?? null,
          owner: view?.owner ?? null,
        })
      }
      runs={FLUID_LIQUIDATION_RUNS}
      renderCard={(event, meta) =>
        isFluidEvent(event) ? (
          <FluidEventCard
            event={event}
            eventNumber={meta.eventNumber}
            isLast={meta.isLast}
            siblings={siblingsByTx.get(event.txHash) ?? [event]}
            openedBy={page.onEventPage ? undefined : mintOf.get(event.id)}
          />
        ) : null
      }
    />
  );
}
