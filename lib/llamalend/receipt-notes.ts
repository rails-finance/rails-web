// What a figure of LlamaLend's explorer is, in words that hold no values. A
// loan's collateral sits in price bands of its market's AMM, which converts it
// to the borrowed token as the price falls through them; collateral earns
// nothing. What is said of every protocol is in lib/shared/event-notes.ts.
// scripts/test/lending-receipt-notes.test.mjs.

import type { ReceiptNote } from "@/components/shared/provenance";
import { eventNotes } from "../shared/event-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

const NOT_CONVERTED = "Any of it the AMM has converted is not counted.";
const DONE = "once this event was done";
const BEFORE = "at the start of this event's block";
const AHEAD = "just before this event";

/** What the position stood at at one point; `at` names it. */
const after = (at: string) =>
  note({
    collateralAfter: { says: `The collateral in the position ${at}. ${NOT_CONVERTED}` },
    convertedAfter: { says: `What the AMM held for the position ${at}, converted from its collateral.` },
    debtAfter: { says: `The debt on the position ${at}, with the interest charged up to then.` },
    healthAfter: { says: `The position's health ${at}. Below zero, anyone could liquidate it.` },
    firstBand: {
      says: `The collateral's price at the top of the position's bands ${at}. Below it, the AMM converts the collateral.`,
    },
    bandPrices: { says: `The collateral's prices at the top and the bottom of the position's bands ${at}.` },
    bands: { says: `The price bands the position's collateral was spread over ${at}.` },
  });

/** The figures after a block that holds more than one of the position's events. */
export const LLAMALEND_BLOCK_NOTES = {
  ...after("at the end of this event's block"),
  ...note({
    change: { says: "The figure at the end of this event's block, less the figure at the start of it." },
  }),
};

export const LLAMALEND_EVENT_NOTES = {
  ...eventNotes("llamalend"),
  ...after(DONE),
  ...note({
    collateralBefore: { says: `The collateral in the position ${BEFORE}. ${NOT_CONVERTED}` },
    collateralAhead: { says: `The collateral in the position ${AHEAD}. ${NOT_CONVERTED}` },
    convertedBefore: { says: `What the AMM held for the position ${BEFORE}, converted from its collateral.` },
    debtBefore: { says: `The debt on the position ${BEFORE}, with the interest charged up to then.` },
    debtAhead: { says: `The debt on the position ${AHEAD}, with the interest charged up to then.` },
    healthBefore: { says: `The position's health ${BEFORE}. Below zero, anyone could liquidate it.` },
    healthStart: {
      says: "The position's health at the start of this event's block. Below zero, anyone could liquidate it.",
    },
    healthGone: { says: "This event ended the loan, so the position has no health after it." },
    firstBandBefore: {
      says: `The collateral's price at the top of the position's bands ${BEFORE}. Below it, the AMM converts the collateral.`,
    },
    bandPricesBefore: { says: `The collateral's prices at the top and the bottom of the position's bands ${BEFORE}.` },
    bandsBefore: { says: `The price bands the position's collateral was spread over ${BEFORE}.` },
    discountBefore: { says: `The part of the collateral's value the position's health left out ${BEFORE}.` },
    discount: {
      says: "The part of the collateral's value the position's health leaves out. The market stores it on the loan each time the loan changes.",
    },
    soldSince: {
      says: "The collateral the AMM converted and did not buy back between the event before this one and this one.",
    },
    chargedSince: { says: "The interest the debt was charged between the event before this one and this one." },
    heldWorth: {
      says: "What the position held was worth in the borrowed token, at the price in its row. What the AMM had converted from the collateral is in it.",
    },
    heldUsdWorth: {
      says: "What the position held was worth, at the price in its row. What the AMM had converted from the collateral is in it.",
    },
    cleared: { says: "The debt this liquidation took off the position." },
    seized: { says: "The collateral this liquidation took from the position." },
    selfCleared: { says: "The debt the owner cleared by liquidating the position themselves." },
    selfTaken: { says: "The collateral the owner took out by liquidating the position themselves." },
    liquidatorCleared: { says: "The debt this account cleared by liquidating someone else's position." },
    liquidatorTook: { says: "The collateral this account received for liquidating someone else's position." },
    convertedTaken: {
      says: "What the AMM had converted from the collateral and this liquidation took. It goes towards the debt cleared first.",
    },
    seizedWorth: {
      says: "What this liquidation took was worth in the borrowed token: the collateral at the price the market's oracle gave at its block, and what the AMM had converted.",
    },
    premium: {
      says: "How much more this liquidation took than the debt it cleared, as a share of that debt.",
    },
    selfPremium: {
      says: "How much more the owner took out than the debt they cleared, as a share of that debt.",
    },
  }),
};

const LOAN = "over the position's latest loan";

