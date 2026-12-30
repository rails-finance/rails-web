// What a figure of Lido Lend is, in words that hold no values. Its core is a
// fork of Morpho Blue, so a sentence that means the same there comes from
// lib/morpho/receipt-notes.ts; here are the parts Lido adds: collateral that
// waits before it backs a loan, settlement, the guardians and the lender vault.
// scripts/test/savings-lido-receipt-notes.test.mjs.

import type { ReceiptNote } from "@/components/shared/provenance";
import type { LidoLendEventType } from "../shared/types/event-shape";
import { MORPHO_EVENT_NOTES, MORPHO_MARKET_NOTES, MORPHO_POSITION_NOTES } from "../morpho/receipt-notes.ts";
import { balanceNote } from "../shared/event-notes.ts";

const note = <K extends string>(notes: Record<K, ReceiptNote>) => notes;
const E = MORPHO_EVENT_NOTES;
const P = MORPHO_POSITION_NOTES;
const M = MORPHO_MARKET_NOTES;

export const LIDO_LEND_EVENT_NOTES = {
  heldMoved: E.heldMoved,
  owedMoved: E.owedMoved,
  heldBefore: E.heldBefore,
  heldAfter: E.heldAfter,
  owedLast: E.owedLast,
  owedBefore: balanceNote("debt", "before", "event"),
  owedAfter: balanceNote("debt", "after", "event"),
  suppliedBefore: balanceNote("supply", "before", "event"),
  suppliedAfter: balanceNote("supply", "after", "event"),
  chargedSince: E.chargedSince,
  owedChange: E.owedChange,
  heldWorth: E.heldWorth,
  seized: E.seized,
  canFall: E.canFall,
  moveAtOnePrice: E.moveAtOnePrice,
  price: E.priceBefore,
  ...note({
    suppliedMoved: { says: "How much this event added to the supply, or took out of it." },
    suppliedChange: {
      says: "The supply once this event was done, less the supply just before it. Interest up to this event is in both.",
    },
    settled: { says: "The borrower's collateral that this settlement paid out for the debt it cancelled." },
    exitPaid: { says: "The collateral paid out in this exit from the vault, in place of the loan asset." },
    vaultMoved: { says: "How much of the loan asset this event put into the vault, or took out of it." },
    vaultSharesMoved: {
      says: "What the vault shares this event moved were worth once its transaction was done, in the loan asset.",
    },
    vaultWorth: {
      says: "What the account's vault shares were worth once this event's transaction was done, in the loan asset.",
    },
    active: { says: "The collateral that backed borrowing once this event was done." },
    activating: { says: "The part of the collateral that had yet to turn active once this event was done." },
    dust: {
      says: "The part of the collateral, once this event was done, that came in under the amount that starts activation.",
    },
    ltv: {
      says: "The debt once this event was done, as a share of what all of the collateral was worth. Past the market's LLTV, the position can be liquidated.",
    },
  }),
};

export const LIDO_LEND_POSITION_NOTES = {
  collateral: P.collateral,
  owed: P.owed,
  owedToRead: P.owedToRead,
  supplied: P.supplied,
  suppliedToRead: P.suppliedToRead,
  collateralWorth: P.collateralWorth,
  ltv: P.ltv,
  room: P.room,
  drop: P.drop,
  ...note({
    liquidatesAt: {
      says: "The price of the collateral, in the loan asset, below which the position can be liquidated. All of its collateral counts.",
    },
    capacity: {
      says: "The most the position can owe: what its active collateral is worth, up to the market's LLTV. It is zero while the active collateral is under the amount that starts activation.",
    },
    capacityMatured: {
      says: "The most the position can owe: what its active collateral and the part past its unlock time are worth, up to the market's LLTV. It is zero while the two together are under the amount that starts activation.",
    },
    active: { says: "The part of the collateral that backs borrowing." },
    activeMatured: {
      says: "The part of the collateral that backs borrowing, with what is past its unlock time in it.",
    },
    activating: { says: "The part of the collateral that has yet to turn active." },
    activatingMatured: {
      says: "The part of the collateral past its unlock time. The market still records it as activating.",
    },
    dust: { says: "The part of the collateral that came in under the amount that starts activation." },
    vaultShares: { says: "The account's shares of the vault that lends to this market." },
    vaultWorth: {
      says: "What the account's vault shares are worth in the loan asset, as of when Rails last read the market.",
    },
    queued: {
      says: "The part of the debt a lender's settlement can cancel now, while the position is next in the settlement queue.",
    },
    settlementLtv: {
      says: "The LTV the borrower chose, past which a lender can settle against the position out of the queue's order.",
    },
    outOfTurn: {
      says: "The part of the debt a lender's settlement can cancel now that the LTV is past the one the borrower chose.",
    },
    strikes: { says: "How many flags the market's guardians have raised against this account and not cleared." },
    price: M.price,
    priceAtEnd: {
      says: "The price the market's oracle put on the collateral just before the event that ended the position, in the loan asset.",
    },
  }),
};

