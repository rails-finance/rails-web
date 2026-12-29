// The small line under a balance that is not today's: its date and block
// (lib/shared/as-of.ts), one piece for every family.

import { asOfWords, type AsOf } from "@/lib/shared/as-of";

/** `noInterest`: the balance is what was borrowed less what was repaid. */
export function BalanceDate({ asOf, noInterest = false }: { asOf: AsOf; noInterest?: boolean }) {
  return (
    <span className="block" data-as-of={asOf.block ?? ""}>
      {asOfWords(asOf)}
      {noInterest && ", interest left out"}
    </span>
  );
}
