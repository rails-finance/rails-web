// The digits of a read's figures, sent beside their numbers by field name: a
// receipt states them, and a figure without them is approximate.

import { shiftDecimal } from "../utils/format";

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
