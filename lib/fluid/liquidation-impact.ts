// A Fluid liquidation's settled impact on one leg: the vault's fetchLatestPosition read at B−1 minus the read at B.
// The two reads arrive as decimal strings (fluid-timeline.ts scaledStr), so the difference is taken on the strings
// (decimalSub) and every site of Seized and Cleared (the head, the cells, the sheet, the forensics, the explanation)
// states and keys one figure.

import { decimalSub } from "@/lib/utils/format";

/** before − after on one leg: the decimal string and its number, or undefined where a read is missing or is no
 *  plain decimal. */
export function settledImpact(
  before: string | null | undefined,
  after: string | null | undefined,
): { exact: string; value: number } | undefined {
  if (before == null || after == null) return undefined;
  const exact = decimalSub(before, after);
  return exact == null ? undefined : { exact, value: Number(exact) };
}
