"use client";

// The position page split under its docked filter row (rails-ops
// decisions/0080-the-lifetime-flows-panel-opens-as-the-events-row.md; on
// Liquity V2 first). From `PANE_QUERY` the timeline stands at the left and one
// pane at the right; below it the timeline takes the page, a panel at the foot
// of the screen has the date, the scrubber and a button, and the button or a row
// opens the pane over the whole screen (event-view.tsx). Its tabs are all about the row at
// the place (pane-select.tsx, pane-scroll.tsx): the chart
// with the flows' bars at that day, the protocol's activity on the same axis, and
// the selected event, its figures over its explanation (event-explanation.tsx), and its
// place on the map. Each is a card, swiped or slid to between the place line and
// the tabs (swipe-cards.tsx).
// The selected row hands its body to the pane (event-card.tsx); the Lifetime
// flows panel hands its bars and charts to the pane (lifetime-flows-combined.tsx). On a page with no provider, and in the
// server's render, `useEventPane` is null and each draws as before.

import type { AfterEvent } from "@/lib/shared/after-event";
import type { NoteWhen } from "@/lib/shared/note-moment";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from "react";
import { WaitLine } from "@/components/shared/ask-again";
import { TryAgain } from "@/components/shared/try-again";
import {
  FLOWS_PARTS,
  hasPaneTab,
  paneWhy,
  shownPaneTab,
  type PaneParts,
  type PaneTab,
  type PaneWhy,
} from "@/lib/shared/pane-tabs";
import {
  figureTabSearch,
  figureTabsOf,
  shownFigureTab,
  heldFigureTab,
  holdFigureTab,
  linkedFigureTab,
  type FigurePart,
  type FigureTab,
} from "@/lib/shared/figure-tabs";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { useChainId } from "@/lib/shared/chain-context";
import { eventMarkdownHref, useMenuCopied } from "@/components/shared/event-card-menu";
import { ViewMarkdownRow } from "@/components/shared/event-page-aside";
import { ShareEventRow } from "@/components/shared/event-share";
import { ToolsMenu, ToolsMenuItem } from "@/components/shared/tools-menu";
import { chainMeta, explorerUrl } from "@/lib/shared/chains";
import { shortAddr } from "@/lib/shared/format-event";
import { steppedReading } from "@/lib/shared/stepped-reading";
import { eventIdIn } from "@/lib/shared/event-landing";
import { EVENT_PAGE_WORDS as W } from "@/lib/shared/event-page-words";
import { CardTabStrip } from "@/components/shared/info-disclosure";
import { EventView } from "@/components/shared/event-view";
import { PaneFullButton, usePaneFull } from "@/components/shared/pane-full";
import { SwipeCards } from "@/components/shared/swipe-cards";
import { markPage, usePageMark } from "@/lib/shared/page-marks";
import { LwNotice } from "@/components/shared/lw-attribution";

const PANE_QUERY = "(min-width: 768px)";

/** The pane's `card` while the row over the timeline is chosen, the position
 *  as it stands today (today-row.tsx). */
export const TODAY_CARD = "today";

/** Where a part of the pane is drawn, by portal. */
export type PaneSlot =
  | "filters"
  | "risk"
  | "place"
  | "steps"
  | "dockPlace"
  | "dockNote"
  | "scrubber"
  | "title"
  | "party"
  | "copies"
  | "chart"
  | "activity"
  | "explanation"
  | "figures"
  | "standing"
  | "more"
  | "learn";

/** The event, or the run's hidden events, at the line: their numbers and first
 *  and last moments, and a single event's transaction, moment, block and address. */
export interface PanePlace {
  lo: number;
  hi: number;
  /** A row the page adds to the list, which its count leaves out. */
  uncounted?: true;
  tx: string | null;
  ts: number | null;
  block: number | null;
  href: string | null;
  /** Unix seconds. */
  from: number;
  to: number;
}

/** A market note's row in the list: a stop of the scrubber, which is no event. */
export interface PaneNote {
  /** Its card. */
  card: string;
  /** The absolute UTC day it stands on, and a run's first. */
  day: number;
  from: number;
  /** When its change was, which the charts take their day from. */
  when: NoteWhen;
  words: string;
  /** A protocol change, whose marks the scrubber has from the flows. */
  change: boolean;
}

/** The value column a sheet draws in the pane (event-sheet.tsx). */
export type SheetCol = "tokens" | "usd";

