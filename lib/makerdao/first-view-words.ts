// The words of a Maker vault's position overview (the first view).

export const MAKER_FIRST_VIEW = {
  protocolTip:
    "Maker lends DAI (USDS in Sky's LockStake Engine) against collateral locked in a vault. Each collateral type has its own stability fee and minimum ratio.",
  ilkTip: (ilk: string) =>
    `The vault's collateral type, ${ilk}: its price feed, stability fee, minimum ratio and debt ceiling are set for ${ilk} alone.`,
  glance: "At a glance",
  glanceTip: "The collateral's value in blue and the debt in green, on one scale.",
  glanceTipMat: (mat: string) =>
    `The collateral's value in blue and the debt in green, on one scale. The orange mark is where the collateral ratio falls to the type's minimum, ${mat}: there the vault can be liquidated.`,
  outcome: "Outcome",
  ended: {
    closed: "This {ilk} vault was closed on {ended}. At its peak it held {coll} against {debt} of debt.",
    liquidated: "This {ilk} vault was liquidated on {ended}. At its peak it held {coll} against {debt} of debt.",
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
  unread: "The page has not read the vault's whole history, so this figure is not shown.",
} as const;
