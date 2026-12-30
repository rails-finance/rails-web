"use client";

// Events a list read by place does not hold, where they would stand
// (hooks/usePlacedTimeline.ts): how many and when, and the control that reads
// on. Neared by scrolling, it reads on by itself, from the row the reader comes
// from; one whose read failed waits for its control. A history too long to read
// by place has no control.

import { useEffect, useRef, useSyncExternalStore, type CSSProperties } from "react";
import type { PlacedTimeline } from "@/hooks/usePlacedTimeline";
import { WaitLine } from "@/components/shared/ask-again";
import { notYet, waitHook } from "@/lib/shared/read-wait";
import type { PlaceGap } from "@/lib/shared/timeline-place";
import { SpineBreakMark } from "@/components/shared/spine-break";
import { SPINE_X } from "@/components/shared/note-gap";
import { formatDate } from "@/lib/date";
import { INPLACE_TEXT } from "@/lib/shared/ui-grammar";

/** How far from the window a gap starts to read. */
const AHEAD = "1200px 0px";

function gapWords(
  { lo, hi, from, to, extras }: PlaceGap,
  matching: boolean,
  extraWord: string,
  newer: boolean,
): string {
  const n = hi - lo + 1;
  const [a, b] = [from, to].map((t) => (t == null ? null : formatDate(t)));
  const when = a && b ? (a === b ? ` on ${a}` : ` between ${a} and ${b}`) : "";
  return `${n.toLocaleString("en-US")} ${newer ? "newer " : ""}${matching ? "matching " : ""}${n === 1 ? "event" : "events"}${
    extras ? ` and ${extras.toLocaleString("en-US")} ${extraWord}${extras === 1 ? "" : "s"}` : ""
  }${when}${newer ? (n === 1 ? " is not loaded" : " are not loaded") : ""}`;
}

export function TimelineGapRow({ gap, placed, auto }: { gap: PlaceGap; placed: PlacedTimeline; auto: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const status = useSyncExternalStore(
    placed.subscribe,
    () => placed.statusOf(gap),
    () => "idle" as const,
  );
  const said = useSyncExternalStore(
    placed.subscribe,
    () => placed.waitOf(gap),
    () => undefined,
  );
  const wait = status === "failed" && said && notYet(said) ? said : undefined;
  const live = useRef({ gap, placed });
  useEffect(() => {
    live.current = { gap, placed };
  });
  const { lo, hi } = gap;
  /** Reads on from the end the reader comes from. */
  const readOn = () => {
    const { gap, placed } = live.current;
    const box = ref.current?.getBoundingClientRect();
    const below = box == null || box.top + box.height / 2 > window.innerHeight / 2;
    const from = gap.lo === 1 ? "newer" : gap.hi === placed.total ? "older" : below ? "newer" : "older";
    void placed.readOn(gap, from);
  };
  useEffect(() => {
    const el = ref.current;
    if (!auto || !el) return;
    const seen = new IntersectionObserver(
      (entries) => {
        const { gap, placed } = live.current;
        if (entries.some((e) => e.isIntersecting) && placed.statusOf(gap) === "idle") readOn();
      },
      { rootMargin: AHEAD },
    );
    seen.observe(el);
    return () => seen.disconnect();
    // A gap a read narrowed is watched afresh: it can still be near.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, lo, hi]);

  return (
    <div
      ref={ref}
      className="relative z-10 flex min-h-24 flex-col items-center justify-center gap-1 text-center text-sm text-rb-500 sm:items-start sm:pl-[calc(var(--spine-x)+0.75rem)] sm:text-left"
      style={{ "--spine-x": SPINE_X } as CSSProperties}
      data-anatomy="L8.2"
      data-timeline-gap={`${lo}-${hi}`}
      data-timeline-gap-status={wait ? waitHook(wait) : status}
      data-prov-exempt=""
    >
      <SpineBreakMark className="absolute left-[var(--spine-phone-x)] top-0 -translate-x-1/2 sm:left-[var(--spine-x)]" />
      <span className="bg-[var(--spine-ground,var(--background))] px-2">
        {gapWords(gap, placed.filterKey != null, placed.extraWord, hi === placed.total)}
      </span>
      <span className="bg-[var(--spine-ground,var(--background))] px-2" role={wait ? undefined : "status"}>
        {placed.tooLong ? (
          "The full history is too long to load here."
        ) : status === "reading" ? (
          "Loading…"
        ) : wait ? (
          <WaitLine wait={wait} ask={() => void placed.retry(gap)} />
        ) : (
          <button
            type="button"
            onClick={() => (status === "failed" ? void placed.retry(gap) : readOn())}
            className={`${INPLACE_TEXT} rounded font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
            data-timeline-gap-read=""
          >
            {status === "failed" ? "They did not load. Try again" : "Load more"}
          </button>
        )}
      </span>
    </div>
  );
}
