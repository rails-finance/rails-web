"use client";

// The scrubber's two steps (F5): back and on, each a flat circle. A click goes
// to the next event that way. With Alt (Option on a Mac) held, by click or by
// Enter, or after a press held on a touch screen, it goes to that end instead,
// and both chevrons turn into the skip icon while it would.

import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, SkipBack, SkipForward } from "lucide-react";

/** How long a touch is held before it goes to the end. */
const HOLD_MS = 500;
/** A touch that moves this far is a scroll. */
const HOLD_SLOP = 10;

export interface EventStep {
  /** "Previous event". */
  name: string;
  /** Where the end is: "the opening, 4 Aug '26". */
  end: string;
  /** Whether a step goes further that way, and whether the end does; the end's
   *  is the step's where unset. */
  more: boolean;
  moreEnd?: boolean;
  step: () => void;
  toEnd: () => void;
}

/** Whether Alt is down. Its release goes unseen in another window, so leaving
 *  this one lets it go. */
function useAltDown(): boolean {
  const [down, setDown] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => setDown(e.type === "keyup" && e.key === "Alt" ? false : e.altKey);
    const drop = () => setDown(false);
    window.addEventListener("keydown", key, true);
    window.addEventListener("keyup", key, true);
    window.addEventListener("blur", drop);
    document.addEventListener("visibilitychange", drop);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("keyup", key, true);
      window.removeEventListener("blur", drop);
      document.removeEventListener("visibilitychange", drop);
    };
  }, []);
  return down;
}

const still = () => () => {};
/** The gesture in the reader's words: the key's name on their machine, or the
 *  touch. The server says Alt. */
function useGesture(): string {
  return useSyncExternalStore(
    still,
    () =>
      window.matchMedia("(pointer: coarse)").matches
        ? "Press and hold"
        : /Mac/.test(navigator.platform)
          ? "Option-click"
          : "Alt-click",
    () => "Alt-click",
  );
}

export function EventSteps({
  back,
  on,
  children,
}: {
  back: EventStep;
  on: EventStep;
  /** What stands between the two (Play). */
  children?: ReactNode;
}) {
  const alt = useAltDown();
  const gesture = useGesture();
  return (
    <span className="inline-flex items-center gap-4">
      <Step dir="back" {...back} alt={alt} gesture={gesture} />
      {children}
      <Step dir="on" {...on} alt={alt} gesture={gesture} />
    </span>
  );
}

function Step({
  dir,
  name,
  end,
  more,
  moreEnd = more,
  step,
  toEnd,
  alt,
  gesture,
}: EventStep & { dir: "back" | "on"; alt: boolean; gesture: string }) {
  const [held, setHeld] = useState(false);
  const press = useRef<{ timer: number; x: number; y: number } | null>(null);
  // The press went to the end, so the click its release makes does not step.
  const spent = useRef(false);
  const release = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
    setHeld(false);
  };
  useEffect(() => () => window.clearTimeout(press.current?.timer), []);
  const onPointerDown = (e: PointerEvent) => {
    spent.current = false;
    if (e.pointerType === "mouse" || !moreEnd) return;
    release();
    const timer = window.setTimeout(() => {
      spent.current = true;
      setHeld(true);
      toEnd();
    }, HOLD_MS);
    press.current = { timer, x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: PointerEvent) => {
    const p = press.current;
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > HOLD_SLOP) release();
  };
  const said = `${name}${!more && moreEnd ? " (none loaded)" : ""}. ${gesture}: ${end}`;
  const ends = alt || held;
  const goes = ends ? moreEnd : more;
  const Icon = dir === "back" ? (ends ? SkipBack : ChevronLeft) : ends ? SkipForward : ChevronRight;
  return (
    <button
      type="button"
      aria-label={said}
      title={said}
      aria-keyshortcuts="Alt+Enter"
      // Still focusable at the end, so a keyboard keeps its place.
      aria-disabled={(!more && !moreEnd) || undefined}
      onClick={(e) => {
        // A click from the keyboard (detail 0) is never a press's release.
        const after = spent.current && e.detail !== 0;
        spent.current = false;
        if (after || !(e.altKey ? moreEnd : more)) return;
        if (e.altKey) toEnd();
        else step();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || !e.altKey) return;
        e.preventDefault();
        if (moreEnd && !e.repeat) toEnd();
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      // A held touch opens no menu.
      onContextMenu={(e) => (press.current || spent.current) && e.preventDefault()}
      className={`focus-ring relative inline-flex size-7 shrink-0 touch-manipulation select-none items-center justify-center rounded-full bg-rb-200 text-foreground [&>svg]:opacity-70 transition-colors [-webkit-touch-callout:none] after:absolute after:-inset-2 after:content-[''] dark:bg-rb-500/30 pointer-coarse:size-8 ${
        goes
          ? "cursor-pointer hover:bg-rb-300 hover:[&>svg]:opacity-100 dark:hover:bg-rb-500/50"
          : "cursor-default opacity-40"
      }`}
      data-flow-step={dir}
    >
      <Icon size={ends ? 14 : 18} strokeWidth={ends ? 2.5 : 3.5} fill={ends ? "currentColor" : "none"} aria-hidden />
    </button>
  );
}
