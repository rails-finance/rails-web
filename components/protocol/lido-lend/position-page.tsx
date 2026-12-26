"use client";

// A Lido Lend position on the shared position page
// (components/shared/position-page/lending-position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import type { ReactNode } from "react";
import type { useLidoLendFlows } from "@/hooks/useLidoLendFlows";
import {
  FlowsText,
  type LendingPageServed,
  LendingPositionPage,
} from "@/components/shared/position-page/lending-position-page";
import type { PositionFlows } from "@/components/shared/position-page/position-page";
import { LidoLendEventCard, type LidoLendEvent } from "@/components/protocol/lido-lend/lido-lend-event-card";
import { useLidoLendReadAfter } from "@/components/protocol/lido-lend/read-after";
import type { LidoLendFlowRow } from "@/lib/lido-lend/flows";
import { LidoLendFlowsNote, lidoLendFlowsContent } from "@/components/protocol/lido-lend/lido-lend-flows-note";
import { lidoLendExplorer } from "@/lib/lido-lend/explorer";
import { isLidoLendEvent } from "@/lib/shared/types/event-shape";

export interface LidoLendPositionPageProps extends LendingPageServed {
  marketId: string;
  account: string;
  /** What puts the position at risk now, and what backs no borrowing yet. */
  positionNotice: ReactNode;
  open: boolean;
  flows: ReturnType<typeof useLidoLendFlows>;
  /** The whole history's rows; null while the page holds a part of it. */
  rows: readonly LidoLendFlowRow[] | null;
  againstHolding: PositionFlows["againstHolding"];
}

export function LidoLendPositionPage({
  marketId,
  account,
  open,
  flows,
  rows,
  againstHolding,
  ...page
}: LidoLendPositionPageProps) {
  const after = useLidoLendReadAfter(flows.timeline?.unit, rows);
  return (
    <LendingPositionPage
      {...page}
      focus={flows.focus}
      flows={
        page.overview
          ? {
              ...flows,
              after,
              explanation: (
                <FlowsText>
                  <LidoLendFlowsNote facts={flows.facts} />
                </FlowsText>
              ),
              learnMore: lidoLendFlowsContent(),
              againstHolding,
            }
          : undefined
      }
      closed={!open}
      persistKeyPrefix="lido-lend"
      emptyLabel="No Lido Lend event names this position."
      eventPage={(slot) => lidoLendExplorer.eventPage({ ...slot, marketId, account })}
      renderCard={(event, meta) =>
        isLidoLendEvent(event) ? (
          <LidoLendEventCard event={event as LidoLendEvent} eventNumber={meta.eventNumber} isLast={meta.isLast} />
        ) : null
      }
    />
  );
}
