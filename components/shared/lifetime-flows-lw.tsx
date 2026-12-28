"use client";

// The Lifetime flows panel's value line and price chart on TradingView's
// Lightweight Charts (rails-ops reference/lifetime-flows-scrubber.md, "The
// chart engine"; ui-jobs 328 steps 4c and 4d), on every family. One chart: the
// value pane (collateral and debt, their areas, a dotted second series over a
// stretch on an old price) over the price pane (the held asset's price, dotted
// over carried days, and the liquidation level as a step line), on the time
// grid of lib/shared/asset-chart-grid.ts, with a time axis in UTC. Sides with
// no common unit (Frankencoin, PWN) take a value pane each, on its token's
// axis; the price chart alone (the one-day rule) is the price pane alone.
//
// RULES (Miles, 26 Oct 2026).
// - The cursor is the panel's (CombinedFlows and the flow-focus state); the
//   chart draws it. The scrubber is a series primitive in each pane: a line at
//   the cursor's day close, the strip after it dimmed, the cursor's dots; the
//   bars' window is shaded under the series. The library's crosshair is the
//   faint hover only, hidden on touch.
// - A drag never pans: the panel's slider takes the press and the drag. The
//   wheel scrolls the page (Miles, 26 Oct 2026): a pinch, Ctrl or ⌘ with the
//   wheel (a trackpad's pinch arrives so), and Safari's gesture events zoom; a
//   two-finger sideways swipe pans, and a gesture that starts upright stays the
//   page's (`onWheel`). The range buttons (`LwRanges`) set the window; a cursor
//   that leaves the window, by a step, a drag near an edge, a card's "View on
//   chart" or a restored link, brings the window to it (`reveal`). Only the
//   chart moves.
// - The cursor stops on day closes; the grid is never finer than MIN_STEP.
// - A series' band (`PriceSeries.band`, LlamaLend's soft-liquidation range)
//   is a series primitive (`BandFill`) on an unseen line at its top edge:
//   each run of days with the same edges a shaded rectangle from the first
//   day's start to the last day's close, drawn under the lines through the
//   price scale, so it pans and zooms with them; its edges count in the
//   axis's autoscale.
// - Protocol activity (`FlowModel.activity`, Liquity V2's branch redemptions)
//   is a chart of its own under the events
//   (components/shared/protocol-activity-chart.tsx), tied to this one through
//   `onLink`: it takes this chart's grid and window, its hover crosshair runs
//   on both, and its wheel and pinch move this chart's window.
// - The price tip stands over the price pane, HTML placed at the cursor's x;
//   the events row under the chart is the panel's drawing, on this axis
//   (`onAxis`, sent again on every zoom, pan or resize).
// - No attribution on the chart: the site footer carries TradingView's on
//   every page (Miles, 26 Oct 2026).
// The library loads only once the charts are first shown.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  Logical,
  ISeriesPrimitive,
  AreaData,
  LineData,
  MouseEventParams,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
  UTCTimestamp,
  WhitespaceData,
} from "lightweight-charts";
import { lwTickLabel, useLwColors, useLwLib, type LwColors } from "@/components/shared/lw-chart-kit";
import { OldPriceTip, oldLineTip } from "@/components/shared/flow-old-price";
import {
  AXIS_DAY_HALF,
  axisDayX,
  type FlowsLwApi,
  type FlowsLwAxis,
  type FlowsLwDots,
  type FlowsLwLink,
  type FlowsLwView,
} from "@/components/shared/lifetime-flows-lw-axis";
import { flowsBounds } from "@/lib/shared/flows-combined";
import { loneDays } from "@/lib/shared/flows-series";
import type { LineScale, PriceScale } from "@/components/shared/lifetime-flows-combined";
import {
  DAY_S,
  cellTime,
  gridFor,
  logicalOf,
  needsRegrid,
  sampleJoined,
  sampleRuns,
  type Grid,
} from "@/lib/shared/asset-chart-grid";
import { formatPrice, priceAxisLabels, type FlowPriceSeries } from "@/lib/shared/flows-price";
import { drawnHeld, drawnLive, formatFlowToken, formatFlowUsd, type FlowModel } from "@/lib/shared/flows-timeline";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";
import { VALUE_H } from "@/lib/shared/flow-bars";

/** A side's pane where the sides have no common unit, and the price pane's line
 *  under its tip. */
const SIDE_H = 72;
const PRICE_LINE_H = 84;
/** A value's label on the price scale: its height, and its padding and slack
 *  beyond the figure's width. */
const LABEL_H = 18;
const LABEL_PAD = 12;
/** Room between the tip and the price line. */
const TIP_GAP = 8;
/** The grid's finest cell: the data is daily, so the zoom stops at about a
 *  day across the chart's width. */
const MIN_STEP = 7200;
/** The narrowest window a range or a reveal sets. */
const MIN_SPAN = 2 * DAY_S;
/** A cursor this share of the window from an edge is brought further in. */
const REVEAL_MARGIN = 0.08;
const SETTLE_MS = 200;
/** A range change this long after the reader's last zoom was not theirs
 *  (the price axis widening): the window the chart last set is kept. */
const USER_MS = 2500;
/** Wheel events this close together are one gesture, which keeps the axis
 *  its first event took. */
const GESTURE_MS = 160;
/** How long the dotted line's tip stays after the pointer leaves the line. */
const TIP_LEAVE_MS = 150;
/** A wheel's zoom: one notch (100 px of delta) widens or narrows the window by this share. */
const ZOOM_PER_NOTCH = 0.1;
/** The chart's colours as site tokens: the panel's line hues (LINE_HUE), the
 *  liquidation red, the panel's ground for the strip after the cursor. */
const COLORS = {
  collateral: ["var(--color-blue-500)"],
  collateralFill: ["var(--color-blue-500)", 0.14],
  debt: ["var(--flow-debt, var(--color-green-400))"],
  debtFill: ["var(--flow-debt, var(--color-green-400))", 0.12],
  liq: ["var(--color-red-500)"],
  warn: ["var(--color-amber-500)"],
  band: ["var(--color-amber-500)", 0.16],
  bandLight: ["var(--color-amber-500)", 0.08],
  bandEdge: ["var(--color-amber-500)", 0.75],
  fg: ["var(--foreground)"],
  bg: ["var(--background)"],
  after: ["var(--surface-raised)", 0.7],
  ground: ["var(--surface-raised)"],
  shade: ["var(--rb-500)", 0.12],
  text: ["var(--rb-500)"],
  grid: ["var(--rb-chart-grid)", 0.7],
  cross: ["var(--rb-500)", 0.35],
} as const;
type Colors = LwColors<keyof typeof COLORS>;

type Seg = "solid" | "dotted";
/** A line as vertices `[ts, value]` (null breaks it) and each segment's kind. */
interface Verts {
  v: [number, number | null][];
  kind: Seg[];
}
type Side = "collateral" | "debt";

export const closeTs = (day: number) => (day + 1) * DAY_S;

/** The x of a moment on the grid. The library places whole logical indices
 *  alone (a fractional one reads 0), and a day's close falls inside a cell
 *  wherever a cell is longer than a day (a phone's width, a long life): the x
 *  is read between the two cells either side. */
export function xOf(c: IChartApi, g: Grid, ts: number): number | null {
  const t = c.timeScale();
  const l = logicalOf(g, ts);
  const a = Math.floor(l);
  const xa = t.logicalToCoordinate(a as Logical);
  if (xa == null || l === a) return xa;
  const xb = t.logicalToCoordinate((a + 1) as Logical);
  return xb == null ? xa : xa + (xb - xa) * (l - a);
}

/** The absolute UTC day under a px: the moment there read off two whole
 *  cells' x (a point stands at its cell's end, `logicalOf`), unrounded. */
function dayAt(c: IChartApi, g: Grid, px: number): number {
  const t = c.timeScale();
  const x0 = t.logicalToCoordinate(0 as Logical);
  const x1 = t.logicalToCoordinate(1 as Logical);
  if (x0 == null || x1 == null || x1 === x0) return Math.floor(g.start / DAY_S);
  const ts = g.start + ((px - x0) / (x1 - x0) + 1) * g.step;
  return Math.floor(ts / DAY_S);
}

/** Where a side's line starts: its first point above zero, -1 with none. */
const lineStart = (points: LineScale["points"], k: Side) => points.findIndex((p) => (p[k] ?? 0) > 0);

/** The value line of one side: no line before the side
 *  first holds anything, the step up from zero at the first event's day (or at
 *  its first point above zero), each point at its day's close, a segment into
 *  a point on an old price or an unread figure dotted, a null point a break. */
function sideVerts(model: FlowModel, scale: LineScale, k: Side, today: number): Verts {
  const startDay = model.start / 86_400_000;
  const pts = scale.points;
  const n = pts.length;
  const out: Verts = { v: [], kind: [] };
  const first = lineStart(pts, k);
  if (first < 0) return out;
  const oldAt = (i: number) =>
    i < n - 1 &&
    ((model.stale.get(pts[i].to - startDay) ?? []).some((x) => x.side === k) ||
      (model.unsure.get(pts[i].to - startDay) ?? []).some((x) => x.side === k));
  const firstClose = model.valued.length > 0 ? drawnHeld(model, 0) : drawnLive(model);
  const push = (ts: number, value: number | null, kind: Seg) => {
    if (out.v.length) out.kind.push(kind);
    out.v.push([ts, value]);
  };
  if (first === 0 && firstClose[k] > 0) {
    push(startDay * DAY_S, 0, "solid");
    push(startDay * DAY_S + 1, firstClose[k], "solid");
  } else push(closeTs(Math.min(pts[first].to, today)) - 1, 0, "solid");
  let lastTs = -Infinity;
  for (let i = first; i < n; i++) {
    const ts = closeTs(Math.min(pts[i].to, today));
    if (ts <= lastTs) continue;
    lastTs = ts;
    push(ts, pts[i][k], oldAt(i) ? "dotted" : "solid");
  }
  return out;
}

