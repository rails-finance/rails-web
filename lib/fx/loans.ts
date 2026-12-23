// The loans one f(x) NFT has carried. Closing or liquidating empties the
// position and leaves the NFT with its owner, and a later deposit funds the
// same id again; the timeline numbers each row's loan (fx-timeline.ts). Built
// from the page's rows, so it needs the whole history (a windowed page carries
// no loan numbers and yields none).

import { fxLiquidationMoved } from "@/lib/fx/row-figures";
import type { FxPositionStatus } from "@/lib/sources/api/fx-positions";
import type { BaseActivityEvent, FxContext } from "@/lib/shared/types/event-shape";

export interface FxLoan {
  number: number;
  openedAt: number;
  /** When a row emptied the position; null while the loan is open. */
  closedAt: number | null;
  ending: "closed" | "liquidated" | null;
  /** fxUSD borrowed and repaid on this loan's own rows. */
  borrowed: number;
  repaid: number;
  /** The liquidations on it that took something or repaid debt, and the last one's time. */
  liquidations: number;
  liquidatedAt: number | null;
  /** A row on it, with more after, does not say what it left: the position may
   *  have been emptied there and this may be two loans. */
  unsure: boolean;
}

/** Whether a row says what it left the position with. A pool-wide row says
 *  where it emptied it. */
const saysWhatItLeft = (d: FxContext): boolean =>
  d.collShares != null || d.collAfter != null || d.emptiesPosition === true || d.poolWide === true;

export function fxLoans(events: Array<BaseActivityEvent & { context: { data: FxContext } }>): FxLoan[] {
  const loans: FxLoan[] = [];
  // The loan whose newest row does not say what it left.
  let unread: FxLoan | null = null;
  for (const e of events) {
    const d = e.context.data;
    if (d.loanNumber == null) continue;
    let loan = loans.find((l) => l.number === d.loanNumber);
    if (!loan) {
      loan = {
        number: d.loanNumber,
        openedAt: e.timestamp,
        closedAt: null,
        ending: null,
        borrowed: 0,
        repaid: 0,
        liquidations: 0,
        liquidatedAt: null,
        unsure: false,
      };
      loans.push(loan);
    }
    // A keeper's call on an emptied position changes nothing.
    if (loan.closedAt != null) continue;
    if (fxLiquidationMoved(d)) {
      loan.liquidations += 1;
      loan.liquidatedAt = e.timestamp || null;
    }
    if (unread === loan && d.eventType === "operate") loan.unsure = true;
    if (saysWhatItLeft(d)) unread = null;
    // A call that moved nothing left the position as it was.
    else if (d.eventType === "operate" || fxLiquidationMoved(d)) unread = loan;
    if (d.eventType === "operate") {
      const debt = Number(d.debtDelta) || 0;
      if (debt > 0) loan.borrowed += debt;
      else loan.repaid -= debt;
    }
    if (d.emptiesPosition) {
      loan.closedAt = e.timestamp;
      loan.ending = d.eventType === "liquidation" ? "liquidated" : "closed";
    }
  }
  return loans.sort((a, b) => a.number - b.number);
}

/** The liquidations of the NFT's last loan, and those of the loans before it. */
export interface FxLastLoan {
  liquidations: number;
  /** `loans`: how many of them were liquidated; `last`: when the last one was,
   *  null where its block has no time. */
  before: { loans: number; liquidations: number; last: number | null } | null;
}

/** The last loan, where the rows know it: null on a windowed page, with no
 *  rows, where a row that may have emptied the position does not say, and
 *  where the pool holds an open position whose reopening is not indexed yet. A closed position reads Liquidated where its last loan holds a
 *  liquidation (rails-ops reference/events-and-liquidations-across-protocols.md). */
export function fxLastLoan(loans: readonly FxLoan[], status: FxPositionStatus): FxLastLoan | null {
  const last = loans.at(-1);
  if (!last || last.unsure || (status === "open" && last.closedAt != null)) return null;
  const before = loans.slice(0, -1).filter((l) => l.liquidations > 0);
  return {
    liquidations: last.liquidations,
    before: before.length
      ? {
          loans: before.length,
          liquidations: before.reduce((n, l) => n + l.liquidations, 0),
          last: before.at(-1)!.liquidatedAt,
        }
      : null,
  };
}

/** Whether a closed position reads Liquidated: by its last loan where the rows
 *  know it, else by the served status, else by whether it was ever liquidated. */
export const fxEndedLiquidated = (v: {
  everLiquidated: boolean;
  lastLoanLiquidated?: boolean;
  lastLoan?: FxLastLoan | null;
}): boolean => (v.lastLoan ? v.lastLoan.liquidations > 0 : (v.lastLoanLiquidated ?? v.everLiquidated));
