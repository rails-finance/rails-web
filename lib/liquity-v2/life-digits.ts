// What a Trove's redemptions and liquidation moved, from the integers of their
// TroveOperation logs. The page's floats of them are rounded for display, so a
// sum of those drifts from the logs' by cents.

import type { LiquityContext } from "../shared/types/protocols/liquity";
import { digitsSum, integerDigits, negated } from "../shared/figure-receipt";
import { addDecimal, type DecimalSum, toPlainDecimal } from "../utils/format";

/** The places the served surplus holds: its integer is not on the row. */
const SURPLUS_PLACES = 4;

export interface TroveLifeDigits {
  redeemed?: DecimalSum;
  redeemedColl?: DecimalSum;
  liquidated?: DecimalSum;
  /** The collateral the liquidations took, the surplus included. */
  taken?: DecimalSum;
  seized?: DecimalSum;
  surplus?: DecimalSum;
}

const move = (raw: string | undefined) =>
  raw != null && /^-?\d+$/.test(raw) ? negated(integerDigits(raw, 18).digits) : undefined;

/** `events`: one Trove's, whole. A sum is absent where a row lacks its
 *  integer, seized and surplus where a liquidation lacks its surplus. */
export function troveLifeDigits(events: readonly { context: { data: LiquityContext } }[]): TroveLifeDigits {
  const of = (operation: string) => events.map((e) => e.context.data).filter((c) => c.operation === operation);
  const [redemptions, liquidations] = [of("redeemCollateral"), of("liquidate")];
  const debt = (rows: LiquityContext[]) =>
    rows.length > 0 ? digitsSum(rows.map((c) => move(c.troveOperation?.raw?.debtChangeFromOperation))) : undefined;
  const surplus = liquidations.reduce<DecimalSum | null>(
    (sum, { liquidation }) => {
      if (!liquidation) return null;
      const left = liquidation.collSurplus;
      return sum && (left > 0 ? addDecimal(sum, toPlainDecimal(left), SURPLUS_PLACES) : sum);
    },
    { digits: "0" },
  );
  const coll = (rows: LiquityContext[]) =>
    rows.length > 0 ? digitsSum(rows.map((c) => move(c.troveOperation?.raw?.collChangeFromOperation))) : undefined;
  const taken = coll(liquidations);
  return {
    redeemed: debt(redemptions),
    redeemedColl: coll(redemptions),
    liquidated: debt(liquidations),
    taken,
    seized: (taken && surplus && addDecimal(taken, negated(surplus.digits)!, surplus.approx)) ?? undefined,
    surplus: surplus ?? undefined,
  };
}
