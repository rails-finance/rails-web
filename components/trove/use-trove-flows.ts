"use client";

// A Trove's flow history and the day its strip, charts and cards share, for
// the Trove page and the home page's example.

import { useMemo } from "react";
import type { TroveStateData } from "@/types/api/troveState";
import type { DayObs } from "@/lib/shared/price-series";
import type { FlowsRead } from "@/lib/shared/flows-read";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { liquityV2PriceNote } from "@/lib/liquity-v2/price-notes";
import { wadOf } from "@/components/trove/use-trove-against-holding";
import { liquityFlowTimeline, liquityFocusEvents, type LiquityFlowEvent } from "@/lib/shared/liquity-flows";
import { useFlowFocusRoot, useFlowFocusValue, type FlowFocusValue } from "@/components/shared/flow-focus-context";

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
  history,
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
  /** Where the read of the history `flowEvents` comes from stands. */
  history: FlowsRead;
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
  const flowFocus = useFlowFocusValue(
    useFlowFocusRoot(focusEvents),
    flowTimeline,
    history === "done" && (now == null || !daily.settled) ? "reading" : history,
  );
  return { flowTimeline, flowFocus };
}
