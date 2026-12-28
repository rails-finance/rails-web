"use client";

// The timeline's scroll beside a pane (event-pane.tsx): the row at the line
// is the page's place, and its day the strip's and the charts'. The line
// stands one row and more under the docked strip, level with the pane's card, so
// the row before the place stands whole (globals.css, `--pane-duck`). The reader's scroll is read. By wheel
// or touch it settles on a near row by the browser's own snapping; a key's
// scroll and one this module makes never snap.
// One thing leads at a time. A drag on the strip moves the list, and the
// scroll that makes is not read back; any wheel, touch or key hands the lead
// to the scroll. A row a press, a key or a link brings to the line stays there
// until the reader scrolls, whatever is laid out above it meanwhile. The
// moment goes out once a frame (`setGlide`); the pane's
// explanation, figures and map wait for the scroll to rest.

import { useEffect, useLayoutEffect, useRef } from "react";
import type { PlacedTimeline } from "@/hooks/usePlacedTimeline";
import {
  drawMember,
  edgeOf,
  endsList,
  GROUP_LIST_EVENT,
  GROUP_WAIT_MS,
  groupPart,
  groupWaits,
  headOf,
  isLost,
  oldestWay,
  passStop,
  stopAtDay,
  stopAtEnd,
  stopNext,
} from "@/components/shared/group-list";
import { noteCards, samePlace } from "@/components/shared/note-cards";
import type { PlaceGap } from "@/lib/shared/timeline-place";
import { utcDay } from "@/components/shared/flow-day-mark";
import { readWait } from "@/components/shared/read-wait";
import { TODAY_CARD, useEventPane, type PanePlace } from "@/components/shared/event-pane";
import { paneAt, paneMap, paneY, type PaneMap, type PaneRow } from "@/lib/shared/pane-scroll";

/** The scroll's rest before the pane draws the row's body. */
const REST_MS = 120;
/** How long a page laid out at a new width takes to settle. */
const SETTLE_MS = 600;
/** A scroll the module made has ended once the page stands still this long. */
const STOP_MS = 150;
/** How long a step's target stands after the scroll it made. */
const AIM_MS = 300;
/** A wheel this soon after a scroll the module made, or after such a wheel, is
 *  the momentum of an earlier push. */
const MOMENTUM_MS = 300;
/** The keys that scroll the page. */
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
/** Rows drawn ahead while the page is idle; the rest are drawn as they are
 *  reached. */
const DRAW_AHEAD = 400;

export interface RowAnchor {
  /** The row's newest and oldest second. */
  top: number;
  bottom: number;
  /** The row's events. */
  ids: readonly string[];
  /** A group that is one row: its events read so far, by id. */
  holds?: ReadonlyMap<string, number>;
  /** What the strip's line states with the row at the line. */
  place: PanePlace;
  /** An open group's members, by event id. */
  times?: Map<string, number>;
  placeOf?: (id: string) => PanePlace;
  find: () => HTMLElement | null;
}

/** The row the reader was at: the chosen one where it is in the window, else
 *  the first under the docked strip. */
interface LeftAt {
  card: string;
  event: string;
  /** Its group's lowest event number, where it is in one. */
  group: number | null;
}
/** `keepChosen`: the chosen row stays though it is out of view (a window
 *  widened back beside the pane). */
function leftAt(keepChosen = false): LeftAt | null {
  const strip = document.querySelector("[data-pane-strip]")?.getBoundingClientRect();
  const dock = document.querySelector("[data-pane-dock]")?.getBoundingClientRect();
  if (!strip || !dock) return null;
  const inView = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.top >= strip.bottom - 1 && r.top < window.innerHeight;
  };
  const chosen = document.querySelector<HTMLElement>("[data-pane-list] [data-pane-at]");
  let el = chosen && (keepChosen || inView(chosen)) ? chosen : null;
  // Over the docked strip the list is at today.
  if (!el && dock.top < strip.top - 1)
    el = [...document.querySelectorAll<HTMLElement>("[data-pane-list] [data-pane-card]")].find(inView) ?? null;
  if (!el || el.hasAttribute("data-pane-today")) return null;
  const card = el.dataset.paneCard ?? "";
  const lo = el.closest("[data-group-frame]")?.querySelector<HTMLElement>("[data-group-lo]")?.dataset.groupLo;
  return {
    card,
    event: el.closest<HTMLElement>("[data-event-id]")?.dataset.eventId ?? card,
    group: lo == null ? null : Number(lo),
  };
}

