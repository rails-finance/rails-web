// What a figure of Compound V2's or Moonwell's explorer is, in words that hold
// no values. Both run on Compound V2's design: a market for each asset, whose
// tokens stand for what was supplied, and a collateral factor that sets both
// what an account can borrow and where it can be liquidated. A sentence that
// names neither protocol holds for both. What is said of every protocol is in
// lib/shared/event-notes.ts. scripts/test/compound-receipt-notes.test.mjs.

import type { ReceiptNote } from "@/components/shared/provenance";
import { balanceNote, lifeNotes, peakNotes } from "../shared/event-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

/** A market's balance either side of one event. */
export const marketBalanceNote = (side: "supply" | "debt", when: "before" | "after"): ReceiptNote =>
  balanceNote(side, when, "event", "account");

const TOKENS = "They stand for the supply, and each is worth more of the asset as interest is earned.";

export const COMPTROLLER_EVENT_NOTES = note({
  tokensMoved: {
    says: `How many of the market's tokens this event added to the account, or took out of it. ${TOKENS}`,
  },
  tokensBefore: { says: `How many of the market's tokens the account held just before this event. ${TOKENS}` },
  tokensAfter: { says: `How many of the market's tokens the account held once this event was done. ${TOKENS}` },
  tokensReceived: { says: `The market's tokens another account sent to this one. ${TOKENS}` },
  tokensSent: { says: `The market's tokens this account sent to another. ${TOKENS}` },
  tokensSeized: { says: `The market's tokens this liquidation took from the account. ${TOKENS}` },
  tokensSeizedShared: {
    says: "The market's tokens this liquidation took from the account. The protocol burns a part of them, and the liquidator gets the rest.",
  },
  seizedByLiquidator: { says: "The market's tokens the liquidator took from the account in this liquidation." },
  seizedAsLiquidator: { says: "The market's tokens this account took as the liquidator of another." },
  seizedByProtocol: {
    says: "The protocol's part of the tokens this liquidation took. They were burned, and their value went to the market's reserves.",
  },
  price: { says: "The price the protocol's oracle gave for this asset at this event's block." },
  seizedWorth: {
    says: "What the collateral taken was worth at the price the protocol's oracle gave at this event's block.",
  },
  clearedWorth: {
    says: "What the debt repaid was worth at the price the protocol's oracle gave at this event's block.",
  },
  incentive: {
    says: "How many times the worth of the debt it repaid a liquidation took in collateral, as the protocol had it set at this event's block.",
  },
  router: { says: "The contract that turns ETH into WETH, or back, on the way between the owner and the market." },
  thirdParty: {
    says: "The address that made this event for the account. Its owner neither signed the transaction nor is named in the event.",
  },
  shortfallBefore: {
    says: "How far the debt was past the most the account could owe just before the liquidation. That is what lets anyone liquidate it.",
  },
  roomBefore: { says: "How much more the account could borrow just before the liquidation." },
  roomAfter: { says: "How much more the account could borrow once the liquidation was done." },
  entered: { says: "The account had chosen this supply as collateral, so it counted towards what it could borrow." },
  notEntered: {
    says: "The account had not chosen this supply as collateral, so it earned interest but backed no debt.",
  },
});

const PEAKS = peakNotes("account");

export const COMPTROLLER_POSITION_NOTES = note({
  supplied: { says: "What the account supplies of this asset, with the interest the market has added so far." },
  suppliedPrincipal: {
    says: "What the account supplied of this asset, less what it withdrew. Interest is not in it, nor is anything sent between accounts.",
  },
  owed: { says: "What the account owes of this asset, with the interest the market has added so far." },
  owedLast: {
    says: "What the account owed of this asset after its last loan, repayment or liquidation. The interest charged since is not in it.",
  },
  peakSupplied: PEAKS.supplied,
  peakOwed: PEAKS.owed,
  suppliedUsd: {
    says: "What the supplies in this figure are worth, each at the price the protocol's oracle gives it.",
    working: "each supply × its price, added up",
  },
  owedUsd: {
    says: "What the debt is worth, each asset at the price the protocol's oracle gives it.",
    working: "each debt × its price, added up",
  },
  price: { says: "The price the protocol uses to value this asset, and to decide when an account can be liquidated." },
  fixedPrice: {
    says: "The price the protocol uses for this asset. It is a number governance set, and no price feed changes it.",
  },
  factor: {
    says: "The share of this supply's value the account can borrow against. Debt past the total over all its collateral can be liquidated.",
  },
  limit: {
    says: "The most the account can owe: what each supply it uses as collateral is worth, times its collateral factor, added up. Past it, the account can be liquidated.",
  },
  limitUsed: { says: "The debt as a share of the most the account can owe. Past it, the account can be liquidated." },
  limitLeft: {
    says: "How much of the credit limit the account has left, as a share of the whole. Below zero, the account can be liquidated.",
  },
  room: { says: "How much more the account can borrow now, as the protocol works it out." },
  past: { says: "The debt is past the most the account can owe, so anyone can liquidate it." },
  shortfall: {
    says: "How far the debt is past the credit limit, as the protocol works it out. Anyone can liquidate it.",
  },
  drop: {
    says: "How far the value of all the collateral together can fall before the account can be liquidated, with the debt's value held where it is.",
  },
  borrowRate: {
    says: "What a year of this debt costs at the market's present rate, with interest charged on the interest.",
  },
  averageRate: {
    says: "What the account pays a year on all its debt: the rate on each asset, averaged by how much of the debt it is.",
  },
  ...lifeNotes("account"),
});

