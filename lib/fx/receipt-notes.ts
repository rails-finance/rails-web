// What an f(x) figure is, in words that hold no values
// (scripts/test/receipt-notes.test.mjs; lib/liquity/receipt-notes.ts says where a
// note shows). The pool moves a position with no transaction of its owner's:
// funding takes collateral, a rebalance or a redemption takes collateral and
// clears debt, and another position's bad debt is shared out. A note names the
// oracle's price by the leg the figure uses.

import type { ReceiptNote } from "@/components/shared/provenance";
import { eventNotes } from "../shared/event-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;

const MIN = "at the oracle's min price, the lowest it gives";
const FACE = "with each fxUSD counted at one dollar. fxUSD can trade above or below that";

/** The figures on a position's page and card, now and over its life. */
export const FX_POSITION_NOTES = note({
  collateral: {
    says: "The collateral in the position when the pool was last read. Funding, rebalances and redemptions up to then have been taken off.",
  },
  debt: {
    says: "What the position owed when the pool was last read. Rebalances, redemptions and any bad debt shared out up to then are in it.",
  },
  collateralUsd: {
    says: "What the collateral is worth at the oracle's anchor price, the one the position's LTV uses.",
  },
  ltv: {
    says: "The debt as a share of what the collateral is worth, at the oracle's anchor price. The higher it is, the closer the position is to a rebalance.",
    working: "debt ÷ (collateral × anchor price)",
  },
  ltvAtMin: {
    says: `The LTV ${MIN}. The pool holds this one against its rebalance and liquidation lines.`,
    working: "debt ÷ (collateral × min price)",
  },
  anchorPrice: { says: "The oracle's anchor price for the collateral. A position's LTV is worked out at this one." },
  minPrice: {
    says: "The lowest price the oracle gives for the collateral. The pool judges borrowing, rebalances and liquidations at this one.",
  },
  rebalanceLine: {
    says: "The LTV from which a keeper can rebalance the position: collateral is taken to repay part of its debt, and the keeper is paid a bounty.",
  },
  liquidationLine: {
    says: "The LTV from which a keeper can liquidate the position, for a larger bounty than a rebalance pays.",
  },
  lineAtMin: {
    says: "The oracle's min price at which the position's LTV reaches this line, with its collateral and debt as they are. Funding takes collateral over time, which raises this price.",
    working: "debt ÷ (collateral × line)",
  },
  fallToLine: {
    says: "How far the oracle's min price would have to fall for the position's LTV to reach this line, with its collateral and debt as they are.",
  },
  lineAtAnchor: {
    says: "The oracle's anchor price at which the position's LTV reaches this line, with its collateral and debt as they are. Funding takes collateral over time, which raises this price.",
    working: "anchor price × LTV ÷ line",
  },
  fundingRate: {
    says: "The share of every position's collateral that the pool would take as funding over a year, at the rate now. Funding has no event.",
  },
  fundingYear: {
    says: "What funding would take from this position over a year, at the rate now and with the collateral it holds now.",
    working: "collateral × yearly funding rate",
  },
  poolTook: {
    says: "The collateral the pool took with no transaction from the owner: funding, and what rebalances, redemptions and pool-wide liquidations took.",
  },
  poolCleared: {
    says: "The debt the pool cleared with no transaction from the owner, through rebalances, redemptions and pool-wide liquidations.",
  },
  poolAdded: {
    says: "Debt that liquidations of other positions left unpaid. The pool shares it out over every position's debt.",
  },
  peakCollateral: { says: "The most collateral the position held just before or after any event of its latest loan." },
  peakDebt: { says: "The most the position owed just before or after any event of its latest loan." },
  fundingPaid: {
    says: "The collateral the pool took as funding over the position's latest loan.",
    working: "the funding between events and at each event, added up",
  },
  seized: {
    says: "The collateral liquidations took from the position over its latest loan.",
    working: "the amount at each liquidation, added up",
  },
  cleared: {
    says: "The debt liquidations took off the position over its latest loan: what was repaid, and what the pool wrote off.",
    working: "the amount at each liquidation, added up",
  },
});

/** What rebalances cost a position's owner, over all of them. */
export const FX_REBALANCE_NOTES = note({
  taken: {
    says: "What the collateral that rebalances took was worth, at the oracle's min price just before each one.",
    working: "the collateral taken × min price at each rebalance, added up",
  },
  cleared: {
    says: "The debt rebalances repaid for the position.",
    working: "the debt cleared at each rebalance, added up",
  },
  over: { says: "The gap between what the collateral taken was worth and the debt it repaid." },
  bounty: {
    says: "What the keepers were paid for the rebalances. The pool sets it as a share of the debt repaid, and it comes out of the position's collateral.",
    working: "the debt cleared × bounty at each rebalance, added up",
  },
  rest: {
    says: "What is left of that gap once the bounty is taken off. The price's move between the two blocks makes it, with any funding taken at the rebalance.",
  },
});

