"use client";

// The delegate run's balance sheet, read across its members. Collateral and
// the gas compensation escrow: the last member's totals, untouched. Debt: the debt before the run (the first
// member's "Last event"), the interest and management fee every member
// accrued and the upfront fees, summed from each adjustment's split
// (`batchRateDebtMove`), each adjustment's move listed with the breakdown on,
// and the last member's total. Risk is the last member's; Limits states the
// rate after the run, its change across the run, and with the breakdown on
// the rate before the run and after each adjustment.

import { createContext } from "react";
import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import { ACTIVITY_NOTES } from "@/lib/liquity-v2/receipt-notes";
import { sumRowsOf } from "@/lib/shared/sum-receipt";
import type { EventSheet, SheetRow, SheetSide } from "@/components/shared/event-sheet";
import { GROUP_SHEET_WORDS, type CollectedCard } from "@/components/shared/group-sheet";
import type { BaseActivityEvent } from "@/lib/shared/types/activity";
import type { BatchRateDebtMove } from "@/lib/liquity/batch-rate-move";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";
import { troveWords } from "@/lib/liquity/event-templates";
import { faceParts } from "@/lib/shared/sheet-usd-rows";
import { formatExact, numberText } from "@/lib/utils/format";
import { printCount } from "@/lib/shared/plural";

/** The Trove's chronologically previous event, by event id: the first
 *  member's accrual runs from the event before the run (position-page.tsx). */
export const PreviousEventContext = createContext<((id: string) => BaseActivityEvent | undefined) | null>(null);

/** One adjustment of the run, oldest first: its rate before and after, and
 *  its debt before and after. */
export interface DelegateRunStep {
  id: string;
  timestamp: number;
  before: number;
  after: number;
  /** The adjustment's debt move, split; null where its previous event or the
   *  batch fee is unknown (the move then counts as accrual). */
  move: BatchRateDebtMove | null;
  /** The recorded debt before and after the adjustment. */
  debt: [number, number];
}

const PLACES = 2;
const DUST = 0.01;

const fmt = (n: number) =>
  `${n < 0 ? "−" : ""}${numberText(Math.abs(n), {
    minimumFractionDigits: PLACES,
    maximumFractionDigits: PLACES,
  })}`;

const sumProv = (what: string, times: number[], words: ReceiptNote): Provenance => ({
  kind: "chain-derived",
  words,
  summary: troveWords("run_sheet_sum", { what, count: printCount(times.length) }),
  formula: troveWords("run_sheet_sum_formula"),
  inputs: sumRowsOf(times, { of: troveWords("run_sheet_sum_of") }),
});

const moveProv = (number: number | undefined, [before, after]: [number, number], usd = false): Provenance => ({
  kind: "chain-derived",
  words: ACTIVITY_NOTES.runMove,
  summary: troveWords("run_sheet_move", { number: number ?? "", usd: usd ? troveWords("run_sheet_face") : "" }),
  formula: troveWords("run_sheet_move_formula"),
  inputs: [
    { label: troveWords("run_sheet_debt_after"), value: formatExact(after), kind: "chain" },
    { label: troveWords("run_sheet_debt_before"), value: formatExact(before), kind: "chain" },
  ],
});

/** The run's sheet from its members' (oldest first) and its adjustments;
 *  null where they do not read as one. */