const UNPRICED_OUT = "A market the oracle gives no price for is not in it.";

/** The figures of a market, or of all of them together. */
export const COMPTROLLER_MARKET_NOTES = note({
  count: { says: "How many markets the protocol lists." },
  suppliedAll: { says: "What everyone has supplied, each asset at the price the protocol's oracle gives it." },
  borrowedAll: { says: "What everyone owes, each asset at the price the protocol's oracle gives it." },
  suppliedPriced: {
    says: `What everyone has supplied, each asset at the price the protocol's oracle gives it. ${UNPRICED_OUT}`,
  },
  borrowedPriced: {
    says: `What everyone owes, each asset at the price the protocol's oracle gives it. ${UNPRICED_OUT}`,
  },
  closeFactor: { says: "The most of one debt that a single liquidation can repay." },
  incentive: { says: "How many times the worth of the debt it repays a liquidation takes in collateral." },
  identity: { says: "The market this row is about, and the token it lends." },
  supplied: { says: "What everyone has supplied to this market, interest included." },
  borrowed: { says: "What everyone owes this market, interest included." },
  suppliedWorth: {
    says: "What everyone has supplied to this market, interest included, at the price the protocol's oracle gives.",
  },
  borrowedWorth: {
    says: "What everyone owes this market, interest included, at the price the protocol's oracle gives.",
  },
  available: { says: "What the market holds now: the most that can be withdrawn or borrowed at once." },
  availableWorth: {
    says: "What the market holds now, at the price the protocol's oracle gives: the most that can be withdrawn or borrowed at once.",
  },
  utilization: { says: "How much of what the market has to lend is borrowed. Its rates follow from this." },
  supplyRate: {
    says: "What supplying here pays over a year at the present rate, with interest added to the interest. It can change with every block.",
  },
  borrowRate: {
    says: "What borrowing here costs over a year at the present rate, with interest charged on the interest. It can change with every block.",
  },
  factor: {
    says: "The share of a supply's value an account can borrow against, and at which it can be liquidated. At zero, the asset backs no debt.",
  },
  capSupply: { says: "How much of the most the protocol allows to be supplied here has been supplied." },
  capBorrow: { says: "How much of the most the protocol allows to be borrowed here has been borrowed." },
  capClosed: {
    says: "The limit is set to the smallest amount the token has, which is how governance closes a market to new business.",
  },
  capNone: { says: "No limit applies to this side of the market." },
  supplyPaused: { says: "The market takes no new supplies. Withdrawing and repaying still work." },
  borrowPaused: { says: "The market makes no new loans. Repaying and withdrawing still work." },
  supplyOpen: { says: "The market takes new supplies." },
  borrowOpen: { says: "The market makes new loans." },
  rateBase: { says: "The borrow rate when nothing is borrowed." },
  rateSlope: { says: "How fast the borrow rate climbs as more of the market is borrowed." },
  rateSlopeBelow: { says: "How fast the borrow rate climbs as more of the market is borrowed, up to the kink." },
  rateJump: { says: "How fast the borrow rate climbs as more of the market is borrowed, past the kink." },
});

/** The columns of the listings, and of the wallet page's tables. */
export const COMPTROLLER_TABLE_NOTES = note({
  supplied: {
    says: "What the account supplied, interest included, whether or not it backs a debt, and what it was worth when the list was last refreshed. For an account that has ended, the most it supplied.",
    working: "each supply × its price, added up",
  },
  debt: {
    says: "What the account owed after its last loan, repayment or liquidation in each market, and what it was worth when the list was last refreshed. For an account that has ended, the most it owed.",
    working: "each debt × its price, added up",
  },
  suppliedNow: {
    says: "What the account supplies, interest included, and what it is worth at the prices the protocol's oracle gives. For an account that has ended, the most it supplied.",
    working: "each supply × its price, added up",
  },
  debtNow: {
    says: "What the account owed after its last loan, repayment or liquidation in each market, and what it is worth at the prices the protocol's oracle gives. For an account that has ended, the most it owed.",
    working: "each debt × its price, added up",
  },
});
