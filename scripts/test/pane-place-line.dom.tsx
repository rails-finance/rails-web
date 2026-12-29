// The browser entry pane-place-line.test.mjs bundles: events of one UTC day
// beside a pane, with no strip or a strip that draws the place line.
import { createElement as h, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { EventPaneRoot, useEventPane, type EventPane } from "@/components/shared/event-pane";
import { ListPlaceLine, PlaceLine } from "@/components/shared/pane-place-line";
import { usePaneSelect } from "@/components/shared/pane-select";
import type { RowAnchor } from "@/components/shared/pane-scroll";
import type { PlaceAfter } from "@/lib/shared/place-line";
import type { PanePart } from "@/lib/shared/pane-tabs";
import { TodayRow } from "@/components/shared/today-row";

const NOON = 1_700_049_600;
const find = (id: string) => document.querySelector<HTMLElement>(`[data-event-id="${id}"]`);
/** An open group: its card, then its members'. */
const MEMBERS: Record<string, string[]> = { g1: ["e1", "e2"] };
const anchor = (id: string): RowAnchor => {
  const ts = NOON - Number(id.slice(1)) * 3600;
  const place = { lo: 1, hi: 1, from: ts, to: ts, ts, tx: id, block: null, href: null };
  return { top: ts, bottom: ts, ids: MEMBERS[id] ?? [id], place, find: () => find(id) };
};

let root: Root | null = null;
let pane: EventPane | null = null;

interface PageProps {
  ids: string[];
  today: boolean;
  /** A strip that draws the line, on today or on the events' day. */
  strip: boolean | "day";
  hides?: "filter";
  /** Opens the Chart tab, or `tab`, with this for its chart. */
  chart?: PanePart;
  tab?: "chart" | "activity";
  /** Beside the timeline, or over it as on a phone. */
  over?: boolean;
  after?: PlaceAfter;
}

function Page({ ids, today, strip, hides, chart, tab = "chart", over, after }: PageProps) {
  const at = useEventPane();
  pane = at;
  useLayoutEffect(() => {
    if (chart) at?.set({ tab, parts: { chart, flows: chart } });
    if (over) at?.set({ place: "over" });
  }, [at, chart, tab, over]);
  usePaneSelect({ rows: ids, rowAnchor: anchor, drawn: ids.length, draw: () => {} });
  return h(
    "div",
    null,
    h("div", {
      "data-place-head": "",
      ref: (el: HTMLElement | null) =>
        pane?.set({ ...(chart ? {} : { tab: "figures" as const }), today, slots: { place: el } }),
    }),
    strip &&
      h(PlaceLine, {
        drawnBy: "strip",
        ...(strip === "day" ? { word: "15 Nov '23", day: Math.floor(NOON / 86_400) } : { word: "Today", day: null }),
        start: 0,
        after,
        steps: h("i", null, "strip"),
      }),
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
  mount: (ids: string[], today = true, strip: PageProps["strip"] = false, rest: Partial<PageProps> = {}) => {
    root = createRoot(document.getElementById("root")!);
    flushSync(() => root?.render(h(EventPaneRoot, null, h(Page, { ids, today, strip, ...rest }))));
  },
  unmount: () => flushSync(() => root?.unmount()),
  press: (dir: "back" | "on") =>
    flushSync(() => document.querySelector<HTMLElement>(`[data-flow-step="${dir}"]`)?.click()),
  read: () => ({
    lines: document.querySelectorAll("[data-strip-place]").length,
    head: Math.round(document.querySelector("[data-place-head]")?.getBoundingClientRect().height ?? 0),
    note: document.querySelector("[data-strip-note]")?.textContent ?? null,
    word: document.querySelector<HTMLElement>("[data-strip-place]")?.innerText.replace(/\s+/g, " ").trim(),
    at: document.querySelector<HTMLElement>("[data-pane-at]")?.dataset.paneCard ?? "today",
    next: document.querySelector('[data-flow-step="on"]')?.getAttribute("aria-label"),
    off: [...document.querySelectorAll<HTMLElement>("[data-flow-step][aria-disabled]")].map((e) => e.dataset.flowStep),
  }),
};