interface PaneState {
  /** Beside the timeline, or over it, a screen of its own. */
  place: "side" | "over";
  /** That screen is open. */
  open: boolean;
  /** Beside the timeline, the pane fills the window (pane-full.tsx). */
  full: boolean;
  /** The panel at the foot of a narrow screen has been in. */
  docked: boolean;
  /** The tab that shows, and the one last asked for: null until the reader or
   *  the link asks, and the pane stands on Chart where the position has one. */
  tab: PaneTab;
  asked: PaneTab | null;
  /** The card whose body the pane draws, set once the scroll rests, and its
   *  transaction (null for a group, which holds several). */
  card: string | null;
  tx: string | null;
  /** The page draws the position as it stands today in the pane
   *  (first-view/pane-today.tsx), so the timeline has a row for it. */
  today: boolean;
  /** What that row's figures rest on where today's balances were not read
   *  (lib/shared/flows-last-point.ts): the row's words and the pane's heading;
   *  null where they were. */
  notToday: { word: string; reading: string } | null;
  /** The events at the place: the row's, a run's all of them. */
  events: readonly string[];
  /** The row at the line, set as it is reached. */
  at: PanePlace | null;
  /** The strip stands on a day whose events the list does not hold: one older
   *  than every row, or one being read, or whose read failed. */
  before: false | "earlier" | "reading" | "failed";
  /** No step goes further back: the last row of the list is chosen, and the
   *  list reads none past it. */
  oldest: boolean;
  /** That row is where the history opens. */
  opening: boolean;
  /** Past the newest event loaded stand newer ones the page cannot load. */
  stopped: boolean;
  /** The list stands at today, or on its first event where it has no row for
   *  today. */
  newest: boolean;
  /** Under a filter, on a day with no match: the moment of the match shown. */
  noMatch: number | null;
  /** The UTC days that hold a match, under a filter; "unread" while one may be
   *  missing, and null with no filter. */
  matches: ReadonlySet<number> | "unread" | null;
  /** The market notes the list shows. */
  notes: readonly PaneNote[];
  /** The position right after the selected event, which the Chart tab draws in
   *  place of the day's close (chart-after.tsx); null where the page reads
   *  none. */
  after: AfterEvent | null;
  /** The chosen event has a Markdown page (event-card.tsx). */
  markdown: boolean;
  /** What draws the place line: the strip where the page has one, else the
   *  list (pane-place-line.tsx). */
  placeBy: "strip" | "list" | null;
  /** How many events the timeline holds. */
  total: number;
  /** What the Chart tab, and the flows over its chart, have to draw (lib/shared/pane-tabs.ts). */
  parts: PaneParts;
  /** Why the chosen event's account is not stated, where a read of it alone
   *  failed, and what reads it again. */
  figuresWhy: PaneWhy | null;
  /** A part of the strip is open in it: the filters, Display or the dates. */
  stripOpen: boolean;
  /** The parts Figures has tabs for, and the open one; null where
   *  the sheet is drawn whole (lib/shared/figure-tabs.ts). */
  figureParts: readonly FigurePart[] | null;
  figureTab: FigureTab;
  /** The parts the selected row's figures hold; null until they are drawn. */
  figureHeld: readonly FigurePart[] | null;
  sheetCol: SheetCol;
  /** The Figures card is in view, whole or part way through a swipe. */
  eventSeen: boolean;
  /** The price chart stands under Risk and limits, which every row then has. */
  riskChart: boolean;
  /** The price chart under Risk was asked for before the history was read. */
  riskAsked: boolean;
  /** The event a link opened the page on, once the list stands on it. */
  landed: string | null;
  /** The list's scroll chooses the event shown (Display, "Sync timeline"). */
  synced: boolean;
  slots: Partial<Record<PaneSlot, HTMLElement | null>>;
}

/** The moment the strip, the list and the charts share, in days
 *  (lib/shared/pane-scroll.ts); null at today. Its listeners write to the
 *  page once a frame and set no React state there. */
export interface PaneGlide {
  day: number | null;
  /** What moves it: the list's scroll, or a press on the strip or a chart. */
  by: "scroll" | "drag";
}

export interface EventPane {
  /** A picture of the page (the home page's example): the pane stands beside
   *  the list, the strip docks nowhere and the newest row is the place. */
  still: boolean;
  glide: () => PaneGlide;
  setGlide: (day: number | null, by: PaneGlide["by"]) => void;
  onGlide: (fn: () => void) => () => void;
  /** Puts the list on a day (null: today), at once under a drag, or by a
   *  scroll the reader sees; `card` names the row of that day, where it is a
   *  market note's. The timeline sets it (pane-scroll.tsx). */
  seek: (day: number | null, how: "drag" | "scroll", card?: string) => void;
  /** Scrolls a card to the line. */
  seekCard: (id: string) => void;
  /** Scrolls the next older (-1) or newer (1) row to the line, or the
   *  oldest. */
  step: (dir: -1 | 1 | "oldest") => void;
  /** Puts an event's row at the line, for a link that landed on it, and holds
   *  it there while the page above settles. */
  land: (eventId: string) => void;
  /** Chooses an event by its id, wherever the timeline keeps it. */
  choose: (eventId: string) => void;
  get: () => PaneState;
  /** `tab` asks for a tab. */
  set: (patch: Partial<Omit<PaneState, "asked">>) => void;
  subscribe: (fn: () => void) => () => void;
}

