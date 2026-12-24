"use client";

// The timeline's first row beside a pane, on an open position: the position as
// it stands today, with the page's overview figures in the pane
// (first-view/pane-today.tsx). It is no event: it takes no number, no filter
// hides it, and it stands outside the list's rows (near-rows.tsx).

import { TODAY_CARD, useEventPane, useEventPaneState } from "@/components/shared/event-pane";
import { useRowTarget } from "@/components/shared/row-target";

export function TodayRow() {
  const pane = useEventPane();
  const chosen = useEventPaneState((s) => s.card === TODAY_CARD);
  const choose = () => {
    pane?.seek(null, "scroll");
    // Where the pane is a sheet, the row raises it.
    pane?.set({ open: true });
  };
  const target = useRowTarget(choose);
  if (!pane) return null;
  return (
    <div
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
          aria-label="Up to date: the latest reading"
          aria-controls="event-pane-panel"
          aria-current={chosen ? "true" : undefined}
          onClick={choose}
        />
      </div>
      <div className="pane-row-title">Up to date</div>
    </div>
  );
}
