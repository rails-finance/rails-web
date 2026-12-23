// The words of a Maker vault's position overview (the first view).

export const MAKER_FIRST_VIEW = {
  protocolTip:
    "Maker lends DAI (USDS in Sky's LockStake Engine) against collateral locked in a vault. Each collateral type has its own stability fee and minimum ratio.",
  ilkTip: (ilk: string, mat: string | null) =>
    `The vault's collateral type, ${ilk}: its price feed, stability fee, minimum ratio and debt ceiling are set for ${ilk} alone.${mat ? ` Its minimum ratio is ${mat}.` : ""}`,
  glance: "At a glance",
  glanceTip: "The collateral's value in blue and the debt in green, on one scale.",
  glanceTipMat: (mat: string) =>
    `The collateral's value in blue and the debt in green, on one scale. The orange mark is where the collateral ratio falls to the type's minimum, ${mat}: there the vault can be liquidated.`,
  outcome: "Outcome",
  ended: {
    closed: "This {ilk} vault was closed on {ended}. At its peak it held {coll} against {debt} of debt.",
    moved:
      "This {ilk} vault was closed on {ended} by moving its collateral and debt to another vault. At its peak it held {coll} against {debt} of debt.",
    liquidated: "This {ilk} vault was liquidated on {seized}. At its peak it held {coll} against {debt} of debt.",
    liquidatedEmptied:
      "This {ilk} vault was liquidated on {seized}, and its owner emptied it on {ended}. At its peak it held {coll} against {debt} of debt.",
    liquidatedMoved:
      "This {ilk} vault was liquidated on {seized}, and what remained was moved to another vault on {ended}. At its peak it held {coll} against {debt} of debt.",
    liquidatedUndated: "This {ilk} vault was liquidated. At its peak it held {coll} against {debt} of debt.",
  },
  /** The outcome's tips where the card's do not say how the vault ended. */
  endedTip: {
    moved:
      "This vault's collateral and debt were moved to another vault. It still belongs to its owner and can take a new deposit.",
    liquidatedEmptied:
      "A liquidation took collateral from this vault, and its owner emptied it afterwards. It still belongs to its owner and can take a new deposit.",
    liquidatedMoved:
      "A liquidation took collateral from this vault, and what remained was moved to another vault. It still belongs to its owner and can take a new deposit.",
  },
  openFor: "Open for",
  openForTip: "From the row that filled the vault to the row that emptied it.",
  fee: "Stability fee paid",
  feeTip: (sym: string) =>
    `The stability fee the ${sym} debt built between the vault's rows, as its Lifetime flows replay finds it from the Vat's rate at each row.`,
  seized: "Collateral seized",
  seizedTip: "The collateral the vault's liquidations took to auction.",
  cleared: "Debt cleared",
  clearedTip: "The debt the vault's liquidations took off it.",
  penalty: "Liquidation penalty",
  penaltyTip: "What the auctions had to raise on top of the debt cleared.",
  shortfall: "Auction shortfall",
  shortfallTip: "What the auctions failed to raise of the debt and the penalty. The protocol absorbed it.",
  returned: "Collateral returned",
  returnedTip: "The collateral left once the auctions had raised the debt and the penalty, handed back to the vault.",
  auctionUnread: "The page has not read the vault's liquidation auctions, so this figure is not shown.",
  unread: "The page has not read the vault's whole history, so this figure is not shown.",
} as const;
