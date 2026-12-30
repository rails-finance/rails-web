// What a Liquity V2 figure is, in words that hold no values, so each is the
// same on every Trove (scripts/test/receipt-notes.test.mjs). The overviews of
// Liquity V1 and the forks share some of these builders
// (liquity-family-first-view.tsx, and the debt in dollars on the forks' card),
// so a note used there has to hold for them too. With the inspector
// on they stand at the head of the figure's receipt, over its real figures
// (components/shared/prov-inspector.tsx), and a table's column heading opens
// its words alone, since each row has its own values. `working` is for a
// figure whose receipt has no formula in plain words, and for a column.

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
  },
  debtUsd: {
    says: "The debt with each stablecoin counted at one dollar, the value the protocol redeems it at.",
  },
  ltv: {
    says: "How much of the collateral's value the Trove owes. The higher it is, the closer the Trove is to liquidation.",
  },
  liquidationPrice: {
    says: "The collateral price at which the Trove can be liquidated. Interest raises it as the debt grows.",
  },
  liquidationDrop: {
    says: "How far the collateral's price can fall before the Trove can be liquidated.",
  },
  yearlyInterest: {
    says: "What the debt would cost over a year if the rate and the debt stayed as they are.",
  },
  yearlyInterestDelegated: {
    says: "What the debt would cost over a year if the rates and the debt stayed as they are. The delegate's fee is on top of the interest.",
  },
  peakDebt: {
    says: "The most the Trove has owed, taken after any event or just before a repayment, with the interest up to then.",
  },
  peakCollateral: {
    says: "The most collateral the Trove has held after any of its events, or just before a repayment.",
  },
  opened: { says: "The day of the transaction that opened the Trove." },
  ended: { says: "The day the Trove was liquidated, or was left with no debt and no collateral." },
  openFor: { says: "How long the Trove was open." },
  redemptions: {
    says: "How many times someone redeemed against the Trove, and the debt those redemptions cleared.",
  },
  redemptionCount: { says: "How many times someone redeemed against the Trove." },
  redeemedDebt: {
    says: "The debt redemptions have cleared from the Trove.",
    working: "the debt each redemption cleared, added up",
  },
  interestPaid: {
    says: "The interest and fees the Trove was charged over its life: the debt it repaid, had redeemed or had cleared by a liquidation, less what it borrowed.",
  },
  interestToDate: {
    says: "The interest and fees the Trove has been charged so far: the debt it has repaid or had redeemed, and what it still owes, less what it borrowed.",
  },
  interestToLastEvent: {
    says: "The interest and fees the Trove had been charged by its last event. Interest since then is not in it.",
  },
  collateralSeized: {
    says: "The collateral the liquidation took from the Trove. What was left over for the owner to claim is not in it.",
    working: "collateral taken − collateral left to claim",
  },
  collateralLeftUnread: {
    says: "All the collateral that left the Trove as it was liquidated. How much was set aside for the owner was not read.",
  },
  collateralClaimable: {
    says: "The collateral left over after the liquidation covered the debt. The owner can claim it.",
  },
  debtLiquidated: { says: "The debt cleared when the Trove was liquidated." },
  rateChanges: { says: "How many times the owner set a new interest rate." },
  delegateJoins: {
    says: "How many times the Trove joined a delegate's batch. Opening inside a batch counts as one.",
  },
  collateralPassed: {
    says: "The Trove's share of collateral from liquidations the Stability Pool did not cover. The contract records it at the Trove's next change.",
  },
  debtPassed: {
    says: "The Trove's share of debt from liquidations the Stability Pool did not cover. The contract records it at the Trove's next change.",
  },
  debtInFront: {
    says: "The debt redemptions reach before this Trove: that of every other Trove in the branch at this rate or lower, and of the branch's last dormant Trove.",
    working: "the debt of each Trove in front, added up",
  },
  trovesInFront: {
    says: "How many Troves redemptions reach before this one: every other Trove in the branch at this rate or lower, and the branch's last dormant Trove.",
  },
  dormantNext: {
    says: "A redemption can reach only one Trove below the minimum debt: the last one a redemption left there. It takes that one first, whatever its rate.",
  },
  dormantNoDebt: { says: "A dormant Trove with no debt has nothing to redeem against." },
  shareInFront: {
    says: "How much of the branch's debt redemptions reach before this Trove.",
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
  boldYield: { says: "The BOLD this deposit has been paid, as it was added to, drawn from or claimed." },
});
