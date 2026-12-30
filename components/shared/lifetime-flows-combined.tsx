"use client";

// The Lifetime flows panel on a position with a series (rails-ops
// reference/lifetime-flows-scrubber.md). Collapsed, the default, it is the
// events row with its date and cursor; one button opens the rest above it, in
// one stacked layout: each side's headline on its own line over its bar (no
// scale under the bars), the collateral and debt line and the held asset's
// price chart, its readout a tip at the cursor, drawn as panes of one
// Lightweight Charts chart (components/shared/lifetime-flows-lw.tsx; "The
// chart engine"), and the events row. The bars carry one "?" how-to-read, and
// the events heading one for what is under it. One time axis and one cursor: a
// press, a press and drag (mouse, pen and touch alike; hovering moves nothing)
// or the arrow keys on the chart move it. It stands on the line's points and
// on every day with events (tapping an event dot jumps to it); what the
// headlines and the bars state there is `combinedAt`
// (lib/shared/flows-combined.ts). The charts after the cursor are dimmed. The
// dashed outline marks where each bar ends today. Before the bars' window
// opens the bars grey out at the window's first day and say so. Under the
// events, the cursor's date, which opens the timeline's two buttons (show the
// timeline to that day, the timeline following the chart); under that the
// steps: the previous and next day with events, or with Alt the start and today
// (components/shared/event-steps.tsx).

import { nextEnd } from "@/lib/shared/step-end";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useSyncExternalStore,
} from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import {
  openFigureTab,
  paneShowsFigures,
  useEventPane,
  useEventPaneState,
  type PaneNote,
} from "@/components/shared/event-pane";
import { EventSteps } from "@/components/shared/event-steps";
import { PlaceLine } from "@/components/shared/pane-place-line";
import { ReadAfterContext } from "@/components/shared/chart-after";
import { isAt, sideAfter, type AfterSides } from "@/lib/shared/after-event";
import { noneWords } from "@/lib/shared/after-totals";
import { chartShows } from "@/lib/shared/place-line";
import { FlowModelContext, FlowsAfterContext } from "@/components/shared/lifetime-flows-tip";
import { Activity, ChartLine, ChevronDown, Link2 } from "lucide-react";
import { LearnMoreButton, LearnMoreModal, type LearnMoreContent } from "@/components/shared/learn-more-modal";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { RevealTip } from "@/components/shared/reveal-tip";
import { Icon } from "@/components/icons/icon";
import {
  lifetimeFlowsBarsContent,
  lifetimeFlowsStackContent,
  type FlowEventsHelp,
} from "@/lib/shared/learn-more-content";
import {
  FlowBarsHeadsContext,
  FlowBarsSlimContext,
  Headline,
  SideIcons,
  sideIconsWidth,
  Rescaled,
  useWidth,
} from "@/components/shared/lifetime-flows-busy";
import {
  DEFAULT_HUES,
  FlowCursorContext,
  KEEP_PANEL,
  SegmentTipContext,
  useFlowHues,
} from "@/components/shared/lifetime-flows-tip";
import { useFlowFocus, useFlowFocusState } from "@/components/shared/flow-focus-context";
import {
  FlowsLevelReadsContext,
  FlowsLevelsAskContext,
  type FlowsLevelsAsk,
} from "@/components/shared/flows-charts-shown";
import { TryAgain } from "@/components/shared/try-again";
import { levelReadsAtRest, missedWords } from "@/lib/shared/level-reads";
import { Prov, type Provenance } from "@/components/shared/provenance";
import {
  formatPrice,
  pricePieces,
  levelAt,
  priceReadout,
  lineLess,
  type FlowPriceSeries,
  type LineLess,
} from "@/lib/shared/flows-price";
import { viewWord } from "@/lib/utils/format";
import {
  bandAt,
  levelBasis,
  levelReceiptText,
  type BandPoint,
  type PriceAt,
  type PriceBand,
  type PricePoint,
} from "@/lib/shared/price-series";
import { CTRL_GHOST, CTRL_OFF, CTRL_ON, SECTION_HEADING } from "@/lib/shared/ui-grammar";
import { formatTimestamp, shortDate, shortDateYear } from "@/lib/shared/format-event";
import {
  assetsAt,
  DAY_MS,
  dayStart,
  formatFlowToken,
  formatFlowUsd,
  labelWord,
  leavesAt,
  oldPriceAt,
  partialAt,
  type FlowModel,
  type FlowTick,
  tickRank,
  type FlowSide,
  lineUnitWords,
  shownNow,
  unitOf,
  whySentence,
  wordSide,
} from "@/lib/shared/flows-timeline";
import { OldPriceLabel } from "@/components/shared/flow-old-price";
import {
  axisDayX,
  LwRanges,
  nearestStopAt,
  type FlowsLwApi,
  type FlowsLwAxis,
  type FlowsLwDots,
  type FlowsLwLink,
} from "@/components/shared/lifetime-flows-lw-axis";
import { flowSegmentProv } from "@/lib/shared/flows-timeline-provenance";
import { WARNING_TRIANGLE_PATH } from "@/lib/shared/warning-triangle";
import { flowLinePoints, type FlowBinSeries } from "@/lib/shared/flows-series";
import { CHANGES_UNAVAILABLE_NOTE } from "@/lib/shared/change-log-read";
import { heldAloneWords, listWords, NO_FIGURE } from "@/lib/shared/flows-sum";
import { noteMoment } from "@/lib/shared/note-moment";
import {
  barMost,
  barNote,
  barSum,
  binShare,
  dayFlows,
  flowBars,
  gapAssets,
  markGroups,
  VALUE_H,
  type DayFlow,
  type FlowBarAt,
} from "@/lib/shared/flow-bars";
import { daysInWords, markWords } from "@/lib/shared/flow-marks";
import { changesByDay, changeWords, type FlowChange } from "@/lib/shared/flows-changes";
import { ChangeValues } from "@/components/shared/protocol-change-row";
import {
  axisEndDay,
  combinedAt,
  combinedStops,
  eventStep,
  axisSpanDays,
  lifeAxis,
  stopForDay,
  nearestStop,
  type CombinedStop,
} from "@/lib/shared/flows-combined";
import { flowNotes, levelNote, priceNote, withNote } from "@/lib/shared/flow-notes";
import { endStop, lastPointWords } from "@/lib/shared/flows-last-point";

/** Tick hues: the side an event moved; a liquidation in the critical red; a
 *  redemption or another change the owner did not make in caution orange; a
 *  delegate's rate change in the party pink, the owner's in the debt hue. */
export const FLOW_TICK: Record<FlowTick, string> = {
  collateral: "var(--color-blue-500)",
  debt: "var(--flow-debt, var(--color-green-400))",
  both: "linear-gradient(to bottom, var(--color-blue-500) 50%, var(--flow-debt, var(--color-green-400)) 50%)",
  liquidation: "var(--color-red-500)",
  redemption: "var(--caution)",
  caution: "var(--caution)",
  "rate-delegate": "var(--color-pink-500)",
  "rate-owner": "var(--flow-debt, var(--color-green-400))",
};

/** The price tip and the date under the row share one width, so the two
 *  read as one unit; event names are kept short enough to fit it. */
const PAIR_W = 232;
/** The least time between two renders of the figures while a list scrolls. */
const COMMIT_MS = 90;
/** The date tip's event list, opened by its chevron: one height whatever the
 *  day holds (about four lines, scrolling past that), so the tip keeps still
 *  while the cursor moves. */
const EVENTS_H = 64;
/** The cursor's boxes (the price tip, the date, the events) take the
 *  dropdowns' surface, the .overlay-panel colours without its shadow. */
const CURSOR_SKIN =
  "border-[var(--color-rb-200)] bg-[var(--surface-overlay)] dark:border-[var(--color-rb-800)] dark:bg-[var(--color-rb-900)]";

/** The triangle pip's size: large enough to read as a triangle. */
const PIP_TRIANGLE = 7;
/** A pip on the row's first or last day stands inside its ends. */
const pipX = (x: number, w: number) => Math.max(PIP_TRIANGLE / 2 + 1, Math.min(w - PIP_TRIANGLE / 2 - 1, x));

/** The external act's mark (rails-ops reference/lifetime-flows-scrubber.md):
 *  a filled diamond in the party pink, for an act on the position that the
 *  owner did not take and that took nothing from it: a delegate's rate
 *  change or another account's movement on the pips, a protocol change
 *  along the row's top. A
 *  liquidation and a redemption keep their triangles. */
const EXTERNAL_INK = "var(--color-pink-500)";
function ExternalDiamond({ size = 7, opacity = 1 }: { size?: number; opacity?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 8 8" aria-hidden style={{ opacity }}>
      <path d="M4 0 8 4 4 8 0 4Z" fill={EXTERNAL_INK} />
    </svg>
  );
}

/** The pips to draw, strongest last so a dot never covers a triangle. In a
 *  run of same-kind triangles closer than a triangle's width (a redemption a
 *  day, on a phone) each is drawn only once it clears the last one drawn, so
 *  the run reads as spaced triangles; every day keeps its hit area and tip. */
function visiblePips<T extends { day: number; tick: FlowTick }>(ticks: T[], x: (day: number) => number): T[] {
  const kept: T[] = [];
  const lastX: Partial<Record<FlowTick, number>> = {};
  for (const t of [...ticks].sort((a, b) => a.day - b.day)) {
    const tri = t.tick === "liquidation" || t.tick === "redemption" || t.tick === "caution";
    const at = x(t.day);
    const prev = lastX[t.tick];
    if (tri && prev != null && at - prev < PIP_TRIANGLE - 1) continue;
    lastX[t.tick] = at;
    kept.push(t);
  }
  return kept.sort((a, b) => tickRank(a.tick) - tickRank(b.tick));
}

/** A day's movement bar on the events row: above the line for what moved into
 *  the position, below it for what went out to the wallet, in the side's hue
 *  (both hues side by side where both sides moved that way). */
function FlowBar({
  sides,
  up,
  left,
  opacity,
}: {
  sides: FlowSide[];
  up: boolean;
  left: number | string;
  opacity: number;
}) {
  const hue = (s: FlowSide) => FLOW_TICK[s];
  return (
    <i
      className={`pointer-events-none absolute h-[9px] w-1 -translate-x-1/2 rounded-full ${up ? "bottom-1/2 mb-px" : "top-1/2 mt-px"}`}
      style={{
        left,
        opacity,
        background:
          sides.length > 1 ? `linear-gradient(to right, ${hue(sides[0])} 50%, ${hue(sides[1])} 50%)` : hue(sides[0]),
      }}
      data-flow-pip={sides.length > 1 ? "both" : sides[0]}
      data-flow-dir={up ? "into" : "out"}
    />
  );
}

/** One pip on the line strip, centred on `left`: a filled warning triangle
 *  (the spine's path) for a liquidation, a redemption or another caution
 *  event; a ring in the debt hue for the owner's rate change; a delegate's
 *  rate change the pink diamond; a movement a bar per direction (`FlowBar`), where the
 *  day carries its flow, else a dot in its tick's hue. */
