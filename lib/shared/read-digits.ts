// The digits of a read's figures, sent beside their numbers by field name: a
// receipt states them, and a figure without them is approximate.

import { shiftDecimal } from "../utils/format";

/** A total of read figures; missing where one of them is. */
export function readSum(parts: readonly (number | null)[]): number | null {
  let sum = 0;
  for (const p of parts) {
    if (p == null) return null;
    sum += p;
  }
  return sum;
}

/** What `draw` makes of a read figure, or a dash where the read did not answer. */
export const whenRead = <T, R>(v: T | null | undefined, draw: (v: T) => R): R | "—" => (v == null ? "—" : draw(v));

export type ReadDigits = Partial<Record<string, string>>;

/** Each field's integer over its decimals; one not read is left out. */
export function readDigits(raws: Record<string, readonly [raw: bigint | null | undefined, decimals: number]>): {
  exact: ReadDigits;
} {
  const exact: ReadDigits = {};
  for (const [field, [raw, decimals]] of Object.entries(raws))
    if (raw != null) exact[field] = shiftDecimal(raw.toString(), decimals);
  return { exact };
}
