// The words of Morpho's position overview (the first view): one market,
// a collateral and a loan token, liquidated at the market's LLTV.

import { HEALTH_FACTOR_TIP, MORPHO_TERMS } from "@/lib/morpho/terms";

export const MORPHO_FIRST_VIEW = {
  protocolTip:
    "Morpho Blue lends in isolated markets: each pairs one collateral with one loan token, at a liquidation LTV fixed when the market was created.",
  marketTip: (market: string) =>
    `Each Morpho Blue market is separate, with its own rates and ${MORPHO_TERMS.lltv}. This position is in ${market}.`,
  glance: "At a glance",
  glanceTip: "The collateral's value in blue and the debt in green, on one scale, both in the loan token.",
  glanceTipLltv: (lltv: string) =>
    `The collateral's value in blue and the debt in green, on one scale, both in the loan token. The orange mark is the market's ${MORPHO_TERMS.lltv}, ${lltv}: when the debt reaches it, the position can be liquidated.`,
  /** After the card's own tip on each figure. */
  collateralMore: "Anyone can add to it; another account can withdraw it only with the owner's on-chain authorization.",
  collateralPt:
    "A PT redeems for up to one unit of its accounting asset at maturity and trades below that until then, so its oracle price rises.",
  debtMore:
    "It is recorded as borrow shares, and interest raises what each share owes. Anyone can repay it; another account can borrow more only with the owner's on-chain authorization.",
  healthTip: `${HEALTH_FACTOR_TIP} The oracle was chosen when the market was created.`,
  borrowRateCost: (cost: string, loan: string) => `At this rate the debt costs about ${cost} ${loan} a year.`,
  outcome: "Outcome",
  liquidatedTip:
    "Liquidators seized collateral from this position once its debt passed the market's LLTV, so its outcome is Liquidated. A liquidator can repay any part of the debt, so one seizure need not empty the position.",
  peakCollateralTip: "The highest collateral balance, replayed from the position's events.",
  peaksApart: "The peak debt can be from another event.",
  peakPrincipalTip: "The highest of what was borrowed less what was repaid, replayed from the position's events.",
  ended: {
    repaid:
      "This position on Morpho Blue ({market}) was closed on {ended}, its debt repaid and its collateral withdrawn. The most it held was {coll} and the most it owed was {debt}.",
    /** Liquidated in part on a day the page has not read, then closed: the
     *  note says what followed. */
    closed:
      "This position on Morpho Blue ({market}) was closed on {ended}. The most it held was {coll} and the most it owed was {debt}.",
    liquidated:
      "This position on Morpho Blue ({market}) was liquidated on {ended}. The most it held was {coll} and the most it owed was {debt}.",
  },
  /** Liquidated in part, then emptied by its owner. */
  thenClosed: (text: string, sameDay: boolean) =>
    text.replace(
      "was closed on {ended}",
      sameDay ? "was liquidated and then closed on {ended}" : "was liquidated on {liquidated} and closed on {ended}",
    ),
  /** The live read finds nothing where the index's row is open. */
  empty: "This position on Morpho Blue ({market}) holds nothing at the block this page is read at.",
  /** Open for a supply the live read has not given. */
  noBorrowing: "This position on Morpho Blue ({market}) has no collateral and no debt.",
  /** Closed with nothing ever borrowed. */
  endedNoDebt:
    "This position on Morpho Blue ({market}) was closed on {ended}, its collateral withdrawn. The most it held was {coll}, and it never borrowed.",
  /** An ended summary where the position had closed before: its peaks are of
   *  the last time it was open. */
  sinceReopened: (text: string) =>
    text
      .replace("The most it held", "Since it last opened on {opened}, the most it held")
      .replace("it never borrowed", "it did not borrow"),
  openFor: "Open for",
  openForTip:
    "From the position's first event to the event that left it holding nothing, over each time it was open. A new deposit by the wallet in this market reopens it.",
  openForLastTip:
    "From the event that last opened the position to the event that left it holding nothing. A new deposit by the wallet in this market reopens it.",
  unread: "The page has not read the position's whole history, so this figure is not shown.",
  supplied: "Supplied",
  suppliedTip: (loan: string) => `The ${loan} this position has lent to the market, including the interest earned.`,
  supplyRateTip:
    "What the market's lenders earn now, read live from the market: its borrow rate times utilization, less the market's fee, compounded over a year.",
  roomNoDebtTip: "How much the position can borrow: the collateral's value at the market's oracle times the LLTV.",
  status: { open: "Open", closed: "Closed", liquidated: "Liquidated", unread: "Not loaded" },
  copyMarket: "Copy the market ID",
  openMarket: "Open the market",
  openMarketNote: "The market's page on Rails",
} as const;
