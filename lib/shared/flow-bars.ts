// The scrubber's bars in the Chart tab: what moved in and out each day by its
// USD, on the chart's date axis. Days that would touch are added up in short
// stretches.

import type { FlowBucket, FlowSide } from "@/lib/shared/flows-timeline";

/** A bar's room along the axis where days would touch, its gap included, px. */
const BIN_PX = 4;

const sum = (n: Sides): number => n.collateral + n.debt;

/** A bar's share of the longest one, by the square root, so a small movement
 *  still shows beside a large one. */
export const binShare = (n: number, most: number): number => (n > 0 && most > 0 ? Math.sqrt(n / most) : 0);

/** The balance chart's height over the bars, where the window has the room. */
export const VALUE_H = 96;

type Sides = Record<FlowSide, number>;
export interface DayFlow {
  into: Sides;
  out: Sides;
  /** The assets that moved with no price, which the amounts leave out. */
  gaps?: { into: BarGap[]; out: BarGap[] };
}
/** An asset a bar leaves out, by its side; no symbol where it has no name. */
export interface BarGap {
  side: FlowSide;
  symbol: string | null;
}
export interface FlowBarAt extends DayFlow {
  /** The bar's middle, px along the axis. */
  x: number;
  /** The days it stands for, first and last. */
  from: number;
  to: number;
  /** Those of them that moved something, in order. */
  days: number[];
  /** An event in it matches the filters, or none is on. */
  on: boolean;
}

/** A mark's width with a little room beside it. */
const MARK_GAP = 12;

/** The marks to draw: the strongest first (`rank`), each where it clears those
 *  already drawn. One that does not fit is in the `all` of the nearest drawn
 *  mark, whose words name it. */
export function markGroups<T extends { day: number }>(
  marks: readonly T[],
  x: (day: number) => number,
  rank: (m: T) => number,
): { x: number; as: T; all: T[] }[] {
  const out: { x: number; as: T; all: T[] }[] = [];
  const left: T[] = [];
  const near = (at: number) =>
    out.reduce<(typeof out)[number] | null>(
      (best, g) => (best && Math.abs(best.x - at) <= Math.abs(g.x - at) ? best : g),
      null,
    );
  for (const m of [...marks].sort((a, b) => rank(b) - rank(a) || a.day - b.day)) {
    const at = x(m.day);
    const by = near(at);
    if (by && Math.abs(by.x - at) < MARK_GAP) left.push(m);
    else out.push({ x: at, as: m, all: [m] });
  }
  for (const m of left) near(x(m.day))?.all.push(m);
  for (const g of out) g.all.sort((a, b) => a.day - b.day);
  return out.sort((a, b) => a.x - b.x);
}

const none = (): DayFlow => ({ into: { collateral: 0, debt: 0 }, out: { collateral: 0, debt: 0 } });

/** A day as the bars read it. A leg with no dollars has no price, and one that
 *  stands for several events counts in `leftOut` those with none; a day that
 *  carries no legs lists them in its `leftOut`. */
interface BarDay {
  day: number;
  cum: Record<string, number>;
  legs?: { bucket: string; symbol?: string; usd: number | null; amount?: number; leftOut?: number }[];
  leftOut?: { bucket: string; symbol: string }[];
}

/** Each active day's movements by side, in the model's unit: a supply or a
 *  repayment in, a withdrawal or a borrow out; a second side that is held
 *  (`secondHeld`) counts as the first. A line that builds between
 *  events (interest) moved nothing; one that fell counts the other way. */
