// What a figure of Morpho Blue's explorer is, in words that hold no values: a
// position's, its events', and a market's. A position is one account in one
// market, whose oracle prices the collateral in the loan asset, so no sentence
// speaks of dollars. What is said of every protocol is in
// lib/shared/event-notes.ts. scripts/test/morpho-receipt-notes.test.mjs.

import type { ReceiptNote } from "@/components/shared/provenance";
import { balanceNote, BORROWABLE_NOTE, eventNotes, peakNotes, principalNote } from "../shared/event-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;
type When = "before" | "after";
const AT = { before: "just before this event", after: "once this event was done" } as const;

/** The debt either side of one event: with its interest, or the principal
 *  where the row carries no market totals. */
export const morphoOwedNote = (when: When): ReceiptNote => balanceNote("debt", when, "event");
export const morphoPrincipalNote = (when: When): ReceiptNote => principalNote("debt", when);

/** The health factor or the LTV either side of one event. `noDebt`: that side
 *  of it owed nothing. */
export const morphoHealthNote = (metric: "health factor" | "LTV", when: When, noDebt: boolean): ReceiptNote => ({
  says: noDebt
    ? `The position owed nothing ${AT[when]}, so there is no ${metric}.`
    : metric === "LTV"
      ? `The debt as a share of what the collateral was worth ${AT[when]}. Past the market's LLTV, the position can be liquidated.`
      : `How far the collateral covered the debt ${AT[when]}, with the collateral counted only up to the market's LLTV. Below one, the position can be liquidated.`,
});

export const MORPHO_EVENT_NOTES = {
  ...eventNotes("morpho"),
  ...note({
    seized: { says: "The collateral the liquidator took in this liquidation." },
    cleared: {
      says: "The debt this liquidation cleared: what the liquidator repaid, and any bad debt left to the market's lenders.",
    },
    heldBefore: { says: "The collateral in the position just before this event." },
    chargedSince: { says: "The interest this debt built up since the event before this one." },
    owedChange: {
      says: "The debt once this event was done, less the debt just before it. Interest up to this event is in both.",
    },
    thirdParty: {
      says: "The account that made this event for the position. The owner neither signed the transaction nor called Morpho Blue.",
    },
    priceBefore: {
      says: "The price the market's oracle put on the collateral just before this event, in the loan asset.",
    },
    priceAt: { says: "The price the market's oracle put on the collateral at this event's block, in the loan asset." },
    priceUsed: {
      says: "The price the market's oracle put on the collateral when this liquidation ran, in the loan asset.",
    },
    heldWorth: {
      says: "What the collateral was worth once this event was done, in the loan asset, at the oracle price in its row.",
    },
    seizedWorth: { says: "What the collateral taken was worth in the loan asset, at the oracle price in its row." },
    premium: {
      says: "How much more the collateral taken was worth than the debt cleared, as a share of that debt. Below zero, the collateral did not cover the debt.",
    },
    moveAtOnePrice: {
      says: "The figure after this event, less the figure before it, both at the same oracle price.",
    },
    canFall: {
      says: "How far the collateral's price could have fallen from this event before the position could be liquidated, with the debt held where it was.",
    },
    borrowable: BORROWABLE_NOTE,
    borrowRate: {
      says: "What a year of this debt cost at the market's rate at the end of this event's block, with interest charged on the interest.",
    },
  }),
};

const PEAKS = peakNotes("position");
const TO_READ = "Interest since then is not in it.";

export const MORPHO_POSITION_NOTES = note({
  collateral: { says: "The collateral the position holds in this market. It earns no interest." },
  owed: { says: "What the position owes the market, with the interest charged so far." },
  owedToRead: {
    says: `What the position owes the market, with the interest charged up to when Rails last read the market. ${TO_READ}`,
  },
  borrowed: {
    says: "What the position borrowed, less what has been repaid or cleared by a liquidation. Interest is not in it.",
  },
  supplied: { says: "What the position lends to the market, with the interest earned so far." },
  suppliedToRead: {
    says: `What the position lends to the market, with the interest earned up to when Rails last read the market. ${TO_READ}`,
  },
  peakCollateral: { says: "The most collateral the position held, taken after each of its events." },
  peakOwed: PEAKS.owed,
  peakBorrowed: {
    says: "The most the position had borrowed at once, less what had been cleared, taken after each of its events. Interest is not in it.",
  },
  collateralWorth: { says: "What the collateral is worth in the loan asset, at the price the market's oracle gives." },
  ltv: {
    says: "The debt as a share of what the collateral is worth, at the price the market's oracle gives. Past the market's LLTV, the position can be liquidated.",
  },
  health: {
    says: "How far the collateral covers the debt, with the collateral counted only up to the market's LLTV. Below one, the position can be liquidated.",
  },
  room: {
    says: "How much more the position can borrow now, at the price the market's oracle gives. It is zero where the debt is already at the limit or past it.",
  },
  roomNoDebt: {
    says: "The most the position can borrow now, at the price the market's oracle gives. It owes nothing at present.",
  },
  drop: {
    says: "How far the collateral's price can fall before the position can be liquidated, with the debt held where it is.",
  },
  borrowRate: {
    says: "What a year of this debt costs at the market's present rate, with interest charged on the interest.",
  },
  yearlyCost: { says: "What a year of interest comes to if the debt and the rate stay as they are." },
});