export function mergeDelegateRunSheet(cards: CollectedCard[], steps: DelegateRunStep[]): EventSheet | null {
  const sheets = cards.map((c) => c.sheet);
  if (sheets.length === 0 || sheets.some((s) => !s) || steps.length !== cards.length) return null;
  const first = sheets[0]!;
  const last = sheets[sheets.length - 1]!;
  const sideOf = (sh: EventSheet, side: string) => sh.sides.find((s) => s.side === side && !s.id);
  const lastColl = sideOf(last, "collateral");
  const lastDebt = sideOf(last, "debt");
  const firstDebt = sideOf(first, "debt");
  if (!lastColl || !lastDebt || !firstDebt) return null;
  const n = cards.length;
  const symbol = lastDebt.icons[0];

  // Each adjustment's move, and the run's sums: an adjustment whose split is
  // unknown counts its whole move as accrual.
  const moveOf = (st: DelegateRunStep) => st.move?.total ?? st.debt[1] - st.debt[0];
  const upfront = steps.reduce((a, st) => a + (st.move?.upfront ?? 0), 0);
  const interest = steps.reduce((a, st) => a + moveOf(st), 0) - upfront;
  const times = steps.map((st) => st.timestamp);
  const fig = (v: number, what: string, words: ReceiptNote): Pick<SheetRow, "amount" | "usd"> => ({
    amount: { text: fmt(v), symbol, info: sumProv(what, times, words) },
    usd: { ...faceParts(v), info: sumProv(`${what} in USD`, times, words) },
  });
  const rows: SheetRow[] = [
    {
      key: "group-interest",
      label: troveWords("run_sheet_interest"),
      ...fig(interest, troveWords("run_sheet_interest"), ACTIVITY_NOTES.runInterest),
    },
    ...(upfront >= DUST
      ? [
          {
            key: "group-upfront",
            label: troveWords("run_sheet_upfront"),
            ...fig(upfront, troveWords("run_sheet_upfront"), ACTIVITY_NOTES.runFee),
          },
        ]
      : []),
  ];
  // Each adjustment's move, with the breakdown on.
  const numberOf = new Map(cards.map((c) => [c.id, c.number]));
  const listed: SheetRow[] = steps.map((st) => {
    const v = moveOf(st);
    const number = numberOf.get(st.id);
    return {
      key: `${st.id}-move`,
      label: troveWords("run_sheet_event", {
        number: number ?? "",
        date: `${shortDate(st.timestamp)} ${shortDateYear(st.timestamp)}`,
      }),
      amount: { text: fmt(v), symbol, info: moveProv(number, st.debt) },
      usd: { ...faceParts(v), info: moveProv(number, st.debt, true) },
    };
  });
  // Before the run: the debt the first member's previous event recorded.
  const lastRow = firstDebt.carry.find((r) => r.key === "last");
  const debtSide: SheetSide = {
    ...lastDebt,
    carry: [],
    before: lastRow && { ...lastRow, key: "before", label: GROUP_SHEET_WORDS.before, tip: undefined },
    rows,
    assets: listed,
    repaid: undefined,
    after: GROUP_SHEET_WORDS.after,
  };
  const collSide: SheetSide = {
    ...lastColl,
    carry: [],
    before: undefined,
    rows: [],
    assets: undefined,
    untouched: troveWords("run_sheet_untouched"),
  };

  // Limits: the rate after the run, its change across the run. The rate is
  // summarised, never listed per adjustment.
  const pts = (d: number) => `${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d).toFixed(2)} pts`;
  const panels = last.panels.map((p) => {
    if (p.panel !== "limits" || steps.length === 0) return p;
    const s0 = steps[0];
    const sN = steps[steps.length - 1];
    const rows = p.rows.map((r) =>
      r.key === "rate" && !("none" in r.value) && s0.before > 0
        ? {
            ...r,
            change: {
              text: pts(sN.after - s0.before),
              info: {
                kind: "derived",
                summary: troveWords("run_sheet_rate_change"),
                words: ACTIVITY_NOTES.runRate,
                formula: troveWords("run_sheet_rate_formula"),
                inputs: [
                  { label: troveWords("run_sheet_rate_after"), value: `${formatExact(sN.after)}%`, kind: "chain" },
                  { label: troveWords("run_sheet_rate_before"), value: `${formatExact(s0.before)}%`, kind: "chain" },
                ],
              } as Provenance,
            },
          }
        : r,
    );
    return { ...p, rows };
  });

  // The gas compensation escrow: the last member's footnote.
  return { sides: [collSide, debtSide], panels, footnotes: last.footnotes, topline: last.topline };
}
