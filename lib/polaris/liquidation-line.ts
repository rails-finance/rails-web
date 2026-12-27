// Where a CDP can be liquidated: a collateral ratio under 115%, in either of
// the market's modes (rails-ops TO-DO-polaris-scoping.md section 5). The ratio
// is the contract's getICR(id), whose debt includes what has built up since
// the last event, so the fall is stated from the live read alone.

/** The ratio the USDp cdpManager's liquidation check compares with, a constant
 *  of its bytecode. */
export const POLARIS_LIQUIDATION_RATIO = 1.15;

export type PolarisLiquidationLine =
  | { state: "drop"; drop: number; priceAt: number | null }
  | { state: "past" }
  /** The live MCR() is another figure than the one the check was read at. */
  | { state: "other-minimum"; mcr: number }
  | { state: "none" };

/** How far pETH can fall before `icr` reaches the line, and the price there. */
export function polarisLiquidationLine(read: {
  icr: number | null;
  mcr: number | null;
  pethInDebt: number | null;
}): PolarisLiquidationLine {
  const { icr, mcr, pethInDebt } = read;
  if (mcr != null && Math.abs(mcr - POLARIS_LIQUIDATION_RATIO) > 1e-9) return { state: "other-minimum", mcr };
  if (icr == null || mcr == null || !(icr > 0)) return { state: "none" };
  if (icr < mcr) return { state: "past" };
  return { state: "drop", drop: 1 - mcr / icr, priceAt: pethInDebt != null ? (pethInDebt * mcr) / icr : null };
}
