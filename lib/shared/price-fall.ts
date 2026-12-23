// How far a price can fall before a position reaches its liquidation line, as
// the pages print it. Always rounded down: a fall rounded up would overstate
// the room left.

/** The whole percent; null at or under the line. A health factor is measured
 *  the same way, against 1. */
export function priceFallPct(price: number | null, line: number): number | null {
  if (price == null || !(price > line)) return null;
  // The nudge keeps an exact percent (0.45) from landing a hair under itself.
  return Math.floor((1 - line / price) * 100 + 1e-9);
}

/** The same in words: "42%", "under 1%", and "over 99%" where the line is a
 *  sliver of the price. */
export function priceFallText(price: number | null, line: number): string | null {
  const whole = priceFallPct(price, line);
  if (whole == null) return null;
  return whole >= 100 ? "over 99%" : whole < 1 ? "under 1%" : `${whole}%`;
}