export function FlowPip({
  tick,
  left,
  opacity,
  flow,
  byOther,
}: {
  tick: FlowTick;
  left: number | string;
  opacity: number;
  flow?: { into: FlowSide[]; out: FlowSide[] };
  /** The day's movement was another account's act: the pink diamond. */
  byOther?: boolean;
}) {
  if (tick === "liquidation" || tick === "redemption" || tick === "caution")
    return (
      <svg
        className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
        width={PIP_TRIANGLE}
        height={PIP_TRIANGLE}
        viewBox="1.5 2.5 21 19"
        style={{ left, opacity }}
        data-flow-pip={tick}
      >
        <path d={WARNING_TRIANGLE_PATH} fill={FLOW_TICK[tick]} />
      </svg>
    );
  const moved = tick === "collateral" || tick === "debt" || tick === "both";
  if (tick === "rate-delegate" || (byOther && moved))
    return (
      <span
        className="pointer-events-none absolute top-1/2 flex -translate-x-1/2 -translate-y-1/2"
        style={{ left, opacity }}
        data-flow-pip={tick}
        {...(byOther && moved ? { "data-flow-by-other": "" } : {})}
      >
        <ExternalDiamond />
      </span>
    );
  const ring = tick === "rate-owner";
  if (!ring && flow && (flow.into.length || flow.out.length))
    return (
      <>
        {flow.into.length > 0 && <FlowBar sides={flow.into} up left={left} opacity={opacity} />}
        {flow.out.length > 0 && <FlowBar sides={flow.out} up={false} left={left} opacity={opacity} />}
      </>
    );
  return (
    <i
      className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${ring ? "size-[6px] border-[1.5px]" : "size-[5px]"}`}
      style={{
        left,
        opacity,
        ...(ring ? { borderColor: FLOW_TICK[tick] } : { background: FLOW_TICK[tick] }),
      }}
      data-flow-pip={tick}
    />
  );
}

/** What a press on or beside a chart keeps for itself: links, buttons, fields
 *  and text to read. A mark on the bars is a button that scrubs. */
const PRESS_OWN =
  "a, button:not([data-flow-change-button]), input, select, textarea, p, [role=tooltip], [data-flow-price-tip], [data-price-heading]";

/** Keeps a drag from selecting the page's text, which Safari starts from
 *  unselectable ground too. A selection made before is let go, as a press on
 *  the page does. False where the press belongs to what it landed on. */
function holdSelection(e: { target: EventTarget | null; button: number; preventDefault: () => void }): boolean {
  if (e.button !== 0 || (e.target as Element | null)?.closest?.(PRESS_OWN)) return false;
  e.preventDefault();
  window.getSelection()?.removeAllRanges();
  return true;
}

/** The same for the card a chart stands in, whose edge a press can catch. */
function useHeldCard(slot: HTMLElement | null | undefined) {
  useEffect(() => {
    const card = slot?.closest<HTMLElement>("[data-swipe-card]");
    if (!card) return;
    const down = (e: globalThis.MouseEvent) => void holdSelection(e);
    card.addEventListener("mousedown", down);
    return () => card.removeEventListener("mousedown", down);
  }, [slot]);
}

/** A protocol change's tip: the width of the cursor's boxes, and the height
 *  past which its list scrolls. */
const CHANGE_TIP_W = PAIR_W;
const CHANGE_TIP_H = 152;
/** Days whose markers would stand closer than this share one marker. */
const CHANGE_GAP = 16;

type ChangeDay = { day: number; changes: FlowChange[] };

/** The days' markers as drawn: a run of days closer than `CHANGE_GAP` px
 *  shares the first one's marker (a fee reset every few weeks over years, on
 *  a phone), and zooming in parts them. */
function changeClusters(days: ChangeDay[], x: (day: number) => number): { x: number; days: ChangeDay[] }[] {
  const out: { x: number; days: ChangeDay[] }[] = [];
  for (const d of days) {
    const at = x(d.day);
    const last = out[out.length - 1];
    if (last && at - last.x < CHANGE_GAP) last.days.push(d);
    else out.push({ x: at, days: [d] });
  }
  return out;
}

/** The protocol's changes on the events row (ruling 10): the external act's
 *  pink diamond along the row's top, apart from the account's own pips, on
 *  the day a change took effect. Hover, focus or a tap opens its tip: each
 *  change's name, its value before and after with the receipt, and the day.
 *  A press on it does not move the cursor. */
function ChangeMarker({
  days,
  left,
  w,
  faded,
  icon,
  lead = [],
  onHold,
  onDay,
}: {
  days: ChangeDay[];
  left: number;
  w: number;
  faded: boolean;
  /** Drawn in the diamond's place, where the marker stands for the account's
   *  marks too, and what they are, first in the tip. */
  icon?: ReactNode;
  lead?: string[];
  /** The strip takes a press on the marker, and goes to its day. */
  onHold?: () => void;
  /** Goes to its day, on a press from the keyboard. */
  onDay?: () => void;
}) {
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [focused, setFocused] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const tipId = useId();
  const open = hover || pinned || focused;
  // A tap elsewhere closes a tip a tap or the focus opened.
  const held = pinned || focused;
  useEffect(() => {
    if (!held) return;
    const away = (e: globalThis.PointerEvent) => {
      if (wrapRef.current?.contains(e.target as Node)) return;
      setPinned(false);
      setFocused(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [held]);
  // A drag from the marker leaves it.
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (!pressed) return;
    let from: number | null = null;
    const move = (e: globalThis.PointerEvent) => {
      from ??= e.clientX;
      if (Math.abs(e.clientX - from) < 5) return;
      setPinned(false);
      setHover(false);
      setPressed(false);
    };
    const up = () => setPressed(false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [pressed]);
  const tipW = Math.min(CHANGE_TIP_W, w);
  const tipLeft = Math.max(-left, Math.min(w - left - tipW, -tipW / 2));
  const dateOf = (day: number) => dayStamp(day * 86_400);
  const label = [...lead, ...days.map((d) => `${d.changes.map(changeWords).join("; ")}, ${dateOf(d.day)}`)].join(". ");
  return (
    <span
      ref={wrapRef}
      className="absolute top-0 z-[5]"
      style={{ left }}
      {...(days.length > 0
        ? {
            "data-flow-change": days[0].day,
            "data-flow-change-days": days.map((d) => d.day).join(","),
            "data-flow-change-blocks": [...new Set(days.flatMap((d) => d.changes.map((c) => c.block)))].join(","),
            "data-flow-change-x": left.toFixed(1),
          }
        : {})}
      data-anatomy="F4.2"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setHover(false)}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation();
        setPinned(false);
        setHover(false);
        setFocused(false);
      }}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
    >
      <button
        type="button"
        className="absolute left-0 top-0 flex h-3.5 w-4 -translate-x-1/2 items-center justify-center rounded-sm pointer-coarse:h-5"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        // The row scrubs on a press; a press on the marker opens its tip, and on
        // the bars goes to its day, from where a drag scrubs on.
        onPointerDown={(e) => {
          if (!onHold) return e.stopPropagation();
          if (e.button !== 0) return;
          onHold();
          setPinned(true);
          setPressed(true);
        }}
        onClick={(e) => {
          if (onHold && e.detail > 0) return;
          setPinned((v) => !v);
          onDay?.();
        }}
        data-flow-change-button=""
      >
        {icon ?? <ExternalDiamond opacity={faded ? 0.35 : 1} />}
      </button>
      {open && (
        <span
          id={tipId}
          role="tooltip"
          className={`absolute bottom-full mb-1.5 block overflow-y-auto overscroll-contain rounded-lg border px-2 py-1.5 text-xs font-medium leading-4 text-foreground ${CURSOR_SKIN}`}
          style={{
            width: tipW,
            maxHeight: CHANGE_TIP_H,
            left: tipLeft,
          }}
          data-flow-change-tip=""
        >
          {lead.map((words) => (
            <span key={words} className="block [&+&]:mt-1" data-flow-mark-words="">
              {words}
            </span>
          ))}
          {lead.length > 0 && days.length > 0 && <span className="block h-1" />}
          {days.map((d) => (
            <span key={d.day} className="block [&+&]:mt-1" data-flow-change-day={d.day}>
              {d.changes.map((c, i) => (
                <span
                  key={i}
                  className="block"
                  data-flow-change-item=""
                  data-flow-change-name={c.name}
                  data-flow-change-from={c.from ?? ""}
                  data-flow-change-to={c.to}
                  data-flow-change-block={c.block}
                  data-flow-change-tx={c.txHash ?? ""}
                >
                  <span className="font-semibold">{c.name}</span> <ChangeValues change={c} />
                </span>
              ))}
              <span className="block text-rb-500">{dateOf(d.day)}</span>
            </span>
          ))}
        </span>
      )}
    </span>
  );
}

/** The chart on Lightweight Charts, its code fetched only where a family
 *  draws on it (and the library only once the charts are shown). */
const LifetimeFlowsLw = dynamic(() => import("@/components/shared/lifetime-flows-lw").then((m) => m.LifetimeFlowsLw), {
  ssr: false,
  loading: () => <div style={{ height: LW_LOADING_H }} />,
});
/** Protocol activity under the events, on the chart's axis (ui-jobs 452),
 *  its code fetched with the chart's. */
const ProtocolActivityChart = dynamic(
  () => import("@/components/shared/protocol-activity-chart").then((m) => m.ProtocolActivityChart),
  { ssr: false },
);
/** The same with the rates the redemptions reached (`ProtocolActivity.reach`). */
const RedemptionReachChart = dynamic(
  () => import("@/components/protocol/liquity/redemption-reach-chart").then((m) => m.RedemptionReachChart),
  { ssr: false },
);
/** The chart's height while its code loads (its value, tip and price panes and its axis). */
const LW_LOADING_H = 250;

/** The line's hues; the panel's Key draws the same. */
export const LINE_HUE = { collateral: "var(--color-blue-500)", debt: "var(--flow-debt, var(--color-green-400))" };

/** The bars' and the events' how-to-read; the price chart's names its
 *  series. */
const BARS_HELP = lifetimeFlowsBarsContent();

/** The events row's how-to-read, from the position's model: each side's
 *  events by the family's names for them (its buckets' events), and the
 *  marks the family draws (the warning tones its buckets carry, the marks it
 *  names, the ticks the position has). */
function eventsHelp(
  model: FlowModel,
  hasDebt: boolean,
  changeDays: { changes: FlowChange[] }[],
  debtHue: "Green" | "Violet" = "Green",
): FlowEventsHelp {
  const has = new Set(model.ticks.map((t) => t.tick));
  const wordsOf = (side: "collateral" | "debt") => [
    ...new Set(
      model.buckets
        .filter((b) => b.side === side && b.tone !== "liquidation" && b.tone !== "redemption")
        .map((b) => b.event ?? b.label)
        .filter((w): w is string => !!w && !triangles.has(w)),
    ),
  ];
  const toned = (tone: "liquidation" | "redemption") => model.buckets.find((b) => b.tone === tone)?.event ?? undefined;
  const named = model.words.marks ?? {};
  const liq = named.liquidation ?? toned("liquidation") ?? (has.has("liquidation") ? "a liquidation" : undefined);
  const red = named.redemption ?? toned("redemption") ?? (has.has("redemption") ? "a redemption" : undefined);
  // A kind the family draws as a triangle is not a dot.
  const triangles = new Set([toned("liquidation"), toned("redemption")].filter(Boolean));
  const caution = named.caution ?? (has.has("caution") ? "a change the owner did not make" : undefined);
  return {
    sides: [
      { hue: "Blue", label: model.labels.collateral, events: wordsOf("collateral") },
      ...(hasDebt ? [{ hue: debtHue, label: model.labels.debt, events: wordsOf("debt") }] : []),
    ],
    both: has.has("both"),
    liquidation: liq,
    redemption: red,
    caution,
    delegateRate: has.has("rate-delegate") || named["rate-delegate"] != null,
    ownerRate: has.has("rate-owner") || named["rate-owner"] != null,
    byOther: model.ticks.some((t) => t.byOther),
    changes: [...new Set(changeDays.flatMap((d) => d.changes.map((c) => c.name)))],
    noted: [...new Set(changeDays.flatMap((d) => d.changes.filter((c) => c.noted).map((c) => c.name)))],
    changesUnavailable: model.changesUnavailable,
  };
}

/** The value line's subject in the how-to-read, where it is not collateral
 *  and debt in one unit: the family's words for a holding, or each side in
 *  its token where the sides have no common unit (Frankencoin, PWN). */
function valueLineWords(model: FlowModel): string | undefined {
  if (model.words.valueLine) return model.words.valueLine;
  const u = model.sideUnits;
  if (!u) return undefined;
  return `the ${labelWord(model, "collateral")} in ${u.collateral.symbol} and the ${labelWord(model, "debt")} in ${u.debt.symbol}, each on its own axis,`;
}

/** This position's Key, under the bars' how-to-read: provided by the panel,
 *  which the scrubber hands the Key's items. */
export const FlowsKeyNodeContext = createContext<ReactNode>(null);

/** Told while the combined panel is mounted: its sections carry the
 *  how-to-read, so the panel's header draws none. */
export const FlowsSectionsContext = createContext<((on: boolean) => void) | null>(null);
/** The panel's view (lib/shared/flows-view-store.ts): collapsed, the events
 *  row and the steps; the toggle beside the events heading opens the
 *  headlines, the bars and the two charts. */
export const FlowsCompactContext = createContext<{
  compact: boolean;
  /** The view's button, given its words. */
  toggle: ((label: ReactNode) => ReactNode) | null;
}>({
  compact: false,
  toggle: null,
});

/** A drag this close to an end of a chart that pans keeps stepping on. */
const EDGE_PX = 20;
const dayStamp = (tsSec: number) => `${shortDate(tsSec)} ${shortDateYear(tsSec)}`;

export interface CombinedFlowsProps {
  /** The whole life's model: the headlines and the line. */
  model: FlowModel;
  /** The model cut to the bars' window. */
  bars: FlowModel;
  /** The stop the bars' window opens on (0 where it covers the whole life). */
  from: number;
  busy: boolean;
  /** The line's series, or null while it loads. */
  series: FlowBinSeries | null;
  /** The held assets' price series, for the price view (none: no toggle). */
  prices: FlowPriceSeries[];
  failed: boolean;
  /** The price chart alone (the one-day rule, `flowsLife`): no bars, no value
   *  line, no events row or steps, and no tie to the timeline. */
  priceOnly?: boolean;
  /** The price chart with its events row and its tie to the timeline, no
   *  bars and no value line: a page that holds no position
   *  (`FlowTimeline.chartAlone`, a Liquity V2 redeemer). The charts stay
   *  shown. */
  chartAlone?: boolean;
  /** The plain bars at a stop of a model's window (the scrubber's); `atLive` is the
   *  last stop, where no outline of today's length is drawn. */
  renderBars: (bars: FlowModel, barStop: number, when: string, isLive: boolean, atLive: boolean) => ReactNode;
}

export function CombinedFlows({
  model,
  bars,
  from,
  busy,
  series,
  prices,
  failed,
  priceOnly = false,
  chartAlone = false,
  renderBars,
}: CombinedFlowsProps) {
  // A cut restored from the address bar puts the cursor on its day, which
  // is a stop of its own where the line has no point there. Days here are
  // absolute UTC days: a stop counts from `model.start`, which moves where a
  // page's model is rebuilt over more of the life (a Liquity fork's whole
  // history landing after its preload).
  const startDay = model.start / DAY_MS;
  // A closed position's chart ends at its close, and one whose balances of
  // today were not read at its last event: the live stop stands there
  // (ruling 14, rails-ops reference/lifetime-price-chart.md).
  const closed = endStop(model) != null;
  const closeAbs = startDay + model.lastDay;
  const stops = useMemo(() => combinedStops(model, series, from), [model, series, from]);
  const last = stops.length - 1;
  const [at, setAt] = useState(last);
  // A new series (the first read landing) puts the cursor at today, or on
  // the day a frozen cursor stands on (`keepDay`, kept below).
  const lastRef = useRef(last);
  lastRef.current = last;
  const stopsRef = useRef(stops);
  stopsRef.current = stops;
  const keepDay = useRef<number | null>(null);
  useEffect(() => {
    const keep = keepDay.current == null ? null : keepDay.current - model.start / DAY_MS;
    const i = keep == null ? -1 : stopsRef.current.findIndex((x) => !x.live && x.stop === keep);
    setAt(i >= 0 ? i : lastRef.current);
  }, [model, series, from]);
  // Collapsed, the events row and the steps stand alone and keep the cursor;
  // the figures, the bars and the charts hide.
  const { compact: compactView, toggle: viewToggle } = useContext(FlowsCompactContext);
  // Bars and the value line are drawn unless the chart stands alone.
  const noBars = priceOnly || chartAlone;
  // On a page with a pane the strip stands alone here and the bars and charts
  // are drawn in the pane's Chart tab (event-pane.tsx). A one-day life has the
  // price chart there and no strip.
  const pane = useEventPane();
  const split = pane != null && !chartAlone;
  /** The absolute day a stop stands for in the pane's glide; null today. */
  const paneDay = (i: number) => {
    const s = stops[Math.max(0, Math.min(last, i))];
    return !s || s.live ? null : startDay + s.stop;
  };
  // Beside a pane every move goes through the list: a press or a drag puts it
  // on the day at once, a step scrolls it there.
  const go = (i: number) => {
    if (split) pane.seek(paneDay(i), "drag");
    else setAt(Math.max(0, Math.min(last, i)));
  };
  const step = (i: number) => (split ? pane.seek(paneDay(i), "scroll") : go(i));
  const paneSlot = useEventPaneState((s) => s.slots.chart);
  const levelsAsk = useContext(FlowsLevelsAskContext);
  // A page whose Figures have a Risk tab draws the price chart there; on any
  // other it stays under the bars.
  const riskTab = useEventPaneState((s) => s.figureParts?.includes("risk") ?? false);
  const inRisk = split && !noBars && riskTab && (prices.length > 0 || levelsAsk != null);
  useLayoutEffect(() => {
    pane?.set({ riskChart: inRisk });
    return () => pane?.set({ riskChart: false });
  }, [pane, inRisk]);
  // While the page has the days alone there is nothing to draw bars from.
  const joined = split && !noBars && !model.daysOnly;
  // Over the timeline the chart is read and moves nothing: a press shows a
  // day's values until the event changes, and the scrubber stands at the foot
  // of the screen (event-pane.tsx).
  const over = useEventPaneState((s) => s.place === "over") && split;
  const scrubberSlot = useEventPaneState((s) => s.slots.scrubber);
  const eventShown = useEventPaneState((s) => (s.open ? s.card : null));
  const [readAt, setReadAt] = useState<number | null>(null);
  useEffect(() => setReadAt(null), [eventShown, stops, at]);
  const readDay = (i: number) => setReadAt((was) => (was === i ? null : i));
  const fitted = useBarsInView(joined && !over ? paneSlot : null, model.sideUnits ? 2 : 1);
  const valueHeight = over ? (model.sideUnits ? 2 * OVER_VALUE_MIN_H : OVER_VALUE_H) : fitted;
  useHeldCard(split ? paneSlot : null);
  const riskAsked = useEventPaneState((s) => s.riskAsked);
  const riskSlot = useEventPaneState((s) => s.slots.risk);
  const activitySlot = useEventPaneState((s) => s.slots.activity);
  const atNewest = useEventPaneState((s) => s.newest);
  const stopped = useEventPaneState((s) => s.stopped);
  const atOldest = useEventPaneState((s) => s.oldest || s.before !== false);
  const atOpening = useEventPaneState((s) => s.opening || s.before === "earlier");
  const dayUnread = useEventPaneState((s) => s.before === "reading" || s.before === "failed");
  const ticks = model.ticks;
  // Beside a pane, the days the timeline's filters leave an event on, once
  // every one is known: the others fade, and the steps go by these. Null
  // fades none.
  const found = useEventPaneState((s) => s.matches);
  const match = useMemo(
    () =>
      split && found && found !== "unread"
        ? new Set(model.ticks.filter((t) => found.has(startDay + t.day)).map((t) => t.day))
        : null,
    [split, found, model.ticks, startDay],
  );
  const stepStops = useMemo(
    () => (match ? stops.map((s) => (s.event && !match.has(s.stop) ? { ...s, event: false } : s)) : stops),
    [match, stops],
  );
  const paneTab = useEventPaneState((s) => s.tab);
  const compact = chartAlone || split ? false : compactView;
  const [lwAxis, setLwAxis] = useState<FlowsLwAxis | null>(null);
  const lwApi = useRef<FlowsLwApi | null>(null);
  const [lwLink, setLwLink] = useState<FlowsLwLink | null>(null);

  // On a page that ties the panel to its timeline, the day is the unit the
  // two share. A click on the strip freezes the cursor on a day; the chart and
  // the bars show it and the list is untouched. "Sync to chart" cuts the
  // list at the cursor's day close and brings that day's last card into
  // view; the cut stays where it is while the chart moves, until the button is
  // pressed again or the timeline chip's × clears it. A card's "View on
  // chart" freezes the cursor on its day from the other side. The back and
  // forward steps go by days with events. A second click on the frozen day,
  // Escape or the jump to today releases the freeze. A click on a segment
  // opens a short tip with its line, value and share.
  // The price chart alone stands apart from the timeline: no cursor for it
  // to follow, no card's "View on chart".
  const focusCtx = useFlowFocus();
  const focus = priceOnly ? null : focusCtx;
  const byDays = focus != null;
  const flowsKey = useContext(FlowsKeyNodeContext);
  const setSections = useContext(FlowsSectionsContext);
  useLayoutEffect(() => {
    setSections?.(true);
    return () => setSections?.(false);
  }, [setSections]);
  const [assetKey, setAssetKey] = useState<string | null>(null);
  const priced = prices.find((p) => p.key === assetKey) ?? prices[0] ?? null;
  const [frozen, setFrozen] = useState(false);
  useEffect(() => {
    if (!frozen) return;
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setFrozen(false);
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [frozen]);
  /** A click or a tap on the strip: freeze there, or release where the
   *  freeze already stands. */
  const tapStop = (i: number) => {
    if (frozen && i === at) {
      setFrozen(false);
      return;
    }
    go(i);
    setFrozen(true);
  };
  // The arrows step from event to event (a day's dot on the events row), on
  // every page; forward from the last event reaches today.
  // Beside a pane they go by the list's rows, as its count does.
  const stepBack = () => (split ? pane.step(-1) : step(eventStep(stepStops, at, -1)));
  const stepOn = () => (split ? pane.step(1) : step(eventStep(stepStops, at, 1)));
  const committed = stops[Math.min(at, last)];
  const committedEnd = committed
    ? committed.live
      ? Number.MAX_SAFE_INTEGER
      : dayStart(model, committed.stop) + 86_399
    : Number.MAX_SAFE_INTEGER;
  const committedWord =
    committed && !committed.live
      ? dayStamp(dayStart(model, committed.stop))
      : dayStamp(closed ? closeAbs * 86_400 : Date.now() / 1000);
  useEffect(() => {
    focus?.store.set({ cursor: { endTs: committedEnd, word: committedWord, live: !!committed?.live } });
  }, [focus?.store, committedEnd, committedWord, committed?.live]);
  // Read by the series effect above in the next commit, so it holds the
  // stop the cursor was last put on. Only a move or a freeze writes it: in a
  // commit whose stops changed, `at` is still the old list's index until that
  // effect moves it.
  const tracked = useRef({ at, frozen, stops });
  useEffect(() => {
    const prev = tracked.current;
    tracked.current = { at, frozen, stops };
    if (prev.stops !== stops || (prev.at === at && prev.frozen === frozen)) return;
    keepDay.current = frozen && committed && !committed.live ? startDay + committed.stop : null;
  });
  // The frozen day, stated in the shared store.
  const frozenDay =
    frozen && committed
      ? committed.live && closed
        ? closeAbs
        : Math.floor((committed.live ? Date.now() / 1000 : committedEnd) / 86_400)
      : null;
  useEffect(() => {
    if (focus && focus.store.get().frozenDay !== frozenDay) focus.store.set({ frozenDay });
  }, [focus, frozenDay]);
  useEffect(() => () => focus?.store.set({ cursor: null, frozenDay: null }), [focus?.store]);
  // "Timeline follows the chart" (ui-jobs 305): the timeline reads the
  // cursor itself (`timelineCut`), and the stored cut, which the address bar
  // carries, is the day the cursor is frozen on, kept level here; a cut from
  // the address bar still putting the cursor on its day is left standing.
  const follow = useFlowFocusState((s) => s.follow);
  const restoring = useFlowFocusState((s) => s.restore != null);
  useEffect(() => {
    if (!focus || !follow || restoring || restoreTo.current != null) return;
    const want = frozen && committed && !committed.live ? committedEnd : null;
    if ((focus.store.get().rewind?.endTs ?? null) === want) return;
    focus.store.set({ rewind: want == null ? null : { endTs: want, word: committedWord } });
  });
  const move = useFlowFocusState((s) => s.move);
  const moved = useRef<number | null>(null);
  useEffect(() => {
    if (!focus || !move || moved.current === move.n) return;
    moved.current = move.n;
    const i = stopForDay(stops, Math.floor(move.ts / 86_400) - model.start / DAY_MS);
    if (i != null) {
      setAt(i);
      setFrozen(!move.free);
    }
  }, [focus, move, stops, model.start]);
  // A cut restored from the address bar (`useRewindParam`): the cursor goes
  // to its day's close, frozen there.
  const restore = useFlowFocusState((s) => s.restore);
  const restored = useRef<number | null>(null);
  const restoreTo = useRef<number | null>(null);
  useEffect(() => {
    if (!focus || !restore || restored.current === restore.n) return;
    const day = Math.floor(restore.endTs / 86_400);
    const stop = day - model.start / DAY_MS;
    // A model that does not reach the day yet (a preload's) waits for the
    // one that does.
    if (stop < 0 || stop >= model.liveStop) return;
    restored.current = restore.n;
    // Taken once: a panel mounted later starts at today.
    focus?.store.set({ restore: null });
    restoreTo.current = day;
    keepDay.current = day;
    setFrozen(true);
  }, [focus, restore, model.start, model.liveStop]);
  useEffect(() => {
    const to = restoreTo.current == null ? null : restoreTo.current - startDay;
    if (to == null) return;
    const i = stopForDay(stops, to);
    if (i == null) return;
    restoreTo.current = null;
    setAt(i);
  }, [stops, restore]);

  const cur: CombinedStop = stops[Math.min(at, last)];
  // The axis's last day: today, or a closed position's close day.
  const today = axisEndDay(model, series?.today ?? startDay + model.liveStop);
  const curDay = cur.live ? today : startDay + cur.stop;
  const paneAt = useEventPaneState((s) => s.at);
  // With a market note chosen the charts are read where its figures are
  // (lib/shared/note-moment.ts), which can be the day before the note's: the
  // scrubber stays on the note's.
  const note = useNoteRead(split && !noBars, curDay);
  const noteStop = note?.day == null ? null : stopForDay(stops, note.day - startDay);
  /** The day pressed, over the timeline. */
  const pressed = over && readAt != null && stops[readAt] ? readAt : null;
  /** The stop the chart is read at. */
  const read: CombinedStop = stops[pressed ?? noteStop ?? -1] ?? cur;
  const noClose = pressed == null ? (note?.noClose ?? null) : null;
  const barOn = read.barStop != null && read.barStop >= 0 ? read.barStop : null;
  const close = combinedAt(model, bars, { stop: read.stop, barStop: barOn });
  // In a pane the selected event's position stands in place of the day's,
  // on its day, once read (chart-after.tsx); not while another day is pressed.
  const paneAfter = useEventPaneState((s) => s.after);
  const eventAfter =
    split && paneAfter && isAt(paneAfter, paneAt) && Math.floor(paneAfter.ts / 86_400) === curDay ? paneAfter : null;
  const after = read === cur ? eventAfter : null;
  const afterSides = after?.read.status === "ready" ? after.read.sides : null;
  const withAfter = <T extends Pick<ReturnType<typeof combinedAt>["head"], "collateral" | "debt">>(s: T): T =>
    afterSides
      ? {
          ...s,
          collateral: sideAfter(s.collateral, afterSides.collateral.usd),
          ...(afterSides.debt ? { debt: sideAfter(s.debt, afterSides.debt.usd) } : {}),
        }
      : s;
  const readHead = withAfter(close.head);
  const head = read === cur ? readHead : combinedAt(model, bars, { stop: cur.stop, barStop: null }).head;
  const barState = close.bars && withAfter(close.bars);
  const dayAssets = useMemo(() => assetsAt(model, read.stop), [model, read.stop]);
  const assets = useMemo(
    () =>
      afterSides
        ? {
            ...dayAssets,
            held: (["collateral", "debt"] as const).flatMap((side) =>
              (afterSides[side]?.assets ?? []).map((a) => ({
                side,
                symbol: a.symbol,
                amount: a.amount,
                usd: a.usd ?? 0,
                ...(a.usd == null ? { unpriced: true as const } : {}),
              })),
            ),
          }
        : dayAssets,
    [dayAssets, afterSides],
  );
  const barsAfter = useMemo(
    () =>
      after && afterSides
        ? {
            sides: afterSides,
            at: `right after ${after.tx == null ? "the group\u2019s last event" : (after.read.status === "ready" && after.read.of) || "this event"}, ${dayStamp(after.ts)}, ${formatTimestamp(after.ts)}`,
          }
        : null,
    [after, afterSides],
  );
  const hasDebt = model.buckets.some((b) => b.side === "debt");
  const closeDay = dayStamp(dayStart(model, model.lastDay));
  const lastPoint = lastPointWords(model, Date.now() / 1000);
  // The last stop of a closed life, in the family's word where it has one.
  const closeWord = lastPoint.word;
  const dateText = head.isLive ? lastPoint.value : dayStamp(dayStart(model, cur.stop));
  const when = head.isLive ? lastPoint.when : `the end of ${dateText}`;
  // The readout states the date alone (Miles, 1 Oct 2026).
  const dateLine = head.isLive ? lastPoint.date : dateText;
  const liveReceipts = head.isLive && !closed;
  // The same two at the stop the chart is read at, for the bars and the scale.
  const readDate = dayStamp(dayStart(model, read.stop));
  const readWhen = readHead.isLive ? lastPoint.when : `the end of ${readDate}`;
  const readLive = readHead.isLive && !closed;
  const outside = barState == null;
  // What the headline's figure and the bar under it rest on that the page
  // could not read, for the headline's mark.
  const partialOf = (side: "collateral" | "debt") =>
    partialAt(model, readHead.isLive ? model.liveStop : read.stop, side);
  const windowDay = dayStamp(dayStart(model, from));
  // Outside the window the bars hold the window's first day, greyed.
  const barStop = barOn ?? 0;
  const barAssets = useMemo(() => assetsAt(bars, barStop), [bars, barStop]);
  const tickHere = !cur.live ? ticks.find((t) => t.day === cur.stop) : undefined;
  // What an open segment panel reads: the date in words and the cursor's
  // steps, so the panel restates its figures as the cursor moves.
  const cursor = useMemo(
    () => ({
      at: readHead.isLive ? lastPoint.at : `at ${readDate}`,
      prev: stepBack,
      next: stepOn,
      canPrev: eventStep(stepStops, at, -1) !== at,
      canNext: at < last,
      live: !outside,
    }),
    // `go` closes over `last`, listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lastPoint.at, readHead.isLive, readDate, at, last, outside, byDays, stops, stepStops],
  );

  const [stripRef, w] = useWidth();
  const span = axisSpanDays(startDay, today);
  const lineScale = useMemo(() => flowLineScale(model, series), [model, series]);
  const priceScales = useMemo(() => {
    return new Map(prices.map((p) => [p.key, priceLineOf(p, startDay, today)]));
  }, [prices, startDay, today]);
  // Beside a pane a price with no line to draw is said in words.
  const alone = useMemo(
    () => (split && priced ? lineLess(priced, priceScales.get(priced.key)!.pieces, startDay, today) : null),
    [split, priced, priceScales, startDay, today],
  );
  // Beside a pane the charts' figures are labels on their scales: every
  // text they can read, for the scale's width.
  const [levelOn, setLevelOn] = useState(true);
  const labelTexts = useMemo(() => {
    if (!split) return [];
    const longest = new Map<number, string>();
    if (!noBars)
      for (const side of ["collateral", "debt"] as const)
        for (const p of lineScale.points) {
          const t = formatFlowUsd(p[side] ?? 0, unitOf(model, side));
          longest.set(t.length, t);
        }
    if (!priced || inRisk || alone) return [...longest.values()];
    const { pieces, level } = priceScales.get(priced.key)!;
    for (const v of [...pieces.solid.flat(), ...pieces.dotted.flat(), ...pieces.flat.flat(), ...level].map(
      (p) => p[1],
    )) {
      const t = scaleText(priced, v);
      longest.set(t.length, t);
    }
    return [...longest.values()];
  }, [split, priced, priceScales, noBars, lineScale, model, inRisk, alone]);
  // While the charts are shown, the HTML under and over the chart (the events
  // row, the tips, the stems) takes the chart's axis, which zooms and pans;
  // hidden, or before the chart is drawn, the whole life's.
  // A chart standing alone with no price to draw keeps its events row only.
  const shown =
    (!compact || noBars) &&
    !(chartAlone && prices.length === 0) &&
    (!split || (paneSlot != null && (over || paneTab === "chart" || paneTab === "activity")));
  const chartAxis = shown ? lwAxis : null;
  const wholeAxis = useMemo(() => lifeAxis(w, startDay, span), [w, startDay, span]);
  const xClose = (day: number) => (chartAxis ? chartAxis.xClose(day) : wholeAxis(Math.min(day, today)));
  const rowW = chartAxis ? chartAxis.plotW : w;
  const xStop = (s: CombinedStop) => xClose(s.live ? today : startDay + s.stop);
  const atStop = stops.length ? read : undefined;
  const showPrice = priced != null;
  const lineReady = lineScale.points.length > 0;
  const ready = lineReady || showPrice;
  const cx = ready && atStop ? xStop(atStop) : rowW;
  // The Redemptions chart is read at a day of its own (ui-jobs 1233): a press or a
  // drag there moves its line and its figures alone, until an event is chosen.
  const [reachDay, setReachDay] = useState<number | null>(null);
  const chosenCard = useEventPaneState((s) => s.card);
  useEffect(() => setReachDay(null), [chosenCard, curDay]);
  useEffect(() => {
    if (reachDay == null) return;
    // The chosen row pressed again changes nothing in the pane.
    const onRow = (e: globalThis.MouseEvent) => {
      if ((e.target as Element).closest?.("[data-pane-list] [data-pane-at]")) setReachDay(null);
    };
    document.addEventListener("click", onRow);
    return () => document.removeEventListener("click", onRow);
  }, [reachDay]);
  useEffect(() => {
    if (reachDay != null) lwApi.current?.reveal(reachDay);
  }, [reachDay]);
  const reachStop = reachDay == null ? null : stopForDay(stops, reachDay - startDay);
  const pickReach = (i: number) => {
    const s = stops[Math.max(0, Math.min(last, i))];
    if (s) setReachDay(s.live ? today : startDay + s.stop);
  };
  const dim = ready && atStop != null && !atStop.live;
  const cursorDay = read.live ? today : startDay + read.stop;
  const cursorPrice = priced ? (priceReadout(priced, cursorDay, model.gapDays)?.point[1] ?? null) : null;
  const cursorLevel = priced ? (levelAt(priced, cursorDay)?.[1] ?? null) : null;
  const cursorWarn = priced?.warn ? (levelAt(priced, cursorDay, "warn")?.[1] ?? null) : null;
  // A cursor that leaves the chart's window brings the window to it (a step,
  // a drag at an edge, a card's "View on chart", a restored link).
  useEffect(() => {
    if (chartAxis && !split) lwApi.current?.reveal(cursorDay);
    // The axis changing (a zoom) moves no cursor, so reveals nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursorDay, chartAxis != null]);
  // Beside a pane the cursor runs with the list's scroll (pane-scroll.tsx).
  // Each frame writes the light parts to the page: the chart's cursor, dots and
  // labels. The figures, the bars and the
  // words follow in a render, COMMIT_MS apart at most.
  const valuesAt = useMemo(() => {
    const seen = new Map<number, FlowsLwDots>();
    return (day: number): FlowsLwDots => {
      let v = seen.get(day);
      if (!v) {
        const stop = day >= today ? model.liveStop : Math.max(0, day - startDay);
        const h = combinedAt(model, bars, { stop, barStop: null }).head;
        v = {
          collateral: figureOf(h.collateral),
          debt: figureOf(h.debt),
          price: priced ? (priceReadout(priced, day, model.gapDays)?.point[1] ?? null) : null,
          level: priced ? (levelAt(priced, day)?.[1] ?? null) : null,
          warn: priced?.warn ? (levelAt(priced, day, "warn")?.[1] ?? null) : null,
        };
        seen.set(day, v);
      }
      return v;
    };
  }, [model, bars, priced, today, startDay]);
  /** The last moment drawn, which a zoomed chart's window moves with. */
  const drawnDay = useRef<number | null>(null);
  /** The moment the charts are drawn at for one of the pane's: the day they are
   *  read at while the scrubber rests on its own, null at today. */
  const drawnAt = (moment: number | null) =>
    pressed != null || (noteStop != null && Math.min(moment ?? today, today) === curDay)
      ? read.live
        ? null
        : cursorDay
      : moment;
  const drawGlide = () => {
    if (!split) return;
    const { day: moment, by } = pane.glide();
    const g = drawnAt(moment);
    const day = g ?? today;
    const was = drawnDay.current;
    drawnDay.current = day;
    if (!chartAxis || !lwApi.current) return;
    const { from, to } = lwApi.current.view();
    const wide = chartAxis.bounds.t1 - chartAxis.bounds.t0;
    if (to - from < wide - 86_400 && was != null && was !== day) {
      if (by === "drag") lwApi.current.reveal(Math.round(day));
      else {
        // The window moves with the moment, and one off its middle (a drag, a
        // pan by hand) eases back to it, never leaving the moment outside.
        const span = (to - from) / 86_400;
        const off = ((from + to) / 2 / 86_400 - 1 - was) * 0.85;
        lwApi.current.showSpan(span, day + Math.max(-span * 0.4, Math.min(span * 0.4, off)), true);
      }
    }
    const lo = Math.floor(day);
    const a = valuesAt(lo);
    const b = day > lo ? valuesAt(lo + 1) : a;
    const mix = (p: number | null, q: number | null) => (p == null || q == null ? p : p + (q - p) * (day - lo));
    const line = noClose
      ? { collateral: null, debt: null }
      : { collateral: mix(a.collateral, b.collateral), debt: mix(a.debt, b.debt) };
    lwApi.current.glide(day, g != null, {
      ...(afterSides && lo === cursorDay ? { ...dotsAfter(afterSides), line } : line),
      price: mix(a.price, b.price),
      level: mix(a.level, b.level),
      warn: mix(a.warn, b.warn),
    });
  };
  const drawGlideRef = useRef(drawGlide);
  drawGlideRef.current = drawGlide;
  // A render puts the committed day's places back; the moment is drawn again.
  useLayoutEffect(() => drawGlideRef.current());
  useEffect(() => drawGlideRef.current());
  useEffect(() => {
    if (!split) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let last = 0;
    const commit = () => {
      timer = null;
      last = performance.now();
      const g = pane.glide().day;
      const s = stopsRef.current;
      const i = g == null ? s.length - 1 : stopForDay(s, Math.floor(g) - startDay);
      setAt(i ?? 0);
    };
    const off = pane.onGlide(() => {
      drawGlideRef.current();
      if (timer == null) timer = setTimeout(commit, Math.max(0, last + COMMIT_MS - performance.now()));
    });
    commit();
    return () => {
      off();
      if (timer != null) clearTimeout(timer);
    };
  }, [split, pane, startDay, stops]);
  const sliderLabel = `Date, by day: moves the ${over ? "bars" : "headlines and the bars"}`;
  /** The stop under a pointer's x: on the chart, the day whose span holds
   *  the moment there, at any zoom; before the chart is drawn, the stop whose
   *  close is nearest on the whole life's axis. */
  const stopAtPx = (px: number): number | null => {
    if (!chartAxis) return nearestStopAt(stops.map(xStop), px);
    const stop = chartAxis.dayAt(px) - startDay;
    if (stop <= 0) return 0;
    return stopForDay(stops, stop) ?? nearestStop(stops, stop);
  };

  const valueText = tickHere?.kinds.length ? `${dateLine}: ${tickHere.kinds.join(", ")}` : dateLine;
  const cursorWord = cur.live ? lastPoint.word : dayStamp(dayStart(model, cur.stop));
  // The day the chart is read at where it is another than the event's, and the
  // slider's stop, from which the keys go on.
  const readWord =
    read === cur && (noteStop == null || stops[noteStop] === cur) ? null : read.live ? lastPoint.word : readDate;
  const readStop = readWord != null ? (pressed ?? noteStop ?? Math.min(at, last)) : Math.min(at, last);
  const dateProps: CursorDateProps = {
    word: cursorWord,
    byDays,
    follow,
  };
  // The newest day the timeline's filters leave, where they leave the close out.
  const lastMark = match?.size ? Math.max(...match) : model.lastDay;
  const closeHidden = closed && lastMark < model.lastDay;
  // The steps, on the date over the events row: the previous and next day with
  // events, or the opening and today.
  const steps = (
    <span className="pointer-events-auto flex items-center" data-flow-controls="" data-anatomy="F5">
      <EventSteps
        back={{
          name: "Previous event",
          end: `the opening, ${dayStamp(dayStart(model, 0))}`,
          more: split ? !atOldest : eventStep(stepStops, at, -1) !== at,
          moreEnd: split ? !atOpening : undefined,
          step: stepBack,
          toEnd: () => (split ? pane.step("oldest") : step(0)),
        }}
        on={{
          name: "Next event",
          end: nextEnd({
            today: !closed,
            hides: closeHidden ? "filter" : null,
            day: closeHidden ? dayStamp(dayStart(model, lastMark)) : closeDay,
            close: lastPoint.kind === "event" ? lastPoint.step : closeWord.toLowerCase(),
          }),
          more: split ? !atNewest && !dayUnread && !stopped : !cur.live || frozen,
          moreEnd: split ? !atNewest : undefined,
          // Frozen on the last stop, the step lets it go.
          step: !split && cur.live ? () => setFrozen(false) : stepOn,
          toEnd: () => {
            step(last);
            setFrozen(false);
          },
        }}
      />
    </span>
  );
  // Each side's headline, on its own line over its bar, the bars' "?" at the
  // first one's right end.
  // The bars' how-to-read names the second bar's hue where a page set one.
  const hues = useFlowHues();
  const barsHelp = useMemo(
    () =>
      hues.debt.name === DEFAULT_HUES.debt.name && !model.secondHeld
        ? BARS_HELP
        : lifetimeFlowsBarsContent({
            collateral: { hue: hues.collateral.name, label: labelWord(model, "collateral", model.labels.collateral) },
            debt: { hue: hues.debt.name, label: labelWord(model, "debt", model.labels.debt) },
          }),
    [hues, model],
  );
  const oldPrice = <OldPriceLabel note={readHead.isLive ? null : oldPriceAt(model, read.stop)} />;
  const bareHeadline = (side: "collateral" | "debt") => (
    <Headline
      side={side}
      st={head[side]}
      model={model}
      when={when}
      isLive={liveReceipts}
      assets={assets}
      partial={partialOf(side)}
    />
  );
  const iconsWidth = useMemo(() => (split ? sideIconsWidth(model) : 0), [split, model]);
  const icons = (side: "collateral" | "debt") => (
    <SideIcons
      side={side}
      model={model}
      stop={read.stop}
      assets={assets}
      partial={partialOf(side)}
      width={iconsWidth}
    />
  );
  const heads = split
    ? { collateral: icons("collateral"), debt: icons("debt") }
    : {
        collateral: (
          <div className="mb-1.5 flex items-center justify-between gap-3" data-flow-headline-row="collateral">
            {bareHeadline("collateral")}
            <SectionHelp content={barsHelp} name="the bars" anatomy="F16" extra={flowsKey} />
          </div>
        ),
        ...(hasDebt
          ? {
              debt: (
                <div className="mb-1.5 mt-4" data-flow-headline-row="debt">
                  {bareHeadline("debt")}
                </div>
              ),
            }
          : {}),
      };
  // The protocol's changes inside the life, a marker a day (ruling 10).
  const changeDays = useMemo(() => changesByDay(model.changes, startDay, today), [model.changes, startDay, today]);
  const flows = useMemo(() => (joined ? dayFlows(model) : null), [joined, model]);
  const debtHue = hues.debt.name === "Violet" ? "Violet" : "Green";
  const marks = useMemo(() => eventsHelp(model, hasDebt, changeDays, debtHue), [model, hasDebt, changeDays, debtHue]);
  const priceBrief = priced
    ? {
        health: !!priced.health,
        symbol: priced.asset.symbol,
        level: priced.level != null,
        ...(priced.help ? { help: priced.help } : {}),
        ...(priced.name ? { name: priced.name } : {}),
      }
    : null;
  const eventsOnlyHelp = lifetimeFlowsStackContent({ events: marks, charts: null });
  const leaves = useMemo(
    () => [...model.unsure.keys(), model.liveStop].map((s) => leavesAt(model, s, "collateral")).find((x) => x != null),
    [model],
  );
  const stackHelp = lifetimeFlowsStackContent({
    events: marks,
    underBars: joined,
    charts: {
      value: true,
      price: inRisk || alone ? null : priceBrief,
      unit: lineUnitWords(model),
      line: valueLineWords(model),
      ...(model.unseenDebt ? { atLeast: model.unseenDebt.why } : {}),
      ...(leaves ? { leaves } : {}),
      ...(model.activity && !split ? { activity: model.activity.help } : {}),
    },
  });
  const readsAfter = useContext(ReadAfterContext) != null;
  // The bars stand over the charts in the pane, under one "?".
  const barsHelpInPane: LearnMoreContent = {
    ...stackHelp,
    title: "How to read the bars and charts",
    details: [
      {
        bold: "The bars",
        text: model.sideUnits ? `${barsHelp.intro} ${OWN_TOKENS}` : barsHelp.intro,
      },
      ...(joined
        ? [
            {
              bold: "Each day's bars",
              text: over
                ? `in the panel at the foot of the screen: ${barsWords(hasDebt, model.secondHeld).toLowerCase()}. Days close together share a bar, and events close together share a mark.`
                : `${barsWords(hasDebt, model.secondHeld)}. Days close together share a bar. A mark can stand for several events: hover over it or press it for all of them.`,
            },
          ]
        : []),
      ...(stackHelp.details ?? []),
      ...(readsAfter ? afterHelp(model, hasDebt) : []),
    ],
  };
  const paneHelp = over ? readAloneHelp(barsHelpInPane) : barsHelpInPane;
  const priceHelp = lifetimeFlowsStackContent({ events: null, charts: { value: false, price: priceBrief } });
  const priceOnlyHelp = over ? readAloneHelp(priceHelp) : priceHelp;
  const aloneHelp = lifetimeFlowsStackContent({ events: marks, charts: { value: false, price: priceBrief } });

  const heldAlone = hasDebt ? null : heldAloneWords(readHead.collateral.bar[0]);

  const barsBlock = (
    <div className="relative" data-flow-combined-bars={outside ? "outside" : "inside"} data-anatomy="F3">
      {!split && oldPrice}
      <div
        className={outside || noClose ? "pointer-events-none opacity-35 grayscale" : undefined}
        aria-hidden={outside || noClose != null || undefined}
        {...(outside || noClose ? { inert: true } : {})}
      >
        <FlowsAfterContext.Provider value={outside ? null : barsAfter}>
          <FlowBarsHeadsContext.Provider value={heads}>
            {busy ? (
              <Rescaled
                model={bars}
                s={barState ?? combinedAt(model, bars, { stop: from, barStop: 0 }).bars!}
                hasDebt={hasDebt}
                when={readWhen}
                isLive={readLive}
                assets={barAssets}
                headlines={false}
                outline={!read.live}
              />
            ) : (
              renderBars(bars, barStop, readWhen, readLive, read.live)
            )}
          </FlowBarsHeadsContext.Provider>
        </FlowsAfterContext.Provider>
        {/* Bars in two tokens that nothing prices in each other (Frankencoin,
            PWN, a Polaris deposit): each fills to its own largest figure. */}
        {model.sideUnits && !split && (
          <p className="mt-2 text-xs text-rb-500" data-flow-own-tokens="">
            {OWN_TOKENS}
          </p>
        )}
      </div>
      {outside && (
        <p
          className="absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap rounded-md border border-rb-200 bg-raised px-2 py-1 text-xs font-medium text-rb-500 shadow-sm dark:border-rb-700"
          data-flow-outside-window=""
        >
          Before the bars&rsquo; window, {windowDay}
        </p>
      )}
      {noClose && !outside && (
        <p
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-md border border-rb-200 bg-raised px-2 py-1 text-xs font-medium text-rb-500 shadow-sm dark:border-rb-700"
          data-flow-no-close=""
          data-anatomy="F3.4"
        >
          {noClose}
        </p>
      )}
      {/* On one bar: over two it would cover the other. */}
      {heldAlone && !noClose && !outside && (
        <p
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 max-w-full truncate rounded-md border border-rb-200 bg-raised px-2 py-1 text-xs font-medium text-rb-500 shadow-sm dark:border-rb-700"
          data-flow-held-alone=""
          data-anatomy="F3.5"
        >
          {heldAlone.short}
          {heldAlone.rest && <span className="max-sm:hidden">{heldAlone.rest}</span>}
        </p>
      )}
    </div>
  );

  /** A side's figure at the cursor, a label on the value scale. */
  const leavesHere = readHead.collateral.bar[0]?.leaves;
  const valueLabel = (side: "collateral" | "debt") => {
    if (noClose)
      return (
        <span
          className={`${SCALE_LABEL} ${side === "collateral" ? "bg-blue-600" : "bg-[var(--flow-debt-label,var(--color-green-700))]"}`}
          data-value-readout={side}
          data-prov-exempt=""
        >
          <span className="sr-only">{model.labels[side]} </span>
          {NO_FIGURE}
        </span>
      );
    const st = readHead[side];
    const unit = unitOf(model, side);
    return (
      <span
        className={`${SCALE_LABEL} ${side === "collateral" ? "bg-blue-600" : "bg-[var(--flow-debt-label,var(--color-green-700))]"}`}
        data-value-readout={side}
      >
        <Prov
          className="block"
          info={
            afterSides?.[side]
              ? withNote(afterSides[side].prov, flowNotes(model).of(side).total("event"))
              : withNote(
                  flowSegmentProv(st.bar[0], wordSide(model, side), readWhen, readLive, model.daily, unit, (u) =>
                    formatFlowUsd(u, unit),
                  ),
                  flowNotes(model).segment(st.bar[0], side, readWhen, readLive),
                )
          }
        >
          <span className="sr-only">
            {model.labels[side]} {st.bar[0]?.atLeast && "at least "}
          </span>
          {formatFlowUsd(shownNow(st), unit)}
        </Prov>
      </span>
    );
  };
  const barsAndChartsHelp = (
    <SectionHelp content={paneHelp} name="the bars and charts" anatomy="F7.1" extra={flowsKey} />
  );
  const chartsNode = (
    <div className={shown ? "relative" : "hidden"} data-flows-charts={noBars ? "price" : "value"}>
      {/* Over the timeline the bars are the chart's key, and hold its "?". */}
      {!over && (
        <div className={split && !priceOnly ? "flex min-h-8 items-center justify-between gap-3" : undefined}>
          <LwRanges axis={chartAxis} api={lwApi} span={span} cursorDay={cursorDay} centre={split} />
          {split && !priceOnly && (
            <span className="ml-auto flex items-center gap-2">
              {/* Over the pane's charts one "?" explains the bars too. */}
              {oldPrice}
              {barsAndChartsHelp}
            </span>
          )}
        </div>
      )}
      {!lineReady && !noBars && (
        <p className="pointer-events-none absolute inset-x-0 top-10 text-center text-xs text-rb-500">
          {failed ? "The line could not be read. Reload to try again." : "Reading the line…"}
        </p>
      )}
      {/* A debt the events do not show is not in the line. Above the plot, clear of its lines and dots; its
          room is held while the line is read. */}
      {model.unseenDebt && hasDebt && !noBars && (
        <p
          className={`flex items-center gap-1.5 text-[10px] font-semibold leading-none text-[var(--flow-debt-label,var(--color-green-700))] dark:text-[var(--flow-debt,var(--color-green-400))] ${lineReady ? "" : "invisible"}`}
          data-flow-line-at-least=""
          data-anatomy="F4.3"
        >
          <span aria-hidden className="h-0.5 w-3 rounded-full bg-current" />
          At least this much {model.labels.debt.toLowerCase()}
        </p>
      )}
      {/* The same for a part of the collateral left out, on the days that leave one out. */}
      {leaves && !noBars && (
        <p
          className={`flex items-center gap-1.5 text-[10px] font-semibold leading-none text-blue-600 dark:text-blue-400 ${lineReady && leavesHere ? "" : "invisible"}`}
          data-flow-line-without=""
          data-anatomy="F4.3"
        >
          <span aria-hidden className="h-0.5 w-3 rounded-full bg-current" />
          Without {(leavesHere ?? leaves).what}
        </p>
      )}
      <StripSlider
        stops={stops}
        at={readStop}
        valueText={readWord ?? valueText}
        onPick={over ? readDay : go}
        hand={over ? "read" : undefined}
        freeze={byDays && !split ? { frozen, onTap: tapStop } : null}
        ariaLabel={priced ? `${sliderLabel}, over the ${priced.asset.symbol} price` : sliderLabel}
        nearestAt={(px) => (readWord != null && onLine(px, cx) ? readStop : stopAtPx(px))}
        edge={chartAxis ? chartAxis.plotW : null}
        priceOnly={noBars}
      >
        <LifetimeFlowsLw
          model={model}
          scale={lineScale}
          hasDebt={hasDebt}
          value={noBars ? null : model.sideUnits ? "split" : "one"}
          valueHeight={valueHeight ?? undefined}
          stem={!joined}
          axisDay={readWord != null}
          priced={inRisk || alone ? null : priced}
          priceScale={priced && !inRisk && !alone ? priceScales.get(priced.key)! : null}
          startDay={startDay}
          today={today}
          span={span}
          cursorDay={cursorDay}
          dim={dim}
          at={{
            collateral: noClose ? null : figureOf(readHead.collateral),
            debt: noClose ? null : figureOf(readHead.debt),
            price: cursorPrice,
            level: cursorLevel,
            warn: cursorWarn,
            line: afterSides && { collateral: figureOf(close.head.collateral), debt: figureOf(close.head.debt) },
          }}
          windowFrom={from > 0 ? startDay + from : null}
          shown={shown}
          onAxis={setLwAxis}
          apiRef={lwApi}
          onLink={setLwLink}
          scaleLabels={
            split
              ? {
                  value: {
                    collateral: valueLabel("collateral"),
                    ...(hasDebt ? { debt: valueLabel("debt") } : {}),
                  },
                  price: priced && (
                    <PriceScaleLabel s={priced} day={cursorDay} gapDays={model.gapDays} isLive={read.live && !closed} />
                  ),
                  level: priced && <LevelScaleLabel s={priced} day={cursorDay} isLive={read.live && !closed} />,
                  texts: labelTexts,
                  levelOn,
                }
              : null
          }
          tip={
            inRisk || alone ? null : split && priced ? (
              <PriceLinesHeading
                series={prices}
                selected={priced}
                onPick={setAssetKey}
                day={cursorDay}
                gapDays={model.gapDays}
                levelOn={levelOn}
                onLevel={() => setLevelOn((v) => !v)}
              />
            ) : priced ? (
              <PriceHeading
                help={priceOnly ? <SectionHelp content={priceOnlyHelp} name="the price chart" anatomy="F19.7" /> : null}
                series={prices}
                selected={priced}
                onPick={setAssetKey}
                day={cursorDay}
                gapDays={model.gapDays}
                isLive={cur.live && !closed}
                x={cx}
                w={rowW}
                placed={chartAxis != null}
              />
            ) : null
          }
        />
        {(over || readWord) && <DayOnAxis day={readWord} x={cx} w={rowW} />}
      </StripSlider>
    </div>
  );
  const eventDay = paneAt && Math.min(Math.floor(paneAt.to / 86_400), today);
  const away = eventDay != null && eventDay !== curDay && eventDay >= startDay;
  const priceWord = readWord ?? (eventDay != null && eventDay !== curDay ? cursorWord : null);
  // Protocol activity: its own chart on the chart's time axis, while the
  // charts are shown.
  const placeLine = split ? (
    <PlaceLine
      drawnBy="strip"
      word={cursorWord}
      day={cur.live ? null : curDay}
      start={startDay}
      last={closed || lastPoint.kind === "event" ? Math.floor(dayStart(model, model.lastDay) / 86_400) : null}
      after={
        eventAfter?.read.status === "reading"
          ? "reading"
          : eventAfter &&
            (eventAfter.read.status === "none"
              ? { why: noneWords(eventAfter.read, model) }
              : {
                  why: null,
                  of: eventAfter.read.of,
                  without: eventAfter.read.sides.collateral.without,
                })
      }
      away={away}
      chartShows={noClose ?? (readWord && chartShows(readWord))}
      priceShows={priceWord && chartShows(priceWord)}
      chartsMark={over && !priceOnly && !readHead.isLive && oldPriceAt(model, read.stop) ? oldPrice : null}
      steps={steps}
    />
  ) : null;
  const scrubber = joined && flows && (
    <MarksStrip
      since={model.sinceUnread}
      ticks={ticks}
      match={match}
      startDay={startDay}
      today={today}
      day={cur.live ? null : curDay}
      changeDays={changeDays}
      stops={stepStops}
      at={Math.min(at, last)}
      span={span}
      axis={over ? null : chartAxis}
      plotW={over ? null : (lwAxis?.plotW ?? null)}
      valueText={valueText}
      onPick={go}
      flows={flows}
      rows={barRows(model, hasDebt, lineScale.axisLabel)}
      low={prices.length > 0 && !inRisk && !alone}
      words={barsWords(hasDebt, model.secondHeld)}
      docked={over}
    />
  );
  const reachNode = model.activity?.reach && split && shown && !priceOnly && (
    <RedemptionReachChart
      activity={model.activity}
      link={lwLink}
      startDay={startDay}
      today={today}
      cursorDay={reachDay ?? curDay}
      dim={(reachDay ?? curDay) < today}
      isLive={!closed && (reachDay ?? curDay) >= today}
      apart={reachDay != null}
      onEvent={(id) => {
        setReachDay(null);
        // Full screen stands over the timeline it lands on.
        pane.set({ full: false });
        pane.choose(id);
      }}
      frame={(plot, dayAt) => (
        <StripSlider
          stops={stops}
          at={Math.min(reachStop ?? at, last)}
          valueText={dayStamp((reachDay ?? curDay) * 86_400)}
          onPick={pickReach}
          hand={over ? "read" : undefined}
          freeze={null}
          ariaLabel="Date, by day: moves this chart's line and its figures"
          nearestAt={(px) => {
            const day = dayAt(px);
            return day == null ? null : (stopForDay(stops, Math.max(0, day - startDay)) ?? null);
          }}
          edge={chartAxis ? chartAxis.plotW : null}
          priceOnly={false}
          apart
        >
          {plot}
        </StripSlider>
      )}
    />
  );
  const activityNode =
    reachNode ||
    (model.activity && shown && !priceOnly && (
      <ProtocolActivityChart
        activity={model.activity}
        link={lwLink}
        startDay={startDay}
        today={today}
        cursorDay={cursorDay}
        dim={dim}
        isLive={read.live && !closed}
        alone={split}
        frame={(plot) => (
          <StripSlider
            stops={stops}
            at={Math.min(at, last)}
            valueText={valueText}
            onPick={over ? readDay : go}
            hand={over ? "read" : undefined}
            freeze={byDays && !split ? { frozen, onTap: tapStop } : null}
            ariaLabel={sliderLabel}
            nearestAt={stopAtPx}
            edge={chartAxis ? chartAxis.plotW : null}
            priceOnly={false}
            mirror
          >
            {plot}
          </StripSlider>
        )}
      />
    ));

  return (
    <FlowCursorContext.Provider value={cursor}>
      <SegmentTipContext.Provider value={byDays || null}>
        <div
          className="text-sm"
          data-flows-combined={priceOnly ? "price" : chartAlone ? "alone" : ""}
          data-flow-frozen={frozen ? "" : undefined}
        >
          {/* The section's heading, its "?" and the button that opens the
              figures, the bars and the charts under it. The button stands
              over what it opens, so it holds its place when pressed. */}
          {chartAlone && (
            <div className="flex items-start justify-between gap-3" data-flows-view-row="">
              <h3
                className="flex min-h-8 items-center text-sm font-semibold text-rb-500 pointer-coarse:min-h-11"
                data-flow-events-label=""
              >
                {priced ? "Events with prices" : "Events"}
              </h3>
              <span className="flex min-h-8 items-center pointer-coarse:min-h-11">
                <SectionHelp content={aloneHelp} name="the events and the price chart" anatomy="F7.1" />
              </span>
            </div>
          )}
          {!noBars && !split && (
            <div className="flex items-start justify-between gap-3" data-flows-view-row="">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                {/* As tall as the "?" beside it, so the two share a centre
                    when the charts' button wraps under the heading. */}
                <h3
                  className="flex min-h-8 items-center text-sm font-semibold text-rb-500 pointer-coarse:min-h-11"
                  data-flow-events-label=""
                >
                  Events{!compact && " and charts"}
                </h3>
                {viewToggle?.(
                  compact ? (
                    "Figures and charts"
                  ) : (
                    <span>
                      Hide<span className="sr-only"> figures and charts</span>
                    </span>
                  ),
                )}
              </div>
              {/* One "?" for what is on screen: the events, or the charts and
                  the events. */}
              <span className="flex min-h-8 items-center pointer-coarse:min-h-11">
                <SectionHelp
                  content={compact ? eventsOnlyHelp : stackHelp}
                  name={compact ? "the events" : "the events and charts"}
                  anatomy="F7.1"
                />
              </span>
            </div>
          )}
          {/* The cursor's date, for a screen reader; the eye reads it
              under the events. */}
          {!noBars && (
            <p className="sr-only" aria-live={split ? "off" : "polite"} data-flow-date="" data-anatomy="F2.1">
              {dateLine}
            </p>
          )}
          {!noBars && !compact && !split && (
            <div className="mt-2">
              <Steady>{barsBlock}</Steady>
            </div>
          )}
          {split &&
            !model.daysOnly &&
            paneSlot &&
            createPortal(
              <div className="text-sm" data-pane-charts="">
                {priceOnly && prices.length === 0 ? null : priceOnly ? (
                  <div className="flex justify-end">
                    <SectionHelp content={priceOnlyHelp} name="the price chart" anatomy="F19.7" />
                  </div>
                ) : (
                  <div className={joined ? "mb-3" : "mb-6"} data-pane-flows="">
                    <FlowBarsSlimContext.Provider value>
                      {over ? (
                        <div className="flex items-center gap-2">
                          <div className="min-w-0 flex-1">
                            <Steady>{barsBlock}</Steady>
                          </div>
                          {barsAndChartsHelp}
                        </div>
                      ) : (
                        <Steady>{barsBlock}</Steady>
                      )}
                    </FlowBarsSlimContext.Provider>
                  </div>
                )}
                {!(priceOnly && (prices.length === 0 || alone)) && chartsNode}
                {!over && scrubber}
                {prices.length === 0 && !inRisk && <PricelessLevelAsk />}
                {priced && alone && !inRisk && (
                  <PriceInWords
                    series={prices}
                    selected={priced}
                    alone={alone}
                    today={closed ? null : today}
                    onPick={setAssetKey}
                  />
                )}
                {model.changesUnavailable && !priceOnly && (
                  <p className="mt-2 text-xs text-rb-500" data-flow-changes-unavailable="">
                    {CHANGES_UNAVAILABLE_NOTE}
                  </p>
                )}
              </div>,
              paneSlot,
            )}
          {over && scrubberSlot && scrubber && createPortal(scrubber, scrubberSlot)}
          {inRisk &&
            riskSlot &&
            createPortal(
              model.daysOnly ? (
                !riskAsked && (
                  <div className="text-sm" data-pane-charts="">
                    <PricelessLevelAsk onAsk={() => pane?.set({ riskAsked: true })} />
                  </div>
                )
              ) : priced && alone ? (
                <div className="text-sm" data-pane-charts="">
                  <PriceInWords
                    series={prices}
                    selected={priced}
                    alone={alone}
                    today={closed ? null : today}
                    onPick={setAssetKey}
                  />
                </div>
              ) : priced ? (
                <RiskPriceChart
                  model={model}
                  prices={prices}
                  priced={priced}
                  scale={priceScales.get(priced.key)!}
                  lineScale={lineScale}
                  hasDebt={hasDebt}
                  startDay={startDay}
                  today={today}
                  span={span}
                  cursorDay={cursorDay}
                  dim={dim}
                  isLive={read.live && !closed}
                  stops={stops}
                  at={readStop}
                  valueText={readWord ?? valueText}
                  valuesAt={valuesAt}
                  help={priceOnlyHelp}
                  onAsset={setAssetKey}
                  onPick={over ? readDay : go}
                  readWord={over ? readWord : undefined}
                  noteDay={over ? null : readWord}
                  drawnAt={drawnAt}
                />
              ) : (
                <div className="text-sm" data-pane-charts="">
                  <PricelessLevelAsk />
                </div>
              ),
              riskSlot,
            )}
          {split &&
            activitySlot &&
            activityNode &&
            paneTab === "activity" &&
            createPortal(
              <div className="text-sm" data-pane-activity="" onMouseDown={holdSelection}>
                {(!over || model.activity?.reach) && (
                  <LwRanges axis={chartAxis} api={lwApi} span={span} cursorDay={reachDay ?? cursorDay} centre />
                )}
                {activityNode}
              </div>,
              activitySlot,
            )}

          <div>
            <div {...KEEP_PANEL}>
              <div ref={stripRef} className={priceOnly || split ? undefined : noBars || compact ? "mt-3" : "mt-6"}>
                {/* The value line, then the price chart, then the events: one
                  time axis and one cursor, which either chart moves. The
                  charts stay mounted while collapsed, so they draw at once
                  on expanding. */}
                {!split && chartsNode}
                {/* The events: a row of pips on the time axis, the price
                    chart's cursor line running on down to the date over it. */}
                <div className={priceOnly ? "hidden" : compact ? "mt-2" : undefined} data-flow-events-section="">
                  {!split && (
                    <>
                      {shown && <Stem x={cx} w={rowW} />}
                      <PipRow
                        model={model}
                        ticks={ticks}
                        xClose={xClose}
                        clip={chartAxis != null}
                        w={rowW}
                        today={today}
                        stops={stops}
                        at={Math.min(at, last)}
                        cx={cx}
                        dim={dim}
                        onPick={go}
                        date={dateProps}
                        steps={steps}
                        changeDays={changeDays}
                      />
                    </>
                  )}
                  {model.changesUnavailable && !priceOnly && !split && (
                    <p className="mt-1 text-xs text-rb-500" data-flow-changes-unavailable="">
                      {CHANGES_UNAVAILABLE_NOTE}
                    </p>
                  )}
                </div>
                {!split && activityNode}
                {/* Beside a pane the cursor's date and the steps stand in it. */}
                {placeLine}
                {priceOnly && !split && (
                  <>
                    <Stem x={cx} w={rowW} />
                    <CursorDate x={cx} w={rowW} {...dateProps} />
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </SegmentTipContext.Provider>
    </FlowCursorContext.Provider>
  );
}

/** Holds its height at the tallest it has been at this width, so the strip
 *  under it stays put while the cursor moves (the lines under the bars wrap
 *  to more or fewer rows on a phone); otherwise the strip would slide out
 *  from under the pointer that is moving the cursor. */
function Steady({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [min, setMin] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let width = el.getBoundingClientRect().width;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (!r) return;
      if (Math.abs(r.width - width) > 0.5) {
        width = r.width;
        setMin(0);
        return;
      }
      setMin((m) => Math.max(m, r.height));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div style={{ minHeight: min || undefined }}>
      <div ref={ref}>{children}</div>
    </div>
  );
}

/** The dots' figures, right after the selected event. */
const dotsAfter = ({ collateral, debt }: AfterSides) => ({
  collateral: collateral.usd,
  debt: debt?.usd ?? null,
});

/** Where a page reads the position after the selected event. */
const afterHelp = (model: FlowModel, hasDebt: boolean) => [
  {
    bold: "The dots",
    text: `with an event selected, ${model.secondHeld ? `the ${labelWord(model, "collateral")} and the ${labelWord(model, "debt")}` : hasDebt ? "collateral and debt" : `the ${labelWord(model, "collateral")}`} right after it. For a group, right after its last event. With only a day selected, at that day's close.`,
  },
  {
    bold: "The rings",
    text: `the line at that day's close, which a dot can sit off because more happened that day, or because ${model.words.dotOffLine ?? "the line uses the day's price and the dot the event's"}.`,
  },
  {
    bold: "With an event selected",
    text: `the bars show what was held${hasDebt && !model.secondHeld ? " and owed" : ""} right after it. What had left the position counts to the day's close.`,
  },
];

