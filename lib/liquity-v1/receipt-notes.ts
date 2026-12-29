// What a Liquity V1 figure is, in words that hold no values
// (scripts/test/receipt-notes.test.mjs). The figures V1 shares with Liquity V2
// take that family's words (lib/liquity/receipt-notes.ts, which says where a
// note shows). V1 charges no interest, states a collateral ratio, and redeems
// the lowest ratio first, so these are its own. Where a figure is of more than
// one kind, its receipt picks the note by the condition the figure is read under.

import type { ReceiptNote } from "@/components/shared/provenance";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

/** The figures on a Trove's page. */
export const V1_TROVE_NOTES = note({
  ethPrice: { says: "The price Liquity uses for ETH now, when it liquidates or redeems." },
  ethPriceStored: { says: "The last ETH price Liquity stored. Its price now was not read." },
  ethPriceAtEvent: { says: "The ETH price Liquity had stored at the end of the event's block." },
  debt: {
    says: "What the Trove owes now, with its share of any debt passed to it from liquidated Troves.",
    working: "debt at the last event + debt passed to it",
  },
  debtLogged: { says: "What the Trove owed after its last event. Debt passed to it since then is not in it." },
  collateralUsdStored: {
    says: "What the collateral is worth at the last ETH price Liquity stored. Its price now was not read.",
  },
  ratio: {
    says: "What the collateral is worth, as a share of the debt. Below the minimum, anyone can liquidate the Trove.",
    working: "collateral × ETH price ÷ debt",
  },
  ratioInRecovery: {
    says: "What the collateral is worth, as a share of the debt. In Recovery Mode a Trove above the minimum can be liquidated too, if its ratio is under that of all Troves together.",
    working: "collateral × ETH price ÷ debt",
  },
  minimumRatio: { says: "A Trove whose collateral ratio is below this can be liquidated by anyone. It never changes." },
  criticalRatio: {
    says: "Recovery Mode is on while the collateral ratio of all Troves together is below this. It never changes.",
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
    says: "The debt that would bring the Trove down to the minimum ratio, less the debt it has, or zero if it is already there. The borrowing fee uses some of it.",
    working: "collateral × ETH price ÷ minimum ratio − debt",
  },
  roomToBorrowInRecovery: {
    says: "The debt that would bring the Trove down to the ratio Recovery Mode asks for, less the debt it has. It is zero for a Trove already under that ratio.",
    working: "collateral × ETH price ÷ Recovery Mode's ratio − debt",
  },
  debtInFront: {
    says: "What the Troves with a lower collateral ratio owe. Redemptions reach them before this one.",
    working: "the debt of each Trove in front, added up",
  },
  trovesInFront: {
    says: "How many Troves have a lower collateral ratio. Redemptions reach them before this one.",
  },
  shareInFront: { says: "How much of the debt of all Troves redemptions reach before this one." },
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
    says: "What the ETH left to claim is worth at the last price Liquity stored. Its price now was not read.",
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
    says: "The LUSD in the deposit now, or after its last event where the pool was not read, with each LUSD counted at one dollar. For a deposit that has ended, everything put into it.",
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
