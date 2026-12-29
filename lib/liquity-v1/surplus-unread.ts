// What a page can still say of the ETH an ending left its owner where the
// CollSurplusPool read failed (ui-jobs 1289): a full redemption always leaves
// some, and a liquidation leaves some only under Recovery Mode's cap, which its
// receipt states and its ratio settles where the receipt is not read.

import type { LiquityV1Context } from "@/lib/shared/types/event-shape";
import type { LiquityV1EventRead } from "@/lib/sources/chain/liquity-v1-event";
import { ratioOf, sidesOf } from "./event-figures";

/** "left": ETH was left over. "unknown": it may have been. */
export type LiquityV1SurplusUnread = "left" | "unknown";

const EPS = 1e-9;
/** A liquidation under this ratio leaves nothing. The 110% cap less a point: the
 *  row's debt and collateral can miss a redistribution the contract counted. */
const NOTHING_LEFT_UNDER = 1.09;

export function liquityV1SurplusUnread(
  closing: LiquityV1Context,
  /** The closing transaction's receipt; null where it was not read. */
  read: Pick<LiquityV1EventRead, "liquidation" | "priceUsd"> | null,
): LiquityV1SurplusUnread | null {
  if (closing.eventType === "redemption") return "left";
  const route = read?.liquidation;
  if (route) {
    const inTx = Number(route.surplusEth) > EPS;
    // The transaction's total is this Trove's only where it is none.
    if (!inTx || route.share === "trove") return inTx ? "left" : null;
  }
  const s = sidesOf(closing);
  const ratio = ratioOf(s.collBefore, s.debtBefore, closing.priceAtBlock?.usd ?? read?.priceUsd);
  return ratio != null && ratio < NOTHING_LEFT_UNDER ? null : "unknown";
}
