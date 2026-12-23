"use client";

// An Aave V4 position's Lifetime flows: the index's day rows for the spoke's
// whole history, the lifetime totals, the position against holding, and the
// health view. Both position pages use it.

import { useEffect, useMemo, useState } from "react";

import { SPOKE_NAME_TO_KEY } from "@/lib/aave-v4/spoke-meta";

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { shownUsd } from "@/lib/shared/shown-usd";
import { computeAaveLifetimeTotals, lifetimeFiguresState } from "@/lib/aave-v4/lifetime-totals";
import { resolvePrice, type PriceEntry } from "@/lib/aave/prices";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";
import { fmtTokenAmount } from "@/lib/aave-v4/format";
import type { ReserveStats } from "@/lib/aave-v4/spoke-cards";
import { aaveV4FlowLive, aaveV4FlowSeriesTimeline } from "@/lib/aave-v4/flows-timeline";
import { useAaveFamilyHealth } from "@/hooks/useAaveFamilyHealth";
import { AAVE_V4_HEALTH_SOURCE } from "@/lib/aave-v4/flows-health";
import { fetchFlowSeries, type FlowSeries } from "@/lib/api/fetch-aave-v3-flow-series";
import { oraclePriceSource, type OraclePriceMap } from "@/lib/aave-v4/use-oracle-prices";
import { aaveV4AgainstHolding } from "@/lib/aave-v4/against-holding";
import type { PricedAt } from "@/lib/shared/against-holding";

export interface AaveV4SpokeFlowsInput {
  wallet: string;
  spokeName: string;
  /** The index serves the day rows for Ethereum's spokes. */
  flowSeriesEnabled: boolean;
  reserves: ReserveStats[];
  prices: Record<string, PriceEntry | number>;
  /** The oracle map behind `prices`: a priced row's receipt names the feed
   *  that answered for that asset. */
  oraclePrices: OraclePriceMap | null;
  /** Whether the oracle read has answered: before it does, or once it has
   *  failed, the lifetime figures are not drawn. */
  priceRead: "pending" | "failed" | "answered";
  /** The block the oracle read stands at. */
  priceBlock: number | null;
  /** Unix seconds the oracle read was taken. */
  priceReadAt: PricedAt;
  /** The chain overlay answered and its shares equal the last events'. */
  sharesMatch: boolean;
  /** False when the page holds a window of the timeline (lib/aave-v4/lifetime-totals.ts). */
  historyComplete: boolean;
  /** The position's events on this spoke, for the health view's reads. */
  events: BaseActivityEvent[];
  /** The card's health factor on an open position. */
  liveHf: number | null;
  /** The card's level per collateral today, by asset key. */
  liveLevels: Record<string, number> | null;
}

export function useAaveV4SpokeFlows({
  wallet,
  spokeName,
  flowSeriesEnabled,
  reserves,
  prices,
  oraclePrices,
  priceRead,
  priceBlock,
  priceReadAt,
  sharesMatch,
  historyComplete,
  events,
  liveHf,
  liveLevels,
}: AaveV4SpokeFlowsInput) {
  // Lifetime totals, stated in the Explanation.
  const totals = useMemo(
    () => computeAaveLifetimeTotals(reserves, prices, historyComplete),
    [reserves, prices, historyComplete],
  );
  const figures = lifetimeFiguresState(priceRead, totals.noFigure, totals.unpricedAtEvent);
  // The position against keeping its tokens, at the oracle's prices now
  // (lib/shared/against-holding.ts).
  const holding = useMemo(
    () =>
      priceRead === "answered"
        ? aaveV4AgainstHolding({
            reserves,
            priceOf: (sym) => resolvePrice(sym, prices),
            sourceOf: (sym) => oraclePriceSource(sym, oraclePrices),
            priceBlock,
            pricedAt: priceReadAt,
            historyComplete,
            sharesMatch,
          })
        : null,
    [priceRead, reserves, prices, oraclePrices, priceBlock, priceReadAt, historyComplete, sharesMatch],
  );
  // What liquidations cost the borrower: collateral seized minus debt cleared,
  // in tokens and in dollars at each event's price and at today's.
  const liqNet = useMemo(() => {
    const coll = reserves.filter((r) => r.liquidatedCollateral > 0);
    const debt = reserves.filter((r) => r.liquidatedDebt > 0);
    if (coll.length === 0 || debt.length === 0) return null;
    const list = (rs: typeof reserves, amt: (r: (typeof reserves)[number]) => number) =>
      rs.map((r) => `${fmtTokenAmount(amt(r))} ${aaveV4DisplaySymbol(r.symbol)}`).join(" and ");
    // Each the difference of cent figures, every leg a shown product.
    const cents = (v: number) => Math.round(v * 100) / 100;
    const atTimeUsd = cents(totals.liquidatedDebtUsd - totals.liquidatedCollUsd);
    let todayUsd: number | null = 0;
    for (const r of coll) {
      const p = resolvePrice(r.symbol, prices);
      todayUsd = p == null || todayUsd == null ? null : cents(todayUsd - shownUsd(r.liquidatedCollateral, p));
    }
    for (const r of debt) {
      const p = resolvePrice(r.symbol, prices);
      todayUsd = p == null || todayUsd == null ? null : cents(todayUsd + shownUsd(r.liquidatedDebt, p));
    }
    return {
      seized: list(coll, (r) => r.liquidatedCollateral),
      cleared: list(debt, (r) => r.liquidatedDebt),
      atTimeUsd,
      todayUsd,
    };
  }, [reserves, prices, totals]);

  // Lifetime flows over time (rails-ops reference/lifetime-flows-scrubber.md):
  // the day rows and daily prices come from the index for the spoke's whole
  // history.
  const [flowSeries, setFlowSeries] = useState<FlowSeries | null>(null);
  const [flowsFailed, setFlowsFailed] = useState(false);
  useEffect(() => {
    if (!flowSeriesEnabled) return;
    const ctl = new AbortController();
    setFlowSeries(null);
    setFlowsFailed(false);
    fetchFlowSeries("/api/aave-v4/flows", { wallet, spoke: spokeName }, ctl.signal)
      .then(setFlowSeries)
      .catch((err) => {
        if (ctl.signal.aborted) return;
        console.warn("Lifetime flows series not read:", err);
        setFlowsFailed(true);
      });
    return () => ctl.abort();
  }, [wallet, spokeName, flowSeriesEnabled]);
  const todayPrices = useMemo(() => {
    const out: Record<string, number> = {};
    for (const r of reserves) {
      const p = resolvePrice(r.symbol, prices);
      if (p != null) out[r.symbol.toLowerCase()] = p;
    }
    return out;
  }, [reserves, prices]);
  const flowSeriesTimeline = useMemo(
    () =>
      flowSeries
        ? aaveV4FlowSeriesTimeline(
            flowSeries,
            totals.unpricedSymbols.length === 0
              ? aaveV4FlowLive(totals, reserves, (sym) => resolvePrice(sym, prices), priceBlock)
              : null,
            todayPrices,
          )
        : null,
    [flowSeries, totals, todayPrices, reserves, prices, priceBlock],
  );
  // The price chart's health view (ui-jobs 328, ruling 15).
  const flowTimeline = useAaveFamilyHealth(flowSeriesTimeline, {
    wallet,
    market: flowSeriesEnabled ? (SPOKE_NAME_TO_KEY[spokeName] ?? null) : null,
    source: AAVE_V4_HEALTH_SOURCE,
    events,
    liveHf,
    liveLevels,
  });
  return { totals, figures, holding, liqNet, flowSeries, flowsFailed, flowTimeline };
}
