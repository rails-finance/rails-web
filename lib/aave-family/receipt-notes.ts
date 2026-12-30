// What a figure of an Aave V3-shaped Pool's explorer is, in words that hold no
// values: Aave V3's and SparkLend's, on their positions, events, reserves and
// tables. An event's price, its value and its changes are the sentences every
// protocol shares (lib/shared/event-notes.ts); what is here is where Aave's
// meaning differs: a balance that grows by itself, a health factor, collateral
// that can be switched off, efficiency modes. Neither protocol is named, so a
// sentence has to hold for both. scripts/test/aave-receipt-notes.test.mjs.

import type { ReceiptNote } from "@/components/shared/provenance";
import { EVENT_NOUNS, eventNotes } from "../shared/event-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

type Side = "supply" | "debt";
type When = "before" | "after";

/** A balance either side of an event, or of the whole transaction. */
export const balanceNote = (side: Side, when: When, step: "event" | "transaction"): ReceiptNote => ({
  says: `What the position ${side === "supply" ? "supplied" : "owed"} of this asset ${
    when === "before" ? `just before this ${step}` : `once this ${step} was done`
  }, with the interest ${side === "supply" ? "earned" : "charged"} up to then.`,
});

/** The same from the amounts the events moved, where no index is held. */
export const principalNote = (side: Side, when: When): ReceiptNote => ({
  says: `What the position ${
    side === "supply"
      ? "had put into this supply, less what had left it,"
      : "had borrowed of this asset, less what had been cleared,"
  } ${when === "before" ? "before this event" : "once this event was done"}. Interest is not in it.`,
});

export const AAVE_EVENT_NOTES = {
  ...eventNotes(EVENT_NOUNS.aaveFamily),
  ...note({
    suppliedMoved: {
      says: "How much of the asset this event added to the supply, or took out of it. Interest earned since the event before is counted apart.",
    },
    borrowedMoved: {
      says: "How much of the asset this event added to the debt, or took off it. Interest charged since the event before is counted apart.",
    },
    movedUsd: {
      says: "What the amount that moved was worth at the price the Pool's oracle gave at this event's block.",
    },
    rowUsd: { says: "What the amount was worth at the price the Pool's oracle gave, as recorded with this event." },
    interestUsd: { says: "What that interest was worth at the price the Pool's oracle gave at this event's block." },
    interestUsdAll: {
      says: "What the interest since the event before this one was worth, each asset at the price the Pool's oracle gave at this event's block.",
    },
    noneSupplied: { says: "The position supplied none of this asset before this event." },
    noneOwed: { says: "The position owed none of this asset before this event." },
    earnedSince: { says: "The interest this supply earned since the event before this one." },
    chargedSince: { says: "The interest this debt built up since the event before this one." },
    earnedSinceMoved: { says: "The interest this supply earned since an event last changed it." },
    chargedSinceMoved: { says: "The interest this debt built up since an event last changed it." },
    acrossTransaction: {
      says: "The balance once this transaction was done, less the balance just before it. Interest up to this block is in both.",
    },
    line: { says: "How much of the asset the transaction moved this way, its events of this kind added up." },
    changeSince: { says: "The figure after this event, less the figure after the event before this one." },
    seized: { says: "The collateral the liquidator took in this liquidation." },
    cleared: { says: "The debt the liquidator repaid in this liquidation." },
    writtenOff: { says: "Debt the Pool wrote off because no collateral was left to cover it. Nobody repaid it." },
    premium: {
      says: "How much more the collateral taken was worth than the debt it cleared, as a share of that debt, at the prices at this event's block.",
    },
    bonusSet: {
      says: "The extra collateral a liquidator was due over the debt they repaid, as the Pool had it set for this asset at this event's block.",
    },
    bonusSetShared: {
      says: "The extra collateral a liquidation took over the debt it cleared, as the Pool had it set for this asset at this event's block. The protocol keeps a part of it, and the liquidator the rest.",
    },
    transferIn: {
      says: "The supply another account sent to this position, counted in the asset it stood for when it moved.",
    },
    transferOut: {
      says: "The supply this position sent to another account, counted in the asset it stood for when it moved.",
    },
    transferParty: { says: "The account on the other side of this transfer." },
    poolCaller: { says: "The contract that called the Pool on the wallet's behalf." },
    gateway: { says: "The contract that turns ETH into WETH, or back, on the way between the owner and the Pool." },
    paidTo: { says: "The contract the wallet named to receive this withdrawal." },
    thirdParty: {
      says: "The account that made this event for the position. The owner neither signed the transaction nor called the Pool.",
    },
    sale: {
      says: "What the wallet was paid in the same transaction as this transfer. Rails matched the two: no record on the chain joins them.",
    },
    swapBorrowed: {
      says: "What the swap added to this debt: the amount borrowed, less the unused part repaid at once.",
    },
    swapSent: { says: "What the swap took from this supply: the amount sent, less the unused part supplied back." },
    swapWithdrawn: { says: "The supply this swap took out of the position to sell." },
    swapSupplied: { says: "The supply this swap bought and put into the position." },
    swapBought: { says: "What the swap bought. It was paid out, so no balance in the position changed by it." },
    swapSold: {
      says: "What the swap sold from the wallet, the trading fee included. No balance in the position changed by it.",
    },
    swapVenue: {
      says: "Who carried out this swap. Rails matched its record to the position by the assets and the amounts.",
    },
    swapAdapter: {
      says: "Who carried out this swap. It keeps no record of the trade, so Rails matched it by the calls it made for the wallet.",
    },
  }),
};

