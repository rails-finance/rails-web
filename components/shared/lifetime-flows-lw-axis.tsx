"use client";

// The Lifetime flows chart's axis as the panel's HTML reads it, and the parts
// of the chart engine the panel draws (rails-ops
// reference/lifetime-flows-scrubber.md, "The chart engine"): the range
// buttons and the pointer's nearest stop. Kept apart from the chart
// (components/shared/lifetime-flows-lw.tsx), whose code the panel fetches
// only where a family draws on Lightweight Charts.

import type { IChartApi, Logical } from "lightweight-charts";
import { DAY_S, type Grid } from "@/lib/shared/asset-chart-grid";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";

/** The window shown, in unix seconds. */
export interface FlowsLwView {
  from: number;
  to: number;
}
/** The chart's time axis as the panel's HTML reads it. */
export interface FlowsLwAxis {
  /** The x of an absolute day's close (the axis's last day at most), in the
   *  chart's px from its left edge. */
  xClose: (day: number) => number;
  /** The plot's width: the chart less its price axis. */
  plotW: number;
  /** The absolute UTC day under a px from the chart's left edge: the day
   *  whose start-to-close span holds the moment there. */
  dayAt: (px: number) => number;
  view: FlowsLwView;
  bounds: { t0: number; t1: number };
}
/** The cursor's figures, where its dots sit; a side with no figure is null. */
export interface FlowsLwDots {
  collateral: number | null;
  debt: number | null;
  price: number | null;
  level: number | null;
  warn: number | null;
  /** Where the lines stand on the cursor, where the dots are an event's and
   *  not the day's close: a ring on each. */
  line?: { collateral: number | null; debt: number | null } | null;
}
export interface FlowsLwApi {
  /** Brings an absolute day's close into the window, where it lies outside or
   *  near an edge; the chart alone moves. */
  reveal: (day: number) => void;
  /** Sets the window to the last `days` of the axis (null: all of it), moved
   *  to hold `cursorDay`; `centre` puts that day in its middle. */
  showSpan: (days: number | null, cursorDay: number, centre?: boolean) => void;
  /** The window as last set, before the panel hears of it. */
  view: () => FlowsLwView;
  /** Draws the cursor at a moment between two days' closes, its dots at the
   *  figures given, until the panel's next render. */
  glide: (day: number, dim: boolean, at: FlowsLwDots) => void;
}

/** The tie from the Lifetime flows chart to a chart drawn under the events
 *  on its time axis (protocol activity): the chart and the grid its logical
 *  range counts cells of, sent again on every new grid. */
export interface FlowsLwLink {
  chart: IChartApi;
  grid: Grid;
  /** The linked chart's hover at a cell's time, drawn as this chart's
   *  crosshair (no horizontal line), and the moment under the pointer there,
   *  for its date; null clears it. */
  hover: (time: number | null, at?: HoverTag["at"]) => void;
  /** The moment under the pointer over this chart. */
  at: () => number | null;
  /** The linked chart's wheel and Safari's pinch, moving this chart's window. */
  wheel: (e: WheelEvent) => void;
  gesture: (e: Event) => void;
}

/** The moment under a px of the plot, unix seconds, read off two whole cells'
 *  x (a point stands at its cell's end, `logicalOf`), unrounded. */
export function momentAt(c: IChartApi, g: Grid, px: number): number | null {
  const t = c.timeScale();
  const x0 = t.logicalToCoordinate(0 as Logical);
  const x1 = t.logicalToCoordinate(1 as Logical);
  if (x0 == null || x1 == null || x1 === x0) return null;
  return g.start + ((px - x0) / (x1 - x0) + 1) * g.step;
}
/** The absolute UTC day under a px of the plot. */
export const dayAt = (c: IChartApi, g: Grid, px: number) => Math.floor((momentAt(c, g, px) ?? g.start) / DAY_S);

/** What the date at the foot of the crosshair reads. The library snaps the
 *  crosshair to the nearest cell, which can be days long and end on another day
 *  than the one under the pointer, the day a press there chooses; the date is
 *  read from the pointer's place (ui-jobs 1362). */
export interface HoverTag {
  /** The moment under the pointer, on whichever of the linked charts it is. */
  at: (() => number | null) | null;
  /** The first and last days drawn, absolute UTC. */
  from: number;
  to: number;
}
/** That date, for the cell at `time`; `hours` adds the cell's start where a
 *  cell is under a day. */
export function hoverDate(g: Grid | null, time: number, tag: HoverTag, hours = false): string {
  const step = g?.step ?? DAY_S;
  const read = tag.at?.() ?? (step >= DAY_S ? time + step - 1 : time);
  const ts = Math.max(tag.from * DAY_S, Math.min(read, (tag.to + 1) * DAY_S - 1));
  const stamp = `${shortDate(ts)} ${shortDateYear(ts)}`;
  if (!hours || step >= DAY_S) return stamp;
  const d = new Date(Math.floor(ts / step) * step * 1000);
  return `${stamp} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** Half the widest day's label on the time axis. */
export const AXIS_DAY_HALF = 32;
/** Where a day's label stands on a plot `w` px wide: over the cursor's line, or
 *  as near as the plot's ends let it. */
export const axisDayX = (x: number, w: number) => Math.max(AXIS_DAY_HALF, Math.min(w - AXIS_DAY_HALF, x));

/** The range buttons, in days ("All" the whole axis). */
const RANGES = [
  ["7D", 7],
  ["30D", 30],
  ["1Y", 365],
  ["All", null],
] as const;

/** The range buttons over the chart: the last 7 days, 30 days, a year, or
 *  all of the axis (a span the life does not exceed is not offered). */
export function LwRanges({
  axis,
  api,
  span,
  cursorDay,
  centre = false,
}: {
  axis: FlowsLwAxis | null;
  api: React.MutableRefObject<FlowsLwApi | null>;
  span: number;
  cursorDay: number;
  /** The spans stand around the cursor's day, not at the axis's end. */
  centre?: boolean;
}) {
  const w = axis ? axis.view.to - axis.view.from : null;
  const all = axis ? axis.bounds.t1 - axis.bounds.t0 : null;
  const active = (days: number | null) => {
    if (w == null || all == null || !axis) return days == null;
    const want = days == null ? all : days * DAY_S;
    return (
      Math.abs(w - want) <= want * 0.03 &&
      (days == null || centre || Math.abs(axis.view.to - axis.bounds.t1) <= want * 0.03)
    );
  };
  const offered = RANGES.filter(([, d]) => d == null || d < span);
  if (offered.length < 2) return null;
  return (
    <div className="mb-1.5 flex gap-1 text-xs" role="group" aria-label="Span shown" data-anatomy="F22">
      {offered.map(([word, days]) => (
        <button
          key={word}
          type="button"
          aria-pressed={active(days)}
          onClick={() => api.current?.showSpan(days, cursorDay, centre)}
          className={`rounded px-2 py-0.5 tabular-nums pointer-coarse:min-h-9 min-[360px]:pointer-coarse:px-3 ${active(days) ? "bg-[var(--surface-sunken)] font-semibold text-foreground" : "text-rb-500 hover:text-foreground"}`}
          data-flow-range={word}
        >
          {word}
        </button>
      ))}
    </div>
  );
}

/** The nearest stop to a pointer's x on the chart's axis, among every stop's
 *  close (one off the window included, so a drag at an edge walks on). */
export function nearestStopAt(xs: number[], px: number): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  xs.forEach((x, i) => {
    const d = Math.abs(x - px);
    if (d <= bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}
