// The scrubber's bars in the Chart tab: what moved in and out each day by its
// USD, on the chart's date axis. Days that would touch are added up in short
// stretches.

import type { FlowModel, FlowSide } from "@/lib/shared/flows-timeline";
import { BIN_PX, sum } from "@/lib/shared/rail-bins";

/** The balance chart's height over the bars, where the window has the room. */
export const VALUE_H = 96;

type Sides = Record<FlowSide, number>;
export interface DayFlow {
  into: Sides;
  out: Sides;
}
export interface FlowBarAt extends DayFlow {
  /** The bar's middle, px along the axis. */
  x: number;
  /** The days it stands for, first and last. */
  from: number;
  to: number;
}

const none = (): DayFlow => ({ into: { collateral: 0, debt: 0 }, out: { collateral: 0, debt: 0 } });

/** Each active day's movements by side, in the model's unit: a supply or a
 *  repayment in, a withdrawal or a borrow out. A line with no event name
 *  (interest) moved nothing. */
export function dayFlows(m: Pick<FlowModel, "rows" | "buckets">): Map<number, DayFlow> {
  const out = new Map<number, DayFlow>();
  let prev: Record<string, number> = {};
  for (const r of m.rows) {
    const f = none();
    for (const b of m.buckets) {
      if (!(b.event ?? b.label)) continue;
      const by = Math.max(0, (r.cum[b.key] ?? 0) - (prev[b.key] ?? 0));
      if (by > 1e-9) f[(b.side === "collateral") === (b.dir === "in") ? "into" : "out"][b.side] += by;
    }
    prev = r.cum;
    out.set(r.day, f);
  }
  return out;
}

/** The bars to draw for `days`, left to right, and the most one holds one way. */
export function flowBars(
  days: readonly number[],
  flows: ReadonlyMap<number, DayFlow>,
  x: (day: number) => number,
): { bars: FlowBarAt[]; most: number } {
  const at = [...days].sort((a, b) => a - b).map((d) => ({ d, x: x(d) }));
  const tight = at.some((p, i) => i > 0 && p.x - at[i - 1].x < BIN_PX);
  const by = new Map<number, FlowBarAt>();
  for (const { d, x: px } of at) {
    const f = flows.get(d);
    if (!f || sum(f.into) + sum(f.out) <= 0) continue;
    const n = tight ? Math.floor(px / BIN_PX) : d;
    let bar = by.get(n);
    if (!bar) by.set(n, (bar = { x: tight ? (n + 0.5) * BIN_PX : px, from: d, to: d, ...none() }));
    bar.to = d;
    for (const to of ["into", "out"] as const) for (const s of ["collateral", "debt"] as const) bar[to][s] += f[to][s];
  }
  const bars = [...by.values()];
  return { bars, most: Math.max(0, ...bars.flatMap((b) => [sum(b.into), sum(b.out)])) };
}
