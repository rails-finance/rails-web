"use client";

// A long position's list, read by place (lib/shared/timeline-place.ts): it
// opens on the newest rows, and a press on an older date, a link to an event
// or a scroll towards a gap reads the rows there. What the page states of the
// whole history stays on the rows it opened with and their opening balance
// (`record`); the list alone grows.
//
// A filter is read over the whole history too (`narrow`): its matches are a list
// of their own, and the unfiltered rows wait under it for the filter to clear.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  fetchPlaceCounts,
  fetchTimelinePlace,
  HistoryTooLong,
  placeAnswerOf,
  type PlaceCount,
  type PlaceFilter,
  type TimelinePlaceResult,
} from "@/lib/api/fetch-timeline-place";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { GroupedTimelineFields, ServedTimelineRow } from "@/lib/shared/timeline-folder";
import { useOnLeave } from "@/hooks/useOnLeave";
import type { ReadWait } from "@/lib/shared/read-wait";
import { inStep, owes, SLOW_MS, stillOut, waitedRead, type ReadTerms, type WaitedRead } from "@/lib/shared/waited-read";
import { actionHidden } from "@/lib/shared/event-filter-helpers";
import {
  amongRows,
  cutAbove,
  firstOf,
  gapAt,
  gapsIn,
  addsNothing,
  heldEvents,
  lastOf,
  listTotal,
  withAnswer,
  type HeldRows,
  type Numbers,
  type PlaceAnswer,
  type PlaceAsk,
  type PlaceGap,
  type PlaceRow,
} from "@/lib/shared/timeline-place";

/** Rows one read takes on a side. */
const ROWS = 60;
/** Rows read for the one before an event. */
const BEFORE_ROWS = 5;
const DAY = 86_400;

export type GapStatus = "idle" | "reading" | "failed";

/** What the timeline draws and asks of a list read by place. */
export interface PlacedTimeline {
  /** Changes when the history does: a group's id holds while it stands. */
  tip: string | null;
  /** Events in the whole history. */
  life: number;
  /** The history's first and newest moments, which a filter can hide. */
  firstAt: number | null;
  lastAt: number | null;
  /** The unfiltered rows have a gap, so a filter in the browser would miss
   *  events. */
  gapped: boolean;
  /** Events the list stands for (the matches, under a filter), and those in the
   *  rows held. */
  total: number;
  held: number;
  /** The filter the rows were read under; null for the unfiltered rows. */
  filterKey: string | null;
  filter: PlaceFilter | null;
  /** The UTC days of every event the list stands for under a filter, the page's
   *  added rows among them; null where the backend states none. */
  days: ReadonlySet<number> | null;
  /** The filter whose read failed. */
  failedKey: string | null;
  /** Why the filter last asked for has no answer yet, or got none. */
  filterWait: ReadWait | null;
  /** The backend knows no filter, or refuses the history: the browser narrows
   *  the rows held. */
  unfiltered: boolean;
  /** The history has grown past what the backend reads by place: no gap can be
   *  read, and the list stays as it is. */
  tooLong: boolean;
  /** Reads the list a filter leaves, round the moments the page stands at;
   *  null puts the unfiltered rows back, with the ones round them read first.
   *  `again` reads a filter that stands. False where a newer filter stopped it. */
  narrow: (filter: PlaceFilter | null, near: readonly number[], again?: boolean) => Promise<boolean>;
  /** Another filter is to be read soon: a read not yet answered is stopped. */
  awaitFilter: (filter: PlaceFilter | null) => void;
  /** Asks again for the filter last asked for: the reader's press. */
  retryFilter: () => void;
  /** The whole history's events by type and assets; null where the backend has
   *  none. */
  counts: (dates: [number, number] | null) => Promise<PlaceCount[] | null>;
  /** Under a filter, each row's numbers among the matches, by its event's id or
   *  its group's. */
  ranks: ReadonlyMap<string, Numbers> | null;
  /** Each loose event's number in the whole history, those a filter hides
   *  among them. */
  numbers: ReadonlyMap<string, number>;
  /** The rows the page adds to the list, which none of its counts has, and one
   *  of them in words. */
  extras: ReadonlySet<string>;
  extraWord: string;
  /** Newest first. */
  gaps: readonly PlaceGap[];
  statusOf: (gap: PlaceGap) => GapStatus;
  /** Why a gap's rows are not here, where its status is "failed". */
  waitOf: (gap: PlaceGap) => ReadWait | undefined;
  subscribe: (heard: () => void) => () => void;
  /** Reads on into a gap from the row at one end of it. This and the next end
   *  false after as long as a step waits; the read goes on, and its rows land. */
  readOn: (gap: PlaceGap, from: "newer" | "older") => Promise<boolean>;
  /** Reads the rows round a UTC day's last event, which `gap` can hold. */
  readDay: (gap: PlaceGap, day: number) => Promise<boolean>;
  /** Asks again for what a gap did not answer: the reader's press. */
  retry: (gap: PlaceGap) => Promise<boolean>;
  /** Reads the unfiltered rows round an event: the event, "group" where it is
   *  in one, null where the history has none such, or "failed". An added row
   *  whose own read failed is asked for again first. */
  readEvent: (id: string) => Promise<BaseActivityEvent | "group" | "failed" | null>;
  /** Why that read has no answer yet, or got none, and the reader's press
   *  while it is out. */
  waitOfEvent: (id: string) => ReadWait | undefined;
  pressEvent: (id: string) => void;
  /** Reads the few rows before one the page holds, by its number in the whole
   *  history: one read for all who ask, stopped when the last has left. */
  readBefore: (number: number) => BeforeRead;
  /** The event is one the page adds, which the backend does not know. */
  adds: (id: string) => boolean;
  /** Run just before the rows change, so the page can keep its place. */
  beforeRows: { current: (() => void) | null };
}

