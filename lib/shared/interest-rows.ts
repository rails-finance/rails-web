// The two balances an "interest since the previous event" figure is the
// difference of, for its receipt (formula "before − previous after").

import type { ProvInput } from "@/components/shared/provenance";
import { decimalAdd, decimalSub, formatExactDecimal } from "../utils/format";

/** The two rows, each balance as its receipt prints it. `worked` names the one
 *  worked out from the other and the interest. */
export function balanceRows(
  before: string | null,
  previousAfter: string | null,
  worked?: "before" | "previous after",
): ProvInput[] {
  const row = (label: "before" | "previous after", value: string | null, note: string, from: string): ProvInput => ({
    label,
    ...(value ? { value } : {}),
    kind: "chain-derived",
    pclass: "state",
    note: label === worked ? `${note}: ${from}` : note,
    ...(label === worked ? { step: true as const } : {}),
  });
  return [
    row("before", before, "the balance just before this event", "the previous balance plus the interest"),
    row(
      "previous after",
      previousAfter,
      "the balance once the previous event had run",
      "the balance before this event less the interest",
    ),
  ];
}

/** The rows from plain decimals in token units. The page holds the interest
 *  and one of the balances; the other is worked out from them. */
export function interestRows(b: {
  interest: string | null | undefined;
  before?: string | null;
  previousAfter?: string | null;
}): ProvInput[] {
  const { interest } = b;
  const before = b.before ?? (interest && b.previousAfter ? decimalAdd(b.previousAfter, interest) : null);
  const previousAfter = b.previousAfter ?? (interest && b.before ? decimalSub(b.before, interest) : null);
  // A balance that comes already grouped ("1,234.5") stands as it is.
  const shown = (s: string | null) => (s && /^-?\d+(\.\d+)?$/.test(s) ? formatExactDecimal(s) : s);
  const worked =
    b.before == null && before ? "before" : b.previousAfter == null && previousAfter ? "previous after" : undefined;
  return balanceRows(shown(before), shown(previousAfter), worked);
}
