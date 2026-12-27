// The browser entry pane-sync-on.test.mjs bundles: a list beside the pane whose
// "Sync timeline" switch goes on (`usePaneSelect`, then `usePaneScroll`), in
// the page's own split (`PaneSplit`), whose room over the list changes with it.
import { createElement as h, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { utcDay } from "@/components/shared/flow-day-mark";
import { EventPaneRoot, PaneSplit, useEventPane, useEventPaneState } from "@/components/shared/event-pane";
import type { EventPane } from "@/components/shared/event-pane";
import { usePaneScroll, type RowAnchor } from "@/components/shared/pane-scroll";
import { usePaneSelect } from "@/components/shared/pane-select";

const DAY = 86_400;
const ROWS = Array.from({ length: 40 }, (_, i) => String(40 - i));
const NONE: string[] = [];
const anchor = (id: string): RowAnchor => {
  const ts = (utcDay(Date.now() / 1000) - 2 * (41 - Number(id))) * DAY + 3600;
  return {
    top: ts,
    bottom: ts,
    ids: [id],
    place: { lo: Number(id), hi: Number(id), from: ts, to: ts, tx: id } as unknown as RowAnchor["place"],
    find: () => document.querySelector<HTMLElement>(`[data-event-id="${id}"]`),
  };
};
let pane: EventPane | null = null;

function List() {
  const [chosen, setChosen] = useState(false);
  pane = useEventPane();
  const side = useEventPaneState((s) => s.place === "side");
  const synced = chosen && side;
  useEffect(() => {
    pane?.set({ synced });
  }, [synced]);
  const list = { rowAnchor: anchor, drawn: ROWS.length, draw: () => {} };
  usePaneScroll({ ...list, rows: synced ? ROWS : NONE });
  usePaneSelect({ ...list, rows: synced ? NONE : ROWS });
  return h(
    "div",
    { "data-spine-list": "" },
    h("button", { id: "sync", style: { position: "fixed", bottom: 0 }, onClick: () => setChosen((on) => !on) }, "Sync"),
    ROWS.map((id) =>
      h(
        "div",
        { key: id, className: "spine-row", "data-event-id": id, style: { height: 72 } },
        h("div", { "data-pane-card": id, style: { height: 72 } }, id),
      ),
    ),
  );
}

(window as unknown as { t: unknown }).t = {
  mount: () =>
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(
        h(EventPaneRoot, {
          children: h(
            "main",
            null,
            h("div", { style: { height: 700 } }),
            h("div", { "data-pane-dock": "" }),
            h("div", { "data-pane-strip": "", style: { position: "sticky", top: 0, height: 56 } }),
            h(PaneSplit, { flows: null, children: h(List) }),
          ),
        }),
      ),
    ),
  choose: (id: string) => pane!.seekCard(id),
  read: () => {
    const at = document.querySelector<HTMLElement>("[data-pane-at]");
    const list = document.querySelector("[data-pane-list]")!;
    const strip = document.querySelector("[data-pane-strip]")!.getBoundingClientRect().bottom;
    return {
      at: at?.dataset.paneCard ?? null,
      list: (list as HTMLElement).dataset.paneList,
      /** How far the chosen row stands past the line. */
      past: at
        ? Math.round(at.getBoundingClientRect().top - strip - parseFloat(getComputedStyle(list, "::before").height))
        : null,
    };
  },
};
