"use client";

// The first view's events panel (ui-jobs 1028, 1033): beside the map, the
// position's activity as a small timeline, as many rows as the map's height
// holds, and the round ↓ to the full timeline, shown on hover of the list
// and always on a touch screen. A family hands it its rows (`FirstViewLine
// Event`: each event's lines on the map, its label, spine and date).

import Link from "next/link";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown } from "lucide-react";
import { HOVER_ROW } from "@/lib/shared/ui-grammar";
import { formatDate, formatDateShortYear } from "@/lib/date";
import { SPINE_COLORS, SpineColumn, type SpineColumnProps } from "@/components/shared/spine-column";
import { SpineRowContext, type SpineRowSlot } from "@/components/shared/mobile-spine";

/** One of the position's events for the panel: its lines on the map (none
 *  where it is not mapped), and its label, spine and date as the timeline
 *  draws them. Newest first. */
export interface FirstViewLineEvent {
  id: string;
  lines: readonly string[];
  label: string;
  /** Its spine column, as the timeline's card draws it. */
  spine: SpineColumnProps;
  /** As the timeline's events carry it (`lib/date`'s formatters read it). */
  timestamp: number;
}

/** The panel's rows beside the map: as many of the first `max` as the map's
 *  height holds, measured as drawn, never fewer than `min`; stacked,
 *  `stacked`. */
export const FIRST_VIEW_ROWS = { min: 3, max: 12, stacked: 5 } as const;

/** The rows the panel takes from `all`: beside the map (`room` set) up to
 *  `max`, stacked `stacked`. */
export const firstViewRows = <T,>(all: readonly T[], room: number | null): T[] =>
  all.slice(0, room == null ? FIRST_VIEW_ROWS.stacked : FIRST_VIEW_ROWS.max);