/** The read of the few rows before one. */
export interface BeforeRead {
  done: Promise<boolean>;
  leave: () => void;
  /** Why it has no answer yet, or got none; `hear` runs as that changes. */
  wait: () => ReadWait | undefined;
  hear: (heard: () => void) => () => void;
  /** The reader's press while it is out. */
  press: () => void;
}

export const filterKeyOf = (f: PlaceFilter | null): string | null => (f ? JSON.stringify(f) : null);

/** What a gap's read is at. */
interface GapRead {
  status: GapStatus;
  ask: PlaceAsk;
  done: Promise<boolean>;
  name: string;
  /** The filter of the list it is for, and what stops it. */
  key: string | null;
  stop: AbortController;
  /** The cards that wait for it too, whatever list is shown. */
  others: number;
  one?: WaitedRead<PlaceAnswer<BaseActivityEvent> | null>;
  wait?: ReadWait;
}
interface Before {
  stop: AbortController;
  waiting: number;
  done: Promise<boolean>;
  one?: Pick<WaitedRead<unknown>, "press">;
  wait?: ReadWait;
  heard: Set<() => void>;
}

const keyOf = (g: PlaceGap) => `${g.lo}-${g.hi}`;
const served = (r: PlaceRow<BaseActivityEvent>): ServedTimelineRow<BaseActivityEvent> =>
  r.kind === "event"
    ? { kind: "event", event: r.event }
    : { kind: "folder", folder: r.folder, ...(r.matches ? { matches: r.matches } : {}) };
const looseOf = (rows: readonly PlaceRow<BaseActivityEvent>[]) =>
  rows.flatMap((r) => (r.kind === "event" ? [r.event] : []));

/** The rows a page opened on as its grouped answer: those above the block its
 *  opening balance ends at, or `all` of them. */
export function groupedOf(
  seed: TimelinePlaceResult,
  all = false,
): GroupedTimelineFields & {
  events: BaseActivityEvent[];
  cutoffBlock: number | null;
} {
  const answer = placeAnswerOf(seed);
  const cut = all ? null : cutAbove(answer.rows);
  const rows = cut ? answer.rows.slice(cut.from) : answer.rows;
  return {
    grouped: true,
    events: looseOf(rows),
    rowPlan: rows.map((r) => (r.kind === "event" ? { kind: "event" } : r)),
    eventsServed: heldEvents({ ...answer, rows }),
    boundBy: null,
    cutoffBlock: cut?.cutoffBlock ?? null,
  };
}

/** Rows the page adds to the list from another read (an account's e-mode
 *  changes): all of them, where each stands among the rows, and one in words. */
export interface ExtraRows {
  events: BaseActivityEvent[];
  among: (
    rows: ServedTimelineRow<BaseActivityEvent>[],
    add: BaseActivityEvent[],
  ) => ServedTimelineRow<BaseActivityEvent>[];
  word: string;
  /** Whether an id is one of these rows', known before they are read. */
  owns: (id: string) => boolean;
  /** Where their read stands. */
  read: "reading" | "failed" | "done";
  /** Makes a failed read again. */
  retry: () => void;
}

