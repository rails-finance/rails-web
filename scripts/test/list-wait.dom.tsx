// The browser entry list-wait.test.mjs bundles: a list read by place whose
// filter has no answer yet, beside the shared page's pane and by itself.
import { createElement as h, useMemo, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { LendingPositionPage } from "@/components/shared/position-page/lending-position-page";
import type { PlacedTimeline } from "@/hooks/usePlacedTimeline";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import type { ReadWait } from "@/lib/shared/read-wait";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const T0 = Math.floor(Date.now() / 1000) - 60 * 86_400;
const HELD = Array.from({ length: 40 }, (_, i) => ({
  id: `e${i}`,
  txHash: `0x${String(i).padStart(64, "0")}`,
  blockNumber: 1000 + i * 100,
  timestamp: T0 + i * 86_400,
  actionType: ["borrow", "supply", "repay"][i % 3],
  actionLabel: ["Borrow", "Supply", "Repay"][i % 3],
  flows: [],
  context: { protocol: "moonwell", data: {} },
}));
let setWait: (w: ReadWait | null) => void = () => {};
let act: (key: string) => void = () => {};
let presses = 0;
let setLanding: (l: { id: string; seq: number }) => void = () => {};
let setEventWait: (w: ReadWait | null) => void = () => {};
let endEvent: (found: "failed" | null) => void = () => {};

const standIn = (own: Partial<PlacedTimeline>) =>
  ({
    filterWait: null,
    total: 40,
    held: 40,
    life: 40,
    gaps: [],
    numbers: new Map(),
    ranks: null,
    extras: new Set(),
    days: null,
    statusOf: () => "idle",
    waitOf: () => undefined,
    subscribe: () => () => {},
    adds: () => false,
    awaitFilter: () => {},
    narrow: async () => true,
    counts: async () => null,
    beforeRows: { current: null },
    ...own,
  }) as unknown as PlacedTimeline;

let landPinned: () => void = () => {};
const PINNED = HELD[20];

/** `/…/event/<id>`: the list's newest events, and one read by itself. */
function Pinned({ eventPage }: { eventPage: boolean }) {
  const [eventWait, waitEvent] = useState<ReadWait | null>(null);
  setEventWait = waitEvent;
  const [landed, setLanded] = useState(false);
  landPinned = () => setLanded(true);
  const events = useMemo(() => (landed ? HELD : HELD.slice(30)), [landed]);
  const tl = useTimelineEvents(events as never, { protocolKey: "moonwell" } as never);
  return h(ChainTruthTimeline, {
    tl,
    placed: standIn({ waitOfEvent: () => eventWait ?? undefined }),
    pinnedRead: landed ? undefined : "loading",
    ...(eventPage ? { eventPage: () => ({ heading: "Borrow", title: "head", total: 40, n: 21 }) } : {}),
    renderCard: (e: { id: string }) => h("p", null, e.id),
  } as never);
}

function Page({ pane, notice, tooLong }: { pane: boolean; notice: boolean; tooLong: boolean }) {
  const [wait, set] = useState<ReadWait | null>(null);
  setWait = set;
  const [landAt, land] = useState<{ id: string; seq: number }>();
  setLanding = land;
  const [eventWait, waitEvent] = useState<ReadWait | null>(null);
  setEventWait = waitEvent;
  const tl = useTimelineEvents(HELD as never, { protocolKey: "moonwell" } as never);
  act = tl.toggleHiddenAction;
  const placed = useMemo(
    () =>
      standIn({
        filterWait: wait,
        retryFilter: () => void presses++,
        waitOfEvent: () => eventWait ?? undefined,
        readEvent: () => new Promise((end) => (endEvent = end)) as never,
      }),
    [wait, eventWait],
  );
  const timeline = {
    tl: { ...tl, reach: tl.isFiltered ? "reading" : null },
    placed,
    landAt,
    tooLong,
    notice: notice ? h("p", { id: "notice", className: "text-sm" }, "The older events were not read.") : undefined,
    renderCard: (e: { id: string }) => h("p", null, e.id),
  } as never as Parameters<typeof ChainTruthTimeline>[0];
  return pane
    ? h(LendingPositionPage, {
        ...timeline,
        heading: null,
        overview: null,
        positionNotice: null,
        flows: { none: "No flows here.", standard: "S87" },
      } as never)
    : h(ChainTruthTimeline, timeline);
}

function draw(body: ReactNode, eventId?: string) {
  // An event's address under Ethereum's opens the position; Base's is a page of its own.
  const path = eventId ? `/base/aave-v3/0x11/event/${eventId}` : "/ethereum/moonwell/0x11";
  const page = h("div", { className: "px-4" }, body);
  flushSync(() =>
    createRoot(document.getElementById("root")!).render(
      h(
        AppRouterContext.Provider,
        { value: router as never },
        h(
          PathnameContext.Provider,
          { value: path },
          h(
            SearchParamsContext.Provider,
            { value: new URLSearchParams() as never },
            h(PathParamsContext.Provider, { value: { wallet: "0x11", ...(eventId ? { eventId } : {}) } }, page),
          ),
        ),
      ),
    ),
  );
}

(window as unknown as { t: unknown }).t = {
  mount: (pane: boolean, notice: boolean, tooLong = false) => draw(h(Page, { pane, notice, tooLong })),
  mountPinned: (eventPage: boolean) => draw(h(Pinned, { eventPage }), PINNED.id),
  landPinned: () => flushSync(() => landPinned()),
  filter: (key: string) => flushSync(() => act(key)),
  wait: (w: ReadWait | null) => flushSync(() => setWait(w)),
  presses: () => presses,
  land: (id: string) => flushSync(() => setLanding({ id, seq: 1 })),
  eventWait: (w: ReadWait | null) => flushSync(() => setEventWait(w)),
  endEvent: (found: "failed" | null) => endEvent(found),
};
