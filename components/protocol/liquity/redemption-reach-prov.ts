// The receipt of a highest rate reached (ui-jobs 1233).

import type { Provenance } from "@/components/shared/provenance";

export const reachProv = (branch: string, word: string): Provenance => ({
  kind: "chain-derived",
  pclass: "indexed",
  summary: `The highest interest rate among the ${branch} Troves redeemed on ${word} (UTC), each Trove's rate as its redemption's TroveOperation log records it. A Trove under the 2,000 BOLD minimum before the redemption is left out: it is taken first whatever its rate.`,
  formula: "max(_annualInterestRate) over the day's redeemCollateral operations on Troves with 2,000 BOLD or more",
  contract: { name: "TroveManager" },
});
