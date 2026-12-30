"use client";

// Liquity V2's Trove on the shared position page
// (components/shared/position-page/position-page.tsx): its parts, from what
// the Trove page has read.

import { useCallback, useMemo, type ReactNode } from "react";
import type { TroveSummary } from "@/types/api/trove";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isCollSurplusClaimEvent, isLiquityEvent } from "@/lib/shared/types/event-shape";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import type { TimelineEventsState } from "@/hooks/useTimelineEvents";
import type { TimelineLoadOlder } from "@/lib/shared/timeline-size";
import type { TimelineBoundary } from "@/lib/shared/timeline-boundary";
import type { AgainstHolding } from "@/lib/shared/against-holding";
import type { BranchShutdownState } from "@/lib/liquity-fork/shutdown";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import type { PaneActivity } from "@/components/shared/event-pane";
import { PositionPage } from "@/components/shared/position-page/position-page";
import { liquityFlowTimeline, unpricedEvents, type LiquityFlowEvent } from "@/lib/shared/liquity-flows";
import { LiquityFlowsNote, troveLives } from "@/lib/shared/liquity-flows-explanation";
import { calculateEconomicsFromEvents } from "@/lib/liquity/economics";
import { liquityRedemptionOutcome } from "@/lib/liquity/economics-explanation";
import { liquityLifetimeFlowsContent } from "@/lib/shared/learn-more-content";
import { withDelegateRateGlyph } from "@/components/protocol/liquity-family/delegate-rate-glyph";
import { CollSurplusClaimCard } from "@/components/protocol/liquity-family/coll-surplus-claim-card";
import { CollSurplusCtx, type CollSurplusState } from "@/components/protocol/liquity-family/coll-surplus-context";
import { useRateCooldownWindow } from "@/components/protocol/liquity-family/rate-cooldown-row";
import { TROVE_READ_AFTER } from "@/components/protocol/liquity/read-after";
import { LiquityEventCard } from "@/components/protocol/liquity/liquity-event-card";
import { LiquityTroveMetaContext, type LiquityTroveMeta } from "@/components/protocol/liquity/event-prose-render";
import { PreviousEventContext } from "@/components/protocol/liquity/delegate-run-sheet";
import { LIQUITY_TIMELINE_RUNS } from "@/lib/liquity/timeline-runs";
import { troveWords } from "@/lib/liquity/event-templates";
import { FIGURE_PARTS } from "@/lib/shared/figure-tabs";

export interface LiquityV2PositionPageProps {
  trove: TroveSummary;
  /** The collateral's price at the page's read. */
  currentPrice: number | undefined;
  /** The price the Trove is weighed at: `currentPrice`, or on a shut-down
   *  branch the one its contracts take. */
  heldPrice: number | undefined;
  /** What the Trove holds and owes now: "known" where it is closed or the live
   *  read answered with a price, "out" while that read is. */
  nowRead: "known" | "out" | "unread";
  /** The branch's shutdown, on an open Trove. */
  shutdown: BranchShutdownState | null;
  surplusClaimed: boolean;
  surplusState: CollSurplusState | null;
  troveMeta: LiquityTroveMeta;
  heading: ReactNode;
  overview: ReactNode;
  /** The branch's Safety Mode, redistribution not yet recorded, or a
   *  liquidation's collateral to claim. */
  branchNotice: ReactNode;
  /** The Trove's map; undefined where maps are held. */
  map: ReactNode | undefined;
  /** The branch's redemptions; undefined where the branch has no series. */
  redemptions: PaneActivity | undefined;
  /** The loaded Liquity events, oldest first. */
  liquityEvents: BaseActivityEvent[];
  tl: TimelineEventsState;
  /** Set where the history was not read: reads it again. */
  retryHistory?: () => void;
  /** A statement over the first card: a map route's filter. */
  timelineNotice?: ReactNode;
  boundary: TimelineBoundary | null;
  loadOlder: TimelineLoadOlder | undefined;
  flowEvents: LiquityFlowEvent[];
  flowTimeline: FlowTimeline | null;
  flowFocus: FlowFocusValue;
  flowsRead: FlowsRead;
  againstHolding: AgainstHolding | null;
  /** The whole history, oldest first, where `tl` holds its newest rows alone
   *  (the home page's example). */
  history?: readonly BaseActivityEvent[];
  /** See `PositionParts.still`. */
  still?: boolean;
  /** The clock the debt owed today accrues to. */
  now: number;
  /** The daily prices were asked for and did not load. */
  dailyFailed: boolean;
}

