"use client";

// The position page split under the Events strip (rails-ops TO-DO, the
// position page as overview, docked strip and tabbed pane; a prototype on
// Liquity V2). From `PANE_QUERY` the timeline stands at the left and one pane
// at the right, its tabs all about the place selected in the timeline: the
// chart at that day, and the selected event's explanation, figures and map.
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

export type PaneTab = "chart" | "explanation" | "figures" | "map";
/** Where a part of the pane is drawn, by portal. */
export type PaneSlot = "chart" | "explanation" | "figures" | "switch" | "foot";

interface PaneState {
  tab: PaneTab;
  /** The selected card's id, the UTC day it stands for and its transaction
   *  (null for a group, which holds several). */
  card: string | null;
  day: number | null;
  tx: string | null;
  slots: Partial<Record<PaneSlot, HTMLElement | null>>;
}

export interface EventPane {
  get: () => PaneState;
  set: (patch: Partial<PaneState>) => void;
  subscribe: (fn: () => void) => () => void;
}

function createPane(): EventPane {
  let state: PaneState = { tab: "chart", card: null, day: null, tx: null, slots: {} };
  const subs = new Set<() => void>();
  return {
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

/** The docked strip's foot, in px from the viewport's top, while it is
 *  docked; null while it still stands in the page. */
export function dockedStripFoot(): number | null {
  const el = document.querySelector<HTMLElement>("[data-pane-strip]");
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const top = parseFloat(getComputedStyle(el).top) || 0;
  return r.top <= top + 1 ? r.bottom : null;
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
    <div ref={ref} {...(docks ? { "data-pane-strip": "" } : {})}>
      {children}
    </div>
  );
}

const TABS: { key: PaneTab; label: string }[] = [
  { key: "chart", label: "Chart" },
  { key: "explanation", label: "Explanation" },
  { key: "figures", label: "Figures" },
  { key: "map", label: "Map" },
];

/** The timeline beside its pane; the timeline alone where there is none.
 *  `map` draws a transaction's map, and is left out where maps are held. */
export function PaneSplit({ children, map }: { children: ReactNode; map?: (tx: string) => ReactNode }) {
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

function Pane({ pane, map }: { pane: EventPane; map?: (tx: string) => ReactNode }) {
  const tab = useEventPaneState((s) => s.tab);
  const tx = useEventPaneState((s) => s.tx);
  const card = useEventPaneState((s) => s.card);
  const tabs = useMemo(() => (map ? TABS : TABS.filter((t) => t.key !== "map")), [map]);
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
        <div hidden={show("chart")}>
          <Slot name="chart" pane={pane} />
          <Slot name="foot" pane={pane} />
        </div>
        <Slot name="explanation" pane={pane} hidden={show("explanation")} />
        <Slot name="figures" pane={pane} hidden={show("figures")} />
        {tab === "map" &&
          map &&
          (tx ? (
            map(tx)
          ) : (
            <p className="py-6 text-sm text-rb-500">
              A group holds several transactions. Open it and select one event.
            </p>
          ))}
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
