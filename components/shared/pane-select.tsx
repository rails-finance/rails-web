"use client";

// The timeline beside a pane where the reader's scroll is free: the row the
// pane, the strip and the charts show is the one chosen, by a press, a step or
// the strip, and scrolling changes none of them. The row wears a border
// (globals.css, `[data-pane-list="free"]`). The list moves only to bring a
// chosen row into view, and not for a step or a jump whose row comes after the
// reader has scrolled. With "Sync timeline" on in
// Display the scroll chooses instead (pane-scroll.tsx).

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { utcDay } from "@/components/shared/flow-day-mark";
import { TODAY_CARD, useEventPane, useEventPaneState, type PanePlace } from "@/components/shared/event-pane";
import {
  GROUP_LIST_EVENT,
  cardInGroup,
  drawMember,
  edgeOf,
  endsList,
  firstInGroup,
  groupPart,
  headOf,
  nextInList,
  groupWaits,
  isLost,
  oldestWay,
  partName,
  passStop,
  stopAtDay,
  stopAtEnd,
  stopNext,
} from "@/components/shared/group-list";
import { noteCards, samePlace } from "@/components/shared/note-cards";
import type { NearRowsHandle } from "@/components/shared/near-rows";
import { stillOut } from "@/lib/shared/waited-read";
import type { PlacedTimeline } from "@/hooks/usePlacedTimeline";
import { gapAt, type PlaceGap } from "@/lib/shared/timeline-place";
import type { RowAnchor } from "@/components/shared/pane-scroll";
import { gapName, readWait } from "@/components/shared/read-wait";

/** The strip's rest before the pane draws a dragged-to row's body. */
const REST_MS = 120;
/** The room kept between a row brought into view and the window's edges. */
const MARGIN = 24;
/** The page's rest that says a scroll to a row has ended. */
const SETTLE_MS = 120;
/** A scroll this soon after a wheel, a touch or a key is the reader's. */
const HAND_MS = 300;

/** A row, or a member of an open group. */
interface Card {
  el: HTMLElement;
  ids: readonly string[];
  /** Null for the row that stands for today. */
  place: PanePlace | null;
  day: number;
  /** A market note's: the row it stands under, -1 over the newest. */
  seat?: number;
}

const NO_IDS: readonly string[] = [];

/** The row the reader is at: the event or the group it is, and where it stands
 *  on the screen. */
interface Spot {
  id: string | null;
  lo: number | null;
  top: number;
}
/** The chosen row where it is in the window, else the first one there that is
 *  not mostly under the strip. */
function spotNow<R>(rows: R[], rowAnchor: (row: R) => RowAnchor): Spot | null {
  // A phone's strip stands at the foot of the screen.
  const strip = document.querySelector("[data-pane-strip]")?.getBoundingClientRect();
  const over = strip && strip.top < window.innerHeight / 2 ? strip.bottom : 0;
  const seen = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.height > 0 && r.bottom > over && r.top < window.innerHeight;
  };
  const stands = (el: Element) => {
    const r = el.getBoundingClientRect();
    return seen(el) && r.bottom - Math.max(r.top, over) >= Math.min(r.height / 2, 40);
  };
  const chosen = document.querySelector("[data-pane-list] [data-pane-at]");
  const el =
    chosen && seen(chosen)
      ? chosen
      : [...document.querySelectorAll("[data-pane-list] :is([data-pane-card], [data-group-page])")].find(stands);
  if (!el) return null;
  const member = el.closest<HTMLElement>("[data-group-members] [data-event-id]");
  const a = rows.map(rowAnchor).find((r) => r.find()?.contains(el));
  const box = member ?? a?.find();
  if (!a || !box) return null;
  return { id: member?.dataset.eventId ?? a.ids[0] ?? null, lo: a.place.lo, top: box.getBoundingClientRect().top };
}

/** A filter that hides every event leaves no row to step back to. After the two
 *  hooks that read the rows, which are off on such a list. */
export function usePaneEmpty(empty: boolean) {
  const pane = useEventPane();
  useEffect(() => {
    if (empty) pane?.set({ oldest: true, opening: true });
  }, [pane, empty]);
}