export function LiquityV2PositionPage({
  trove,
  currentPrice,
  heldPrice,
  nowRead,
  shutdown,
  surplusClaimed,
  surplusState,
  troveMeta,
  heading,
  overview,
  branchNotice,
  map,
  redemptions,
  liquityEvents,
  tl,
  retryHistory,
  timelineNotice,
  boundary,
  loadOlder,
  flowEvents,
  flowTimeline,
  flowFocus,
  flowsRead,
  againstHolding,
  history,
  still = false,
  now,
  dailyFailed,
}: LiquityV2PositionPageProps) {
  const closed = trove.status !== "open";
  const collSymbol = trove.collateralType;
  const debtSymbol = trove.assetType || "BOLD";
  const chrono = history ?? tl.sortedEvents;

  // A card's previous event (interest accrued, time since the last), whatever
  // the filters leave.
  const chronoIndex = useMemo(() => new Map(chrono.map((e, i) => [e.id, i])), [chrono]);
  const previousOf = useCallback(
    (id: string) => {
      const idx = chronoIndex.get(id);
      return idx != null && idx > 0 ? chrono[idx - 1] : undefined;
    },
    [chronoIndex, chrono],
  );

  // The 7-day rate-change cooldown while it runs: none on a closed or zombie
  // Trove or a shut-down branch, where a rate change reverts.
  const cooldownWindow = useRateCooldownWindow({
    events: liquityEvents,
    active: !still && !closed && !trove.isZombie && shutdown == null,
    positionPath: `/ethereum/liquity-v2/trove/${trove.collateralType}/${trove.id}`,
  });

  const economics = calculateEconomicsFromEvents([...chrono]);

  const over = useCallback(
    (only: ReadonlySet<string>) =>
      liquityFlowTimeline(flowEvents, { collSymbol, debtSymbol, surplusClaimed, now, live: null, only }),
    [flowEvents, collSymbol, debtSymbol, surplusClaimed, now],
  );

  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={branchNotice}
      focus={flowFocus}
      still={still}
      map={map}
      figureTabs={FIGURE_PARTS}
      activity={redemptions}
      flows={
        economics
          ? {
              read: flowsRead,
              timeline: flowTimeline,
              over,
              after: TROVE_READ_AFTER,
              explanation: (
                <LiquityFlowsNote
                  timeline={flowTimeline}
                  now={nowRead}
                  debtSymbol={debtSymbol}
                  surplusClaimed={surplusClaimed}
                  unpriced={unpricedEvents(flowEvents)}
                  lives={troveLives(flowEvents)}
                  shutDown={shutdown != null}
                  dailyFailed={dailyFailed}
                  gasEth={economics.gas.totalGasCostEth}
                  surplusUnread={flowEvents.some((e) => e.surplusUnread)}
                />
              ),
              inText: "all",
              liveOut: nowRead === "out",
              outcome: liquityRedemptionOutcome(economics, heldPrice, shutdown != null),
              learnMore: liquityLifetimeFlowsContent({ isBatched: economics._meta.isInBatch }),
              againstHolding: againstHolding ?? undefined,
            }
          : undefined
      }
      around={(timeline) => (
        <CollSurplusCtx.Provider value={surplusState}>
          <LiquityTroveMetaContext.Provider value={troveMeta}>
            <PreviousEventContext.Provider value={previousOf}>{timeline}</PreviousEventContext.Provider>
          </LiquityTroveMetaContext.Provider>
        </CollSurplusCtx.Provider>
      )}
      timeline={{
        // `LiquityEventCard`'s persist prefix: a landed card opens on its
        // first mount.
        persistKeyPrefix: "liquity-v2",
        closed,
        liveWindow: cooldownWindow,
        // The delegate-set rate's person glyph in the Type filter.
        tl: withDelegateRateGlyph(tl),
        boundary,
        loadOlder,
        runs: LIQUITY_TIMELINE_RUNS,
        emptyLabel: troveWords("history_empty"),
        retryHistory,
        notice: timelineNotice,
        renderCard: (event, meta) =>
          isCollSurplusClaimEvent(event) ? (
            <CollSurplusClaimCard
              event={event}
              isLast={meta.isLast}
              eventNumber={meta.eventNumber}
              persistPrefix="liquity-v2"
            />
          ) : isLiquityEvent(event) ? (
            <LiquityEventCard
              event={event}
              isLast={meta.isLast}
              previousEvent={previousOf(event.id)}
              eventNumber={meta.eventNumber}
              currentPrice={currentPrice}
            />
          ) : null,
      }}
    />
  );
}
