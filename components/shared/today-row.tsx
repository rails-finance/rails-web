"use client";

// The timeline's first row beside a pane, on an open position: the position as
// it stands today, with the page's overview figures in the pane
// (first-view/pane-today.tsx). It is no event: it takes no number, no filter
// hides it, and it stands outside the list's rows (near-rows.tsx).

import { useEffect, useRef } from "react";
import { TODAY_CARD, useEventPane, useEventPaneState } from "@/components/shared/event-pane";
import { useRowTarget } from "@/components/shared/row-target";

/** `alone` where a filter hides every event: the row is then the list. */
export function TodayRow({ alone = false }: { alone?: boolean }) {
  const pane = useEventPane();
  const chosen = useEventPaneState((s) => s.card === TODAY_CARD);
  const notToday = useEventPaneState((s) => s.notToday);
  const row = useRef<HTMLDivElement>(null);
  // A list with no rows holds no place, so the row chooses itself.
  useEffect(() => {
    if (!pane || !alone) return;
    row.current?.setAttribute("data-pane-at", "");
    pane.setGlide(null, "drag");
    pane.set({ card: TODAY_CARD, tx: null, events: [], at: null });
  }, [pane, alone]);
  const choose = () => {
    pane?.seek(null, "scroll");
    // Where the pane stands over the timeline, the row opens it.
    pane?.set({ open: true });
  };
  const target = useRowTarget(choose);
  if (!pane) return null;
  return (
    <div
      ref={row}
      className="spine-row evt-row evt-row-target spine-seg pane-row relative"
      data-pane-today=""
      data-anatomy="Z4.2"
      data-prov-exempt=""
      {...target}
    >
      <div className="spine-cell">
        <div data-spine-node="" data-today-dot="" aria-hidden />
        <button
          type="button"
          className="absolute inset-0 z-20 cursor-pointer rounded-xl"
          data-spine-toggle=""
          aria-label={notToday ? `${notToday.word}, ${notToday.reading.toLowerCase()}` : "Up to date, latest reading"}
          aria-controls="event-pane-panel"
          aria-current={chosen ? "true" : undefined}
          onClick={choose}
        />
      </div>
      <div className="pane-row-title">{notToday?.word ?? "Up to date"}</div>
    </div>
  );
}
