"use client";

// The position page split under its docked filter row (rails-ops
// decisions/0080-the-lifetime-flows-panel-opens-as-the-events-row.md; on
// Liquity V2 first). From `PANE_QUERY` the timeline stands at the left and one
// pane at the right; below it the timeline takes the page and the pane is a
// sheet at the foot of the screen, its tabs always in view and its body raised
// by one of them, by a row or by its handle. Its tabs are all about the row at
// the place (pane-select.tsx, pane-scroll.tsx): the chart
// with the flows' bars at that day, the protocol's activity on the same axis, and
// the selected event, its figures over its explanation (event-explanation.tsx), and its
// place on the map. Each is a card, swiped or slid to between the place line and
// the tabs (swipe-cards.tsx). The events' rail stands
// at the list's left, or at the screen's right edge over the sheet, where the
// list is long enough to want one; the timeline's filters narrow both.
// The selected row hands its body to the pane (event-card.tsx); the Lifetime
// flows panel hands its bars and charts to the pane, and its events to the rail (lifetime-flows-combined.tsx). On a page with no provider, and in the
// server's render, `useEventPane` is null and each draws as before.

import { otherLayerOpen } from "@/components/shared/use-escape-close";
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
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import Link from "next/link";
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
import { ArrowUpRight } from "lucide-react";
import { TxHashCell } from "@/components/shared/event-number-pill";
import { CardTabStrip } from "@/components/shared/info-disclosure";
import { SwipeCards } from "@/components/shared/swipe-cards";
import { LwNotice } from "@/components/shared/lw-attribution";

const PANE_QUERY = "(min-width: 768px)";

/** A list this long has the rail beside it. */
const RAIL_FROM = 12;

/** The pane's `card` while the row over the timeline is chosen, the position
 *  as it stands today (today-row.tsx). */
export const TODAY_CARD = "today";

/** Where a part of the pane is drawn, by portal. */
export type PaneSlot =
  | "filters"
  | "rail"
  | "marks"
  | "risk"
  | "place"
  | "title"
  | "chart"
  | "activity"
  | "explanation"
  | "figures"
  | "standing";

/** The event, or the run's hidden events, at the line: their numbers and first
 *  and last moments, and a single event's transaction, moment and page. */
export interface PanePlace {
  lo: number;
  hi: number;
  /** A row the page adds to the list, which its count leaves out. */
  uncounted?: true;
  tx: string | null;
  ts: number | null;
  href: string | null;
  /** Unix seconds. */
  from: number;
  to: number;
}

/** The value column a sheet draws in the pane (event-sheet.tsx). */
export type SheetCol = "tokens" | "usd";

interface PaneState {
  /** Beside the timeline, or a sheet at the foot of the screen. */
  place: "side" | "sheet";
  /** The sheet is raised. */
  open: boolean;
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
  /** A press on the chart or the strip under it is under way, or the list still
   *  moves from one: the upright scrubber shows. */
  scrubbing: boolean;
  /** The scrubber's bars stand in the Chart tab, and the price chart under
   *  Risk and limits, which every row then has. */
  joined: boolean;
  /** The price chart under Risk was asked for before the history was read. */
  riskAsked: boolean;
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
   *  scroll the reader sees. The timeline sets it (pane-scroll.tsx). */
  seek: (day: number | null, how: "drag" | "scroll") => void;
  /** Scrolls a card to the line. */
  seekCard: (id: string) => void;
  /** Scrolls the next older (-1) or newer (1) row to the line, or the
   *  oldest. */
  step: (dir: -1 | 1 | "oldest") => void;
  /** Puts an event's row at the line, for a link that landed on it, and holds
   *  it there while the page above settles. */
  land: (eventId: string) => void;
  /** Before rows are hidden from a row's control: the page keeps its
   *  row, or goes to the nearest left, which takes the focus. */
  keepRow: () => void;
  get: () => PaneState;
  /** `tab` asks for a tab. */
  set: (patch: Partial<Omit<PaneState, "asked">>) => void;
  subscribe: (fn: () => void) => () => void;
}

