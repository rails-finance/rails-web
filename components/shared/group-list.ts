// An open group's list as the page's steps and jumps read it. A group may
// draw only its members near the window, and hold only some of them, so what
// stands between two cards can be members not drawn or not read. A step or a
// jump draws or reads those first, and stops where it cannot.

import { useCallback, useRef } from "react";
import { utcDay } from "@/components/shared/flow-day-mark";

/** Sent up from a group's list each time what it draws or holds changes. */
export const GROUP_LIST_EVENT = "group-list";
/** Sent to a part of a group whose read a step or a jump gave up on: the part
 *  then says it did not load. */
export const GROUP_LATE_EVENT = "group-late";
/** How long a step or a jump waits for a group's events. */
export const GROUP_WAIT_MS = 15_000;

/** What a group's list answers for the members it does not draw. */
export interface GroupList {
  /** Draws the member at `i` of the list. */
  draw: (i: number) => void;
  isDrawn: (i: number) => boolean;
  /** Each row's moment, newest first; null for a row that is no member. */
  times: () => readonly (number | null)[];
}

const lists = new WeakMap<Element, GroupList>();

/** Names a list's own answers to its element. */
export function registerGroupList(el: Element, list: GroupList): () => void {
  lists.set(el, list);
  return () => {
    if (lists.get(el) === list) lists.delete(el);
  };
}

const LIST = "[data-group-members]";
/** Members not drawn, or not read. */
const STOP = `${LIST} > [data-row-stand], [data-group-page]`;

