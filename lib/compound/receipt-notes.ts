// What a figure of Compound V3's explorer is, in words that hold no values.
// A market here lends one asset, the base: an account's base balance is what it
// has lent or what it owes, never both, and its collateral earns nothing. What
// is said of every protocol is in lib/shared/event-notes.ts.
// scripts/test/compound-receipt-notes.test.mjs.

import type { ReceiptNote } from "@/components/shared/provenance";
import { balanceNote, eventNotes, peakNotes, principalNote } from "../shared/event-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

/** The base on one side of an event. `swept`: from the amounts the events
 *  moved, with no interest. */
export const cometBaseNote = (side: "lend" | "borrow", when: "before" | "after", swept: boolean): ReceiptNote => {
  const on = side === "lend" ? "supply" : "debt";
  return swept ? principalNote(on, when, "account") : balanceNote(on, when, "event", "account");
};

/** The same as one signed figure. */
export const cometSignedNote = (when: "before" | "after", swept: boolean): ReceiptNote => ({
  says: `What the account had lent ${when === "before" ? "just before this event" : "once this event was done"} or, below zero, what it owed. ${
    swept ? "Interest is not in it." : "Interest up to then is in it."
  }`,
});

const PAYS_FIRST = "It pays off any debt first, and the rest is lent.";
const PAST_LENT = "Anything past what was lent is borrowed.";
const NO_INTEREST = "Collateral earns no interest.";
const BEFORE_IT = "as it stood just before the liquidation";

export const COMET_EVENT_NOTES = {
  ...eventNotes("comet"),
  ...note({
    supplied: { says: `What this event put into the account. ${PAYS_FIRST}` },
    withdrawn: { says: `What this event took out of the account. ${PAST_LENT}` },
    received: { says: `What another account sent to this one. ${PAYS_FIRST}` },
    sent: { says: `What this account sent to another. ${PAST_LENT}` },
    collateralReceived: { says: "The collateral another account sent to this one." },
    collateralSent: { says: "The collateral this account sent to another." },
    collateralBefore: { says: `How much of this collateral the account held just before this event. ${NO_INTEREST}` },
    collateralAfter: { says: `How much of this collateral the account held once this event was done. ${NO_INTEREST}` },
    owedPrevious: {
      says: "What the account owed after the event before this one, with the interest charged up to then.",
    },
    thirdParty: {
      says: "The address that made this event for the account. The owner neither signed the transaction nor provided the funds.",
    },
    assetPrice: { says: "What the market's price feed gave for this asset at this event's block." },
    credited: {
      says: "What the market credited to the account in this liquidation, for the collateral it took. It clears the debt first, and anything left over is the account's.",
    },
    creditedUsd: { says: "What the market credited to the account for the collateral it took, in dollars." },
    seized: { says: "The collateral the market took in this liquidation." },
    seizedUsd: { says: "What the collateral taken was worth at the prices the market used in this liquidation." },
    liquidationPrice: {
      says: "The price the market used for this asset in this liquidation: what it valued the amount at, divided by the amount.",
    },
    cleared: { says: "The part of what the market credited that paid off the debt." },
    leftOver: {
      says: "What the market credited past the debt. It stays in the account, earns interest and can be withdrawn.",
    },
    penalty: {
      says: "What the collateral taken was worth, less what the account was credited for it. The protocol keeps it.",
    },
    reservesPaid: {
      says: "How much more the account was credited than the collateral taken was worth. The protocol's reserves paid it.",
    },
    borrowFactor: {
      says: `The share of this collateral's value that counted towards what the account could borrow, ${BEFORE_IT}.`,
    },
    liquidateFactor: {
      says: `The share of this collateral's value that counted towards the liquidation point, ${BEFORE_IT}.`,
    },
    creditFactor: {
      says: `The share of this collateral's value a liquidated account is credited, ${BEFORE_IT}.`,
    },
    point: {
      says: "The debt at which the account could be liquidated: what each asset taken was worth, times its factor, added up.",
    },
    debtAtPoint: { says: "What the debt cleared was worth at the price the market used in this liquidation." },
    rateBefore: { says: "What the market charged on debt for a year just before this event, the same for everyone." },
    rateSince: { says: "How far the market's borrow rate moved between the event before this one and this one." },
  }),
};

const PEAKS = peakNotes("account");
const SWEPT_PEAK = "taken after each of its events. Interest is not in it.";

