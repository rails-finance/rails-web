"use client";

// An Aave V4 position on Ethereum on the shared position page
// (components/shared/position-page/position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address. Base's
// position page is aave-v4-base-spoke-view.tsx.

import { useCallback, type ReactNode } from "react";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import {
  PositionEventPage,
  PositionPage,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { AaveV4EventCard } from "@/components/protocol/aave-v4/aave-v4-event-card";
import { AaveV4FlowsNote } from "@/components/protocol/aave-v4/aave-v4-flows-note";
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

// check:prov reads this.
const PROV_EXEMPT =
  "a page's parts: its figures render inside the overview, the pane and the event cards, which hold the receipts scopes";

/** The Explanation's "?": how a spoke works, then what the flows add up. */
function pageHelp(spokeName: string, liquidated: boolean, flows: LearnMoreContent): LearnMoreContent {
  const spoke = aaveV4PositionModal(spokeName, liquidated);
  return {
    ...spoke,
    detailGroups: [...(spoke.detailGroups ?? []), { heading: "Lifetime flows", details: flows.details ?? [] }],
    links: [...(spoke.links ?? []), ...(flows.links ?? []).filter((l) => !spoke.links?.some((x) => x.url === l.url))],
  };
}

export interface AaveV4PositionPageProps extends Pick<PositionTimeline, "emptyLabel"> {
  wallet: string;
  spokeName: string;
  heading: ReactNode;
  overview: ReactNode;
  positionNotice: ReactNode;
  /** The page is one event's: its card alone. */
  onEventPage: boolean;
  /** What the page has read (`useAaveV4SpokePosition`). */
  position: ReturnType<typeof useAaveV4SpokePosition>;
  flows: ReturnType<typeof useAaveV4SpokeFlows>;
  levels: FlowsLevelsAsk;
  focus: FlowFocusValue;
}

export function AaveV4PositionPage({
  wallet,
  spokeName,
  heading,
  overview,
  positionNotice,
  onEventPage,
  position: p,
  flows,
  levels,
  focus,
  emptyLabel,
}: AaveV4PositionPageProps) {
  const { spokeDisplayEvents, activeCard, activeGroup, olderCount, tl } = p;
  // A swap is one row of the timeline and two moves of the position.
  const over = useCallback(
    (only: ReadonlySet<string>) =>
      aaveV4FlowMarks(expandAaveV4Swaps(spokeDisplayEvents.filter((e) => only.has(e.id))), wallet, spokeName),
    [spokeDisplayEvents, wallet, spokeName],
  );
  const timeline: PositionTimeline = {
    tl,
    emptyLabel,
    // No live dot where nothing says the position is open.
    closed: activeCard?.isClosed || activeCard?.openUnknown,
    liveWindow: { off: "Rate-change cooldown applies to Liquity V2 only.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    // `AaveV4EventCard`'s persist prefix: a landed card opens on its first
    // mount.
    persistKeyPrefix: "aave-v4",
    eventPage: (slot) => aaveV4Explorer.eventPage({ ...slot, spokeName, wallet, deployment: "ethereum" }),
    runs: AAVE_V4_TIMELINE_RUNS,
    renderCard: (event, meta) =>
      isAaveV4Event(event) ? (
        <AaveV4EventCard
          event={event}
          isLast={meta.isLast}
          txGroup={p.txGroups.get(event.id)}
          siblings={p.txSiblings.get(event.txHash ?? "")}
          previousRate={p.previousRates.get(event.id)}
          // A window may start mid-life.
          debtLifeInterest={olderCount === 0 ? p.debtLifeInterest.get(event.id) : undefined}
          previousEvent={p.previousEvents.get(event.id)}
          repaid={p.repaidAssets.get(event.id)}
          eventNumber={meta.eventNumber}
        />
      ) : null,
  };
  if (onEventPage) return <PositionEventPage heading={heading} timeline={timeline} around={null} focus={focus} />;
  const { totals, figures, liqNet } = flows;
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={positionNotice}
      focus={focus}
      map={{ off: "The position's map is not drawn on this page yet.", standard: "S280" }}
      activity={{ none: "Redemptions are a Liquity V2 mechanism.", standard: "S87" }}
      flows={
        activeCard && activeGroup
          ? {
              read: flows.read,
              timeline: flows.timeline,
              over,
              series: { path: "/api/aave-v4/flows/series", params: { wallet, spoke: spokeName } },
              levels,
              explanation: (
                <div className="text-sm text-rb-500">
                  <AaveV4FlowsNote
                    totals={totals}
                    figures={figures}
                    liqNet={liqNet}
                    gasEth={activeGroup.result.totalGasCostEth}
                    // A closed position's overview states its peaks.
                    peaks={activeCard.isClosed || activeCard.openUnknown ? null : peaksBullet(activeCard, true)}
                  />
                </div>
              ),
              learnMore: pageHelp(
                spokeName,
                activeCard.wasLiquidated,
                aaveV4EconomicsContent({
                  supplyInterest: (totals.supplyInterestUsd ?? 0) > 0.01,
                  liquidations: totals.liquidatedCollUsd > 0.01 || totals.liquidatedDebtUsd > 0.01,
                  bars: flows.timeline != null,
                  priceChart: flows.timeline != null,
                }),
              ),
              againstHolding: flows.holding ?? undefined,
            }
          : { none: "This wallet has no position on this spoke.", standard: "S70" }
      }
      around={null}
      timeline={timeline}
    />
  );
}
