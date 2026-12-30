// A Fluid position's latest life as its overview tells it, from the page's
// rows: when it opened and ended, the most it held and owed, the interest it
// paid and what liquidations took. The NFT outlives its balances, so a life
// starts where the position holds or owes something and ends where both sides
// are 0. An absorption, the vault taking over a position past its liquidation
// max limit, counts as a liquidation.
//
// Client-safe.

import { digitsAbs, digitsOf, digitsSum } from "@/lib/shared/figure-receipt";
import { sumRowsOf } from "@/lib/shared/sum-receipt";
import type { DecimalSum } from "@/lib/utils/format";
import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import { fluidLegHolds, type FluidEvent } from "@/lib/fluid/explainer-clauses";
import { unreadToken } from "@/lib/shared/decimals-unread";
import { latestLife, type LatestLife } from "@/lib/shared/latest-life";
import type { FluidContext } from "@/lib/shared/types/event-shape";
import { FLUID_POSITION_NOTES } from "./receipt-notes";

export interface FluidLife {
  /** Unix seconds of the life's first row. */
  from: number;
  /** Unix seconds of the row that emptied it; null where no listed row did. */
  to: number | null;
  /** The NFT carried a life before it. */
  reopened: boolean;
  /** The highest settled balances just before or after a row, in the leg's
   *  units; null where a row's are not read. */
  peakCollateral: number | null;
  peakDebt: number | null;
  /** The sides whose token's decimals were not read: each figure of theirs is
   *  null, but for one that is 0. */
  unread: { supply: boolean; borrow: boolean };
  /** Interest the debt grew by, in the debt leg's unit; null where a row's
   *  balances are not read. */
  interest: number | null;
  liquidations: number;
  liquidatedAt: number | null;
  /** What they took and cleared. */
  seized: number | null;
  cleared: number | null;
  /** The row that emptied it was a liquidation, or an absorption. */
  endedBy: "owner" | "liquidated" | "absorbed" | null;
  /** Borrowed and not repaid by the owner. */
  kept: number | null;
  /** The same figures in every digit the rows hold. */
  digits: Partial<Record<"interest" | "seized" | "cleared", DecimalSum>>;
  /** When the events each sum adds ran, for its receipt. */
  times: { interest: number[]; liquidated: number[] };
}

export interface FluidLifeRead {
  /** Null where the history is not whole, or its newest life is not listed. */
  life: FluidLife | null;
  /** The liquidations of the lives before it; null where there were none. */
  earlier: LatestLife["earlier"];
}

type Data = FluidContext;
const num = (s: string | undefined): number => {
  const n = Number(s ?? NaN);
  return Number.isFinite(n) ? n : 0;
};
const isLiquidation = (d: Data) => d.eventType === "liquidated" || d.eventType === "absorbed";
const settled = (d: Data) => d.balanceBasis === "chain";