const isStop = (el: Element) => el.matches(STOP);
/** A part of a group that could not be read, by its name. */
export const groupPart = (name: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-group-page-of="${CSS.escape(name)}"]`);
export const partName = (el: Element): string => el.getAttribute("data-group-page-of") ?? "";

/** What stands next to a card in the list, older (-1) or newer (1): the next
 *  card, or what is in its way. `past` is a part to go past. */
export function nextInList(at: HTMLElement, dir: -1 | 1, past: string | null): HTMLElement | null {
  const list = at.closest("[data-pane-list]") ?? document;
  const all = [...list.querySelectorAll<HTMLElement>(`[data-pane-card], ${STOP}`)].filter(
    (el) => el.closest("[data-group-collected]") == null && !(past && partName(el) === past),
  );
  const i = all.indexOf(at);
  return i < 0 ? null : (all[i - dir] ?? null);
}

/** The part of a group's place to bring into view, with its words: the end
 *  nearest the window where it is taller than the window. */
export function edgeOf(r: DOMRect, top: number, bottom: number): DOMRect {
  if (r.height <= bottom - top) return r;
  const y = Math.min(Math.max(r.top, top), r.bottom - EDGE);
  return new DOMRect(r.x, y, r.width, EDGE);
}
const EDGE = 120;

/** What stands at an end of the list before any card: a group's events not
 *  drawn or read. */
export function stopAtEnd(end: "newest" | "oldest", past: string | null): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>(`[data-pane-list] :is([data-pane-card], ${STOP})`)].filter(
    (el) =>
      !el.hasAttribute("data-pane-today") &&
      el.closest("[data-group-collected]") == null &&
      !(past && partName(el) === past),
  );
  const el = end === "newest" ? all[0] : all.at(-1);
  return el && isStop(el) ? el : null;
}

/** What stands first in a group's place: its newest card, or what is to be
 *  drawn or read for it. */
export function firstInGroup(group: Element | null): { stop: HTMLElement } | { card: HTMLElement } | null {
  const el = group?.querySelector<HTMLElement>(`[data-pane-card], ${STOP}`);
  return el ? (isStop(el) ? { stop: el } : { card: el }) : null;
}

/** Where a step to the oldest event goes, from `at`: what is to be drawn or read
 *  for it, or the oldest event the page holds. A group's older events are read
 *  a page at a press, once the list is at the end of those it holds. Null
 *  where its last row is the oldest. */
export function oldestWay(
  at: Element | null,
  past: string | null,
): { stop: HTMLElement } | { card: HTMLElement } | null {
  const stop = stopAtEnd("oldest", past);
  if (!stop || stop.dataset.groupPageSide == null) return stop && { stop };
  const last = nextInList(stop, 1, past);
  if (!last || last === at) return { stop };
  if (isStop(last)) return { stop: last };
  return last.closest("[data-group-members]") ? { card: last } : null;
}

/** What a step meets before the next card: members not drawn or read. `own`
 *  limits it to the card's own group, whose rest comes before anything that
 *  stands past the group. */
export function stopNext(at: HTMLElement, dir: -1 | 1, past: string | null, own = false): HTMLElement | null {
  const next = nextInList(at, dir, past);
  if (!next || !isStop(next)) return null;
  return own && !next.closest("[data-group-frame]")?.contains(at) ? null : next;
}

/** The next card in the card's own group. */
export function cardInGroup(at: HTMLElement, dir: -1 | 1, past: string | null): HTMLElement | null {
  const next = nextInList(at, dir, past);
  return next && !isStop(next) && at.closest("[data-group-frame]")?.contains(next) ? next : null;
}

/** Resolves to true once `is` answers yes, and to false where the wait was
 *  dropped (`drop`) or ran out. */
const changed = (is: () => boolean, drop: AbortSignal): Promise<boolean> =>
  new Promise((done) => {
    const end = (got: boolean) => {
      document.removeEventListener(GROUP_LIST_EVENT, see);
      drop.removeEventListener("abort", no);
      window.clearTimeout(late);
      done(got);
    };
    const see = () => is() && end(true);
    const no = () => end(false);
    const late = window.setTimeout(no, GROUP_WAIT_MS);
    if (drop.aborted) return no();
    document.addEventListener(GROUP_LIST_EVENT, see);
    drop.addEventListener("abort", no);
    see();
  });

/** A ref for a part of a group that is being read: `onLate` runs where a step
 *  or a jump gives up on it. */
export function useGroupLate(onLate?: () => void): (el: HTMLElement | null) => (() => void) | undefined {
  const run = useRef(onLate);
  run.current = onLate;
  return useCallback((el: HTMLElement | null) => {
    if (!el) return undefined;
    const give = () => run.current?.();
    el.addEventListener(GROUP_LATE_EVENT, give);
    return () => el.removeEventListener(GROUP_LATE_EVENT, give);
  }, []);
}

/** The waits of one page's steps and jumps, one at a time: `next` drops the
 *  one under way, `drop` leaves none. */
export function groupWaits(): { next: () => AbortSignal; drop: () => void } {
  let now = new AbortController();
  return {
    next: () => {
      now.abort();
      now = new AbortController();
      return now.signal;
    },
    drop: () => now.abort(),
  };
}

let pressing = false;
/** Whether the press being handled is a step's or a jump's, and not the
 *  reader's. */
export const isStepsPress = (): boolean => pressing;

/** Its events are not here: they did not load, or are still to come. */
const notHere = (part: HTMLElement | null | undefined): boolean =>
  part?.dataset.groupPage === "failed" || part?.dataset.groupPage === "waiting";

/** Draws or reads what stands in a step's way. Resolves to null once done, to
 *  the name of the part that did not load, or to false where the members did
 *  not come to be drawn. A wait dropped (`drop`) resolves to no use. */
export async function passStop(stop: HTMLElement, dir: -1 | 1, drop: AbortSignal): Promise<string | null | false> {
  const first = stop.getAttribute("data-row-stand");
  if (first != null) {
    const list = stop.parentElement && lists.get(stop.parentElement);
    const n = Number(stop.getAttribute("data-row-stand-of") ?? 1);
    list?.draw(Number(first) + (dir === -1 ? 0 : n - 1));
    return (await changed(() => !stop.isConnected, drop)) ? null : false;
  }
  const name = partName(stop);
  const left = stop.dataset.groupPageLeft;
  const button = stop.querySelector("button");
  // None to press, or not before the server's wait is over.
  const held = !button || button.getAttribute("aria-disabled") === "true";
  if (held && notHere(stop)) return name;
  if (button) {
    pressing = true;
    button.click();
    pressing = false;
    await changed(() => groupPart(name)?.dataset.groupPage !== "idle" && !notHere(groupPart(name)), drop);
  }
  const read = await changed(() => groupPart(name)?.dataset.groupPage !== "reading", drop);
  if (drop.aborted) return false;
  if (!read) {
    groupPart(name)?.dispatchEvent(new CustomEvent(GROUP_LATE_EVENT));
    return name;
  }
  const now = groupPart(name);
  // Its read was left before its turn, and is asked for again.
  if (!button && now?.dataset.groupPage === "idle") return passStop(now, dir, drop);
  return now && (notHere(now) || now.dataset.groupPageLeft === left) ? name : null;
}

/** Whether the last card of a list stands for its oldest event: a group with
 *  members under that card not drawn or read ends further on. */
export const endsList = (el: HTMLElement): boolean => stopNext(el, -1, null, true) == null;

/** The summary card of a card's group; the card where it has none. */
export const headOf = (el: HTMLElement): HTMLElement => {
  const first = el.closest("[data-group-frame]")?.querySelector<HTMLElement>("[data-pane-card]");
  return first && !first.closest("[data-group-members]") ? first : el;
};

/** What stands in the way of the last member by the end of `day` in a row's
 *  open group: members not read, or that member not drawn. Null where nothing
 *  does. `past` is a part to go past. */
export function stopAtDay(
  row: HTMLElement | null,
  day: number,
  past: string | null = null,
): { stop: HTMLElement; dir: -1 | 1 } | { i: number; el: HTMLElement } | null {
  const el = row?.querySelector<HTMLElement>(`[data-group-frame="open"] ${LIST}`);
  if (!el) return null;
  const parts = [...el.querySelectorAll<HTMLElement>(":scope > [data-group-page]")].filter(
    (p) => !past || partName(p) !== past,
  );
  // The group's first members are not read.
  if (parts[0] && parts[0].dataset.groupPageSide == null) return { stop: parts[0], dir: -1 };
  const list = lists.get(el);
  if (!list) return null;
  const times = list.times();
  const i = times.findIndex((t) => t != null && utcDay(t) <= day);
  const side = (s: string) => parts.find((p) => p.dataset.groupPageSide === s);
  const newest = times.findIndex((t) => t != null);
  const newer = side("newer");
  // A day's last event may be one not read, over the newest held.
  if (newer && i === newest) return { stop: newer, dir: 1 };
  if (i < 0) {
    // The part not read stands past the last member held.
    if (!list.isDrawn(times.length - 1)) return { i: times.length - 1, el };
    const older = side("older");
    return older ? { stop: older, dir: -1 } : null;
  }
  return list.isDrawn(i) ? null : { i, el };
}

/** Draws a member. Resolves to true once it is drawn or its list is gone. */
export async function drawMember(at: { i: number; el: HTMLElement }, drop: AbortSignal): Promise<boolean> {
  const list = lists.get(at.el);
  if (!list) return true;
  list.draw(at.i);
  return changed(() => lists.get(at.el) !== list || list.isDrawn(at.i), drop);
}

/** Whether a part that failed has nothing to ask again with. */
export const isLost = (name: string): boolean => {
  const el = groupPart(name);
  return el != null && el.querySelector("button") == null;
};
