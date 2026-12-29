"use client";

// An Aave V4 position's Lifetime flows on Ethereum: the index's day rows for
// the spoke's whole history, the lifetime totals, the position against
// holding, and the health view. The health view's reads wait for
// `levelsAsked`.

import { useEffect, useMemo, useState } from "react";

import { SPOKE_NAME_TO_KEY } from "@/lib/aave-v4/spoke-meta";

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { useAaveV4LifetimeTotals, type AaveV4LifetimeTotalsInput } from "@/hooks/useAaveV4LifetimeTotals";
import { resolvePrice } from "@/lib/aave/prices";
import { aaveV4FlowLive, aaveV4FlowSeriesTimeline } from "@/lib/aave-v4/flows-timeline";
import { useAaveFamilyHealth } from "@/hooks/useAaveFamilyHealth";
import { AAVE_V4_HEALTH_SOURCE } from "@/lib/aave-v4/flows-health";
import { fetchFlowSeries, type FlowSeries } from "@/lib/api/fetch-aave-v3-flow-series";
import { oraclePriceSource, type OraclePriceMap } from "@/lib/aave-v4/use-oracle-prices";
import { aaveV4AgainstHolding } from "@/lib/aave-v4/against-holding";
import { v4LifetimeInterest, v4PastInterest } from "@/lib/aave-v4/past-interest";
import type { PricedAt } from "@/lib/shared/against-holding";
import type { FlowsRead } from "@/lib/shared/flows-read";

export interface AaveV4SpokeFlowsInput extends AaveV4LifetimeTotalsInput {
  wallet: string;
  spokeName: string;
  /** The page draws the flows: its card is in hand and it is not one event's
   *  page. */
  read: boolean;
  /** The oracle map behind `prices`: a priced row's receipt names the feed
   *  that answered for that asset. */
  oraclePrices: OraclePriceMap | null;
  /** The block the oracle read stands at. */
  priceBlock: number | null;
  /** Unix seconds the oracle read was taken. */
  priceReadAt: PricedAt;
  /** Where today's balances come from: still being read, the spoke's read (or
   *  a closed position's nothing), or the last event's. */
  balances: "reading" | "read" | "event";
  /** The chain overlay answered and its shares equal the last events'. */
  sharesMatch: boolean;
  /** The position's events on this spoke, for the health view's reads. */
  events: BaseActivityEvent[];
  /** The card's health factor on an open position. */
  liveHf: number | null;
  /** The card's level per collateral today, by asset key. */
  liveLevels: Record<string, number> | null;
  /** The reader asked for the liquidation prices. */
  levelsAsked: boolean;
  /** A page fixture's day rows, in place of the read. */
  fixtureSeries?: FlowSeries;
}

export function useAaveV4SpokeFlows({
  wallet,
  spokeName,
  read,
  reserves,
  prices,
  oraclePrices,
  priceRead,
  priceBlock,
  priceReadAt,
  balances,
  sharesMatch,
  historyComplete,
  events,
  liveHf,
  liveLevels,
  levelsAsked,
  fixtureSeries,
}: AaveV4SpokeFlowsInput) {
  const { totals, figures, liqNet } = useAaveV4LifetimeTotals({ reserves, prices, priceRead, historyComplete });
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
  // Lifetime flows over time (rails-ops reference/lifetime-flows-scrubber.md):
  // the day rows and daily prices come from the index for the spoke's whole
  // history.
  const [flowSeries, setFlowSeries] = useState<FlowSeries | null>(fixtureSeries ?? null);
  const [flowsFailed, setFlowsFailed] = useState(false);
  useEffect(() => {
    if (!read || fixtureSeries) return;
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
  }, [wallet, spokeName, read, fixtureSeries]);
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
      flowSeries && balances !== "reading"
        ? aaveV4FlowSeriesTimeline(
            flowSeries,
            balances === "read"
              ? aaveV4FlowLive(totals, reserves, (sym) => resolvePrice(sym, prices), priceBlock)
              : null,
            todayPrices,
          )
        : null,
    [flowSeries, balances, totals, todayPrices, reserves, prices, priceBlock],
  );
  // The price chart's health view (ui-jobs 328, ruling 15).
  const flowTimeline = useAaveFamilyHealth(flowSeriesTimeline, {
    wallet,
    market: SPOKE_NAME_TO_KEY[spokeName] ?? null,
    chartsShown: levelsAsked,
    source: AAVE_V4_HEALTH_SOURCE,
    events,
    liveHf,
    liveLevels,
  });
  // The interest up to each balance's last event, at the prices it built up at.
  const past = useMemo(() => (flowSeries ? v4PastInterest(flowSeries) : null), [flowSeries]);
  const interest = useMemo(
    () =>
      v4LifetimeInterest({
        reserves,
        prices,
        past: priceRead === "answered" ? past : null,
        complete: historyComplete && sharesMatch,
      }),
    [reserves, prices, past, priceRead, historyComplete, sharesMatch],
  );
  const reading: FlowsRead = flowsFailed ? "failed" : flowSeries && balances !== "reading" ? "done" : "reading";
  return { totals, figures, holding, liqNet, read: reading, timeline: flowTimeline, past, interest };
}