/** `open`: the position holds or owes something now. */
export function fluidLifeOf(events: readonly FluidEvent[], historyComplete: boolean, open: boolean): FluidLifeRead {
  // The mint and the NFT's moves state no balance.
  const rows = historyComplete
    ? events.filter((e) => e.context.data.eventType !== "mint" && e.context.data.eventType !== "transfer")
    : [];
  const last = latestLife(
    rows.map(({ timestamp, decimalsUnread, context: { data: d } }) => ({
      timestamp,
      // With no scale, an amount is known only as 0 or not.
      holds: [d.colAfter, d.debtAfter].some((n) =>
        fluidLegHolds(n, settled(d) || decimalsUnread?.length ? "chain" : "flows"),
      ),
      liquidated: isLiquidation(d),
    })),
    open,
  );
  if (!last || last.from == null) return { life: null, earlier: last?.earlier ?? null };

  const mine = rows.slice(last.first);
  const ds = mine.map((e) => e.context.data);
  const read = ds.every(settled);
  const top = (of: (d: Data) => (string | undefined)[]) => (read ? Math.max(...ds.flatMap(of).map(num)) : null);
  const sum = (of: (d: Data) => number) => ds.reduce((t, d) => t + of(d), 0);
  const taken = mine.filter((e) => isLiquidation(e.context.data));
  const unread = {
    supply: mine.some((e) => unreadToken(e, e.context.data.supplySymbol) != null),
    borrow: mine.some((e) => unreadToken(e, e.context.data.borrowSymbol) != null),
  };
  const scaled = (side: keyof typeof unread, n: number | null) => (unread[side] && n !== 0 ? null : n);
  const end = last.to != null ? ds[ds.length - 1].eventType : null;
  // The first row's gap runs from the life before it.
  const interest = ds.slice(1).reduce((t, d) => t + Math.max(0, num(d.debtInterestSincePrevious)), 0);
  const seized = sum((d) => (isLiquidation(d) ? -num(d.colDelta) : 0));
  const cleared = sum((d) => (isLiquidation(d) ? -num(d.debtDelta) : 0));
  const took = (of: (d: Data) => string | undefined) => digitsAbs(digitsSum(taken.map((e) => of(e.context.data))));
  const grew = mine.slice(1).filter((e) => num(e.context.data.debtInterestSincePrevious) > 0);
  const built = grew.map((e) => e.context.data.debtInterestSincePrevious);
  return {
    life: {
      from: last.from,
      to: last.to,
      reopened: last.first > 0,
      unread,
      peakCollateral: scaled(
        "supply",
        top((d) => [d.colBefore, d.colAfter]),
      ),
      peakDebt: scaled(
        "borrow",
        top((d) => [d.debtBefore, d.debtAfter]),
      ),
      interest: read ? scaled("borrow", interest) : null,
      liquidations: taken.length,
      liquidatedAt: taken.at(-1)?.timestamp || null,
      seized: scaled("supply", seized),
      cleared: scaled("borrow", cleared),
      endedBy: end == null ? null : end === "liquidated" || end === "absorbed" ? end : "owner",
      kept: scaled(
        "borrow",
        sum((d) => (isLiquidation(d) ? 0 : num(d.debtDelta))),
      ),
      digits: {
        interest: digitsOf(interest, digitsSum(built)),
        seized: digitsOf(
          seized,
          took((d) => d.colDelta),
        ),
        cleared: digitsOf(
          cleared,
          took((d) => d.debtDelta),
        ),
      },
      times: { interest: grew.map((e) => e.timestamp), liquidated: taken.map((e) => e.timestamp) },
    },
    earlier: last.earlier,
  };
}

const prov = (
  words: ReceiptNote,
  summary: string,
  basis: Pick<Provenance, "formula" | "rule" | "inputs">,
): Provenance => ({
  kind: "derived",
  via: "from the vault's settled balances at the events of the position's latest life",
  words: words,
  summary,
  ...basis,
});
/** A sum over the life's events, given when each ran. */
const sum = (words: ReceiptNote, summary: string, formula: string) => (times: readonly number[]) =>
  prov(words, summary, { formula, inputs: sumRowsOf(times) });

/** The overview's figures' receipts. */
export const FLUID_LIFE_PROV = {
  // A peak is one reading picked from the timeline, read as it is: a rule in words.
  peakCollateral: prov(
    FLUID_POSITION_NOTES.lifePeakCollateral,
    "Peak collateral. The highest collateral the vault settled for the position just before or after an event, interest included.",
    { rule: "the highest collateral before or after any event" },
  ),
  peakDebt: prov(
    FLUID_POSITION_NOTES.lifePeakDebt,
    "Peak debt. The highest debt the vault settled for the position just before or after an event, interest included.",
    { rule: "the highest debt before or after any event" },
  ),
  interest: sum(
    FLUID_POSITION_NOTES.lifePaid,
    "Interest paid. What the debt grew by between the position's events, with no event of its own.",
    "Σ (debt before one event − debt after the event before)",
  ),
  seized: sum(
    FLUID_POSITION_NOTES.lifeSeized,
    "Collateral seized. The collateral the vault's liquidations took from the position.",
    "Σ (collateral before − after) over its liquidations",
  ),
  cleared: sum(
    FLUID_POSITION_NOTES.lifeCleared,
    "Debt cleared. The debt the vault's liquidations removed from the position.",
    "Σ (debt before − after) over its liquidations",
  ),
} satisfies Record<string, Provenance | ((times: readonly number[]) => Provenance)>;
