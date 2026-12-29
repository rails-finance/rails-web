"use client";

// What an ended Trove left its owner, after the overview's ending: the LUSD a
// liquidated one kept, and the ETH left over that the owner has claimed. ETH
// still to be claimed, or not checked, is the notice's
// (liquity-v1-position-notice.tsx).

import type { ReactNode } from "react";
import { Prov } from "@/components/shared/provenance";
import { formatDate } from "@/lib/date";
import { fmtEth, fmtLusd } from "@/lib/liquity-v1/event-figures";
import { surplusClaimableProv } from "@/lib/liquity-v1/event-provenance";
import type { LiquityV1OwnerOutcome } from "@/lib/liquity-v1/owner-outcome";
import { positionNodes } from "@/lib/liquity-v1/position-nodes";
import { ownerKeptProv, type OwnerFigure } from "@/lib/liquity-v1/position-provenance";
import type { LiquityV1Surplus } from "@/lib/liquity-v1/use-event-read";

/** Under half a cent of LUSD. */
const DUST = 0.005;

export function liquityV1OwnerKept(o: {
  outcome: LiquityV1OwnerOutcome | null;
  surplus: LiquityV1Surplus | null | undefined;
}): ReactNode {
  const lusd = lusdKept(o.outcome);
  const claimed = surplusClaimed(o.surplus);
  return lusd && claimed ? (
    <>
      {lusd} {claimed}
    </>
  ) : (
    (lusd ?? claimed)
  );
}

function lusdKept(outcome: LiquityV1OwnerOutcome | null): ReactNode {
  if (outcome) {
    const { lusdReceived: got, lusdRepaid: paid } = outcome;
    const kept = got - paid;
    const figure = (what: OwnerFigure, v: number) => (
      <Prov info={ownerKeptProv(what, fmtLusd(got), fmtLusd(paid))} value={fmtLusd(v)}>
        {fmtLusd(v)}
      </Prov>
    );
    // The fees are in the debt, so an owner can repay more than was minted.
    if (kept < -DUST)
      return positionNodes("kept_less", { repaid: figure("repaid", paid), extra: figure("extra", -kept) });
    if (kept <= DUST) return positionNodes("kept_none", { kept: figure("received", got) });
    return paid > DUST
      ? positionNodes("kept_net", { kept: figure("kept", kept) })
      : positionNodes("kept_all", { kept: figure("received", got) });
  }
  return null;
}

function surplusClaimed(surplus: LiquityV1Surplus | null | undefined): ReactNode {
  if (!surplus?.claimed) return null;
  const figure = <Prov info={surplusClaimableProv(surplus)}>{fmtEth(surplus.surplus)}</Prov>;
  return surplus.claimed.timestamp != null
    ? positionNodes("surplus_claimed_on", { surplus: figure, claimed: formatDate(surplus.claimed.timestamp) })
    : positionNodes("surplus_claimed", { surplus: figure });
}
