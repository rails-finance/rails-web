// What a Liquity V1 figure is, in words that hold no values
// (scripts/test/receipt-notes.test.mjs). The figures V1 shares with Liquity V2
// take that family's words (lib/liquity/receipt-notes.ts, which says where a
// note shows). V1 charges no interest, states a collateral ratio, and redeems
// the lowest ratio first, so these differ. Where a figure is of more than
// one kind, its receipt picks the note by the condition the figure is read under.

import type { ReceiptNote } from "@/components/shared/provenance";
import { DEPOSIT_WORDS, STAKE_WORDS } from "./pool-first-view-words.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

/** The figures on a Trove's page. */
export const V1_TROVE_NOTES = note({
  ethPrice: { says: "The price Liquity uses for ETH now, when it liquidates or redeems." },
  ethPriceStored: { says: "The last ETH price Liquity stored. The price now was not read." },
  debt: {
    says: "What the Trove owes now, with its share of any debt passed to it from liquidated Troves.",
    working: "debt at the last event + debt passed to it",
  },
  debtLogged: { says: "What the Trove owed after its last event. Debt passed to it since then is not in it." },
  collateralUsdStored: {
    says: "What the collateral is worth at the last ETH price Liquity stored. The price now was not read.",
  },
  ratio: {
    says: "What the collateral is worth, as a share of the debt. Below the minimum, anyone can liquidate the Trove.",
    working: "collateral × ETH price ÷ debt",
  },
  ratioInRecovery: {
    says: "What the collateral is worth, as a share of the debt. In Recovery Mode a Trove above the minimum can be liquidated too, if its ratio is below the total collateral ratio and the Stability Pool can cover its debt.",
    working: "collateral × ETH price ÷ debt",
  },
  minimumRatio: { says: "A Trove whose collateral ratio is below this can be liquidated by anyone. It never changes." },
  criticalRatio: {
    says: "Recovery Mode is on while the total collateral ratio is below this. It never changes.",
  },
  totalRatio: {
    says: "What the collateral of all Troves together is worth, as a share of what they owe.",
    working: "all collateral × ETH price ÷ all debt",
  },
  liquidationPrice: {
    says: "The ETH price at which the Trove's collateral ratio reaches the minimum.",
    working: "debt × minimum ratio ÷ collateral",
  },
  liquidationPriceInRecovery: {
    says: "The ETH price at which the Trove's collateral ratio reaches the minimum. In Recovery Mode the Trove may be liquidated at a higher price.",
    working: "debt × minimum ratio ÷ collateral",
  },
  roomToBorrow: {
    says: "The LUSD the Trove could add to its debt before its collateral ratio falls to the minimum, or zero if it is there. The borrowing fee uses some of it.",
    working: "collateral × ETH price ÷ minimum ratio − debt",
  },
  roomToBorrowInRecovery: {
    says: "The LUSD the Trove could add to its debt before its collateral ratio falls to the one Recovery Mode applies. It is zero for a Trove under that ratio.",
    working: "collateral × ETH price ÷ Recovery Mode's ratio − debt",
  },
  debtInFront: {
    says: "What the Troves with a lower collateral ratio owe. Redemptions reach them before this one.",
    working: "the debt of each Trove in front, added up",
  },
  trovesInFront: {
    says: "How many Troves have a lower collateral ratio. Redemptions reach them before this one.",
  },
  shareInFront: { says: "The share of all Troves' debt that redemptions reach before this one." },
  peakCollateral: { says: "The most collateral the Trove has held after any of its events." },
  peakDebt: { says: "The most the Trove has owed after any of its events." },
  feesPaid: {
    says: "The fees added to the Trove's debt when it borrowed.",
    working: "each borrowing fee, added up",
  },
  ownerReceived: { says: "The LUSD the owner was paid when the Trove was opened and each time it borrowed." },
  ownerRepaid: { says: "The LUSD paid back to the Trove over its life." },
  ownerKept: {
    says: "The LUSD the Trove paid its owner, less the LUSD paid back to it.",
    working: "LUSD received − LUSD repaid",
  },
  ownerExtra: {
    says: "How much more LUSD was paid back to the Trove than its owner was paid.",
    working: "LUSD repaid − LUSD received",
  },
  surplus: { says: "The ETH left over when the Trove ended. Its owner can claim it." },
  surplusClaimed: { says: "The ETH left over when the Trove ended, which its owner has claimed." },
  surplusUsd: { says: "What the ETH left to claim is worth at the price Liquity uses now." },
  surplusUsdStored: {
    says: "What the ETH left to claim is worth at the last price Liquity stored. The price now was not read.",
  },
});