/** A side's last figure on its line by a day's close, or null: the zeros
 *  before the side first holds anything are not on it. */
export function lastFigure({ points }: Pick<LineScale, "points">, k: Side, day: number): number | null {
  const first = lineStart(points, k);
  return first < 0 ? null : (points.findLast((p, i) => i >= first && p.to <= day && p[k] != null)?.[k] ?? null);
}

/** The price line's solid and dotted pieces as one line of vertices, each
 *  segment's kind kept, a break between pieces that do not touch; lone days
 *  apart. */
function priceVerts(scale: PriceScale): { line: Verts; dots: [number, number][] } {
  const segs: { a: [number, number]; b: [number, number]; kind: Seg }[] = [];
  const dots: [number, number][] = [];
  for (const [list, kind] of [
    [scale.pieces.solid, "solid"],
    [scale.pieces.dotted, "dotted"],
  ] as const)
    for (const p of list) {
      if (p.length === 1) dots.push([closeTs(p[0][0]), p[0][1]]);
      for (let i = 1; i < p.length; i++) segs.push({ a: p[i - 1], b: p[i], kind });
    }
  segs.sort((x, y) => x.a[0] - y.a[0]);
  const line: Verts = { v: [], kind: [] };
  for (const s of segs) {
    const last = line.v[line.v.length - 1];
    const a = closeTs(s.a[0]);
    if (!last || last[0] !== a) {
      if (last) {
        line.kind.push("solid");
        line.v.push([last[0] + 1, null]);
        line.kind.push("solid");
      }
      line.v.push([a, s.a[1]]);
    }
    line.kind.push(s.kind);
    line.v.push([closeTs(s.b[0]), s.b[1]]);
  }
  return { line, dots };
}

/** A step line's runs as `[ts, value]`: the event grain's flat pieces, or the
 *  liquidation level's runs of consecutive days. */
const stepRuns = (runs: [number, number][][]) =>
  runs.map((r) => r.map(([d, v]) => [closeTs(d), v] as [number, number]));

/** The liquidation level's runs: consecutive days, a day without a level a break. */
function levelRuns(level: [number, number][]): [number, number][][] {
  const out: [number, number][][] = [];
  for (const [d, v] of level) {
    const run = out[out.length - 1];
    if (run && run[run.length - 1][0] === d - 1) run.push([d, v]);
    else out.push([[d, v]]);
  }
  return out;
}

// ── The scrubber: a series primitive in each pane ──────────────────────────

/** What the scrubber draws, shared by the panes' primitives (and a linked
 *  chart's, through its own state). */
export interface MarkState {
  grid: Grid | null;
  /** The cursor's moment (its day's close), or null before the chart has one. */
  ts: number | null;
  dim: boolean;
  /** Where the bars' window opens, shaded to the end. */
  shadeTs: number | null;
  colors: LwColors<"fg" | "bg" | "after" | "ground" | "shade"> | null;
}
/** A dot is placed through its series, or through `via` on the same scale
 *  where that one holds no point (a series with none has no coordinates).
 *  `bare`: the side has no figure there, so no dot is drawn and `value` is
 *  its last one, which places the "—" label; with none, the pane's top. */
type Dot = {
  series: ISeriesApi<SeriesType>;
  via?: ISeriesApi<SeriesType>[];
  value: number | null;
  color: string;
  bare?: boolean;
  /** A ring where the line stands, under a dot that stands off it. */
  ring?: boolean;
};
const dotY = (d: Dot): number | null => {
  if (d.value == null) return 0;
  for (const s of [d.series, ...(d.via ?? [])]) {
    const y = s.priceToCoordinate(d.value);
    if (y != null) return y;
  }
  return null;
};
type Target = Parameters<IPrimitivePaneRenderer["draw"]>[0];

export class ScrubberMark implements ISeriesPrimitive<Time> {
  private req: (() => void) | null = null;
  private chart: IChartApi | null = null;
  dots: Dot[] = [];
  /** Told each dot's height on every draw, so HTML can stand level with it. */
  onDots: ((ys: (number | null)[]) => void) | null = null;
  private readonly views: IPrimitivePaneView[];
  /** `lineOnly`: the pane between the value line and the price line, where
   *  the tip stands: the cursor's line runs through it, nothing dimmed. */
  constructor(
    private readonly st: MarkState,
    private readonly lineOnly = false,
  ) {
    const view = (z: PrimitivePaneViewZOrder, draw: (t: Target) => void): IPrimitivePaneView => ({
      zOrder: () => z,
      renderer: () => ({ draw }),
    });
    this.views = [view("bottom", (t) => this.drawShade(t)), view("top", (t) => this.drawCursor(t))];
  }
  attached(p: SeriesAttachedParameter<Time, SeriesType>) {
    this.req = p.requestUpdate;
    this.chart = p.chart as IChartApi;
  }
  detached() {
    this.req = null;
    this.chart = null;
  }
  paneViews() {
    return this.views;
  }
  update() {
    this.req?.();
  }
  private x(ts: number): number | null {
    const g = this.st.grid;
    if (!g || !this.chart) return null;
    return xOf(this.chart, g, ts);
  }
  private drawShade(t: Target) {
    const { shadeTs, colors } = this.st;
    // The tip's pane is the panel's ground: its gridlines are covered.
    if (this.lineOnly && colors)
      t.useMediaCoordinateSpace(({ context: c, mediaSize }) => {
        c.fillStyle = colors.ground;
        c.fillRect(0, 0, mediaSize.width, mediaSize.height);
      });
    if (shadeTs == null || !colors || this.lineOnly) return;
    const x = this.x(shadeTs);
    if (x == null) return;
    t.useMediaCoordinateSpace(({ context: c, mediaSize }) => {
      const from = Math.max(0, x);
      if (from >= mediaSize.width) return;
      c.fillStyle = colors.shade;
      c.fillRect(from, 0, mediaSize.width - from, mediaSize.height);
    });
  }
  private drawCursor(t: Target) {
    const { ts, dim, colors } = this.st;
    if (ts == null || !colors) return;
    this.onDots?.(this.dots.map(dotY));
    const x = this.x(ts);
    if (x == null) return;
    t.useMediaCoordinateSpace(({ context: c, mediaSize }) => {
      if (dim && !this.lineOnly && x < mediaSize.width) {
        c.fillStyle = colors.after;
        c.fillRect(Math.max(0, x), 0, mediaSize.width - Math.max(0, x), mediaSize.height);
      }
      if (x < -1 || x > mediaSize.width + 1) return;
      c.fillStyle = colors.fg;
      c.fillRect(Math.round(x) - 0.5, 0, 1, mediaSize.height);
      // The rings first: a dot on the line covers its own.
      for (const d of [...this.dots].sort((a, b) => Number(!!b.ring) - Number(!!a.ring))) {
        const y = d.bare ? null : dotY(d);
        if (y == null) continue;
        if (d.ring) {
          c.beginPath();
          c.arc(x, y, 3, 0, Math.PI * 2);
          c.fillStyle = colors.bg;
          c.fill();
          c.lineWidth = 1.5;
          c.strokeStyle = d.color;
          c.stroke();
          continue;
        }
        c.beginPath();
        c.arc(x, y, 3.5, 0, Math.PI * 2);
        c.fillStyle = d.color;
        c.fill();
        c.lineWidth = 1.5;
        c.strokeStyle = colors.bg;
        c.stroke();
      }
    });
  }
}

// ── A band: a series primitive on the price line ────────────────────────────

/** A run of days with the same band edges, `[from, to)` in unix seconds. */
interface BandRun {
  from: number;
  to: number;
  hi: number;
  lo: number;
  /** Worked rather than read: drawn lighter, its edges dashed. */
  est: boolean;
  day: number;
}

/** The band's runs: consecutive days with the same edges and grade. */
function bandRuns(points: [number, number, number, number | null][], estimated: ReadonlySet<number>): BandRun[] {
  const out: BandRun[] = [];
  for (const [day, hi, lo] of points) {
    const est = estimated.has(day);
    const run = out[out.length - 1];
    if (run && run.to === day * DAY_S && run.hi === hi && run.lo === lo && run.est === est) run.to = closeTs(day);
    else out.push({ from: day * DAY_S, to: closeTs(day), hi, lo, est, day });
  }
  return out;
}

/** A drawn run, in the pane's media pixels, as the verifiers read it. */
export interface BandDrawn {
  day: number;
  x0: number;
  x1: number;
  yHi: number;
  yLo: number;
}

interface BandState {
  grid: Grid | null;
  runs: BandRun[];
  colors: Colors | null;
}

