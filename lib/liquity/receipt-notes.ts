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

/** The figures on an event of a Trove. */
export const EVENT_NOTES = note({
  collateralAfter: { says: "The collateral in the Trove once this event was done." },
  collateralBefore: { says: "The collateral in the Trove just before this event." },
  collateralChange: {
    says: "The collateral this event moved into or out of the Trove, with any passed to it from a liquidated Trove.",
    working: "collateral after − collateral before",
  },
  collateralAct: {
    says: "The collateral this event added to the Trove or took out of it. Any passed to it from a liquidated Trove is stated separately.",
  },
  collateralPassed: { says: "Collateral passed to this Trove from a liquidated Trove, along with that Trove's debt." },
  collateralLeft: {
    says: "The collateral left once a redemption had cleared all the debt. The owner gets it by closing the Trove.",
  },
  collateralUsdBefore: {
    says: "What the collateral before this event was worth, at the price Liquity used when it happened.",
    working: "collateral before × price",
  },
  collateralUsdAfter: {
    says: "What the collateral after this event was worth, at the price Liquity used when it happened.",
    working: "collateral after × price",
  },
  debtAfter: {
    says: "What the Trove owed once this event was done, with the interest up to then and any one-off fee in it.",
  },
  debtBefore: { says: "What the Trove owed after its previous event. Interest since then is not in it." },
  debtBeforeWithInterest: {
    says: "What the Trove owed just before this event, with the interest up to then in it.",
    working: "debt at the previous event + interest since",
  },
  debtChange: {
    says: "What this event added to the debt or took off it: what was borrowed, repaid or cleared, any one-off fee, and any debt passed from a liquidated Trove. Interest is not in it.",
    working: "borrowed, repaid or cleared + one-off fee + debt passed to the Trove",
  },
  debtAct: {
    says: "What the owner borrowed or repaid, with any one-off fee. Any debt passed from a liquidated Trove is stated separately.",
    working: "borrowed or repaid + one-off fee",
  },
  debtMoved: {
    says: "What this event added to the debt or took off it. Interest, any one-off fee and any debt passed from a liquidated Trove are left out.",
    working: "debt after − debt before with interest − one-off fee − debt passed to the Trove",
  },
  debtPassed: { says: "Debt passed to this Trove from a liquidated Trove, along with that Trove's collateral." },
  upfrontFee: {
    says: "A one-off fee added to the debt when the Trove borrows, or when a rate is changed again soon after its last change.",
  },
  accrued: {
    says: "What the debt grew by since the previous event: the interest, and the delegate's fee where the Trove has a delegate.",
    working: "debt before × yearly rate and fee × the part of a year since",
  },
  rateAfter: {
    says: "The yearly interest rate once this event was done. The Trove pays it until the rate next changes.",
  },
  rateBefore: { says: "The yearly interest rate the Trove paid before this event." },
  delegateFee: {
    says: "What the delegate charges each year for setting the rate. It is on top of the interest and is added to the debt.",
  },
  yearlyInterest: {
    says: "What the interest would come to over a year if the debt and the rate stayed as this event left them.",
    working: "debt after × yearly rate",
  },
  yearlyFee: {
    says: "What the delegate's fee would come to over a year if the debt and the fee stayed as this event left them.",
    working: "debt after × delegate's yearly fee",
  },
  ltvAfter: {
    says: "How much of the collateral's value the Trove owed once this event was done, at the price Liquity used when it happened.",
    working: "debt after ÷ (collateral after × price)",
  },
  ltvBefore: {
    says: "How much of the collateral's value the Trove owed before this event. It uses the price at this event, so the change is the event's alone.",
    working: "debt before ÷ (collateral before × price)",
  },
  ltvChange: { says: "How far this event moved the LTV.", working: "LTV after − LTV before" },
  price: {
    says: "The collateral's price when this event happened: the one Liquity used, from Chainlink's price feeds.",
  },
  redemptionResult: {
    says: "Whether the redemption left the owner better or worse off, at the price when it happened. A redemption clears debt and takes collateral worth about the same.",
    working: "debt cleared at one dollar each − collateral taken × price",
  },
  redemptionToday: {
    says: "The same redemption at the price now: how far the collateral it took is from the debt it cleared.",
    working: "the gap between debt cleared at one dollar each and collateral taken × price now",
  },
  gas: {
    says: "What was paid to have the transaction processed, in ETH and in dollars at ETH's price then.",
    working: "gas used × gas price",
  },
  gasRun: {
    says: "What was paid to have these transactions processed, in ETH and in dollars at ETH's price at each.",
    working: "gas used × gas price for each transaction, added up",
  },
  movedTo: { says: "The account the Trove went to. Its collateral and debt went with it." },
  movedFrom: { says: "The account the Trove came from. Its collateral and debt came with it." },
  liquidationSurplus: {
    says: "The collateral left over after the liquidation covered the debt and the penalty. The owner can claim it.",
  },
  liquidationPrice: {
    says: "The collateral price at which the Trove could be liquidated once this event was done.",
    working: "debt after ÷ (collateral after × highest LTV allowed)",
  },
  maxLtv: {
    says: "The highest LTV a Trove can reach before it can be liquidated. Each branch's was fixed when its contracts were deployed.",
    working: "one ÷ lowest collateral ratio allowed",
  },
  since: {
    says: "How far the figure moved between the previous event and this one.",
    working: "after this event − after the previous event",
  },
  debtUsd: {
    says: "The debt in dollars, with each stablecoin counted at one dollar, the value the protocol redeems it at.",
    working: "debt × one dollar",
  },
  movedUsd: {
    says: "What the collateral this event moved was worth, at the price Liquity used when it happened.",
    working: "collateral moved × price",
  },
  heldUsd: {
    says: "What the collateral held after an event was worth, at the price Liquity used at that event.",
    working: "collateral × price",
  },
  marketMove: {
    says: "How much the value of the collateral changed because its price did, between the previous event and this one.",
    working: "collateral before × (price at this event − price at the previous event)",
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
