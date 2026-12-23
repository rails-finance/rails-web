// The words of Morpho's position overview (the first view): one market,
// a collateral and a loan token, liquidated at the market's LLTV.

import { MORPHO_TERMS } from "@/lib/morpho/terms";

export const MORPHO_FIRST_VIEW = {
  protocolTip:
    "Morpho lends in isolated markets: each pairs one collateral with one loan token, at a liquidation LTV fixed when the market was created.",
  marketTip: (market: string) =>
    `Each Morpho market is separate, with its own rates and ${MORPHO_TERMS.lltv}. This position is in ${market}.`,
  glance: "At a glance",
  glanceTip: "The collateral's value in blue and the debt in green, on one scale, both in the loan token.",
  glanceTipLltv: (lltv: string) =>
    `The collateral's value in blue and the debt in green, on one scale, both in the loan token. The orange mark is the market's ${MORPHO_TERMS.lltv}, ${lltv}: when the debt reaches it, the position can be liquidated.`,
  outcome: "Outcome",
  ended: {
    closed:
      "This position on Morpho ({market}) was closed on {ended}. At its peak it held {coll} against {debt} of debt.",
    liquidated:
      "This position on Morpho ({market}) was liquidated on {ended}. At its peak it held {coll} against {debt} of debt.",
  },
  openFor: "Open for",
  openForTip: "From the position's first event to the event that left it holding nothing.",
  unread: "The page has not read the position's whole history, so this figure is not shown.",
} as const;