export function FirstViewEvents({
  rows,
  room,
  listKey,
  empty,
  detail,
  from,
  children,
}: {
  rows: readonly FirstViewLineEvent[];
  /** The map's height beside the panel, null stacked. */
  room: number | null;
  /** A new key remounts the list (a new line chosen). */
  listKey: string;
  /** The words where there are no rows. */
  empty: string;
  /** The full timeline's address and name, for the ↓. */
  detail: { href: string; label: string };
  /** The events the rows were chosen from, when a line is chosen: where
   *  two rows are not next to each other in it, the line breaks between them. */
  from?: readonly FirstViewLineEvent[];
  /** After the list (a chosen line's sheet). */
  children?: ReactNode;
}) {
  return (
    // The full timeline's button comes on hover over the list, as the
    // heading tools do, and stays shown on a touch screen (Miles, 15 Dec
    // 2026); the dates end on the info bar's content edge.
    <div className={`relative flex h-full flex-col md:pr-4 ${HOVER_ROW}`} data-first-view-lines="">
      {rows.length === 0 ? (
        <p className="text-sm leading-6 text-rb-500" data-first-view-line-none="">
          {empty}
        </p>
      ) : (
        <MiniTimeline key={listKey} rows={rows} room={room} gaps={gapsIn(rows, from)} />
      )}
      {children}
      {/* The full timeline where the list holds any of it; stacked, centred
          under the list (Miles, 14 Dec 2026); beside the map, 8px under the
          list's foot, clear of the last row's date. */}
      {rows.length > 0 && (
        <Link
          href={detail.href}
          aria-label={detail.label}
          title={detail.label}
          data-hover-tool=""
          className="mt-4 flex size-12 shrink-0 items-center justify-center self-center rounded-full bg-black text-white ring-1 ring-rb-700 hover:bg-rb-900 focus-ring md:absolute md:-bottom-14 md:right-4 md:mt-0 md:before:absolute md:before:inset-x-0 md:before:-top-2 md:before:h-2 md:before:content-['']"
          data-first-view-detail=""
        >
          <ArrowDown className="size-6" strokeWidth={2.5} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

/** The panel's events as a small timeline (Miles, 14 Dec 2026): each row's
 *  nodes are the timeline card's spine column (`SpineColumn`, bare, at the
 *  timeline's one size), on a line down the rows, then the label and the date. Its
 *  sides are cut to the amounts they hold (`[data-first-view-mini-timeline]`,
 *  app/globals.css), so the label has the room. */
function MiniTimeline({
  rows,
  room,
  gaps,
}: {
  rows: readonly FirstViewLineEvent[];
  room: number | null;
  gaps: ReadonlySet<string>;
}) {
  // Beside the map, the rows are drawn once and measured before paint; the
  // ones past `room` are dropped. A new room or line remounts the list.
  const list = useRef<HTMLOListElement>(null);
  const [shown, setShown] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (room == null || !list.current) return;
    const items = [...list.current.querySelectorAll<HTMLElement>(":scope > li")];
    const n = items.filter((li) => li.offsetTop + li.offsetHeight <= room).length;
    setShown(Math.max(FIRST_VIEW_ROWS.min, n));
  }, [room]);
  // A break mark halfway between two rows with events hidden between them.
  const [breaks, setBreaks] = useState<number[]>([]);
  useLayoutEffect(() => {
    if (!list.current || gaps.size === 0) return setBreaks([]);
    const items = [...list.current.querySelectorAll<HTMLElement>(":scope > li")];
    const at: number[] = [];
    items.forEach((li, i) => {
      const prev = items[i - 1];
      if (prev && gaps.has(li.dataset.firstViewEventId ?? ""))
        at.push((prev.offsetTop + prev.offsetHeight + li.offsetTop) / 2);
    });
    setBreaks(at);
  }, [gaps, shown, room]);
  return (
    // The chips draw no filter press: the list filters nothing.
    <SpineRowContext.Provider value={MINI_ROW}>
      <ol
        ref={list}
        className="relative flex flex-col justify-between"
        style={room != null ? { height: room } : undefined}
        data-first-view-mini-timeline=""
        data-prov-exempt="the timeline rows' spine amounts"
      >
        <span
          className="absolute bottom-6 left-[calc(3rem+33.5px)] top-6 w-px"
          style={{ backgroundColor: SPINE_COLORS.default }}
          aria-hidden="true"
        />
        {breaks.map((y) => (
          <svg
            key={y}
            width="22"
            height="14"
            viewBox="0 0 22 14"
            className="absolute left-[calc(3rem+34px-11px)] -translate-y-1/2"
            style={{ top: y, color: SPINE_COLORS.default }}
            aria-hidden="true"
            data-first-view-gap=""
          >
            <rect x="0" y="2" width="22" height="10" fill="var(--spine-ground, var(--background))" />
            <path d="M1 6 L21 1 M1 13 L21 8" stroke="currentColor" strokeWidth="1" fill="none" />
          </svg>
        ))}
        {rows.slice(0, shown ?? rows.length).map((e) => (
          <li
            key={e.id}
            className={`flex items-center gap-3 ${room == null && gaps.has(e.id) ? "mt-5" : ""}`}
            data-first-view-line-event={e.lines.join(" ")}
            data-first-view-event-id={e.id}
          >
            <span className="shrink-0 py-2">
              {/* The receipts stay on the timeline's cards. */}
              <SpineColumn {...e.spine} rateProv={undefined} bare tip={null} isLast={false} />
            </span>
            {/* Beside the map below lg the panel has no room for the
                  label: the row keeps its amounts and date. A panel with
                  no map beside it keeps the label at every width. */}
            <span className="hidden min-w-0 flex-1 truncate text-sm text-rb-400 max-md:block lg:block [[data-alone]_&]:block">
              {e.label}
            </span>
            <span className="ml-auto shrink-0 text-xs tabular-nums text-rb-500" title={formatDate(e.timestamp)}>
              {formatDateShortYear(e.timestamp)}
            </span>
          </li>
        ))}
      </ol>
    </SpineRowContext.Provider>
  );
}

/** The rows with events hidden just above them: next to each other in the
 *  rows, not in `from`. */
function gapsIn(rows: readonly FirstViewLineEvent[], from: readonly FirstViewLineEvent[] | undefined): Set<string> {
  if (!from) return new Set();
  const at = new Map(from.map((e, i) => [e.id, i]));
  const out = new Set<string>();
  rows.forEach((e, i) => {
    const a = at.get(rows[i - 1]?.id ?? "");
    const b = at.get(e.id);
    if (a != null && b != null && b - a > 1) out.add(e.id);
  });
  return out;
}

const MINI_ROW: SpineRowSlot = { target: true, byOwner: true };
