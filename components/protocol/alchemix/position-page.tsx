"use client";

// An Alchemist position on the shared position page
// (components/shared/position-page/lending-position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import { useMemo, type ReactNode } from "react";
import { type LendingPageServed, LendingPositionPage } from "@/components/shared/position-page/lending-position-page";
import { AlchemixEventCard } from "@/components/protocol/alchemix/alchemix-event-card";
import { AlchemixFlowsNote } from "@/components/protocol/alchemix/alchemix-flows-note";
import { blockTxs, useAlchemixReadAfter } from "@/components/protocol/alchemix/read-after";
import { AlchemixTerms } from "@/components/protocol/alchemix/alchemix-terms";
import { AlchemixV2EventCard, type AlchemixV2Event } from "@/components/protocol/alchemix/v2-event-card";
import type { AlchemistPositionState } from "@/hooks/useAlchemistPosition";
import { formatDate } from "@/lib/date";
import { alchemixExplorer } from "@/lib/alchemix/explorer";
import { ALCHEMIX_FIRST_VIEW as W } from "@/lib/alchemix/first-view-words";
import { alchemixLifetimeFlows } from "@/lib/alchemix/learn-more";
import type { AlchemixDeployment } from "@/lib/alchemix/lines";
import {
  AlchemixLineEventBlocksContext,
  AlchemixLineRatiosContext,
  AlchemixReadingsBeforeContext,
  AlchemixReadingsInOrderContext,
  AlchemixUnderlyingContext,
} from "@/lib/alchemix/readings-before";
import { tellAlchemistEvent } from "@/lib/alchemix/export-events";
import { withRiders } from "@/lib/alchemix/riding-transfers";
import { isAlchemistEvent, isAlchemixV2Event } from "@/lib/shared/types/event-shape";
import type { AlchemixPositionSummary } from "@/types/api/alchemix";

// check:prov reads this.
const PROV_EXEMPT =
  "a page's parts: its figures render inside the overview, the pane and the event cards, which hold the receipts scopes";

export interface AlchemixPositionPageProps extends Pick<LendingPageServed, "heading" | "overview"> {
  deployment: AlchemixDeployment;
  position: AlchemixPositionSummary;
  state: AlchemistPositionState;
  levels: FlowsLevelsAsk;
  /** The position is empty now. */
  ended: boolean;
  /** What bears on the position's risk now, and a read that failed. */
  positionNotice: ReactNode;
  /** The position's name, for an event's copy. */
  identityText: () => string;
}

export function AlchemixPositionPage({
  deployment,
  position,
  state,
  levels,
  ended,
  identityText,
  ...page
}: AlchemixPositionPageProps) {
  const { flows, live, mytSymbol, sym, underlyingDecimals, siblingsByTx, ridersByTx, alchemistEvents, coords } = state;
  // An ended position's rows stop at its end while the market's redemptions go
  // on. An open one's run to the last block indexed, so it states nothing.
  const over = ended ? state.endedWindow : null;
  const before = state.beforeByBlock;
  const unit = flows.timeline?.unit;
  const decimals = state.flowUnder?.decimals ?? 0;
  const after = useAlchemixReadAfter(
    useMemo(
      () => (unit ? { unit, decimals, before, txsAt: blockTxs(alchemistEvents), mytSymbol, coords } : null),
      [unit, decimals, before, alchemistEvents, mytSymbol, coords],
    ),
  );
  const around = (list: ReactNode) => (
    <AlchemixReadingsBeforeContext.Provider value={state.beforeByBlock}>
      <AlchemixReadingsInOrderContext.Provider value={state.readingList}>
        <AlchemixLineEventBlocksContext.Provider value={state.lineBlocks}>
          <AlchemixLineRatiosContext.Provider value={state.lineRatios}>
            <AlchemixUnderlyingContext.Provider value={state.underlyingUnit}>{list}</AlchemixUnderlyingContext.Provider>
          </AlchemixLineRatiosContext.Provider>
        </AlchemixLineEventBlocksContext.Provider>
      </AlchemixReadingsInOrderContext.Provider>
    </AlchemixReadingsBeforeContext.Provider>
  );
  return (
    <LendingPositionPage
      {...page}
      copies={{ tell: tellAlchemistEvent(state), position: identityText }}
      focus={flows.focus}
      flows={{
        read: flows.read,
        timeline: flows.timeline,
        over: flows.over,
        after,
        levels,
        explanation: (
          <AlchemixFlowsNote
            facts={flows.facts}
            now={state.flowsNow}
            underlyingSymbol={state.flowUnder?.symbol ?? "the underlying"}
            mytSymbol={mytSymbol}
            syntheticSymbol={sym}
            gas={null}
            v2Joined={state.v2Events.length > 0}
          >
            {live && !ended && (
              <AlchemixTerms live={live} mytSymbol={mytSymbol} syntheticSymbol={sym} coords={coords} />
            )}
          </AlchemixFlowsNote>
        ),
        inText: "all",
        liveOut: state.livePending && position.status !== "closed",
        learnMore: alchemixLifetimeFlows(coords.chainId, coords.lineKey),
        againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
      }}
      around={around}
      tl={state.tl}
      boundary={state.boundary}
      closed={ended}
      emptyLabel="No events recorded for this position"
      // `AlchemixEventCard`'s persist prefix: a landed card opens on its first
      // mount.
      persistKeyPrefix="alchemix-v3"
      eventPage={(slot) =>
        alchemixExplorer.eventPage({
          ...slot,
          deployment,
          kind: "alchemist",
          lineName: position.lineDisplayName,
          syntheticSymbol: sym,
          id: position.tokenId,
          owner: position.owner,
          rows: alchemistEvents,
        })
      }
      notice={
        over ? (
          <p className="px-1 text-[11px] leading-relaxed text-rb-500" data-alchemix-ended-window="">
            {(over.endedAt != null ? W.endedWindow : W.endedWindowUndated)
              .replace("{date}", over.endedAt != null ? formatDate(over.endedAt) : "")
              .replace("{block}", over.endedAtBlock.toLocaleString("en-US"))}
          </p>
        ) : undefined
      }
      runs={state.timelineRuns}
      renderCard={(event, meta) => {
        if (isAlchemixV2Event(event))
          return (
            <AlchemixV2EventCard
              event={event as AlchemixV2Event}
              showVersion
              isLast={meta.isLast}
              eventNumber={meta.eventNumber}
            />
          );
        if (!isAlchemistEvent(event)) return null;
        return (
          <AlchemixEventCard
            legs={withRiders([event], ridersByTx)}
            mytSymbol={mytSymbol}
            underlyingDecimals={underlyingDecimals}
            siblings={siblingsByTx.get(event.txHash) ?? [event]}
            isLast={meta.isLast}
            eventNumber={meta.eventNumber}
          />
        );
      }}
    />
  );
}
