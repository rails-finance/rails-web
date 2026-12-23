// The browser entry pane-press.test.mjs bundles: a list beside a pane, as
// `usePaneScroll` reads one, with a block of settable height above it.
import { createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { EventPaneRoot, useEventPane, type EventPane } from "@/components/shared/event-pane";
import { usePaneScroll, type RowAnchor } from "@/components/shared/pane-scroll";

const DAY = 86_400;
const NEWEST = 1_700_000_000;
const ALL = Array.from({ length: 24 }, (_, i) => `e${i}`);
const find = (id: string) => document.querySelector<HTMLElement>(`[data-event-id="${id}"]`);
const anchor = (id: string): RowAnchor => {
  const ts = NEWEST - Number(id.slice(1)) * 5 * DAY;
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
let setAbove: (px: number) => void = () => {};

function List({ rows }: { rows: string[] }) {
  const [drawn, setDrawn] = useState(12);
  pane = useEventPane();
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
    h("div", { "data-pane-strip": "" }),
    h("div", null, h("div", { "data-event-pane": "chart" }), h(List, { rows })),
  );
}

(window as unknown as { t: unknown }).t = {
  mount: () => flushSync(() => createRoot(document.getElementById("root")!).render(h(EventPaneRoot, null, h(Page)))),
  above: (px: number) => flushSync(() => setAbove(px)),
  only: (ids: string[] | null) => flushSync(() => setRows(ids ?? ALL)),
  press: (id: string) => find(id)?.querySelector("button")?.click(),
  step: (dir: -1 | 1 | "oldest") => pane?.step(dir),
  land: (id: string) => pane?.land(id),
  at: () => ({
    at: document.querySelector<HTMLElement>("[data-pane-at]")?.dataset.paneCard,
    card: pane?.get().card,
    above: [...document.querySelectorAll<HTMLElement>("[data-pane-above]")].map((el) => el.dataset.paneCard),
    snap: document.documentElement.hasAttribute("data-pane-snap"),
  }),
};
