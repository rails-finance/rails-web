"use client";

import { fmtColl } from "@/lib/llamalend/event-figures";
import { formatNumber } from "@/lib/utils/format";

/** A liquidated loan's outcome for its owner, in one line: the borrowed token
 *  they kept (borrowed − repaid) and the collateral they lost (deposited −
 *  withdrawn). A hard liquidation pays the owner nothing (Controller
 *  _liquidate). */
export function LlamalendOwnerOutcomeLine({
  kept,
  lost,
  borrowedSymbol,
  collateralSymbol,
  repaidAny,
  withdrewAny,
}: {
  kept: number;
  lost: number;
  borrowedSymbol: string;
  collateralSymbol: string;
  repaidAny: boolean;
  withdrewAny: boolean;
}) {
  return (
    <p className="text-xs text-rb-500" data-llamalend-owner-outcome="">
      For the owner: kept the {formatNumber(kept)} {borrowedSymbol} borrowed
      {repaidAny ? " and not repaid" : ""}; lost the {fmtColl(lost)} {collateralSymbol}{" "}
      {withdrewAny ? "left in the position" : "deposited"}.
    </p>
  );
}
