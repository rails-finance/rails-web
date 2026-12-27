// The market notes among a list's cards (note-row-shell.tsx): the two lists
// beside a pane (pane-select.tsx, pane-scroll.tsx) read them from their rows.
// A note's row is drawn whether or not the event it stands under is.

import type { PanePlace } from "@/components/shared/event-pane";
import { utcDay } from "@/components/shared/flow-day-mark";

export interface NoteCard {
  el: HTMLElement;
  /** The list row it stands under; -1 over the newest. */
  seat: number;
  place: PanePlace;
  day: number;
}

/** The list's notes, newest first. */
export function noteCards(): NoteCard[] {
  return [...document.querySelectorAll<HTMLElement>("[data-pane-list] [data-note-seat]")].map((el) => {
    const { noteAt, noteFrom, noteSeat } = el.dataset;
    // A live note runs to now.
    const to = noteAt ? Number(noteAt) : Date.now() / 1000;
    const from = noteFrom ? Number(noteFrom) : to;
    const place = { lo: 0, hi: 0, uncounted: true as const, tx: null, block: null, href: null, from, to };
    return { el, seat: Number(noteSeat), place: { ...place, ts: noteFrom ? null : to }, day: utcDay(to) };
  });
}

/** Whether two places are one: a note's has no number or transaction. */
export const samePlace = (a: PanePlace | null | undefined, b: PanePlace | null | undefined): boolean =>
  a?.lo === b?.lo && a?.hi === b?.hi && a?.tx === b?.tx && (!a?.uncounted || (a.from === b?.from && a.to === b?.to));
