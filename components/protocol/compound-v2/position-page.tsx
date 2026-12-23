"use client";

// A Compound V2 account on the shared position page
// (components/shared/position-page/position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import { useMemo, type ReactNode } from "react";
import type { useCompoundV2Flows } from "@/hooks/useCompoundV2Flows";
import type { CompoundV2Event } from "@/lib/compound-v2/event-prose";
import { isCompoundV2Event } from "@/lib/shared/types/event-shape";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import {
  PositionEventPage,
  PositionPage,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { CTokenLedgerContext } from "@/components/shared/ctoken-event-ledger";
import { CompoundV2EventCard } from "@/components/protocol/compound-v2/compound-v2-event-card";
import { CompoundV2FlowsNote, compoundV2FlowsContent } from "@/components/protocol/compound-v2/compound-v2-flows-note";
import { compoundV2Explorer } from "@/lib/compound-v2/explorer";
import { COMPOUND_V2_FOLDER_REGISTER, COMPOUND_V2_LIQUIDATION_RUNS } from "@/lib/compound-v2/timeline-runs";

// check:prov reads this.
const PROV_EXEMPT =
  "a page's parts: its figures render inside the overview, the pane and the event cards, which hold the receipts scopes";

export interface CompoundV2PositionPageProps
  extends Pick<PositionTimeline, "tl" | "closed" | "segments" | "readFolderMembers" | "emptyLabel"> {
  wallet: string;
  heading: ReactNode;
  /** The overview, or the position's slot while its read is out. */
  overview: ReactNode;
  /** What the account's state means for its holder now. */
  accountNotice: ReactNode;
  /** The page is one event's: its card alone. */
  onEventPage: boolean;
  /** Each transaction's events, by its hash: a seize leg names the debt of
   *  the liquidation it belongs to. */
  siblings: ReadonlyMap<string, CompoundV2Event[]>;
  /** The position is read: its flows are replayed. */
  read: boolean;
  flows: ReturnType<typeof useCompoundV2Flows>;
  levels: FlowsLevelsAsk;
}

export function CompoundV2PositionPage({
  wallet,
  heading,
  overview,
  accountNotice,
  onEventPage,
  siblings,
  read,
  flows,
  levels,
  ...served
}: CompoundV2PositionPageProps) {
  const timeline: PositionTimeline = {
    ...served,
    liveWindow: { off: "Rate-change cooldown applies to Liquity V2 only.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    // The queued export (rails-ops decision 0029) has no row cap: the card
    // offers the CSV whenever the total is known.
    csvExportCeiling: null,
    // `CompoundV2EventCard`'s persist prefix: a landed card opens on its first
    // mount.
    persistKeyPrefix: "compound-v2",
    eventPage: (slot) => compoundV2Explorer.eventPage({ ...slot, wallet }),
    // The spec groups the flat answer; the register draws the folders the
    // index served. One is in force on a given load.
    runs: COMPOUND_V2_LIQUIDATION_RUNS,
    folderRegister: COMPOUND_V2_FOLDER_REGISTER,
    renderCard: (event, meta) =>
      isCompoundV2Event(event) ? (
        <CompoundV2EventCard
          event={event}
          eventNumber={meta.eventNumber}
          isLast={meta.isLast}
          siblings={siblings.get(event.txHash) ?? [event]}
        />
      ) : null,
  };
  // What each card's ledger and Figures read: the account after each event.
  const ledger = useMemo(
    () => ({ states: flows.states, brand: "Compound", pricesAt: flows.prices }),
    [flows.states, flows.prices],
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
                  <CompoundV2FlowsNote facts={flows.facts} />
                </div>
              ),
              learnMore: compoundV2FlowsContent(),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={around}
      timeline={timeline}
    />
  );
}
