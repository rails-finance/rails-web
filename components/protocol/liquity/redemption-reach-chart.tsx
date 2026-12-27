"use client";

// The Trove page's Redemptions tab (ui-jobs 1233, a trial): how high up the
// branch's interest rates redemptions reached each day, against this Trove's
// rate at the time (lib/liquity-v2/redemption-reach.ts).
//
// RULES.
// - It stands where the protocol activity chart does and is tied to the
//   Lifetime flows chart the same way (components/shared/
//   protocol-activity-chart.tsx): that chart's grid, window and hover.
// - The tie is one way. An event chosen on the timeline moves this chart to its
//   day; a press or a drag here moves this chart's line and readout alone, and
//   the readout's "This Trove redeemed" is the way back to the timeline.
// - Two panes on one time axis: BOLD's daily price with a line at $1, and the
//   day's bars with two rates over them. The rates own the right-hand axis
//   and the bars' round amounts the left.
// - A bar's height grows with the square root of the day's BOLD.
// - The bars are neutral. Orange is the redemptions' colour, on the highest
//   rate they reached and on the foot of a day that redeemed this Trove. The
//   Trove's rate is the foreground's.
// - A day with no redemption has no bar and no highest rate; the line joins
//   two days only where they are neighbours.
// - The readout under the plot is its key too, and holds its height.

import { ArrowLeft } from "lucide-react";
import { reachProv } from "./redemption-reach-prov";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type {
  IChartApi,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  MouseEventParams,
  SeriesAttachedParameter,
  SeriesType,
  Time,
  UTCTimestamp,
} from "lightweight-charts";
import { lwTickLabel, useLwColors, useLwLib, type LwColors } from "@/components/shared/lw-chart-kit";
import { ScrubberMark, closeTs, xOf, type MarkState } from "@/components/shared/lifetime-flows-lw";
import type { ProtocolActivityChartProps } from "@/components/shared/protocol-activity-chart";
import { RowHelp } from "@/components/shared/row-help";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { DAY_S, cellTime, type Grid } from "@/lib/shared/asset-chart-grid";
import { priceAxisLabels } from "@/lib/shared/flows-price";
import { paceAt, sqrtTicks, type PaceDay } from "@/lib/shared/flows-pace";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";
import { useEventPane } from "@/components/shared/event-pane";
import {
  REACH_WORDS,
  ownRateOn,
  priceOn,
  ratePct,
  reachAt,
  type RedemptionReach,
} from "@/lib/liquity-v2/redemption-reach";

const PRICE_H = 46;
const MAIN_H = 210;
const COLORS = {
  bar: ["var(--rb-500)", 0.42],
  reach: ["var(--caution)"],
  fg: ["var(--foreground)"],
  bg: ["var(--background)"],
  ground: ["var(--pane-ground)"],
  after: ["var(--surface-raised)", 0.7],
  shade: ["var(--rb-500)", 0.12],
  text: ["var(--rb-500)"],
  grid: ["var(--rb-chart-grid)", 0.7],
  cross: ["var(--rb-500)", 0.35],
} as const;
type Colors = LwColors<keyof typeof COLORS>;
type Draw = Parameters<NonNullable<ReturnType<IPrimitivePaneView["renderer"]>>["draw"]>[0];
type Ctx = CanvasRenderingContext2D;

interface State {
  grid: Grid | null;
  days: PaceDay[];
  reach: RedemptionReach | null;
  colors: Colors | null;
}

