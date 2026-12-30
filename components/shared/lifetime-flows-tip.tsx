"use client";

// The Lifetime flows panel's segment panels (rails-ops
// reference/lifetime-flows-scrubber.md, "A segment's panel"). A click, a tap
// or Enter on a bar's segment (or anywhere on a busy bar's track) opens its
// panel; a second click, Escape, the close button or a click outside closes
// it. From the phone breakpoint up (PHONE_QUERY) the panel is a popover over
// the bar, held inside the viewport; below it, a bottom sheet with a drag
// handle and a close button (mobile-sheet.tsx), and the page does not scroll
// behind it.
//
// The panel is interactive: every figure carries its receipt (<Prov>, inside
// the flows panel's receipts scope, since a portal keeps React context), and
// the token chips filter the timeline where the page offers that. The cursor
// keeps working while a panel is open: the line strip, the ticks and the
// controls do not count as outside, the panel's own arrows step the cursor,
// and the open panel restates its figures at each new date (a segment that
// has no width at the new date closes its panel).
//
// The side's sum is one signed line per component in whole dollars, landing
// on what is held or owed at the date (lib/shared/flows-sum.ts): the printed
// lines add to the printed total.

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { MobileSheet } from "@/components/shared/mobile-sheet";
import { Prov, provInspector } from "@/components/shared/provenance";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { useFlowMark } from "@/components/shared/flow-focus-context";
import { PHONE_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import {
  flowAssetProv,
  flowOpeningProv,
  flowRemainderProv,
  flowSegmentProv,
} from "@/lib/shared/flows-timeline-provenance";
import {
  apportionDollars,
  NO_FIGURE,
  sideSumRows,
  smallAmountText,
  sumBasis,
  wholeUsd,
  withoutWords,
} from "@/lib/shared/flows-sum";
import { flowNotes, withNote } from "@/lib/shared/flow-notes";
import { fmtPositionAmount } from "@/components/shared/position-row";
import type { AfterSides } from "@/lib/shared/after-event";
import { roundAway } from "@/lib/shared/shown-usd";
import { barShare, shownValue, wordSide } from "@/lib/shared/flows-timeline";
import { viewWord } from "@/lib/utils/format";
import type {
  FlowAssetHeld,
  FlowHatch,
  FlowModel,
  FlowSegment,
  FlowSide,
  FlowSideState,
  FlowUnit,
} from "@/lib/shared/flows-timeline";

// ── The bars' fills, and the sum's swatches ─────────────────────────────────

// The position axes' hues (color-grammar §6): blue the supplied side, green
// the debt. Each outflow kind takes its own hatch (standards/lexicon.md).
export interface SideHue {
  solid: string;
  line: string;
  hatch: string;
  /** An inflow's faded fill. */
  swatch: string;
  /** The hue's name in the how-to-read ("Green"). */
  name: string;
}
export type FlowHues = Record<FlowSide, SideHue>;
const BLUE: SideHue = {
  solid: "var(--color-blue-500)",
  line: "rgba(96, 165, 250, 0.9)",
  hatch: "rgba(96, 165, 250, 0.75)",
  swatch: "rgba(96, 165, 250, 0.35)",
  name: "Blue",
};
export const DEFAULT_HUES: FlowHues = {
  collateral: BLUE,
  debt: {
    solid: "var(--color-green-400)",
    line: "rgba(74, 222, 128, 0.9)",
    hatch: "rgba(74, 222, 128, 0.7)",
    swatch: "rgba(74, 222, 128, 0.35)",
    name: "Green",
  },
};
/** A second bar that is paid in to the position, not owed (a Polaris
 *  stability-pool deposit's pETH): violet-400, apart from the blue beside it
 *  and from the party pink the events row uses. */
export const PAID_IN_HUES: FlowHues = {
  collateral: BLUE,
  debt: {
    // The token, with its value where Tailwind has not emitted it.
    solid: "var(--color-violet-400, #a78bfa)",
    line: "rgba(167, 139, 250, 0.9)",
    hatch: "rgba(167, 139, 250, 0.75)",
    swatch: "rgba(167, 139, 250, 0.35)",
    name: "Violet",
  },
};
/** The hues a page's flows draw in: the panel's, the event cards' sums. A
 *  page sets the second side's solid as `--flow-debt` on its root too, for
 *  the parts drawn from CSS (the chart, the events row). */
export const FlowHuesContext = createContext<FlowHues>(DEFAULT_HUES);
export const useFlowHues = (): FlowHues => useContext(FlowHuesContext);
// A liquidation in the critical red; a redemption in the caution orange
// (caution-400 / caution-500, color-grammar.md §5).
const TONE_HATCH = { liquidation: "rgba(248, 113, 113, 0.75)", redemption: "rgba(251, 146, 60, 0.75)" };
const TONE_LINE = { liquidation: "rgba(239, 68, 68, 0.9)", redemption: "rgba(249, 115, 22, 0.9)" };

/** A 6px tile of the hatch, in `color`. */
function hatchImage(hatch: FlowHatch, color: string): CSSProperties {
  const c = encodeURIComponent(color);
  const paths: Record<FlowHatch, string> = {
    reverse: `<path d='M-1,5 l2,2 M0,0 l6,6 M5,-1 l2,2' stroke='${c}' stroke-width='1.6'/>`,
    forward: `<path d='M-1,1 l2,-2 M0,6 l6,-6 M5,7 l2,-2' stroke='${c}' stroke-width='1.6'/>`,
    cross: `<path d='M0,0 l6,6 M6,0 l-6,6' stroke='${c}' stroke-width='1.1'/>`,
    vertical: `<path d='M1.5,0 v6 M4.5,0 v6' stroke='${c}' stroke-width='1.2'/>`,
    horizontal: `<path d='M0,1.5 h6 M0,4.5 h6' stroke='${c}' stroke-width='1.2'/>`,
    // Horizontal lines broken and offset row to row, like brick: kin to the
    // repay-with-collateral lines, and apart from them at bar size.
    dashes: `<path d='M0,1.5 h3 M3,4.5 h3' stroke='${c}' stroke-width='1.4'/>`,
    // A horizontal zigzag, one a tile: kin to the repay-with-collateral
    // lines, and apart from the dashes interest takes.
    zigzag: `<path d='M0,4.5 L1.5,1.5 L3,4.5 L4.5,1.5 L6,4.5' fill='none' stroke='${c}' stroke-width='1.1'/>`,
    // One dot a tile, a square grid: a diagonal pair of dots reads as the
    // reverse diagonal at bar size.
    dots: `<circle cx='3' cy='3' r='1.3' fill='${c}'/>`,
    // The inflow textures, drawn thin over the faded hue.
    grid: `<path d='M0,0.5 h6 M0.5,0 v6' stroke='${c}' stroke-width='1'/>`,
    checker: `<path d='M0,0 h3 v3 h-3 Z M3,3 h3 v3 h-3 Z' fill='${c}'/>`,
    rings: `<circle cx='3' cy='3' r='1.6' fill='none' stroke='${c}' stroke-width='0.9'/>`,
  };
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='6' height='6'>${paths[hatch]}</svg>`;
  return { backgroundImage: `url("data:image/svg+xml,${svg}")`, backgroundSize: "6px 6px", backgroundRepeat: "repeat" };
}

/** Every line's fill (standards/lexicon.md, lifetime bars' fills): what is
 *  held solid in the side's hue; each outflow a hatch no other outflow has, in the side's hue
 *  (a liquidation or a redemption in its tone's); each inflow the side's
 *  faded hue with a texture of its line, or none for the side's first inflow
 *  (Deposited, Borrowed). No two lines of a side share a fill, and the bar,
 *  the Key, the filter menu and the event card's sum draw a line alike. */
export function fillStyle(
  side: FlowSide,
  s: Pick<FlowSegment, "fill" | "hatch" | "tone">,
  hues: FlowHues = DEFAULT_HUES,
): CSSProperties {
  const h = hues[side];
  if (s.fill === "in") return inflowStyle(h, s.hatch);
  if (s.fill !== "out") return { background: h.solid };
  const hatch = s.hatch ?? (s.tone && s.tone !== "exit" ? "forward" : "reverse");
  if (s.tone === "liquidation" || s.tone === "redemption")
    return { ...hatchImage(hatch, TONE_HATCH[s.tone]), boxShadow: `inset 0 0 0 1px ${TONE_LINE[s.tone]}` };
  return { ...hatchImage(hatch, h.hatch), boxShadow: `inset 0 0 0 1px ${h.line}` };
}

/** The inflow swatch: the side's hue, faded, as the towers' key drew what
 *  came in, with the line's texture over it. */
function inflowStyle(h: SideHue, hatch?: FlowHatch): CSSProperties {
  if (!hatch) return { background: h.swatch };
  return { ...hatchImage(hatch, h.line), backgroundColor: h.swatch };
}

/** A line's swatch in a side's sum: its segment's fill on the bar; an inflow,
 *  which the bar does not draw, its faded, textured fill. */
export const sumSwatch =
  (side: FlowSide, hues: FlowHues = DEFAULT_HUES) =>
  (s: FlowSegment): CSSProperties | null =>
    s.fill === "estimate" ? null : fillStyle(side, s, hues);

/** What the panels read of the cursor: the date in words, and the steps. The
 *  view that owns the cursor provides it (Combined, the busy bars, the
 *  scrubber without a line). */
export interface FlowCursor {
  /** The date the figures are at, for "Held at 5 Jul '25": "at 5 Jul '25",
   *  "today (30 Sep '26)", "at close, 28 Jul '26". */
  at: string;
  prev?: () => void;
  next?: () => void;
  canPrev?: boolean;
  canNext?: boolean;
  /** False while the bars are greyed (before their window): no panel opens. */
  live?: boolean;
}
/** The model's token axis, where the figures are a token's (Morpho); null,
 *  USD. The scrubber provides it from `FlowModel.unit`. */
export const FlowUnitContext = createContext<FlowUnit | null>(null);
/** The model the chart draws, for what a figure's words depend on. */
export const FlowModelContext = createContext<FlowModel | null>(null);
/** Each side's token, where the sides have none in common (Frankencoin;
 *  `FlowModel.sideUnits`). */
export const FlowSideUnitsContext = createContext<Record<FlowSide, FlowUnit> | null>(null);
/** The figures' token: the side's own where it has one. */
export const useFlowUnit = (side?: FlowSide): FlowUnit | undefined => {
  const unit = useContext(FlowUnitContext);
  const sides = useContext(FlowSideUnitsContext);
  const alone = useContext(FlowModelContext)?.alone;
  return (side ? (alone?.[side] ?? sides?.[side]) : undefined) ?? unit ?? undefined;
};

export const FlowCursorContext = createContext<FlowCursor | null>(null);

/** On a page that ties the panel to its timeline (the Aave and Liquity families), a segment
 *  opens a short tip instead of its panel: a click, a tap or Enter shows its
 *  line, its value and its share of the bar (`SegmentTipBody`), in the same
 *  popover or bottom sheet. Hovering shows nothing. The view that draws the
 *  bars provides it (Combined). */
export const SegmentTipContext = createContext<true | null>(null);

/** Marks the parts of the panel that move the cursor: a pointer there does
 *  not close an open segment panel. */
export const KEEP_PANEL = { "data-flow-keep-panel": "" } as const;

/** One asset's part of a segment, as the segment's panel lists it. */
export type PanelPart = { symbol: string; usd: number; token?: boolean };

/** Lets a tip's body ask its popover for a panel's width, while its list is open. */
const PanelWideContext = createContext<(wide: boolean) => void>(() => {});

/** Rows a segment's panel lists before it counts the rest. */
const PANEL_ROWS = 6;
const POP_W = 336;
const GUTTER = 12;

/** The popover or the sheet around a panel's body. `anchor` finds the
 *  segment (or the busy track) the panel belongs to. */
export function FlowPanelShell({
  label,
  anchor,
  onClose,
  focusOnOpen,
  width: asked = POP_W,
  children,
}: {
  label: string;
  anchor: () => HTMLElement | null;
  onClose: () => void;
  /** Opened from the keyboard: focus moves into the panel. */
  focusOnOpen: boolean;
  /** The popover's width in px (a segment's tip is narrower than a panel). */
  width?: number;
  children: ReactNode;
}) {
  const phone = useMediaQuery(PHONE_QUERY);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const [wide, setWide] = useState(false);
  const popW = wide ? POP_W : asked;
  const latest = useRef({ anchor, onClose });
  useLayoutEffect(() => {
    latest.current = { anchor, onClose };
  });

  // Placed over the segment, clamped inside the viewport; under it where the
  // room above is short. Re-placed on scroll, resize and each render (the
  // segments move as the cursor does, after their 200ms transition).
  useLayoutEffect(() => {
    if (phone) return;
    const place = () => {
      const a = latest.current.anchor();
      const el = ref.current;
      if (!a || !el) return;
      const r = a.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const width = Math.min(popW, vw - GUTTER * 2);
      const h = el.offsetHeight;
      const mid = r.left + r.width / 2;
      const left = Math.min(Math.max(GUTTER, mid - width / 2), vw - GUTTER - width);
      const above = r.top - 8 - h;
      const top = above >= GUTTER || r.bottom + 8 + h > vh - GUTTER ? Math.max(GUTTER, above) : r.bottom + 8;
      setPos((p) => (p && p.top === top && p.left === left && p.width === width ? p : { top, left, width }));
    };
    place();
    const t = window.setTimeout(place, 230);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  });

  // A click outside closes it: outside the panel, its segment, the controls
  // that move the cursor, and the receipt the inspector opened from it.
  useEffect(() => {
    if (phone) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || ref.current?.contains(t) || latest.current.anchor()?.contains(t)) return;
      if (t.closest?.("[data-flow-keep-panel], [data-prov-chrome], [aria-modal='true']")) return;
      latest.current.onClose();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [phone]);

  // Escape closes it and returns focus to its segment, after a receipt opened
  // from it and before the inspector turns off.
  useEffect(() => {
    if (phone) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || provInspector.getPin()) return;
      e.preventDefault();
      const a = latest.current.anchor();
      latest.current.onClose();
      a?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [phone]);

  // Once, as it opens, after it is placed (a hidden panel takes no focus).
  const focused = useRef(false);
  useEffect(() => {
    if (!focusOnOpen || phone || !pos || focused.current) return;
    focused.current = true;
    ref.current?.focus();
  }, [focusOnOpen, phone, pos]);

  if (typeof document === "undefined") return null;
  const body = <PanelWideContext.Provider value={setWide}>{children}</PanelWideContext.Provider>;
  if (phone)
    return (
      <MobileSheet label={label} mode="live" dismiss onClose={onClose}>
        <div className="text-sm" data-anatomy="F3.3" data-flow-panel="sheet">
          {body}
        </div>
      </MobileSheet>
    );
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      data-anatomy="F3.3"
      data-flow-panel="popover"
      className="fixed z-[var(--z-popover)] max-h-[calc(100vh-24px)] overflow-y-auto rounded-2xl border p-3 text-xs text-foreground shadow-lg outline-none"
      style={{
        top: pos?.top ?? 0,
        left: pos?.left ?? 0,
        width: pos?.width ?? popW,
        visibility: pos ? undefined : "hidden",
        background: "var(--rb-tooltip-bg)",
        borderColor: "var(--rb-tooltip-border)",
      }}
    >
      <button
        type="button"
        onClick={() => {
          const a = latest.current.anchor();
          onClose();
          a?.focus();
        }}
        aria-label="Close"
        className="absolute right-1.5 top-1.5 inline-flex size-7 items-center justify-center rounded-md text-rb-500 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rb-400"
        data-flow-panel-close=""
      >
        <X size={14} aria-hidden />
      </button>
      {body}
    </div>,
    document.body,
  );
}

const capitalised = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The panel's first line: the date its figures are at, with the cursor's
 *  steps either side. */
function PanelDate({ cursor }: { cursor: FlowCursor | null }) {
  if (!cursor) return null;
  const words = capitalised(cursor.at);
  const btn =
    "inline-flex size-7 shrink-0 items-center justify-center rounded-md text-rb-500 hover:text-foreground disabled:opacity-30 disabled:hover:text-rb-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rb-400";
  return (
    <div className="-ml-1 mb-1.5 flex items-center gap-0.5 pr-7 text-rb-500" data-flow-panel-date="">
      {cursor.prev && (
        <button
          type="button"
          className={btn}
          aria-label="Previous event"
          disabled={!cursor.canPrev}
          onClick={cursor.prev}
        >
          <ChevronLeft size={14} aria-hidden />
        </button>
      )}
      <span className="tabular-nums" aria-live="polite">
        {words}
      </span>
      {cursor.next && (
        <button type="button" className={btn} aria-label="Next event" disabled={!cursor.canNext} onClick={cursor.next}>
          <ChevronRight size={14} aria-hidden />
        </button>
      )}
    </div>
  );
}

/** A segment's tip on the Aave and Liquity families: the date its figures are at, its
 *  swatch and line, its value and its share of its bar's length (everything
 *  that came in on that side); on a busy bar, what is held. A figure that
 *  stands without an asset ends by saying so. On what is held, "What's in this
 *  total" opens the side's sum and each asset in it. */
export function SegmentTipBody({
  side,
  seg,
  st,
  when,
  isLive,
  daily,
  share: withShare = true,
  held,
  swatch,
  words,
}: {
  side: FlowSide;
  seg: FlowSegment;
  st: FlowSideState;
  when: string;
  isLive: boolean;
  daily: boolean;
  /** False on a busy bar, drawn at the scale of what is held. */
  share?: boolean;
} & Pick<Parameters<typeof SideSumTable>[0], "held" | "swatch" | "words">) {
  const [listed, setListed] = useState(false);
  const setWide = useContext(PanelWideContext);
  useLayoutEffect(() => {
    setWide(listed);
    return () => setWide(false);
  }, [setWide, listed]);
  const hues = useFlowHues();
  const cursor = useContext(FlowCursorContext);
  const unit = useFlowUnit(side);
  const model = useContext(FlowModelContext);
  const said = wordSide(model, side);
  const notes = model && flowNotes(model);
  const after = useContext(FlowsAfterContext);
  const share = withShare ? barShare(st, seg) : null;
  if (after && seg.fill === "held") return <AfterTip side={side} label={seg.label} unit={unit} {...after} />;
  const pct =
    share == null ? null : share > 0 && share < 1 ? "under 1%" : `${Math.round(share).toLocaleString("en-US")}%`;
  return (
    <div className="flex flex-col gap-1" data-flow-seg-tip={side}>
      {cursor && (
        <p className="pr-7 text-rb-500 tabular-nums" data-flow-panel-date="">
          {capitalised(cursor.at)}
        </p>
      )}
      <div className="flex items-center gap-2 pr-6 text-sm font-semibold">
        <span aria-hidden className="inline-block h-3 w-4 shrink-0 rounded-[2px]" style={fillStyle(side, seg, hues)} />
        <span>{seg.label}</span>
        <span className="ml-auto tabular-nums">
          <Prov
            info={withNote(
              flowSegmentProv(seg, said, when, isLive, daily, unit, (u) => wholeUsd(u, unit)),
              notes?.segment(seg, side, when, isLive),
            )}
          >
            {lineText(seg, wholeUsd(shownValue(seg), unit))}
          </Prov>
        </span>
      </div>
      {pct && (
        <p className="text-rb-500" data-flow-seg-share="" data-prov-exempt="">
          {pct} of the{" "}
          {model?.secondHeld ? viewWord(model.labels[side]) : side === "collateral" ? "collateral" : "debt"} bar
        </p>
      )}
      {seg.without && seg.without.length > 0 && !listed && (
        <p className="text-rb-500" data-flow-seg-without="" data-prov-exempt="">
          {capitalised(withoutWords(seg.without))}
        </p>
      )}
      {seg.leaves && (
        <p className="text-rb-500" data-flow-seg-leaves="" data-prov-exempt="">
          Without {seg.leaves.what}
        </p>
      )}
      {seg.fill === "held" && (
        <button
          type="button"
          aria-expanded={listed}
          onClick={() => setListed(!listed)}
          className="focus-ring inline-flex min-h-6 cursor-pointer items-center gap-1 self-start rounded text-rb-500 underline underline-offset-2 hover:text-foreground"
          data-flow-seg-list={listed ? "open" : "shut"}
        >
          {"What's in this total"}
          <ChevronDown size={12} aria-hidden className={listed ? "rotate-180" : undefined} />
        </button>
      )}
      {listed && seg.fill === "held" && (
        <SideSumTable
          side={side}
          st={st}
          held={held}
          when={when}
          isLive={isLive}
          daily={daily}
          swatch={swatch}
          words={words}
        />
      )}
    </div>
  );
}

/** The position right after the selected event, which the bars then draw as
 *  held (chart-after.tsx), and its moment in words. */
export interface FlowsAfter {
  sides: AfterSides;
  at: string;
}
export const FlowsAfterContext = createContext<FlowsAfter | null>(null);

function AfterTip({ side, label, unit, sides, at }: FlowsAfter & { side: FlowSide; label: string; unit?: FlowUnit }) {
  const model = useContext(FlowModelContext);
  const after = sides[side];
  if (!after) return null;
  const { usd, prov, without, assets } = after;
  return (
    <div className="flex flex-col gap-1" data-flow-seg-tip={side} data-flow-seg-after="">
      <p className="pr-7 text-rb-500 tabular-nums" data-flow-panel-date="">
        {capitalised(at)}
      </p>
      <div className="flex items-center gap-2 pr-6 text-sm font-semibold">
        <span>{label}</span>
        <span className="ml-auto tabular-nums">
          <Prov info={withNote(prov, model && flowNotes(model).of(side).total("event"))}>{wholeUsd(usd, unit)}</Prov>
        </span>
      </div>
      {without && (
        <p className="text-right text-rb-500" data-anatomy="T2.5" data-total-without="">
          {without}
        </p>
      )}
      {/* data-prov-exempt: the receipt above names each. */}
      <ul className="tabular-nums text-rb-500" data-prov-exempt="">
        {assets.map((a) => (
          <li key={a.symbol} className="flex justify-between gap-4">
            <span>
              {fmtPositionAmount(String(a.amount))} {a.symbol}
            </span>
            <span>{a.usd == null ? `${NO_FIGURE} price unavailable` : wholeUsd(a.usd, unit)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A segment's panel body: its name and figure, its assets, then the side's
 *  sum. A busy bar's panel (`seg` the held segment, `busy`) names the side. */
export function SegmentPanelBody({
  side,
  seg,
  title,
  parts,
  st,
  held,
  when,
  isLive,
  daily,
  swatch,
  words,
}: {
  side: FlowSide;
  seg: FlowSegment;
  /** The panel's heading: the segment's name, or on a busy bar the side's. */
  title: string;
  /** The segment's assets, largest first; none on a busy bar. */
  parts: PanelPart[];
  st: FlowSideState;
  /** The side's assets held or owed at the date. */
  held: FlowAssetHeld[];
  when: string;
  isLive: boolean;
  daily: boolean;
  /** Each line's swatch: the segment's own fill. */
  swatch: (s: FlowSegment) => CSSProperties | null;
  /** The balancing item's name, for the basis line. */
  words: { rest: string };
}) {
  const cursor = useContext(FlowCursorContext);
  const unit = useFlowUnit(side);
  const model = useContext(FlowModelContext);
  const said = wordSide(model, side);
  const notes = model && flowNotes(model);
  const markOf = useFlowMark();
  // In dollars each part is its cents, shown to the dollar (ui-jobs 743); a
  // token's parts are rounded together to add to the figure.
  const partDollars = unit
    ? apportionDollars(
        parts.map((p) => p.usd),
        Math.round(seg.value),
      )
    : parts.map((p) => roundAway(p.usd));
  const shownParts = parts.slice(0, PANEL_ROWS);
  return (
    <div className="flex flex-col gap-1" data-flow-tip={side}>
      <PanelDate cursor={cursor} />
      <div className="flex items-baseline gap-2 pr-6 text-sm font-semibold">
        <span>{title}</span>
        <span className="ml-auto tabular-nums">
          <Prov
            info={withNote(
              flowSegmentProv(seg, said, when, isLive, daily, unit, (u) => wholeUsd(u, unit)),
              notes?.segment(seg, side, when, isLive),
            )}
          >
            {lineText(seg, wholeUsd(shownValue(seg), unit))}
          </Prov>
        </span>
      </div>
      {shownParts.length > 0 && (
        <ul className="flex flex-col gap-0.5" data-flow-panel-assets="">
          {shownParts.map((p, i) => (
            <li key={p.symbol} className="flex items-center gap-1.5 text-rb-500">
              {p.token !== false && (
                <TokenChipIcon symbol={p.symbol} address={markOf(p.symbol).address ?? undefined} size={14} />
              )}
              <span>{p.symbol}</span>
              <span className="ml-auto tabular-nums">
                <Prov
                  info={withNote(
                    flowAssetProv(p.symbol, seg, said, when, isLive, daily, unit),
                    notes?.token(seg, p.symbol, side, when, isLive),
                  )}
                >
                  {wholeUsd(partDollars[i], unit)}
                </Prov>
              </span>
            </li>
          ))}
          {parts.length > PANEL_ROWS && <li className="text-rb-500">{parts.length - PANEL_ROWS} more</li>}
        </ul>
      )}
      <SideSumTable
        side={side}
        st={st}
        held={held}
        when={when}
        isLive={isLive}
        daily={daily}
        swatch={swatch}
        words={words}
      />
    </div>
  );
}

/** The side's sum: one signed line per component, the total under a rule,
 *  and what makes up the total, asset by asset. */
function SideSumTable({
  side,
  st,
  held,
  when,
  isLive,
  daily,
  swatch,
  words,
}: {
  side: FlowSide;
  st: FlowSideState;
  held: FlowAssetHeld[];
  when: string;
  isLive: boolean;
  daily: boolean;
  swatch: (s: FlowSegment) => CSSProperties | null;
  words: { rest: string };
}) {
  const cursor = useContext(FlowCursorContext);
  const unit = useFlowUnit(side);
  const model = useContext(FlowModelContext);
  const said = wordSide(model, side);
  const notes = model && flowNotes(model);
  const markOf = useFlowMark();
  const sum = sideSumRows(st, unit);
  const heldWord = said === "collateral" ? "Held" : "Owed";
  const at = cursor?.at ?? (isLive ? "now" : `at ${when}`);
  const heldAssets = held.filter((h) => h.unread || h.usd >= 0.5 || (h.amount ?? 0) > 0);
  const heldDollars = unit
    ? apportionDollars(
        heldAssets.map((h) => h.usd),
        sum.total.dollars,
      )
    : heldAssets.map((h) => roundAway(h.usd));
  const sw = (s: FlowSegment | null) => {
    const style = s ? swatch(s) : null;
    return <span aria-hidden className="inline-block size-2.5 shrink-0 rounded-[2px]" style={style ?? undefined} />;
  };
  const provFor = (kind: string, seg: FlowSegment) =>
    kind === "rest"
      ? flowRemainderProv(
          seg.label,
          said,
          when,
          seg.note,
          seg.market,
          { held: sum.total.dollars, lines: sum.lines.filter((l) => l.kind !== "rest") },
          unit,
          seg.moves,
        )
      : kind === "opening"
        ? flowOpeningProv(seg, said, unit)
        : flowSegmentProv(seg, said, when, isLive, daily, unit);
  return (
    <div className="mt-1.5 border-t pt-1.5" style={{ borderColor: "var(--rb-tooltip-border)" }}>
      <p className="mb-1 text-[11px] leading-snug text-rb-500" data-flow-panel-basis="">
        {sumBasis(st, words.rest, heldWord.toLowerCase(), at)}
      </p>
      <table className="w-full border-collapse tabular-nums" data-flow-tip-sum={side}>
        <tbody>
          {sum.lines.map((l) => (
            <tr key={l.key} data-flow-sum-line={l.kind}>
              <td className="w-3 py-0.5 pr-0.5 text-right align-middle text-rb-500">{l.sign}</td>
              <td className="w-4 py-0.5 align-middle">{sw(l.kind === "rest" ? null : l.seg)}</td>
              <td className="py-0.5 pr-2 text-rb-500">
                {l.label}
                {l.leftOut && <span className="block text-[11px] leading-snug">{l.leftOut}</span>}
              </td>
              <td className="whitespace-nowrap py-0.5 text-right">
                <Prov info={withNote(provFor(l.kind, l.seg), notes?.segment(l.seg, side, when, isLive))}>
                  {l.amount}
                </Prov>
              </td>
            </tr>
          ))}
          <tr className="font-semibold" data-flow-sum-line="total">
            <td className="border-t py-0.5" style={{ borderColor: "var(--rb-tooltip-border)" }} />
            <td className="border-t py-0.5 align-middle" style={{ borderColor: "var(--rb-tooltip-border)" }}>
              {sw(sum.total.seg)}
            </td>
            <td className="border-t py-0.5 pr-2" style={{ borderColor: "var(--rb-tooltip-border)" }}>
              {heldWord} {at}
            </td>
            <td
              className="whitespace-nowrap border-t py-0.5 text-right"
              style={{ borderColor: "var(--rb-tooltip-border)" }}
            >
              <Prov
                info={withNote(
                  flowSegmentProv(sum.total.seg, said, when, isLive, daily, unit, () => sum.total.amount),
                  notes?.segment(sum.total.seg, side, when, isLive),
                )}
              >
                {sum.total.amount}
              </Prov>
            </td>
          </tr>
          {heldAssets.map((h, i) => (
            <tr key={`${h.side}:${h.symbol}`} className="text-rb-500" data-flow-sum-line="asset">
              <td />
              <td />
              <td className="py-0.5 pr-2">
                <span className="inline-flex items-center gap-1.5 pl-2">
                  {(h.amount != null || h.unread) && (
                    <TokenChipIcon symbol={h.symbol} address={markOf(h.symbol).address ?? undefined} size={14} />
                  )}
                  {h.without || (unit && h.unpriced && h.amount)
                    ? `${smallAmountText(h.amount ?? 0)} ${h.symbol}`
                    : h.symbol}
                </span>
              </td>
              <td className="whitespace-nowrap py-0.5 text-right">
                <Prov
                  info={withNote(
                    flowAssetProv(h.symbol, sum.total.seg, said, when, isLive, daily, unit),
                    notes?.token(sum.total.seg, h.symbol, side, when, isLive),
                  )}
                >
                  {h.unpriced ? NO_FIGURE : wholeUsd(heldDollars[i], unit)}
                </Prov>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
