// What a figure of CoW Protocol's explorer is, in words that hold no values. A
// trade is an order a solver filled in a settlement with others: the order has
// a limit, the settlement a clearing price, and the fees are in the trade's
// price. scripts/test/lending-receipt-notes.test.mjs.

import type { ReceiptNote } from "@/components/shared/provenance";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

const FEES = "Network costs are in it as well as CoW's fees.";

/** One trade, and the wallet's trades together. */
export const COW_TRADE_NOTES = note({
  sold: { says: "What the order gave up in this trade." },
  bought: { says: "What the order got in this trade." },
  fee: { says: "The fee the order paid in the token it sold, as the trade recorded it." },
  price: { says: "What one token cost in the other in this trade, from the amounts sold and bought." },
  block: { says: "The block this trade was settled in." },
  readTo: { says: "The newest block the page had read when it loaded. Every figure on the page stands at that block." },
  aaveSwap: { says: "The Aave position swap this trade was part of." },
  aaveAdapter: { says: "Aave's own contract placed this order for the wallet." },
  trades: { says: "Every trade of the wallet's orders. An order filled in parts counts once for each part." },
  tokens: { says: "How many different tokens the wallet has sold or bought in its trades." },
  first: { says: "The wallet's earliest trade." },
  last: { says: "The wallet's latest trade." },
});

/** What an order did better than its limit, and what its price gave up. */
export const COW_SURPLUS_NOTES = note({
  received: { says: "What the order received above the least it would accept." },
  unspent: { says: "What the order did not spend of the most it would pay." },
  returned: {
    says: "What the order did not spend of the most it would pay. Aave's contract sent it back to the wallet in the same transaction.",
  },
  limitSell: { says: "The least the order would accept for what it sold." },
  limitBuy: { says: "The most the order would pay for what it bought." },
  fee: { says: `What the trade gave up against the settlement's clearing price. ${FEES}` },
  feeAboveClearing: { says: "The trade got a better price than the settlement's clearing price, so this is no fee." },
  feeUsd: { says: `What the trade gave up against the settlement's clearing price, in dollars. ${FEES}` },
  feeShare: { says: `What the trade gave up, as a share of its size at the settlement's clearing price. ${FEES}` },
  signedFee: { says: "The fee the order agreed to when it was signed, as a share of the trade at the clearing price." },
  flashFee: { says: "What the lender charged for the loan that was taken and repaid within this swap." },
  receivedUsd: { says: "What the order received above the least it would accept, in dollars." },
  unspentUsd: { says: "What the order did not spend of the most it would pay, in dollars." },
  returnedUsd: {
    says: "What the order did not spend of the most it would pay, in dollars. Aave's contract sent it back to the wallet.",
  },
});

/** The trades settled together with this one. */
export const COW_SETTLEMENT_NOTES = note({
  price: { says: "What one token cost in the other in this trade, from the amounts it sold and bought." },
  priceNone: { says: "There is no price here: the trade's amounts can't be turned into one. The reason is below." },
  clearingPrice: {
    says: "The one price the settlement set for this pair, before any fee is taken in a trade's own price.",
  },
  feeNone: { says: "There is no fee here: the gap to the clearing price can't be read as one. The reason is below." },
  feeToken: { says: "The token CoW takes its fees in: the one bought on a sell order, the one sold on a buy order." },
  otherPairs: { says: "How many other pairs of tokens were traded in the same settlement." },
  onPair: { says: "How many trades in the settlement sold and bought these same two tokens." },
});

const LEFT_OUT = "A trade whose token has no price is not in it.";

/** The trades behind every Aave position swap together. */
export const COW_AAVE_TOTAL_NOTES = note({
  surplus: { says: `What these trades did better than the limits their orders set, in dollars, added up. ${LEFT_OUT}` },
  received: {
    says: `What the sell orders received above the least they would accept, in dollars, added up. ${LEFT_OUT}`,
  },
  unspent: {
    says: `What the wallets' buy orders did not spend of the most they would pay, in dollars, added up. ${LEFT_OUT}`,
  },
  returned: {
    says: `What Aave's own buy orders did not spend and sent back to the wallets, in dollars, added up. ${LEFT_OUT}`,
  },
  fees: {
    says: `What these trades gave up against their settlements' clearing prices, in dollars, added up. ${FEES}`,
  },
  medianFee: { says: "The middle one of these trades' fees, each as a share of its trade." },
  priced: { says: "The trades whose token had an Aave price at the time, or shortly before." },
});
