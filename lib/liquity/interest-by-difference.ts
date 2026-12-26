// A Trove's interest and management fees by the difference method. Import-free,
// so the unit tests load it.

/** The lifetime debt figures the difference reads (`calculateEconomicsFromEvents`). */
export interface DebtLedger {
  position: { totalBorrowed: number; totalRepaid: number };
  costs: { totalUpfrontFees: number };
  redemption: { totalDebtCleared: number } | null;
  liquidation?: { totalDebtCleared: number } | null;
}

/** Everything repaid, redeemed, liquidated or still `owed`, less the
 *  principal borrowed and the upfront fees; never below zero. */
export function interestByDifference(ledger: DebtLedger, owed = 0): number {
  return Math.max(
    0,
    ledger.position.totalRepaid +
      (ledger.redemption?.totalDebtCleared ?? 0) +
      (ledger.liquidation?.totalDebtCleared ?? 0) +
      owed -
      ledger.position.totalBorrowed -
      ledger.costs.totalUpfrontFees,
  );
}
