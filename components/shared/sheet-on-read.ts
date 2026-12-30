// An event's balance sheet, worked out when it is drawn. A page draws every
// card of its timeline closed, and a closed card only asks whether it has a
// sheet: a family's builder decides that first, then hands the rest to
// `sheetOnRead`.

import type { EventSheet } from "@/components/shared/event-sheet";

const KEYS = [
  "sides",
  "tx",
  "txIs",
  "txEvents",
  "levelsOf",
  "panels",
  "footnotes",
  "breakdownNotes",
  "lead",
  "note",
  "topline",
] as const satisfies (keyof EventSheet)[];
// A part `KEYS` leaves out fails here.
type Missing = Exclude<keyof EventSheet, (typeof KEYS)[number]>;
const complete: [Missing] extends [never] ? true : Missing = true;
void complete;

/** The sheet `make` works out, made once, on the first read of any part. */
export function sheetOnRead(make: () => EventSheet): EventSheet {
  let made: EventSheet | null = null;
  const sheet = {} as EventSheet;
  for (const key of KEYS)
    Object.defineProperty(sheet, key, { enumerable: true, configurable: true, get: () => (made ??= make())[key] });
  return sheet;
}