/** Where the charts are read with a market note at the pane's place: the day
 *  its figures state, or `noClose` where that day has none held. Null with no
 *  note there, or one whose moment names no day: the charts keep the note's day. */
function useNoteRead(on: boolean, curDay: number): { day?: number; noClose?: string } | null {
  const focus = useFlowFocus();
  const at = useEventPaneState((s) => s.at);
  const notes = useEventPaneState((s) => s.notes);
  const card = useEventPaneState((s) => s.card);
  // A synced list's scroll runs off a note before the next row is reached.
  const synced = useEventPaneState((s) => s.synced);
  const here = on && at?.uncounted ? notes.filter((n) => !n.when.live && n.when.ts === at.to) : [];
  const chosen = here.find((n) => n.card === card) ?? here[0];
  const when = chosen && (!synced || chosen.day === curDay) ? chosen.when : null;
  const model = focus?.model ?? null;
  const events = focus?.events;
  return useMemo(() => {
    if (!when || !model) return null;
    const read = noteMoment(model, events ?? [], when);
    if ("moment" in read) return { day: read.moment.day };
    return read.noClose ? { noClose: read.noClose } : null;
  }, [when, model, events]);
}

/** A side's figure on the chart, null where its label reads "—". */
const figureOf = (st: Parameters<typeof shownNow>[0]): number | null => {
  const v = shownNow(st);
  return Number.isFinite(v) ? v : null;
};

