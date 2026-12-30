// The browser entry read-waits.test.mjs bundles: the reads a page makes one of,
// each with the words it draws while it has no answer.
import { createElement as h, useCallback, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { BeforeUnread } from "@/components/protocol/aave-family/card-waits";
import { EventPaneRoot, useEventPane, WhyNone } from "@/components/shared/event-pane";
import { StandingWait } from "@/components/shared/lifetime-flows-panel";
import { useServerRead } from "@/hooks/useCompoundV2Flows";
import { useCompoundV2Stretches, useNumberedEvents } from "@/hooks/useCompoundV2Stretches";
import { usePlacedTimeline } from "@/hooks/usePlacedTimeline";
import { fetchCompoundV2Totals } from "@/lib/api/fetch-compound-v2-daily";
import type { TimelinePlaceResult } from "@/lib/api/fetch-timeline-place";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

const T0 = 1_700_000_000;
const row = (n: number) => ({
  id: `e${n}`,
  timestamp: T0 + n * 60,
  blockNumber: n * 10,
  txHash: `0x${n}`,
  actionType: "supply",
  flows: [],
});
const wire = (from: number, to: number) =>
  ({
    tip: "tip",
    totalEvents: 100,
    events: Array.from({ length: to - from + 1 }, (_, i) => row(from + i)),
    plan: Array.from({ length: to - from + 1 }, (_, i) => ({ kind: "event", ordinal: from + i })),
    firstAt: T0 + 60,
    lastAt: null,
  }) as unknown as TimelinePlaceResult;

const nothing = () => {};

/** The server's sum over a life, as the Explanation says it. */
function Sum() {
  const { state, wait, ask } = useServerRead("0x1", fetchCompoundV2Totals as never, nothing);
  return state === "done" || state === "none"
    ? h("p", null, "the sum")
    : h(
        "div",
        null,
        h(StandingWait, { read: state, ask, wait }),
        state === "idle" && h("button", { onClick: ask }, "open"),
      );
}

/** An event's account, as the pane says it. */
function Account() {
  const { held } = useNumberedEvents(null);
  const [flows] = useState(() => ({
    basis: { opts: null, settled: false, borrower: false, askDaily: nothing },
    askHistory: nothing,
    focus: { store: {} },
  }));
  const s = useCompoundV2Stretches({ wallet: "0x1", on: true, pricedEvent: null, held, flows: flows as never })!;
  const [event] = useState(() => row(40) as unknown as BaseActivityEvent);
  const wait = s.waitOf("e40");
  if (!s.asked("e40")) return h("button", { onClick: () => s.read(event) }, "open");
  return h(
    "p",
    null,
    s.at("e40") === "failed" ? h(WhyNone, { why: "The account.", again: () => s.read(event, true), wait }) : "reading",
  );
}

/** The event before the oldest one held. */
function Before() {
  const pane = useEventPane();
  const [seed] = useState(() => wire(81, 100));
  const [params] = useState({ wallet: "0x1" });
  const list = usePlacedTimeline({ seed, path: "/api/place", params } as never)!;
  const { readBefore } = list.placed;
  const open = useCallback(() => pane?.set({ card: "x:e81", eventSeen: true, place: "side" }), [pane]);
  return h(
    "div",
    null,
    h("button", { onClick: open }, "open"),
    list.events.length > 20
      ? h("p", null, "the event before")
      : h(BeforeUnread, { id: "e81", read: () => readBefore(81) }),
  );
}

let root: ReturnType<typeof createRoot>;
const PAGES: Record<string, () => ReactNode> = { Sum, Account, Before };
(window as unknown as { t: unknown }).t = {
  wire,
  mount: (name: string) =>
    flushSync(() =>
      (root = createRoot(document.getElementById("root")!)).render(
        h(EventPaneRoot, null, h(PAGES[name] as () => ReactNode)),
      ),
    ),
  leave: () => flushSync(() => root.render(null)),
};