function createPane(still = false): EventPane {
  let state: PaneState = {
    place: "side",
    open: false,
    // The picture of the page shows the event's figures.
    tab: still ? "figures" : "chart",
    asked: still ? "figures" : null,
    card: null,
    tx: null,
    today: false,
    events: [],
    at: null,
    before: false,
    oldest: false,
    opening: false,
    stopped: false,
    newest: true,
    noMatch: null,
    placeBy: null,
    total: 0,
    parts: { chart: "drawn", flows: "drawn" },
    figureParts: null,
    figureTab: "overview",
    figureHeld: null,
    sheetCol: "usd",
    eventSeen: still,
    synced: false,
    scrubbing: false,
    joined: false,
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
    keepRow: () => {},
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
const heldTabs = ({ figureHeld: held, joined }: PaneState): readonly FigurePart[] | null =>
  held && joined && !held.includes("risk") ? [...held, "risk"] : held;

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
      const now = `${tab} ${asked} ${figureTab} ${stands}`;
      if (written === now) return;
      written = now;
      holdFigureTab(figureTab);
      const { pathname, search, hash } = window.location;
      const next = figureTabSearch(search, tab === "figures" && asked === tab ? stands : null);
      // The query is written again only where the tab in it changed.
      if (linkedFigureTab(search, parts) !== linkedFigureTab(next, parts))
        window.history.replaceState(window.history.state, "", `${pathname}${next}${hash}`);
    };
    return pane.subscribe(write);
  }, [pane, parts]);
}

/** Gives the page under it a pane, and says where it stands. */
export function EventPaneRoot({ children, still = false }: { children: ReactNode; still?: boolean }) {
  const [pane] = useState(() => createPane(still));
  const [on, setOn] = useState(false);
  useLayoutEffect(() => {
    if (still) return setOn(true);
    const q = window.matchMedia(PANE_QUERY);
    const place = () => pane.set({ place: q.matches ? "side" : "sheet", open: false });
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
      // Its ground runs from edge to edge of the window, under the rail.
      const { left, right } = el.getBoundingClientRect();
      el.style.setProperty("--strip-l", `${-left}px`);
      el.style.setProperty("--strip-r", `${right - root.clientWidth}px`);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    // The heading takes no band here (header-band.tsx).
    root.dataset.panePage = "";
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
      delete root.dataset.panePage;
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
  // The rail's column is kept while the history is read.
  const rail = useEventPaneState(
    (s) => s.total >= RAIL_FROM && (s.parts.flows === "drawn" || s.parts.flows === FLOWS_PARTS.reading.flows),
  );
  useLayoutEffect(() => {
    if (flows) pane?.set({ parts: flows });
  }, [pane, flows]);
  const scrubbing = useEventPaneState((s) => s.scrubbing);
  // The scrubber is the Chart tab's bars, so no strip stands under the cards.
  const bare = useEventPaneState((s) => s.joined);
  // The rail is sized by the window, which a picture of the page has none of.
  const railed = rail && pane?.still !== true;
  // The rail and the pane run on to the page's end, past the list and what
  // stands under it, so the end of the list never carries them up.
  const split = useRef<HTMLDivElement>(null);
  const still = pane?.still === true;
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
  // A synced list has more room over its first row (globals.css, `--pane-duck`).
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
    <div
      ref={split}
      className={
        pane && side
          ? "grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-start gap-x-6 lg:grid-cols-2 lg:gap-x-10"
          : undefined
      }
      {...(pane && railed && (side || !bare) ? { "data-pane-railed": side ? "over" : "right" } : {})}
      {...(bare ? { "data-pane-bare": "" } : {})}
    >
      {/* The pane stands before the list for the Tab key, which reaches the
          steps from the strip, and is drawn after it. */}
      {pane && side && (
        // The tabs and the foot stick to the bottom of the window, on however
        // much of the pane is in view, and never over its place line.
        <div className="relative order-last mb-[calc(-1*var(--pane-run,0px))] min-w-0 self-stretch">
          <Pane pane={pane} map={map} activity={activity} />
          {!pane.still && (
            <div data-pane-foot-rail="">
              <div data-pane-base="">
                {railed && !bare && <Slot name="marks" pane={pane} />}
                <PaneTabs pane={pane} map={map} activity={activity} />
                <PaneFoot />
              </div>
            </div>
          )}
        </div>
      )}
      <div className="min-w-0" {...(pane ? { "data-pane-list": synced ? "sync" : "free" } : {})}>
        {children}
      </div>
      {pane && railed && !bare && (
        // Beside the pane it is a picture, drawn while a press moves the day.
        <div
          data-pane-rail-column={side && !scrubbing ? "away" : ""}
          {...(side ? { "aria-hidden": true, inert: true } : {})}
        >
          <div data-pane-rail="" data-anatomy="Z2.4">
            <Slot name="rail" pane={pane} />
          </div>
        </div>
      )}
      {pane && !side && <Pane pane={pane} map={map} activity={activity} />}
    </div>
  );
}

const BEFORE_LIST = {
  earlier: "This date is earlier than the events in the list.",
  reading: "Loading this date's events…",
  failed: "This date's events did not load.",
};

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
        onOpenTabChange={(k) => pane.set({ tab: k as PaneTab, open: true })}
      />
    </div>
  );
}

