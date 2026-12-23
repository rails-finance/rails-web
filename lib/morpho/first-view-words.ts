// The words of Morpho's position overview (the first view): one market,
// a collateral and a loan token, liquidated at the market's LLTV.

import { MORPHO_TERMS } from "@/lib/morpho/terms";

export const MORPHO_FIRST_VIEW = {
  protocolTip:
    "Morpho Blue lends in isolated markets: each pairs one collateral with one loan token, at a liquidation LTV fixed when the market was created.",
  marketTip: (market: string) =>
    `Each Morpho Blue market is separate, with its own rates and ${MORPHO_TERMS.lltv}. This position is in ${market}.`,
  glance: "At a glance",
  glanceTip: "The collateral's value in blue and the debt in green, on one scale, both in the loan token.",
  glanceTipLltv: (lltv: string) =>
    `The collateral's value in blue and the debt in green, on one scale, both in the loan token. The orange mark is the market's ${MORPHO_TERMS.lltv}, ${lltv}: when the debt reaches it, the position can be liquidated.`,
  outcome: "Outcome",
  ended: {
    closed:
      "This position on Morpho Blue ({market}) was closed on {ended}. The most it held was {coll} and the most it owed was {debt}.",
    liquidated:
      "This position on Morpho Blue ({market}) was liquidated on {ended}. The most it held was {coll} and the most it owed was {debt}.",
  },
  /** Closed with nothing ever borrowed. */
  endedNoDebt:
    "This position on Morpho Blue ({market}) was closed on {ended}. The most it held was {coll}, and it never borrowed.",
  openFor: "Open for",
  openForTip: "From the position's first event to the event that left it holding nothing, over each time it was open.",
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
