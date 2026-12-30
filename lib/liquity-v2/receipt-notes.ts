// What the figures of Liquity V2's Stability Pool, sBOLD, branch, redeemer and
// wallet pages are, in words that hold no values
// (scripts/test/receipt-notes.test.mjs). The deposit pages, the redemption chart
// and a delegate's run serve the forks too, so their notes take the pool's
// tokens or name none. A Trove's own are in lib/liquity/receipt-notes.ts.

import type { ReceiptNote } from "@/components/shared/provenance";
import { spFirstViewWords } from "./sp-first-view-words.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

/** A Stability Pool deposit's figures, on its page, its events and the wallet
 *  page. `S` is the pool's stablecoin, `c` its collateral, `branch` what the
 *  deployment calls a branch. Where the overview's tip says it, that sentence is
 *  the note. */
export const depositNotes = (S: string, c: string, branch = "branch") => {
  const tip = spFirstViewWords(S, c, branch);
  return note({
    now: { says: tip.nowTip },
    collToClaim: {
      says: `The ${c} a claim would pay out now: what liquidations have paid since the deposit's last event, and what earlier events left in the pool.`,
      working: "paid since the last event + left by earlier events",
    },
    yieldToClaim: {
      says: `The ${S} of interest the deposit has earned since its last event. What its next event does not pay out joins the deposit.`,
    },
    stash: { says: tip.stashedTip },
    collSince: { says: tip.sinceEventTip },
    usedSince: {
      says: `The ${S} liquidations have used since the deposit's last event. Its next event records it.`,
      working: "deposit after the last event − deposit now",
    },
    share: {
      says: `How much of all the ${S} in the ${c} Stability Pool this deposit is.`,
      working: "deposit now ÷ all deposits",
    },
    deposited: { says: tip.depositedTip, working: "each amount put in, added up" },
    withdrawn: { says: tip.withdrawnTip, working: "each amount taken out, added up" },
    usedAtEvents: {
      says: `The ${S} liquidations have used, as the deposit's events recorded it.`,
      working: "what each event recorded as used, added up",
    },
    kept: {
      says: `The ${S} yield that was not paid out and joined the deposit.`,
      working: "yield earned at each event − yield paid out, added up",
    },
    recorded: {
      says: `The ${S} in the deposit after its last event. What liquidations have used since is still in it.`,
    },
    yieldAtEvents: {
      says: `The ${S} yield the deposit had earned by its last event.`,
      working: "the yield each event recorded, added up",
    },
    yieldPaidOut: {
      says: `The ${S} yield the deposit's events have paid out.`,
      working: "the yield each event paid out, added up",
    },
    collAtEvents: {
      says: `The ${c} liquidations had paid the deposit by its last event.`,
      working: `the ${c} each event recorded, added up`,
    },
    collPaidOut: {
      says: `The ${c} the deposit's events have paid out.`,
      working: `the ${c} each event paid out, added up`,
    },
    stashRecorded: {
      says: `The ${c} left in the pool after the deposit's last event, for a later claim.`,
      working: "paid by liquidations − paid out",
    },
    used: { says: tip.burnedTip },
    yieldEarned: { says: tip.yieldEarnedOpenTip },
    collEarned: { says: tip.collEarnedTip },
    price: { says: `What one ${c} is worth, at the price the ${branch} uses now.` },
    priceStored: {
      says: `What one ${c} is worth, at the last price the ${branch} stored. The price now was not read.`,
    },
    // What has happened since the last event, taken together.
    sinceNet: {
      says: `The yield since the deposit's last event, less the ${S} liquidations used. The ${c} paid is not counted.`,
    },
    sinceNetUsd: {
      says: `What the ${c} liquidations have paid since the last event is worth now, and the yield since, less the ${S} they used. Each ${S} is counted at one dollar.`,
    },
    collSinceUsd: { says: `What the ${c} paid since the last event is worth, at the price the ${branch} uses now.` },
    beforeNext: {
      says: "What the deposit's next event will start from: the deposit now, and the yield since its last event.",
    },
    // One event.
    depositLast: { says: `The ${S} in the deposit after the event before this one.` },
    usedBefore: { says: `The ${S} liquidations used between the event before and this one.` },
    yieldIn: { says: `The ${S} yield the deposit earned between the event before and this one.` },
    depositBefore: {
      says: `The ${S} in the deposit as this event began: what the event before left, less what liquidations used since, with the yield since.`,
    },
    change: { says: `The ${S} this event put in or took out.` },
    yieldOut: { says: `The ${S} yield this event paid the depositor. The rest of the yield joined the deposit.` },
    depositAfter: { says: `The ${S} in the deposit once this event was done.` },
    depositMoved: {
      says: `How much the deposit changed at this event: the yield that joined it, less what liquidations used since the event before.`,
    },
    yieldAdded: { says: `The ${S} yield this event added to the deposit.`, working: "yield earned − yield paid out" },
    stashLast: { says: `The ${c} the event before this one left in the pool for a later claim.` },
    collIn: { says: `The ${c} liquidations paid the deposit between the event before and this one.` },
    stashBefore: {
      says: `The ${c} there was to claim as this event began: what the event before left, and what liquidations paid since.`,
    },
    collOut: { says: `The ${c} this event paid the depositor.` },
    stashAfter: { says: `The ${c} still in the pool once this event was done, for a later claim.` },
    collStashed: {
      says: `The ${c} this event left in the pool for a later claim.`,
      working: "paid by liquidations − paid out",
    },
    // One liquidation, and the liquidations between two events.
    liquidationUsed: {
      says: `The ${S} this liquidation used from the deposit.`,
      working: "deposit before − deposit after",
    },
    liquidationPaid: { says: `The ${c} this liquidation paid the deposit for the ${S} it used.` },
    liquidationPrice: { says: `What one ${c} was worth, at the price the liquidation used.` },
    liquidationValue: { says: `What the ${c} the liquidation paid was worth, at the price the liquidation used.` },
    liquidationNet: { says: `What the ${c} paid was worth, less the ${S} the liquidation used.` },
    spanUsed: { says: `The ${S} these liquidations used from the deposit.` },
    spanPaid: { says: `The ${c} these liquidations paid the deposit.` },
    spanValue: { says: `What the ${c} these liquidations paid was worth, each at the price it used.` },
    spanNet: {
      says: `What the ${c} these liquidations paid was worth, each at the price it used, less the ${S} they used.`,
    },
  });
};