function Pane({ pane, map, activity }: { pane: EventPane; map?: ReactNode; activity?: PaneActivity }) {
  const tab = useEventPaneState((s) => s.tab);
  const card = useEventPaneState((s) => s.card);
  const sheet = useEventPaneState((s) => s.place === "sheet");
  const open = useEventPaneState((s) => s.open);
  const parts = useEventPaneState((s) => s.parts);
  const figuresWhy = useEventPaneState((s) => s.figuresWhy);
  const before = useEventPaneState((s) => s.before);
  const figureParts = useEventPaneState((s) => s.figureParts);
  const rowHeld = useEventPaneState((s) => s.figureHeld);
  const joined = useEventPaneState((s) => s.joined);
  const riskAsked = useEventPaneState((s) => s.riskAsked);
  const figureHeld = joined && rowHeld && !rowHeld.includes("risk") ? [...rowHeld, "risk" as const] : rowHeld;
  const figureTab = useFigureTab() ?? "overview";
  // A row with nothing but its overview draws no tabs.
  const held = figureTabsOf((figureParts ?? []).filter((p) => figureHeld?.includes(p) ?? true));
  const strip = held.length > 1 && !before;
  const shut = sheet && !open;
  const openActivity = activity?.onOpen;
  useEffect(() => {
    if (tab === "activity") openActivity?.();
  }, [tab, openActivity]);
  const tabs = usePaneTabs(map, activity);
  const box = useRef<HTMLDivElement>(null);
  const place = useRef<HTMLDivElement>(null);
  // The run of the tabs and the foot starts under the place line (globals.css,
  // `data-pane-foot-rail`). Shut, the sheet shows the place line and the tabs.
  useLayoutEffect(() => {
    const p = place.current;
    const column = box.current?.parentElement;
    const h = box.current?.querySelector<HTMLElement>("[data-pane-head]");
    if (!column || !p) return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => {
      const tall = p.offsetHeight + (h?.offsetHeight ?? 0);
      if (sheet) root.style.setProperty("--pane-peek", `calc(${tall}px + env(safe-area-inset-bottom, 0px))`);
      else column.style.setProperty("--pane-head-h", `${tall}px`);
    });
    ro.observe(p);
    if (h) ro.observe(h);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--pane-peek");
    };
  }, [sheet]);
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
  const why = (t: PaneTab) => {
    const none: PaneWhy | null =
      paneWhy(t, parts) ?? (t !== "figures" ? null : before ? { why: BEFORE_LIST[before] } : figuresWhy);
    return (
      none && (
        <p className={`${t === "figures" && !before ? "pb-3" : "py-6"} text-sm text-rb-500`} data-pane-none="">
          {none.again ? <TryAgain ask={none.again}>{none.why}</TryAgain> : none.why}
        </p>
      )
    );
  };
  useEffect(() => {
    if (!sheet || !open) return;
    const onKey = (e: KeyboardEvent) => {
      // An open dialog or menu over the sheet takes the key.
      if (e.key !== "Escape" || e.defaultPrevented || otherLayerOpen()) return;
      pane.set({ open: false });
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [pane, sheet, open]);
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
        {why("figures")}
        <Slot name="risk" pane={pane} hidden={!!before || figureTab !== "risk"} />
        {joined && !before && figureTab === "risk" && riskAsked && why("chart")}
        {joined && !before && figureTab === "risk" && !why("chart") && <PaneLwNotice />}
        <Slot
          name="figures"
          pane={pane}
          {...(strip
            ? { id: "event-figures-panel", role: "tabpanel", "aria-labelledby": `event-figures-tab-${figureTab}` }
            : {})}
        />
        <Slot name="explanation" pane={pane} hidden={!!before || (figureParts != null && figureTab !== "overview")} />
      </>
    ),
    chart: (
      <>
        <Slot name="chart" pane={pane} hidden={!charted} />
        {why("chart")}
        {/* TradingView's notice, a condition of the charts' licence: these
            pages draw no footer (ui-jobs 1140; lw-attribution.tsx). */}
        {!why("chart") && <PaneLwNotice />}
      </>
    ),
    activity: activity && (
      <>
        {why("activity")}
        {activity.read !== "done" && (
          <p className="py-6 text-sm text-rb-500" role="status">
            {activity.read === "failed"
              ? `The ${activity.label.toLowerCase()} could not be read. Reload to try again.`
              : `Reading the ${activity.label.toLowerCase()}…`}
          </p>
        )}
        <Slot name="activity" pane={pane} hidden={!charted} />
        {activity.read === "done" && <PaneLwNotice />}
      </>
    ),
    map: mapped && map,
  };
  return (
    <div
      ref={box}
      data-event-pane={tab}
      data-anatomy="Z3"
      {...(sheet ? { "data-pane-sheet": open ? "open" : "shut", role: "region", "aria-label": "Event details" } : {})}
    >
      <div ref={place} className="flow-root shrink-0 px-[var(--pane-pad)]">
        {sheet ? (
          <div className="relative min-h-6">
            <SheetHandle open={open} box={box} onSet={(to) => pane.set({ open: to })} />
            {/* The date and the steps, over the handle's band. */}
            <div className="pointer-events-none relative flow-root">
              <Slot name="place" pane={pane} />
            </div>
          </div>
        ) : (
          <div className="h-8">
            <Slot name="place" pane={pane} />
          </div>
        )}
        {/* The event's word, the same whichever card is in view. */}
        <h3
          className={`truncate text-xl font-semibold leading-7 text-foreground ${sheet ? "h-11 pt-1" : "h-13 pt-2.5"}`}
          data-pane-heading=""
          data-anatomy="Z3.5"
          data-prov-exempt=""
        >
          <span hidden={!!before}>
            <Slot name="title" pane={pane} />
          </span>
        </h3>
      </div>
      <SwipeCards
        cards={tabs.map((t) => ({ key: t.key, node: cards[t.key] }))}
        at={tab}
        onAt={(k) => pane.set({ tab: k as PaneTab })}
        onSeen={onSeen}
        idBase="event-pane"
        inert={shut}
        top={`${card} ${figureTab} ${shut}`}
      />
      {(sheet || pane.still) && <PaneTabs pane={pane} map={map} activity={activity} />}
      {sheet && <PaneFoot inert={shut} />}
    </div>
  );
}

