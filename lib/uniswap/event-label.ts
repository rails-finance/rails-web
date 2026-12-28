// A Uniswap position event's verb. Server-safe: the event page's metadata and
// the timeline's filters read it.

import { isNothing, type UniEvent, type UniEventKind } from "./position-events";

export const UNI_KIND_LABEL: Record<UniEventKind, string> = {
  increase: "Add liquidity",
  decrease: "Remove liquidity",
  collect: "Collect",
};

/** The event's verb: a collection that paid out fees alone says so. */
export function uniEventLabel(e: Pick<UniEvent, "kind" | "paid" | "fees">): string {
  if (e.kind !== "collect" || isNothing(e.fees)) return UNI_KIND_LABEL[e.kind];
  // Equal to the unit: a V3 collection's fees are what it paid less what was withdrawn.
  return e.paid && e.fees && e.paid.base === e.fees.base && e.paid.quote === e.fees.quote
    ? "Collect fees"
    : UNI_KIND_LABEL.collect;
}
