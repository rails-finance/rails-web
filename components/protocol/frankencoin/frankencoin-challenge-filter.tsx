"use client";

// The overview's control that narrows the timeline's Type axis to the
// challenges, and back to what was shown before: their rows carry who bid and
// what was paid. What it switched is kept with the timeline's saved filters,
// so a reload can still put them back.

import { useEffect, useRef, useState } from "react";
import { FRANKENCOIN_FIRST_VIEW as W } from "@/lib/frankencoin/first-view-words";
import { frankencoinChallengeFilter } from "@/lib/frankencoin/challenges";
import type { TimelineEventsState } from "@/hooks/useTimelineEvents";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";

/** What narrowing switched: the types it hid and those it brought back. */
interface Switched {
  hid: string[];
  showed: string[];
}

const strings = (x: unknown): x is string[] => Array.isArray(x) && x.every((k) => typeof k === "string");

function saved(key: string): Switched | null {
  try {
    const x = JSON.parse(localStorage.getItem(key) ?? "null") as Switched | null;
    return x && strings(x.hid) && strings(x.showed) ? x : null;
  } catch {
    return null;
  }
}

function save(key: string, x: Switched | null) {
  try {
    if (x) localStorage.setItem(key, JSON.stringify(x));
    else localStorage.removeItem(key);
  } catch {
    // Storage is off: the page still holds it.
  }
}

/** Brings the strip over the timeline to where it docks, and the focus with it. */
function toTimeline() {
  const dock = document.querySelector<HTMLElement>("[data-pane-dock]");
  const strip = document.querySelector<HTMLElement>("[data-pane-strip]");
  if (!dock || !strip) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const top = dock.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(strip).top) || 0);
  window.scrollTo({ top, behavior: still ? "auto" : "smooth" });
  strip.setAttribute("tabindex", "-1");
  strip.focus({ preventScroll: true });
}

export function FrankencoinChallengeFilter({
  tl,
  position,
}: {
  tl: Pick<TimelineEventsState, "eventOptions" | "visibleActionKeys" | "toggleHiddenAction" | "resetHiddenActions">;
  position: string;
}) {
  const key = `frankencoin-challenges-${position}`;
  const [switched, setSwitched] = useState<Switched | null>(null);
  useEffect(() => setSwitched(saved(key)), [key]);
  const filter = frankencoinChallengeFilter(tl.eventOptions, tl.visibleActionKeys);
  // A reader who changes the Type filter by hand has left what this control
  // set, so there is nothing to put back. Only a change from on counts: a
  // reload starts off, until the saved filters are read.
  const on = filter?.on ?? false;
  const wasOn = useRef(false);
  useEffect(() => {
    if (wasOn.current && !on) {
      setSwitched(null);
      save(key, null);
    }
    wasOn.current = on;
  }, [on, key]);
  if (!filter) return null;
  const keep = (x: Switched | null) => {
    setSwitched(x);
    save(key, x);
  };
  const narrow = () => {
    keep({
      hid: filter.toggle.filter((k) => tl.visibleActionKeys.has(k)),
      showed: filter.toggle.filter((k) => !tl.visibleActionKeys.has(k)),
    });
    for (const k of filter.toggle) tl.toggleHiddenAction(k);
    toTimeline();
  };
  // Types this control did not hide were hidden before it.
  const before = switched ? tl.eventOptions.filter((o) => !tl.visibleActionKeys.has(o.key)).map((o) => o.key) : [];
  const filtered = switched != null && (switched.showed.length > 0 || before.some((k) => !switched.hid.includes(k)));
  const back = () => {
    if (!switched) tl.resetHiddenActions();
    else for (const k of [...switched.hid, ...switched.showed]) tl.toggleHiddenAction(k);
    keep(null);
  };
  return (
    <button
      type="button"
      className={`${INLINE_LINK} cursor-pointer rounded-sm focus-ring`}
      data-overview-control=""
      data-frankencoin-challenge-filter={filter.on ? "on" : "off"}
      onClick={filter.on ? back : narrow}
    >
      {!filter.on ? W.showChallenges : filtered ? W.showBefore : W.showAll}
    </button>
  );
}
