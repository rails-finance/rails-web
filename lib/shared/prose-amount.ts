// A raw amount (18 decimals unless said) as an event's sentence states it: two places from one up,
// four significant digits below it. The card's header has less room and keeps
// `fmtHeaderMagnitude` (lib/shared/spine-format.ts: "1.2K", "<0.01"); the
// event sheet's receipts have every digit.

import { formatUnitsExact, groupDigits, numberText, widenPair } from "../utils/format";

/** "1,240.75", "5,000", "0.1748". */
export function proseAmount(raw: bigint, decimals = 18): string {
  const n = Math.abs(Number(raw)) / 10 ** decimals;
  if (n > 0 && n < 1) return numberText(n, { maximumSignificantDigits: 4 });
  const places = Number.isInteger(n) ? 0 : 2;
  return numberText(n, { minimumFractionDigits: places, maximumFractionDigits: places });
}

/** Two amounts one sentence sets side by side: where they differ and round to
 *  the same figure, both at the fewest places that tell them apart
 *  (`widenPair`), or with every digit. */
export function proseAmountPair(a: bigint, b: bigint): [string, string] {
  const said: [string, string] = [proseAmount(a), proseAmount(b)];
  const rounded = said.map((t) => Number(t.replace(/,/g, "")));
  if (a === b || rounded[0] !== rounded[1]) return said;
  const [x, y] = [a, b].map((v) => formatUnitsExact(v.toString(), 18));
  const wide = widenPair("", "", x, y);
  return wide ? [wide.before, wide.after] : [groupDigits(x), groupDigits(y)];
}