class BandFill implements ISeriesPrimitive<Time> {
  private req: (() => void) | null = null;
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType> | null = null;
  private readonly views: IPrimitivePaneView[];
  constructor(
    private readonly st: BandState,
    /** Called after each draw with the runs drawn in the plot. */
    private readonly onDrawn: (runs: BandDrawn[]) => void,
  ) {
    this.views = [{ zOrder: () => "bottom", renderer: () => ({ draw: (t) => this.draw(t) }) }];
  }
  attached(p: SeriesAttachedParameter<Time, SeriesType>) {
    this.req = p.requestUpdate;
    this.chart = p.chart as IChartApi;
    this.series = p.series;
  }
  detached() {
    this.req = null;
    this.chart = null;
    this.series = null;
  }
  paneViews() {
    return this.views;
  }
  update() {
    this.req?.();
  }
  /** The edges of the runs in the window count in the price axis's range. */
  autoscaleInfo(a: Logical, b: Logical) {
    const g = this.st.grid;
    if (!g || this.st.runs.length === 0) return null;
    const from = cellTime(g, a);
    const to = cellTime(g, b + 1);
    let lo = Infinity;
    let hi = -Infinity;
    for (const r of this.st.runs)
      if (r.to > from && r.from < to) {
        lo = Math.min(lo, r.lo);
        hi = Math.max(hi, r.hi);
      }
    return Number.isFinite(lo) ? { priceRange: { minValue: lo, maxValue: hi } } : null;
  }
  /** Each run's place in the plot now, from the time and price scales. */
  place(): BandDrawn[] {
    const { grid: g, runs } = this.st;
    const c = this.chart;
    const s = this.series;
    if (!g || !c || !s) return [];
    const out: BandDrawn[] = [];
    for (const r of runs) {
      const x0 = xOf(c, g, r.from);
      const x1 = xOf(c, g, r.to);
      const yHi = s.priceToCoordinate(r.hi);
      const yLo = s.priceToCoordinate(r.lo);
      if (x0 == null || x1 == null || yHi == null || yLo == null) continue;
      out.push({ day: r.day, x0, x1, yHi, yLo });
    }
    return out;
  }
  private draw(t: Target) {
    const colors = this.st.colors;
    if (!colors) return;
    const placed = this.place();
    const est = new Map(this.st.runs.map((r) => [r.day, r.est]));
    const drawn: BandDrawn[] = [];
    t.useMediaCoordinateSpace(({ context: c, mediaSize }) => {
      for (const p of placed) {
        const a = Math.max(0, p.x0);
        const b = Math.min(mediaSize.width, p.x1);
        if (b <= a) continue;
        drawn.push(p);
        const light = est.get(p.day) === true;
        c.fillStyle = light ? colors.bandLight : colors.band;
        c.fillRect(a, p.yHi, b - a, p.yLo - p.yHi);
        c.strokeStyle = colors.bandEdge;
        c.lineWidth = 1;
        c.setLineDash(light ? [3, 3] : []);
        c.beginPath();
        for (const y of [p.yHi, p.yLo]) {
          c.moveTo(a, Math.round(y) + 0.5);
          c.lineTo(b, Math.round(y) + 0.5);
        }
        c.stroke();
        c.setLineDash([]);
      }
    });
    this.onDrawn(drawn);
  }
}

// ── The chart ───────────────────────────────────────────────────────────────

export interface LifetimeFlowsLwProps {
  model: FlowModel;
  scale: LineScale;
  hasDebt: boolean;
  /** The value panes: one for both sides, one per side (no common unit), or
   *  none (the price chart alone). */
  value: "one" | "split" | null;
  /** The price chart's series and scale (none: the value pane alone). */
  priced: FlowPriceSeries | null;
  priceScale: PriceScale | null;
  /** The first event's day and the axis's last day (absolute UTC days), and
   *  the days the axis spans from the first (a week at least). */
  startDay: number;
  today: number;
  span: number;
  /** The cursor's day (its close is drawn), and whether the strip after it
   *  is dimmed. */
  cursorDay: number;
  dim: boolean;
  /** The cursor's figures, where its dots sit. */
  at: Omit<FlowsLwDots, "warn"> & { warn?: number | null };
  /** Where the bars' window opens after the first event (absolute day). */
  windowFrom: number | null;
  /** The charts are shown (the panel expanded): the chart is made the first time. */
  shown: boolean;
  onAxis: (axis: FlowsLwAxis | null) => void;
  apiRef: React.MutableRefObject<FlowsLwApi | null>;
  /** The price tip, placed over the price pane. */
  tip: ReactNode;
  /** The balance pane's height where both sides share it. */
  valueHeight?: number;
  /** The day's line runs on over the time axis, to what stands under it. */
  stem?: boolean;
  /** The cursor's day stands as a label on the time axis (`axisDayX`), and the
   *  dates it would run into are left out. */
  axisDay?: boolean;
  /** The cursor's figures as labels on the scales, in place of a tip's: each
   *  side's on the value scale (`value`), the price's and the level's on the
   *  price scale. The scale is as wide as the widest of `texts`, so the plot
   *  holds its width. The level's line is drawn while `level` is on. */
  scaleLabels?: {
    value: Partial<Record<Side, ReactNode>>;
    price: ReactNode;
    level: ReactNode;
    texts: string[];
    levelOn: boolean;
  } | null;
  /** A linked chart under the events (protocol activity) takes this chart's
   *  grid and window through the link, sent on every new grid. */
  onLink?: (link: FlowsLwLink | null) => void;
}

/** Half an axis date's width, and the room between one and the day's label. */
const AXIS_DATE_HALF = 20;
const AXIS_DATE_ROOM = 4;