/** The account's figures at an event: the Pool's arithmetic over every reserve. */
export const AAVE_ACCOUNT_NOTES = note({
  collateralTotal: {
    says: "What the position's collateral was worth at the prices the Pool's oracle gave at this event's block. A supply with its collateral switch off is not in it.",
    working: "each collateral balance × its price, added up",
  },
  debtTotal: {
    says: "What the position owed at the prices the Pool's oracle gave at this event's block. Debt at a stable rate is not in it.",
    working: "each debt × its price, added up",
  },
  suppliedTotal: {
    says: "What everything the position supplied was worth at the prices the Pool's oracle gave at this event's block, whether or not it backs the debt.",
    working: "each supply × its price, added up",
  },
  ltv: {
    says: "How much of the collateral's value the position owed, at the prices at this event's block.",
  },
  borrowable: {
    says: "How much more the position could borrow after this event. It is zero where the debt is already at the limit or past it.",
  },
  maxLtv: {
    says: "The most the position could borrow, as a share of its collateral's value: the limit on each asset it held, averaged by what each was worth.",
  },
  threshold: {
    says: "The share of the collateral's value the debt has to pass for the position to be liquidated: the threshold on each asset it held, averaged by what each was worth.",
  },
  health: {
    says: "How far the collateral covered the debt, with each asset counted only up to its liquidation threshold. Below one, the position can be liquidated.",
  },
  healthNoDebt: {
    says: "The health factor compares collateral with debt. The position owed nothing, so it has no limit.",
  },
  healthAtCall: {
    says: "How far the collateral covered the debt just before the liquidation, at the prices the liquidation ran at.",
  },
  ltvAtCall: {
    says: "How much of the collateral's value the position owed just before the liquidation, at the prices the liquidation ran at.",
  },
  canFall: {
    says: "How far the collateral's total value could have fallen from this event before the position could be liquidated, with the debt's value held where it was.",
  },
  collateralSwitch: {
    says: "Whether the position was using this supply as collateral. A supply switched off earns interest but backs no debt.",
  },
  efficiencyMode: {
    says: "The efficiency category the position had chosen, if it had one. The assets in a category are borrowed against at its limits in place of their usual ones.",
  },
  efficiencyModeSwitch: {
    says: "The efficiency category the position left, and the one it chose, in this transaction.",
  },
});

/** The figures of a position as it stands now, or as it ended. */
export const AAVE_POSITION_NOTES = note({
  supplied: {
    says: "What the position supplies of this asset, with the interest earned up to the Pool's last event Rails has on record.",
  },
  owed: {
    says: "What the position owes of this asset, with the interest charged up to the Pool's last event Rails has on record.",
  },
  suppliedRead: { says: "What the position supplies of this asset, interest included, as the asset's token gives it." },
  owedRead: { says: "What the position owes of this asset, interest included, as the asset's debt token gives it." },
  suppliedUsd: { says: "What the assets in this figure are worth, each at the price the Pool's oracle gives it." },
  owedUsd: { says: "What the debt is worth, each asset at the price the Pool's oracle gives it." },
  interestEarned: {
    says: "For each asset, the interest between one event and the next, added up since the supply last started from zero.",
    working: "interest since the supply started × price",
  },
  interestCharged: {
    says: "For each asset, the interest between one event and the next, added up since the debt last started from zero.",
    working: "interest since the debt started × price",
  },
  peakSupplied: {
    says: "The most of this asset the position supplied, taken after each of its events, with the interest up to then.",
  },
  peakOwed: {
    says: "The most of this asset the position owed, taken after each of its events, with the interest up to then.",
  },
  peakSuppliedSince: {
    says: "The most of this asset the position supplied since it was last opened, taken after each of its events, with the interest up to then.",
  },
  peakOwedSince: {
    says: "The most of this asset the position owed since it was last opened, taken after each of its events, with the interest up to then.",
  },
  health: {
    says: "How far the collateral covers the debt, with each asset counted only up to its liquidation threshold. Below one, the position can be liquidated.",
  },
  collateralAll: {
    says: "What the position's collateral is worth at the prices the Pool's oracle gives. A supply with its collateral switch off is not in it.",
  },
  owedAll: { says: "What the position owes in all, at the prices the Pool's oracle gives." },
  maxLtv: {
    says: "The most the position can borrow, as a share of its collateral's value: the limit on each asset it holds, averaged by what each is worth.",
  },
  room: {
    says: "How much more the position can borrow now, by the limits on the collateral it holds, less what it already owes.",
  },
  threshold: {
    says: "The share of the collateral's value the debt has to pass for the position to be liquidated: the threshold on each asset it holds, averaged by what each is worth.",
  },
  liquidationPrice: {
    says: "Nearly all the collateral is this one asset, so its price alone decides. The debt's value is held where it is.",
  },
  liquidationDrop: {
    says: "The fall in all the collateral's value together that brings the health factor to one, with the debt's value held where it is.",
  },
  borrowRate: { says: "What the Pool charges on this debt a year at the moment. It can change with every block." },
  borrowApy: {
    says: "What a year of this debt costs at the Pool's rate at the moment, with interest charged on the interest.",
  },
  averageRate: {
    says: "What the position pays a year on all its debt: the rate on each asset, averaged by how much of the debt it is.",
  },
  efficiencyMode: {
    says: "The efficiency category the wallet has chosen. The assets in it are borrowed against at its limits in place of their usual ones.",
  },
});