export function usePaneSelect<R>({
  rows,
  rowAnchor,
  drawn,
  draw,
  near,
  placed,
  gapPast,
  filtered = false,
  filterKey = null,
  grouping = true,
}: {
  rows: R[];
  rowAnchor: (row: R) => RowAnchor;
  drawn: number;
  draw: (n: number) => void;
  /** The list draws only its rows near the window (near-rows.tsx). */
  near?: RefObject<NearRowsHandle | null>;
  /** The list is read by place: a day or a step into a gap reads it first. */
  placed?: PlacedTimeline;
  /** The gap next to a row on its older or newer side, where the list shows
   *  every row held. */
  gapPast?: (i: number, dir: -1 | 1) => PlaceGap | null;
  /** A filter hides events of the list. */
  filtered?: boolean;
  /** Names the filters in force. */
  filterKey?: string | null;
  /** "Group like events": switched, the row the reader was at keeps its place
   *  on the screen. */
  grouping?: boolean;
}) {
  const pane = useEventPane();
  const hasToday = useEventPaneState((s) => s.today);
  const shownNotes = useEventPaneState((s) => s.notes);
  const live = useRef({ rows, rowAnchor, drawn, draw, near, placed, gapPast, filtered });
  // Read before the list draws the new way, from the rows it had.
  const wasGrouping = useRef(grouping);
  const spot = useRef<Spot | null>(null);
  if (pane && rows.length > 0 && wasGrouping.current !== grouping && !spot.current)
    spot.current = spotNow(live.current.rows, live.current.rowAnchor);
  live.current = { rows, rowAnchor, drawn, draw, near, placed, gapPast, filtered };
  const changed = useRef<() => void>(() => {});
  const drawnNear = useRef<() => void>(() => {});
  const dropWait = useRef<() => void>(() => {});
  const on = pane != null && !pane.still && rows.length > 0;
  // Where "Sync timeline" goes off, the event the scroll had chosen stays.
  const was = useRef(false);
  const kept = useRef<string | null>(null);
  if (on && !was.current) kept.current = pane.glide().day == null && !hasToday ? null : (pane.get().events[0] ?? null);
  was.current = on;
  // What was chosen when a filter emptied the list, for the rows it gets back.
  const gone = useRef<{ id: string; day: number } | null>(null);

  useEffect(() => {
    if (!pane || !on) return;
    const back = kept.current == null ? gone.current : null;
    gone.current = null;
    if (back) {
      kept.current = back.id;
      pane.setGlide(back.day, "scroll");
    }
    // The chosen event; null at today, where the pane shows the row for today,
    // or the newest where the list has none.
    let chosen: string | null = kept.current;
    // The first number of the group chosen, for its events once they stand as
    // rows, and the group whose newest event is waited for.
    let whole: number | null = null;
    let entering: number | null = null;
    // A moment after the chosen row's and before the next one's.
    let between = false;
    let at: HTMLElement | null = null;
    let rest = 0;
    let frame = 0;
    // A drag begun before the strip docks brings its row into view when it is
    // let go.
    let down = false;
    let owed = false;
    // What waits for rows not yet drawn.
    let waiting: (() => void) | null = null;
    const reads = readWait(() => live.current.placed?.gaps);
    // The gap a step last read into, and whether the step under way is
    // the one that waited for it.
    let opened: string | null = null;
    let going = false;
    // A filter hides the events of the chosen day: with it off, they are chosen.
    let hidden = false;
    // The reader scrolled since they last asked for a row: one that comes late
    // is chosen, and the page stays.
    let away = false;
    // When the reader's hand was last on a wheel, the screen or a key.
    let hand = -Infinity;
    const ask = () => {
      away = false;
      hand = -Infinity;
    };
    // A link's event, kept in view until the reader moves the page.
    let landed = false;
    // A drag past the rows drawn: the day its row waits for, until it is let go.
    let ahead: number | null = null;
    // A day older than every row in the list, where the strip stands alone.
    let before: number | null = null;
    // The gap a day's events, or a step's, could not be read into.
    let unread: string | null = null;
    let showing = 0;
    // A step's or a jump's wait for an open group's members: the next thing
    // asked of the list drops it.
    const waits = groupWaits();
    // The day chosen is in an open group whose events are being read.
    let grouped = false;
    let awaited: string | null = null;
    // The day chosen is inside a closed group, whose row stands for it.
    let within = false;
    // Each row's oldest day, read once per list.
    let ends: { rows: R[]; days: number[] } | null = null;
    const endsOf = () => {
      const { rows, rowAnchor } = live.current;
      if (ends?.rows !== rows) ends = { rows, days: rows.map((r) => utcDay(rowAnchor(r).bottom)) };
      return ends.days;
    };

    const today = () => utcDay(Date.now() / 1000);
    const cardsOf = (a: RowAnchor): Card[] =>
      [...(a.find()?.querySelectorAll<HTMLElement>("[data-pane-card]") ?? [])].map((el, i) => {
        const id =
          i > 0 || el.closest("[data-group-members]")
            ? el.closest<HTMLElement>("[data-event-id]")?.dataset.eventId
            : undefined;
        const ts = id != null ? a.times?.get(id) : undefined;
        return {
          el,
          ids: id != null ? [id] : a.ids,
          place: (id != null && a.placeOf?.(id)) || a.place,
          day: utcDay(ts ?? a.top),
        };
      });
    const drawnRows = () => {
      const { rows, drawn, near } = live.current;
      return near?.current ? near.current.drawn().flatMap((i) => rows[i] ?? []) : rows.slice(0, drawn);
    };
    const isDrawn = (i: number) => {
      const { drawn, near } = live.current;
      return near?.current ? near.current.isDrawn(i) : i < drawn;
    };
    const eventCards = () => drawnRows().flatMap((r) => cardsOf(live.current.rowAnchor(r)));
    const notes = (): Card[] => noteCards().map((n) => ({ ...n, ids: NO_IDS }));
    const cards = (): Card[] => {
      const all = notes();
      return all.length === 0
        ? eventCards()
        : [...eventCards(), ...all].sort((a, b) =>
            a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
          );
    };
    const seatOf = (el: HTMLElement | null) => (el?.dataset.noteSeat ? Number(el.dataset.noteSeat) : null);
    /** The chosen event's place among `list`: a member before its group. */
    const indexIn = (list: Card[]) => {
      if (chosen == null) return -1;
      const own = list.findLastIndex((c) => c.ids.includes(chosen!));
      return own >= 0 ? own : list.findIndex((c) => c.el.dataset.paneCard === chosen);
    };

    /** Runs `then` once the row holding what `is` answers for is drawn. */
    const whenDrawn = (is: (a: RowAnchor) => boolean, then: () => void) => {
      const { rows, rowAnchor, draw, near } = live.current;
      const found = rows.findIndex((r) => is(rowAnchor(r)));
      const i = found < 0 ? rows.length - 1 : found;
      if (isDrawn(i)) {
        waiting = null;
        return then();
      }
      waiting = then;
      if (near?.current) near.current.draw(i);
      else draw(Math.min(rows.length, i + 11));
    };

    /** The part of the window the list shows in: under the docked strip, over
     *  the panel at the foot of the screen where there is one. */
    const view = () => {
      const strip = document.querySelector<HTMLElement>("[data-pane-strip]");
      const stick = strip ? parseFloat(getComputedStyle(strip).top) || 0 : 0;
      const dock = document.querySelector<HTMLElement>("[data-event-dock]");
      return { top: stick + (strip?.offsetHeight ?? 0), bottom: window.innerHeight - (dock?.offsetHeight ?? 0) };
    };
    /** How far the page may go back up with the strip still docked. */
    const undock = () => {
      const seat = document.querySelector<HTMLElement>("[data-pane-dock]");
      const strip = document.querySelector<HTMLElement>("[data-pane-strip]");
      if (!seat || !strip) return 0;
      return seat.getBoundingClientRect().top - (parseFloat(getComputedStyle(strip).top) || 0);
    };
    /** The event is open over the list. */
    const covered = () => pane.get().place === "over" && pane.get().open;
    // Rows drawn above the window can cut a scroll to a row short: it goes on.
    let goes = 0;
    let settling = 0;
    const goOn = () => {
      window.clearTimeout(settling);
      if (goes > 0) settling = window.setTimeout(() => !down && goes > 0 && reveal("smooth", goes - 1), SETTLE_MS);
    };
    /** What is brought into view: the chosen row, or on a day older than the
     *  list its oldest row, with what the page says at its end. */
    const target = (): DOMRect | null => {
      const part = unread ?? (grouped ? awaited : null);
      if (part) {
        const row = document.querySelector(`[data-timeline-gap="${part}"]`) ?? groupPart(part);
        const { top, bottom } = view();
        return row ? edgeOf(row.getBoundingClientRect(), top, bottom) : null;
      }
      if (before == null) return at?.isConnected ? at.getBoundingClientRect() : null;
      const last = cards().at(-1)?.el.getBoundingClientRect();
      const end = document.querySelector("[data-list-starts]")?.getBoundingClientRect();
      return last && end ? new DOMRect(last.x, last.y, last.width, end.bottom - last.y) : (last ?? null);
    };
    const reveal = (how: "smooth" | "instant" = "smooth", more = 2) => {
      goes = 0;
      const r = target();
      if (!r || away) return;
      const { top, bottom } = view();
      const room = bottom - top;
      // A link's event stands mid-window with the pane whole beside it.
      if (landed && pane.get().place === "side") {
        const by = Math.max(r.top - top - (room - r.height) / 2, undock());
        if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: "instant" });
        return;
      }
      if (r.top >= top && r.bottom <= bottom) return;
      // Back at today from further down, the list stands at its top and the pane
      // whole beside it.
      const top0 = chosen == null && before == null && !unread && r.top < top ? undock() : null;
      const by =
        top0 != null
          ? top0
          : r.top < top - room / 2 || r.bottom > bottom + room / 2
            ? r.top - top - (room - r.height) / 2
            : r.top < top
              ? r.top - top - MARGIN
              : r.bottom - bottom + MARGIN;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const far = Math.abs(by) > 4 * window.innerHeight;
      goes = more;
      // Under a drag the strip stays docked.
      window.scrollBy({
        top: down ? Math.max(by, undock()) : by,
        behavior: still || far || covered() ? "instant" : how,
      });
    };

    /** A gap a step could not read past comes into view, once the list is laid
     *  out: its row says so, with Try again. */
    const showGap = (name: string) => {
      cancelAnimationFrame(showing);
      const { card } = pane.get();
      showing = requestAnimationFrame(() => {
        showing = requestAnimationFrame(() => {
          if (pane.get().card !== card || waiting) return;
          unread = name;
          reveal();
        });
      });
    };
    const todayRow = () => document.querySelector<HTMLElement>("[data-pane-today]");
    /** With no row for today (a closed position), the pane at today shows the
     *  newest event, and a step back starts from it. */
    const onNewest = () => chosen == null && !todayRow();
    /** Which end of the list a card is: a step past it goes nowhere. An end
     *  the list has not read, or not drawn, is not reached. */
    const endOf = (c: Card) => {
      const { rows, rowAnchor, placed, gapPast } = live.current;
      const last = rows.length - 1;
      const is = (i: number, n: number) => isDrawn(i) && cardsOf(rowAnchor(rows[i])).at(n)?.el === c.el;
      // A group whose oldest members are not read ends the list at its summary.
      const foot = isDrawn(last) ? cardsOf(rowAnchor(rows[last])).at(-1)?.el : undefined;
      const part = foot != null && !endsList(foot);
      const held = notes();
      const under = part ? undefined : held.findLast((n) => n.seat === last);
      const over = held.find((n) => n.seat === -1);
      const first = over ? c.el === over.el : is(0, 0);
      const end =
        (chosen != null || onNewest()) &&
        !between &&
        foot != null &&
        c.el === (part ? headOf(foot) : (under?.el ?? foot));
      const reads = placed && !placed.tooLong ? placed : null;
      const older = reads?.gaps.some((g) => g.lo === 1) === true;
      const shut = placed?.tooLong === true && placed.gaps.some((g) => g.hi === placed.total);
      return {
        // Back from today stands a gap that cannot be read.
        oldest: (c.el === todayRow() && shut) || (end && !part && !(older && gapPast?.(last, -1))),
        opening: end && !part && !older,
        stopped: chosen != null && shut && first,
        // The row for today is a step past the first event.
        newest: chosen == null || (!todayRow() && !reads?.gaps.some((g) => g.hi === reads.total) && first),
      };
    };
    /** Shows a card in the pane, the strip and the charts. `day` where the
     *  moment is not the card's (null: today). */
    const show = (c: Card | undefined, day: number | null | undefined, soon = false) => {
      if (!c) return;
      if (at !== c.el) {
        at?.removeAttribute("data-pane-at");
        c.el.setAttribute("data-pane-at", "");
        at = c.el;
      }
      ahead = null;
      before = null;
      entering = null;
      unread = null;
      if (pane.get().before) pane.set({ before: false });
      const moment = day === undefined ? c.day : day;
      const none = live.current.filtered && between && moment != null ? (c.place?.to ?? null) : null;
      if (none != null) hidden = true;
      if (pane.get().noMatch !== none) pane.set({ noMatch: none });
      pane.setGlide(moment != null && moment < today() ? moment : null, "drag");
      const was = pane.get().at;
      if (!samePlace(c.place, was)) pane.set({ at: c.place });
      pane.set(endOf(c));
      window.clearTimeout(rest);
      const card = c.el.hasAttribute("data-pane-today") ? TODAY_CARD : (c.el.dataset.paneCard ?? null);
      const body = () => pane.set({ card, events: c.ids });
      if (pane.get().card === card) return;
      if (soon) rest = window.setTimeout(body, REST_MS);
      else body();
    };
    /** The strip and the charts go to a day; no row takes the border. */
    const goAlone = (day: number, place: PanePlace | null) => {
      at?.removeAttribute("data-pane-at");
      at = null;
      window.clearTimeout(rest);
      pane.setGlide(day, "drag");
      pane.set({ at: place, noMatch: null, oldest: false, opening: false, stopped: false, newest: false });
    };
    const choose = (c: Card | undefined, soon = false) => {
      if (!c) return;
      chosen = c.ids[0] ?? c.el.dataset.paneCard ?? null;
      whole = c.el.closest('[data-group-frame="whole"]') ? (c.place?.lo ?? null) : null;
      between = false;
      within = false;
      hidden = false;
      show(c, undefined, soon);
    };
    const standToday = () => {
      const el = todayRow();
      // Its row is not mounted yet: the newest event would be read for nothing.
      if (!el && pane.get().today) return;
      show(el ? { el, ids: [], place: null, day: today() } : cards()[0], null);
    };
    const atToday = () => {
      chosen = null;
      between = false;
      within = false;
      standToday();
    };

    /** The gap that can hold a day's last event. */
    const gapOf = (day: number) => {
      const { placed } = live.current;
      return placed ? gapAt(placed.gaps, placed.total, (day + 1) * 86_400 - 1) : null;
    };
    /** Whether the events in the way (`unread`) are still being read, or that
     *  has ended; null where neither is known. */
    const standing = (): "reading" | "failed" | null => {
      const part = unread == null ? null : groupPart(unread)?.dataset.groupPage;
      if (part) return part === "idle" ? null : part === "reading" || part === "waiting" ? "reading" : "failed";
      const { placed } = live.current;
      const gap = placed?.gaps.find((g) => gapName(g) === unread);
      const is = gap ? placed!.statusOf(gap) : "idle";
      return is === "failed" && stillOut(placed!.waitOf(gap!)) ? "reading" : is === "idle" ? null : is;
    };
    /** The pane follows that read once a step has let it go. */
    const restate = () => {
      const { before: said } = pane.get();
      const is = said === "reading" || said === "failed" ? standing() : null;
      if (is && is !== said) pane.set({ before: is });
    };
    const unplace = live.current.placed?.subscribe(restate);
    /** The strip and the charts go to a day the list does not hold, and the
     *  list follows once its rows are read (`changed`). A drag waits until it
     *  is let go. */
    const readDay = (gap: PlaceGap, day: number, wait: boolean) => {
      waiting = null;
      unread = null;
      ahead = wait ? day : null;
      before = day;
      goAlone(day, null);
      pane.set({ before: "reading", card: null, events: [] });
      if (wait) return;
      void live.current.placed?.readDay(gap, day).then((ok) => {
        if (ok || before !== day || !gapOf(day)) return;
        const now = gapOf(day)!;
        unread = gapName(now);
        pane.set({ before: standing() ?? "failed" });
        reveal();
      });
    };
    /** Brings the row into view; under a drag, once it ends. */
    const follow = (how: "drag" | "scroll") => {
      if (how !== "drag" || !down) return reveal();
      owed = true;
      // Docked, the list keeps up with the drag.
      if (undock() <= 1) reveal("instant");
    };
    const seek = (day: number | null, how: "drag" | "scroll") => {
      landed = false;
      const mine = waits.next();
      grouped = false;
      entering = null;
      const gap = day != null && day < today() ? gapOf(day) : null;
      if (gap) return readDay(gap, day!, how === "drag" && down);
      const settle = () => {
        if (day == null || day >= today()) atToday();
        else {
          const list = eventCards();
          // The newest row of that day, the closed group it is inside, a market
          // note of that day, or the last event before it.
          const { rows, rowAnchor } = live.current;
          const row = rows.find((r) => utcDay(rowAnchor(r).bottom) <= day);
          const own = row ? cardsOf(rowAnchor(row)) : [];
          let c = own.length === 1 && own[0].day > day ? own[0] : (list.find((x) => x.day <= day) ?? list.at(-1));
          const note = c && c.day >= day ? undefined : notes().find((n) => n.day === day);
          if (note) c = note;
          choose(c, how === "drag");
          if (c && c.day !== day) {
            between = c.day < day;
            within = !between;
            show(c, day, how === "drag");
          }
        }
        follow(how);
      };
      if (day == null) return settle();
      const { rows, rowAnchor, near } = live.current;
      const i = endsOf().findIndex((d) => d <= day);
      if (i < 0 && rows.length > 0) {
        ahead = null;
        before = day;
        unread = null;
        goAlone(day, null);
        pane.set({ before: "earlier", card: null, events: [] });
        // The list goes to its oldest row, as a row would come into view.
        return whenDrawn(
          () => false,
          () => follow(how),
        );
      }
      if (how === "drag" && down && !near?.current && !isDrawn(i)) {
        ahead = day;
        before = null;
        unread = null;
        if (pane.get().before) pane.set({ before: false });
        return goAlone(day, rowAnchor(rows[i]).place);
      }
      /** Reads and draws an open group's members down to the day first. */
      const reach = () => {
        const { rows, rowAnchor } = live.current;
        const row = rows.find((r) => utcDay(rowAnchor(r).bottom) <= day);
        const a = row && rowAnchor(row);
        const lost = unread != null && isLost(unread) ? unread : null;
        const next = a ? stopAtDay(a.find(), day, lost) : null;
        if (!next) return settle();
        if ("i" in next) return void drawMember(next, mine).then((ok) => ok && !mine.aborted && reach());
        const wait = how === "drag" && down;
        unread = null;
        ahead = wait ? day : null;
        before = day;
        goAlone(day, a?.place ?? null);
        pane.set({ before: "reading", card: null, events: [] });
        if (wait) return;
        grouped = true;
        awaited = partName(next.stop);
        void passStop(next.stop, next.dir, mine).then((name) => {
          if (mine.aborted) return;
          grouped = false;
          if (name === null) return reach();
          unread = name || null;
          pane.set({ before: standing() ?? "failed" });
          reveal();
        });
      };
      whenDrawn((a) => utcDay(a.bottom) <= day, reach);
    };
    /** Chooses the newest event of the group whose lowest number is `lo`, once
     *  it is read. */
    const enter = (lo: number, show = false) => {
      const mine = waits.next();
      const go = () => {
        const a = live.current.rows.map(live.current.rowAnchor).find((r) => r.place.lo === lo);
        const lost = unread != null && isLost(unread);
        const next = a && !lost ? firstInGroup(a.find()) : null;
        if (!a || !next) return seek(a ? utcDay(a.top) : pane.glide().day, "scroll");
        if ("card" in next) {
          grouped = false;
          choose(cards().find((c) => c.el === next.card));
          return void (show && reveal());
        }
        unread = null;
        before = utcDay(a.top);
        entering = lo;
        grouped = true;
        awaited = partName(next.stop);
        goAlone(before, a.place);
        pane.set({ before: "reading", card: null, events: [] });
        void passStop(next.stop, 1, mine).then((name) => {
          if (mine.aborted) return;
          grouped = false;
          if (name === null) return go();
          unread = name || null;
          pane.set({ before: standing() ?? "failed" });
          if (show) reveal();
        });
      };
      whenDrawn((a) => a.place.lo === lo, go);
    };
    pane.seek = (day, how, card) => {
      ask();
      const note = card && notes().find((n) => n.el.dataset.paneCard === card);
      if (note) {
        landed = false;
        waits.drop();
        waiting = null;
        choose(note, how === "drag");
        return follow(how);
      }
      seek(day, how);
    };
    pane.seekCard = (id) => {
      ask();
      landed = false;
      waits.drop();
      choose(cards().find((c) => c.el.dataset.paneCard === id));
      // Once the page has its room for the row.
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = 0;
        reveal();
      });
    };
    /** `on` goes on once the read of a gap has its rows in the list. */
    const waitRead = (on: () => void, gap: string, got: Promise<boolean> | undefined) => {
      waiting = on;
      if (!got) return;
      reads.start(on, gap, got, () => waiting === on && changed.current());
      void got.then((ok) => {
        if (ok || waiting !== on) return;
        waiting = null;
        showGap(gap);
      });
    };
    const step: typeof pane.step = (dir) => {
      landed = false;
      // The day chosen waits on a group's events: the step is to them.
      if (before != null && dir !== "oldest" && (grouped || (unread != null && groupPart(unread))))
        return entering != null ? enter(entering, true) : seek(before, "scroll");
      const mine = waits.next();
      // A part that failed and cannot be asked for again was shown: the step
      // goes past it.
      const lost = unread != null && isLost(unread) ? unread : null;
      /** Draws or reads the members of an open group in the step's way, then
       *  takes the step again. */
      const passGroup = (stop: HTMLElement) =>
        void passStop(stop, dir === -1 ? -1 : 1, mine).then((name) => {
          if (mine.aborted || name === false) return;
          if (name) showGap(name);
          else step(dir);
        });
      const { placed, gapPast } = live.current;
      const first = placed?.tooLong ? undefined : placed?.gaps.find((g) => g.lo === 1);
      /** Reads into a gap, then takes the step again. A gap that a read left
       *  as it was is not read again on its own: the step goes nowhere. */
      const readOn = (gap: PlaceGap, from: "newer" | "older") => {
        const name = `${gap.lo}-${gap.hi}`;
        if (going && name === opened) return showGap(name);
        opened = name;
        const on = () => {
          going = true;
          step(dir);
          going = false;
        };
        waitRead(on, name, live.current.placed?.readOn(gap, from));
      };
      // A gap that a read left as it was is not read again on its own.
      const name = first ? gapName(first) : null;
      if (dir === "oldest" && placed && first && !(going && name === opened)) {
        opened = name;
        const on = () => {
          going = true;
          step("oldest");
          going = false;
        };
        return waitRead(on, gapName(first), placed.readDay(first, utcDay(first.from ?? 0)));
      }
      if (dir === "oldest")
        return whenDrawn(
          () => false,
          () => {
            const list = cards();
            const foot = list.at(-1);
            const way = oldestWay(at, lost);
            if (way && "stop" in way) return passGroup(way.stop);
            // Where its group's oldest members are not read, its summary.
            const head = way?.card ?? (foot && !endsList(foot.el) ? headOf(foot.el) : null);
            choose(head ? list.find((c) => c.el === head) : foot);
            reveal();
          },
        );
      if (before != null) {
        // A day older than every event: the next one on is the oldest.
        if (dir === 1 && !gapOf(before)) step("oldest");
        return;
      }
      if (chosen == null && at != null && at === todayRow()) {
        if (dir === 1) return reveal();
        const newer = placed?.gaps.find((g) => g.hi === placed.total);
        if (newer && placed?.tooLong) return;
        if (placed && newer) {
          return readOn(newer, "newer");
        }
        return whenDrawn(
          () => true,
          () => {
            const stop = stopAtEnd("newest", lost);
            if (stop) return passGroup(stop);
            choose(cards()[0]);
            reveal();
          },
        );
      }
      const { near, rows, rowAnchor } = live.current;
      const own = at?.isConnected && !(between && dir === -1) ? at : null;
      const inGroup = own && stopNext(own, dir, lost, true);
      if (inGroup) return passGroup(inGroup);
      const seat = seatOf(own);
      if (own && (seat != null || !cardInGroup(own, dir, lost))) {
        // The market notes between two rows come before what stands past them.
        const row = seat ?? rows.findIndex((r) => rowAnchor(r).find()?.contains(own));
        const beside = nextInList(own, dir, lost);
        const at = seatOf(beside);
        if (
          beside &&
          at != null &&
          (seat != null || dir === -1 ? at === row : at === row - 1 && !(placed && gapPast?.(row, 1)))
        ) {
          choose(cards().find((c) => c.el === beside));
          return reveal();
        }
      }
      if (near?.current && at && !(own && cardInGroup(own, dir, lost))) {
        // The rows either side of the chosen one may not be drawn.
        const row = seat ?? near.current.drawn().find((i) => rowAnchor(rows[i]).find()?.contains(at));
        // From a note, on is the row it stands under.
        const next = row == null ? null : seat != null && dir === 1 ? seat : row - dir;
        const gap = row == null || row < 0 || (seat != null && dir === 1) ? null : gapPast?.(row, dir);
        if (gap && placed) {
          return readOn(gap, dir === -1 ? "newer" : "older");
        }
        if (next != null && next >= 0 && next < rows.length && !isDrawn(next)) {
          waiting = () => step(dir);
          return near.current.draw(next);
        }
      }
      const stop = own && stopNext(own, dir, lost);
      if (stop) return passGroup(stop);
      const list = cards();
      // From the card shown: a group's card holds its members' ids, and their cards stand after it.
      const shown = list.findIndex((c) => c.el === at);
      const i = shown >= 0 ? shown : indexIn(list);
      if (dir === 1) {
        // On to today, the events newer than the list are read first.
        const newer =
          i <= 0 && chosen != null && seat == null ? placed?.gaps.find((g) => g.hi === placed.total) : undefined;
        if (placed && newer) {
          if (placed.tooLong) return;
          return readOn(newer, "older");
        }
        if (i <= 0) atToday();
        else choose(list[i - 1]);
        return reveal();
      }
      if (i + 1 < list.length || between) {
        choose(list[between ? i : i + 1]);
        return reveal();
      }
      const { drawn, draw } = live.current;
      if (near?.current || drawn >= rows.length) return;
      waiting = () => {
        choose(cards()[i + 1]);
        reveal();
      };
      draw(Math.min(rows.length, drawn + 10));
    };
    pane.step = (dir) => {
      ask();
      step(dir);
    };
    pane.land = (id) => {
      ask();
      waits.drop();
      choose(cards().findLast((c) => c.ids.includes(id)));
      landed = true;
      reveal("instant");
    };

    // The filters changed: a step or a jump still waiting is not taken, and the
    // row chosen before it stays.
    dropWait.current = () => {
      ask();
      waits.drop();
      waiting = null;
      if (!grouped) return;
      grouped = false;
      entering = null;
      before = null;
      pane.set({ before: false });
      changed.current();
    };

    // The list's rows changed (a filter, a group opened, more rows drawn).
    changed.current = () => {
      if (reads.holds(waiting)) return;
      const then = waiting;
      waiting = null;
      if (then) return then();
      if (entering != null) return;
      if (before != null && ahead == null && live.current.placed && !gapOf(before)) return seek(before, "scroll");
      if (ahead != null || before != null) return;
      const list = cards();
      if (chosen == null) return standToday();
      const day = pane.glide().day;
      if (hidden && day != null && !live.current.filtered && endsOf().includes(day)) {
        hidden = false;
        return seek(day, "scroll");
      }
      const i = indexIn(list);
      if (i >= 0) {
        // The moment stays where a drag left it.
        show(list[i], between || within ? pane.glide().day : undefined);
        if (landed) reveal("instant");
        return;
      }
      const { rows, rowAnchor, near } = live.current;
      // The group chosen stands as its events: the newest of them, once read.
      if (whole != null && rows.some((r) => rowAnchor(r).place.lo === whole)) return enter(whole);
      // Its group went back to one row, which stands for it.
      const group = rows.findIndex((r) => rowAnchor(r).holds?.has(chosen!));
      const card = group >= 0 && isDrawn(group) ? cardsOf(rowAnchor(rows[group]))[0] : undefined;
      if (card) return choose(card);
      const own = group >= 0 ? group : rows.findIndex((r) => rowAnchor(r).ids.includes(chosen!));
      if (own >= 0) {
        // Its row is in the new list, out of the rows drawn.
        if (near?.current && !isDrawn(own)) {
          waiting = () => changed.current();
          near.current.draw(own);
        }
        return;
      }
      // Its row is hidden: the last before it, else the oldest left.
      const by = day ?? today();
      const row = endsOf().findIndex((d) => d <= by);
      if (near?.current && row >= 0 && !isDrawn(row)) {
        waiting = () => changed.current();
        return near.current.draw(row);
      }
      const left = list.filter((c) => c.seat == null);
      choose(left.find((c) => c.day <= by) ?? left.at(-1));
    };

    // Rows near the window were drawn or left: what waited for one goes on.
    drawnNear.current = () => {
      if (waiting) return changed.current();
      if (chosen != null && ahead == null && before == null && !at?.isConnected) changed.current();
    };

    // A member that left the rows drawn and came back is a new element.
    const onGroup = () => {
      restate();
      if (!waiting && chosen != null && ahead == null && before == null && !at?.isConnected) changed.current();
    };
    document.addEventListener(GROUP_LIST_EVENT, onGroup);

    const root = document.documentElement;
    // Shut, the event leaves the list on its row.
    let over = false;
    const unopen = pane.subscribe(() => {
      const is = covered();
      if (is === over) return;
      over = is;
      ask();
      if (!is) reveal("instant");
    });
    const dock = () => {
      const seat = document.querySelector<HTMLElement>("[data-pane-dock]");
      const strip = document.querySelector<HTMLElement>("[data-pane-strip]");
      if (!seat || !strip) return;
      const docked = seat.getBoundingClientRect().top <= (parseFloat(getComputedStyle(strip).top) || 0) + 1;
      if (root.hasAttribute("data-pane-docked") !== docked) root.toggleAttribute("data-pane-docked", docked);
    };
    let docking = 0;
    const onScroll = () => {
      // Under a drag the page's own scroll keeps the row in view.
      if (!down && performance.now() - hand < HAND_MS) away = true;
      goOn();
      if (docking) return;
      docking = requestAnimationFrame(() => {
        docking = 0;
        dock();
      });
    };
    const onHand = () => {
      // A hand on the event over the list moves no list.
      if (covered()) return;
      hand = performance.now();
      landed = false;
      goes = 0;
    };
    const onDown = () => {
      down = true;
      landed = false;
    };
    const onUp = () => {
      down = false;
      if (ahead != null) {
        const day = ahead;
        ahead = null;
        owed = false;
        ask();
        return seek(day, "scroll");
      }
      if (!owed) return;
      owed = false;
      ask();
      reveal();
    };

    changed.current();
    dock();
    if (back) reveal("instant");
    // The page above a row a link landed on is still settling.
    const ro = new ResizeObserver(() => {
      dock();
      if (landed) reveal("instant");
    });
    ro.observe(document.body);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("wheel", onHand, { passive: true });
    window.addEventListener("touchmove", onHand, { passive: true });
    window.addEventListener("keydown", onHand, true);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      waits.drop();
      const day = pane.glide().day;
      if (chosen != null && day != null && live.current.rows.length === 0) gone.current = { id: chosen, day };
      window.clearTimeout(rest);
      window.clearTimeout(settling);
      cancelAnimationFrame(frame);
      cancelAnimationFrame(docking);
      cancelAnimationFrame(showing);
      ro.disconnect();
      document.removeEventListener(GROUP_LIST_EVENT, onGroup);
      unplace?.();
      unopen();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", onHand);
      window.removeEventListener("touchmove", onHand);
      window.removeEventListener("keydown", onHand, true);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      changed.current = () => {};
      drawnNear.current = () => {};
      dropWait.current = () => {};
      at?.removeAttribute("data-pane-at");
      root.removeAttribute("data-pane-docked");
      pane.seek = () => {};
      pane.seekCard = () => {};
      pane.step = () => {};
      pane.land = () => {};
      pane.setGlide(null, "scroll");
      pane.set({
        card: null,
        tx: null,
        events: [],
        at: null,
        before: false,
        noMatch: null,
        oldest: false,
        opening: false,
        stopped: false,
        newest: true,
      });
    };
  }, [pane, on]);

  useLayoutEffect(() => dropWait.current(), [filterKey]);
  useLayoutEffect(() => {
    if (on) changed.current();
  }, [on, rows, drawn, hasToday, shownNotes]);
  useLayoutEffect(() => {
    wasGrouping.current = grouping;
    const was = spot.current;
    spot.current = null;
    if (!was || !on) return;
    const { rows, rowAnchor, near, drawn, draw } = live.current;
    const of = (a: RowAnchor) => (was.id != null && (a.ids.includes(was.id) || a.holds?.has(was.id))) || false;
    const found = rows.findIndex((r) => of(rowAnchor(r)));
    const i = found >= 0 ? found : rows.findIndex((r) => rowAnchor(r).place.lo === was.lo);
    if (i < 0) return;
    if (near?.current) {
      if (!near.current.isDrawn(i)) near.current.draw(i);
    } else if (i >= drawn) draw(i + 11);
    let frame = 0;
    // The row can come a frame or two later, and the rows round it take their heights.
    const keep = (left: number) => {
      const row = rowAnchor(rows[i]).find();
      const el = (was.id && row?.querySelector(`[data-event-id="${CSS.escape(was.id)}"]`)) || row;
      const by = el ? el.getBoundingClientRect().top - was.top : 0;
      if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: "instant" });
      if (left > 0) frame = requestAnimationFrame(() => keep(left - 1));
    };
    keep(3);
    // The settings sheet's close goes back in the browser's history, which puts
    // the page where it stood as the sheet opened.
    const back = () => {
      cancelAnimationFrame(frame);
      keep(12);
    };
    if (document.body.style.overflow === "hidden") window.addEventListener("popstate", back, { once: true });
    const stop = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("popstate", back);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchmove", moved);
    };
    // A touch on the sheet moves no page.
    const moved = () => {
      if (document.body.style.overflow !== "hidden") stop();
    };
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchmove", moved, { passive: true });
    return stop;
  }, [on, grouping]);
  useEffect(() => {
    const h = on ? near?.current : null;
    if (!h) return;
    h.onDrawn = () => drawnNear.current();
    return () => {
      h.onDrawn = null;
    };
  }, [on, near]);
}
