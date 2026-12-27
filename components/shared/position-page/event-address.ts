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

/** The address becomes the position's, in place: no page is loaded and the
 *  history gains no entry. */
function leaveEvent() {
  const { pathname, search, hash } = window.location;
  const to = positionPathOf(pathname);
  if (to === pathname) return;
  window.history.replaceState(window.history.state, "", `${to}${search}${hash}`);
  window.dispatchEvent(new Event(ADDRESS_LEFT));
}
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
    return pane.subscribe(() => {
      const { at } = pane.get();
      if (samePlace(at, was)) return;
      was = at;
      if (at?.href && eventIdIn(at.href) === id) return;
      leaveEvent();
    });
  }, [pane, id, waiting]);
}