/** The Pool's answer for the account, by the name it gives each figure. */
export const ACCOUNT_WORDS: Readonly<Record<string, ReceiptNote>> = {
  healthFactor: AAVE_POSITION_NOTES.health,
  ltv: AAVE_POSITION_NOTES.maxLtv,
  currentLiquidationThreshold: AAVE_POSITION_NOTES.threshold,
  availableBorrowsBase: AAVE_POSITION_NOTES.room,
  totalCollateralBase: AAVE_POSITION_NOTES.collateralAll,
  totalDebtBase: AAVE_POSITION_NOTES.owedAll,
};

/** The figures of a reserve: one asset in the Pool, everyone's together. */
export const AAVE_RESERVE_NOTES = note({
  suppliedAll: {
    says: "What everyone has supplied to the Pool, each asset at the price the Pool's oracle gives it.",
  },
  borrowedAll: {
    says: "What everyone owes the Pool, each asset at the price the Pool's oracle gives it.",
  },
  count: { says: "How many assets the Pool lists, frozen and paused ones included." },
  supplied: {
    says: "What everyone has supplied of this asset, interest included, at the price the Pool's oracle gives it.",
  },
  borrowed: { says: "What everyone owes of this asset, interest included, at the price the Pool's oracle gives it." },
  suppliedTokens: {
    says: "What everyone has supplied of this asset, interest included. The oracle gives no price for it.",
  },
  available: { says: "What the Pool holds of this asset now: the most that can be withdrawn or borrowed at once." },
  availableDerived: {
    says: "What has been supplied of this asset less what has been borrowed: the most that can be withdrawn or borrowed at once.",
  },
  threshold: {
    says: "How much of this asset's value a debt can reach before the position is liquidated. At zero, the asset backs no debt by itself.",
  },
  modeThreshold: {
    says: "The liquidation threshold that applies to this asset for a wallet in an efficiency category.",
  },
  price: { says: "The price the Pool uses to value this asset, and to decide when a position can be liquidated." },
  rate: { says: "The yearly rate on this asset at the moment, the same for everyone. It can change with every block." },
  apy: {
    says: "What a year at the present rate comes to, with interest added to the interest. The rate is the same for everyone and can change with every block.",
  },
  factor: { says: "The part of the borrowers' interest the protocol keeps. The rest goes to the suppliers." },
  ltv: {
    says: "The most a wallet can borrow against this asset, as a share of its value. At zero, the asset adds nothing to what can be borrowed.",
  },
  bonus: { says: "The extra collateral a liquidation takes, as a share of the debt it repays." },
  capSupply: {
    says: "How much of the most the Pool allows to be supplied is already supplied. Interest due to the protocol counts towards it.",
  },
  capBorrow: { says: "How much of the most the Pool allows to be borrowed is already borrowed." },
  capClosed: { says: "The limit is set to a single token, which is how governance closes an asset to new business." },
  capNone: { says: "No limit applies to this side of the asset." },
  borrowOff: { says: "Governance has switched borrowing of this asset off. Debts already open stay open." },
  frozen: { says: "The asset takes no new supplies or loans. Withdrawing, repaying and liquidating still work." },
  paused: { says: "Nothing can be done with this asset: no supply, withdrawal, loan, repayment or liquidation." },
  backsNothingNew: {
    says: "The asset no longer lets a wallet borrow more, but it still counts as collateral for debts already open.",
  },
  deprecated: {
    says: "The protocol's documents list this asset as deprecated, and its usual limit on borrowing against it is zero.",
  },
  isolated: {
    says: "A wallet using this asset as collateral can borrow only certain assets, and all such wallets share one limit on what they borrow.",
  },
  siloed: { says: "A wallet that borrows this asset can borrow no other beside it." },
  kink: { says: "How much of the asset has to be borrowed before the borrow rate starts to climb steeply." },
  priceSource: { says: "The price feed the Pool's oracle reads for this asset." },
  deficit: { says: "Debt written off when no collateral was left to cover it, and not yet made good." },
  borrowRoom: {
    says: "How much more of this asset can be borrowed before its limit, at the price the Pool's oracle gives it.",
  },
  curve: {
    says: "The rates the asset would have at each level of borrowing, from the formula governance has set for it.",
  },
  rateThen: { says: "The rate in force at the end of that day, the same for everyone." },
  apyThen: {
    says: "What a year at the rate in force at the end of that day comes to, with interest added to the interest.",
  },
  utilizationThen: {
    says: "How much of the supply was borrowed at the end of that day, worked out from the two rates and the protocol's part of the interest.",
  },
  holderAmount: { says: "What this wallet holds on this side of the asset, as the ranking last counted it." },
  holderShare: {
    says: "This wallet's part of the whole side. The amount and the total were read at different times, so the share is close and may not be exact.",
  },
  configChange: { says: "A setting governance changed for this asset, on the day of the transaction that changed it." },
});

