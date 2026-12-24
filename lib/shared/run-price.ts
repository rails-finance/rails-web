// A run card's effective price (components/shared/timeline-run-card.tsx,
// ui-jobs 1013): the debt an adverse run cleared divided by the collateral it
// took. Drawn only where the run took one collateral asset against one debt,
// and never where the family turns it off (Compound V2's and V3's
// liquidations). It is in dollars where the app's off-par rule takes the
// debt's face for $1 (`isDollarStable`), and in the debt's token on every
// other. Pure, so the tests read the words the card prints.

import { isDollarStable } from "@/lib/shared/usd-display";

/** The line's words, before and after the figure. */
export const RUN_PRICE_WORDS = { price: "The debt cleared at an effective", per: "per" };

/** The leg priced as the debt. */
const DEBT_VERB = /^(cleared|repaid|repay|debt)/i;
/** Any leg on the debt side (the card's DEBT_LEG): the debt cleared, repaid,
 *  written off, or what an auction raised against it. Every other leg is
 *  collateral taken. */
const DEBT_SIDE = /^(cleared|repaid|repay|debt|liquidators repaid|written off|raised)/i;

export interface RunPriceLeg {
  verb: string;
  value: number;
  symbol: string;
  /** Members the sum leaves out. */
  unread?: number;
}

/** The run's debt and collateral legs and the price between them, or null
 *  where the line is not drawn. */
export function runEffectivePrice<L extends RunPriceLeg>(
  legs: readonly L[],
): { debt: L; coll: L; price: number } | null {
  const debts = legs.filter((a) => DEBT_VERB.test(a.verb));
  const colls = legs.filter((a) => !DEBT_SIDE.test(a.verb));
  if (debts.length !== 1 || colls.length !== 1) return null;
  const [debt] = debts;
  const [coll] = colls;
  // A sum with an event left out states no price.
  if (!(coll.value > 0) || debt.unread || coll.unread) return null;
  return { debt, coll, price: debt.value / coll.value };
}

/** The figure as the card and `runPriceWords` print it: "$3,120", "$1.23" or
 *  "$0.0004213" on a dollar debt, "3,000 fxUSD" on any other. Whole units from
 *  1,000, two decimals from 1, four figures below. */
export function runPriceFigure(p: { price: number; debt: Pick<RunPriceLeg, "symbol"> }): string {
  const { price } = p;
  // The band is the rounded figure's, so none prints as the next one's: four
  // figures round to 1 from 0.99995.
  const cents = Math.round(price * 100) / 100;
  const digits =
    cents >= 1000
      ? { maximumFractionDigits: 0 }
      : price >= 0.99995
        ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
        : { maximumSignificantDigits: 4 };
  const figure = price.toLocaleString("en-US", digits);
  return isDollarStable(p.debt.symbol) ? `$${figure}` : `${figure} ${p.debt.symbol}`;
}

/** The whole line: "The debt cleared at an effective $3,120 per WETH." */
export function runPriceWords(p: { price: number; debt: RunPriceLeg; coll: RunPriceLeg }): string {
  return `${RUN_PRICE_WORDS.price} ${runPriceFigure(p)} ${RUN_PRICE_WORDS.per} ${p.coll.symbol}.`;
}
