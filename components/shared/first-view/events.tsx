"use client";

// The first view's events panel: beside the map, the
// position's activity as a small timeline, as many rows as the map's height
// holds, and a standing link to the full timeline at the panel's foot. A
// family hands it its rows (`FirstViewLineEvent`: each event's lines on the
// map, its label, spine and date).

import Link from "next/link";
import { useContext, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowDown } from "lucide-react";
import { formatDate, formatDateRange, formatDateShortYear, formatDayMonth, formatMonthSpan } from "@/lib/date";
import { settleRunRows } from "@/lib/shared/timeline-chunks";
import { GroupPill, groupMenuWords } from "@/components/shared/group-frame";
import {
  PILL_SPINE_X,
  PILL_TONE,
  SPINE_COLORS,
  SpineColumn,
  spineMarkOf,
  type SpineColumnProps,
  type SpinePill,
} from "@/components/shared/spine-column";
import { SpineRowContext, type SpineRowSlot } from "@/components/shared/mobile-spine";
import { SpineBreakMark } from "@/components/shared/spine-break";
import { FirstViewDiscContext, FirstViewHueContext } from "@/components/shared/first-view/hue";
import { ProtocolGlyph } from "@/components/icons/protocol-glyphs";
import { RAIL_STRAND } from "@/lib/shared/rail-map/layout";

/** One of the position's events for the panel: its lines on the map (none
 *  where it is not mapped), and its label, spine and date as the timeline
 *  draws them. Newest first. */
export interface FirstViewLineEvent {
  id: string;
  lines: readonly string[];
  label: string;
  /** Its spine column, as the timeline's card draws it. */
  spine: SpineColumnProps;
  /** Its word as the timeline's row states it (the head's `chainTruthPill`):
   *  the tone. Without it the label stands in the owner's tone, a warning's
   *  in its own. */
  pill?: SpinePill;
  /** As the timeline's events carry it (`lib/date`'s formatters read it). */
  timestamp: number;
  /** Its transaction: the group rule counts transactions. */
  tx?: string;
  /** Set on a group's row: how many events it holds, the oldest one's
   *  moment, and the members and their ids, newest first. */
  group?: { count: number; since: number; ids: readonly string[]; members: readonly FirstViewLineEvent[] };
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
 *  height holds above the foot, measured as drawn, never fewer than `min`;
 *  stacked, `stacked`. */
export const FIRST_VIEW_ROWS = { min: 1, max: 12, stacked: 5 } as const;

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
      group: {
        count: members.length,
        since: members[members.length - 1].timestamp,
        ids: members.map((m) => m.id),
        members,
      },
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
  whole,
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
  /** Every event the list could hold, newest first: where its oldest (or,
   *  with a line chosen, the oldest of `from`) is not in the rows drawn, the
   *  spine breaks above the disc. */
  whole?: readonly FirstViewLineEvent[];
  /** After the list (a chosen line's sheet). */
  children?: ReactNode;
}) {
  const hue = useContext(FirstViewHueContext);
  // How many rows the list drew (it drops the ones past `room`).
  const [drawn, setDrawn] = useState<number | null>(null);
  const lit = rows.length > 0;
  const lastDrawn = rows[(drawn ?? rows.length) - 1];
  // The oldest event the rows leave out above the disc: of every event when a
  // line is chosen, so a line's last row older events follow is broken
  // below it as a filtered gap is between two rows (spine-break.tsx).
  const pool = from ?? whole;
  const oldest = pool?.[pool.length - 1];
  const earlier =
    lastDrawn != null &&
    ((drawn ?? rows.length) < rows.length ||
      (oldest != null &&
        (lastDrawn.group ? lastDrawn.group.ids[lastDrawn.group.ids.length - 1] : lastDrawn.id) !== oldest.id));
  const brand = lit && hue != null;
  return (
    // The disc and the link stand at the panel's foot whatever the list
    // holds (Miles, 21 Dec 2026); the spine runs down to the disc, broken
    // where events older than the rows are left out. Beside the map the
    // panel is the map's height on every line, so the foot stands in one
    // place (taller only where one row and the foot need more); a chosen
    // line's sheet follows it.
    <div
      className="relative flex h-full flex-col split:pr-4"
      style={
        {
          ...(brand ? { "--brand-hue": hue } : {}),
          // One ink for the spine, its cap and the disc: the protocol's hue
          // on a line with events, a muted neutral on one with none; the
          // spine as wide as a line on the map.
          "--mini-ink": lit ? `var(--spine-band, ${SPINE_COLORS.default})` : MUTED_INK,
          "--mini-spine-w": `${RAIL_STRAND.w}px`,
        } as CSSProperties
      }
      {...(brand ? { "data-spine-brand": "" } : {})}
      data-anatomy="O13.24"
      data-first-view-lines=""
    >
      <div
        className={`flex flex-col ${room == null ? "flex-1" : "shrink-0"}`}
        style={room == null ? undefined : { minHeight: room }}
        data-first-view-box=""
      >
        {lit ? (
          <>
            <MiniTimeline key={listKey} rows={rows} room={room} gaps={gapsIn(rows, from)} onDrawn={setDrawn} />
            <div
              className="relative min-h-(--mini-run) flex-1"
              data-anatomy="O13.24.1"
              data-first-view-run={earlier ? "broken" : ""}
            >
              <span
                className="first-view-spine absolute inset-y-0"
                style={{ backgroundColor: "var(--mini-ink)" }}
                aria-hidden="true"
              />
              {earlier && (
                <SpineBreakMark
                  className="first-view-spine-x absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
                  data-first-view-earlier=""
                />
              )}
            </div>
          </>
        ) : (
          <EmptyTimeline words={empty} />
        )}
        <FirstViewFoot lit={lit} detail={detail} />
      </div>
      {children}
    </div>
  );
}

