"use client";

// An Ethereum Moonwell account on the shared position page
// (components/shared/position-page/lending-position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address. Base's page
// keeps its card (app/(app)/base/moonwell/[wallet]/moonwell-base-view.tsx).

import { useReplayReadAfter } from "@/components/shared/replay-read-after";
import { useMemo, type ReactNode } from "react";
import type { useMoonwellFlows } from "@/hooks/useMoonwellFlows";
import { isMoonwellEvent } from "@/lib/shared/types/event-shape";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import {
  FlowsText,
  type LendingPageServed,
  LendingPositionPage,
} from "@/components/shared/position-page/lending-position-page";
import { CTokenLedgerContext } from "@/components/shared/ctoken-event-ledger";
import { MoonwellEventCard } from "@/components/protocol/moonwell/moonwell-event-card";
import { MoonwellFlowsNote, moonwellFlowsContent } from "@/components/protocol/moonwell/moonwell-flows-note";
import { moonwellExplorer } from "@/lib/moonwell/explorer";
import { MOONWELL_ACTIVITY_RUNS } from "@/lib/moonwell/timeline-runs";
import { INDEX_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";

export interface MoonwellPositionPageProps extends LendingPageServed {
  wallet: string;
  /** What the account's state means for its holder now. */
  positionNotice: ReactNode;
  /** The position is read: its flows are replayed. */
  read: boolean;
  flows: ReturnType<typeof useMoonwellFlows>;
  levels: FlowsLevelsAsk;
}

export function MoonwellPositionPage({ wallet, read, flows, levels, ...page }: MoonwellPositionPageProps) {
  // What each card's ledger and Figures read: the account after each event.
  const ledger = useMemo(() => ({ states: flows.states, brand: "Moonwell", receipt: "mToken" }), [flows.states]);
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
                  <MoonwellFlowsNote facts={flows.facts} />
                </FlowsText>
              ),
              learnMore: moonwellFlowsContent(),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={around}
      csvExportCeiling={INDEX_ROW_CEILING}
      persistKeyPrefix="moonwell"
      eventPage={(slot) => moonwellExplorer.eventPage({ ...slot, wallet, deployment: "ethereum" })}
      runs={MOONWELL_ACTIVITY_RUNS}
      renderCard={(event, meta) =>
        isMoonwellEvent(event) ? (
          <MoonwellEventCard event={event} eventNumber={meta.eventNumber} isLast={meta.isLast} />
        ) : null
      }
    />
  );
}
