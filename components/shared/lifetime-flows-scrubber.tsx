"use client";

// <LifetimeFlowsScrubber> — Lifetime flows as two horizontal bars on one USD
// axis, with a date scrubber under them (rails-ops
// reference/lifetime-flows-scrubber.md). The two headline figures share one
// row over the bars; the axis's labels sit once, under the last bar, and its
// gridlines run behind both. Solid is what is still there, each kind of exit
// its own hatch, named in the Key in the "How to read these charts" modal
// (`FlowsKeyContext`). Every figure is `stateAt(model, stop)` and
// `assetsAt(model, stop)` (lib/shared/flows-timeline.ts); this file only draws
// them. On a page that ties the panel to its timeline (flow-focus-context.tsx:
// the Aave and Liquity families) a click on a segment opens a short tip with
// its line, value and share; elsewhere (Sky Savings) a click opens its panel
// (lifetime-flows-tip.tsx): its assets, then its side's sum, one signed line
// per component in whole dollars, landing on what is held or owed.
//
// Where the position has a series (a family's route, or day rows the page
// holds), the panel is the bars with the collateral and debt line under them
// on one cursor (components/shared/lifetime-flows-combined.tsx); without one,
// the bars and their date slider.
//
// Accuracy: each segment is its own rounded block, 1px apart, laid out in
// pixels from the measured track; a non-zero segment is at least 2px, the
// width that takes comes off the largest segments, and the bar's total length
// stays exact on the axis (`layoutStrip`).

import { FlowsLevelReadsContext, FlowsLevelsAskContext } from "@/components/shared/flows-charts-shown";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { Pause, Play } from "lucide-react";
import { EventSteps } from "@/components/shared/event-steps";
import { RevealTip } from "@/components/shared/reveal-tip";
import { OldPriceLabel } from "@/components/shared/flow-old-price";
import { useFlowFocus } from "@/components/shared/flow-focus-context";
import { lineText, spokenSide } from "@/lib/shared/flows-sum";
import {
  fillStyle,
  FlowCursorContext,
  FlowPanelShell,
  FlowModelContext,
  FlowUnitContext,
  FlowSideUnitsContext,
  useFlowUnit,
  sumSwatch,
  useFlowHues,
  KEEP_PANEL,
  SegmentTipContext,
  SegmentTipBody,
  SegmentPanelBody,
  type PanelPart,
  FlowsAfterContext,
} from "@/components/shared/lifetime-flows-tip";
import { CTRL_GHOST, CTRL_OFF } from "@/lib/shared/ui-grammar";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";
import {
  assetsAt,
  flowModelOf,
  DAY_MS,
  dayStart,
  longDay,
  formatFlowUsd,
  nextEventDay,
  oldPriceAt,
  partialAt,
  prevEventDay,
  sideAxis,
  spokenUsd,
  stateAt,
  withUnseenDebt,
  unitOf,
  wordSide,
  type FlowAssetHeld,
  type FlowModel,
  type FlowSegment,
  type FlowSide,
  type FlowSideState,
  type FlowTimeline,
  windowModel,
  lineUnitWords,
  liveGap,
  shownValue,
} from "@/lib/shared/flows-timeline";
import { isBusy } from "@/lib/shared/flows-busy";
import { sideAfter } from "@/lib/shared/after-event";
import {
  AxisLabels,
  BusyFlows,
  FlowBarsHeadsContext,
  FlowBarsSlimContext,
  SLIM_BAR,
  DateRow,
  flowsTotals,
  Headline,
  TrackEnds,
  type FlowsTotalsData,
} from "@/components/shared/lifetime-flows-busy";
import { CombinedFlows, FLOW_TICK } from "@/components/shared/lifetime-flows-combined";
import {
  binInputFromTimeline,
  binSeries,
  lifetimeBinFor,
  seriesRouteBinFor,
  windowFromDay,
  WINDOW_ACTIVE_DAYS,
  type FlowBinSeries,
  type SeriesBin,
} from "@/lib/shared/flows-series";
import { fetchFlowBinSeries } from "@/lib/api/fetch-aave-v3-flow-series";
import { flowPriceSeries } from "@/lib/shared/flows-price";
import { flowsLife, type FlowsLife } from "@/lib/shared/flows-combined";
import { lastPointWords } from "@/lib/shared/flows-last-point";
import { useUnseenDebt } from "@/components/shared/unlisted-debt-context";
import { usePageFixture } from "@/components/shared/page-fixture";
import { useEventPane } from "@/components/shared/event-pane";

/** Days the slider advances per tick while playing, and the tick. */
const PLAY_DAYS = 7;
const PLAY_MS = 60;

/** Tick hues (FLOW_TICK): the bars' slider draws each day as a bar in its hue. */
const TICK = FLOW_TICK;

const pct = (v: number, max: number) => `${Math.max(0, (v / max) * 100)}%`;

/** "7 Feb '26": the timeline's day stamp (chain-truth-timeline). */
const dayStamp = (tsSec: number) => `${shortDate(tsSec)} ${shortDateYear(tsSec)}`;

/** A held line that names a token (the summed interest line names none). */
const isToken = (h: FlowAssetHeld) => h.amount != null;

/** The highlight key a segment answers to: its link group, else its own key. */
const hlKey = (s: FlowSegment) => (s.link ? `link:${s.link}` : s.key);

/** Set around the scrubber by the panel that holds it: told what the life
 *  draws under the one-day rule (`flowsLife`), so the panel stands aside
 *  where it draws nothing. */
export const FlowsLifeContext = createContext<((life: FlowsLife) => void) | null>(null);

/** The Key: each kind of exit the position has had over its life, and the
 *  dashed outline where it has other stops. The scrubber reports it; the panel
 *  draws it inside its Explanation, so the bars stand alone. */
