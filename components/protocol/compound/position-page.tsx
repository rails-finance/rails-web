"use client";

// A Compound V3 account in one Comet on the shared position page
// (components/shared/position-page/position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address. Ethereum's
// page alone: Base and Arbitrum draw compound-wallet-page.tsx.

import type { ReactNode } from "react";
import type { useCompoundFlows } from "@/hooks/useCompoundFlows";
import type { CompoundEvent } from "@/lib/compound/event-prose";
import { isCompoundEvent } from "@/lib/shared/types/event-shape";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import {
  PositionEventPage,
  PositionPage,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { CompoundEventCard } from "@/components/protocol/compound/compound-event-card";
import { CompoundFlowsNote, compoundFlowsContent } from "@/components/protocol/compound/compound-flows-note";
import { CompoundFlowReplayContext } from "@/components/protocol/compound/compound-ledger";
import type { CometMarket } from "@/lib/compound/asset-catalog";
import { compoundExplorer } from "@/lib/compound/explorer";
import { previousPastFolders } from "@/lib/compound/row-facts";
import { COMPOUND_FOLDER_REGISTER, COMPOUND_LIQUIDATION_RUNS } from "@/lib/compound/timeline-runs";
import type { ServedFolder } from "@/lib/shared/timeline-folder";

// check:prov reads this.
const PROV_EXEMPT =
  "a page's parts: its figures render inside the overview, the pane and the event cards, which hold the receipts scopes";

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

export interface CompoundV3PositionPageProps
  extends Pick<PositionTimeline, "tl" | "closed" | "notice" | "segments" | "readFolderMembers" | "emptyLabel"> {
  wallet: string;
  market: CometMarket;
  heading: ReactNode;
  /** The overview, or the position's slot while its read is out. */
  overview: ReactNode;
  /** What the account's state means for its holder now. */
  accountNotice: ReactNode;
  /** The page is one event's: its card alone. */
  onEventPage: boolean;
  neighbours: CompoundNeighbours;
  /** The position is read: its flows are replayed. */
  read: boolean;
  flows: ReturnType<typeof useCompoundFlows>;
  levels: FlowsLevelsAsk;
}

export function CompoundV3PositionPage({
  wallet,
  market,
  heading,
  overview,
  accountNotice,
  onEventPage,
  neighbours,
  read,
  flows,
  levels,
  ...served
}: CompoundV3PositionPageProps) {
  const timeline: PositionTimeline = {
    ...served,
    liveWindow: { off: "Rate-change cooldown applies to Liquity V2 only.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    // The queued export (rails-ops decision 0029) has no row cap: the card
    // offers the CSV whenever the total is known.
    csvExportCeiling: null,
    // `CompoundEventCard`'s persist prefix: a landed card opens on its first
    // mount.
    persistKeyPrefix: "compound",
    eventPage: (slot) => compoundExplorer.eventPage({ ...slot, wallet, deployment: "ethereum" }),
    // The spec groups the flat answer; the register draws the folders the
    // index served. One is in force on a given load.
    runs: COMPOUND_LIQUIDATION_RUNS,
    folderRegister: COMPOUND_FOLDER_REGISTER,
    renderCard: (event, meta) =>
      isCompoundEvent(event) ? (
        <CompoundEventCard
          event={event}
          eventNumber={meta.eventNumber}
          isLast={meta.isLast}
          siblings={neighbours.siblings.get(event.txHash) ?? [event]}
          previous={previousPastFolders(event, neighbours.previous.get(event.id), neighbours.folders)}
          previousTx={previousPastFolders(event, neighbours.previousTx.get(event.txHash), neighbours.folders)}
        />
      ) : null,
  };
  const around = (list: ReactNode) => (
    <CompoundFlowReplayContext.Provider value={flows.replay}>{list}</CompoundFlowReplayContext.Provider>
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
                  <CompoundFlowsNote
                    facts={flows.facts}
                    baseSymbol={market.baseSymbol}
                    ethQuoted={market.quoteUnit === "ETH"}
                  />
                </div>
              ),
              learnMore: compoundFlowsContent(),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={around}
      timeline={timeline}
    />
  );
}
