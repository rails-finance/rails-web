// The words of a Maker vault's position overview (the first view).

import { printCount } from "../shared/plural.ts";

/** Where an auction's leftover collateral goes, on the event and the overview.
 *  Clipper credits it to the vault's address, outside what is locked
 *  (Clipper.take, vat.flux). LockStake's engine takes its exit fee and locks
 *  the rest in the vault (LockstakeEngine.onRemove). */
export const MAKER_LEFTOVER = {
  credited: "Credited to the vault",
  creditedTail: "as unlocked collateral, for the owner to withdraw",
  relocked: "Left after the auction",
  relockedTail: "before the LockStake exit fee. What is left of it is locked in the vault",
} as const;

export const MAKER_FIRST_VIEW = {
  protocolTip:
    "Maker lends DAI (USDS in Sky's LockStake Engine) against collateral locked in a vault. Each collateral type has its own stability fee and minimum ratio.",
  ilkTip: (ilk: string, mat: string | null) =>
    `The vault's collateral type, ${ilk}: its price feed, stability fee, minimum ratio and debt ceiling are set for ${ilk} alone.${mat ? ` Its minimum ratio is ${mat}.` : ""}`,
  glance: "At a glance",
  /** The minimum ratio's label, listed under the glance's tip with its receipt. */
  glanceLimit: "Minimum ratio",
  glanceTip: "The collateral's value in blue and the debt in green, on one scale.",
  glanceTipMat: (mat: string) =>
    `The collateral's value in blue and the debt in green, on one scale. The orange mark is where the collateral ratio falls to the type's minimum, ${mat}: there the vault can be liquidated.`,
  outcome: "Outcome",
  ended: {
    closed: "This {ilk} vault was closed on {ended}. At its peak it held {coll} against {debt} of debt.",
    moved:
      "This {ilk} vault was closed by moving its collateral and debt to another vault on {ended}. At its peak it held {coll} against {debt} of debt.",
    liquidated:
      "This {ilk} vault was liquidated on {seized}, after its collateral ratio fell under {minimum}. It {open} and at its peak held {coll} against {debt} of debt. The owner kept the {drawn} the vault drew.",
    liquidatedEmptied:
      "This {ilk} vault was liquidated on {seized}, after its collateral ratio fell under {minimum}, and its owner emptied it on {ended}. It {open} and at its peak held {coll} against {debt} of debt. The owner kept the {drawn} the vault drew.",
    liquidatedMoved:
      "This {ilk} vault was liquidated on {seized}, after its collateral ratio fell under {minimum}, and what remained was moved to another vault on {ended}. It {open} and at its peak held {coll} against {debt} of debt. The owner kept the {drawn} the vault drew.",
    liquidatedUndated:
      "This {ilk} vault was liquidated. At its peak it held {coll} against {debt} of debt. The owner kept the {drawn} the vault drew.",
  },
  /** How long a liquidated vault had been open; `last` where it had an earlier life. */
  openSpan: (last: boolean) => (last ? "had been open for {span} since it was last opened" : "was open for {span}"),
  /** The minimum ratio in force at the liquidation, or without its number. */
  minimum: (mat: string | null) => (mat ? `the ${mat} minimum` : "the minimum"),
  /** The outcome's tips where the card's do not say how the vault ended. */
  endedTip: {
    moved:
      "This vault's collateral and debt were moved to another vault. It still belongs to its owner and can take a new deposit.",
    liquidatedEmptied:
      "A liquidation took collateral from this vault, and its owner emptied it afterwards. It still belongs to its owner and can take a new deposit.",
    liquidatedMoved:
      "A liquidation took collateral from this vault, and what remained was moved to another vault. It still belongs to its owner and can take a new deposit.",
  },
  openForTip: (last: boolean) =>
    last
      ? "From the event that last filled the vault to the event that emptied it."
      : "From the event that filled the vault to the event that emptied it.",
  fee: "Stability fee paid",
  feeTip: (sym: string) =>
    `The stability fee the ${sym} debt built between the vault's rows, as its Lifetime flows replay finds it from the Vat's rate at each row.`,
  seized: "Collateral seized",
  seizedTip: (lastLife: boolean) =>
    `The collateral the vault's liquidations took to auction${lastLife ? " since it was last opened" : ""}.`,
  seizedTimes: (n: number) => `Liquidations seized it ${printCount(n)} times.`,
  cleared: "Debt cleared",
  clearedTip: (lastLife: boolean) =>
    `The debt the vault's liquidations took off it${lastLife ? " since it was last opened" : ""}.`,
  clearedSold: (sold: string, raised: string, penalty: string) =>
    `The auctions sold ${sold} for ${raised}, toward this debt and a penalty of ${penalty}.`,
  clearedPenalty: (penalty: string) => `The auctions have this debt and a penalty of ${penalty} to raise.`,
  clearedUnread:
    "The page has not read the vault's liquidation auctions, so what they sold and the penalty are not shown.",
  clearedFee: (fee: string) => `While it was open, the vault's debt built ${fee} of stability fee.`,
  returned: (relocked: boolean) => (relocked ? MAKER_LEFTOVER.relocked : MAKER_LEFTOVER.credited),
  returnedTip: (relocked: boolean) =>
    relocked
      ? "The collateral left once the auctions had raised the debt and the penalty. Sky's LockStake Engine takes its exit fee from it and locks the rest in the vault."
      : "The collateral left once the auctions had raised the debt and the penalty, credited to the vault as unlocked collateral, for the owner to withdraw.",
  returnedTaken: (on: string) => `The owner withdrew it on ${on}.`,
  shortfall: "Left unpaid",
  shortfallTip: "What the auctions failed to raise of the debt and the penalty.",
  auctionUnread: "The page has not read the vault's liquidation auctions, so this figure is not shown.",
  unread: "The page has not read the vault's whole history, so this figure is not shown.",
} as const;
