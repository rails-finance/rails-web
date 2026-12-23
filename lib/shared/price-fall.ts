// How far a price can fall before a position reaches its liquidation line, as
// every surface prints it in whole percents. Always rounded down: a fall
// rounded up would overstate the room left.

/** A fall as a fraction (0.5 is half), in words: "50%", "under 1%", and
 *  "over 99%" where the line is a sliver of the price. */
export function fallText(fall: number): string {
  if (!(fall > 0)) return "0%";
  // The nudge keeps an exact percent (0.45) from landing a hair under itself.
  const whole = Math.floor(fall * 100 + 1e-9);
  return whole >= 100 ? "over 99%" : whole < 1 ? "under 1%" : `${whole}%`;
}

/** The same fall with one place under 10% (4.8%), also rounded down, and
 *  "under 0.1%" below that; whole percents from 10% up. Morpho's figures and
 *  event texts print it. */
export function fallTextTenths(fall: number): string {
  if (!(fall > 0)) return "0%";
  const tenths = Math.floor(fall * 1000 + 1e-9);
  if (tenths < 1) return "under 0.1%";
  return tenths < 100 ? `${(tenths / 10).toFixed(1)}%` : fallText(fall);
}

/** The fall from `price` to `line` in the same words; null at or under the
 *  line. A health factor is measured the same way, against 1. */
export function priceFallText(price: number | null, line: number): string | null {
  return price != null && price > line ? fallText(1 - line / price) : null;
}