/** A layer on an unseen flat line: its scale from `range`, its marks from `paint`. */
class Layer implements ISeriesPrimitive<Time> {
  private req: (() => void) | null = null;
  chart: IChartApi | null = null;
  series: ISeriesApi<SeriesType> | null = null;
  private readonly views: IPrimitivePaneView[];
  constructor(
    private readonly st: State,
    private readonly range: (from: number, to: number) => { minValue: number; maxValue: number } | null,
    private readonly paint: (c: Ctx, size: { width: number; height: number }, l: Layer, colors: Colors) => void,
  ) {
    this.views = [{ zOrder: () => "normal", renderer: () => ({ draw: (t: Draw) => this.draw(t) }) }];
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
  /** A logical range's first and last UTC days. */
  span(a: number, b: number): [number, number] | null {
    const g = this.st.grid;
    return g && [Math.floor(cellTime(g, a) / DAY_S), Math.floor((cellTime(g, b + 1) - 1) / DAY_S)];
  }
  autoscaleInfo(a: Logical, b: Logical) {
    const s = this.span(a, b);
    const priceRange = s && this.range(...s);
    return priceRange ? { priceRange } : null;
  }
  x(ts: number): number | null {
    return this.chart && this.st.grid ? xOf(this.chart, this.st.grid, ts) : null;
  }
  y(v: number): number | null {
    return this.series?.priceToCoordinate(v) ?? null;
  }
  private draw(t: Draw) {
    const { colors } = this.st;
    if (!colors || !this.series) return;
    t.useMediaCoordinateSpace(({ context, mediaSize }) => this.paint(context, mediaSize, this, colors));
  }
}

const maxOf = (vs: Iterable<number | null | undefined>) => {
  let m = 0;
  for (const v of vs) if (v != null && v > m) m = v;
  return m;
};

function layers(st: State) {
  const inWindow = <T,>(m: ReadonlyMap<number, T>, a: number, b: number) =>
    [...m].filter(([d]) => d >= a && d <= b).map(([, v]) => v);
  const barsMax = (a: number, b: number) => maxOf(st.days.filter((d) => d.day >= a && d.day <= b).map((d) => d.amount));

  const bars = new Layer(
    st,
    (a, b) => ({ minValue: 0, maxValue: Math.sqrt(barsMax(a, b)) || 1 }),
    (c, { width, height }, l, colors) => {
      const base = l.y(0) ?? height;
      const r = l.chart?.timeScale().getVisibleLogicalRange();
      const s = r && l.span(r.from, r.to);
      const ticks = s ? sqrtTicks(barsMax(...s)) : [];
      c.fillStyle = colors.grid;
      for (const v of ticks) {
        const y = l.y(Math.sqrt(v));
        if (y != null) c.fillRect(0, Math.round(y), width, 1);
      }
      for (const d of st.days) {
        const x0 = l.x(d.day * DAY_S);
        const x1 = l.x(closeTs(d.day));
        const y = l.y(Math.sqrt(d.amount));
        if (!(d.amount > 0) || x0 == null || x1 == null || y == null || x1 <= 0 || x0 >= width) continue;
        const gap = x1 - x0 > 3 ? 1 : 0;
        const w = Math.max(1, x1 - x0 - gap);
        c.fillStyle = colors.bar;
        c.fillRect(x0 + gap / 2, y, w, Math.max(1, base - y));
        if (st.reach?.taken.has(d.day)) {
          c.fillStyle = colors.reach;
          c.fillRect(x0 + gap / 2, base - 5, Math.max(1.5, w), 5);
        }
      }
    },
  );

  const rates = new Layer(
    st,
    (a, b) => {
      const r = st.reach;
      if (!r) return null;
      const own = r.own.filter(([ts], i) => ts <= closeTs(b) && (r.own[i + 1]?.[0] ?? Infinity) >= a * DAY_S);
      const m = maxOf([...inWindow(r.days, a, b).map((d) => d.rate), ...own.map(([, v]) => v)]);
      return { minValue: 0, maxValue: (m || 1) * 1.04 };
    },
    (c, { width }, l, colors) => {
      const r = st.reach;
      if (!r) return;
      // The highest rate: the day's width at its rate, joined to a neighbour alone.
      // Wider than the Trove's own, so it shows where the two meet.
      c.strokeStyle = colors.reach;
      c.lineWidth = 3.5;
      c.lineJoin = "round";
      c.beginPath();
      let last: number | null = null;
      for (const [day, d] of [...r.days].sort((a, b) => a[0] - b[0])) {
        if (d.rate == null) continue;
        const x0 = l.x(day * DAY_S);
        const x1 = l.x(closeTs(day));
        const y = l.y(d.rate);
        if (x0 == null || x1 == null || y == null) continue;
        if (last === day - 1) c.lineTo(x0, y);
        else c.moveTo(x0, y);
        c.lineTo(Math.max(x1, x0 + 1.5), y);
        last = day;
      }
      c.stroke();
      // The Trove's rate, from each moment it changed.
      c.strokeStyle = colors.fg;
      c.lineWidth = 1.5;
      c.beginPath();
      let on = false;
      r.own.forEach(([ts, v], i) => {
        const x0 = l.x(ts);
        const next = r.own[i + 1]?.[0] ?? null;
        const x1 = next == null ? width : l.x(next);
        const y = v == null ? null : l.y(v);
        if (x0 == null || x1 == null || y == null) return void (on = false);
        if (on) c.lineTo(x0, y);
        else c.moveTo(x0, y);
        c.lineTo(x1, y);
        on = true;
      });
      c.stroke();
    },
  );

  const price = new Layer(
    st,
    (a, b) => {
      const vs = (st.reach?.price ?? []).filter(([d]) => d >= a && d <= b).map(([, v]) => v);
      return { minValue: Math.min(1, ...vs), maxValue: Math.max(1, ...vs) };
    },
    (c, { width }, l, colors) => {
      const one = l.y(1);
      if (one != null) {
        c.strokeStyle = colors.text;
        c.lineWidth = 1;
        c.setLineDash([3, 3]);
        c.beginPath();
        c.moveTo(0, Math.round(one) + 0.5);
        c.lineTo(width, Math.round(one) + 0.5);
        c.stroke();
        c.setLineDash([]);
      }
      c.strokeStyle = colors.text;
      c.lineWidth = 1.25;
      c.beginPath();
      let last: number | null = null;
      for (const [day, v] of st.reach?.price ?? []) {
        const x = l.x(closeTs(day));
        const y = l.y(v);
        if (x == null || y == null) continue;
        if (last === day - 1) c.lineTo(x, y);
        else c.moveTo(x, y);
        last = day;
      }
      c.stroke();
    },
  );
  /** The bars' round amounts, on the left-hand axis. */
  const amounts = () => {
    const r = bars.chart?.timeScale().getVisibleLogicalRange();
    const s = r && bars.span(r.from, r.to);
    return (s ? sqrtTicks(barsMax(...s)) : []).map((v) => ({
      coordinate: () => bars.y(Math.sqrt(v)) ?? -100,
      text: () => priceAxisLabels([v])[0].replace("$", ""),
      textColor: () => st.colors?.text ?? "",
      backColor: () => "transparent",
      tickVisible: () => false,
    }));
  };
  return { bars, rates, price, amounts };
}

/** The left-hand axis's room. */
const AMOUNTS_W = 38;

/** A date on the time axis, or nothing where the plot's edge would cut it. */
function wholeLabel(c: IChartApi, t: Time, type: number): string {
  const word = lwTickLabel(t, type);
  const x = c.timeScale().timeToCoordinate(t);
  const half = word.length * 3 + 2;
  return x != null && (x < half || x > c.timeScale().width() - half) ? "" : word;
}

const dayStamp = (day: number) => `${shortDate(day * DAY_S)} ${shortDateYear(day * DAY_S)}`;

export function RedemptionReachChart({
  activity,
  link,
  startDay,
  today,
  cursorDay,
  dim,
  isLive,
  apart,
  onEvent,
  frame,
}: Omit<ProtocolActivityChartProps, "frame" | "alone"> & {
  /** The reader moved this chart off the selected event's day. */
  apart: boolean;
  /** Chooses an event on the timeline, by its id. */
  onEvent: (id: string) => void;
  /** Wraps the plot in its slider; `dayAt` is the UTC day under a px of it. */
  frame: (plot: ReactNode, dayAt: (px: number) => number | null) => ReactNode;
}) {
  const reach = activity.reach!;
  const title = `${activity.scope} · redemptions by rate`;
  const wrap = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const colors = useLwColors(wrap, COLORS);
  const lib = useLwLib(link != null);
  const chart = useRef<IChartApi | null>(null);
  const flat = useRef<{ s: ISeriesApi<SeriesType>; v: number }[]>([]);
  const st = useRef<State>({ grid: null, days: [], reach: null, colors: null });
  const markState = useRef<MarkState>({ grid: null, ts: null, dim: false, shadeTs: null, colors: null });
  const parts = useRef<{ update: () => void }[]>([]);
  const redraw = () => parts.current.forEach((p) => p.update());
  const gridRef = useRef<Grid | null>(null);
  const linkHover = useRef(false);
  const linkRef = useRef(link);
  linkRef.current = link;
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
        panes: { enableResize: false, separatorColor: "transparent", separatorHoverColor: "transparent" },
      },
      crosshair: { mode: lib.CrosshairMode.Normal },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      rightPriceScale: { borderVisible: false },
      leftPriceScale: { visible: true, borderVisible: false, minimumWidth: AMOUNTS_W },
      timeScale: {
        borderVisible: false,
        rightOffset: 0,
        lockVisibleTimeRangeOnResize: true,
        minBarSpacing: 0.05,
        maxBarSpacing: 60,
        tickMarkFormatter: (t: Time, type: number) => lwTickLabel(t, type),
      },
      localization: {
        locale: "en-GB",
        timeFormatter: (t: Time) => {
          const g = gridRef.current;
          const ts = !g || g.step >= DAY_S ? (t as number) + (g?.step ?? DAY_S) - 1 : (t as number);
          return `${shortDate(ts)} ${shortDateYear(ts)}`;
        },
      },
      handleScroll: false,
      handleScale: false,
      kineticScroll: { mouse: false, touch: false },
    });
    const unseen = {
      priceLineVisible: false,
      lastValueVisible: false,
      lineVisible: false,
      color: "transparent",
      crosshairMarkerVisible: false,
    };
    const custom = (formatter: (v: number) => string, ticks?: (vs: number[]) => string[]) => ({
      type: "custom" as const,
      formatter,
      ...(ticks ? { tickmarksFormatter: ticks } : {}),
      minMove: 0.0001,
    });
    const dollars = (v: number) => (v === 1 ? "$1" : `$${v.toFixed(3)}`);
    const p = c.addSeries(lib.LineSeries, { ...unseen, priceFormat: custom(dollars, (vs) => vs.map(() => "")) }, 0);
    p.createPriceLine({
      price: 1,
      color: "transparent",
      lineVisible: false,
      axisLabelVisible: true,
      axisLabelColor: "",
      axisLabelTextColor: "",
      title: "",
    });
    const b = c.addSeries(
      lib.LineSeries,
      {
        ...unseen,
        priceScaleId: "left",
        priceFormat: custom(
          () => "",
          (vs) => vs.map(() => ""),
        ),
      },
      1,
    );
    const r = c.addSeries(lib.LineSeries, { ...unseen, priceFormat: custom((v) => `${+v.toFixed(2)}%`) }, 1);
    c.priceScale("right", 0).applyOptions({ scaleMargins: { top: 0.12, bottom: 0.12 } });
    c.priceScale("right", 1).applyOptions({ scaleMargins: { top: 0.06, bottom: 0 } });
    c.priceScale("left", 1).applyOptions({ scaleMargins: { top: 0.45, bottom: 0 } });
    c.panes()[0].setStretchFactor(PRICE_H);
    c.panes()[1].setStretchFactor(MAIN_H);
    const L = layers(st.current);
    const m0 = new ScrubberMark(markState.current);
    const m1 = new ScrubberMark(markState.current);
    p.attachPrimitive(L.price);
    p.attachPrimitive(m0);
    b.attachPrimitive(L.bars);
    b.attachPrimitive({ priceAxisViews: L.amounts });
    r.attachPrimitive(L.rates);
    r.attachPrimitive(m1);
    const onHover = (e: MouseEventParams<Time>) => {
      if (e.sourceEvent) linkRef.current?.hover(e.time == null ? null : (e.time as number));
    };
    c.subscribeCrosshairMove(onHover);
    const onLeave = () => linkRef.current?.hover(null);
    const onWheel = (e: WheelEvent) => linkRef.current?.wheel(e);
    const onGesture = (e: Event) => linkRef.current?.gesture(e);
    let crossMode: number = lib.CrosshairMode.Normal;
    const onPointer = (e: PointerEvent) => {
      const mode = e.pointerType === "mouse" ? lib.CrosshairMode.Normal : lib.CrosshairMode.Hidden;
      if (mode === crossMode && !linkHover.current) return;
      crossMode = mode;
      linkHover.current = false;
      c.applyOptions({ crosshair: { mode, horzLine: { visible: true, labelVisible: true } } });
    };
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("wheel", onWheel, { passive: false });
    for (const e of ["gesturestart", "gesturechange"]) el.addEventListener(e, onGesture, { passive: false });
    el.addEventListener("pointerdown", onPointer);
    el.addEventListener("pointermove", onPointer);
    chart.current = c;
    flat.current = [
      { s: p, v: 1 },
      { s: b, v: 0 },
      { s: r, v: 0 },
    ];
    parts.current = [L.price, L.bars, L.rates, m0, m1];
    setReady((n) => n + 1);
    return () => {
      c.unsubscribeCrosshairMove(onHover);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("wheel", onWheel);
      for (const e of ["gesturestart", "gesturechange"]) el.removeEventListener(e, onGesture);
      el.removeEventListener("pointerdown", onPointer);
      el.removeEventListener("pointermove", onPointer);
      chart.current = null;
      flat.current = [];
      parts.current = [];
      c.remove();
    };
  }, [lib]);

  // The other chart's grid and window, then each of its moves and hovers.
  useEffect(() => {
    const c = chart.current;
    if (!c || !link) return;
    const g = link.grid;
    gridRef.current = g;
    for (const { s, v } of flat.current)
      s.setData(Array.from({ length: g.count }, (_, i) => ({ time: cellTime(g, i) as UTCTimestamp, value: v })));
    c.applyOptions({ timeScale: { timeVisible: g.step < DAY_S, secondsVisible: false } });
    markState.current.grid = g;
    st.current.grid = g;
    let raf: number | null = null;
    // Both plots one width: the wider value axis sets the other's.
    const align = () => {
      if (raf != null) return;
      raf = requestAnimationFrame(() => {
        raf = null;
        const mw = link.chart.priceScale("right").width();
        const sw = c.priceScale("right", 1).width();
        if (mw > sw) c.applyOptions({ rightPriceScale: { minimumWidth: mw } });
        else if (sw > mw) link.chart.applyOptions({ rightPriceScale: { minimumWidth: sw } });
      });
    };
    const sync = () => {
      const r = link.chart.timeScale().getVisibleLogicalRange();
      if (r) c.timeScale().setVisibleLogicalRange(r);
      // The library keeps a label it has written: a new function has them read again.
      c.applyOptions({ timeScale: { tickMarkFormatter: (t: Time, type: number) => wholeLabel(c, t, type) } });
      align();
    };
    const mirror = (p: MouseEventParams<Time>) => {
      if (!p.sourceEvent) return;
      if (p.time == null) return c.clearCrosshairPosition();
      if (!linkHover.current) {
        linkHover.current = true;
        c.applyOptions({ crosshair: { horzLine: { visible: false, labelVisible: false } } });
      }
      c.setCrosshairPosition(0, p.time, flat.current[2].s);
    };
    sync();
    redraw();
    link.chart.timeScale().subscribeVisibleLogicalRangeChange(sync);
    link.chart.timeScale().subscribeSizeChange(sync);
    link.chart.subscribeCrosshairMove(mirror);
    c.timeScale().subscribeSizeChange(align);
    return () => {
      c.timeScale().unsubscribeSizeChange(align);
      if (raf != null) cancelAnimationFrame(raf);
      link.chart.timeScale().unsubscribeVisibleLogicalRangeChange(sync);
      link.chart.timeScale().unsubscribeSizeChange(sync);
      link.chart.unsubscribeCrosshairMove(mirror);
    };
  }, [link, ready]);

  useEffect(() => {
    st.current.days = activity.days.filter((d) => d.day >= startDay && d.day <= today);
    st.current.reach = reach;
    redraw();
  }, [activity, reach, startDay, today, ready]);

  useEffect(() => {
    const c = chart.current;
    if (!c || !colors) return;
    markState.current.colors = colors;
    st.current.colors = colors;
    c.applyOptions({
      layout: { textColor: colors.text, fontFamily: colors.font },
      crosshair: {
        vertLine: { color: colors.cross, labelBackgroundColor: colors.text },
        horzLine: { color: colors.cross, labelBackgroundColor: colors.text },
      },
    });
    for (const l of flat.current[0]?.s.priceLines() ?? [])
      l.applyOptions({ axisLabelColor: colors.ground, axisLabelTextColor: colors.text });
    redraw();
  }, [colors, ready]);

  useEffect(() => {
    markState.current.ts = closeTs(Math.min(cursorDay, today));
    markState.current.dim = dim;
    redraw();
  }, [cursorDay, today, dim, apart, ready]);

  // Beside a pane the cursor runs with the list between renders (event-pane.tsx).
  const pane = useEventPane();
  useEffect(() => {
    if (!pane || apart) return;
    const run = () => {
      const d = pane.glide().day;
      markState.current.ts = closeTs(Math.min(d ?? today, today));
      markState.current.dim = d != null;
      redraw();
    };
    run();
    return pane.onGlide(run);
  });

  const dayAt = (px: number) => {
    const c = chart.current;
    const g = gridRef.current;
    const l = c?.timeScale().coordinateToLogical(px - c.priceScale("left", 1).width());
    return g && l != null ? Math.floor(cellTime(g, Math.max(0, l)) / DAY_S) : null;
  };
  return (
    <section ref={wrap} aria-label={title} data-redemption-reach="" data-anatomy="F19.11">
      <h3 className="flex min-h-8 items-center text-sm font-semibold text-rb-500">{title}</h3>
      {frame(
        <div
          ref={box}
          className="relative isolate w-full"
          style={{ height: PRICE_H + MAIN_H + 28 }}
          data-redemption-reach-box=""
        >
          {!lib && <p className="flex h-full items-center justify-center text-xs text-rb-500">Drawing the chart…</p>}
        </div>,
        dayAt,
      )}
      <Readout activity={activity} reach={reach} day={Math.min(cursorDay, today)} isLive={isLive} onEvent={onEvent} />
    </section>
  );
}

