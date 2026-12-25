// A side's total that leaves out an asset with no price (`sideTotals`,
// lib/shared/sheet-usd-rows.ts), as an event card's cell draws it: the figure,
// and under it the assets it is without.

import type { ReactNode } from "react";
import type { EventCellValue } from "@/components/shared/event-cells";
import type { AssetBalance } from "@/lib/shared/flow-focus";
import type { FlowSide } from "@/lib/shared/flows-timeline";
import { balanceAt } from "@/lib/shared/market-balances";
import { cellOf, sideTotals, type PartialTotal } from "@/lib/shared/sheet-usd-rows";

/** The words under a total that leaves assets out. */
export const WithoutLine = ({ partial }: { partial: PartialTotal | undefined }): ReactNode =>
  partial ? (
    <span className="block text-xs font-normal text-rb-500" data-total-without="">
      {partial.words}
    </span>
  ) : null;

/** A total's read-more, with what the total leaves out. */
export const tipWithout = (tip: string | undefined, f: { partial?: PartialTotal } | { none: string } | undefined) =>
  f && "partial" in f && f.partial ? [tip, f.partial.note].filter(Boolean).join(" ") : tip;

/** The side's figures before and after an event where they leave the same
 *  assets out; null where the side has its whole total, or none. */
export function partialSide(
  side: FlowSide,
  balances: readonly AssetBalance[],
  via: string,
): Pick<EventCellValue, "before" | "after"> | null {
  const moved = balances.filter((b) => Math.abs(b.amount - b.before) > Math.max(1e-9, Math.abs(b.before) * 1e-12));
  const { before, after } = sideTotals(
    side,
    {
      before: balances.map((b) => balanceAt(b, (x) => x.before)),
      after: balances.map((b) => balanceAt(b, (x) => x.amount)),
    },
    moved.map((b) => b.symbol),
    (at) => ({ amountNote: `the balance ${at}`, via }),
  );
  if (!before.partial || !after.partial) return null;
  const figure = (c: typeof after, words: boolean) => {
    const { text, info, value } = cellOf(c);
    return {
      text: words ? (
        <span className="inline-block">
          {text}
          <WithoutLine partial={c.partial} />
        </span>
      ) : (
        text
      ),
      info,
      value,
    };
  };
  return {
    ...(moved.length > 0 && before.text !== after.text ? { before: figure(before, false) } : {}),
    after: figure(after, true),
  };
}