export type DepositNoteKey = keyof ReturnType<typeof depositNotes>;

/** A total the index states while the chain has a later event it has not read. */
export const withoutLaterEvent = (n: ReceiptNote): ReceiptNote => ({
  ...n,
  says: `${n.says} A later event is not in it yet.`,
});

/** The sBOLD vault's page, and a wallet's shares in it. */
export const SBOLD_NOTES = note({
  assets: {
    says: "The BOLD the vault says it has in total.",
  },
  shares: { says: "How many sBOLD there are." },
  sharePrice: { says: "The BOLD the vault says one sBOLD is worth." },
  perShare: { says: "The vault's BOLD, shared out equally over every sBOLD." },
  idle: { says: "The BOLD the vault holds outside the Stability Pools." },
  deposit: { says: "The vault's BOLD in this Stability Pool now, after every liquidation so far." },
  yield: { says: "The BOLD yield the three Stability Pools owe the vault, not yet paid to it." },
  collateral: {
    says: "The collateral liquidations have paid the vault: what it can still claim from the Stability Pool, and what it holds.",
  },
  difference: {
    says: "What the vault says it has in total, less its deposits, their yield and its BOLD added up here.",
  },
  sharesHeld: { says: "The sBOLD in this wallet." },
  claim: { says: "The BOLD the vault says this wallet's sBOLD is worth." },
  proRata: { says: "The wallet's part of the vault's BOLD, by its part of all sBOLD." },
  claimDifference: {
    says: "The wallet's part of the vault's BOLD, less what the vault says its sBOLD is worth.",
  },
});

