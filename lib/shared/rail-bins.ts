// The upright scrubber of a busy life: where its days would run into one bar,
// the rail counts the movements in each short stretch of it.

import type { FlowSide } from "@/lib/shared/flows-timeline";

/** A stretch's height down the rail, its gap included, px. */
export const BIN_PX = 4;
/** The rail is counted where it has more marks than one every this many px. */
const CROWDED_PX = 6;

export interface RailTick {
  day: number;
  flow: { into: FlowSide[]; out: FlowSide[] };
  moves?: { into: Record<FlowSide, number>; out: Record<FlowSide, number> };
}

export interface RailBin {
  /** The stretch's top, px down the rail. */
  y: number;
  into: Record<FlowSide, number>;
  out: Record<FlowSide, number>;
}

export const crowded = (marks: number, h: number): boolean => h > 0 && marks > h / CROWDED_PX;

/** The rail's stretches that hold a movement, top to bottom, and the most any
 *  holds one way. */
export function railBins(ticks: readonly RailTick[], y: (day: number) => number): { bins: RailBin[]; most: number } {
  const by = new Map<number, RailBin>();
  for (const t of ticks) {
    const n = Math.floor(y(t.day) / BIN_PX);
    let bin = by.get(n);
    if (!bin) by.set(n, (bin = { y: n * BIN_PX, into: { collateral: 0, debt: 0 }, out: { collateral: 0, debt: 0 } }));
    for (const to of ["into", "out"] as const)
      for (const s of ["collateral", "debt"] as const)
        bin[to][s] += t.moves ? t.moves[to][s] : t.flow[to].includes(s) ? 1 : 0;
  }
  const bins = [...by.values()].filter((b) => sum(b.into) + sum(b.out) > 0).sort((a, b) => a.y - b.y);
  return { bins, most: Math.max(0, ...bins.flatMap((b) => [sum(b.into), sum(b.out)])) };
}

export const sum = (n: Record<FlowSide, number>): number => n.collateral + n.debt;

/** A stretch's share of the busiest one, by the square root, so a quiet
 *  stretch still shows beside a busy one. */
export const binShare = (n: number, most: number): number => (n > 0 && most > 0 ? Math.sqrt(n / most) : 0);
