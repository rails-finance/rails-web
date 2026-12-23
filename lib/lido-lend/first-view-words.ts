// The words of a Lido Lend position's overview (the first view): an account in
// one market, borrowing WETH against wstETH, or supplying WETH directly or
// through the market's lender vault.

import { MORPHO_TERMS } from "../morpho/terms";

type Ended = "liquidated" | "settled" | "closed";

export const LIDO_LEND_FIRST_VIEW = {
  protocolTip:
    "Lido Lend lends WETH against wstETH on a fork of Morpho Blue. Each market has a controller that delays new collateral before it backs borrowing.",
  marketTip: (market: string) =>
    `This position is in the ${market} market, at the market's rate and ${MORPHO_TERMS.lltv}.`,
  glance: "At a glance",
  glanceTip: "The collateral's value in blue and the debt in green, on one scale, both in WETH.",
  glanceTipLltv: (lltv: string) =>
    `The collateral's value in blue and the debt in green, on one scale, both in WETH. The orange mark is the market's ${MORPHO_TERMS.lltv}, ${lltv}: when the debt passes it, anyone can liquidate the position.`,
  /** An open supply's summary. */
  supplied: "This position on Lido Lend ({market}) has {amount} supplied, interest included.",
  inVault: "This position on Lido Lend ({market}) has {amount} in the market's lender vault, interest included.",
  /** After an open borrow position's shared summary. */
  fall: "The oracle's wstETH price would have to fall {fall} for anyone to be able to liquidate it.",
  past: `It is past the market's ${MORPHO_TERMS.lltv}, so anyone can liquidate it.`,
  supplyApy: "Supply APY",
  supplyApyTip:
    "What the market's lenders earn now: its borrow rate times the share lent out, less the market's fee, compounded over a year.",
  earned: "Interest earned",
  earnedTip: "What was taken out and what the supply is worth now, less what was put in.",
  earnedEndedTip: "What was taken out less what was put in. A settlement counts at the debt it cancelled.",
  peakVault: "Peak in the vault",
  outcome: "Outcome",
  outcomeTip: {
    liquidated:
      "A liquidator took collateral from this position once its debt passed the market's LLTV, so its outcome is Liquidated.",
    settled:
      "A settlement cancels a lender's supply against a borrower's debt and pays the lender in the borrower's collateral. One took part of this position, so its outcome is Settled.",
    closed: undefined,
  } satisfies Record<Ended, string | undefined>,
  /** How a borrow position ended; {how} opens each. */
  how: {
    liquidation: "This position on Lido Lend ({market}) was liquidated on {ended}.",
    settlement: "This position on Lido Lend ({market}) was closed by a settlement on {ended}.",
    closed: "This position on Lido Lend ({market}) was closed on {ended}.",
    liquidatedThenClosed: "This position on Lido Lend ({market}) was liquidated on {liquidated} and closed on {ended}.",
    unread: {
      liquidated: "This position on Lido Lend ({market}) ended on {ended} after a liquidation.",
      settled: "This position on Lido Lend ({market}) ended on {ended} after a settlement.",
      closed: "This position on Lido Lend ({market}) was closed on {ended}.",
    } satisfies Record<Ended, string>,
  },
  most: {
    borrow: "The most it held was {coll} and the most it owed was {debt}.",
    noDebt: "The most it held was {coll}, and it did not borrow.",
    lend: "The most it had supplied was {supplied}.",
    vault: "The most it had in the market's lender vault was {supplied}.",
  },
  sinceReopened: (text: string) => `Since it last opened on {opened}, ${text[0].toLowerCase()}${text.slice(1)}`,
  unstated: "an unstated amount",
  openFor: "Open for",
  openForTip: "From the position's first event to the event that left it holding nothing.",
  openForLastTip: "From the event that last opened the position to the event that left it holding nothing.",
  paid: "Interest paid",
  paidTip: "What repayments, settlements and liquidations cleared beyond what was borrowed.",
  taken: "Collateral taken",
  takenTip: "The wstETH liquidators and settling lenders took from the position.",
  cleared: "Debt cleared",
  clearedTip: "The debt liquidators repaid and settling lenders cancelled.",
  paidInCollateral: "Paid in wstETH",
  paidInCollateralTip: "The collateral settlements paid out for this supply.",
  unread: "The page has not read the position's whole history, so this figure is not shown.",
  unlisted: "The events listed here do not show the position ending, so this figure is not shown.",
  liquidatedOnce: (date: string) => `It was liquidated in part on ${date}.`,
  liquidatedOften: (n: number, date: string) => `It has been liquidated in part ${n} times, last on ${date}.`,
  endedBorrowing: (date: string) => `Its borrowing ended in a liquidation on ${date}.`,
  liquidatedSome: "It has been liquidated.",
  /** `when` as `earlierTimes` words them. */
  before: (when: string) => `Before it last opened it was liquidated ${when}.`,
  /** The account's borrowing, where the overview tells another side. */
  borrowingLiquidated: (when: string) => `The account's borrowing in this market was liquidated ${when}.`,
  borrowingLiquidatedUndated: "The account's borrowing in this market has been liquidated.",
  settledPart: (n: number, coll: string, debt: string, date: string) =>
    `${n === 1 ? "A lender has" : `Lenders have ${n} times`} settled against it, taking ${coll} for ${debt} of its debt, ${n === 1 ? "" : "last "}on ${date}.`,
  badDebt: (amount: string) => `A liquidation left ${amount} of bad debt, which the market's lenders bore.`,
  alsoSupplied: (amount: string) => `The account also has ${amount} supplied to the market.`,
  alsoVault: (amount: string) => `The account also has ${amount} in the market's lender vault.`,
  vaultShares: "shares",
  banned:
    "The market's guardians have banned the account: it cannot borrow, and its activating collateral stays inactive.",
  nextToSettle: "It is next in the settlement queue: a lender's settlement reaches it first.",
} as const;
