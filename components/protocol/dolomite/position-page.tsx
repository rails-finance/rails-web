"use client";

// A Dolomite account on the shared position page
// (components/shared/position-page/position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import { useMemo, type ReactNode } from "react";
import type { useDolomiteFlows } from "@/hooks/useDolomiteFlows";
import { CTokenLedgerContext, type CTokenLedgerData } from "@/components/shared/ctoken-event-ledger";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import {
  PositionEventPage,
  PositionPage,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { DolomiteEventCard } from "@/components/protocol/dolomite/dolomite-event-card";
import { DolomiteFlowsNote, dolomiteFlowsContent } from "@/components/protocol/dolomite/dolomite-flows-note";
import { dolomiteExplorer } from "@/lib/dolomite/explorer";
import { DOLOMITE_LIQUIDATION_RUNS } from "@/lib/dolomite/timeline-runs";
import { DRAINED_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";
import { isDolomiteEvent, type BaseActivityEvent, type DolomiteContext } from "@/lib/shared/types/event-shape";

// check:prov reads this.
const PROV_EXEMPT =
  "a page's parts: its figures render inside the overview, the pane and the event cards, which hold the receipts scopes";

/** How the account cells' receipts name a market's balance. */
const LEDGER_WORDS: CTokenLedgerData["words"] = {
  held: {
    collateral: "balance above zero (the par × the market's supply index)",
    debt: "balance below zero (the par × the market's borrow index)",
  },
  token: {
    collateral: "balance (the par × the market's supply index at the block)",
    debt: "debt (the par below zero × the market's borrow index at the block)",
  },
};

export interface DolomitePositionPageProps extends Pick<PositionTimeline, "tl" | "closed" | "emptyLabel"> {
  owner: string;
  accountNumber: string;
  heading: ReactNode;
  /** The overview, or the position's slot while its read is out. */
  overview: ReactNode;
  /** What the account's state means for its holder now. */
  accountNotice: ReactNode;
  /** The page is one event's: its card alone. */
  onEventPage: boolean;
  /** Each transaction's events, by its hash: a liquidation's debt leg names
   *  the collateral its sibling took. */
  siblings: ReadonlyMap<string, (BaseActivityEvent & { context: { protocol: "dolomite"; data: DolomiteContext } })[]>;
  /** The position is read: its flows are replayed. */
  read: boolean;
  flows: ReturnType<typeof useDolomiteFlows>;
  levels: FlowsLevelsAsk;
}

export function DolomitePositionPage({
  owner,
  accountNumber,
  heading,
  overview,
  accountNotice,
  onEventPage,
  siblings,
  read,
  flows,
  levels,
  ...served
}: DolomitePositionPageProps) {
  const timeline: PositionTimeline = {
    ...served,
    liveWindow: { off: "No live row is built for this family's head yet.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    csvExportCeiling: DRAINED_ROW_CEILING,
    // `DolomiteEventCard`'s persist prefix: a landed card opens on its first
    // mount.
    persistKeyPrefix: "dolomite",
    eventPage: (slot) => dolomiteExplorer.eventPage({ ...slot, owner, accountNumber }),
    runs: DOLOMITE_LIQUIDATION_RUNS,
    renderCard: (event, meta) =>
      isDolomiteEvent(event) ? (
        <DolomiteEventCard
          event={event}
          eventNumber={meta.eventNumber}
          isLast={meta.isLast}
          siblings={siblings.get(event.txHash) ?? [event]}
          accountNumber={accountNumber}
        />
      ) : null,
  };
  // What each card's ledger and Figures read: the account after each event.
  const ledger = useMemo<CTokenLedgerData>(
    () => ({ states: flows.states, brand: "Dolomite", words: LEDGER_WORDS }),
    [flows.states],
  );
  const around = (list: ReactNode) => (
    <CTokenLedgerContext.Provider value={ledger}>{list}</CTokenLedgerContext.Provider>
  );
  if (onEventPage)
    return <PositionEventPage heading={heading} timeline={timeline} around={around} focus={flows.focus} />;
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={accountNotice}
      focus={flows.focus}
      map={{ off: "The account's map is not drawn on this page yet.", standard: "S280" }}
      activity={{ none: "Redemptions are a Liquity V2 mechanism.", standard: "S87" }}
      flows={
        read
          ? {
              read: flows.read,
              timeline: flows.timeline,
              over: flows.over,
              levels,
              explanation: (
                <div className="space-y-2 text-sm text-rb-500">
                  <DolomiteFlowsNote facts={flows.facts} />
                </div>
              ),
              learnMore: dolomiteFlowsContent(),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={around}
      timeline={timeline}
    />
  );
}
