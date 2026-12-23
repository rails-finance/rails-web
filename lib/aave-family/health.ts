// When an Aave-family account reads as liquidatable: a health factor below 1,
// the Pool's own rule (ValidationLogic: liquidation needs healthFactor <
// HEALTH_FACTOR_LIQUIDATION_THRESHOLD, 1e18). A factor of exactly 1 is not
// liquidatable. Pure, so scripts/test/aave-family-health.test.mjs runs it.

export const isBelowOne = (hf: number): boolean => hf < 1;

const WAD = BigInt("1000000000000000000");

/** The contract's 1e18 health factor as a number on the same side of 1: a
 *  raw value one unit off the line would otherwise round onto it. */
export function healthFactorFromWad(raw: bigint): number {
  const hf = Number(raw) / 1e18;
  if (raw < WAD) return Math.min(hf, 1 - Number.EPSILON / 2);
  return raw > WAD ? Math.max(hf, 1 + Number.EPSILON) : 1;
}
