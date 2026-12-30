// A side's total that leaves out an asset with no price (`sideTotals`,
// lib/shared/sheet-usd-rows.ts), as an event card's cell draws it: the figure,
// and under it the assets it is without.

import { SIDE_WORTH_WHEN, sideWorthNote } from "@/lib/shared/event-notes";
import type { ReactNode } from "react";
import type { EventCellValue } from "@/components/shared/event-cells";
import type { SheetRow } from "@/components/shared/event-sheet";
import type { AssetBalance } from "@/lib/shared/flow-focus";
import type { FlowSide } from "@/lib/shared/flows-timeline";
import { balanceAt } from "@/lib/shared/market-balances";
import { amountsUsd, cellOf, sideTotals, type PartialTotal, type UsdCell } from "@/lib/shared/sheet-usd-rows";

/** The words under a total that leaves assets out. */
export const WithoutLine = ({ partial }: { partial: PartialTotal | undefined }): ReactNode =>
  partial ? (
    <span className="block text-xs font-normal text-rb-500" data-anatomy="T2.5" data-total-without="">
      {partial.words}
    </span>
  ) : null;

/** A total's read-more, with what the total leaves out. */
export const tipWithout = (tip: string | undefined, f: { partial?: PartialTotal } | { none: string } | undefined) =>
  f && "partial" in f && f.partial ? [tip, f.partial.note].filter(Boolean).join(" ") : tip;

/** A row for each asset a total leaves out, with its balance and "—" for its
 *  dollars; none where the total is whole. `amountOf` prints a balance. */
export const leftOutRows = (
  total: UsdCell,
  amountOf: (symbol: string, amount: number) => NonNullable<SheetRow["amount"]>,
): SheetRow[] | undefined =>
  total.partial?.out.map((x, i) => ({
    // Two markets of one symbol are two rows.
    key: `left-out-${i}-${x.symbol}`,
    label: x.symbol,
    amount: amountOf(x.symbol, x.amount),
    usd: cellOf(amountsUsd(`The ${x.symbol} held after this event, in USD`, [x], { amountNote: "", via: "" })),
  }));

/** A side's totals before and after an event where they leave the same assets
 *  out; null where the side has its whole total, or none. `moved`: the symbols
 *  the event moved, as its sheet has them. */
export function partialSide(
  side: FlowSide,
  balances: readonly AssetBalance[],
  moved: readonly string[],
  via: string,
): { note: string; figures: Pick<EventCellValue, "before" | "after"> } | null {
  const { before, after } = sideTotals(
    side,
    {
      before: balances.map((b) => balanceAt(b, (x) => x.before)),
      after: balances.map((b) => balanceAt(b, (x) => x.amount)),
    },
    moved,
    (at) => ({
      amountNote: `the balance ${at}`,
      via,
      words: sideWorthNote(side === "collateral" ? "supply" : "debt", SIDE_WORTH_WHEN[at], "transaction"),
    }),
  );
  if (!before.partial || !after.partial) return null;
  const figure = (c: typeof after) => {
    const { text, info, value } = cellOf(c);
    return {
      text: (
        <span className="inline-block">
          {text}
          <WithoutLine partial={c.partial} />
        </span>
      ),
      info,
      value,
    };
  };
  return {
    note: after.partial.note,
    figures: {
      ...(moved.length > 0 && before.text !== after.text ? { before: figure(before) } : {}),
      after: figure(after),
    },
  };
}