function createPane(still = false): EventPane {
  let state: PaneState = {
    place: "side",
    open: false,
    full: false,
    docked: false,
    tab: "chart",
    asked: null,
    card: null,
    tx: null,
    today: false,
    notToday: null,
    events: [],
    at: null,
    before: false,
    oldest: false,
    opening: false,
    stopped: false,
    newest: true,
    noMatch: null,
    matches: null,
    notes: [],
    after: null,
    markdown: false,
    placeBy: null,
    total: 0,
    parts: { chart: "drawn", flows: "drawn" },
    figureParts: null,
    figureTab: "overview",
    figureHeld: null,
    sheetCol: "usd",
    eventSeen: still,
    landed: null,
    synced: false,
    riskChart: false,
    riskAsked: false,
    stripOpen: false,
    figuresWhy: null,
    slots: {},
  };
  const subs = new Set<() => void>();
  let glide: PaneGlide = { day: null, by: "scroll" };
  const gliders = new Set<() => void>();
  return {
    still,
    glide: () => glide,
    setGlide: (day, by) => {
      if (glide.day === day && glide.by === by) return;
      glide = { day, by };
      gliders.forEach((fn) => fn());
    },
    onGlide: (fn) => {
      gliders.add(fn);
      return () => gliders.delete(fn);
    },
    seek: () => {},
    seekCard: () => {},
    step: () => {},
    land: () => {},
    choose: () => {},
    get: () => state,
    set: (patch) => {
      const asked = patch.tab ?? state.asked;
      const next = { ...state, ...patch, asked, tab: shownPaneTab(asked, patch.parts ?? state.parts) };
      if ((Object.keys(next) as (keyof PaneState)[]).every((k) => state[k] === next[k])) return;
      state = next;
      subs.forEach((fn) => fn());
    },
    subscribe: (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}

const PaneContext = createContext<EventPane | null>(null);
const IDLE = createPane();

/** Whether any part of the selected event's card is in view, its figures
 *  over its explanation: its reads wait for that. */
export const paneShowsBody = (s: PaneState): boolean => s.eventSeen && (s.place === "side" || s.open);

/** Whether the event's figures are the part that shows: over the timeline the
 *  chart has no tab, and stands over them. */
export const paneShowsFigures = (s: PaneState): boolean =>
  s.tab === "figures" || (s.place === "over" && s.tab === "chart");

/** The pane, where the page draws one. */
export function useEventPane(): EventPane | null {
  return useContext(PaneContext);
}

export function useEventPaneState<T>(select: (s: PaneState) => T): T {
  const pane = useContext(PaneContext) ?? IDLE;
  const read = () => select(pane.get());
  return useSyncExternalStore(pane.subscribe, read, read);
}

/** The parts the row has a tab for: its own figures', and Risk's chart. */
const heldTabs = ({ figureHeld: held, riskChart }: PaneState): readonly FigurePart[] | null =>
  held && riskChart && !held.includes("risk") ? [...held, "risk"] : held;

/** The tab under Figures that stands open. */
export const openFigureTab = (s: PaneState): FigureTab => shownFigureTab(s.figureTab, heldTabs(s));

/** The open tab under Figures; null where the sheet is drawn whole. */
export const useFigureTab = (): FigureTab | null => useEventPaneState((s) => (s.figureParts ? openFigureTab(s) : null));

/** Tells the pane which parts the row it draws has figures for, so it offers
 *  no tab with nothing under it. Null: not known yet, and the last row's stand. */
export function useHeldFigures(held: readonly FigurePart[] | null): void {
  const pane = useEventPane();
  const key = held?.join(" ") ?? null;
  useLayoutEffect(() => {
    if (!pane || key == null || (pane.get().figureHeld?.join(" ") ?? null) === key) return;
    pane.set({ figureHeld: key === "" ? [] : (key.split(" ") as FigurePart[]) });
  }, [pane, key]);
}

/** Opens Figures on the tab the link asks for, or the visit's last, then keeps
 *  both to what is open. */
function useFigureParts(pane: EventPane | null, parts: readonly FigurePart[] | undefined): void {
  useLayoutEffect(() => {
    if (!pane || !parts || pane.still) return;
    const linked = linkedFigureTab(window.location.search, parts);
    pane.set({
      figureParts: parts,
      figureTab: linked ?? heldFigureTab(parts) ?? "overview",
      ...(linked ? { tab: "figures" as const } : {}),
    });
    let written = "";
    const write = () => {
      const { tab, asked, figureTab } = pane.get();
      // The link has the tab that stands; the visit keeps the one asked for.
      const stands = openFigureTab(pane.get());
      // The pane is set as the page scrolls too.
      const { pathname, search, hash } = window.location;
      const now = `${tab} ${asked} ${figureTab} ${stands} ${pathname}`;
      if (written === now) return;
      written = now;
      holdFigureTab(figureTab);
      // An event's address opens on its figures and need not say so.
      const own = stands === "overview" && eventIdIn(pathname) != null;
      const next = figureTabSearch(search, tab === "figures" && asked === tab && !own ? stands : null);
      // The query is written again only where the tab in it changed.
      if (linkedFigureTab(search, parts) !== linkedFigureTab(next, parts))
        window.history.replaceState(window.history.state, "", `${pathname}${next}${hash}`);
    };
    // Back takes the link to what it was before the event was opened.
    const again = () => {
      written = "";
      write();
    };
    window.addEventListener("popstate", again);
    const off = pane.subscribe(write);
    return () => {
      off();
      window.removeEventListener("popstate", again);
    };
  }, [pane, parts]);
}

/** Gives the page under it a pane, and says where it stands. */
export function EventPaneRoot({ children, still = false }: { children: ReactNode; still?: boolean }) {
  const [pane] = useState(() => createPane(still));
  const [on, setOn] = useState(false);
  useLayoutEffect(() => {
    if (still) return setOn(true);
    const q = window.matchMedia(PANE_QUERY);
    const place = () => pane.set({ place: q.matches ? "side" : "over", open: false, full: false });
    place();
    setOn(true);
    q.addEventListener("change", place);
    return () => q.removeEventListener("change", place);
  }, [pane, still]);
  return <PaneContext.Provider value={on ? pane : null}>{children}</PaneContext.Provider>;
}

/** The filter row's seat: it docks at the window's top, and states its
 *  height for the pane under it. A part that opens in it (`stripOpen`,
 *  strip-part.tsx) makes the strip's ground taller over the rows and is no part
 *  of that height, so nothing on the page moves. */
export function PaneStrip({ children }: { children: ReactNode }) {
  const pane = useEventPane();
  const ref = useRef<HTMLDivElement>(null);
  const docks = pane != null && !pane.still;
  const open = useEventPaneState((s) => s.stripOpen);
  useLayoutEffect(() => {
    const el = ref.current?.firstElementChild as HTMLElement | null | undefined;
    if (!docks || !el) return;
    const root = document.documentElement;
    const measure = () => {
      const part = el.querySelector<HTMLElement>("[data-strip-part]")?.offsetHeight ?? 0;
      root.style.setProperty("--pane-strip-h", `${el.offsetHeight - part}px`);
      // Its ground runs from edge to edge of the window.
      const { left, right } = el.getBoundingClientRect();
      el.style.setProperty("--strip-l", `${-left}px`);
      el.style.setProperty("--strip-r", `${right - root.clientWidth}px`);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    // The heading takes no band here (header-band.tsx).
    const release = markPage("panePage");
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
      release();
      root.style.removeProperty("--pane-strip-h");
    };
  }, [docks]);
  return (
    <>
      {/* Where the strip stands before it docks (pane-scroll.tsx). */}
      {docks && <div data-pane-dock="" data-sticky-head="" />}
      <div
        ref={ref}
        {...(docks ? { "data-pane-strip": "", "data-anatomy": "Z2", "data-strip-open": open ? "" : undefined } : {})}
      >
        <div {...(docks ? { "data-strip-ground": "" } : {})}>
          {pane && <Slot name="filters" pane={pane} />}
          {children}
        </div>
      </div>
    </>
  );
}

const TABS: { key: PaneTab; label: string }[] = [
  { key: "chart", label: "Chart" },
  { key: "figures", label: "Figures" },
  { key: "activity", label: "Activity" },
  { key: "map", label: "Map" },
];

/** The tab for what the whole market does on the strip's axis. */
export interface PaneActivity {
  /** The tab's word ("Redemptions"). */
  label: string;
  /** Its series is in hand: the flow history carries it
   *  (`FlowTimeline.activity`), and the pane draws it. */
  read: "reading" | "failed" | "done";
  /** Told when the tab opens: the page reads the series then. */
  onOpen: () => void;
  /** Figures over the chart. */
  head?: ReactNode;
}

/** The timeline beside its pane; the timeline alone where there is none.
 *  `map` draws the place's events on the position's map
 *  (`useEventPaneState`), and is left out where maps are held. */
export function PaneSplit({
  children,
  flows,
  map,
  activity,
  figureParts,
}: {
  children: ReactNode;
  /** What the Chart tab has where no flows panel is on the page to
   *  say; null where one is (lifetime-flows-panel.tsx). */
  flows: PaneParts | null;
  map?: ReactNode;
  activity?: PaneActivity;
  /** The parts Figures gives a tab each; a constant. */
  figureParts?: readonly FigurePart[];
}) {
  const pane = useEventPane();
  useFigureParts(pane, figureParts);
  const side = useEventPaneState((s) => s.place === "side");
  const synced = useEventPaneState((s) => s.synced) || pane?.still === true;
  useLayoutEffect(() => {
    if (flows) pane?.set({ parts: flows });
  }, [pane, flows]);
  const chartTab = useEventPaneState((s) => hasPaneTab("chart", s.parts));
  const charts = chartTab || activity != null;
  // The pane runs on to the page's end, past the list and what
  // stands under it, so the end of the list never carries them up.
  const split = useRef<HTMLDivElement>(null);
  const still = pane?.still === true;
  const column = useRef<HTMLDivElement>(null);
  const full = usePaneFull(pane, column, split, !still);
  useLayoutEffect(() => {
    const el = split.current;
    const main = el?.closest("main");
    if (!el || !main || still) return;
    const ro = new ResizeObserver(() => {
      const run = main.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom;
      el.style.setProperty("--pane-run", `${Math.max(0, run)}px`);
    });
    ro.observe(main);
    ro.observe(el);
    return () => ro.disconnect();
  }, [still]);
  // A synced list has more room over its first row (globals.css, `--pane-room`).
  // Where that room has scrolled past, turning the switch moves no row.
  const room = useRef<number | null>(null);
  useLayoutEffect(() => {
    const list = split.current?.querySelector("[data-spine-list]");
    if (!list || still) return;
    const was = room.current;
    room.current = parseFloat(getComputedStyle(list).marginTop) || 0;
    const strip = document.querySelector("[data-pane-strip]")?.getBoundingClientRect().bottom ?? 0;
    const by = room.current - (was ?? room.current);
    if (by && list.getBoundingClientRect().top - by < strip) window.scrollBy({ top: by, behavior: "instant" });
  }, [synced, still]);
  return (
    <div ref={split} className={pane && side ? "grid grid-cols-2 items-start gap-x-6 lg:gap-x-10" : undefined}>
      {/* The pane stands before the list for the Tab key, which reaches the
          steps from the strip, and is drawn after it. */}
      {pane && side && (
        // The tabs and the foot stick to the bottom of the window, on however
        // much of the pane is in view, and never over its place line.
        <div
          ref={column}
          className="relative order-last mb-[calc(-1*var(--pane-run,0px))] min-w-0 self-stretch"
          {...full}
        >
          <Pane pane={pane} map={map} activity={activity} />
          {!pane.still && (
            <div data-pane-foot-rail="">
              <div data-pane-base="">
                <PaneTabs pane={pane} map={map} activity={activity} />
                <PaneFoot />
              </div>
            </div>
          )}
        </div>
      )}
      <div className="min-w-0" {...(pane ? { "data-pane-list": synced ? "sync" : "free" } : {})}>
        {children}
        {/* TradingView's notice, a condition of the charts' licence: these
            pages draw no footer (ui-jobs 1140; lw-attribution.tsx). */}
        {pane && !still && charts && (
          <p className="mt-6 text-[11px] text-rb-500" data-lw-attribution="pane">
            <LwNotice />
          </p>
        )}
      </div>
      {pane && !side && (
        <>
          <PaneDock pane={pane} />
          <PaneOver pane={pane} map={map} activity={activity} />
        </>
      )}
    </div>
  );
}

const BEFORE_LIST = {
  earlier: "This date is earlier than the events in the list.",
  reading: "Loading this date's events…",
  failed: "This date's events are not loaded.",
};

/** Why a tab stands empty, and what reads its part again. */
export function WhyNone({ why, again, wait }: PaneWhy) {
  if (!again) return why;
  return wait ? (
    <WaitLine wait={wait} ask={again}>
      {why}
    </WaitLine>
  ) : (
    <TryAgain ask={again}>{why}</TryAgain>
  );
}

/** The tabs the position has parts for. */
function usePaneTabs(map: ReactNode, activity: PaneActivity | undefined) {
  const parts = useEventPaneState((s) => s.parts);
  const hasMap = map != null;
  const activityWord = activity?.label;
  return useMemo(
    () =>
      TABS.filter(
        (t) =>
          hasPaneTab(t.key, parts) && (t.key !== "map" || hasMap) && (t.key !== "activity" || activityWord != null),
      ).map((t) => (t.key === "activity" ? { ...t, label: activityWord! } : t)),
    [hasMap, activityWord, parts],
  );
}

/** The pane's tabs, at its foot. */
function PaneTabs({ pane, map, activity }: { pane: EventPane; map?: ReactNode; activity?: PaneActivity }) {
  const tab = useEventPaneState((s) => s.tab);
  return (
    <div className="shrink-0" data-pane-head="" data-anatomy="Z3.1">
      <CardTabStrip
        className="justify-center py-3"
        pills="track"
        idBase="event-pane"
        tabs={usePaneTabs(map, activity)}
        openTab={tab}
        onOpenTabChange={(k) => pane.set({ tab: k as PaneTab })}
      />
    </div>
  );
}

/** The height the row's figures last stood at, which the line in their place
 *  keeps while a day's events load: the chart over them stays where the
 *  reader's hand is. */
function useFiguresHeight(pane: EventPane): number {
  const figures = useEventPaneState((s) => s.slots.figures);
  const explanation = useEventPaneState((s) => s.slots.explanation);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const parts = [figures, explanation].flatMap((el) => el ?? []);
    const ro = new ResizeObserver(() => {
      if (pane.get().before === false) setHeight(parts.reduce((sum, el) => sum + el.offsetHeight, 0));
    });
    parts.forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [pane, figures, explanation]);
  return height;
}

/** The selected event's parts, for the pane beside the timeline and the one
 *  over it: the row's own tabs, its figures, and why a part is not drawn. */
function useFiguresCard(pane: EventPane) {
  const parts = useEventPaneState((s) => s.parts);
  const figuresWhy = useEventPaneState((s) => s.figuresWhy);
  const before = useEventPaneState((s) => s.before);
  const figureParts = useEventPaneState((s) => s.figureParts);
  const figureHeld = useEventPaneState((s) => heldTabs(s)?.join(" ") ?? null)?.split(" ");
  const riskChart = useEventPaneState((s) => s.riskChart);
  const riskAsked = useEventPaneState((s) => s.riskAsked);
  const figureTab = useFigureTab() ?? "overview";
  const height = useFiguresHeight(pane);
  // The price chart is the position's, and stands whatever day's events load.
  const tabbed = !before || riskChart;
  const held = figureTabsOf((figureParts ?? []).filter((p) => figureHeld?.includes(p) ?? true));
  const why = (t: PaneTab) => {
    const none: PaneWhy | null =
      paneWhy(t, parts) ?? (t !== "figures" ? null : before ? { why: BEFORE_LIST[before] } : figuresWhy);
    return (
      none && (
        <p
          className={`${t === "figures" && !before ? "pb-3" : "py-6"} text-sm text-rb-500`}
          style={t === "figures" && before && riskChart ? { minHeight: height } : undefined}
          data-pane-none=""
        >
          <WhyNone {...none} />
        </p>
      )
    );
  };
  /** `under`: the row's tabs stand over them. */
  const figures = (under: boolean) => (
    <>
      {!before && why("figures")}
      <Slot name="risk" pane={pane} hidden={figureTab !== "risk"} />
      {riskChart && figureTab === "risk" && riskAsked && why("chart")}
      {/* It stands empty until then: what comes into it is read out. */}
      <div role="status">{before && why("figures")}</div>
      <Slot
        name="figures"
        pane={pane}
        {...(under
          ? { id: "event-figures-panel", role: "tabpanel", "aria-labelledby": `event-figures-tab-${figureTab}` }
          : {})}
      />
      <Slot name="explanation" pane={pane} hidden={!!before || (figureParts != null && figureTab !== "overview")} />
    </>
  );
  return { held, tabbed, figureTab, before, why, figures };
}

/** What the whole market did, or where its read is. */
function ActivityCard({ pane, activity, seen }: { pane: EventPane; activity: PaneActivity; seen: boolean }) {
  return (
    <>
      {activity.head}
      {activity.read !== "done" && (
        <p className="py-6 text-sm text-rb-500" role="status">
          {activity.read === "failed"
            ? `The ${activity.label.toLowerCase()} could not be read. Reload to try again.`
            : `Reading the ${activity.label.toLowerCase()}…`}
        </p>
      )}
      <Slot name="activity" pane={pane} hidden={!seen} />
    </>
  );
}

function Pane({ pane, map, activity }: { pane: EventPane; map?: ReactNode; activity?: PaneActivity }) {
  const tab = useEventPaneState((s) => s.tab);
  const card = useEventPaneState((s) => s.card);
  const { held, tabbed, figureTab, before, why, figures } = useFiguresCard(pane);
  // A row with nothing but its overview draws no tabs.
  const strip = held.length > 1 && tabbed;
  const openActivity = activity?.onOpen;
  useEffect(() => {
    if (tab === "activity") openActivity?.();
  }, [tab, openActivity]);
  const tabs = usePaneTabs(map, activity);
  const box = useRef<HTMLDivElement>(null);
  const place = useRef<HTMLDivElement>(null);
  // The run of the tabs and the foot starts under the place line (globals.css,
  // `data-pane-foot-rail`).
  useLayoutEffect(() => {
    const p = place.current;
    const column = box.current?.parentElement;
    const h = box.current?.querySelector<HTMLElement>("[data-pane-head]");
    if (!column || !p) return;
    const ro = new ResizeObserver(() => {
      column.style.setProperty("--pane-head-h", `${p.offsetHeight + (h?.offsetHeight ?? 0)}px`);
    });
    ro.observe(p);
    if (h) ro.observe(h);
    return () => ro.disconnect();
  }, []);
  // A chart is laid out from the first time its card comes into view; the
  // activity chart runs on its axis.
  const [charted, setCharted] = useState(false);
  const [mapped, setMapped] = useState(false);
  const onSeen = useCallback(
    (keys: readonly string[]) => {
      pane.set({ eventSeen: keys.includes("figures") });
      if (keys.includes("chart") || keys.includes("activity")) setCharted(true);
      if (keys.includes("map")) setMapped(true);
    },
    [pane],
  );
  const cards = {
    figures: (
      <>
        {strip && (
          <CardTabStrip
            className="pb-3"
            pills="chips"
            idBase="event-figures"
            label="Figures"
            anatomy="Z3.4"
            tabs={held}
            openTab={figureTab}
            onOpenTabChange={(k) => pane.set({ figureTab: k as FigureTab })}
          />
        )}
        {figures(strip)}
      </>
    ),
    chart: (
      <>
        <Slot name="chart" pane={pane} hidden={!charted} />
        {why("chart")}
      </>
    ),
    activity: activity && (
      <>
        {why("activity")}
        <ActivityCard pane={pane} activity={activity} seen={charted} />
      </>
    ),
    map: mapped && map,
  };
  return (
    <div ref={box} data-event-pane={tab} data-anatomy="Z3">
      <div ref={place} className="flow-root shrink-0 px-[var(--pane-pad)]">
        <div className="h-8" data-pane-place="">
          <Slot name="place" pane={pane} />
          {!pane.still && <PaneFullButton pane={pane} />}
        </div>
        {/* The event's word, the same whichever card is in view. */}
        <div className="flex h-13 items-baseline gap-2.5 pt-2.5">
          <h3
            className="min-w-0 truncate text-xl font-semibold leading-7 text-foreground"
            data-pane-heading=""
            data-anatomy="Z3.5"
            data-prov-exempt=""
          >
            <span hidden={!!before}>
              <Slot name="title" pane={pane} />
            </span>
          </h3>
          <Slot name="party" pane={pane} hidden={!!before} />
        </div>
      </div>
      <SwipeCards
        cards={tabs.map((t) => ({ key: t.key, node: cards[t.key] }))}
        at={tab}
        onAt={(k) => pane.set({ tab: k as PaneTab })}
        onSeen={onSeen}
        idBase="event-pane"
        top={`${card} ${figureTab}`}
      />
      {pane.still && <PaneTabs pane={pane} map={map} activity={activity} />}
    </div>
  );
}

/** How far back from the page's end the panel stays. */
const END_SLACK = 32;

/** Whether the panel at the foot of the screen is in: from where the strip
 *  docks at the window's top, and at the page's end, which a short list reaches
 *  first. */
function useDockIn(): boolean {
  const [shown, setShown] = useState(false);
  useLayoutEffect(() => {
    let frame = 0;
    const judge = () => {
      frame = 0;
      const seat = document.querySelector("[data-pane-dock]")?.getBoundingClientRect();
      const left = document.body.getBoundingClientRect().bottom - window.innerHeight;
      setShown((was) => (seat != null && seat.top <= 1) || left <= (was ? END_SLACK : 2));
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(judge);
    };
    judge();
    const ro = new ResizeObserver(soon);
    ro.observe(document.body);
    window.addEventListener("scroll", soon, { passive: true });
    window.addEventListener("resize", soon);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener("scroll", soon);
      window.removeEventListener("resize", soon);
    };
  }, []);
  return shown;
}

