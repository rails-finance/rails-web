"use client";

// The terminal Explanation's surplus bullet, shared by Liquity V2 and its
// forks: a liquidation's leftover collateral, claimable or claimed. A brief
// bullet, figure first (explanation-copy-charter §4).

import type { ReactNode } from "react";
import { Prov } from "@/components/shared/provenance";
import { formatNum } from "@/lib/shared/format-event";
import { formatDate } from "@/lib/date";
import { collSurplusClaimableProv, collSurplusClaimedProv } from "@/lib/shared/liquity-coll-surplus-provenance";
import type { LiquityTroveSurplus } from "./types";

/** The liquidation's surplus: claimable (the card's line under Outcome) or claimed. */
export function SurplusBullet({ surplus, symbol }: { surplus: LiquityTroveSurplus; symbol: string }) {
  if (surplus.claimed) {
    return (
      <span className="text-rb-500">
        <Prov info={collSurplusClaimedProv(surplus, symbol)}>
          {formatNum(surplus.surplus, 4)} {symbol}
        </Prov>{" "}
        left over, claimed by the owner
        {surplus.claimed.timestamp != null && <> on {formatDate(surplus.claimed.timestamp)}</>}
      </span>
    );
  }
  return (
    <span>
      <Prov info={collSurplusClaimableProv(surplus, symbol)}>
        <span className="font-semibold text-foreground">
          {formatNum(surplus.claimable, 4)} {symbol}
        </span>
      </Prov>{" "}
      is left over from the liquidation. The wallet that owned the Trove then can claim it with claimCollateral(). Read
      at block {surplus.blockNumber.toLocaleString("en-US")}.
    </span>
  );
}

/** The notice's statement while collateral waits to be claimed; none once it
 *  is claimed, or while the surplus is not read. */
export const surplusWaiting = (surplus: LiquityTroveSurplus | null, symbol: string): ReactNode[] =>
  surplus != null && surplus.claimable > 0 ? [<SurplusBullet key="surplus" surplus={surplus} symbol={symbol} />] : [];