/** The flows line's points (`flowLinePoints`: a break on each day an asset
 *  held there has no price), and its axis labels: compact ("$4M", "$250k"),
 *  a token axis (Morpho) without the symbol. */
export function flowLineScale(model: FlowModel, series: FlowBinSeries | null) {
  const points = flowLinePoints(model, series);
  const axisLabel = (t: number) =>
    model.unit ? formatFlowToken(t, model.unit, false) : formatFlowUsd(t).replace(/\.0(?=[KMB])/, "");
  return { points, axisLabel };
}
export type LineScale = ReturnType<typeof flowLineScale>;

/** The slider over the chart; the cursor snaps to the stop nearest the
 *  pointer on the chart's axis. Mouse, pen and touch scrub alike: only a
 *  press moves the cursor, a drag carries it (held by pointer capture off the
 *  chart until release), and hovering moves nothing. Where a press started
 *  tells a click or a tap (which freezes, where the page has `freeze`) from a
 *  drag (which scrubs). A figure's tag keeps its click or tap, which opens its
 *  receipt; a drag from it scrubs as one beside it does. */
function StripSlider({
  stops,
  at,
  ariaLabel,
  valueText,
  onPick,
  freeze,
  nearestAt,
  edge = null,
  priceOnly,
  mirror = false,
  apart = false,
  hand,
  onDrop,
  children,
}: {
  stops: CombinedStop[];
  at: number;
  ariaLabel: string;
  valueText: string;
  onPick: (i: number) => void;
  /** On a page that ties the panel to its timeline: a click or a tap (a press
   *  that does not drag) freezes the cursor. */
  freeze: { frozen: boolean; onTap: (i: number) => void } | null;
  /** The stop nearest a pointer's x on the chart's axis. */
  nearestAt: (px: number) => number | null;
  /** The plot's width on a chart that pans: a drag held this close to either
   *  end keeps stepping the cursor on, which brings the window with it. */
  edge?: number | null;
  /** The price chart alone (anatomy F19). */
  priceOnly: boolean;
  /** A second surface for the same cursor (protocol activity): the press and
   *  the drag, with no slider role, keys or stop of its own in the tab order. */
  mirror?: boolean;
  /** A chart with a day of its own: a slider, and not the strip's. */
  apart?: boolean;
  /** Where a drag up or down scrolls the page. `scrub`: a touch moves the
   *  cursor once it goes sideways, or lifts where it landed. `read`: a press
   *  picks a day and a drag nothing. */
  hand?: "scrub" | "read";
  /** The page took the touch to scroll: nothing was picked. */
  onDrop?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const nearest = (clientX: number): number | null => {
    const el = ref.current;
    return el ? nearestAt(clientX - el.getBoundingClientRect().left) : null;
  };
  const pressX = useRef<number | null>(null);
  const dragged = useRef(false);
  /** The press began on a figure's tag, and has moved too far for a click. */
  const onTag = useRef(false);
  const strayed = useRef(false);
  const pressY = useRef(0);
  const [grabbing, setGrabbing] = useState(false);
  // Fingers down: a second one is a pinch (the chart's zoom), which ends the
  // drag where it stands and freezes nothing.
  const fingers = useRef(new Set<number>());
  // A drag held near an end keeps stepping on (`edge`).
  const lastX = useRef<number | null>(null);
  const edgeStep = useRef<() => void>(() => {});
  edgeStep.current = () => {
    const el = ref.current;
    if (!dragging.current || edge == null || lastX.current == null || !el) return;
    const px = lastX.current - el.getBoundingClientRect().left;
    if (px > EDGE_PX && px < edge - EDGE_PX) return;
    const i = nearest(lastX.current);
    if (i != null) onPick(i);
  };
  useEffect(() => {
    if (!grabbing || edge == null) return;
    const t = setInterval(() => edgeStep.current(), 80);
    return () => clearInterval(t);
  }, [grabbing, edge]);
  /** The press no longer moves the focus, so the arrow keys are given it. */
  const focusSlider = (el: HTMLElement) => {
    const slider = mirror ? el.closest("[data-pane-charts]")?.querySelector<HTMLElement>("[data-flow-strip]") : el;
    if (!slider) return;
    // A focus a press gave draws no ring until a key is used: a browser
    // counts any focus given from code as the keyboard's.
    slider.setAttribute("data-pressed", "");
    slider.focus({ preventScroll: true });
  };
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    // A finger's drag ends in no click, so each press starts from nothing.
    onTag.current = false;
    strayed.current = false;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // A press on the tip is the tip's (its asset list, its toggle, its
    // receipts), not the strip's.
    const on = e.target as Element;
    if (on.closest?.("[data-flow-price-tip], [data-price-heading]")) return;
    onTag.current = on.closest?.("[data-flow-scale-label]") != null;
    if (e.pointerType === "touch") {
      fingers.current.add(e.pointerId);
      if (fingers.current.size > 1) {
        dragging.current = false;
        dragged.current = true;
        setGrabbing(false);
        return;
      }
    }
    const i = nearest(e.clientX);
    if (i == null) return;
    dragging.current = true;
    pressX.current = e.clientX;
    pressY.current = e.clientY;
    dragged.current = false;
    if (hand === "read") return;
    // Held by the tag until the press drags, so a click stays the tag's.
    (onTag.current ? on : e.currentTarget).setPointerCapture?.(e.pointerId);
    if (onTag.current) return;
    if (!freeze && !(hand && e.pointerType === "touch")) onPick(i);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    // A finger tapping a small tag moves more than a pointer clicking it.
    const slack = onTag.current ? (e.pointerType === "touch" ? 8 : 5) : freeze ? 5 : 0;
    if (Math.hypot(e.clientX - (pressX.current ?? e.clientX), e.clientY - pressY.current) >= slack)
      strayed.current = true;
    if (hand === "read") return;
    if (hand && e.pointerType === "touch" && !dragged.current && Math.abs(e.clientX - (pressX.current ?? 0)) < 6)
      return;
    lastX.current = e.clientX;
    const i = nearest(e.clientX);
    if (i == null) return;
    if (!dragged.current && Math.abs(e.clientX - (pressX.current ?? e.clientX)) < slack) return;
    if (onTag.current && !dragged.current) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      focusSlider(e.currentTarget);
    }
    // The hand closes only once the press drags: at rest the strip shows a
    // crosshair (Miles, 1 Oct 2026).
    if (!dragged.current) setGrabbing(true);
    dragged.current = true;
    onPick(i);
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    fingers.current.delete(e.pointerId);
    const wasPress = dragging.current && !dragged.current;
    dragging.current = false;
    setGrabbing(false);
    if (!wasPress || onTag.current) return;
    const i = nearest(e.clientX);
    if (i == null) return;
    if (freeze) freeze.onTap(i);
    else if (hand === "read" ? Math.abs(e.clientX - (pressX.current ?? 0)) < 8 : hand && e.pointerType === "touch")
      onPick(i);
  };
  const onCancel = (e: PointerEvent<HTMLDivElement>) => {
    fingers.current.delete(e.pointerId);
    if (dragging.current && !dragged.current) onDrop?.();
    dragging.current = false;
    setGrabbing(false);
  };
  const onKey = (e: KeyboardEvent) => {
    const step: Record<string, number> = {
      ArrowLeft: -1,
      ArrowDown: -1,
      ArrowRight: 1,
      ArrowUp: 1,
      PageDown: -7,
      PageUp: 7,
    };
    if (freeze && e.key === "Enter") {
      e.preventDefault();
      freeze.onTap(at);
      return;
    }
    const to = e.key === "Home" ? 0 : e.key === "End" ? stops.length - 1 : e.key in step ? at + step[e.key] : null;
    if (to == null) return;
    if (hand !== "read") onPick(to);
    else {
      // A day picked twice is let go, so a key at either end picks nothing.
      const stop = Math.max(0, Math.min(stops.length - 1, to));
      if (stop !== at) onPick(stop);
    }
    e.preventDefault();
  };
  return (
    <div
      ref={ref}
      {...(mirror
        ? { "data-flow-strip-mirror": "" }
        : {
            role: "slider",
            tabIndex: 0,
            "aria-label": ariaLabel,
            "aria-valuemin": 0,
            "aria-valuemax": Math.max(0, stops.length - 1),
            "aria-valuenow": at,
            "aria-valuetext": valueText,
            ...(apart
              ? { "data-flow-strip-apart": "" }
              : {
                  "data-flow-strip": "",
                  "data-flow-strip-view": "chart",
                  "data-anatomy": priceOnly ? "F19" : "F4 F19",
                }),
          })}
      className={`relative mt-0.5 ${grabbing ? "cursor-grabbing" : "cursor-crosshair"} ${hand ? "touch-pan-y" : "touch-none"} select-none rounded-md outline-none not-data-pressed:focus-visible:ring-2 focus-visible:ring-rb-400`}
      onMouseDown={(e) => {
        if (!holdSelection(e)) return;
        // A tag's figure keeps the focus its press gives, and Enter opens it again.
        const figure = (e.target as Element).closest<HTMLElement>("[data-flow-scale-label] [data-prov-pickable]");
        if (figure) figure.focus({ preventScroll: true });
        else focusSlider(e.currentTarget);
      }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onCancel}
      onLostPointerCapture={(e) => {
        // A drag from a tag passes the pointer from the tag to the strip.
        if (e.target === e.currentTarget) onCancel(e);
      }}
      onClickCapture={(e) => {
        // The end of a drag from a tag is no click on it.
        if (!onTag.current || !strayed.current || e.detail === 0) return;
        e.stopPropagation();
        e.preventDefault();
      }}
      onKeyDownCapture={(e) => e.currentTarget.removeAttribute("data-pressed")}
      onBlur={(e) => e.currentTarget.removeAttribute("data-pressed")}
      onKeyDown={mirror ? undefined : onKey}
    >
      {children}
    </div>
  );
}