/** At the foot of the screen where the pane has no room beside the timeline:
 *  the date, the scrubber, and the button that opens the event they stand on.
 *  The page keeps its room at the end whether it is in or not. */
function PaneDock({ pane }: { pane: EventPane }) {
  const shown = useDockIn();
  usePageMark("dockAt", shown ? "in" : "out");
  const today = useEventPaneState((s) => s.card === TODAY_CARD);
  const none = useEventPaneState((s) => s.card == null || s.before !== false);
  const reading = useEventPaneState((s) => paneWhy("chart", s.parts)?.why === FLOWS_PARTS.reading.chart.why);
  // The charts' read waits for this (position-page.tsx).
  useEffect(() => {
    if (shown) pane.set({ docked: true });
  }, [pane, shown]);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty("--pane-peek", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--pane-peek");
    };
  }, []);
  return (
    <div
      ref={box}
      role="region"
      aria-label="Date and events"
      inert={!shown}
      data-event-dock={shown ? "in" : "out"}
      data-anatomy="Z3.3"
    >
      {/* What the bar on the date adds up or leaves out, in the date's row. */}
      <div className="flex min-h-8 items-center justify-between gap-3">
        <Slot name="dockPlace" pane={pane} />
        <Slot name="dockNote" pane={pane} />
      </div>
      <Slot name="scrubber" pane={pane} {...(reading ? { "data-scrubber-wait": "" } : {})} />
      <button
        type="button"
        onClick={() => pane.set({ open: true })}
        disabled={none}
        aria-haspopup="dialog"
        className="focus-ring flex h-11 w-full cursor-pointer items-center justify-center rounded-full bg-foreground text-sm font-medium text-background disabled:cursor-default disabled:opacity-40"
        data-event-view-open=""
      >
        {today ? "View position" : "View event"}
      </button>
    </div>
  );
}

