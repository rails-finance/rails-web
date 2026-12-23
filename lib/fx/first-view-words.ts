// The words of an f(x) position's overview (the first view): an NFT in one
// pool, one collateral, fxUSD borrowed. The pool charges funding on the
// collateral, and keepers rebalance the position, then liquidate it, as its LTV
// passes the pool's two lines at the oracle's min price.

export const FX_FIRST_VIEW = {
  protocolTip:
    "f(x) Protocol lends fxUSD against wstETH or WBTC. Each position is an NFT its pool mints, and closing the position leaves the NFT with its owner, who can fund it again.",
  marketTip: (pool: string) =>
    `Each f(x) pool takes one collateral and has its own lines and funding. This position is in the ${pool} pool.`,
  idLabel: "Position number",
  idTip: "The id of the NFT the pool minted for this position. Each pool numbers its own.",
  glance: "At a glance",
  glanceTip: "What the position holds in blue and its debt in green, on one scale, at the oracle's anchor price.",
  glanceTipMark:
    "What the position holds in blue and its debt in green, on one scale, at the oracle's anchor price. The orange mark is the debt at which a keeper could liquidate the position at this price.",
  /** After the shared summary: how far the pool's two lines are. */
  lines:
    "The oracle's min price would have to fall {rebalance} for a keeper to be able to rebalance it, and {liquidate} to liquidate it.",
  pastRebalance: "At the oracle's min price it is past the pool's rebalance line, so a keeper can rebalance it.",
  pastLiquidate: "At the oracle's min price it is past the pool's liquidation line, so a keeper can liquidate it.",
  pastLine: "at or past the line now",
  unsettled: "The pool's figures for this position on f(x) ({market}) have not been read yet.",
  unstated: "an unstated amount",
  outcome: "Outcome",
  liquidatedTip:
    "A keeper liquidated at least part of this loan once its LTV passed the pool's liquidation line, so its outcome is Liquidated.",
  ended: {
    closed:
      "This position on f(x) ({market}) was closed on {ended}. The most it held was {coll} and the most it owed was {debt}.",
    liquidated:
      "This position on f(x) ({market}) was liquidated on {liquidated}. The most it held was {coll} and the most it owed was {debt}.",
    /** A partial liquidation, then the owner closed the rest. */
    liquidatedThenClosed:
      "This position on f(x) ({market}) was liquidated on {liquidated} and closed on {ended}. The most it held was {coll} and the most it owed was {debt}.",
    /** The history not read, or no listed event empties the loan. */
    closedUnread: "This position on f(x) ({market}) was closed on {ended}.",
    liquidatedUnread: "This position on f(x) ({market}) ended on {ended} after a liquidation.",
    closedUndated: "This position on f(x) ({market}) is closed.",
  },
  /** An ended summary where the NFT carried an earlier loan. */
  sinceReopened: (text: string, dated: boolean) =>
    text.replace("The most it held", `On its last loan,${dated ? " opened on {opened}," : ""} the most it held`),
  openFor: "Open for",
  openForTip: "From the event that opened the position to the event that emptied it.",
  openForLastTip: "From the event that opened the position's last loan to the event that emptied it.",
  funding: "Funding paid",
  fundingTip: "The collateral the pool charged as funding over the loan. It takes funding with no event.",
  seized: "Collateral seized",
  seizedTip: "The collateral liquidations took from the position.",
  cleared: "Debt cleared",
  clearedTip: "The debt liquidations removed: what liquidators repaid, and what the pool wrote off.",
  unread: "The page has not read the position's whole history, so this figure is not shown.",
  unended: "The events listed here do not show the loan ending, so this figure is not shown.",
  noEvents: "This position has no recorded events, so this figure is not shown.",
  failed: "The pool's figures at the loan's events could not be read, so this figure is not shown.",
  liquidatedOnce: (date: string) => `It was liquidated in part on ${date}.`,
  liquidatedOften: (n: number, date: string) => `It has been liquidated in part ${n} times, last on ${date}.`,
  endedBorrowing: (date: string) => `Its borrowing ended in a liquidation on ${date}.`,
  liquidatedTimes: (n: number) => (n === 1 ? "It has been liquidated once." : `It has been liquidated ${n} times.`),
  /** An earlier loan's liquidations; `when` as `earlierTimes` words them. */
  before: (loans: number, when: string) =>
    loans === 1
      ? `An earlier loan on this position was liquidated ${when}.`
      : `Earlier loans on this position were liquidated ${when}.`,
} as const;
