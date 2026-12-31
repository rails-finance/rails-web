// A second chart on the Lifetime flows chart's time axis: the protocol
// activity chart, and Liquity V2's redemptions by rate.
//
// RULES.
// - The axis is the Lifetime flows chart's (`FlowsLwLink`): the same grid and
//   window. Nothing here scrolls or scales it; a wheel or a pinch here moves
//   that chart's window, which this one follows.
// - The hover crosshair runs on both charts at once, its horizontal line on the
//   one under the pointer. Both dates are the day under the pointer.
// - Both plots are one width: the wider value axis sets the other's.

import type { IChartApi, ISeriesApi, MouseEventParams, SeriesType, Time, UTCTimestamp } from "lightweight-charts";
import { lwTickLabel, type useLwLib } from "@/components/shared/lw-chart-kit";
import { leaveWhenLetGo } from "@/components/shared/chart-let-go";
import { hoverDate, moveTag, type FlowsLwLink, type HoverTag } from "@/components/shared/lifetime-flows-lw-axis";
import { cellTime, type Grid } from "@/lib/shared/asset-chart-grid";

type Lib = NonNullable<ReturnType<typeof useLwLib>>;
type Ref<T> = { current: T };

/** The options both charts are made with, less their panes and value axes. */
export const linkedChartOptions = (lib: Lib, grid: Ref<Grid | null>, tag: Ref<HoverTag>) => ({
  autoSize: true,
  crosshair: { mode: lib.CrosshairMode.Normal },
  grid: { vertLines: { visible: false }, horzLines: { visible: false } },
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
    timeFormatter: (t: Time) => hoverDate(grid.current, t as number, tag.current),
  },
  handleScroll: false,
  handleScale: false,
  kineticScroll: { mouse: false, touch: false },
});

/** A finger that lifts takes its copy off the other chart: the library sends no
 *  leave for one. Returns its undoing. */
function onLift(el: HTMLElement, clear: () => void): () => void {
  for (const e of ["touchend", "touchcancel"]) el.addEventListener(e, clear);
  return () => {
    for (const e of ["touchend", "touchcancel"]) el.removeEventListener(e, clear);
  };
}

/** The pointer over this chart, told to the other. `hover` is true while the
 *  other chart's hover draws the crosshair here. Returns its undoing. */
export function sendPointer(
  lib: Lib,
  c: IChartApi,
  el: HTMLElement,
  link: Ref<FlowsLwLink | null>,
  hover: Ref<boolean>,
  grid: Ref<Grid | null>,
  tag: Ref<HoverTag>,
): () => void {
  const onHover = (p: MouseEventParams<Time>) => {
    // The mouse has left. A redraw re-sends the place, so it has a point.
    if (!p.point) return link.current?.hover(null);
    if (!p.sourceEvent) return;
    const time = p.time == null ? null : (p.time as number);
    moveTag(c, grid.current, time, tag.current, p.point.x);
    link.current?.hover(time, p.point.x);
  };
  c.subscribeCrosshairMove(onHover);
  const onLeave = () => link.current?.hover(null);
  const onWheel = (e: WheelEvent) => link.current?.wheel(e);
  const onGesture = (e: Event) => link.current?.gesture(e);
  // Applied on a change only: each applyOptions redraws the chart.
  let crossMode: number = lib.CrosshairMode.Normal;
  const onPointer = (e: PointerEvent) => {
    const mode = e.pointerType === "mouse" ? lib.CrosshairMode.Normal : lib.CrosshairMode.Hidden;
    if (mode === crossMode && !hover.current) return;
    crossMode = mode;
    hover.current = false;
    c.applyOptions({ crosshair: { mode, horzLine: { visible: true, labelVisible: true } } });
  };
  el.addEventListener("pointerleave", onLeave);
  el.addEventListener("wheel", onWheel, { passive: false });
  for (const e of ["gesturestart", "gesturechange"]) el.addEventListener(e, onGesture, { passive: false });
  el.addEventListener("pointerdown", onPointer);
  el.addEventListener("pointermove", onPointer);
  const unwatch = leaveWhenLetGo(el);
  const unlift = onLift(el, onLeave);
  return () => {
    unwatch();
    unlift();
    c.unsubscribeCrosshairMove(onHover);
    el.removeEventListener("pointerleave", onLeave);
    el.removeEventListener("wheel", onWheel);
    for (const e of ["gesturestart", "gesturechange"]) el.removeEventListener(e, onGesture);
    el.removeEventListener("pointerdown", onPointer);
    el.removeEventListener("pointermove", onPointer);
  };
}

/** A series' flat line over every cell of the grid, which carries the axis. */
export const flatLine = (g: Grid, value: number) =>
  Array.from({ length: g.count }, (_, i) => ({ time: cellTime(g, i) as UTCTimestamp, value }));

/** This chart held on the other's window and hover. Returns its undoing. */
export function followLink(
  c: IChartApi,
  link: FlowsLwLink,
  hover: Ref<boolean>,
  tag: Ref<HoverTag>,
  {
    series,
    pane = 0,
    onWindow,
    onAligned,
  }: {
    /** The series the other chart's hover is drawn on. */
    series: ISeriesApi<SeriesType>;
    /** The pane whose value axis is held level. */
    pane?: number;
    /** After each move of the window. */
    onWindow?: () => void;
    /** Once the axes are level. */
    onAligned?: () => void;
  },
): () => void {
  let frame: number | null = null;
  const align = () => {
    if (frame != null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      const theirs = link.chart.priceScale("right").width();
      const ours = c.priceScale("right", pane).width();
      if (theirs > ours) c.applyOptions({ rightPriceScale: { minimumWidth: theirs } });
      else if (ours > theirs) link.chart.applyOptions({ rightPriceScale: { minimumWidth: ours } });
      onAligned?.();
    });
  };
  const sync = () => {
    const r = link.chart.timeScale().getVisibleLogicalRange();
    if (r) c.timeScale().setVisibleLogicalRange(r);
    onWindow?.();
    align();
  };
  const mirror = (p: MouseEventParams<Time>) => {
    if (!p.point) return c.clearCrosshairPosition();
    if (!p.sourceEvent) return;
    if (p.time == null) return c.clearCrosshairPosition();
    if (!hover.current) {
      hover.current = true;
      c.applyOptions({ crosshair: { horzLine: { visible: false, labelVisible: false } } });
    }
    c.setCrosshairPosition(0, p.time, series);
    moveTag(c, link.grid, p.time as number, tag.current, p.point.x);
  };
  const unlift = onLift(link.chart.chartElement(), () => c.clearCrosshairPosition());
  sync();
  link.chart.timeScale().subscribeVisibleLogicalRangeChange(sync);
  link.chart.timeScale().subscribeSizeChange(sync);
  link.chart.subscribeCrosshairMove(mirror);
  // The value axis lays out after the first draw: the widths are held level then too.
  c.timeScale().subscribeSizeChange(align);
  return () => {
    c.timeScale().unsubscribeSizeChange(align);
    if (frame != null) cancelAnimationFrame(frame);
    link.chart.timeScale().unsubscribeVisibleLogicalRangeChange(sync);
    link.chart.timeScale().unsubscribeSizeChange(sync);
    link.chart.unsubscribeCrosshairMove(mirror);
    unlift();
  };
}