export function dayFlows(m: {
  rows: readonly BarDay[];
  buckets: readonly FlowBucket[];
  secondHeld?: true;
}): Map<number, DayFlow> {
  const out = new Map<number, DayFlow>();
  let prev: Record<string, number> = {};
  for (const r of m.rows) {
    const f = none();
    const unpriced = [
      ...(r.legs ?? []).filter((l) => (l.usd == null && l.amount !== 0) || (l.leftOut ?? 0) > 0),
      ...(r.leftOut ?? []),
    ];
    for (const b of m.buckets) {
      if (b.flow === "interest") continue;
      const adds = (m.secondHeld || b.side === "collateral") === (b.dir === "in");
      const by = (r.cum[b.key] ?? 0) - (prev[b.key] ?? 0);
      const to = adds === by >= 0 ? "into" : "out";
      if (Math.abs(by) > 1e-9) f[to][b.side] += Math.abs(by);
      const at = adds ? "into" : "out";
      for (const g of unpriced)
        if (g.bucket === b.key) (f.gaps ??= { into: [], out: [] })[at].push({ side: b.side, symbol: g.symbol ?? null });
    }
    prev = r.cum;
    out.set(r.day, f);
  }
  return out;
}

/** Whether a bar leaves a movement out. */
export const hasGap = (f: DayFlow): boolean => f.gaps != null && f.gaps.into.length + f.gaps.out.length > 0;

/** The assets a bar leaves out, each once; null for one with no name. */
export const gapAssets = (f: DayFlow): (string | null)[] =>
  f.gaps ? [...new Set([...f.gaps.into, ...f.gaps.out].map((g) => g.symbol))] : [];

/** The panel's date row holds this many characters in its two lines at 320px. */
const ROW_CHARS = 70;

/** What the panel's date row says of a bar: the assets it leaves out, by name
 *  or shortened to a count so that the reason stays in, and the days it adds up. */
export function barNote(missing: readonly string[], days: number): string {
  const sum = days > 1 ? `the bar adds up ${days} days` : "";
  if (missing.length === 0) return sum;
  const n = missing.length;
  const names = [
    n > 1 ? `${missing.slice(0, -1).join(", ")} and ${missing[n - 1]}` : missing[0],
    ...(n > 1 ? [`${missing[0]} and ${n - 1} more`] : []),
    n > 1 ? `${n} tokens` : "a token",
  ];
  const lines = names.map((x) => `not in this bar: ${x}, no price${sum && `; ${sum}`}`);
  return lines.find((l) => l.length <= ROW_CHARS) ?? lines[lines.length - 1];
}

/** The bars to draw for `days`, left to right. `match` holds the days the
 *  filters leave an event on; null, no filter is on. */
export function flowBars(
  days: readonly number[],
  flows: ReadonlyMap<number, DayFlow>,
  x: (day: number) => number,
  match: ReadonlySet<number> | null = null,
): FlowBarAt[] {
  const at = [...days].sort((a, b) => a - b).map((d) => ({ d, x: x(d) }));
  const tight = at.some((p, i) => i > 0 && p.x - at[i - 1].x < BIN_PX);
  const by = new Map<number, FlowBarAt>();
  for (const { d, x: px } of at) {
    const f = flows.get(d);
    if (!f || (sum(f.into) + sum(f.out) <= 0 && !hasGap(f))) continue;
    const n = tight ? Math.floor(px / BIN_PX) : d;
    let bar = by.get(n);
    if (!bar) by.set(n, (bar = { x: tight ? (n + 0.5) * BIN_PX : px, from: d, to: d, days: [], on: false, ...none() }));
    bar.to = d;
    bar.days.push(d);
    bar.on ||= !match || match.has(d);
    for (const to of ["into", "out"] as const) for (const s of ["collateral", "debt"] as const) bar[to][s] += f[to][s];
    if (f.gaps) {
      bar.gaps ??= { into: [], out: [] };
      bar.gaps.into.push(...f.gaps.into);
      bar.gaps.out.push(...f.gaps.out);
    }
  }
  return [...by.values()];
}

/** What `sides` moved one way in a bar. */
export const barSum = (n: Sides, sides: readonly FlowSide[]): number => sides.reduce((t, s) => t + n[s], 0);

/** The most any bar holds one way, over `sides`. */
export const barMost = (bars: readonly DayFlow[], sides: readonly FlowSide[]): number =>
  Math.max(0, ...bars.flatMap((b) => [barSum(b.into, sides), barSum(b.out, sides)]));
