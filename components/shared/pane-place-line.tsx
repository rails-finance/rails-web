"use client";

// The pane's first row: the date and time of what it shows, and the steps to
// the event either side. The strip draws it with its cursor's day. A page
// with no strip (a life on one UTC day, a history not read, a family with no
// flows) has the list's, which steps by the rows alone.

import { nextEnd, type ListHides } from "@/lib/shared/step-end";
import { useLayoutEffect, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  PlaceCount,
  TODAY_CARD,
  useEventPane,
  useEventPaneState,
  type EventPane,
} from "@/components/shared/event-pane";
import { EventSteps } from "@/components/shared/event-steps";
import { dayStamp } from "@/components/shared/flow-day-mark";
import { KEEP_PANEL } from "@/components/shared/lifetime-flows-tip";
import { formatTimestamp, shortDate, shortDateYear } from "@/lib/shared/format-event";
import { placeWords, type PlaceAfter } from "@/lib/shared/place-line";

/** The place in words (`placeWords`): the cursor's day on the Chart
 *  tab, the event at the reading line with its time on the others, a run's
 *  first and last date, and the steps at the right. It is the pane's
 *  first row, over its tabs; on a sheet it shares the handle's band, and states
 *  the event's number while the sheet is shut.
 *  The pane's foot states the rest. */
const EARLY_NOTE = {
  earlier: "earlier than the list",
  reading: "loading its events",
  failed: "its events did not load",
};

export function PlaceLine({
  drawnBy,
  word,
  day,
  start,
  last = null,
  after = null,
  steps,
}: {
  /** The strip's line, or the list's where the page draws no strip. */
  drawnBy: "strip" | "list";
  word: string;
  day: number | null;
  /** The first day drawn; null with no strip. */
  start: number | null;
  /** The day a closed position ended, which its cursor rests on. */
  last?: number | null;
  /** What the Chart tab states of the event itself (`placeWords`). */
  after?: PlaceAfter | null;
  steps: ReactNode;
}) {
  const pane = useEventPane();
  useLayoutEffect(() => {
    // The strip's stands over the list's, whichever is laid out first.
    if (drawnBy === "strip" || pane?.get().placeBy !== "strip") pane?.set({ placeBy: drawnBy });
    return () => {
      if (pane?.get().placeBy === drawnBy) pane.set({ placeBy: null });
    };
  }, [pane, drawnBy]);
  const at = useEventPaneState((s) => s.at);
  const side = useEventPaneState((s) => s.place === "side");
  const seat = useEventPaneState((s) => s.slots.place);
  const shut = useEventPaneState((s) => s.place === "sheet" && !s.open);
  const tab = useEventPaneState((s) => s.tab);
  const said = placeWords(at, tab, day, word, { start, last, after });
  const early = useEventPaneState((s) => s.before);
  const noMatch = useEventPaneState((s) => s.noMatch);
  const note = early
    ? EARLY_NOTE[early]
    : noMatch != null
      ? `showing ${shortDate(noMatch)} ${shortDateYear(noMatch)}`
      : said.note;
  const time = said.time != null ? formatTimestamp(said.time) : null;
  const now = useEventPaneState((s) => s.card === TODAY_CARD) && day == null && !early;
  const line = (
    <div
      className={`flex items-center justify-between gap-2 text-xs tabular-nums ${side ? "mt-1 h-8" : "mt-3.5 h-9"}`}
      {...KEEP_PANEL}
      data-strip-place=""
      data-anatomy="Z2.2"
      data-prov-exempt=""
    >
      {/* On a sheet what does not fit the one line is cut whole. */}
      <div
        className={`flex min-w-0 items-center gap-x-2 whitespace-nowrap lg:gap-x-3 ${side ? "" : "h-5 overflow-hidden"}`}
      >
        <span className="shrink-0 font-semibold text-foreground" data-flow-cursor-word="">
          {now ? `${said.word},` : said.word}
        </span>
        {now && <span className="text-rb-500">now</span>}
        {time && (
          <span className="min-w-[2.25rem] text-rb-500" data-strip-time="">
            {time}
          </span>
        )}
        {note && (early || noMatch != null || !shut) && (
          <span className="min-w-0 truncate text-rb-500" data-strip-note="" title={note}>
            {side && !early && noMatch != null && <span className="max-lg:hidden">no match that day, </span>}
            {note}
          </span>
        )}
        {shut && !early && noMatch == null && <PlaceCount />}
      </div>
      {steps}
    </div>
  );
  return seat && createPortal(line, seat);
}

interface ListEnd {
  /** The newest row's moment: a closed position, which has no row for today,
   *  ends there. */
  last: number | null;
  hides?: ListHides;
}

/** The line where no strip draws it. */
export function ListPlaceLine({ last, hides }: ListEnd) {
  const pane = useEventPane();
  const strip = useEventPaneState((s) => s.placeBy === "strip");
  return pane && !pane.still && !strip ? <ListLine pane={pane} last={last} hides={hides} /> : null;
}

function ListLine({ pane, last, hides }: { pane: EventPane } & ListEnd) {
  const readDay = () => pane.glide().day;
  const day = useSyncExternalStore(pane.onGlide, readDay, readDay);
  const today = useEventPaneState((s) => s.today);
  const newest = useEventPaneState((s) => s.newest);
  const stopped = useEventPaneState((s) => s.stopped);
  const unread = useEventPaneState((s) => s.before === "reading" || s.before === "failed");
  const oldest = useEventPaneState((s) => s.oldest || s.before !== false);
  const opening = useEventPaneState((s) => s.opening || s.before === "earlier");
  return (
    <PlaceLine
      drawnBy="list"
      word={day == null ? "Today" : `${shortDate(day * 86_400)} ${shortDateYear(day * 86_400)}`}
      day={day}
      start={null}
      steps={
        <span className="pointer-events-auto flex items-center" data-flow-controls="" data-anatomy="F5">
          <EventSteps
            back={{
              name: "Previous event",
              end: "the opening",
              more: !oldest,
              moreEnd: !opening,
              step: () => pane.step(-1),
              toEnd: () => pane.step("oldest"),
            }}
            on={{
              name: "Next event",
              end: nextEnd({ today, hides, day: last != null ? dayStamp(last) : null }),
              more: !newest && !unread && !stopped,
              moreEnd: !newest,
              step: () => pane.step(1),
              toEnd: () => pane.seek(null, "scroll"),
            }}
          />
        </span>
      }
    />
  );
}