export function LifetimeFlowsLw({
  model,
  scale,
  hasDebt,
  value,
  priced,
  priceScale,
  startDay,
  today,
  span,
  cursorDay,
  dim,
  at,
  windowFrom,
  shown,
  onAxis,
  apiRef,
  tip,
  scaleLabels = null,
  valueHeight,
  stem = true,
  axisDay = false,
  onLink,
}: LifetimeFlowsLwProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const colors = useLwColors(wrap, COLORS);
  // The library loads once the charts are first shown.
  const [wanted, setWanted] = useState(shown);
  useEffect(() => {
    if (shown) setWanted(true);
  }, [shown]);
  const lib = useLwLib(wanted);
  // The sides the value panes draw: none on the price chart alone.
  const sides: Side[] = value == null ? [] : hasDebt ? ["collateral", "debt"] : ["collateral"];
  const hasPrice = priced != null && priceScale != null;
  // The panes, top to bottom: the value pane or a pane per side, then the
  // tip's pane and the price pane.
  const split = value === "split";
  const valuePanes: Side[][] = split ? sides.map((k) => [k]) : sides.length ? [sides] : [];
  const paneOf = (k: Side) => (split ? sides.indexOf(k) : 0);
  const nV = valuePanes.length;
  const spacerPane = nV;
  const pricePane = nV + 1;
  const valueH = valuePanes.map(() =>
    split ? (valueHeight ? Math.floor(valueHeight / 2) : SIDE_H) : (valueHeight ?? VALUE_H),
  );
  const sideUnits = split ? model.sideUnits : undefined;
  /** The top of value pane `i` in the box (each pane over a 1 px separator). */
  const sideTop = (i: number) => valueH.slice(0, i).reduce((a, b) => a + b + 1, 0);

  const bounds = useMemo(() => flowsBounds(startDay, span), [startDay, span]);
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;

  // The lines as vertices, then sampled on each grid.
  const valueLines = useMemo(
    () => Object.fromEntries(sides.map((k) => [k, sideVerts(model, scale, k, today)])) as Record<Side, Verts>,
    // `sides` follows hasDebt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, scale, today, hasDebt],
  );
  const priceLines = useMemo(() => {
    if (!priceScale) return null;
    const { line, dots } = priceVerts(priceScale);
    return {
      line,
      dots,
      step: stepRuns(priceScale.pieces.flat),
      level: stepRuns(levelRuns(priceScale.level.map((p) => [p[0], p[1]] as [number, number]))),
      warn: stepRuns(levelRuns(priceScale.warn.map((p) => [p[0], p[1]] as [number, number]))),
      band: bandRuns(priceScale.band, new Set(priceScale.bandEstimated)),
      bandTop: stepRuns(levelRuns(priceScale.band.map((p) => [p[0], p[1]] as [number, number]))),
    };
  }, [priceScale]);

  const view = useRef<FlowsLwView>({ from: bounds.t0, to: bounds.t1 });
  /** A new grid is set and its window not yet applied. */
  const regrid = useRef(false);
  const [grid, setGrid] = useState<Grid | null>(null);
  const gridRef = useRef<Grid | null>(null);
  gridRef.current = grid;
  const [applyN, setApplyN] = useState(0);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<Record<string, ISeriesApi<SeriesType>>>({});
  const marks = useRef<{
    value: ScrubberMark[];
    price: ScrubberMark | null;
    spacer: ScrubberMark | null;
  } | null>(null);
  const markState = useRef<MarkState>({ grid: null, ts: null, dim: false, shadeTs: null, colors: null });
  const bandState = useRef<BandState>({ grid: null, runs: [], colors: null });
  const bandFill = useRef<BandFill | null>(null);
  /** The band's drawn runs, written on each draw for the verifiers. */
  const bandHook = useRef<HTMLSpanElement>(null);
  const touched = useRef(0);
  const onLinkRef = useRef(onLink);
  onLinkRef.current = onLink;
  /** The wheel and gesture handlers, which a linked chart calls too. */
  const input = useRef<{ wheel: (e: WheelEvent) => void; gesture: (e: Event) => void } | null>(null);
  /** A linked chart's hover drew the crosshair here, its horizontal line hidden. */
  const linkHover = useRef(false);
  const plotW = useCallback(
    () => chart.current?.timeScale().width() || Math.max(200, (box.current?.clientWidth ?? 600) - 56),
    [],
  );

  // The axis for the panel's HTML, sent on the next frame after any change.
  const onAxisRef = useRef(onAxis);
  onAxisRef.current = onAxis;
  const frame = useRef<number | null>(null);
  const [axisN, setAxisN] = useState(0);
  const sendAxis = useCallback(() => {
    if (frame.current != null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const c = chart.current;
      const g = gridRef.current;
      const w = c?.timeScale().width() ?? 0;
      if (!c || !g || w <= 0 || !box.current?.offsetParent) {
        onAxisRef.current(null);
        return;
      }
      const b = boundsRef.current;
      const r = c.timeScale().getVisibleLogicalRange();
      const v = r ? { from: cellTime(g, r.from), to: cellTime(g, r.to + 1) } : view.current;
      const end = b.t1;
      onAxisRef.current({
        xClose: (day: number) => xOf(c, g, Math.min(closeTs(day), end)) ?? -1e6,
        dayAt: (px: number) => dayAt(c, g, px),
        plotW: w,
        view: v,
        bounds: b,
      });
      setAxisN((n) => n + 1);
    });
  }, []);
  useEffect(() => () => onAxisRef.current(null), []);

  /** Sets the window (clamped to the axis), on the grid it fits. */
  const show = useCallback(
    (v: FlowsLwView) => {
      const b = boundsRef.current;
      const w = Math.min(b.t1 - b.t0, Math.max(MIN_SPAN, v.to - v.from));
      const from = Math.max(b.t0, Math.min(v.from, b.t1 - w));
      const target = { from, to: from + w };
      view.current = target;
      const g = gridRef.current;
      const c = chart.current;
      // A grid set and not drawn yet is another window's: this one sets its own.
      if (g && c && !regrid.current && !needsRegrid(g, target, b, plotW(), MIN_STEP))
        c.timeScale().setVisibleLogicalRange({
          from: (target.from - g.start) / g.step,
          to: (target.to - g.start) / g.step - 1,
        });
      else {
        regrid.current = true;
        setGrid(gridFor(target, b, plotW(), MIN_STEP));
        setApplyN((n) => n + 1);
      }
    },
    [plotW],
  );
  // A new axis (a model rebuilt over more of the life) shows it whole.
  useEffect(() => {
    view.current = { from: bounds.t0, to: bounds.t1 };
    if (chart.current) show(view.current);
  }, [bounds, show]);

  /** The cursor's moment, the dim after it and its dots, in every pane. */
  const drawMark = (day: number, dimmed: boolean, v: LifetimeFlowsLwProps["at"]) => {
    const st = markState.current;
    st.ts = closeTs(Math.min(day, today));
    st.dim = dimmed;
    const s = series.current;
    const cs = colors;
    if (marks.current && cs) {
      marks.current.value.forEach((m, i) => {
        const areas = valuePanes[i].map((k) => s[`area-${k}`]);
        m.dots = valuePanes[i].map((k, j) => ({
          series: areas[j],
          color: cs[k],
          ...(v[k] == null ? { value: lastFigure(scale, k, day), via: areas, bare: true } : { value: v[k] }),
        }));
        // After the sides' dots, whose order the labels go by.
        valuePanes[i].forEach((k, j) => {
          const on = v.line?.[k];
          if (on != null) m.dots.push({ series: areas[j], color: cs[k], value: on, ring: true });
        });
      });
      if (marks.current.price && priced)
        marks.current.price.dots = [
          ...(v.level != null && s.level && levelOn ? [{ series: s.level, value: v.level, color: cs.liq }] : []),
          ...(v.warn != null && s.warn ? [{ series: s.warn, value: v.warn, color: cs.warn }] : []),
          ...(v.price != null && s.price
            ? [{ series: s.price, via: [s.priceDotted, s.priceStep], value: v.price, color: cs[priced.side] }]
            : []),
        ];
    }
    marks.current?.value.forEach((m) => m.update());
    marks.current?.price?.update();
    marks.current?.spacer?.update();
  };

  // The labels stand at their dots' heights, moved on each draw of their
  // pane; two that would meet are parted about their middle.
  const levelOn = scaleLabels?.levelOn ?? true;
  const priceLabel = useRef<HTMLDivElement>(null);
  const levelLabel = useRef<HTMLDivElement>(null);
  const valueLabels = useRef<Partial<Record<Side, HTMLDivElement | null>>>({});
  /** Puts a pane's one or two labels at their heights in it, `h` tall. */
  const placeLabels = (h: number, [a, b]: { el: HTMLDivElement | null | undefined; y: number | null }[]) => {
    let p = a.y;
    let l = b?.y ?? null;
    if (p != null && l != null && Math.abs(p - l) < LABEL_H) {
      const up = p <= l ? 1 : -1;
      const mid = Math.max(LABEL_H, Math.min(h - LABEL_H, (p + l) / 2));
      p = mid - (up * LABEL_H) / 2;
      l = mid + (up * LABEL_H) / 2;
    }
    for (const [el, y] of [
      [a.el, p],
      [b?.el, l],
    ] as const) {
      if (!el) continue;
      el.style.visibility = y == null ? "hidden" : "";
      if (y != null) el.style.top = `${Math.max(0, Math.min(h - LABEL_H, y - LABEL_H / 2))}px`;
    }
  };
  const setLabels = useRef<(ys: (number | null)[]) => void>(() => {});
  setLabels.current = (ys) => {
    const m = marks.current?.price;
    if (!m) return;
    const yOf = (s: ISeriesApi<SeriesType> | undefined) => {
      const i = m.dots.findIndex((d) => d.series === s);
      return i < 0 ? null : ys[i];
    };
    placeLabels(PRICE_LINE_H, [
      { el: priceLabel.current, y: yOf(series.current.price) },
      { el: levelLabel.current, y: yOf(series.current.level) },
    ]);
  };
  // A value pane's dots are its sides', in order.
  const setValueLabels = useRef<(pane: number, ys: (number | null)[]) => void>(() => {});
  setValueLabels.current = (pane, ys) =>
    placeLabels(
      valueH[pane],
      valuePanes[pane].map((k, i) => ({ el: valueLabels.current[k], y: ys[i] ?? null })),
    );

  const stemRef = useRef<HTMLSpanElement>(null);
  apiRef.current = {
    view: () => view.current,
    glide: (day, dimmed, v) => {
      if (!chart.current || !gridRef.current) return;
      drawMark(day, dimmed, v);
      const x = xOf(chart.current, gridRef.current, closeTs(Math.min(day, today)));
      if (stemRef.current && x != null) stemRef.current.style.left = `${x - 0.5}px`;
    },
    reveal: (day) => {
      const c = chart.current;
      const g = gridRef.current;
      if (!c || !g) return;
      const r = c.timeScale().getVisibleLogicalRange();
      if (!r) return;
      const b = boundsRef.current;
      // While a new grid waits to be applied, the library's range is still
      // the old grid's: the window set is the one to hold.
      const v = regrid.current ? view.current : { from: cellTime(g, r.from), to: cellTime(g, r.to + 1) };
      const w = v.to - v.from;
      if (w >= b.t1 - b.t0) return;
      const ts = Math.min(closeTs(day), b.t1);
      const m = w * REVEAL_MARGIN;
      let from: number;
      // Near an end of the axis the window has nowhere further to go.
      if (ts < v.from + m && v.from > b.t0) from = ts - m;
      else if (ts > v.to - m && v.to < b.t1) from = ts + m - w;
      else return;
      show({ from, to: from + w });
    },
    showSpan: (days, day, centre) => {
      const b = boundsRef.current;
      if (days == null) return show({ from: b.t0, to: b.t1 });
      const w = days * DAY_S;
      let from = b.t1 - w;
      const ts = closeTs(day);
      if (centre) from = Math.max(b.t0, Math.min(from, ts - w / 2));
      else if (ts < from + w * REVEAL_MARGIN) from = ts - w / 2;
      show({ from, to: from + w });
    },
  };

  // The tip's height sets the price pane's room over its line.
  const tipRef = useRef<HTMLDivElement>(null);
  const [tipH, setTipH] = useState(40);
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setTipH(Math.ceil(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasPrice, lib]);
  const spacerH = tipH + TIP_GAP;
  const [axisH, setAxisH] = useState(26);
  const paneHs = [...valueH, ...(hasPrice ? [spacerH, PRICE_LINE_H] : [])];
  // Each pane, and a 1 px separator between two.
  const boxH = paneHs.reduce((a, b) => a + b, 0) + Math.max(0, paneHs.length - 1) + axisH;

  // The old-price tip of a dotted stretch under the mouse.
  /** Where a dotted stretch of the price line touches a solid one: the days,
   *  and how many of them the two series meet on (a cell both draw). */
  const [meets, setMeets] = useState({ days: 0, met: 0 });
  const [oldTip, setOldTip] = useState<{ x: number; y: number; lines: string[] } | null>(null);
  const sampled = useRef<Record<string, (number | null)[]>>({});
  const hoverRef = useRef<(p: MouseEventParams<Time>) => void>(() => {});
  // The tip closes a moment after the pointer leaves the line, so the one-cell
  // break where an event day interrupts a dotted run does not close and reopen it.
  const tipLeave = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showOldTip = (t: { x: number; y: number; lines: string[] } | null) => {
    if (t) {
      if (tipLeave.current) clearTimeout(tipLeave.current);
      tipLeave.current = null;
      setOldTip(t);
    } else if (!tipLeave.current)
      tipLeave.current = setTimeout(() => {
        tipLeave.current = null;
        setOldTip(null);
      }, TIP_LEAVE_MS);
  };
  useEffect(() => () => void (tipLeave.current && clearTimeout(tipLeave.current)), []);
  // The library re-sends the last pointer position, with no source event,
  // each time the chart redraws (options applied, data set); that is the
  // pointer still there, so it is read like a move. Only an event with no
  // point is the pointer leaving. The tip is cleared unconditionally: this
  // handler can run several times before React re-renders it, and a check
  // on the rendered `oldTip` would skip the clear (ui-jobs 451).
  hoverRef.current = (p) => {
    const g = gridRef.current;
    const c = chart.current;
    if (!g || !c || !p.point || p.logical == null || p.paneIndex == null || p.paneIndex >= nV) {
      showOldTip(null);
      return;
    }
    const i = Math.round(p.logical);
    const { x: px, y: py } = p.point;
    for (const k of sides) {
      if (paneOf(k) !== p.paneIndex) continue;
      const vals = sampled.current[`dotted-${k}`];
      const s = series.current[`dotted-${k}`];
      if (!vals || !s) continue;
      // The pointer's distance from the drawn line: the segments into and
      // out of the cell under it, so a steep stretch is as easy to hold as
      // a flat one. A segment is drawn where both its cells have a value.
      const at = (j: number) => {
        const v = vals[j];
        const x = v == null ? null : c.timeScale().logicalToCoordinate(j as Logical);
        const y = v == null ? null : s.priceToCoordinate(v);
        return x == null || y == null ? null : { x, y };
      };
      const [a, m, b] = [at(i - 1), at(i), at(i + 1)];
      let near: { d: number; y: number } | null = m ? { d: Math.hypot(px - m.x, py - m.y), y: m.y } : null;
      for (const [u, w] of [
        [a, m],
        [m, b],
      ]) {
        if (!u || !w) continue;
        const dx = w.x - u.x;
        const dy = w.y - u.y;
        const t = Math.max(0, Math.min(1, ((px - u.x) * dx + (py - u.y) * dy) / (dx * dx + dy * dy || 1)));
        const q = { x: u.x + t * dx, y: u.y + t * dy };
        const d = Math.hypot(px - q.x, py - q.y);
        if (!near || d < near.d) near = { d, y: q.y };
      }
      if (!near || near.d > 8) continue;
      const y = near.y;
      // The dotted point nearest the pointer's day.
      const day = Math.floor((g.start + (i + 1) * g.step - 1) / DAY_S);
      let best: number | null = null;
      for (const pt of scale.points) {
        const stop = pt.to - startDay;
        const dotted =
          (model.stale.get(stop) ?? []).some((x) => x.side === k) ||
          (model.unsure.get(stop) ?? []).some((x) => x.side === k);
        if (dotted && (best == null || Math.abs(pt.to - day) < Math.abs(best - day))) best = pt.to;
      }
      const lines = best == null ? [] : oldLineTip(model, best - startDay, k);
      showOldTip(lines.length ? { x: p.point.x, y: y + sideTop(paneOf(k)), lines } : null);
      return;
    }
    showOldTip(null);
  };

  // The chart, once the library is in and the charts are shown.
  const [ready, setReady] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!lib || !el) return;
    const c = lib.createChart(el, {
      autoSize: true,
      layout: {
        background: { type: lib.ColorType.Solid, color: "transparent" },
        attributionLogo: false,
        fontSize: 10,
        panes: { enableResize: false },
      },
      crosshair: { mode: lib.CrosshairMode.Normal },
      grid: { vertLines: { visible: false } },
      rightPriceScale: { borderVisible: false },
      timeScale: {
        borderVisible: false,
        rightOffset: 0,
        lockVisibleTimeRangeOnResize: true,
        minBarSpacing: 0.05,
        maxBarSpacing: 60,
        tickMarkFormatter: (t: Time, type: number) => (underDay.current(t as number) ? "" : lwTickLabel(t, type)),
      },
      localization: {
        locale: "en-GB",
        timeFormatter: (t: Time) => {
          const g = gridRef.current;
          // A day or more: the day whose close the cell shows; finer, the
          // cell's start, as the axis labels it.
          const ts = !g || g.step >= DAY_S ? (t as number) + (g?.step ?? DAY_S) - 1 : (t as number);
          const stamp = `${shortDate(ts)} ${shortDateYear(ts)}`;
          if (!g || g.step >= DAY_S) return stamp;
          const d = new Date((t as number) * 1000);
          return `${stamp} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
        },
      },
      // A drag is the cursor's (the panel's slider); the wheel is the page's
      // and `onWheel` takes the zoom and the sideways pan; a pinch zooms.
      handleScroll: { mouseWheel: false, pressedMouseMove: false, horzTouchDrag: false, vertTouchDrag: false },
      handleScale: {
        mouseWheel: false,
        pinch: true,
        axisPressedMouseMove: { time: false, price: false },
        axisDoubleClickReset: false,
      },
      kineticScroll: { mouse: false, touch: false },
    });
    // The value axis: dollars, or the model's token (Morpho); a side's own
    // token where the sides have none in common.
    const unitOf = (k: Side) => sideUnits?.[k] ?? model.unit;
    const usd = (k: Side) => {
      const unit = unitOf(k);
      return {
        type: "custom" as const,
        // A token axis's hover label without the symbol, as its ticks, so the
        // axis keeps its width.
        formatter: (v: number) => (unit ? formatFlowToken(v, unit, false) : formatFlowUsd(v)),
        tickmarksFormatter: (vs: number[]) =>
          vs.map(sideUnits && unit ? (t: number) => formatFlowToken(t, unit, false) : scale.axisLabel),
        minMove: 0.01,
      };
    };
    const floor0 = (base: () => { priceRange: { minValue: number; maxValue: number } | null } | null) => {
      const r = base();
      return r?.priceRange ? { priceRange: { minValue: 0, maxValue: Math.max(r.priceRange.maxValue, 1e-9) } } : null;
    };
    const quiet = { priceLineVisible: false, lastValueVisible: false } as const;
    const s: Record<string, ISeriesApi<SeriesType>> = {};
    for (const k of sides) {
      const pane = paneOf(k);
      s[`area-${k}`] = c.addSeries(
        lib.AreaSeries,
        {
          ...quiet,
          lineVisible: false,
          crosshairMarkerVisible: false,
          priceFormat: usd(k),
          autoscaleInfoProvider: floor0,
        },
        pane,
      );
      s[`solid-${k}`] = c.addSeries(
        lib.LineSeries,
        {
          ...quiet,
          lineWidth: 2,
          priceFormat: usd(k),
          autoscaleInfoProvider: floor0,
        },
        pane,
      );
      s[`dotted-${k}`] = c.addSeries(
        lib.LineSeries,
        {
          ...quiet,
          lineWidth: 2,
          lineStyle: lib.LineStyle.SparseDotted,
          crosshairMarkerVisible: false,
          priceFormat: usd(k),
          autoscaleInfoProvider: floor0,
        },
        pane,
      );
      s[`lone-${k}`] = c.addSeries(
        lib.LineSeries,
        {
          ...quiet,
          lineVisible: false,
          pointMarkersVisible: true,
          pointMarkersRadius: 2.5,
          crosshairMarkerVisible: false,
          priceFormat: usd(k),
          autoscaleInfoProvider: floor0,
        },
        pane,
      );
    }
    // A side's pane keeps room over its line for its token's name.
    for (let i = 0; i < nV; i++)
      // A label the pane's edge would cut is left out.
      c.priceScale("right", i).applyOptions({
        entireTextOnly: true,
        scaleMargins: { top: split ? 0.22 : 0.08, bottom: 0.08 },
      });
    if (hasPrice) {
      const unit = priced!.unitLabel;
      const px = {
        type: "custom" as const,
        // In a token, the hover label is the number alone, as the ticks are.
        formatter: (v: number) => formatPrice(v, unit).replace(` ${unit}`, ""),
        tickmarksFormatter: (vs: number[]) =>
          unit === "%" ? priceAxisLabels(vs.map((v) => v * 100)).map((l) => `${l}%`) : priceAxisLabels(vs),
        minMove: 1e-8,
      };
      // A flat stretch (a stablecoin in a zoomed window) is widened to ±1 %, as
      // the strips' axis widens it, so its labels stay round.
      const pxScale = {
        priceFormat: px,
        autoscaleInfoProvider: (base: () => { priceRange: { minValue: number; maxValue: number } | null } | null) => {
          const r = base();
          if (!r?.priceRange) return r;
          const { minValue: lo, maxValue: hi } = r.priceRange;
          if (hi - lo >= Math.abs(hi) * 1e-6) return r;
          const d = Math.abs(hi) * 0.01 || 1;
          return { ...r, priceRange: { minValue: lo - d, maxValue: hi + d } };
        },
      };
      // The tip's pane: a series with no values, its scale hidden.
      s.spacer = c.addSeries(
        lib.LineSeries,
        {
          ...quiet,
          lineVisible: false,
          color: "transparent",
          crosshairMarkerVisible: false,
          priceFormat: { type: "custom", formatter: () => "", tickmarksFormatter: (vs: number[]) => vs.map(() => "") },
        },
        spacerPane,
      );
      s.level = c.addSeries(lib.LineSeries, { ...quiet, lineWidth: 1, ...pxScale }, pricePane);
      s.warn = c.addSeries(
        lib.LineSeries,
        { ...quiet, lineWidth: 1, lineStyle: lib.LineStyle.Dashed, ...pxScale },
        pricePane,
      );
      s.price = c.addSeries(lib.LineSeries, { ...quiet, lineWidth: 2, ...pxScale }, pricePane);
      s.priceDotted = c.addSeries(
        lib.LineSeries,
        {
          ...quiet,
          lineWidth: 2,
          lineStyle: lib.LineStyle.SparseDotted,
          crosshairMarkerVisible: false,
          ...pxScale,
        },
        pricePane,
      );
      s.priceStep = c.addSeries(lib.LineSeries, { ...quiet, lineWidth: 2, ...pxScale }, pricePane);
      // The band's anchor: an unseen line at its top edge, so the band's
      // primitive has a series with values to read the price scale through.
      s.bandBase = c.addSeries(
        lib.LineSeries,
        { ...quiet, lineVisible: false, color: "transparent", crosshairMarkerVisible: false, ...pxScale },
        pricePane,
      );
      s.priceDots = c.addSeries(
        lib.LineSeries,
        {
          ...quiet,
          lineVisible: false,
          pointMarkersVisible: true,
          pointMarkersRadius: 1.5,
          crosshairMarkerVisible: false,
          ...pxScale,
        },
        pricePane,
      );
    }
    // The library ends its axis at the last point with a value, so an unseen
    // line over every cell keeps today on the chart where no figure of today
    // was read. Added last: a pane's scale takes the format of its first
    // series, and with no value pane this line shares the tip's.
    s.edge = c.addSeries(lib.LineSeries, {
      ...quiet,
      lineVisible: false,
      crosshairMarkerVisible: false,
      autoscaleInfoProvider: () => null,
    });
    series.current = s;
    // A mark per value pane, on its first side's area.
    const mv = valuePanes.map((ks, i) => {
      const m = new ScrubberMark(markState.current);
      m.onDots = (ys) => setValueLabels.current(i, ys);
      s[`area-${ks[0]}`].attachPrimitive(m);
      return m;
    });
    let mp: ScrubberMark | null = null;
    let ms: ScrubberMark | null = null;
    if (hasPrice) {
      ms = new ScrubberMark(markState.current, true);
      s.spacer.attachPrimitive(ms);
      mp = new ScrubberMark(markState.current);
      mp.onDots = (ys) => setLabels.current(ys);
      s.price.attachPrimitive(mp);
      const bf = new BandFill(bandState.current, (runs) => {
        const el = bandHook.current;
        if (el)
          el.dataset.flowBandDrawn = runs
            .map((r) => `${r.day}:${r.x0.toFixed(1)}:${r.x1.toFixed(1)}:${r.yHi.toFixed(1)}:${r.yLo.toFixed(1)}`)
            .join(",");
      });
      s.bandBase.attachPrimitive(bf);
      bandFill.current = bf;
      // The verifiers read each run's place from the scales now, against the
      // drawn one.
      Object.assign(el, { flowBandPlace: () => bf.place() });
    }
    marks.current = { value: mv, price: mp, spacer: ms };
    // The verifiers read a day's start and close x, and the day under an x.
    Object.assign(el, {
      flowDayX: (day: number) => {
        const g = gridRef.current;
        return g ? [xOf(c, g, day * DAY_S), xOf(c, g, closeTs(day))] : null;
      },
      flowDayAt: (px: number) => (gridRef.current ? dayAt(c, gridRef.current, px) : null),
    });
    const onRange = () => sendAxis();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const settle = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const g = gridRef.current;
        const r = c.timeScale().getVisibleLogicalRange();
        if (!g || !r) return;
        // A change no reader made (the price axis widening) keeps the window shown.
        if (Date.now() - touched.current > USER_MS) {
          const v = view.current;
          c.timeScale().setVisibleLogicalRange({
            from: (v.from - g.start) / g.step,
            to: (v.to - g.start) / g.step - 1,
          });
          return;
        }
        const v = { from: cellTime(g, r.from), to: cellTime(g, r.to + 1) };
        view.current = v;
        sendAxis();
        const w = c.timeScale().width();
        if (w > 0 && needsRegrid(g, v, boundsRef.current, w, MIN_STEP))
          setGrid(gridFor(v, boundsRef.current, w, MIN_STEP));
      }, SETTLE_MS);
    };
    const onSize = () => {
      sendAxis();
      setAxisH(Math.max(16, Math.round(c.timeScale().height())));
      settle();
    };
    c.timeScale().subscribeVisibleLogicalRangeChange(onRange);
    c.timeScale().subscribeVisibleLogicalRangeChange(settle);
    c.timeScale().subscribeSizeChange(onSize);
    const onHover = (p: MouseEventParams<Time>) => hoverRef.current(p);
    c.subscribeCrosshairMove(onHover);
    // A zoom is the reader's: Ctrl or ⌘ with the wheel, a sideways swipe, or two fingers.
    const touch = (e: Event) => {
      if (((e as TouchEvent).touches?.length ?? 0) > 1) touched.current = Date.now();
    };
    /** The window moved by the reader: zoomed by `factor` about the plot's
     *  x `px`, then shifted `shift` cells; held inside the axis and no
     *  narrower than MIN_SPAN. */
    const nudge = (factor: number, px: number, shift: number) => {
      const g = gridRef.current;
      const r = c.timeScale().getVisibleLogicalRange();
      if (!g || !r) return;
      touched.current = Date.now();
      const b = boundsRef.current;
      const lo = (b.t0 - g.start) / g.step;
      const hi = (b.t1 - g.start) / g.step - 1;
      const w0 = r.to - r.from;
      const w = Math.min(hi - lo, Math.max(MIN_SPAN / g.step, w0 * factor));
      const pw = c.timeScale().width() || 1;
      const anchor = r.from + (Math.max(0, Math.min(pw, px)) / pw) * w0;
      let from = anchor - (anchor - r.from) * (w / w0) + shift;
      from = Math.max(lo, Math.min(from, hi - w));
      c.timeScale().setVisibleLogicalRange({ from, to: from + w });
    };
    const plotX = (clientX: number) => clientX - el.getBoundingClientRect().left;
    /** A sideways swipe the window has no room for goes to the cards the chart
     *  stands in (swipe-cards.tsx). */
    const passes = (by: number) => {
      const g = gridRef.current;
      const r = c.timeScale().getVisibleLogicalRange();
      if (!g || !r || !el.closest("[data-swipe-cards]")) return false;
      const b = boundsRef.current;
      return by < 0 ? r.from <= (b.t0 - g.start) / g.step + 0.5 : r.to >= (b.t1 - g.start) / g.step - 1.5;
    };
    let gesture: { axis: "page" | "zoom" | "pan"; at: number } | null = null;
    const onWheel = (e: WheelEvent) => {
      const now = e.timeStamp;
      const fresh = !gesture || now - gesture.at > GESTURE_MS;
      const axis =
        e.ctrlKey || e.metaKey
          ? "zoom"
          : fresh
            ? Math.abs(e.deltaX) > Math.abs(e.deltaY)
              ? passes(e.deltaX)
                ? "page"
                : "pan"
              : "page"
            : gesture!.axis === "zoom"
              ? "page"
              : gesture!.axis;
      gesture = { axis, at: now };
      if (axis === "page") return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 120 : 1;
      const r = c.timeScale().getVisibleLogicalRange();
      const pw = c.timeScale().width() || 1;
      if (axis === "zoom") {
        const notches = Math.max(-1, Math.min(1, (e.deltaY * unit) / 100));
        nudge((1 + ZOOM_PER_NOTCH) ** notches, plotX(e.clientX), 0);
      } else if (r) nudge(1, 0, ((e.deltaX * unit) / pw) * (r.to - r.from));
    };
    // Safari's trackpad pinch: gesture events, each with the scale since its start.
    let pinch = 1;
    const onGesture = (e: Event) => {
      const g = e as Event & { scale: number; clientX: number };
      e.preventDefault();
      if (e.type === "gesturestart") pinch = 1;
      else if (g.scale > 0) {
        nudge(pinch / g.scale, plotX(g.clientX), 0);
        pinch = g.scale;
      }
    };
    input.current = { wheel: onWheel, gesture: onGesture };
    el.addEventListener("wheel", onWheel, { passive: false });
    for (const e of ["gesturestart", "gesturechange"]) el.addEventListener(e, onGesture, { passive: false });
    // The hover crosshair is the mouse's: a touch hides it, a mouse brings it back.
    // Applied on a change only: each applyOptions redraws the chart and
    // re-sends the crosshair.
    let crossMode: number = lib.CrosshairMode.Normal;
    const onPointer = (e: PointerEvent) => {
      const mode = e.pointerType === "mouse" ? lib.CrosshairMode.Normal : lib.CrosshairMode.Hidden;
      // The pointer is here: the horizontal line a linked hover hid comes back.
      if (mode === crossMode && !linkHover.current) return;
      crossMode = mode;
      linkHover.current = false;
      c.applyOptions({ crosshair: { mode, horzLine: { visible: true, labelVisible: true } } });
    };
    for (const e of ["touchstart", "touchmove"]) el.addEventListener(e, touch, { passive: true });
    el.addEventListener("pointerdown", onPointer);
    el.addEventListener("pointermove", onPointer);
    chart.current = c;
    regrid.current = true;
    setGrid(gridFor(view.current, boundsRef.current, plotW(), MIN_STEP));
    setApplyN((n) => n + 1);
    setReady((n) => n + 1);
    return () => {
      if (timer) clearTimeout(timer);
      for (const e of ["touchstart", "touchmove"]) el.removeEventListener(e, touch);
      el.removeEventListener("wheel", onWheel);
      for (const e of ["gesturestart", "gesturechange"]) el.removeEventListener(e, onGesture);
      el.removeEventListener("pointerdown", onPointer);
      el.removeEventListener("pointermove", onPointer);
      c.unsubscribeCrosshairMove(onHover);
      input.current = null;
      onLinkRef.current?.(null);
      chart.current = null;
      series.current = {};
      marks.current = null;
      bandFill.current = null;
      c.remove();
      onAxisRef.current(null);
    };
    // The series follow the panes and sides; their data follows the lines.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib, hasPrice, hasDebt, value, priced?.unitLabel]);

  // The panes' heights and the price pane's room for the tip, as stretch
  // factors, so a resize of the box keeps them.
  const paneKey = paneHs.join(",");
  useEffect(() => {
    const c = chart.current;
    if (!c) return;
    const panes = c.panes();
    paneHs.forEach((h, i) => panes[i]?.setStretchFactor(h));
    if (hasPrice)
      c.priceScale("right", pricePane).applyOptions({
        entireTextOnly: true,
        scaleMargins: { top: 0.08, bottom: 0.06 },
      });
    sendAxis();
    // `paneKey` stands for the heights.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, hasPrice, paneKey, pricePane, sendAxis]);

  // The price scale, as wide as its widest label.
  const labelTexts = scaleLabels?.texts.join("\n");
  useEffect(() => {
    const c = chart.current;
    const ctx = labelTexts ? document.createElement("canvas").getContext("2d") : null;
    if (!c || !ctx || !colors) return;
    ctx.font = `600 11px ${colors.font}`;
    // Tabular figures: each as wide as a nought.
    const wide = Math.max(...labelTexts!.split("\n").map((t) => ctx.measureText(t.replace(/\d/g, "0")).width));
    c.applyOptions({ rightPriceScale: { minimumWidth: Math.ceil(wide) + LABEL_PAD } });
    sendAxis();
  }, [labelTexts, colors, ready, sendAxis]);
  useEffect(() => {
    series.current.level?.applyOptions({ visible: levelOn });
  }, [levelOn, ready]);

  // Colours for the theme.
  useEffect(() => {
    const c = chart.current;
    if (!c || !colors) return;
    markState.current.colors = colors;
    bandState.current.colors = colors;
    bandFill.current?.update();
    c.applyOptions({
      layout: {
        textColor: colors.text,
        fontFamily: colors.font,
        panes: { separatorColor: "transparent", separatorHoverColor: "transparent" },
      },
      grid: { horzLines: { color: colors.grid } },
      crosshair: {
        vertLine: { color: colors.cross, labelBackgroundColor: colors.text },
        horzLine: { color: colors.cross, labelBackgroundColor: colors.text },
      },
    });
    const s = series.current;
    for (const k of sides) {
      const hue = colors[k];
      const fill = k === "collateral" ? colors.collateralFill : colors.debtFill;
      s[`area-${k}`]?.applyOptions({ topColor: fill, bottomColor: fill, lineColor: "transparent" });
      s[`solid-${k}`]?.applyOptions({ color: hue });
      s[`dotted-${k}`]?.applyOptions({ color: hue });
      s[`lone-${k}`]?.applyOptions({ color: hue });
    }
    if (priced) {
      const hue = colors[priced.side];
      for (const n of ["price", "priceDotted", "priceStep", "priceDots"]) s[n]?.applyOptions({ color: hue });
      s.level?.applyOptions({ color: colors.liq });
      s.warn?.applyOptions({ color: colors.warn });
    }
    marks.current?.value.forEach((m) => m.update());
    marks.current?.price?.update();
    marks.current?.spacer?.update();
    // `sides` follows hasDebt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colors, ready, priced?.side, hasDebt]);

  // The data, on every new grid or line; then the window.
  useEffect(() => {
    const c = chart.current;
    if (!c || !grid) return;
    const times = Array.from({ length: grid.count }, (_, i) => cellTime(grid, i) as UTCTimestamp);
    // The library joins a series' points across its whitespace; a point's
    // colour is the segment's out of it, so a point whose next cell has no
    // value draws its segment transparent, and a null cell is a break.
    const OFF = "transparent";
    const rows = (vals: (number | null)[], area: boolean): (LineData | AreaData | WhitespaceData)[] =>
      vals.map((v, i) => {
        if (v == null) return { time: times[i] };
        if (vals[i + 1] != null || i === vals.length - 1) return { time: times[i], value: v };
        return area
          ? { time: times[i], value: v, topColor: OFF, bottomColor: OFF, lineColor: OFF }
          : { time: times[i], value: v, color: OFF };
      });
    const out: Record<string, (number | null)[]> = {};
    out.edge = new Array(grid.count).fill(0);
    const marked = (list: [number, number][]) => {
      const vals: (number | null)[] = new Array(grid.count).fill(null);
      for (const [ts, v] of list) {
        const i = Math.round(logicalOf(grid, ts));
        if (i >= 0 && i < grid.count) vals[i] = v;
      }
      return vals;
    };
    for (const k of sides) {
      const l = valueLines[k];
      out[`area-${k}`] = sampleJoined(grid, l.v);
      out[`solid-${k}`] = sampleJoined(grid, l.v, (j) => l.kind[j] === "solid");
      out[`dotted-${k}`] = sampleJoined(grid, l.v, (j) => l.kind[j] === "dotted", true);
      out[`lone-${k}`] = marked(loneDays(model, scale.points, k).map(([d, v]) => [closeTs(d), v]));
    }
    if (priceLines && series.current.price) {
      const l = priceLines.line;
      out.price = sampleJoined(grid, l.v, (j) => l.kind[j] === "solid");
      out.priceDotted = sampleJoined(grid, l.v, (j) => l.kind[j] === "dotted", true);
      out.priceStep = sampleRuns(grid, priceLines.step);
      out.level = sampleRuns(grid, priceLines.level);
      out.warn = sampleRuns(grid, priceLines.warn);
      out.bandBase = sampleRuns(grid, priceLines.bandTop);
      out.priceDots = marked(priceLines.dots);
      // A flat, unseen line, so the pane has a scale to stand on.
      out.spacer = new Array(grid.count).fill(0);
    }
    for (const [name, vals] of Object.entries(out))
      series.current[name]?.setData(
        name.startsWith("lone-")
          ? vals.map((v, i) => (v == null ? { time: times[i] } : { time: times[i], value: v }))
          : rows(vals, name.startsWith("area-")),
      );
    sampled.current = out;
    if (priceScale && out.price && out.priceDotted) {
      const { solid, dotted } = priceScale.pieces;
      const ends = (list: [number, number][][]) => new Set(list.flatMap((p) => [p[0][0], p[p.length - 1][0]]));
      const a = ends(solid);
      const touch = [...ends(dotted)].filter((d) => a.has(d));
      const met = touch.filter((d) => {
        const i = Math.round(logicalOf(grid, closeTs(d)));
        return [i - 1, i, i + 1].some((j) => out.price[j] != null && out.priceDotted[j] != null);
      }).length;
      setMeets((m) => (m.days === touch.length && m.met === met ? m : { days: touch.length, met }));
    }
    const end = grid.start + grid.count * grid.step;
    const v = view.current;
    c.applyOptions({
      timeScale: {
        // Hours on the axis only for a window under three days: a finer grid
        // over a longer window labelled a day's midnight "12:00".
        timeVisible: v.to - v.from < 3 * DAY_S,
        secondsVisible: false,
        fixLeftEdge: grid.start <= bounds.t0,
        fixRightEdge: end >= bounds.t1,
      },
    });
    c.timeScale().setVisibleLogicalRange({
      from: (v.from - grid.start) / grid.step,
      to: (v.to - grid.start) / grid.step - 1,
    });
    regrid.current = false;
    markState.current.grid = grid;
    bandState.current.grid = grid;
    bandState.current.runs = priceLines?.band ?? [];
    bandFill.current?.update();
    marks.current?.value.forEach((m) => m.update());
    marks.current?.price?.update();
    marks.current?.spacer?.update();
    sendAxis();
    onLinkRef.current?.({
      chart: c,
      grid,
      hover: (time) => {
        const anchor = Object.values(series.current)[0];
        if (time == null || !anchor) return c.clearCrosshairPosition();
        if (!linkHover.current) {
          linkHover.current = true;
          c.applyOptions({ crosshair: { horzLine: { visible: false, labelVisible: false } } });
        }
        c.setCrosshairPosition(0, time as UTCTimestamp, anchor);
      },
      wheel: (e) => input.current?.wheel(e),
      gesture: (e) => input.current?.gesture(e),
    });
    // `sides` follows the lines.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid, applyN, ready, model, valueLines, priceLines, priceScale, bounds, sendAxis]);

  // The scrubber: the cursor's close, the dim after it, its dots, the window.
  useEffect(() => {
    markState.current.shadeTs = windowFrom != null && windowFrom > startDay ? windowFrom * DAY_S : null;
    drawMark(cursorDay, dim, at);
    // `sides` follows hasDebt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    cursorDay,
    today,
    dim,
    windowFrom,
    startDay,
    at.collateral,
    at.debt,
    at.price,
    at.level,
    at.warn,
    at.line?.collateral,
    at.line?.debt,
    colors,
    ready,
    priced,
    levelOn,
  ]);

  // Shown again after being hidden: the axis is re-measured.
  useEffect(() => {
    sendAxis();
  }, [shown, sendAxis]);

  // The cursor's x for the HTML laid over the chart (the tip, the stem over
  // the time axis), re-read on every axis change.
  const c = chart.current;
  const g = grid;
  const cx = c && g ? xOf(c, g, closeTs(Math.min(cursorDay, today))) : null;
  const pw = c?.timeScale().width() ?? 0;
  // The library keeps each date's text, so it is asked for them again wherever
  // the label or the dates have moved.
  const dayX = axisDay && cx != null && pw > 0 ? axisDayX(cx, pw) : null;
  const underDay = useRef<(t: number) => boolean>(() => false);
  underDay.current = (t) => {
    const x = dayX != null && c && g ? xOf(c, g, t) : null;
    if (x == null) return false;
    // The library draws the first and last dates whole, inside the plot.
    const drawn = Math.max(AXIS_DATE_HALF, Math.min(pw - AXIS_DATE_HALF, x));
    return Math.abs(drawn - dayX!) < AXIS_DAY_HALF + AXIS_DATE_HALF + AXIS_DATE_ROOM;
  };
  const daySeen = useRef(false);
  useEffect(() => {
    if (dayX == null && !daySeen.current) return;
    daySeen.current = dayX != null;
    chart.current?.applyOptions({ localization: {} });
  }, [dayX, axisN]);
  // The tip's pane: under the value panes and their separators.
  const paneTop = sideTop(nV);
  void axisN;

  // The data hooks the verifiers read (a canvas leaves nothing in the DOM).
  const valueSig = useMemo(
    () => sides.map((k) => valueLines[k].v.map(([t, v]) => `${t}:${v ?? ""}`).join(",")).join("|"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [valueLines],
  );
  const levelHooks = priceScale ? levelRuns(priceScale.level.map((p) => [p[0], p[1]] as [number, number])) : [];
  const warnHooks = priceScale ? levelRuns(priceScale.warn.map((p) => [p[0], p[1]] as [number, number])) : [];
  const bandHooks = priceLines?.band ?? [];
  const shaded = windowFrom != null && windowFrom > startDay;

  return (
    <div
      ref={wrap}
      className="relative"
      data-flow-chart-engine="lw"
      data-flow-chart-panes={[...(split ? sides : nV ? ["value"] : []), ...(hasPrice ? ["price"] : [])].join(",")}
      data-flow-lw-step={grid?.step ?? ""}
      data-flow-lw-from={Math.round(view.current.from)}
      data-flow-lw-to={Math.round(view.current.to)}
      data-flow-lw-plot-w={pw || ""}
      data-flow-lw-cursor-x={cx == null ? "" : cx.toFixed(1)}
      data-flow-lw-cursor-day={Math.min(cursorDay, today)}
    >
      <div ref={box} className="relative isolate w-full" style={{ height: boxH }} data-flow-lw-box="">
        {!lib && <p className="flex h-full items-center justify-center text-xs text-rb-500">Drawing the chart…</p>}
      </div>
      {/* Each side's pane names its token, in the side's hue. */}
      {sideUnits &&
        sides.map((k, i) => (
          <span
            key={k}
            aria-hidden
            className={`pointer-events-none absolute left-1 text-[10px] font-semibold leading-none ${k === "collateral" ? "text-blue-600 dark:text-[var(--text-link)]" : "text-[var(--flow-debt-label,var(--color-green-700))] dark:text-[var(--flow-debt,var(--color-green-400))]"}`}
            style={{ top: sideTop(i) + 3 }}
            data-flow-line-side-top={k}
          >
            {sideUnits[k].symbol}
          </span>
        ))}
      {hasPrice && (
        <div className="pointer-events-none absolute left-0" style={{ top: paneTop, width: pw || "100%" }}>
          <div ref={tipRef} className="pointer-events-auto" data-flow-price-tip="">
            {tip}
          </div>
        </div>
      )}
      {scaleLabels &&
        pw > 0 &&
        valuePanes.map((ks, i) => (
          <div
            key={ks.join()}
            className="absolute right-0"
            style={{ top: sideTop(i), left: pw }}
            data-flow-scale-labels="value"
          >
            {ks.map((k) => (
              <div
                key={k}
                ref={(el) => {
                  valueLabels.current[k] = el;
                }}
                className="absolute inset-x-0 flex items-center bg-[var(--pane-ground,var(--background))]"
                style={{ height: LABEL_H, visibility: "hidden" }}
                data-flow-scale-label={k}
              >
                {scaleLabels.value[k]}
              </div>
            ))}
          </div>
        ))}
      {hasPrice && scaleLabels && pw > 0 && (
        <div className="absolute right-0" style={{ top: paneTop + spacerH + 1, left: pw }} data-flow-scale-labels="">
          {(
            [
              ["price", priceLabel, scaleLabels.price],
              ["level", levelLabel, levelOn ? scaleLabels.level : null],
            ] as const
          ).map(
            ([key, ref, label]) =>
              label && (
                <div
                  key={key}
                  ref={ref}
                  className="absolute left-0 flex items-center"
                  style={{ height: LABEL_H, visibility: "hidden" }}
                  data-flow-scale-label={key}
                >
                  {label}
                </div>
              ),
          )}
        </div>
      )}
      {/* The cursor line carried over the time axis to the stem under it. */}
      {stem && cx != null && cx >= 0 && cx <= pw && (
        <span
          aria-hidden
          className="pointer-events-none absolute w-px bg-foreground"
          style={{ left: cx - 0.5, top: boxH - axisH, height: axisH }}
          ref={stemRef}
          data-flow-axis-stem=""
        />
      )}
      {oldTip && (
        <span
          role="tooltip"
          data-prov-hidden=""
          data-flow-old-tip=""
          className="pointer-events-none absolute z-[var(--z-dropdown)] rounded-2xl border p-3 text-xs font-medium text-foreground shadow-lg"
          style={{
            left: Math.max(4, Math.min(pw - 286, oldTip.x - 141)),
            bottom: boxH - oldTip.y + 10,
            background: "var(--rb-tooltip-bg)",
            borderColor: "var(--rb-tooltip-border)",
          }}
        >
          <OldPriceTip lines={oldTip.lines} />
        </span>
      )}
      <div hidden data-flow-lw-hooks="">
        <span data-flow-value-line={valueSig} />
        {sides.map((k) => (valueLines[k].kind.includes("dotted") ? <span key={k} data-flow-old-line={k} /> : null))}
        {shaded && <span data-flow-window="" />}
        {dim && <span data-flow-after-cursor="" />}
        {priced && priceScale && (
          <span
            data-price-line={priced.key}
            data-price-grain={priced.grain}
            data-price-observed={priceScale.pieces.observed.join(",")}
            data-price-carried={priceScale.pieces.carried.join(",")}
            data-price-dotted={priceScale.pieces.dotted.flatMap((p) => p.map((v) => v[0])).join(",")}
            data-price-meets={`${meets.met}/${meets.days}`}
          />
        )}
        <span data-anatomy="F19.4">
          {levelHooks.map((run) => (
            <span
              key={run[0][0]}
              data-liq-level=""
              data-liq-days={run.map((p) => p[0]).join(",")}
              data-liq-values={run.map((p) => p[1]).join(",")}
            />
          ))}
        </span>
        <span data-anatomy="F19.10" ref={bandHook} data-flow-band-drawn="">
          {bandHooks.map((r) => (
            <span
              key={`b${r.from}`}
              data-band-run=""
              data-band-from={r.from / DAY_S}
              data-band-to={r.to / DAY_S - 1}
              data-band-hi={r.hi}
              data-band-lo={r.lo}
              data-band-est={r.est ? "" : undefined}
            />
          ))}
        </span>
        <span data-anatomy="F19.9">
          {warnHooks.map((run) => (
            <span
              key={`w${run[0][0]}`}
              data-warn-level=""
              data-warn-days={run.map((p) => p[0]).join(",")}
              data-warn-values={run.map((p) => p[1]).join(",")}
            />
          ))}
        </span>
      </div>
    </div>
  );
}
