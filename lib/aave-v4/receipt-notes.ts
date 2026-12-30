// What a figure of Aave V4's explorer is, in words that hold no values. What V4
// shares with Aave V3 and SparkLend is said once, in
// lib/aave-family/receipt-notes.ts; here is what a spoke, a hub, a collateral
// factor and a premium add. scripts/test/aave-v4-receipt-notes.test.mjs.

import type { ReceiptNote } from "@/components/shared/provenance";
import { balanceNote } from "../aave-family/receipt-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

const PREMIUM_APART = "The premium charged for riskier collateral is not in it.";

/** A balance either side of an event. A debt's is the drawn debt alone. */
export const v4BalanceNote = (side: "supply" | "debt", when: "before" | "after"): ReceiptNote => {
  const { says } = balanceNote(side, when, "event");
  return { says: side === "debt" ? `${says} ${PREMIUM_APART}` : says };
};

export const V4_EVENT_NOTES = note({
  healthBefore: {
    says: "How far the collateral covered the debt at the end of the block before this event, with each asset counted only up to its collateral factor. Below one, the position can be liquidated.",
  },
  healthAfter: {
    says: "How far the collateral covered the debt at the end of this event's block, with each asset counted only up to its collateral factor. Below one, the position can be liquidated.",
  },
  price: { says: "The last price recorded on the chain for this asset, at this event's block or before it." },
  heldUsd: {
    says: "What the balance was worth at the asset's last recorded price, at this event's block or before it.",
  },
  movedUsd: {
    says: "What the amount that moved was worth at the asset's last recorded price, at this event's block or before it.",
  },
  interestUsd: {
    says: "What that interest was worth at the asset's last recorded price, at this event's block or before it.",
  },
  interestUsdAll: {
    says: "What the interest since the event before this one was worth, each asset at its last recorded price.",
  },
  suppliedLast: {
    says: "What the supplies were worth after the event before this one, each at its last recorded price then.",
  },
  owedLast: {
    says: "What the debt was worth after the event before this one, each asset at its last recorded price then.",
  },
  suppliedBefore: { says: "What the supplies were worth just before this event, each at its last recorded price." },
  owedBefore: { says: "What the debt was worth just before this event, each asset at its last recorded price." },
  suppliedAfter: { says: "What the supplies were worth once this event was done, each at its last recorded price." },
  owedAfter: { says: "What the debt was worth once this event was done, each asset at its last recorded price." },
  thirdParty: {
    says: "The account that made this event for the position. The owner neither signed the transaction nor called the contract.",
  },
  owner: { says: "The account whose position this event changed. The wallet on this page made the event for them." },
  heldRate: {
    says: "What a year of this debt cost at the rate the hub had set when this event ran, with interest charged on the interest.",
  },
  ratio: { says: "What the supplies were worth after this event, as a share of what the debt was worth." },
  ltv: { says: "How much of the supplies' value the position owed after this event, at the prices at its block." },
  room: { says: "How much more the position could borrow after this event before its health factor reached one." },
  factor: {
    says: "The share of the collateral's value that counted towards covering the debt: the factor on each asset, averaged by what each was worth.",
  },
});