// ── The day under the scrubber ──────────────────────────────────────────────

function Readout({
  activity,
  reach,
  day,
  isLive,
  onEvent,
}: {
  onEvent: (id: string) => void;
  activity: ProtocolActivityChartProps["activity"];
  reach: RedemptionReach;
  day: number;
  isLive: boolean;
}) {
  const at = paceAt(activity, day);
  const high = reachAt(reach, day);
  const own = ownRateOn(reach, day);
  const mine = reach.taken.get(day);
  const price = priceOn(reach, day);
  const word = isLive ? `today, ${dayStamp(day)}` : dayStamp(day);
  const none = (why: string) => (
    <>
      — <Aside>{why}</Aside>
    </>
  );
  const branch = activity.scope.replace(/^Whole /, "").replace(/ branch$/, "");
  return (
    <dl
      className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm tabular-nums"
      aria-live="polite"
      data-reach-readout={day}
    >
      <dt className="col-span-2 font-semibold text-foreground">{isLive ? `Today, ${dayStamp(day)}` : dayStamp(day)}</dt>
      <Row swatch={<Swatch kind="bar" />} label={`${activity.unit} redeemed`}>
        {at == null ? (
          none("not read")
        ) : (
          <>
            <Prov info={activity.prov(at, word)} value={String(at.amount)}>
              {Math.round(at.amount).toLocaleString("en-US")} {activity.unit}
            </Prov>{" "}
            <Aside>
              {at.count === 0
                ? "no redemption"
                : `${at.count.toLocaleString("en-US")} ${at.count === 1 ? activity.noun[0] : activity.noun[1]}`}
            </Aside>
          </>
        )}
      </Row>
      <Row
        swatch={<Swatch kind="reach" />}
        label={
          <span>
            {REACH_WORDS.reached}
            <RowHelp name={REACH_WORDS.reached} tip={REACH_WORDS.reachedTip} />
          </span>
        }
      >
        {high.rate == null ? (
          none(REACH_WORDS.whyNone[high.why ?? "unread"])
        ) : (
          <>
            <Prov info={reachProv(branch, word)} value={String(high.rate)}>
              {ratePct(high.rate)}
            </Prov>
            {high.zombies > 0 && (
              <>
                {" "}
                <Aside>{REACH_WORDS.leftOut(high.zombies)}</Aside>
              </>
            )}
          </>
        )}
      </Row>
      <Row swatch={<Swatch kind="own" />} label="This Trove's rate">
        {own.rate == null ? (
          none("not open")
        ) : (
          <>
            <Prov info={OWN_RATE_PROV} value={String(own.rate)}>
              {ratePct(own.rate)}
            </Prov>
            {own.changed && (
              <>
                {" "}
                <Aside>set that day</Aside>
              </>
            )}
          </>
        )}
      </Row>
      <Row swatch={<Swatch kind="price" />} label={`${activity.unit}'s price`}>
        {price == null ? (
          none(isLive ? "the day isn't over" : "not read")
        ) : (
          <Prov info={PRICE_PROV} value={String(price)}>
            ${price.toFixed(3)}
          </Prov>
        )}
      </Row>
      <Row
        swatch={<Swatch kind="mine" />}
        label={
          mine ? (
            <button
              type="button"
              onClick={() => onEvent(mine.first)}
              className="focus-ring inline-flex cursor-pointer items-center gap-1 rounded-sm text-[var(--text-link)] hover:underline"
              title="Show the day's first on the timeline"
              data-reach-to-event={mine.first}
            >
              This Trove redeemed
              <ArrowLeft size={12} aria-hidden />
            </button>
          ) : (
            "This Trove redeemed"
          )
        }
      >
        {mine ? (
          <>
            <Prov info={TAKEN_PROV} value={String(mine.amount)}>
              {Math.round(mine.amount).toLocaleString("en-US")} {activity.unit}
            </Prov>{" "}
            <Aside>
              {at && at.amount > 0 && `${sharePct(mine.amount / at.amount)} of the branch's day, `}
              {mine.count === 1 ? "once" : `${mine.count} times`}
            </Aside>
          </>
        ) : (
          <span className="text-rb-500">{reach.taken.size ? "Not redeemed that day" : "Not redeemed so far"}</span>
        )}
      </Row>
    </dl>
  );
}

