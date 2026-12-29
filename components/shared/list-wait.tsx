"use client";

import { Component, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { WaitLine } from "@/components/shared/ask-again";
import type { ReadWait } from "@/lib/shared/read-wait";

/** The longest a wait gets in words, for the room the line keeps. */
const LONGEST = "Other events of this group are still being read. Try again in 60 s";

/** An event's wait can end on a notice, in this text over a rule: the small
 *  print of `TimelineCoverageFooter`'s note. "Try again" is 32px tall in it,
 *  44 by touch. */
export const NOTICE_TEXT = "text-[11px] leading-relaxed text-rb-500";
/** An event the page does not hold, where the history is too long to load: the
 *  page cannot tell whether the event is this account's. The longest notice. */
export const TOO_LONG_NOT_LOADED =
  "This account has too many events to load in full, and this event isn\u2019t among those loaded.";

/** A press on the page's scroll bar is a `mousedown` on its root. */
const SCROLLS = ["wheel", "touchmove", "keydown", "mousedown", "scroll"] as const;

const rowsTop = () => document.querySelector("[data-spine-list]")?.getBoundingClientRect().top ?? null;

/** Holds the rows where they are as what is over them changes (`over`), for a
 *  reader who has scrolled. A class, as only one can measure just before the
 *  page changes. */
class HeldRows extends Component<{ over: string; scrolled: RefObject<boolean>; children: ReactNode }> {
  getSnapshotBeforeUpdate(was: { over: string }): number | null {
    return was.over !== this.props.over && this.props.scrolled.current ? rowsTop() : null;
  }
  componentDidUpdate(_: unknown, __: unknown, top: number | null) {
    const by = top == null ? 0 : (rowsTop() ?? top) - top;
    if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: "instant" });
  }
  render() {
    return this.props.children;
  }
}

/** Why what the list is being read for is not here yet, over the rows in room
 *  of its own. The room is as tall as the line can get, takes the notice the
 *  wait ends on, and stands until the reader changes what they asked for
 *  (`asked`): the rows move once, as the wait begins, and not then where the
 *  reader has scrolled since asking. */
export function ListWait({
  wait,
  ask,
  asked,
  event = false,
  notice = null,
  children,
}: {
  /** None once nothing is waited for. */
  wait: ReadWait | null;
  ask: () => void;
  asked: string;
  /** The wait is for an event, which can end on a notice. */
  event?: boolean;
  /** Why the event is not in the list. */
  notice?: ReactNode;
  /** What is not here. */
  children: string;
}) {
  const [room, setRoom] = useState<{ asked: string; words: string; event: boolean } | null>(null);
  if (wait ? room?.asked !== asked || (event && !room.event) : room && room.asked !== asked)
    setRoom(wait ? { asked, words: children, event } : null);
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
  // A notice stands over a filter's line, and in an event's room once that wait has ended.
  const inside = room?.event === true && !wait;
  return (
    <HeldRows
      over={JSON.stringify([room?.asked, room?.event, notice != null && (inside ? "inside" : "over")])}
      scrolled={scrolled}
    >
      {!inside && notice}
      {room ? (
        <div className="grid *:col-start-1 *:row-start-1" data-prov-exempt="" data-timeline-wait="">
          <p aria-hidden className={`invisible ${LINE}`}>
            {room.words} {LONGEST}
          </p>
          {room.event && (
            <p
              aria-hidden
              className={`invisible min-h-[45px] border-b pb-3 pointer-coarse:min-h-[57px] ${NOTICE_TEXT}`}
            >
              {TOO_LONG_NOT_LOADED} View the transaction on Etherscan.
            </p>
          )}
          {wait ? (
            <p className={LINE}>
              <WaitLine wait={wait} ask={ask}>
                {children}
              </WaitLine>
            </p>
          ) : (
            inside && notice
          )}
        </div>
      ) : null}
    </HeldRows>
  );
}
const LINE = "text-center text-sm text-rb-500 max-sm:text-xs";