/** The pieces one asset's price line draws over the axis's days, and its
 *  liquidation level there (lib/shared/flows-price.ts). */
export function priceLineOf(s: FlowPriceSeries, startDay: number, today: number) {
  const pieces = pricePieces(s, startDay, today);
  const inAxis = (p: PricePoint) => p[0] >= startDay && p[0] <= today;
  const level = (s.level?.points ?? []).filter(inAxis);
  const warn = (s.warn?.points ?? []).filter(inAxis);
  const band = (s.band?.points ?? []).filter((p) => p[0] >= startDay && p[0] <= today);
  return { pieces, level, warn, band, bandEstimated: s.band?.estimated ?? [] };
}
export type PriceScale = ReturnType<typeof priceLineOf>;

/** The price chart's figures in a tip standing over the cursor, always
 *  shown: the asset (a list where the position holds several with a series)
 *  and its price; where the series has a liquidation level, the triangle at
 *  the line's right end shows it on the line beneath. */
function PriceHeading({
  series,
  selected,
  onPick,
  day,
  gapDays,
  isLive,
  x,
  w,
  placed,
  help,
}: {
  /** The price chart's "?", at the tip's right. */
  help: ReactNode;
  series: FlowPriceSeries[];
  selected: FlowPriceSeries;
  onPick: (key: string) => void;
  /** The cursor's day: the figures follow it. */
  day: number;
  gapDays: number;
  isLive: boolean;
  /** The cursor's x, which the tip's caret points at. */
  x: number;
  w: number;
  /** The chart's axis is in: `x` and `w` are the plot's. Hidden until then,
   *  so the tip's first frame is at the cursor (ui-jobs 457). */
  placed: boolean;
}) {
  const asset =
    series.length > 1 ? (
      <AssetPicker series={series} selected={selected} onPick={onPick} />
    ) : (
      <span className="inline-flex items-center text-foreground" data-price-asset={selected.asset.symbol}>
        <AssetIcon s={selected} />
        <span className="sr-only">{selected.asset.symbol}</span>
      </span>
    );
  const left = Math.max(0, Math.min(w - PAIR_W, x - PAIR_W / 2));
  const caret = Math.max(8, Math.min(PAIR_W - 8, x - left));
  const [showLevel, setShowLevel] = useState(false);
  const levelWord = selected.health
    ? "liquidation level"
    : selected.band && !selected.level
      ? "band"
      : selected.band
        ? "liquidation price and band"
        : "liquidation price";
  return (
    <div className="relative mb-2.5" style={placed ? undefined : { visibility: "hidden" }} data-anatomy="F19.1">
      <div
        className={`relative rounded-lg border px-2 py-1.5 ${CURSOR_SKIN} ${SECTION_HEADING} text-rb-500`}
        style={{ marginLeft: Math.max(0, left), width: PAIR_W }}
        data-price-heading=""
      >
        <span className="absolute right-0.5 top-0.5 flex items-center gap-0.5">
          {(selected.level || selected.band) && (
            <button
              type="button"
              aria-pressed={showLevel}
              aria-label={`${showLevel ? "Hide" : "Show"} ${levelWord}`}
              title={`${showLevel ? "Hide" : "Show"} ${levelWord}`}
              onClick={() => setShowLevel((v) => !v)}
              className={`${CTRL_GHOST} ${showLevel ? CTRL_ON : CTRL_OFF} relative size-7 rounded-md before:absolute before:-inset-1.5 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rb-400`}
              data-flow-level-toggle={showLevel ? "on" : "off"}
              data-anatomy="F19.8"
            >
              <Icon name="triangle" size={12} />
            </button>
          )}
          {help}
        </span>
        <PriceFigures s={selected} day={day} gapDays={gapDays} isLive={isLive} asset={asset} showLevel={showLevel} />
        <i
          aria-hidden
          className={`absolute top-full size-2 -translate-x-1/2 -translate-y-1 rotate-45 border-b border-r ${CURSOR_SKIN}`}
          style={{ left: caret }}
          data-cursor-caret=""
        />
      </div>
    </div>
  );
}

/** The liquidation level's receipt at the cursor's day. */
function bandProvOf(band: PriceBand, bv: BandPoint, dayWord: string): Provenance {
  const estimated = bv[3] != null && band.estimated?.includes(bv[0]) === true;
  const here = bv[3] == null ? band.here.live : estimated && band.here.estimated ? band.here.estimated : band.here.read;
  return {
    ...(estimated ? { kind: "derived" as const } : { kind: "chain" as const, pclass: "state" as const }),
    words: band.note,
    summary: `${band.summary}. ${here
      .replace("{block}", bv[3]?.toLocaleString("en-US") ?? "")
      .replace("{day}", dayWord)}`,
    formula: band.formula,
    ...(bv[3] != null ? { source: { block: bv[3] } } : {}),
  };
}

function levelProvOf(s: FlowPriceSeries, lv: PricePoint, dayWord: string, model: FlowModel | null): Provenance {
  return {
    kind: "derived",
    words: levelNote(s, model),
    summary: levelReceiptText(s.level!, lv[2], dayWord),
    ...levelBasis(s.level!, lv[0]),
    ...(lv[2] != null ? { source: { block: lv[2] } } : {}),
  };
}

/** What a price label prints: the figure without a token's name, which the
 *  chart's heading carries. */
const scaleText = (s: FlowPriceSeries, v: number) => {
  const text = s.print ? s.print(v) : formatPrice(v, s.unitLabel, s.digits);
  return s.unitLabel && s.unitLabel !== "USD" ? text.replace(` ${s.unitLabel}`, "") : text;
};

/** A figure's tag on the chart's scale. The figure in it is a block, so the
 *  whole tag takes the press that opens its receipt. */
const SCALE_LABEL =
  "rounded-sm px-1 text-[11px] font-semibold leading-[18px] tabular-nums whitespace-nowrap text-white";

/** The cursor's price, a label on the price scale; its receipt opens from it. */
function PriceScaleLabel({
  s,
  day,
  gapDays,
  isLive,
}: {
  s: FlowPriceSeries;
  day: number;
  gapDays: number;
  isLive: boolean;
}) {
  const model = useContext(FlowModelContext);
  const r = priceReadout(s, day, gapDays);
  if (!r) return null;
  const dayWord = isLive ? "today" : dayStamp(day * 86_400);
  return (
    <span
      className={`${SCALE_LABEL} bg-blue-600`}
      data-price-readout=""
      data-price-day={r.point[0]}
      data-price-block={r.point[2] ?? ""}
      data-price-carried={r.carried ? r.ageDays : undefined}
      data-anatomy="F19.2"
    >
      <Prov
        className="block"
        info={withNote(
          s.health ? healthProv(s, r, dayWord) : readoutProv(s, r, dayWord, dayStamp(r.point[0] * 86_400), isLive),
          priceNote(s, r, model),
        )}
        value={String(r.point[1])}
      >
        {scaleText(s, r.point[1])}
      </Prov>
    </span>
  );
}

/** The liquidation level at the cursor's day, a label on the price scale. */
function LevelScaleLabel({ s, day, isLive }: { s: FlowPriceSeries; day: number; isLive: boolean }) {
  const model = useContext(FlowModelContext);
  const lv = s.level ? levelAt(s, day) : null;
  if (!lv) return null;
  return (
    <span
      className={`${SCALE_LABEL} bg-red-600`}
      data-liq-readout=""
      data-liq-day={lv[0]}
      data-liq-block={lv[2] ?? ""}
      data-liq-value={lv[1]}
      data-anatomy="F19.3"
    >
      <Prov
        className="block"
        info={levelProvOf(s, lv, isLive ? "today" : dayStamp(day * 86_400), model)}
        value={String(lv[1])}
      >
        {scaleText(s, lv[1])}
      </Prov>
    </span>
  );
}

const LEVEL_BUTTON =
  "focus-ring relative inline-flex min-h-6 cursor-pointer items-center gap-1.5 rounded-sm px-1 hover:text-foreground pointer-coarse:before:absolute pointer-coarse:before:-inset-2.5 pointer-coarse:before:content-['']";

const noReads = () => () => {};

/** How far the liquidation prices' reads are, where the page asks them in
 *  groups (lib/shared/level-reads.ts). */
function useLevelReads() {
  const reads = useContext(FlowsLevelReadsContext);
  const state = useSyncExternalStore(reads?.subscribe ?? noReads, reads?.get ?? levelReadsAtRest, levelReadsAtRest);
  return { ...state, again: () => reads?.again() };
}