/** The columns of Liquity V1's tables: its listing's, and those of its Troves,
 *  deposits and stakes on the wallet page. */
export const V1_TABLE_NOTES = note({
  collateral: {
    says: "The collateral in the Trove after its last event, and what it is worth at the price in Liquity's price feed. For a Trove that has ended, the most it held.",
    working: "collateral × price",
  },
  debt: {
    says: "What the Trove owed after its last event, with each LUSD counted at one dollar. For a Trove that has ended, the most it owed.",
    working: "debt × one dollar",
  },
  ratio: {
    says: "What the collateral is worth, as a share of the debt. The lower it is, the closer the Trove is to liquidation.",
    working: "collateral × price ÷ debt",
  },
  deposit: {
    says: "The LUSD in the deposit now, or after its last event where the pool was not read. For a deposit that has ended, everything put into it.",
    working: "deposit × one dollar",
  },
  depositEth: {
    says: "ETH from liquidations that the deposit can claim, and what it is worth at the price in Liquity's price feed. For a deposit that has ended, the ETH it was paid.",
    working: "ETH to claim × price",
  },
  lqtyPaid: { says: "The LQTY this deposit has been paid, as it was added to, drawn from or claimed." },
  stake: { says: "The LQTY staked now. For a stake that has ended, everything put into it." },
  stakeEth: {
    says: "The stake's share of redemption fees, for its owner to claim, and what it is worth at the price in Liquity's price feed. For a stake that has ended, the ETH it was paid.",
    working: "ETH to claim × price",
  },
  lusdFees: {
    says: "The stake's share of borrowing fees, for its owner to claim. For a stake that has ended, the LUSD it was paid.",
  },
});

/** The figures of one event that Liquity V2 lacks. The rest take the
 *  shared set (lib/liquity/event-notes.ts). */
export const V1_EVENT_NOTES = note({
  price: { says: "The price of the collateral that Liquity had stored at the end of this event's block." },
  collateralUsd: {
    says: "What the collateral was worth at the price Liquity had stored for it at the end of this event's block.",
  },
  collateralMovedUsd: {
    says: "What the collateral this event moved was worth at the price Liquity had stored for it at the end of this event's block.",
  },
  changeAtPrice: {
    says: "The figure after this event, less the figure before it, both at the price Liquity had stored at the end of this event's block.",
  },
  ratio: {
    says: "What the collateral was worth, as a share of the debt, at the price Liquity had stored at the end of this event's block.",
  },
  received: { says: "The LUSD the owner was paid: what the event added to the debt, less the borrowing fee." },
  receivedOnOpen: {
    says: "The LUSD the owner was paid: what the event added to the debt, less the borrowing fee and the liquidation reserve.",
  },
  repaidToClose: {
    says: "The LUSD the owner paid to close the Trove. The liquidation reserve covered the rest of the debt.",
  },
  reserveMinted: { says: "LUSD added to the Trove's debt as it opened, and set aside to pay whoever liquidates it." },
  reserveHeld: { says: "Part of the Trove's debt, set aside as it opened to pay whoever liquidates it." },
  reserveBurned: {
    says: "The LUSD set aside when the Trove opened. Closing the Trove burned it, clearing as much debt.",
  },
  reserveRedeemed: {
    says: "The LUSD set aside when the Trove opened. It was burned to clear the last of the debt after the redemption.",
  },
  reservePaid: { says: "The LUSD set aside when the Trove opened, which went to whoever liquidated it." },
  clearedWithReserve: {
    says: "The debt a full redemption cleared: the redeemer's LUSD paid for all but the last part, and the liquidation reserve for that.",
  },
  redemptionTaken: {
    says: "The collateral given up for the debt redeemed. The redemption fee is taken out of it before the redeemer is paid.",
  },
  redemptionNetStored: {
    says: "The debt the redemption cleared, less what the collateral taken is worth at the last price Liquity stored. The price now was not read.",
  },
  leftAfterRedemption: {
    says: "The ETH still in the Trove once the redemption had cleared its debt, set aside for its owner to claim.",
  },
  toMinimum: { says: "How far the debt is above the least a Trove may owe. To repay more, its owner has to close it." },
  poolRepaid: { says: "The debt the Stability Pool's deposits repaid." },
  poolPaid: { says: "The ETH the Stability Pool was paid. Its depositors share it by the size of their deposits." },
  sharedOut: {
    says: "The debt and ETH the Stability Pool did not cover. The other open Troves share them by how much collateral each has.",
  },
  liquidatorPaid: {
    says: "What went to whoever called the liquidation: the liquidation reserve and a small part of the ETH.",
  },
  overDebt: {
    says: "How much more the Trove's collateral was worth than its debt, as a share of that debt. Below zero, the collateral was worth less.",
  },
  overDebtCapped: {
    says: "How much more the collateral the liquidation took was worth than the debt it cleared, as a share of that debt. The rest of the Trove's collateral was set aside for the owner.",
  },
  overDebtUnread: {
    says: "How much more the collateral the liquidation took was worth than the debt it cleared. How much was set aside for the owner was not read.",
  },
  liquidationTakenWhole: { says: "The ETH the liquidation took: all that the Trove held." },
  liquidationTaken: {
    says: "The ETH the liquidation took: what the Trove held, less the part set aside for its owner.",
  },
  liquidationLeftUnread: {
    says: "The ETH that left the Trove as it was liquidated. How much was set aside for the owner was not read.",
  },
  seizedUsd: {
    says: "What the collateral the liquidation took was worth at the price Liquity had stored for it at the end of this event's block.",
  },
  seizedUnread: {
    says: "What the collateral the liquidation took was worth. How much was set aside for the owner was not read.",
  },
  leftAfterLiquidation: { says: "The ETH the liquidation left over, set aside for the owner to claim." },
  redemptionsNet: {
    says: "The debt redemptions cleared, less what the ETH taken from the Trove was worth at the time of each.",
  },
  redemptionsNetNow: {
    says: "The debt redemptions cleared, less what the ETH taken from the Trove is worth at the price Liquity uses now.",
  },
  redemptionsNetStored: {
    says: "The debt redemptions cleared, less what the ETH taken from the Trove is worth at the last price Liquity stored. The price now was not read.",
  },
});

