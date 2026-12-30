// The browser entry pane-today.test.mjs bundles: a list beside a pane, as
// `usePaneSelect` and `usePaneScroll` read one, under the row for today.
import { createElement as h, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { EventPaneRoot, useEventPane, useEventPaneState, type EventPane } from "@/components/shared/event-pane";
import { PaneToday } from "@/components/shared/first-view/pane-today";
import { GLANCE_NOT_READ, type FirstViewSlots } from "@/components/shared/first-view/slots";
import { usePaneScroll, type RowAnchor } from "@/components/shared/pane-scroll";
import { usePaneEmpty, usePaneSelect } from "@/components/shared/pane-select";
import type { PlacedTimeline } from "@/hooks/usePlacedTimeline";
import { TodayRow } from "@/components/shared/today-row";

const DAY = 86_400;
const NEWEST = Math.floor(Date.now() / 1000) - 3 * DAY;
const ROWS = Array.from({ length: 20 }, (_, i) => `e${i}`);
const NONE: string[] = [];
const anchor = (id: string): RowAnchor => {
  const ts = NEWEST - Number(id.slice(1)) * 5 * DAY;
  const n = ROWS.length - Number(id.slice(1));
  return {
    top: ts,
    bottom: ts,
    ids: [id],
    place: { lo: n, hi: n, tx: id, block: null, ts, href: null, from: ts, to: ts },
    find: () => document.querySelector<HTMLElement>(`[data-event-id="${id}"]`),
  };
};
const slots = (closed: boolean, unread = false) =>
  ({
    headlines: [{ hook: "collateral", label: "Collateral", value: "120.75" }],
    glance: unread ? { label: "LTV", mark: null, ...GLANCE_NOT_READ } : null,
    figures: [{ label: "LTV", value: "44.3%" }],
    ...(closed ? { outcome: { label: "Outcome", word: "Closed", tone: "muted" } } : {}),
  }) as unknown as FirstViewSlots;

let pane: EventPane | null = null;
type Unread = { tooLong: boolean; stuck?: boolean };
// Events newer than the list, which a step back from today reads.
let unread: Unread | null = null;
const asked: string[] = [];
const shown: string[] = [];
let setRows: (ids: string[]) => void = () => {};
function List({ sync }: { sync: boolean }) {
  const [drawn, draw] = useState(ROWS.length);
  const [all, show] = useState(unread ? ROWS.slice(3) : ROWS);
  setRows = show;
  const today = useEventPaneState((s) => s.today);
  pane = useEventPane();
  const [placed, setPlaced] = useState(() =>
    unread
      ? ({
          total: 20,
          tooLong: unread.tooLong,
          gaps: [{ lo: 18, hi: 20, from: null, to: null }],
          statusOf: () => "idle",
          waitOf: () => undefined,
          subscribe: () => () => {},
          readOn: async (_: unknown, from: string) => {
            asked.push(from);
            await new Promise((r) => setTimeout(r, 20));
            // The rows come back, with no event more where the read is stuck.
            if (unread?.stuck) {
              show((was) => [...was]);
              return true;
            }
            show(ROWS);
            setPlaced(undefined);
            return true;
          },
        } as unknown as PlacedTimeline)
      : undefined,
  );
  usePaneScroll({ rows: sync ? all : NONE, rowAnchor: anchor, drawn, draw, placed });
  usePaneSelect({ rows: sync ? NONE : all, rowAnchor: anchor, drawn, draw, placed });
  usePaneEmpty(all.length === 0);
  // Each card the pane shows, as an effect that reads for it sees them.
  const card = useEventPaneState((s) => s.card);
  useEffect(() => {
    if (card) shown.push(card);
  }, [card]);
  return h(
    "div",
    { "data-pane-list": sync ? "sync" : "free" },
    today && h(TodayRow, { key: all.length > 0 ? "list" : "alone", alone: all.length === 0 }),
    unread?.stuck && h("div", { "data-timeline-gap": "18-20", style: { height: 64 } }),
    all.map((id) =>
      h(
        "div",
        { key: id, "data-event-id": id },
        h("div", { className: "spine-row pane-row", "data-pane-card": id, onClick: () => pane?.seekCard(id) }, id),
      ),
    ),
  );
}
(window as unknown as { t: unknown }).t = {
  mount(o: { closed?: boolean; sync?: boolean; unread?: Unread; notRead?: boolean }) {
    unread = o.unread ?? null;
    createRoot(document.getElementById("root")!).render(
      h(
        EventPaneRoot,
        null,
        h("div", { style: { height: 300 } }),
        h("div", { "data-pane-dock": "" }),
        h("div", { "data-pane-strip": "", style: { position: "sticky", top: 0, height: 40 } }),
        h(PaneToday, { slots: slots(!!o.closed, o.notRead) }),
        h(List, { sync: !!o.sync }),
        h("h3"),
        h("b"),
      ),
    );
  },
  seat() {
    pane!.set({ slots: { title: document.querySelector("h3"), figures: document.querySelector("b") } });
  },
  notToday: (w: { word: string; reading: string } | null) => pane!.set({ notToday: w }),
  only: (ids: string[]) => setRows(ids),
  land: (id: string) => pane!.land(id),
  step: (dir: -1 | 1) => pane!.step(dir),
  drag: (day: number | null) => pane!.seek(day, "drag"),
  seek: (day: number | null) => pane!.seek(day, "scroll"),
  asked: () => asked,
  shown: () => shown,
  read: () => ({
    card: pane!.get().card,
    at: pane!.get().at?.lo ?? null,
    day: pane!.glide().day,
    marked: [...document.querySelectorAll("[data-pane-at]")].map(
      (e) => e.getAttribute("data-pane-card") ?? (e.hasAttribute("data-pane-today") ? "today" : "?"),
    ),
    newest: pane!.get().newest,
    oldest: pane!.get().oldest,
    opening: pane!.get().opening,
    gap: (() => {
      const r = document.querySelector("[data-timeline-gap]")?.getBoundingClientRect();
      return r != null && r.top >= 40 && r.bottom <= window.innerHeight;
    })(),
    stopped: pane!.get().stopped,
    open: pane!.get().open,
    title: document.querySelector("h3")!.textContent,
    row: document.querySelector("[data-pane-today] .pane-row-title")?.textContent,
    spoken: document.querySelector("[data-pane-today] button")?.getAttribute("aria-label"),
    text: document.querySelector("b")!.textContent,
    counted: document.querySelectorAll("[data-pane-today][data-pane-card], [data-pane-today][data-event-number]")
      .length,
  }),
};
