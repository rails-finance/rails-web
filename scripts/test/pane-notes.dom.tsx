// The browser entry pane-notes.test.mjs bundles: a list of events beside a
// pane with market notes between them, as `usePaneSelect` reads one.
import { createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { EventPaneRoot, useEventPane, type EventPane } from "@/components/shared/event-pane";
import { NoteSeatContext } from "@/components/shared/note-pane";
import { NoteRowShell } from "@/components/shared/note-row-shell";
import type { RowAnchor } from "@/components/shared/pane-scroll";
import { usePaneSelect } from "@/components/shared/pane-select";

const DAY = 86_400;
const T0 = 1_700_000_000 - (1_700_000_000 % DAY);
const at = (day: number, hour = 12) => T0 + day * DAY + hour * 3600;
/** Newest first: e0 on day 30, e1 on 20, e2 on 10. */
const EVENTS = [30, 20, 10];
/** Under the row `seat`: one newer than every event, one on a day of its own,
 *  one earlier on its event's day. */
const NOTES = [
  { id: "top", seat: -1, ts: at(35) },
  { id: "alone", seat: 0, ts: at(26) },
  { id: "same", seat: 1, ts: at(20, 3) },
];
const find = (id: string) => document.querySelector<HTMLElement>(`[data-event-id="${id}"]`);
const rows = EVENTS.map((_, i) => i);
const rowAnchor = (i: number): RowAnchor => {
  const ts = at(EVENTS[i]);
  return {
    top: ts,
    bottom: ts,
    ids: [`e${i}`],
    place: { lo: 3 - i, hi: 3 - i, from: ts, to: ts, ts, tx: `0x${i}`, block: null, href: null },
    find: () => find(`e${i}`),
  };
};

let pane: EventPane;
let show: (on: boolean) => void = () => {};
function List() {
  pane = useEventPane()!;
  const [notes, set] = useState(true);
  show = set;
  usePaneSelect({ rows, rowAnchor, drawn: rows.length, draw: () => {} });
  const under = (seat: number) =>
    notes &&
    NOTES.filter((n) => n.seat === seat).map((n) =>
      h(
        NoteSeatContext.Provider,
        { key: n.id, value: seat },
        h(
          NoteRowShell,
          {
            icon: "market",
            label: n.id,
            marker: { attr: "data-market-note", value: n.id },
            header: n.id,
            meta: null,
            spine: n.id === "top" ? { actor: "governance" } : {},
            when: { ts: n.ts },
          } as Parameters<typeof NoteRowShell>[0],
          `body of ${n.id}`,
        ),
      ),
    );
  return h(
    "div",
    { "data-pane-list": "" },
    under(-1),
    rows.map((i) =>
      h(
        "div",
        { key: i },
        h("div", { "data-event-id": `e${i}` }, h("div", { "data-pane-card": `e${i}` }, i)),
        under(i),
      ),
    ),
  );
}

(window as unknown as { t: unknown }).t = {
  mount: () =>
    flushSync(() =>
      createRoot(document.getElementById("root")!).render(h(EventPaneRoot, { children: h(List) } as never)),
    ),
  press: (id: string) => document.querySelector<HTMLElement>(`[data-market-note="${id}"] button`)?.click(),
  step: (dir: -1 | 1 | "oldest") => pane.step(dir),
  seek: (day: number, card?: string) => pane.seek(Math.floor(at(day) / DAY), "scroll", card),
  notes: (on: boolean) => flushSync(() => show(on)),
  at: () => {
    const { card, at, events, notes, oldest, newest } = pane.get();
    return {
      card,
      tx: at?.tx ?? null,
      ts: at?.ts ?? null,
      events,
      stops: notes.length,
      words: notes.map((n) => n.words),
      oldest,
      newest,
    };
  },
};