export const LLAMALEND_POSITION_NOTES = note({
  collateral: { says: `The collateral in the position now. ${NOT_CONVERTED}` },
  debt: { says: "The debt on the position, with the interest charged up to the block it was read at." },
  collateralLast: { says: "The collateral in the position after its last event." },
  debtLast: { says: "The debt on the position after its last event. The interest charged since is not in it." },
  collateralEnded: { says: "The collateral in the position after its loan ended. An ended loan holds none." },
  worth: {
    says: "What the amount is worth in dollars, at the price the market's oracle gives. One crvUSD is counted as one dollar.",
  },
  converted: { says: "What the AMM holds for the position now, converted from its collateral. It backs the debt too." },
  lost: { says: "The collateral sold in soft-liquidation and not bought back." },
  sold: { says: "The collateral the AMM has sold and not bought back. It holds the converted amount in its place." },
  bandTop: {
    says: "The collateral's price at the top of the position's bands. Below it, the AMM converts the collateral to the borrowed token.",
  },
  bandBottom: {
    says: "The collateral's price at the bottom of the position's bands. Below it, the AMM has converted all of the collateral.",
  },
  oraclePrice: { says: "The price the market's oracle gives for the collateral now, in the borrowed token." },
  bandRatio: {
    says: "The collateral's price now over the price at the top of the position's bands. Below one, the price is in the bands or under them.",
  },
  fall: { says: "How far the collateral's price can fall before the AMM starts to convert the collateral." },
  health: {
    says: "How far what the position holds covers its debt, after the discount the market takes off. Below zero, anyone can liquidate the position.",
  },
  seizable: {
    says: "What a liquidation of the whole loan would take: the collateral at the price the market's oracle gives, and what the AMM has converted.",
  },
  bandCount: { says: "How many price bands the collateral is spread over. More bands convert it more gradually." },
  peakCollateral: { says: `The most collateral the position held just before or just after an event ${LOAN}.` },
  peakDebt: {
    says: `The most debt the position owed just before or just after an event ${LOAN}, with the interest up to then.`,
  },
  lifePaid: { says: `The interest paid ${LOAN}: what was cleared beyond what was borrowed.` },
  lifeSeized: {
    says: `What liquidations took ${LOAN}: collateral, and what the AMM had converted from it.`,
  },
  lifeCleared: { says: `The debt liquidations took off the position ${LOAN}.` },
});

/** A market's terms, as governance changed them. */
export const LLAMALEND_SETTING_NOTES = note({
  loanDiscount: {
    says: "The part of the collateral's value a new loan in this market can't borrow against, from this change until the next.",
  },
  liquidationDiscount: {
    says: "The part of the collateral's value that health leaves out, from this change until the next. A position takes it the next time its loan changes.",
  },
  policy: { says: "What sets the market's borrow rate, from this change until the next." },
});

/** The figures of a market, all its loans together, and of the roster. */
export const LLAMALEND_MARKET_NOTES = note({
  market: { says: "Which market this is: one collateral, against one borrowed token." },
  debt: { says: "What all the loans in this market owe together, interest included." },
  available: { says: "How much more can be borrowed from this market now, by all its loans together." },
  supplied: { says: "What lenders have put into this market: what is borrowed, and what is still there to borrow." },
  ceiling: { says: "The most crvUSD this market may lend. Curve's governance sets it." },
  utilisation: { says: "How much of what lenders have put into this market is borrowed." },
  utilisationOfCeiling: { says: "How much of the most this market may lend is borrowed." },
  borrowRate: {
    says: "What borrowing here costs over a year at the present rate, with no interest on the interest.",
  },
  chargedRate: {
    says: "What loans here are charged over a year until the next loan changes, when the market takes up its new rate.",
  },
  supplyRate: {
    says: "What lending here pays over a year at the present rate, with no interest on the interest.",
  },
  curve: {
    says: "How the borrow rate follows how much of the market is borrowed: from its lowest, with nothing borrowed, to its highest, with everything borrowed.",
  },
  amplification: { says: "How narrow the market's price bands are. The higher it is, the narrower each band." },
  loanDiscount: { says: "The part of the collateral's value a new loan in this market can't borrow against." },
  liquidationDiscount: {
    says: "The part of the collateral's value that health leaves out when a loan in this market is opened or changed.",
  },
  oraclePrice: { says: "The price the market's oracle gives for the collateral now, in the borrowed token." },
  loans: { says: "The loans open in this market now." },
  loansInAll: { says: "The loans open now, across every market." },
  loansInGroup: { says: "The loans open now, across the markets in this group." },
  debtInAll: {
    says: "What all the loans owe, interest included, across the markets that lend crvUSD. Markets that lend another token are not in it.",
  },
  debtInGroup: { says: "What all the loans owe, interest included, across the markets in this group." },
});

/** The columns of the listing, and of the wallet page's table. */
export const LLAMALEND_TABLE_NOTES = note({
  collateral: {
    says: "What the position held when the list was last refreshed: its collateral, and anything the AMM had converted from it.",
  },
  debt: { says: "The debt on the position after its last event. The interest charged since is not in it." },
});