/** A share of a whole, "all" where nothing else was redeemed. */
const sharePct = (v: number) => (v > 0.9995 ? "all" : v < 0.001 ? "under 0.1%" : `${(v * 100).toFixed(1)}%`);

const Aside = ({ children }: { children: ReactNode }) => (
  <span className="text-xs font-normal text-rb-500">{children}</span>
);

function Row({ swatch, label, children }: { swatch: ReactNode; label: ReactNode; children: ReactNode }) {
  return (
    <>
      <dt className="flex items-center gap-2 whitespace-nowrap text-rb-500">
        {swatch}
        {label}
      </dt>
      <dd className="min-w-0 text-right font-medium text-foreground">{children}</dd>
    </>
  );
}

const SWATCH = {
  bar: "h-3 w-2 bg-rb-500/45",
  reach: "h-0.5 w-3 bg-[var(--caution)]",
  own: "h-0.5 w-3 bg-foreground",
  price: "h-px w-3 bg-rb-500",
  mine: "h-1.5 w-2 bg-[var(--caution)]",
};
const Swatch = ({ kind }: { kind: keyof typeof SWATCH }) => (
  <span aria-hidden className="flex w-3 shrink-0 justify-center">
    <span className={SWATCH[kind]} />
  </span>
);

const OWN_RATE_PROV: Provenance = {
  kind: "chain-derived",
  pclass: "indexed",
  summary:
    "This Trove's annual interest rate at the end of the day (UTC): its own, or its delegate's while it had one.",
  formula: "the rate after the Trove's last event by the day's end",
  contract: { name: "TroveManager" },
};
const TAKEN_PROV: Provenance = {
  kind: "chain-derived",
  pclass: "indexed",
  summary: "The debt redemptions cleared from this Trove on the day (UTC).",
  formula: "Σ −_debtChangeFromOperation over the Trove's redeemCollateral operations that day",
  contract: { name: "TroveManager" },
};
const PRICE_PROV: Provenance = {
  kind: "chain-derived",
  pclass: "indexed",
  summary: "BOLD's price in USDC at the end of the day (UTC): the Curve BOLD/USDC pool's last trade.",
  formula: "last_price(0) at the day's newest stored block",
  via: "rails-server · /api/liquity-v2/bold-prices/daily",
};
