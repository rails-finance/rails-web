// The browser entry part-faults.test.mjs bundles: the shared position page with
// made-up parts, each of which throws while its name is in `bad`.
import { createElement as h, useMemo, useState, type ReactNode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { renderToString } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import {
  EventPaneRoot,
  PaneSplit,
  PaneStrip,
  StandingSlot,
  useEventPane,
  type EventPane,
} from "@/components/shared/event-pane";
import { PaneToday } from "@/components/shared/first-view/pane-today";
import type { FirstViewSlots } from "@/components/shared/first-view/slots";
import { LifetimeFlowsPanel } from "@/components/shared/lifetime-flows-panel";
import { NotePane } from "@/components/shared/note-pane";
import { PositionPage, type PositionParts } from "@/components/shared/position-page/position-page";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const EVENTS = [1, 2, 3].map((n) => ({
  id: `e${n}`,
  txHash: `0x${String(n).repeat(64)}`,
  blockNumber: n * 100,
  timestamp: 1_700_000_000 + n * 86_400,
  actionType: "supply",
  actionLabel: "Supply",
  flows: [],
  context: { protocol: "moonwell", data: {} },
}));

const w = window as unknown as { t: unknown; bad: string[] };
w.bad ??= [];
const drawn: Record<string, number> = {};
function Part({ name }: { name: string }) {
  if (w.bad.includes(name)) throw new Error(`thrown in ${name}`);
  drawn[name] = (drawn[name] ?? 0) + 1;
  return h("span", { "data-part": name }, name);
}
const part = (name: string) => h(Part, { name });

function Card({ event, eventNumber, isLast }: { event: (typeof EVENTS)[0]; eventNumber: number; isLast: boolean }) {
  if (w.bad.includes(`card ${event.id}`)) throw new Error(`thrown in card ${event.id}`);
  const slots = {
    event: { ...event, family: "test", number: eventNumber },
    spine: { icon: "no-change", isLast },
    head: { label: "Supply", deltas: [], sameBlock: { off: "None.", standard: "S104" } },
    caption: "Supply",
    cells: { none: "None." },
    notes: part(`figures ${event.id}`),
    ledgers: { off: "None.", standard: "S129" },
    explainer: { body: part(`explanation ${event.id}`) },
    learnMore: { off: "None.", standard: "S132" },
  } as unknown as EventCardSlots;
  return h(EventCard, { slots, avatar: null });
}

let pane: EventPane | null = null;
function Overview() {
  pane = useEventPane();
  const slots = {
    headlines: [{ hook: "collateral", label: "Collateral", value: part("today figure") }],
    glance: null,
    figures: [],
  } as unknown as FirstViewSlots;
  return h("div", null, part("overview"), h(StandingSlot), h(PaneToday, { slots }));
}

/** The flows panel over a pane, its chart a part that may throw. */
function Charts() {
  pane = useEventPane();
  return h(
    "div",
    null,
    h(StandingSlot),
    h(
      PaneStrip,
      null,
      h(LifetimeFlowsPanel, {
        read: "done",
        scrubber: part("chart"),
        explanation: part("text"),
        againstHolding: undefined,
      } as unknown as Parameters<typeof LifetimeFlowsPanel>[0]),
    ),
    h(PaneSplit, { flows: null } as Parameters<typeof PaneSplit>[0], h("p", null, "list")),
  );
}
/** A market note chosen beside a pane. */
function Note() {
  pane = useEventPane();
  return h(
    PaneSplit,
    { flows: null } as Parameters<typeof PaneSplit>[0],
    pane &&
      h(
        NotePane,
        { id: "note:1", title: "Note", when: { ts: 1_700_000_000 }, explain: part("note words") } as never,
        part("note figures"),
      ),
  );
}

let again: () => void = () => {};
function Page() {
  const [turn, setTurn] = useState(0);
  again = () => setTurn(turn + 1);
  const tl = useTimelineEvents(EVENTS as never, { protocolKey: "moonwell" } as never);
  const renderCard = useMemo(() => {
    void turn;
    return (event: (typeof EVENTS)[0], at: { eventNumber: number; isLast: boolean }) => h(Card, { event, ...at });
  }, [turn]);
  const parts = {
    heading: h("h1", null, "Heading"),
    overview: h(Overview),
    notice: part("notice"),
    flows: {
      read: "done",
      // No days in it: the chart throws over it.
      timeline: w.bad.includes("charts") ? {} : null,
      explanation: part("text"),
      againstHolding: undefined,
    },
    map: part("map"),
    activity: { label: "Activity", read: "done", onOpen: () => {}, head: part("activity") },
    timeline: {
      tl,
      renderCard,
      persistKeyPrefix: "test",
      liveWindow: { off: "None.", standard: "S106" },
      loadOlder: { off: "None.", standard: "S109" },
    },
    around: null,
    focus: null,
  } as unknown as PositionParts;
  return h(PositionPage, parts);
}

const app = (page: ReactNode = h(Page)) =>
  h(
    AppRouterContext.Provider,
    { value: router as never },
    h(
      PathnameContext.Provider,
      { value: "/ethereum/moonwell/0x11" },
      h(
        SearchParamsContext.Provider,
        { value: new URLSearchParams() as never },
        h(PathParamsContext.Provider, { value: { wallet: "0x11" } }, page),
      ),
    ),
  );
const root = () => document.getElementById("root")!;
const draw = (page?: ReactNode) => flushSync(() => createRoot(root()).render(app(page)));
w.t = {
  mount: () => draw(),
  charts: () => draw(h(EventPaneRoot, null, h(Charts))),
  note: () => draw(h(EventPaneRoot, null, h(Note))),
  /** The page as the server sends it. */
  serve: () => (root().innerHTML = renderToString(app())),
  hydrate: () => void hydrateRoot(root(), app()),
  choose: (id: string) => pane!.choose(id),
  tab: (tab: "chart" | "figures" | "activity" | "map") => pane!.set({ tab }),
  again: () => flushSync(() => again()),
  /** The pane's Figures card in view, or the pane open over the page. */
  seen: () => pane!.set({ eventSeen: true, open: true }),
  title: () => document.querySelector('[data-pane-slot="title"]')?.textContent,
  figures: () => document.querySelector('[data-pane-slot="figures"]')?.textContent,
  drawn: () => drawn,
};
