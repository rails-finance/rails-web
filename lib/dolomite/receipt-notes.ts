// What a figure of Dolomite's explorer is, in words that hold no values. An
// account holds many assets under one margin ratio, and a balance below zero
// is a debt. What is said of every protocol is in lib/shared/event-notes.ts;
// scripts/test/lending-receipt-notes.test.mjs.

import type { ReceiptNote } from "@/components/shared/provenance";
import { eventNotes, lifeNotes, peakNotes } from "../shared/event-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

const DEBT_BELOW = "Below zero, it is a debt.";
const STORED = "before its interest is added";

export const DOLOMITE_EVENT_NOTES = {
  ...eventNotes("dolomite"),
  ...note({
    balanceBefore: {
      says: `The account's balance of this asset just before this event, with the interest up to then. ${DEBT_BELOW}`,
    },
    balanceAfter: {
      says: `The account's balance of this asset once this event was done, with the interest up to then. ${DEBT_BELOW}`,
    },
    storedBefore: {
      says: `The account's balance of this asset just before this event as Dolomite stores it, ${STORED}. ${DEBT_BELOW}`,
    },
    storedAfter: {
      says: `The account's balance of this asset once this event was done as Dolomite stores it, ${STORED}. ${DEBT_BELOW}`,
    },
    storedChange: {
      says: `The balance as Dolomite stores it after this event, less the one before it, each ${STORED}.`,
    },
    interestSince: {
      says: "The interest on this balance between the account's event before this one in this market and this one.",
    },
    tradedOut: { says: "What this trade took out of the account." },
    tradedIn: { says: "What this trade put into the account." },
    transferIn: { says: "What this transfer moved into the account." },
    transferOut: { says: "What this transfer moved out of the account." },
    cleared: { says: "The debt this liquidation took off the account." },
    seized: { says: "The collateral this liquidation took from the account." },
    liquidatorTook: { says: "The collateral this account received for liquidating another account." },
    liquidatorPaid: { says: "What this account paid towards another account's debt in this liquidation." },
    liquidationPrice: { says: "The price Dolomite put on this asset in this liquidation." },
    seizedWorth: { says: "What the collateral taken was worth at the price Dolomite put on it in this liquidation." },
    clearedWorth: { says: "What the debt cleared was worth at the price Dolomite put on it in this liquidation." },
    premium: {
      says: "How much more the collateral taken was worth than the debt it cleared, as a share of that debt.",
    },
    spreadSet: {
      says: "The extra collateral a liquidator was due over the debt they repaid, as Dolomite had it set for this account and these two assets at this event's block.",
    },
    thirdParty: {
      says: "The account that made this event. The owner neither signed the transaction nor took part in it.",
    },
  }),
};

const PEAKS = peakNotes("account");
const LIFE = lifeNotes("account");
const STORED_PEAK = "taken after each of its events. It is as Dolomite stores it, before its interest is added.";

export const DOLOMITE_POSITION_NOTES = note({
  supplied: { says: "What the account holds of this asset, with the interest earned up to the block it was read at." },
  owed: { says: "What the account owes of this asset, with the interest charged up to the block it was read at." },
  balanceUnread: {
    says: "What the account holds or owes of this asset now. It is not known, because the market's interest was not read.",
  },
  suppliedWorth: {
    says: "What the account's supplies are worth, each at the price Dolomite's oracle gives for it.",
    working: "each balance × its price, added up",
  },
  owedWorth: {
    says: "What the account owes is worth, each debt at the price Dolomite's oracle gives for it.",
    working: "each debt × its price, added up",
  },
  borrowRate: {
    says: "What this debt costs over a year at the present rate, with no interest on the interest.",
  },
  borrowRateAverage: {
    says: "What the account's debts cost over a year at the present rates, averaged by what each debt is worth.",
  },
  supplyRate: {
    says: "What this supply earns over a year at the present rate, with no interest on the interest.",
  },
  margin: {
    says: "What the account's supplies are worth as a share of what it owes, after Dolomite's risk adjustments. At the liquidation line, the account can be liquidated.",
  },
  line: {
    says: "The least the account's supplies may be worth as a share of what it owes. Below it, the account can be liquidated.",
  },
  lineOfAll: {
    says: "The liquidation line for an account Dolomite has set no line of its own for.",
  },
  debtAtLine: { says: "The debt at which the account reaches its liquidation line, with its supplies as they are." },
  fall: {
    says: "How far the value of the account's supplies can fall, with the debt unchanged, before the account reaches its liquidation line.",
  },
  unread: { says: "This figure was not read, so it is not shown." },
  spread: { says: "The extra collateral a liquidator is due over the debt they repay." },
  spreadOfAccount: {
    says: "The extra collateral a liquidator of this account is due over the debt they repay.",
  },
  marginPremium: {
    says: "How much further this asset has to be covered than most. It lowers what a supply counts for, and raises what a debt counts for.",
  },
  peakSupplied: PEAKS.supplied,
  peakOwed: PEAKS.owed,
  peakSuppliedStored: { says: `The most of this asset the account supplied, ${STORED_PEAK}` },
  peakOwedStored: { says: `The most of this asset the account owed, ${STORED_PEAK}` },
  ...LIFE,
});

/** The core's terms, as governance changed them. */
export const DOLOMITE_SETTING_NOTES = note({
  premium: {
    says: "How much this asset raises the least cover an account must keep, from this change until the next.",
  },
  ratio: {
    says: "How much more an account's supplies must be worth than what it owes, before any asset raises it, from this change until the next.",
  },
});

/** The figures of a market, everyone's accounts together, and of the roster. */
export const DOLOMITE_MARKET_NOTES = note({
  markets: { says: "The markets Dolomite has listed, one for each asset." },
  market: { says: "Which market this is: one asset, under the number Dolomite gave it." },
  supplied: {
    says: "What all accounts together supply of this asset, interest included, at the price Dolomite's oracle gives for it.",
  },
  borrowed: {
    says: "What all accounts together owe of this asset, interest included, at the price Dolomite's oracle gives for it.",
  },
  suppliedInAll: {
    says: "What all accounts together supply, across every market, each asset at the price Dolomite's oracle gives for it.",
  },
  borrowedInAll: {
    says: "What all accounts together owe, across every market, each asset at the price Dolomite's oracle gives for it.",
  },
  price: { says: "The price Dolomite's oracle gives for this asset. Liquidations use it." },
  borrowRate: {
    says: "What borrowing this asset costs over a year at the present rate, with no interest on the interest.",
  },
  supplyRate: {
    says: "What supplying this asset pays over a year at the present rate, with no interest on the interest.",
  },
  marginPremium: { says: "How much this asset raises the least cover an account must keep." },
  spreadPremium: { says: "How much this asset raises the extra collateral a liquidator is due." },
  minimum: {
    says: "The least a supply of this asset may be worth as a share of the debt it backs. Below it, the account can be liquidated.",
  },
  spread: { says: "The extra collateral a liquidator is due when they take this asset." },
  minimumOfAll: {
    says: "The least an account's supplies may be worth as a share of what it owes, before any asset raises it.",
  },
  spreadOfAll: { says: "The extra collateral a liquidator is due, before any asset raises it." },
});

/** The columns of the listing, and of the wallet page's table. */
export const DOLOMITE_TABLE_NOTES = note({
  supplied: {
    says: "What the account supplied when the list was last refreshed, interest included. For an account that has ended, the most it supplied of each asset.",
  },
  owed: {
    says: "What the account owed when the list was last refreshed, interest included. For an account that has ended, the most it owed of each asset.",
  },
});
