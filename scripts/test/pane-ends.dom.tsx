// The browser entry pane-ends.test.mjs bundles: a list chosen by its rows
// (`usePaneSelect`), and which end of it the pane says it stands at.
import { createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { utcDay } from "@/components/shared/flow-day-mark";
import { EventPaneRoot, useEventPane, type EventPane } from "@/components/shared/event-pane";
import { usePaneSelect } from "@/components/shared/pane-select";
import type { RowAnchor } from "@/components/shared/pane-scroll";

const DAY = 86_400;
const noon = (ago: number) => (utcDay(Date.now() / 1000) - ago) * DAY + 3600;
/** Two events today, then one a day; `e` is read later. */
const AGO: Record<string, number> = { a: 0, b: 0, c: 3, d: 9, e: 20 };
const find = (id: string) => document.querySelector<HTMLElement>(`[data-event-id="${id}"]`);
const anchor = (id: string): RowAnchor => {
  const ts = noon(AGO[id]);
  return {
    top: ts,
    bottom: ts,
    ids: [id],
    place: { lo: 0, hi: 0, from: ts, to: ts, tx: id } as unknown as RowAnchor["place"],
    find: () => find(id),
  };
};
let pane: EventPane | null = null;
let setRows: (ids: string[]) => void = () => {};
let gap: { lo: number; hi: number; reads?: boolean; stuck?: boolean; late?: boolean; slow?: boolean } | null = null;
/** Where the gap's read stands, and what hears it change. */
let at: { is: string; wait?: { why: string; ended?: boolean } } = { is: "idle" };
const heard = new Set<() => void>();
let reads = 0;

function List() {
  const [rows, set] = useState(["a", "b", "c", "d"]);
  setRows = set;
  pane = useEventPane();
  const [draws, setDraws] = useState(0);
  const [read, setRead] = useState(false);
  const placed = gap
    ? {
        total: 9,
        gaps: read ? [] : [{ ...gap, from: gap.slow ? noon(20) : 0, to: gap.slow ? noon(10) : 0 }],
        statusOf: () => at.is,
        waitOf: () => at.wait,
        subscribe: (hear: () => void) => (heard.add(hear), () => void heard.delete(hear)),
        readDay: async () => {
          reads++;
          // A step's wait is over, and the read goes on.
          if (gap?.slow) at = { is: "failed", wait: { why: "slow" } };
          if (gap?.late) {
            // The list draws other rows while the read is out.
            setTimeout(() => setDraws((n) => n + 1), 20);
            await new Promise((r) => setTimeout(r, 200));
            set((was) => [...was, "e"]);
            setRead(true);
            return true;
          }
          await new Promise((r) => setTimeout(r, 10));
          // The rows come back with no event more.
          if (gap?.stuck) set((was) => [...was]);
          return gap?.stuck === true;
        },
      }
    : undefined;
  usePaneSelect({
    rows,
    rowAnchor: anchor,
    drawn: rows.length + draws,
    draw: () => {},
    placed,
    gapPast: () => (gap?.reads === false ? null : gap),
  } as unknown as Parameters<typeof usePaneSelect<string>>[0]);
  return h(
    "div",
    null,
    rows.map((id) => h("div", { key: id, "data-event-id": id }, h("div", { "data-pane-card": id }, id))),
  );
}
const ends = () => {
  const s = pane!.get();
  return `${s.card}${s.oldest ? " oldest" : ""}${s.opening ? " opening" : ""}${s.newest ? " newest" : ""}`;
};
(window as unknown as { t: unknown }).t = {
  mount: (g: typeof gap) => {
    gap = g;
    const root = createRoot(document.getElementById("root")!);
    flushSync(() => root.render(h(EventPaneRoot, null, h(List))));
  },
  ends,
  reads: () => reads,
  before: () => pane!.get().before,
  /** The gap's read moves on. */
  say: (to: typeof at) => {
    at = to;
    for (const hear of heard) hear();
    return pane!.get().before;
  },
  step: (dir: -1 | 1 | "oldest") => {
    pane!.step(dir);
    return ends();
  },
  only: (ids: string[]) => {
    flushSync(() => setRows(ids));
    return ends();
  },
  seek: (ago: number) => {
    pane!.seek(utcDay(noon(ago)), "scroll");
    return ends();
  },
};