const readingWords = ({ done, days }: { done: number; days: number }) =>
  `Reading ${done} of ${days} ${days === 1 ? "day" : "days"}`;

/** The days the line has a gap for, and the button that asks for them again
 *  where asking can help. */
function MissedLevels() {
  const { reading, missed, again } = useLevelReads();
  if (!missed) return null;
  return (
    <span className="inline-flex min-h-6 items-center" data-flow-level-missed={missed.days}>
      {reading ? (
        <span role="status">{readingWords(reading)}</span>
      ) : missed.final ? (
        <span role="status">{missedWords(missed)}</span>
      ) : (
        <TryAgain ask={again} inLine>
          {missedWords(missed)}
        </TryAgain>
      )}
    </span>
  );
}

/** The button that starts the liquidation prices' reads, and beside it the
 *  words that they wait for it, then how far they are. It goes when they
 *  answer, and hands the focus it held to what stands in its place. */
function LevelAsk({ word, levels, onAsk }: { word: string; levels: FlowsLevelsAsk; onAsk: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const { reading } = useLevelReads();
  useLayoutEffect(() => {
    const el = ref.current;
    const charts = el?.closest("[data-pane-charts]");
    return () => {
      if (!el || document.activeElement !== el) return;
      queueMicrotask(() => {
        if (el.isConnected) return;
        charts
          ?.querySelector<HTMLElement>(
            "[data-price-lines] :is([data-flow-level-toggle], [data-flow-level-none], button)",
          )
          ?.focus({ preventScroll: true });
      });
    };
  }, []);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <button
        ref={ref}
        type="button"
        aria-pressed={levels.asked}
        aria-busy={levels.asked}
        onClick={onAsk}
        className={LEVEL_BUTTON}
        data-flow-level-toggle={levels.asked ? "reading" : "ask"}
        data-anatomy="F19.12.1"
      >
        <i aria-hidden className="h-0.5 w-3 rounded-full bg-rb-500 opacity-50" />
        <span className={levels.asked ? "animate-pulse" : "underline underline-offset-2"}>
          Show {word.toLowerCase()}
        </span>
      </button>
      <span role="status" className={levels.asked ? undefined : "max-sm:sr-only"} data-flow-level-waits="">
        {!levels.asked ? "Not loaded until you ask" : reading ? readingWords(reading) : "Loading…"}
      </span>
    </span>
  );
}

/** The same button where no asset has a price, so there is no price chart to
 *  head: the reads give the health factor's line, the one the chart can draw. */
function PricelessLevelAsk({ onAsk }: { onAsk?: () => void }) {
  const levels = useContext(FlowsLevelsAskContext);
  const { missed } = useLevelReads();
  if (!levels) return null;
  const word = levels.word ?? (onAsk ? "Liquidation price" : "Liquidation line");
  return (
    <div className="flex flex-wrap items-center gap-x-4 pt-2 text-xs text-rb-500" data-price-lines="">
      {!levels.settled ? (
        <LevelAsk
          word={word}
          levels={levels}
          onAsk={() => {
            onAsk?.();
            levels.ask();
          }}
        />
      ) : missed ? (
        <MissedLevels />
      ) : (
        <span tabIndex={-1} data-flow-level-none="">
          No {word.toLowerCase()} to show
        </span>
      )}
    </div>
  );
}

/** The price chart's heading beside a pane: its two lines by name, each with
 *  a stroke in its colour. The liquidation line's name shows and hides it. A
 *  day with no price to label says so here. */
export function PriceLinesHeading({
  series,
  selected,
  onPick,
  day,
  gapDays,
  levelOn,
  onLevel,
  inWords,
}: {
  series: FlowPriceSeries[];
  selected: FlowPriceSeries;
  onPick: (key: string) => void;
  day: number;
  gapDays: number;
  levelOn: boolean;
  onLevel: () => void;
  /** Words stand in the chart's place: no line is named, nor a day with none. */
  inWords?: boolean;
}) {
  const s = selected;
  const levels = useContext(FlowsLevelsAskContext);
  const { missed } = useLevelReads();
  // The line at a health factor of 1 is no price.
  const word = s.level?.label ?? (s.health ? "Liquidation line" : (levels?.word ?? "Liquidation price"));
  const levelless = levels != null && !s.level && !s.band && s.side === "collateral";
  const unasked = levelless && !levels.settled;
  const none =
    inWords || priceReadout(s, day, gapDays)
      ? null
      : s.health
        ? noHealthWords(s, day)
        : s.unread && day <= s.unread.through
          ? s.unread.text
          : "No price recorded";
  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-4 text-xs text-rb-500 [&>*]:bg-raised"
      data-price-lines=""
      data-anatomy="F19.12"
    >
      <span className="inline-flex min-h-6 items-center gap-1.5 pr-1" data-price-asset={s.asset.symbol}>
        {!inWords && <i aria-hidden className="h-0.5 w-3 rounded-full bg-blue-500" />}
        {series.length > 1 && <AssetPicker series={series} selected={s} onPick={onPick} />}
        {s.name ?? (s.health ? s.asset.symbol : `${s.asset.symbol} price`)}
      </span>
      {s.level && !inWords && (
        <button
          type="button"
          aria-pressed={levelOn}
          aria-label={`${levelOn ? "Hide" : "Show"} ${word.toLowerCase()}`}
          title={`${levelOn ? "Hide" : "Show"} ${word.toLowerCase()}`}
          onClick={onLevel}
          className={LEVEL_BUTTON}
          data-flow-level-toggle={levelOn ? "on" : "off"}
          data-anatomy="F19.12.1"
        >
          <i aria-hidden className={`h-0.5 w-3 rounded-full ${levelOn ? "bg-red-500" : "bg-rb-500 opacity-50"}`} />
          <span className={levelOn ? undefined : "line-through"}>{word}</span>
        </button>
      )}
      {s.band && !s.level && !inWords && (
        <span className="inline-flex min-h-6 items-center gap-1.5 px-1" data-flow-band-name="" data-anatomy="F19.12.2">
          <i aria-hidden className="h-2 w-3 rounded-[1px] border-y border-amber-500 bg-amber-500/20" />
          {levels?.word ?? s.band.label}
        </span>
      )}
      {unasked && (
        <LevelAsk
          word={word}
          levels={levels}
          onAsk={() => {
            // The asset stays: the health factor's line would lead the list.
            onPick(s.key);
            levels.ask();
          }}
        />
      )}
      {levels?.settled && <MissedLevels />}
      {levelless && levels.settled && !missed && (
        <span tabIndex={-1} data-flow-level-none="">
          No {word.toLowerCase()} to show
        </span>
      )}
      {none && (
        <span data-price-readout="" data-price-none={s.unread && day <= s.unread.through ? "unread" : ""}>
          {none}
        </span>
      )}
    </div>
  );
}

/** What stands where the price chart would, with fewer than two days to draw a
 *  line between: the one figure, its day, and why the days before have none. */
export function PriceInWords({
  series,
  selected: s,
  alone,
  today,
  onPick,
}: {
  series: FlowPriceSeries[];
  selected: FlowPriceSeries;
  alone: LineLess;
  /** Null on a closed position. */
  today: number | null;
  onPick: (key: string) => void;
}) {
  const model = useContext(FlowModelContext);
  const what = s.health ? viewWord(s.asset.symbol) : (s.name ?? `${s.asset.symbol} price`);
  const { day, why } = alone;
  const r = day == null ? null : priceReadout(s, day, 0);
  const isLive = day != null && day === today;
  const dayWord = isLive ? "today" : dayStamp((day ?? 0) * 86_400);
  const lv = day == null ? null : levelAt(s, day);
  const bv = day == null || !s.band ? null : bandAt(s.band, day);
  const limit = s.level ?? s.band;
  const limitWord = limit?.label ?? (s.health ? "Liquidation line" : "Liquidation price");
  const whyDays =
    why &&
    (day == null ? "any day" : why.every ? "any other day" : `${why.days.toLocaleString("en-US")} of the other days`);
  return (
    <div data-price-in-words="" data-anatomy="F19.13">
      <PriceLinesHeading
        series={series}
        selected={s}
        onPick={onPick}
        day={day ?? 0}
        gapDays={0}
        levelOn={false}
        onLevel={() => {}}
        inWords
      />
      <p className="pt-2 leading-relaxed">
        {r ? (
          <>
            {isLive ? `Today's ${what} is ` : `On ${dayWord} the ${what} was `}
            <Prov
              info={withNote(
                s.health
                  ? healthProv(s, r, dayWord)
                  : readoutProv(s, r, dayWord, dayStamp(r.point[0] * 86_400), isLive),
                priceNote(s, r, model),
              )}
              value={String(r.point[1])}
            >
              {s.print ? s.print(r.point[1]) : formatPrice(r.point[1], s.unitLabel, s.digits)}
            </Prov>
            , the only day with a figure, so there is no line to draw.
          </>
        ) : (
          `No day has a figure for the ${what}, so there is no line to draw.`
        )}
        {why && ` No figure on ${whyDays}: ${why.text}.`}
      </p>
      {limit && day != null && (
        <p className="pt-1 leading-relaxed" data-liq-readout="">
          {limitWord}:{" "}
          {lv ? (
            <Prov info={levelProvOf(s, lv, dayWord, model)} value={String(lv[1])}>
              {scaleText(s, lv[1])}
            </Prov>
          ) : bv && s.band ? (
            <Prov info={bandProvOf(s.band, bv, dayWord)} value={`${bv[1]}–${bv[2]}`}>
              {scaleText(s, bv[1])} → {scaleText(s, bv[2])}
            </Prov>
          ) : (
            `—, none to show for ${dayWord}`
          )}
          {"."}
        </p>
      )}
    </div>
  );
}

/** "No health factor", with the reason where the series knows it. */
function noHealthWords(s: FlowPriceSeries, day: number): string {
  const why = s.noneWhy?.(day);
  return `No ${viewWord(s.asset.symbol)}${why ? `: ${why}` : ""}`;
}

/** The tip's figures at the cursor's day: the asset and its price, and the
 *  liquidation level beneath where the series has one and it is shown, each with its
 *  receipt. At today the price takes the live green (color-grammar §5a;
 *  green-600 on the light surface, where green-400 reads pale) and the level
 *  red; in history the price is plain and the level muted. */
function PriceFigures({
  s,
  day,
  gapDays,
  isLive,
  asset,
  showLevel,
}: {
  s: FlowPriceSeries;
  day: number;
  gapDays: number;
  isLive: boolean;
  asset: ReactNode;
  /** The level's line, shown by the tip's triangle. */
  showLevel: boolean;
}) {
  const model = useContext(FlowModelContext);
  const r = priceReadout(s, day, gapDays);
  const dayWord = isLive ? "today" : dayStamp(day * 86_400);
  const lv = s.level ? levelAt(s, day) : null;
  const wv = s.warn ? levelAt(s, day, "warn") : null;
  const bv = s.band ? bandAt(s.band, day) : null;
  // Where the day's price stands against the band: inside it, under it, or
  // over it where the family says something there.
  const bandPlace =
    !bv || !r ? null : r.point[1] < bv[2] ? "below" : r.point[1] <= bv[1] ? "inside" : s.band?.above ? "above" : null;
  const bandProv = bv && s.band ? bandProvOf(s.band, bv, dayWord) : null;
  const levelProv = lv ? levelProvOf(s, lv, dayWord, model) : null;
  const warnProv: Provenance | null =
    wv && s.warn
      ? {
          kind: "derived",
          words: s.warn.note,
          summary: `${s.warn.summary}${
            s.warn.here
              ? ` ${(wv[2] == null ? s.warn.here.live : s.warn.here.read)
                  .replace("{block}", wv[2]?.toLocaleString("en-US") ?? "")
                  .replace("{day}", dayWord)}`
              : ""
          }`,
          ...levelBasis(s.warn, wv[0]),
          ...(wv[2] != null ? { source: { block: wv[2] } } : {}),
        }
      : null;
  return (
    <div
      className="grid grid-cols-[auto_1fr] items-center gap-x-1.5 gap-y-1 text-sm tabular-nums"
      aria-live="polite"
      data-anatomy="F19.2"
    >
      <span className="inline-flex justify-center">{asset}</span>
      {r ? (
        <span
          className={`font-semibold ${isLive ? "text-green-600 dark:text-green-400" : "text-foreground"}`}
          data-price-readout=""
          data-price-day={r.point[0]}
          data-price-block={r.point[2] ?? ""}
          data-price-carried={r.carried ? r.ageDays : undefined}
        >
          <Prov
            info={withNote(
              s.health ? healthProv(s, r, dayWord) : readoutProv(s, r, dayWord, dayStamp(r.point[0] * 86_400), isLive),
              priceNote(s, r, model),
            )}
            value={String(r.point[1])}
          >
            {s.print ? s.print(r.point[1]) : formatPrice(r.point[1], s.unitLabel, s.digits)}
          </Prov>
        </span>
      ) : (
        <span data-price-readout="" data-price-none={s.unread && day <= s.unread.through ? "unread" : ""}>
          {s.health ? noHealthWords(s, day) : s.unread && day <= s.unread.through ? s.unread.text : "No price recorded"}
        </span>
      )}
      {showLevel && lv && levelProv && (
        <>
          <span className="inline-flex justify-center">
            <LevelMark s={s} isLive={isLive} />
          </span>
          <span
            className="whitespace-nowrap"
            data-liq-readout=""
            data-liq-day={lv[0]}
            data-liq-block={lv[2] ?? ""}
            data-liq-value={lv[1]}
            data-anatomy="F19.3"
          >
            <span className={`font-semibold ${isLive ? "text-red-600 dark:text-red-400" : "text-rb-500"}`}>
              <Prov info={levelProv} value={String(lv[1])}>
                {s.health && s.unitLabel === "" ? "1" : formatPrice(lv[1], s.unitLabel, s.digits)}
              </Prov>
            </span>
          </span>
        </>
      )}
      {bandPlace && s.band && (
        <span
          className={`col-span-2 text-xs font-semibold ${isLive ? "text-amber-600 dark:text-amber-400" : "text-rb-500"}`}
          data-band-place={bandPlace}
        >
          {(bandPlace !== "inside" && s.band[bandPlace]) || s.band.inside}
        </span>
      )}
      {showLevel && bv && bandProv && s.band && (
        <>
          <span className="inline-flex justify-center text-[10px] font-semibold text-amber-600 dark:text-amber-400">
            {s.band.label}
          </span>
          <span
            className="whitespace-nowrap"
            data-band-readout=""
            data-band-day={bv[0]}
            data-band-block={bv[3] ?? ""}
            data-band-hi={bv[1]}
            data-band-lo={bv[2]}
            data-anatomy="F19.10"
          >
            <span className={`font-semibold ${isLive ? "text-amber-600 dark:text-amber-400" : "text-rb-500"}`}>
              <Prov info={bandProv} value={`${bv[1]}–${bv[2]}`}>
                {formatPrice(bv[1], s.unitLabel, s.digits).replace(` ${s.unitLabel}`, "")} →{" "}
                {formatPrice(bv[2], s.unitLabel, s.digits)}
              </Prov>
            </span>
          </span>
        </>
      )}
      {showLevel && wv && warnProv && s.warn && (
        <>
          <span className="inline-flex justify-center">
            <LevelMark s={s} isLive={isLive} warn={s.warn.verb} />
          </span>
          <span
            className="whitespace-nowrap"
            data-warn-readout=""
            data-warn-day={wv[0]}
            data-warn-block={wv[2] ?? ""}
            data-warn-value={wv[1]}
            data-anatomy="F19.9"
          >
            <span className={`font-semibold ${isLive ? "text-amber-600 dark:text-amber-400" : "text-rb-500"}`}>
              <Prov info={warnProv} value={String(wv[1])}>
                {formatPrice(wv[1], s.unitLabel, s.digits)}
              </Prov>
            </span>
          </span>
        </>
      )}
    </div>
  );
}

/** The level's mark in the heading: the warning triangle, red at today and
 *  muted in history, naming the level on a press. */
function LevelMark({ s, isLive, warn }: { s: FlowPriceSeries; isLive: boolean; warn?: string }) {
  const verb = warn ?? "Liquidates";
  // A family's docs' name for the level (Aave V4's "Liquidation price").
  const named = !warn && !s.health ? s.level?.label : undefined;
  const words = s.health ? `${verb} ${s.liquidates === "above" ? "above" : "below"}` : (named ?? `${verb} at`);
  const tone = warn ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400";
  return (
    <RevealTip
      tip={
        <span className="block w-56 max-w-[calc(100vw-48px)] whitespace-normal leading-snug">
          {s.health
            ? `${words} this ${viewWord(s.asset.symbol)}.`
            : named
              ? `${named}: the health factor reaches 1 at this price.`
              : `${words} this price.`}
        </span>
      }
      label={`${words}, explain`}
      focusable
      className="focus-ring rounded-sm"
    >
      <span
        className={`inline-flex border-b border-dotted border-[color:var(--tip-underline-color)] pb-px align-[-1px] ${isLive ? tone : "text-rb-500"}`}
        data-heading-tip=""
        {...(warn ? { "data-warn-mark": "" } : { "data-liq-mark": "" })}
      >
        <Icon name="triangle" size={12} />
        <span className="sr-only">{words}</span>
      </span>
    </RevealTip>
  );
}

/** An asset's mark at the heading's text size, as the headlines draw it;
 *  the health factor's a pulse. */
function AssetIcon({ s }: { s: FlowPriceSeries }) {
  if (s.health)
    return (
      <span className="inline-flex size-4 shrink-0 items-center justify-center text-rb-500" aria-hidden>
        <Activity size={13} />
      </span>
    );
  return (
    <span className="inline-flex size-4 shrink-0 items-center justify-center" aria-hidden>
      <TokenChipIcon symbol={s.asset.symbol} address={s.asset.address} size={14} filterable={false} untitled />
    </span>
  );
}

/** The heading's asset list: a button naming the asset with its mark, a
 *  listbox of the held assets with theirs. Arrows, Home and End move,
 *  Enter or Space picks, Escape and a press elsewhere close. */