/** The pane over the whole screen: the chart, then one row of tabs with the
 *  event's own parts first. */
function PaneOver({ pane, map, activity }: { pane: EventPane; map?: ReactNode; activity?: PaneActivity }) {
  const open = useEventPaneState((s) => s.open);
  const tab = useEventPaneState((s) => s.tab);
  const card = useEventPaneState((s) => s.card);
  const back = useEventPaneState((s) => !s.oldest && s.before === false);
  const on = useEventPaneState((s) => !s.newest && !s.stopped && s.before !== "reading" && s.before !== "failed");
  const { held, tabbed, figureTab, before, why, figures } = useFiguresCard(pane);
  const shown = tab === "activity" || (tab === "map" && map != null) ? tab : "figures";
  const own = !tabbed ? [] : held.length ? held : [{ key: "overview" as const, label: "Overview" }];
  const tabs = [
    ...own,
    ...(activity ? [{ key: "activity", label: activity.label }] : []),
    ...(map != null ? [{ key: "map", label: "Map" }] : []),
  ];
  const strip = tabs.length > 1;
  const at = shown === "figures" ? figureTab : shown;
  const openActivity = activity?.onOpen;
  useEffect(() => {
    if (open && shown === "activity") openActivity?.();
  }, [open, shown, openActivity]);
  // Drawn from the first time it is opened, and kept.
  const [opened, setOpened] = useState(false);
  const [mapped, setMapped] = useState(false);
  useLayoutEffect(() => {
    pane.set({ eventSeen: shown === "figures" });
    if (open) setOpened(true);
    if (open && shown === "map") setMapped(true);
  }, [pane, open, shown]);
  return (
    <EventView
      open={open}
      onOpen={() => pane.set({ open: true })}
      onClose={() => pane.set({ open: false })}
      onStep={(dir) => pane.step(dir)}
      can={{ back, on }}
      event={card}
      label="Event details"
      data={{ "data-event-pane": tab, "data-anatomy": "Z3.6" }}
      title={
        <>
          <h2
            className="line-clamp-2 text-balance text-2xl font-medium leading-7 text-foreground"
            data-pane-heading=""
            data-anatomy="Z3.5"
            data-prov-exempt=""
          >
            {/* A block, so the clamp counts the words' lines alone. */}
            <span className="block" hidden={!!before}>
              <Slot name="title" pane={pane} />
            </span>
          </h2>
          <Slot name="party" pane={pane} hidden={!!before} />
          <Slot name="place" pane={pane} />
        </>
      }
      steps={<Slot name="steps" pane={pane} />}
    >
      {{
        fixed: (
          <>
            <Slot name="chart" pane={pane} hidden={!opened} />
            {why("chart")}
            {strip && (
              <CardTabStrip
                className="pb-2 pt-3"
                pills="chips"
                idBase="event-figures"
                label="Figures"
                anatomy="Z3.4"
                tabs={tabs}
                openTab={at}
                onOpenTabChange={(k) =>
                  pane.set(k === "activity" || k === "map" ? { tab: k } : { tab: "figures", figureTab: k as FigureTab })
                }
              />
            )}
          </>
        ),
        figures: (
          <div id="event-pane-panel">
            <div hidden={shown !== "figures"}>{figures(strip && shown === "figures")}</div>
            {activity && (
              <div hidden={shown !== "activity"}>
                <ActivityCard pane={pane} activity={activity} seen={opened} />
              </div>
            )}
            {mapped && <div hidden={shown !== "map"}>{map}</div>}
            <PaneFoot />
          </div>
        ),
      }}
    </EventView>
  );
}

