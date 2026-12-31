// The words of a LlamaLend position's overview (the first view): one market,
// one collateral held in the market's AMM, one borrowed token. The AMM
// converts the collateral inside the position's bands; health below 0 lets
// anyone liquidate it.

import { printCount } from "../shared/plural.ts";

export const LLAMALEND_FIRST_VIEW = {
  protocolTip:
    "LlamaLend is Curve's lending protocol. A position's collateral sits in price bands of its market's AMM, which converts it to the borrowed token as the price falls through them and back as it rises.",
  marketTip: (market: string) =>
    `Each LlamaLend market is separate, with its own collateral, borrowed token and rate. This position is in ${market}.`,
  glance: "At a glance",
  glanceTip: (borrowed: string) =>
    `What the position holds in blue and its debt in green, on one scale, in ${borrowed} at the AMM's oracle price.`,
  glanceTipMark: (borrowed: string) =>
    `What the position holds in blue and its debt in green, on one scale, in ${borrowed} at the AMM's oracle price. The orange mark is the debt at which health reaches 0 at this price: past it, anyone may liquidate the position.`,
  /** An open position part of whose collateral the AMM has converted, in
   *  place of the shared summary: both amounts back the debt. */
  partConverted:
    "This position on LlamaLend ({market}) holds {coll} and {converted} the AMM converted from it{together}, against {debt} of debt.",
  allConverted:
    "This position on LlamaLend ({market}) holds {converted}, all of its {asset} converted by the AMM, against {debt} of debt.",
  together: ", worth {total} together",
  health: " Its health is {health}.",
  /** After the summary: where the price stands against the bands. */
  above: "The price would have to fall {fall} for the AMM to start converting its collateral.",
  inside: "The price is inside its bands, so the AMM is converting its collateral.",
  below: "The price is below its bands, so the AMM has converted all of its collateral.",
  belowBands: "The price is below its bands.",
  unstated: "an unstated amount",
  outcome: "Outcome",
  liquidatedTip:
    "Liquidators closed at least part of this loan once its health fell below 0, so its outcome is Liquidated. A liquidation can take part of a loan, and its owner can repay the rest.",
  ended: {
    repaid:
      "This position on LlamaLend ({market}) was closed on {ended}, its debt repaid. The most it held was {coll} and the most it owed was {debt}.",
    liquidated:
      "This position on LlamaLend ({market}) was liquidated on {liquidated}. The most it held was {coll} and the most it owed was {debt}.",
    /** A partial liquidation, then the owner repaid the rest. */
    liquidatedThenClosed:
      "This position on LlamaLend ({market}) was liquidated on {liquidated} and closed on {ended}. The most it held was {coll} and the most it owed was {debt}.",
    /** The history not read, or no listed event ends the loan. */
    closedUnread: "This position on LlamaLend ({market}) was closed on {ended}.",
    liquidatedUnread: "This position on LlamaLend ({market}) ended on {ended} after a liquidation.",
    closedUndated: "This position on LlamaLend ({market}) is closed. Its opening was not read.",
    liquidatedUndated: "This position on LlamaLend ({market}) was liquidated. Its opening was not read.",
  },
  /** An ended summary where the borrower had an earlier loan in the market:
   *  the sentence before says how long the last one was open, where its
   *  opening is `dated`. */
  sinceReopened: (text: string, dated: boolean) =>
    text.replace("The most it held", dated ? "In that time the most it held" : "On its last loan, the most it held"),
  /** What the days count from there (`endedOn`). */
  lastOpening: "its last loan was opened",
  openForTip: "From the event that opened the loan to the event that left no debt.",
  openForLastTip: "From the event that opened the borrower's last loan in this market to the event that left no debt.",
  paid: "Interest paid",
  paidTip: "What repayments and liquidations cleared beyond what was borrowed, over the loan.",
  seized: "Collateral seized",
  seizedTip:
    "What liquidators took from the position's bands: collateral, and the borrowed token the AMM had already converted some of it to.",
  cleared: "Debt cleared",
  clearedTip: "The debt liquidators repaid.",
  unread: "The page has not read the position's whole history, so this figure is not shown.",
  unended: "No event listed here leaves the loan without debt, so this figure is not shown.",
  liquidatedOnce: (date: string) => `It was liquidated in part on ${date}.`,
  liquidatedOften: (n: number, date: string) =>
    `It has been liquidated in part ${printCount(n)} times, last on ${date}.`,
  liquidatedTimes: (n: number) =>
    n === 1 ? "It has been liquidated once." : `It has been liquidated ${printCount(n)} times.`,
  /** An earlier loan's liquidations; `when` as `earlierTimes` words them. */
  before: (loans: number, when: string) =>
    loans === 1
      ? `An earlier loan by this borrower in the market was liquidated ${when}.`
      : `Earlier loans by this borrower in the market were liquidated ${when}.`,
} as const;
