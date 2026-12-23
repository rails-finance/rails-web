// How far a price can fall to a liquidation price, as a "Liquidates at" tip
// and its receipt print it.

/** A whole percent; null at or under the line. A fall that rounds to 100
 *  while the liquidation price is above zero reads "over 99%". */
export function priceFallText(price: number | null, liquidationPrice: number): string | null {
  if (price == null || !(price > liquidationPrice)) return null;
  const whole = Math.round((1 - liquidationPrice / price) * 100);
  return whole >= 100 ? "over 99%" : whole < 1 ? "under 1%" : `${whole}%`;
}
