// What a figure on a Liquity V2 fork's page is, in words that hold no values:
// the shared event sentences (event-notes.ts) and Liquity V2's where they hold
// for a fork, and beside them those that take the fork's terms (its branch, its
// word for a dormant Trove, a ratio or an LTV) or its stablecoin. A figure whose
// meaning differs by case has a sentence for each, and its receipt picks by the
// condition the figure uses.

import type { ReceiptNote } from "@/components/shared/provenance";
import { V2_EVENT_NOTES as V2 } from "../liquity-v2/event-notes.ts";
import { TROVE_NOTES as TROVE } from "../liquity/receipt-notes.ts";
import { EVENT_NOUNS, eventNotes } from "./event-notes.ts";

export interface LiquityForkNoteTerms {
  /** The docs state a Trove's risk as an LTV; false, as collateral over debt. */
  ltv: boolean;
  /** That ratio in a sentence: "LTV", "collateralization ratio". */
  ratioText: string;
  /** One collateral's market: "branch", "borrow market". */
  branch: string;
  /** A Trove under the minimum debt: "dormant Trove", "zombie position". */
  dormantNoun: string;
}

const EVENT = eventNotes("liquityFork");
const AT_BLOCK = `at the price ${EVENT_NOUNS.liquityFork.pricedBy} put on it at this event's block`;

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

/** The ratio a minimum is set on. An LTV has a most and no least, so a fork that
 *  states one keeps the contracts' own ratio here. */
const minimumRatioText = (ltv: boolean, ratioText: string) => (ltv ? "collateral ratio" : ratioText);

/** The figures of one event whose words are the same on every fork. */
export const FORK_EVENT_NOTES = note({
  heldMoved: EVENT.heldMoved,
  heldAfter: EVENT.heldAfter,
  heldLast: EVENT.heldLast,
  heldUsd: EVENT.heldUsd,
  owedAfter: EVENT.owedAfter,
  owedLast: EVENT.owedLast,
  price: EVENT.price,
  fee: V2.fee,
  change: EVENT.change,
  changeAtPrice: EVENT.changeAtPrice,
  netMoved: V2.changeSince,
  owedMovedLogged: V2.owedMovedLogged,
  owedMovedApart: V2.owedMovedApart,
  owedJustBefore: V2.owedJustBefore,
  interest: V2.interest,
  interestAndFee: {
    says: "What the debt built up since the event before this one: the interest, the delegate's fee, and any fee the batch paid to change its rate early.",
  },
  heldPassed: V2.heldPassed,
  owedPassed: V2.owedPassed,
  yearlyInterest: V2.yearlyInterest,
  liquidationPrice: V2.liquidationPrice,
  passedTo: V2.passedTo,
  cameFrom: V2.cameFrom,
  rateBefore: V2.rateLast,
  rate: { says: "The yearly interest on the Trove's debt as of this event." },
  delegateFee: V2.delegateFee,
  delegateFeeLast: { says: "What the delegate charged each year on the Trove's debt before this event." },
  delegate: { says: "The account that set the Trove's interest rate at this event." },
  owedInBatch: { says: "The Trove's share of what its batch owed when the delegate made this change." },
  feeInBatch: { says: "The Trove's share of the fee the batch was charged for changing its rate early." },
  heldUsdBefore: { says: `What the collateral held before this event was worth, ${AT_BLOCK}.` },
  redemptionFee: { says: "The fee the redeemer paid. It stays in the Trove as collateral." },
  liquidatedUsd: { says: `What all the Trove's collateral was worth, ${AT_BLOCK}.` },
  collTaken: V2.liquidationTaken,
  collLeftUnread: V2.liquidationLeftUnread,
  collToPool: { says: "The collateral the Stability Pool received for the debt it repaid." },
  gasComp: { says: "The part of the collateral paid to whoever carried out the liquidation." },
  offset: { says: "The part of the Trove's debt the Stability Pool repaid." },
  surplus: V2.liquidationSurplus,
  surplusUsd: { says: `What the collateral set aside for the owner was worth, ${AT_BLOCK}.` },
  takenUsd: { says: `What the collateral the liquidation took was worth, ${AT_BLOCK}.` },
  heldUsdMoved: { says: `What the collateral this event moved was worth, ${AT_BLOCK}.` },
  heldUsdPassed: { says: `What the collateral passed to the Trove was worth, ${AT_BLOCK}.` },
  maxLtv: { says: "Anyone could liquidate a Trove here at this event if its LTV was above this." },
  noneHeld: { says: "The Trove held no collateral once this event was done." },
  owedUsd: TROVE.debtUsd,
});

