"use client";

// An Ethereum Moonwell account on the shared position page
// (components/shared/position-page/position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address. Base's page
// keeps its card (app/(app)/base/moonwell/[wallet]/moonwell-base-view.tsx).

import { useMemo, type ReactNode } from "react";
import type { useMoonwellFlows } from "@/hooks/useMoonwellFlows";
import { isMoonwellEvent } from "@/lib/shared/types/event-shape";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import {
  PositionEventPage,
  PositionPage,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { CTokenLedgerContext } from "@/components/shared/ctoken-event-ledger";
import { MoonwellEventCard } from "@/components/protocol/moonwell/moonwell-event-card";
import { MoonwellFlowsNote, moonwellFlowsContent } from "@/components/protocol/moonwell/moonwell-flows-note";
import { moonwellExplorer } from "@/lib/moonwell/explorer";
import { MOONWELL_ACTIVITY_RUNS } from "@/lib/moonwell/timeline-runs";
import { INDEX_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";

// check:prov reads this.
const PROV_EXEMPT =
  "a page's parts: its figures render inside the overview, the pane and the event cards, which hold the receipts scopes";

export interface MoonwellPositionPageProps extends Pick<PositionTimeline, "tl" | "closed" | "emptyLabel"> {
  wallet: string;
  heading: ReactNode;
  /** The overview, or the position's slot while its read is out. */
  overview: ReactNode;
  /** What the account's state means for its holder now. */
  accountNotice: ReactNode;
  /** The page is one event's: its card alone. */
  onEventPage: boolean;
  /** The position is read: its flows are replayed. */
  read: boolean;
  flows: ReturnType<typeof useMoonwellFlows>;
  levels: FlowsLevelsAsk;
}

export function MoonwellPositionPage({
  wallet,
  heading,
  overview,
  accountNotice,
  onEventPage,
  read,
  flows,
  levels,
  ...served
}: MoonwellPositionPageProps) {
  const timeline: PositionTimeline = {
    ...served,
    liveWindow: { off: "Rate-change cooldown applies to Liquity V2 only.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    csvExportCeiling: INDEX_ROW_CEILING,
    // `MoonwellEventCard`'s persist prefix: a landed card opens on its first
    // mount.
    persistKeyPrefix: "moonwell",
    eventPage: (slot) => moonwellExplorer.eventPage({ ...slot, wallet, deployment: "ethereum" }),
    runs: MOONWELL_ACTIVITY_RUNS,
    renderCard: (event, meta) =>
      isMoonwellEvent(event) ? (
        <MoonwellEventCard event={event} eventNumber={meta.eventNumber} isLast={meta.isLast} />
      ) : null,
  };
  // What each card's ledger and Figures read: the account after each event.
  const ledger = useMemo(() => ({ states: flows.states, brand: "Moonwell", receipt: "mToken" }), [flows.states]);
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
                  <MoonwellFlowsNote facts={flows.facts} />
                </div>
              ),
              learnMore: moonwellFlowsContent(),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={around}
      timeline={timeline}
    />
  );
}