export const COMET_POSITION_NOTES = note({
  lent: { says: "What the account has lent, with the interest earned up to the block it was read at." },
  owed: { says: "What the account owes, with the interest charged up to the block it was read at." },
  lentLast: { says: "What the account had lent after its last event. The interest earned since is not in it." },
  owedLast: { says: "What the account owed after its last event. The interest charged since is not in it." },
  collateral: { says: `How much of this collateral the account holds. ${NO_INTEREST}` },
  suppliedUsd: {
    says: "What the account's supplies are worth, each at the market's price for it.",
    working: "each balance × its price, added up",
  },
  owedUsd: { says: "What the debt is worth at the market's price for it.", working: "debt × price" },
  peakLent: PEAKS.supplied,
  peakOwed: PEAKS.owed,
  peakLentSwept: { says: `The most of this asset the account supplied, ${SWEPT_PEAK}` },
  peakOwedSwept: { says: `The most of this asset the account owed, ${SWEPT_PEAK}` },
  peakCollateral: { says: "The most of this collateral the account held, taken after each of its events." },
  price: { says: "The price the market uses to value this asset, and to decide when an account can be liquidated." },
  capacityUsed: { says: "The debt as a share of the most the account's collateral lets it borrow." },
  room: {
    says: "How much more the account can borrow: the most its collateral allows, less what it owes. It is zero where the account owes more than that.",
  },
  point: {
    says: "The debt at which the account can be liquidated: what each collateral asset is worth, times its liquidation collateral factor, added up.",
  },
  pointReached: { says: "The debt as a share of the liquidation point. Past it, the account can be liquidated." },
  verdict: { says: "Whether the market says the account can be liquidated now." },
  drop: {
    says: "How far the value of all the collateral together can fall before the debt reaches the liquidation point, with the debt's value held where it is.",
  },
  lifePaid: {
    says: "The interest charged between one event and the next since the account last started from nothing, added up.",
  },
  lifeEarned: {
    says: "The interest earned between one event and the next since the account last started from nothing, added up.",
  },
  lifeSeized: { says: "How much of this collateral liquidations took since the account last started from nothing." },
  lifeCleared: { says: "The debt liquidations cleared since the account last started from nothing." },
});

/** The figures of a market: everyone's accounts together. */
export const COMET_MARKET_NOTES = note({
  supplied: { says: "What everyone has lent to this market, interest included." },
  borrowed: { says: "What everyone owes this market, interest included." },
  suppliedValue: { says: "What everyone has lent to this market, interest included, at the market's price for it." },
  borrowedValue: { says: "What everyone owes this market, interest included, at the market's price for it." },
  utilization: { says: "How much of what has been lent to the market is borrowed. Both rates follow from it." },
  supplyKink: { says: "How much of the market has to be borrowed before the supply rate starts to climb steeply." },
  borrowKink: { says: "How much of the market has to be borrowed before the borrow rate starts to climb steeply." },
  supplyRate: {
    says: "What lending here pays over a year at the present rate, with no interest on the interest. It can change with every block.",
  },
  borrowRate: {
    says: "What borrowing here costs over a year at the present rate, with no interest on the interest. It can change with every block.",
  },
  reserves: { says: "What the market holds beyond what it owes its lenders. Below zero, it is short by that much." },
  reservesTarget: {
    says: "The reserves governance has set as the market's target. Once it holds that much, it stops selling the collateral it took in liquidations.",
  },
  borrowMin: { says: "The smallest debt the market lets an account open." },
  backing: {
    says: "What all the collateral in this market is worth, each asset at the market's price for it.",
    working: "each asset's total × its price, added up",
  },
  collateral: { says: "How much of this asset all accounts together hold here as collateral." },
  collateralValue: {
    says: "What all accounts together hold here of this asset as collateral, at the market's price for it.",
  },
  collateralAsset: { says: "An asset this market accepts as collateral." },
  borrowFactor: {
    says: "The share of this asset's value an account can borrow against. At zero, it backs no new borrowing.",
  },
  liquidateFactor: { says: "The share of this asset's value a debt can reach before the account can be liquidated." },
  creditFactor: {
    says: "The share of this asset's value an account is credited when a liquidation takes it. The protocol keeps the rest.",
  },
});

/** The columns of the listing, and of the wallet page's table. */
export const COMET_TABLE_NOTES = note({
  supplied: {
    says: "What the account had lent and the collateral it held, and what they were worth when the list was last refreshed. For an account that has ended, the most it held.",
    working: "each balance × its price, added up",
  },
  debt: {
    says: "What the account owed, and what it was worth when the list was last refreshed. For an account that has ended, the most it owed.",
    working: "debt × price",
  },
  suppliedNow: {
    says: "What the account has lent and the collateral it holds, and what they are worth at the market's prices. For an account that has ended, the most it held.",
    working: "each balance × its price, added up",
  },
  debtNow: {
    says: "What the account owes, and what it is worth at the market's price. For an account that has ended, the most it owed.",
    working: "debt × price",
  },
  health: {
    says: "How far the collateral covers the debt, with each asset counted only up to its liquidation collateral factor. Below one, the account can be liquidated.",
    working: "collateral × liquidation collateral factor ÷ debt",
  },
});
