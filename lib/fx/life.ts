// An f(x) position's latest loan as its overview tells it: when it opened and
// ended, the most it held and owed, and what the pool and its liquidators took.
// The dates, the peaks and the liquidations come from the page's rows
// (lib/fx/loans.ts); the funding, the seizure and the debt cleared come from
// the Lifetime flows replay (lib/fx/flows.ts), which reads the pool before and
// after each row.
//
// Client-safe.

import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import { FX_POSITION_NOTES } from "@/lib/fx/receipt-notes";
import { FXF, type FxReplayed } from "@/lib/fx/flows";
import { fxLastLoan, fxLoans, type FxLastLoan } from "@/lib/fx/loans";
import { fxLiquidationMoved } from "@/lib/fx/row-figures";
import { sumRowsOf } from "@/lib/shared/sum-receipt";
import { endedInLiquidation } from "@/lib/shared/ended-borrowing";
import type { BaseActivityEvent, FxContext } from "@/lib/shared/types/event-shape";
import type { FxPositionStatus } from "@/lib/sources/api/fx-positions";

type FxEvent = BaseActivityEvent & { context: { data: FxContext } };

export interface FxLife {
  /** Unix seconds of the loan's first row. */
  from: number;
  /** Unix seconds of the row that emptied it; null where no listed row did. */
  to: number | null;
  /** The NFT carried a loan before it. */
  reopened: boolean;
  /** The highest balances the rows state, before or after one: collateral in
   *  the normalized unit, debt in fxUSD. Null where a row's are not read. */
  peakCollateral: number | null;
  peakDebt: number | null;
  /** The liquidations that took something or repaid debt, and the last one. */
  liquidations: number;
  liquidatedAt: number | null;
  /** A liquidation emptied it. */
  endedByLiquidation: boolean;
  /** The last row that moved its debt was a liquidation. */
  borrowingEndedInLiquidation: boolean;
  /** fxUSD borrowed and not repaid by the owner. */
  kept: number;
}

export interface FxLifeRead {
  /** Null where the rows do not know the last loan. */
  life: FxLife | null;
  /** The loans before it that were liquidated. */
  before: FxLastLoan["before"];
}

/** The loan's rows, from the one that opened it to the one that emptied it,
 *  the pool's own among them. */
function rowsOf(events: readonly FxEvent[], loan: number): readonly FxEvent[] {
  const first = events.findIndex((e) => e.context.data.loanNumber === loan);
  if (first < 0) return [];
  const last = events.findIndex((e) => e.context.data.loanNumber === loan && e.context.data.emptiesPosition === true);
  return events.slice(first, last < 0 ? undefined : last + 1);
}

function peaksOf(rows: readonly FxEvent[]): { coll: number | null; debt: number | null } {
  const own = rows.filter(({ context: { data: d } }) => d.eventType === "operate" || d.eventType === "liquidation");
  // A block's read is on its last row, so an earlier row there states none.
  const stated = new Set(own.filter((e) => e.context.data.debtAfter != null).map((e) => e.blockNumber));
  const unread = own.some((e) => e.context.data.eventType === "operate" && !stated.has(e.blockNumber));
  const top = (of: (d: FxContext) => (string | undefined)[]) => {
    const all = own.flatMap((e) => of(e.context.data)).flatMap((s) => (s == null ? [] : [Number(s)]));
    return unread || all.length === 0 ? null : Math.max(...all);
  };
  return { coll: top((d) => [d.collBefore, d.collAfter]), debt: top((d) => [d.debtBefore, d.debtAfter]) };
}

export function fxLifeOf(events: readonly FxEvent[], status: FxPositionStatus): FxLifeRead {
  const loans = fxLoans([...events]);
  const last = fxLastLoan(loans, status);
  const loan = loans.at(-1);
  if (!last || !loan) return { life: null, before: null };
  const rows = rowsOf(events, loan.number);
  const peaks = peaksOf(rows);
  return {
    life: {
      from: loan.openedAt,
      to: loan.closedAt || null,
      reopened: loan.number > 1,
      peakCollateral: peaks.coll,
      peakDebt: peaks.debt,
      liquidations: loan.liquidations,
      liquidatedAt: loan.liquidatedAt,
      endedByLiquidation: loan.ending === "liquidated",
      borrowingEndedInLiquidation: endedInLiquidation(
        rows.map((e) => e.context.data),
        (d) =>
          d.eventType === "operate"
            ? Number(d.debtDelta) !== 0
            : d.eventType === "liquidation"
              ? fxLiquidationMoved(d)
              : d.eventType === "tickRebalance",
        (d) => d.eventType === "liquidation",
      ),
      kept: loan.borrowed - loan.repaid,
    },
    before: last.before,
  };
}

