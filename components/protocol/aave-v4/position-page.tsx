"use client";

// An Aave V4 position on Ethereum on the shared position page
// (components/shared/position-page/lending-position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address. Base's
// position page is aave-v4-base-spoke-view.tsx.

import { AAVE_V4_READ_AFTER } from "@/components/protocol/aave-v4/read-after";
import { useCallback, type ReactNode } from "react";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import { type LendingPageServed, LendingPositionPage } from "@/components/shared/position-page/lending-position-page";
import { AaveV4EventCard } from "@/components/protocol/aave-v4/aave-v4-event-card";
import { AaveV4FlowsText } from "@/components/protocol/aave-v4/aave-v4-flows-text";
import { peaksBullet } from "@/components/protocol/aave-v4/aave-v4-position-lines";
import type { useAaveV4SpokeFlows } from "@/hooks/useAaveV4SpokeFlows";
import type { useAaveV4SpokePosition } from "@/hooks/useAaveV4SpokePosition";
import { aaveV4PositionModal } from "@/lib/aave-v4/event-templates";
import { aaveV4Explorer } from "@/lib/aave-v4/explorer";
import { aaveV4FlowMarks } from "@/lib/aave-v4/flows-timeline";
import { expandAaveV4Swaps } from "@/lib/aave-v4/swaps";
import { AAVE_V4_TIMELINE_RUNS } from "@/lib/aave-v4/timeline-runs";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { aaveV4EconomicsContent } from "@/lib/shared/learn-more-content";
import { isAaveV4Event } from "@/lib/shared/types/event-shape";

/** The Explanation's "?": how a spoke works, then what the flows add up. */
function pageHelp(spokeName: string, liquidated: boolean, flows: LearnMoreContent): LearnMoreContent {
  const spoke = aaveV4PositionModal(spokeName, liquidated);
  return {
    ...spoke,
    detailGroups: [...(spoke.detailGroups ?? []), { heading: "Lifetime flows", details: flows.details ?? [] }],
    links: [...(spoke.links ?? []), ...(flows.links ?? []).filter((l) => !spoke.links?.some((x) => x.url === l.url))],
  };
}

export interface AaveV4PositionPageProps extends Omit<LendingPageServed, "tl"> {
  wallet: string;
  spokeName: string;
  positionNotice: ReactNode;
  /** What the page has read (`useAaveV4SpokePosition`). */
  position: ReturnType<typeof useAaveV4SpokePosition>;
  flows: ReturnType<typeof useAaveV4SpokeFlows>;
  levels: FlowsLevelsAsk;
  focus: FlowFocusValue;
}

export function AaveV4PositionPage({
  wallet,
  spokeName,
  position: p,
  flows,
  levels,
  focus,
  emptyLabel,
  ...page
}: AaveV4PositionPageProps) {
  const { spokeDisplayEvents, activeCard, activeGroup, historyComplete, tl } = p;
  // A swap is one row of the timeline and two moves of the position.
  const over = useCallback(
    (only: ReadonlySet<string>) =>
      aaveV4FlowMarks(expandAaveV4Swaps(spokeDisplayEvents.filter((e) => only.has(e.id))), wallet, spokeName),
    [spokeDisplayEvents, wallet, spokeName],
  );
  const { totals, liqNet } = flows;
  const liveRead = p.chainPosition != null && !p.chainPosition.chainStale;
  return (
    <LendingPositionPage
      {...page}
      focus={focus}
      flows={
        activeCard && activeGroup
          ? {
              read: flows.read,
              timeline: flows.timeline,
              over,
              after: AAVE_V4_READ_AFTER,
              series: { path: "/api/aave-v4/flows/series", params: { wallet, spoke: spokeName } },
              levels,
              explanation: (
                <AaveV4FlowsText
                  timeline={flows.timeline}
                  failed={flows.read === "failed"}
                  liveRead={liveRead && p.oracleRead != null && !p.oracleRead.failed}
                  interest={flows.interest}
                  liqNet={liqNet}
                  gasEth={activeGroup.result.totalGasCostEth}
                  // A closed position's overview states its peaks.
                  peaks={activeCard.isClosed || activeCard.openUnknown ? null : peaksBullet(activeCard, true)}
                />
              ),
              inText: "all",
              liveOut: !p.oracleRead || (!liveRead && p.positionsLeg === "pending"),
              learnMore: pageHelp(
                spokeName,
                activeCard.wasLiquidated,
                aaveV4EconomicsContent({
                  supplyInterest: (totals.supplyInterestUsd ?? 0) > 0.01,
                  interestAtEvents: flows.interest.supply != null || flows.interest.debt != null,
                  liquidations: totals.liquidatedCollUsd > 0.01 || totals.liquidatedDebtUsd > 0.01,
                  bars: flows.timeline != null,
                  priceChart: flows.timeline != null,
                }),
              ),
              againstHolding: flows.holding ?? undefined,
            }
          : { none: "This wallet has no position on this spoke.", standard: "S70" }
      }
      tl={tl}
      countDetail={p.countDetail}
      emptyLabel={emptyLabel}
      // No live dot where nothing says the position is open.
      closed={activeCard?.isClosed || activeCard?.openUnknown}
      persistKeyPrefix="aave-v4"
      eventPage={(slot) => aaveV4Explorer.eventPage({ ...slot, spokeName, wallet, deployment: "ethereum" })}
      runs={AAVE_V4_TIMELINE_RUNS}
      renderCard={(event, meta) =>
        isAaveV4Event(event) ? (
          <AaveV4EventCard
            event={event}
            isLast={meta.isLast}
            txGroup={p.txGroups.get(event.id)}
            siblings={p.txSiblings.get(event.txHash ?? "")}
            previousRate={p.previousRates.get(event.id)}
            // A window may start mid-life.
            debtLifeInterest={historyComplete ? p.debtLifeInterest.get(event.id) : undefined}
            previousEvent={p.previousEvents.get(event.id)}
            repaid={p.repaidAssets.get(event.id)}
            eventNumber={meta.eventNumber}
          />
        ) : null
      }
    />
  );
}
