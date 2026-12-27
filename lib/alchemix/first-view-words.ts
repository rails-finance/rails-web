// The words of an Alchemist position's overview (the first view): vault shares
// deposited in one market, its synthetic minted against them. Every amount is
// in its own token or in the asset under the vault; nothing is in dollars.

export const ALCHEMIX_FIRST_VIEW = {
  protocolTip:
    "Alchemix lends a synthetic token, such as alUSD, against shares in a yield vault. No interest is charged, and redemptions pay part of each loan off over time.",
  marketTip: (sym: string, under: string) =>
    `This market lends ${sym} against shares in a vault over ${under}. It counts one ${sym} as one ${under}.`,
  idLabel: "Position",
  idTip: "The number of the NFT that is this position. Whoever holds the NFT owns the position.",
  glance: "At a glance",
  glanceTip: (sym: string, under: string) =>
    `The deposit in blue and the debt in green, on one scale, in ${under}: the market counts one ${sym} as one ${under}. The orange mark is the liquidation threshold.`,
  deposit: "Deposit",
  depositTip: (myt: string, under: string) =>
    `What the position's ${myt} vault shares are worth in ${under}. The vault's yield raises that worth, and a loss lowers it.`,
  debt: "Debt",
  debtTip: (sym: string) =>
    `The ${sym} the position owes. No interest is added. It falls when the owner repays and when a redemption clears part of it.`,
  heldAs: "held as",
  ltv: "LTV",
  ltvTip:
    "Loan-to-value: the debt as a share of the deposit's worth. Minting and withdrawing must leave it below the maximum.",
  ltvMax: "max",
  drop: "Drop to liquidation",
  dropTip:
    "How far the vault's share price would have to fall for the LTV to reach the liquidation threshold, where anyone may liquidate the position. A liquidation costs 1.5% of the collateral above the debt.",
  redeemed: "Cleared by redemptions",
  redeemedTip:
    "The debt that redemptions have cleared since the position opened. Yield raises the collateral's worth and does not lower the debt.",
  redeemedUnread: "Not every redemption's figure could be read for this position, so no total is shown.",
  earmarked: "Earmarked debt",
  earmarkedTip:
    "The part of the debt set aside for redemptions to clear. It grows as deposits in Alchemix's Transmuter mature.",
  outcome: "Outcome",
  word: { collateral: "Closed", repaid: "Closed", redeemed: "Closed", liquidated: "Liquidated", unread: "Closed" },
  outcomeTip: {
    collateral: "The owner closed the position by paying its debt out of its own collateral.",
    repaid: "The debt was paid off and the owner took out the collateral.",
    redeemed: "A redemption cleared the last of the debt and took the last of the collateral.",
    liquidated: "A liquidator closed at least part of this position once its LTV reached the liquidation threshold.",
    unread: "The page has not read the position's whole history, so how it closed is not stated.",
  },
  ended: {
    collateral: "This position on Alchemix ({market}) was closed on {ended}, its debt paid out of its collateral.",
    repaid: "This position on Alchemix ({market}) was closed on {ended}, its debt paid off.",
    redeemed:
      "This position on Alchemix ({market}) was closed on {ended}, when a redemption cleared the last of its debt and took the last of its collateral.",
    /** It never owed anything. */
    withdrawn: "This position on Alchemix ({market}) was closed on {ended}.",
    liquidated: "This position on Alchemix ({market}) was liquidated on {liquidated}.",
    liquidatedThenClosed: "This position on Alchemix ({market}) was liquidated on {liquidated} and closed on {ended}.",
    liquidatedThenRedeemed:
      "This position on Alchemix ({market}) was liquidated on {liquidated} and closed on {ended}, when a redemption cleared the last of its debt and took the last of its collateral.",
    undated: "This position on Alchemix ({market}) is closed.",
  },
  peaks: " The most it held was {coll} and the most it owed was {debt}.",
  peakColl: " The most it held was {coll}.",
  /** The same two where a day had no share price. */
  peaksPart: " The most it held was {coll}, over the days with a price, and the most it owed was {debt}.",
  peakCollPart: " The most it held was {coll}, over the days with a price.",
  peakDebtAlone: " The most it owed was {debt}.",
  peakDeposit: "Peak deposit",
  peakDepositTip: (under: string, daysLeftOut: number) =>
    `The most the deposit was worth in ${under} at any reading on the timeline${daysLeftOut > 0 ? " with a share price" : ""}.`,
  peakDebt: "Peak debt",
  peakDebtTip: "The most the position owed at any reading on the timeline.",
  openFor: "Open for",
  openForTip: "From the event that opened the position to the one that emptied it.",
  openForLastTip: "From the event that last opened the position to the one that emptied it.",
  minted: "Minted",
  mintedTip: "Everything borrowed while the position was open.",
  paid: "Paid off by the owner",
  paidTip: "The debt cleared by burning, by repaying in vault shares and by closing with the collateral.",
  liquidated: "Cleared by liquidation",
  liquidatedTip: "The debt liquidators cleared in exchange for part of the collateral.",
  unread: "The page has not read the position's whole history, so this figure is not shown.",
  unstated: "Not every figure behind this total could be read, so it is not shown.",
  /** The open position's sentences. */
  holds: "This position on Alchemix ({market}) has {coll} deposited and owes {debt}.",
  holdsNoDebt: "This position on Alchemix ({market}) has {coll} deposited and owes nothing.",
  unsettled: "This position on Alchemix ({market}) has no current figures.",
  ltvIs: " Its LTV is {ltv}.",
  cleared: " Redemptions have cleared {amount} of its debt in {span}.",
  /** The note's lines. */
  net: "Those redemptions took {taken} of its collateral: {net} for its owner, counting the debt they cleared.",
  took: "Those redemptions took {taken} of its collateral.",
  netEnded: "Redemptions cleared {amount} of its debt and took {taken} of its collateral: {net} for its owner.",
  tookEnded: "Redemptions cleared {amount} of its debt and took {taken} of its collateral.",
  closedWith: "The owner paid the debt with {paid} of the collateral.",
  closedReturned: "The owner paid the debt with {paid} of the collateral and got {returned} back.",
  liquidatedOnce: (on: string) => `It was liquidated in part on ${on}.`,
  liquidatedOften: (n: number, on: string) => `It has been liquidated in part ${n} times, last on ${on}.`,
  earlier: (closed: string, from: string) =>
    `It was emptied on ${closed} and opened again on ${from}. The figures here start from then.`,
  earlierLiquidated: (when: string) => `Before that it was liquidated ${when}.`,
  v2: "{account} is this owner's account from before Alchemix V3, moved here in April 2026.",
  /** Over an ended position's timeline. */
  endedWindow:
    "This position closed on {date} (block {block}). Nothing on the market can change it after that, so the timeline shows no later redemptions.",
  endedWindowUndated:
    "This position closed at block {block}. Nothing on the market can change it after that, so the timeline shows no later redemptions.",
  /** The Lifetime flows Explanation's opening lines. */
  terms: {
    price:
      "One {vault} share is worth {price}. The vault's yield raises that price, and with it the collateral's worth; the debt stays as it is.",
    earmarked: "{earmarked} of the debt is set aside for redemptions.",
    earmarkedCost:
      "{earmarked} of the debt is set aside for redemptions. Clearing it all at today's share price would take {shares}.",
    earmarkedCostUnread:
      "{earmarked} of the debt is set aside for redemptions. Clearing it all at today's share price would take {shares}: the market's redemption fee was not read.",
    fee: "A redemption takes collateral worth the debt it clears, plus a {fee} fee.",
    feeUnread:
      "A redemption takes collateral worth the debt it clears, plus a {fee} fee: the market's rate was not read.",
    liquidations: "The {market} market has had {count} so far.",
    noLiquidations: "{count} on the {market} market has been liquidated so far.",
  },
  notice: {
    atThreshold: "Its LTV of {ltv} is at or past the liquidation threshold of {threshold}, so anyone may liquidate it.",
    overMax: "Its LTV is above the {max} maximum, so it cannot mint or withdraw until that falls.",
    unread: "The current figures did not come back. Reload the page to read them again.",
  },
} as const;
