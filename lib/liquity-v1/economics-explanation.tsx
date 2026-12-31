// Liquity V1's Lifetime flows panel: the redemption net outcome as a bullet of
// the Explanation's Totals (at each redemption's price and at today's). The
// panel's other lines are lib/shared/liquity-flows-explanation.tsx
// (LiquityV1FlowsNote); its "?" is `L5.flows` in content/liquity-v1/event-prose.yaml.

import type { ReactNode } from "react";
import { liquityV1RedemptionOutcomeProvs, type LiquityV1RedemptionTotals } from "@/lib/liquity-v1/economics";
import { Prov } from "@/components/shared/provenance";
import { fmtUsdSigned } from "@/lib/liquity-v1/event-figures";
import { exactDifference } from "@/lib/shared/shown-usd";

/** The redemption net outcome, a bullet of the panel's Totals: the net at each
 *  redemption's price, and at today's price. */
export function liquityV1RedemptionOutcome(
  t: LiquityV1RedemptionTotals | null,
  priceNow?: number | null,
  priceStale?: boolean,
): ReactNode {
  if (!t) return undefined;
  const { netThen, netNow, thenProv, nowProv } = liquityV1RedemptionOutcomeProvs(t, priceNow, priceStale);
  return (
    // A bullet of the Lifetime flows Explanation's Totals.
    <li className="flex items-start gap-2" data-anatomy="F13·liquity" data-flows-outcome="">
      <span aria-hidden className="select-none">
        •
      </span>
      <span className="min-w-0">
        Redemptions:{" "}
        <Prov info={thenProv}>
          <span className="font-medium tabular-nums">{fmtUsdSigned(exactDifference(netThen))}</span>
        </Prov>{" "}
        at the redemption prices
        {netNow != null && nowProv && (
          <>
            ,{" "}
            <Prov info={nowProv}>
              <span className="font-medium tabular-nums">{fmtUsdSigned(exactDifference(netNow))}</span>
            </Prov>{" "}
            at the latest block&apos;s price, against having held the ETH
          </>
        )}
        .
      </span>
    </li>
  );
}
