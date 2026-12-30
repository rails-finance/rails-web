// The receipt of a highest rate reached (ui-jobs 1233).

import { formatUnits } from "viem";
import type { Provenance } from "@/components/shared/provenance";
import { ACTIVITY_NOTES } from "@/lib/liquity-v2/receipt-notes";
import type { ReachTop } from "@/lib/liquity-v2/redemption-reach";
import { formatExactDecimal } from "@/lib/utils/format";

export const reachProv = (branch: string, word: string, top?: ReachTop): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  words: ACTIVITY_NOTES.reached,
  summary: `The highest interest rate among the ${branch} Troves redeemed on ${word} (UTC), each Trove's rate as its redemption's TroveOperation log records it. A Trove under the 2,000 BOLD minimum before the redemption is left out: it is taken first whatever its rate.`,
  rule: "The highest _annualInterestRate in the day's redeemCollateral operations on Troves with 2,000 BOLD or more.",
  contract: { name: "TroveManager" },
  // The operation that set it, where the day's read names it.
  ...(top?.transactionHash
    ? {
        inputs: [
          {
            label: "highest rate",
            value: `${formatUnits(BigInt(top.rate), 16)}%`,
            kind: "chain" as const,
            pclass: "indexed" as const,
          },
          {
            label: "BOLD redeemed from that Trove",
            value: formatExactDecimal(top.bold),
            kind: "chain" as const,
            pclass: "indexed" as const,
          },
          { label: "tx", value: top.transactionHash, kind: "chain" as const },
        ],
      }
    : {}),
});
