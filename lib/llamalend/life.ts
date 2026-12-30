// A LlamaLend position's latest loan as its overview tells it, from the
// page's rows (lib/llamalend/event-figures.ts): when it opened and ended, the
// most it held and owed, the interest it paid and what liquidators took. A
// loan starts where the debt leaves 0 and ends where it returns there, so the
// interest is what left the debt beyond what was borrowed.
//
// Client-safe.

import { sumRowsOf } from "@/lib/shared/sum-receipt";
import { integerDigits } from "@/lib/shared/figure-receipt";
import { formatUnitsExact, type DecimalSum } from "@/lib/utils/format";
import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import {
  llamalendEndsLoan,
  llamalendLastLoan,
  llamalendLoans,
  type LlamalendLoan,
} from "@/lib/llamalend/event-figures";
import { llamalendFlowEvents } from "@/lib/llamalend/flows";
import { isLlamalendEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { LLAMALEND_POSITION_NOTES } from "./receipt-notes";

export interface LlamalendLife {
  /** Unix seconds of the loan's first row. */
  from: number;
  /** Unix seconds of the row that left no debt; null where no listed row did. */
  to: number | null;
  /** The pair carried a loan before it. */
  reopened: boolean;
  /** The highest balances the loan's rows state, before or after a row, in
   *  tokens; null where no row states one. */
  peakCollateral: number | null;
  peakDebt: number | null;
  /** Interest paid, in the borrowed token; null while the loan has not ended. */
  interest: number | null;
  /** Liquidators' part: the collateral and the converted borrowed token they
   *  took, and the debt they cleared. */
  seized: number;
  convertedTaken: number;
  cleared: number;
  liquidations: { at: number }[];
  /** The loan's last row was a liquidator's. */
  endedByLiquidation: boolean;
  /** The owner's flows over the loan. */
  owner: LlamalendLoan;
  /** The same figures in every digit. */
  digits: Partial<Record<"interest" | "seized" | "convertedTaken" | "cleared", DecimalSum>>;
  /** When the loan's rows that moved its debt ran, and its liquidations, in
   *  unix seconds. */
  times: { debt: number[]; taken: number[] };
  /** The debt the loan's rows borrowed and cleared, in every digit. */
  debtSums: { borrowed: string; cleared: string };
}

export interface LlamalendLifeRead {
  /** Null where the history is not whole, or its newest loan is not listed. */
  life: LlamalendLife | null;
  /** The earlier loans' liquidations; null where there were none. */
  before: { loans: number; liquidations: number; last: number | null } | null;
}

const ZERO = BigInt(0);
const abs = (n: bigint) => (n < ZERO ? -n : n);
const human = (n: bigint, decimals: number) => Number(n) / 10 ** decimals;

/** `open`: the position owes something now. */
export function llamalendLifeOf(
  events: readonly BaseActivityEvent[],
  historyComplete: boolean,
  open: boolean,
): LlamalendLifeRead {
  const listed = events.filter(isLlamalendEvent);
  const last = historyComplete ? llamalendLastLoan(listed, open) : null;
  if (!last) return { life: null, before: null };
  const rows = llamalendFlowEvents(last.rows);
  const owner = llamalendLoans(listed).at(-1);
  if (rows.length === 0 || !owner) return { life: null, before: last.before };

  const { collDecimals, debtDecimals } = rows[0];
  const ended = llamalendEndsLoan(last.rows[last.rows.length - 1]);
  const taken = rows.filter((r) => r.kind === "liquidation" && !r.self);
  // A row states the balance after it; its move gives the one before. A row
  // that states none held at least what it took out.
  const highest = (after: (r: (typeof rows)[number]) => bigint | null, delta: (r: (typeof rows)[number]) => bigint) => {
    let top: bigint | null = null;
    for (const r of rows) {
      const a = after(r) ?? (delta(r) < ZERO ? ZERO : null);
      if (a == null) continue;
      const b = a - delta(r);
      const most = a > b ? a : b;
      if (top == null || most > top) top = most;
    }
    return top;
  };
  const coll = highest(
    (r) => r.collAfter,
    (r) => r.collDelta,
  );
  const debt = highest(
    (r) => r.debtAfter,
    (r) => r.debtDelta,
  );
  const sum = (of: (r: (typeof rows)[number]) => bigint, over = rows) => over.reduce((t, r) => t + of(r), ZERO);
  const interest = -sum((r) => r.debtDelta);
  const seized = sum((r) => abs(r.collDelta), taken);
  const convertedTaken = sum((r) => r.convertedTaken, taken);
  const cleared = sum((r) => abs(r.debtDelta), taken);
  return {
    life: {
      from: rows[0].ts,
      to: ended ? rows[rows.length - 1].ts : null,
      reopened: last.several,
      peakCollateral: coll == null ? null : human(coll, collDecimals),
      peakDebt: debt == null ? null : human(debt, debtDecimals),
      interest: ended && interest >= ZERO ? human(interest, debtDecimals) : null,
      seized: human(seized, collDecimals),
      convertedTaken: human(convertedTaken, debtDecimals),
      cleared: human(cleared, debtDecimals),
      liquidations: taken.map((r) => ({ at: r.ts })),
      endedByLiquidation: owner.ending === "liquidated",
      owner,
      digits: {
        interest: integerDigits(interest, debtDecimals),
        seized: integerDigits(seized, collDecimals),
        convertedTaken: integerDigits(convertedTaken, debtDecimals),
        cleared: integerDigits(cleared, debtDecimals),
      },
      times: {
        debt: rows.filter((r) => r.debtDelta !== ZERO).map((r) => r.ts),
        taken: taken.map((r) => r.ts),
      },
      debtSums: {
        borrowed: formatUnitsExact(sum((r) => (r.debtDelta > ZERO ? r.debtDelta : ZERO)).toString(), debtDecimals),
        cleared: formatUnitsExact(sum((r) => (r.debtDelta < ZERO ? -r.debtDelta : ZERO)).toString(), debtDecimals),
      },
    },
    before: last.before,
  };
}

const prov = (
  words: ReceiptNote,
  summary: string,
  basis: Pick<Provenance, "formula" | "rule" | "inputs">,
): Provenance => ({
  kind: "derived",
  via: "from the events of the position's latest loan",
  words: words,
  summary,
  ...basis,
});
/** A sum over the loan's liquidations, given when each ran. */
const overLiquidations = (words: ReceiptNote, summary: string, formula: string) => (times: readonly number[]) =>
  prov(words, summary, { formula, inputs: sumRowsOf(times, { of: "liquidations" }) });

/** The overview's figures' receipts. */
export const LLAMALEND_LIFE_PROV = {
  // A peak is one reading picked from the timeline, read as it is: a rule in words.
  peakCollateral: prov(
    LLAMALEND_POSITION_NOTES.peakCollateral,
    "Peak collateral. The highest collateral the Controller's events state for the loan, just before or after an event.",
    { rule: "the highest collateral before or after any event" },
  ),
  peakDebt: prov(
    LLAMALEND_POSITION_NOTES.peakDebt,
    "Peak debt. The highest debt the Controller's events state for the loan, just before or after an event, interest included.",
    { rule: "the highest debt before or after any event" },
  ),
  interest: ({ times, debtSums }: Pick<LlamalendLife, "times" | "debtSums">, sym: string) =>
    prov(
      LLAMALEND_POSITION_NOTES.lifePaid,
      "Interest paid. What repayments and liquidations cleared beyond what was borrowed, over the loan.",
      {
        formula: "Σ debt cleared − Σ borrowed",
        inputs: [
          { label: "debt cleared", value: `${debtSums.cleared} ${sym}`, kind: "derived", step: true },
          { label: "borrowed", value: `${debtSums.borrowed} ${sym}`, kind: "derived", step: true },
          ...sumRowsOf(times.debt),
        ],
      },
    ),
  seized: overLiquidations(
    LLAMALEND_POSITION_NOTES.lifeSeized,
    "Collateral seized. What liquidators took from the position's bands: the collateral token, and the borrowed token the AMM had converted it to.",
    "Σ each Liquidate event's collateral_received and stablecoin_received",
  ),
  cleared: overLiquidations(
    LLAMALEND_POSITION_NOTES.lifeCleared,
    "Debt cleared. The debt liquidators repaid.",
    "Σ each Liquidate event's debt",
  ),
};
