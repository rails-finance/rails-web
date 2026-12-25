// A Dolomite supply rate's inputs: the market's borrow rate, the share of its
// supply that is borrowed, and the share of the interest that suppliers get.

import type { ProvInput } from "@/components/shared/provenance";
import { formatExact } from "@/lib/utils/format";

/** Null or unset where the read did not carry the figure. */
export interface SupplyRateTerms {
  /** A percentage; the other two are fractions. */
  borrowAprPct?: number | null;
  utilisation?: number | null;
  earningsRate?: number | null;
}

export function supplyRateRows(terms?: SupplyRateTerms): ProvInput[] {
  return [
    {
      label: "borrow APR",
      value: terms?.borrowAprPct != null ? `${formatExact(terms.borrowAprPct)}%` : undefined,
      kind: "chain-derived",
      pclass: "state",
      note: "getMarketInterestRate × seconds/year @ head",
    },
    {
      label: "utilisation",
      value: terms?.utilisation != null ? formatExact(terms.utilisation) : undefined,
      kind: "chain-derived",
      pclass: "state",
      note: "borrowed ÷ supplied @ head",
    },
    {
      label: "earnings rate",
      value: terms?.earningsRate != null ? formatExact(terms.earningsRate) : undefined,
      kind: "chain",
      pclass: "state",
      note: "getEarningsRate @ head",
    },
  ];
}
