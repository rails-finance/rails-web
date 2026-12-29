"use client";

// A read's freshness in H6's form (components/shared/recency-stamp.tsx): the
// age of the read behind the block-and-clock icon, its block behind the
// cube, or its UTC time behind the calendar-clock, a press stepping through
// them, the choice shared with H6 for the browser (lib/shared/recency-reading.ts).
// H6 states the chain head; this states one family read on the wallet view
// (rails-ops decision 0050, point 8). With only a block, it shows the block.
// The age reads "1 min" with no "ago": the glyph carries the meaning, and the
// accessible name keeps the full words (ui-jobs 429).

import { useEffect, useLayoutEffect, useState, type MouseEvent } from "react";
import { Box, CalendarClock } from "lucide-react";
import { BlockClockIcon } from "@/components/icons/block-clock-icon";
import { CTRL_GHOST } from "@/lib/shared/ui-grammar";
import { nextReading, stampTime, storedReading, storeReading, type Reading } from "@/lib/shared/recency-reading";

export function compactAge(seconds: number): string {
  if (seconds < 60) return "< 1 min";
  const min = Math.floor(seconds / 60);
  if (min < 60) return `${min} min`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hr`;
  return `${Math.floor(hr / 24)} d`;
}

const SERVED = [
  ["age", BlockClockIcon],
  ["block", Box],
  ["time", CalendarClock],
] as const;

export function ReadStamp({
  block,
  at,
  label = "Read",
  inLink = false,
  bar = false,
  className,
}: {
  block?: number;
  at?: number;
  /** The accessible name's first word ("Updated 1 min ago"). */
  label?: string;
  /** Inside a card's link: a press toggles the reading and does not open the card. */
  inLink?: boolean;
  /** On a position page's info bar: the bar's type size, drawn from the
   *  server's render on, and a phone's press area. */
  bar?: boolean;
  /** Its look where the bar's and the card's do not serve (a heading's line). */
  className?: string;
}) {
  const [reading, setReading] = useState<Reading>("age");
  const [now, setNow] = useState<number | null>(() => (bar ? Date.now() : null));
  const [mounted, setMounted] = useState(false);
  // Before the first paint after hydration: the choice kept and this clock.
  useLayoutEffect(() => {
    setReading(storedReading());
    setNow(Date.now());
    setMounted(true);
  }, []);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  // A reading the read cannot give falls to the next one it can.
  const can = (r: Reading) => (r === "block" ? block != null : at != null);
  const shown = can(reading) ? reading : nextReading(reading, can);
  // The age waits for the mount, since the server's clock is not the reader's;
  // the bar's shows from the server's render, and the mount draws it anew, since
  // hydration keeps the server's words.
  const age = at != null && now != null ? compactAge(Math.max(0, now / 1000 - at)) : null;
  const blockText = block != null ? block.toLocaleString("en-US") : null;
  const text = shown === "age" ? age : shown === "block" ? blockText : at != null ? stampTime(at) : null;
  if (text == null) return null;
  const Icon = shown === "age" ? BlockClockIcon : shown === "block" ? Box : CalendarClock;
  const toggle = (e: MouseEvent) => {
    if (inLink) {
      e.preventDefault();
      e.stopPropagation();
    }
    const next = nextReading(shown, can);
    if (next === shown) return;
    setReading(next);
    storeReading(next);
  };
  return (
    <button
      type="button"
      data-anatomy="H6"
      // A read's freshness, as H6's stamp: no figure for a receipt.
      data-prov-exempt=""
      data-read-block={block}
      onClick={toggle}
      aria-label={`${label} ${[mounted && age ? `${age} ago` : null, blockText ? `at block ${blockText}` : null].filter(Boolean).join(", ")}`}
      title={bar ? label : undefined}
      className={
        className ??
        `${CTRL_GHOST} gap-1.5 rounded-sm tabular-nums text-rb-500 hover:text-foreground focus-ring ${
          bar
            ? "relative text-xs after:absolute after:-inset-x-2 after:-top-7 after:bottom-0 after:content-[''] sm:after:-inset-y-1.5"
            : "h-7 text-[11px]"
        }`
      }
    >
      {bar && !mounted && block != null && at != null ? (
        // The server cannot know the reading kept in the browser, so its render
        // holds all three and the root's `data-recency`, set before the first
        // paint (app/layout.tsx), shows one: nothing beside it moves.
        SERVED.map(([r, Glyph]) => (
          <span key={r} data-served-reading={r} aria-hidden>
            <Glyph size={14} />
            <span suppressHydrationWarning>{r === "age" ? age : r === "block" ? blockText : stampTime(at)}</span>
          </span>
        ))
      ) : (
        <>
          <Icon size={bar ? 14 : 12} aria-hidden />
          <span key={mounted ? "here" : "served"} aria-hidden suppressHydrationWarning>
            {text}
          </span>
        </>
      )}
    </button>
  );
}
