"use client";

// An event's address on a position page (lib/shared/event-landing.ts): the page
// opens with the event chosen, and the address goes to the position's once
// another is.

import { useEffect, useLayoutEffect } from "react";
import { useEventPane, useEventPaneState } from "@/components/shared/event-pane";
import { samePlace } from "@/components/shared/note-cards";
import { eventIdIn, POSITION_TITLE } from "@/lib/shared/event-landing";
import { positionPathOf } from "@/lib/shared/event-page-href";

/** What the timeline says where it could not land on the event. */
export const LANDING_MISSED = "[data-event-not-found], [data-pinned-read-failed]";

/** The address becomes the position's, with no page loaded and no history
 *  entry. Next is told of it (`__NA` marks a write of its router's, which it
 *  does not read), so a later refresh keeps it. */
function leaveEvent() {
  const { pathname, search, hash } = window.location;
  const to = positionPathOf(pathname);
  if (to === pathname) return;
  window.history.replaceState({ ...window.history.state, __NA: undefined }, "", `${to}${search}${hash}`);
  window.dispatchEvent(new Event(ADDRESS_LEFT));
}
/** What a reader scrolls or presses with. A click alone is a screen reader's. */
const ACTS = ["wheel", "touchmove", "pointerdown", "keydown", "click"] as const;
const ADDRESS_LEFT = "rails:event-address-left";

/** The tab's title goes with the address: the event's, or the position's. */
function useTabTitle(landing: boolean): void {
  useEffect(() => {
    const position = document.querySelector<HTMLMetaElement>(`meta[name="${POSITION_TITLE}"]`)?.content;
    if (!landing || !position) return;
    const event = document.title;
    const name = () => {
      document.title = eventIdIn(window.location.pathname) != null ? event : position;
    };
    name();
    window.addEventListener("popstate", name);
    window.addEventListener(ADDRESS_LEFT, name);
    return () => {
      window.removeEventListener("popstate", name);
      window.removeEventListener(ADDRESS_LEFT, name);
    };
  }, [landing]);
}

export function useEventAddress(id: string | null, waiting: boolean): void {
  useTabTitle(id != null);
  const pane = useEventPane();
  const landed = useEventPaneState((s) => id != null && s.landed === id);
  // As the page shows: the event over the screen where the pane has no room
  // beside the timeline, or the line that says why there is none.
  useLayoutEffect(() => {
    if (!pane || !id || waiting) return;
    if (!landed) document.querySelector(LANDING_MISSED)?.scrollIntoView({ block: "center", behavior: "instant" });
    else if (pane.get().place === "over") pane.set({ open: true });
  }, [pane, id, waiting, landed]);
  useEffect(() => {
    if (!pane || !id || waiting) return;
    let was = pane.get().at;
    // Rows that settle under a landing choose nothing: the reader does.
    let acted = false;
    const act = () => (acted = true);
    for (const type of ACTS) window.addEventListener(type, act, { capture: true, passive: true });
    const stop = pane.subscribe(() => {
      const { at } = pane.get();
      if (!acted || samePlace(at, was)) return;
      was = at;
      if (at?.href && eventIdIn(at.href) === id) return;
      leaveEvent();
    });
    return () => {
      stop();
      for (const type of ACTS) window.removeEventListener(type, act, { capture: true });
    };
  }, [pane, id, waiting]);
}
