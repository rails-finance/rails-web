// What a loan's AMM bands hold in dollars: the collateral at the AMM's oracle
// price, and the crvUSD the AMM has converted from it at $1. Both back the
// loan, so its Collateral figure is their sum. Only where the market borrows
// crvUSD; dependency-free.

import { centsOf, shownUsd } from "../shared/shown-usd";

export function llamalendHeldUsd(
  collateral: number | null,
  price: number | null,
  /** Null where the live read did not land: the collateral stands alone. */
  converted: number | null,
): number | null {
  const sold = converted != null && converted > 0 ? shownUsd(converted, 1) : 0;
  // Collateral wholly converted needs no price.
  if (collateral === 0 && sold > 0) return sold;
  return collateral != null && price != null ? centsOf(shownUsd(collateral, price) + sold) : null;
}