/** How long a run of filter choices may pause before the list is read again. */
const FILTER_READ_WAIT_MS = 700;

/** Has the timeline `read` its list as the filter changes, or on a new `tries`.
 *  The filters act at once, but each choice is a read here: with their panel
 *  open it waits for a run of them to end, or for the panel to close. The rows
 *  and the place `read` takes are the ones then. */
export function useFilterRead(
  placed: Pick<PlacedTimeline, "awaitFilter"> | null | undefined,
  filter: PlaceFilter | null,
  open: boolean,
  read: () => void,
  tries = 0,
) {
  const latest = useRef(read);
  useLayoutEffect(() => {
    latest.current = read;
  });
  const wait = placed?.awaitFilter;
  const key = filterKeyOf(filter);
  useEffect(() => {
    if (!wait) return;
    if (!key || !open) return latest.current();
    wait(JSON.parse(key) as PlaceFilter);
    const t = window.setTimeout(() => latest.current(), FILTER_READ_WAIT_MS);
    return () => window.clearTimeout(t);
  }, [wait, key, open, tries]);
}

/** An event a link lands on: when it was, known once its own rows are read, and
 *  whether the list the filters leave has been read round it. */
export interface PlacedLanding {
  id: string;
  read: boolean;
  at: number | null;
}

/** Reads that list, true where the landing has a read to make. One a newer filter
 *  stopped leaves the landing unread, so the newer one goes round the event too. */
export function readRoundLanding(
  narrow: PlacedTimeline["narrow"],
  filter: PlaceFilter | null,
  landing: PlacedLanding | null,
  landed: () => void,
): boolean {
  if (landing?.at == null || landing.read) return false;
  void narrow(filter, [landing.at], true).then((answered) => {
    if (!answered) return;
    landing.read = true;
    landed();
  });
  return true;
}

/** Answers in place of the path, for a made-up history. Memoized. */
export interface PlaceReader {
  place: typeof fetchTimelinePlace;
  counts: typeof fetchPlaceCounts;
}
const SERVED: PlaceReader = { place: fetchTimelinePlace, counts: fetchPlaceCounts };

