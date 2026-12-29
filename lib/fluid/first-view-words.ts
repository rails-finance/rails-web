// The words of a Fluid position's overview (the first view): an NFT in one
// vault, one collateral and one debt, each a token or shares in a Fluid DEX
// pool. The vault's oracle prices the collateral in the debt.

export const FLUID_FIRST_VIEW = {
  protocolTip:
    "Fluid lends from vaults, each with one collateral and one debt. A position is an NFT: closing it leaves the NFT with its owner, who can fund it again.",
  marketTip: (pair: string) =>
    `Each Fluid vault has one pair, with its limits and rates. This position's vault is ${pair}, and its oracle prices the collateral in the debt.`,
  idLabel: "Position number",
  idTip: "The id of the NFT Fluid minted for this position. All its vaults share one numbering.",
  glance: "At a glance",
  glanceTip:
    "What the position holds in blue and its debt in green, on one scale, at the price the vault's oracle gives liquidations.",
  glanceTipMark:
    "What the position holds in blue and its debt in green, on one scale, at the price the vault's oracle gives liquidations. The orange mark is the vault's liquidation threshold: past it, anyone may liquidate the position.",
  ratio: "Debt to collateral ratio",
  ratioTip:
    "The debt as a share of the collateral's value, at the price the vault's oracle gives liquidations. The vault reads its liquidation limits against it.",
  limitsTip: (l: { borrow: string; liquidate: string; max: string; penalty: string }) =>
    `The owner can borrow up to ${l.borrow}. Past ${l.liquidate} a liquidation can take enough to bring it back there, at a ${l.penalty} penalty, and past ${l.max} the vault can take all of it.`,
  tickTip: (tick: string) =>
    `The position sits in the vault's tick ${tick}. A tick holds the positions at one ratio, and a liquidation starts from the highest.`,
  liquidatesAt: "Liquidates at",
  liquidatesTip: (coll: string, debt: string) =>
    `The price of ${coll} in ${debt} at which the ratio reaches the vault's liquidation threshold, and how far that is from the oracle's price now.`,
  liquidatesSharesTip:
    "How far the vault oracle's price would have to fall for the ratio to reach the vault's liquidation threshold.",
  pastLine: "past the line now",
  room: "Room to borrow",
  roomTip: (limit: string) =>
    `How much more the owner can borrow before the ratio reaches ${limit}, the vault's limit, at the price its oracle gives for a borrow. That price can differ from the one it gives liquidations.`,
  /** After the shared summary: how far the threshold is. */
  fall: "{coll} would have to fall {fall} against {debt} for anyone to be able to liquidate it.",
  past: "It is past the vault's liquidation threshold.",
  /** After the collateral's label. */
  supplyRateTip: (rate: string) =>
    `The collateral earns the vault's supply rate, ${rate} a year now, which floats with how heavily the vault is used.`,
  none: (id: string) => `Rails has no Fluid position #${id}.`,
  statusWord: { open: "Open", closed: "Closed", liquidated: "Liquidated" },
  menu: { nft: "Position NFT", nftSub: "See it on OpenSea" },
  /** A leg in DEX pool shares has no price in Rails. */
  shares: {
    supply: "Its collateral is shares in a Fluid DEX pool, which Rails has no price for.",
    borrow: "Its debt is shares in a Fluid DEX pool, which Rails has no price for.",
    both: "Its collateral and its debt are shares in Fluid DEX pools, which Rails has no price for.",
  },
  sharesRatio: " The ratio is the vault's.",
  operators:
    "Another address has acted on this position. Anyone may add collateral or repay the debt, and only the address holding its NFT may withdraw or borrow.",
  dust: "Only dust is left in it.",
  unstated: "an unstated amount",
  outcome: "Outcome",
  liquidatedTip:
    "At least part of this position was liquidated after its ratio passed the vault's liquidation threshold, so its outcome is Liquidated. A liquidation can take part of a position, and its owner can close the rest.",
  absorbedTip:
    "The vault absorbed this position after its ratio passed the liquidation max limit: it took all of the collateral and cleared the debt. Its outcome is Liquidated.",
  ended: {
    closed:
      "This position on Fluid ({market}) was closed on {ended}. The most it held was {coll} and the most it owed was {debt}.",
    closedNoDebt:
      "This position on Fluid ({market}) was closed on {ended}. The most it held was {coll}, and it never borrowed.",
    liquidated:
      "This position on Fluid ({market}) was liquidated on {liquidated}. The most it held was {coll} and the most it owed was {debt}.",
    /** A partial liquidation, then the owner closed the rest. */
    liquidatedThenClosed:
      "This position on Fluid ({market}) was liquidated on {liquidated} and closed on {ended}. The most it held was {coll} and the most it owed was {debt}.",
    /** The same, on one day. */
    liquidatedAndClosed:
      "This position on Fluid ({market}) was liquidated and then closed on {ended}. The most it held was {coll} and the most it owed was {debt}.",
    /** The history not read, or no listed event empties the position. */
    closedUnread: "This position on Fluid ({market}) was closed on {ended}.",
    liquidatedUnread: "This position on Fluid ({market}) ended on {ended} after a liquidation.",
    closedUndated: "This position on Fluid ({market}) is closed. Its opening was not read.",
  },
  /** An ended summary where the NFT was emptied before and funded again:
   *  the sentence before says how long the last one was open, where its
   *  opening is `dated`. */
  sinceReopened: (text: string, dated: boolean) =>
    text.replace(
      "The most it held",
      dated ? "In that time the most it held" : "Since it was last opened, the most it held",
    ),
  openForTip: "From the event that opened the position to the event that emptied it.",
  openForLastTip: "From the event that last opened the position to the event that emptied it.",
  interest: "Interest paid",
  interestTip: "What the debt grew by between the position's events.",
  seized: "Collateral seized",
  seizedTip: "The collateral liquidations took from the position.",
  cleared: "Debt cleared",
  clearedTip: "The debt liquidations removed from the position.",
  unread: "The page has not read the position's whole history, so this figure is not shown.",
  unended: "No event listed here empties the position, so this figure is not shown.",
  balancesUnread: "The vault's balances at some of the position's events are not read, so this figure is not shown.",
  liquidatedOnce: (date: string) => `It was liquidated in part on ${date}.`,
  liquidatedOften: (n: number, date: string) =>
    `It has been liquidated in part ${n.toLocaleString("en-US")} times, last on ${date}.`,
  liquidatedTimes: (n: number) =>
    n === 1 ? "It has been liquidated once." : `It has been liquidated ${n.toLocaleString("en-US")} times.`,
  /** Liquidations before the position was last emptied; `when` as
   *  `earlierTimes` words them. */
  before: (when: string) => `Before it was last opened, it was liquidated ${when}.`,
  owner: "For the owner: kept the {kept} borrowed and not repaid; the liquidation took the collateral.",
} as const;