/** A Stability Pool deposit's figures, on its page, its events and the wallet
 *  page. Where the overview's tip says it, that sentence is the note. */
export const V1_DEPOSIT_NOTES = note({
  now: { says: DEPOSIT_WORDS.nowTip },
  ethToClaim: { says: DEPOSIT_WORDS.ethToClaimTip },
  lqtyToClaim: { says: DEPOSIT_WORDS.lqtyToClaimTip },
  usedSince: {
    says: "The LUSD liquidations have used since the deposit's last event. Its next event records it.",
    working: "deposit after the last event − deposit now",
  },
  share: {
    says: "How much of all the LUSD in the Stability Pool this deposit is.",
    working: "deposit now ÷ all deposits",
  },
  deposited: { says: DEPOSIT_WORDS.depositedTip, working: "each amount put in, added up" },
  withdrawn: { says: DEPOSIT_WORDS.withdrawnTip, working: "each amount taken out, added up" },
  usedAtEvents: {
    says: "The LUSD liquidations have used, as the deposit's events recorded it.",
    working: "what each event recorded as used, added up",
  },
  recorded: { says: "The LUSD in the deposit after its last event. What liquidations have used since is still in it." },
  ethPaid: {
    says: "The ETH the deposit's events have paid.",
    working: "the ETH each event paid, added up",
  },
  lqtyPaid: {
    says: "The LQTY the deposit's events have paid, with any front end's share taken out.",
    working: "the LQTY each event paid, added up",
  },
  used: { says: DEPOSIT_WORDS.usedTip },
  ethEarned: { says: DEPOSIT_WORDS.ethEarnedTip },
  lqtyEarned: {
    says: "All the LQTY issued to the deposit, with what is still to claim and without any front end's share.",
  },
  frontEnd: { says: "The front end the deposit was opened through. It may take a share of the deposit's LQTY." },
  ethToClaimUsd: { says: "What the ETH to claim is worth at the price Liquity uses now." },
  ethToClaimUsdStored: {
    says: "What the ETH to claim is worth at the last price Liquity stored. The price now was not read.",
  },
  netSince: {
    says: "What the ETH to claim is worth at the price Liquity uses now, less the LUSD liquidations used for it. LQTY is not counted.",
  },
  netSinceStored: {
    says: "What the ETH to claim is worth at the last price Liquity stored, less the LUSD liquidations used for it. The price now was not read, and LQTY is not counted.",
  },
  depositLast: { says: "The LUSD in the deposit after the event before this one." },
  usedBefore: { says: "The LUSD liquidations used between the event before and this one." },
  depositBefore: {
    says: "The LUSD in the deposit as this event began: what the event before left, less what liquidations used since.",
  },
  change: { says: "The LUSD this event put in or took out." },
  depositAfter: { says: "The LUSD in the deposit once this event was done." },
  ethIn: { says: "The ETH liquidations paid the deposit between the event before and this one." },
  ethOut: { says: "The ETH this event paid the depositor." },
  ethToTrove: { says: "The ETH this event moved into the depositor's Trove." },
  lqtyIn: { says: "The LQTY issued to the deposit since the event before, with any front end's share taken out." },
  lqtyOut: { says: "The LQTY this event paid the depositor." },
});

