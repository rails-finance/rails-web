// The browser entry pane-press.test.mjs bundles: a list beside a pane, as
// `usePaneScroll` reads one, with a block of settable height above it.
import { createElement as h, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { utcDay } from "@/components/shared/flow-day-mark";
import { EventPaneRoot, useEventPane, type EventPane } from "@/components/shared/event-pane";
import { usePaneScroll, useRowsAhead, type RowAnchor } from "@/components/shared/pane-scroll";

const DAY = 86_400;
const NEWEST = 1_700_000_000;
const ALL = Array.from({ length: 24 }, (_, i) => `e${i}`);
const find = (id: string) => document.querySelector<HTMLElement>(`[data-event-id="${id}"]`);
let groups: Record<string, string[]> = {};
const anchor = (id: string): RowAnchor => {
  const ts = NEWEST - Number(id.slice(1)) * 5 * DAY;
  return {
    top: ts,
    bottom: ts,
    ids: [id, ...(groups[id] ?? [])],
    place: { lo: 0, hi: 0, from: ts, to: ts, tx: id } as unknown as RowAnchor["place"],
    find: () => find(id),
  };
};

let root: Root | null = null;
let pane: EventPane | null = null;
let setRows: (ids: string[]) => void = () => {};
let setAbove: (px: number) => void = () => {};

function List({ rows }: { rows: string[] }) {
  const [drawn, setDrawn] = useState(12);
  pane = useEventPane();
  useRowsAhead(rows.length, drawn, setDrawn);
  usePaneScroll({ rows, rowAnchor: anchor, drawn, draw: setDrawn });
  return h(
    "div",
    { "data-pane-list": "" },
    rows
      .slice(0, drawn)
      .map((id) =>
        h(
          "div",
          { key: id, "data-event-id": id },
          h(
            "div",
            { className: "spine-row pane-row", "data-pane-card": id },
            h("button", { onClick: () => pane?.seekCard(id) }, id),
          ),
        ),
      ),
  );
}
function Page() {
  const [rows, set] = useState(ALL);
  const [above, grow] = useState(300);
  setRows = set;
  setAbove = grow;
  return h(
    "div",
    null,
    h("div", { id: "above", style: { height: above } }),
    h("div", { "data-pane-dock": "" }),
    h("div", { "data-pane-strip": "" }, h("input")),
    h("div", null, h("div", { "data-event-pane": "chart" }), h(List, { rows })),
  );
}

(window as unknown as { t: unknown }).t = {
  mount: () => {
    root = createRoot(document.getElementById("root")!);
    flushSync(() => root?.render(h(EventPaneRoot, null, h(Page))));
  },
  unmount: () => flushSync(() => root?.unmount()),
  above: (px: number) => flushSync(() => setAbove(px)),
  only: (ids: string[] | null) => flushSync(() => setRows(ids ?? ALL)),
  press: (id: string) => find(id)?.querySelector("button")?.click(),
  step: (dir: -1 | 1 | "oldest") => pane?.step(dir),
  land: (id: string) => pane?.land(id),
  seek: (id: string) => pane?.seek(utcDay(anchor(id).top), "drag"),
  // A group's row closed from its own control (event-card-menu.tsx): `into`
  // takes the events of `gone`.
  close: (into: string, gone: string[]) =>
    flushSync(() => {
      pane?.keepRow();
      groups = { [into]: gone };
      setRows(ALL.filter((id) => !gone.includes(id)));
    }),
  /** What the hook has written to the page and the pane. */
  written: () => ({
    marks: document.querySelectorAll("[data-pane-at], [data-pane-above], [data-pane-docked], [data-pane-snap]").length,
    at: pane?.get().at ?? null,
    card: pane?.get().card ?? null,
  }),
  ends: () => [pane?.get().oldest, pane?.get().newest],
  at: () => ({
    at: document.querySelector<HTMLElement>("[data-pane-at]")?.dataset.paneCard,
    card: pane?.get().card,
    above: [...document.querySelectorAll<HTMLElement>("[data-pane-above]")].map((el) => el.dataset.paneCard),
    snap: document.documentElement.hasAttribute("data-pane-snap"),
  }),
};
