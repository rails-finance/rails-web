"use client";

// A Dolomite account on the shared position page
// (components/shared/position-page/lending-position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import { useReplayReadAfter } from "@/components/shared/replay-read-after";
import { useMemo, type ReactNode } from "react";
import type { useDolomiteFlows } from "@/hooks/useDolomiteFlows";
import { CTokenLedgerContext, type CTokenLedgerData } from "@/components/shared/ctoken-event-ledger";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import {
  FlowsText,
  type LendingPageServed,
  LendingPositionPage,
} from "@/components/shared/position-page/lending-position-page";
import { DolomiteEventCard } from "@/components/protocol/dolomite/dolomite-event-card";
import { DolomiteFlowsNote, dolomiteFlowsContent } from "@/components/protocol/dolomite/dolomite-flows-note";
import { dolomiteExplorer } from "@/lib/dolomite/explorer";
import { DOLOMITE_LIQUIDATION_RUNS } from "@/lib/dolomite/timeline-runs";
import { DRAINED_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";
import { isDolomiteEvent, type BaseActivityEvent, type DolomiteContext } from "@/lib/shared/types/event-shape";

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

export interface DolomitePositionPageProps extends LendingPageServed {
  owner: string;
  accountNumber: string;
  /** What the account's state means for its holder now. */
  positionNotice: ReactNode;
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
  siblings,
  read,
  flows,
  levels,
  ...page
}: DolomitePositionPageProps) {
  // What each card's ledger and Figures read: the account after each event.
  const ledger = useMemo<CTokenLedgerData>(
    () => ({ states: flows.states, brand: "Dolomite", words: LEDGER_WORDS, unread: flows.unread }),
    [flows.states, flows.unread],
  );
  const after = useReplayReadAfter(flows.states, flows.focus);
  const around = (list: ReactNode) => (
    <CTokenLedgerContext.Provider value={ledger}>{list}</CTokenLedgerContext.Provider>
  );
  return (
    <LendingPositionPage
      {...page}
      focus={flows.focus}
      flows={
        read
          ? {
              ...flows,
              after,
              levels,
              explanation: (
                <FlowsText>
                  <DolomiteFlowsNote facts={flows.facts} />
                </FlowsText>
              ),
              learnMore: dolomiteFlowsContent(),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={around}
      csvExportCeiling={DRAINED_ROW_CEILING}
      persistKeyPrefix="dolomite"
      eventPage={(slot) => dolomiteExplorer.eventPage({ ...slot, owner, accountNumber })}
      runs={DOLOMITE_LIQUIDATION_RUNS}
      renderCard={(event, meta) =>
        isDolomiteEvent(event) ? (
          <DolomiteEventCard
            event={event}
            eventNumber={meta.eventNumber}
            isLast={meta.isLast}
            siblings={siblings.get(event.txHash) ?? [event]}
            accountNumber={accountNumber}
          />
        ) : null
      }
    />
  );
}
