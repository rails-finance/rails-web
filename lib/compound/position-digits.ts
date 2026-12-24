// A live Comet account's borrow cap, liquidation point and debt value in every
// digit, from the balances' integers and the prices and factors the read
// answers. A Comet's prices have 8 places and its factors a few, so their
// doubles hold every digit.

import type { CompoundMarketChainResponse } from "../api/fetch-compound-position";
import { digitsOf, digitsSum, negated } from "../shared/figure-receipt";
import { doubleHolds } from "../shared/price-operand";
import type { DecimalSum } from "../utils/format";
import { decimalProduct, formatUnitsExact, toPlainDecimal } from "../utils/format";

export interface CompoundPositionDigits {
  liquidationPoint?: DecimalSum;
  /** The borrow cap less the debt's value. */
  room?: DecimalSum;
}

const plain = (n: number): string | null => (doubleHolds(n) ? toPlainDecimal(n) : null);

const product = (parts: (string | null)[]): string | null => {
  const held = parts.filter((p) => p != null);
  return held.length === parts.length ? decimalProduct(held) : null;
};

/** In base tokens. Absent where the base price is not 1: the figure is then a
 *  division that need not end. */
export function compoundPositionDigits(c: CompoundMarketChainResponse): CompoundPositionDigits {
  if (c.basePrice !== 1) return {};
  const weighed = (factor: "borrowCollateralFactor" | "liquidateCollateralFactor") =>
    digitsSum(
      c.collateral.map((a) => product([formatUnitsExact(a.balanceRaw, a.decimals), plain(a.price), plain(a[factor])])),
    );
  const cap = digitsOf(c.borrowCapacity, weighed("borrowCollateralFactor"));
  const debt = digitsOf(c.debtValue, { digits: formatUnitsExact(c.borrowBalanceRaw, c.baseDecimals) });
  const room = cap && debt && digitsSum([cap.digits, negated(debt.digits)]);
  return {
    liquidationPoint: digitsOf(c.liquidationCapacity, weighed("liquidateCollateralFactor")),
    room: room?.digits.startsWith("-") ? { digits: "0" } : room,
  };
}