/** A position's figures before and after an event. */
export const FX_EVENT_NOTES = note({
  ...eventNotes("fx"),
  heldJustBefore: { says: "The collateral in the position just before this event." },
  owedJustBefore: { says: "What the position owed just before this event." },
  heldUsdLast: {
    says: "What the collateral was worth after the event before this one, at the price the pool's oracle put on it then.",
  },
  marketMove: {
    says: "What the change in price did, in dollars, to the collateral the position held between the two events.",
    working: "collateral × (price now − price then)",
  },
  marketMoveUnread: {
    says: "There is no figure here, because the prices at the two events cannot be compared: one was not read, or they are two different prices of the oracle's.",
  },
  noPrice: { says: "There is no dollar figure here, because no price for the collateral was read." },
  unread: { says: "There is no figure here, because the position was not read at the event before this one." },
  funding: { says: "The collateral the pool took as funding since the event before this one." },
  fundingInside: {
    says: "Funding the pool took at the start of this transaction, for the time since it last took any.",
  },
  debtByPool: {
    says: "How much the pool changed the debt between the event before this one and this one, with no transaction from the owner.",
  },
  owedUsd: { says: `This debt in dollars, ${FACE}.` },
  ltvBefore: { says: "The debt as a share of what the collateral was worth just before this event." },
  ltvAfter: {
    says: "The debt as a share of what the collateral was worth once this event was done. The higher it is, the closer the position is to a rebalance.",
    ofBlock:
      "The debt as a share of what the collateral was worth at the end of this block. The higher it is, the closer the position is to a rebalance.",
  },
  rebalancePrice: {
    says: "The oracle's min price at which a keeper could rebalance the position, with the collateral and debt this event left.",
    working: "debt ÷ (collateral × rebalance line)",
  },
  rebalancePriceMoved: {
    says: "How far the price at which a keeper could rebalance the position has moved since the event before this one.",
  },
  debtFromEvents: {
    says: "What the position's own events add up to. The pool also changes a debt with no event of the position's, so what it owed can differ.",
  },
  fee: { says: "The fee taken on this event, in the collateral's token." },
  fees: {
    says: "The fees charged on this event, as a share of each amount moved. They depend on the account that made the call.",
  },
  feeInDebt: {
    says: "How much this event changed the debt. The fee on borrowing comes out of the fxUSD created, and the fee on repaying is paid on top.",
  },
  toKeeper: { says: "The collateral the liquidator received." },
  protocolShare: {
    says: "The protocol's part of the bounty: the collateral the position lost, less what the liquidator received.",
  },
  repaidFxusd: { says: "The debt the liquidator repaid in fxUSD." },
  repaidStable: { says: "The debt the liquidator repaid in USDC." },
  repaid: {
    says: "All the debt the liquidator repaid, in fxUSD and USDC together.",
    working: "fxUSD repaid + USDC repaid",
  },
  unpaid: {
    says: "The debt the liquidation left unpaid. The pool took it off this position and shared it out over the others.",
    working: "debt just before − debt repaid",
  },
  inPoolUnit: {
    says: "The same amount in the unit the pool counts its collateral in: staked ETH, at the wrapped token's rate at this block.",
    working: "amount × rate",
  },
  unitRate: { says: "How much staked ETH one unit of the wrapped token stood for at this block." },
  tookPart: {
    says: "Why this event is on the timeline: the position was in the group of positions, called a tick, that the pool moved at once.",
  },
  wholeCollateral: {
    says: "The collateral taken from every position the event reached. This position's part is the change in its collateral.",
  },
  wholeDebt: {
    says: "The debt cleared for every position the event reached. This position's part is the change in its debt.",
  },
  from: { says: "The address that held the position's NFT before this transfer." },
  to: { says: "The address the position's NFT went to, and control of the position with it." },
  sender: { says: "The address that sent this transaction. It was not the position's owner." },
  lineSet: {
    says: "The LTV at which this line stood from this change until the next, for every position in the pool.",
  },
});