/** The list's foot: the spine runs on to the protocol's disc,
 *  in the protocol's hue where the line has events and neutral where it has
 *  none, and the full timeline's link stands at the right on the same row. */
function FirstViewFoot({ lit, detail }: { lit: boolean; detail: { href: string; label: string } }) {
  const disc = useContext(FirstViewDiscContext);
  return (
    <div
      className="first-view-foot relative flex min-h-(--mini-foot) shrink-0 items-center"
      data-anatomy="O13.24.2"
      data-first-view-foot-row={lit ? "lit" : "empty"}
    >
      <span
        className="first-view-spine absolute top-0 h-1/2"
        style={{ backgroundColor: "var(--mini-ink)" }}
        aria-hidden="true"
      />
      {disc && (
        <span
          className="spine-disc first-view-spine-x first-view-disc absolute top-1/2 z-10 -translate-x-1/2 -translate-y-1/2"
          aria-hidden="true"
          data-first-view-disc={lit ? "lit" : "muted"}
        >
          <ProtocolGlyph id={disc} className="first-view-disc-glyph" />
        </span>
      )}
      <Link
        href={detail.href}
        title={detail.label}
        className="ml-auto inline-flex min-w-0 items-center gap-1 text-right text-row text-rb-500 hover:text-foreground focus-ring"
        data-first-view-detail=""
      >
        <span className="truncate">{detail.label}</span>
        <ArrowDown className="size-3.5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
      </Link>
    </div>
  );
}

/** The panel's events as a small timeline, the main timeline's design at
 *  its size: each row's flows on the timeline card's spine
 *  column (`SpineColumn`, bare, with the row's word as its pill: junctions,
 *  curved spurs, casings and marks), on one line down the rows in the
 *  protocol's hue, then the word and the date, a hairline between rows. The
 *  flanks' widths are the list's own (`[data-first-view-lines]`,
 *  app/globals.css), so the word has the room. */