/** The figures of one event. */
export const liquityForkEventNotes = (stable: string, { ltv, branch, ratioText }: LiquityForkNoteTerms) =>
  note({
    ...FORK_EVENT_NOTES,
    ratio: {
      says: ltv
        ? `How much of the collateral's value the Trove owed once this event was done, ${AT_BLOCK}.`
        : `What the collateral was worth once this event was done, as a share of the debt, ${AT_BLOCK}.`,
    },
    ratioBefore: {
      says: ltv
        ? `How much of the collateral's value the Trove owed after the event before this one, ${AT_BLOCK}.`
        : `What the collateral was worth after the event before this one, as a share of the debt, ${AT_BLOCK}.`,
    },
    minimumRatio: {
      says: `Anyone could liquidate a Trove here at this event if its ${minimumRatioText(ltv, ratioText)} was below this.`,
    },
    inDollars: { says: `The same amount in dollars, with each ${stable} counted at one dollar.` },
    redemptionPrice: {
      says: `The collateral price the ${branch} checked its Troves against for this redemption. The collateral paid out can be priced higher.`,
    },
    redemptionWhole: {
      says: `All the debt this redemption cleared in the ${branch}. It starts with the lowest interest rates, and may clear debt from several Troves.`,
    },
    liquidatedDebt: { says: `The debt the liquidation cleared, with each ${stable} counted at one dollar.` },
    liquidatedDebtLogged: {
      says: `What the Trove owed after the event before this one, with each ${stable} counted at one dollar. Interest since then is not in it.`,
    },
    liquidatedRatio: {
      says: ltv
        ? "The debt the liquidation cleared, as a share of what the Trove's collateral was worth."
        : "What the Trove's collateral was worth, as a share of the debt the liquidation cleared.",
    },
    collRedistributed: {
      says: `The collateral passed to the ${branch}'s other Troves, with the debt the Stability Pool did not repay.`,
    },
    redistributed: {
      says: `The part of the debt the Stability Pool did not repay. It passed to the ${branch}'s other Troves.`,
    },
  });

