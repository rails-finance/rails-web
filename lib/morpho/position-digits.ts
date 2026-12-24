// A live Morpho position's worth, debt and room to borrow in every digit, from
// the integers its chain read already answers. Morpho Blue's own arithmetic
// (`_isHealthy`), the share math shared with lib/lido-lend/head.ts.

import type { MorphoChainPositionResponse } from "../api/fetch-morpho-position";
import { toAssetsUp, wMulDown } from "../lido-lend/head";
import { digitsOf, integerDigits } from "../shared/figure-receipt";
import { doubleHolds } from "../shared/price-operand";
import type { DecimalSum } from "../utils/format";
import { decimalProduct, toPlainDecimal } from "../utils/format";

const ZERO = BigInt(0);
/** The places of `oracle.price()`: 36 more than the loan token's less the collateral's. */
const ORACLE_PLACES = 36;
const ORACLE_SCALE = BigInt(10) ** BigInt(ORACLE_PLACES);

export interface MorphoPositionDigits {
  collateralValue?: DecimalSum;
  debt?: DecimalSum;
  maxBorrow?: DecimalSum;
  /** The most it can borrow less its debt. */
  room?: DecimalSum;
}

type Read = Pick<
  MorphoChainPositionResponse,
  | "collateralRaw"
  | "oraclePriceRaw"
  | "borrowSharesRaw"
  | "totalBorrowAssetsRaw"
  | "totalBorrowSharesRaw"
  | "lltv"
  | "loanDecimals"
  | "collateralValue"
  | "currentDebt"
  | "maxBorrow"
>;

/** Each figure is absent where the read lacks an integer it needs, or where
 *  the integers give another figure than the read's. */
export function morphoPositionDigits(c: Read): MorphoPositionDigits {
  const shares = BigInt(c.borrowSharesRaw);
  const debtRaw =
    shares > ZERO ? toAssetsUp(shares, BigInt(c.totalBorrowAssetsRaw), BigInt(c.totalBorrowSharesRaw)) : ZERO;
  const debt = digitsOf(c.currentDebt, integerDigits(debtRaw, c.loanDecimals));
  if (c.oraclePriceRaw == null) return { debt };
  const worth = BigInt(c.collateralRaw) * BigInt(c.oraclePriceRaw);
  const collateralValue = digitsOf(c.collateralValue, integerDigits(worth, ORACLE_PLACES + c.loanDecimals));
  const lltv = doubleHolds(c.lltv) ? decimalProduct([toPlainDecimal(c.lltv), "1000000000000000000"]) : null;
  if (lltv == null) return { debt, collateralValue };
  const maxRaw = wMulDown(worth / ORACLE_SCALE, BigInt(lltv));
  const maxBorrow = digitsOf(c.maxBorrow, integerDigits(maxRaw, c.loanDecimals));
  const room = debt && maxBorrow && integerDigits(maxRaw > debtRaw ? maxRaw - debtRaw : ZERO, c.loanDecimals);
  return { debt, collateralValue, maxBorrow, room };
}
