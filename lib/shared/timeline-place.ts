// A long history held in stretches: the rows the page has read by place, and
// the gaps between them. Every row carries the numbers of the events it stands
// for in the whole history, so a gap is a jump in those numbers and an answer
// replaces the rows whose numbers it covers.
//
// Read under a filter, the rows are the ones with a match, and their numbers are
// the matches' own: the third event that matches is number 3. A gap is then
// matches not held, and events the filter hides are no gap.

import type { FolderMatches, ServedFolder, ServedTimelineRow } from "@/lib/shared/timeline-folder";

/** `rank` is the numbers of a row's matches among all of them, under a filter. */
export type PlaceRow<E> = (
  | { kind: "event"; ordinal: number; event: E }
  | { kind: "folder"; folder: ServedFolder; matches?: FolderMatches<E> }
) & { rank?: Numbers };

export interface Numbers {
  lo: number;
  hi: number;
}

/** Where a read opens, and how many rows it takes each side. */
export type PlaceAsk = ({ at: number } | { event: string } | { ordinal: number }) & { older: number; newer: number };

export interface PlaceAnswer<E> {
  /** Changes when the history does. */
  tip: string | null;
  totalEvents: number;
  /** How many events the filter admits; absent where the read had none. */
  matching?: number;
  /** The UTC days those fall on, over the whole history. */
  days?: readonly number[];
  /** Ascending, one after the other. */
  rows: PlaceRow<E>[];
  /** The history's first moment; null where it has no event. */
  firstAt: number | null;
  lastAt: number | null;
}

/** Everything held, ascending. */
export type HeldRows<E> = PlaceAnswer<E>;

/** Events not held, by their numbers, and the moments either side of them. */
export interface PlaceGap {
  lo: number;
  hi: number;
  /** The numbers in the whole history of the events held either side of it. */
  older: number | null;
  newer: number | null;
  /** No earlier than this, and no later than `to`. */
  from: number | null;
  to: number | null;
  /** Rows the page adds to the list (`amongRows`) whose place is in here. */
  extras?: number;
}

type Timed = { id: string; timestamp: number; blockNumber: number };

export const firstOf = (r: PlaceRow<unknown>) => r.rank?.lo ?? (r.kind === "event" ? r.ordinal : r.folder.ordinalFirst);
export const lastOf = (r: PlaceRow<unknown>) => r.rank?.hi ?? (r.kind === "event" ? r.ordinal : r.folder.ordinalLast);
/** Events the list stands for: the matches under a filter. */
export const listTotal = (held: PlaceAnswer<unknown>) => held.matching ?? held.totalEvents;
const oldestEvent = (r: PlaceRow<unknown>) =>
  r.kind === "event" ? r.ordinal : (r.matches?.members?.[0]?.ordinal ?? r.folder.ordinalFirst);
const newestEvent = (r: PlaceRow<unknown>) =>
  r.kind === "event" ? r.ordinal : (r.matches?.members?.at(-1)?.ordinal ?? r.folder.ordinalLast);

/** The rows of a filtered read, each with its matches' numbers: `before` of
 *  them are older than the first. */
export function rankRows<E>(rows: readonly PlaceRow<E>[], before: number): PlaceRow<E>[] {
  let next = before + 1;
  return rows.map((r) => {
    const lo = next;
    next += r.kind === "event" ? 1 : (r.matches?.matched ?? r.folder.count);
    return { ...r, rank: { lo, hi: next - 1 } };
  });
}
const startOf = (r: PlaceRow<Timed>) => (r.kind === "event" ? r.event.timestamp : r.folder.firstAt);
const endOf = (r: PlaceRow<Timed>) => (r.kind === "event" ? r.event.timestamp : r.folder.lastAt);

const same = (a: PlaceRow<Timed>, b: PlaceRow<Timed>) =>
  a.kind === "event"
    ? b.kind === "event" && firstOf(a) === firstOf(b) && a.ordinal === b.ordinal && a.event.id === b.event.id
    : // The newest group can have grown since it was read.
      b.kind === "folder" && a.folder.ordinalFirst === b.folder.ordinalFirst && a.folder.firstAt === b.folder.firstAt;

/** The rows held once an answer lands. Where the history changed in between, a
 *  held row the answer repeats says whether the numbers up to it still stand:
 *  the older ones stay, and the newer ones are read again. With none repeated,
 *  or one that moved, the answer is all that is held. */
export function withAnswer<E extends Timed>(held: HeldRows<E>, got: PlaceAnswer<E>): HeldRows<E> {
  if (got.rows.length === 0) return got.tip === held.tip ? held : { ...got, rows: held.rows };
  const lo = firstOf(got.rows[0]);
  const hi = lastOf(got.rows[got.rows.length - 1]);
  const older = held.rows.filter((r) => lastOf(r) < lo);
  if (got.tip === held.tip)
    return { ...got, rows: [...older, ...got.rows, ...held.rows.filter((r) => firstOf(r) > hi)] };
  const repeated = held.rows.filter((r) => firstOf(r) <= hi && lastOf(r) >= lo);
  const stand = repeated.some((r) => got.rows.some((g) => same(r, g)));
  const moved = repeated.some((r) => got.rows.some((g) => firstOf(g) === firstOf(r) && !same(r, g)));
  return { ...got, rows: stand && !moved ? [...older, ...got.rows] : got.rows };
}

