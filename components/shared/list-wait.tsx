"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { WaitLine } from "@/components/shared/ask-again";
import type { ReadWait } from "@/lib/shared/read-wait";

/** The longest a wait gets in words, for the room the line keeps. */
const LONGEST = "Other events of this group are still being read. Try again in 60 s";

/** A press on the page's scroll bar is a `mousedown` on its root. */
const SCROLLS = ["wheel", "touchmove", "keydown", "mousedown", "scroll"] as const;

const rowsTop = () => document.querySelector("[data-spine-list]")?.getBoundingClientRect().top ?? null;

/** Why what the list is being read for is not here yet, over the rows in room
 *  of its own. The room is as tall as the line can get and outlasts it, until
 *  the reader changes what they asked for (`asked`), so the rows move once, as
 *  the wait begins, and not then where the reader has scrolled since asking. */
export function ListWait({
  wait,
  ask,
  asked,
  children,
}: {
  /** None once nothing is waited for. */
  wait: ReadWait | null;
  ask: () => void;
  asked: string;
  /** What is not here. */
  children: ReactNode;
}) {
  const [room, setRoom] = useState<{ asked: string; words: ReactNode } | null>(null);
  const kept = room?.asked === asked ? room : null;
  // The reader has scrolled since asking. The page scrolls by itself too, as a
  // filter changes beside a pane, so a scroll counts once they have reached for one.
  const scrolled = useRef(false);
  useLayoutEffect(() => {
    let reached = false;
    scrolled.current = false;
    const hear = (e: Event) => {
      if (e.type === "scroll") scrolled.current ||= reached;
      else if (e.type !== "mousedown" || e.target === document.documentElement) reached = true;
    };
    for (const type of SCROLLS) window.addEventListener(type, hear, { passive: true });
    return () => {
      for (const type of SCROLLS) window.removeEventListener(type, hear);
    };
  }, [asked]);
  // The rows' top before the room is made, where they are to stay.
  const top = useRef<number | null>(null);
  const makes = wait != null && kept == null;
  useLayoutEffect(() => {
    if (!makes) return;
    top.current = scrolled.current ? rowsTop() : null;
    setRoom({ asked, words: children });
  }, [makes, asked, children]);
  useLayoutEffect(() => {
    if (!kept || top.current == null) return;
    const by = (rowsTop() ?? top.current) - top.current;
    top.current = null;
    if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: "instant" });
  }, [kept]);
  if (!kept) return null;
  return (
    <div className="grid text-center text-sm text-rb-500 max-sm:text-xs" data-prov-exempt="" data-timeline-wait="">
      <p aria-hidden className="invisible col-start-1 row-start-1">
        {kept.words} {LONGEST}
      </p>
      {wait && (
        <p className="col-start-1 row-start-1">
          <WaitLine wait={wait} ask={ask}>
            {children}
          </WaitLine>
        </p>
      )}
    </div>
  );
}
