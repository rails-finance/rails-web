// How a Morpho token amount is printed. Pure TypeScript with no React, so the
// shared event-prose roundings (lib/shared/event-prose/roundings.ts) and the
// scripts can load it.

import { numberText, orTiny } from "../utils/format.ts";

/** A token amount on a Morpho event, at the timeline row's precision below
 *  1,000 (the spine's rule): two decimals from 1, four below 1, and three
 *  significant digits under 0.01, never "0". From 1,000 it keeps
 *  two decimals where the row abbreviates ("2.8K"), so a sum of event figures
 *  still adds up. */
export function fmtMorphoAmount(v: number | string | undefined): string {
  const n = typeof v === "string" ? Number(v) : (v ?? 0);
  if (!Number.isFinite(n) || n === 0) return "0";
  const a = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (a >= 1) return sign + numberText(a, { maximumFractionDigits: 2 });
  return sign + orTiny(a, numberText(a, { maximumFractionDigits: 4 }));
}
