"use client";

// A Compound V3 account in one Comet on the shared position page
// (components/shared/position-page/lending-position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address. Ethereum's
// page alone: Base and Arbitrum draw compound-wallet-page.tsx.

import { useCompoundReadAfter } from "@/components/protocol/compound/read-after";
import type { ReactNode } from "react";
import type { useCompoundFlows } from "@/hooks/useCompoundFlows";
import type { CompoundEvent } from "@/lib/compound/event-prose";
import { isCompoundEvent } from "@/lib/shared/types/event-shape";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import {
  FlowsText,
  type LendingPageServed,
  LendingPositionPage,
} from "@/components/shared/position-page/lending-position-page";
import { CompoundEventCard } from "@/components/protocol/compound/compound-event-card";
import { CompoundFlowsNote, compoundFlowsContent } from "@/components/protocol/compound/compound-flows-note";
import { CompoundFlowReplayContext } from "@/components/protocol/compound/compound-ledger";
import type { CometMarket } from "@/lib/compound/asset-catalog";
import { compoundExplorer } from "@/lib/compound/explorer";
import { previousPastFolders } from "@/lib/compound/row-facts";
import { COMPOUND_FOLDER_REGISTER, COMPOUND_LIQUIDATION_RUNS } from "@/lib/compound/timeline-runs";
import type { ServedFolder } from "@/lib/shared/timeline-folder";

/** What an event's card reads of the events around it. */
export interface CompoundNeighbours {
  /** Each transaction's events, by its hash. */
  siblings: ReadonlyMap<string, CompoundEvent[]>;
  /** Each event's previous event in the market, by the event's id. */
  previous: ReadonlyMap<string, CompoundEvent>;
  /** Each transaction's previous event in the market, by its hash. */
  previousTx: ReadonlyMap<string, CompoundEvent>;
  folders: readonly ServedFolder[] | null;
}

export interface CompoundV3PositionPageProps extends LendingPageServed {
  wallet: string;
  market: CometMarket;
  /** What the account's state means for its holder now. */
  positionNotice: ReactNode;
  neighbours: CompoundNeighbours;
  /** The position is read: its flows are replayed. */
  read: boolean;
  flows: ReturnType<typeof useCompoundFlows>;
  levels: FlowsLevelsAsk;
}

export function CompoundV3PositionPage({
  wallet,
  market,
  neighbours,
  read,
  flows,
  levels,
  ...page
}: CompoundV3PositionPageProps) {
  const after = useCompoundReadAfter(flows.replay, flows.read);
  const around = (list: ReactNode) => (
    <CompoundFlowReplayContext.Provider value={flows.replay}>{list}</CompoundFlowReplayContext.Provider>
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
                  <CompoundFlowsNote
                    facts={flows.facts}
                    asksFor={flows.asksFor}
                    baseSymbol={market.baseSymbol}
                    ethQuoted={market.quoteUnit === "ETH"}
                  />
                </FlowsText>
              ),
              learnMore: compoundFlowsContent(),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={around}
      csvExportCeiling={null}
      persistKeyPrefix="compound"
      eventPage={(slot) => compoundExplorer.eventPage({ ...slot, wallet, deployment: "ethereum" })}
      runs={COMPOUND_LIQUIDATION_RUNS}
      folderRegister={COMPOUND_FOLDER_REGISTER}
      renderCard={(event, meta) =>
        isCompoundEvent(event) ? (
          <CompoundEventCard
            event={event}
            eventNumber={meta.eventNumber}
            isLast={meta.isLast}
            siblings={neighbours.siblings.get(event.txHash) ?? [event]}
            previous={previousPastFolders(event, neighbours.previous.get(event.id), neighbours.folders)}
            previousTx={previousPastFolders(event, neighbours.previousTx.get(event.txHash), neighbours.folders)}
          />
        ) : null
      }
    />
  );
}
