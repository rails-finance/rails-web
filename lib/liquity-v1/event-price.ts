// ETH's price at a Liquity V1 event's block: the row's where one was captured,
// else the receipt read's.

import type { LiquityV1EventRead } from "@/lib/sources/chain/liquity-v1-event";
import type { LiquityV1Context } from "@/lib/shared/types/event-shape";

/** The event's price: the row's capture where it has one, else the receipt read's. */
export function liquityV1EventPrice(ctx: LiquityV1Context, read: LiquityV1EventRead | null): number | null {
  const captured = ctx.priceAtBlock?.usd;
  if (captured != null && captured > 0) return captured;
  return read?.priceUsd != null && read.priceUsd > 0 ? read.priceUsd : null;
}

/** That price's digits, where its source holds them. */
export function liquityV1EventPriceExact(ctx: LiquityV1Context, read: LiquityV1EventRead | null): string | undefined {
  const captured = ctx.priceAtBlock;
  return captured != null && captured.usd > 0 ? captured.exact : read?.priceExact;
}
