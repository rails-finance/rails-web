"use client";

// The Chart tab's read after a Liquity V1 event. The row holds the Trove's
// balances, and its price where one was captured: otherwise the price is the
// receipt read's, the request its Figures make. The totals are its figures'
// (`liquityV1Totals`). A Trove owes LUSD alone, and each row holds its whole
// debt.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import { sidesOf } from "@/lib/liquity-v1/event-figures";
import { COLLATERAL_SYMBOL, DEBT_SYMBOL } from "@/lib/liquity-v1/asset-catalog";
import {
  isLiquityV1EventReadHeld,
  useLiquityV1EventReadState,
  type LiquityV1EventRead,
} from "@/lib/liquity-v1/use-event-read";
import type { AfterRead } from "@/lib/shared/after-event";
import { afterTotals } from "@/lib/shared/after-totals";
import { isLiquityV1Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { liquityV1EventPrice, liquityV1EventPriceExact } from "@/lib/liquity-v1/event-price";
import { liquityV1Totals } from "./liquity-v1-sheet";

const priced = (event: BaseActivityEvent): boolean =>
  !isLiquityV1Event(event) || liquityV1EventPrice(event.context.data, null) != null;

/** The Trove right after `event`, as its figures total it. */
export function liquityV1After(event: BaseActivityEvent, read: LiquityV1EventRead | null): AfterRead {
  if (!isLiquityV1Event(event)) return { status: "none", why: "this event does not state the position after it" };
  const ctx = event.context.data;
  const { collAfter, debtAfter } = sidesOf(ctx);
  const { txHash, blockNumber, wallet } = event;
  const priceExact = liquityV1EventPriceExact(ctx, read);
  const totals = liquityV1Totals(ctx, liquityV1EventPrice(ctx, read), { txHash, blockNumber, wallet, priceExact });
  const side = (total: (typeof totals)["collateral" | "debt"], symbol: string, amount: number) => ({
    total,
    assets: amount > 0 ? [{ symbol, amount, usd: "none" in total ? null : (total.cents ?? null) }] : [],
  });
  return afterTotals({
    collateral: side(totals.collateral, COLLATERAL_SYMBOL, collAfter),
    debt: side(totals.debt, DEBT_SYMBOL, debtAfter),
  });
}

export const LIQUITY_V1_READ_AFTER: ReadAfter = {
  held: (event) => priced(event) || isLiquityV1EventReadHeld(event.txHash, event.wallet),
  useRead: (event) => {
    const { read, pending } = useLiquityV1EventReadState(
      event && !priced(event) ? event.txHash : undefined,
      event?.wallet,
    );
    return useMemo(() => (event && !pending ? liquityV1After(event, read) : null), [event, pending, read]);
  },
};