/** A branch's figures while its critical ratio is in play. */
export const BRANCH_NOTES = note({
  ratio: {
    says: "What all the collateral in the branch is worth, as a share of all its debt.",
    working: "all collateral × price ÷ all debt",
  },
  criticalRatio: { says: "Borrowing in the branch is limited while its total ratio is below this. It never changes." },
  shutdownPrice: {
    says: "The collateral price at which the branch could be shut down for good, if its collateral and debt stayed as they are.",
    working: "shutdown ratio × all debt ÷ all collateral",
  },
  delegatedFloor: {
    says: "The lowest collateral ratio a change may leave a Trove at when a delegate sets its rate.",
    working: "minimum ratio + buffer",
  },
  maxLtv: { says: "Anyone can liquidate a Trove here once its LTV is above this." },
  minimumRatio: { says: "Anyone can liquidate a Trove here once its collateral ratio is below this." },
  poolDeposits: {
    says: "All the BOLD deposited in this branch's Stability Pool, there to repay the debt of liquidated Troves.",
  },
  allDeposits: { says: "The BOLD in the three Stability Pools together." },
  branchDebt: { says: "What all the Troves in the branch owe, with interest up to now." },
  allDebt: { says: "What all the Troves in the three branches owe, with interest up to now." },
  poolCover: {
    says: "How much of the branch's debt its Stability Pool could repay.",
    working: "pool deposits ÷ branch debt",
  },
  allCover: {
    says: "How much of all three branches' debt the pools hold together. Each pool repays only its branch's debt.",
    working: "all pool deposits ÷ all branch debt",
  },
  ratioAfterClose: {
    says: "What the branch's total ratio would be with this Trove closed. The Trove can be closed only if that is at or above the critical ratio.",
    working: "(all collateral − the Trove's) × price ÷ (all debt − the Trove's)",
  },
});

/** The redeemer page: the wallet's totals, then one redemption. */
export const REDEEMER_NOTES = note({
  redeemed: { says: "All the BOLD this wallet has redeemed." },
  redeemedOnBranch: { says: "The BOLD this wallet has redeemed on this branch." },
  received: {
    says: "The collateral this wallet's redemptions have paid out on this branch, after the redemption fee.",
  },
  troves: { says: "How many Troves this wallet's redemptions have cleared debt from." },
  transactions: { says: "How many transactions this wallet has sent that redeemed BOLD." },
  bold: { says: "The debt this redemption cleared from the Trove." },
  collateral: { says: "The collateral the redemption took out of the Trove. The redemption fee stayed in the Trove." },
  rate: { says: "The yearly interest the Trove paid when it was redeemed against." },
});

/** The totals over a wallet's Troves and deposits. */
export const WALLET_NOTES = note({
  collateral: {
    says: "The collateral in the wallet's open Troves, each as its last event left it.",
    working: "the collateral of each open Trove, added up",
  },
  collateralUnpriced: {
    says: "The collateral in the wallet's open Troves on each branch, each as its last event left it. A price was not read, so there is no total in dollars.",
  },
  collateralUsd: {
    says: "What the collateral in the wallet's open Troves is worth at Liquity's latest prices.",
  },
  debt: {
    says: "What the wallet's open Troves owe, each as its last event left it. Interest since then is not in it.",
    working: "the debt of each open Trove, added up",
  },
  deposits: {
    says: "The BOLD in the wallet's open deposits, each as its last event left it. What liquidations have used since is still in it.",
    working: "each open deposit, added up",
  },
});

/** BOLD's market price. */
export const BOLD_NOTES = note({
  price: {
    says: "What one BOLD last traded at in its Curve pool, with USDC at one dollar. A Trove's debt is still counted at one dollar for each BOLD.",
  },
});

/** The redemption chart's day, and a delegate's run of rate changes. */
export const ACTIVITY_NOTES = note({
  redeemed: {
    says: "What was redeemed that day against every Trove with this collateral, this one included.",
    working: "each redemption that day, added up",
  },
  noneRedeemed: { says: "No redemption against a Trove with this collateral is recorded for that day." },
  reached: {
    says: "The highest rate among the Troves redeemed against. A Trove already under the minimum debt is left out, since it is taken whatever its rate.",
  },
  ownRate: { says: "The yearly interest this Trove was paying at the end of the day." },
  stablePrice: { says: "What the stablecoin last traded at by the end of the day, in its market pool." },
  taken: { says: "The debt redemptions cleared from this Trove that day.", working: "each redemption's, added up" },
  runInterest: {
    says: "The interest and the delegate's fee the debt built up over these rate changes.",
    working: "each rate change's, added up",
  },
  runFee: {
    says: "The borrowing fees these rate changes added to the debt. A change made too soon after the last one is charged one.",
    working: "each rate change's, added up",
  },
  runMove: {
    says: "How much the debt grew by this rate change: the interest and the delegate's fee since the event before, and any borrowing fee.",
  },
  runFirstRate: { says: "The rate the Trove paid before the first of these changes." },
  runLastRate: { says: "The rate the last of these changes set." },
  runLowest: { says: "The lowest rate over these changes, the rate before the first included." },
  runHighest: { says: "The highest rate over these changes, the rate before the first included." },
  runRate: { says: "The rate after the last of these changes, less the rate before the first." },
});