/** Bad debt on a reserve: what was written off, and what has been made good. */
export const AAVE_DEFICIT_NOTES = note({
  writeOff: {
    says: "Debt this account was left with once its collateral had gone. The Pool wrote it off, and nobody repaid it.",
  },
  seized: { says: "The collateral the liquidator took in the liquidation that came with this write-off." },
  repaid: { says: "The debt the liquidator repaid in the liquidation that came with this write-off." },
  writtenOffAll: { says: "Every write-off on this asset, added up." },
  writtenOffSmaller: { says: "The smaller write-offs, those with no row here, added up." },
  coveredDerived: {
    says: "What has been made good so far. Only a write-off raises the shortfall and only a payment lowers it, so it is what was written off less what is still outstanding.",
  },
  covered: { says: "What one payment made good, and who paid it." },
  coveredAll: { says: "Every payment towards this asset's written-off debt, added up." },
  byRecord: {
    says: "What should still be outstanding: every write-off less every payment. It is checked against what the Pool says.",
  },
  outstandingThen: { says: "What was still outstanding once this write-off or payment was done." },
  governance: { says: "The governance proposal that carried out the liquidations behind these write-offs." },
});

/** The line between two events that says how the market's rate moved. */
export const AAVE_RATE_NOTES = note({
  rate: {
    says: "The rate at each end of the stretch: the one the earlier event left in force, and the one just before the next event.",
  },
  rateLive: {
    says: "The rate at each end of the stretch: the one the last event left in force, and the one the Pool gives now.",
  },
  moved: { says: "How far the rate moved between the two events. A move the position caused is not in it." },
  movedLive: { says: "How far the rate has moved since the position's last event." },
  elapsed: { says: "The time between the two events." },
  elapsedLive: { says: "The time since the position's last event." },
  held: { says: "The balance the earlier event left, before any interest." },
  yearlyBefore: {
    says: "What a year would come to on the balance the earlier event left, at the rate at the start of the stretch.",
  },
  yearlyAfter: {
    says: "What a year would come to on the balance the earlier event left, at the rate at the end of the stretch.",
  },
});

/** The columns of the two protocols' tables: a listing's, and those on
 *  the wallet page. */
export const AAVE_TABLE_NOTES = note({
  supplied: {
    says: "What the position supplied, interest included, whether or not it backs a debt, and what it was worth when the list was last refreshed. For a position that has ended, the most it supplied.",
    working: "each supply × its price, added up",
  },
  debt: {
    says: "What the position owed, interest included, and what it was worth when the list was last refreshed. For a position that has ended, the most it owed.",
    working: "each debt × its price, added up",
  },
  suppliedNow: {
    says: "What the position supplies, interest included, and what it is worth at the prices the Pool's oracle gives. For a position that has ended, the most it supplied.",
    working: "each supply × its price, added up",
  },
  debtNow: {
    says: "What the position owes, interest included, and what it is worth at the prices the Pool's oracle gives. For a position that has ended, the most it owed.",
    working: "each debt × its price, added up",
  },
  health: {
    says: "How far the collateral covers the debt, with each asset counted only up to its liquidation threshold. Below one, the position can be liquidated.",
    working: "collateral × liquidation threshold ÷ debt",
  },
});
