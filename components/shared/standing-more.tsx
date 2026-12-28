"use client";

// The place at the end of the overview's summary where the flows panel draws
// the Explanation's "More" (lifetime-flows-panel.tsx), kept in the pane's slots
// so the button follows a summary that mounts late or again. Nothing on a page
// with no pane.

import { useCallback } from "react";
import { useEventPane } from "@/components/shared/event-pane";

export function StandingMore() {
  const pane = useEventPane();
  const ref = useCallback(
    (el: HTMLSpanElement | null) => pane?.set({ slots: { ...pane.get().slots, more: el } }),
    [pane],
  );
  return (
    pane && (
      <>
        {" "}
        <span ref={ref} data-standing-more="" />
      </>
    )
  );
}

/** Beside the copy button under the overview's prose: where the flows panel
 *  draws "Learn more" for a page whose text stands with the summary (`inText`). */
export function StandingLearn() {
  const pane = useEventPane();
  const ref = useCallback(
    (el: HTMLSpanElement | null) => pane?.set({ slots: { ...pane.get().slots, learn: el } }),
    [pane],
  );
  return pane && <span ref={ref} className="contents" data-standing-learn="" />;
}
