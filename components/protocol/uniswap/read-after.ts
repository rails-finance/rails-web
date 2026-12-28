"use client";

// The Chart tab's read after a Uniswap position event: the liquidity left once
// the events up to it are added up, split at the event's price
// (lib/uniswap/position-events.ts), so there is no request.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { AfterRead } from "@/lib/shared/after-event";
import type { UniEvent } from "@/lib/uniswap/position-events";
import { uniEventProv, type UniReceiptContext } from "@/lib/uniswap/provenance";

/** `scale`: the chart's unit in powers of ten (`FlowUnit`). */
export function uniAfter(events: readonly UniEvent[], id: string, scale: number, c: UniReceiptContext): AfterRead {
  const e = events.find((x) => x.id === id);
  if (!e) return { status: "none", why: "the event is not on the chart" };
  const { holds, worth } = e.after;
  if (!holds || worth == null) return { status: "none", why: "the pool's price was not read within 7 days" };
  const G = 10 ** scale;
  return {
    status: "ready",
    sides: {
      collateral: {
        usd: worth * G,
        assets: [
          { symbol: c.p.base.symbol, amount: holds.base, usd: (worth - holds.quote) * G },
          { symbol: c.p.quote.symbol, amount: holds.quote, usd: holds.quote * G },
        ].filter((a) => a.amount > 0),
        prov: uniEventProv("after", e, events, c),
      },
    },
  };
}

export const useUniReadAfter = (events: readonly UniEvent[], scale: number, c: UniReceiptContext): ReadAfter =>
  useMemo(
    () => ({
      held: () => true,
      useRead: (event) => useMemo(() => (event ? uniAfter(events, event.id, scale, c) : null), [event]),
    }),
    [events, scale, c],
  );