export function usePlacedTimeline({
  seed,
  round = null,
  path,
  params,
  extra = null,
  reader = SERVED,
}: {
  reader?: PlaceReader;
  /** The newest rows, as the server read them; null on a page read whole. */
  seed: TimelinePlaceResult | null;
  /** Rows the server read elsewhere in the history: those round an event. */
  round?: TimelinePlaceResult | null;
  path: string;
  params: Record<string, string>;
  /** Memoized. */
  extra?: ExtraRows | null;
}): {
  placed: PlacedTimeline;
  events: BaseActivityEvent[];
  rows: ServedTimelineRow<BaseActivityEvent>[];
  /** Every event read, filtered or not, the page's added rows aside. */
  known: BaseActivityEvent[];
  /** What the unfiltered rows leave out. */
  unread: PlaceGap[];
} | null {
  const [base, setBase] = useState<HeldRows<BaseActivityEvent> | null>(() =>
    !seed ? null : round ? withAnswer(placeAnswerOf(seed), placeAnswerOf(round)) : placeAnswerOf(seed),
  );
  const [view, setView] = useState<{ key: string; filter: PlaceFilter; held: HeldRows<BaseActivityEvent> } | null>(
    null,
  );
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [filterWait, setFilterWait] = useState<ReadWait | null>(null);
  const [unfiltered, setUnfiltered] = useState(false);
  const [tooLong, setTooLong] = useState(false);
  // What a read that lands compares itself with.
  const now = useRef({ base, view });
  useLayoutEffect(() => {
    now.current = { base, view };
  });
  // What a press on a filter's "Try again" meets.
  const failedAt = useRef(failedKey);
  const waitAt = useRef(filterWait);
  useLayoutEffect(() => {
    failedAt.current = failedKey;
    waitAt.current = filterWait;
  });
  // The filter last asked for: an answer to an earlier one is dropped.
  const wanted = useRef<{ key: string | null; filter: PlaceFilter | null; near: readonly number[]; n: number }>({
    key: null,
    filter: null,
    near: [],
    n: 0,
  });
  /** Stops that filter's read, and that read where it is out. */
  const stop = useRef<AbortController | null>(null);
  const filterRead = useRef<WaitedRead<unknown> | null>(null);
  // What each gap's read is at. A gap is named by its ends, so one that a read
  // narrowed is a new gap, and idle.
  const reads = useRef(new Map<string, GapRead>());
  /** The last read of each list's gaps that ended on the server's wait: it holds
   *  whichever list is shown. */
  const owing = useRef(new Map<string, GapRead>());
  const heard = useRef(new Set<() => void>());
  const out = useRef(new Map<string, GapRead>());
  const events = useRef(new Map<string, { one: WaitedRead<PlaceAnswer<BaseActivityEvent> | null>; wait?: ReadWait }>());
  const befores = useRef(new Map<number, Before>());
  /** The wait the server asked for at the end of such a read. */
  const beforeWaits = useRef(new Map<number, ReadWait>());
  const counted = useRef(new Map<string, Promise<PlaceCount[] | null>>());
  const beforeRows = useRef<(() => void) | null>(null);
  /** Stops the reads that no list or card owns. */
  const [gone] = useState(() => new AbortController());
  useOnLeave(() => {
    gone.abort();
    stop.current?.abort();
    for (const r of [...out.current.values(), ...befores.current.values()]) r.stop.abort();
  });
  const paramsKey = JSON.stringify(params);
  const added = useRef({ extra, waiting: [] as (() => void)[] });
  useEffect(() => {
    added.current.extra = extra;
    if (extra?.read !== "reading") for (const go of added.current.waiting.splice(0)) go();
  }, [extra]);

  const tell = useCallback(() => {
    for (const h of heard.current) h();
  }, []);
  const ask = useCallback(
    (near: PlaceAsk, filter: PlaceFilter | null, terms: ReadTerms) =>
      reader.place(path, JSON.parse(paramsKey) as Record<string, string>, near, filter, terms),
    [reader, path, paramsKey],
  );
  /** Puts an answer among the rows of the list it was read for. */
  const land = useCallback((key: string | null, got: HeldRows<BaseActivityEvent>) => {
    // Drawn at once: a scroll in between would count as the rows having moved.
    flushSync(() => {
      if (key === (now.current.view?.key ?? null)) beforeRows.current?.();
      if (key == null) setBase((was) => (was ? withAnswer(was, got) : was));
      else setView((was) => (was?.key === key ? { ...was, held: withAnswer(was.held, got) } : was));
    });
  }, []);
  /** Puts another list on the page: a filter's rows, or the unfiltered. */
  const swap = useCallback((next: typeof view) => {
    beforeRows.current?.();
    reads.current.clear();
    for (const r of owing.current.values())
      if (r.key === (next?.key ?? null) && owes(r.wait)) reads.current.set(r.name, r);
    for (const r of out.current.values()) if (r.key !== (next?.key ?? null) && !r.others) r.stop.abort();
    setView(next);
  }, []);
  /** The backend refuses the history: a filter then narrows the rows held. */
  const refused = useCallback(() => {
    setTooLong(true);
    setUnfiltered(true);
    if (now.current.view) swap(null);
  }, [swap]);
  const read = useCallback(
    (gap: string, near: PlaceAsk): Promise<boolean> => {
      const { key, filter } = now.current.view ?? { key: null, filter: null };
      const name = `${key ?? ""} ${gap}`;
      const before = out.current.get(name);
      if (before && JSON.stringify(before.ask) === JSON.stringify(near)) return inStep(before.done);
      if (!before && owes(reads.current.get(gap)?.wait)) return Promise.resolve(false);
      const mine: GapRead = {
        status: "reading",
        ask: near,
        done: Promise.resolve(false),
        name: gap,
        key,
        stop: new AbortController(),
        others: 0,
      };
      const go = async () => {
        if (mine.stop.signal.aborted) return false;
        reads.current.set(gap, mine);
        tell();
        /** The gap's row, unless another list or read has it now. */
        const say = (status: GapStatus, wait?: ReadWait) => {
          mine.wait = wait;
          mine.status = status;
          if (wait?.ended && owes(wait)) owing.current.set(name, mine);
          if (reads.current.get(gap) !== mine) return;
          if (status === "idle") reads.current.delete(gap);
          tell();
        };
        try {
          mine.one = waitedRead(
            (terms) => ask(near, filter, terms),
            (wait) => say(wait ? "failed" : "reading", wait ?? undefined),
            mine.stop.signal,
          );
          const got = await mine.one.done;
          const held = now.current.view?.held ?? now.current.base;
          // An answer that brings no row leaves the gap unread.
          const stuck = got != null && held != null && addsNothing(held, got);
          if (got) land(key, got);
          say(stuck ? "failed" : "idle");
          return got != null && !stuck;
        } catch (err) {
          if (!mine.stop.signal.aborted) console.warn("Timeline rows not read:", err);
          if (err instanceof HistoryTooLong) refused();
          return false;
        }
      };
      // One read of a gap at a time: another waits for it.
      mine.done = before ? before.done.then(go) : go();
      out.current.set(name, mine);
      void mine.done.then(() => out.current.get(name) === mine && out.current.delete(name));
      return inStep(mine.done);
    },
    [ask, land, tell, refused],
  );

  const awaitFilter = useCallback((filter: PlaceFilter | null) => {
    if (filterKeyOf(filter) === wanted.current.key) return;
    stop.current?.abort();
    setFilterWait(null);
    // The list that stands is the one last asked for.
    const { view } = now.current;
    wanted.current = {
      ...wanted.current,
      key: view?.key ?? null,
      filter: view?.filter ?? null,
      n: wanted.current.n + 1,
    };
  }, []);
  const narrow = useCallback(
    async (filter: PlaceFilter | null, near: readonly number[], again = false): Promise<boolean> => {
      const key = filterKeyOf(filter);
      if (key === wanted.current.key && !again) return true;
      const n = wanted.current.n + 1;
      wanted.current = { key, filter, near, n };
      stop.current?.abort();
      const { signal } = (stop.current = new AbortController());
      setFailedKey(null);
      setFilterWait(null);
      /** The rows round each moment not among the ones `from` has. */
      const round = async (from: HeldRows<BaseActivityEvent> | null) => {
        let held = from;
        for (const at of near) {
          const to = Math.min(at, held?.lastAt ?? at);
          if (held && gapAt(gapsIn(held), listTotal(held), to) == null) continue;
          const one = waitedRead(
            (terms) => ask({ at, older: ROWS, newer: ROWS }, filter, terms),
            (wait) => filter && wanted.current.n === n && setFilterWait(wait),
            signal,
          );
          filterRead.current = one;
          const got = await one.done;
          if (wanted.current.n === n) setFilterWait(null);
          if (got) held = held ? withAnswer(held, got) : got;
        }
        return held;
      };
      if (!filter) {
        if (!now.current.view) return true;
        const rows = round(now.current.base).catch(() => null);
        // The rows held stand after as long as a step waits; the ones read for
        // join them when they come.
        let late: ReturnType<typeof setTimeout> | undefined;
        const got = await Promise.race([
          rows,
          new Promise<null>((go) => {
            late = setTimeout(() => go(null), SLOW_MS);
          }),
        ]);
        clearTimeout(late);
        if (wanted.current.n !== n) return false;
        if (!got) void rows.then((late) => late && land(null, late));
        if (got) setBase(got);
        swap(null);
        return true;
      }
      try {
        const got = await round(null);
        if (wanted.current.n !== n) return false;
        if (!got) return true;
        if (got.matching == null) {
          setUnfiltered(true);
          swap(null);
        } else swap({ key: key!, filter, held: got });
      } catch (err) {
        if (wanted.current.n !== n) return false;
        console.warn("Filtered timeline rows not read:", err);
        if (err instanceof HistoryTooLong) {
          setFilterWait(null);
          refused();
        } else setFailedKey(key);
      }
      return true;
    },
    [ask, land, swap, refused],
  );

  const tip = base?.tip ?? "";
  const actions = useMemo(
    () => ({
      statusOf: (g: PlaceGap) => reads.current.get(keyOf(g))?.status ?? "idle",
      waitOf: (g: PlaceGap) => reads.current.get(keyOf(g))?.wait,
      subscribe: (h: () => void) => {
        heard.current.add(h);
        return () => void heard.current.delete(h);
      },
      // The read opens on the row beside the gap, which says whether the
      // numbers still stand.
      readOn: (g: PlaceGap, from: "newer" | "older") =>
        from === "newer" && g.newer != null
          ? read(keyOf(g), { ordinal: g.newer, older: ROWS, newer: 0 })
          : g.older != null
            ? read(keyOf(g), { ordinal: g.older, older: 0, newer: ROWS })
            : Promise.resolve(false),
      readDay: (g: PlaceGap, day: number) => read(keyOf(g), { at: (day + 1) * DAY - 1, older: ROWS, newer: ROWS }),
      retry: (g: PlaceGap) => {
        const was = reads.current.get(keyOf(g));
        if (!was) return Promise.resolve(false);
        if (!stillOut(was.wait)) return read(keyOf(g), was.ask);
        was.one?.press();
        return inStep(was.done);
      },
      readEvent: async (id: string) => {
        try {
          // An added row is read for by its date, once the added rows' read has ended.
          let row: BaseActivityEvent | undefined;
          const extra = added.current.extra;
          if (extra?.owns(id)) {
            if (extra.read !== "done") {
              const ended = new Promise<void>((go) => added.current.waiting.push(go));
              if (extra.read === "failed") extra.retry();
              await ended;
            }
            if (added.current.extra?.read === "failed") return "failed" as const;
            row = added.current.extra?.events.find((e) => e.id === id);
            if (!row) return null;
          }
          const near = row ? { at: row.timestamp } : { event: id };
          const had = events.current.get(id);
          if (had?.wait?.ended && owes(had.wait)) return "failed" as const;
          const mine = {
            one: waitedRead(
              (terms) => ask({ ...near, older: ROWS, newer: ROWS }, null, terms),
              (wait) => {
                if (events.current.get(id) !== mine) return;
                mine.wait = wait ?? undefined;
                tell();
              },
              gone.signal,
            ),
          } as { one: WaitedRead<PlaceAnswer<BaseActivityEvent> | null>; wait?: ReadWait };
          events.current.set(id, mine);
          const got = await mine.one.done;
          if (events.current.get(id) === mine) events.current.delete(id);
          tell();
          if (!got) return null;
          land(null, got);
          if (row) return row;
          return got.rows.flatMap((r) => (r.kind === "event" && r.event.id === id ? [r.event] : []))[0] ?? "group";
        } catch (err) {
          if (!gone.signal.aborted) console.warn("Timeline rows not read:", err);
          return "failed" as const;
        }
      },
      waitOfEvent: (id: string) => events.current.get(id)?.wait,
      pressEvent: (id: string) => events.current.get(id)?.one.press(),
      readBefore: (number: number) => {
        const had = befores.current.get(number);
        const owed = beforeWaits.current.get(number);
        if (!had && owes(owed))
          return {
            done: Promise.resolve(false),
            wait: () => owed,
            hear: () => () => {},
            press: () => {},
            leave: () => {},
          };
        const one: Before = had ?? {
          stop: new AbortController(),
          waiting: 0,
          done: Promise.resolve(false),
          heard: new Set(),
        };
        if (!had) {
          befores.current.set(number, one);
          const go = async () => {
            // A read of the gap under way holds these rows too.
            const gap = now.current.base && gapsIn(now.current.base).find((g) => g.hi === number - 1);
            // The rows a page adds are counted in its gaps' names, and in no ask.
            const holds = (r: GapRead) =>
              r.key == null &&
              (("ordinal" in r.ask && r.ask.ordinal === number && !!r.ask.older) ||
                (gap != null && r.name === keyOf(gap)));
            const over = [...out.current.values()].find(holds);
            const read = over ?? [...owing.current.values()].find((r) => holds(r) && owes(r.wait));
            const say = (wait: ReadWait | undefined) => {
              one.wait = wait;
              for (const h of one.heard) h();
            };
            if (over) {
              over.others++;
              const left = () => {
                one.stop.signal.removeEventListener("abort", left);
                over.others--;
                // The list it is for is no longer the one shown.
                if (!over.others && over.key !== (now.current.view?.key ?? null)) over.stop.abort();
              };
              one.stop.signal.addEventListener("abort", left);
              const follow = () => one.wait !== over.wait && say(over.wait);
              one.one = { press: () => over.one?.press() };
              heard.current.add(follow);
              follow();
              const landed = await over.done;
              heard.current.delete(follow);
              if (!one.stop.signal.aborted) left();
              if (landed) return true;
            }
            // The server's wait at the end of that read holds for this one.
            say(owes(read?.wait) ? read?.wait : undefined);
            if (one.wait) {
              beforeWaits.current.set(number, one.wait);
              return false;
            }
            try {
              one.stop.signal.throwIfAborted();
              const mine = waitedRead(
                (terms) => ask({ ordinal: number, older: BEFORE_ROWS, newer: 0 }, null, terms),
                (wait) => say(wait ?? undefined),
                one.stop.signal,
              );
              one.one = mine;
              const got = await mine.done;
              if (got) land(null, got);
              return got != null;
            } catch (err) {
              if (owes(one.wait)) beforeWaits.current.set(number, one.wait!);
              if (!one.stop.signal.aborted) console.warn("Timeline rows not read:", err);
              if (err instanceof HistoryTooLong) refused();
              return false;
            }
          };
          one.done = go().finally(() => befores.current.get(number) === one && befores.current.delete(number));
        }
        one.waiting++;
        return {
          done: one.done,
          wait: () => one.wait,
          hear: (h: () => void) => (one.heard.add(h), () => void one.heard.delete(h)),
          press: () => one.one?.press(),
          // The last to leave stops it, unless another asks in the same breath.
          leave: () => {
            one.waiting--;
            queueMicrotask(() => {
              if (one.waiting > 0) return;
              if (befores.current.get(number) === one) befores.current.delete(number);
              one.stop.abort();
            });
          },
        };
      },
      adds: (id: string) => added.current.extra?.owns(id) ?? false,
      narrow,
      awaitFilter,
      retryFilter: () => {
        const { key, filter, near } = wanted.current;
        if (failedAt.current !== key) return filterRead.current?.press();
        if (!owes(waitAt.current)) void narrow(filter, near, true);
      },
      counts: (dates: [number, number] | null) => {
        const name = `${tip} ${dates?.join("-") ?? ""}`;
        const had = counted.current.get(name);
        if (had) return had;
        const got = waitedRead(
          (terms) => reader.counts(path, JSON.parse(paramsKey) as Record<string, string>, dates, terms),
          undefined,
          gone.signal,
        ).done;
        counted.current.set(name, got);
        got.catch(() => counted.current.delete(name));
        return got;
      },
      beforeRows,
    }),
    [read, ask, land, tell, narrow, awaitFilter, refused, reader, path, paramsKey, tip, gone],
  );

  return useMemo(() => {
    if (!base) return null;
    const held = view?.held ?? base;
    const loose = looseOf(held.rows);
    // The backend narrows only the rows it knows.
    const filter = view?.filter;
    const hidden = new Set(filter?.hideActions);
    const [from, to] = filter?.dates ?? [-Infinity, Infinity];
    const extras = (extra?.events ?? []).filter(
      (e) => !actionHidden(e, hidden) && e.timestamp >= from && e.timestamp <= to,
    );
    const added = amongRows(held, extra ? extra.among(held.rows.map(served), extras) : held.rows.map(served));
    const events = added.rows.flatMap((r) => (r.kind === "event" ? [r.event] : []));
    return {
      placed: {
        ...actions,
        tip: held.tip,
        life: held.totalEvents,
        firstAt: base.firstAt,
        lastAt: base.lastAt,
        gapped: heldEvents(base) < base.totalEvents,
        total: listTotal(held),
        held: heldEvents(held),
        filterKey: view?.key ?? null,
        filter: view?.filter ?? null,
        days: view && held.days ? new Set([...held.days, ...extras.map((e) => Math.floor(e.timestamp / DAY))]) : null,
        failedKey,
        filterWait,
        unfiltered,
        tooLong,
        ranks: view
          ? new Map<string, Numbers>([
              ...held.rows.map(
                (r) =>
                  [r.kind === "event" ? r.event.id : r.folder.responseId, { lo: firstOf(r), hi: lastOf(r) }] as const,
              ),
              ...[...added.extras].map(([id, { at }]) => [id, { lo: at, hi: at }] as const),
            ])
          : null,
        numbers: new Map([
          ...[...(view ? base.rows : []), ...held.rows].flatMap((r) =>
            r.kind === "event" ? [[r.event.id, r.ordinal] as const] : [],
          ),
          ...[...added.extras].map(([id, { number }]) => [id, number] as const),
        ]),
        extras: new Set(added.extras.keys()),
        extraWord: extra?.word ?? "",
        gaps: added.gaps,
      },
      events,
      rows: added.rows,
      unread: gapsIn(base),
      known: view ? [...new Map([...looseOf(base.rows), ...loose].map((e) => [e.id, e])).values()] : loose,
    };
  }, [base, view, failedKey, filterWait, unfiltered, tooLong, actions, extra]);
}
