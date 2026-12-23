"use client";

// The overview's line on an f(x) loan that ended in liquidation: what its
// owner kept.

import { formatNumber } from "@/lib/utils/format";

/** What a liquidated loan's owner came out with; `on` names the loan. */
export function FxOwnerOutcomeLine({ kept, on }: { kept: number; on: string }) {
  return (
    <p className="text-sm text-rb-500" data-fx-owner-outcome="">
      For the owner: kept the {formatNumber(kept)} fxUSD borrowed on {on} and not repaid; the liquidation took the
      collateral.
    </p>
  );
}