function AssetPicker({
  series,
  selected,
  onPick,
}: {
  series: FlowPriceSeries[];
  selected: FlowPriceSeries;
  onPick: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: globalThis.PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    // The chosen option takes focus as the list opens.
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };
  const pick = (key: string) => {
    onPick(key);
    close();
  };
  const onListKey = (e: React.KeyboardEvent<HTMLUListElement>) => {
    const items = [...(listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to =
      e.key === "ArrowDown"
        ? Math.min(items.length - 1, at + 1)
        : e.key === "ArrowUp"
          ? Math.max(0, at - 1)
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? items.length - 1
              : null;
    if (to != null) {
      e.preventDefault();
      items[to]?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const key = (document.activeElement as HTMLElement | null)?.dataset.priceKey;
      if (key) pick(key);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") setOpen(false);
  };
  return (
    <span ref={wrapRef} className="relative inline-flex" {...KEEP_PANEL}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={selected.name ? `Line: ${selected.name}` : `Asset: ${selected.asset.symbol}`}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        // Small in the tip; the before: layer keeps a finger-sized target.
        className={`relative inline-flex cursor-pointer items-center gap-0.5 rounded bg-[var(--surface-sunken)] py-0.5 pl-1 pr-0.5 ${SECTION_HEADING} text-foreground before:absolute before:-inset-2.5 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rb-400`}
        data-price-picker=""
      >
        <AssetIcon s={selected} />
        <ChevronDown size={12} aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={selected.name ? "Line" : "Asset"}
          onKeyDown={onListKey}
          className="overlay-panel absolute left-0 top-full z-[var(--z-dropdown)] mt-1 min-w-full overflow-hidden py-1"
        >
          {series.map((s) => {
            const on = s.key === selected.key;
            return (
              <li
                key={s.key}
                role="option"
                aria-selected={on}
                aria-label={s.name ?? s.asset.symbol}
                tabIndex={-1}
                onClick={() => pick(s.key)}
                className={`mx-1 flex min-h-11 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2 ${SECTION_HEADING} outline-none hover:bg-[var(--surface-hover)] focus-visible:bg-[var(--surface-hover)] sm:min-h-8 ${on ? "bg-[var(--surface-hover)] text-foreground" : "text-foreground"}`}
                data-price-asset={s.asset.symbol}
                data-price-key={s.key}
              >
                <AssetIcon s={s} />
                {s.name ?? s.asset.symbol}
              </li>
            );
          })}
        </ul>
      )}
    </span>
  );
}

/** A section's "?" at its right end, opening its how-to-read in the
 *  learn-more modal. */
function SectionHelp({
  content,
  name,
  anatomy,
  extra,
}: {
  content: LearnMoreContent;
  name: string;
  anatomy: string;
  extra?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <span className="shrink-0 text-rb-500" data-flow-help={anatomy} {...KEEP_PANEL}>
      <LearnMoreButton onClick={() => setOpen(true)} ariaLabel={`How to read ${name}`} />
      {open && <LearnMoreModal content={content} onClose={() => setOpen(false)} anatomy={anatomy} extra={extra} />}
    </span>
  );
}

/** The cursor's date where the events row is hidden (a price-only panel); the
 *  events row's frame draws it otherwise. While the timeline follows the
 *  chart, the date after the teal chain; otherwise the date alone. */
function CursorDate({ x, w, ...date }: CursorDateProps & { x: number; w: number }) {
  const left = Math.max(0, Math.min(w - PAIR_W, x - PAIR_W / 2));
  return (
    <div
      className="relative mt-2 h-11 sm:h-9"
      data-flow-cursor-date={date.follow ? "following" : date.byDays ? "cut" : "plain"}
    >
      <div
        className={`absolute top-0 flex min-h-11 items-center justify-between gap-1.5 rounded-lg border py-0.5 pl-2 pr-0.5 text-xs font-semibold tabular-nums text-foreground sm:min-h-9 ${CURSOR_SKIN}`}
        style={{ left, width: PAIR_W }}
      >
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap" data-flow-cursor-word="">
          {date.follow && <Link2 size={14} aria-hidden className="text-teal-600 dark:text-teal-400" />}
          {date.word}
        </span>
      </div>
    </div>
  );
}

/** The receipt of the readout's health factor, in the series' words
 *  (`PriceSeries.here`): the read its point rests on, or the live figure. */
function healthProv(s: FlowPriceSeries, r: PriceAt, dayWord: string): Provenance {
  const block = r.point[2];
  const inputs = s.inputs?.(r.point[0]);
  return {
    kind: "derived",
    summary:
      block == null
        ? (s.here?.live ?? "Health factor. The live figure.")
        : (s.here?.read ?? "Health factor. On {day}, from the read at block {block}.")
            .replace("{block}", block.toLocaleString("en-US"))
            .replace("{day}", dayWord),
    // The live point is the card's figure, whose receipt there has the working.
    ...(s.here?.rule
      ? { rule: s.here.rule }
      : s.inputs && !inputs
        ? {}
        : { formula: s.here?.formula ?? "Σ collateral × price × liquidation threshold ÷ Σ debt × price" }),
    ...(inputs ? { inputs } : {}),
    ...(block != null ? { source: { block } } : {}),
  };
}

/** The receipt of the readout's price: the series' point at or before the
 *  cursor's day, read at its block. */
function readoutProv(s: FlowPriceSeries, r: PriceAt, dayWord: string, pointWord: string, isLive: boolean): Provenance {
  const block = r.point[2];
  const inputs = s.inputs?.(r.point[0]);
  // A series in its family's words (Sky's share price); a day worked between
  // two reads (Maple's pool rate) in its own.
  if (s.here)
    return {
      kind: "chain",
      pclass: "state",
      summary: (isLive || block == null
        ? s.here.live
        : s.here.held && s.heldDays?.includes(r.point[0])
          ? s.here.held
          : s.here.read
      )
        .replace("{block}", block?.toLocaleString("en-US") ?? "")
        .replace("{day}", r.carried ? `${dayWord}, carried from ${pointWord}` : dayWord),
      // Today's point is the card's figure, whose receipt there has the working.
      ...(s.here.formula && !(s.inputs && !inputs) ? { formula: s.here.formula } : {}),
      ...(inputs ? { inputs } : {}),
      ...(block != null ? { source: { block } } : {}),
    };
  return {
    kind: "chain",
    pclass: "oracle",
    summary: r.carried
      ? `${s.asset.symbol} price. In ${s.unitLabel}, carried to ${dayWord} from ${pointWord}, the ${r.near ? "nearest" : "last"} day with a price recorded; from ${s.source}.`
      : `${s.asset.symbol} price. In ${s.unitLabel} on ${dayWord}, from ${(isLive && s.now) || s.source}.`,
    ...(block != null ? { source: { block } } : {}),
  };
}

/** The cursor line carried on from the chart above down to the box under it,
 *  so the charts and the row read as one stack. */
function Stem({ x, w }: { x: number; w: number }) {
  return (
    <div aria-hidden className="relative h-6" data-flow-stem="">
      {w > 0 && <span className="absolute inset-y-0 w-px bg-foreground" style={{ left: x - 0.5 }} />}
    </div>
  );
}

/** The width of the loupe round the chosen day. */
const LOUPE_W = 20;

/** A mark, or a bar, on a day the filters leave no event of. */
const FADED = 0.2;

/** Room kept for the chart's scale before the chart is laid out. */
const SCALE_ROOM = 56;

/** The balance chart's height in the Chart tab: what the card has left over
 *  the scrubber's bars, which end inside it in a short window. */
const VALUE_MIN_H = 52;
const VALUE_MAX_H = 320;

/** `panes`: the balance chart's, one or one a side. Null where nothing is
 *  fitted. */
function useBarsInView(slot: HTMLElement | null | undefined, panes: number): number | null {
  const [height, setHeight] = useState<number | null>(null);
  const now = useRef(VALUE_H);
  now.current = height ?? VALUE_H;
  useLayoutEffect(() => {
    const card = slot?.closest<HTMLElement>("[data-swipe-card]");
    if (!slot || !card) return setHeight(null);
    setHeight((h) => h ?? VALUE_H);
    const fit = () => {
      if (!slot.querySelector("[data-flow-marks-strip]")?.clientHeight) return;
      // A chosen bar's words come and go under the marks: they move nothing.
      const words = slot.querySelector("[data-flow-bars-gap]")?.getBoundingClientRect().height ?? 0;
      const end = slot.getBoundingClientRect().bottom - words - card.getBoundingClientRect().top + card.scrollTop;
      const room = card.clientHeight - parseFloat(getComputedStyle(card).paddingBottom) - (end - now.current);
      setHeight(
        Math.max(
          panes > 1 ? 88 : VALUE_MIN_H,
          Math.min(card.closest("[data-pane-full]") ? Infinity : VALUE_MAX_H, Math.floor(room)),
        ),
      );
    };
    const ro = new ResizeObserver(fit);
    ro.observe(card);
    ro.observe(slot);
    return () => ro.disconnect();
  }, [slot, panes]);
  return height;
}

/** The price and the liquidation price under Risk and limits, with a window of
 *  their own; the cursor is the panel's. */
function RiskPriceChart({
  model,
  prices,
  priced,
  scale,
  lineScale,
  hasDebt,
  startDay,
  today,
  span,
  cursorDay,
  dim,
  isLive,
  stops,
  at,
  valueText,
  valuesAt,
  help,
  onAsset,
  onPick,
  readWord,
  noteDay = null,
  drawnAt,
}: {
  model: FlowModel;
  prices: FlowPriceSeries[];
  priced: FlowPriceSeries;
  scale: PriceScale;
  lineScale: LineScale;
  hasDebt: boolean;
  startDay: number;
  today: number;
  span: number;
  cursorDay: number;
  dim: boolean;
  isLive: boolean;
  stops: CombinedStop[];
  at: number;
  valueText: string;
  valuesAt: (day: number) => FlowsLwDots;
  help: LearnMoreContent;
  onAsset: (key: string) => void;
  onPick: (i: number) => void;
  /** Set where the chart is read alone: the day pressed, or null at the
   *  event's. */
  readWord?: string | null;
  /** Beside the timeline, the day in words where `cursorDay` is a chosen
   *  note's and not the scrubber's. */
  noteDay?: string | null;
  /** The panel's: the moment the charts are drawn at. */
  drawnAt: (moment: number | null) => number | null;
}) {
  const pane = useEventPane();
  const over = readWord !== undefined;
  const shown = useEventPaneState((s) => paneShowsFigures(s) && openFigureTab(s) === "risk");
  const [axis, setAxis] = useState<FlowsLwAxis | null>(null);
  const api = useRef<FlowsLwApi | null>(null);
  const [levelOn, setLevelOn] = useState(true);
  const texts = useMemo(() => {
    const { pieces, level } = scale;
    return [
      ...new Set(
        [...pieces.solid.flat(), ...pieces.dotted.flat(), ...pieces.flat.flat(), ...level].map((p) =>
          scaleText(priced, p[1]),
        ),
      ),
    ];
  }, [scale, priced]);
  const drawnDay = useRef<number | null>(null);
  const draw = () => {
    const g = drawnAt(pane?.glide().day ?? null);
    const day = g ?? today;
    if (!axis || !api.current) return;
    const lo = Math.floor(day);
    const a = valuesAt(lo);
    const b = day > lo ? valuesAt(lo + 1) : a;
    const mix = (p: number | null, q: number | null) => (p == null || q == null ? p : p + (q - p) * (day - lo));
    // The window follows the day, and stays where the reader left it otherwise.
    // Read alone, the chart keeps the whole life: a window read while it is
    // first laid out is a part of it.
    if (!over && drawnDay.current !== day) api.current.reveal(Math.round(day));
    drawnDay.current = day;
    api.current.glide(day, g != null, {
      collateral: 0,
      debt: 0,
      price: mix(a.price, b.price),
      level: mix(a.level, b.level),
      warn: mix(a.warn, b.warn),
    });
  };
  const drawRef = useRef(draw);
  drawRef.current = draw;
  useLayoutEffect(() => drawRef.current());
  useEffect(() => drawRef.current());
  useEffect(() => pane?.onGlide(() => drawRef.current()), [pane]);
  const values = valuesAt(cursorDay);
  return (
    <div className="text-sm" data-pane-charts="" data-risk-price="" onMouseDown={holdSelection}>
      <div className="flex min-h-8 items-center justify-between gap-3">
        {over ? (
          <span role="status" className="text-xs font-medium tabular-nums text-foreground" data-chart-day="">
            {readWord}
          </span>
        ) : (
          <LwRanges axis={axis} api={api} span={span} cursorDay={cursorDay} centre />
        )}
        <span className="ml-auto">
          <SectionHelp content={help} name="the price chart" anatomy="F19.7" />
        </span>
      </div>
      <StripSlider
        stops={stops}
        at={at}
        valueText={valueText}
        ariaLabel={`Date, by day, over the ${priced.asset.symbol} price`}
        onPick={onPick}
        hand={over ? "read" : undefined}
        freeze={null}
        nearestAt={(px) => {
          if (!axis) return null;
          if (readWord != null && onLine(px, axis.xClose(cursorDay))) return at;
          const stop = axis.dayAt(px) - startDay;
          return stop <= 0 ? 0 : (stopForDay(stops, stop) ?? nearestStop(stops, stop));
        }}
        edge={axis?.plotW ?? null}
        priceOnly
      >
        <LifetimeFlowsLw
          model={model}
          scale={lineScale}
          hasDebt={hasDebt}
          value={null}
          stem={false}
          axisDay={noteDay != null}
          priced={priced}
          priceScale={scale}
          startDay={startDay}
          today={today}
          span={span}
          cursorDay={cursorDay}
          dim={dim}
          at={values}
          windowFrom={null}
          shown={shown}
          onAxis={setAxis}
          apiRef={api}
          scaleLabels={{
            value: {},
            price: <PriceScaleLabel s={priced} day={cursorDay} gapDays={model.gapDays} isLive={isLive} />,
            level: <LevelScaleLabel s={priced} day={cursorDay} isLive={isLive} />,
            texts,
            levelOn,
          }}
          tip={
            <PriceLinesHeading
              series={prices}
              selected={priced}
              onPick={onAsset}
              day={cursorDay}
              gapDays={model.gapDays}
              levelOn={levelOn}
              onLevel={() => setLevelOn((v) => !v)}
            />
          }
        />
        {noteDay && axis && <DayOnAxis day={noteDay} x={axis.xClose(cursorDay)} w={axis.plotW} />}
      </StripSlider>
    </div>
  );
}

/** The balance chart's height over the timeline, and each side's where the two
 *  have no common unit. */
const OVER_VALUE_H = 92;
const OVER_VALUE_MIN_H = 60;

/** Whether a press is on the line of the day read alone, which lets it go: a
 *  day of a long life is narrower than a finger. */
const onLine = (px: number, line: number) => Math.abs(px - line) < 6;

/** The charts' how-to-read where they are read alone: a press moves neither the
 *  event nor the timeline. */
const readAloneHelp = (help: LearnMoreContent): LearnMoreContent => ({
  ...help,
  intro: "The time axis has the oldest day at the left.",
  details: help.details?.map((d) =>
    d.bold === "The cursor"
      ? {
          ...d,
          text: "it stands on the event's day. Press another day for its values, and the cursor again for the event's.",
        }
      : d.bold === "The value line" && typeof d.text === "string"
        ? { ...d, text: `in the bars' colours: ${d.text}` }
        : d,
  ),
});

/** The day the chart is read at where the scrubber stands on another (one
 *  pressed, or a market note's), on its time axis under the cursor's line. */
function DayOnAxis({ day, x, w }: { day: string | null; x: number; w: number }) {
  return (
    <span
      role="status"
      className={`pointer-events-none absolute bottom-0 -translate-x-1/2 whitespace-nowrap rounded text-[11px] font-medium leading-4 tabular-nums ${day ? "bg-foreground px-1.5 text-background" : ""}`}
      style={{ left: axisDayX(x, w) }}
      data-chart-day=""
      data-anatomy="F4.4"
    >
      {day}
    </span>
  );
}

const OWN_TOKENS = "Each bar is in its own token; the lengths do not compare.";

/** How to read the scrubber's bars. */
const barsWords = (hasDebt: boolean, secondHeld?: true) =>
  secondHeld
    ? "Put in or paid in above the line, withdrawn or claimed below it"
    : hasDebt
      ? "Added or repaid above the line, withdrawn or borrowed below it"
      : "Added above the line, withdrawn below it";

/** A row of bars: the sides it adds up, and its scale in words. */
interface BarRow {
  sides: readonly FlowSide[];
  unit: (v: number) => string;
  /** Its side and token, over a row that has its own. */
  head?: string;
}

/** One row, or one a side where the sides have no common unit. */
const barRows = (model: FlowModel, hasDebt: boolean, unit: (v: number) => string): BarRow[] =>
  !model.sideUnits
    ? [{ sides: SIDES, unit }]
    : (hasDebt ? SIDES : SIDES.slice(0, 1)).map((s) => {
        const own = model.sideUnits![s];
        const label = model.labels[s];
        return {
          sides: [s],
          unit: (v) => formatFlowToken(v, own, false),
          head: label.includes(own.symbol) ? label : `${label}, ${own.symbol}`,
        };
      });
const SIDES: readonly FlowSide[] = ["collateral", "debt"];

/** A row's height, the longest bar each way in it, and the room over it for its
 *  head: one row, one under a price chart in the same card, or two. */
const ROW_ONE = { h: 136, long: 58, head: 0 };
const ROW_LOW = { h: 96, long: 40, head: 0 };
const ROW_TWO = { h: 56, long: 22, head: 14 };
/** At the foot of the screen, with no scale: one row, or two. */
const ROW_DOCK = { h: 56, long: 25, head: 0 };
const ROW_DOCK_TWO = { h: 36, long: 16, head: 0 };
/** The shortest a bar is drawn. */
const BAR_LEAST = 2;

/** A day's movements, or a short stretch's: in over the line, out under it, the
 *  collateral's next to the line. A bar's length goes by the square root of its
 *  amount, so a small one still shows; the scale says so. */
function DayBars({
  bars,
  row,
  size,
  bare,
  day,
}: {
  bars: readonly FlowBarAt[];
  row: BarRow;
  size: typeof ROW_ONE;
  /** No scale and no head beside it. */
  bare: boolean;
  /** The selected day; null at today. */
  day: number | null;
}) {
  const { sides, unit, head } = row;
  const most = barMost(bars, sides);
  const mid = size.h / 2;
  const wide = Math.max(3, Math.min(7, ...bars.map((b, i) => (i ? b.x - bars[i - 1].x - 1 : 7))));
  const longOf = (n: number) => (n > 0 ? Math.max(BAR_LEAST, size.long * binShare(n, most)) : 0);
  return (
    <div className="relative" style={{ height: size.h, marginTop: size.head }} data-flow-bars-row={sides.join(" ")}>
      {head && !bare && (
        <span className="absolute bottom-full left-0 text-[10px] leading-[14px] text-rb-500" data-flow-bars-head="">
          {head}
        </span>
      )}
      <span aria-hidden className="absolute inset-x-0 h-px bg-foreground/20" style={{ top: mid }} />
      <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" data-flow-day-bars={bars.length}>
        {bars.map((b) => {
          const chosen = day != null && day >= b.from && day <= b.to;
          const opacity = !b.on ? FADED : chosen ? 1 : day != null && b.from > day ? 0.35 : 0.8;
          return (["into", "out"] as const).map((to) => {
            const n = barSum(b[to], sides);
            const long = longOf(n);
            let from = 1.5;
            return sides.map((s) => {
              const h = n > 0 ? (long * b[to][s]) / n : 0;
              const y = to === "into" ? mid - from - h : mid + from;
              from += h;
              return h > 0 ? (
                <rect
                  key={`${b.from} ${to} ${s}`}
                  x={b.x - wide / 2}
                  y={y}
                  width={wide}
                  height={h}
                  fill={FLOW_TICK[s]}
                  opacity={opacity}
                  data-flow-bar={`${to} ${s}`}
                  data-flow-bar-faded={b.on ? undefined : ""}
                />
              ) : null;
            });
          });
        })}
      </svg>
      {/* A bar that leaves a movement out has a dash at its end. */}
      {bars.flatMap((b) =>
        (["into", "out"] as const).map((to) => {
          if (!b.gaps?.[to].some((g) => sides.includes(g.side))) return null;
          const long = longOf(barSum(b[to], sides));
          return (
            <span
              key={`${b.from} ${to}`}
              aria-hidden
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 text-[10px] font-semibold leading-none text-foreground"
              style={{
                left: b.x,
                top: mid + (to === "into" ? -1 : 1) * Math.min(long + 6, size.long + 4),
                opacity: b.on ? 1 : FADED,
              }}
              data-flow-bar-gap={to}
            >
              {NO_FIGURE}
            </span>
          );
        }),
      )}
      {most > 0 &&
        !bare &&
        (size !== ROW_TWO ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1]).map((at) => (
          <span
            key={at}
            aria-hidden
            className="pointer-events-none absolute left-full -translate-y-1/2 pl-3 text-[10px] tabular-nums text-rb-500"
            style={{ top: mid + at * size.long }}
          >
            {unit(at * at * most)}
          </span>
        ))}
    </div>
  );
}

/** The line of marks under the bars. */
const MARK_LINE_H = 22;

/** An event that a bar does not say: a warning, a rate change, or another
 *  account's act. */
const isMark = (t: FlowModel["ticks"][number]) => tickRank(t.tick) > 1 || t.byOther === true;

type LineMark = { day: number; tick?: FlowModel["ticks"][number]; change?: ChangeDay; note?: PaneNote };

/** A mark's shape, a little larger than on the strip; a market note's is its
 *  row's. */