/** What the position's latest life came to. */
export const LIDO_LEND_LIFE_NOTES = note({
  peakCollateral: { says: "The most collateral held at any event since the position last opened." },
  peakOwed: {
    says: "The most the position owed at any event since it last opened, with the interest charged up to then.",
  },
  peakSupplied: {
    says: "The most the supply came to at any event since it last opened, with the interest earned up to then.",
  },
  peakVault: { says: "The most the vault shares were worth at any event since the account last held none." },
  interestPaid: {
    says: "What was repaid or cleared since the position last opened, less what it borrowed. The rest is interest.",
    working: "debt cleared − borrowed",
  },
  interestEarned: {
    says: "What was taken out since the supply last opened, less what was put in. A settlement counts at the debt it cancelled.",
    working: "taken out − put in",
  },
  interestSoFar: {
    says: "What was taken out since the supply last opened and what it is worth now, less what was put in. A settlement counts at the debt it cancelled.",
    working: "taken out + supply now − put in",
  },
  taken: { says: "The collateral that liquidators and settling lenders took since the position last opened." },
  cleared: {
    says: "The debt that liquidators repaid and settling lenders cancelled since the position last opened.",
  },
  paidInCollateral: { says: "The collateral that settlements paid out for this supply since it last opened." },
});

export const LIDO_LEND_MARKET_NOTES = {
  supplied: M.supplied,
  borrowed: M.borrowed,
  liquidity: M.liquidity,
  utilization: M.utilization,
  supplyRate: M.supplyRate,
  borrowRate: M.borrowRate,
  fee: M.fee,
  ...note({
    bonus: {
      says: "How much more than the debt repaid a liquidator takes, by worth. It follows from the market's LLTV, so it never changes.",
    },
    lltv: {
      says: "The most a position can borrow, as a share of what its active collateral is worth. Past the same share of all its collateral, it can be liquidated.",
    },
    noCap: { says: "This market has no limit on what can be lent to it." },
    cap: { says: "The most that can be lent to this market. Interest can carry the total past it." },
    frozen: {
      says: "Whether new borrowing is stopped. A freeze also stops collateral from turning active, and from leaving a position in debt.",
    },
    paused: { says: "Whether every action in this market is stopped. Interest still builds up during a pause." },
    settlement: {
      says: "Whether a lender can leave by cancelling a borrower's debt and taking collateral of the same worth. It was set when the market was created.",
    },
    banned: { says: "How many accounts the market's guardians have banned. They cannot borrow here." },
    changes: { says: "How many times this setting has changed since the market was created." },
    changesNewest: { says: "How many times this setting changed among the newest changes Rails holds for the market." },
  }),
};

type Part = "Active" | "Activating" | "Dust";

/** One part of the collateral once an event was done. */
export const lidoLendPartAfter = (part: Part): ReceiptNote =>
  LIDO_LEND_EVENT_NOTES[({ Active: "active", Activating: "activating", Dust: "dust" } as const)[part]];

/** One part of the collateral now. `matured`: a lot past its unlock time, with
 *  nothing holding it, is in the figure. */
export const lidoLendPartNow = (part: Part, matured: boolean): ReceiptNote => {
  const N = LIDO_LEND_POSITION_NOTES;
  if (part === "Dust") return N.dust;
  if (part === "Active") return matured ? N.activeMatured : N.active;
  return matured ? N.activatingMatured : N.activating;
};

/** The amount an event's log states, by what the event is. */
export function lidoLendMovedNote(kind: LidoLendEventType): ReceiptNote {
  const N = LIDO_LEND_EVENT_NOTES;
  switch (kind) {
    case "liquidation":
      return N.seized;
    case "settle":
      return N.settled;
    case "fallback_exit":
    case "vault_settle":
      return N.exitPaid;
    case "vault_deposit":
    case "vault_withdraw":
      return N.vaultMoved;
    case "borrow":
    case "repay":
      return N.owedMoved;
    case "supply":
    case "withdraw":
      return N.suppliedMoved;
    default:
      return N.heldMoved;
  }
}
