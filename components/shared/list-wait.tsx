"use client";

import { Component, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { WaitLine } from "@/components/shared/ask-again";
import { CHAINS } from "@/lib/shared/chains";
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

/** The longest name an explorer has, for the notice's room. */
const LONGEST_EXPLORER = Object.values(CHAINS).reduce(
  (long, { explorerName }) => (explorerName.length > long.length ? explorerName : long),
  "",
);

const SCROLLS = ["wheel", "touchmove", "keydown", "mousedown", "scroll"] as const;
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
/** What takes those keys for itself. */
const TAKES_KEYS = "input, textarea, select, button, [contenteditable], [role=menu], [role=listbox], [role=slider]";
/** How soon the page moves after the reader reaches for a scroll. */
const SOON_MS = 1000;

/** Until when a scroll counts as the reader's own after this; null where it is no reach for one. */
function reachedUntil(e: Event): number | null {
  if (e.type === "keydown") {
    const taken = e.target instanceof Element && e.target.closest(TAKES_KEYS);
    if (taken || !SCROLL_KEYS.has((e as KeyboardEvent).key)) return null;
  }
  // A press on the page's scroll bar is a `mousedown` on its root, and may be held.
  if (e.type === "mousedown") return e.target === document.documentElement ? Infinity : null;
  return e.timeStamp + SOON_MS;
}

interface HeldRowsProps {
  over: string;
  scrolled: RefObject<boolean>;
  /** The page has been asked for nothing since it opened. */
  opened: boolean;
  rows?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

/** Holds the rows where they are as what is over them changes (`over`), for a
 *  reader who has scrolled, or whose page opened part-way down them. A class,
 *  as only one can measure just before the page changes. */
class HeldRows extends Component<HeldRowsProps> {
  top = () => this.props.rows?.current?.getBoundingClientRect().top ?? null;
  getSnapshotBeforeUpdate(was: HeldRowsProps): number | null {
    if (was.over === this.props.over) return null;
    const top = this.top();
    return this.props.scrolled.current || (this.props.opened && top != null && top < 0) ? top : null;
  }
  componentDidUpdate(_: unknown, __: unknown, top: number | null) {
    const by = top == null ? 0 : (this.top() ?? top) - top;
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
  rows,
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
  /** The rows under it, held for a reader who has scrolled. */
  rows?: RefObject<HTMLElement | null>;
  /** What is not here. */
  children: string;
}) {
  /** What was asked for as the room was made. */
  const [room, setRoom] = useState<string | null>(null);
  if (room !== asked && (wait || room != null)) setRoom(wait ? asked : null);
  // The reader has scrolled since asking. The page scrolls by itself too, as a
  // filter changes beside a pane, so a scroll counts once they have reached for one.
  const scrolled = useRef(false);
  const [first] = useState(asked);
  useLayoutEffect(() => {
    let until = 0;
    scrolled.current = false;
    const hear = (e: Event) => {
      if (e.type === "scroll") scrolled.current ||= e.timeStamp <= until;
      else until = Math.max(until, reachedUntil(e) ?? 0);
    };
    for (const type of SCROLLS) window.addEventListener(type, hear, { passive: true });
    return () => {
      for (const type of SCROLLS) window.removeEventListener(type, hear);
    };
  }, [asked]);
  return (
    <HeldRows over={JSON.stringify([room, notice != null])} scrolled={scrolled} opened={asked === first} rows={rows}>
      {room != null ? (
        <div className="grid *:col-start-1 *:row-start-1" data-prov-exempt="" data-wait-room="">
          <p aria-hidden className={`invisible ${LINE}`}>
            {children} {LONGEST}
          </p>
          {event && (
            <p
              aria-hidden
              className={`invisible min-h-[45px] border-b pb-3 pointer-coarse:min-h-[57px] ${NOTICE_TEXT}`}
            >
              {TOO_LONG_NOT_LOADED} View the transaction on {LONGEST_EXPLORER}.
            </p>
          )}
          {wait ? (
            <p className={LINE} data-timeline-wait="">
              <WaitLine wait={wait} ask={ask}>
                {children}
              </WaitLine>
            </p>
          ) : (
            notice
          )}
        </div>
      ) : (
        notice
      )}
    </HeldRows>
  );
}
const LINE = "text-center text-sm text-rb-500 max-sm:text-xs";
