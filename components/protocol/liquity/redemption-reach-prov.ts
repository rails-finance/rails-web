// The receipt of a highest rate reached (ui-jobs 1233).

import type { Provenance } from "@/components/shared/provenance";
import type { ReachTop } from "@/lib/liquity-v2/redemption-reach";
import { formatExact } from "@/lib/utils/format";

export const reachProv = (branch: string, word: string, top?: ReachTop): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  summary: `The highest interest rate among the ${branch} Troves redeemed on ${word} (UTC), each Trove's rate as its redemption's TroveOperation log records it. A Trove under the 2,000 BOLD minimum before the redemption is left out: it is taken first whatever its rate.`,
  formula: "max(_annualInterestRate) over the day's redeemCollateral operations on Troves with 2,000 BOLD or more",
  contract: { name: "TroveManager" },
  // The operation that set it, where the day's read names it.
  ...(top?.transactionHash
    ? {
        inputs: [
          { label: "highest rate", value: `${top.ratePct}%`, kind: "chain" as const, pclass: "indexed" as const },
          {
            label: "BOLD redeemed from that Trove",
            value: formatExact(top.bold),
            kind: "chain" as const,
            pclass: "indexed" as const,
          },
          { label: "tx", value: top.transactionHash, kind: "chain" as const },
        ],
      }
    : {}),
});