export function usePaneScroll<R>({
  rows,
  rowAnchor,
  drawn,
  draw,
  placed,
  gapPast,
  filterKey = null,
  keepChosen = false,
}: {
  rows: R[];
  rowAnchor: (row: R) => RowAnchor;
  drawn: number;
  draw: (n: number) => void;
  /** The list is read by place, so rows can be missing past the last. */
  placed?: PlacedTimeline;
  /** The gap next to a row on its older or newer side, where a step reads it. */
  gapPast?: (i: number, dir: -1 | 1) => PlaceGap | null;
  /** Names the filters in force. */
  filterKey?: string | null;
  /** "Group like events": this list's place in it is kept with the rows. */
  grouping?: boolean;
  /** Where the list turns synced, the chosen row stays though out of view. */
  keepChosen?: boolean;
}) {
  const pane = useEventPane();
  const live = useRef({ rows, rowAnchor, drawn, draw, placed, gapPast });
  live.current = { rows, rowAnchor, drawn, draw, placed, gapPast };
  const remeasure = useRef<() => void>(() => {});
  const hold = useRef<() => void>(() => {});
  const goOn = useRef<() => void>(() => {});
  const dropWait = useRef<() => void>(() => {});
  const on = pane != null && rows.length > 0;
  // Where "Sync timeline" goes on, the row the reader was at stays: read before
  // the list draws the new way.
  const was = useRef(false);
  const left = useRef<LeftAt | null>(null);
  if (on && !was.current) left.current = pane.still ? null : leftAt(keepChosen);
  // Written once a render commits, so one run twice or thrown away reads the same.
  useEffect(() => {
    was.current = on;
  }, [on]);

  useEffect(() => {
    if (!pane || !on) return;
    if (pane.still) {
      const a = live.current.rowAnchor(live.current.rows[0]);
      const card = a.find()?.querySelector<HTMLElement>("[data-pane-card]");
      card?.setAttribute("data-pane-at", "");
      pane.set({ at: a.place, card: card?.dataset.paneCard ?? null, events: a.ids });
      return;
    }
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let map: PaneMap | null = null;
    let cards: HTMLElement[] = [];
    let events: (readonly string[])[] = [];
    let places: PanePlace[] = [];
    // The row a step is scrolling to, so quick presses add up.
    let aim: number | null = null;
    let aimed = 0;
    let offset = 0;
    let line = 0;
    // An open group drew other members since the rows were measured.
    let stale = false;
    let at: HTMLElement | null = null;
    // The rows over each card, back to the card before it: a note stands
    // between two cards and holds no place.
    let over: HTMLElement[][] = [];
    let above: HTMLElement[] = [];
    let lead: "scroll" | "drag" = "scroll";
    let down = false;
    let held = false;
    // A drag begun before the strip docks moves the page on release only, so
    // the strip stays under the pointer.
    let owed: number | null = null;
    let wanted: number | null = null;
    // The event whose row the page goes back to where the list changed round
    // it, and how far past that row's place the page stood.
    let kept: string | null = null;
    // The row chosen was a group, which now stands as its events.
    let regrouped = false;
    let into = 0;
    // The page's scroll before the list changed: the rows can have moved it
    // since (near-rows.tsx).
    let seen = window.scrollY;
    // The row brought to the line, until the reader scrolls: its card, an
    // event of it for when its card is gone, the scroll that puts it at the
    // line, and whether that scroll is still running.
    // `group`: its group's lowest number, where the list has yet to draw it.
    // `until`: how long the page goes on to it.
    let stay: {
      card: string;
      event: string;
      y: number | null;
      moving: boolean;
      group?: number | null;
      until?: number;
    } | null = left.current && {
      ...left.current,
      y: null,
      moving: false,
    };
    left.current = null;
    let stopped = 0;
    let stopping = 0;
    let frame = 0;
    let rest = 0;
    let quiet = 0;
    // A step that waits for rows not yet read or drawn.
    let waiting: (() => void) | null = null;
    const reads = readWait(() => live.current.placed?.gaps);
    /** The step under way is one that waited. */
    let going = false;
    // The gap a step last read into: one a read leaves as it was is
    // not read again on its own.
    let opened: string | null = null;
    // Set where the page has gone to a gap a step could not read past: the
    // row chosen stays until a scroll after this moment, which is the reader's.
    let peek = 0;
    let showing = 0;
    // A step's or a jump's wait for an open group's members: the next thing
    // asked of the list drops it.
    const waits = groupWaits();
    // A part of a group a step was shown, that did not load.
    let shown: string | null = null;
    // A drag to a day whose members are not drawn or read: they are once it is
    // let go.
    let ahead: number | null = null;
    let width = window.innerWidth;
    const keep: { day: number | null; until: number } = { day: null, until: 0 };

    const measure = () => {
      stale = false;
      const to = aim == null ? undefined : cards[aim];
      const strip = document.querySelector<HTMLElement>("[data-pane-strip]");
      const dock = document.querySelector<HTMLElement>("[data-pane-dock]");
      if (!strip || !dock) return;
      const y = window.scrollY;
      const stick = parseFloat(getComputedStyle(strip).top) || 0;
      const list = document.querySelector("[data-pane-list]");
      line = (list && parseFloat(getComputedStyle(list, "::before").height)) || 0;
      offset = stick + strip.offsetHeight + line;
      const found: PaneRow[] = [];
      cards = [];
      events = [];
      places = [];
      const { rows, rowAnchor, drawn } = live.current;
      const notes = noteCards();
      const under = (seat: number) => {
        for (const n of notes.filter((n) => n.seat === seat)) {
          cards.push(n.el);
          events.push([]);
          places.push(n.place);
          found.push({ y: n.el.getBoundingClientRect().top + y, top: n.day, bottom: n.day });
        }
      };
      under(-1);
      for (const [i, row] of rows.slice(0, drawn).entries()) {
        const a = rowAnchor(row);
        const el = a.find();
        if (!el) continue;
        const own = [...el.querySelectorAll<HTMLElement>("[data-pane-card]")];
        own.forEach((c, i) => {
          const id =
            i > 0 || c.closest("[data-group-members]")
              ? c.closest<HTMLElement>("[data-event-id]")?.dataset.eventId
              : undefined;
          const ts = id != null ? a.times?.get(id) : undefined;
          cards.push(c);
          events.push(id != null ? [id] : a.ids);
          places.push((id != null && a.placeOf?.(id)) || a.place);
          found.push({
            y: c.getBoundingClientRect().top + y,
            top: utcDay(ts ?? a.top),
            bottom: utcDay(ts ?? a.bottom),
          });
        });
        under(i);
      }
      // The row a step goes to can stand further on in the rows drawn now.
      if (to && cards[aim!] !== to) aim = cards.includes(to) ? cards.indexOf(to) : null;
      let from = 0;
      const all = list ? [...list.querySelectorAll<HTMLElement>(".spine-row")] : [];
      over = cards.map((c) => {
        const i = all.indexOf(c, from);
        const was = all.slice(from, Math.max(from, i));
        if (i >= 0) from = i;
        return was;
      });
      const y0 = dock.getBoundingClientRect().top + y - stick + offset;
      map = paneMap(y0, utcDay(Date.now() / 1000), found);
      tail(map.rows.at(-1)?.y);
    };

    /** The room under the list that lets its last row reach the line, what
     *  stands below on the page counted towards it, with the pane whole
     *  beside that row: the grid's end would push it up under the strip. */
    const tail = (last: number | undefined) => {
      const list = document.querySelector<HTMLElement>("[data-pane-list]");
      const grid = list?.parentElement;
      if (!list || !grid || last == null) return;
      const y = window.scrollY;
      const had = parseFloat(getComputedStyle(list).paddingBottom) || 0;
      const below = document.documentElement.scrollHeight - (grid.getBoundingClientRect().bottom + y);
      const ends = list.getBoundingClientRect().bottom + y - had;
      const side = pane.get().place === "side";
      const tall = (sel: string) => grid.querySelector<HTMLElement>(sel)?.offsetHeight ?? 0;
      const beside = side ? tall("[data-event-pane]") + tall("[data-pane-base]") : 0;
      const reach = last - offset + window.innerHeight - below;
      const want = Math.max(0, Math.ceil(Math.max(reach, last - line + beside) - ends));
      if (Math.abs(want - had) >= 1) list.style.setProperty("--pane-tail", `${want}px`);
    };

    // Over the first row the list is at today, which has a row of its own.
    const todayRow = () => document.querySelector<HTMLElement>("[data-pane-today]");
    /** The gap the history opens in, where it can be read. */
    const openingGap = () => {
      const { placed } = live.current;
      return placed && !placed.tooLong ? (placed.gaps.find((g) => g.lo === 1) ?? null) : null;
    };
    /** Events newer than the list are not loaded, and cannot be. */
    const shut = () => {
      const { placed } = live.current;
      return placed?.tooLong === true && placed.gaps.some((g) => g.hi === placed.total);
    };
    const mark = (row: number) => {
      const next = (row < 0 ? todayRow() : cards[row]) ?? null;
      const ducks = over[row] ?? [];
      if (ducks.length !== above.length || ducks.some((el, i) => el !== above[i])) {
        above.forEach((el) => el.removeAttribute("data-pane-above"));
        ducks.forEach((el) => el.setAttribute("data-pane-above", ""));
        above = ducks;
      }
      if (next !== at || (next && !next.hasAttribute("data-pane-at"))) {
        at?.removeAttribute("data-pane-at");
        next?.setAttribute("data-pane-at", "");
        at = next;
      }
      const place = places[row] ?? null;
      const was = pane.get().at;
      if (!samePlace(place, was)) pane.set({ at: place });
      const { drawn, rows: all, gapPast } = live.current;
      // A group whose oldest members are not read ends the list at its summary.
      const foot = drawn >= all.length ? cards.at(-1) : undefined;
      const part = foot != null && !endsList(foot);
      const end = row >= 0 && foot != null && cards[row] === (part ? headOf(foot) : foot);
      const older = openingGap() != null;
      pane.set({
        // Back from today stands a gap that cannot be read.
        oldest:
          (row < 0 && todayRow() != null && shut()) || (end && !part && !(older && gapPast?.(all.length - 1, -1))),
        opening: end && !part && !older,
        stopped: row === 0 && shut(),
        newest: row < 0 || (row === 0 && !todayRow()),
      });
      window.clearTimeout(rest);
      const id = row < 0 ? TODAY_CARD : next?.dataset.paneCard;
      if (id && pane.get().card !== id)
        rest = window.setTimeout(() => pane.set({ card: id, events: events[row] ?? [] }), REST_MS);
    };

    // Attributes on the page's root, written as they change: whether the strip
    // is docked, and whether the reader's hand is what scrolls it.
    let hand = false;
    let momentum = 0;
    const flags = () => {
      const root = document.documentElement;
      const on = docked();
      if (root.hasAttribute("data-pane-docked") !== on) root.toggleAttribute("data-pane-docked", on);
      if (root.hasAttribute("data-pane-snap") !== (on && hand)) root.toggleAttribute("data-pane-snap", on && hand);
    };
    const read = () => {
      frame = 0;
      flags();
      if (stale) measure();
      if (!map || lead === "drag" || peek > 0 || strayed()) return;
      const got = paneAt(map, window.scrollY + offset);
      pane.setGlide(got && got.day < map.today ? got.day : null, "scroll");
      mark(got?.row ?? (todayRow() ? -1 : 0));
    };
    const later = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };

    const docked = () => map != null && window.scrollY + offset >= map.y0 - 1;
    let again = 0;
    const goTo = (y: number, smooth: boolean) => {
      peek = 0;
      hand = false;
      momentum = performance.now() + MOMENTUM_MS;
      flags();
      const by = y - offset;
      const far = Math.abs(by - window.scrollY) > 4 * window.innerHeight;
      cancelAnimationFrame(again);
      if (smooth && !still.matches && !far) return window.scrollTo({ top: by, behavior: "smooth" });
      window.scrollTo({ top: by, behavior: "instant" });
      seen = window.scrollY;
      // A scroll this one breaks off moves the page once more after it. The row
      // can have moved since, and the page with it (event-pane.tsx, `PaneSplit`).
      again = requestAnimationFrame(() => {
        const top = stay?.y ?? by;
        if (Math.abs(window.scrollY - top) >= 1) window.scrollTo({ top, behavior: "instant" });
      });
    };
    /** Once the scroll to the row has ended: a page that moves on is given
     *  another turn, and one that stopped short of the row, where rows were
     *  drawn on its way, goes on to it. */
    const stop = (was: number | null) => {
      window.clearTimeout(stopped);
      cancelAnimationFrame(stopping);
      stopped = window.setTimeout(() => {
        // In a frame, where the page's scroll is up to date.
        stopping = requestAnimationFrame(() => {
          if (!stay?.moving) return;
          if (window.scrollY !== was) return stop(window.scrollY);
          if (short()) return stop(null);
          stay.moving = false;
          later();
        });
      }, STOP_MS);
    };
    /** Sends the page on to the row it goes to, where it stands short of it.
     *  With a button held (a drag of the page's scrollbar) it does not. */
    const short = (): boolean => {
      if (!stay || down || performance.now() > (stay.until ?? 0)) return false;
      measure();
      const j = stayCard();
      if (!map || j < 0) return false;
      stay.y = map.rows[j].y - offset;
      const end = document.documentElement.scrollHeight - window.innerHeight;
      if (Math.abs(window.scrollY - Math.max(0, Math.min(end, stay.y))) <= 2) return false;
      goTo(map.rows[j].y, true);
      return true;
    };
    const stayAt = (i: number) => {
      if (!map || !cards[i]) return;
      const card = cards[i].dataset.paneCard ?? "";
      stay = {
        card,
        event: events[i]?.[0] ?? card,
        y: map.rows[i].y - offset,
        moving: true,
        until: performance.now() + GROUP_WAIT_MS,
      };
      goTo(map.rows[i].y, true);
      stop(null);
    };
    /** Lets the row go. A scroll on its way there stops where it is: Chrome
     *  would run it to its end over the reader's wheel. */
    const drop = () => {
      const moving = stay?.moving;
      stay = null;
      if (moving) window.scrollTo({ top: window.scrollY, behavior: "instant" });
    };
    const stayCard = () => {
      const { card, event } = stay ?? {};
      const i = cards.findIndex((c) => c.dataset.paneCard === card);
      return i >= 0 ? i : events.findIndex((ids) => event != null && ids.includes(event));
    };
    /** Whether the row left the line by the page's layout, which `remeasure`
     *  makes good. Where the row stands as it did, the reader scrolled, by
     *  whatever means, and the row is let go. */
    const strayed = () => {
      if (!stay || stay.moving || stay.y == null || Math.abs(window.scrollY - stay.y) <= 2) return false;
      const el = cards[stayCard()];
      if (el?.isConnected && Math.abs(el.getBoundingClientRect().top + window.scrollY - offset - stay.y) > 2) {
        remeasure.current();
        return true;
      }
      stay = null;
      return false;
    };
    /** Draws the rows down to a day first, where they are not yet drawn. */
    const reach = (day: number | null): boolean => {
      const { rows, rowAnchor, drawn, draw } = live.current;
      if (day == null || drawn >= rows.length) return true;
      const i = rows.findIndex((r) => utcDay(rowAnchor(r).bottom) <= day);
      const need = i < 0 ? rows.length : i + 10;
      if (need <= drawn) return true;
      wanted = day;
      draw(Math.min(rows.length, need));
      return false;
    };
    const release = () => {
      window.clearTimeout(quiet);
      quiet = window.setTimeout(() => {
        if (!held) lead = "scroll";
      }, 150);
    };

    /** Draws and reads an open group's members down to a day, then takes the
     *  page there. */
    const reachIn = (day: number | null) => {
      const { rows, rowAnchor } = live.current;
      const row = day == null ? undefined : rows.find((r) => utcDay(rowAnchor(r).bottom) <= day);
      const lost = shown != null && isLost(shown) ? shown : null;
      const next = row ? stopAtDay(rowAnchor(row).find(), day!, lost) : null;
      if (!next) return;
      if (down) {
        ahead = day;
        return;
      }
      const mine = waits.next();
      const got =
        "i" in next
          ? drawMember(next, mine).then((ok) => (ok ? null : (false as const)))
          : passStop(next.stop, next.dir, mine);
      void got.then((name) => {
        if (mine.aborted || name === false) return;
        if (name) return showGap(name);
        measure();
        pane.seek(day, "scroll");
      });
    };
    pane.seek = (day, how, card) => {
      if (card) return pane.seekCard(card);
      if (stale) measure();
      if (!map) return;
      waits.drop();
      ahead = null;
      drop();
      const to = paneY(map, day ?? map.today);
      if (how === "scroll") {
        lead = "scroll";
        if (reach(day)) {
          goTo(to.y, true);
          reachIn(day);
        } else waiting = () => reachIn(day);
        return;
      }
      lead = "drag";
      hand = false;
      flags();
      // A key on the slider holds nothing.
      held = down;
      const now = day == null || day >= map.today;
      pane.setGlide(now ? null : day, "drag");
      if (!reach(day)) return;
      mark(now && todayRow() ? -1 : to.row);
      if (docked() || !held) goTo(to.y, false);
      else owed = day ?? map.today;
      reachIn(day);
      if (!held) release();
    };
    pane.seekCard = (id) => {
      if (stale) measure();
      const i = cards.findIndex((c) => c.dataset.paneCard === id);
      if (!map || i < 0) return;
      waits.drop();
      lead = "scroll";
      stayAt(i);
    };

    pane.land = (id) => {
      waits.drop();
      stay = { card: id, event: id, y: null, moving: false };
      lead = "scroll";
      remeasure.current();
    };
    const aimFor = (i: number | null) => {
      aim = i;
      window.clearTimeout(aimed);
      if (i != null) aimed = window.setTimeout(() => (aim = null), AIM_MS);
    };
    /** A gap a step could not read past comes into view, once the list is laid
     *  out: its row says so, with Try again. The pane keeps its event. */
    const showGap = (name: string) => {
      cancelAnimationFrame(showing);
      const was = at;
      showing = requestAnimationFrame(() => {
        showing = requestAnimationFrame(() => {
          const row = document.querySelector(`[data-timeline-gap="${name}"]`) ?? groupPart(name);
          shown = name;
          if (!row || at !== was || waiting || down) return;
          const top = offset - line;
          const r = edgeOf(row.getBoundingClientRect(), top, window.innerHeight);
          if (r.top >= top && r.bottom <= window.innerHeight) return;
          stay = null;
          goTo(r.top + window.scrollY + line, true);
          peek = performance.now() + SETTLE_MS;
        });
      });
    };
    pane.step = (dir) => {
      if (stale) measure();
      if (!map) return;
      const peeked = peek > 0 && at ? cards.indexOf(at) : -1;
      peek = 0;
      const { rows } = map;
      if (rows.length === 0) return;
      const { rows: all, drawn, draw, placed, gapPast } = live.current;
      /** The step goes on once the rows a read brings are in the list. */
      const after = (got: Promise<boolean>) => {
        const on = () => pane.step(dir);
        waiting = on;
        if (opened) reads.start(on, opened, got, () => waiting === on && goOn.current());
        void got.then((ok) => {
          if (ok || waiting !== on) return;
          waiting = null;
          if (opened) showGap(opened);
        });
      };
      /** Reads into a gap. One that a read left as it was is not read again on
       *  its own: the step goes nowhere. */
      const readOn = (gap: PlaceGap, from: "newer" | "older") => {
        const name = `${gap.lo}-${gap.hi}`;
        if (going && name === opened) return showGap(name);
        opened = name;
        if (placed) after(placed.readOn(gap, from));
      };
      waiting = null;
      const mine = waits.next();
      const lost = shown != null && isLost(shown) ? shown : null;
      shown = null;
      if (dir === "oldest") {
        const first = openingGap();
        const name = first && `${first.lo}-${first.hi}`;
        const again = going && name === opened;
        opened = name;
        if (placed && first && !again) return after(placed.readDay(first, utcDay(first.from ?? 0)));
        // Rows not yet drawn are drawn by the seek.
        if (drawn < all.length) pane.seek(rows[rows.length - 1].bottom - 1e6, "scroll");
        else {
          lead = "scroll";
          const foot = cards[rows.length - 1];
          const way = oldestWay(at, lost);
          if (way && "stop" in way)
            return void passStop(way.stop, 1, mine).then((name) => {
              if (mine.aborted || name === false) return;
              if (name) return showGap(name);
              measure();
              pane.step("oldest");
            });
          // Where its group's oldest members are not read, its summary.
          stayAt(way ? cards.indexOf(way.card) : endsList(foot) ? rows.length - 1 : cards.indexOf(headOf(foot)));
        }
        return;
      }
      const y = window.scrollY + offset;
      const next = rows.findIndex((r) => r.y > y + 2);
      // With no row for today (a closed position), the pane shows the first row from above the list.
      const below = next === 0 && at != null && at === cards[0] && !todayRow() ? Math.min(1, rows.length - 1) : next;
      const last = rows.length - 1;
      // The row the list is on its way to counts as reached.
      const own = stay ? stayCard() : -1;
      const from = aim ?? (stay?.moving && own >= 0 ? own : peeked >= 0 ? peeked : null);
      const to =
        from != null ? from - dir : dir < 0 ? (below < 0 ? last : below) : rows.findLastIndex((r) => r.y < y - 2);
      // Back from today, the events newer than the list are read first.
      if (dir === -1 && from == null && at != null && at === todayRow() && placed) {
        if (shut()) return;
        const newer = placed.gaps.find((g) => g.hi === placed.total);
        if (newer) return readOn(newer, "newer");
      }
      // On to today, too.
      if (dir === 1 && placed && (from == null ? to < 0 && at != null && at === cards[0] : from === 0)) {
        if (shut()) return;
        const newer = placed.gaps.find((g) => g.hi === placed.total);
        if (newer) return readOn(newer, "older");
      }
      // The members of an open group in the step's way are drawn or read first,
      // and the step goes on from the row it was at.
      // With no row under the line the list is at its last one.
      const here = cards[from ?? (dir === 1 ? to + 1 : below < 0 ? last : to - 1)];
      const stop = here?.isConnected
        ? stopNext(here, dir, lost)
        : dir === -1 && to === 0
          ? stopAtEnd("newest", lost)
          : null;
      if (stop)
        return void passStop(stop, dir, mine).then((name) => {
          if (mine.aborted || name === false) return;
          if (name) return showGap(name);
          measure();
          const now = cards.indexOf(here);
          if (now >= 0) aimFor(now);
          pane.step(dir);
        });
      // Past the last row drawn, more are drawn or read first.
      if (dir === -1 && (from ?? (own >= 0 ? own : at ? cards.indexOf(at) : -1)) === last) {
        if (drawn < all.length) {
          waiting = () => pane.step(-1);
          return draw(Math.min(all.length, drawn + 10));
        }
        const gap = gapPast?.(all.length - 1, -1);
        if (placed && gap) return readOn(gap, "newer");
      }
      const i = Math.max(-1, Math.min(rows.length - 1, to));
      aimFor(i);
      lead = "scroll";
      if (i >= 0) return stayAt(i);
      stay = null;
      goTo(map.y0, true);
    };

    // The list's rows changed (a filter): the page keeps its date.
    hold.current = () => {
      aim = null;
      const goal = stay ? cards[stayCard()] : at;
      regrouped = goal != null && !goal.isConnected && goal.closest('[data-group-frame="whole"]') != null;
      if (stay && !regrouped) {
        const { event } = stay;
        const { rows, rowAnchor } = live.current;
        if (rows.some((r) => rowAnchor(r).ids.includes(event))) return;
      }
      drop();
      const { day } = pane.glide();
      const row = at ? cards.indexOf(at) : -1;
      const ids = events[row];
      const { rows, rowAnchor } = live.current;
      if (day == null || lead !== "scroll") return;
      wanted = day;
      const now = ids && rows.map((r) => rowAnchor(r).ids).find((r) => r.includes(ids[0]));
      if (!ids || !now) return;
      kept = ids[0];
      // Runs that became events, or events runs, have no such place in them.
      into = now.length === ids.length && map ? seen + offset - map.rows[row].y : 0;
    };
    goOn.current = () => {
      if (reads.holds(waiting)) return;
      const then = waiting;
      waiting = null;
      going = true;
      then?.();
      going = false;
    };
    // The filters changed: a step or a jump still waiting is not taken.
    dropWait.current = () => {
      waits.drop();
      waiting = null;
      ahead = null;
    };
    remeasure.current = () => {
      if (kept != null) {
        const { rows, rowAnchor, drawn, draw } = live.current;
        const i = rows.findIndex((r) => rowAnchor(r).ids.includes(kept!));
        if (i >= drawn) return draw(Math.min(rows.length, i + 10));
        measure();
        const j = events.findIndex((ids) => ids.includes(kept!));
        kept = null;
        if (map && j >= 0) {
          wanted = null;
          mark(j);
          goTo(map.rows[j].y + into, false);
          return;
        }
      }
      if (stay) {
        const { event, group } = stay;
        const { rows, rowAnchor, drawn, draw } = live.current;
        const i = rows.findIndex((r) => {
          const a = rowAnchor(r);
          return a.ids.includes(event) || (group != null && a.place?.lo === group);
        });
        if (i >= drawn) return draw(Math.min(rows.length, i + 10));
        measure();
        const j = stayCard();
        if (map && j >= 0) {
          wanted = null;
          const y = map.rows[j].y - offset;
          const moved = stay.y == null || Math.abs(y - stay.y) >= 1;
          stay.y = y;
          // A scroll on its way to the row goes on to where the row now is.
          if (stay.moving ? moved : Math.abs(window.scrollY - y) >= 1) goTo(map.rows[j].y, stay.moving);
          if (!stay.moving) mark(j);
          later();
          return;
        }
        drop();
      }
      if (keep.day != null && performance.now() < keep.until) wanted = keep.day;
      if (wanted != null && !reach(wanted)) return;
      measure();
      if (wanted != null && map) {
        const day = wanted;
        const to = paneY(map, day);
        wanted = null;
        mark(to.row);
        goTo(to.y, false);
        if (regrouped) reachIn(day);
        regrouped = false;
        return;
      }
      later();
    };

    const onScroll = () => {
      seen = window.scrollY;
      if (aim != null) aimFor(aim);
      if (peek > 0 && performance.now() > peek) peek = 0;
      if (lead === "drag") {
        if (!held) release();
        return;
      }
      // The reader's own scroll (a drag of the scrollbar, find in page) lets the
      // row go before a group draws members, which would bring the page back.
      strayed();
      later();
    };
    const take = (e: Event) => {
      if (held) return;
      // A press on a step keeps its target.
      if (!(e.target instanceof Element && e.target.closest("[data-flow-controls]"))) aim = null;
      keep.until = 0;
      waiting = null;
      waits.drop();
      ahead = null;
      peek = 0;
      lead = "scroll";
      owed = null;
    };
    // The reader's scroll lets the row go. A part of the pane that scrolls by
    // itself keeps it; where the page moves too, `strayed` sees that.
    const letGo = (e: Event) => {
      cancelAnimationFrame(again);
      if (!stay) return;
      const pane = e.target instanceof Element ? e.target.closest("[data-event-pane]") : null;
      for (let el = pane && (e.target as Element); el && el !== pane?.parentElement; el = el.parentElement)
        if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) return;
      drop();
    };
    const onHand = (e: Event) => {
      take(e);
      if (e.type === "wheel") letGo(e);
      const now = performance.now();
      if (e.type === "wheel" && now < momentum) momentum = now + MOMENTUM_MS;
      else if (!held) hand = true;
    };
    const onKey = (e: KeyboardEvent) => {
      take(e);
      const typed = e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]");
      if (SCROLL_KEYS.has(e.key) && !typed) letGo(e);
      hand = false;
      flags();
    };
    // A row the Tab key reaches in the fade comes to the line.
    const onFocus = (e: FocusEvent) => {
      if (!map || !(e.target instanceof Element) || !e.target.matches("[data-pane-list] :focus-visible")) return;
      const row = e.target.closest(".spine-row");
      const y = row ? row.getBoundingClientRect().top + window.scrollY : Infinity;
      if (!docked() || y >= window.scrollY + offset - 1) return;
      const i = cards.findIndex((c) => c === row);
      if (i >= 0) return stayAt(i);
      stay = null;
      goTo(y, true);
    };
    const onDown = () => {
      down = true;
    };
    const onUp = () => {
      down = false;
      if (ahead != null) {
        const day = ahead;
        held = false;
        owed = null;
        return pane.seek(day, "scroll");
      }
      if (!held) return;
      held = false;
      if (owed != null && map) {
        const to = paneY(map, owed);
        owed = null;
        goTo(to.y, true);
        window.clearTimeout(quiet);
        quiet = window.setTimeout(() => (lead = "scroll"), 900);
        return;
      }
      release();
    };

    // An open group draws the members near the window as the page moves.
    const onGroup = () => {
      stale = true;
      if (stay) remeasure.current();
      else later();
    };
    document.addEventListener(GROUP_LIST_EVENT, onGroup);

    remeasure.current();
    const ro = new ResizeObserver(() => remeasure.current());
    for (const sel of ["[data-pane-list]", "[data-event-pane]", "[data-pane-strip]", "body"]) {
      const el = document.querySelector(sel);
      if (el) ro.observe(el);
    }
    // A new width lays the page out again, in more than one step: it keeps
    // its date until that settles. A new height alone (a phone's address bar)
    // moves nothing.
    const onResize = () => {
      if (window.innerWidth !== width) {
        const { day } = pane.glide();
        if (performance.now() > keep.until) keep.day = lead === "scroll" ? day : null;
        keep.until = performance.now() + SETTLE_MS;
        width = window.innerWidth;
      }
      remeasure.current();
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("wheel", onHand, { passive: true });
    window.addEventListener("touchstart", onHand, { passive: true });
    window.addEventListener("touchmove", letGo, { passive: true });
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("focusin", onFocus);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      waits.drop();
      stay = null;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(again);
      cancelAnimationFrame(stopping);
      cancelAnimationFrame(showing);
      window.clearTimeout(rest);
      window.clearTimeout(quiet);
      window.clearTimeout(aimed);
      window.clearTimeout(stopped);
      ro.disconnect();
      document.removeEventListener(GROUP_LIST_EVENT, onGroup);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", onHand);
      window.removeEventListener("touchstart", onHand);
      window.removeEventListener("touchmove", letGo);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("focusin", onFocus);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      at?.removeAttribute("data-pane-at");
      above.forEach((el) => el.removeAttribute("data-pane-above"));
      document.documentElement.removeAttribute("data-pane-docked");
      document.documentElement.removeAttribute("data-pane-snap");
      pane.seek = () => {};
      pane.seekCard = () => {};
      pane.step = () => {};
      pane.land = () => {};
      goOn.current = () => {};
      dropWait.current = () => {};
      // A list with no rows holds no place: the page is at today.
      pane.setGlide(null, "scroll");
      pane.set({
        card: null,
        tx: null,
        events: [],
        at: null,
        oldest: false,
        opening: false,
        stopped: false,
        newest: true,
      });
    };
  }, [pane, on]);

  useLayoutEffect(() => dropWait.current(), [filterKey]);
  // A filter or a new batch of rows is a new list.
  useLayoutEffect(() => {
    if (on) hold.current();
  }, [on, rows]);
  useLayoutEffect(() => {
    if (!on) return;
    remeasure.current();
    goOn.current();
  }, [on, rows, drawn]);
}

/** Draws the rows ahead while the page is idle, so a scroll or a drag meets
 *  them drawn. */
export function useRowsAhead(count: number, drawn: number, draw: (n: number) => void) {
  useEffect(() => {
    if (drawn >= Math.min(count, DRAW_AHEAD)) return;
    const go = () => draw(Math.min(count, DRAW_AHEAD, drawn * 2));
    if (!("requestIdleCallback" in window)) {
      const t = setTimeout(go, 500);
      return () => clearTimeout(t);
    }
    const t = requestIdleCallback(go, { timeout: 3000 });
    return () => cancelIdleCallback(t);
    // `draw` is the caller's state setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, drawn]);
}
