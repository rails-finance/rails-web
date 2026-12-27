"use client";

// A Frankencoin position on the shared position page
// (components/shared/position-page/lending-position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import type { ReactNode } from "react";
import type { useFrankencoinFlows } from "@/hooks/useFrankencoinFlows";
import {
  FlowsText,
  type LendingPageServed,
  LendingPositionPage,
} from "@/components/shared/position-page/lending-position-page";
import { FrankencoinEventCard } from "@/components/protocol/frankencoin/frankencoin-event-card";
import {
  FrankencoinFlowsNote,
  frankencoinFlowsContent,
} from "@/components/protocol/frankencoin/frankencoin-flows-note";
import { useFrankencoinReadAfter } from "@/components/protocol/frankencoin/read-after";
import type { FrankencoinPositionView } from "@/components/protocol/frankencoin/frankencoin-position-card";
import type { FrankencoinChainResponse } from "@/lib/api/fetch-frankencoin-position";
import { frankencoinExplorer } from "@/lib/frankencoin/explorer";
import { FrankencoinPageFactsProvider, type FrankencoinPageFacts } from "@/lib/frankencoin/page-facts";
import { FRANKENCOIN_AUCTION_RUNS } from "@/lib/frankencoin/timeline-runs";
import { DRAINED_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";
import { isFrankencoinEvent } from "@/lib/shared/types/event-shape";

export interface FrankencoinPositionPageProps extends LendingPageServed {
  position: string;
  /** The position as the page reads it now. */
  view: FrankencoinPositionView;
  chain: FrankencoinChainResponse | null;
  /** The position is a clone, by the live read or the timeline. */
  clone: boolean;
  /** What bears on the position's risk now: a challenge, a pause, the expiry. */
  positionNotice: ReactNode;
  /** What an event's card needs from the rest of the history. */
  facts: FrankencoinPageFacts;
  flows: ReturnType<typeof useFrankencoinFlows>;
}

export function FrankencoinPositionPage({
  position,
  view,
  chain,
  clone,
  facts,
  flows,
  ...page
}: FrankencoinPositionPageProps) {
  const focus = flows.read !== "failed" ? flows.focus : null;
  const after = useFrankencoinReadAfter(flows.timeline?.sideUnits, facts.held, facts.opening);
  const around = (list: ReactNode) => <FrankencoinPageFactsProvider value={facts}>{list}</FrankencoinPageFactsProvider>;
  return (
    <LendingPositionPage
      {...page}
      focus={focus}
      flows={{
        ...flows,
        after,
        explanation: (
          <FlowsText>
            <FrankencoinFlowsNote facts={flows.facts} collSymbol={view.collateralSymbol} clone={clone} chain={chain} />
          </FlowsText>
        ),
        learnMore: frankencoinFlowsContent(view.hub),
        againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
      }}
      around={around}
      closed={view.status !== "open"}
      csvExportCeiling={DRAINED_ROW_CEILING}
      persistKeyPrefix="frankencoin"
      eventPage={(slot) =>
        frankencoinExplorer.eventPage({
          ...slot,
          position,
          collateralSymbol: view.collateralSymbol,
          owner: view.owner,
        })
      }
      runs={FRANKENCOIN_AUCTION_RUNS}
      renderCard={(event, meta) =>
        isFrankencoinEvent(event) ? (
          <FrankencoinEventCard event={event} eventNumber={meta.eventNumber} isLast={meta.isLast} />
        ) : null
      }
    />
  );
}