function MarkShape({ tick, note, opacity }: { tick: FlowTick | null; note: boolean; opacity: number }) {
  const warns = tick === "liquidation" || tick === "redemption" || tick === "caution";
  return (
    <span className="relative flex" style={{ opacity }} data-flow-mark={tick ?? (note ? "note" : "change")}>
      {warns ? (
        <svg width={11} height={11} viewBox="1.5 2.5 21 19" aria-hidden>
          <path d={WARNING_TRIANGLE_PATH} fill={FLOW_TICK[tick]} />
        </svg>
      ) : tick === "rate-owner" ? (
        <i className="size-[9px] rounded-full border-2" style={{ borderColor: FLOW_TICK[tick] }} />
      ) : note ? (
        <ChartLine size={12} strokeWidth={2} className="text-rb-500" aria-hidden />
      ) : (
        <ExternalDiamond size={10} />
      )}
    </span>
  );
}

/** The marks under the bars, on the bars' days: the account's, the protocol's
 *  changes and the market notes the list shows. Where they would overlap the strongest are drawn, a day
 *  the filters leave before one they do not. Hover, focus or a press names each
 *  kind a mark stands for, how many and their days; a press goes to the mark's
 *  day. */
function MarkLine({
  ticks,
  match,
  changeDays,
  notes,
  startDay,
  x,
  w,
  top,
  day,
  onDay,
}: {
  ticks: FlowModel["ticks"];
  match: ReadonlySet<number> | null;
  changeDays: ChangeDay[];
  notes: readonly PaneNote[];
  startDay: number;
  x: (day: number) => number;
  w: number;
  top: number;
  day: number | null;
  /** A mark's day, its note, and whether the scrubber takes the press and goes
   *  there. */
  onDay: (day: number, note: PaneNote | undefined, held: boolean) => void;
}) {
  const marks: LineMark[] = [
    ...ticks.map((t) => ({ day: startDay + t.day, tick: t })),
    ...changeDays.map((c) => ({
      day: c.day,
      change: c,
      note: notes.find((n) => n.change && n.from <= c.day && c.day <= n.day),
    })),
    ...notes.filter((n) => !n.change).map((n) => ({ day: n.day, note: n })),
  ];
  const on = (m: LineMark) => !match || !m.tick || match.has(m.tick.day);
  const groups = markGroups(
    marks,
    (d) => pipX(x(d), w),
    (m) => (m.tick ? tickRank(m.tick.tick) + (match && on(m) ? 100 : 0) : m.change ? 0 : -1),
  );
  return (
    <div className="absolute inset-x-0" style={{ top, height: MARK_LINE_H }} data-flow-mark-line="">
      {groups.map(({ x: left, as, all }) => (
        <span key={all[0].day} className="absolute inset-x-0 top-1">
          <ChangeMarker
            days={all.flatMap((m) => (m.change ? [m.change] : []))}
            left={left}
            w={w}
            faded={false}
            icon={
              <MarkShape
                tick={as.tick?.tick ?? null}
                note={as.note != null && !as.change}
                opacity={!all.some(on) ? FADED : day != null && all[0].day > day ? 0.45 : 1}
              />
            }
            lead={[
              ...markWords(all.flatMap((m) => (m.tick ? [{ day: m.day, kinds: m.tick.marks ?? [] }] : []))),
              ...all.flatMap((m) => (m.note && !m.change ? [`${m.note.words}, ${dayStamp(m.day * 86_400)}`] : [])),
            ]}
            onHold={() => onDay(as.day, as.note, true)}
            onDay={() => onDay(as.day, as.note, false)}
          />
        </span>
      ))}
    </div>
  );
}

/** The scrubber under the balance chart, on its date axis and following its
 *  range: what moved each day as bars, and the marks on their own line under
 *  them. A press goes to the nearest day with an event, one the filters leave
 *  where some are on, and a drag moves the day as one on the chart does. */
function MarksStrip({
  ticks,
  match,
  startDay,
  today,
  day,
  changeDays,
  stops,
  span,
  axis,
  plotW,
  valueText,
  onPick,
  flows,
  rows,
  low,
  words,
  at: stopAt,
  docked,
  since,
}: {
  ticks: FlowModel["ticks"];
  /** The days with a match, by their stop, under a filter; the others fade. */
  match: ReadonlySet<number> | null;
  startDay: number;
  today: number;
  /** The cursor's day; null at today. */
  day: number | null;
  changeDays: ChangeDay[];
  stops: CombinedStop[];
  span: number;
  /** The chart's axis while it shows. */
  axis: FlowsLwAxis | null;
  /** Its plot's width, once it has been laid out. */
  plotW: number | null;
  valueText: string;
  onPick: (i: number) => void;
  /** What moved each day, by its stop. */
  flows: ReadonlyMap<number, DayFlow>;
  rows: readonly BarRow[];
  /** The price chart stands in the same card. */
  low: boolean;
  /** How to read the bars. */
  words: string;
  /** The cursor's stop. */
  at: number;
  /** At the foot of the screen, the whole life across it: the bars and marks
   *  alone, and a drag up or down is the page's. */
  docked: boolean;
  /** What moved since the last event was not read. */
  since: FlowModel["sinceUnread"];
}) {
  const pane = useEventPane();
  const [ref, room] = useWidth();
  const w = Math.min(plotW ?? Infinity, Math.max(0, room - (plotW == null && !docked ? SCALE_ROOM : 0)));
  const whole = useMemo(() => lifeAxis(w, startDay, span), [w, startDay, span]);
  const x = (d: number) => (axis ? axis.xClose(d) : whole(Math.min(d, today)));
  const inside = (d: number) => x(d) >= -0.5 && x(d) <= w + 0.5;
  const seen = axis ? ticks.filter((t) => inside(startDay + t.day)) : ticks;
  const notes = useEventPaneState((s) => s.notes);
  const lined = changeDays.length > 0 || notes.some((n) => !n.change) || ticks.some(isMark);
  const two = rows.length > 1;
  const size = docked ? (two ? ROW_DOCK_TWO : ROW_DOCK) : two ? ROW_TWO : low ? ROW_LOW : ROW_ONE;
  const barsH = rows.length * (size.h + size.head);
  const bars = flowBars(
    seen.map((t) => t.day),
    flows,
    (d) => pipX(x(startDay + d), w),
    match,
  );
  // How many days the chosen bar adds up, and what it leaves out, and why.
  const at = day == null ? null : day - startDay;
  const chosen = at == null ? undefined : bars.find((b) => at >= b.from && at <= b.to);
  const missing = chosen ? gapAssets(chosen).map((s) => s ?? "a token") : [];
  const left = missing.length > 0 ? `Not in this bar: ${listWords(missing)}, with no price at the event's block` : null;
  const shared = bars.some((b) => b.days.length > 1);
  // In the panel's date row both are said short.
  const noteSlot = useEventPaneState((s) => s.slots.dockNote);
  // The bars end at the last event the page read where what moved since was not.
  const short = [since && SINCE_BARS, barNote(missing, chosen?.days.length ?? 0)].filter(Boolean).join("; ");
  // The mark a press landed on, which the press goes to until it drags.
  const marked = useRef<{ day: number; note?: PaneNote; px?: number } | null>(null);
  // The market note the last answer stands for.
  const onNote = useRef<PaneNote | undefined>(undefined);
  const stopOf = (d: number) => {
    const stop = d - startDay;
    return stop <= 0 ? 0 : (stopForDay(stops, stop) ?? nearestStop(stops, stop));
  };
  const nearestAt = (px: number): number | null => {
    const m = marked.current;
    if (m) {
      m.px ??= px;
      if (Math.abs(px - m.px) < 5) {
        onNote.current = m.note;
        return stopOf(m.day);
      }
      marked.current = null;
    }
    let best: number | null = null;
    let near = Infinity;
    stops.forEach((s, i) => {
      if (!s.event && !s.live) return;
      const d = Math.abs(x(s.live ? today : startDay + s.stop) - px);
      if (d < near) [best, near] = [i, d];
    });
    onNote.current = undefined;
    for (const n of notes) {
      const d = Math.abs(x(n.day) - px);
      if (d < near) [best, near, onNote.current] = [stopOf(n.day), d, n];
    }
    return best;
  };
  const pick = (i: number, note = onNote.current) =>
    note && pane ? pane.seek(note.day, "drag", note.card) : onPick(i);
  // The loupe runs with the list and the chart's line, a frame at a time.
  const loupe = useRef<HTMLSpanElement>(null);
  const draw = () => {
    const el = loupe.current;
    if (!el) return;
    const g = pane?.glide().day ?? today;
    const lo = Math.floor(g);
    const at = x(lo) + (g > lo ? (x(lo + 1) - x(lo)) * (g - lo) : 0);
    el.style.transform = `translateX(${(at - LOUPE_W / 2).toFixed(1)}px)`;
    el.style.visibility = at < -1 || at > w + 1 ? "hidden" : "visible";
  };
  const drawRef = useRef(draw);
  drawRef.current = draw;
  useLayoutEffect(() => drawRef.current());
  useEffect(() => pane?.onGlide(() => drawRef.current()), [pane]);
  return (
    <div
      ref={ref}
      role="group"
      aria-label={`What moved each day. ${words}.`}
      onPointerDownCapture={() => (marked.current = null)}
      data-flow-marks-strip=""
      data-prov-exempt=""
    >
      {w > 0 && (
        <div style={{ width: w }}>
          <StripSlider
            stops={stops}
            at={stopAt}
            valueText={valueText}
            ariaLabel="Date, by day"
            onPick={(i) => pick(i)}
            hand={docked ? "scrub" : undefined}
            onDrop={() => (marked.current = null)}
            freeze={null}
            nearestAt={nearestAt}
            edge={axis ? w : null}
            priceOnly={false}
            // The chart beside it is the slider, where one moves the cursor.
            mirror={!docked}
          >
            <div
              className="relative"
              style={{ height: barsH + (lined ? MARK_LINE_H : 0) }}
              data-flow-pips=""
              data-flow-life={`${startDay}-${today}`}
              data-anatomy="F4.1"
            >
              <span
                ref={loupe}
                aria-hidden
                className="pointer-events-none absolute inset-y-0.5 left-0 rounded-lg border-[1.5px] border-foreground/60 bg-background"
                style={{ width: LOUPE_W }}
                data-anatomy="Z2.3"
                data-strip-loupe={day == null ? "today" : "event"}
              />
              {rows.map((row) => (
                <DayBars key={row.sides.join()} bars={bars} row={row} size={size} bare={docked} day={at} />
              ))}
              {lined && (
                <MarkLine
                  ticks={seen.filter(isMark)}
                  match={match}
                  changeDays={axis ? changeDays.filter((d) => inside(d.day)) : changeDays}
                  notes={axis ? notes.filter((n) => inside(n.day)) : notes}
                  startDay={startDay}
                  x={x}
                  w={w}
                  top={barsH}
                  day={day}
                  onDay={(d, note, held) => {
                    if (held) marked.current = { day: d, note };
                    else pick(stopOf(d), note);
                  }}
                />
              )}
            </div>
          </StripSlider>
        </div>
      )}
      {docked &&
        noteSlot &&
        short &&
        createPortal(
          <p className="text-balance text-right text-xs leading-4 text-rb-500" data-flow-bar-note="">
            {short}
          </p>,
          noteSlot,
        )}
      {/* Its line is kept while any bar adds up days, so a press moves nothing. */}
      {shared && !docked && (
        <p className="min-h-4 text-xs leading-4 text-rb-500" data-flow-bar-days={chosen?.days.length ?? ""}>
          {chosen && chosen.days.length > 1
            ? `This bar adds up ${chosen.days.length} days, ${daysInWords(chosen.days.map((d) => startDay + d))}.`
            : ""}
        </p>
      )}
      {since && !docked && (
        <p className="text-xs text-rb-500" data-flow-bars-since="">
          {SINCE_BARS[0].toUpperCase()}
          {SINCE_BARS.slice(1)}. {whySentence(since.why)}
        </p>
      )}
      {left && !docked && (
        <p className="text-xs text-rb-500" data-flow-bars-gap="">
          {left}
        </p>
      )}
    </div>
  );
}

/** What the day bars leave out, in the panel's short row and under the chart. */
const SINCE_BARS = "the bars stop at the last event read";

interface CursorDateProps {
  word: string;
  byDays: boolean;
  follow: boolean;
}

/** The events row with its cursor: the elapsed stretch on a lighter ground,
 *  and under the row the date tip at the settled day, carrying the steps.
 *  The row scrubs as the charts do: a press moves the cursor to the nearest
 *  stop and a drag carries it. The date's chevron opens the day's events
 *  inside the tip, and they stay open while the cursor moves. */
function PipRow({
  model,
  ticks,
  xClose,
  clip,
  w,
  today,
  stops,
  at,
  cx,
  dim,
  onPick,
  date,
  steps,
  changeDays,
}: {
  model: FlowModel;
  /** The days marked: the model's, or those the timeline's filters leave. */
  ticks: FlowModel["ticks"];
  /** Where an absolute day's close sits on the charts' time axis. */
  xClose: (day: number) => number;
  /** The axis pans (Lightweight Charts): a day outside the row is not drawn. */
  clip: boolean;
  w: number;
  today: number;
  stops: CombinedStop[];
  at: number;
  cx: number;
  dim: boolean;
  onPick: (i: number) => void;
  date: CursorDateProps;
  /** The step buttons, on the date's right. */
  steps: ReactNode;
  /** The protocol's changes inside the life, by day (`changesByDay`). */
  changeDays: ChangeDay[];
}) {
  const startDay = model.start / DAY_MS;
  const wrapRef = useRef<HTMLDivElement>(null);
  const pipRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  /** The stop nearest the pointer, on the charts' time axis. */
  const stopAt = (clientX: number) => {
    const el = pipRef.current;
    if (!el || stops.length === 0) return null;
    const px = clientX - el.getBoundingClientRect().left;
    let best = 0;
    let bestD = Infinity;
    stops.forEach((st, i) => {
      const d = Math.abs(xClose(st.live ? today : startDay + st.stop) - px);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };
  const pickAt = (clientX: number) => {
    const i = stopAt(clientX);
    if (i != null) onPick(i);
  };
  const atDay = stops[at]?.stop;
  const settledTick = ticks.find((k) => k.day === atDay);
  const [open, setOpen] = useState(false);
  const listId = useId();

  const left = Math.max(0, Math.min(w - PAIR_W, cx - PAIR_W / 2));
  const caret = Math.max(8, Math.min(PAIR_W - 8, cx - left));
  const kinds = settledTick?.kinds ?? [];
  const box = `rounded-lg border text-xs tabular-nums ${CURSOR_SKIN}`;

  return (
    <div ref={wrapRef} data-flow-pair="">
      <div className="relative">
        <div
          ref={pipRef}
          // A pill on a white ground (rb-900 in dark), padded only vertically so each pip
          // keeps its x on the charts' axis; the whole pill takes the press.
          className="relative h-11 cursor-crosshair touch-none select-none rounded-md bg-white py-3 sm:h-[38px] dark:bg-rb-900"
          // On a chart that pans the row ends where its plot does.
          style={clip && w > 0 ? { width: w } : undefined}
          data-flow-pips=""
          // The life's first and last UTC day, for the verifiers.
          data-flow-life={`${startDay}-${today}`}
          data-anatomy="F4.1"
          onMouseDown={holdSelection}
          onPointerDown={(e) => {
            if (e.pointerType === "mouse" && e.button !== 0) return;
            dragging.current = true;
            e.currentTarget.setPointerCapture?.(e.pointerId);
            pickAt(e.clientX);
          }}
          onPointerMove={(e) => dragging.current && pickAt(e.clientX)}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
          onLostPointerCapture={() => (dragging.current = false)}
        >
          {/* No cursor line here: the dots are pressed, and the line stands on
            the charts above. The stretch up to the cursor takes a second
            ground, so the row shows where the scrubber stands. */}
          {dim && w > 0 && (
            <span
              aria-hidden
              // Following the chart, it takes the "Follows chart" button's ground.
              className={`pointer-events-none absolute inset-y-0 left-0 rounded-l-md ${date.follow ? "bg-teal-500/15" : "bg-rb-100 dark:bg-rb-800"}`}
              style={{ width: Math.max(0, Math.min(w, cx)) }}
              data-flow-pips-elapsed=""
            />
          )}
          <div aria-hidden>
            {w > 0 &&
              visiblePips(
                clip
                  ? ticks.filter((t) => {
                      const x = xClose(startDay + t.day);
                      return x >= 0 && x <= w;
                    })
                  : ticks,
                (d) => xClose(startDay + d),
              ).map((t) => (
                <FlowPip
                  key={t.day}
                  tick={t.tick}
                  flow={t.flow}
                  byOther={t.byOther}
                  left={pipX(xClose(startDay + t.day), w)}
                  opacity={dim && xClose(startDay + t.day) > cx + 0.5 ? 0.35 : 1}
                />
              ))}
          </div>
          {w > 0 &&
            changeClusters(
              clip
                ? changeDays.filter((d) => {
                    const x = xClose(d.day);
                    return x >= 0 && x <= w;
                  })
                : changeDays,
              xClose,
            ).map((m) => (
              <ChangeMarker key={m.days[0].day} days={m.days} left={m.x} w={w} faded={dim && m.x > cx + 0.5} />
            ))}
          {/* A 1px border on the pill's ground; locked to the timeline, the sync link's teal. */}
          <span
            aria-hidden
            className={`pointer-events-none absolute inset-0 rounded-md border ${date.follow ? "border-teal-600 dark:border-teal-400" : "border-white dark:border-rb-900"}`}
            {...(date.follow && { "data-flow-pips-follow": "" })}
          />
        </div>
        {/* The date's place in the layout, under the row; the frame draws it. */}
        <div
          className="mt-2 h-11 sm:h-9"
          data-flow-cursor-date={date.follow ? "following" : date.byDays ? "cut" : "plain"}
        />
        {open && <div style={{ height: EVENTS_H + 1 }} />}
        {/* Over the pips, under the asset list that opens down over it. */}
        {w > 0 && (
          <div
            className="pointer-events-none absolute inset-y-0 z-10"
            style={{ left, width: PAIR_W }}
            data-flow-cursor-frame=""
          >
            <div className={`pointer-events-auto absolute bottom-0 left-0 w-full font-semibold text-foreground ${box}`}>
              <i
                aria-hidden
                className={`absolute bottom-full size-2 -translate-x-1/2 translate-y-1 rotate-45 border-l border-t ${CURSOR_SKIN}`}
                style={{ left: caret }}
                data-cursor-caret=""
              />
              <div className="flex min-h-[42px] items-center justify-between gap-0.5 p-0.5 sm:min-h-[34px]">
                {/* The date and its chevron, one control: it opens the day's
                    events under the date. */}
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={open ? listId : undefined}
                  aria-label={`Events on ${date.word}`}
                  onClick={() => setOpen((v) => !v)}
                  className={`${CTRL_GHOST} ${open ? CTRL_ON : CTRL_OFF} min-h-9 shrink-0 gap-0.5 whitespace-nowrap rounded-md py-0.5 pl-1 pr-0.5 font-semibold sm:min-h-7 pointer-coarse:min-h-9`}
                  data-flow-events-toggle={open ? "open" : "closed"}
                  data-anatomy="F5.1"
                >
                  <span className="inline-flex items-center gap-1.5 text-foreground" data-flow-cursor-word="">
                    {/* On a phone the row has no room for the link; the
                        timeline's sync button shows the follow. */}
                    {date.follow && (
                      <Link2 size={14} aria-hidden className="hidden text-teal-600 sm:block dark:text-teal-400" />
                    )}
                    {date.word}
                  </span>
                  <ChevronDown
                    size={12}
                    aria-hidden
                    className={`text-rb-500 transition-transform ${open ? "rotate-180" : ""}`}
                  />
                </button>
                {steps}
              </div>
              {open && (
                <div
                  id={listId}
                  data-prov-hidden=""
                  data-flow-pip-tip=""
                  className="overflow-y-auto overscroll-contain border-t border-[var(--color-rb-200)] px-2 py-1 font-medium leading-4 dark:border-[var(--color-rb-800)]"
                  style={{ height: EVENTS_H }}
                >
                  {kinds.length ? (
                    <ul className="list-disc pl-4">
                      {kinds.map((k) => (
                        <li key={k}>{k}</li>
                      ))}
                    </ul>
                  ) : (
                    <span className="block text-rb-500" data-flow-pip-none="">
                      No events
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
