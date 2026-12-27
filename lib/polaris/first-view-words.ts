// The words of a Polaris CDP's position overview (the first view).

import { againstHoldingShareText } from "./against-holding";

export const POLARIS_FIRST_VIEW = {
  protocolTip:
    "Polaris lends USDp and GOLDp against pETH. Each market sets its own interest rate, and its trades change every open position's collateral and debt.",
  marketTip: (stable: string, unit: string) => `The market that lends ${stable}, which tracks ${unit}.`,
  idTip: "The position's number in its market. The position is an NFT, and whoever holds it controls the position.",
  glance: "At a glance",
  glanceTip: "The collateral's value in blue and the debt in green, on one scale.",
  glanceTipMinimum:
    "The collateral's value in blue and the debt in green, on one scale. The orange mark is where the collateral ratio falls to the minimum: under it the position can be liquidated.",
  minimum: "Minimum ratio",
  collateralTip:
    "The pETH backing the debt, with the position's share of the market's trades and rewards since its last event.",
  debtTip: (stable: string) =>
    `The ${stable} owed, with interest and the position's share of the market's trades since its last event.`,
  debtNoneTip: "Nothing is owed. A Polaris position can hold collateral with no debt.",
  owedTip: (stable: string) => `Gains took the debt below zero. The next event mints this ${stable} to the holder.`,
  /** The debt's parts, under its tip. */
  recorded: "At the last event",
  interest: "Interest since",
  stabilityGain: "Stability gain since",
  marketShare: "Share of the market's trades since",
  reward: "Reward since",
  /** The parts of "Not recorded yet", each in the stablecoin. */
  builtUp: {
    psm: "Share of the market's trades",
    reward: "Reward",
    interest: "Interest",
    stabilityGain: "Stability gain",
  },
  lastEventTip: (what: "pETH held" | "debt", on: string) =>
    `The ${what} after the last event, on ${on}. The live read did not answer, so what has built up since is not in it.`,
  ratioTip: "The collateral's value divided by the debt, as the market's contract works it out.",
  rate: "Interest rate",
  rateTip: "The yearly rate the market charges. It moves with the market.",
  rateNoneTip:
    "The yearly rate the market charges. The debt recorded at the last event is zero, so no interest is building up until the next event records what is owed now.",
  primaryRate: "Primary rate",
  secondaryRate: "Secondary rate",
  yearly: "A year at this rate",
  reserveToDebt: "Market's reserve against its debt",
  penalty: "Penalty if liquidated",
  setApart: "Set apart until it closes",
  drop: "Liquidates on a drop of",
  dropTip: (minimum: string) =>
    `How far the pETH price can fall before the collateral ratio reaches the ${minimum} minimum.`,
  dropPastTip: "The collateral ratio is under the minimum already.",
  dropOtherTip: (mcr: string, known: string) =>
    `The market gives ${mcr} as its minimum ratio. The liquidation check was read at ${known}, so this figure is not shown.`,
  dropPrice: "Liquidates at",
  dropPriceThen: "Liquidation price at the last event",
  priceNow: "pETH price now",
  equity: "Equity",
  equityTip: "The collateral's value at the market's pETH price, less the debt.",
  worth: "Collateral's value",
  equityMove: (sinceOpen: boolean) => (sinceOpen ? "Change since it opened" : "Change since the last event"),
  equityMoveTip: (sinceOpen: boolean) =>
    `Its change since the ${sinceOpen ? "opening" : "last event"} compares the market's pETH price then with the price now.`,
  fromPrice: "From the pETH price",
  fromBuiltUp: "From what has built up",
  holding: "Against holding pETH",
  holdingTip: (stable: string) =>
    `Compared with keeping the pETH deposited: the pETH held, withdrawn and left as surplus, with the ${stable} borrowed less repaid and still owed, at today's price.`,
  holdingShare: "Of the pETH deposited",
  holdingShareText: againstHoldingShareText,
  holdingBehind: "The page's events have not reached the position's latest one, so this figure is not shown.",
  pending: "Not recorded yet",
  pendingTip: (stable: string) =>
    `What has built up since the last event, as one figure in ${stable}. The next event adds it to the position.`,
  pendingNone: "Nothing has built up since the last event.",
  unread: "The live read did not answer, so this figure is not shown.",
  noPrice: "The market's price was not read, so this figure is not shown.",
  historyUnread: "The page has not read the position's whole history, so this figure is not shown.",
  outcome: "Outcome",
  openFor: "Open for",
  openForTip: "From the event that opened the position to the one that ended it.",
  interestCharged: "Interest charged",
  interestChargedTip: "The interest added to the debt over the position's life.",
  stabilityGains: "Stability gains",
  stabilityGainsTip: "The position's share of the interest the market charges, taken off its debt over its life.",
  seized: "Collateral seized",
  seizedTip: "The pETH the liquidation took from the position.",
  cleared: "Debt cleared",
  clearedTip: "The debt the liquidation took off the position.",
  surplus: "Left for the holder",
  surplusTip: "The pETH over the debt and the penalty, set aside for the holder to claim.",
  peakTip: (what: "coll" | "debt", stable: string, liquidationCounted: boolean) =>
    `The most ${what === "coll" ? "pETH the position held" : `${stable} the position owed`} after any event${
      liquidationCounted ? ", its liquidation included" : ""
    }.`,
  ended: {
    closed: "This {stable} position was closed on {ended}. At its peak it held {coll} against {debt} of debt.",
    closedNoDebt: "This {stable} position was closed on {ended}. At its peak it held {coll}, and it never borrowed.",
    liquidated:
      "This {stable} position was liquidated on {ended}, after its collateral ratio fell under the {minimum} minimum. At its peak it held {coll} against {debt} of debt.",
  },
  owedSummary:
    "This position on Polaris ({market}) holds {coll} of collateral. Its debt is below zero, so it is owed {owed}.",
} as const;