export type FlowsKeyItems = {
  items: { side: FlowSide; s: FlowSegment }[];
  outline: string | null;
  /** The line's two sides, and the bars' window where it is shaded. */
  lines?: { label: string; side: FlowSide }[];
  shade?: string | null;
  /** The Explanation's Chart bullets: what the bars and the line cover. */
  chart?: string[];
  /** How the line values a point, the first of the Explanation's Chart
   *  bullets: "The line is in USD, each day valued at that day's closing
   *  price." */
  basis?: string;
  /** What the price view's line is, the bullet after `basis`, where the
   *  panel has a price series (ui-jobs 328). */
  priceBasis?: string;
  /** The Explanation's Totals: what came in over the bars' stops. */
  totals?: FlowsTotalsData;
};
export const FlowsKeyContext = createContext<((key: FlowsKeyItems | null) => void) | null>(null);

/** Gap between neighbouring segments, the least width a non-zero segment
 *  draws at, and the largest corner radius, all in px. */
const SEG_GAP = 1;
const SEG_MIN = 2;
const SEG_RADIUS = 3;
/** A segment's tip's width, in px. */
const TIP_W = 260;

type SegBox = { left: number; width: number };

/** Lays a strip's segments out in pixels on a track `trackPx` wide whose axis
 *  runs to `max`. The bar ends where its total sits on the axis; the gaps come
 *  out of that length; a segment the split leaves under SEG_MIN is raised to
 *  it, and what that adds is shaved off the largest segments (down to a common
 *  ceiling). A bar too short to hold every segment at SEG_MIN runs that much
 *  longer. Edges snap to device pixels. */
export function layoutStrip(widths: number[], max: number, trackPx: number, dpr = 1): SegBox[] {
  const n = widths.length;
  const total = widths.reduce((a, w) => a + w, 0);
  if (n === 0 || !(total > 0) || !(max > 0) || !(trackPx > 0)) return widths.map(() => ({ left: 0, width: 0 }));
  const length = Math.min(trackPx, (total / max) * trackPx);
  const room = length - SEG_GAP * (n - 1);
  let w: number[];
  if (room <= SEG_MIN * n) {
    w = widths.map(() => SEG_MIN);
  } else {
    w = widths.map((v) => (v / total) * room);
    const small = w.map((x) => x < SEG_MIN);
    const owed = w.reduce((a, x, i) => a + (small[i] ? SEG_MIN - x : 0), 0);
    if (owed > 0) {
      // The ceiling c over the rest where what lies above it equals `owed`.
      const big = w.filter((_, i) => !small[i]).sort((a, b) => b - a);
      let c = 0;
      let sum = 0;
      for (let k = 0; k < big.length; k++) {
        sum += big[k];
        c = (sum - owed) / (k + 1);
        if (k === big.length - 1 || c >= big[k + 1]) break;
      }
      w = w.map((x, i) => (small[i] ? SEG_MIN : Math.min(x, c)));
    }
  }
  const snap = (x: number) => Math.round(x * dpr) / dpr;
  const out: SegBox[] = [];
  let edge = 0;
  let start = 0;
  for (let i = 0; i < n; i++) {
    edge += w[i];
    const end = Math.max(start + SEG_MIN, snap(edge));
    out.push({ left: start, width: end - start });
    edge += SEG_GAP;
    start = end + SEG_GAP;
  }
  return out;
}

/** The track's width once measured, and whether it has been measured long
 *  enough for moves to animate (the first measured frame lands without one). */
function useTrackWidth(): [RefObject<HTMLDivElement | null>, number | null, boolean] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [settled, setSettled] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) setWidth(r.width);
    });
    ro.observe(el);
    const raf = requestAnimationFrame(() => setSettled(true));
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);
  return [ref, width, settled];
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return reduced;
}

/** A segment's assets, largest first, for its panel. */
type AssetSplit = Map<string, PanelPart[]>;

/** The open segment panel: the segment's key, and whether the keyboard
 *  opened it (focus then moves into the panel). */
export type OpenPanel = { key: string; keyboard: boolean } | null;

/** One strip: a bar or its drill-down. Fills are clipped to the rounded
 *  track; the segments' buttons ride a layer above, unclipped. A click, a tap
 *  or Enter on one opens its panel (lifetime-flows-tip.tsx). */
