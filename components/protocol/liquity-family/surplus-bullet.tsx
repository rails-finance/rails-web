"use client";

// A liquidation's leftover collateral, shared by Liquity V2 and its forks: the
// terminal Explanation's bullet, claimable or claimed, and the position page's
// notice while it waits. Figure first (explanation-copy-charter §4).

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
    <span className="text-rb-500">
      <Prov info={collSurplusClaimableProv(surplus, symbol)}>
        <span className="font-semibold text-foreground">
          {formatNum(surplus.claimable, 4)} {symbol}
        </span>
      </Prov>{" "}
      left over in the surplus pool, claimable by the owner&apos;s wallet with claimCollateral()
    </span>
  );
}

/** The notice's statement while collateral waits to be claimed; none once it
 *  is claimed, or while the surplus is not read. */
export const surplusWaiting = (surplus: LiquityTroveSurplus | null, symbol: string): ReactNode[] =>
  surplus != null && !surplus.claimed && surplus.claimable > 0
    ? [
        <span key="surplus">
          <Prov info={collSurplusClaimableProv(surplus, symbol)}>
            <span className="font-semibold text-foreground">
              {formatNum(surplus.claimable, 4)} {symbol}
            </span>
          </Prov>{" "}
          is left over from the liquidation, claimable with claimCollateral() by the wallet that owned the Trove.
        </span>,
      ]
    : [];