/** A pool, on its page and in the list of pools, and above the list of positions as last read. */
export const FX_POOL_NOTES = note({
  open: { says: "How many positions in the pool were open when the pool was last read, and how many it has ever had." },
  collateralRead: { says: "All the collateral in the pool when it was last read, in the unit the pool counts it in." },
  collateralUsdRead: {
    says: "What the pool's collateral was worth when it was last read, at the price in the pool's last position event.",
  },
  debtRead: { says: "All the fxUSD owed to the pool when it was last read." },
  priceLogged: { says: "The price the pool's oracle gave for the collateral at the pool's last position event." },
  collateral: { says: "All the collateral in the pool now, in the unit the pool counts it in." },
  debt: { says: "All the fxUSD owed to the pool now." },
  opened: { says: "How many positions have ever been opened in the pool, those closed since included." },
  ltv: {
    says: "What is owed to the pool as a share of what all its collateral is worth, at the oracle's anchor price.",
    working: "debt ÷ (collateral × anchor price)",
  },
  fundingRate: {
    says: "The share of every position's collateral that the pool would take as funding over a year, at the rate now.",
  },
  fundingTaken: { says: "When the pool last took funding. It does so before each change to any of its positions." },
  anchorPrice: { says: "The oracle's anchor price for the collateral. A position's LTV is worked out at this one." },
  minPrice: {
    says: "The lowest price the oracle gives for the collateral. The pool judges rebalances and liquidations at this one.",
  },
  maxPrice: {
    says: "The highest price the oracle gives for the collateral. A redemption pays out collateral at this one.",
  },
  borrowLine: { says: "The highest LTV a position can have once its owner has borrowed or withdrawn." },
  rebalanceLine: {
    says: "The LTV from which a keeper can rebalance a tick, a group of positions with nearly the same LTV: collateral is taken from all of them to repay part of their debt.",
  },
  liquidationLine: {
    says: "The LTV from which a keeper can liquidate a tick whole. Debt the collateral cannot cover is shared out over the pool's other positions.",
  },
  redeemShare: { says: "The most of a tick's debt one redemption can clear before it moves on to the next tick down." },
  borrowPaused: { says: "Whether new borrowing from the pool is switched off." },
  redeemPaused: { says: "Whether redemptions from the pool are switched off." },
  redeemOpen: { says: "Whether redemption is open. It opens only while fxUSD trades far enough below its peg." },
  fees: {
    says: "What the pool charges on each deposit, withdrawal, borrowing and repayment, unless other fees are set for the account that calls it.",
  },
  collateralCap: { says: "How much of the collateral's token the pool holds, and the most it can take." },
  debtCap: { says: "The most fxUSD that can be borrowed from the pool." },
  debtIndex: {
    says: "How much one share of the pool's debt has grown since the start. It rises when a liquidation leaves debt unpaid, and every position's debt grows with it.",
  },
  collateralIndex: {
    says: "How far funding has cut what one share of the pool's collateral stands for since the start. As it rises, every position holds less.",
  },
  indexesOff: {
    says: "The pool's shares and indexes do not come to its totals on this read, so the figures for each tick may be wrong.",
  },
  ticks: { says: "How many ticks hold debt now. A tick is a group of positions with nearly the same LTV." },
  topTick: { says: "The tick with the highest LTV that holds debt. A redemption starts here and works down." },
  rearranged: {
    says: "How many times the pool has made a new record for a tick. It makes one each time a rebalance, a liquidation or a redemption moves a tick's positions.",
  },
  tick: {
    says: "One tick: a group of positions with nearly the same LTV, which the pool rebalances, liquidates and redeems from together.",
  },
  tickDebt: { says: "What the positions in this tick owe, all together.", working: "debt shares × debt index" },
  tickCollateral: {
    says: "The collateral the positions in this tick hold, all together.",
    working: "collateral shares ÷ collateral index",
  },
  tickLtv: {
    says: `This tick's debt as a share of what its collateral is worth, ${MIN}. The pool holds it against the rebalance and liquidation lines.`,
    working: "debt ÷ (collateral × min price)",
  },
  tickShare: { says: "This tick's share of what is owed to the pool.", working: "the tick's debt ÷ the pool's debt" },
  addsUp: { says: "The debt in all the ticks adds up to all the debt in the pool." },
  doesNotAddUp: {
    says: "The debt in the ticks does not add up to all the debt in the pool, so a tick may be missing from this read.",
  },
  outsideTicks: { says: "The collateral in no tick. It is in positions that owe nothing." },
  dustTicks: { says: "How many ticks owe too little for the pool to rebalance or liquidate them." },
});

/** The headings of the position table. */
export const FX_TABLE_NOTES = note({
  collateral: {
    says: "The collateral in the position when the pool was last read, and what it is worth at the pool oracle's price, as Rails last read it.",
    working: "collateral × price",
  },
  debt: { says: "What the position owed in fxUSD when the pool was last read." },
  ltv: {
    says: "The debt as a share of what the collateral is worth, at the oracle's anchor price. The higher it is, the closer the position is to a rebalance.",
  },
});
