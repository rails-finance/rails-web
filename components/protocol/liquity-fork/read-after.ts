"use client";

// The Chart tab's read after an Ebisu or Asymmetry event, as after a Liquity
// V2 one (components/protocol/liquity/read-after.ts): the row holds the
// Trove's balances and the branch's price, so there is no request, and the
// totals are its figures' (`forkTotals`). A Trove owes the fork's stable
// alone, and each row holds its whole debt.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { AfterRead } from "@/lib/shared/after-event";
import { isAsymmetryEvent, isEbisuEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { forkTotals } from "./liquity-fork-sheet";
import { isForkBatchRow } from "./liquity-fork-state-stats";

/** The Trove right after `event`, as its figures total it. */
export function forkAfter(event: BaseActivityEvent, debtSymbol: string): AfterRead {
  const ctx = isEbisuEvent(event) || isAsymmetryEvent(event) ? event.context.data : null;
  // A batch manager's rows carry no balance of the Trove.
  if (!ctx || isForkBatchRow(ctx)) return { status: "none", why: "this event does not state the position after it" };
  const { collateral, debt } = forkTotals(ctx, debtSymbol, event.blockNumber);
  if (collateral?.cents == null) return { status: "none", unpriced: [ctx.collateralSymbol] };
  const held = (symbol: string, amount: number, usd: number) => (amount > 0 ? [{ symbol, amount, usd }] : []);
  return {
    status: "ready",
    sides: {
      collateral: {
        usd: collateral.cents,
        prov: collateral.info,
        assets: held(ctx.collateralSymbol, Number(ctx.collAfter), collateral.cents),
      },
      debt: { usd: debt.cents, prov: debt.info, assets: held(debtSymbol, Number(ctx.debtAfter), debt.cents) },
    },
  };
}

export const useForkReadAfter = (debtSymbol: string): ReadAfter =>
  useMemo(
    () => ({
      held: () => true,
      useRead: (event) => useMemo(() => event && forkAfter(event, debtSymbol), [event]),
    }),
    [debtSymbol],
  );