function Strip({
  side,
  segments,
  max,
  ticks,
  height,
  today,
  active,
  onHover,
  open,
  onOpen,
  label,
  motion,
  panel,
  focus,
}: {
  side: FlowSide;
  segments: FlowSegment[];
  max: number;
  ticks: number[];
  height: string;
  today?: number | null;
  active: string | null;
  onHover: (k: string | null) => void;
  open: OpenPanel;
  onOpen: (p: OpenPanel) => void;
  label: string;
  motion: string;
  /** The open segment's panel body. */
  panel: (s: FlowSegment) => ReactNode;
  /** On a page that ties the panel to its timeline (flow-focus-context.tsx):
   *  hovering shows nothing, and a click opens the segment's short tip
   *  (`panel` draws it) with no outline on the segment. */
  focus?: boolean;
}) {
  const hues = useFlowHues();
  const shown = segments.filter((s) => s.width > 0);
  const unit = useFlowUnit(side);
  const [trackRef, trackPx, settled] = useTrackWidth();
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  // Until the track is measured (the server's render, the first paint) the
  // segments sit on percentages with no gaps; after it, on `layoutStrip`.
  const boxes = useMemo(() => {
    if (trackPx == null) {
      let at = 0;
      return shown.map((s) => {
        const box = { left: pct(at, max), width: pct(s.width, max), radius: SEG_RADIUS };
        at += s.width;
        return box;
      });
    }
    return layoutStrip(
      shown.map((s) => s.width),
      max,
      trackPx,
      dpr,
    ).map((b) => ({ left: `${b.left}px`, width: `${b.width}px`, radius: Math.min(SEG_RADIUS, b.width / 2) }));
    // `shown` is new each render; its widths are what the layout reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown.map((s) => `${s.key}:${s.width}`).join("|"), max, trackPx, dpr]);
  const anim = trackPx != null && settled ? motion : "";
  const place = (i: number): CSSProperties => ({
    left: boxes[i].left,
    width: boxes[i].width,
    borderRadius: boxes[i].radius,
  });
  const openSeg = open ? shown.find((s) => s.key === open.key) : undefined;
  return (
    <div ref={trackRef} className={`relative ${height}`} data-flow-track="">
      <div role="img" aria-label={label} className="absolute inset-0 overflow-hidden rounded-md bg-sunken">
        {ticks.slice(1).map((t) => (
          <i
            key={t}
            aria-hidden
            className="absolute inset-y-0 border-l border-rb-300/60 dark:border-rb-600"
            style={{ left: pct(t, max) }}
          />
        ))}
        {shown.map((s, i) => (
          <span
            key={s.key}
            className={`absolute inset-y-0 block ${anim}`}
            style={{ ...place(i), ...fillStyle(side, s, hues) }}
          />
        ))}
      </div>
      <div
        className="absolute inset-0"
        data-flow-segments={side}
        data-anatomy={side === "collateral" ? "F3.1" : "F3.2"}
      >
        {shown.map((s, i) => {
          const on = active != null && active === hlKey(s);
          const isOpen = open?.key === s.key;
          return (
            <span key={s.key} className={`absolute inset-y-0 block ${anim}`} style={place(i)}>
              <button
                type="button"
                className={`block h-full w-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground ${!focus && (on || isOpen) ? "outline outline-2 -outline-offset-2 outline-foreground" : ""}`}
                style={{ borderRadius: boxes[i].radius }}
                aria-label={`${s.label}: ${lineText(s, spokenUsd(shownValue(s), unit))}`}
                aria-expanded={isOpen}
                aria-haspopup="dialog"
                data-flow-seg={s.key}
                {...(focus
                  ? {}
                  : {
                      onMouseEnter: () => onHover(hlKey(s)),
                      onMouseLeave: () => onHover(null),
                    })}
                onClick={(e) => onOpen(isOpen ? null : { key: s.key, keyboard: e.detail === 0 })}
              />
            </span>
          );
        })}
      </div>
      {today != null && (
        <span
          aria-hidden
          className={`pointer-events-none absolute inset-y-0 left-0 rounded-md border border-dashed border-rb-500 ${anim}`}
          style={{ width: pct(today, max) }}
          data-flow-outline=""
        />
      )}
      {openSeg && open && (
        <FlowPanelShell
          label={`${openSeg.label}: ${spokenUsd(shownValue(openSeg), unit)}`}
          anchor={() => trackRef.current?.querySelector<HTMLElement>(`[data-flow-seg="${openSeg.key}"]`) ?? null}
          onClose={() => onOpen(null)}
          focusOnOpen={open.keyboard}
          width={focus ? TIP_W : undefined}
        >
          {panel(openSeg)}
        </FlowPanelShell>
      )}
    </div>
  );
}

function SideBlock({
  side,
  st,
  model,
  isLive,
  active,
  onHover,
  open,
  onOpen,
  motion,
  when,
  assets,
  last,
  atLive,
}: {
  side: FlowSide;
  st: FlowSideState;
  model: FlowModel;
  isLive: boolean;
  when: string;
  active: string | null;
  onHover: (k: string | null) => void;
  open: OpenPanel;
  onOpen: (p: OpenPanel) => void;
  motion: string;
  assets: ReturnType<typeof assetsAt>;
  /** The last bar drawn, which carries the axis labels under it. */
  last: boolean;
  /** The last stop, where no "today" outline is drawn (`isLive` there is
   *  false on a closed position: its receipts read as the close's). */
  atLive: boolean;
}) {
  const hues = useFlowHues();
  const coll = side === "collateral";
  const word = coll ? model.labels.collateral : model.labels.debt;
  const u = unitOf(model, side);
  const axis = sideAxis(model, side);
  const label = spokenSide(st, wordSide(model, side), word, model.words.held ?? (model.secondHeld && "Held"), u);
  // Each segment's assets: held from the stop's balances, flows from the
  // day rows' per-asset totals.
  const sideHeld = assets.held.filter((h) => h.side === side);
  const split: AssetSplit = new Map();
  split.set(
    `${side}-held`,
    sideHeld.map((h) => ({ symbol: h.symbol, usd: h.usd, token: isToken(h) })),
  );
  for (const b of model.buckets) if (b.side === side) split.set(b.key, assets.flows.get(b.key) ?? []);
  const rest = st.sources.find((x) => x.fill === "estimate")?.label ?? "Market move and interest";
  // On a page that ties the panel to its timeline, a segment opens a short
  // tip with its line, value and share, and the side's sum on a press.
  const focus = useContext(SegmentTipContext) != null;
  const heads = useContext(FlowBarsHeadsContext);
  const slim = useContext(FlowBarsSlimContext);

  return (
    <div className={`mt-3 first:mt-0 ${slim ? "flex items-center gap-2.5" : ""}`} data-flow-side={side}>
      {heads?.[side]}
      <div className={slim ? "min-w-0 flex-1" : undefined}>
        <Strip
          side={side}
          segments={st.bar}
          max={axis.max}
          ticks={axis.ticks}
          height={slim ? SLIM_BAR : heads ? "h-8" : "h-10 sm:h-11"}
          today={atLive || liveGap(model, side) ? null : coll ? model.today.collateral : model.today.debt}
          active={active}
          onHover={onHover}
          open={open}
          onOpen={onOpen}
          label={label}
          motion={motion}
          focus={focus}
          panel={(s) =>
            focus ? (
              <SegmentTipBody
                key={s.key}
                side={side}
                seg={s}
                st={st}
                held={sideHeld}
                when={when}
                isLive={isLive}
                daily={model.daily}
                swatch={sumSwatch(side, hues)}
                words={{ rest }}
              />
            ) : (
              <SegmentPanelBody
                side={side}
                seg={s}
                title={s.label}
                // The held segment's assets are the sum's total, listed under it.
                parts={s.fill === "held" ? [] : (split.get(s.key) ?? [])}
                st={st}
                held={sideHeld}
                when={when}
                isLive={isLive}
                daily={model.daily}
                swatch={sumSwatch(side, hues)}
                words={{ rest }}
              />
            )
          }
        />
      </div>
      {/* Each bar on its own axis where the sides have no common unit. */}
      {!heads && (last || model.sideAxes) && <AxisLabels ticks={axis.ticks} max={axis.max} unit={u} />}
    </div>
  );
}

/** The Key, drawn in the "How to read these charts" modal: the hatches the bars
 *  draw, by name, for each kind of exit the position has had over its life.
 *  The segments' tips carry the figures. Where the position has other stops,
 *  the dashed outline too: where each bar ends at the last stop. */
export function FlowsKey({ items, outline, lines, shade }: FlowsKeyItems) {
  const hues = useFlowHues();
  if (items.length === 0 && !outline && !lines?.length && !shade) return null;
  return (
    <div className="mt-3 first:mt-0" data-flow-key="" data-anatomy="F10">
      <p className="text-xs font-semibold text-foreground">Key</p>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-rb-500" aria-label="Key">
        {items.map(({ side, s }) => (
          <li key={`${side}:${s.key}`} className="inline-flex items-center gap-1.5">
            <i aria-hidden className="inline-block h-3 w-4 shrink-0 rounded-[2px]" style={fillStyle(side, s, hues)} />
            {s.label}
          </li>
        ))}
        {outline && (
          <li className="inline-flex items-center gap-1.5" data-flow-key-outline="">
            <i aria-hidden className="inline-block h-3 w-4 shrink-0 rounded-[2px] border border-dashed border-rb-500" />
            {outline}
          </li>
        )}
        {/* From the page's hues: the Key draws in a portal, outside any
            element that sets --flow-debt. */}
        {lines?.map(({ label, side }) => (
          <li key={label} className="inline-flex items-center gap-1.5" data-flow-key-line="">
            <i aria-hidden className="inline-block h-0.5 w-4 shrink-0" style={{ background: hues[side].solid }} />
            {label}
          </li>
        ))}
        {shade && (
          <li className="inline-flex items-center gap-1.5" data-flow-key-shade="">
            <i aria-hidden className="inline-block h-3 w-4 shrink-0 rounded-[2px] bg-rb-400/25 dark:bg-rb-500/25" />
            {shade}
          </li>
        )}
      </ul>
    </div>
  );
}

/** Where a pip under the pointer sits from the strip's left edge, and what
 *  its tip says. */
type PipOpen = { x: number; text: string };

/** The event pips' tip: one bubble over the strip, held inside the viewport. */
function PipTip({ at }: { at: PipOpen }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [dx, setDx] = useState(0);
  useLayoutEffect(() => {
    const b = ref.current;
    if (!b) return;
    const r = b.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const left = r.left - dx;
    const right = r.right - dx;
    setDx(left < 8 ? 8 - left : right > vw - 8 ? vw - 8 - right : 0);
    // Measured once per position of the tip; `dx` is this render's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at.x, at.text]);
  return (
    <span
      ref={ref}
      role="tooltip"
      data-prov-hidden=""
      className="pointer-events-none absolute bottom-full z-[var(--z-dropdown)] mb-1.5 whitespace-nowrap rounded-lg border px-2 py-1 text-xs font-medium tabular-nums text-foreground shadow-lg"
      style={{
        left: at.x,
        transform: `translateX(calc(-50% + ${dx}px))`,
        background: "var(--rb-tooltip-bg)",
        borderColor: "var(--rb-tooltip-border)",
      }}
    >
      {at.text}
    </span>
  );
}

/** Where the panel reads the line's series: the family's route
 *  (`/api/spark/flows/series`) and the position's parameters. */
export type FlowSeriesSource = { path: string; params: Record<string, string> };

/** Tells the side panel and the timeline's row for today what stands for
 *  balances of today that were not read, however the chart is drawn. */
function useNotToday(model: FlowModel | null) {
  const pane = useEventPane();
  const last = model ? lastPointWords(model, 0) : null;
  const said = last?.kind === "estimated" || last?.kind === "event" ? last : null;
  const word = said?.word;
  const reading = said?.reading;
  useLayoutEffect(() => {
    if (!pane || word == null || reading == null) return;
    pane.set({ notToday: { word, reading } });
    return () => pane.set({ notToday: null });
  }, [pane, word, reading]);
}

/** The panel's chart (rails-ops reference/lifetime-flows-scrubber.md): the
 *  bars, cut to the last WINDOW_ACTIVE_DAYS active days, with the collateral
 *  and debt line per day, week or month from the open under them on one cursor.
 *  The bars take the busy treatment (lib/shared/flows-busy.ts) where their
 *  window is busy. Without a series the bars keep their date slider. */
export function LifetimeFlowsScrubber({
  timeline,
  series: seriesSource,
}: {
  timeline: FlowTimeline;
  /** The family's series route; absent, the line bins the timeline's day rows
   *  (a page that holds them all, Sky Savings), and without a daily price
   *  series there is no line. */
  series?: FlowSeriesSource;
}) {
  // A fixture page reads nothing live (components/shared/page-fixture.tsx):
  // the line bins the timeline's day rows, as it does with no series route.
  const series = usePageFixture() != null ? undefined : seriesSource;
  const unseen = useUnseenDebt();
  const model = useMemo(() => {
    const m = flowModelOf(timeline);
    return m && withUnseenDebt(m, unseen);
  }, [timeline, unseen]);
  useNotToday(model);
  const from = model ? windowFromDay(model.eventDays) : 0;
  const bars = useMemo(() => (model ? windowModel(model, from) : null), [model, from]);
  const busy = bars ? isBusy(bars) : false;
  const reportKey = useContext(FlowsKeyContext);
  // A page that ties the panel to its timeline: the words say a tap lists events.
  const focused = useFlowFocus() != null;
  const [hatches, setHatches] = useState<Pick<FlowsKeyItems, "items" | "outline"> | null>(null);

  // The line's series: from the family's route, or binned here from the
  // page's rows.
  const startDay = model ? model.start / DAY_MS : 0;
  // A page that ties the panel to its timeline (the Aave family from its
  // series route, the Liquity family from its replay) draws a life of up to a
  // year by day, so a day's mark lands on its point; the other rows binned
  // here (Sky Savings) keep weeks and months.
  const spanDays = model ? (timeline.today ?? startDay + model.liveStop) - startDay : 0;
  const bin: SeriesBin = model ? (series || focused ? seriesRouteBinFor(spanDays) : lifetimeBinFor(spanDays)) : "week";
  const binInput = useMemo(() => (series ? null : binInputFromTimeline(timeline)), [series, timeline]);
  const lined = series != null || binInput != null;
  const [lifetime, setLifetime] = useState<{ series: FlowBinSeries | null; failed: boolean } | null>(null);
  const seriesKey = series ? `${series.path}?${new URLSearchParams(series.params).toString()}&bin=${bin}` : null;
  useEffect(() => setLifetime(null), [seriesKey, timeline]);
  useEffect(() => {
    if (lifetime) return;
    if (!series) {
      if (binInput) setLifetime({ series: binSeries(binInput, bin), failed: false });
      return;
    }
    const ctl = new AbortController();
    fetchFlowBinSeries(series.path, series.params, bin, ctl.signal)
      .then((s) => setLifetime({ series: s, failed: false }))
      .catch((err) => {
        if (ctl.signal.aborted) return;
        console.warn("Lifetime flows series not read:", err);
        setLifetime({ series: null, failed: true });
      });
    return () => ctl.abort();
    // `seriesKey` stands for `series`, which a caller may build afresh each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lifetime, seriesKey, binInput, bin]);

  // The line's unit: each side's token where the sides have none in common.
  const basisUnit = lineUnitWords(model);
  // The price view's series (ui-jobs 328): the held assets' daily prices the
  // timeline carries.
  const prices = useMemo(() => (lined ? flowPriceSeries(timeline) : []), [lined, timeline]);
  // The health view (Aave V3 Ethereum) leads the list and has no unit.
  const priceUnit = prices.find((p) => !p.health)?.unitLabel;
  // The one-day rule: a life on one UTC day draws no scrubber; an open one
  // begun before today keeps the price chart where it has one, or the button
  // that asks for the liquidation line.
  const levelsAsk = useContext(FlowsLevelsAskContext);
  const ruled = model ? flowsLife(model, timeline.today ?? Math.floor(Date.now() / DAY_MS)) : "full";
  const life: FlowsLife = ruled === "price" && prices.length === 0 && !levelsAsk ? "none" : ruled;
  const reportLife = useContext(FlowsLifeContext);
  useLayoutEffect(() => {
    reportLife?.(life);
  }, [reportLife, life]);
  const priceBasis =
    priceUnit != null
      ? `Price: in ${priceUnit}, each day's last price; dotted where an earlier day's is carried`
      : undefined;
  const totals = useMemo(
    () =>
      bars && model && !timeline.totalsSaid ? flowsTotals(bars, from > 0 ? dayStamp(dayStart(bars, 0)) : null) : null,
    [bars, model, from, timeline.totalsSaid],
  );
  const words = useMemo(
    () => (bars && model ? panelWords(model, bars, from, bin, lined) : null),
    [model, bars, from, bin, lined],
  );
  useEffect(() => {
    if (!words) return;
    if (timeline.daysOnly) return reportKey?.(null);
    // Nothing drawn, no Key; the price chart alone, its basis and the totals;
    // a chart standing alone, its basis.
    if (life !== "full" || timeline.chartAlone) {
      reportKey?.(
        life === "none"
          ? null
          : { items: [], outline: null, priceBasis, totals: timeline.chartAlone ? undefined : (totals ?? undefined) },
      );
      return;
    }
    const drawn = busy ? null : hatches;
    reportKey?.({
      items: drawn?.items ?? [],
      // With the line, the outline is drawn on the plain and the busy bars alike.
      outline: lined ? words.outline : (drawn?.outline ?? null),
      lines: lined ? words.lines : undefined,
      shade: lined && from > 0 ? "The bars' window" : null,
      chart: words.chart,
      basis: lined
        ? basisUnit === "USD"
          ? `The line is in USD, each ${bin} valued at that ${bin}’s closing price.`
          : `The line is in ${basisUnit}, each point the amount at the ${bin}’s close.`
        : undefined,
      priceBasis,
      totals: totals ?? undefined,
    });
  }, [
    reportKey,
    busy,
    hatches,
    words,
    from,
    lined,
    bin,
    basisUnit,
    totals,
    priceBasis,
    life,
    timeline.chartAlone,
    timeline.daysOnly,
  ]);
  useEffect(() => () => reportKey?.(null), [reportKey]);

  if (!model || !bars || !words || life === "none") return null;
  if (!lined && !timeline.daysOnly)
    return (
      <FlowModelContext.Provider value={model}>
        <FlowUnitContext.Provider value={model.unit ?? null}>
          <FlowSideUnitsContext.Provider value={model.sideUnits ?? null}>
            {busy ? <BusyFlows model={bars} /> : <ScrubberBody model={bars} onKey={setHatches} />}
          </FlowSideUnitsContext.Provider>
        </FlowUnitContext.Provider>
      </FlowModelContext.Provider>
    );
  return (
    <FlowModelContext.Provider value={model}>
      <FlowUnitContext.Provider value={model.unit ?? null}>
        <FlowSideUnitsContext.Provider value={model.sideUnits ?? null}>
          <FlowsLevelReadsContext.Provider value={timeline.levelReads ?? null}>
            <CombinedFlows
              model={model}
              bars={bars}
              from={from}
              busy={busy}
              series={lifetime?.series ?? null}
              prices={prices}
              failed={lifetime?.failed ?? false}
              priceOnly={life === "price"}
              chartAlone={life === "full" && timeline.chartAlone === true}
              renderBars={(shown, stop, when, isLive, atLive) => (
                <PlainBars
                  model={shown}
                  keyOf={bars}
                  stop={stop}
                  when={when}
                  isLive={isLive}
                  atLive={atLive}
                  onKey={setHatches}
                />
              )}
            />
          </FlowsLevelReadsContext.Provider>
        </FlowSideUnitsContext.Provider>
      </FlowUnitContext.Provider>
    </FlowModelContext.Provider>
  );
}

/** The Chart bullet on the marks under the line, naming only the kinds this
 *  position has; null where every mark is a plain dot. */
function tickWords(model: FlowModel): string | null {
  const has = new Set(model.ticks.map((t) => t.tick));
  const parts: string[] = [];
  const named = model.words.marks ?? {};
  if (has.has("liquidation")) parts.push(named.liquidation ?? "red triangle, a liquidation");
  if (has.has("redemption")) parts.push("orange triangle, a redemption");
  if (has.has("caution")) parts.push("orange triangle, a change the owner did not make");
  if (has.has("rate-delegate")) parts.push("pink diamond, the delegate's rate change");
  if (has.has("rate-owner")) parts.push("ring, the owner's rate change");
  if (model.ticks.some((t) => t.byOther)) parts.push("pink diamond, another account's act on the position");
  return parts.length === 0 ? null : `Marks: ${parts.join("; ")}`;
}

/** The Explanation's Chart bullets: what this position's bars and line cover,
 *  and the marks and notes it has. How to read any chart is the panel's "?"
 *  (TO-DO-ui-jobs §245, §264). And the line's two sides for the Key. */
function panelWords(
  model: FlowModel,
  bars: FlowModel,
  from: number,
  bin: SeriesBin,
  lined: boolean,
): {
  chart: string[];
  lines: { label: string; side: FlowSide }[];
  /** The Key's name for the dashed outline, where there is more than one stop. */
  outline: string | null;
} {
  const opens = longDay(dayStart(bars, 0));
  const n = (k: number) => k.toLocaleString("en-US");
  const hasDebt = model.buckets.some((b) => b.side === "debt");
  const Bars = hasDebt ? "Bars" : "Bar";
  const chart = [
    from > 0
      ? `${Bars}: the last ${WINDOW_ACTIVE_DAYS} of ${n(model.eventDays.length)} days with events, from ${opens}`
      : `${Bars}: all ${n(bars.eventDays.length)} days with events, from ${opens}`,
  ];
  const marks = tickWords(model);
  if (marks) chart.push(marks);
  if (model.stale.size > 0)
    chart.push(`Old price: a held asset's price over ${model.gapDays} days old${lined ? ", the line dotted" : ""}`);
  if (model.unsure.size > 0 || model.unsureFlows.length > 0)
    chart.push("Asterisk: a figure rests on a price or read the page lacks");
  return {
    chart,
    outline: model.liveStop > 0 ? lastPointWords(model, 0).outline : null,
    lines: [
      { label: model.labels.collateral, side: "collateral" as const },
      ...(hasDebt ? [{ label: model.labels.debt, side: "debt" as const }] : []),
    ],
  };
}

/** Each kind of exit the position has had, from the whole history: the Key's hatches. */
function keyHatches(model: FlowModel): { side: FlowSide; s: FlowSegment }[] {
  const end = stateAt(model, model.liveStop);
  const seen = new Set<string>();
  const out: { side: FlowSide; s: FlowSegment }[] = [];
  for (const side of ["collateral", "debt"] as const)
    for (const seg of end[side].bar) {
      const id = `${seg.label}|${seg.tone === "exit" ? side : seg.tone}`;
      if (seg.fill !== "out" || !(seg.value >= 0.5) || seen.has(id)) continue;
      seen.add(id);
      out.push({ side, s: seg });
    }
  return out;
}

/** The two bars at a stop, under the line's cursor: the scrubber's bars with
 *  the cursor held elsewhere, and the outline of today's length off the last
 *  stop. */
function PlainBars({
  model,
  keyOf,
  stop,
  when,
  isLive,
  atLive,
  onKey,
}: {
  model: FlowModel;
  /** The model the Key's items are read from. */
  keyOf: FlowModel;
  stop: number;
  when: string;
  isLive: boolean;
  /** The last stop, where no outline is drawn. */
  atLive: boolean;
  onKey: (key: Pick<FlowsKeyItems, "items" | "outline"> | null) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const [open, setOpen] = useState<OpenPanel>(null);
  const reduced = useReducedMotion();
  const motion = reduced ? "" : "transition-all duration-200 ease-out";
  const after = useContext(FlowsAfterContext);
  const s = stateAt(model, stop);
  for (const sd of ["collateral", "debt"] as const) {
    const held = after?.sides[sd];
    if (held) s[sd] = sideAfter(s[sd], held.usd);
  }
  const assets = useMemo(() => assetsAt(model, stop), [model, stop]);
  const hasDebt = model.buckets.some((b) => b.side === "debt");
  const keyItems = useMemo(() => keyHatches(keyOf), [keyOf]);
  useEffect(() => {
    onKey({ items: keyItems, outline: null });
  }, [onKey, keyItems]);
  useEffect(() => () => onKey(null), [onKey]);
  const cursor = useContext(FlowCursorContext);
  // The open panel follows the cursor: it restates its figures at the new
  // date, and closes where its segment has no width there, or while the bars
  // are greyed before their window.
  const openHere = open && [...s.collateral.bar, ...s.debt.bar].some((x) => x.key === open.key && x.width > 0);
  useEffect(() => {
    if (open && (!openHere || cursor?.live === false)) setOpen(null);
  }, [open, openHere, cursor?.live]);
  const openSeg = open ? [...s.collateral.bar, ...s.debt.bar].find((x) => x.key === open.key) : undefined;
  const active = openSeg ? hlKey(openSeg) : hover;
  const side = (sd: FlowSide, last: boolean) => (
    <SideBlock
      side={sd}
      st={s[sd]}
      model={model}
      isLive={isLive}
      atLive={atLive}
      active={active}
      onHover={setHover}
      open={open}
      onOpen={setOpen}
      motion={motion}
      when={when}
      assets={assets}
      last={last}
    />
  );
  return (
    <div>
      {side("collateral", !hasDebt)}
      {hasDebt && side("debt", true)}
    </div>
  );
}

function ScrubberBody({
  model,
  onKey,
}: {
  model: FlowModel;
  /** The Key's hatches and outline, for the panel's Explanation. */
  onKey: (key: Pick<FlowsKeyItems, "items" | "outline"> | null) => void;
}) {
  const [stop, setStop] = useState(model.liveStop);
  const [playing, setPlaying] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const [open, setOpen] = useState<OpenPanel>(null);
  const [dragging, setDragging] = useState(false);
  const [pip, setPip] = useState<PipOpen | null>(null);
  const pipRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const motion = reduced ? "" : "transition-all duration-200 ease-out";
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // A new position (or a refreshed live read) keeps the reader's stop within range.
  useEffect(() => setStop((s) => Math.min(s, model.liveStop)), [model.liveStop]);

  const halt = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setPlaying(false);
  }, []);
  useEffect(() => halt, [halt]);

  // The date tip rides the handle while it is dragged.
  useEffect(() => {
    if (!dragging) return;
    const up = () => setDragging(false);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [dragging]);

  const play = () => {
    if (timer.current) return halt();
    if (stop >= model.liveStop) setStop(0);
    setPlaying(true);
    timer.current = setInterval(() => {
      setStop((s) => Math.min(model.liveStop, s + PLAY_DAYS));
    }, PLAY_MS);
  };
  useEffect(() => {
    if (playing && stop >= model.liveStop) halt();
  }, [playing, stop, model.liveStop, halt]);

  const s = stateAt(model, stop);
  const hasDebt = model.buckets.some((b) => b.side === "debt");
  // The key: each kind of exit the position has had, from the whole history.
  const keyItems = useMemo(() => keyHatches(model), [model]);
  // Every stop: the headline icons and each segment's tip list the assets.
  const assets = useMemo(() => assetsAt(model, stop), [model, stop]);
  const openSeg = open ? [...s.collateral.bar, ...s.debt.bar].find((x) => x.key === open.key) : undefined;
  const active = openSeg ? hlKey(openSeg) : hover;
  useEffect(() => {
    if (open && !(openSeg && openSeg.width > 0)) setOpen(null);
  }, [open, openSeg]);
  const lastPoint = lastPointWords(model, Date.now() / 1000);
  const dateText = s.isLive ? lastPoint.value : dayStamp(dayStart(model, stop));
  const when = s.isLive ? lastPoint.when : `the end of ${dateText}`;
  // The readout states the date alone (Miles, 1 Oct 2026).
  const dateLine = s.isLive ? lastPoint.date : dateText;
  // Receipts read the live stop as the close's where the position closed.
  const liveReceipts = s.isLive && (lastPoint.kind === "read" || lastPoint.kind === "estimated");
  // The Key goes to the panel's Explanation. Its dashed outline, which marks
  // where each bar ends at the last stop, is named wherever there is another stop.
  const keyOutline = model.liveStop > 0 ? lastPointWords(model, 0).outline : null;
  useEffect(() => {
    onKey({ items: keyItems, outline: keyOutline });
  }, [onKey, keyItems, keyOutline]);
  useEffect(() => () => onKey(null), [onKey]);
  // A pip's tip: the day and the timeline's names for its events.
  const pipText = (t: FlowModel["ticks"][number]) =>
    `${dayStamp(dayStart(model, t.day))}${t.kinds.length ? `: ${t.kinds.join(", ")}` : ""}`;
  const pipAt = (clientX: number): PipOpen | null => {
    const el = pipRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    let best: FlowModel["ticks"][number] | null = null;
    let bestD = Infinity;
    for (const t of model.ticks) {
      const d = Math.abs((t.day / model.liveStop) * r.width - (clientX - r.left));
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    return best && bestD <= 8 ? { x: (best.day / model.liveStop) * r.width, text: pipText(best) } : null;
  };
  // A tap elsewhere closes a pip's tip.
  useEffect(() => {
    if (!pip) return;
    const away = (e: PointerEvent) => {
      if (!pipRef.current?.contains(e.target as Node)) setPip(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [pip]);
  const tickHere = model.ticks.find((t) => t.day === stop);
  const btn = `${CTRL_GHOST} ${CTRL_OFF} size-11 shrink-0 rounded-md sm:size-9`;
  const go = (to: number) => {
    halt();
    setStop(to);
  };
  const cursor = {
    at: s.isLive ? lastPoint.at : `at ${dateText}`,
    prev: () => go(prevEventDay(model, stop)),
    next: () => go(nextEventDay(model, stop)),
    canPrev: stop > 0,
    canNext: stop < model.liveStop,
  };
  return (
    <FlowCursorContext.Provider value={cursor}>
      <div className="text-sm">
        <DateRow aside={<OldPriceLabel note={oldPriceAt(model, stop)} />}>{dateLine}</DateRow>
        <div className="mb-2 flex flex-wrap gap-x-6 gap-y-2" data-flow-headlines="" data-anatomy="F2">
          <Headline
            side="collateral"
            st={s.collateral}
            model={model}
            when={when}
            isLive={liveReceipts}
            assets={assets}
            partial={partialAt(model, stop, "collateral")}
          />
          {hasDebt && (
            <Headline
              side="debt"
              st={s.debt}
              model={model}
              when={when}
              isLive={liveReceipts}
              assets={assets}
              partial={partialAt(model, stop, "debt")}
            />
          )}
        </div>
        <SideBlock
          side="collateral"
          st={s.collateral}
          model={model}
          isLive={liveReceipts}
          atLive={s.isLive}
          active={active}
          onHover={setHover}
          open={open}
          onOpen={setOpen}
          motion={motion}
          when={when}
          assets={assets}
          last={!hasDebt}
        />
        {/* A one-sided position (savings, a lender) names no debt bucket and
          draws a single bar. */}
        {hasDebt && (
          <SideBlock
            side="debt"
            st={s.debt}
            model={model}
            isLive={liveReceipts}
            atLive={s.isLive}
            active={active}
            onHover={setHover}
            open={open}
            onOpen={setOpen}
            motion={motion}
            when={when}
            assets={assets}
            last
          />
        )}

        <div className="relative mt-3" {...KEEP_PANEL}>
          {/* Event pips over the line, coloured by the side each event moved.
            Hovering or tapping one names its day's events; the keyboard hears
            the same through the slider's value. */}
          <div
            ref={pipRef}
            className="relative mx-2 h-10 py-3 sm:h-9"
            data-flow-pips=""
            data-anatomy="F4.1"
            onPointerMove={(e) => e.pointerType === "mouse" && setPip(pipAt(e.clientX))}
            onPointerLeave={(e) => e.pointerType === "mouse" && setPip(null)}
            onClick={(e) => setPip(pipAt(e.clientX))}
          >
            {/* The pill's ground reaches past the row's inset, so each pip
                keeps its place on the axis. */}
            <span aria-hidden className="pointer-events-none absolute inset-y-0 -inset-x-2 rounded-full bg-sunken" />
            <div aria-hidden>
              {model.ticks.map((t, i) => (
                <i
                  key={i}
                  className="pointer-events-none absolute top-1/2 h-2.5 w-[2px] -translate-y-1/2 rounded-[1px]"
                  style={{ left: pct(t.day, model.liveStop), background: TICK[t.tick] }}
                />
              ))}
            </div>
            {pip && <PipTip at={pip} />}
          </div>
          <div className="relative">
            <input
              type="range"
              min={0}
              max={model.liveStop}
              step={1}
              value={stop}
              aria-label="Date"
              aria-valuetext={tickHere?.kinds.length ? `${dateText}: ${tickHere.kinds.join(", ")}` : dateText}
              onChange={(e) => {
                halt();
                setStop(Number(e.target.value));
              }}
              onPointerDown={() => setDragging(true)}
              className="block h-11 w-full cursor-pointer accent-[var(--color-rb-500)] sm:h-7"
            />
            {dragging && (
              <span
                aria-hidden
                data-prov-hidden=""
                className="pointer-events-none absolute bottom-full z-[var(--z-dropdown)] -translate-x-1/2 whitespace-nowrap rounded-lg border px-2 py-1 text-xs font-medium tabular-nums text-foreground shadow-lg"
                style={{
                  left: `calc(${stop / model.liveStop} * (100% - 16px) + 8px)`,
                  background: "var(--rb-tooltip-bg)",
                  borderColor: "var(--rb-tooltip-border)",
                }}
              >
                {s.isLive ? lastPoint.word : dateText}
              </span>
            )}
          </div>
          {/* A marker where an event repriced an asset whose price had gone stale. */}
          {model.repricings.length > 0 && (
            <div className="relative mx-2 h-3">
              {model.repricings.map((r, i) => (
                <span key={i} className="absolute top-0 -translate-x-1/2" style={{ left: pct(r.day, model.liveStop) }}>
                  <RevealTip
                    tip={`Repriced ${dayStamp(dayStart(model, r.day))}: ${r.symbol} last priced ${dayStamp(r.from)}`}
                    label={`Repriced ${dayStamp(dayStart(model, r.day))}: ${r.symbol} last priced ${dayStamp(r.from)}`}
                  >
                    <span className="block size-2 rotate-45 border border-rb-500" />
                  </RevealTip>
                </span>
              ))}
            </div>
          )}
          <TrackEnds start={dayStamp(dayStart(model, 0))} end={lastPoint.end} />
        </div>

        <div
          className="mt-1 flex items-center justify-center gap-x-1"
          data-flow-controls=""
          data-anatomy="F5"
          {...KEEP_PANEL}
        >
          <EventSteps
            back={{
              name: "Previous event",
              end: "the opening",
              more: stop > 0,
              step: () => go(prevEventDay(model, stop)),
              toEnd: () => go(0),
            }}
            on={{
              name: "Next event",
              end: lastPoint.step,
              more: stop < model.liveStop,
              step: () => go(nextEventDay(model, stop)),
              toEnd: () => go(model.liveStop),
            }}
          >
            <button type="button" className={btn} aria-label={playing ? "Pause" : "Play"} onClick={play}>
              {playing ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}
            </button>
          </EventSteps>
        </div>
      </div>
    </FlowCursorContext.Provider>
  );
}
