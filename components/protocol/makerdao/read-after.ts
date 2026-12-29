"use client";

// The Chart tab's read after a Maker vault's event. The row holds the vault's
// balances, and a liquidation's its price: any other price is the ilk's at the
// block, which the page holds for a short history and otherwise asks for as an
// opened card does. The totals are its figures' (`makerTotals`). A vault owes
// one debt, and each row holds it whole.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import { ilkDebtSymbol } from "@/lib/makerdao/asset-catalog";
import type { MakerIlkAt } from "@/lib/makerdao/chain-history-types";
import { isMakerIlkAtHeld, useMakerIlkAt } from "@/lib/makerdao/use-chain-history";
import type { AfterRead } from "@/lib/shared/after-event";
import { afterTotals } from "@/lib/shared/after-totals";
import { isMakerDAOEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { makerCoords, makerPriceAt, makerTotals, statesVault } from "./makerdao-sheet";

/** The vault right after `event`, as its figures total it. */
export function makerAfter(event: BaseActivityEvent, held: MakerIlkAt | undefined): AfterRead {
  if (!isMakerDAOEvent(event) || !statesVault(event.context.data))
    return { status: "none", why: "this event does not state the position after it" };
  const ctx = event.context.data;
  const totals = makerTotals(ctx, makerPriceAt(ctx, held, makerCoords(event, ctx)), held?.priceCap ?? null);
  const side = (total: (typeof totals)["collateral" | "debt"], symbol: string, amount: number) => ({
    total,
    assets: amount > 0 ? [{ symbol, amount, usd: "none" in total ? null : total.cents }] : [],
  });
  return afterTotals({
    collateral: side(totals.collateral, ctx.collateralSymbol, Number(ctx.inkAfter)),
    debt: side(totals.debt, ilkDebtSymbol(ctx.ilk), Number(ctx.debtAfter)),
  });
}

const NO_BLOCKS: number[] = [];

export const useMakerReadAfter = (ilkAt: ReadonlyMap<number, MakerIlkAt>): ReadAfter =>
  useMemo(() => {
    /** The ilk whose state at the block the event's price is read from; null
     *  where the event needs none or the page holds it. */
    const asks = (event: BaseActivityEvent): string | null => {
      if (!isMakerDAOEvent(event) || !statesVault(event.context.data)) return null;
      const ctx = event.context.data;
      return ilkAt.has(event.blockNumber) || makerPriceAt(ctx, undefined, {}).price != null ? null : ctx.ilk;
    };
    return {
      held: (event) => {
        const ilk = asks(event);
        return ilk == null || isMakerIlkAtHeld(ilk, event.blockNumber);
      },
      useRead: (event) => {
        const ilk = event && asks(event);
        const block = event?.blockNumber;
        const blocks = useMemo(() => (ilk && block != null ? [block] : NO_BLOCKS), [ilk, block]);
        const got = useMakerIlkAt(ilk, blocks);
        return useMemo(() => {
          if (!event || (ilk && !got)) return null;
          return makerAfter(event, ilkAt.get(event.blockNumber) ?? got?.reads.get(event.blockNumber));
          // The page's own reads can land with the event already chosen.
        }, [event, ilk, got, ilkAt]);
      },
    };
  }, [ilkAt]);