/** The event at the line by its number, "40 of 68", or a run's first and last. */
function PlaceCount() {
  const at = useEventPaneState((s) => s.at);
  const total = useEventPaneState((s) => s.total);
  const text = at && placeCountText(at, total);
  if (!text) return null;
  const [n, rest] = text.split(" of ");
  return (
    <span className="block truncate text-rb-500" data-place-count="">
      <span className="font-semibold text-foreground">{n}</span> of {rest}
    </span>
  );
}

function placeCountText(at: PanePlace, total: number): string | null {
  if (at.uncounted || at.lo <= 0 || total <= 0) return null;
  return W.event_of(at.lo, total, at.hi === at.lo ? undefined : at.hi);
}

/** Under the overview's summary, the position as it stands today in full, which
 *  the flows panel draws here (lifetime-flows-panel.tsx). Nothing on a page
 *  with no pane. */
export function StandingSlot() {
  const pane = useEventPane();
  return pane && <Slot name="standing" pane={pane} />;
}

type FootValue = "count" | "block" | "hash";
const FOOT_VALUE = steppedReading<FootValue>("rails.pane-foot-value", ["count", "block", "hash"]);

/** The pane's foot, the same under every tab: Copy for LLM at the left, and at
 *  the right the event's number, its block or its transaction hash, one at a
 *  time, then its menu. A run has its numbers alone. */