function MiniTimeline({
  rows,
  room,
  gaps,
  onDrawn,
}: {
  rows: readonly FirstViewLineEvent[];
  room: number | null;
  gaps: ReadonlySet<string>;
  /** How many rows it drew, once measured. */
  onDrawn: (n: number) => void;
}) {
  // The rows stand at their own height from the top, unstretched (Miles,
  // 17 Dec 2026). Beside the map, they are drawn once and measured before
  // paint; the ones that would reach into the run and the foot below the
  // list are dropped, at least one kept. A new room or line remounts the list.
  const list = useRef<HTMLOListElement>(null);
  const [shown, setShown] = useState<number | null>(null);
  useLayoutEffect(() => {
    const ol = list.current;
    if (room == null || !ol) return;
    const box = ol.parentElement;
    const run = box?.querySelector<HTMLElement>("[data-first-view-run]");
    const foot = box?.querySelector<HTMLElement>("[data-first-view-foot-row]");
    const below = (run ? parseFloat(getComputedStyle(run).minHeight) || 0 : 0) + (foot?.offsetHeight ?? 0);
    const items = [...ol.querySelectorAll<HTMLElement>(":scope > li[data-first-view-row]")];
    const n = items.filter((li) => li.offsetTop + li.offsetHeight <= room - below).length;
    setShown(Math.max(FIRST_VIEW_ROWS.min, n));
  }, [room]);
  useLayoutEffect(() => onDrawn(Math.min(shown ?? rows.length, rows.length)), [shown, rows.length, onDrawn]);
  // The open groups, each with how many of its members it draws. A group
  // opens in place: its row and pill stay where they are and its members draw
  // under it, so the panel grows below (decision 0039, rule 7).
  const [open, setOpen] = useState<ReadonlyMap<string, number>>(() => new Map());
  const toggle = (id: string) =>
    setOpen((m) => {
      const next = new Map(m);
      if (next.has(id)) next.delete(id);
      else next.set(id, MINI_MEMBER_BATCH);
      return next;
    });
  const more = (id: string) => setOpen((m) => new Map(m).set(id, (m.get(id) ?? 0) + MINI_MEMBER_BATCH));
  // The line from the first row's line to the last row's node, and a break
  // mark halfway between two rows with events hidden between them; both on
  // the spine's x.
  const [line, setLine] = useState<{ top: number; bottom: number } | null>(null);
  const [breaks, setBreaks] = useState<number[]>([]);
  useLayoutEffect(() => {
    if (!list.current) return;
    const items = [...list.current.querySelectorAll<HTMLElement>(":scope > li")];
    const first = items[0];
    const last = items[items.length - 1];
    if (first && last) {
      // On to the list's foot, where the foot row carries it to the disc.
      setLine({ top: first.offsetTop + ROW_LINE, bottom: 0 });
    }
    const at: number[] = [];
    items.forEach((li, i) => {
      const prev = items[i - 1];
      if (prev && gaps.has(li.dataset.firstViewEventId ?? ""))
        at.push((prev.offsetTop + prev.offsetHeight + li.offsetTop) / 2);
    });
    setBreaks(at);
  }, [gaps, shown, room, open]);
  const pillFor = (row: FirstViewLineEvent, isOpen: boolean) => {
    const count = row.group?.count ?? 0;
    const words = groupMenuWords(count, null);
    return (
      <GroupPill
        open={isOpen}
        count={count}
        range={null}
        name={isOpen ? words.hide.title : words.show.title}
        onPress={() => toggle(row.id)}
      />
    );
  };
  return (
    // The chips draw no filter press: the list filters nothing.
    <SpineRowContext.Provider value={MINI_ROW}>
      <ol
        ref={list}
        className="relative flex flex-col gap-(--mini-gap)"
        data-first-view-mini-timeline=""
        data-prov-exempt="the timeline rows' spine amounts"
      >
        {line && (
          <span
            className="first-view-spine absolute"
            style={{
              top: line.top,
              bottom: line.bottom,
              backgroundColor: "var(--mini-ink)",
            }}
            aria-hidden="true"
          />
        )}
        {breaks.map((y) => (
          <SpineBreakMark
            key={y}
            className="first-view-spine-x absolute -translate-x-1/2 -translate-y-1/2"
            style={{ top: y }}
            data-first-view-gap=""
          />
        ))}
        {miniItems(rows.slice(0, shown ?? rows.length), open).map((item) => {
          if (item.kind === "more")
            return (
              <li key={`more:${item.of}`} className="relative flex" data-first-view-more="">
                <span className="first-view-flanks shrink-0" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => more(item.of)}
                  className="text-row text-rb-500 hover:text-foreground focus-ring"
                >
                  {`Show the next ${item.next.toLocaleString("en-US")} grouped ${item.next === 1 ? "event" : "events"}`}
                </button>
              </li>
            );
          if (item.kind === "foot")
            return (
              <li key={`foot:${item.of}`} className="relative h-(--mini-pill-row)" data-first-view-group-foot="">
                <span className="first-view-group-pill" data-first-view-group-pill="foot">
                  {pillFor(item.group, true)}
                </span>
              </li>
            );
          const e = item.e;
          const pill = pillOf(e);
          const member = item.kind === "member";
          return (
            <li
              key={e.id}
              className={`relative flex items-start gap-(--mini-gap) ${!member && gaps.has(e.id) ? "mt-(--mini-break)" : ""} ${
                e.group ? "pb-(--mini-pill-row)" : ""
              }`}
              {...(!member && gaps.has(e.id) ? { "data-first-view-gap": "" } : {})}
              {...(member ? { "data-first-view-member": item.of } : { "data-first-view-row": "" })}
              data-first-view-line-event={e.lines.join(" ")}
              data-first-view-event-id={e.id}
            >
              <span className="shrink-0">
                {/* The receipts stay on the timeline's cards. */}
                <SpineColumn {...e.spine} pill={pill} rateProv={undefined} bare tip={null} isLast={false} />
              </span>
              <span
                // A word longer than its room wraps under itself, clear of
                // the date ("Adjusted rate" at a phone's width).
                className={`flex min-h-7 min-w-0 flex-1 flex-wrap items-center gap-x-1.5 text-row leading-tight ${PILL_TONE[pill.tone]}`}
                data-first-view-word=""
              >
                <span className="min-w-0">{pill.words}</span>
              </span>
              <span
                className="ml-auto flex h-7 shrink-0 items-center text-row tabular-nums text-rb-500"
                title={e.group ? formatDateRange(e.group.since, e.timestamp) : formatDate(e.timestamp)}
              >
                {e.group ? (
                  <>
                    {/* Months only at a phone's width, where the days
                        would run into the row's word. */}
                    <span className="max-sm:hidden">{shortRange(e.group.since, e.timestamp)}</span>
                    <span className="sm:hidden">{formatMonthSpan(e.group.since, e.timestamp)}</span>
                  </>
                ) : (
                  formatDateShortYear(e.timestamp)
                )}
              </span>
              {/* A group's pill on the line under its node, as the timeline
                  draws it (group-frame.tsx): it opens the group here, and
                  stands in the same seat open or closed. */}
              {e.group && (
                <span className="first-view-group-pill" data-first-view-group-pill="">
                  {pillFor(e, open.has(e.id))}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </SpineRowContext.Provider>
  );
}

/** A line with no rows: the spine from its cap down to the disc, and the
 *  words in its middle where a row's word stands. */
function EmptyTimeline({ words }: { words: string }) {
  return (
    <div
      className="relative flex min-h-(--mini-empty) flex-1 items-center gap-(--mini-gap)"
      data-anatomy="O13.24.3"
      data-first-view-empty=""
    >
      <span
        className="first-view-spine absolute bottom-0 top-(--mini-cap)"
        style={{ backgroundColor: "var(--mini-ink)" }}
        aria-hidden="true"
        data-first-view-stub=""
      />
      <span
        className="first-view-spine-x first-view-cap absolute top-0 -translate-x-1/2 rounded-full"
        style={{ backgroundColor: "var(--mini-ink)" }}
        aria-hidden="true"
      />
      <span className="first-view-flanks shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-row text-rb-500" data-first-view-line-none="">
        {words}
      </p>
    </div>
  );
}

/** A line with no events: the neutral spine ink, muted toward the page. */
const MUTED_INK = `color-mix(in oklch, ${SPINE_COLORS.default} 40%, var(--background))`;

/** The members an open group on the panel draws at first, and adds on its
 *  button. */
export const MINI_MEMBER_BATCH = 10;

/** An item of the panel's list: a row; under an open group's row, a member,
 *  the next batch's button while members remain undrawn, and the pill at the
 *  members' foot. */
export type MiniItem =
  | { kind: "row"; e: FirstViewLineEvent }
  | { kind: "member"; e: FirstViewLineEvent; of: string }
  | { kind: "more"; of: string; next: number }
  | { kind: "foot"; of: string; group: FirstViewLineEvent };

/** The list's items from its rows and the open groups (row id → members
 *  drawn). */
export function miniItems(rows: readonly FirstViewLineEvent[], open: ReadonlyMap<string, number>): MiniItem[] {
  const out: MiniItem[] = [];
  for (const e of rows) {
    out.push({ kind: "row", e });
    const drawn = e.group ? open.get(e.id) : undefined;
    if (!e.group || drawn == null) continue;
    const members = e.group.members;
    for (const m of members.slice(0, drawn)) out.push({ kind: "member", e: m, of: e.id });
    const left = members.length - drawn;
    if (left > 0) out.push({ kind: "more", of: e.id, next: Math.min(MINI_MEMBER_BATCH, left) });
    out.push({ kind: "foot", of: e.id, group: e });
  }
  return out;
}

/** A row's line from its top: the middle of the pill grid's first row. */
const ROW_LINE = PILL_SPINE_X;

/** The row's word: the family's pill, else its label in the owner's tone (a
 *  warning's in its own), its setting mark from the spine. */
function pillOf(e: FirstViewLineEvent): SpinePill {
  const mark = spineMarkOf(e.spine);
  if (e.pill) return { ...e.pill, ...(mark ? { mark } : {}) };
  const tone = e.spine.icon === "warning" ? (e.spine.warningTone === "critical" ? "critical" : "caution") : "owner";
  return { words: e.label, tone, ...(mark ? { mark } : {}) };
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
