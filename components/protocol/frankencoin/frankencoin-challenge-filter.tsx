"use client";

// The overview's control that narrows the timeline's Type axis to the
// challenges, and back to every event: their rows carry who bid and what was
// paid.

import { FRANKENCOIN_FIRST_VIEW as W } from "@/lib/frankencoin/first-view-words";
import { frankencoinChallengeFilter } from "@/lib/frankencoin/challenges";
import type { TimelineEventsState } from "@/hooks/useTimelineEvents";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";

/** Brings the strip over the timeline to where it docks. */
function toTimeline() {
  const dock = document.querySelector<HTMLElement>("[data-pane-dock]");
  const strip = document.querySelector<HTMLElement>("[data-pane-strip]");
  if (!dock || !strip) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const top = dock.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(strip).top) || 0);
  window.scrollTo({ top, behavior: still ? "auto" : "smooth" });
}

export function FrankencoinChallengeFilter({
  tl,
}: {
  tl: Pick<TimelineEventsState, "eventOptions" | "visibleActionKeys" | "toggleHiddenAction" | "resetHiddenActions">;
}) {
  const filter = frankencoinChallengeFilter(tl.eventOptions, tl.visibleActionKeys);
  if (!filter) return null;
  return (
    <button
      type="button"
      className={`${INLINE_LINK} cursor-pointer rounded-sm focus-ring`}
      data-frankencoin-challenge-filter={filter.on ? "on" : "off"}
      onClick={() => {
        if (filter.on) tl.resetHiddenActions();
        else {
          for (const key of filter.toggle) tl.toggleHiddenAction(key);
          toTimeline();
        }
      }}
    >
      {filter.on ? W.showAll : W.showChallenges}
    </button>
  );
}