function PaneFoot() {
  const pane = useEventPane();
  const at = useEventPaneState((s) => s.at);
  const total = useEventPaneState((s) => s.total);
  // Where the line is short the value is cut; the button and the menu stay whole.
  return (
    <div
      className="[&>[data-pane-slot]]:shrink-0"
      data-pane-foot=""
      data-anatomy="Z3.2"
      data-prov-exempt=""
      data-event-share={at?.href ?? undefined}
      data-event-tx-hash={at?.tx ?? undefined}
      data-event-block={at?.block ?? undefined}
      data-event-count={(at && placeCountText(at, total)) ?? undefined}
    >
      {pane && at?.href && <Slot name="copies" pane={pane} />}
      <span className="ml-auto inline-flex min-w-0 items-center gap-1.5">
        <FootValueLine at={at} />
        {at?.tx && <FootMenu key={at.tx} at={at} tx={at.tx} />}
      </span>
    </div>
  );
}

/** One of the event's values. A press shows the next, and the choice holds from
 *  event to event. */
function FootValueLine({ at }: { at: PanePlace | null }) {
  const total = useEventPaneState((s) => s.total);
  // The first on the server render; the stored choice lands after mount.
  const [chosen, setChosen] = useState<FootValue>(FOOT_VALUE.first);
  useEffect(() => setChosen(FOOT_VALUE.stored()), []);
  if (!at?.tx) return <PlaceCount />;
  const { tx, block } = at;
  const count = placeCountText(at, total);
  const can = (v: FootValue) => (v === "count" ? count != null : v === "block" ? block != null : true);
  const shown = can(chosen) ? chosen : FOOT_VALUE.next(chosen, can);
  const next = FOOT_VALUE.next(shown, can);
  const value = shown === "count" ? <PlaceCount /> : shown === "block" ? block : shortAddr(tx);
  const look = `min-w-0 text-rb-500 ${shown === "hash" ? "font-mono" : ""}`;
  if (next === shown) return <span className={`truncate ${look}`}>{value}</span>;
  const said = `${W.foot_value[shown](shown === "count" ? count! : shown === "block" ? `${block}` : tx)} ${W.foot_next[next]}.`;
  return (
    <button
      type="button"
      onClick={() => {
        setChosen(next);
        FOOT_VALUE.store(next);
      }}
      aria-label={said}
      title={said}
      className={`focus-ring relative cursor-pointer rounded-sm transition-colors after:absolute after:-inset-y-3.5 after:-left-2 after:right-0 after:content-[''] hover:text-foreground ${look}`}
      data-foot-value={shown}
    >
      <span className="block truncate">{value}</span>
    </button>
  );
}