/** The gaps, newest first, as the list reads. */
export function gapsIn(held: HeldRows<Timed>): PlaceGap[] {
  const out: PlaceGap[] = [];
  let next = listTotal(held) + 1;
  let newer: number | null = null;
  let to = held.lastAt;
  for (let i = held.rows.length - 1; i >= 0; i--) {
    const r = held.rows[i];
    if (lastOf(r) < next - 1)
      out.push({ lo: lastOf(r) + 1, hi: next - 1, older: newestEvent(r), newer, from: endOf(r), to });
    next = firstOf(r);
    newer = oldestEvent(r);
    to = startOf(r);
  }
  if (next > 1) out.push({ lo: 1, hi: next - 1, older: null, newer, from: held.firstAt, to });
  return out;
}

const DAY = 86_400;

/** The events of the UTC days the rows hold whole: a day beside a gap may have
 *  more. A group's days are whole as far as its loose neighbours go. */
export function wholeDayEvents<E extends { timestamp: number }>(
  events: readonly E[],
  gaps: readonly Pick<PlaceGap, "from" | "to">[],
): E[] {
  const day = (t: number) => Math.floor(t / DAY);
  return events.filter(
    ({ timestamp }) =>
      !gaps.some((g) => day(timestamp) >= day(g.from ?? -Infinity) && day(timestamp) <= day(g.to ?? Infinity)),
  );
}

/** Whether an answer leaves the list as it was: no event more, and none fewer
 *  to read. */
export const addsNothing = <E extends Timed>(held: HeldRows<E>, got: PlaceAnswer<E>): boolean => {
  const next = withAnswer(held, got);
  return heldEvents(next) === heldEvents(held) && listTotal(next) === listTotal(held);
};
export const heldEvents = (held: HeldRows<unknown>) => held.rows.reduce((n, r) => n + lastOf(r) - firstOf(r) + 1, 0);

const idOf = (r: ServedTimelineRow<{ id: string }>) => (r.kind === "event" ? r.event.id : r.folder.responseId);

/** The rows held with the ones the page adds from another read (`merged`, in
 *  the list's order). An added row takes the number of the held row just older
 *  than it, a group's last, and 0 before the first event. One that stands
 *  between two rows with events missing between them is left out, and counted
 *  on that gap: its place among those events is not known. */
export function amongRows<E extends Timed>(
  held: HeldRows<E>,
  merged: readonly ServedTimelineRow<E>[],
): {
  rows: ServedTimelineRow<E>[];
  /** Each added row's number in the list, and in the whole history. */
  extras: Map<string, { at: number; number: number }>;
  gaps: PlaceGap[];
} {
  const byId = new Map(held.rows.map((r) => [idOf(r), r]));
  const rows: ServedTimelineRow<E>[] = [];
  const extras = new Map<string, { at: number; number: number }>();
  const left = new Map<number, number>();
  let below = { at: 0, number: 0 };
  let waiting: (ServedTimelineRow<E> & { kind: "event" })[] = [];
  const settle = (next: number) => {
    if (waiting.length > 0 && next !== below.at + 1) left.set(next - 1, waiting.length);
    else
      for (const r of waiting) {
        rows.push(r);
        extras.set(r.event.id, below);
      }
    waiting = [];
  };
  for (const r of merged) {
    const row = byId.get(idOf(r));
    if (!row) {
      if (r.kind === "event") waiting.push(r);
      continue;
    }
    settle(firstOf(row));
    rows.push(r);
    below = { at: lastOf(row), number: row.kind === "event" ? row.ordinal : row.folder.ordinalLast };
  }
  settle(listTotal(held) + 1);
  const gaps = gapsIn(held).map((g) => (left.has(g.hi) ? { ...g, extras: left.get(g.hi) } : g));
  return { rows, extras, gaps };
}

/** The newest rows that start above a block nothing older shares, and that
 *  block: the opening balance states what is below it. Null where the rows
 *  reach the first event, or no such block divides them. */
export function cutAbove(rows: readonly PlaceRow<Timed>[]): { cutoffBlock: number; from: number } | null {
  if (rows.length === 0 || firstOf(rows[0]) <= 1) return null;
  const start = (r: PlaceRow<Timed>) => (r.kind === "event" ? r.event.blockNumber : r.folder.firstBlock);
  const end = (r: PlaceRow<Timed>) => (r.kind === "event" ? r.event.blockNumber : r.folder.lastBlock);
  let top = end(rows[0]);
  for (let i = 1; i < rows.length; i++) {
    if (top < start(rows[i])) return { cutoffBlock: start(rows[i]), from: i };
    top = Math.max(top, end(rows[i]));
  }
  return null;
}

/** The gap that can hold the last event at or before a moment; null where the
 *  rows held have it. */
export function gapAt(gaps: readonly PlaceGap[], total: number, moment: number): PlaceGap | null {
  const g = gaps.find((x) => x.from == null || x.from <= moment);
  // The newest gap ends at the history's last event, any other at a row held.
  return g && (g.hi === total || g.to == null || g.to > moment) ? g : null;
}

/** Two pages of one group's members, oldest first, each with its number in the
 *  history. A member on both, which a history that grew can send twice, is
 *  drawn once, by the number it was last given. */
export function mergeMembers<E extends { id: string }>(
  held: { events: E[]; ordinals: number[] },
  page: { events: E[]; ordinals: number[] },
): { events: E[]; ordinals: number[] } {
  const byId = new Map<string, { event: E; ordinal: number }>();
  for (const { events, ordinals } of [held, page])
    events.forEach((event, i) => byId.set(event.id, { event, ordinal: ordinals[i] }));
  const all = [...byId.values()].sort((a, b) => a.ordinal - b.ordinal);
  return { events: all.map((m) => m.event), ordinals: all.map((m) => m.ordinal) };
}
