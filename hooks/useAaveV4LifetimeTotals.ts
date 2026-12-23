"use client";

// An Aave V4 position's lifetime totals and what its liquidations cost it, for
// the flows Explanation (components/protocol/aave-v4/aave-v4-flows-note.tsx).
// The Ethereum and Base pages use it.

import { useMemo } from "react";
import { shownUsd } from "@/lib/shared/shown-usd";
import { computeAaveLifetimeTotals, lifetimeFiguresState } from "@/lib/aave-v4/lifetime-totals";
import { resolvePrice, type PriceEntry } from "@/lib/aave/prices";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";
import { fmtTokenAmount } from "@/lib/aave-v4/format";
import type { ReserveStats } from "@/lib/aave-v4/spoke-cards";

export interface AaveV4LifetimeTotalsInput {
  reserves: ReserveStats[];
  prices: Record<string, PriceEntry | number>;
  /** Whether the oracle read has answered: before it does, or once it has
   *  failed, the lifetime figures are not drawn. */
  priceRead: "pending" | "failed" | "answered";
  /** False when the page holds a window of the timeline (lib/aave-v4/lifetime-totals.ts). */
  historyComplete: boolean;
}

export function useAaveV4LifetimeTotals({ reserves, prices, priceRead, historyComplete }: AaveV4LifetimeTotalsInput) {
  const totals = useMemo(
    () => computeAaveLifetimeTotals(reserves, prices, historyComplete),
    [reserves, prices, historyComplete],
  );
  const figures = lifetimeFiguresState(priceRead, totals.noFigure, totals.unpricedAtEvent);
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

  return { totals, figures, liqNet };
}
