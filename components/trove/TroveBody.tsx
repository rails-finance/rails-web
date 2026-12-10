"use client";

// The Liquity V2 Trove page's body: the top row, the position card, the
// Lifetime flows panel and the timeline, in the page's order and wrappers. The
// Trove page (app/(app)/ethereum/liquity-v2/trove/…/trove-view.tsx) and the home
// page's live example (components/home/live-example-frame.tsx) both render it,
// so the example draws what the page draws (rails-ops TO-DO-ui-jobs 335). What
// differs is data: the page reads its events, the head and the daily prices in
// the browser; the example's arrive with the home page, and it draws no top
// row, no export shapes and a still timeline toolbar.

import { liquityV2BoldPriceNote, liquityV2PriceNote } from "@/lib/liquity-v2/price-notes";
import { useCallback, useMemo, type ReactNode } from "react";
import type { TroveSummary } from "@/types/api/trove";
import type { TroveStateData } from "@/types/api/troveState";
import type { OraclePricesData } from "@/types/api/oracle";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isCollSurplusClaimEvent, isLiquityEvent } from "@/lib/shared/types/event-shape";
import type { DayObs } from "@/lib/shared/price-series";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import type { TimelineEventsState } from "@/hooks/useTimelineEvents";
import type { TimelineLoadOlder } from "@/lib/shared/timeline-size";
import type { TimelineBoundary } from "@/lib/shared/timeline-boundary";
import type { PositionCardExports } from "@/components/shared/position-card";
import type { LiquityTroveSurplus } from "@/components/protocol/liquity-family/types";
import { troveWords } from "@/lib/liquity/event-templates";
import { debtFacePrice, liquityAgainstHolding, liquityNoBlockNote } from "@/lib/liquity/against-holding";
import type { BoldPriceState } from "@/lib/liquity-v2/use-bold-price";
import { TroveSummaryStack } from "@/components/trove/TroveSummaryStack";
import type { BranchShutdownState } from "@/lib/liquity-fork/shutdown";
import { LifetimeFlowsPanel, type FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { PositionMapStripSlotAt } from "@/components/shared/rail-map/position-map-strip";
import { LifetimeFlowsScrubber } from "@/components/shared/lifetime-flows-scrubber";
import {
  liquityFlowTimeline,
  liquityFocusEvents,
  unpricedEvents,
  type LiquityFlowEvent,
} from "@/lib/shared/liquity-flows";
import {
  FlowFocusContext,
  useFlowFocusRoot,
  useFlowFocusValue,
  type FlowFocusValue,
} from "@/components/shared/flow-focus-context";
import { troveLives } from "@/lib/shared/liquity-flows-explanation";
import { computeLiquityEconomics, liquityAccrualNow } from "@/lib/liquity/economics";
import { LiquityFlowsExplanation } from "@/lib/liquity/economics-explanation";
import { liquityLifetimeFlowsContent } from "@/lib/shared/learn-more-content";
import { CollSurplusClaimCard } from "@/components/protocol/liquity-family/coll-surplus-claim-card";
import { CollSurplusCtx, type CollSurplusState } from "@/components/protocol/liquity-family/coll-surplus-context";
import { LiquityEventCard } from "@/components/protocol/liquity/liquity-event-card";
import { LiquityTroveMetaContext, type LiquityTroveMeta } from "@/components/protocol/liquity/event-prose-render";
import { UserGlyph } from "@/components/shared/rate-pill";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { useRateCooldownWindow } from "@/components/protocol/liquity-family/rate-cooldown-row";
import { LIQUITY_TIMELINE_RUNS } from "@/lib/liquity/timeline-runs";
import { PreviousEventContext } from "@/components/protocol/liquity/delegate-run-sheet";
import { TimelineActivityHeader, CHAIN_TRUTH_DISPLAY_ITEMS } from "@/components/shared/timeline-toolbar";

/** A wei figure in whole tokens, from its raw read where it is one; else
 *  the formatted figure. */
const wadOf = (raw: string | null | undefined, formatted: number): number => {
  const n = raw != null && /^\d+$/.test(raw) ? Number(raw) / 1e18 : Number.NaN;
  return Number.isFinite(n) ? n : formatted;
};

/** The Lifetime flows replay and the day focus the panel and the timeline
 *  share (components/shared/flow-focus-context.tsx). The timeline waits for
 *  the clock (`now`, set on mount) and the daily prices' read. */
export function useTroveFlows({
  flowEvents,
  collSymbol,
  debtSymbol,
  surplusClaimed,
  now,
  daily,
  open,
  price,
  liveState,
  shutdownAt = null,
}: {
  flowEvents: LiquityFlowEvent[];
  collSymbol: string;
  debtSymbol: string;
  surplusClaimed: boolean;
  now: number | null;
  daily: { obs: DayObs[] | null; settled: boolean };
  open: boolean;
  price: number | undefined;
  liveState: TroveStateData | undefined;
  /** Unix seconds the branch shut down (ui-jobs 612): interest and the
   *  liquidation level stop there. */
  shutdownAt?: number | null;
}): { flowTimeline: FlowTimeline | null; flowFocus: FlowFocusValue } {
  const flowTimeline = useMemo(
    () =>
      now == null || !daily.settled
        ? null
        : liquityFlowTimeline(flowEvents, {
            collSymbol,
            debtSymbol,
            surplusClaimed,
            now,
            dailyColl: daily.obs,
            shutdownAt,
            priceView: { collateralType: collSymbol },
            priceNote: liquityV2PriceNote(collSymbol),
            live: open
              ? {
                  price: price ?? null,
                  ...(liveState
                    ? {
                        // The raw reads, not the 2-decimal figures beside them:
                        // the live rows state each amount to six decimals (ui-jobs 743).
                        coll: wadOf(liveState.collateral.entireRaw, liveState.collateral.entire),
                        debt: wadOf(liveState.debt.entireRaw, liveState.debt.entire),
                        redistColl: wadOf(liveState.collateral.redistGainRaw, liveState.collateral.redistGain),
                        redistDebt: wadOf(liveState.debt.redistGainRaw, liveState.debt.redistGain),
                        batchFee: wadOf(
                          liveState.rates.accruedBatchManagementFeeRaw,
                          liveState.rates.accruedBatchManagementFee,
                        ),
                      }
                    : {}),
                }
              : null,
          }),
    [
      flowEvents,
      collSymbol,
      debtSymbol,
      surplusClaimed,
      now,
      open,
      price,
      liveState,
      daily.settled,
      daily.obs,
      shutdownAt,
    ],
  );
  // The panel and the timeline are tied by the day: "Sync to chart",
  // each day's mark, and each card's sum as of its event, read from the same
  // replay.
  const focusEvents = useMemo(
    () => liquityFocusEvents(flowEvents, collSymbol, debtSymbol),
    [flowEvents, collSymbol, debtSymbol],
  );
  const flowFocus = useFlowFocusValue(useFlowFocusRoot(focusEvents), flowTimeline);
  return { flowTimeline, flowFocus };
}

export interface TroveBodyProps {
  trove: TroveSummary;
  liveState?: TroveStateData;
  prices?: OraclePricesData;
  debtInFront: number | null;
  trovesAhead: number | null;
  queueDebtTotal?: number | null;
  /** The dormant Trove is the branch's lastZombieTroveId; null where unread. */
  redeemedFirst?: boolean | null;
  debtInFrontLoading: boolean;
  surplus?: LiquityTroveSurplus | null;
  /** The branch's shutdown (ui-jobs 612); none on the home page. */
  shutdown?: BranchShutdownState | null;
  /** The branch's Safety Mode notice (ui-jobs 747); none on the home page. */
  branchNotice?: ReactNode;
  /** The card ⋮'s export shapes; null draws the ⋮ with the identity rows and
   *  the provenance row only. */
  exports: PositionCardExports | null;
  /** The position card's foot line while the head read is in flight. */
  loadingMessage: string | null;
  /** The price read has ended without a price (TroveSummaryStack). */
  priceFailed?: boolean;
  /** The row above the card (DetailTopRow); none on the home page. */
  topRow?: ReactNode;
  /** The loaded Liquity events, oldest first: the timeline heading's tenure. */
  liquityEvents: BaseActivityEvent[];
  /** The page's useTimelineEvents result. */
  tl: TimelineEventsState;
  /** The history read did not answer: the timeline's empty slot draws this
   *  (the index notice, ui-jobs 461) in place of "no events". */
  historyNotice?: ReactNode;
  /** A statement over the timeline's first card: the Liquity V2 map route
   *  filtering it (ui-jobs 947). */
  timelineNotice?: ReactNode;
  boundary: TimelineBoundary | null;
  /** The read of the events past the cut, for the timeline's cut-page notice. */
  loadOlder?: TimelineLoadOlder;
  /** The events the Lifetime flows Explanation replays, oldest first. */
  economicsEvents: Parameters<typeof computeLiquityEconomics>[0];
  /** The chronological list a card's previous event is read from (interest
   *  accrued, time since the last); the timeline's own sorted events unless
   *  given. */
  chronoEvents?: readonly BaseActivityEvent[];
  flowEvents: LiquityFlowEvent[];
  flowTimeline: FlowTimeline | null;
  flowFocus: FlowFocusValue;
  /** Where the flows read stands: "reading" until the clock and the daily
   *  prices are in hand. */
  flowsRead: FlowsRead;
  /** The clock the Explanation's debt owed today accrues to. */
  now: number;
  /** The daily prices were read. */
  daily: boolean;
  surplusState: CollSurplusState | null;
  troveMeta: LiquityTroveMeta;
  /** The home page's picture of the page: the Lifetime flows panel keeps no
   *  collapse state and the timeline toolbar draws no controls. */
  still?: boolean;
  /** The Trove's map strip (ui-jobs 987), drawn at the slot
   *  POSITION_MAP_STRIP_AT names. */
  mapStrip?: ReactNode;
  /** For the "Against holding" line (lib/liquity/against-holding.ts): whether
   *  the Trove changed hands, and the page's BOLD price at head (null where
   *  the page makes no head read: BOLD then counts at its $1 face). Absent:
   *  no line. */
  holding?: { ownerChanged: boolean; bold: BoldPriceState | null } | null;
}

/** Liquity V2's gas compensation: 0.0375 WETH into the GasPool at the
 *  opening, back at the close, the liquidator's at a liquidation
 *  (Constants.sol `ETH_GAS_COMPENSATION`). */
const V2_GAS_COMP_WETH = 0.0375;

export function TroveBody({
  trove,
  liveState,
  prices,
  debtInFront,
  trovesAhead,
  queueDebtTotal,
  redeemedFirst,
  debtInFrontLoading,
  surplus,
  shutdown,
  branchNotice,
  exports,
  loadingMessage,
  priceFailed,
  topRow,
  liquityEvents,
  tl,
  historyNotice,
  timelineNotice,
  boundary,
  loadOlder,
  economicsEvents,
  chronoEvents,
  flowEvents,
  flowTimeline,
  flowFocus,
  flowsRead,
  now,
  daily,
  surplusState,
  troveMeta,
  still,
  holding,
  mapStrip,
}: TroveBodyProps) {
  const currentPrice = prices?.[trove.collateralType.toLowerCase() as keyof OraclePricesData];
  const closed = trove.status !== "open";
  const surplusClaimed = surplus?.claimed != null;
  const lastEventTs = tl.sortedEvents.length > 0 ? tl.sortedEvents[tl.sortedEvents.length - 1].timestamp : null;

  // Delegate-set rate shares the "Interest rate" label with the owner's own
  // rate change; the person glyph marks it as the delegate's action in the
  // Type filter — a decoration `useTimelineEvents`'s generic
  // eventOptions builder has no slot for, so it's layered on here.
  const tlWithGlyph = {
    ...tl,
    eventOptions: tl.eventOptions.map((o) =>
      o.key === "setBatchManagerAnnualInterestRate" ? { ...o, suffix: <UserGlyph /> } : o,
    ),
  };

  // Chronological-index lookup for `previousEvent` (interest accrued /
  // time-since-last deltas need the temporally-older event, regardless of
  // display order).
  const chrono = chronoEvents ?? tl.sortedEvents;
  const chronoIndex = useMemo(() => {
    const map = new Map<string, number>();
    chrono.forEach((e, i) => map.set(e.id, i));
    return map;
  }, [chrono]);
  // The same lookup for a delegate run's sheet, whose first member's accrual
  // runs from the event before the run.
  const previousOf = useCallback(
    (id: string) => {
      const idx = chronoIndex.get(id);
      return idx != null && idx > 0 ? chrono[idx - 1] : undefined;
    },
    [chronoIndex, chrono],
  );

  // The 7-day rate-change cooldown while it runs (ui-jobs 831): none on a
  // closed or zombie Trove or a shut-down branch, where a rate change reverts.
  const cooldownWindow = useRateCooldownWindow({
    events: liquityEvents,
    active: !still && !closed && !trove.isZombie && shutdown == null,
    positionPath: `/ethereum/liquity-v2/trove/${trove.collateralType}/${trove.id}`,
  });

  // One clock for the debt, interest and cost figures: a shut-down branch's
  // accrual stops at the shutdown (ui-jobs 626).
  const accrualNow = liquityAccrualNow(now, shutdown?.at);
  const economics = computeLiquityEconomics(economicsEvents, {
    currentPrice,
    collateralType: trove.collateralType,
    surplusClaimed,
    now: accrualNow,
  });

  // The Trove against keeping its tokens, at today's prices: over the whole
  // history, with the live read's balances on an open Trove.
  const flowsDone = flowsRead === "done";
  const collSymbol = trove.collateralType;
  const debtSymbol = trove.assetType || "BOLD";
  const againstHolding = useMemo(() => {
    if (!holding || !flowsDone) return null;
    // BOLD at the Curve pool's price the page reads at head; its $1 face
    // where the page makes no head read or the read failed. Not while it reads.
    const bold = holding.bold;
    if (bold?.state === "loading") return null;
    const p = prices?.[collSymbol.toLowerCase() as keyof OraclePricesData];
    const weth = prices?.weth;
    // The collateral route names no block or time: read with this page.
    const priced = (usd: number | undefined, note: string) =>
      usd != null && usd > 0 ? { usd, note: liquityNoBlockNote(note) } : null;
    // The live read's figures are the chain's raws: one that does not parse
    // gives no line.
    try {
      return liquityAgainstHolding({
        events: flowEvents,
        collSymbol,
        debtSymbol,
        open: !closed,
        live: liveState
          ? {
              coll: wadOf(liveState.collateral.entireRaw, liveState.collateral.entire),
              debt: wadOf(liveState.debt.entireRaw, liveState.debt.entire),
              collRedist: wadOf(liveState.collateral.redistGainRaw, liveState.collateral.redistGain),
              debtRecorded: wadOf(liveState.debt.recordedRaw, liveState.debt.recorded),
              batched: trove.batch?.isMember === true,
              ...(liveState.debt.batchDebtSharesRaw != null ? { batchShares: liveState.debt.batchDebtSharesRaw } : {}),
            }
          : null,
        collPrice: priced(p, liquityV2PriceNote(collSymbol)),
        debtPrice:
          bold?.state === "ok"
            ? { usd: bold.price, note: liquityV2BoldPriceNote(bold.read.blockNumber) }
            : debtFacePrice(debtSymbol, bold == null ? "unread" : bold.state === "no-pool" ? "no-pool" : "failed"),
        surplusClaimed,
        gasComp: { symbol: "WETH", amount: V2_GAS_COMP_WETH, price: priced(weth, liquityV2PriceNote("WETH")) },
        ownerChanged: holding.ownerChanged,
        pricedAt: "page",
      });
    } catch {
      return null;
    }
  }, [holding, flowsDone, prices, collSymbol, debtSymbol, flowEvents, closed, liveState, surplusClaimed, trove.batch]);

  return (
    <FlowFocusContext.Provider value={flowFocus}>
      <div className="py-8 space-y-6">
        {topRow}
        <PositionMapStripSlotAt at="above-card" strip={mapStrip} />
        <TroveSummaryStack
          trove={trove}
          liveState={liveState}
          prices={prices}
          debtInFront={debtInFront}
          trovesAhead={trovesAhead}
          queueDebtTotal={queueDebtTotal}
          redeemedFirst={redeemedFirst}
          debtInFrontLoading={debtInFrontLoading}
          priceFailed={priceFailed}
          surplus={surplus}
          shutdown={shutdown}
          branchNotice={branchNotice}
          exports={exports}
          still={still}
          loadingStatus={{ message: loadingMessage, snapshotDate: lastEventTs ?? undefined }}
        />

        <PositionMapStripSlotAt at="above-flows" strip={mapStrip} />

        {/* Lifetime flows: the bars and the line over the Trove's own event
            replay (lib/shared/liquity-flows.ts). The runway that used to share
            this panel lives in the position card with the current-state
            stats. */}
        {economics && (
          <LifetimeFlowsPanel
            scrubber={flowTimeline ? <LifetimeFlowsScrubber timeline={flowTimeline} /> : null}
            read={flowsRead}
            explanation={
              <LiquityFlowsExplanation
                economics={economics.economics}
                meta={economics.economics._meta}
                now={accrualNow}
                shutDown={shutdown != null}
                currentPrice={currentPrice}
                surplusClaimed={surplusClaimed}
                unpriced={unpricedEvents(flowEvents)}
                lives={troveLives(flowEvents)}
                daily={daily}
              />
            }
            learnMore={liquityLifetimeFlowsContent({ isBatched: economics.economics._meta.isInBatch })}
            againstHolding={againstHolding ?? undefined}
            // Stated, not left to the route (ui-jobs 61): the home page belongs
            // to no protocol, so it has no collapse setting of its own to read
            // and must not borrow the Trove page's.
            {...(still ? { collapseKey: null } : {})}
          />
        )}

        <PositionMapStripSlotAt at="above-timeline" strip={mapStrip} />

        <CollSurplusCtx.Provider value={surplusState}>
          <LiquityTroveMetaContext.Provider value={troveMeta}>
            <PreviousEventContext.Provider value={previousOf}>
              <ChainTruthTimeline
                // Matches `LiquityEventCard`'s own `persistKey={`liquity-v2:${event.id}`}`
                // — lets pinned mode (the per-event share route) force a landed
                // card's detail panel open on its first mount.
                persistKeyPrefix="liquity-v2"
                closed={closed}
                liveWindow={cooldownWindow}
                tl={tlWithGlyph}
                boundary={boundary}
                loadOlder={loadOlder}
                runs={LIQUITY_TIMELINE_RUNS}
                displayItems={CHAIN_TRUTH_DISPLAY_ITEMS}
                emptyLabel={historyNotice ?? troveWords("history_empty")}
                notice={timelineNotice}
                still={still}
                toolbarLeading={
                  <TimelineActivityHeader events={liquityEvents} closed={closed} firstAt={trove.activity?.createdAt} />
                }
                renderCard={(event, meta) => {
                  if (isCollSurplusClaimEvent(event))
                    return (
                      <CollSurplusClaimCard
                        event={event}
                        isLast={meta.isLast}
                        eventNumber={meta.eventNumber}
                        persistPrefix="liquity-v2"
                      />
                    );
                  if (!isLiquityEvent(event)) return null;
                  const idx = chronoIndex.get(event.id);
                  const previousEvent = idx != null && idx > 0 ? chrono[idx - 1] : undefined;
                  return (
                    <LiquityEventCard
                      event={event}
                      isLast={meta.isLast}
                      previousEvent={previousEvent}
                      eventNumber={meta.eventNumber}
                      currentPrice={currentPrice}
                    />
                  );
                }}
              />
            </PreviousEventContext.Provider>
          </LiquityTroveMetaContext.Provider>
        </CollSurplusCtx.Provider>
      </div>
    </FlowFocusContext.Provider>
  );
}
