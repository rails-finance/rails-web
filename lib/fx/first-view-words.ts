// The words of an f(x) position's overview (the first view): an NFT in one
// pool, one collateral, fxUSD borrowed. The pool charges funding on the
// collateral, and keepers rebalance the position, then liquidate it, as its LTV
// passes the pool's two lines at the oracle's min price.

import { printCount } from "../shared/plural.ts";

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
  ltvTip: "The debt as a share of the collateral's value at the oracle's anchor price.",
  ltvMinTip: (ratio: string) => `The pool judges its lines at the oracle's min price, where the LTV is ${ratio}.`,
  withdrawTip: (ratio: string) =>
    `The owner can withdraw collateral while the LTV afterwards is at or under ${ratio} at the oracle's min price.`,
  /** The tick the position sits in and the ticks with debt above it. */
  tickTip: (tick: number, above: number | null) =>
    `The position sits in the pool's tick #${tick}. A rebalance moves a whole tick, and a redemption starts from the highest one with debt${
      above == null
        ? "."
        : above === 0
          ? ", which is this one."
          : `: ${above.toLocaleString("en-US")} such ${above === 1 ? "tick is" : "ticks are"} above it.`
    }`,
  redeemTip: (open: boolean) =>
    open ? "Redemption is open now." : "Redemption is closed now: it opens only while fxUSD trades below its peg.",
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
    closedUndated: "This position on f(x) ({market}) is closed. Its opening was not read.",
  },
  /** An ended summary where the NFT carried an earlier loan:
   *  the sentence before says how long the last one was open, where its
   *  opening is `dated`. */
  sinceReopened: (text: string, dated: boolean) =>
    text.replace("The most it held", dated ? "In that time the most it held" : "On its last loan, the most it held"),
  /** What the days count from there (`endedOn`). */
  lastOpening: "its last loan was opened",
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
  liquidatedOften: (n: number, date: string) =>
    `It has been liquidated in part ${printCount(n)} times, last on ${date}.`,
  endedBorrowing: (date: string) => `Its borrowing ended in a liquidation on ${date}.`,
  liquidatedTimes: (n: number) =>
    n === 1 ? "It has been liquidated once." : `It has been liquidated ${printCount(n)} times.`,
  /** What the pool moved without the owner (components/protocol/fx/fx-overview-lines.tsx). */
  poolTook: "took {taken} of its collateral",
  poolCleared: "cleared {cleared} of its debt",
  poolAdded: "added {added} of other positions' bad debt",
  poolMoved: "With no transaction from its owner, the pool {moves}{span}.",
  poolMovedReopened: " since the position was last opened",
  poolMovedWhole: " over the position's whole history",
  poolMovedUnsettled:
    "What the pool moved with no transaction from the owner is not shown until its figures for the position now have been read.",
  poolMovedFailed:
    "What the pool moved with no transaction from the owner is not shown, because its figures at the position's events could not be read.",
  poolMovedMismatch:
    "What the pool moved with no transaction from the owner is not shown, because the pool's figures at one of the position's events do not match what that event does.",
  fundingNow: "Funding takes collateral at {rate} a year now, about {amount} a year on this position.",
  heldBy: "Held by {holder} since {since}.",
  heldAndOpened: "Held by {holder} since {since}, opened by {opener}.",
  /** The timeline's line where the position has no event. */
  eventless:
    "This position has no recorded events: it was created by a path that logs nothing, so only the pool's current figures describe it.",
  statusWord: { open: "Open", closed: "Closed", liquidated: "Liquidated", unknown: "Not read yet" },
  menu: {
    pool: "The pool's page",
    tick: "The position's tick on the pool's page",
    nft: "Position NFT",
    nftSub: "Open it on OpenSea",
  },
  /** An earlier loan's liquidations; `when` as `earlierTimes` words them. */
  before: (loans: number, when: string) =>
    loans === 1
      ? `An earlier loan on this position was liquidated ${when}.`
      : `Earlier loans on this position were liquidated ${when}.`,
} as const;