/** A total the index states while the chain has a later event it has not read. */
export const withoutLaterEvent = (n: ReceiptNote): ReceiptNote => ({
  ...n,
  says: `${n.says} A later event is not in it yet.`,
});

/** An LQTY stake's figures, as the deposit's. */
export const V1_STAKE_NOTES = note({
  now: { says: STAKE_WORDS.nowTip },
  lusdToClaim: { says: STAKE_WORDS.lusdToClaimTip },
  ethToClaim: { says: STAKE_WORDS.ethToClaimTip },
  share: { says: "How much of all the staked LQTY this stake is.", working: "this stake ÷ all stakes" },
  staked: { says: STAKE_WORDS.putInTip, working: "each amount put in, added up" },
  unstaked: { says: STAKE_WORDS.unstakedTip, working: "each amount taken out, added up" },
  recorded: { says: "The LQTY staked after the stake's last event. Only its events change it." },
  lusdPaid: {
    says: "The borrowing fees the stake's events have paid.",
    working: "the LUSD each event paid, added up",
  },
  ethPaid: {
    says: "The redemption fees the stake's events have paid.",
    working: "the ETH each event paid, added up",
  },
  lusdEarned: { says: "All the stake's share of borrowing fees, with what is still to claim." },
  ethEarned: { says: "All the stake's share of redemption fees, with what is still to claim." },
  stakeLast: { says: "The LQTY staked after the event before this one." },
  change: { says: "The LQTY this event staked or unstaked." },
  stakeAfter: { says: "The LQTY staked once this event was done." },
  lusdIn: { says: "The stake's share of the borrowing fees between the event before and this one." },
  ethIn: { says: "The stake's share of the redemption fees between the event before and this one." },
  lusdOut: { says: "The LUSD this event paid the staker." },
  ethOut: { says: "The ETH this event paid the staker." },
});

/** The figures of the system page. */
export const V1_SYSTEM_NOTES = note({
  debt: { says: "What all open Troves owe together." },
  collateral: { says: "The ETH in all open Troves together." },
  openTroves: { says: "How many Troves are open now." },
  recoveryMode: {
    says: "On while the total collateral ratio is below the critical ratio. Borrowing is then limited, and some Troves above the minimum can be liquidated.",
  },
  baseRate: { says: "The rate both fees are built on. Each redemption raises it, and it falls again with time." },
  redemptionFee: {
    says: "The share of the ETH redeemed that a redemption would be charged now, before its size adds to it.",
  },
  borrowingFee: { says: "The fee on new borrowing, as a share of the LUSD borrowed. It is charged once." },
  borrowingFeeInRecovery: {
    says: "The fee on new borrowing outside Recovery Mode, as a share of the LUSD borrowed. While Recovery Mode is on, none is charged.",
  },
  poolDeposits: { says: "All the LUSD in the Stability Pool now." },
  poolCover: { says: "The share of all open Troves' debt that the Stability Pool's deposits could repay." },
  queueLength: { says: "How many Troves are in the protocol's list, which it keeps in order of collateral ratio." },
  queueDebt: {
    says: "What every Trove in the list owes. Debt passed to a Trove since its last event is not in it.",
    working: "the debt of each Trove in the list, added up",
  },
  lowestRatio: {
    says: "The lowest collateral ratio of any open Trove: what its collateral is worth, as a share of its debt.",
  },
  belowMinimum: {
    says: "How many Troves have a collateral ratio below the minimum, so that anyone can liquidate them.",
  },
});

/** The totals over a wallet's Troves, deposit and stake. */
export const V1_WALLET_NOTES = note({
  collateral: {
    says: "The ETH in the wallet's open Troves, each as its last event left it.",
    working: "the collateral of each open Trove, added up",
  },
  debt: {
    says: "What the wallet's open Troves owe, each as its last event left it.",
    working: "the debt of each open Trove, added up",
  },
});