export const V4_POSITION_NOTES = note({
  supplied: { says: "What the position supplies of this asset, with the interest earned up to the latest block." },
  owed: { says: "What the position owes of this asset, with the interest charged up to the latest block." },
  suppliedListed: {
    says: "What the position supplied of this asset when Rails last read its balance, with the interest earned up to then.",
  },
  owedListed: {
    says: "What the position owed of this asset when Rails last read its balance, with the interest charged up to then.",
  },
  suppliedThen: {
    says: "What the position supplied of this asset after its last event. The newer balance was not read, so the interest since is left out.",
  },
  owedThen: {
    says: "What the position owed of this asset after its last event. The newer balance was not read, so the interest since is left out.",
  },
  suppliedMoved: {
    says: "What the position put into this supply, less what left it. The balance was not read, so no interest is in it.",
  },
  owedMoved: {
    says: "What the position borrowed of this asset, less what was cleared. The balance was not read, so no interest is in it.",
  },
  worth: {
    says: "What these balances are worth, each at its price on the chain, added up.",
    working: "each balance × its price, added up",
  },
  collateralWorth: {
    says: "What the collateral is worth, each asset at its price on the chain. A supply that is not used as collateral is not in it.",
    working: "each collateral balance × its price, added up",
  },
  peakCollateral: {
    says: "The most the supplies were worth after any one event, with each balance at its last recorded price then.",
  },
  peakDebt: {
    says: "The most the debt was worth after any one event, with each balance at its last recorded price then.",
  },
  peakCollateralPart: {
    says: "The most the supplies were worth after any one event, with each balance at its last recorded price then. A moment when it held an asset with no price is not counted, so the peak can be higher.",
  },
  peakDebtPart: {
    says: "The most the debt was worth after any one event, with each balance at its last recorded price then. A moment when it held an asset with no price is not counted, so the peak can be higher.",
  },
  health: {
    says: "How far the collateral covers the debt, with each asset counted only up to its collateral factor. Below one, the position can be liquidated.",
  },
  healthListed: {
    says: "How far the collateral covered the debt at the last stored balances and prices, with each asset counted only up to its collateral factor. Below one, the position can be liquidated.",
  },
  factor: {
    says: "The share of the collateral's value that counts towards covering the debt: the factor on each asset, averaged by what each is worth.",
  },
  room: { says: "How much more the position can borrow before its health factor reaches one." },
  bonus: {
    says: "The most extra collateral a liquidation of this position can take, as a share of the debt it repays.",
  },
  remainder: {
    says: "A liquidation that would leave less than this behind, of the debt or of the collateral, takes all of it instead.",
  },
  liquidationPrice: {
    says: "The collateral is one asset, so its price alone decides. The debt's value is held where it is.",
  },
  liquidationRatio: {
    says: "The collateral's price counted in the debt asset, since the two tend to move together. Below it, the position can be liquidated.",
  },
  borrowRate: {
    says: "What a year of this debt costs at the last rate the hub recorded, with interest charged on the interest.",
  },
  yearlyCost: { says: "What the debt would cost over a year if neither the balance nor the rate changed." },
  interestEarned: {
    says: "The supplies now, less what the position's events put in and took out. What is left over is the interest.",
  },
  interestCharged: {
    says: "The debt now, less what the position's events borrowed and repaid. What is left over is the interest.",
  },
  lifePaid: {
    says: "The interest charged between one event and the next since the position last started from nothing, each part at the price at the event that ended it.",
  },
  lifeEarned: {
    says: "The interest earned between one event and the next since the position last started from nothing, each part at the price at the event that ended it.",
  },
  lifeSeized: {
    says: "The collateral that liquidations took since the position last started from nothing, each at the price at that liquidation.",
  },
});

