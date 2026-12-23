"use client";

// What an ended Trove left its owner, after the overview's ending: the LUSD a
// liquidated one kept, the ETH a redeemed one's owner has claimed. ETH still
// to be claimed is the notice's (liquity-v1-position-notice.tsx).

import type { ReactNode } from "react";
import { Prov } from "@/components/shared/provenance";
import { formatDate } from "@/lib/date";
import { fmtEth, fmtLusd } from "@/lib/liquity-v1/event-figures";
import { surplusClaimableProv } from "@/lib/liquity-v1/event-provenance";
import type { LiquityV1EndedBy } from "@/lib/liquity-v1/event-templates";
import type { LiquityV1OwnerOutcome } from "@/lib/liquity-v1/owner-outcome";
import { positionNodes } from "@/lib/liquity-v1/position-nodes";
import { ownerKeptProv } from "@/lib/liquity-v1/position-provenance";
import type { LiquityV1Surplus } from "@/lib/liquity-v1/use-event-read";

/** Under half a cent of LUSD. */
const DUST = 0.005;

export function liquityV1OwnerKept(o: {
  outcome: LiquityV1OwnerOutcome | null;
  endedBy: LiquityV1EndedBy | null | undefined;
  surplus: LiquityV1Surplus | null | undefined;
}): ReactNode {
  if (o.outcome) {
    const { lusdReceived: got, lusdRepaid: paid } = o.outcome;
    const kept = got - paid;
    const net = kept > DUST && paid > DUST;
    const shown = net ? kept : got;
    return positionNodes(net ? "kept_net" : kept > DUST ? "kept_all" : "kept_none", {
      kept: (
        <Prov info={ownerKeptProv(fmtLusd(got), fmtLusd(paid), net)} value={fmtLusd(shown)}>
          {fmtLusd(shown)}
        </Prov>
      ),
    });
  }
  const { surplus } = o;
  if (o.endedBy !== "redemption" || !surplus?.claimed) return null;
  const figure = <Prov info={surplusClaimableProv(surplus)}>{fmtEth(surplus.surplus)}</Prov>;
  return surplus.claimed.timestamp != null
    ? positionNodes("surplus_claimed_on", { surplus: figure, claimed: formatDate(surplus.claimed.timestamp) })
    : positionNodes("surplus_claimed", { surplus: figure });
}
