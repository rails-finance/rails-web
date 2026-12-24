// An open group's list as the page's steps and jumps read it. A group may
// draw only its members near the window, and hold only some of them, so what
// stands between two cards can be members not drawn or not read. A step or a
// jump draws or reads those first, and stops where it cannot.

import { utcDay } from "@/components/shared/flow-day-mark";

/** Sent up from a group's list each time what it draws or holds changes. */
export const GROUP_LIST_EVENT = "group-list";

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
const STOP = `${LIST} > [data-row-stand], ${LIST} > [data-group-more], [data-group-page]`;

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

const changed = (is: () => boolean): Promise<void> =>
  new Promise((done) => {
    const see = () => {
      if (!is()) return;
      document.removeEventListener(GROUP_LIST_EVENT, see);
      done();
    };
    document.addEventListener(GROUP_LIST_EVENT, see);
    see();
  });

/** Draws or reads what stands in a step's way. Resolves to null once done, or
 *  to the name of the part that did not load. */
export async function passStop(stop: HTMLElement, dir: -1 | 1): Promise<string | null> {
  const first = stop.getAttribute("data-row-stand");
  if (first != null) {
    const list = stop.parentElement && lists.get(stop.parentElement);
    const n = Number(stop.getAttribute("data-row-stand-of") ?? 1);
    list?.draw(Number(first) + (dir === -1 ? 0 : n - 1));
    await changed(() => !stop.isConnected);
    return null;
  }
  if (stop.hasAttribute("data-group-more")) {
    const was = stop.parentElement?.getAttribute("data-group-members-drawn");
    const { parentElement: list } = stop;
    const held = list && lists.get(list);
    // From under the group, the member next to the row is its last.
    if (dir === 1 && held) held.draw(held.times().length - 1);
    else stop.querySelector("button")?.click();
    await changed(() => list?.getAttribute("data-group-members-drawn") !== was);
    return null;
  }
  const name = partName(stop);
  const left = stop.dataset.groupPageLeft;
  const button = stop.querySelector("button");
  if (!button && stop.dataset.groupPage === "failed") return name;
  if (button) {
    button.click();
    await changed(
      () => groupPart(name)?.dataset.groupPage !== "idle" && groupPart(name)?.dataset.groupPage !== "failed",
    );
  }
  await changed(() => groupPart(name)?.dataset.groupPage !== "reading");
  const now = groupPart(name);
  return now && (now.dataset.groupPage === "failed" || now.dataset.groupPageLeft === left) ? name : null;
}

/** Whether the last card of a list stands for its oldest event: a group with
 *  members under that card not drawn or read ends further on. */
export const endsList = (el: HTMLElement): boolean => stopNext(el, -1, null, true) == null;

/** The summary card of a card's group; the card where it is in none. */
export const headOf = (el: HTMLElement): HTMLElement =>
  el.closest("[data-group-frame]")?.querySelector<HTMLElement>("[data-pane-card]") ?? el;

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

/** Draws a member and resolves once it stands in the list. */
export async function drawMember(at: { i: number; el: HTMLElement }): Promise<void> {
  const list = lists.get(at.el);
  if (!list) return;
  const done = new Promise<void>((r) => document.addEventListener(GROUP_LIST_EVENT, () => r(), { once: true }));
  list.draw(at.i);
  await done;
}

/** Whether a part that failed has nothing to ask again with. */
export const isLost = (name: string): boolean => {
  const el = groupPart(name);
  return el != null && el.querySelector("button") == null;
};