/** The event at the line by its number, "40 of 68", or a run's first and last. */
export function PlaceCount({ className }: { className?: string }) {
  const at = useEventPaneState((s) => s.at);
  const total = useEventPaneState((s) => s.total);
  if (!at || at.uncounted || at.lo <= 0 || total <= 0) return null;
  const n = (v: number) => v.toLocaleString("en-US");
  return (
    <span className={`whitespace-nowrap text-rb-500 ${className ?? ""}`} data-place-count="">
      <span className="font-semibold text-foreground">{at.lo === at.hi ? n(at.lo) : `${n(at.lo)}–${n(at.hi)}`}</span> of{" "}
      {n(total)}
    </span>
  );
}

/** Under the overview's summary, the position as it stands today in full, which
 *  the flows panel draws here (lifetime-flows-panel.tsx). Nothing on a page
 *  with no pane. */
export function StandingSlot() {
  const pane = useEventPane();
  return pane && <Slot name="standing" pane={pane} />;
}

/** TradingView's notice under a chart the pane draws (H8.2's words). */
function PaneLwNotice() {
  return (
    <p className="mt-3 text-[11px] text-rb-500" data-lw-attribution="pane">
      <LwNotice />
    </p>
  );
}

/** The pane's foot, the same under every tab: the event's transaction and its
 *  page at the left, which a run has none of, and its number at the right. */
