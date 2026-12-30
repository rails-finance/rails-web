// What a figure of one Liquity V2 event is, beside the sentences it shares with
// V1 (lib/liquity/event-notes.ts): the rate, the LTV, the interest between
// events, the dollars of an event's rows and what a liquidated Trove passes on.

import { EVENT_NOTES } from "../liquity/event-notes.ts";

export const V2_EVENT_NOTES = {
  ...EVENT_NOTES,
  owedMovedLogged: {
    says: "What the Trove owed once this event was done, less what it owed after the event before this one. Any interest and fees between the two are in it.",
  },
  owedMovedApart: {
    says: "How much this event added to the Trove's debt, or took off it. Any fee the event charged, and any debt passed to the Trove, are not in it.",
  },
  owedJustBefore: {
    says: "What the Trove owed just before this event: its debt after the event before this one, and what that had built up since.",
  },
  interest: { says: "The interest the debt built up since the event before this one." },
  interestAndFee: {
    says: "What the debt built up since the event before this one: the interest, and the delegate's fee on top of it.",
  },
  rateLast: { says: "The yearly interest the Trove paid before this event." },
  rateAfter: { says: "The yearly interest the Trove pays from this event until it next changes." },
  delegateFee: { says: "What the delegate charges each year on the Trove's debt, on top of the interest." },
  yearlyInterest: {
    says: "What the interest would come to over a year if the rate and the debt stayed as this event left them.",
  },
  yearlyFee: {
    says: "What the delegate's fee would come to over a year if it and the debt stayed as this event left them.",
  },
  ltv: {
    says: "How much of the collateral's value the Trove owed once this event was done, at the price Liquity put on it at this event's block.",
  },
  ltvLast: {
    says: "How much of the collateral's value the Trove owed after the event before this one, at the price Liquity put on it at this event's block.",
  },
  changeSince: { says: "The figure after this event, less the figure after the event before this one." },
  liquidationPrice: {
    says: "The collateral price at which the Trove could be liquidated, with the collateral and debt this event left.",
  },
  maxLtv: { says: "Anyone can liquidate a Trove in this branch once its LTV is above this. It never changes." },
  criticalRatio: {
    says: "Borrowing in the branch is limited while its total ratio is below this. It never changes.",
  },
  heldUsdBefore: {
    says: "What the collateral was worth just before this event, at the price Liquity used for the event.",
  },
  heldUsdLast: {
    says: "What the collateral was worth after the event before this one, at the price then.",
  },
  heldUsdMoved: {
    says: "What the collateral was worth after this event, less its worth before and that of any passed in from liquidated Troves.",
  },
  marketMove: {
    says: "How much the collateral held since the event before this one gained or lost in value as its price changed.",
  },
  inDollars: { says: "The same amount in dollars, with each BOLD counted at one dollar." },
  liquidationTaken: {
    says: "The Trove's collateral, less what the liquidation left over for the owner to claim.",
  },
  liquidationLeftUnread: {
    says: "The collateral that left the Trove as it was liquidated. How much was set aside for the owner was not read.",
  },
  liquidationSurplus: {
    says: "The collateral left over after the liquidation covered the debt and its penalty. It was set aside for the owner to claim.",
  },
  heldUsdTaken: {
    says: "What the collateral the liquidation took was worth, at the price the liquidation used.",
  },
  heldUsdSurplus: {
    says: "What the collateral set aside for the owner was worth, at the price the liquidation used.",
  },
  heldPassed: { says: "Collateral passed to the Trove from liquidated Troves, recorded at this event." },
  owedPassed: { says: "Debt passed to the Trove from liquidated Troves, recorded at this event." },
  heldPassedUsd: {
    says: "What the collateral passed to the Trove was worth, at the price Liquity put on it at this event's block.",
  },
  leftAfterRedemption: {
    says: "The collateral still in the Trove once the redemption had cleared its debt. The owner can claim it by closing the Trove.",
  },
  gas: { says: "What the gas for this event's transaction cost." },
  gasOfRun: { says: "What the gas for these transactions cost.", working: "the gas of each transaction, added up" },
  passedTo: { says: "The account the Trove was passed to." },
  cameFrom: { says: "The account the Trove came from." },
  redeemer: { says: "The account that sent the transaction this redemption is in." },
};
