"use client";

// The Chart tab's read after a Sky Savings event. The row holds the sUSDS after
// it and the share price of its block, so there is no request, and the total is
// its figures' (`skyTotalAfter`). A savings balance has no debt.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { AfterRead } from "@/lib/shared/after-event";
import { afterTotals } from "@/lib/shared/after-totals";
import { isSkySavingsEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { SUSDS } from "@/lib/sky-savings/constants";
import { units } from "@/lib/sky-savings/math";
import { skyTotalAfter } from "./sky-savings-sheet";

/** The balance right after `event`, as its figures total it. */
export function skyAfter(event: BaseActivityEvent): AfterRead {
  if (!isSkySavingsEvent(event)) return { status: "none", why: "this event does not state the position after it" };
  const c = event.context.data;
  const total = skyTotalAfter(c);
  const amount = units(c.sharesAfter);
  return afterTotals({
    collateral: { total, assets: amount > 0 ? [{ symbol: SUSDS.symbol, amount, usd: total.cents }] : [] },
  });
}

export const SKY_READ_AFTER: ReadAfter = {
  held: () => true,
  useRead: (event) => useMemo(() => event && skyAfter(event), [event]),
};