function PaneFoot({ inert }: { inert?: boolean }) {
  const at = useEventPaneState((s) => s.at);
  return (
    <div data-pane-foot="" data-anatomy="Z3.2" data-prov-exempt="" inert={inert}>
      {at?.tx && <TxHashCell key={at.tx} txHash={at.tx} />}
      {at?.href && (
        <Link
          href={at.href}
          className="focus-ring relative inline-flex items-center gap-1 whitespace-nowrap rounded-sm text-rb-500 after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[''] hover:text-foreground"
          aria-label="Open event page"
          data-place-event-page=""
        >
          <span data-foot-word="wide">Open event page</span>
          <span data-foot-word="narrow">Event page</span>
          <ArrowUpRight size={14} aria-hidden />
        </Link>
      )}
      <PlaceCount className="ml-auto" />
    </div>
  );
}

/** How far the handle is dragged before the sheet follows through. */
const DRAG_PX = 40;

/** The sheet's handle: a press raises or lowers it, a drag does the same with
 *  the sheet under the finger. */
function SheetHandle({
  open,
  box,
  onSet,
}: {
  open: boolean;
  box: RefObject<HTMLDivElement | null>;
  onSet: (open: boolean) => void;
}) {
  const from = useRef<{ y: number; top: number } | null>(null);
  const dragged = useRef(false);
  const end = (e: PointerEvent<HTMLButtonElement>) => {
    const el = box.current;
    if (!from.current || !el) return;
    const by = e.clientY - from.current.y;
    from.current = null;
    el.style.transform = "";
    el.style.transition = "";
    if (e.type === "pointerup" && Math.abs(by) > DRAG_PX) onSet(by < 0);
  };
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls="event-pane-panel"
      aria-label={open ? "Hide event details" : "Show event details"}
      className="absolute inset-0 flex w-full cursor-pointer touch-none items-start justify-center rounded-t-2xl pt-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
      data-pane-handle=""
      data-anatomy="Z3.3"
      onPointerDown={(e) => {
        const el = box.current;
        if (!el) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        from.current = { y: e.clientY, top: new DOMMatrix(getComputedStyle(el).transform).m42 };
        dragged.current = false;
      }}
      onPointerMove={(e) => {
        const el = box.current;
        if (!from.current || !el) return;
        const by = e.clientY - from.current.y;
        if (Math.abs(by) > 4) dragged.current = true;
        el.style.transition = "none";
        el.style.transform = `translateY(${Math.max(0, from.current.top + by)}px)`;
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onClick={() => {
        if (!dragged.current) onSet(!open);
        dragged.current = false;
      }}
    >
      <span aria-hidden className="h-1 w-10 rounded-full bg-rb-300 dark:bg-rb-500" />
    </button>
  );
}

function Slot({
  name,
  pane,
  ...rest
}: { name: PaneSlot; pane: EventPane } & Pick<ComponentProps<"div">, "hidden" | "id" | "role" | "aria-labelledby">) {
  const ref = useCallback(
    (el: HTMLDivElement | null) => pane.set({ slots: { ...pane.get().slots, [name]: el } }),
    [pane, name],
  );
  return <div ref={ref} {...rest} data-pane-slot={name} />;
}
