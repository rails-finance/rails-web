"use client";

// The Chart tab's read after a Balancer event: the BPT held once the wallet's
// events up to it are added up (lib/balancer/position-events.ts), so there is
// no request.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import { BPT } from "@/lib/balancer/explorer";
import { units } from "@/lib/balancer/position";
import type { BalEvent } from "@/lib/balancer/position-events";
import { balEventProv, type BalReceiptContext } from "@/lib/balancer/provenance";
import type { AfterRead } from "@/lib/shared/after-event";

/** `scale`: the chart's unit in powers of ten (`FlowUnit`). */
export function balAfter(events: readonly BalEvent[], id: string, scale: number, c: BalReceiptContext): AfterRead {
  const e = events.find((x) => x.id === id);
  if (!e) return { status: "none", why: "the event is not on the chart" };
  if (e.after.heldRaw == null) return { status: "none", why: "the BPT it moved is not in Rails's record yet" };
  const amount = units(e.after.heldRaw, 18);
  const usd = amount * 10 ** scale;
  return {
    status: "ready",
    sides: {
      collateral: { usd, assets: amount > 0 ? [{ symbol: BPT, amount, usd }] : [], prov: balEventProv("after", e, c) },
    },
  };
}

export const useBalReadAfter = (events: readonly BalEvent[], scale: number, c: BalReceiptContext): ReadAfter =>
  useMemo(
    () => ({
      held: () => true,
      useRead: (event) => useMemo(() => (event ? balAfter(events, event.id, scale, c) : null), [event]),
    }),
    [events, scale, c],
  );
