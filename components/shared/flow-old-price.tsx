"use client";

// The Lifetime flows readout's price label (rails-ops
// reference/lifetime-flows-scrubber.md, "Prices"; its note is `oldPriceAt`),
// and the tip of a dotted stretch.

import { oldPriceAt, unsureAt, type FlowModel } from "@/lib/shared/flows-timeline";

export { OldPriceLabel, OldPriceTip } from "@/components/shared/old-price-label";

/** A dotted stretch's tip on the value line, for one side at a stop: the
 *  old-price line once (left out where a reason already names each asset it
 *  names), then what the side rests on that the page could not read. */
export function oldLineTip(model: FlowModel, stop: number, side: "collateral" | "debt"): string[] {
  const held = unsureAt(model, stop, side).held;
  const old = oldPriceAt(model, stop)?.lines ?? [];
  const stale = (model.stale.get(stop) ?? []).filter((x) => x.side === side);
  const named = stale.length > 0 && stale.every((x) => held.some((h) => h.startsWith(`${x.symbol} `)));
  return [...(named ? old.slice(0, old.length - 1) : old), ...held];
}
