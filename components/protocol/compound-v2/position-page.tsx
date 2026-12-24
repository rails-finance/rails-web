"use client";

// A Compound V2 account on the shared position page
// (components/shared/position-page/lending-position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import { useMemo, type ReactNode } from "react";
import type { useCompoundV2Flows } from "@/hooks/useCompoundV2Flows";
import type { CompoundV2Event } from "@/lib/compound-v2/event-prose";
import { isCompoundV2Event } from "@/lib/shared/types/event-shape";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import {
  FlowsText,
  type LendingPageServed,
  LendingPositionPage,
} from "@/components/shared/position-page/lending-position-page";
import { CTokenLedgerContext } from "@/components/shared/ctoken-event-ledger";
import { CompoundV2EventCard } from "@/components/protocol/compound-v2/compound-v2-event-card";
import { compoundV2RowWords } from "@/components/protocol/compound-v2/compound-v2-event-header";
import { CompoundV2FlowsNote, compoundV2FlowsContent } from "@/components/protocol/compound-v2/compound-v2-flows-note";
import { compoundV2Explorer } from "@/lib/compound-v2/explorer";
import { COMPOUND_V2_FOLDER_REGISTER, COMPOUND_V2_LIQUIDATION_RUNS } from "@/lib/compound-v2/timeline-runs";

export interface CompoundV2PositionPageProps extends LendingPageServed {
  wallet: string;
  /** What the account's state means for its holder now. */
  positionNotice: ReactNode;
  /** Each transaction's events, by its hash: a seize leg names the debt of
   *  the liquidation it belongs to. */
  siblings: ReadonlyMap<string, CompoundV2Event[]>;
  /** The position is read: its flows are replayed. */
  read: boolean;
  flows: ReturnType<typeof useCompoundV2Flows>;
  /** The page opened on the account's days, and reads its history after. */
  byDays: boolean;
  levels: FlowsLevelsAsk;
}

export function CompoundV2PositionPage({
  wallet,
  siblings,
  read,
  flows,
  byDays,
  levels,
  ...page
}: CompoundV2PositionPageProps) {
  // What each card's ledger and Figures read: the account after each event.
  const ledger = useMemo(
    () => ({ states: flows.states, brand: "Compound", pricesAt: flows.prices }),
    [flows.states, flows.prices],
  );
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
              timeline: flows.timeline ?? flows.days,
              levels,
              // The Explanation's facts are the history's.
              standing: byDays
                ? { read: !flows.asked ? "idle" : flows.read === "withheld" ? "failed" : flows.read, ask: flows.ask }
                : undefined,
              explanation: (
                <FlowsText>
                  <CompoundV2FlowsNote facts={flows.facts} />
                </FlowsText>
              ),
              learnMore: compoundV2FlowsContent(),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={around}
      csvExportCeiling={null}
      persistKeyPrefix="compound-v2"
      eventPage={(slot) => compoundV2Explorer.eventPage({ ...slot, wallet })}
      rowWords={compoundV2RowWords}
      runs={COMPOUND_V2_LIQUIDATION_RUNS}
      folderRegister={COMPOUND_V2_FOLDER_REGISTER}
      renderCard={(event, meta) =>
        isCompoundV2Event(event) ? (
          <CompoundV2EventCard
            event={event}
            eventNumber={meta.eventNumber}
            isLast={meta.isLast}
            siblings={siblings.get(event.txHash) ?? [event]}
          />
        ) : null
      }
    />
  );
}