/** The chosen event's ⋮. */
function FootMenu({ at, tx }: { at: PanePlace; tx: string }) {
  const chainId = useChainId();
  const markdown = useEventPaneState((s) => s.markdown);
  return (
    <span className="-mr-1.5 inline-flex shrink-0">
      <ToolsMenu variant="event" label="Event menu" heading="Event" up>
        {(close) => (
          <>
            <FootCopyRows tx={tx} block={at.block} />
            <ToolsMenuItem
              item="view-explorer"
              icon={<ArrowUpRight size={16} />}
              title={W.view_explorer(chainMeta(chainId).explorerName)}
              subtitle={W.view_explorer_hint}
              href={explorerUrl(chainId, "tx-logs", tx)}
              external
              offsite
              onClick={close}
            />
            {at.href && <ShareEventRow href={at.href} close={close} />}
            {at.href && markdown && <ViewMarkdownRow href={eventMarkdownHref(at.href)} close={close} />}
          </>
        )}
      </ToolsMenu>
    </span>
  );
}

function FootCopyRows({ tx, block }: { tx: string; block: number | null }) {
  const [copied, copy] = useMenuCopied();
  const row = (key: string, title: string, hint: string, value: string) => (
    <ToolsMenuItem
      item={`copy-${key}`}
      icon={copied === key ? <Check size={16} /> : <Copy size={16} />}
      title={title}
      subtitle={copied === key ? W.copied : hint}
      copied={copied === key}
      onClick={() => copy(key, value)}
    />
  );
  return (
    <>
      {row("hash", W.copy_hash, shortAddr(tx), tx)}
      {block != null && row("block", W.copy_block, W.copy_block_hint(block), `${block}`)}
    </>
  );
}

function Slot({
  name,
  pane,
  ...rest
}: { name: PaneSlot; pane: EventPane; "data-scrubber-wait"?: string } & Pick<
  ComponentProps<"div">,
  "hidden" | "id" | "role" | "aria-labelledby"
>) {
  const ref = useCallback(
    (el: HTMLDivElement | null) => pane.set({ slots: { ...pane.get().slots, [name]: el } }),
    [pane, name],
  );
  return <div ref={ref} {...rest} data-pane-slot={name} />;
}
