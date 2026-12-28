// What each line of a cToken account's bars adds up to over its life, for the
// text that states them (components/shared/ctoken-flows-text.tsx): Moonwell's
// from the replay the bars are drawn from, Compound V2's from that or from the
// server's sum of the same lines.

import { CT, type CTokenReplayed } from "./ctoken-flows";
import { shownPrice, shownUsd } from "./shown-usd";

export type CTokenLine = keyof typeof CT;

/** In dollars, each event's as the bars value it, over those with a price; null where none of the
 *  line's events has one. A line with no event is absent. */
export type CTokenSums = Partial<Record<CTokenLine, number | null>>;

const LINE = new Map<string, CTokenLine>(Object.entries(CT).map(([line, bucket]) => [bucket, line as CTokenLine]));

export function ctokenSums(replayed: readonly Pick<CTokenReplayed, "price" | "legs">[]): CTokenSums {
  const sums: CTokenSums = {};
  for (const { price, legs } of replayed)
    for (const { bucket, amount } of legs) {
      const line = LINE.get(bucket);
      if (!line) continue;
      sums[line] = price > 0 ? (sums[line] ?? 0) + shownUsd(amount, shownPrice(price)) : (sums[line] ?? null);
    }
  return sums;
}
