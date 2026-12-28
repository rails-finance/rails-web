// What a Liquity V2 figure is and how it is worked out, in words. With the
// inspector on, a press on a figure opens its note and the note's button shows
// the receipt with the real figures (components/shared/prov-inspector.tsx); a
// table's column heading opens its own. One entry a figure, and no values: a
// note is the same on every Trove (scripts/test/receipt-notes.test.mjs).

import type { ReceiptNote } from "@/components/shared/provenance";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

/** The figures on a Trove's page. */
export const TROVE_NOTES = note({
  collateral: {
    says: "The collateral in the Trove now, with its share of any collateral passed to it from liquidated Troves.",
  },
  collateralLogged: { says: "The collateral in the Trove after its last event." },
  debt: {
    says: "What the Trove owes now: its debt at its last event, the interest since, and its share of any debt passed to it from liquidated Troves.",
    working: "debt at the last event + interest since + debt passed to it",
  },
  debtLogged: { says: "What the Trove owed after its last event. Interest since then is not in it." },
  rate: {
    says: "The yearly interest the Trove pays on its debt. Its owner sets the rate, or its delegate does.",
  },
  collateralUsd: {
    says: "What the collateral is worth at the price Liquity uses for it.",
    working: "collateral × price",
  },
  debtUsd: {
    says: "The debt with each stablecoin counted at one dollar, the value the protocol redeems it at.",
    working: "debt × one dollar",
  },
  ltv: {
    says: "How much of the collateral's value the Trove owes. The higher it is, the closer the Trove is to liquidation.",
    working: "debt ÷ (collateral × price)",
  },
  liquidationPrice: {
    says: "The collateral price at which the Trove can be liquidated. Interest raises it as the debt grows.",
    working: "debt ÷ (collateral × highest LTV allowed)",
  },
  liquidationDrop: {
    says: "How far the collateral's price can fall before the Trove can be liquidated.",
    working: "(price now − liquidation price) ÷ price now",
  },
  yearlyInterest: {
    says: "What the debt would cost over a year if the rate and the debt stayed as they are.",
    working: "debt × yearly rate",
  },
  yearlyInterestDelegated: {
    says: "What the debt would cost over a year if the rates and the debt stayed as they are. The delegate's fee is on top of the interest.",
    working: "debt × (yearly rate + delegate's fee)",
  },
  peakDebt: {
    says: "The most the Trove has owed: the largest debt after any of its events, or just before a repayment, when the interest up to then is in it.",
  },
  peakCollateral: {
    says: "The most collateral the Trove has held after any of its events, or just before a repayment.",
  },
  opened: { says: "The day of the transaction that opened the Trove." },
  ended: { says: "The day the Trove was liquidated, or was left with no debt and no collateral." },
  openFor: { says: "How long the Trove was open.", working: "day it ended − day it opened" },
  redemptions: {
    says: "How many times someone redeemed against the Trove, and the debt those redemptions cleared.",
    working: "redemptions counted, and the debt each cleared added up",
  },
  redemptionCount: { says: "How many times someone redeemed against the Trove.", working: "redemptions counted" },
  redeemedDebt: {
    says: "The debt redemptions have cleared from the Trove.",
    working: "the debt each redemption cleared, added up",
  },
  interestPaid: {
    says: "The interest and fees the Trove was charged over its life: what left the debt, less what was borrowed.",
    working: "(repaid + redeemed + liquidated) − borrowed",
  },
  interestToDate: {
    says: "The interest and fees the Trove has been charged so far: what has left the debt and what is still owed, less what was borrowed.",
    working: "(repaid + redeemed + liquidated + debt now) − borrowed",
  },
  collateralSeized: {
    says: "The collateral the liquidation took from the Trove. What was left over for the owner to claim is not in it.",
    working: "collateral taken − collateral left to claim",
  },
  collateralClaimable: {
    says: "The collateral left over after the liquidation covered the debt. The owner can claim it.",
  },
  debtLiquidated: { says: "The debt cleared when the Trove was liquidated." },
  rateChanges: { says: "How many times the owner set a new interest rate.", working: "rate changes counted" },
  delegateJoins: {
    says: "How many times the Trove joined a delegate's batch. Opening inside a batch counts as one.",
    working: "times joined counted",
  },
  debtInFront: {
    says: "The debt redemptions reach before this Trove: that of every other Trove in the branch at this rate or lower, and of the branch's last dormant Trove.",
    working: "the debt of each Trove in front, added up",
  },
  trovesInFront: {
    says: "How many Troves redemptions reach before this one: every other Trove in the branch at this rate or lower, and the branch's last dormant Trove.",
    working: "Troves in front counted",
  },
  shareInFront: {
    says: "How much of the branch's debt redemptions reach before this Trove.",
    working: "debt in front ÷ the branch's whole debt",
  },
});

/** The columns of Liquity V2's tables: its listing's, and its two on the
 *  wallet page. */
export const TABLE_NOTES = note({
  collateral: {
    says: "The collateral in the Trove after its last event, and what it is worth at a price worked out from Chainlink's feeds. For a Trove that has ended, the most it held.",
    working: "collateral × price",
  },
  debt: {
    says: "What the Trove owed after its last event, with each BOLD counted at one dollar. Interest since then is not in it. For a Trove that has ended, the most it owed.",
    working: "debt × one dollar",
  },
  rate: { says: "The yearly interest the Trove pays on its debt, set by its owner or its delegate." },
  ltv: {
    says: "How much of the collateral's value the Trove owes. The higher it is, the closer the Trove is to liquidation.",
    working: "debt ÷ (collateral × price)",
  },
  deposit: {
    says: "The BOLD in the deposit now, less what liquidations have used, with each BOLD counted at one dollar. For a deposit that has ended, everything put into it.",
    working: "deposit × one dollar",
  },
  pendingCollateral: {
    says: "Collateral from liquidations that the deposit can claim, and what it is worth at the price in the branch's price feed. For a deposit that has ended, the collateral it was paid.",
    working: "collateral to claim × price",
  },
  boldYield: { says: "The BOLD this deposit has been paid, at its deposits, withdrawals and claims." },
});
