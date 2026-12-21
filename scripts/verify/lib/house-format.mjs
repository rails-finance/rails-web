// The house figure and date rules, restated for verifiers that run under plain
// node.
// ----------------------------------------------------------------------------
// A verifier that expects a figure as the page draws it needs the rule the
// page uses. The page's modules are TypeScript importing without extensions,
// which plain node cannot load, so the rules are written out here and
// scripts/test/house-format-copy.test.mjs holds them to the originals: a
// change to either side fails `npm test`.
//
//   import { formatCompact, formatDate } from "./lib/house-format.mjs";

import { MONTH_SHORT } from "./date.mjs";

/** `formatCompact` (lib/shared/format-compact.ts):
 *
 *    from 1,000   one decimal with K, M, B, T or Q, a figure that rounds to
 *                 1,000.0 of a unit read in the next unit up
 *    below 1,000  two decimals ("174.27")
 *    under 0.01   three significant digits, "<0.000001" below that
 *                 (`formatTinyNonZero`, lib/utils/format.ts) */
const UNITS = [
  [1e15, "Q"],
  [1e12, "T"],
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "K"],
];
export const formatCompact = (n) => {
  if (!Number.isFinite(n)) return String(n);
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  const one = (v) => v.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  for (let i = 0; i < UNITS.length; i++) {
    const [size, suffix] = UNITS[i];
    if (abs < size) continue;
    const scaled = Math.round((abs / size) * 10) / 10;
    if (scaled >= 1000 && i > 0) return `${sign}${one(abs / UNITS[i - 1][0])}${UNITS[i - 1][1]}`;
    return `${sign}${one(scaled)}${suffix}`;
  }
  if (abs > 0 && abs < 0.01)
    return abs < 1e-6 ? `${sign}<0.000001` : n.toLocaleString("en-US", { maximumSignificantDigits: 3 });
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

/** `formatDate` (lib/date.ts): "31 Mar 2027" in UTC, from seconds. */
export const formatDate = (seconds) => {
  const d = new Date(seconds * 1000);
  return `${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
