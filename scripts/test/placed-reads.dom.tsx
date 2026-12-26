// The browser entry placed-reads.test.mjs bundles: a list read by place, whose
// added rows' read is settled by hand, and the note a card has where the event
// before it is not held.
import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { readRoundLanding, useFilterRead, usePlacedTimeline, type PlacedLanding } from "@/hooks/usePlacedTimeline";
import { useTimelineEvents, type TimelineEventsState } from "@/hooks/useTimelineEvents";
import type { TimelinePlaceResult } from "@/lib/api/fetch-timeline-place";

const T0 = 1_700_000_000;
const row = (id: string, n: number) => ({
  id,
  timestamp: T0 + n * 60,
  blockNumber: n * 10,
  txHash: `0x${id}`,
  actionType: "supply",
  flows: [],
});
const wire = (from: number, to: number) =>
  ({
    tip: "tip",
    totalEvents: 100,
    events: Array.from({ length: to - from + 1 }, (_, i) => row(`e${to - i}`, to - i)),
    plan: Array.from({ length: to - from + 1 }, (_, i) => ({ kind: "event", ordinal: to - i })),
    firstAt: T0 + 60,
    lastAt: null,
  }) as unknown as TimelinePlaceResult;
const mode = { events: [row("mode:1", 40)] };

type Held = NonNullable<ReturnType<typeof usePlacedTimeline>>;
let list: Held;
let tl: TimelineEventsState;
let hide: (ids: ReadonlySet<string> | null) => void;
let retries = 0;
let settle: (to: "failed" | "done") => void;
function Page() {
  const [read, setRead] = useState<"reading" | "failed" | "done">("reading");
  settle = setRead;
  const extra = useMemo(
    () => ({
      events: read === "done" ? (mode.events as never[]) : [],
      among: (rows: never[]) => rows,
      word: "e-mode change",
      owns: (id: string) => id.startsWith("mode:"),
      read,
      retry: () => {
        retries++;
        setRead("reading");
      },
    }),
    [read],
  );
  const [seed] = useState(() => wire(81, 100));
  const [params] = useState({ wallet: "0x1" });
  list = usePlacedTimeline({ seed, path: "/api/place", params, extra } as never)!;
  const [hidden, setHidden] = useState<ReadonlySet<string> | null>(null);
  hide = setHidden;
  tl = useTimelineEvents(list.events, {
    protocolKey: "spark",
    servedRows: list.rows,
    hideIds: hidden,
    placed: { ...list.placed, record: { events: list.events, rows: list.rows } },
  } as never);
  const [open, setOpen] = useState(false);
  panel = setOpen;
  const [tries, setTries] = useState(0);
  useFilterRead(
    list.placed,
    tl.placeFilter,
    open,
    () => {
      const { narrow } = list.placed;
      if (readRoundLanding(narrow, tl.placeFilter, landing, () => setTries((n) => n + 1))) return;
      void narrow(tl.placeFilter, [T0 + 6000]);
    },
    tries,
  );
  return null;
}
let panel: (open: boolean) => void;
let landing: PlacedLanding | null = null;
let asked: string | null = null;
(window as unknown as { t: unknown }).t = {
  wire,
  mount: () => flushSync(() => createRoot(document.getElementById("root")!).render(<Page />)),
  settle: (to: "failed" | "done") => flushSync(() => settle(to)),
  find(id: string) {
    asked = null;
    void list.placed.readEvent(id).then((e) => (asked = e == null ? "none" : typeof e === "string" ? e : e.id));
  },
  found: () => asked,
  retries: () => retries,
  before: (n: number) => list.placed.readBefore(n).done,
  tooLong: () => list.placed.tooLong,
  /** Sets the dates and reads their matches, as the timeline does. */
  dates: async (from: number, to: number) => {
    flushSync(() => tl.setDateRange([from, to]));
    await list.placed.narrow(tl.placeFilter, [to]);
  },
  panel: (open: boolean) => flushSync(() => panel(open)),
  /** Ticks or unticks a type, as the panel does. */
  type: (key: string) => flushSync(() => tl.toggleHiddenAction(key)),
  /** A link has landed on an event, whose list is still to be read round it. */
  land: (at: number) => void (landing = { id: "e", read: false, at }),
  landed: () => landing?.read,
  retryFilter: () => list.placed.retryFilter(),
  shows: () => ({ reach: tl.reach, first: list.events[0]?.id ?? null, filterKey: list.placed.filterKey }),
  hide: (id: string | null) => flushSync(() => hide(id == null ? null : new Set([id]))),
  days: () => {
    const { daysOfMatches: days, matchesWhole, reach } = tl;
    return { days: days && [...days].sort((a, b) => a - b), matchesWhole, reach };
  },
};
