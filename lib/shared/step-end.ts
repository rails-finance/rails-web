// What the Next step's far end is called, on the strip and on the line a
// timeline draws without one (components/shared/pane-place-line.tsx,
// components/shared/lifetime-flows-combined.tsx).

/** What leaves the history's newest event out of the list: a filter, or the
 *  part of the history shown. The end is then no close. */
export type ListHides = "filter" | "part" | null;

const WORD = { filter: "the last matching event", part: "the last event shown" };

/** The end's name and day: today while the position is open, the close once it
 *  is closed, or the last event listed where the close is left out. */
export function nextEnd(at: { today: boolean; hides?: ListHides; day: string | null; close?: string }): string {
  if (at.today) return "today";
  const word = at.hides ? WORD[at.hides] : (at.close ?? "close");
  return at.day ? `${word}, ${at.day}` : word;
}
