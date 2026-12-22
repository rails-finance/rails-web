"use client";

// The position page split under the Events strip (rails-ops TO-DO, the
// position page as overview, docked strip and tabbed pane; a prototype on
// Liquity V2). From `PANE_QUERY` the timeline stands at the left and one pane
// at the right, its tabs all about the row at the reading line, just under
// the docked strip (pane-scroll.tsx): the
// chart at that day, the flows' bars there, the protocol's activity on the
// same axis, and the selected event's explanation, figures and place on the
// map. The timeline's filters stand over the strip and dock with it, since
// they narrow both.
// The selected row hands its body to the pane (event-card.tsx); the Lifetime
// flows panel draws its strip in place and hands its bars and charts to the
// pane (lifetime-flows-combined.tsx). Below that width, and on a page with no
// provider, `useEventPane` is null and each draws as before.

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
  type ReactNode,
} from "react";
import { CardTabStrip } from "@/components/shared/info-disclosure";

const PANE_QUERY = "(min-width: 1024px)";

export type PaneTab = "chart" | "flows" | "activity" | "explanation" | "figures" | "map";
/** Where a part of the pane is drawn, by portal. */
export type PaneSlot = "filters" | "chart" | "flows" | "activity" | "explanation" | "figures" | "switch" | "foot";

interface PaneState {
  tab: PaneTab;
  /** The card whose body the pane draws, set once the scroll rests, and its
   *  transaction (null for a group, which holds several). */
  card: string | null;
  tx: string | null;
  /** The events at the place: the row's, a run's all of them. */
  events: readonly string[];
  /** The Activity tab's word ("Redemptions"), where the page has a series. */
  activity: string | null;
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
  glide: () => PaneGlide;
  setGlide: (day: number | null, by: PaneGlide["by"]) => void;
  onGlide: (fn: () => void) => () => void;
  /** Puts the list on a day (null: today), at once under a drag, or by a
   *  scroll the reader sees. The timeline sets it (pane-scroll.tsx). */
  seek: (day: number | null, how: "drag" | "scroll") => void;
  /** Scrolls a card to the line. */
  seekCard: (id: string) => void;
  get: () => PaneState;
  set: (patch: Partial<PaneState>) => void;
  subscribe: (fn: () => void) => () => void;
}

function createPane(): EventPane {
  let state: PaneState = { tab: "chart", card: null, tx: null, events: [], activity: null, slots: {} };
  const subs = new Set<() => void>();
  let glide: PaneGlide = { day: null, by: "scroll" };
  const gliders = new Set<() => void>();
  return {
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
    get: () => state,
    set: (patch) => {
      if ((Object.keys(patch) as (keyof PaneState)[]).every((k) => state[k] === patch[k])) return;
      state = { ...state, ...patch };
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

/** The pane, where the page draws one at this width. */
export function useEventPane(): EventPane | null {
  return useContext(PaneContext);
}

export function useEventPaneState<T>(select: (s: PaneState) => T): T {
  const pane = useContext(PaneContext) ?? IDLE;
  const read = () => select(pane.get());
  return useSyncExternalStore(pane.subscribe, read, read);
}

/** Gives the page under it a pane from `PANE_QUERY`. */
export function EventPaneRoot({ children }: { children: ReactNode }) {
  const [pane] = useState(createPane);
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const q = window.matchMedia(PANE_QUERY);
    const on = () => setWide(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return <PaneContext.Provider value={wide ? pane : null}>{children}</PaneContext.Provider>;
}

/** The Events strip's seat: it docks under the fixed header, and states its
 *  height for the pane under it. */
export function PaneStrip({ children }: { children: ReactNode }) {
  const pane = useEventPane();
  const ref = useRef<HTMLDivElement>(null);
  const docks = pane != null;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!docks || !el) return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty("--pane-strip-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--pane-strip-h");
    };
  }, [docks]);
  return (
    <>
      {/* Where the strip stands before it docks (pane-scroll.tsx). */}
      {docks && <div data-pane-dock="" />}
      <div ref={ref} {...(docks ? { "data-pane-strip": "" } : {})}>
        {pane && <Slot name="filters" pane={pane} />}
        {children}
      </div>
    </>
  );
}

const TABS: { key: PaneTab; label: string }[] = [
  { key: "chart", label: "Chart" },
  { key: "flows", label: "Flows" },
  { key: "activity", label: "Activity" },
  { key: "explanation", label: "Explanation" },
  { key: "figures", label: "Figures" },
  { key: "map", label: "Map" },
];

/** The timeline beside its pane; the timeline alone where there is none.
 *  `map` draws the place's events on the position's map
 *  (`useEventPaneState`), and is left out where maps are held. */
export function PaneSplit({ children, map }: { children: ReactNode; map?: ReactNode }) {
  const pane = useEventPane();
  return (
    <div className={pane ? "grid grid-cols-2 items-start gap-x-10" : undefined}>
      <div className="min-w-0" {...(pane ? { "data-pane-list": "" } : {})}>
        {children}
      </div>
      {pane && <Pane pane={pane} map={map} />}
    </div>
  );
}

function Pane({ pane, map }: { pane: EventPane; map?: ReactNode }) {
  const tab = useEventPaneState((s) => s.tab);
  const card = useEventPaneState((s) => s.card);
  const activity = useEventPaneState((s) => s.activity);
  const hasMap = map != null;
  const tabs = useMemo(
    () =>
      TABS.filter((t) => (t.key !== "map" || hasMap) && (t.key !== "activity" || activity != null)).map((t) =>
        t.key === "activity" ? { ...t, label: activity! } : t,
      ),
    [hasMap, activity],
  );
  const box = useRef<HTMLDivElement>(null);
  // A new place or tab opens at its top.
  useEffect(() => {
    if (box.current) box.current.scrollTop = 0;
  }, [card, tab]);
  const show = (t: PaneTab) => (t === tab ? undefined : true);
  return (
    <div ref={box} data-event-pane={tab}>
      <CardTabStrip
        className="sticky top-0 z-20 bg-background pb-3 pt-1"
        idBase="event-pane"
        tabs={tabs}
        openTab={tab}
        onOpenTabChange={(k) => pane.set({ tab: k as PaneTab })}
        end={<Slot name="switch" pane={pane} hidden={show("figures")} />}
      />
      <div id="event-pane-panel" role="tabpanel" aria-labelledby={`event-pane-tab-${tab}`} className="pt-2">
        {/* The activity chart runs on this chart's axis, so under its tab
            the chart stays laid out, unseen. */}
        <div
          hidden={tab !== "activity" && show("chart")}
          {...(tab === "activity" ? { inert: true, className: "invisible h-0 overflow-hidden" } : {})}
        >
          <Slot name="chart" pane={pane} />
        </div>
        <Slot name="activity" pane={pane} hidden={show("activity")} />
        <div hidden={show("flows")}>
          <Slot name="flows" pane={pane} />
          <Slot name="foot" pane={pane} />
        </div>
        <Slot name="explanation" pane={pane} hidden={show("explanation")} />
        <Slot name="figures" pane={pane} hidden={show("figures")} />
        {tab === "map" && map}
      </div>
    </div>
  );
}

function Slot({ name, pane, hidden }: { name: PaneSlot; pane: EventPane; hidden?: boolean }) {
  const ref = useCallback(
    (el: HTMLDivElement | null) => pane.set({ slots: { ...pane.get().slots, [name]: el } }),
    [pane, name],
  );
  return <div ref={ref} hidden={hidden} data-pane-slot={name} />;
}