/** The figures of a Trove as it stands, and of a branch. */
export const liquityForkNotes = ({ ltv, branch, dormantNoun, ratioText }: LiquityForkNoteTerms) =>
  note({
    collateral: TROVE.collateral,
    collateralLogged: TROVE.collateralLogged,
    debt: TROVE.debt,
    debtLogged: TROVE.debtLogged,
    rate: TROVE.rate,
    rateLogged: {
      says: "The yearly interest on the Trove's debt as of its last event. Its delegate can have changed the rate since.",
    },
    yearlyInterest: TROVE.yearlyInterest,
    yearlyInterestDelegated: TROVE.yearlyInterestDelegated,
    liquidationPrice: TROVE.liquidationPrice,
    peakCollateral: { says: "The most collateral the Trove has held after any of its events." },
    peakDebt: { says: "The most the Trove has owed after any of its events." },
    ratio: ltv
      ? TROVE.ltv
      : {
          says: "What the collateral is worth, as a share of the debt. The lower it is, the closer the Trove is to liquidation.",
        },
    room: {
      says: ltv
        ? "How much more the Trove could borrow before its LTV reached the most allowed."
        : "How much more the Trove could borrow before its ratio fell to the least allowed.",
    },
    collateralUsd: { says: "What the collateral is worth at the price the protocol uses for it." },
    collateralUsdLast: {
      says: "What the collateral is worth at the last price the protocol stored for it. The price now could not be read.",
    },
    price: { says: "The price the protocol uses for this collateral." },
    priceLast: {
      says: "The last price the protocol stored for this collateral. The price now could not be read.",
    },
    debtInFront: {
      says: `The debt redemptions reach before this Trove: that of each Trove ahead of it in the ${branch}, lowest rate first, and of the last ${dormantNoun}, if it owes any.`,
      working: "the debt of each Trove in front, added up",
    },
    trovesInFront: {
      says: `How many Troves redemptions reach before this one: each Trove ahead of it in the ${branch}, lowest rate first, and the last ${dormantNoun}, if it owes any.`,
    },
    branchDebt: { says: `What all the Troves in this ${branch} owe, with interest up to now.` },
    branchCollateral: { says: `All the collateral in this ${branch}'s Troves.` },
    branchCollateralUsd: {
      says: `What all the collateral in this ${branch} is worth at the price the protocol uses for it.`,
    },
    branchRatio: { says: `What all the collateral in this ${branch} is worth, as a share of all its debt.` },
    criticalRatio: { says: `Borrowing in this ${branch} is limited while its total ratio is below this.` },
    shutdownRatio: { says: `This ${branch} can be shut down for good while its total ratio is below this.` },
    maxLtv: { says: "Anyone can liquidate a Trove here once its LTV is above this." },
    minimumRatio: {
      says: `Anyone can liquidate a Trove here once its ${minimumRatioText(ltv, ratioText)} is below this.`,
    },
    leastRatio: {
      says: `From this day, the lowest ${minimumRatioText(ltv, ratioText)} a Trove could have before it could be liquidated.`,
    },
    dormantNoDebt: { says: `A ${dormantNoun} with no debt has nothing to redeem against.` },
    queued: {
      says: `How many Troves here a redemption takes from in order of interest rate. A ${dormantNoun} is not among them.`,
    },
    dormant: {
      says: "How many Troves here a redemption left below the minimum debt.",
    },
    dormantAtLeast: {
      says: "How many Troves here a redemption left below the minimum debt. There may be more, as not every Trove was checked.",
    },
    lowestRate: { says: "The lowest yearly interest any Trove here in line for redemption pays." },
    rateSpan: { says: "The lowest and the highest yearly interest the Troves here in line for redemption pay." },
    averageRate: {
      says: "The average yearly interest of the Troves here in line for redemption. A Trove with more debt counts for more.",
    },
  });

/** The columns of a fork's tables: its listing's, and those of the wallet page. */
export const liquityForkTableNotes = (stable: string, { ltv }: LiquityForkNoteTerms) =>
  note({
    collateral: {
      says: "The collateral in the Trove after its last event, and what it is worth at the price in the protocol's price feed. For a Trove that has ended, the most it held.",
      working: "collateral × price",
    },
    debt: {
      says: `What the Trove owed after its last event, with each ${stable} counted at one dollar. Interest since then is not in it. For a Trove that has ended, the most it owed.`,
      working: "debt × one dollar",
    },
    rate: { says: "The yearly interest on the Trove's debt, set by its owner or its delegate." },
    ratio: ltv
      ? { says: TROVE.ltv.says, working: "debt ÷ (collateral × price)" }
      : {
          says: "What the collateral is worth, as a share of the debt. The lower it is, the closer the Trove is to liquidation.",
          working: "collateral × price ÷ debt",
        },
    deposit: {
      says: `The ${stable} in the deposit after its last event. For a deposit that has ended, everything put into it.`,
    },
    depositCollateral: { says: "The collateral from liquidations this deposit has been paid." },
    depositYield: { says: `The ${stable} this deposit has been paid, as it was added to, drawn from or claimed.` },
  });
