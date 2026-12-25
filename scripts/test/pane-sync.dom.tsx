// The browser entry pane-sync.test.mjs bundles: a list whose scroll chooses its
// row (`usePaneScroll`), with older events not read.
import { createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { utcDay } from "@/components/shared/flow-day-mark";
import { EventPaneRoot, useEventPane, type EventPane } from "@/components/shared/event-pane";
import { usePaneScroll, type RowAnchor } from "@/components/shared/pane-scroll";

const DAY = 86_400;
const find = (id: string) => document.querySelector<HTMLElement>(`[data-event-id="${id}"]`);
const anchor = (id: string): RowAnchor => {
  const ts = (utcDay(Date.now() / 1000) - 2 * (9 - (o.oneTime ? 1 : Number(id)))) * DAY + 3600;
  return {
    top: ts,
    bottom: ts,
    ids: [id],
    place: { lo: Number(id), hi: Number(id), from: ts, to: ts, tx: id } as unknown as RowAnchor["place"],
    find: () => find(id),
  };
};
let pane: EventPane | null = null;
let o: {
  reads?: boolean;
  tooLong?: boolean;
  fails?: boolean;
  stuck?: boolean;
  late?: boolean;
  oneTime?: boolean;
  still?: boolean;
} = {};
const asked: string[] = [];
let add: (n: number) => void;

function List() {
  // Events 9 to 6 are held; 5 to 1 are not.
  const [low, setLow] = useState(6);
  const [, setMore] = useState(0);
  const [draws, setDraws] = useState(0);
  // Rows a later read puts above the ones held.
  const [added, setAdded] = useState(0);
  add = setAdded;
  pane = useEventPane();
  const rows = Array.from({ length: 10 - low + added }, (_, i) => String(9 + added - i));
  const gap = { lo: 1, hi: low - 1, from: 0, to: 0 };
  const read = (to: number) => async () => {
    asked.push(to === 1 ? "opening" : "next");
    // The list draws other rows while the read is out.
    if (o.late) setTimeout(() => setDraws((n) => n + 1), 20);
    await new Promise((r) => setTimeout(r, o.late ? 300 : 20));
    if (o.fails) return false;
    // The rows are drawn again, with no event more where the read is stuck.
    setMore((n) => n + 1);
    if (!(o.stuck && to === 1)) setLow(to);
    return true;
  };
  usePaneScroll({
    rows,
    rowAnchor: anchor,
    drawn: rows.length + draws,
    draw: () => {},
    placed: { total: 9, tooLong: o.tooLong, gaps: low > 1 ? [gap] : [], readOn: read(4), readDay: read(1) },
    gapPast: () => (o.reads === false || o.tooLong || low === 1 ? null : gap),
  } as unknown as Parameters<typeof usePaneScroll<string>>[0]);
  return h(
    "div",
    null,
    h("div", { "data-pane-dock": "" }),
    h("div", { "data-pane-strip": "", style: { position: "sticky", top: 0, height: 40 } }),
    h(
      "div",
      null,
      h(
        "div",
        { "data-pane-list": "", style: { paddingBottom: "var(--pane-tail, 0px)" } },
        rows.map((id) =>
          h("div", { key: id, "data-event-id": id, style: { height: 90 } }, h("div", { "data-pane-card": id }, id)),
        ),
      ),
    ),
  );
}
(window as unknown as { t: unknown }).t = {
  asked,
  add: (n: number) => flushSync(() => add(n)),
  mount: (how: typeof o) => {
    o = how;
    const root = createRoot(document.getElementById("root")!);
    flushSync(() => root.render(h(EventPaneRoot, { still: o.still, children: h(List) })));
  },
  step: (dir: -1 | 1 | "oldest") => pane!.step(dir),
  ends: () => {
    const s = pane!.get();
    return `${s.at?.lo}${s.oldest ? " oldest" : ""}${s.opening ? " opening" : ""}${s.newest ? " newest" : ""}`;
  },
};