/** The figures of a spoke, a hub, and an asset on either. */
export const V4_MARKET_NOTES = note({
  assetCount: { says: "How many assets the spoke lists. A token it draws from two hubs counts twice." },
  hubAssetCount: { says: "How many assets the hub holds for at least one spoke." },
  positions: { says: "How many wallets had a balance on this spoke when each was last read." },
  hubPositions: {
    says: "How many wallets had a balance when each was last read, on the spokes whose collateral sits in this hub.",
  },
  suppliedAll: { says: "What everyone has supplied here, interest included, each asset at its price on the chain." },
  borrowedAll: {
    says: "What everyone owes here, interest and premium included, each asset at its price on the chain.",
  },
  supplied: { says: "What everyone has supplied of this asset here, interest included." },
  borrowed: { says: "What everyone owes of this asset here, interest and premium included." },
  suppliedHub: { says: "What everyone has supplied of this asset to the hub, through every spoke, interest included." },
  borrowedHub: {
    says: "What everyone owes the hub of this asset, through every spoke, interest and premium included.",
  },
  liquidity: {
    says: "What has been supplied of this asset less what has been borrowed. Both are stored totals, so it is an estimate.",
  },
  capSupply: { says: "The most of this asset the hub accepts from this spoke." },
  capBorrow: { says: "The most of this asset this spoke can draw from the hub to lend." },
  utilization: { says: "How much of the asset is borrowed, as a share of everything the hub has to lend." },
  utilizationStored: { says: "How much of what was supplied to the hub is borrowed, through every spoke together." },
  creditUsed: { says: "How much of the most this spoke can draw from the hub it has already drawn." },
  borrowRate: {
    says: "What a year at the hub's rate comes to, with interest added to the interest. A borrower with riskier collateral pays a premium on top.",
  },
  supplyRate: {
    says: "What a year of supplying comes to: the interest and premium borrowers pay, shared over everything supplied, less the hub's fee.",
  },
  supplyRateStored: {
    says: "What a year of supplying comes to: the interest and premium borrowers pay, shared over everything supplied, less the hub's fee. It is an estimate from stored totals.",
  },
  fee: { says: "The part of the borrowers' interest the hub keeps. The rest goes to the suppliers." },
  factor: {
    says: "How much of this asset's value counts towards covering a debt. A position keeps the factor it last took, so an older one can differ.",
  },
  line: { says: "Whether the hub lets this spoke add and draw this asset." },
  available: {
    says: "The most of this asset the spoke can still lend: what the hub holds, or what is left of the spoke's limit, whichever is less.",
  },
  oraclePrice: {
    says: "The price the spoke uses to value this asset, and to decide when a position can be liquidated.",
  },
  bonus: { says: "The most extra collateral a liquidation can take, as a share of the debt it repays." },
  bonusFee: { says: "The part of the liquidator's extra collateral the protocol keeps." },
  risk: {
    says: "How risky the spoke rates this asset as collateral. The higher it is, the more a borrower using it pays above the borrow rate.",
  },
  borrowable: { says: "Whether the spoke lends this asset." },
  pausedWhether: { says: "Whether the spoke has paused this asset. While it is paused, nothing can be done with it." },
  paused: { says: "The spoke has paused this asset, so nothing can be done with it." },
  frozen: { says: "The asset takes no new supplies or loans. Withdrawing and repaying still work." },
  halted: { says: "The hub has stopped this spoke from adding or drawing this asset." },
  kink: { says: "How much of the asset has to be borrowed before the borrow rate starts to climb steeply." },
  curve: { says: "The rates the asset would have at each level of borrowing, from the settings the hub uses." },
  liquidation: {
    says: "How far a liquidation restores the health factor, and how the extra collateral grows as the position gets worse.",
  },
  configAll: { says: "A setting for every asset on the spoke, as this transaction changed it." },
  config: { says: "A setting for this asset, as this transaction changed it." },
  rateThen: {
    says: "What a year at the hub's rate at the end of that day comes to, with interest added to the interest.",
  },
  holderSupplied: { says: "What this wallet supplies of the asset here, when its balance was last read." },
  holderOwed: { says: "What this wallet owes of the asset here, premium included, when its balance was last read." },
});

/** A setting read at the latest block, by the name its receipt gives it. */
export const V4_PARAM_NOTES: Readonly<Record<string, ReceiptNote>> = {
  "oracle price": V4_MARKET_NOTES.oraclePrice,
  "collateral factor": V4_MARKET_NOTES.factor,
  "max liquidation bonus": V4_MARKET_NOTES.bonus,
  "liquidation fee": V4_MARKET_NOTES.bonusFee,
  "collateral risk": V4_MARKET_NOTES.risk,
  borrowable: V4_MARKET_NOTES.borrowable,
  paused: V4_MARKET_NOTES.paused,
  frozen: V4_MARKET_NOTES.frozen,
  halted: V4_MARKET_NOTES.halted,
  "supply cap": V4_MARKET_NOTES.capSupply,
  "borrow cap": V4_MARKET_NOTES.capBorrow,
  "liquidity fee": V4_MARKET_NOTES.fee,
  "line status": V4_MARKET_NOTES.line,
  "optimal usage ratio": V4_MARKET_NOTES.kink,
};

/** The columns of the positions table, on the listing and the wallet page. */
export const V4_TABLE_NOTES = note({
  supplied: {
    says: "What the position supplied on this spoke, interest included, whether or not it backs a debt, and what it was worth at the last stored price.",
    working: "each supply × its price, added up",
  },
  debt: {
    says: "What the position owed on this spoke, interest included, and what it was worth at the last stored price.",
    working: "each debt × its price, added up",
  },
  health: { ...V4_POSITION_NOTES.healthListed, working: "collateral × collateral factor ÷ debt" },
});
