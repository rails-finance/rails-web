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
import { formatDate, formatDateRange, formatDateShortYear, formatDayMonth } from "@/lib/date";
import { settleRunRows } from "@/lib/shared/timeline-chunks";
import { CountChip } from "@/components/shared/count-chip";
import { SPINE_COLORS, SpineColumn, type SpineColumnProps } from "@/components/shared/spine-column";
import { SpineRowContext, type SpineRowSlot } from "@/components/shared/mobile-spine";
import { SpineBreakMark } from "@/components/shared/spine-break";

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
  /** Its transaction: the group rule counts transactions. */
  tx?: string;
  /** Set on a group's row: how many events it holds, the oldest one's
   *  moment, and the members' ids, newest first. */
  group?: { count: number; since: number; ids: readonly string[] };
}

/** A run of like events the panel draws as one row, as the timeline groups
 *  them (`TimelineRunSpec`, the group rule of rails-ops decision 0039): the
 *  events it takes, what counts as one act toward the floor, and the row's
 *  label and spine from its members, newest first. */
export interface FirstViewRun {
  match: (e: FirstViewLineEvent) => boolean;
  actKeyOf?: (e: FirstViewLineEvent) => string;
  row: (members: readonly FirstViewLineEvent[]) => Pick<FirstViewLineEvent, "label" | "spine">;
}

/** The panel's rows beside the map: as many of the first `max` as the map's
 *  height holds, measured as drawn, never fewer than `min`; stacked,
 *  `stacked`. */
export const FIRST_VIEW_ROWS = { min: 3, max: 12, stacked: 5 } as const;

/** The rows the panel takes from `all`: its runs grouped as the timeline
 *  groups them (Miles, 17 Dec 2026), then beside the map (`room` set) up to
 *  `max`, stacked `stacked`. */
export function firstViewRows(
  all: readonly FirstViewLineEvent[],
  room: number | null,
  runs: readonly FirstViewRun[] = [],
): FirstViewLineEvent[] {
  const rows = runs.length === 0 ? [...all] : groupRuns(all, runs);
  return rows.slice(0, room == null ? FIRST_VIEW_ROWS.stacked : FIRST_VIEW_ROWS.max);
}

function groupRuns(all: readonly FirstViewLineEvent[], runs: readonly FirstViewRun[]): FirstViewLineEvent[] {
  type Item = { txHash: string; timestamp: number; e: FirstViewLineEvent };
  const specs = runs.map((run) => ({
    run,
    match: (w: Item) => run.match(w.e),
    actKeyOf: run.actKeyOf ? (w: Item) => run.actKeyOf!(w.e) : undefined,
  }));
  const items: Item[] = all.map((e) => ({ txHash: e.tx ?? e.id, timestamp: e.timestamp, e }));
  return settleRunRows(items, specs, () => true).map((r) => {
    if (r.kind === "event") return r.event.e;
    const members = r.events.map((w) => w.e);
    const newest = members[0];
    return {
      ...r.spec.run.row(members),
      id: `run:${newest.id}`,
      lines: [...new Set(members.flatMap((m) => m.lines))],
      timestamp: newest.timestamp,
      group: { count: members.length, since: members[members.length - 1].timestamp, ids: members.map((m) => m.id) },
    };
  });
}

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
  // The rows stand at their own height from the top, unstretched (Miles,
  // 17 Dec 2026). Beside the map, they are drawn once and measured before
  // paint; the ones past `room` are dropped. A new room or line remounts the list.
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
        className="relative flex flex-col gap-3"
        data-first-view-mini-timeline=""
        data-prov-exempt="the timeline rows' spine amounts"
      >
        <span
          className="absolute bottom-6 left-[calc(3rem+33.5px)] top-6 w-px"
          style={{ backgroundColor: SPINE_COLORS.default }}
          aria-hidden="true"
        />
        {breaks.map((y) => (
          <SpineBreakMark
            key={y}
            className="absolute left-[calc(3rem+34px)] -translate-x-1/2 -translate-y-1/2"
            style={{ top: y }}
            data-first-view-gap=""
          />
        ))}
        {rows.slice(0, shown ?? rows.length).map((e) => (
          <li
            key={e.id}
            className={`flex items-center gap-3 ${gaps.has(e.id) ? "mt-4" : ""}`}
            data-first-view-line-event={e.lines.join(" ")}
            data-first-view-event-id={e.id}
          >
            <span className="shrink-0 py-1">
              {/* The receipts stay on the timeline's cards. */}
              <SpineColumn {...e.spine} rateProv={undefined} bare tip={null} isLast={false} />
            </span>
            {/* Beside the map below lg the panel has no room for the
                  label: the row keeps its amounts and date. A panel with
                  no map beside it keeps the label at every width. */}
            <span className="hidden min-w-0 flex-1 truncate text-sm text-rb-400 max-md:block lg:block [[data-alone]_&]:block">
              {e.label}
              {e.group && <CountChip count={e.group.count} />}
            </span>
            <span
              className="ml-auto shrink-0 text-xs tabular-nums text-rb-500"
              title={e.group ? formatDateRange(e.group.since, e.timestamp) : formatDate(e.timestamp)}
            >
              {e.group ? shortRange(e.group.since, e.timestamp) : formatDateShortYear(e.timestamp)}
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
  // A group's row spans its members: newest at its top, oldest at its foot.
  const top = (e: FirstViewLineEvent) => at.get(e.group ? e.group.ids[0] : e.id);
  const foot = (e: FirstViewLineEvent) => at.get(e.group ? e.group.ids[e.group.ids.length - 1] : e.id);
  const out = new Set<string>();
  rows.forEach((e, i) => {
    const a = i > 0 ? foot(rows[i - 1]) : undefined;
    const b = top(e);
    if (a != null && b != null && b - a > 1) out.add(e.id);
  });
  return out;
}

/** A group's days in the date column: "29 Oct – 5 Dec '26", the year on
 *  both ends where they differ. */
function shortRange(since: number, until: number): string {
  const sameYear = new Date(since * 1000).getUTCFullYear() === new Date(until * 1000).getUTCFullYear();
  return `${sameYear ? formatDayMonth(since) : formatDateShortYear(since)} – ${formatDateShortYear(until)}`;
}

const MINI_ROW: SpineRowSlot = { target: true, byOwner: true };
