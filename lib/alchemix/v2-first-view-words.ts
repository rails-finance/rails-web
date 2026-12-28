// The words of an Alchemix V2 account's overview: what it held and owed in the
// snapshot of 2 April 2026, when it was migrated to V3, and what its events
// say it borrowed and paid off before that. Nothing is in dollars.

export const ALCHEMIX_V2_FIRST_VIEW = {
  protocolTip:
    "Alchemix lends a synthetic token, such as alUSD, against shares in a yield vault. V2 ran until April 2026, when its positions were migrated to V3.",
  marketTip: (sym: string) => `V2's ${sym} market. An account is one position in it, whatever tokens it deposited.`,
  outcome: "Outcome",
  noPrices: "V2 was migrated on 2 April 2026, so no price is read for it.",
  outcomeTip:
    "The snapshot of V2's positions. The market's collateral left V2 that day, and Alchemix recreated the positions in V3.",
  collateral: "Final collateral",
  collateralTip:
    "What the account held in the snapshot of 2 April 2026, when V2's positions were migrated: its vault shares, in the token under them at the rate V2 used in that block.",
  short: (vaults: string) => `without its ${vaults} shares, whose worth was not read`,
  debt: { debt: "Final debt", credit: "Final credit", none: "Final debt" },
  debtTip: {
    debt: "What the account owed in the snapshot of 2 April 2026, when V2's positions were migrated. Yield on its collateral paid V2 debt down, so this can be less than it borrowed and never repaid.",
    credit:
      "Yield the account was owed past its debt in the snapshot of 2 April 2026, when V2's positions were migrated. It was never drawn.",
    none: "The account owed nothing in the snapshot of 2 April 2026, when V2's positions were migrated.",
  },
  minted: "Borrowed",
  mintedTip: "Everything the account minted against its collateral, by its events.",
  burned: "Burned",
  burnedTip: "The debt the holder paid off with the synthetic token.",
  repaid: "Repaid",
  repaidTip: "The debt the holder paid off in the token under the vault.",
  self: "Paid from collateral",
  selfTip:
    "The debt the holder paid off by selling vault shares. V2 calls it a liquidation, and only the holder could do it.",
  notRecorded: "not recorded",
  notRecordedTip: "An event before 11 May 2022 does not say how much debt it cleared, so there is no total.",
  notReadTip: "The account has more events than this page holds, so there is no total.",
  v3: "Now on V3",
  v3Tip:
    "The positions this wallet holds in the same market of Alchemix V3. They carry on from the snapshot, so their figures and these are the same position at two times.",
  v3None: "None",
  held: "When Alchemix V2 was migrated to V3 on {closed}, this account held {collateral} and owed {debt}.",
  atLeast: "at least {collateral}",
  heldFree: "When Alchemix V2 was migrated to V3 on {closed}, this account held {collateral} and owed nothing.",
  owedOnly: "When Alchemix V2 was migrated to V3 on {closed}, this account held no collateral and owed {debt}.",
  empty: "When Alchemix V2 was migrated to V3 on {closed}, this account held no collateral and owed nothing.",
  debtUnread: "When Alchemix V2 was migrated to V3 on {closed}, this account held {collateral}. Its debt was not read.",
  heldUnread:
    "When Alchemix V2 was migrated to V3 on {closed}, this account owed {debt}. What its collateral was worth was not read.",
  freeUnread:
    "When Alchemix V2 was migrated to V3 on {closed}, this account owed nothing. What its collateral was worth was not read.",
  bothUnread: "Alchemix V2 was migrated to V3 on {closed}. What this account held and owed then was not read.",
  borrowed: " It had borrowed {minted} since {since}.",
  /** The note's lines. */
  heldAs: "The collateral was {shares}.",
  /** Several vaults, each with less than the smallest figure a page states. */
  heldAsDust: "The collateral was shares in {vaults}, under {smallest} of each.",
  worth: ", worth ",
  yieldPaid:
    "{docs} say yield on the collateral paid down the debt. No event records it, so these figures do not add up to the final debt.",
  swept:
    "That day the market's collateral moved to Alchemix's {safe}{how}, and the positions were recreated in V3 from the snapshot, according to {docs}.",
  sweptHow: " in {tx}",
  docs: "Alchemix's docs",
  v2Docs: "Alchemix's V2 docs",
  tx: "one transaction",
} as const;