const AS_USED = "Interest since the market was last used is not in it.";

/** The figures of a market, or of several together. */
export const MORPHO_MARKET_NOTES = note({
  lltv: {
    says: "The most a position can borrow, as a share of what its collateral is worth, and the point past which it can be liquidated. It was fixed when the market was created.",
  },
  incentive: {
    says: "How much collateral, by worth, a liquidator takes for each unit of debt they repay. It follows from the market's LLTV, so it never changes.",
  },
  price: {
    says: "The price the market's oracle gives for the collateral, in the loan asset. It decides when a position can be liquidated.",
  },
  priceAge: { says: "When the price the market's oracle reads was published." },
  priceAgeOldest: { says: "When the oldest of the prices the market's oracle reads was published." },
  supplied: { says: `What everyone has lent to this market, interest included. ${AS_USED}` },
  borrowed: { says: `What everyone owes this market, interest included. ${AS_USED}` },
  liquidity: {
    says: "What was lent to the market and is not borrowed: the most that can be borrowed or withdrawn at once.",
  },
  settled: {
    says: "When interest was last added to this market's balances. That happens each time someone supplies, borrows, repays, withdraws or is liquidated.",
  },
  tokenSupply: {
    says: "How much of the loan asset exists anywhere. Interest is added to a market's balances without any token moving, so they can add up to more than this.",
  },
  utilization: { says: "How much of what was lent to the market is borrowed. Its rates follow from this." },
  utilizationAll: { says: "How much of what was lent to these markets, taken together, is borrowed." },
  supplyRate: {
    says: "What lending here pays over a year at the present rate, with interest added to the interest. It can change with every block.",
  },
  borrowRate: {
    says: "What borrowing here costs over a year at the present rate, with interest charged on the interest. It can change with every block.",
  },
  fee: { says: "The part of the interest borrowers pay that the protocol keeps. The lenders get the rest." },
  priceSource: {
    says: "The price feeds this market's oracle reads. They tell this market apart from others with the same assets and LLTV.",
  },
  priceSourceUnnamed: {
    says: "This market's oracle names no price feed Rails can read. The page calls it a separate price source to tell the market apart from others like it.",
  },
  rateCeiling: {
    says: "Almost everything lent here is borrowed, and the rate model is at its highest. Lenders may have to wait for a repayment before they can withdraw.",
  },
  rateAtTarget: {
    says: "The borrow rate the model sets when borrowing is at its target. It climbs while more than the target is borrowed, and falls while less is.",
  },
  curve: {
    says: "The borrow rate the model gives at each level of utilization. It climbs faster past the target.",
  },
  identity: {
    says: "The market this row is about: its loan asset, collateral, oracle, rate model and LLTV. None of them can change.",
  },
});

const BOOKS = {
  all: "all the markets in this loan asset",
  lent: "the markets in this loan asset that a vault on Rails's list lends into",
  alike: "these markets, which share a loan asset, a collateral and an LLTV",
} as const;

/** What several markets hold together. */
export const morphoBookNote = (side: "supplied" | "borrowed", of: keyof typeof BOOKS): ReceiptNote => ({
  says: `What everyone ${side === "supplied" ? "has lent to" : "owes"} ${BOOKS[of]}, added up. Interest since each was last used is not in it.`,
});

/** The columns of the listing, and of the wallet page's table. */
export const MORPHO_TABLE_NOTES = note({
  collateral: {
    says: "The collateral the position held after its last event. For a position that has ended, the most it held.",
  },
  debt: {
    says: "What the position owes, with the interest charged up to when Rails last read its market. For a position that has ended, the most it had borrowed, interest left out.",
  },
});
