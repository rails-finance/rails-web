// A Dolomite supply rate's inputs: the market's borrow rate, the share of its
// supply that is borrowed, and the share of the interest that suppliers get.

import type { ProvInput } from "@/components/shared/provenance";
import { DIFFERENCE_NOTE, formatExact, formatUnitsExact } from "@/lib/utils/format";

const SECONDS_PER_YEAR = BigInt(31_536_000);

/** Null or unset where the read did not carry the figure. */
export interface SupplyRateTerms {
  /** A percentage; utilisation and the earnings rate are fractions. */
  borrowAprPct?: number | null;
  /** getMarketInterestRate, a raw 1e18 integer: the APR is worked from it, digit for digit. */
  borrowRatePerSecond?: string | null;
  utilisation?: number | null;
  earningsRate?: number | null;
}

export function supplyRateRows(terms?: SupplyRateTerms): ProvInput[] {
  const raw = terms?.borrowRatePerSecond;
  const apr =
    raw != null
      ? formatUnitsExact((BigInt(raw) * SECONDS_PER_YEAR).toString(), 16)
      : terms?.borrowAprPct != null
        ? formatExact(terms.borrowAprPct)
        : null;
  return [
    {
      label: "borrow APR",
      value: apr != null ? `${apr}%` : undefined,
      kind: "chain-derived",
      pclass: "state",
      note: `getMarketInterestRate × seconds/year @ head${raw == null && apr != null ? `. ${DIFFERENCE_NOTE}` : ""}`,
    },
    {
      label: "utilisation",
      value: terms?.utilisation != null ? formatExact(terms.utilisation) : undefined,
      kind: "chain-derived",
      pclass: "state",
      note: `borrowed ÷ supplied @ head${terms?.utilisation != null ? `. ${DIFFERENCE_NOTE}` : ""}`,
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
