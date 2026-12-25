// The browser entry pane-place-line.test.mjs bundles: events of one UTC day
// beside a pane, with no strip or a strip that draws the place line.
import { createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { EventPaneRoot, useEventPane, type EventPane } from "@/components/shared/event-pane";
import { ListPlaceLine, PlaceLine } from "@/components/shared/pane-place-line";
import { usePaneSelect } from "@/components/shared/pane-select";
import type { RowAnchor } from "@/components/shared/pane-scroll";
import { TodayRow } from "@/components/shared/today-row";

const NOON = 1_700_049_600;
const find = (id: string) => document.querySelector<HTMLElement>(`[data-event-id="${id}"]`);
/** An open group: its card, then its members'. */
const MEMBERS: Record<string, string[]> = { g1: ["e1", "e2"] };
const anchor = (id: string): RowAnchor => {
  const ts = NOON - Number(id.slice(1)) * 3600;
  const place = { lo: 1, hi: 1, from: ts, to: ts, ts, tx: id, href: null };
  return { top: ts, bottom: ts, ids: MEMBERS[id] ?? [id], place, find: () => find(id) };
};

let root: Root | null = null;
let pane: EventPane | null = null;

function Page({ ids, today, strip, hides }: { ids: string[]; today: boolean; strip: boolean; hides?: "filter" }) {
  pane = useEventPane();
  usePaneSelect({ rows: ids, rowAnchor: anchor, drawn: ids.length, draw: () => {} });
  return h(
    "div",
    null,
    h("div", { ref: (el: HTMLElement | null) => pane?.set({ tab: "figures", today, slots: { place: el } }) }),
    strip && h(PlaceLine, { drawnBy: "strip", word: "Today", day: null, start: 0, steps: h("i", null, "strip") }),
    h(ListPlaceLine, { last: ids.length > 0 ? anchor(ids[0]).top : null, hides }),
    today && h(TodayRow),
    ids.map((id) =>
      h(
        "div",
        { key: id, "data-event-id": id },
        h("div", { "data-pane-card": id }, id),
        (MEMBERS[id] ?? []).map((m) => h("div", { key: m, "data-event-id": m }, h("div", { "data-pane-card": m }, m))),
      ),
    ),
  );
}

(window as unknown as { t: unknown }).t = {
  mount: (ids: string[], today = true, strip = false, hides?: "filter") => {
    root = createRoot(document.getElementById("root")!);
    flushSync(() => root?.render(h(EventPaneRoot, null, h(Page, { ids, today, strip, hides }))));
  },
  unmount: () => flushSync(() => root?.unmount()),
  press: (dir: "back" | "on") =>
    flushSync(() => document.querySelector<HTMLElement>(`[data-flow-step="${dir}"]`)?.click()),
  read: () => ({
    lines: document.querySelectorAll("[data-strip-place]").length,
    word: document.querySelector<HTMLElement>("[data-strip-place]")?.innerText.replace(/\s+/g, " ").trim(),
    at: document.querySelector<HTMLElement>("[data-pane-at]")?.dataset.paneCard ?? "today",
    next: document.querySelector('[data-flow-step="on"]')?.getAttribute("aria-label"),
    off: [...document.querySelectorAll<HTMLElement>("[data-flow-step][aria-disabled]")].map((e) => e.dataset.flowStep),
  }),
};