/** What left the latest loan without the owner's act. */
export interface FxLifeTaken {
  /** Funding, in the normalized unit. */
  funding: number;
  /** Collateral liquidations took, in the normalized unit. */
  seized: number;
  /** fxUSD of debt they cleared, repaid or written off. */
  cleared: number;
  /** When the events each figure adds ran, in unix seconds. */
  times: { funding: number[]; seized: number[]; cleared: number[] };
}

/** From the flows replay's rows; null where one of the loan's is not there. */
export function fxLifeTaken(events: readonly FxEvent[], replayed: readonly FxReplayed[]): FxLifeTaken | null {
  const loan = events.findLast((e) => e.context.data.loanNumber != null)?.context.data.loanNumber;
  if (loan == null) return null;
  const ids = new Set(
    rowsOf(events, loan)
      .filter((e) => e.context.data.eventType !== "transfer")
      .map((e) => e.id),
  );
  const rows = replayed.filter((r) => ids.has(r.row.id));
  if (rows.length !== ids.size) return null;
  const sum = (...buckets: string[]) =>
    rows.reduce((t, r) => t + r.legs.reduce((s, l) => s + (buckets.includes(l.bucket) ? l.amount : 0), 0), 0);
  const at = (buckets: readonly string[]) =>
    rows.filter((r) => r.legs.some((l) => buckets.includes(l.bucket))).map((r) => r.row.ts);
  const seized = [FXF.collSeized, FXF.collPoolLiq];
  const cleared = [FXF.debtLiquidated, FXF.unpaid, FXF.debtPoolLiq];
  return {
    funding: sum(FXF.funding),
    seized: sum(...seized),
    cleared: sum(...cleared),
    times: { funding: at([FXF.funding]), seized: at(seized), cleared: at(cleared) },
  };
}

const peak = (words: ReceiptNote, summary: string, rule: string): Provenance => ({
  kind: "derived",
  words,
  via: ROWS,
  summary,
  rule,
});
/** A sum over the loan's events, given when each ran. */
const sum =
  (words: ReceiptNote, summary: string, formula: string) =>
  (times: readonly number[]): Provenance => ({
    kind: "derived",
    words,
    via: READS,
    summary,
    formula,
    inputs: sumRowsOf(times),
  });
const ROWS = "from the pool's getPosition at the events of the position's latest loan";
const READS = "from the pool's getPosition before and after each event of the position's latest loan";

/** The overview's figures' receipts. */
export const FX_LIFE_PROV = {
  peakCollateral: peak(
    FX_POSITION_NOTES.peakCollateral,
    "Peak collateral. The highest collateral the pool states at the loan's events, just before or after one.",
    "the highest rawColls before or after any event",
  ),
  peakDebt: peak(
    FX_POSITION_NOTES.peakDebt,
    "Peak debt. The highest debt the pool states at the loan's events, just before or after one.",
    "the highest rawDebts before or after any event",
  ),
  funding: sum(
    FX_POSITION_NOTES.fundingPaid,
    "Funding paid. The collateral the pool charged as funding over the loan: what left it between events and inside the position's transactions, beyond what the owner moved and what rebalances, redemptions and liquidations took.",
    "Σ (funding since the event before + funding inside the event's transaction)",
  ),
  seized: sum(
    FX_POSITION_NOTES.seized,
    "Collateral seized. The collateral the loan's liquidations took from the position.",
    "Σ (rawColls before − after) over its liquidations",
  ),
  cleared: sum(
    FX_POSITION_NOTES.cleared,
    "Debt cleared. The debt the loan's liquidations removed: what liquidators repaid, and what the pool wrote off.",
    "Σ (rawDebts before − after) over its liquidations",
  ),
} satisfies Record<string, Provenance | ((times: readonly number[]) => Provenance)>;
